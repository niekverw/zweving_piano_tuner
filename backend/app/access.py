"""Who may do what.  The one place that decides.

A piano belongs to a user.  Only that user saves to it: recordings, analyses, settings, tuning marks, deleting.
Everyone else, signed in or not, opens, plays, compares and tries everything, and nothing is saved.  Unless the piano
is private: then it does not exist for anyone else.  No admin, no exceptions; both ports are the same.

`guard` runs before every route.  A route that writes must have its rule in WRITES; without one it is refused, and
tests/test_accounts.py fails.  A route about one piano has `{session_id}` in its path: the guard then answers for a
private piano what it answers for one that is not there.  A route that gives pianos in any other way filters them
with `visible` itself (tests/test_private.py fails for a new route without `{session_id}` until someone has looked).
"""
import re

from fastapi import Depends, HTTPException, Request, Response
from sqlalchemy import or_
from sqlalchemy.orm import Session

from . import accounts
from .database import get_db
from .models import PianoSession, User

# (method, path of the route) -> rule
#   open       anyone; what it does saves nothing to anybody's piano
#   signed-in  any account
#   owner      the account the piano of the path belongs to
_SESSION = "/api/sessions/{session_id}"
_PIANO = "/api/{session_id}"
WRITES = {
    ("POST", "/api/account"): "open",           # sign up
    ("POST", "/api/login"): "open",
    ("DELETE", "/api/login"): "open",           # sign out
    ("PUT", "/api/account/password"): "signed-in",
    ("POST", "/api/try/{midi_note}"): "open",   # a take that is measured and forgotten
    ("POST", _PIANO + "/analysis/tuning-run"): "open",      # the route stores a run only on your own piano (is_mine)
    ("POST", "/api/sessions/"): "signed-in",
    ("PATCH", _SESSION): "owner",
    ("DELETE", _SESSION): "owner",
    ("DELETE", _SESSION + "/recordings"): "owner",
    ("POST", _PIANO + "/recordings/upload/{midi_note}"): "owner",
    ("POST", _PIANO + "/recordings/{midi_note}/analyze"): "owner",
    ("PUT", _PIANO + "/tuning-progress/{midi_note}/{string}"): "owner",
    ("DELETE", _PIANO + "/tuning-progress/{midi_note}/{string}"): "owner",
    ("DELETE", _PIANO + "/tuning-progress"): "owner",
}

SIGN_IN = "Sign in to save.  Without an account you can try everything, but nothing is kept."
NOT_YOURS = "This piano belongs to someone else: you can try everything on it, but nothing is saved."


def cookie_name(request: Request) -> str:
    """Over https (port 5183, as nginx says): __Host-, which only this host can set, not another subdomain.  Over http
    (localhost:5180) a browser would drop such a cookie.  Only the name that fits is ever read."""
    return "__Host-piano-session" if request.url.scheme == "https" else "piano-session"


def set_cookie(request: Request, response: Response, token: str | None) -> None:
    """None: remove it."""
    secure = request.url.scheme == "https"
    kwargs = dict(path="/", secure=secure, httponly=True, samesite="lax")
    if token is None:
        response.delete_cookie(cookie_name(request), **kwargs)
    else:
        response.set_cookie(cookie_name(request), token, max_age=accounts.SESSION_DAYS * 86400, **kwargs)


def device_name(request: Request) -> str:
    return cookie_name(request).replace("session", "device")


def set_device(request: Request, response: Response, mark: str) -> None:
    response.set_cookie(device_name(request), mark, max_age=365 * 86400, path="/", httponly=True, samesite="lax",
                        secure=request.url.scheme == "https")


def token_of(request: Request) -> str | None:
    return request.cookies.get(cookie_name(request))


def current_user(request: Request, db: Session = Depends(get_db, scope="function")) -> User | None:
    return accounts.user_of(db, token_of(request))


def is_mine(piano: PianoSession, user: User | None) -> bool:
    return user is not None and piano.user_id == user.id


def visible(user: User | None):
    """The pianos this person may know of, as a condition on PianoSession."""
    public = PianoSession.private.is_(False)
    return public if user is None else or_(public, PianoSession.user_id == user.id)


def guard(request: Request, db: Session = Depends(get_db, scope="function")) -> None:
    rule = "open"
    if request.method not in ("GET", "HEAD", "OPTIONS"):
        rule = WRITES.get((request.method, request.scope["route"].path))
        if rule is None:
            raise HTTPException(status_code=403, detail="Not allowed")
    given = request.path_params.get("session_id")
    if rule == "open" and given is None:
        return
    user = accounts.user_of(db, token_of(request))
    if rule != "open" and user is None:
        raise HTTPException(status_code=401, detail=SIGN_IN)
    if given is not None:
        piano = None
        if re.fullmatch(r"[0-9]{1,9}", given):      # written any other way, the route could read another number
            piano = db.query(PianoSession).filter(PianoSession.id == int(given), visible(user)).first()
        if piano is None:       # not there or private: one answer, before the route can say anything else
            raise HTTPException(status_code=404, detail="Session not found")
        if rule == "owner" and not is_mine(piano, user):
            raise HTTPException(status_code=403, detail=NOT_YOURS)
    # the connection goes back: held while the request waits for a thread, enough of them stopped every thread
    db.close()
