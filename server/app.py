# -*- coding: utf-8 -*-
"""OFFCUT storefront, asset publishing and sales operations."""

import argparse
import binascii
import getpass
import io
import json
import os
import re
import secrets
import sqlite3
import struct
import sys
import threading
import time
import traceback
from http.cookies import CookieError, SimpleCookie
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs, unquote

from database import ShopDatabase
from auth import Accounts, LIFETIME
import gateways
import commerce

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.dirname(BASE_DIR)
STATIC_DIR = os.path.normpath(os.path.join(PROJECT_DIR, "site"))
DATA_FILE = os.path.join(BASE_DIR, "products.json")
SEED_FILE = os.path.join(BASE_DIR, "products.seed.json")
LOG_FILE = os.path.join(BASE_DIR, "logs.json")
DB = ShopDatabase(os.environ.get("OFFCUT_DATABASE") or os.path.join(BASE_DIR, "offcut.sqlite3"))
ACCOUNTS = Accounts(DB)
_auth_lock = threading.Lock()
_auth_attempts = {}
CONFIG_FILE = os.path.join(BASE_DIR, "config.json")

# 嵌套文件夹上款流水线（与 pipeline/ 脚本共用同一份状态与配置）
sys.path.insert(0, os.path.join(PROJECT_DIR, "pipeline"))
import assets as ASSETS  # noqa: E402
import automation as AUTOMATION
import image_processor  # noqa: E402

PIPE_CFG = ASSETS.load_config()
MEDIA_DIR = ASSETS.resolve(PIPE_CFG, "outbox")
INBOX_DIR = ASSETS.resolve(PIPE_CFG, "inbox")
PRODUCTS_DIR = os.path.join(PROJECT_DIR, "products")
os.makedirs(PRODUCTS_DIR, exist_ok=True)

with open(CONFIG_FILE, "r", encoding="utf-8") as f:
    CONFIG = json.load(f)

TAXONOMY_FILE = os.path.join(BASE_DIR, "taxonomy.json")
ENQUIRY_FILE = os.path.join(BASE_DIR, "enquiries.json")


def load_taxonomy():
    with open(TAXONOMY_FILE, "r", encoding="utf-8") as f:
        return json.load(f)


def save_taxonomy():
    tmp = TAXONOMY_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(TAXONOMY, f, ensure_ascii=False, indent=2)
    os.replace(tmp, TAXONOMY_FILE)


TAXONOMY = load_taxonomy()

LOCK_MINUTES = CONFIG["payment"]["lockMinutes"]
WHITELIST = CONFIG["whitelistFields"]


def min_pieces():
    """每笔订单的最低起订件数，可在后台设置（settings 优先，其次 config）。"""
    try:
        return site_settings()["minPieces"]
    except Exception:
        pass
    try:
        value = int(CONFIG.get("order", {}).get("minPieces", 30))
    except (TypeError, ValueError):
        value = 30
    return max(1, min(100000, value))


def save_config():
    tmp = CONFIG_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(CONFIG, f, ensure_ascii=False, indent=2)
    os.replace(tmp, CONFIG_FILE)

# 尾货必填字段：缺任一项只允许进 draft，不进前台
# 注意：不采集、不对外输出货品来源（档口）信息
REQUIRED_TAIL = [
    "id", "zone", "title", "category", "style", "scene", "colors",
    "price", "reason", "grade", "defectNote", "addedAt",
]
REQUIRED_REGULAR = [
    "id", "zone", "title", "category", "style", "scene", "colors", "addedAt",
]

_state_lock = threading.RLock()
_products = {}
_orders = {}
_logs = []
_enquiries = []


def now_iso():
    return datetime.now(timezone(timedelta(hours=8))).isoformat(timespec="seconds")


def stock_of(p):
    """跨变体汇总库存。兼容 v4（colors→sizes）与旧版单件 stock。"""
    if "colors" not in p:
        return int(p.get("stock", 0) or 0)
    total = 0
    for c in p.get("colors") or []:
        for s in c.get("sizes") or []:
            try:
                total += int(s.get("stock", 0))
            except (TypeError, ValueError):
                pass
    return total


def size_codes_of(p):
    """该款有库存的尺码集合（保持顺序、去重）。"""
    out = []
    for c in p.get("colors") or []:
        for s in c.get("sizes") or []:
            code = str(s.get("code", "")).upper()
            try:
                qty = int(s.get("stock", 0))
            except (TypeError, ValueError):
                qty = 0
            if code and qty > 0 and code not in out:
                out.append(code)
    return out


def derive_size_code(p):
    sizes = size_codes_of(p)
    if not sizes:
        return "ONE"
    return sizes[0] if len(sizes) == 1 else "MULTI"


def hydrate(products):
    """补齐派生字段：库存汇总、可用尺码、筛选用 sizeCode。"""
    out = {}
    for p in products:
        zone = p.get("zone") or "regular"
        p["zone"] = zone
        p["visibility"] = "member" if p.get("visibility") == "member" else "public"
        p["priceVisibility"] = p.get("priceVisibility") if p.get("priceVisibility") in ("public", "member", "hidden") else ("public" if zone == "tail" else "hidden")
        p["packRule"] = "full_run" if p.get("packRule") == "full_run" else "free"
        try:
            p["minPerVariant"] = max(1, int(p.get("minPerVariant") or 5))
        except (TypeError, ValueError):
            p["minPerVariant"] = 5
        p["priceTiers"] = p.get("priceTiers") if isinstance(p.get("priceTiers"), list) else []
        p["totalStock"] = stock_of(p)
        p["sizes"] = size_codes_of(p) or p.get("sizes") or []
        p["sizeCode"] = p.get("sizeCode") or derive_size_code(p)
        out[p["id"]] = p
    return out


def _legacy_data():
    source = DATA_FILE if os.path.isfile(DATA_FILE) else SEED_FILE
    with open(source, encoding="utf-8") as stream:
        raw = json.load(stream)
    products = hydrate(raw.pop("products", []))
    # Older versions lost order reservations on restart.
    for p in products.values():
        if p.get("status") == "locked":
            p["status"] = "on_sale"
    def legacy_list(path):
        if not os.path.isfile(path):
            return []
        with open(path, encoding="utf-8") as stream:
            return json.load(stream)
    return {
        "products": products, "orders": {},
        "enquiries": {e["id"]: e for e in legacy_list(ENQUIRY_FILE)},
        "activity": dict(enumerate(legacy_list(LOG_FILE))),
        "settings": {"catalogue": raw},
    }


def load_data():
    global _products, _orders, _enquiries, _logs
    global ACCOUNTS
    data = DB.initialize(_legacy_data)
    ACCOUNTS = Accounts(DB)
    ACCOUNTS.initialize()
    _products = hydrate(data["products"].values())
    _orders = data["orders"]
    _enquiries = list(data["enquiries"].values())
    _logs = list(data["activity"].values())
    _init_parity_storage()
    release_expired_locks()


def save_products():
    DB.save(products=_products, orders=_orders)


def save_logs():
    DB.save(activity=dict(enumerate(_logs[-300:])))


def add_log(kind, detail, order_id="", product_id="", result="ok"):
    entry = {
        "time": now_iso(),
        "at": now_iso(),
        "kind": kind,
        "action": kind,
        "actor": "admin",
        "orderId": order_id,
        "productId": product_id,
        "result": result,
        "detail": detail,
    }
    with _state_lock:
        _logs.append(entry)
        del _logs[:-300]
        save_logs()
    return entry


# ---------------- 生产一致性层（与 Cloudflare Worker 行为对齐） ----------------

def _kv_get(key, default=None):
    try:
        with DB.connect() as conn:
            row = conn.execute("SELECT data FROM settings WHERE id = ?", (key,)).fetchone()
        return json.loads(row[0]) if row else default
    except Exception:
        return default


def _kv_set(key, value):
    with DB.connect() as conn, conn:
        conn.execute(
            "INSERT INTO settings(id, data) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data",
            (key, json.dumps(value, ensure_ascii=False)),
        )


_BOT_UA = re.compile(
    r"bot|crawl|spider|slurp|bingpreview|facebookexternalhit|headless|lighthouse"
    r"|pingdom|uptime|monitor|curl|wget|python-requests", re.I)


def visit_count(increment, user_agent=""):
    """Footer visit counter, mirroring the Worker: bots read without adding."""
    with _state_lock:
        try:
            current = int(_kv_get("visitCount", 0) or 0)
        except (TypeError, ValueError):
            current = 0
        counted = bool(increment) and not _BOT_UA.search(user_agent or "")
        if counted:
            current += 1
            _kv_set("visitCount", current)
        return {"visits": current, "counted": counted}


def _init_parity_storage():
    with DB.connect() as conn, conn:
        conn.execute(
            "CREATE TABLE IF NOT EXISTS assets ("
            "id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', mime TEXT NOT NULL DEFAULT 'image/jpeg',"
            " data TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT '')"
        )


def site_settings():
    s = _kv_get("siteSettings", {}) or {}
    try:
        mp = int(s.get("minPieces") or 0)
    except (TypeError, ValueError):
        mp = 0
    if mp < 1:
        try:
            mp = int(CONFIG.get("order", {}).get("minPieces", 30))
        except (TypeError, ValueError):
            mp = 30
    email = str(s.get("contactEmail") or "").strip() or "yzjyuyuyu@gmail.com"
    whatsapp = str(s.get("whatsapp") or "").strip() or "+86 19857119953"
    bank = s.get("bankInstructions")
    if not isinstance(bank, str) or not bank:
        bank = gateways.setting("BANK_INSTRUCTIONS") or ""
    return {"minPieces": max(1, min(100000, mp)), "contactEmail": email,
            "whatsapp": whatsapp, "bankInstructions": bank,
            "whatsappDigits": re.sub(r"\D", "", whatsapp)}


def public_contact():
    s = site_settings()
    return {"email": s["contactEmail"], "whatsapp": s["whatsapp"], "whatsappDigits": s["whatsappDigits"]}


def bank_instructions():
    return site_settings()["bankInstructions"]


def _public_origin():
    origin = os.environ.get("OFFCUT_PUBLIC_ORIGIN", "").strip().rstrip("/")
    if origin:
        return origin
    hosts = [h.strip() for h in os.environ.get("OFFCUT_ALLOWED_HOSTS", "").split(",") if h.strip()]
    return "https://" + hosts[0] if hosts else "https://offcutwholesale.com"


def _valid_lang(v):
    return v if v in ("zh", "en", "es", "fr") else "en"


def store_asset(data_url, name=""):
    """与 Worker storeAsset 一致：校验 data URL mime 与大小，存入 assets 表，返回 /media/<id> 或 ''。"""
    import base64 as _b64
    m = re.match(r"^data:([^;]+);base64,(.*)$", str(data_url or ""), re.S)
    if not m:
        return ""
    mime = m.group(1).strip().lower()
    if mime not in ("image/jpeg", "image/png", "image/webp", "image/gif"):
        return ""
    b64 = m.group(2)
    if len(b64) > 4_500_000:
        return ""
    try:
        _b64.b64decode(b64, validate=True)
    except (ValueError, binascii.Error):
        return ""
    aid = "A" + secrets.token_hex(8).upper()
    with DB.connect() as conn, conn:
        conn.execute("INSERT INTO assets(id, name, mime, data, created_at) VALUES (?, ?, ?, ?, ?)",
                     (aid, str(name or "")[:120], mime, b64, now_iso()))
    return "/media/" + aid


def _asset_bytes(aid):
    import base64 as _b64
    with DB.connect() as conn:
        row = conn.execute("SELECT mime, data FROM assets WHERE id = ?", (aid,)).fetchone()
    if not row:
        return None, None
    try:
        return row[0] or "image/jpeg", _b64.b64decode(row[1])
    except (ValueError, binascii.Error):
        return None, None


def _referenced_asset_ids():
    refs = set()
    for p in _products.values():
        for m in re.finditer(r"/media/([A-Za-z0-9]+)", json.dumps(p, ensure_ascii=False)):
            refs.add(m.group(1))
    return refs


