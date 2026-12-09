"""Quote conversion, order lifecycle, and payment settlement."""
from datetime import datetime, timedelta, timezone
import secrets
from decimal import Decimal

import gateways


def quote_methods(currency):
    """报价可用的收款方式：银行汇款始终可选，在线网关按配置追加。"""
    methods = gateways.available(currency)
    if "bank" not in methods:
        methods.append("bank")
    return methods


def _first_image(product, color_code=None):
    for c in (product or {}).get("colors") or []:
        if color_code and c.get("code") != color_code:
            continue
        img = (c.get("images") or {}).get("main")
        if img:
            return img
    for c in (product or {}).get("colors") or []:
        img = (c.get("images") or {}).get("main")
        if img:
            return img
    return ""


def _tail_stock_of(shop, pid, color, size):
    p = shop._products.get(pid) or {}
    for c in p.get("colors") or []:
        if c.get("code") == color:
            for s in c.get("sizes") or []:
                if s.get("code") == size:
                    return int(s.get("stock", 0) or 0)
    return 0


def _order_tail_lines(order):
    lines = []
    for it in order.get("itemDetails") or []:
        zone = it.get("zone", "tail" if order.get("kind") == "tail" else "regular")
        if zone == "tail":
            lines.append(it)
    return lines


def _notify(shop, order, type_, vars_=None):
    fn = getattr(shop, "notify_customer", None)
    if fn:
        v = {"id": order.get("id")}
        if vars_:
            v.update(vars_)
        fn(order.get("customer"), type_, v, shop.order_ctx(order))


def _rollback(shop, order):
    fn = getattr(shop, "rollback_enquiry_after_cancel", None)
    if fn:
        fn(order)


def _tail_awaiting_reserved(shop, pid, color, size, exclude_enquiry_id=None):
    total = 0
    for o in shop._orders.values():
        if o.get("status") != "awaiting_confirm":
            continue
        if exclude_enquiry_id and o.get("enquiryId") == exclude_enquiry_id:
            continue
        for it in _order_tail_lines(o):
            if it.get("id") == pid and it.get("color") == color and it.get("size") == size:
                total += int(it.get("qty", 1) or 1)
    return total


def _check_tail_stock(shop, order):
    short = []
    for it in _order_tail_lines(order):
        have = _tail_stock_of(shop, it["id"], it.get("color"), it.get("size"))
        if int(it.get("qty", 1)) > have:
            short.append("{} ({}/{}) 库存 {} 件".format(it["id"], it.get("color"), it.get("size"), have))
    return short


def _reserve_tail(shop, order):
    for it in _order_tail_lines(order):
        p = shop._products.get(it["id"])
        if p:
            shop.delist(p, it.get("color"), it.get("size"), int(it.get("qty", 1)))
    order["tailReserved"] = True


def _release_tail_locks(shop, order):
    changed = False
    if order.get("tailReserved"):
        for it in _order_tail_lines(order):
            p = shop._products.get(it["id"])
            if not p:
                continue
            for c in p.get("colors") or []:
                if c.get("code") == it.get("color"):
                    for s in c.get("sizes") or []:
                        if s.get("code") == it.get("size"):
                            s["stock"] = int(s.get("stock", 0)) + int(it.get("qty", 1))
            p["totalStock"] = shop.stock_of(p)
            p["sizes"] = shop.size_codes_of(p)
            p["sizeCode"] = shop.derive_size_code(p)
            if p["totalStock"] > 0 and p.get("status") in ("sold", "locked"):
                p["status"] = "on_sale"
            changed = True
        order["tailReserved"] = False
    if order.get("kind") == "tail":
        for pid in order.get("items") or []:
            p = shop._products.get(pid)
            if p and p.get("status") == "locked":
                p["status"] = "on_sale"
                changed = True
    return changed


