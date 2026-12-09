"""Separate administrator and customer accounts backed by SQLite."""

import hashlib
import hmac
import re
import secrets
import time
from contextlib import closing
from datetime import datetime, timezone


ROLES = ("admin", "customer", "staff")
STATUSES = ("active", "disabled")
LIFETIME = {"admin": 8 * 3600, "customer": 14 * 86400, "staff": 8 * 3600}
EMAIL = re.compile(r"[^\s@]+@[^\s@]+\.[^\s@]+")


def _now_iso():
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")


def _hash(password, salt):
    return hashlib.scrypt(password.encode(), salt=salt, n=16384, r=8, p=1).hex()


def _encode(password):
    if not isinstance(password, str) or not 10 <= len(password) <= 128:
        raise ValueError("密码须为 10–128 个字符")
    salt = secrets.token_bytes(16)
    return salt.hex() + ":" + _hash(password, salt)


def _digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def _normalize_identifier(role, identifier):
    ident = str(identifier or "").strip().lower()
    if role == "admin":
        return "admin"
    if role == "staff":
        if not re.fullmatch(r"[a-z0-9_.-]{3,32}", ident):
            raise ValueError("上货员用户名需 3-32 位字母/数字")
        return ident
    if len(ident) > 254 or not EMAIL.fullmatch(ident):
        raise ValueError("请输入有效的邮箱地址")
    return ident