NOTIFY_TEMPLATES = {'quote': {'zh': ['报价已发送', '询盘 {id} 已报价：{amount} {currency}（EXW）。请登录查看明细并确认。'], 'en': ['Your quote is ready', 'Enquiry {id} has been quoted: {amount} {currency} (EXW). Sign in to review and accept.'], 'es': ['Tu presupuesto está listo', 'La consulta {id} ha sido cotizada: {amount} {currency} (EXW). Inicia sesión para revisar y aceptar.'], 'fr': ['Votre devis est prêt', 'La demande {id} a été chiffrée : {amount} {currency} (EXW). Connectez-vous pour vérifier et accepter.']}, 'reply': {'zh': ['商家回复了你的询盘', '询盘 {id} 有新回复，请登录查看。'], 'en': ['We replied to your enquiry', 'Enquiry {id} has a new reply. Sign in to read it.'], 'es': ['Respondimos a tu consulta', 'La consulta {id} tiene una nueva respuesta.'], 'fr': ['Nous avons répondu à votre demande', 'La demande {id} a une nouvelle réponse.']}, 'order_submitted': {'zh': ['订单已提交', '订单 {id} 已提交，等待商家确认。'], 'en': ['Order submitted', 'Order {id} has been submitted and is awaiting confirmation.'], 'es': ['Pedido enviado', 'El pedido {id} fue enviado y espera confirmación.'], 'fr': ['Commande envoyée', 'La commande {id} a été envoyée et attend confirmation.']}, 'order_confirmed': {'zh': ['订单已确认，请付款', '订单 {id} 已确认，金额 {amount} {currency}。银行收款信息已显示在你的账户订单页，请按信息汇款。'], 'en': ['Order confirmed — payment details ready', 'Order {id} is confirmed: {amount} {currency}. Bank payment details are now shown on your account order page.'], 'es': ['Pedido confirmado: datos de pago listos', 'El pedido {id} está confirmado: {amount} {currency}. Los datos bancarios ya están en tu página de pedidos.'], 'fr': ['Commande confirmée — paiement', 'La commande {id} est confirmée : {amount} {currency}. Les coordonnées bancaires sont sur votre page de commande.']}, 'paid': {'zh': ['付款已确认', '订单 {id} 付款已确认，我们将尽快备货发货。'], 'en': ['Payment received', 'Payment for order {id} is confirmed. We will prepare and ship soon.'], 'es': ['Pago recibido', 'El pago del pedido {id} está confirmado. Prepararemos el envío pronto.'], 'fr': ['Paiement reçu', 'Le paiement de la commande {id} est confirmé. Préparation en cours.']}, 'shipped': {'zh': ['订单已发货', '订单 {id} 已发货。承运商 {carrier}，运单号 {tracking}。'], 'en': ['Your order has shipped', 'Order {id} has shipped. Carrier {carrier}, tracking {tracking}.'], 'es': ['Tu pedido fue enviado', 'El pedido {id} fue enviado. Transportista {carrier}, seguimiento {tracking}.'], 'fr': ['Votre commande est expédiée', 'La commande {id} est expédiée. Transporteur {carrier}, suivi {tracking}.']}, 'completed': {'zh': ['订单已完成', '订单 {id} 已完成，感谢合作。'], 'en': ['Order completed', 'Order {id} is completed. Thank you for your business.'], 'es': ['Pedido completado', 'El pedido {id} está completado. Gracias.'], 'fr': ['Commande terminée', 'La commande {id} est terminée. Merci.']}, 'cancelled': {'zh': ['订单已取消', '订单 {id} 已取消，询盘已恢复议价，可重新报价。'], 'en': ['Order cancelled', 'Order {id} was cancelled. Your enquiry is back to negotiation and can be re-quoted.'], 'es': ['Pedido cancelado', 'El pedido {id} fue cancelado. Tu consulta volvió a negociación.'], 'fr': ['Commande annulée', 'La commande {id} a été annulée. Votre demande est de retour en négociation.']}, 'expired': {'zh': ['订单已过期', '订单 {id} 已过期取消，询盘已恢复议价，可重新报价。'], 'en': ['Order expired', 'Order {id} expired and was cancelled. Your enquiry is back to negotiation and can be re-quoted.'], 'es': ['Pedido vencido', 'El pedido {id} venció y fue cancelado. Tu consulta volvió a negociación.'], 'fr': ['Commande expirée', 'La commande {id} a expiré et a été annulée. Votre demande est de retour en négociation.']}, 'sr_reply': {'zh': ['找款咨询有回复', '你的找款咨询 {id} 有新回复，请登录查看。'], 'en': ['Reply to your style request', 'Your style request {id} has a new reply. Sign in to read it.'], 'es': ['Respuesta a tu búsqueda', 'Tu búsqueda {id} tiene una nueva respuesta.'], 'fr': ['Réponse à votre recherche', 'Votre recherche {id} a une nouvelle réponse.']}, 'sr_found': {'zh': ['你要找的款找到了', '找款咨询 {id} 已找到对应款式 {product}，请登录查看并询价。'], 'en': ['We found your style', 'Style request {id}: we found a match ({product}). Sign in to view and enquire.'], 'es': ['Encontramos tu modelo', 'Búsqueda {id}: encontramos una opción ({product}). Inicia sesión para verla.'], 'fr': ['Modèle trouvé', 'Recherche {id} : modèle trouvé ({product}). Connectez-vous pour le voir.']}, 'sr_notfound': {'zh': ['找款结果通知', '找款咨询 {id} 暂时没有找到合适的款式，我们已在咨询中说明，可继续留言补充需求。'], 'en': ['Style request update', 'Style request {id}: no suitable match yet. See our reply and add more details if you like.'], 'es': ['Resultado de búsqueda', 'Búsqueda {id}: aún sin opción adecuada. Revisa nuestra respuesta.'], 'fr': ['Résultat de recherche', 'Recherche {id} : pas encore de modèle adapté. Voir notre réponse.']}, 'refunded': {'zh': ['订单已退款', '订单 {id} 已退款，询盘已恢复议价。'], 'en': ['Order refunded', 'Order {id} has been refunded. Your enquiry is back to negotiation.'], 'es': ['Pedido reembolsado', 'El pedido {id} fue reembolsado. Tu consulta volvió a negociación.'], 'fr': ['Commande remboursée', 'La commande {id} a été remboursée. Votre demande est de retour en négociation.']}}


def _fill_tpl(t, vars_):
    return re.sub(r"\{(\w+)\}", lambda m: str(vars_[m.group(1)]) if vars_ and vars_.get(m.group(1)) is not None else m.group(0), str(t))


def notify_customer(email, type_, vars_=None, ctx=None):
    """站内通知 + 邮件/WhatsApp 发件箱（与 Worker notifyCustomer 一致）；永不抛错。"""
    try:
        if not email or type_ not in NOTIFY_TEMPLATES:
            return
        lang = _valid_lang((ctx or {}).get("lang"))
        tpl = NOTIFY_TEMPLATES[type_].get(lang) or NOTIFY_TEMPLATES[type_]["en"]
        title = _fill_tpl(tpl[0], vars_)
        body = _fill_tpl(tpl[1], vars_)
        s = site_settings()
        link = _public_origin() + "/#/account"
        nid = "N" + secrets.token_hex(6).upper()
        notes = _kv_get("notifications", []) or []
        notes.insert(0, {"id": nid, "email": email, "type": type_, "title": title, "body": body,
                         "link": "#/account", "at": now_iso(), "read": False})
        _kv_set("notifications", notes[:600])
        outbox = _kv_get("outbox", []) or []
        outbox.insert(0, {"id": nid + "E", "channel": "email", "to": email,
                          "subject": title + " · OFFCUT",
                          "body": body + "\n\n" + link + "\nWhatsApp: https://wa.me/" + s["whatsappDigits"] + "\n— OFFCUT",
                          "status": "pending", "createdAt": now_iso(), "ref": nid})
        digits = re.sub(r"\D", "", str((ctx or {}).get("phone") or ""))
        if 7 <= len(digits) <= 15:
            outbox.insert(0, {"id": nid + "W", "channel": "whatsapp", "phone": digits,
                              "text": "OFFCUT: " + title + "\n" + body + "\n" + link,
                              "status": "pending", "createdAt": now_iso(), "ref": nid})
        _kv_set("outbox", outbox[:400])
    except Exception:
        pass


def notify_admin(text):
    try:
        outbox = _kv_get("outbox", []) or []
        outbox.insert(0, {"id": "A" + secrets.token_hex(6).upper(), "channel": "admin",
                          "text": str(text)[:500], "status": "pending", "createdAt": now_iso()})
        _kv_set("outbox", outbox[:400])
    except Exception:
        pass


def enq_ctx(enq):
    return {"lang": (enq or {}).get("lang") or "en",
            "phone": ((enq or {}).get("contact") or {}).get("whatsapp") or ""}


def order_ctx(order):
    return {"lang": (order or {}).get("lang") or "en",
            "phone": ((order or {}).get("shipping") or {}).get("phone") or ""}


def sr_ctx(sr):
    return {"lang": (sr or {}).get("lang") or "en", "phone": (sr or {}).get("whatsapp") or ""}


def rollback_enquiry_after_cancel(order):
    """订单取消/退款/过期后，把已接受的询盘恢复为议价中并清除报价（与 Worker 一致）。"""
    eid = (order or {}).get("enquiryId")
    if not eid:
        return
    for enq in _enquiries:
        if enq.get("id") == eid and enq.get("status") == "accepted":
            enq["status"] = "negotiating"
            enq.pop("quote", None)
            enq.setdefault("messages", []).append(
                {"sender": "system", "text": "订单已取消，询盘已恢复为议价中，可重新报价。", "time": now_iso()})
            enq["updatedAt"] = now_iso()
            save_enquiries()
            return


def audit(action, detail="", order_id="", product_id="", actor="admin", extra=None):
    entry = add_log(action, detail, order_id, product_id)
    entry["actor"] = actor or "admin"
    entry["action"] = action
    entry["at"] = entry.get("time")
    if extra:
        entry.update(extra)
    with _state_lock:
        save_logs()
    return entry


FX_FALLBACK = {"USD": 0.14, "EUR": 0.13, "GBP": 0.11, "JPY": 21, "KRW": 190, "AUD": 0.21,
               "CAD": 0.19, "SGD": 0.18, "HKD": 1.09, "TWD": 4.4, "MYR": 0.62, "THB": 4.8,
               "VND": 3500, "PHP": 8.2, "IDR": 2250, "INR": 11.8, "AED": 0.51, "SAR": 0.53,
               "BRL": 0.85, "MXN": 2.4, "ZAR": 2.55, "TRY": 4.85, "RUB": 13.5, "CNY": 1}


def fx_payload():
    cache = _kv_get("fxCache", None)
    now_ms = int(time.time() * 1000)
    if cache and cache.get("rates") and now_ms - int(cache.get("updatedAt") or 0) < 6 * 3600 * 1000:
        return cache
    try:
        import urllib.request
        req = urllib.request.Request("https://open.er-api.com/v6/latest/CNY",
                                     headers={"User-Agent": "OFFCUT/1.0"})
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        rates = data.get("rates") or {}
        if rates.get("USD"):
            cache = {"base": "CNY", "rates": rates, "updatedAt": now_ms, "source": "open.er-api.com"}
            _kv_set("fxCache", cache)
            return cache
    except Exception:
        pass
    if cache and cache.get("rates"):
        return cache
    return {"base": "CNY", "rates": FX_FALLBACK, "updatedAt": 0, "source": "fallback"}


LOCALE_ZH = {"CN", "TW", "HK", "MO", "SG", "MY"}
LOCALE_ES = {"ES", "MX", "AR", "CO", "CL", "PE", "VE", "EC", "GT", "CU", "BO", "DO", "HN",
             "PY", "SV", "NI", "CR", "PA", "UY", "PR"}
LOCALE_FR = {"FR", "BE", "CH", "CA", "LU", "MC", "SN", "CI", "CM", "ML", "BF", "NE", "TD",
             "MG", "CD", "CG", "GA", "BJ", "TG", "GN", "RW"}


def locale_payload(country):
    c = str(country or "").strip().upper()
    lang = "zh" if c in LOCALE_ZH else ("es" if c in LOCALE_ES else ("fr" if c in LOCALE_FR else "en"))
    return {"country": c or None, "lang": lang}


_sr_attempts = {}
_sr_lock = threading.Lock()


def _sr_rate_ok(email):
    now = time.monotonic()
    with _sr_lock:
        for k in [k for k, (_, dl) in _sr_attempts.items() if dl <= now]:
            del _sr_attempts[k]
        count, deadline = _sr_attempts.get(email, (0, now + 3600))
        if count >= 10:
            return False
        _sr_attempts[email] = (count + 1, deadline)
        return True


def _style_requests():
    return _kv_get("styleRequests", []) or []


def _save_style_requests(items):
    _kv_set("styleRequests", items[:300])


def create_style_request(body, customer):
    if not _sr_rate_ok(customer):
        return 429, {"message": "提交过于频繁，请稍后再试"}
    desc = str(body.get("description") or "").strip()[:2000]
    if len(desc) < 5:
        return 400, {"message": "请简单描述你想找的款式"}
    image = ""
    if body.get("image"):
        image = store_asset(body.get("image"), "style-request")
        if not image:
            return 400, {"message": "图片无效或过大（仅 JPG/PNG/WebP，3MB 内）"}
    try:
        qty = max(0, min(100000, int(body.get("qty") or 0)))
    except (TypeError, ValueError):
        qty = 0
    sr = {
        "id": "SR" + datetime.now().strftime("%Y%m%d%H%M%S") + secrets.token_hex(2).upper(),
        "customer": customer, "description": desc, "image": image,
        "category": str(body.get("category") or "")[:60], "qty": qty,
        "targetPrice": str(body.get("targetPrice") or "")[:60],
        "whatsapp": str(body.get("whatsapp") or "")[:40],
        "lang": _valid_lang(body.get("lang")), "status": "new", "foundProductId": "",
        "messages": [], "createdAt": now_iso(), "updatedAt": now_iso(),
    }
    with _state_lock:
        items = _style_requests()
        items.insert(0, sr)
        _save_style_requests(items)
    notify_admin("新找款咨询 {}（{}）：{}".format(sr["id"], customer, desc[:120]))
    return 201, {"id": sr["id"], "status": "new"}


def style_request_message(body, customer):
    with _state_lock:
        items = _style_requests()
        sr = next((x for x in items if x.get("id") == body.get("id") and x.get("customer") == customer), None)
        if not sr:
            return 404, {"message": "找款咨询不存在"}
        if sr.get("status") == "closed":
            return 409, {"message": "该咨询已关闭。"}
        text = str(body.get("text") or "").strip()[:2000]
        if not text:
            return 400, {"message": "请输入留言内容"}
        sr.setdefault("messages", []).append({"sender": "customer", "text": text, "time": now_iso()})
        sr["updatedAt"] = now_iso()
        _save_style_requests(items)
    notify_admin("找款咨询 {} 有新留言：{}".format(sr["id"], text[:100]))
    return 200, {"id": sr["id"], "status": sr["status"], "messages": sr["messages"]}


def sourcing_list():
    items = _style_requests()
    summary = {"total": len(items)}
    for st in ("new", "searching", "found", "notfound", "closed"):
        summary[st] = sum(1 for x in items if x.get("status") == st)
    return 200, {"sourcing": items, "summary": summary}


def sourcing_reply(body, actor):
    with _state_lock:
        items = _style_requests()
        sr = next((x for x in items if x.get("id") == body.get("id")), None)
        if not sr:
            return 404, {"message": "找款咨询不存在"}
        if sr.get("status") == "closed":
            return 409, {"message": "该咨询已关闭。"}
        text = str(body.get("text") or "").strip()[:2000]
        if not text:
            return 400, {"message": "请输入回复内容"}
        sender = "staff" if str(actor).startswith("staff:") else "admin"
        sr.setdefault("messages", []).append({"sender": sender, "text": text, "time": now_iso()})
        if sr.get("status") == "new":
            sr["status"] = "searching"
        sr["updatedAt"] = now_iso()
        _save_style_requests(items)
        audit("sourcing.reply", text[:60], sr["id"], actor=actor)
    notify_customer(sr.get("customer"), "sr_reply", {"id": sr["id"]}, sr_ctx(sr))
    return 200, {"id": sr["id"], "status": sr["status"], "messages": sr["messages"]}


def sourcing_status(body, actor):
    status = body.get("status")
    if status not in ("searching", "found", "notfound", "closed"):
        return 400, {"message": "状态无效"}
    with _state_lock:
        items = _style_requests()
        sr = next((x for x in items if x.get("id") == body.get("id")), None)
        if not sr:
            return 404, {"message": "找款咨询不存在"}
        if status == "found":
            pid = str(body.get("productId") or "").strip()
            if pid not in _products:
                return 400, {"message": "请填写已上架的商品款号"}
            sr["foundProductId"] = pid
        sr["status"] = status
        sr["updatedAt"] = now_iso()
        _save_style_requests(items)
        audit("sourcing.status", status, sr["id"], actor=actor,
              extra={"to": status, "productId": sr.get("foundProductId", "")})
    if status == "found":
        notify_customer(sr.get("customer"), "sr_found",
                        {"id": sr["id"], "product": sr.get("foundProductId", "")}, sr_ctx(sr))
    elif status == "notfound":
        notify_customer(sr.get("customer"), "sr_notfound", {"id": sr["id"]}, sr_ctx(sr))
    return 200, {"id": sr["id"], "status": status, "foundProductId": sr.get("foundProductId", "")}


