# -*- coding: utf-8 -*-
"""OFFCUT 核心逻辑回归测试：散批配货规则、齐码整手、尾货凑单、尾货预留防超卖、访客/注册分级。

运行：python tests/test_logic.py
"""
import os
import sys
import tempfile

os.environ["OFFCUT_DATABASE"] = tempfile.mktemp(suffix=".sqlite3")
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "server"))

import app  # noqa: E402
import commerce  # noqa: E402

app.load_data()


def prod(pid, zone, stock=10):
    return {
        "id": pid, "zone": zone, "status": "on_sale", "title": {"en": pid, "zh": pid},
        "category": "jackets", "style": "street", "scene": "daily", "fabric": "fleece",
        "gender": "men", "price": 100, "addedAt": "2026-12-07",
        "colors": [{"code": "black", "sizes": [{"code": "M", "stock": stock}, {"code": "L", "stock": stock}]}],
    }


_rg_full = prod("RG-FULL", "regular"); _rg_full["packRule"] = "full_run"
_rg_member = prod("RG-MEMBER", "regular"); _rg_member["visibility"] = "member"; _rg_member["priceVisibility"] = "member"; _rg_member["price"] = 88
app._products = app.hydrate([prod("RG-T", "regular"), _rg_full, _rg_member, prod("TW-T", "tail", stock=1), prod("TW-BIG", "tail", stock=60)])
app.save_products()

FAILS = []


def check(name, cond):
    print(("PASS" if cond else "FAIL"), name)
    if not cond:
        FAILS.append(name)


# 散批自由选码：只下 M 码 100 件通过（默认 packRule=free）
cleaned, err = app._clean_enquiry_items([{"styleId": "RG-T", "color": "black", "size": "M", "qty": 100}])
check("sanpi single size ok", err is None and cleaned["totalQty"] == 100)

# 散批每码下限：M 3 件被拒
_, err = app._clean_enquiry_items([
    {"styleId": "RG-T", "color": "black", "size": "M", "qty": 3},
    {"styleId": "RG-T", "color": "black", "size": "L", "qty": 97},
])
check("sanpi min per variant", bool(err) and err[1].get("error") == "min_per_variant")

# 齐码整手款：只下 M 码 100 件应被拒
_, err = app._clean_enquiry_items([{"styleId": "RG-FULL", "color": "black", "size": "M", "qty": 100}])
check("full-run reject single size", bool(err) and err[1].get("error") == "full_run")

# 齐码整手款：M50+L50 通过
cleaned, err = app._clean_enquiry_items([
    {"styleId": "RG-FULL", "color": "black", "size": "M", "qty": 50},
    {"styleId": "RG-FULL", "color": "black", "size": "L", "qty": 50},
])
check("full-run ok", err is None and cleaned["totalQty"] == 100)

# 访客/注册分级：访客看不到 member 款与注册价；注册用户可见
guest = app.list_products({})
member = app.list_products({}, is_member=True)
check("guest hides member styles", all(p["id"] != "RG-MEMBER" for p in guest["products"]) and guest["totalAll"] > guest["total"])
check("member sees member styles", any(p["id"] == "RG-MEMBER" and p.get("price") == 88 for p in member["products"]))
code, _ = app.get_product("RG-MEMBER")
check("guest detail blocked", code == 404)
code, payload = app.get_product("RG-MEMBER", is_member=True)
check("member detail ok", code == 200 and payload.get("priceState") == "public")

# 尾货须与批发凑单（尾货单凑满 120 件但无批发款）
_, err = app._clean_enquiry_items([
    {"styleId": "TW-BIG", "color": "black", "size": "M", "qty": 60},
    {"styleId": "TW-BIG", "color": "black", "size": "L", "qty": 60},
])
check("tail requires wholesale", bool(err) and err[1].get("error") == "tail_requires_wholesale")

# 询盘 -> 报价 -> 接受 -> 确定（预留尾货）-> 防超卖 -> 过期释放
app.ACCOUNTS.create("customer", "a@example.com", "TestPass1234")
app.ACCOUNTS.create("customer", "b@example.com", "TestPass1234")

ITEMS = [
    {"styleId": "RG-T", "color": "black", "size": "M", "qty": 50},
    {"styleId": "RG-T", "color": "black", "size": "L", "qty": 50},
    {"styleId": "TW-T", "color": "black", "size": "M", "qty": 1},
]


def make_order(email):
    code, payload = app.create_enquiry({"contact": {"name": "T"}, "items": ITEMS}, email)
    assert code == 201, payload
    eid = payload["enquiryId"]
    code, payload = commerce.quote(app, {
        "id": eid, "currency": "CNY", "terms": "EXW",
        "items": [
            {"styleId": "RG-T", "color": "black", "size": "M", "unitPriceMinor": 1000},
            {"styleId": "RG-T", "color": "black", "size": "L", "unitPriceMinor": 1000},
            {"styleId": "TW-T", "color": "black", "size": "M", "unitPriceMinor": 10000},
        ],
    })
    assert code == 200, payload
    code, payload = commerce.quote(app, {"id": eid, "provider": "bank"}, customer=email)
    assert code == 200, payload
    return payload["orderId"]


def tail_stock():
    return app._products["TW-T"]["colors"][0]["sizes"][0]["stock"]


oid1 = make_order("a@example.com")
code, payload = commerce.admin_confirm_order(app, {"id": oid1})
check("confirm reserves tail stock", code == 200 and tail_stock() == 0)

code, payload = app.create_enquiry({"contact": {"name": "T"}, "items": ITEMS}, "b@example.com")
check("oversell blocked after reserve", code == 409)

commerce.expire(app, app._orders[oid1])
check("expire releases tail stock", tail_stock() == 1)

code, payload = app.create_enquiry({"contact": {"name": "T"}, "items": ITEMS}, "b@example.com")
check("enquiry ok after release", code == 201)

# 访问量计数器：真人 +1，爬虫只读不加
_v0 = app.visit_count(False)["visits"]
_v1 = app.visit_count(True, "Mozilla/5.0 (Windows NT 10.0) Chrome/140")
check("visit counter increments", _v1["counted"] and _v1["visits"] == _v0 + 1)
_v2 = app.visit_count(True, "Mozilla/5.0 (compatible; Googlebot/2.1)")
check("visit counter ignores bots", not _v2["counted"] and _v2["visits"] == _v0 + 1)

print("FAILURES:", FAILS)
sys.exit(1 if FAILS else 0)