def checkout(shop, order):
    try:
        if not order.get("gatewayId"):
            create = gateways.stripe_start if order["provider"] == "stripe" else gateways.paypal_start
            gateway_id, url = create(order)
            # 只在写状态时持锁，避免支付平台网络请求阻塞其它请求
            with shop._state_lock:
                order.update(gatewayId=gateway_id, checkoutUrl=url)
                shop.save_products()
        return 200, {"orderId": order["id"], "url": order["checkoutUrl"]}
    except (gateways.GatewayError, KeyError, TypeError, ValueError):
        return 502, {"message": "支付平台暂不可用，可在我的订单中重试。"}


def settle(shop, order, reference):
    if order["status"] in ("paid", "shipped", "completed"):
        return 200, {"status": order["status"]}
    if order["status"] != "pending":
        return 409, {"message": "订单状态需要核对。"}
    if order.get("tailReserved"):
        order["tailReserved"] = False
        order["tailSettled"] = True
        for it in _order_tail_lines(order):
            prod = shop._products.get(it["id"])
            if prod and shop.stock_of(prod) <= 0:
                prod["status"] = "sold"
    elif order["kind"] in ("tail", "mixed"):
        for it in order.get("itemDetails") or []:
            if it.get("zone", "tail" if order["kind"] == "tail" else "regular") == "tail":
                prod = shop._products.get(it["id"])
                if prod:
                    shop.delist(prod, it.get("color"), it.get("size"), it.get("qty", 1))
                    # 卖出一件后若仍有其它规格的库存，需回到在售，否则会永久停留在 locked
                    if prod.get("status") == "locked" and shop.stock_of(prod) > 0:
                        prod["status"] = "on_sale"
        if not order.get("itemDetails") and order["kind"] == "tail":
            for pid in order["items"]:
                if pid in shop._products:
                    shop.delist(shop._products[pid])
    order.update(status="paid", paidAt=shop.now_iso(), paymentReference=reference)
    shop.save_products()
    shop.add_log("payment_verified", order.get("provider") or "manual", order["id"])
    _notify(shop, order, "paid")
    return 200, {"status": "paid"}


def expire(shop, order):
    if order["status"] in ("pending", "awaiting_confirm"):
        order["status"] = "expired"
        order["closedAt"] = shop.now_iso()
        _release_tail_locks(shop, order)
        shop.save_products()
        shop.add_log("lock_expired", "订单过期释放库存", order["id"], ",".join(order.get("items") or []))
        _rollback(shop, order)
        _notify(shop, order, "expired")
    return 200, {"status": order["status"]}


def stripe_webhook(shop, raw, signature):
    event = gateways.stripe_event(raw, signature)
    if not isinstance(event, dict):
        return 400, {"message": "Stripe signature invalid"}
    kind = event.get("type")
    if kind not in ("checkout.session.completed", "checkout.session.expired", "checkout.session.async_payment_succeeded"):
        return 200, {"status": "ignored"}
    session = event.get("data", {}).get("object", {})
    with shop._state_lock:
        order = shop._orders.get(session.get("client_reference_id"))
        if not order or order.get("provider") != "stripe":
            return 200, {"status": "ignored"}
        if (not session.get("id") or order.get("gatewayId") not in (None, session["id"]) or
                session.get("amount_total") != order["amountMinor"] or
                session.get("currency") != order["currency"].lower()):
            return 409, {"message": "Stripe order mismatch"}
        if kind == "checkout.session.expired":
            return expire(shop, order)
        if session.get("payment_status") != "paid":
            return 200, {"status": "pending"}
        return settle(shop, order, session["id"])