def _text_field(v, limit=500):
    if isinstance(v, dict):
        v = v.get("zh") or v.get("en") or ""
    return str(v or "")[:limit]


def public_view(p, is_member=False):
    """只输出白名单字段；价格按 priceVisibility 输出：public 全员可见、member 注册可见、hidden 询价。"""
    d = {k: p[k] for k in WHITELIST if k in p}
    d.pop("moq", None)
    d.pop("materialNote", None)  # internal sourcing evidence, never public
    if d.get("leadTime"):
        d["leadTime"] = str(d["leadTime"]).replace("（待供应商确认）", "").strip()
    pv = p.get("priceVisibility") or ("public" if p.get("zone") == "tail" else "hidden")
    show_price = pv == "public" or (pv == "member" and is_member)
    d["priceState"] = "public" if show_price else ("login" if pv == "member" else "quote")
    if not show_price:
        d.pop("price", None)
        d.pop("originalRetail", None)
        d["priceTiers"] = []
    return d


def visible(p):
    if p.get("status") != "on_sale":
        return False
    return stock_of(p) > 0 if (p.get("zone") or "regular") == "tail" else True


def release_expired_locks():
    """锁超时未支付，自动释放回 on_sale。"""
    with _state_lock:
        _expire_orders()


def _parse_dt(v):
    try:
        d = datetime.fromisoformat(str(v).replace("Z", "+00:00"))
    except (TypeError, ValueError):
        return None
    return d if d.tzinfo else d.replace(tzinfo=timezone(timedelta(hours=8)))


def _expire_orders():
    now = datetime.now(timezone.utc)
    changed = False
    expired = []
    for oid, order in list(_orders.items()):
        if order.get("captureStarted"):
            continue
        status = order.get("status")
        due = False
        if status == "pending":
            until = _parse_dt(order.get("lockUntil"))
            due = bool(until and now > until)
        elif status == "awaiting_confirm":
            enq = next((e for e in _enquiries if e.get("id") == order.get("enquiryId")), None)
            q_exp = _parse_dt(((enq or {}).get("quote") or {}).get("expiresAt"))
            created = _parse_dt(order.get("createdAt"))
            due = bool((q_exp and now > q_exp) or (created and now > created + timedelta(days=7)))
        if due:
            order["status"] = "expired"
            order["closedAt"] = now_iso()
            commerce._release_tail_locks(sys.modules[__name__], order)
            changed = True
            expired.append(order)
            add_log("lock_expired", "订单超时未付款，库存释放", oid, ",".join(order.get("items") or []))
    if changed:
        save_products()
    for order in expired:
        rollback_enquiry_after_cancel(order)
        notify_customer(order.get("customer"), "expired", {"id": order["id"]}, order_ctx(order))


def list_products(params, is_member=False):
    release_expired_locks()
    zone = (params.get("zone") or [""])[0]
    all_items = [p for p in _products.values() if visible(p)]
    total_all = len(all_items)
    items = all_items if is_member else [p for p in all_items if p.get("visibility") != "member"]
    if zone:
        items = [p for p in items if p.get("zone") == zone]

    q = (params.get("q") or [""])[0].strip().lower()
    if q:
        matched_ids = {row["id"] for row in DB.query_products(zone=zone, status="on_sale", q=q)}
        items = [p for p in items if p["id"] in matched_ids]

    gender_q = (params.get("gender") or [""])[0]
    if gender_q:
        items = [p for p in items if (p.get("gender") or "unisex") == gender_q]

    for key in ("category", "style", "scene", "fabric", "grade", "reason"):
        val = (params.get(key) or [""])[0]
        if val:
            items = [p for p in items if p.get(key) == val]

    color_q = (params.get("color") or [""])[0]
    if color_q:
        def has_color(p):
            for c in p.get("colors") or []:
                if c.get("code") != color_q:
                    continue
                return any(int(s.get("stock", 0) or 0) > 0 for s in c.get("sizes") or [])
            return False
        items = [p for p in items if has_color(p)]

    size_q = (params.get("size") or [""])[0]
    if size_q:
        items = [p for p in items if size_q in size_codes_of(p)]

    price_band = (params.get("priceBand") or [""])[0]
    if price_band:
        lo, hi = _parse_band(price_band)
        items = [p for p in items if lo <= p.get("price", 0) <= hi]

    sort_by = (params.get("sort") or ["newest"])[0]
    if not is_member:
        sort_by = "newest"
    if sort_by == "price_asc":
        items.sort(key=lambda x: x.get("price", 0))
    elif sort_by == "price_desc":
        items.sort(key=lambda x: x.get("price", 0), reverse=True)
    else:
        items.sort(key=lambda x: x.get("addedAt", ""), reverse=True)

    # 排序用原始价格，输出前才做白名单与价格可见性处理
    return {"total": len(items), "totalAll": total_all, "guest": not is_member,
            "products": [public_view(p, is_member) for p in items]}


def _parse_band(band):
    mapping = {
        "0-199": (0, 199),
        "200-399": (200, 399),
        "400-699": (400, 699),
        "700+": (700, 10 ** 9),
    }
    return mapping.get(band, (0, 10 ** 9))


def delist(p, color=None, size=None, qty=None):
    """扣减尾货库存；若总库存归 0 则标记为 sold。"""
    if color and size and qty:
        for c in p.get("colors") or []:
            if c.get("code") == color:
                for s in c.get("sizes") or []:
                    if s.get("code") == size:
                        s["stock"] = max(0, int(s.get("stock", 0)) - int(qty))
        p["totalStock"] = stock_of(p)
        p["sizes"] = size_codes_of(p)
        p["sizeCode"] = derive_size_code(p)
        if p["totalStock"] <= 0:
            p["status"] = "sold"
        return
    p["status"] = "sold"
    p["totalStock"] = 0
    if "colors" in p:
        for c in p.get("colors") or []:
            for s in c.get("sizes") or []:
                s["stock"] = 0
    p["stock"] = 0


def get_product(pid, is_member=False):
    release_expired_locks()
    p = _products.get(pid)
    if not p:
        return 404, {"error": "not_found", "message": "商品不存在"}
    if not visible(p):
        return 410, {"error": "gone", "message": "这一款已经下架"}
    if not is_member and p.get("visibility") == "member":
        return 404, {"error": "member_only", "message": "该款式注册后可见"}
    return 200, public_view(p, is_member)


def order_color_image(pid, color):
    """订单行缩略图：优先取该颜色自己的主图，其次商品封面。"""
    prod = _products.get(pid)
    if not prod:
        return ""
    for c in prod.get("colors") or []:
        if color and c.get("code") != color:
            continue
        img = (c.get("images") or {}).get("main")
        if img:
            return img
    return prod.get("coverImage") or ""


def order_view(order):
    """对外输出的订单副本：补齐每个颜色对应的缩略图。"""
    data = {k: v for k, v in order.items() if k not in ("token", "reserved", "tailReserved")}
    details = []
    for item in order.get("itemDetails") or []:
        row = dict(item)
        image = order_color_image(row.get("id"), row.get("color"))
        if image:
            row["image"] = image
        details.append(row)
    if details:
        data["itemDetails"] = details
    return data


def publish_products(body):
    """批量上新。缺必填字段的商品进 draft，不进前台。"""
    incoming = body.get("products") or []
    created, drafted, updated, errors = [], [], [], []
    with _state_lock:
        for p in incoming:
            pid = p.get("id")
            if not pid:
                errors.append("缺少款号，已跳过")
                continue
            if _products.get(pid, {}).get("status") in ("locked", "sold", "archived"):
                errors.append(f"{pid} 已锁定或售出，未覆盖")
                continue
            required = REQUIRED_TAIL if p.get("zone") == "tail" else REQUIRED_REGULAR
            missing = [k for k in required if p.get(k) in (None, "")]
            if missing:
                p["status"] = "draft"
                p["_missing"] = missing
                drafted.append(pid)
            else:
                p.pop("_missing", None)
                p.setdefault("status", "on_sale")
            existed = pid in _products
            p["totalStock"] = stock_of(p)
            p["sizes"] = size_codes_of(p) or p.get("sizes") or []
            p["sizeCode"] = p.get("sizeCode") or derive_size_code(p)
            _products[pid] = p
            (updated if existed else created).append(pid)
            add_log("publish", "批量发布（{}）".format(p.get("status")), product_id=pid)
        save_products()
    return 200, {
        "created": created, "updated": updated, "drafted": drafted,
        "errors": errors,
        "message": "新增 {} / 更新 {} / 存为草稿 {}".format(len(created), len(updated), len(drafted)),
    }


# ---------------- 类型体系与询盘 ----------------

def taxonomy_public():
    out = {}
    for group, items in TAXONOMY.items():
        if group.startswith("_"):
            continue
        out[group] = sorted(items, key=lambda x: x.get("order", 999))
    return out


def add_taxonomy_item(body):
    """自由新增类型（品类/风格/场景/面料/颜色/尺码）：只需填写中文或英文名称即可，其余语言与标识可自动补全。"""
    global TAXONOMY
    import re as _re
    group = str(body.get("group", "")).strip()
    raw_key = str(body.get("key", "")).strip()
    labels = body.get("labels") or {}
    aliases = body.get("aliases") or []
    if group not in TAXONOMY or group.startswith("_"):
        return 400, {"error": "bad_group", "message": "未知的类型分组"}
    zh_val = str(labels.get("zh") or "").strip()
    en_val = str(labels.get("en") or "").strip()
    primary = zh_val or en_val
    if not primary:
        return 400, {"error": "missing_labels", "message": "请至少填写中文或英文名称"}
    if not raw_key:
        slug = _re.sub(r"[^a-z0-9]+", "_", en_val.lower()).strip("_") if en_val else ""
        raw_key = slug or ("custom_" + secrets.token_hex(3))
    key = raw_key.upper() if group == "size" else _re.sub(r"[^a-z0-9_]+", "_", raw_key.lower().replace(" ", "_")).strip("_")
    if not key:
        return 400, {"error": "missing_key", "message": "类型标识无效"}
    items = TAXONOMY[group]
    existing_item = next((i for i in items if i.get("key") == key), None)
    if existing_item is not None:
        if body.get("catGroup"):
            existing_item["group"] = str(body["catGroup"])
        if body.get("order") is not None:
            existing_item["order"] = int(body["order"])
        if labels:
            existing_item["labels"] = {**(existing_item.get("labels") or {}), **{k: v for k, v in labels.items() if v}}
        save_taxonomy()
        return 200, {"message": "类型已更新", "item": existing_item, "taxonomy": taxonomy_public()}
    # 名称去重：同一分组下中文/英文名称或别名重复时拒绝，避免出现两条同名类型
    incoming_names = {n.casefold() for n in (zh_val, en_val) if n}
    for existing in items:
        known = {str(v).strip().casefold() for v in (existing.get("labels") or {}).values() if str(v).strip()}
        known |= {str(a).strip().casefold() for a in existing.get("aliases") or [] if str(a).strip()}
        if incoming_names & known:
            return 409, {"error": "exists", "message": "该类型已存在：{}".format(existing.get("key"))}
    filled_labels = {
        "zh": zh_val or en_val,
        "en": en_val or zh_val,
        "es": str(labels.get("es") or "").strip() or en_val or zh_val,
        "fr": str(labels.get("fr") or "").strip() or en_val or zh_val,
    }
    item = {
        "key": key,
        "labels": filled_labels,
        "aliases": sorted({str(a).strip().lower() for a in aliases if str(a).strip()} | {key.lower(), filled_labels["zh"].lower(), filled_labels["en"].lower()}),
        "order": int(body["order"]) if body.get("order") is not None else max([i.get("order", 0) for i in items] + [0]) + 1,
        "custom": True,
    }
    if body.get("catGroup"):
        item["group"] = str(body["catGroup"])
    items.append(item)
    save_taxonomy()
    add_log("taxonomy_added", "新增类型 {}/{}".format(group, key))
    return 201, {"message": "类型已新增", "item": item, "taxonomy": taxonomy_public()}


def delete_taxonomy_item(body):
    """删除自定义类型。"""
    global TAXONOMY
    group = str(body.get("group", "")).strip()
    key = str(body.get("key", "")).strip()
    if group not in TAXONOMY or group.startswith("_") or not key:
        return 400, {"message": "参数无效"}
    items = TAXONOMY[group]
    idx = next((i for i, it in enumerate(items) if it.get("key") == key), None)
    if idx is None:
        return 404, {"message": "未找到该类型"}
    items.pop(idx)
    save_taxonomy()
    add_log("taxonomy_deleted", "删除类型 {}/{}".format(group, key))
    return 200, {"message": "已删除类型", "taxonomy": taxonomy_public()}


def _clean_enquiry_items(items):
    """校验询盘条目（款/色/码/数量），返回 (cleaned, error)。"""
    if not isinstance(items, list) or not items:
        return None, (400, {"error": "empty_enquiry", "message": "请填写有效的询盘资料"})
    cleaned, total_qty, wholesale_qty, tail_qty, tail_subtotal, variants = [], 0, 0, 0, 0, set()
    for it in items:
        if not isinstance(it, dict) or not isinstance(it.get("styleId"), str):
            return None, (400, {"message": "询盘包含无效商品，请检查后再提交。"})
        prod = _products.get(it["styleId"])
        if not prod or not visible(prod):
            return None, (409, {"message": "有商品已下架或无库存，请移除后再提交询盘。"})
        zone = prod.get("zone") or "regular"
        color = str(it.get("color", ""))
        size = str(it.get("size", "")).upper()
        qty = it.get("qty")
        variant = (prod["id"], color, size)
        if type(qty) is not int or qty <= 0 or variant in variants:
            return None, (400, {"message": "请检查询盘数量和重复规格。"})
        variants.add(variant)
        matched_stock = None
        for c in prod.get("colors") or []:
            if c.get("code") == color:
                for s in c.get("sizes") or []:
                    if s.get("code") == size:
                        matched_stock = int(s.get("stock", 0) or 0)
        if matched_stock is None:
            return None, (409, {"message": f"{prod['id']} ({color}/{size}) 规格不存在，请更新后再提交。"})
        if zone == "tail" and matched_stock <= 0:
            return None, (409, {"message": f"{prod['id']} ({color}/{size}) 暂无库存，请更新后再提交。"})
        if zone == "tail" and qty > matched_stock:
            return None, (409, {"message": f"尾货 {prod['id']} ({color}/{size}) 当前库存仅 {matched_stock} 件。"})
        if zone == "regular" and prod.get("packRule") != "full_run":
            min_per = prod.get("minPerVariant") or 5
            if qty < min_per:
                return None, (400, {"error": "min_per_variant",
                                    "message": f"{prod['id']} ({color}/{size}) 散批每码至少 {min_per} 件。"})
        unit_price = int(prod.get("price") or 0) if zone == "tail" else 0
        cleaned.append({
            "styleId": prod["id"],
            "zone": zone,
            "title": prod.get("title") or {},
            "color": color,
            "size": size,
            "qty": qty,
            "unitPrice": unit_price,
        })
        total_qty += qty
        if zone == "tail":
            tail_qty += qty
            tail_subtotal += unit_price * qty
        else:
            wholesale_qty += qty
    minimum = min_pieces()
    if total_qty < minimum:
        return None, (400, {"error": "moq",
                            "message": f"每笔订单至少 {minimum} 件（可多款混批），当前 {total_qty} 件。"})
    if tail_qty > 0 and wholesale_qty == 0:
        return None, (400, {"error": "tail_requires_wholesale",
                            "message": "尾货须与批发款凑单，请至少加入一款批发商品。"})
    if True:
        runs = {}
        for it in cleaned:
            if it["zone"] == "regular" and (_products.get(it["styleId"]) or {}).get("packRule") == "full_run":
                runs.setdefault((it["styleId"], it["color"]), {})[it["size"]] = it["qty"]
        for (style_id, color), by_size in runs.items():
            prod = _products.get(style_id) or {}
            all_sizes = []
            for c in prod.get("colors") or []:
                if c.get("code") == color:
                    all_sizes = [str(s.get("code", "")).upper() for s in c.get("sizes") or []]
            qtys = [by_size.get(size, 0) for size in all_sizes]
            if qtys and (any(q <= 0 for q in qtys) or len(set(qtys)) != 1):
                return None, (400, {"error": "full_run",
                                    "message": f"{style_id} ({color}) 为齐码整手款（每个尺码数量一致）。"})
    return {
        "items": cleaned,
        "totalQty": total_qty,
        "wholesaleQty": wholesale_qty,
        "tailQty": tail_qty,
        "tailSubtotal": tail_subtotal,
    }, None


