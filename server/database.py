"""SQLite storage for the shop with indexed columns and JSON payloads.

Supports seamless migration from legacy (id, data) tables.
"""

import json
import sqlite3
from contextlib import closing
from pathlib import Path


class ShopDatabase:
    TABLES = ("products", "orders", "enquiries", "activity", "settings")

    def __init__(self, path):
        self.path = Path(path)

    def connect(self):
        connection = sqlite3.connect(self.path, timeout=15)
        connection.execute("PRAGMA synchronous = NORMAL")
        connection.execute("PRAGMA foreign_keys = ON")
        return connection

    def _table_columns(self, connection, table):
        return {row[1] for row in connection.execute(f"PRAGMA table_info({table})")}

    def _ensure_schema(self, connection):
        # Create tables with structured indexed columns if they don't exist yet
        connection.execute("""
            CREATE TABLE IF NOT EXISTS products (
                id TEXT PRIMARY KEY,
                zone TEXT NOT NULL DEFAULT 'regular',
                gender TEXT NOT NULL DEFAULT 'unisex',
                category TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT 'off_sale',
                search_text TEXT NOT NULL DEFAULT '',
                total_stock INTEGER NOT NULL DEFAULT 0,
                price REAL NOT NULL DEFAULT 0,
                asset_id TEXT NOT NULL DEFAULT '',
                added_at TEXT NOT NULL DEFAULT '',
                data TEXT NOT NULL
            )
        """)
        connection.execute("""
            CREATE TABLE IF NOT EXISTS orders (
                id TEXT PRIMARY KEY,
                kind TEXT NOT NULL DEFAULT 'tail',
                status TEXT NOT NULL DEFAULT 'pending',
                provider TEXT NOT NULL DEFAULT '',
                customer TEXT NOT NULL DEFAULT '',
                enquiry_id TEXT NOT NULL DEFAULT '',
                amount_minor INTEGER NOT NULL DEFAULT 0,
                currency TEXT NOT NULL DEFAULT 'CNY',
                created_at TEXT NOT NULL DEFAULT '',
                lock_until TEXT NOT NULL DEFAULT '',
                data TEXT NOT NULL
            )
        """)
        connection.execute("""
            CREATE TABLE IF NOT EXISTS enquiries (
                id TEXT PRIMARY KEY,
                status TEXT NOT NULL DEFAULT 'new',
                customer TEXT NOT NULL DEFAULT '',
                archived_at TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL DEFAULT '',
                data TEXT NOT NULL
            )
        """)
        connection.execute("""
            CREATE TABLE IF NOT EXISTS activity (
                id TEXT PRIMARY KEY,
                time TEXT NOT NULL DEFAULT '',
                kind TEXT NOT NULL DEFAULT '',
                order_id TEXT NOT NULL DEFAULT '',
                product_id TEXT NOT NULL DEFAULT '',
                data TEXT NOT NULL
            )
        """)
        connection.execute("""
            CREATE TABLE IF NOT EXISTS settings (
                id TEXT PRIMARY KEY,
                data TEXT NOT NULL
            )
        """)

        # Migrate legacy (id, data)-only tables by adding missing columns
        migrations = {
            "products": [
                ("zone", "TEXT NOT NULL DEFAULT 'regular'"),
                ("gender", "TEXT NOT NULL DEFAULT 'unisex'"),
                ("category", "TEXT NOT NULL DEFAULT ''"),
                ("search_text", "TEXT NOT NULL DEFAULT ''"),
                ("status", "TEXT NOT NULL DEFAULT 'off_sale'"),
                ("total_stock", "INTEGER NOT NULL DEFAULT 0"),
                ("price", "REAL NOT NULL DEFAULT 0"),
                ("asset_id", "TEXT NOT NULL DEFAULT ''"),
                ("added_at", "TEXT NOT NULL DEFAULT ''"),
            ],
            "orders": [
                ("kind", "TEXT NOT NULL DEFAULT 'tail'"),
                ("status", "TEXT NOT NULL DEFAULT 'pending'"),
                ("provider", "TEXT NOT NULL DEFAULT ''"),
                ("customer", "TEXT NOT NULL DEFAULT ''"),
                ("enquiry_id", "TEXT NOT NULL DEFAULT ''"),
                ("amount_minor", "INTEGER NOT NULL DEFAULT 0"),
                ("currency", "TEXT NOT NULL DEFAULT 'CNY'"),
                ("created_at", "TEXT NOT NULL DEFAULT ''"),
                ("lock_until", "TEXT NOT NULL DEFAULT ''"),
            ],
            "enquiries": [
                ("status", "TEXT NOT NULL DEFAULT 'new'"),
                ("customer", "TEXT NOT NULL DEFAULT ''"),
                ("archived_at", "TEXT NOT NULL DEFAULT ''"),
                ("created_at", "TEXT NOT NULL DEFAULT ''"),
            ],
            "activity": [
                ("time", "TEXT NOT NULL DEFAULT ''"),
                ("kind", "TEXT NOT NULL DEFAULT ''"),
                ("order_id", "TEXT NOT NULL DEFAULT ''"),
                ("product_id", "TEXT NOT NULL DEFAULT ''"),
            ],
        }
        migrated_tables = set()
        for table, cols in migrations.items():
            existing = self._table_columns(connection, table)
            for col_name, col_def in cols:
                if col_name not in existing:
                    connection.execute(f"ALTER TABLE {table} ADD COLUMN {col_name} {col_def}")
                    migrated_tables.add(table)

        # Backfill indexed columns for any newly migrated table
        for table in migrated_tables:
            rows = connection.execute(f"SELECT id, data FROM {table}").fetchall()
            if rows:
                records = {key: json.loads(data) for key, data in rows}
                self._write(connection, table, records)

        # Indexes for fast queries
        connection.execute("CREATE INDEX IF NOT EXISTS idx_products_zone_status ON products(zone, status)")
        connection.execute("CREATE INDEX IF NOT EXISTS idx_products_cat_gender ON products(category, gender, status)")
        connection.execute("CREATE INDEX IF NOT EXISTS idx_products_search ON products(search_text)")
        connection.execute("CREATE INDEX IF NOT EXISTS idx_products_asset ON products(asset_id)")
        connection.execute("CREATE INDEX IF NOT EXISTS idx_orders_status_customer ON orders(status, customer)")
        connection.execute("CREATE INDEX IF NOT EXISTS idx_orders_enquiry ON orders(enquiry_id)")
        connection.execute("CREATE INDEX IF NOT EXISTS idx_enquiries_status ON enquiries(status, archived_at)")
        connection.execute("CREATE INDEX IF NOT EXISTS idx_activity_time ON activity(time)")

    @staticmethod
    def _row_tuple(table, key, value):
        payload = json.dumps(value, ensure_ascii=False)
        if table == "products":
            titles = " ".join(str(v or "") for v in (value.get("title") or {}).values())
            search_text = " ".join([
                str(key), titles, str(value.get("category") or ""),
                str(value.get("gender") or ""), str(value.get("fabric") or ""),
                str(value.get("style") or ""),
            ]).lower()
            return (
                str(key),
                str(value.get("zone") or "regular"),
                str(value.get("gender") or "unisex"),
                str(value.get("category") or ""),
                str(value.get("status") or "off_sale"),
                search_text,
                int(value.get("totalStock") or 0),
                float(value.get("price") or 0),
                str(value.get("assetId") or ""),
                str(value.get("addedAt") or ""),
                payload,
            )
        if table == "orders":
            return (
                str(key),
                str(value.get("kind") or "tail"),
                str(value.get("status") or "pending"),
                str(value.get("provider") or ""),
                str(value.get("customer") or ""),
                str(value.get("enquiryId") or ""),
                int(value.get("amountMinor") or 0),
                str(value.get("currency") or "CNY"),
                str(value.get("createdAt") or ""),
                str(value.get("lockUntil") or ""),
                payload,
            )
        if table == "enquiries":
            return (
                str(key),
                str(value.get("status") or "new"),
                str(value.get("customer") or ""),
                str(value.get("archivedAt") or ""),
                str(value.get("createdAt") or ""),
                payload,
            )
        if table == "activity":
            return (
                str(key),
                str(value.get("time") or ""),
                str(value.get("kind") or ""),
                str(value.get("orderId") or ""),
                str(value.get("productId") or ""),
                payload,
            )
        return (str(key), payload)

    @classmethod
    def _write(cls, connection, table, records):
        current = dict(connection.execute(f"SELECT id, data FROM {table}"))
        desired_json = {str(key): json.dumps(value, ensure_ascii=False) for key, value in records.items()}
        deleted = current.keys() - desired_json.keys()
        if deleted:
            connection.executemany(f"DELETE FROM {table} WHERE id = ?", ((key,) for key in deleted))

        to_upsert = [
            cls._row_tuple(table, key, value)
            for key, value in records.items()
            if current.get(str(key)) != desired_json[str(key)]
        ]
        if not to_upsert:
            return

        if table == "products":
            connection.executemany(
                """INSERT INTO products(id, zone, gender, category, status, search_text, total_stock, price, asset_id, added_at, data)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                   ON CONFLICT(id) DO UPDATE SET
                     zone=excluded.zone, gender=excluded.gender, category=excluded.category, status=excluded.status,
                     search_text=excluded.search_text, total_stock=excluded.total_stock, price=excluded.price,
                     asset_id=excluded.asset_id, added_at=excluded.added_at, data=excluded.data""",
                to_upsert,
            )
        elif table == "orders":
            connection.executemany(
                """INSERT INTO orders(id, kind, status, provider, customer, enquiry_id, amount_minor, currency, created_at, lock_until, data)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                   ON CONFLICT(id) DO UPDATE SET
                     kind=excluded.kind, status=excluded.status, provider=excluded.provider,
                     customer=excluded.customer, enquiry_id=excluded.enquiry_id,
                     amount_minor=excluded.amount_minor, currency=excluded.currency,
                     created_at=excluded.created_at, lock_until=excluded.lock_until, data=excluded.data""",
                to_upsert,
            )
        elif table == "enquiries":
            connection.executemany(
                """INSERT INTO enquiries(id, status, customer, archived_at, created_at, data)
                   VALUES (?, ?, ?, ?, ?, ?)
                   ON CONFLICT(id) DO UPDATE SET
                     status=excluded.status, customer=excluded.customer,
                     archived_at=excluded.archived_at, created_at=excluded.created_at, data=excluded.data""",
                to_upsert,
            )
        elif table == "activity":
            connection.executemany(
                """INSERT INTO activity(id, time, kind, order_id, product_id, data)
                   VALUES (?, ?, ?, ?, ?, ?)
                   ON CONFLICT(id) DO UPDATE SET
                     time=excluded.time, kind=excluded.kind, order_id=excluded.order_id,
                     product_id=excluded.product_id, data=excluded.data""",
                to_upsert,
            )
        else:
            connection.executemany(
                "INSERT INTO settings(id, data) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data",
                to_upsert,
            )

    def initialize(self, legacy_loader):
        with closing(self.connect()) as connection, connection:
            connection.execute("PRAGMA journal_mode = WAL")
            connection.execute("BEGIN IMMEDIATE")
            self._ensure_schema(connection)
            if not connection.execute("SELECT 1 FROM settings WHERE id = 'catalogue'").fetchone():
                for table, rows in legacy_loader().items():
                    self._write(connection, table, rows)
            return {
                table: {
                    key: json.loads(data)
                    for key, data in connection.execute(f"SELECT id, data FROM {table} ORDER BY rowid")
                }
                for table in self.TABLES
            }

    def save(self, **tables):
        if not set(tables).issubset(self.TABLES):
            raise ValueError("Invalid database table")
        with closing(self.connect()) as connection, connection:
            for table, records in tables.items():
                self._write(connection, table, records)

    def upsert_one(self, table, key, value):
        if table not in self.TABLES:
            raise ValueError("Invalid database table")
        row = self._row_tuple(table, key, value)
        with closing(self.connect()) as connection, connection:
            if table == "products":
                connection.execute(
                    """INSERT INTO products(id, zone, gender, category, status, search_text, total_stock, price, asset_id, added_at, data)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                       ON CONFLICT(id) DO UPDATE SET
                         zone=excluded.zone, gender=excluded.gender, category=excluded.category, status=excluded.status,
                         search_text=excluded.search_text, total_stock=excluded.total_stock, price=excluded.price,
                         asset_id=excluded.asset_id, added_at=excluded.added_at, data=excluded.data""",
                    row,
                )
            elif table == "orders":
                connection.execute(
                    """INSERT INTO orders(id, kind, status, provider, customer, enquiry_id, amount_minor, currency, created_at, lock_until, data)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                       ON CONFLICT(id) DO UPDATE SET
                         kind=excluded.kind, status=excluded.status, provider=excluded.provider,
                         customer=excluded.customer, enquiry_id=excluded.enquiry_id,
                         amount_minor=excluded.amount_minor, currency=excluded.currency,
                         created_at=excluded.created_at, lock_until=excluded.lock_until, data=excluded.data""",
                    row,
                )
            elif table == "enquiries":
                connection.execute(
                    """INSERT INTO enquiries(id, status, customer, archived_at, created_at, data)
                       VALUES (?, ?, ?, ?, ?, ?)
                       ON CONFLICT(id) DO UPDATE SET
                         status=excluded.status, customer=excluded.customer,
                         archived_at=excluded.archived_at, created_at=excluded.created_at, data=excluded.data""",
                    row,
                )
            elif table == "activity":
                connection.execute(
                    """INSERT INTO activity(id, time, kind, order_id, product_id, data)
                       VALUES (?, ?, ?, ?, ?, ?)
                       ON CONFLICT(id) DO UPDATE SET
                         time=excluded.time, kind=excluded.kind, order_id=excluded.order_id,
                         product_id=excluded.product_id, data=excluded.data""",
                    row,
                )
            else:
                connection.execute(
                    "INSERT INTO settings(id, data) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data",
                    row,
                )

    def delete_one(self, table, key):
        if table not in self.TABLES:
            raise ValueError("Invalid database table")
        with closing(self.connect()) as connection, connection:
            connection.execute(f"DELETE FROM {table} WHERE id = ?", (str(key),))

    def query_products(self, zone="", category="", gender="", status="", q=""):
        clauses, args = [], []
        if zone:
            clauses.append("zone = ?"); args.append(zone)
        if category:
            clauses.append("category = ?"); args.append(category)
        if gender:
            clauses.append("gender = ?"); args.append(gender)
        if status:
            clauses.append("status = ?"); args.append(status)
        if q:
            clauses.append("search_text LIKE ?"); args.append("%" + q.strip().lower() + "%")
        where = (" WHERE " + " AND ".join(clauses)) if clauses else ""
        with closing(self.connect()) as connection:
            rows = connection.execute(f"SELECT data FROM products{where} ORDER BY added_at DESC, rowid DESC", args).fetchall()
        return [json.loads(r[0]) for r in rows]
