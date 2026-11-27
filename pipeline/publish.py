# -*- coding: utf-8 -*-
"""
发布适配层：把「商品身份证」发布到目标站点。

主流程已迁移到 assets.py 的三态状态机（嵌套文件夹 → 编辑 → 上架），
本文件保留两个用途：
  1. build_product()  —— 兼容旧的平铺文件名 / sidecar 模式
  2. publish()        —— target=local（本仓库后端）或 woocommerce（REST API）

所有商品字段与前台一致：枚举为语言无关的 key，文本为 {en,zh,es,fr}。
"""
import argparse
import json
import os
import sys
from datetime import datetime, timedelta, timezone

import requests
from requests.auth import HTTPBasicAuth

PIPELINE_DIR = os.path.dirname(os.path.abspath(__file__))
if PIPELINE_DIR not in sys.path:
    sys.path.insert(0, PIPELINE_DIR)

import assets  # noqa: E402

REQUIRED_TAIL = [
    "id", "zone", "title", "category", "style", "scene", "color", "size",
    "price", "reason", "grade", "defectNote", "stock", "addedAt",
]
REQUIRED_REGULAR = [
    "id", "zone", "title", "category", "style", "scene", "color", "size",
    "price", "stock", "addedAt",
]


def now_iso():
    return datetime.now(timezone(timedelta(hours=8))).isoformat(timespec="seconds")


def _norm_key(value, table, fallback):
    return value if value in table else fallback


def build_product(sku, meta, cfg, image_names):
    """兼容旧平铺模式；产出与 assets.build_products 相同结构的四语商品。"""
    d = cfg["defaults"]
    zone = meta.get("zone", d.get("zone", "tail"))
    is_tail = zone == "tail"

    cost = float(meta.get("cost", d.get("cost", 0)) or 0)
    if "price" in meta and meta["price"] not in (None, ""):
        price = int(float(meta["price"]))
    else:
        price = int(round(cost * float(d.get("markup", 3.2))))

    size_code = str(meta.get("sizeCode", d.get("sizeCode", "M"))).upper()
    if size_code not in ("S", "M", "L", "XL", "ONE", "MULTI"):
        size_code = "M"
    cat = _norm_key(meta.get("category", d.get("category")), assets.LEX["cat"], "outerwear")
    color = _norm_key(meta.get("color", d.get("color")), assets.LEX["color"], "fog_grey")
    grade = str(meta.get("grade", d.get("grade", "B"))).upper()[:1] or "B"
    if grade not in assets.LEX["defect"]:
        grade = "B"

    title = meta.get("title")
    if not isinstance(title, dict):
        title = assets._title_i18n({"category": cat, "color": color}, sku)

    p = {
        "id": sku,
        "zone": zone,
        "title": title,
        "category": cat,
        "style": meta.get("style", d.get("style", "vintage")),
        "scene": meta.get("scene", d.get("scene", "daily")),
        "color": color,
        "size": meta["size"] if isinstance(meta.get("size"), dict) else assets._size_i18n(size_code),
        "sizeCode": size_code,
        "measurements": meta.get("measurements", d.get("measurements", {})),
        "price": price,
        "stock": int(meta.get("stock", d.get("stock", 1))),
        "addedAt": now_iso(),
        "tags": meta.get("tags", ["new_arrival"] if is_tail else ["core"]),
        "images": image_names,
        "status": meta.get("status", d.get("statusOnPublish", "on_sale")),
    }
    if is_tail:
        p.update({
            "originalRetail": int(float(meta.get("originalRetail", d.get("originalRetail", 0)) or 0)),
            "reason": meta.get("reason", d.get("reason", "broken_sizes")),
            "grade": grade,
            "defectNote": assets.LEX["defect"][grade] if not isinstance(meta.get("defectNote"), dict)
                          else meta["defectNote"],
        })

    for k, v in meta.items():
        if k in p:
            p[k] = v
    p["price"] = int(float(p["price"]))
    p["stock"] = int(p["stock"])
    if is_tail:
        p["originalRetail"] = int(float(p.get("originalRetail", 0) or 0))

    required = REQUIRED_TAIL if is_tail else REQUIRED_REGULAR
    missing = [k for k in required if p.get(k) in (None, "")]
    if missing:
        p["status"] = "draft"
        p["_missing"] = missing
    return p