def create_enquiry(body, customer=None):
    """统一询盘单（EXW 出厂价）：同时支持批发常规款与尾货特价款，单据内分别统计件数与尾货参考小计。"""
    contact = body.get("contact") or {}
    if not isinstance(contact, dict):
        return 400, {"error": "empty_enquiry", "message": "请填写有效的询盘资料"}
    cleaned, err = _clean_enquiry_items(body.get("items") or [])
    if err:
        return err

    if customer and not (contact.get("email") or contact.get("whatsapp")):
        contact["email"] = customer
    eid = "ENQ" + datetime.now().strftime("%Y%m%d%H%M%S") + secrets.token_hex(2).upper()
    enq = {
        "id": eid,
        **cleaned,
        "priceType": "EXW",
        "contact": {k: str(contact.get(k) or "").strip()[:2000] for k in ("name", "company", "email", "whatsapp", "country", "destination", "timeline", "note")},
        "status": "new",
        "createdAt": now_iso(),
        "updatedAt": now_iso(),
        "customer": customer,
        "lang": _valid_lang(body.get("lang")),
        "messages": [],
    }
    with _state_lock:
        _enquiries.append(enq)
        save_enquiries()
        add_log("enquiry_received",
                f"EXW 询盘单 批发{cleaned['wholesaleQty']}件 + 尾货{cleaned['tailQty']}件", eid)
    return 201, {
        "enquiryId": eid,
        "itemCount": len(cleaned["items"]),
        "totalQty": cleaned["totalQty"],
        "wholesaleQty": cleaned["wholesaleQty"],
        "tailQty": cleaned["tailQty"],
        "message": "询盘单已提交",
    }


def update_enquiry_items(body, customer):
    """客户在报价/议价阶段调整数量与款式：原报价作废，等待商家重新报价。"""
    eid = body.get("id")
    if not isinstance(eid, str):
        return 400, {"message": "请选择要修改的询盘。"}
    with _state_lock:
        enq = next((e for e in _enquiries if e["id"] == eid), None)
        if not enq or enq.get("archivedAt") or enq.get("customer") != customer:
            return 404, {"message": "询盘不存在。"}
        if enq["status"] not in ("new", "contacted", "quoted", "negotiating"):
            return 409, {"message": "该询盘已转订单或已关闭，不能修改。"}
        cleaned, err = _clean_enquiry_items(body.get("items") or [])
        if err:
            invalid = []
            for it in body.get("items") or []:
                if not isinstance(it, dict):
                    continue
                prod = _products.get(it.get("styleId"))
                size_ok = bool(prod) and any(
                    c.get("code") == str(it.get("color", "")) and
                    any(s.get("code") == str(it.get("size", "")).upper() for s in c.get("sizes") or [])
                    for c in prod.get("colors") or [])
                if not prod or not visible(prod) or not size_ok:
                    invalid.append({"styleId": it.get("styleId"), "color": it.get("color"),
                                    "size": it.get("size"), "reason": "已下架或规格不存在"})
            code, payload = err
            if invalid:
                payload = {**payload, "invalidLines": invalid}
            return code, payload
        enq["itemsBackup"] = enq.get("items")
        if enq.get("quote"):
            enq["quoteBackup"] = enq.pop("quote")
            note = "客户修改了数量/款式，原报价作废，请重新报价。"
        else:
            note = "客户更新了询盘清单。"
        enq.update(cleaned)
        enq["status"] = "negotiating"
        enq.setdefault("messages", []).append({"sender": "customer", "text": note, "time": now_iso()})
        enq["updatedAt"] = now_iso()
        save_enquiries()
        add_log("enquiry_items", note, eid)
        return 200, {"id": eid, "status": enq["status"], "totalQty": enq["totalQty"],
                     "wholesaleQty": enq["wholesaleQty"], "tailQty": enq["tailQty"],
                     "itemCount": len(enq["items"]), "message": "清单已更新，等待商家重新报价"}


def save_enquiries():
    DB.save(enquiries={e["id"]: e for e in _enquiries})



# ---------------- 草稿回收站 ----------------

def assets_snapshot():
    """返回已删除草稿回收站、分类体系与大模型配置。"""
    with ASSETS._LOCK:
        state = ASSETS.load_state(PIPE_CFG)
    return {
        "archived": list(state.get("archivedStyles", {}).values()),
        "taxonomy": taxonomy_public(),
        "ai": AUTOMATION.public_settings(PIPE_CFG),
    }


def add_enquiry_message(body, sender, customer=None):
    """客户质疑价格/议价留言，或管理者回复留言。"""
    eid = body.get("id")
    text = str(body.get("text") or "").strip()[:2000]
    if not isinstance(eid, str) or not text:
        return 400, {"message": "请输入留言内容"}
    with _state_lock:
        record = next((e for e in _enquiries if e["id"] == eid), None)
        if not record or record.get("archivedAt"):
            return 404, {"message": "询盘不存在"}
        if sender == "customer" and record.get("customer") != customer:
            return 404, {"message": "询盘不存在"}
        if record["status"] in ("accepted", "closed", "invalid"):
            return 409, {"message": "该询盘已转订单或已关闭"}
        msgs = record.setdefault("messages", [])
        msgs.append({"sender": sender, "text": text, "time": now_iso()})
        if sender == "customer" and record["status"] == "quoted":
            record["status"] = "negotiating"
        if sender != "customer" and record["status"] == "new":
            record["status"] = "contacted"
        record["updatedAt"] = now_iso()
        save_enquiries()
        add_log("enquiry_message", f"{sender}: {text[:40]}", eid)
        if sender != "customer":
            notify_customer(record.get("customer"), "reply", {"id": eid}, enq_ctx(record))
        return 200, {"id": eid, "status": record["status"], "messages": msgs}


ENQUIRY_TRANSITIONS = {
    "new": ("contacted", "closed", "invalid"),
    "contacted": ("quoted", "negotiating", "closed", "invalid"),
    "quoted": ("negotiating", "closed", "invalid"),
    "negotiating": ("quoted", "closed", "invalid"),
    "accepted": ("closed",),
    "closed": ("negotiating",),
    "invalid": ("new",),
}


def set_enquiry_status(body, actor="admin"):
    status = body.get("status")
    if status not in ("new", "contacted", "quoted", "negotiating", "accepted", "closed", "invalid"):
        return 400, {"message": "询盘状态无效"}
    with _state_lock:
        record = next((e for e in _enquiries if e["id"] == body.get("id")), None)
        if record is None:
            return 404, {"message": "询盘不存在"}
        frm = record["status"]
        if frm != status and status not in ENQUIRY_TRANSITIONS.get(frm, ()):
            return 409, {"message": f"询盘当前为 {frm}，不能直接改为 {status}。"}
        if status == "quoted" and not record.get("quote"):
            return 409, {"message": "该询盘还没有报价，请先报价。"}
        if frm != status:
            record["status"] = status
            record["updatedAt"] = now_iso()
            save_enquiries()
            audit("enquiry.status", f"{frm} -> {status}", record["id"], actor=actor,
                  extra={"from": frm, "to": status})
        return 200, {"id": record["id"], "status": status}


def edit_catalogue_product(body, staff_user=None, actor="admin"):
    pid = body.get("id")
    if not isinstance(pid, str):
        return 400, {"message": "款号无效"}
    with _state_lock:
        release_expired_locks()
        p = _products.get(pid)
        if p is None:
            return 404, {"message": "商品不存在"}
        if p.get("status") in ("locked", "sold", "archived"):
            return 409, {"message": "已锁定、已售罄或已删除的商品不可编辑"}
        if body.get("baseUpdatedAt") and p.get("updatedAt") and str(body["baseUpdatedAt"]) != str(p["updatedAt"]):
            return 409, {"message": "该商品刚被他人修改，请刷新后重试，以免覆盖。"}
        title, stocks = body.get("title"), body.get("stocks")
        if not isinstance(title, dict) or not isinstance(stocks, list):
            return 400, {"message": "商品资料格式无效"}
        titles = {lang: str(title.get(lang) or "").strip()[:300] for lang in ("en", "zh", "es", "fr")}
        if not any(titles.values()):
            return 400, {"message": "请至少填写一种语言的标题"}
        variants = {(c["code"], s["code"]): s for c in p.get("colors", []) for s in c.get("sizes", [])}
        proposed = {}
        for row in stocks:
            if not isinstance(row, dict) or not isinstance(row.get("color"), str) or not isinstance(row.get("size"), str):
                return 400, {"message": "规格格式无效"}
            key = row["color"], row["size"]
            qty = row.get("stock")
            if key not in variants or key in proposed or type(qty) is not int or not 0 <= qty <= 1_000_000:
                return 400, {"message": "规格或库存数量无效"}
            proposed[key] = qty
        if proposed.keys() != variants.keys():
            return 400, {"message": "规格已变化，请刷新后重试"}
        total = sum(proposed.values()) if variants else stock_of(p)
        if p["zone"] == "tail" and not staff_user:
            price = body.get("price")
            if type(price) is not int or price <= 0:
                return 400, {"message": "尾货需要有效 EXW 售价"}
            p["price"] = price
        for key, qty in proposed.items():
            variants[key]["stock"] = qty
        p["title"] = titles
        p["totalStock"] = total
        p["sizes"] = size_codes_of(p)
        p["sizeCode"] = derive_size_code(p)
        if total == 0 and p["zone"] == "tail":
            p["status"] = "off_sale"
        p["updatedAt"] = now_iso()
        save_products()
        if p.get("assetId"):
            with ASSETS._LOCK:
                st = ASSETS.load_state(PIPE_CFG)
                draft = st["styles"].get(p["assetId"])
                if draft:
                    draft["title"] = titles
                    if p["zone"] == "tail":
                        draft["price"] = p["price"]
                    for dc in draft.get("colors") or []:
                        pc = next((x for x in p.get("colors") or [] if x["code"] == dc["code"]), None)
                        if pc:
                            dc["sizes"] = [dict(s) for s in pc.get("sizes") or [] if int(s.get("stock", 0)) > 0]
                    ASSETS.validate_style(draft, PIPE_CFG)
                    ASSETS.save_state(PIPE_CFG, st)
        add_log("product_edit", "商品资料与库存已更新", product_id=pid)
        return 200, {"id": pid, "product": p}




def _image_extension(raw_bytes):
    """校验上传图片并返回规范扩展名；损坏或不支持的图片抛 ValueError。"""
    from PIL import Image as _Image
    try:
        with _Image.open(io.BytesIO(raw_bytes)) as pic:
            ext = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp", "GIF": "gif"}.get(pic.format)
            pic.verify()
    except (OSError, ValueError, SyntaxError, struct.error, binascii.Error,
            _Image.DecompressionBombError):
        raise ValueError("broken_image")
    if not ext:
        raise ValueError("unsupported_image")
    return ext


def generate_packshots(body):
    """调用本机 ComfyUI 抠图 + 统一白底画布，返回电商主图 dataURL。"""
    import base64 as _b64
    import io as _io
    import tempfile

    images = body.get("images") or []
    if not isinstance(images, list) or not images:
        return 400, {"message": "请先上传要处理的颜色图片"}
    if len(images) > 6:
        return 400, {"message": "一次最多生成 6 张"}
    try:
        from comfyui_client import ComfyUIClient
    except ImportError:
        return 503, {"message": "本机缺少 ComfyUI 客户端依赖（requests）"}
    pack_cfg = json.loads(json.dumps(PIPE_CFG))
    try:
        raw_timeout = os.environ.get("OFFCUT_PACKSHOT_TIMEOUT") or pack_cfg["comfyui"].get("packshotTimeoutSec") or 300
        pack_cfg["comfyui"]["timeoutSec"] = int(raw_timeout)
    except (TypeError, ValueError):
        pack_cfg["comfyui"]["timeoutSec"] = 300
    client = ComfyUIClient(pack_cfg, ASSETS.PIPELINE_DIR)
    if not client.available():
        return 409, {"message": "未连接本地 ComfyUI（127.0.0.1:8188），请先启动 ComfyUI 后重试"}
    if client.busy():
        return 409, {"message": "ComfyUI 正在处理其他任务，请等当前出图完成后再试"}

    out = []
    for raw in images:
        if not isinstance(raw, str) or not raw.strip():
            continue
        data = raw.split(",", 1)[1] if raw.startswith("data:") else raw
        try:
            blob = _b64.b64decode(data, validate=True)
            _image_extension(blob)
        except (ValueError, binascii.Error):
            return 400, {"message": "存在损坏或不支持的图片文件"}
        suffix = ".png" if blob[:8] == b"\x89PNG\r\n\x1a\n" else ".jpg"
        with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as temp:
            temp.write(blob)
            path = temp.name
        try:
            cutout = client.run(path)
            canvas = image_processor.fit_canvas(cutout, PIPE_CFG)
            canvas = image_processor.add_watermark(canvas, PIPE_CFG)
            stream = _io.BytesIO()
            canvas.save(stream, "JPEG", quality=90, optimize=True)
            out.append("data:image/jpeg;base64," + _b64.b64encode(stream.getvalue()).decode())
        except Exception as exc:  # noqa: BLE001 - 网关/工作流错误统一反馈
            return 502, {"message": "ComfyUI 出图失败：{}".format(str(exc)[:200])}
        finally:
            try:
                os.unlink(path)
            except OSError:
                pass
    if not out:
        return 400, {"message": "没有可处理的图片"}
    return 200, {"images": out, "engine": "comfyui", "count": len(out)}


