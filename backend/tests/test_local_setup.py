import json
import pytest
from pydantic import ValidationError
from app import setup, main
from app.store import transaction, query


def test_no_install_on_skip():
    assert not setup.status().seen
    result = setup.update(setup.Choice(action="later"))
    assert result.seen and not result.folder and setup.status().state == "empty"


def test_client_cannot_supply_path():
    with pytest.raises(ValidationError):
        setup.Choice(action="choose", folder="/")
    with pytest.raises(ValidationError):
        setup.Choice(action="download")


def test_cancel_does_not_change_choice(monkeypatch):
    before = setup.status()
    monkeypatch.setattr(setup, "choose_folder", lambda: "")
    setup.update(setup.Choice(action="choose"))
    assert setup.status().seen == before.seen


def test_check_model_layout_and_stale_state(tmp_path, monkeypatch):
    model = tmp_path / "example"
    model.mkdir()
    monkeypatch.setattr(setup, "choose_folder", lambda: str(model))
    assert setup.update(setup.Choice(action="choose")).state == "incomplete"
    (model / "model_index.json").write_text(
        json.dumps({"_class_name": "Flux2KleinPipeline"})
    )
    assert "transformer" in setup.status().missing
    for sub in ("transformer", "text_encoder", "vae"):
        (model / sub).mkdir()
        (model / sub / "config.json").write_text("{}")
        (model / sub / "weights.safetensors").write_bytes(bytes(1025))
    for f in ("tokenizer/tokenizer.json", "scheduler/scheduler_config.json"):
        (model / f).parent.mkdir()
        (model / f).write_text("{}")
    assert setup.status().state == "recognized"
    assert str(tmp_path) not in setup.status().model_dump_json()
    model.rename(tmp_path / "moved")
    assert setup.status().state == "missing"


def test_preserve_existing_asset_and_hide_old_prompts():
    with transaction() as c:
        query(
            c,
            "INSERT INTO assets VALUES ('historic',:owner,'background','旧素材','api',0)",
        )
        query(
            c,
            "INSERT INTO drafts VALUES (:owner,1,:p)",
            p=json.dumps(dict(version=1, background="historic", prompt="旧文案")),
        )
    state = main.studio()
    assert state.draft.background == "historic"
    assert any(a.id == "historic" for a in state.assets)
    assert "旧文案" not in state.model_dump_json()
