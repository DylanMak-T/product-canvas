"""A single local worker consumes immutable export snapshots from SQLite."""

import json, os, re, time, threading, zipfile, logging
from PIL import Image
from .quality import Check, Review, measure, compare, report_text, rules
from tempfile import NamedTemporaryFile
from pathlib import Path
from typing import Literal, Annotated
from pydantic import BaseModel, Field
from .series import layouts, Placement, Series, reference_path
from .fidelity import inspect_pixels
from .images import render
from .store import transaction, rows, query, uid, asset, Problem, HOME, audit

Dim = Annotated[int, Field(ge=64, le=4096, strict=True)]


class Order(BaseModel):
    version: int
    confirmed: Literal[True]
    products: list[str] = Field(min_length=1)
    sizes: list[tuple[Dim, Dim]] = Field(min_length=1, max_length=6)
    token: str = Field(pattern="^[a-f0-9-]{36}$")


PRESETS = {(1024, 1024), (1080, 1440), (1080, 1350), (1080, 1920), (1920, 1080)}


class Failure(BaseModel):
    seq: int
    message: str


class Retry(BaseModel):
    seq: int | None = Field(None, ge=1, strict=True)


class Summary(BaseModel):
    id: str
    title: str
    created: int
    version: int
    total: int
    done: int
    failed: int
    issues: list[Failure]


def summaries(c, selected=None):
    records = rows(
        c,
        """SELECT b.id,b.title,b.created,b.version,count(*) total,
            sum(o.status='done') done,sum(o.status='failed') failed
            FROM batches b JOIN outputs o ON o.batch=b.id AND b.owner=o.owner
            WHERE b.owner=:owner AND (:selected IS NULL OR b.id=:selected)
            GROUP BY b.id ORDER BY b.rowid DESC""",
        selected=selected,
    )
    for b in records:
        b["issues"] = []
        if b["failed"]:
            errors = rows(
                c,
                """SELECT seq,sku,width,height,issue FROM outputs
                WHERE batch=:id AND owner=:owner AND status='failed' ORDER BY seq""",
                id=b["id"],
            )
            b["issues"] = [
                {
                    "seq": r["seq"],
                    "message": f"{r['sku']} · {r['width']}×{r['height']} · {r['issue']}",
                }
                for r in errors
            ]
    if selected and not records:
        raise Problem(404, "未找到本机批次")
    return records


def submit(c, d, order):
    old = rows(
        c, "SELECT id FROM batches WHERE owner=:owner AND token=:k", k=order.token
    )
    if old:
        return summaries(c, old[0]["id"])[0]
    by_id = layouts(d)
    if len(order.products) != len(set(order.products)) or not set(
        order.products
    ) <= set(by_id):
        raise Problem(422, "请重新选择本系列的商品")
    if len(set(order.sizes)) != len(order.sizes) or len(set(order.sizes) - PRESETS) > 1:
        raise Problem(422, "只支持五种预设和一种不同的自定义尺寸")
    key = uid()
    query(
        c,
        "INSERT INTO batches VALUES (:id,:owner,:t,:title,:v,:token)",
        id=key,
        t=int(time.time()),
        title=d.title,
        v=d.version,
        token=order.token,
    )
    seq = 0
    for i, product in enumerate(order.products, 1):
        item = asset(c, product, "product")
        title = re.sub(r"[^\w-]+", "_", item["title"]).strip("_")[:35] or "商品"
        sku = f"{i:03d}_{title}"
        for w, h in order.sizes:
            seq += 1
            query(
                c,
                """INSERT INTO outputs(owner,batch,seq,sku,placement,width,height,status)
               VALUES (:owner,:key,:n,:sku,:p,:w,:h,'queued')""",
                key=key,
                n=seq,
                sku=sku,
                p=by_id[product].model_dump_json(),
                w=w,
                h=h,
            )
    audit(c, "batch_confirmed", key)
    return summaries(c, key)[0]


def retry(c, key, seq=None):
    b = summaries(c, key)[0]
    if b["total"] != b["done"] + b["failed"] or not b["failed"]:
        raise Problem(409, "请等待本批结束，仅可重试失败项")
    updated = query(
        c,
        """UPDATE outputs SET status='queued',issue='' WHERE owner=:owner
           AND batch=:id AND status='failed' AND (:seq IS NULL OR seq=:seq)""",
        id=key,
        seq=seq,
    )
    if not updated.rowcount:
        raise Problem(409, "此项已不在失败列表中，请刷新任务")
    audit(c, "retry_failed", key)
    return summaries(c, key)[0]