def save_direct_product(body, staff_user=None, actor="admin"):
    """一体化商品新建/编辑/上架：图片直接转存到当前目录 products/<SKU>/<color>/ 下。"""
    import base64 as _b64
    import re as _re

    zone = body.get("zone") or "regular"
    if zone not in ("regular", "tail"):
        return 400, {"message": "分区无效（请选择批发或尾货）"}
    raw_id = str(body.get("id") or "").strip().upper()
    if raw_id:
        if not _re.fullmatch(r"[A-Z0-9][A-Z0-9_-]{1,39}", raw_id):
            return 400, {"message": "款号须为 2–40 位字母、数字、连字符或下划线"}
        pid = raw_id
    else:
        prefix = "RG-" if zone == "regular" else "TW-"
        pid = prefix + secrets.token_hex(3).upper()

    category = str(body.get("category") or "").strip()
    if not category:
        return 400, {"message": "请选择商品类型（类目）"}

    # 已锁定或售出的款不允许覆盖：提前拦截，避免白写入图片文件
    existing = _products.get(pid)
    if existing and existing.get("status") in ("locked", "sold"):
        return 409, {"message": "该款号已被订单锁定或售出，不能覆盖"}

    title_in = body.get("title") or {}
    if not isinstance(title_in, dict):
        return 400, {"message": "标题格式无效"}
    titles = {l: str(title_in.get(l) or "").strip()[:300] for l in ("zh", "en", "es", "fr")}
    if not (titles["zh"] or titles["en"]):
        return 400, {"message": "请至少填写中文或英文商品标题"}
    if not titles["en"]:
        titles["en"] = titles["zh"]
    if not titles["zh"]:
        titles["zh"] = titles["en"]

    desc_in = body.get("description") or {}
    descriptions = {l: str(desc_in.get(l) or "").strip()[:4000] for l in ("zh", "en", "es", "fr")} if isinstance(desc_in, dict) else {}

    colors_in = body.get("colors") or []
    if not isinstance(colors_in, list) or not colors_in:
        return 400, {"message": "请至少添加一个颜色并上传图片"}


    publish = body.get("publish") is True
    if staff_user and not existing:
        publish = False
    if existing and body.get("baseUpdatedAt") and existing.get("updatedAt") and \
            str(body["baseUpdatedAt"]) != str(existing["updatedAt"]):
        return 409, {"message": "该商品刚被他人修改，请刷新后重试，以免覆盖。"}
    try:
        price = float(body.get("price") or 0)
    except (TypeError, ValueError):
        price = 0
    if zone == "tail":
        price = int(price)
        if price <= 0:
            return 400, {"message": "尾货须填写大于 0 的售价"}
    visibility = "member" if body.get("visibility") == "member" else "public"
    price_visibility = body.get("priceVisibility") if body.get("priceVisibility") in ("public", "member", "hidden") else ("public" if zone == "tail" else "hidden")
    if staff_user and existing:
        price = existing.get("price") or 0
        visibility = existing.get("visibility") or "public"
        price_visibility = existing.get("priceVisibility") or price_visibility
    if price_visibility != "hidden" and price <= 0:
        return 400, {"message": "价格设为公开/注册可见时须填写大于 0 的批发价"}
    pack_rule = "full_run" if body.get("packRule") == "full_run" else "free"
    try:
        min_per_variant = max(1, int(body.get("minPerVariant") or 5))
    except (TypeError, ValueError):
        min_per_variant = 5
    price_tiers = []
    for tier in body.get("priceTiers") or []:
        if isinstance(tier, dict):
            try:
                mq, tp = int(tier.get("minQty") or 0), float(tier.get("price") or 0)
            except (TypeError, ValueError):
                continue
            if mq > 0 and tp > 0:
                price_tiers.append({"minQty": mq, "price": tp})
    if staff_user and existing:
        price_tiers = existing.get("priceTiers") or []

    seen_codes = set()
    total_bytes = 0
    safe_cat = _re.sub(r"[^a-z0-9_-]+", "_", category.lower()).strip("_") or "uncategorized"
    sku_dir = os.path.join(PRODUCTS_DIR, safe_cat, pid)

    # 先完整校验所有颜色（图片 + 尺码），全部通过后再落盘，避免中途失败留下残缺文件
    plan = []
    for c_in in colors_in:
        if not isinstance(c_in, dict):
            return 400, {"message": "颜色资料格式无效"}
        c_code = str(c_in.get("code") or "").strip()
        if not c_code or c_code in seen_codes:
            return 400, {"message": "颜色不能为空且不能重复"}
        seen_codes.add(c_code)

        imgs_in = c_in.get("images") or []
        if not isinstance(imgs_in, list) or not imgs_in:
            return 400, {"message": f"颜色 {c_code} 请至少上传一张图片"}

        entries = []
        for img_item in imgs_in:
            if isinstance(img_item, dict) and img_item.get("url"):
                u = str(img_item["url"])
                entries.append({"url": u if u.startswith("/media/") else u.lstrip("/")})
                continue
            b64_raw = img_item.get("data") if isinstance(img_item, dict) else str(img_item)
            if not b64_raw:
                continue
            if "," in b64_raw and b64_raw.startswith("data:"):
                b64_raw = b64_raw.split(",", 1)[1]
            try:
                raw_bytes = _b64.b64decode(b64_raw, validate=True)
            except (TypeError, ValueError, binascii.Error):
                return 400, {"message": "存在损坏或不支持的图片文件"}
            if len(raw_bytes) > 3_400_000:
                return 400, {"message": "单张图片不能超过 3MB"}
            total_bytes += len(raw_bytes)
            if total_bytes > 24 * 1024 * 1024:
                return 400, {"message": "单款图片总大小不能超过 24 MB"}
            try:
                ext = _image_extension(raw_bytes)
            except ValueError:
                return 400, {"message": "存在损坏或不支持的图片文件"}
            entries.append({"bytes": raw_bytes, "ext": ext})
        if not entries:
            return 400, {"message": f"颜色 {c_code} 没有有效图片"}

        sizes_out = []
        for sz in c_in.get("sizes") or []:
            sz_code = str(sz.get("code") or "").strip().upper()
            try:
                qty = max(0, int(sz.get("stock") or 0))
            except (TypeError, ValueError):
                qty = 0
            if sz_code:
                sizes_out.append({"code": sz_code, "stock": qty})
        if not sizes_out:
            return 400, {"message": f"颜色 {c_code} 请至少填写一个尺码"}
        plan.append((c_code, entries, sizes_out, c_in.get("mainIndex")))

    built_colors = []
    for c_code, entries, sizes_out, main_index in plan:
        color_dir = os.path.join(sku_dir, c_code)
        os.makedirs(color_dir, exist_ok=True)
        saved_paths = []
        for idx, entry in enumerate(entries, 1):
            if "url" in entry:
                saved_paths.append(entry["url"])
                continue
            fname = f"{idx:02d}_{secrets.token_hex(3)}.{entry['ext']}"
            fpath = os.path.join(color_dir, fname)
            with open(fpath, "wb") as wf:
                wf.write(entry["bytes"])
            saved_paths.append(f"products/{safe_cat}/{pid}/{c_code}/{fname}")

        main_idx = int(main_index or 0)
        if not 0 <= main_idx < len(saved_paths):
            main_idx = 0
        main_img = saved_paths[main_idx]
        details_imgs = [p_item for i, p_item in enumerate(saved_paths) if i != main_idx]

        built_colors.append({
            "code": c_code,
            "sizes": sizes_out,
            "images": {"main": main_img, "outline": "", "details": details_imgs},
        })

    # 处理独立商品封面主图（coverImage）
    cover_in = body.get("coverImage")
    cover_path = ""
    if isinstance(cover_in, dict):
        if cover_in.get("url"):
            cover_path = str(cover_in["url"]).lstrip("/")
        elif cover_in.get("data"):
            b64_c = cover_in["data"]
            if "," in b64_c and b64_c.startswith("data:"):
                b64_c = b64_c.split(",", 1)[1]
            try:
                raw_c = _b64.b64decode(b64_c, validate=True)
            except (TypeError, ValueError, binascii.Error):
                return 400, {"message": "封面图损坏或格式不支持"}
            if len(raw_c) > 3_400_000:
                return 400, {"message": "单张图片不能超过 3MB"}
            total_bytes += len(raw_c)
            if total_bytes > 24 * 1024 * 1024:
                return 400, {"message": "单款图片总大小不能超过 24 MB"}
            try:
                ext_c = _image_extension(raw_c)
            except ValueError:
                return 400, {"message": "封面图损坏或格式不支持"}
            os.makedirs(sku_dir, exist_ok=True)
            cfname = f"cover_{secrets.token_hex(4)}.{ext_c}"
            with open(os.path.join(sku_dir, cfname), "wb") as wf:
                wf.write(raw_c)
            cover_path = f"products/{safe_cat}/{pid}/{cfname}"
        elif cover_in.get("colorIndex") is not None:
            ci = int(cover_in.get("colorIndex") or 0)
            ii = int(cover_in.get("imageIndex") or 0)
            if 0 <= ci < len(built_colors):
                c_imgs = [built_colors[ci]["images"]["main"]] + list(built_colors[ci]["images"].get("details") or [])
                if 0 <= ii < len(c_imgs):
                    cover_path = c_imgs[ii]
    elif isinstance(cover_in, str) and cover_in.strip():
        cover_path = cover_in.strip().lstrip("/")
    if not cover_path and built_colors:
        cover_path = built_colors[0]["images"]["main"]

    total_stock = sum(s["stock"] for c in built_colors for s in c["sizes"])


    with _state_lock:
        existing = _products.get(pid)
        if existing and existing.get("status") in ("locked", "sold"):
            return 409, {"message": "该款号已被订单锁定或售出，不能覆盖"}
        all_sizes = sorted({s["code"] for c in built_colors for s in c["sizes"]})
        prod = {
            "id": pid,
            "zone": zone,
            "slug": pid.lower(),
            "title": titles,
            "gender": body.get("gender") if body.get("gender") in ("women", "men", "unisex") else "unisex",
            "category": category,
            "style": str(body.get("style") or "minimal"),
            "scene": str(body.get("scene") or "daily"),
            "fabric": str(body.get("fabric") or ""),
            "coverImage": cover_path,
            "colors": built_colors,
            "sizes": all_sizes,
            "sizeCode": all_sizes[0] if len(all_sizes) == 1 else "MULTI",
            "totalStock": total_stock,
            "price": price,
            "visibility": visibility,
            "featured": bool(body.get("featured")) if "featured" in body else bool((existing or {}).get("featured")),
            "priceVisibility": price_visibility,
            "packRule": pack_rule,
            "minPerVariant": min_per_variant,
            "priceTiers": price_tiers,
            "measurements": body.get("measurements") if isinstance(body.get("measurements"), (str, dict, list)) else "",
            "materialNote": _text_field(body.get("materialNote"), 500),
            "leadTime": _text_field(body.get("leadTime"), 200),
            "status": "on_sale" if publish else ((existing or {}).get("status") or "draft"),
            "addedAt": (existing or {}).get("addedAt") or now_iso(),
            "updatedAt": now_iso(),
            "tags": ["new_arrival"] if zone == "tail" else ["core"],
            "listing": {"description": descriptions},
        }
        if zone == "tail":
            grade = str(body.get("grade") or "A").upper()[:1] or "A"
            prod["grade"] = grade if grade in ("A", "B", "C") else "A"
            prod["reason"] = str(body.get("reason") or "sample")
            prod["defectNote"] = str(body.get("defectNote") or "").strip()[:1000] or ASSETS.LEX_DEFECT.get(prod["grade"], ASSETS.LEX_DEFECT["A"])
            prod["originalRetail"] = int(float(body.get("originalRetail") or 0))
        _products[pid] = prod
        DB.upsert_one("products", pid, prod)
        audit("product.save", f"{'上架' if publish else '保存草稿'} -> products/{pid}/", product_id=pid,
              actor=actor, extra={"publish": publish})
    return 200, {"product": prod, "id": pid, "updatedAt": prod["updatedAt"],
                 "message": "商品已成功上架！" if publish else "已保存为草稿"}


def set_product_status(body, actor="admin"):
    ids, status = body.get("ids", [body.get("id")]), body.get("status")
    if not isinstance(ids, list) or not ids or not all(isinstance(pid, str) for pid in ids) or status not in ("on_sale", "off_sale", "draft"):
        return 400, {"message": "商品或目标状态无效"}
    ids = list(dict.fromkeys(ids))
    with _state_lock:
        release_expired_locks()
        products = [_products.get(pid) for pid in ids]
        if any(p is None for p in products):
            return 404, {"message": "部分商品不存在，请刷新后重试"}
        if any(p["status"] not in ("on_sale", "off_sale", "draft") for p in products):
            return 409, {"message": "锁定或售罄商品不能上下架"}
        changed = [p for p in products if p["status"] != status]
        if changed:
            changes = [{"id": p["id"], "from": p["status"], "to": status} for p in changed]
            for p in changed:
                p["status"] = status
                p["updatedAt"] = now_iso()
            save_products()
            audit("product.status", "上架" if status == "on_sale" else "下架",
                  product_id=",".join(p["id"] for p in changed), actor=actor, extra={"changes": changes})
        return 200, {"id": ids[0], "ids": ids, "status": status, "updated": len(changed)}


def archive_product(body, actor="admin"):
    ids = archive_ids(body)
    if not ids:
        return 400, {"message": "请选择要处理的商品。"}
    restore = body.get("restore") is True
    with _state_lock:
        release_expired_locks()
        products = [_products.get(pid) for pid in ids]
        if any(p is None for p in products):
            return 404, {"message": "商品不存在。"}
        if restore:
            if any(p["status"] != "archived" for p in products):
                return 409, {"message": "商品尚未归档。"}
            for p in products:
                previous = p.pop("archivedStatus", "")
                if previous == "sold":
                    p["status"] = "sold"
                elif previous == "on_sale" and stock_of(p) > 0:
                    # 恢复删除前的在售状态，否则恢复后仍不在前台展示
                    p["status"] = "on_sale"
                else:
                    p["status"] = "off_sale"
        else:
            if any(p["status"] == "locked" for p in products) or any(
                    order["status"] == "pending" and any(pid in ids for pid in order.get("items", []))
                    for order in _orders.values()):
                return 409, {"message": "商品关联待付款订单，暂不能删除。"}
            for p in products:
                if p["status"] != "archived":
                    p["archivedStatus"] = p["status"]
                    p["status"] = "archived"
        for p in products:
            p["updatedAt"] = now_iso()
        save_products()
        asset_ids = [p.get("assetId") for p in products if p.get("assetId")]
        if asset_ids:
            with ASSETS._LOCK:
                st = ASSETS.load_state(PIPE_CFG)
                for aid in asset_ids:
                    d = st["styles"].get(aid)
                    if d:
                        if restore:
                            d["status"] = "published"
                        else:
                            d["status"] = "draft"
                            d["productId"] = ""
                            ASSETS.validate_style(d, PIPE_CFG)
                ASSETS.save_state(PIPE_CFG, st)
        audit("product.archive", "恢复" if restore else "删除", product_id=",".join(ids), actor=actor)
        return 200, {"ids": ids, "status": products[0]["status"]}




