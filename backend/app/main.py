import math
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from starlette.datastructures import MutableHeaders
from .access import guard
from .origin import same_origin_only
from .database import engine, SessionLocal
from .schema_check import prepare_schema
from .recovery import drop_leftover_takes, recover_interrupted_work
from .routers import accounts, sessions, recordings, analysis, profiles, methods, tuning_progress, trying
from .schemas import HealthResponse


@asynccontextmanager
async def lifespan(app: FastAPI):
    prepare_schema(engine)        # never alters a table; refuses to start when one of ours is incomplete
    db = SessionLocal()
    try:
        recover_interrupted_work(db)
        drop_leftover_takes(db)
    finally:
        db.close()
    yield


# No CORS headers: the frontend is served from the same address.  No documentation pages (their scripts come from
# elsewhere); /openapi.json is what `npm run gen:api` reads.
app = FastAPI(title="Zweving API", lifespan=lifespan, dependencies=[Depends(same_origin_only), Depends(guard)],
              docs_url=None, redoc_url=None)


class NotKept:
    """What the API answers depends on who asks: no cache, shared or the browser's own, keeps it.  A route that says
    something else itself keeps that."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        async def marked(message):
            if message["type"] == "http.response.start":
                MutableHeaders(scope=message).setdefault("Cache-Control", "private, no-store")
            await send(message)
        await self.app(scope, receive, marked)


app.add_middleware(NotKept)


def _json_safe(value):
    if isinstance(value, str):
        return value.encode("utf-8", "replace").decode("utf-8")
    if isinstance(value, float) and not math.isfinite(value):
        return str(value)
    if isinstance(value, dict):
        return {_json_safe(k): _json_safe(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_json_safe(v) for v in value]
    return value


@app.exception_handler(RequestValidationError)
async def invalid_request(request: Request, exc: RequestValidationError):
    """FastAPI's own answer, but what the request sent is echoed in a form JSON can hold: a NaN as a number, or
    half a surrogate pair, turned the 422 into a 500."""
    return await request_validation_exception_handler(request, RequestValidationError(_json_safe(exc.errors())))


app.include_router(accounts.router, prefix="/api", tags=["account"])
app.include_router(trying.router, prefix="/api", tags=["try"])
app.include_router(sessions.router, prefix="/api/sessions", tags=["sessions"])
app.include_router(recordings.router, prefix="/api", tags=["recordings"])
app.include_router(analysis.router, prefix="/api", tags=["analysis"])
app.include_router(tuning_progress.router, prefix="/api", tags=["tuning progress"])
app.include_router(profiles.router, prefix="/api/profiles", tags=["profiles"])
app.include_router(methods.router, prefix="/api/methods", tags=["methods"])


@app.get("/api/health", response_model=HealthResponse)
def health():
    return {"status": "ok"}
