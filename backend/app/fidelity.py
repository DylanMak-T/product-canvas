"""Compare a separately resampled original with the actual encoded output."""

from io import BytesIO
from math import ceil, floor
from PIL import Image, ImageChops, ImageDraw

from .series import original_image
from .quality import Fidelity, geometry


def count(mask):
    return mask.histogram()[255]


def compare_pixels(png, original, d, fit, result, highlight):
    x, y, w, h = geometry(original.size, d, *png.size, fit)
    expected = original.resize((w, h), Image.Resampling.LANCZOS)
    # Projection is outward-rounded. Overlaps are counted only once.
    boxes = [
        (floor(r.left * w), floor(r.top * h), ceil(r.right * w), ceil(r.bottom * h))
        for r in result.regions
    ]
    selected = Image.new("L", (w, h))
    draw = ImageDraw.Draw(selected)
    for l, t, r, b in boxes:
        draw.rectangle((l, t, r - 1, b - 1), fill=255)
    opaque = expected.getchannel("A").point(lambda v: 255 if v == 255 else 0)
    eligible = ImageChops.darker(selected, opaque)
    result.excluded = count(selected) - count(eligible)
    total_opaque = count(eligible)
    visible = Image.new("L", (w, h))
    # Mask the canvas intersection in product coordinates. Paste clips at edges.
    visible.paste(255, (-x, -y, png.width - x, png.height - y))
    mask = ImageChops.darker(visible, eligible)
    result.compared = count(mask)
    result.clipped = total_opaque - result.compared
    result.empty = [i for i, box in enumerate(boxes, 1) if not mask.crop(box).getbbox()]
    actual = png.convert("RGBA").crop((x, y, x + w, y + h))
    delta = ImageChops.difference(expected, actual)
    # A channel difference also counts when the other three channels match.
    changed = Image.new("L", (w, h))
    for channel in "RGBA":
        changed = ImageChops.lighter(changed, delta.getchannel(channel))
    changed = ImageChops.darker(mask, changed.point(lambda v: 255 if v else 0))
    result.changed = count(changed)
    if not highlight:
        return None
    overlay = png.convert("RGBA")
    frame = ImageDraw.Draw(overlay)
    for l, t, r, b in boxes:
        frame.rectangle(
            (x + l, y + t, x + r - 1, y + b - 1),
            outline="#00e3ff",
            width=max(1, min(png.size) // 410),
        )
    # Keep exact pixel marks visible even on the frame.
    overlay.paste((255, 0, 65, 255), (x, y, x + w, y + h), changed)
    buf = BytesIO()
    overlay.save(buf, "PNG")
    return buf.getvalue()


def inspect_pixels(item, d, areas, path, output, *, fit, highlight=False):
    regions = areas.get(d.product)
    if not regions:
        return None
    result = item.fidelity = Fidelity(regions=regions)
    overlay = None
    if item.actual != item.target:
        result.unavailable = "尺寸不匹配，未做保真比对"
    elif not path or not path.is_file():
        result.unavailable = "缺少商品原件，未做保真比对"
    else:
        try:
            original = original_image(path)
            with Image.open(output, formats=["PNG"]) as png:
                overlay = compare_pixels(png, original, d, fit, result, highlight)
        except (OSError, ValueError, SyntaxError, Image.DecompressionBombError):
            result = item.fidelity = Fidelity(
                regions=regions, unavailable="原件或成品无法读取，未完成保真比对"
            )
    if result.unavailable:
        item.add(0, result.unavailable + "。")
    if result.changed:
        item.add(0, f"保护区有 {result.changed:,} 个像素与原图不同，请查看差异图。")
    if result.clipped:
        item.add(0, f"保护区有 {result.clipped:,} 个不透明像素越界，建议调整构图。")
    if result.empty:
        item.add(
            1,
            "第 "
            + "、".join(map(str, result.empty))
            + " 个框没有可比像素，请检查框选和构图。",
        )
    return overlay