def resume(shop, body, customer, capture=False):
    oid = body.get("orderId")
    with shop._state_lock:
        shop.release_expired_locks()
        order = shop._orders.get(oid) if isinstance(oid, str) else None
        if not order or order.get("customer") != customer:
            return 404, {"message": "订单不存在。"}
        if not capture:
            if order["status"] != "pending" or order.get("provider") not in ("paypal", "stripe"):
                return 409, {"message": "订单当前不能继续在线付款。"}
        else:
            if order.get("provider") != "paypal" or not order.get("gatewayId"):
                return 409, {"message": "PayPal 订单尚未初始化。"}
            if order["status"] in ("paid", "shipped", "completed"):
                return 200, {"status": order["status"]}
            if order["status"] != "pending":
                return 409, {"message": "订单当前不能付款。"}
    if not capture:
        return checkout(shop, order)
    try:
        result = gateways.paypal_status(order)
        if result.get("status") == "VOIDED" and result.get("id") == order["gatewayId"]:
            with shop._state_lock:
                return expire(shop, order)
        if result.get("status") == "APPROVED":
            with shop._state_lock:
                if order["status"] != "pending":
                    return 409, {"message": "订单状态已变更。"}
                if not order.get("captureStarted"):
                    order["captureStarted"] = True
                    shop.save_products()
            result = gateways.paypal_capture(order)
        unit, = result["purchase_units"]
        paid, = unit["payments"]["captures"]
        value = f'{order["amountMinor"] // 100}.{order["amountMinor"] % 100:02d}'
        if (result["id"] != order["gatewayId"] or unit["reference_id"] != oid or paid["status"] != "COMPLETED"
                or paid["amount"] != {"currency_code": order["currency"], "value": value}):
            return 409, {"message": "PayPal 尚未确认款项或金额需要核对。"}
        with shop._state_lock:
            return settle(shop, order, paid["id"])
    except (gateways.GatewayError, KeyError, ValueError, TypeError):
        return 502, {"message": "PayPal 尚未确认付款，可从订单页重试核对。"}


