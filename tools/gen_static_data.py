# -*- coding: utf-8 -*-
"""
从演示基线生成前端离线预览数据 site/js/data.js。
实时店铺以 SQLite 为准。

v3：筛选枚举改为语言无关的 key，显示文案由 site/js/i18n.js 按当前语言提供。
用法：
  python tools/gen_static_data.py
"""

import json
import os

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(BASE, "server", "products.seed.json")
DST = os.path.join(BASE, "site", "js", "data.js")
CFG = os.path.join(BASE, "server", "config.json")

with open(SRC, "r", encoding="utf-8") as f:
    raw = json.load(f)
with open(CFG, "r", encoding="utf-8") as f:
    cfg = json.load(f)
with open(os.path.join(BASE, "server", "taxonomy.json"), "r", encoding="utf-8") as f:
    taxonomy = {k: v for k, v in json.load(f).items() if not k.startswith("_")}

whitelist = cfg["whitelistFields"]
products = [{k: p[k] for k in whitelist if k in p and
             (p["zone"] == "tail" or k not in ("price", "originalRetail"))} for p in raw["products"]]

payload = {
    "site": cfg["site"],
    "lockMinutes": cfg["payment"]["lockMinutes"],
    "filters": {
        "category": ["shirts", "blazers", "trousers", "skirts", "knitwear",
                     "outerwear", "dresses", "trenches", "accessories"],
        "style": ["minimal", "workwear", "street", "romantic", "vintage", "utility", "outdoor"],
        "scene": ["work", "daily", "resort", "occasion", "home", "active"],
        "fabric": ["cotton", "linen_blend", "wool_blend", "twill", "knit_cotton",
                   "tencel", "tweed", "corduroy", "acetate", "silk_blend", "chiffon", "brushed"],
        "color": ["white", "navy", "black", "ivory", "indigo", "stone_grey", "light_grey",
                  "oat", "caramel", "fog_grey", "sand", "deep_green", "brick_red",
                  "pale_apricot", "wheat"],
        "sizeCode": ["S", "M", "L", "XL", "ONE"],
        "grade": ["A", "B", "C"],
        "reason": ["broken_sizes", "past_season", "sample", "overstock", "minor_flaw", "store_pull"],
        "priceBand": ["0-199", "200-399", "400-699", "700+"],
    },
    "products": products,
    "taxonomy": taxonomy,
}

os.makedirs(os.path.dirname(DST), exist_ok=True)
with open(DST, "w", encoding="utf-8") as f:
    f.write("/* 自动生成，请勿手改。基于 server/products.seed.json，由 tools/gen_static_data.py */\n")
    f.write("window.DEMO_DATA = ")
    json.dump(payload, f, ensure_ascii=False, indent=2)
    f.write(";\n")

print("已生成 {}（{} 件商品）".format(DST, len(products)))
