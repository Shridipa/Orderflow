import base64
import hashlib
import hmac
import json
import os
import sqlite3
import time
from pathlib import Path
from uuid import uuid4

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

DATA_DIR = Path(__file__).resolve().parents[1] / "data"
AUTH_DB = DATA_DIR / "accounts.db"
TOKEN_SECRET = os.getenv("ORDERFLOW_TOKEN_SECRET", "")
if not TOKEN_SECRET:
    # Local development fallback. Production must set a long random secret.
    TOKEN_SECRET = "LOCAL-ONLY-" + str(AUTH_DB.resolve())
bearer = HTTPBearer(auto_error=False)


def _db():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(AUTH_DB)
    db.execute("""CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )""")
    return db


def _password_hash(password: str, salt: bytes | None = None) -> str:
    salt = salt or os.urandom(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 310000)
    return base64.urlsafe_b64encode(salt).decode() + "." + base64.urlsafe_b64encode(digest).decode()


def _verify_password(password: str, stored: str) -> bool:
    try:
        salt_text, digest_text = stored.split(".", 1)
        salt = base64.urlsafe_b64decode(salt_text)
        expected = base64.urlsafe_b64decode(digest_text)
        actual = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 310000)
        return hmac.compare_digest(actual, expected)
    except (ValueError, TypeError):
        return False


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode().rstrip("=")


def _unb64(value: str) -> bytes:
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def _issue_token(user_id: str) -> str:
    payload = _b64(json.dumps({"sub": user_id, "exp": int(time.time()) + 60 * 60 * 12}).encode())
    signature = _b64(hmac.new(TOKEN_SECRET.encode(), payload.encode(), hashlib.sha256).digest())
    return payload + "." + signature


def register_account(email: str, password: str) -> dict:
    normalized = email.strip().lower()
    if len(normalized) > 254 or "@" not in normalized or normalized.startswith("@") or normalized.endswith("@"):
        raise HTTPException(422, "Enter a valid email address.")
    if len(password) < 10 or len(password) > 128:
        raise HTTPException(422, "Password must be between 10 and 128 characters.")
    user_id = str(uuid4())
    try:
        with _db() as db:
            db.execute("INSERT INTO users (id,email,password_hash) VALUES (?,?,?)",
                       (user_id, normalized, _password_hash(password)))
    except sqlite3.IntegrityError:
        raise HTTPException(409, "An account with this email already exists.")
    return {"access_token": _issue_token(user_id), "token_type": "bearer", "user": {"id": user_id, "email": normalized}}


def login_account(email: str, password: str) -> dict:
    with _db() as db:
        row = db.execute("SELECT id,email,password_hash FROM users WHERE email = ?", (email.strip().lower(),)).fetchone()
    if not row or not _verify_password(password, row[2]):
        raise HTTPException(401, "Email or password is incorrect.")
    return {"access_token": _issue_token(row[0]), "token_type": "bearer", "user": {"id": row[0], "email": row[1]}}


async def current_user(credentials: HTTPAuthorizationCredentials | None = Depends(bearer)) -> dict:
    if not credentials or credentials.scheme.lower() != "bearer":
        raise HTTPException(401, "Sign in to access this workspace.", headers={"WWW-Authenticate": "Bearer"})
    try:
        payload_text, signature = credentials.credentials.split(".", 1)
        expected = _b64(hmac.new(TOKEN_SECRET.encode(), payload_text.encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(signature, expected):
            raise ValueError("signature")
        payload = json.loads(_unb64(payload_text))
        if int(payload["exp"]) < int(time.time()):
            raise ValueError("expired")
        user_id = str(payload["sub"])
    except (ValueError, KeyError, TypeError, json.JSONDecodeError):
        raise HTTPException(401, "Session is invalid or expired. Please sign in again.")
    with _db() as db:
        row = db.execute("SELECT id,email FROM users WHERE id = ?", (user_id,)).fetchone()
    if not row:
        raise HTTPException(401, "Account no longer exists.")
    return {"id": row[0], "email": row[1]}
