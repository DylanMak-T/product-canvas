"""Local measurements only. No inference, uploads or automatic changes."""

from collections import Counter, defaultdict
from functools import lru_cache
from math import floor
from statistics import median
from typing import Literal

from PIL import Image
from pydantic import BaseModel, computed_field

from .store import location
from .series import Region


class Rules(BaseModel):
    # Editorial suggestions, never acceptance criteria.
    min_short: int = 800
    min_fill: float = 0.35
    max_fill: float = 0.92
    margin: float = 0.025
    upscale: float = 1.25
    center_delta: float = 0.08
    fill_delta: float = 0.12


rules = Rules()
levels = ("严重", "一般", "优化")


class Hint(BaseModel):
    level: Literal["严重", "一般", "优化"]
    text: str


class Fidelity(BaseModel):
    regions: list[Region]
    compared: int = 0
    changed: int = 0
    clipped: int = 0
    excluded: int = 0
    empty: list[int] = []
    unavailable: str = ""

    @computed_field
    @property
    def status(self) -> str:
        if self.unavailable:
            return self.unavailable
        if self.changed:
            return "发现差异"
        if not self.compared:
            return "无可比像素"
        if self.clipped or self.empty or self.excluded:
            return "已比部分一致，覆盖不完整"
        return "保护区一致"

    def summary(self):
        if self.unavailable:
            return self.unavailable
        changed = f" · 差异 {self.changed}" if self.compared else ""
        msg = f"{self.status} · 已比 {self.compared}{changed} · 越界 {self.clipped} · 跳过透明及半透明 {self.excluded} 像素"
        if self.empty:
            msg += " · 无可比像素的框 " + ", ".join(map(str, self.empty))
        return msg

    def record(self):
        return {
            "结论": self.status,
            "保护框（原图比例）": [r.model_dump() for r in self.regions],
            "已比像素": self.compared,
            "差异像素": self.changed if self.compared else None,
            "越界不透明像素": self.clipped,
            "跳过透明及半透明像素": self.excluded,
            "无可比像素的框": self.empty,
        }


class Check(BaseModel):
    fidelity: Fidelity | None = None
    seq: int
    sku: str
    product: str
    background: str
    target: tuple[int, int]
    actual: tuple[int, int] | None = None
    fill: float | None = None
    center: tuple[float, float] | None = None
    hints: list[Hint] = []
    failure: str = ""
    compared: bool = False
    series_issues: list[Literal["背景", "中心", "占比"]] = []

    def add(self, severity, text):
        self.hints.append(Hint(level=levels[severity], text=text))

    def record(self):
        return {
            "保护区保真": self.fidelity.record()
            if self.fidelity
            else {"结论": "未设置保护区"},
            "实测像素": self.actual,
            "主体长边占画布短边": self.fill,
            "主体中心比例": self.center,
            "系列差异": self.series_issues,
            "系列比较": "同规格比较" if self.compared else "不适用",
            "提示": [{"等级": h.level, "说明": h.text} for h in self.hints],
        }


class Review(BaseModel):
    title: str
    version: int
    checks: list[Check]
    preview: str | None = None
    overlay: str | None = None
    thresholds: Rules = rules


def geometry(size, d, width, height, fit):
    """One placement calculation for the compositor and inspector."""
    iw, ih = size
    ratio = min(width, height) * d.scale / max(size)
    if fit:
        ratio = min(ratio, width / iw, height / ih)
    w, h = [max(1, floor(n * ratio + 0.5)) for n in size]
    x, y = floor(d.x * width - w / 2 + 0.5), floor(d.y * height - h / 2 + 0.5)
    if fit:
        x, y = max(0, min(width - w, x)), max(0, min(height - h, y))
    return x, y, w, h


@lru_cache(maxsize=512)
def bounds(path, modified):
    with Image.open(path) as im:
        # Do not treat transparent margins or faint resampling noise as packaging.
        alpha = im.convert("RGBA").getchannel("A")
        box = alpha.point(lambda n: 255 if n >= 8 else 0).getbbox() or alpha.getbbox()
        return im.size, box


