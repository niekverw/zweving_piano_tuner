"""Sign up, sign in and out, change the password.

Hashing takes memory and time on purpose: two at once, off the event loop, and no thread waits for its turn."""
import asyncio
import hmac

import anyio
import anyio.to_thread
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy.exc import IntegrityError

from .. import access, accounts, limits
from ..database import SessionLocal
from ..models import User
from ..schemas import Credentials, DetailResponse, MeResponse, PasswordChange

router = APIRouter()

WRONG = "Wrong username or password."
TAKEN = "That username is taken."
_limiters: dict = {}


async def _hashing(work, *args):
    loop = asyncio.get_running_loop()
    if loop not in _limiters:
        _limiters.clear()
        _limiters[loop] = anyio.CapacityLimiter(2)
    return await anyio.to_thread.run_sync(work, *args, limiter=_limiters[loop])


def _refuse(why: str | None) -> None:
    if why:
        raise HTTPException(status_code=422, detail=why)


@router.get("/me", response_model=MeResponse)
def me(user: User | None = Depends(access.current_user)):
    return {"username": user.username if user else None}


@router.post("/account", response_model=MeResponse)
async def sign_up(data: Credentials, request: Request, response: Response):
    name = accounts.username_of(data.username)
    _refuse(accounts.refusal(name, data.password))

    def check_free():
        with SessionLocal() as db:
            if db.query(User.id).filter(User.username == name).first():
                raise HTTPException(status_code=409, detail=TAKEN)
            limits.check_new_account(db)

    await anyio.to_thread.run_sync(check_free)
    limits.count_sign_up(limits.client_of(request))

    def create():
        password_hash = accounts.hash_password(data.password)
        with SessionLocal() as db:
            user = User(username=name, password_hash=password_hash)
            db.add(user)
            try:
                db.flush()
            except IntegrityError:
                raise HTTPException(status_code=409, detail=TAKEN)
            token = accounts.start_session(db, user.id, access.token_of(request))
            db.commit()
            return token, accounts.device_mark(password_hash)

    _signed_in(request, response, *await _hashing(create))
    return {"username": name}


def _signed_in(request: Request, response: Response, token: str, mark: str) -> None:
    access.set_cookie(request, response, token)
    access.set_device(request, response, mark)


class _Try:
    """One try of a password: counted before it is looked at, taken back when right."""

    def __init__(self, request: Request, name: str):
        self.name, self.client = name, limits.client_of(request)
        self.mark = request.cookies.get(access.device_name(request), "")
        limits.count_password_try(self.client)

    def user_id(self, password: str) -> int | None:
        """The id of the user with this password.  In the hashing thread; no connection is held while hashing."""
        with SessionLocal() as db:
            found = db.query(User.id, User.password_hash).filter(User.username == self.name).first()
        stored = found.password_hash if found else None
        known = stored is not None and hmac.compare_digest(self.mark.encode(), accounts.device_mark(stored).encode())
        counted = limits.count_account_try(self.name, self.client, known)
        if not accounts.password_matches(password[:accounts.MAX_PASSWORD + 1], stored):
            return None
        limits.password_was_right(self.client, self.name, counted)
        return found.id


@router.post("/login", response_model=MeResponse)
async def sign_in(data: Credentials, request: Request, response: Response):
    name = accounts.username_of(data.username)[:64]
    attempt = _Try(request, name)

    def work():
        user_id = attempt.user_id(data.password)
        if user_id is None:
            raise HTTPException(status_code=401, detail=WRONG)
        with SessionLocal() as db:
            token = accounts.start_session(db, user_id, access.token_of(request))
            mark = accounts.device_mark(db.get(User, user_id).password_hash)
            db.commit()
            return token, mark

    _signed_in(request, response, *await _hashing(work))
    return {"username": name}


@router.delete("/login", response_model=DetailResponse)
def sign_out(request: Request, response: Response):
    with SessionLocal() as db:
        accounts.end_session(db, access.token_of(request))
        db.commit()
    access.set_cookie(request, response, None)
    return {"detail": "Signed out"}


@router.put("/account/password", response_model=DetailResponse)
async def change_password(data: PasswordChange, request: Request, response: Response,
                          user: User = Depends(access.current_user)):
    user_id, name = user.id, user.username
    _refuse(accounts.password_refusal(data.new_password))
    attempt = _Try(request, name)

    def work():
        if attempt.user_id(data.current_password) != user_id:
            raise HTTPException(status_code=403, detail="The current password is wrong.")
        password_hash = accounts.hash_password(data.new_password)
        with SessionLocal() as db:
            db.get(User, user_id).password_hash = password_hash
            accounts.end_all_sessions(db, user_id)
            token = accounts.start_session(db, user_id, None)
            db.commit()
            return token, accounts.device_mark(password_hash)

    _signed_in(request, response, *await _hashing(work))
    return {"detail": "Password changed; every other browser is signed out."}
