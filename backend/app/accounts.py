"""Accounts: a username and a password, nothing else.  Passwords are kept as scrypt hashes, sessions as the hash of a
random token.  The command line (./run.sh) is the way back in for a forgotten password: the app has no way out to send
mail.

    python -m app.accounts add-user <username>         # the password is read from standard input
    python -m app.accounts reset-password <username>
    python -m app.accounts give-pianos <username>      # every piano without a user
"""
import base64
import hashlib
import hmac
import re
import secrets
import sys
from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from .database import SessionLocal
from .models import LoginSession, PianoSession, User

SESSION_DAYS = 30
SESSIONS_PER_USER = 10              # signing in on an eleventh browser ends the oldest
MIN_PASSWORD, MAX_PASSWORD = 6, 128
USERNAME = re.compile(r"[a-z0-9][a-z0-9_.-]{2,29}")
# one of OWASP's scrypt settings: 32 MiB and some 0.2 s
N, R, P = 2 ** 15, 8, 3


def username_of(given: str) -> str:
    return given.strip().lower()


def refusal(name: str, password: str) -> str | None:
    """Why a new account cannot have this name and password."""
    if not USERNAME.fullmatch(name):
        return "A username has 3 to 30 letters, digits, dots, dashes or underscores, and starts with a letter or digit."
    return password_refusal(password)


def password_refusal(password: str) -> str | None:
    if not MIN_PASSWORD <= len(password) <= MAX_PASSWORD:
        return f"A password has {MIN_PASSWORD} to {MAX_PASSWORD} characters."
    return None


def _scrypt(password: str, salt: bytes, n: int, r: int, p: int) -> bytes:
    return hashlib.scrypt(password.encode(), salt=salt, n=n, r=r, p=p, maxmem=64 * 1024 ** 2, dklen=32)


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    encode = lambda b: base64.b64encode(b).decode()  # noqa: E731
    return f"scrypt${N}${R}${P}${encode(salt)}${encode(_scrypt(password, salt, N, R, P))}"


_NOBODY = f"scrypt${N}${R}${P}${'A' * 22}==${'A' * 43}="


def password_matches(password: str, stored: str | None) -> bool:
    """None (no such user) takes as long as a wrong password."""
    _, n, r, p, salt, digest = (stored or _NOBODY).split("$")
    given = _scrypt(password, base64.b64decode(salt), int(n), int(r), int(p))
    return hmac.compare_digest(given, base64.b64decode(digest)) and stored is not None


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def user_of(db: Session, token: str | None) -> User | None:
    if not token:
        return None
    return (db.query(User).join(LoginSession, LoginSession.user_id == User.id)
            .filter(LoginSession.token_hash == _token_hash(token), LoginSession.expires_at > datetime.utcnow()).first())


def start_session(db: Session, user_id: int, old_token: str | None) -> str:
    """Always a new token; whatever the browser came with ends.  The caller commits."""
    end_session(db, old_token)
    db.query(LoginSession).filter(LoginSession.expires_at <= datetime.utcnow()).delete()
    others = (db.query(LoginSession).filter(LoginSession.user_id == user_id)
              .order_by(LoginSession.expires_at.desc()).offset(SESSIONS_PER_USER - 1).all())
    for old in others:
        db.delete(old)
    token = secrets.token_urlsafe(32)
    db.add(LoginSession(token_hash=_token_hash(token), user_id=user_id,
                        expires_at=datetime.utcnow() + timedelta(days=SESSION_DAYS)))
    return token


def device_mark(password_hash: str) -> str:
    """Kept in a browser that signed in: its wrong tries do not count against the account (app/limits.py), so a
    stranger guessing cannot keep the user out.  Keyed with the password hash: a new password ends it."""
    return hmac.new(password_hash.encode(), b"piano-device", hashlib.sha256).hexdigest()


def end_session(db: Session, token: str | None) -> None:
    if token:
        db.query(LoginSession).filter(LoginSession.token_hash == _token_hash(token)).delete()


def end_all_sessions(db: Session, user_id: int) -> None:
    db.query(LoginSession).filter(LoginSession.user_id == user_id).delete()


def main(argv: list[str]) -> None:
    if len(argv) != 2 or argv[0] not in ("add-user", "reset-password", "give-pianos"):
        sys.exit("Usage: python -m app.accounts add-user|reset-password|give-pianos <username>")
    command, name = argv[0], username_of(argv[1])
    with SessionLocal() as db:
        user = db.query(User).filter(User.username == name).first()
        if command == "add-user":
            if user is not None:
                sys.exit(f"There is already a user '{name}'.")
            password = sys.stdin.readline().rstrip("\r\n")
            if why := refusal(name, password):
                sys.exit(why)
            db.add(User(username=name, password_hash=hash_password(password)))
            db.commit()
            print(f"Account {name} made.")
        elif user is None:
            sys.exit(f"There is no user '{name}'.")
        elif command == "give-pianos":
            count = db.query(PianoSession).filter(PianoSession.user_id.is_(None)).update({PianoSession.user_id: user.id})
            db.commit()
            print(f"{count} pianos given to {name}.")
        else:
            password = secrets.token_urlsafe(15)
            user.password_hash = hash_password(password)
            end_all_sessions(db, user.id)
            db.commit()
            print(f"New password of {name} (shown only now): {password}")


if __name__ == "__main__":
    main(sys.argv[1:])