def measure(item, product, d, fit):
    width, height = item.target
    short = min(item.actual or item.target)
    if item.actual != item.target:
        item.add(0, "成品像素与目标尺寸不同，建议重新生成这一张。")
    if short < rules.min_short:
        item.add(1, f"短边仅 {short} px，建议核对投放所需分辨率。")
    try:
        path = location(product)
        size, box = bounds(path, path.stat().st_mtime_ns)
    except (OSError, KeyError, TypeError, Image.DecompressionBombError):
        item.add(0, "缺少可读取的商品素材，无法复核主体位置。")
        return
    if not box:
        item.add(0, "未发现可见商品，请检查修边。")
        return
    x, y, w, h = geometry(size, d, width, height, fit)
    sx, sy = w / size[0], h / size[1]
    l, t, r, b = box
    left, top, right, bottom = x + l * sx, y + t * sy, x + r * sx, y + b * sy
    edges = (left, top, width - right, height - bottom)
    clipped = "、".join(side for side, gap in zip("左上右下", edges) if gap < -0.01)
    if clipped:
        item.add(0, f"商品超出画布{clipped}侧，建议缩小或居中。")
    elif min(edges) < min(width, height) * rules.margin:
        item.add(2, "商品贴近画面边缘，建议增加留白。")
    if fit and (x, y, w, h) != geometry(size, d, width, height, False):
        item.add(2, "为保留商品全貌，批量适配已调整位置或缩放，请核对。")
    item.fill = round(max(right - left, bottom - top) / min(width, height), 4)
    item.center = (
        round((left + right) / (2 * width), 4),
        round((top + bottom) / (2 * height), 4),
    )
    if item.fill < rules.min_fill:
        item.add(1, "主体偏小，建议放大以便看清包装。")
    elif item.fill > rules.max_fill and not clipped:
        item.add(2, "主体占比较高，可适当缩小。")
    if max(sx, sy) > rules.upscale:
        item.add(1, f"商品图放大到原始像素的 {max(sx, sy):.1f} 倍，请核对小字清晰度。")


def compare(checks):
    groups = defaultdict(list)
    for item in checks:
        if not item.failure:
            groups[item.target].append(item)
    for group in groups.values():
        if len(group) < 2:
            continue
        counts = Counter(i.background for i in group)
        typical, n = counts.most_common(1)[0]
        measured = [i for i in group if i.center is not None]
        if len(measured) > 1:
            cx, cy, fill = [
                median(values)
                for values in zip(*[(*i.center, i.fill) for i in measured])
            ]
        for item in group:
            item.compared = True
            if len(counts) > 1 and (n <= len(group) / 2 or item.background != typical):
                item.series_issues.append("背景")
                item.add(2, "同规格使用了不同背景，若为单款特意设置可保留。")
            if item.center and len(measured) > 1:
                # For two products compare their gap, not half the gap to the midpoint.
                factor = 2 if len(measured) == 2 else 1
                if (
                    max(abs(item.center[0] - cx), abs(item.center[1] - cy)) * factor
                    > rules.center_delta
                ):
                    item.series_issues.append("中心")
                    item.add(1, "与同规格系列相比，主体中心位置有偏差。")
                if abs(item.fill - fill) * factor > rules.fill_delta:
                    item.series_issues.append("占比")
                    item.add(2, "与同规格系列相比，主体大小有差异。")
    for item in checks:
        item.hints.sort(key=lambda h: levels.index(h.level))


def report_text(review):
    done = sum(not i.failure for i in review.checks)
    lines = [
        f"{review.title} · 版本 {review.version}",
        f"计划 {len(review.checks)} 张，实交 {done} 张，缺 {len(review.checks) - done} 张",
        "本机规则提示，仅供参考。AI 质检未启用，请人工核对包装文字、颜色、边缘和光影。",
        f"体验阈值：短边 {rules.min_short} px，主体长边占画布短边 {rules.min_fill:.0%}–{rules.max_fill:.0%}，边距 {rules.margin:.1%}，放大 {rules.upscale} 倍。系列中心偏差 {rules.center_delta:.0%}，占比差 {rules.fill_delta:.0%}。",
    ]
    missing = [i for i in review.checks if i.failure]
    if missing:
        lines.extend(["", "未完整交付 · 缺项清单"])
        lines.extend(
            f"{i.sku} · {i.target[0]} × {i.target[1]} · {i.failure}" for i in missing
        )
    lines.extend(["", "逐张检查"])
    for i in review.checks:
        lines.extend(["", f"{i.sku} · {i.target[0]} × {i.target[1]}"])
        if i.failure:
            lines.append("未交付 · " + i.failure)
        else:
            lines.append(
                f"实测 {i.actual[0]} × {i.actual[1]} px"
                + (f" · 主体占比 {i.fill:.0%}" if i.fill is not None else "")
            )
            lines.append(
                "保护区保真 · "
                + (i.fidelity.summary() if i.fidelity else "未设置保护区")
            )
            lines.extend(f"{h.level} · {h.text}" for h in i.hints)
            if not i.hints:
                lines.append("未触发本地规则")
    return "\n".join(lines) + "\n"
