from collections.abc import AsyncIterator
from typing import Annotated

import httpx
from fastapi import Depends, Header, HTTPException, status
from pydantic import BaseModel

from .config import Settings, get_settings


class User(BaseModel):
    id: str
    email: str | None = None


async def http_client() -> AsyncIterator[httpx.AsyncClient]:
    async with httpx.AsyncClient(timeout=5.0) as client:
        yield client


async def current_user(
    settings: Annotated[Settings, Depends(get_settings)],
    client: Annotated[httpx.AsyncClient, Depends(http_client)],
    authorization: Annotated[str | None, Header()] = None,
) -> User:
    """Verify the caller's Supabase access token with Supabase Auth (like getUser(), never trust the JWT alone)."""
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Please sign in again.")
    token = authorization[7:].strip()
    try:
        res = await client.get(
            f"{settings.supabase_url}/auth/v1/user",
            headers={"apikey": settings.supabase_publishable_key, "Authorization": f"Bearer {token}"},
        )
    except httpx.HTTPError:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Sign-in check is unavailable. Please try again.")
    if res.status_code != 200:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Please sign in again.")
    data = res.json()
    return User(id=data["id"], email=data.get("email"))
