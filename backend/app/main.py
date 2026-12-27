import secrets, time, os, asyncio, io
from PIL import Image
from .quality import Review
from contextlib import asynccontextmanager
from typing import Literal
from fastapi import FastAPI, Request, UploadFile
from fastapi.responses import JSONResponse, FileResponse, Response
from fastapi.exceptions import RequestValidationError
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException
from pydantic import BaseModel, Field
from .settings import PORT, ROOT, HOME
from .series import (
    reference_path,
    Placement,
    Series,
    layouts,
    Edits,
    original_png,
    refine,
)
from . import batches
import fcntl
from starlette.background import BackgroundTask
from .store import Problem, transaction, rows, query, asset, location, initialize, audit
from .images import compose, save_asset, MAX, single_review
from . import setup

SESSION = secrets.token_urlsafe(32)
TICKET = os.environ.pop("CANVAS_TICKET", "")
HOST = f"127.0.0.1:{PORT}"
PREFIX = "/api/v1"


@asynccontextmanager
async def life(app):
    with (HOME / "worker.lock").open("a") as lock:
        # During a local upgrade the previous window may own the same queue.
        # Never launch a second consumer, and take over only once the lock is free.
        def claim():
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                return True
            except BlockingIOError:
                return False

        owner = claim()
        if owner:
            initialize()
        else:
            with transaction() as c:
                if (
                    query(c, "SELECT version_num FROM alembic_version").scalar()
                    != "002"
                ):
                    raise RuntimeError("请先保存并关闭旧版工作台")

        async def manage():
            if not owner:
                while not claim():
                    await asyncio.sleep(2)
            stop, thread = batches.start_worker()
            try:
                await asyncio.Event().wait()
            finally:
                stop.set()
                await asyncio.to_thread(thread.join)

        worker = asyncio.create_task(manage())
        try:
            yield
        finally:
            worker.cancel()
            await asyncio.gather(worker, return_exceptions=True)


app = FastAPI(lifespan=life, docs_url=None, openapi_url=None, redoc_url=None)


def error(status, message, code=None):
    return JSONResponse(
        {"error": {"code": code or f"studio_{status}", "message": message}},
        status_code=status,
    )


@app.exception_handler(Problem)
async def issue(request, e):
    return error(e.status, e.message, e.code)


@app.exception_handler(RequestValidationError)
async def validation(request, e):
    return error(422, "请检查输入内容、文件与参数")


@app.exception_handler(HTTPException)
async def http_error(request, e):
    return error(e.status_code, "未找到资源或请求格式错误")


@app.middleware("http")
async def local_only(request: Request, call_next):
    headers = request.headers
    if (
        headers.get("host") != HOST
        or headers.get("origin", f"http://{HOST}") != f"http://{HOST}"
    ):
        return error(403, "仅限本机工作台")
    if request.url.path.startswith("/api/"):
        if request.method != "GET" and headers.get("x-studio") != "1":
            return error(403, "需要工作台确认")
        if request.url.path != PREFIX + "/session" and not secrets.compare_digest(
            request.cookies.get(f"canvas_session_{PORT}", "").encode(), SESSION.encode()
        ):
            return error(403, "请重新打开Product Canvas 工作台")
        if request.method != "GET":
            size = headers.get("content-length", "")
            if not size.isdecimal() or int(size) > MAX + 65536:
                return error(413, "文件过大或长度未知，请使用 20 MB 以内的文件")
    try:
        result = await call_next(request)
    except Exception:
        return error(500, "操作未完成，请检查磁盘空间或重启工作台")
    result.headers["X-Frame-Options"] = "DENY"
    result.headers["X-Content-Type-Options"] = "nosniff"
    result.headers["Referrer-Policy"] = "no-referrer"
    result.headers["Content-Security-Policy"] = (
        "default-src 'self'; script-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"
    )
    result.headers["Cache-Control"] = "no-store"
    return result


class Ticket(BaseModel):
    ticket: str


@app.post(PREFIX + "/session")
async def session(body: Ticket):
    global TICKET
    if not TICKET or not secrets.compare_digest(TICKET.encode(), body.ticket.encode()):
        raise Problem(403, "打开链接已失效，请重新启动")
    TICKET = ""
    res = JSONResponse({"ok": True})
    res.set_cookie(
        f"canvas_session_{PORT}", SESSION, httponly=True, samesite="strict", path="/api/"
    )
    return res


@app.get(PREFIX + "/setup")
def setup_status() -> setup.Setup:
    return setup.status()


@app.post(PREFIX + "/setup")
def setup_choice(body: setup.Choice) -> setup.Setup:
    return setup.update(body)


class Draft(Placement):
    series: Series = Field(default_factory=Series)
    title: str = Field("气泡水系列 · 主图", min_length=1, max_length=50, pattern=r"\S")
    prompt: str = Field("", max_length=400, exclude=True)  # read legacy drafts only
    version: int = Field(0, ge=0)


class Asset(BaseModel):
    mode: str | None = None
    id: str
    title: str
    kind: Literal["product", "background"]
    source: Literal["api", "preset", "upload"]
    created: int


class Studio(BaseModel):
    draft: Draft
    assets: list[Asset]