def quote(shop, body, customer=None):
    eid = body.get("id")
    with shop._state_lock:
        enquiry = next((e for e in shop._enquiries if e["id"] == eid), None)
        if not enquiry or enquiry.get("archivedAt") or (customer is not None and enquiry.get("customer") != customer):
            return 404, {"message": "询盘不存在。"}
        linked = next((o for o in shop._orders.values()
                       if o.get("enquiryId") == eid and o["status"] not in ("expired", "cancelled", "refunded")), None)
        if linked:
            return (200, {"orderId": linked["id"]}) if customer else (409, {"message": "报价已转为订单。"})
        if customer is not None:
            details = enquiry.get("quote")
            provider = body.get("provider")
            if (enquiry["status"] not in ("quoted", "negotiating", "accepted") or not details or
                    datetime.fromisoformat(details["expiresAt"]) < datetime.now(timezone.utc)):
                return 409, {"message": "报价缺失或已过期。"}
            if provider not in quote_methods(details["currency"]):
                return 409, {"message": "该收款方式未启用。"}
            short = []
            for r in enquiry["items"]:
                if (r.get("zone") or "regular") == "tail":
                    have = _tail_stock_of(shop, r["styleId"], r.get("color"), r.get("size"))
                    avail = have - _tail_awaiting_reserved(shop, r["styleId"], r.get("color"), r.get("size"), eid)
                    if int(r.get("qty") or 1) > avail:
                        short.append("{} ({}/{}) 可订 {} 件".format(r["styleId"], r.get("color"), r.get("size"), max(0, avail)))
            if short:
                return 409, {"message": "尾货库存不足：" + "；".join(short) + "。请联系商家调整后再接受报价。"}
            q_items = details.get("items") or []
            zones = {it.get("zone") or "regular" for it in q_items} if q_items else {"wholesale"}
            kind = "mixed" if len(zones) > 1 else ("tail" if "tail" in zones else "wholesale")
            oid = ("ORD" if kind == "mixed" else ("TW" if kind == "tail" else "B2B")) + secrets.token_hex(7).upper()
            item_details = []
            q_map = {(qi["styleId"], qi.get("color", ""), qi.get("size", "")): qi for qi in q_items}
            for r in enquiry["items"]:
                prod = shop._products.get(r["styleId"]) or {}
                qi = q_map.get((r["styleId"], r.get("color", ""), r.get("size", "")), {})
                item_details.append({
                    "id": r["styleId"],
                    "zone": r.get("zone") or prod.get("zone") or "regular",
                    "title": prod.get("title") or r.get("title") or {"en": r["styleId"], "zh": r["styleId"]},
                    "color": r.get("color", ""),
                    "size": r.get("size", ""),
                    "qty": int(r.get("qty") or 1),
                    "unitPriceMinor": int(qi.get("unitPriceMinor") or 0),
                    "lineTotalMinor": int(qi.get("lineTotalMinor") or 0),
                    "image": _first_image(prod, r.get("color")) or prod.get("coverImage") or "",
                })
            order = {
                "id": oid,
                "kind": kind,
                "priceType": "EXW",
                "provider": provider,
                "customer": customer,
                "status": "awaiting_confirm",
                "createdAt": shop.now_iso(),
                "items": [r["styleId"] for r in enquiry["items"]],
                "itemDetails": item_details,
                "enquiryId": eid,
                "currency": details["currency"],
                "wholesaleTotalMinor": int(details.get("wholesaleTotalMinor") or 0),
                "tailTotalMinor": int(details.get("tailTotalMinor") or 0),
                "amountMinor": details["amountMinor"],
                "amount": details["amountMinor"] / 100,
                "terms": details["terms"],
            }
            contact = enquiry.get("contact", {})
            order["shipping"] = {
                "name": contact.get("name"),
                "phone": contact.get("whatsapp"),
                "line1": contact.get("destination"),
                "country": contact.get("country"),
            }
            order["lang"] = enquiry.get("lang") or "en"
            shop._orders[oid] = order
            enquiry["status"] = "accepted"
            shop.DB.save(products=shop._products, orders=shop._orders,
                         enquiries={e["id"]: e for e in shop._enquiries})
            shop.add_log("order_created", f"EXW 报价单转订单 ({provider})", oid, ",".join(order["items"]))
            _notify(shop, order, "order_submitted")
            return 200, {"orderId": oid, "status": "awaiting_confirm", "message": "订单已提交，等待商家确定"}

        # Admin generates per-item EXW quote
        if enquiry["status"] in ("closed", "accepted"):
            return 409, {"message": "已关闭或已转订单的询盘不能重新报价。"}
        currency = body.get("currency")
        terms = str(body.get("terms") or "EXW 出厂价，不含运费与税费。").strip()[:3000]
        if currency not in ("USD", "EUR", "GBP", "CNY", "HKD") or not terms:
            return 400, {"message": "请选择币种并填写 EXW 交付条款。"}

        quoted_items = []
        items_in = body.get("items")
        wholesale_total = 0
        tail_total = 0
        if isinstance(items_in, list) and items_in:
            price_lookup = {
                (str(x.get("styleId", "")), str(x.get("color", "")), str(x.get("size", "")).upper()): int(x.get("unitPriceMinor") or 0)
                for x in items_in if isinstance(x, dict)
            }
            for r in enquiry["items"]:
                key = (r["styleId"], r.get("color", ""), r.get("size", "").upper())
                unit_minor = price_lookup.get(key, 0)
                if unit_minor <= 0:
                    return 400, {"message": f"请为 {r['styleId']} ({r.get('color')}/{r.get('size')}) 填写大于 0 的 EXW 单价。"}
                qty = int(r.get("qty") or 1)
                line_total = unit_minor * qty
                zone = r.get("zone") or "regular"
                if zone == "tail":
                    tail_total += line_total
                else:
                    wholesale_total += line_total
                quoted_items.append({
                    "styleId": r["styleId"],
                    "zone": zone,
                    "title": r.get("title") or {},
                    "color": r.get("color", ""),
                    "size": r.get("size", ""),
                    "qty": qty,
                    "unitPriceMinor": unit_minor,
                    "lineTotalMinor": line_total,
                })
            amount = wholesale_total + tail_total
        else:
            amount = body.get("amountMinor")
            if type(amount) is not int or not 0 < amount <= 999999999:
                return 400, {"message": "请填写有效的 EXW 报价金额。"}

        enquiry["quote"] = {
            "priceType": "EXW",
            "currency": currency,
            "items": quoted_items,
            "wholesaleTotalMinor": wholesale_total,
            "tailTotalMinor": tail_total,
            "amountMinor": amount,
            "terms": terms,
            "expiresAt": (datetime.now(timezone.utc) + timedelta(days=7)).isoformat(),
        }
        enquiry["status"] = "quoted"
        shop.save_enquiries()
        shop.audit("enquiry.quote", f"{amount} {currency}", eid)
        shop.notify_customer(enquiry.get("customer"), "quote",
                             {"id": eid, "amount": f"{amount / 100:.2f}", "currency": currency},
                             shop.enq_ctx(enquiry))
        return 200, {"quote": enquiry["quote"]}


