"""Pixel comparisons are independent of the queue, network and user's workspace."""

from io import BytesIO
from PIL import Image
from pydantic import ValidationError
import pytest


def test_comparison_detects_one_color_channel_and_preserves_original():
    from app.fidelity import compare_pixels
    from app.quality import Fidelity
    from app.series import Placement, Region

    original = Image.new("RGBA", (64, 64), (30, 50, 80, 255))
    actual = original.copy()
    actual.putpixel((15, 20), (31, 50, 80, 255))
    actual.putpixel((40, 40), (31, 50, 80, 255))
    box = Region(left=0, top=0, right=0.5, bottom=0.5)
    result = Fidelity(regions=[box, box])
    overlay = compare_pixels(
        actual, original, Placement(x=0.5, y=0.5, scale=1), False, result, True
    )
    assert (result.compared, result.changed, result.clipped) == (1024, 1, 0)
    assert Image.open(BytesIO(overlay)).getpixel((15, 20)) == (255, 0, 65, 255)
    assert actual.getpixel((15, 20)) == (31, 50, 80, 255)


def test_transparent_and_cropped_areas_cannot_pass():
    from app.fidelity import compare_pixels
    from app.quality import Fidelity
    from app.series import Placement, Region

    source = Image.new("RGBA", (64, 64), (20, 50, 100, 255))
    source.putpixel((50, 40), (20, 50, 100, 210))
    actual = Image.new("RGBA", (64, 64), (20, 50, 100, 255))
    f = Fidelity(regions=[Region(left=0, top=0, right=1, bottom=1)])
    compare_pixels(actual, source, Placement(x=0, y=0.5, scale=1), False, f, False)
    assert (f.excluded, f.clipped, f.compared, f.changed) == (1, 2048, 2047, 0)
    assert f.status != "保护区一致"


def test_absent_reference_and_empty_box(tmp_path):
    from app.fidelity import inspect_pixels
    from app.quality import Check
    from app.series import Placement, Region

    with pytest.raises(ValidationError):
        Region(left=0.5, top=0.1, right=0.5, bottom=0.8)
    check = Check(
        seq=1,
        sku="1",
        product="berry",
        background="scene0",
        target=(64, 64),
        actual=(64, 64),
    )
    frames = {"berry": [Region(left=0, top=0, right=1, bottom=1)]}
    inspect_pixels(check, Placement(), frames, tmp_path / "missing", None, fit=True)
    assert check.fidelity.unavailable
    assert check.fidelity.record()["差异像素"] is None