def purge_products(body):
    """彻底删除已归档（已删除）的商品，从数据库永久移除。"""
    import shutil as _shutil
    ids = archive_ids(body)
    if not ids:
        return 400, {"message": "请选择要彻底删除的商品。"}
    with _state_lock:
        products = [_products.get(pid) for pid in ids]
        if any(prod is None for prod in products):
            return 404, {"message": "部分商品不存在。"}
        if any(prod.get("status") != "archived" for prod in products):
            return 409, {"message": "仅已删除（回收站）中的商品可以彻底删除，请先删除至回收站。"}
        for pid in ids:
            removed = _products.pop(pid, None)
            DB.delete_one("products", pid)
            cat_name = str((removed or {}).get("category") or "")
            for cand in (os.path.join(PRODUCTS_DIR, pid), os.path.join(PRODUCTS_DIR, cat_name, pid) if cat_name else ""):
                if cand and os.path.isdir(cand):
                    _shutil.rmtree(cand, ignore_errors=True)
        add_log("product_purge", "彻底删除商品", product_id=",".join(ids))
    return 200, {"ids": ids, "purged": len(ids)}


def purge_drafts(body):
    """彻底删除已删除草稿，从 styles.json 永久移除。"""
    import shutil as _shutil
    ids = archive_ids(body)
    if not ids:
        return 400, {"message": "请选择要彻底删除的草稿。"}
    with ASSETS._LOCK:
        state = ASSETS.load_state(PIPE_CFG)
        archived = state.get("archivedStyles") or {}
        removed = []
        for sid in ids:
            info = archived.pop(sid, None)
            style = state.get("styles", {}).pop(sid, None)
            if info or style:
                removed.append(sid)
                rel = (info or style or {}).get("path", "")
                if rel and not rel.startswith("@"):
                    target = os.path.normpath(os.path.join(INBOX_DIR, *rel.split("/")))
                    if os.path.commonpath([os.path.abspath(target), os.path.abspath(INBOX_DIR)]) == os.path.abspath(INBOX_DIR):
                        if os.path.isdir(target):
                            _shutil.rmtree(target, ignore_errors=True)
        if not removed:
            return 404, {"message": "未找到要彻底删除的草稿。"}
        ASSETS.save_state(PIPE_CFG, state)
    add_log("draft_purge", "彻底删除草稿", product_id=",".join(removed))
    return 200, {"ids": removed, "purged": len(removed)}


def purge_enquiries(body):
    """彻底删除已归档询盘。"""
    ids = archive_ids(body)
    if not ids:
        return 400, {"message": "请选择要彻底删除的询盘。"}
    with _state_lock:
        id_set = set(ids)
        targets = [e for e in _enquiries if e["id"] in id_set]
        if len(targets) != len(id_set):
            return 404, {"message": "部分询盘不存在。"}
        if any(not e.get("archivedAt") for e in targets):
            return 409, {"message": "仅回收站中的询盘可以彻底删除。"}
        _enquiries[:] = [e for e in _enquiries if e["id"] not in id_set]
        save_enquiries()
        add_log("enquiry_purge", "彻底删除询盘", ",".join(ids))
    return 200, {"ids": ids, "purged": len(ids)}


def archive_ids(body):
    ids = body.get("ids", [body.get("id")])
    if isinstance(ids, list) and ids and all(isinstance(item, str) and item for item in ids):
        return list(dict.fromkeys(ids))
    return []


def archive_draft(body):
    ids = archive_ids(body)
    if not ids:
        return 400, {"message": "草稿编号无效。"}
    with ASSETS._LOCK:
        state = ASSETS.load_state(PIPE_CFG)
        if any(sid not in state["styles"] for sid in ids):
            return 404, {"message": "没有找到这份草稿。"}
        archived = state.setdefault("archivedStyles", {})
        for sid in ids:
            style = state["styles"][sid]
            if body.get("restore") is True:
                archived.pop(sid, None)
            else:
                archived[sid] = {"id": sid, "code": style["code"], "path": style["path"]}
                style["missing"] = True
        ASSETS.save_state(PIPE_CFG, state)
    return 200, {"ids": ids}


def archive_enquiries(body, actor="admin"):
    ids = archive_ids(body)
    if not ids:
        return 400, {"message": "请选择询盘。"}
    restore = body.get("restore") is True
    with _state_lock:
        records = {e["id"]: e for e in _enquiries}
        if any(eid not in records for eid in ids):
            return 404, {"message": "有询盘已不存在，请刷新。"}
        if not restore:
            blocked = [eid for eid in ids if any(
                o.get("enquiryId") == eid and o.get("status") in ("awaiting_confirm", "pending", "paid", "shipped")
                for o in _orders.values())]
            if blocked:
                return 409, {"message": "以下询盘有进行中的订单，不能归档：" + "、".join(blocked)}
        for eid in ids:
            if restore:
                records[eid].pop("archivedAt", None)
            else:
                records[eid]["archivedAt"] = now_iso()
        save_enquiries()
        audit("enquiry.restore" if restore else "enquiry.archive", ",".join(ids), ",".join(ids), actor=actor)
    return 200, {"ids": ids}


def unarchive_enquiry(body, actor="admin"):
    with _state_lock:
        record = next((e for e in _enquiries if e["id"] == body.get("id")), None)
        if record is None:
            return 404, {"message": "询盘不存在"}
        record.pop("archivedAt", None)
        save_enquiries()
        audit("enquiry.restore", record["id"], record["id"], actor=actor)
        return 200, {"ok": True, "id": record["id"], "status": record["status"]}