def confirm_bank(shop, body):
    oid = body.get("id")
    ref = str(body.get("reference") or "").strip()[:160]
    with shop._state_lock:
        order = shop._orders.get(oid) if isinstance(oid, str) else None
        if not order or order.get("provider") != "bank" or not ref:
            return 400, {"message": "请选择电汇订单并填写银行回单编号。"}
        if body.get("amountMinor") != order["amountMinor"] or body.get("currency") != order["currency"]:
            return 409, {"message": "实收金额或币种与订单不符。"}
        if any(o["id"] != oid and o.get("provider") == "bank" and o.get("paymentReference") == ref
               for o in shop._orders.values()):
            return 409, {"message": "该银行回单已登记。"}
        return settle(shop, order, ref)




def admin_confirm_order(shop, body):
    """管理者确定客户提交的订单，确定后进入待付款状态。"""
    oid = body.get("id")
    with shop._state_lock:
        order = shop._orders.get(oid) if isinstance(oid, str) else None
        if not order:
            return 404, {"message": "订单不存在。"}
        if order["status"] != "awaiting_confirm":
            return 409, {"message": "仅待确定状态的订单可执行确定操作。"}
        short = _check_tail_stock(shop, order)
        if short:
            return 409, {"message": "尾货库存不足，无法确定订单：" + "；".join(short)}
        _reserve_tail(shop, order)
        order["status"] = "pending"
        order["confirmedAt"] = shop.now_iso()
        provider = order.get("provider")
        if provider == "paypal":
            order["lockUntil"] = (datetime.now(timezone(timedelta(hours=8))) + timedelta(minutes=45)).isoformat(timespec="seconds")
        elif provider == "bank":
            order["lockUntil"] = (datetime.now(timezone(timedelta(hours=8))) + timedelta(hours=72)).isoformat(timespec="seconds")
        elif provider == "stripe":
            order["lockUntil"] = (datetime.now(timezone(timedelta(hours=8))) + timedelta(hours=24)).isoformat(timespec="seconds")
        shop.save_products()
        shop.add_log("order_confirmed", "管理者已确定订单", oid)
        _notify(shop, order, "order_confirmed",
                {"amount": f"{order['amountMinor'] / 100:.2f}", "currency": order.get("currency")})
        return 200, {"status": "pending", "id": oid}


def admin_confirm_paid(shop, body):
    """管理员手动确认收款（支持任意待付款订单的线下/人工核销）。"""
    oid = body.get("id")
    ref = str(body.get("reference") or "MANUAL").strip()[:160]
    note = str(body.get("note") or "").strip()[:500]
    with shop._state_lock:
        order = shop._orders.get(oid) if isinstance(oid, str) else None
        if not order:
            return 404, {"message": "订单不存在。"}
        if order["status"] != "pending":
            return 409, {"message": "仅待付款订单可手动确认收款。"}
        if note:
            order["adminNote"] = note
        code, res = settle(shop, order, ref)
        if code == 200:
            order["manualConfirm"] = True
            shop.save_products()
        return code, res


def _stripe_expire(order):
    """尽力作废仍打开的 Stripe Checkout 会话，避免订单取消后仍可付款。"""
    if order.get("provider") != "stripe" or not order.get("gatewayId"):
        return False
    key = gateways.setting("STRIPE_KEY")
    if not key:
        return False
    try:
        result = gateways.request("GET", "https://api.stripe.com/v1/checkout/sessions/" + order["gatewayId"],
                                  headers={"Authorization": "Bearer " + key})
        if result.get("status") == "open":
            result = gateways.request("POST", "https://api.stripe.com/v1/checkout/sessions/" +
                                      order["gatewayId"] + "/expire",
                                      headers={"Authorization": "Bearer " + key})
        return result.get("status") == "expired" and result.get("id") == order["gatewayId"]
    except gateways.GatewayError:
        return False


