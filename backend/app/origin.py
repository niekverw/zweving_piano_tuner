"""Refuses writes that another web page makes a browser send: not a page someone happens to visit, on their behalf.
(Who may save what: app/access.py.)"""
import os
import re

from fastapi import HTTPException, Request

PUBLIC_ORIGIN = os.getenv("PUBLIC_ORIGIN", "").rstrip("/")   # e.g. https://piano.example.com; empty: this computer only
DEV_ORIGIN = "http://localhost:5182"    # `npm run dev`, which passes /api on to port 5180


def _ours(request: Request) -> bool:
    """A browser names the page that sends a writing request.  A subdomain of ours is another page (SameSite does not
    know that), and so is one that resolves its own name to 127.0.0.1: over plain http only these two names count."""
    origin, host = request.headers.get("origin"), request.headers.get("host", "")
    if origin is None:                  # no page named: not a browser, or one that says where it comes from like this
        return request.headers.get("sec-fetch-site") in (None, "same-origin", "none")
    return (origin != "" and origin in (PUBLIC_ORIGIN, DEV_ORIGIN)) or (
        origin == f"http://{host}" and re.fullmatch(r"(localhost|127\.0\.0\.1)(:\d+)?", host) is not None)


def not_from_another_site(request: Request) -> None:
    """For the recordings: the app plays them; another website may not embed or link to them."""
    if request.headers.get("sec-fetch-site") == "cross-site":
        raise HTTPException(status_code=403, detail="This request came from another web page")


def same_origin_only(request: Request) -> None:
    """Runs before every route."""
    if request.method not in ("GET", "HEAD", "OPTIONS") and not _ours(request):
        raise HTTPException(status_code=403, detail="This request came from another web page")