def publish_local(products, cfg, dry_run=False):
    url = cfg["publish"]["localApi"]
    if dry_run:
        print("[dry-run] 将 POST {} → {} 件商品".format(url, len(products)))
        return {"dryRun": True, "count": len(products)}
    from admin_api import admin_post
    r = admin_post(url, {"products": products}, timeout=20)
    if r.status_code >= 400:
        raise RuntimeError("发布失败 {}：{}".format(r.status_code, r.text[:300]))
    return r.json()


def _woo_payload(p, images_base_url):
    attrs = []
    for key, label in [("grade", "Condition grade"), ("reason", "Reason"),
                       ("sizeCode", "Size"), ("style", "Style"), ("scene", "Occasion")]:
        if p.get(key):
            attrs.append({"name": label, "options": [str(p[key])], "visible": True, "variation": False})

    is_tail = p.get("zone") == "tail"
    name = p["title"]["en"] if isinstance(p.get("title"), dict) else str(p.get("title", ""))
    payload = {
        "name": name,
        "type": "simple",
        "status": "publish" if p.get("status") == "on_sale" else "draft",
        "regular_price": str(p["price"]) if is_tail else "",
        "manage_stock": True,
        "stock_quantity": p.get("stock", 1),
        "categories": [{"name": p["category"]}],
        "attributes": attrs,
        "sku": p["id"],
    }
    if not is_tail:
        payload["short_description"] = "Price on request"
    if images_base_url:
        imgs = []
        for key in ("main", "back", "detail", "label", "defect", "outline"):
            name = (p.get("images") or {}).get(key)
            if name:
                imgs.append({"src": images_base_url.rstrip("/") + "/" + name})
        payload["images"] = imgs
    return payload


def publish_woocommerce(products, cfg, dry_run=False, images_base_url=""):
    w = cfg["publish"]["woocommerce"]
    if not w.get("consumerKey") or not w.get("consumerSecret"):
        raise RuntimeError("未配置 WooCommerce consumerKey / consumerSecret")
    url = w["baseUrl"].rstrip("/") + "/wp-json/wc/v3/products/batch"
    body = {"create": [_woo_payload(p, images_base_url) for p in products]}
    if dry_run:
        print("[dry-run] 将 POST {} → {} 件商品".format(url, len(products)))
        return {"dryRun": True, "count": len(products)}
    r = requests.post(url, json=body, timeout=40,
                      auth=HTTPBasicAuth(w["consumerKey"], w["consumerSecret"]),
                      verify=w.get("verifySsl", True))
    if r.status_code >= 400:
        raise RuntimeError("WooCommerce 发布失败 {}：{}".format(r.status_code, r.text[:300]))
    return r.json()


def publish(products, cfg, dry_run=False, images_base_url=""):
    target = cfg["publish"]["target"]
    if target == "woocommerce":
        return publish_woocommerce(products, cfg, dry_run, images_base_url)
    return publish_local(products, cfg, dry_run)


def main():
    ap = argparse.ArgumentParser(description="手动发布 outbox 里的商品")
    ap.add_argument("--config", default=os.path.join(PIPELINE_DIR, "config.json"))
    ap.add_argument("--from-file", required=True, help="待发布商品 JSON 文件（数组）")
    ap.add_argument("--no-dry-run", action="store_true")
    ap.add_argument("--images-base-url", default="")
    args = ap.parse_args()

    with open(args.config, "r", encoding="utf-8") as f:
        cfg = json.load(f)
    with open(args.from_file, "r", encoding="utf-8") as f:
        products = json.load(f)

    dry = not args.no_dry_run and cfg["watch"].get("dryRun", True)
    result = publish(products, cfg, dry, args.images_base_url)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