class Accounts:
    def __init__(self, database):
        self.database = database

    def initialize(self):
        with closing(self.database.connect()) as conn, conn:
            conn.executescript("""
                CREATE TABLE IF NOT EXISTS accounts (
                    role TEXT NOT NULL,
                    identifier TEXT NOT NULL,
                    password TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'active',
                    created_at TEXT NOT NULL DEFAULT '',
                    PRIMARY KEY(role, identifier)
                );
                CREATE TABLE IF NOT EXISTS sessions (
                    token_hash TEXT PRIMARY KEY,
                    role TEXT NOT NULL,
                    identifier TEXT NOT NULL,
                    expires INTEGER NOT NULL
                );
                CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);
            """)
            cols = {row[1] for row in conn.execute("PRAGMA table_info(accounts)")}
            if "status" not in cols:
                conn.execute("ALTER TABLE accounts ADD COLUMN status TEXT NOT NULL DEFAULT 'active'")
            if "created_at" not in cols:
                conn.execute("ALTER TABLE accounts ADD COLUMN created_at TEXT NOT NULL DEFAULT ''")

    def admin_configured(self):
        with closing(self.database.connect()) as conn:
            return conn.execute("SELECT 1 FROM accounts WHERE role = 'admin'").fetchone() is not None

    def create(self, role, identifier, password):
        if role not in ROLES:
            raise ValueError("账号类型无效")
        identifier = _normalize_identifier(role, identifier)
        encoded = _encode(password)
        created_at = _now_iso()
        with closing(self.database.connect()) as conn, conn:
            result = conn.execute(
                "INSERT OR IGNORE INTO accounts (role, identifier, password, status, created_at) VALUES (?, ?, ?, 'active', ?)",
                (role, identifier, encoded, created_at),
            )
            if not result.rowcount:
                raise ValueError("该账号已存在，请直接登录" if role == "customer" else "管理员账号已存在")
        return identifier

    def verify(self, role, identifier, password):
        if not isinstance(password, str) or len(password) > 128:
            return False
        ident = str(identifier or "").strip().lower()
        with closing(self.database.connect()) as conn:
            row = conn.execute(
                "SELECT password, status FROM accounts WHERE role = ? AND identifier = ?",
                (role, ident),
            ).fetchone()
        stored = row[0] if row else ""
        # Legacy hashes migrated from the Cloudflare D1 fallback backend:
        # "pbkdf2$<iterations>$<salt_hex>$<hash_hex>" (PBKDF2-HMAC-SHA256).
        # Verify once, then transparently upgrade to scrypt so migrated
        # buyers keep their existing password with no reset needed.
        if stored.startswith("pbkdf2$"):
            try:
                _, iters, salt_hex, expected = stored.split("$", 3)
                digest = hashlib.pbkdf2_hmac(
                    "sha256", password.encode(), bytes.fromhex(salt_hex), int(iters)).hex()
                valid = hmac.compare_digest(digest, expected)
            except (ValueError, TypeError):
                valid = False
            if not valid:
                return False
            if row[1] != "active":
                raise ValueError("该账号已被禁用，请联系管理员")
            salt = secrets.token_bytes(16)
            upgraded = salt.hex() + ":" + _hash(password, salt)
            with closing(self.database.connect()) as conn, conn:
                conn.execute(
                    "UPDATE accounts SET password = ? WHERE role = ? AND identifier = ?",
                    (upgraded, role, ident),
                )
            return True
        salt, expected = stored.split(":") if row and ":" in stored else ("00" * 16, "00" * 64)
        valid = hmac.compare_digest(_hash(password, bytes.fromhex(salt)), expected)
        if not (row is not None and valid):
            return False
        if row[1] != "active":
            raise ValueError("该账号已被禁用，请联系管理员")
        return True

    def start(self, role, identifier):
        token = secrets.token_urlsafe(32)
        now = int(time.time())
        with closing(self.database.connect()) as conn, conn:
            conn.execute("DELETE FROM sessions WHERE expires <= ?", (now,))
            conn.execute(
                "INSERT INTO sessions VALUES (?, ?, ?, ?)",
                (_digest(token), role, identifier, now + LIFETIME[role]),
            )
        return token

    def who(self, role, token):
        if not token or len(token) > 128:
            return None
        with closing(self.database.connect()) as conn:
            row = conn.execute(
                "SELECT s.identifier FROM sessions s JOIN accounts a USING (role, identifier) "
                "WHERE s.token_hash = ? AND s.role = ? AND s.expires > ? AND a.status = 'active'",
                (_digest(token), role, int(time.time())),
            ).fetchone()
        return row[0] if row else None

    def end(self, role, token):
        if token:
            with closing(self.database.connect()) as conn, conn:
                conn.execute("DELETE FROM sessions WHERE token_hash = ? AND role = ?", (_digest(token), role))

    def change(self, role, identifier, password, previous=None):
        if role not in ROLES:
            raise ValueError("账号类型无效")
        ident = _normalize_identifier(role, identifier)
        encoded = _encode(password)
        with closing(self.database.connect()) as conn, conn:
            conn.execute("BEGIN IMMEDIATE")
            if previous is not None and not self.verify(role, ident, previous):
                raise ValueError("当前密码不正确")
            cur = conn.execute(
                "UPDATE accounts SET password = ? WHERE role = ? AND identifier = ?",
                (encoded, role, ident),
            )
            if not cur.rowcount:
                if previous is not None:
                    raise ValueError("账号不存在")
                conn.execute(
                    "INSERT INTO accounts (role, identifier, password, status, created_at) VALUES (?, ?, ?, 'active', ?)",
                    (role, ident, encoded, _now_iso()),
                )
            conn.execute("DELETE FROM sessions WHERE role = ? AND identifier = ?", (role, ident))

    def reset_password(self, role, identifier, password):
        if role not in ("customer", "staff"):
            raise ValueError("仅支持重置顾客账号密码")
        ident = _normalize_identifier(role, identifier)
        encoded = _encode(password)
        with closing(self.database.connect()) as conn, conn:
            cur = conn.execute(
                "UPDATE accounts SET password = ? WHERE role = ? AND identifier = ?",
                (encoded, role, ident),
            )
            if not cur.rowcount:
                raise ValueError("用户账号不存在")
            conn.execute("DELETE FROM sessions WHERE role = ? AND identifier = ?", (role, ident))
        return ident

    def set_status(self, role, identifier, status):
        if role not in ("customer", "staff"):
            raise ValueError("仅支持管理顾客账号状态")
        if status not in STATUSES:
            raise ValueError("账号状态无效")
        ident = _normalize_identifier(role, identifier)
        with closing(self.database.connect()) as conn, conn:
            cur = conn.execute(
                "UPDATE accounts SET status = ? WHERE role = ? AND identifier = ?",
                (status, role, ident),
            )
            if not cur.rowcount:
                raise ValueError("用户账号不存在")
            if status != "active":
                conn.execute("DELETE FROM sessions WHERE role = ? AND identifier = ?", (role, ident))
        return ident

    def delete_user(self, role, identifier):
        if role not in ("customer", "staff"):
            raise ValueError("仅支持删除顾客账号")
        ident = _normalize_identifier(role, identifier)
        with closing(self.database.connect()) as conn, conn:
            conn.execute("DELETE FROM sessions WHERE role = ? AND identifier = ?", (role, ident))
            cur = conn.execute("DELETE FROM accounts WHERE role = ? AND identifier = ?", (role, ident))
            if not cur.rowcount:
                raise ValueError("用户账号不存在")
        return ident

    def list_staff(self):
        self.initialize()
        with closing(self.database.connect()) as conn:
            rows = conn.execute(
                "SELECT identifier, status, created_at FROM accounts WHERE role = 'staff' ORDER BY created_at"
            ).fetchall()
        return [{"username": r[0], "disabled": r[1] != "active", "createdAt": r[2]} for r in rows]

    def list_users(self):
        now = int(time.time())
        with closing(self.database.connect()) as conn:
            rows = conn.execute(
                """
                SELECT a.identifier, a.status, a.created_at,
                       COUNT(CASE WHEN s.expires > ? THEN 1 END) AS active_sessions
                FROM accounts a
                LEFT JOIN sessions s
                  ON s.role = a.role AND s.identifier = a.identifier
                WHERE a.role = 'customer'
                GROUP BY a.identifier, a.status, a.created_at
                ORDER BY a.created_at DESC, a.identifier ASC
                """,
                (now,),
            ).fetchall()
        return [
            {
                "email": r[0],
                "status": r[1] or "active",
                "createdAt": r[2] or "",
                "activeSessions": int(r[3] or 0),
            }
            for r in rows
        ]
