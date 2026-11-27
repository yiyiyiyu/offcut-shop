# -*- coding: utf-8 -*-
"""补齐服装品类和空素材目录，不创建虚假商品或库存。可重复运行。"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CATEGORIES = [
    ("shirts", "衬衫", "Shirts", "Camisas", "Chemises", ["shirt", "衬衣"]),
    ("tshirts", "T恤", "T-shirts", "Camisetas", "T-shirts", ["t-shirt", "t-shirts", "tee", "tees", "t恤", "短袖"]),
    ("tops", "上衣／背心", "Tops & tanks", "Tops", "Tops et débardeurs", ["top", "tank", "上衣", "背心", "吊带"]),
    ("knitwear", "针织／毛衣", "Knitwear", "Prendas de punto", "Maille", ["sweater", "毛衣", "针织衫"]),
    ("hoodies", "卫衣", "Hoodies & sweatshirts", "Sudaderas", "Sweats", ["hoodie", "sweatshirt", "sweatshirts", "卫衣"]),
    ("blazers", "西装", "Blazers", "Americanas", "Blazers", ["blazer", "西服"]),
    ("outerwear", "外套／大衣", "Coats & outerwear", "Abrigos", "Manteaux", ["coat", "coats", "外套", "大衣"]),
    ("jackets", "夹克", "Jackets", "Chaquetas", "Vestes", ["jacket", "夹克", "夹克衫"]),
    ("trenches", "风衣", "Trench coats", "Gabardinas", "Trenchs", ["trench", "风衣"]),
    ("trousers", "长裤", "Trousers", "Pantalones", "Pantalons", ["pants", "长裤", "裤装"]),
    ("jeans", "牛仔裤", "Jeans", "Vaqueros", "Jeans", ["denim", "jean", "牛仔", "牛仔裤"]),
    ("shorts", "短裤", "Shorts", "Pantalones cortos", "Shorts", ["short", "短裤"]),
    ("skirts", "半身裙", "Skirts", "Faldas", "Jupes", ["skirt", "半裙", "半身裙"]),
    ("dresses", "连衣裙", "Dresses", "Vestidos", "Robes", ["dress", "连衣裙"]),
    ("sets", "套装", "Matching sets", "Conjuntos", "Ensembles", ["set", "co-ords", "套装", "两件套"]),
    ("jumpsuits", "连体衣／裤", "Jumpsuits", "Monos", "Combinaisons", ["jumpsuit", "romper", "连体裤", "连体衣"]),
    ("activewear", "运动服", "Activewear", "Ropa deportiva", "Vêtements de sport", ["sportswear", "运动服", "瑜伽服"]),
    ("loungewear", "家居服／睡衣", "Loungewear", "Ropa de casa", "Vêtements d'intérieur", ["pajamas", "pyjamas", "睡衣", "家居服"]),
    ("underwear", "内衣", "Underwear", "Ropa interior", "Sous-vêtements", ["lingerie", "内衣"]),
    ("swimwear", "泳装", "Swimwear", "Ropa de baño", "Maillots de bain", ["swimsuit", "泳装", "泳衣"]),
    ("accessories", "配饰", "Accessories", "Accesorios", "Accessoires", ["accessory", "配饰"]),
]


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main():
    path = ROOT / "server/taxonomy.json"
    tx = load(path)
    old = {x["key"]: x for x in tx["category"]}
    reserved = {alias.lower(): row[0] for row in CATEGORIES for alias in [row[0]] + row[5]}
    for order, (key, zh, en, es, fr, aliases) in enumerate(CATEGORIES, 1):
        item = old.setdefault(key, {"key": key})
        item.update(order=order, labels={"en": en, "zh": zh, "es": es, "fr": fr})
        item["aliases"] = sorted({a for a in item.get("aliases", []) + aliases if reserved.get(a.lower(), key) == key})
    tx["category"] = list(old.values())
    for key, zh, en, es, fr in [("red", "红色", "Red", "Rojo", "Rouge"), ("blue", "蓝色", "Blue", "Azul", "Bleu"),
                                ("green", "绿色", "Green", "Verde", "Vert"), ("pink", "粉色", "Pink", "Rosa", "Rose"),
                                ("yellow", "黄色", "Yellow", "Amarillo", "Jaune"), ("purple", "紫色", "Purple", "Morado", "Violet"),
                                ("brown", "棕色", "Brown", "Marrón", "Marron"), ("beige", "米色", "Beige", "Beige", "Beige"),
                                ("grey", "灰色", "Grey", "Gris", "Gris"), ("multicolor", "多色", "Multicolor", "Multicolor", "Multicolore")]:
        if not any(x["key"] == key for x in tx["color"]):
            tx["color"].append({"key": key, "labels": {"zh": zh, "en": en, "es": es, "fr": fr}, "aliases": [zh], "order": len(tx["color"]) + 1})
    write(path, tx)
    path = ROOT / "pipeline/config.json"
    cfg = load(path)
    cfg["defaults"].update(zone="regular", category="", fabric="", style="", scene="", color="unknown")
    cfg.setdefault("ai", {"baseUrl": "", "model": ""})
    cfg["image"]["watermark"] = False
    write(path, cfg)
    path = ROOT / "server/config.json"
    cfg = load(path)
    cfg["site"]["tagline"] = "Apparel wholesale. Find your next collection."
    cfg["whitelistFields"] = list(dict.fromkeys(cfg["whitelistFields"] + ["listing", "audience", "leadTime", "materialNote"]))
    write(path, cfg)
    for audience in ("women", "men", "kids", "unisex"):
        for key, *_ in CATEGORIES:
            (ROOT / "pipeline/inbox/collection" / audience / key).mkdir(parents=True, exist_ok=True)
    print("Catalog ready: {} categories; no product data changed.".format(len(tx["category"])))


if __name__ == "__main__":
    main()
