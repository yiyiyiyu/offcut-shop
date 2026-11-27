"""Hosted checkout providers. No card details enter the shop."""
import hashlib
import hmac
import json
import os
import time
from urllib.parse import urlencode, urlsplit

import requests


class GatewayError(Exception):
    pass


def setting(name):
    return os.environ.get("OFFCUT_" + name, "").strip()


def origin():
    value = setting("PUBLIC_URL").rstrip("/")
    parts = urlsplit(value)
    if parts.scheme == "https" and parts.hostname and not any((parts.path, parts.query, parts.fragment, parts.username)):
        return value
    return ""


def available(currency):
    if not origin():
        return []
    providers = []
    if setting("STRIPE_KEY") and setting("STRIPE_WEBHOOK_SECRET"):
        providers.append("stripe")
    if currency in ("USD", "EUR", "GBP", "CAD", "AUD", "HKD", "SGD") and setting("PAYPAL_CLIENT_ID") and setting("PAYPAL_SECRET"):
        providers.append("paypal")
    return providers


def request(method, url, **kwargs):
    try:
        response = requests.request(method, url, timeout=12, allow_redirects=False, **kwargs)
        if not response.ok:
            raise GatewayError(f"Payment provider returned HTTP {response.status_code}")
        return response.json()
    except (requests.RequestException, ValueError) as exc:
        raise GatewayError("Payment provider unavailable or response invalid") from exc


def stripe_start(order):
    result = request(
        "POST", "https://api.stripe.com/v1/checkout/sessions",
        headers={"Authorization": "Bearer " + setting("STRIPE_KEY"), "Idempotency-Key": order["id"]},
        data={
            "mode": "payment", "payment_method_types[0]": "card",
            "client_reference_id": order["id"],
            "success_url": origin() + "/?payment=stripe&order=" + order["id"] + "#/account",
            "cancel_url": origin() + "/?payment=cancelled&order=" + order["id"] + "#/account",
            "line_items[0][price_data][currency]": order["currency"].lower(),
            "line_items[0][price_data][unit_amount]": str(order["amountMinor"]),
            "line_items[0][price_data][product_data][name]": "OFFCUT " + order["id"],
            "line_items[0][quantity]": "1",
        },
    )
    return result["id"], result["url"]


def stripe_event(raw, header):
    secret = setting("STRIPE_WEBHOOK_SECRET")
    try:
        values = [part.split("=", 1) for part in header.split(",")]
        stamp = next(value for key, value in values if key == "t")
        if not secret or abs(time.time() - int(stamp)) > 300:
            return None
        expected = hmac.new(secret.encode(), stamp.encode() + b"." + raw, hashlib.sha256).hexdigest()
        if not any(key == "v1" and hmac.compare_digest(expected.encode(), value.encode()) for key, value in values):
            return None
        return json.loads(raw)
    except (ValueError, StopIteration):
        return None


def paypal(method, path, oid, operation, **kwargs):
    host = ("https://api-m.paypal.com" if setting("PAYPAL_MODE") == "live" else
            "https://api-m.sandbox.paypal.com")
    token = request("POST", host + "/v1/oauth2/token",
                    auth=(setting("PAYPAL_CLIENT_ID"), setting("PAYPAL_SECRET")),
                    data={"grant_type": "client_credentials"})["access_token"]
    return request(method, host + path,
                   headers={"Authorization": "Bearer " + token, "PayPal-Request-Id": oid + "-" + operation}, **kwargs)


def paypal_start(order):
    value = f'{order["amountMinor"] // 100}.{order["amountMinor"] % 100:02d}'
    result = paypal("POST", "/v2/checkout/orders", order["id"], "create", json={
        "intent": "CAPTURE",
        "purchase_units": [{"reference_id": order["id"], "amount": {"currency_code": order["currency"], "value": value}}],
        "payment_source": {"paypal": {"experience_context": {
            "return_url": origin() + "/?" + urlencode({"payment": "paypal", "order": order["id"]}) + "#/account",
            "cancel_url": origin() + "/?payment=cancelled&order=" + order["id"] + "#/account",
            "shipping_preference": "NO_SHIPPING", "user_action": "PAY_NOW"
        }}},
    })
    url = next((link["href"] for link in result.get("links", []) if link["rel"] in ("approve", "payer-action")), "")
    if not url:
        raise GatewayError("PayPal approval URL missing")
    return result["id"], url


def paypal_capture(order):
    path = "/v2/checkout/orders/" + order["gatewayId"]
    return paypal("POST", path + "/capture", order["id"], "capture", json={})


def paypal_status(order):
    return paypal("GET", "/v2/checkout/orders/" + order["gatewayId"], order["id"], "read")