def _cancel_locked(shop, order, reason):
    """在已持有状态锁的情况下取消订单并释放尾货库存。"""
    order["status"] = "cancelled"
    order["cancelledAt"] = shop.now_iso()
    order["cancelReason"] = reason
    _release_tail_locks(shop, order)
    shop.save_products()
    shop.audit("order.cancel", reason, order["id"], ",".join(order.get("items") or []))
    _rollback(shop, order)
    _notify(shop, order, "cancelled")
    return 200, {"status": "cancelled"}


def admin_cancel(shop, body):
    """管理员取消未付款订单并释放锁定的尾货库存。"""
    oid = body.get("id")
    reason = str(body.get("reason") or "管理员取消订单").strip()[:300]
    with shop._state_lock:
        order = shop._orders.get(oid) if isinstance(oid, str) else None
        if not order:
            return 404, {"message": "订单不存在。"}
        if order["status"] not in ("awaiting_confirm", "pending"):
            return 409, {"message": "仅待确定或待付款订单可直接取消。"}
    _stripe_expire(order)
    with shop._state_lock:
        if order["status"] not in ("awaiting_confirm", "pending"):
            return 409, {"message": "订单状态已变更，请刷新后重试。"}
        return _cancel_locked(shop, order, reason)


def admin_complete(shop, body):
    """管理员将已发货（或已付款自提）订单标记为已完成。"""
    oid = body.get("id")
    with shop._state_lock:
        order = shop._orders.get(oid) if isinstance(oid, str) else None
        if not order:
            return 404, {"message": "订单不存在。"}
        if order["status"] not in ("paid", "shipped"):
            return 409, {"message": "仅已付款或已发货订单可标记为已完成。"}
        order["status"] = "completed"
        order["completedAt"] = shop.now_iso()
        shop.save_products()
        shop.add_log("order_completed", "订单已完成", oid)
        _notify(shop, order, "completed")
        return 200, {"status": "completed"}


def admin_refund(shop, body):
    """管理员标记订单已退款，并支持将尾货恢复在售库存。"""
    oid = body.get("id")
    reason = str(body.get("reason") or "管理员办理退款").strip()[:300]
    restock = body.get("restock") is not False
    with shop._state_lock:
        order = shop._orders.get(oid) if isinstance(oid, str) else None
        if not order:
            return 404, {"message": "订单不存在。"}
        if order["status"] not in ("paid", "shipped", "completed"):
            return 409, {"message": "当前状态不可办理退款。"}
        order["status"] = "refunded"
        order["refundedAt"] = shop.now_iso()
        order["refundReason"] = reason
        if restock and order.get("kind") in ("tail", "mixed"):
            for it in order.get("itemDetails") or []:
                if it.get("zone", "tail" if order["kind"] == "tail" else "regular") == "tail":
                    p = shop._products.get(it["id"])
                    if p:
                        for c in p.get("colors") or []:
                            if c.get("code") == it.get("color"):
                                for s in c.get("sizes") or []:
                                    if s.get("code") == it.get("size"):
                                        s["stock"] = int(s.get("stock", 0)) + int(it.get("qty", 1))
                        p["totalStock"] = shop.stock_of(p)
                        p["sizes"] = shop.size_codes_of(p)
                        if p["totalStock"] > 0 and p.get("status") == "sold":
                            p["status"] = "on_sale"
        shop.save_products()
        shop.audit("order.refund", reason, oid, ",".join(order.get("items") or []))
        _rollback(shop, order)
        _notify(shop, order, "refunded")
        return 200, {"status": "refunded"}


def admin_note(shop, body):
    """保存管理员内部订单备注。"""
    oid = body.get("id")
    note = str(body.get("note") or "").strip()[:1000]
    with shop._state_lock:
        order = shop._orders.get(oid) if isinstance(oid, str) else None
        if not order:
            return 404, {"message": "订单不存在。"}
        order["adminNote"] = note
        order["updatedAt"] = shop.now_iso()
        shop.save_products()
        return 200, {"id": oid, "adminNote": note}


