import httpx
import pytest
from fastapi.testclient import TestClient

from app.auth import http_client
from app.config import Settings, get_settings
from app.main import app


def fake_auth(request: httpx.Request) -> httpx.Response:
    """Stands in for Supabase Auth; no network calls in tests."""
    assert request.url.path == "/auth/v1/user"
    assert request.headers["apikey"] == "test-key"
    if request.headers["authorization"] == "Bearer good-token":
        return httpx.Response(200, json={"id": "user-1", "email": "a@test.invalid"})
    return httpx.Response(401, json={"msg": "invalid JWT"})


def down(request: httpx.Request) -> httpx.Response:
    raise httpx.ConnectError("auth unreachable", request=request)


def client_with(handler) -> TestClient:
    async def mock_client():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as c:
            yield c

    app.dependency_overrides[get_settings] = lambda: Settings(
        supabase_url="https://example.supabase.co", supabase_publishable_key="test-key"
    )
    app.dependency_overrides[http_client] = mock_client
    return TestClient(app)


@pytest.fixture(autouse=True)
def clear_overrides():
    yield
    app.dependency_overrides.clear()


def test_health():
    assert TestClient(app).get("/health").json() == {"status": "ok"}


def test_me_requires_a_token():
    res = client_with(fake_auth).get("/v1/me")
    assert res.status_code == 401


def test_me_rejects_an_invalid_token():
    res = client_with(fake_auth).get("/v1/me", headers={"Authorization": "Bearer forged"})
    assert res.status_code == 401
    assert "forged" not in res.text


def test_me_returns_the_verified_user():
    res = client_with(fake_auth).get("/v1/me", headers={"Authorization": "Bearer good-token"})
    assert res.status_code == 200
    assert res.json() == {"id": "user-1", "email": "a@test.invalid"}


def test_auth_outage_is_a_clear_503():
    res = client_with(down).get("/v1/me", headers={"Authorization": "Bearer good-token"})
    assert res.status_code == 503