def output_path(row):
    return HOME / "outputs" / row["batch"] / (str(row["seq"]) + ".png")


def process_one():
    with transaction() as c:
        tasks = rows(
            c,
            "SELECT * FROM outputs WHERE owner=:owner AND status='queued' ORDER BY rowid LIMIT 1",
        )
        if not tasks:
            return False
        item = tasks[0]
        key = {"id": item["batch"], "n": item["seq"]}
        query(
            c,
            "UPDATE outputs SET status='running' WHERE owner=:owner AND batch=:id AND seq=:n",
            **key,
        )
    status, issue = "done", ""
    try:
        p = Placement.model_validate_json(item["placement"])
        with transaction() as c:
            a = asset(c, p.product, "product")
            bg = asset(c, p.background, "background")
        image, _ = render(a, bg, p, item["width"], item["height"])
        path = output_path(item)
        path.parent.mkdir(exist_ok=True, parents=True)
        temp = path.with_suffix(".part")
        with temp.open("wb") as f:
            f.write(image.getbuffer())
        os.replace(temp, path)
    except (Problem, FileNotFoundError):
        status, issue = "failed", "素材缺失或不可读"
    except OSError:
        status, issue = "failed", "请检查图片与可用磁盘空间"
    except Exception:
        status, issue = "failed", "本地合成未完成"
    with transaction() as c:
        query(
            c,
            "UPDATE outputs SET status=:s, issue=:i WHERE owner=:owner AND batch=:id AND seq=:n",
            s=status,
            i=issue,
            **key,
        )
    return True


def start_worker():
    # Only one launcher for this local workspace owns the worker.
    with transaction() as c:
        query(
            c,
            "UPDATE outputs SET status='queued' WHERE owner=:owner AND status='running'",
        )
        for r in rows(
            c, "SELECT batch,seq FROM outputs WHERE owner=:owner AND status='done'"
        ):
            if not output_path(r).exists():
                query(
                    c,
                    "UPDATE outputs SET status='failed', issue='文件缺失' WHERE owner=:owner AND batch=:batch AND seq=:seq",
                    **r,
                )
    stop = threading.Event()

    def work():
        recover = False
        while not stop.is_set():
            try:
                if recover:
                    # The one worker may have lost its final status update.
                    with transaction() as c:
                        query(
                            c,
                            "UPDATE outputs SET status='queued' WHERE owner=:owner AND status='running'",
                        )
                    recover = False
                if not process_one():
                    stop.wait(1)
            except Exception:
                recover = True
                logging.warning("Local batch queue paused: storage unavailable")
                stop.wait(3)

    worker = threading.Thread(target=work, daemon=True)
    worker.start()
    return stop, worker


def preview_path(key, seq):
    with transaction() as c:
        entries = rows(
            c,
            "SELECT batch,seq FROM outputs WHERE owner=:owner AND batch=:id AND seq=:n AND status='done'",
            id=key,
            n=seq,
        )
    if not entries or not output_path(entries[0]).is_file():
        raise Problem(404, "成品不可用，请返回任务刷新")
    return output_path(entries[0])


def saved_areas(c, version):
    # Use the exact immutable version which supplied the batch composition.
    data = query(
        c,
        "SELECT payload FROM series WHERE owner=:owner AND version=:version",
        version=version,
    ).scalar_one_or_none()
    return Series.model_validate_json(data).areas if data else {}


def difference_image(key, seq):
    with transaction() as c:
        results = rows(
            c,
            """SELECT o.*,b.version FROM outputs o JOIN batches b ON
             b.owner=o.owner AND b.id=o.batch WHERE o.owner=:owner AND o.batch=:key
             AND o.seq=:seq AND o.status='done'""",
            key=key,
            seq=seq,
        )
        if not results:
            raise Problem(404, "该成品不可用")
        row = results[0]
        d = Placement.model_validate_json(row["placement"])
        areas = saved_areas(c, row["version"])
        path = reference_path(c, d.product)
    output = output_path(row)
    try:
        with Image.open(output, formats=["PNG"]) as image:
            item = Check(
                seq=seq,
                sku=row["sku"],
                product=d.product,
                background=d.background,
                target=(row["width"], row["height"]),
                actual=image.size,
            )
    except (OSError, ValueError, Image.DecompressionBombError):
        raise Problem(404, "成品不可读取") from None
    data = inspect_pixels(item, d, areas, path, output, fit=True, highlight=True)
    if not data:
        raise Problem(409, "当前成品没有可用的差异图")
    return data


