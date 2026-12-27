import io, zipfile
from pathlib import Path
from unittest.mock import patch
from PIL import Image
from pydantic import ValidationError
import pytest

from app.main import Draft, save, Approved, export
from app.store import Problem, transaction, query
from app.images import decode



def test_preserve_product_alpha():
    raw = Path("presets/berry.png").read_bytes()
    assert decode(raw, "a.png", True).getchannel("A").getextrema() == (0, 255)


@pytest.mark.parametrize("name", ["../x.png", "1.jpg", "x.jpg.png", "a.pdf"])
def test_wrong_type_or_path(name):
    with pytest.raises(Problem):
        decode(b"not-a-picture", name, True)


def test_no_opaque_product():
    raw = io.BytesIO()
    Image.new("RGB", (100, 120)).save(raw, "PNG")
    with pytest.raises(Problem):
        decode(raw.getvalue(), "a.png", True)


def test_bad_draft():
    with pytest.raises(ValidationError):
        Draft(scale=2)


def test_conflict():
    assert save(Draft()).version == 1
    with pytest.raises(Problem):
        save(Draft(title="不应覆盖"))


def test_bundle():
    version = save(Draft()).version
    result = export(Approved(version=version, confirmed=True))
    with zipfile.ZipFile(io.BytesIO(result.body)) as z:
        assert len(z.namelist()) == 2 and "交付清单.json" in z.namelist()
        assert Image.open(io.BytesIO(z.read(z.namelist()[0]))).size == (1024, 1024)


@pytest.mark.parametrize("route",["/quotes","/jobs","/jobs/{key}","/jobs/{key}/confirm"])
def test_paid_operations_are_not_registered(route):
    from app.main import app
    assert "/api/v1"+route not in [r.path for r in app.routes]


def test_edge_removal_preserves_enclosed_white_label():
    from PIL import ImageDraw
    from app.images import cut_white

    img = Image.new("RGBA", (120, 120), "white")
    ImageDraw.Draw(img).rectangle((20, 20, 100, 100), outline="navy", width=8)
    assert cut_white(img) == "已去白底"
    assert img.getpixel((0, 0))[3] == 0
    assert img.getpixel((60, 60))[3] == 255


def test_batch_snapshot_and_individual_retry():
    from app import batches
    from app.series import Series, Placement
    from app.store import rows
    from uuid import uuid4

    d = save(Draft(series=Series(items=[Placement(product="lime", background="scene3")])))
    order = batches.Order(
        version=d.version, confirmed=True, products=["berry", "lime"],
        sizes=[(1024, 1024), (601, 812)], token=str(uuid4())
    )
    with transaction() as c:
        b = batches.submit(c, d, order)
        assert b["total"] == 4
        assert batches.submit(c, d, order)["id"] == b["id"]
    d.background = "scene1"
    save(d)
    with transaction() as c:
        entries = rows(c, "SELECT * FROM outputs WHERE batch=:id ORDER BY seq", id=b["id"])
        assert all(Placement.model_validate_json(r["placement"]).background == "scene0" for r in entries)
        query(c, """UPDATE outputs SET status=CASE WHEN seq<3 THEN 'failed' ELSE 'done' END
                   WHERE batch=:id""", id=b["id"])
        result = batches.retry(c, b["id"], 2)
        assert (result["done"], result["failed"]) == (2, 1)
        assert result["issues"][0]["seq"] == 1


def test_review_transparent_padding_and_auto_fit(tmp_path):
    from app.quality import Check, measure
    from app.series import Placement

    product = Image.new("RGBA", (100, 100))
    product.paste("blue", (30, 10, 70, 90))
    path = tmp_path / "sample.png"
    product.save(path)

    def inspect(x, fit):
        item = Check(seq=1, sku="a", product="a", background="bg",
                     target=(1000, 1000), actual=(1000, 1000))
        with patch("app.quality.location", return_value=path):
            measure(item, {}, Placement(x=x, scale=1), fit)
        return item

    edge = inspect(0.25, False)
    assert edge.fill == 0.8 and not any(h.level == "严重" for h in edge.hints)
    assert any("超出画布左侧" in h.text for h in inspect(0.1, False).hints)
    adapted = inspect(0.1, True)
    assert any("批量适配" in h.text for h in adapted.hints)
    assert not any(h.level == "严重" for h in adapted.hints)


def test_series_review_compares_only_matching_sizes():
    from app.quality import Check, compare

    items = [
        Check(seq=i,sku=str(i),product=str(i),background=bg,center=(x,0.5),
              fill=0.6,target=(width,1024),actual=(width,1024))
        for i,(bg,x,width) in enumerate([
            ("a",0.5,1024), ("a",0.51,1024), ("b",0.8,1024), ("c",0.1,720)
        ],1)
    ]
    compare(items)
    assert not items[0].hints and not items[1].hints
    assert [h.level for h in items[2].hints] == ["一般","优化"]
    assert not items[3].compared and not items[3].hints


def test_review_and_partial_manifest_match():
    import json
    from uuid import uuid4
    from app import batches

    d = save(Draft())
    order = batches.Order(version=d.version, confirmed=True, products=["berry"],
                          sizes=[(1024,1024),(640,480)],token=str(uuid4()))
    with transaction() as c:
        key = batches.submit(c,d,order)["id"]
        query(c, "UPDATE outputs SET status='done' WHERE batch=:id", id=key)
    path = batches.output_path({"batch": key, "seq": 1})
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.new("RGB",(800,800)).save(path)
    review,_ = batches.inspect_batch(key)
    assert review.checks[0].actual == (800,800)
    assert review.checks[0].hints[0].level == "严重"
    assert review.checks[1].failure
    with pytest.raises(Problem):
        batches.archive(key, False)
    with zipfile.ZipFile(batches.archive(key, True, 1)) as package:
        report = json.loads(package.read("交付清单.json"))
        assert report["实交"] == 1 and not report["完整交付"]
        assert report["项目"][0]["本地质检"]["实测像素"] == [800,800]
        assert report["项目"][1]["文件"] is None
        assert "缺 1 张" in package.read("质检报告.txt").decode()