def amount_minor(amount):
    return int(Decimal(str(amount)) * 100)


def ship(shop, body):
    oid = body.get("id")
    carrier = str(body.get("carrier") or "").strip()[:80]
    tracking = str(body.get("tracking") or "").strip()[:120]
    with shop._state_lock:
        order = shop._orders.get(oid) if isinstance(oid, str) else None
        if not order:
            return 404, {"message": "订单不存在。"}
        if order["status"] not in ("paid", "shipped"):
            return 409, {"message": "仅已付款订单可发货。"}
        if not carrier or not tracking:
            return 400, {"message": "请填写承运商和运单号。"}
        first = order["status"] == "paid"
        order.update(status="shipped", carrier=carrier, tracking=tracking)
        if first or not order.get("shippedAt"):
            order["shippedAt"] = shop.now_iso()
        shop.save_products()
        shop.audit("order.ship" if first else "order.ship.update", f"{carrier} · {tracking}", oid)
        _notify(shop, order, "shipped", {"carrier": carrier, "tracking": tracking})
        return 200, {"status": "shipped"}


def cancel(shop, body, customer):
    oid = body.get("orderId")
    with shop._state_lock:
        order = shop._orders.get(oid) if isinstance(oid, str) else None
        if not order or order.get("customer") != customer or order.get("status") not in ("awaiting_confirm", "pending"):
            return 404, {"message": "待付款订单不存在。"}
        offline = (order.get("status") == "awaiting_confirm" or order.get("provider") == "bank" or (
            order.get("provider") == "paypal" and not order.get("captureStarted")) or (
            order.get("provider") == "stripe" and not order.get("gatewayId")))
        if offline:
            return _cancel_locked(shop, order, "顾客取消待付款订单")
        if order.get("provider") != "stripe" or not order.get("gatewayId"):
            return 409, {"message": "请先核对支付平台状态。"}
    # 在线会话需要在锁外作废，避免阻塞其它请求
    if _stripe_expire(order):
        with shop._state_lock:
            return expire(shop, order)
    return 409, {"message": "支付状态还未确认，订单保留待核对。"}


def reconcile(shop, body):
    oid = body.get("id")
    with shop._state_lock:
        order = shop._orders.get(oid) if isinstance(oid, str) else None
        if not order:
            return 404, {"message": "订单不存在。"}
        if not (order.get("status") == "pending" and order.get("gatewayId")
                and order.get("provider") in ("stripe", "paypal")):
            line_sum = sum(int(it.get("lineTotalMinor") or 0) for it in order.get("itemDetails") or [])
            matched = line_sum > 0 and line_sum == int(order.get("amountMinor") or 0)
            return 200, {"ok": True, "matched": matched,
                         "amountMinor": int(order.get("amountMinor") or 0), "lineSumMinor": line_sum,
                         "message": "订单金额与明细合计一致" if matched else "订单金额与明细合计不一致，请核对报价"}
        if order.get("status") != "pending" or not order.get("gatewayId"):
            return 409, {"message": "该订单没有待核对的支付记录。"}
        if order.get("provider") == "paypal" and order.get("customer"):
            return resume(shop, {"orderId": oid}, order["customer"], capture=True)
        if order.get("provider") != "stripe":
            return 409, {"message": "请使用对应的收款核对方式。"}
    try:
        result = gateways.request("GET", "https://api.stripe.com/v1/checkout/sessions/" + order["gatewayId"],
                                  headers={"Authorization": "Bearer " + gateways.setting("STRIPE_KEY")})
    except gateways.GatewayError:
        return 502, {"message": "暂时无法核对 Stripe。"}
    if (result.get("id") != order["gatewayId"] or result.get("client_reference_id") != oid or
            result.get("amount_total") != order["amountMinor"] or result.get("currency") != order["currency"].lower()):
        return 409, {"message": "平台记录与订单不符。"}
    with shop._state_lock:
        if result.get("payment_status") == "paid":
            return settle(shop, order, result["id"])
        if result.get("status") == "expired":
            return expire(shop, order)
    return 409, {"message": "平台尚未确认付款。"}