class Handler(BaseHTTPRequestHandler):
    server_version = "TailShop/1.0"

    def log_message(self, fmt, *args):
        if "--quiet" not in sys.argv:
            sys.stderr.write("[{}] {}\n".format(self.log_date_time_string(), fmt % args))

    def _cors(self):
        self.send_header("Cache-Control", "no-store")

    def _json(self, status, payload, cookie=None):
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        if cookie:
            self.send_header("Set-Cookie", cookie)
        self._cors()
        self.end_headers()
        self.wfile.write(data)

    def _read_body(self, limit=1_000_000):
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            return {}
        if not 0 < length <= limit:
            return {}
        raw = self.rfile.read(length)
        try:
            value = json.loads(raw.decode("utf-8"))
            return value if isinstance(value, dict) else {}
        except (ValueError, UnicodeDecodeError):
            return {}

    def _local(self):
        host = urlparse("//" + self.headers.get("Host", "")).hostname
        return self.client_address[0] in ("127.0.0.1", "::1") and host in ("localhost", "127.0.0.1", "::1")

    def _token(self, role):
        try:
            cookies = SimpleCookie(self.headers.get("Cookie", ""))
        except CookieError:
            return ""
        cookie = cookies.get("offcut_" + role)
        return cookie.value if cookie else ""

    def _identity(self, role):
        if role not in self._identities:
            self._identities[role] = ACCOUNTS.who(role, self._token(role))
            if role == "admin" and not self._identities[role]:
                ops = os.environ.get("OFFCUT_OPS_TOKEN", "")
                given = self.headers.get("x-ops-token", "")
                if ops and given and secrets.compare_digest(given, ops):
                    self._identities[role] = "ops"
        return self._identities[role]

    def _actor(self):
        admin = self._identity("admin")
        if admin == "ops":
            return "ops"
        if admin:
            return "admin"
        staff = self._identity("staff")
        return "staff:" + staff if staff else "admin"

    def _send_bytes(self, data, mime, cache="no-cache"):
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", cache)
        self._cors()
        self.end_headers()
        self.wfile.write(data)

    def _cookie(self, role, token):
        result = "offcut_{}={}; Path=/; Max-Age={}; HttpOnly; SameSite=Strict".format(
            role, token, LIFETIME[role] if token else 0)
        if os.environ.get("OFFCUT_SECURE_COOKIES") == "1":
            result += "; Secure"
        return result

    def _allow_access(self, path, method):
        origin = self.headers.get("Origin")
        allowed_hosts = {self.headers.get("Host", "").lower()}
        forwarded = self.headers.get("X-Forwarded-Host", "")
        if forwarded:
            allowed_hosts.add(forwarded.split(",")[0].strip().lower())
        extra = os.environ.get("OFFCUT_ALLOWED_HOSTS", "")
        allowed_hosts.update(h.strip().lower() for h in extra.split(",") if h.strip())
        if method == "POST" and (
            self.headers.get("Sec-Fetch-Site") == "cross-site" or
            (origin and (urlparse(origin).scheme not in ("http", "https") or
                         urlparse(origin).netloc.lower() not in allowed_hosts))
        ):
            self._json(403, {"message": "请在店铺页面内操作"})
            return False
        admin_only = (path.startswith(("/api/admin/", "/api/assets", "/raw/")) and
                      not path.startswith("/api/admin/auth/")) or (
            path == "/api/taxonomy" and method == "POST")
        customer_only = path in ("/api/enquiries", "/api/customer/activity",
                                 "/api/checkout/resume", "/api/checkout/paypal/capture",
                                 "/api/checkout/cancel", "/api/customer/quote", "/api/customer/enquiry/message",
                                 "/api/customer/enquiry/items", "/api/style-requests",
                                 "/api/style-requests/message", "/api/notifications",
                                 "/api/notifications/read")
        catalogue = path.startswith("/products/")
        if admin_only and not self._identity("admin"):
            staff_ok = bool(self._identity("staff")) and (
                (method == "GET" and (path == "/api/admin/products" or path.startswith("/api/admin/products/") or path == "/api/assets" or path == "/api/admin/overview" or path == "/api/admin/sourcing")) or
                (method == "POST" and path in ("/api/admin/products/save", "/api/admin/products/edit", "/api/admin/products/status", "/api/admin/products/featured", "/api/admin/products/category", "/api/assets/upload", "/api/admin/ai/generate-listing", "/api/admin/sourcing/reply", "/api/admin/sourcing/status")))
            if not staff_ok:
                self._json(401 if not self._identity("staff") else 403, {"message": "请先登录管理后台" if not self._identity("staff") else "上货员账号无此权限"})
                return False
        if customer_only and not self._identity("customer"):
            self._json(401, {"message": "请先登录顾客账号"})
            return False
        if catalogue and not self._identity("admin"):
            name = path.lstrip("/")
            def _norm(u):
                u = str(u or "").lstrip("/")
                return u[len("media/"):] if u.startswith("media/") else u
            with _state_lock:
                published = any(visible(p) and (
                    name == _norm(p.get("coverImage")) or
                    any(
                        name in [
                            _norm((imgs.get("main") or "")),
                            _norm((imgs.get("outline") or "")),
                            *[_norm(d) for d in (imgs.get("details") or [])]
                        ]
                        for imgs in (c.get("images") or {} for c in p.get("colors", []))
                    )
                ) for p in _products.values())
            if not published:
                self._json(404, {"message": "图片不存在"})
                return False
        return True

    def _auth_action(self, action, body, role):
        if body.get("role", role) != role or (action == "setup" and role != "admin"):
            return self._json(400, {"message": "账号类型无效"})
        if action == "logout":
            ACCOUNTS.end(role, self._token(role))
            return self._json(200, {"ok": True}, self._cookie(role, ""))
        if action == "password":
            identifier = self._identity(role)
            if not identifier:
                return self._json(401, {"message": "请先登录"})
            previous = body.get("currentPassword")
            if not isinstance(previous, str) or not previous:
                return self._json(400, {"message": "请输入当前密码"})
            try:
                ACCOUNTS.change(role, identifier, body.get("password"), previous)
            except ValueError as exc:
                return self._json(400, {"message": str(exc)})
            return self._json(200, {"ok": True}, self._cookie(role, ""))
        if action not in ("setup", "register", "login"):
            return self._json(404, {"message": "接口不存在"})
        if action == "setup" and (not self._local() or ACCOUNTS.admin_configured()):
            return self._json(403, {"message": "管理员首次设置须在服务所在电脑上完成"})
        key = self.client_address[0], role
        now = time.monotonic()
        with _auth_lock:
            for expired in [item for item, (_, deadline) in _auth_attempts.items() if deadline <= now]:
                del _auth_attempts[expired]
            count, deadline = _auth_attempts.get(key, (0, now + 60))
            if count >= 15:
                return self._json(429, {"message": "尝试次数过多，请稍后再试"})
            _auth_attempts[key] = count + 1, deadline
        identifier = "admin" if role == "admin" else str(body.get("email") or "").strip().lower()
        password = body.get("password")
        try:
            if action == "setup" or (action == "register" and role == "customer"):
                identifier = ACCOUNTS.create(role, identifier, password)
            elif action != "login" or not ACCOUNTS.verify(role, identifier, password):
                return self._json(401, {"message": "账号或密码不正确"})
        except ValueError as exc:
            return self._json(400, {"message": str(exc)})
        ACCOUNTS.end(role, self._token(role))
        token = ACCOUNTS.start(role, identifier)
        return self._json(200, {"role": role, "identifier": identifier}, self._cookie(role, token))

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def _dispatch(self, handler):
        """确保任何未捕获异常都返回 JSON，而不是直接断开连接。"""
        try:
            handler()
        except (BrokenPipeError, ConnectionResetError):
            return
        except Exception:  # noqa: BLE001 - 兜底，避免单个请求打断线程
            traceback.print_exc()
            try:
                self._json(500, {"error": "server_error", "message": "服务器处理请求时出错了，请重试。"})
            except Exception:
                pass

    def do_GET(self):
        self._dispatch(self._get)

    def do_POST(self):
        self._dispatch(self._post)

    def _get(self):
        self._identities = {}
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        if not self._allow_access(path, "GET"):
            return
        params = parse_qs(parsed.query)

        if path == "/api/auth/session":
            cust = self._identity("customer")
            cname = ""
            if cust:
                for e in reversed(_enquiries):
                    if e.get("customer") == cust and (e.get("contact") or {}).get("name"):
                        cname = e["contact"]["name"]
                        break
                if not cname:
                    cname = cust.split("@", 1)[0]
            return self._json(200, {"customer": cust, "customerName": cname})
        if path == "/api/admin/auth/session":
            configured = ACCOUNTS.admin_configured()
            return self._json(200, {"admin": self._identity("admin"), "staff": self._identity("staff"),
                                    "setup": not configured and self._local(), "adminConfigured": configured})
        if path == "/api/customer/activity":
            customer = self._identity("customer")
            with _state_lock:
                release_expired_locks()
                return self._json(200, {
                    "orders": [order_view(order) for order in reversed(list(_orders.values()))
                               if order.get("customer") == customer],
                    "enquiries": [{**item, "paymentMethods": commerce.quote_methods(item["quote"]["currency"])
                                   if item.get("quote") else []}
                                  for item in reversed(_enquiries)
                                  if item.get("customer") == customer and not item.get("archivedAt")],
                    "bankInstructions": bank_instructions() if any(
                        o.get("customer") == customer and o["status"] == "pending"
                        for o in _orders.values()) else "",
                })
        if path == "/api/health":
            return self._json(200, {
                "ok": True, "mode": "api", "service": "tailshop",
                "languages": CONFIG.get("i18n", {}).get("languages", []),
                "defaultLang": CONFIG.get("i18n", {}).get("defaultLang", "zh"),
                "assets": True, "minPieces": min_pieces(),
                "currency": CONFIG["site"]["currency"], "time": now_iso(),
                "contact": public_contact(),
            })
        if path == "/api/contact":
            return self._json(200, public_contact())
        if path == "/api/visits":
            return self._json(200, {"visits": visit_count(False)["visits"]})
        if path == "/api/fx":
            return self._json(200, fx_payload())
        if path == "/api/locale":
            return self._json(200, locale_payload(self.headers.get("CF-IPCountry") or self.headers.get("cf-ipcountry")))
        if path.startswith("/media/"):
            mime, data = _asset_bytes(path[len("/media/"):])
            if data is not None:
                return self._send_bytes(data, mime, "public, max-age=31536000, immutable")
            return self._serve_static(path)
        if path == "/api/notifications":
            customer = self._identity("customer")
            mine = [n for n in (_kv_get("notifications", []) or []) if n.get("email") == customer][:50]
            return self._json(200, {"notifications": mine,
                                    "unread": sum(1 for n in mine if not n.get("read"))})
        if path == "/api/style-requests":
            customer = self._identity("customer")
            return self._json(200, {"styleRequests": [x for x in _style_requests()
                                                      if x.get("customer") == customer]})
        if path == "/api/admin/sourcing":
            return self._json(*sourcing_list())
        if path == "/api/admin/outbox":
            pending = [o for o in (_kv_get("outbox", []) or []) if o.get("status") == "pending"]
            return self._json(200, {"pending": pending, "total": len(pending)})
        if path == "/api/admin/audit":
            return self._json(200, {"log": list(reversed(_logs[-300:]))})
        if path == "/api/assets":
            snap = assets_snapshot()
            refs = _referenced_asset_ids()
            with DB.connect() as conn:
                rows = conn.execute("SELECT id, name, mime, created_at FROM assets ORDER BY created_at DESC").fetchall()
            snap["assets"] = [{"id": r[0], "url": "/media/" + r[0], "name": r[1], "mime": r[2],
                               "createdAt": r[3], "referenced": r[0] in refs} for r in rows]
            return self._json(200, snap)
        if path == "/api/admin/ai/test":
            return self._json(200, AUTOMATION.test_connection(PIPE_CFG))
        if path == "/api/taxonomy":
            return self._json(200, {"taxonomy": taxonomy_public()})
        if path == "/api/admin/enquiries":
            with _state_lock:
                return self._json(200, {"total": len(_enquiries), "enquiries": list(reversed(_enquiries))})
        if path == "/api/admin/overview":
            with _state_lock:
                release_expired_locks()
                return self._json(200, {"overview": {
                    "wholesale": sum(p["zone"] == "regular" and visible(p) for p in _products.values()),
                    "tail": sum(p["zone"] == "tail" and visible(p) for p in _products.values()),
                    "offSale": sum(p.get("status") == "off_sale" for p in _products.values()),
                    "drafts": sum(p.get("status") == "draft" for p in _products.values()),
                    "enquiries": sum(e["status"] in ("new", "contacted", "quoted", "negotiating") and not e.get("archivedAt") for e in _enquiries),
                    "sourcingNew": sum(1 for x in _style_requests() if x.get("status") == "new"),
                    "awaitingConfirm": sum(o["status"] == "awaiting_confirm" for o in _orders.values()),
                    "pending": sum(o["status"] == "pending" for o in _orders.values()),
                    "paid": sum(o["status"] == "paid" for o in _orders.values()),
                    "shipped": sum(o["status"] == "shipped" for o in _orders.values()),
                    "completed": sum(o["status"] == "completed" for o in _orders.values()),
                    "users": len(ACCOUNTS.list_users()),
                    "minPieces": min_pieces(),
                    "contactEmail": site_settings()["contactEmail"],
                    "whatsapp": site_settings()["whatsapp"],
                    "bankInstructions": bank_instructions(),
                    "stripe": bool(gateways.setting("STRIPE_KEY") and gateways.setting("STRIPE_WEBHOOK_SECRET") and gateways.origin()),
                    "paypal": bool(gateways.setting("PAYPAL_CLIENT_ID") and gateways.setting("PAYPAL_SECRET") and gateways.origin()),
                    "bank": bool(bank_instructions()),
                }})
        if path == "/api/featured":
            is_member = bool(self._identity("customer"))
            with _state_lock:
                feats = []
                for p in _products.values():
                    if p.get("featured") and visible(p) and (is_member or p.get("visibility") != "member"):
                        c0 = (p.get("colors") or [{}])[0]
                        cover = p.get("coverImage") or ((c0.get("images") or {}).get("main") or "")
                        feats.append({"id": p["id"], "title": p.get("title"), "category": p.get("category"), "cover": cover, "visibility": p.get("visibility") or "public"})
            return self._json(200, {"featured": feats[:6]})
        if path == "/api/products":
            return self._json(200, list_products(params, bool(self._identity("customer"))))
        if path.startswith("/api/products/"):
            pid = path.rsplit("/", 1)[-1]
            code, payload = get_product(pid, bool(self._identity("customer")))
            return self._json(code, payload)
        if path == "/api/admin/users":
            with _state_lock:
                enq_counts = {}
                for e in _enquiries:
                    cust = (e.get("customer") or "").strip().lower()
                    if cust:
                        enq_counts[cust] = enq_counts.get(cust, 0) + 1
                ord_counts = {}
                for o in _orders.values():
                    cust = (o.get("customer") or "").strip().lower()
                    if cust:
                        ord_counts[cust] = ord_counts.get(cust, 0) + 1
            users = ACCOUNTS.list_users()
            for u in users:
                u["enquiryCount"] = enq_counts.get(u["email"], 0)
                u["orderCount"] = ord_counts.get(u["email"], 0)
            summary = {
                "total": len(users),
                "active": sum(1 for u in users if u["status"] == "active"),
                "disabled": sum(1 for u in users if u["status"] == "disabled"),
            }
            q_filter = (params.get("q") or [""])[0].strip().lower()
            st_filter = (params.get("status") or [""])[0].strip()
            if st_filter:
                users = [u for u in users if u["status"] == st_filter]
            if q_filter:
                users = [u for u in users if q_filter in u["email"]]
            return self._json(200, {"users": users, "summary": summary})
        if path == "/api/admin/settings":
            s = site_settings()
            return self._json(200, {"minPieces": s["minPieces"],
                                    "fullRun": bool(CONFIG.get("order", {}).get("fullRun", True)),
                                    "currency": CONFIG["site"]["currency"],
                                    "contactEmail": s["contactEmail"], "whatsapp": s["whatsapp"],
                                    "bankInstructions": s["bankInstructions"], "fallback": True})
        if path == "/api/admin/logs":
            return self._json(200, {"logs": list(reversed(_logs[-300:]))})
        if path == "/api/admin/products":
            with _state_lock:
                release_expired_locks()
                q_str = (params.get("q") or [""])[0].strip()
                g_str = (params.get("gender") or [""])[0].strip()
                z_str = (params.get("zone") or [""])[0].strip()
                s_str = (params.get("status") or [""])[0].strip()
                if q_str or g_str or z_str or s_str:
                    rows = DB.query_products(zone=z_str, gender=g_str, status=s_str, q=q_str)
                    return self._json(200, {"total": len(rows), "products": rows})
                return self._json(200, {"total": len(_products), "products": list(_products.values())})
        if path.startswith("/api/admin/products/"):
            pid = path.rsplit("/", 1)[-1]
            with _state_lock:
                product = _products.get(pid)
                return self._json(200, {"product": product}) if product else self._json(404, {"message": "商品不存在"})
        if path == "/api/admin/orders":
            with _state_lock:
                release_expired_locks()
                all_orders = [order_view(order) for order in reversed(list(_orders.values()))]
                summary = {
                    "total": len(all_orders),
                    "awaiting_confirm": sum(1 for o in all_orders if o.get("status") == "awaiting_confirm"),
                    "pending": sum(1 for o in all_orders if o.get("status") == "pending"),
                    "paid": sum(1 for o in all_orders if o.get("status") == "paid"),
                    "shipped": sum(1 for o in all_orders if o.get("status") == "shipped"),
                    "completed": sum(1 for o in all_orders if o.get("status") == "completed"),
                    "cancelled": sum(1 for o in all_orders if o.get("status") in ("cancelled", "expired", "refunded")),
                }
                st_filter = (params.get("status") or [""])[0]
                kind_filter = (params.get("kind") or [""])[0]
                q_filter = (params.get("q") or [""])[0].strip().lower()
                filtered = all_orders
                if st_filter:
                    if st_filter == "closed":
                        filtered = [o for o in filtered if o.get("status") in ("cancelled", "expired", "refunded")]
                    else:
                        filtered = [o for o in filtered if o.get("status") == st_filter]
                if kind_filter:
                    filtered = [o for o in filtered if o.get("kind") == kind_filter]
                if q_filter:
                    filtered = [o for o in filtered
                                if q_filter in json.dumps(o, ensure_ascii=False).lower()]
                return self._json(200, {"orders": filtered, "summary": summary, "total": len(filtered)})
        return self._serve_static(path)

    def _post(self):
        self._identities = {}
        path = unquote(urlparse(self.path).path)
        if not self._allow_access(path, "POST"):
            return
        shop = sys.modules[__name__]
        if path == "/api/webhooks/stripe":
            try:
                length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                length = 0
            if not 0 < length <= 1_000_000:
                return self._json(400, {"message": "Invalid request length"})
            return self._json(*commerce.stripe_webhook(shop, self.rfile.read(length),
                                                      self.headers.get("Stripe-Signature", "")))
        body = self._read_body(25_000_000 if path in (
            "/api/admin/products/save", "/api/admin/ai/generate-listing", "/api/admin/ai/packshot")
            else 6_000_000 if path in ("/api/style-requests", "/api/assets/upload") else 1_000_000)
        if path == "/api/visits":
            return self._json(200, visit_count(True, self.headers.get("User-Agent", "")))
        if path == "/api/checkout/cancel":
            return self._json(*commerce.cancel(shop, body, self._identity("customer")))
        if path in ("/api/checkout/resume", "/api/checkout/paypal/capture"):
            return self._json(*commerce.resume(shop, body, self._identity("customer"), path.endswith("/capture")))
        if path == "/api/customer/quote":
            return self._json(*commerce.quote(shop, body, self._identity("customer")))
        if path == "/api/customer/enquiry/message":
            return self._json(*add_enquiry_message(body, "customer", self._identity("customer")))
        if path == "/api/customer/enquiry/items":
            return self._json(*update_enquiry_items(body, self._identity("customer")))
        if path == "/api/notifications/read":
            customer = self._identity("customer")
            notes = _kv_get("notifications", []) or []
            ids = body.get("ids") if isinstance(body.get("ids"), list) else None
            for n in notes:
                if n.get("email") == customer and not n.get("read") and (body.get("all") is True or (ids and n.get("id") in ids)):
                    n["read"] = True
            _kv_set("notifications", notes)
            return self._json(200, {"ok": True})
        if path == "/api/style-requests":
            return self._json(*create_style_request(body, self._identity("customer")))
        if path == "/api/style-requests/message":
            return self._json(*style_request_message(body, self._identity("customer")))
        if path == "/api/admin/sourcing/reply":
            return self._json(*sourcing_reply(body, self._actor()))
        if path == "/api/admin/sourcing/status":
            return self._json(*sourcing_status(body, self._actor()))
        if path == "/api/admin/outbox/ack":
            outbox = _kv_get("outbox", []) or []
            entry = next((o for o in outbox if o.get("id") == body.get("id")), None)
            if not entry:
                return self._json(404, {"message": "发件箱条目不存在"})
            status = body.get("status") if body.get("status") in ("sent", "handed", "skipped", "failed") else "sent"
            entry["status"] = status
            entry["ackedAt"] = now_iso()
            if body.get("note") is not None:
                entry["note"] = str(body.get("note"))[:300]
            _kv_set("outbox", outbox)
            return self._json(200, {"ok": True, "id": entry["id"], "status": status})
        if path == "/api/assets/upload":
            url = store_asset(body.get("data"), body.get("name") or "")
            if not url:
                return self._json(400, {"message": "图片数据无效"})
            return self._json(200, {"ok": True, "url": url})
        if path == "/api/admin/enquiries/reply":
            return self._json(*add_enquiry_message(body, "admin"))
        if path == "/api/admin/enquiries/unarchive":
            return self._json(*unarchive_enquiry(body, self._actor()))
        if path == "/api/admin/quote":
            return self._json(*commerce.quote(shop, body))
        if path == "/api/admin/orders/confirm-order":
            return self._json(*commerce.admin_confirm_order(shop, body))
        if path == "/api/admin/orders/bank":
            return self._json(*commerce.confirm_bank(shop, body))
        if path == "/api/admin/orders/confirm-paid":
            return self._json(*commerce.admin_confirm_paid(shop, body))
        if path == "/api/admin/orders/cancel":
            return self._json(*commerce.admin_cancel(shop, body))
        if path == "/api/admin/orders/complete":
            return self._json(*commerce.admin_complete(shop, body))
        if path == "/api/admin/orders/refund":
            return self._json(*commerce.admin_refund(shop, body))
        if path == "/api/admin/orders/note":
            return self._json(*commerce.admin_note(shop, body))
        if path == "/api/admin/orders/ship":
            return self._json(*commerce.ship(shop, body))
        if path == "/api/admin/orders/reconcile":
            return self._json(*commerce.reconcile(shop, body))
        if path.startswith("/api/auth/"):
            return self._auth_action(path.rsplit("/", 1)[-1], body, "customer")
        if path.startswith("/api/admin/auth/"):
            return self._auth_action(path.rsplit("/", 1)[-1], body, "admin")
        if path == "/api/ai/recommend":
            message = str(body.get("message") or "")[:500]
            lang = body.get("lang") if body.get("lang") in ("zh", "en", "es", "fr") else "en"
            kw = message.lower()
            def _score(prod):
                s = 2 if prod.get("featured") else 0
                hay = json.dumps([prod.get("id"), prod.get("title"), prod.get("category"), prod.get("style"), prod.get("scene"), prod.get("fabric")], ensure_ascii=False).lower()
                for tok in re.split(r"[^\w]+", kw):
                    if len(tok) >= 2 and tok in hay:
                        s += 3
                if re.search(r"夏|summer|凉|透气|速干|冰丝", kw) and re.search(r"ice|冰丝|速干|linen|棉麻", hay):
                    s += 4
                if re.search(r"冬|winter|保暖|加绒|厚", kw) and re.search(r"fleece|加绒|加厚|毛衣|棉服|knit", hay):
                    s += 4
                if re.search(r"街头|street|潮|oversize|宽松", kw) and re.search(r"street|oversize|宽松|落肩", hay):
                    s += 3
                if re.search(r"商务|通勤|正装|work|office", kw) and re.search(r"衬衫|西装|免烫|通勤|work", hay):
                    s += 3
                if re.search(r"便宜|低价|cheap|budget", kw) and prod.get("category") in ("tshirts", "shorts"):
                    s += 2
                return s
            is_member = bool(self._identity("customer"))
            with _state_lock:
                ranked = sorted((p for p in _products.values()
                                 if visible(p) and (is_member or p.get("visibility") != "member")),
                                key=_score, reverse=True)[:4]
                products = []
                for prod in ranked:
                    c0 = (prod.get("colors") or [{}])[0]
                    cover = prod.get("coverImage") or ((c0.get("images") or {}).get("main") or "")
                    products.append({"id": prod["id"], "title": prod.get("title"), "category": prod.get("category"), "cover": cover, "visibility": prod.get("visibility") or "public", "colors": len(prod.get("colors") or [])})
            reply = {"zh": "按你的偏好，我从在售款里挑了这几款，点开看详情，喜欢就加入询盘清单问价。",
                     "es": "Según tus preferencias, aquí tienes algunos modelos que vale la pena ver: ábrelos y añádelos a tu consulta para pedir precio.",
                     "fr": "Selon vos préférences, voici quelques modèles à regarder : ouvrez-en un et ajoutez-le à votre demande de devis."}.get(
                         lang, "Based on your preferences, here are a few styles worth a look — open one and add it to your enquiry list for a quote.")
            return self._json(200, {"reply": reply, "products": products, "engine": "scoring"})
        if path.startswith("/api/staff/auth/"):
            body = dict(body)
            body["email"] = body.get("username") or body.get("email") or ""
            return self._auth_action(path.rsplit("/", 1)[-1], body, "staff")
        if path == "/api/admin/staff":
            return self._json(200, {"staff": ACCOUNTS.list_staff()})
        if path.startswith("/api/admin/staff/"):
            action = path.rsplit("/", 1)[-1]
            username = str(body.get("username") or "").strip().lower()
            try:
                if action == "create":
                    ACCOUNTS.create("staff", username, str(body.get("password") or ""))
                elif action == "status":
                    ACCOUNTS.set_status("staff", username, "disabled" if body.get("disabled") else "active")
                elif action == "delete":
                    ACCOUNTS.delete_user("staff", username)
                else:
                    return self._json(404, {"message": "接口不存在"})
            except ValueError as exc:
                return self._json(400, {"message": str(exc)})
            audit("staff." + action, username, actor=self._actor())
            return self._json(200, {"ok": True})
        if path == "/api/admin/products/archive":
            return self._json(*archive_product(body, self._actor()))
        if path == "/api/admin/products/purge":
            return self._json(*purge_products(body))
        if path == "/api/admin/enquiries/archive":
            return self._json(*archive_enquiries(body, self._actor()))
        if path == "/api/admin/enquiries/purge":
            return self._json(*purge_enquiries(body))
        if path == "/api/assets/archive":
            return self._json(*archive_draft(body))
        if path == "/api/assets/purge":
            ids = archive_ids(body)
            refs = _referenced_asset_ids()
            with DB.connect() as conn:
                all_ids = [r[0] for r in conn.execute("SELECT id FROM assets").fetchall()]
            targets = [i.lstrip("/").removeprefix("media/") for i in ids] if ids else list(all_ids)
            media_targets = [t for t in targets if t in all_ids]
            kept = [t for t in media_targets if t in refs]
            deleted = [t for t in media_targets if t not in refs]
            if deleted:
                with DB.connect() as conn, conn:
                    conn.executemany("DELETE FROM assets WHERE id = ?", ((t,) for t in deleted))
            draft_ids = [i for i in ids if i not in media_targets and ("/media/" + i) not in ids]
            purged = 0
            if draft_ids:
                code, payload = purge_drafts({**body, "ids": draft_ids})
                if code == 200:
                    purged = payload.get("purged", 0)
            audit("assets.purge", f"deleted={len(deleted)} kept={len(kept)}", actor=self._actor(),
                  extra={"deleted": len(deleted), "kept": kept})
            return self._json(200, {"ok": True, "deleted": len(deleted), "kept": kept,
                                    "ids": ids, "purged": purged})

        if path in ("/api/assets/ai", "/api/admin/ai/configure", "/api/admin/ai/settings"):
            try:
                return self._json(200, AUTOMATION.configure(PIPE_CFG, body))
            except ValueError as exc:
                return self._json(400, {"error": "invalid_request", "message": str(exc)})

        if path == "/api/admin/products/status":
            return self._json(*set_product_status(body, self._actor()))
        if path == "/api/admin/products/category":
            with _state_lock:
                for p in _products.values():
                    if p.get("id") == body.get("id"):
                        frm = p.get("category") or ""
                        p["category"] = str(body.get("category") or "")
                        p["updatedAt"] = now_iso()
                        save_products()
                        audit("product.category", f"{frm} -> {p['category']}", product_id=p["id"],
                              actor=self._actor(), extra={"from": frm, "to": p["category"]})
                        return self._json(200, {"ok": True, "category": p["category"]})
            return self._json(404, {"message": "商品不存在"})
        if path == "/api/admin/products/featured":
            with _state_lock:
                for p in _products.values():
                    if p.get("id") == body.get("id"):
                        if body.get("featured") and p.get("status") != "on_sale":
                            return self._json(400, {"message": "只有在售商品可以设为首页主图。"})
                        p["featured"] = bool(body.get("featured"))
                        p["updatedAt"] = now_iso()
                        save_products()
                        audit("product.featured", str(p["featured"]), product_id=p["id"], actor=self._actor())
                        return self._json(200, {"ok": True, "featured": p["featured"]})
            return self._json(404, {"message": "商品不存在"})
        if path == "/api/admin/products/save":
            return self._json(*save_direct_product(body, self._identity("staff"), self._actor()))
        if path == "/api/admin/products/edit":
            return self._json(*edit_catalogue_product(body, self._identity("staff"), self._actor()))
        if path in ("/api/admin/taxonomy/delete", "/api/taxonomy/delete"):
            return self._json(*delete_taxonomy_item(body))
        if path == "/api/admin/ai/packshot":
            return self._json(*generate_packshots(body))
        if path == "/api/admin/ai/generate-listing":
            try:
                res = AUTOMATION.generate_listing_from_images(
                    PIPE_CFG,
                    body.get("images") or [],
                    body.get("category") or "",
                    body.get("zone") or "regular",
                    body.get("mode") or "full",
                )
                return self._json(200, res)
            except ValueError as exc:
                return self._json(400, {"message": str(exc)})
        if path == "/api/admin/settings":
            current = site_settings()
            updates = {}
            if "minPieces" in body:
                try:
                    value = int(body.get("minPieces"))
                except (TypeError, ValueError):
                    return self._json(400, {"message": "起订量无效"})
                if not 1 <= value <= 100000:
                    return self._json(400, {"message": "起订量无效"})
                updates["minPieces"] = value
                CONFIG.setdefault("order", {})["minPieces"] = value
            if "bankInstructions" in body:
                updates["bankInstructions"] = str(body.get("bankInstructions") or "")[:3000]
            if "contactEmail" in body:
                email = str(body.get("contactEmail") or "").strip()[:200]
                if email and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
                    return self._json(400, {"message": "联系邮箱格式无效"})
                updates["contactEmail"] = email
            if "whatsapp" in body:
                wa = str(body.get("whatsapp") or "").strip()[:40]
                if wa and not 7 <= len(re.sub(r"\D", "", wa)) <= 15:
                    return self._json(400, {"message": "WhatsApp 号码无效"})
                updates["whatsapp"] = wa
            if "fullRun" in body:
                CONFIG.setdefault("order", {})["fullRun"] = bool(body.get("fullRun"))
            merged = {**current, **updates}
            merged.pop("whatsappDigits", None)
            _kv_set("siteSettings", merged)
            save_config()
            add_log("settings", "站点设置已更新")
            s = site_settings()
            return self._json(200, {"ok": True, "minPieces": s["minPieces"],
                                    "contactEmail": s["contactEmail"], "whatsapp": s["whatsapp"],
                                    "fullRun": bool(CONFIG["order"].get("fullRun", True))})
        if path == "/api/admin/enquiries/status":
            return self._json(*set_enquiry_status(body, self._actor()))
        if path == "/api/admin/users/create":
            try:
                email = ACCOUNTS.create("customer", body.get("email"), body.get("password"))
            except ValueError as exc:
                return self._json(400, {"message": str(exc)})
            add_log("user_created", f"新增用户 {email}")
            return self._json(201, {"ok": True, "email": email})
        if path == "/api/admin/users/password":
            try:
                email = ACCOUNTS.reset_password("customer", body.get("email"), body.get("password"))
            except ValueError as exc:
                return self._json(400, {"message": str(exc)})
            add_log("user_password_reset", f"重置用户密码 {email}")
            return self._json(200, {"ok": True, "email": email})
        if path == "/api/admin/users/status":
            try:
                status = str(body.get("status") or "").strip()
                email = ACCOUNTS.set_status("customer", body.get("email"), status)
            except ValueError as exc:
                return self._json(400, {"message": str(exc)})
            add_log("user_status", f"用户 {email} 状态更新为 {status}")
            return self._json(200, {"ok": True, "email": email, "status": status})
        if path == "/api/admin/users/delete":
            try:
                email = ACCOUNTS.delete_user("customer", body.get("email"))
            except ValueError as exc:
                return self._json(400, {"message": str(exc)})
            add_log("user_deleted", f"删除用户 {email}")
            return self._json(200, {"ok": True, "email": email})
        if path == "/api/admin/publish":
            code, payload = publish_products(body)
            return self._json(code, payload)
        if path == "/api/taxonomy":
            code, payload = add_taxonomy_item(body)
            return self._json(code, payload)
        if path == "/api/enquiries":
            code, payload = create_enquiry(body, self._identity("customer"))
            return self._json(code, payload)
        return self._json(404, {"error": "not_found", "message": "接口不存在"})

    def _serve_static(self, path):
        if path == "/" or path == "":
            path = "/index.html"
        # 商品图片：/products/<SKU>/<color>/<file> → 当前目录下 products/
        if path.startswith("/products/"):
            base, rel = PRODUCTS_DIR, path[len("/products/"):]
        # 兼容旧版白底主图 / 轮廓图：/media/xxx.jpg → pipeline/outbox/
        elif path.startswith("/media/"):
            base, rel = MEDIA_DIR, path[len("/media/"):]
        # 未编辑原图：/raw/<嵌套路径> → pipeline/inbox/
        elif path.startswith("/raw/"):
            base, rel = INBOX_DIR, path[len("/raw/"):]
        else:
            base, rel = STATIC_DIR, path.lstrip("/")
        rel = rel.replace("\\", "/")
        target = os.path.normpath(os.path.join(base, rel))
        if os.path.commonpath([os.path.abspath(target), os.path.abspath(base)]) != os.path.abspath(base):
            return self._json(403, {"error": "forbidden"})
        if os.path.isdir(target):
            target = os.path.join(target, "index.html")
        if not os.path.isfile(target) or target == os.path.join(STATIC_DIR, "js", "data.js"):
            return self._json(404, {"error": "not_found", "message": "文件不存在：{}".format(path)})

        if not os.path.isfile(target) and path.startswith("/media/"):
            for ext_try in (".jpg", ".png", ".webp", ".gif"):
                if os.path.isfile(target + ext_try):
                    target = target + ext_try
                    break
        ext = os.path.splitext(target)[1].lower()
        mime = {
            ".html": "text/html; charset=utf-8",
            ".css": "text/css; charset=utf-8",
            ".js": "application/javascript; charset=utf-8",
            ".json": "application/json; charset=utf-8",
            ".svg": "image/svg+xml",
            ".png": "image/png",
            ".jpg": "image/jpeg",
            ".webp": "image/webp",
            ".ico": "image/x-icon",
        }.get(ext, "application/octet-stream")

        with open(target, "rb") as f:
            data = f.read()
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-cache")
        self._cors()
        self.end_headers()
        self.wfile.write(data)