def latest(c):
    payload = query(
        c, "SELECT payload FROM drafts WHERE owner=:owner ORDER BY version DESC LIMIT 1"
    ).scalar_one_or_none()
    d = Draft.model_validate_json(payload) if payload else Draft()
    config = query(
        c,
        "SELECT payload FROM series WHERE owner=:owner AND version<=:v ORDER BY version DESC LIMIT 1",
        v=d.version,
    ).scalar_one_or_none()
    if config:
        d.series = Series.model_validate_json(config)
    return d


@app.get(PREFIX + "/studio")
def studio() -> Studio:
    with transaction() as c:
        return Studio(
            draft=latest(c),
            assets=rows(
                c,
                "SELECT a.*,v.mode FROM assets a LEFT JOIN variants v ON a.id=v.id AND a.owner=v.owner WHERE a.owner=:owner ORDER BY a.created DESC,a.id",
            ),
        )


@app.put(PREFIX + "/studio")
def save(d: Draft) -> Draft:
    with transaction() as c:
        if latest(c).version != d.version:
            raise Problem(409, "另一窗口已更新草稿，请刷新后编辑")
        for item in layouts(d).values():
            asset(c, item.product, "product")
            asset(c, item.background, "background")
        d.version += 1
        query(
            c,
            "INSERT INTO drafts VALUES (:owner,:v,:p)",
            v=d.version,
            p=d.model_dump_json(exclude={"series"}),
        )
        query(
            c,
            "INSERT INTO series VALUES (:owner,:v,:p)",
            v=d.version,
            p=d.series.model_dump_json(),
        )
        return d


@app.post(PREFIX + "/assets")
def upload(kind: Literal["product", "background"], file: UploadFile) -> Asset:
    return Asset(
        **save_asset(file.file.read(MAX + 1), file.filename or "", kind, "upload")
    )


@app.get(PREFIX + "/assets/{key}", response_class=FileResponse)
def picture(key: str):
    with transaction() as c:
        path = location(asset(c, key))
    if not path.is_file():
        raise Problem(404, "本机图片缺失")
    return FileResponse(path, media_type="image/png")


class Version(BaseModel):
    version: int


class Approved(Version):
    confirmed: Literal[True]


def check(c, v):
    d = latest(c)
    if d.version != v:
        raise Problem(409, "草稿已变动，请刷新后重试")
    return d


@app.post(PREFIX + "/review")
def review_single(d: Draft) -> Review:
    with transaction() as c:
        product = asset(c, d.product, "product")
        background = asset(c, d.background, "background")
        reference = reference_path(c, d.product)
    return single_review(d, product, background, True, reference)[2]


@app.get(PREFIX + "/batches/{key}/review")
def review_batch(key: str) -> Review:
    return batches.inspect_batch(key)[0]


@app.get(PREFIX + "/batches/{key}/images/{seq}", response_class=Response)
def show_result(key: str, seq: int, thumb: bool = False, diff: bool = False):
    if diff:
        return Response(batches.difference_image(key, seq), media_type="image/png")
    path = batches.preview_path(key, seq)
    if not thumb:
        return FileResponse(path, media_type="image/png")
    with Image.open(path, formats=["PNG"]) as img:
        img.thumbnail((208, 208))
        buf = io.BytesIO()
        img.save(buf, "PNG")
    return Response(buf.getvalue(), media_type="image/png")


@app.post(PREFIX + "/exports", response_class=Response)
def export(body: Approved):
    with transaction() as c:
        d = check(c, body.version)
        result = compose(c, d)
        audit(c, "export", str(d.version))
    return Response(
        result,
        media_type="application/zip",
        headers={
            "Content-Disposition": "attachment; filename=studio-"
            + str(time.time_ns())
            + ".zip"
        },
    )


@app.get(PREFIX + "/assets/{key}/original", response_class=Response)
def original(key: str):
    return Response(original_png(key), media_type="image/png")


@app.post(PREFIX + "/assets/{key}/refine")
def edit_product(key: str, edits: Edits) -> Asset:
    return Asset(**refine(key, edits))


@app.post(PREFIX + "/batches")
def submit_batch(body: batches.Order) -> batches.Summary:
    with transaction() as c:
        return batches.Summary(**batches.submit(c, check(c, body.version), body))


@app.get(PREFIX + "/batches")
def list_batches() -> list[batches.Summary]:
    with transaction() as c:
        return [batches.Summary(**b) for b in batches.summaries(c)]


@app.post(PREFIX + "/batches/{key}/retry")
def retry_batch(key: str, body: batches.Retry) -> batches.Summary:
    with transaction() as c:
        return batches.Summary(**batches.retry(c, key, body.seq))


@app.get(PREFIX + "/batches/{key}/archive", response_class=FileResponse)
def download(
    key: str,
    partial: bool = False,
    expected: int | None = None,
    missing: str | None = None,
):
    file = batches.archive(key, partial, expected, missing)
    return FileResponse(
        file,
        media_type="application/zip",
        filename=f"ProductCanvas-{key[:8]}-{time.time_ns()}.zip",
        background=BackgroundTask(file.unlink, missing_ok=True),
    )


if (ROOT / "frontend/dist").is_dir():
    app.mount("/", StaticFiles(directory=ROOT / "frontend/dist", html=True), name="ui")
