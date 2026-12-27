import base64
from .fidelity import inspect_pixels
from .series import reference_path
from .quality import Check, Review, measure, compare, geometry, rules
import io, json, re, os, zipfile
from time import time
from pathlib import Path
from PIL import Image, ImageOps, ImageDraw, ImageFilter, ImageChops
from .store import transaction, query, uid, HOME, Problem, asset, location, audit

MAX = 20 * 1024 * 1024
Image.MAX_IMAGE_PIXELS = 25000000
formats = {".png": "PNG", ".jpg": "JPEG", ".jpeg": "JPEG", ".webp": "WEBP"}


def decode(raw: bytes, name: str, product=False):
    ext = Path(name).suffix.lower()
    if not raw or len(raw) > MAX:
        raise Problem(413, "文件为空或超过 20 MB")
    if (
        len(name) > 128
        or re.search(r"[\\/:\x00-\x1f]", name)
        or name.startswith(".")
        or ext not in formats
    ):
        raise Problem(422, "请使用安全文件名和 PNG、JPEG 或 WebP 图片")
    try:
        with Image.open(io.BytesIO(raw), formats=[formats[ext]]) as im:
            if (
                im.width * im.height > 25000000
                or max(im.size) > 10000
                or getattr(im, "n_frames", 1) != 1
            ):
                raise Problem(
                    422, "请使用不超过 2500 万像素、单边不超过 10000 像素的静态图片"
                )
            rgba = ImageOps.exif_transpose(im).convert("RGBA")
            rgba.info.clear()
    except Problem:
        raise
    except Exception:
        raise Problem(422, "图片无法解码，请检查格式与文件内容") from None
    if product and not rgba.getchannel("A").getbbox():
        raise Problem(422, "图片完全透明，请选择可见的商品")
    if product and all(lo == hi for lo, hi in rgba.getextrema()):
        raise Problem(422, "未能识别商品轮廓，请选择带有商品的图片")
    return rgba


def cut_white(image):
    """Flood only the near-white area connected to the outside edge."""
    if image.getchannel("A").getextrema()[0] < 255:
        return "透明底"
    r, g, b = image.convert("RGB").split()
    white = ImageChops.darker(ImageChops.darker(r, g), b)
    small = white.copy()
    small.thumbnail((768, 768), Image.Resampling.BOX)
    mask = small.point(lambda v: 255 if v >= 234 else 0)
    edge = ImageOps.expand(mask, 1, fill=255)
    ImageDraw.floodfill(edge, (0, 0), 128)
    joined = edge.crop((1, 1, mask.width + 1, mask.height + 1)).point(
        lambda v: 255 if v == 128 else 0
    )
    if joined.histogram()[255] < 0.025 * mask.width * mask.height:
        return "原图"
    # Preserve enclosed labels and dark details close to the boundary.
    reach = joined.filter(ImageFilter.MaxFilter(3)).resize(
        image.size, Image.Resampling.BILINEAR
    )
    strength = white.point(lambda n: max(0, min(255, (n - 228) * 15)))
    alpha = ImageOps.invert(ImageChops.multiply(strength, reach))
    if not alpha.getbbox():
        raise Problem(422, "未能分辨白底和商品，请使用透明图或对比更明显的原图")
    image.putalpha(alpha)
    return "已去白底"


def save_asset(raw, name, kind, source):
    image = decode(raw, name, kind == "product")
    mode = cut_white(image) if kind == "product" else ""
    return write_asset(
        image, name, kind, source, raw if source == "upload" else None, mode
    )


def write_asset(image, name, kind, source, raw, mode, original=None):
    key = uid()
    if raw is not None:
        with (HOME / (key + ".original")).open("xb") as f:
            f.write(raw)
    tmp = HOME / (key + ".part")
    image.save(tmp, "PNG")
    os.replace(tmp, HOME / (key + ".png"))
    with transaction() as c:
        query(
            c,
            "INSERT INTO assets VALUES (:id,:owner,:kind,:name,:source,:t)",
            id=key,
            kind=kind,
            name=Path(name).stem[:60],
            source=source,
            t=int(time()),
        )
        audit(c, "asset_" + source, key)
        if mode:
            query(
                c,
                "INSERT INTO variants VALUES (:owner,:key,:origin,:mode)",
                key=key,
                origin=original or key,
                mode=mode,
            )
        return {**asset(c, key), "mode": mode}


def single_review(d, product, background, preview=False, reference=None):
    file, info = render(product, background, d, 1024, 1024, False)
    with Image.open(file) as png:
        item = Check(
            seq=1,
            sku=product["title"],
            product=d.product,
            background=d.background,
            target=(1024, 1024),
            actual=png.size,
        )
    measure(item, product, d, False)
    overlay = inspect_pixels(
        item, d, d.series.areas, reference, file, fit=False, highlight=preview
    )
    compare([item])
    review = Review(title=d.title, version=d.version, checks=[item])
    if overlay:
        review.overlay = "data:image/png;base64," + base64.b64encode(overlay).decode(
            "ascii"
        )
    if preview:
        review.preview = "data:image/png;base64," + base64.b64encode(
            file.getvalue()
        ).decode("ascii")
    info["本地质检"] = item.record()
    info["体验阈值"] = rules.model_dump()
    return file, info, review


def compose(c, d):
    product = asset(c, d.product, "product")
    background = asset(c, d.background, "background")
    file, info, _ = single_review(
        d, product, background, reference=reference_path(c, d.product)
    )
    bundle = io.BytesIO()
    stem = re.sub(r"[^\w-]+", "_", d.title).strip("_") or "作品"
    info.update({"作品": d.title, "版本": d.version, "文件": stem + ".png"})
    with zipfile.ZipFile(bundle, "w") as z:
        z.writestr(stem + ".png", file.getvalue())
        z.writestr("交付清单.json", json.dumps(info, ensure_ascii=False, indent=2))
    return bundle.getvalue()


def render(product, background, d, width, height, fit=True):
    with Image.open(location(background)) as original:
        base = ImageOps.fit(
            original.convert("RGBA"), (width, height), method=Image.Resampling.LANCZOS
        )
    with Image.open(location(product)) as im:
        x, y, w, h = geometry(im.size, d, width, height, fit)
        item = im.convert("RGBA").resize((w, h), Image.Resampling.LANCZOS)
    if x + w <= 0 or x >= width or y + h <= 0 or y >= height:
        raise Problem(422, "商品已移出画布，请先居中")
    if d.shadow:
        shadow = Image.new("RGBA", base.size)
        ImageDraw.Draw(shadow).ellipse(
            (x - w * 0.08, y + h - w * 0.068, x + w * 1.10, y + h + w * 0.035),
            fill=(14, 23, 40, round(d.shadow * 2.2)),
        )
        base.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(max(2, w * 0.054))))
    base.alpha_composite(item, (x, y))
    file = io.BytesIO()
    base.save(file, "PNG")
    info = {
        "商品": product["title"],
        "背景": background["title"],
        "背景来源": background["source"],
        "尺寸": [width, height],
        "像素位置": [x, y],
        "商品尺寸": [w, h],
        "AI质检": "未启用",
    }
    file.seek(0)
    return file, info