def inspect_batch(key):
    with transaction() as c:
        b = summaries(c, key)[0]
        if b["total"] != b["done"] + b["failed"]:
            raise Problem(409, "没有可预览的成品，请检查任务")
        items = rows(
            c,
            "SELECT * FROM outputs WHERE owner=:owner AND batch=:id ORDER BY seq",
            id=key,
        )
        products = {
            r["id"]: r
            for r in rows(
                c, "SELECT id,source FROM assets WHERE owner=:owner AND kind='product'"
            )
        }
        areas = saved_areas(c, b["version"])
        references = {
            k: reference_path(c, k) for k in areas if k in products and areas[k]
        }
    checks = []
    missing = []
    for row in items:
        d = Placement.model_validate_json(row["placement"])
        item = Check(
            seq=row["seq"],
            sku=row["sku"],
            product=d.product,
            background=d.background,
            target=(row["width"], row["height"]),
        )
        checks.append(item)
        if row["status"] != "done":
            item.failure = row["issue"] or "未完成"
            continue
        try:
            with Image.open(output_path(row), formats=["PNG"]) as png:
                item.actual = png.size
                png.verify()
        except (OSError, SyntaxError, ValueError, Image.DecompressionBombError):
            item.failure = "成品缺失或损坏，请重试"
            missing.append(row["seq"])
            continue
        measure(item, products.get(d.product), d, True)
        inspect_pixels(
            item, d, areas, references.get(d.product), output_path(row), fit=True
        )
    if missing:
        with transaction() as c:
            for n in missing:
                query(
                    c,
                    "UPDATE outputs SET status='failed',issue='成品缺失或损坏' WHERE owner=:owner AND batch=:id AND seq=:n AND status='done'",
                    id=key,
                    n=n,
                )
    compare(checks)
    return Review(title=b["title"], version=b["version"], checks=checks), items


def archive(key, partial, expected=None, missing: str | None = None):
    review, items = inspect_batch(key)
    done = sum(not i.failure for i in review.checks)
    incomplete = done != len(items)
    actual_missing = ",".join(str(i.seq) for i in review.checks if i.failure)
    if (
        not done
        or (expected is not None and expected != done)
        or (missing is not None and missing != actual_missing)
    ):
        raise Problem(409, "实际文件已变化，请重新查看质检与交付")
    if incomplete and not partial:
        raise Problem(409, "尚有缺项，请先确认部分导出")
    with transaction() as c:
        b = summaries(c, key)[0]
        if b["done"] != done or b["failed"] + done != b["total"]:
            raise Problem(409, "任务状态已变化，请重新查看质检与交付")
        audit(c, "partial_download" if incomplete else "download", key)
    report = {
        "作品": b["title"],
        "版本": b["version"],
        "批次": key,
        "计划": b["total"],
        "实交": b["done"],
        "完整交付": not b["failed"],
        "缺项数": b["failed"],
        "系列差异张数": sum(bool(i.series_issues) for i in review.checks),
        "AI质检": "未启用",
        "体验阈值": rules.model_dump(),
        "项目": [],
    }
    with NamedTemporaryFile(dir=HOME, suffix=".zip", delete=False) as file:
        path = Path(file.name)
    try:
        with zipfile.ZipFile(path, "w", allowZip64=True) as bundle:
            for item, check in zip(items, review.checks):
                name = f"{item['sku']}/{item['width']}x{item['height']}.png"
                layout = json.loads(item["placement"])
                if not check.failure:
                    if not output_path(item).exists():
                        with transaction() as c:
                            query(
                                c,
                                "UPDATE outputs SET status='failed', issue='文件缺失' WHERE owner=:owner AND batch=:key AND seq=:n",
                                key=key,
                                n=item["seq"],
                            )
                        raise Problem(409, "文件缺失，刷新任务列表后重试缺项")
                    bundle.write(output_path(item), name)
                report["项目"].append(
                    {
                        "款号": item["sku"],
                        "商品ID": layout["product"],
                        "背景ID": layout["background"],
                        "尺寸": [item["width"], item["height"]],
                        "文件": None if check.failure else name,
                        "问题": check.failure,
                        "本地质检": None if check.failure else check.record(),
                    }
                )
            bundle.writestr("质检报告.txt", report_text(review))
            bundle.writestr(
                "交付清单.json", json.dumps(report, ensure_ascii=False, indent=2)
            )
        return path
    except Exception:
        path.unlink(missing_ok=True)
        raise
