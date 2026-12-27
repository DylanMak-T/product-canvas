"""Per-product layout, compatible with the previous single-product document."""

from io import BytesIO
from typing import Annotated
from PIL import Image, ImageDraw, ImageOps
from pydantic import BaseModel, Field, ConfigDict, model_validator
from .store import asset, location, transaction, rows, Problem, HOME


class Placement(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    product: str = "berry"
    background: str = "scene0"
    x: float = Field(0.5, ge=0, le=1)
    y: float = Field(0.519, ge=0, le=1)
    scale: float = Field(0.6, ge=0.1, le=1.2)
    shadow: int = Field(63, ge=0, le=100)


Unit = Annotated[float, Field(ge=0, le=1, allow_inf_nan=False)]


class Region(BaseModel):
    model_config = ConfigDict(extra="forbid")
    left: Unit
    top: Unit
    right: Unit
    bottom: Unit

    @model_validator(mode="after")
    def nonempty(self):
        if self.left >= self.right or self.top >= self.bottom:
            raise ValueError("保护区不能为空")
        return self


class Series(BaseModel):
    areas: dict[str, Annotated[list[Region], Field(max_length=32)]] = Field(
        default_factory=dict
    )
    shared: bool = True
    items: list[Placement] = Field(default_factory=list)


def layouts(d):
    result = {}
    for p in d.series.items:
        if p.product in result:
            raise Problem(422, "系列中有重复商品")
        result[p.product] = p
    result[d.product] = Placement(**d.model_dump(include=set(Placement.model_fields)))
    if d.series.shared:
        return {
            key: p.model_copy(update={"background": d.background})
            for key, p in result.items()
        }
    return result


def reference_path(c, key):
    # Only an actual original is a reference. Never fall back to the cutout.
    result = rows(
        c,
        """SELECT original.id, original.source FROM assets a
        LEFT JOIN variants v ON v.owner=a.owner AND v.id=a.id
        JOIN assets original ON original.owner=a.owner AND original.id=COALESCE(v.original,a.id)
        WHERE a.id=:id AND a.kind='product' AND original.kind='product' AND a.owner=:owner""",
        id=key,
    )
    if not result:
        return None
    source = result[0]
    return (
        location(source)
        if source["source"] == "preset"
        else HOME / (source["id"] + ".original")
    )


def original_path(key):
    with transaction() as c:
        a = asset(c, key, "product")
        path = reference_path(c, key)
        if path is None or not path.is_file():
            raise Problem(404, "缺少商品原件，请重新导入")
        return a, path.stem, path


class Stroke(BaseModel):
    restore: bool
    radius: float = Field(gt=0, le=0.5)
    points: list[tuple[Unit, Unit]] = Field(min_length=1, max_length=10000)


class Edits(BaseModel):
    strokes: list[Stroke] = Field(min_length=1, max_length=400)


def original_image(path):
    with Image.open(path) as img:
        original = ImageOps.exif_transpose(img).convert("RGBA")
        original.info.clear()
        return original


def original_png(key):
    _, _, path = original_path(key)
    buf = BytesIO()
    original_image(path).save(buf, "PNG")
    return buf.getvalue()


def refine(key, edits):
    from .images import write_asset

    a, origin, path = original_path(key)
    img = original_image(path)
    w, h = img.size
    with Image.open(location(a)) as current:
        mask = current.getchannel("A")
    brush = ImageDraw.Draw(mask)
    if sum(len(s.points) for s in edits.strokes) > 60000:
        raise Problem(422, "笔画过多，请分次保存")
    for s in edits.strokes:
        r = max(1, round(s.radius * max(w, h)))
        points = [(round(x * w), round(y * h)) for x, y in s.points]
        ink = 255 if s.restore else 0
        brush.line(points, fill=ink, width=2 * r, joint="curve")
        for x, y in (points[0], points[-1]):
            brush.ellipse((x - r, y - r, x + r, y + r), fill=ink)
    from PIL import ImageChops

    img.putalpha(ImageChops.darker(img.getchannel("A"), mask))
    if not img.getchannel("A").getbbox():
        raise Problem(422, "商品已全部擦除，请先恢复部分内容")
    return write_asset(
        img, a["title"] + ".png", "product", "upload", None, "已修边", origin
    )
