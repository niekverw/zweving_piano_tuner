"""What keeps one of us, or a script, from filling the disk, the memory or the queue, or from guessing passwords.
The request rate and the number of requests at once are nginx's (docker/nginx.conf).  Counts are kept in memory."""
import ipaddress
import threading
import time

from fastapi import HTTPException, Request
from sqlalchemy.orm import Session

from .models import PianoSession, User
from .storage import session_bytes

# as WAV a piano took 25-35 MB (at most about 120 MB; FLAC takes less) and 0.5 MB in the database
MAX_PIANOS = 500
MAX_PIANOS_PER_USER = 50
MAX_BYTES = 20 * 1024 ** 3          # all recordings together: some 600 usual pianos
MAX_BYTES_PER_USER = 3 * 1024 ** 3
MAX_UPLOAD_BYTES = 4 * 1024 ** 2    # a take of the app is 4 s of 16-bit mono: under 2 MB even at 192 kHz
MAX_UPLOAD_SECONDS = 15
MAX_USERS = 1000

# jobs waiting or running: (of one client, of everyone)
QUEUES = {"analysis": (100, 300),   # new takes; analysing again is not counted (routers/recordings.py)
          "curve": (30, 100),
          "try": (3, 10)}           # each holds a connection while it waits
# (number, seconds).  Passwords may be short, so wrong ones are counted twice: per address, and per account over all
# addresses.  The account's count is for browsers that never signed in to it: its user keeps signing in (the device
# mark, app/accounts.py; and the local port).  A list of 1000 common passwords takes a month of this.
PASSWORD_TRIES = ((10, 15 * 60),)                   # wrong ones from one address
ACCOUNT_TRIES = ((10, 60 * 60), (30, 24 * 60 * 60))  # wrong ones for one account
SIGN_UPS = ((5, 60 * 60),)                          # of one address
ALL_SIGN_UPS = ((30, 60 * 60),)
MAX_COUNTED = 20_000

_used: list = [float("-inf"), 0, {}]    # when the recordings were last added up; all bytes; bytes per user
_jobs: dict = {}                        # (queue, client) -> number
_tries: dict = {}                       # (what, client or account) -> times
_lock = threading.Lock()


def reset() -> None:
    _used[:] = float("-inf"), 0, {}
    _jobs.clear()
    _tries.clear()


def client_of(request: Request) -> str:
    """nginx sets the header: the address Cloudflare names on the public port, "local" on the local one.  One
    IPv6 connection has a whole /64 to take addresses from."""
    given = request.headers.get("x-piano-client") or "unknown"
    try:
        address = ipaddress.ip_address(given)
    except ValueError:
        return given[:45]
    return str(ipaddress.ip_network(f"{address}/64", strict=False)) if address.version == 6 else str(address)


def _count(what: str, who: str, rules: tuple, detail: str = "Too many tries.  Wait a while and try again.") -> None:
    with _lock:
        now = time.monotonic()
        longest = max(seconds for _, seconds in rules)
        times = [t for t in _tries.get((what, who), []) if now - t < longest]
        if any(sum(now - t < seconds for t in times) >= number for number, seconds in rules):
            _tries[what, who] = times
            raise HTTPException(status_code=429, detail=detail)
        _tries[what, who] = times + [now]
        if len(_tries) > MAX_COUNTED:       # someone trying many names: the busiest counts are the ones that matter
            for key in sorted(_tries, key=lambda k: len(_tries[k]))[:MAX_COUNTED // 2]:
                del _tries[key]


def _take_back(what: str, who: str) -> None:
    with _lock:
        if _tries.get((what, who)):
            _tries[what, who].pop()


def count_password_try(client: str) -> None:
    """Counted before the password is looked at, so that tries sent at once count too."""
    _count("password", client, PASSWORD_TRIES)


def count_account_try(name: str, client: str, known_device: bool) -> bool:
    """True when it counted.  Names that do not exist are counted like the others."""
    if known_device or client == "local":
        return False
    _count("account", name, ACCOUNT_TRIES,
           "Too many wrong passwords for this account.  Sign in from a browser that has signed in before, or wait.")
    return True


def password_was_right(client: str, name: str, counted: bool) -> None:
    _take_back("password", client)
    if counted:
        _take_back("account", name)


def count_sign_up(client: str) -> None:
    _count("sign-up", client, SIGN_UPS)
    _count("sign-ups", "", ALL_SIGN_UPS)


def reserve(queue: str, client: str, number: int = 1) -> None:
    mine, everyone = QUEUES[queue]
    if (_jobs.get((queue, client), 0) + number > mine
            or sum(n for (q, _), n in _jobs.items() if q == queue) + number > everyone):
        raise HTTPException(status_code=429, detail="The app is too busy to calculate this now.  Try again soon.")
    _jobs[queue, client] = _jobs.get((queue, client), 0) + number


def release(queue: str, client: str, number: int = 1) -> None:
    left = _jobs.pop((queue, client), 0) - number
    if left > 0:
        _jobs[queue, client] = left


def check_new_account(db: Session) -> None:
    if db.query(User.id).count() >= MAX_USERS:
        raise HTTPException(status_code=507, detail="This site has as many accounts as it can hold.")


def check_new_piano(db: Session, user_id: int) -> None:
    if db.query(PianoSession.id).filter(PianoSession.user_id == user_id).count() >= MAX_PIANOS_PER_USER:
        raise HTTPException(status_code=507, detail=f"You have {MAX_PIANOS_PER_USER} pianos, the most one account "
                                                    "can hold.  Delete one first.")
    if db.query(PianoSession.id).count() >= MAX_PIANOS:
        raise HTTPException(status_code=507, detail="This site has as many pianos as it can hold.")


def check_upload_room(db: Session, size: int, user_id: int) -> None:
    """Counts the upload as stored.  The files are added up once a minute: there can be tens of thousands."""
    if time.monotonic() - _used[0] > 60:
        per_user: dict = {}
        total = 0
        for piano_id, owner in db.query(PianoSession.id, PianoSession.user_id):
            taken = session_bytes(piano_id)
            total += taken
            per_user[owner] = per_user.get(owner, 0) + taken
        _used[:] = time.monotonic(), total, per_user
    if _used[1] + size > MAX_BYTES:
        raise HTTPException(status_code=507, detail="The space for recordings is full.  Nothing was saved.")
    if _used[2].get(user_id, 0) + size > MAX_BYTES_PER_USER:
        raise HTTPException(status_code=507, detail="The space for your recordings is full.  Nothing was saved.")
    _used[1] += size
    _used[2][user_id] = _used[2].get(user_id, 0) + size