def main():
    parser = argparse.ArgumentParser(description="拾遗 · 尾货选货演示后端")
    parser.add_argument("--port", type=int, default=CONFIG["server"]["port"])
    parser.add_argument("--host", default=CONFIG["server"]["host"])
    parser.add_argument("--quiet", action="store_true")
    parser.add_argument("--set-admin-password", action="store_true", help="在本机终端设置或重置管理员密码")
    args = parser.parse_args()

    load_data()
    if args.set_admin_password:
        password = getpass.getpass("新管理员密码：")
        if password != getpass.getpass("再次输入密码："):
            parser.error("两次输入的密码不一致")
        try:
            ACCOUNTS.change("admin", "admin", password)
        except ValueError as exc:
            parser.error(str(exc))
        print("管理员密码已更新，原会话已失效。")
        return
    bootstrap_password = os.environ.get("OFFCUT_ADMIN_PASSWORD")
    if bootstrap_password and not ACCOUNTS.admin_configured():
        try:
            ACCOUNTS.create("admin", "admin", bootstrap_password)
        except ValueError as exc:
            parser.error(str(exc))
    os.makedirs(PRODUCTS_DIR, exist_ok=True)

    ThreadingHTTPServer.daemon_threads = True
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    print("OFFCUT · 服装批发与商品管理 已启动")
    print("  环境: conda activate tailshop (Python {})".format(sys.version.split()[0]))
    print("  地址: http://{}:{}/".format(args.host, args.port))
    print("  后台: http://{}:{}/admin/#/admin/overview".format(args.host, args.port))
    print("  数据库: {}".format(DB.path))
    print("  商品: {} 件 | 已售: {} 件".format(
        len(_products), sum(1 for p in _products.values() if p.get("status") == "sold")))
    print("  按 Ctrl+C 停止")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n已停止")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
