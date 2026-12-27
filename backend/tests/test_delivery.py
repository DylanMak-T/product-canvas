"""Real local composition, snapshot isolation and delivery. No model requests."""

import io
import json
import zipfile
from uuid import uuid4

import pytest
from PIL import Image

from app import batches
from app.main import Draft, save, studio
from app.series import Placement, Region, Series
from app.store import Problem, transaction


def test_complete_bundle_matches_submitted_revision():
    marked = Region(left=0.15, top=0.45, right=0.85, bottom=0.61)
    d = save(
        Draft(
            series=Series(
                items=[Placement(product="lime")], areas={"berry": [marked]}
            )
        )
    )
    order = batches.Order(
        version=d.version,
        confirmed=True,
        products=["berry", "lime"],
        sizes=[(1024, 1024), (601, 812)],
        token=str(uuid4()),
    )
    with transaction() as c:
        batch = batches.submit(c, d, order)["id"]
    assert batches.process_one()
    d.series.areas.clear()
    d.title = "另一版本"
    save(d)
    for _ in range(3):
        assert batches.process_one()
    assert not batches.process_one()
    assert studio().draft.title == "另一版本"
    with zipfile.ZipFile(batches.archive(batch, False, 4)) as archive:
        assert archive.testzip() is None
        manifest = json.loads(archive.read("交付清单.json"))
        assert manifest["版本"] == order.version
        assert manifest["完整交付"] and manifest["实交"] == 4
        assert len(set(archive.namelist())) == 6
        expected = {(sku, size) for sku in order.products for size in order.sizes}
        for row in manifest["项目"]:
            with Image.open(io.BytesIO(archive.read(row["文件"]))) as png:
                expected.remove((row["商品ID"], png.size))
                assert list(png.size) == row["尺寸"]
            check = row["本地质检"]["保护区保真"]
            if row["商品ID"] == "berry":
                assert check["已比像素"] > 0 and check["差异像素"] == 0
            else:
                assert check["结论"] == "未设置保护区"
        assert not expected
    assert Image.open(io.BytesIO(batches.difference_image(batch, 1))).size == (
        1024,
        1024,
    )


def test_missing_output_retries_only_the_missing_image():
    d = save(Draft())
    order = batches.Order(
        version=d.version,
        confirmed=True,
        products=[d.product],
        sizes=[(1024, 1024), (321, 250)],
        token=str(uuid4()),
    )
    with transaction() as c:
        batch = batches.submit(c, d, order)["id"]
    assert batches.process_one() and batches.process_one()
    good = batches.output_path({"batch": batch, "seq": 1})
    missing = batches.output_path({"batch": batch, "seq": 2})
    stamp = good.stat().st_mtime_ns
    missing.unlink()
    with pytest.raises(Problem, match="变化"):
        batches.archive(batch, False, 2)
    with transaction() as c:
        assert batches.retry(c, batch, 2)["done"] == 1
    assert batches.process_one()
    assert missing.is_file() and good.stat().st_mtime_ns == stamp
    assert not batches.process_one()
    with zipfile.ZipFile(batches.archive(batch, False, 2)) as z:
        assert json.loads(z.read("交付清单.json"))["完整交付"]


def test_offline_studio_has_no_quote_or_payment():
    save(Draft(prompt="旧版内容"))
    response=studio().model_dump()
    assert set(response)=={"draft","assets"}
    assert "prompt" not in response["draft"]


def test_same_size_series_labels_and_missing_files():
    from app.quality import Check, compare

    rows = [
        Check(
            seq=n,
            sku=str(n),
            product=str(n),
            background="white" if n == 1 else "blue",
            target=(800, 800) if n < 5 else (800, 801),
            center=(0.2 if n == 1 else 0.5, 0.5),
            fill=0.3 if n == 1 else 0.6,
            failure="缺失" if n == 4 else "",
        )
        for n in range(1, 6)
    ]
    compare(rows)
    assert rows[0].record()["系列差异"] == ["背景", "中心", "占比"]
    assert all(not i.series_issues for i in rows[1:])
    assert [i.compared for i in rows] == [True, True, True, False, False]


def test_partial_download_matches_exact_reviewed_files():
    d = save(Draft())
    with transaction() as c:
        key = batches.submit(
            c,
            d,
            batches.Order(
                version=d.version,
                confirmed=True,
                products=[d.product],
                sizes=[(1024, 1024), (240, 300)],
                token=str(uuid4()),
            ),
        )["id"]
    assert batches.process_one() and batches.process_one()
    batches.output_path({"batch": key, "seq": 2}).unlink()
    review, _ = batches.inspect_batch(key)
    assert review.checks[1].failure
    with pytest.raises(Problem, match="确认"):
        batches.archive(key, False, 1)
    with pytest.raises(Problem, match="变化"):
        batches.archive(key, True, 1, "1")
    with zipfile.ZipFile(batches.archive(key, True, 1, "2")) as z:
        data = json.loads(z.read("交付清单.json"))
        assert not data["完整交付"] and data["实交"] == data["缺项数"] == 1
        assert data["项目"][1]["文件"] is None
        assert "缺项清单" in z.read("质检报告.txt").decode()
    batches.output_path({"batch": key, "seq": 1}).unlink()
    batches.inspect_batch(key)
    assert all(i.failure for i in batches.inspect_batch(key)[0].checks)
    with pytest.raises(Problem):
        batches.archive(key, True, 0, "1,2")


def test_export_does_not_copy_source_metadata():
    from PIL.PngImagePlugin import PngInfo
    from app.images import save_asset
    from app.main import Approved, export

    raw = io.BytesIO()
    meta = PngInfo()
    meta.add_text("Author", "private-test-marker")
    image = Image.new("RGBA", (80, 100), "navy")
    image.putpixel((0, 0), (0, 0, 0, 0))
    image.save(raw, "PNG", pnginfo=meta)
    product = save_asset(raw.getvalue(), "sample.png", "product", "upload")
    background = save_asset(raw.getvalue(), "backdrop.png", "background", "upload")
    d = save(Draft(product=product["id"], background=background["id"]))
    result = export(Approved(version=d.version, confirmed=True))
    with zipfile.ZipFile(io.BytesIO(result.body)) as archive:
        for name in archive.namelist():
            assert b"private-test-marker" not in archive.read(name)
