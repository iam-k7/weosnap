from typing import Annotated

from fastapi import Depends, FastAPI

from .auth import User, current_user

app = FastAPI(title="WeoSnap agent", version="0.1.0")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/v1/me")
def me(user: Annotated[User, Depends(current_user)]) -> User:
    """Smoke test for auth: every agent route will depend on current_user the same way."""
    return user
