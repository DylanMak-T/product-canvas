"""The app opens directly with no device check. Only its own local browser can access it."""

import pytest
from fastapi.testclient import TestClient
from app import main


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(main, "TICKET", "temporary")
    with TestClient(
        main.app, base_url="http://" + main.HOST + "/api/v1/", headers={"X-Studio": "1"}
    ) as c:
        yield c


def enter(client):
    assert client.post("session", json={"ticket": "temporary"}).status_code == 200


@pytest.mark.parametrize(
    "route",
    [
        "studio",
        "setup",
        "batches",
        "assets/berry",
        "batches/1/review",
        "batches/1/archive",
        "assets/berry/original",
    ],
)
def test_other_browser_has_no_access(client, route):
    assert client.get(route).status_code == 403


@pytest.mark.parametrize(
    "route", ["studio", "setup", "batches", "assets/berry", "assets/berry/original"]
)
def test_fresh_workspace_is_usable_without_registration(client, route, tmp_path):
    enter(client)
    assert client.get(route).status_code == 200
    assert not list(tmp_path.glob("*.productcanvas"))


@pytest.mark.parametrize(
    "method,route",
    [
        ("get", "activation"),
        ("post", "activation"),
        ("post", "quotes"),
        ("post", "jobs/old/confirm"),
        ("get", "jobs"),
        ("get", "jobs/old"),
    ],
)
def test_removed_routes(client, method, route):
    enter(client)
    assert client.request(method, route).status_code in (404, 405)


def test_session_is_automatic_and_single_use(client):
    enter(client)
    assert client.post("session", json={"ticket": "temporary"}).status_code == 403
    assert (
        client.get("studio", headers={"Origin": "https://example.org"}).status_code
        == 403
    )
    assert client.get("studio", headers={"Host": "example.org"}).status_code == 403


def test_no_model_or_license_needed_to_save_and_export(client):
    enter(client)
    draft = client.get("studio").json()["draft"]
    version = client.put("studio", json=draft).json()["version"]
    result = client.post("exports", json={"version": version, "confirmed": True})
    assert result.status_code == 200 and result.content.startswith(b"PK")
