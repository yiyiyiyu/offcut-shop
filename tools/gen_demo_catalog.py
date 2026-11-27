# -*- coding: utf-8 -*-
"""
生成演示商品目录（v4）：6 款批量正价 + 60 件尾货孤品。

模型：
  款（style） -> 颜色 colors[] -> 尺码 sizes[]（含库存）

  正价：一款多色、每色多码、可复购，每色每码起订（moq）
  尾货：每件唯一，单色单码、库存恒为 1

正价标题不含颜色（颜色在 colors 里）；尾货标题含颜色（孤品只有这一件）。

用法：
  python tools/gen_demo_catalog.py
  python tools/gen_static_data.py
"""
import json
import os
import random
from datetime import datetime, timedelta, timezone

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RNG = random.Random(2026)
TZ = timezone(timedelta(hours=8))
BASE_TIME = datetime(2026, 11, 24, 15, 0, 0, tzinfo=TZ)

COLORS = {
    "fog_grey":    {"en": "Fog Grey",    "zh": "雾灰",   "es": "Gris niebla",  "fr": "Gris brume"},
    "caramel":     {"en": "Caramel",     "zh": "焦糖棕", "es": "Caramelo",     "fr": "Caramel"},
    "ivory":       {"en": "Ivory",       "zh": "米白",   "es": "Marfil",       "fr": "Ivoire"},
    "deep_green":  {"en": "Deep Green",  "zh": "墨绿",   "es": "Verde oscuro", "fr": "Vert profond"},
    "navy":        {"en": "Navy",        "zh": "藏青",   "es": "Azul marino",  "fr": "Bleu marine"},
    "brick_red":   {"en": "Brick Red",   "zh": "砖红",   "es": "Rojo ladrillo", "fr": "Rouge brique"},
    "oat":         {"en": "Oat",         "zh": "燕麦色", "es": "Avena",        "fr": "Avoine"},
    "black":       {"en": "Black",       "zh": "黑色",   "es": "Negro",        "fr": "Noir"},
    "pale_apricot": {"en": "Pale Apricot", "zh": "浅杏", "es": "Albaricoque",  "fr": "Abricot pâle"},
    "white":       {"en": "White",       "zh": "白色",   "es": "Blanco",       "fr": "Blanc"},
    "indigo":      {"en": "Indigo",      "zh": "靛蓝",   "es": "Índigo",       "fr": "Indigo"},
    "light_grey":  {"en": "Light Grey",  "zh": "浅灰",   "es": "Gris claro",   "fr": "Gris clair"},
    "wheat":       {"en": "Wheat",       "zh": "米杏",   "es": "Trigo",        "fr": "Blé"},
    "stone_grey":  {"en": "Stone Grey",  "zh": "岩灰",   "es": "Gris piedra",  "fr": "Gris pierre"},
    "sand":        {"en": "Sand",        "zh": "浅棕",   "es": "Arena",        "fr": "Sable"},
}
FABRICS = {
    "wool_blend":  {"en": "Wool Blend",  "zh": "羊毛混纺", "es": "lana mezcla",    "fr": "laine mélangée"},
    "cotton":      {"en": "Cotton",      "zh": "棉质",     "es": "algodón",        "fr": "coton"},
    "linen_blend": {"en": "Linen Blend", "zh": "亚麻混纺", "es": "lino mezcla",    "fr": "lin mélangé"},
    "acetate":     {"en": "Acetate",     "zh": "醋酸",     "es": "acetato",        "fr": "acétate"},
    "corduroy":    {"en": "Corduroy",    "zh": "灯芯绒",   "es": "pana",           "fr": "velours côtelé"},
    "silk_blend":  {"en": "Silk Blend",  "zh": "真丝混纺", "es": "seda mezcla",    "fr": "soie mélangée"},
    "knit_cotton": {"en": "Knit Cotton", "zh": "针织棉",   "es": "algodón de punto", "fr": "coton tricoté"},
    "twill":       {"en": "Twill Cotton", "zh": "斜纹棉",  "es": "sarga de algodón", "fr": "coton sergé"},
    "chiffon":     {"en": "Chiffon",     "zh": "雪纺",     "es": "gasa",           "fr": "mousseline"},
    "tweed":       {"en": "Tweed",       "zh": "粗花呢",   "es": "tweed",          "fr": "tweed"},
    "tencel":      {"en": "Tencel",      "zh": "天丝",     "es": "tencel",         "fr": "tencel"},
    "brushed":     {"en": "Brushed Cotton", "zh": "磨毛棉", "es": "algodón cepillado", "fr": "coton gratté"},
}
DETAILS = {
    "double_breasted": {"en": "Double-breasted", "zh": "双排扣", "es": "Cruce doble", "fr": "Croisé"},
    "relaxed":         {"en": "Relaxed",         "zh": "宽松",   "es": "Holgado",     "fr": "Ample"},
    "straight":        {"en": "Straight",        "zh": "直筒",   "es": "Recto",       "fr": "Droit"},
    "waisted":         {"en": "Waisted",         "zh": "收腰",   "es": "Entallado",   "fr": "Cintré"},
    "dropped":         {"en": "Dropped Shoulder", "zh": "落肩",  "es": "Hombro caído", "fr": "Épaule tombante"},
    "cropped":         {"en": "Cropped",         "zh": "短款",   "es": "Corto",       "fr": "Court"},
    "longline":        {"en": "Longline",        "zh": "长款",   "es": "Largo",       "fr": "Long"},
    "oversized":       {"en": "Oversized",       "zh": "廓形",   "es": "Oversize",    "fr": "Oversize"},
    "slit":            {"en": "Slit",            "zh": "开衩",   "es": "Abertura",    "fr": "Fente"},
    "panelled":        {"en": "Panelled",        "zh": "拼接",   "es": "Paneles",     "fr": "Panneaux"},
}
CATS = {
    "outerwear":  {"en": "Coat",       "zh": "外套",   "es": "Abrigo",      "fr": "Manteau"},
    "dresses":    {"en": "Dress",      "zh": "连衣裙", "es": "Vestido",     "fr": "Robe"},
    "shirts":     {"en": "Shirt",      "zh": "衬衫",   "es": "Camisa",      "fr": "Chemise"},
    "knitwear":   {"en": "Knitwear",   "zh": "针织",   "es": "Punto",       "fr": "Maille"},
    "trousers":   {"en": "Trousers",   "zh": "裤装",   "es": "Pantalón",    "fr": "Pantalon"},
    "skirts":     {"en": "Skirt",      "zh": "半裙",   "es": "Falda",       "fr": "Jupe"},
    "blazers":    {"en": "Blazer",     "zh": "西装",   "es": "Americana",   "fr": "Veston"},
    "trenches":   {"en": "Trench",     "zh": "风衣",   "es": "Trench",      "fr": "Trench"},
    "accessories": {"en": "Accessory", "zh": "配饰",   "es": "Accesorio",   "fr": "Accessoire"},
}

CAT_KEYS = list(CATS.keys())
COLOR_KEYS = list(COLORS.keys())
FABRIC_KEYS = list(FABRICS.keys())
DETAIL_KEYS = list(DETAILS.keys())
STYLES = ["minimal", "vintage", "utility", "workwear", "romantic", "street", "outdoor"]
SCENES = ["work", "daily", "resort", "occasion", "home", "active"]
GRADES = ["A"] * 33 + ["B"] * 21 + ["C"] * 6
REASONS = ["broken_sizes", "past_season", "sample", "overstock", "minor_flaw", "store_pull"]
SIZE_RUN = ["S", "M", "L", "XL"]
STOCK_POOL = [8, 10, 12, 14, 16, 18, 20, 24]

DEFECTS = {
    "A": {"en": "No visible flaws.", "zh": "无可见瑕疵。",
          "es": "Sin defectos visibles.", "fr": "Aucun défaut visible."},
    "B": {"en": "Slight loose threads or press marks, not visible when worn.", "zh": "局部轻微线头或压痕，穿着时不明显。",
          "es": "Hilos sueltos o marcas leves, imperceptibles al vestir.", "fr": "Fils lâches ou marques légères, invisibles une fois porté."},
    "C": {"en": "Visible flaw, marked in the detail image.", "zh": "存在可辨识的瑕疵，已在细节图中标注。",
          "es": "Defecto visible, señalado en la imagen de detalle.", "fr": "Défaut visible, signalé sur la photo de détail."},
}


def tail_title(color_key, fabric_key, detail_key, cat_key):
    c, f, d, k = COLORS[color_key], FABRICS[fabric_key], DETAILS[detail_key], CATS[cat_key]
    return {
        "en": "{} {} {} {}".format(c["en"], f["en"], d["en"], k["en"]),
        "zh": "{}{}{}{}".format(c["zh"], f["zh"], d["zh"], k["zh"]),
        "es": "{} · {} · {}".format(k["es"], f["es"], c["es"]),
        "fr": "{} · {} · {}".format(k["fr"], f["fr"], c["fr"]),
    }


def measurements(cat_key):
    base = {"shoulder": 40, "chest": 100, "length": 62, "sleeve": 58}
    if cat_key == "trousers":
        return {"waist": 72, "hip": 98, "inseam": 100, "hem": 20}
    if cat_key == "skirts":
        return {"waist": 70, "hip": 96, "length": 78}
    if cat_key == "dresses":
        return {"shoulder": 38, "chest": 92, "length": 108, "sleeve": 20}
    if cat_key == "accessories":
        return {"width": 32, "height": 28, "depth": 12}
    return dict(base, shoulder=base["shoulder"] + RNG.randint(-2, 3),
                chest=base["chest"] + RNG.randint(-6, 8),
                length=base["length"] + RNG.randint(-8, 10))


def tail_product(i):
    """尾货：单色单码、库存 1，colors 结构统一。"""
    color_key = COLOR_KEYS[i % len(COLOR_KEYS)]
    fabric_key = FABRIC_KEYS[(i // 3) % len(FABRIC_KEYS)]
    detail_key = DETAIL_KEYS[(i // 5) % len(DETAIL_KEYS)]
    cat_key = CAT_KEYS[(i // 7) % len(CAT_KEYS)]
    grade = GRADES[i % len(GRADES)]
    reason = REASONS[(i // 2) % len(REASONS)]
    size_code = ["S", "M", "L", "XL", "ONE"][(i // 4) % 5]
    price = 120 + (i * 37) % 560
    sku = "TW-2611-{:03d}".format(i + 1)
    original = price * RNG.choice([2, 3, 4]) if i % 7 != 0 else 0
    added = (BASE_TIME - timedelta(hours=i * 3, minutes=(i * 7) % 60)).isoformat(timespec="seconds")

    return {
        "id": sku,
        "zone": "tail",
        "slug": sku.lower(),
        "title": tail_title(color_key, fabric_key, detail_key, cat_key),
        "category": cat_key,
        "style": STYLES[(i // 3) % len(STYLES)],
        "scene": SCENES[(i // 5) % len(SCENES)],
        "fabric": fabric_key,
        "colors": [{
            "code": color_key,
            "sizes": [{"code": size_code, "stock": 1}],
            "images": {},
        }],
        "sizeCode": size_code,
        "sizes": [size_code],
        "totalStock": 1,
        "measurements": measurements(cat_key),
        "price": price,
        "originalRetail": original,
        "reason": reason,
        "grade": grade,
        "defectNote": DEFECTS[grade],
        "status": "on_sale",
        "addedAt": added,
        "tags": ["new_arrival"] if i < 12 else ["one_of_a_kind"],
    }


# ---- 正价：6 款，每款多色多码，可复购 ----
REGULAR = [
    {"id": "RG-1001", "slug": "RG-1001-oxford-shirt",
     "title": {"en": "Cotton Oxford Shirt", "zh": "棉质牛津衬衫",
               "es": "Camisa oxford de algodón", "fr": "Chemise oxford en coton"},
     "category": "shirts", "style": "minimal", "scene": "work", "fabric": "cotton",
     "colors": ["white", "navy", "light_grey"], "price": 259, "moq": 6},
    {"id": "RG-1002", "slug": "RG-1002-linen-camp-shirt",
     "title": {"en": "Linen Camp Shirt", "zh": "亚麻古巴领衬衫",
               "es": "Camisa de lino", "fr": "Chemise col camp en lin"},
     "category": "shirts", "style": "romantic", "scene": "resort", "fabric": "linen_blend",
     "colors": ["ivory", "sand", "deep_green"], "price": 289, "moq": 6},
    {"id": "RG-1003", "slug": "RG-1003-wool-blazer",
     "title": {"en": "Wool Blend Blazer", "zh": "羊毛混纺西装",
               "es": "Americana de mezcla de lana", "fr": "Veston en laine mélangée"},
     "category": "blazers", "style": "workwear", "scene": "occasion", "fabric": "wool_blend",
     "colors": ["navy", "black", "stone_grey"], "price": 799, "moq": 4},
    {"id": "RG-1004", "slug": "RG-1004-straight-denim",
     "title": {"en": "Straight Leg Denim", "zh": "直筒牛仔裤",
               "es": "Vaqueros rectos", "fr": "Jean droit"},
     "category": "trousers", "style": "street", "scene": "daily", "fabric": "twill",
     "colors": ["indigo", "black", "light_grey"], "price": 329, "moq": 6},
    {"id": "RG-1005", "slug": "RG-1005-a-line-skirt",
     "title": {"en": "Cotton A-line Skirt", "zh": "棉质 A 字半裙",
               "es": "Falda evasé de algodón", "fr": "Jupe trapèze en coton"},
     "category": "skirts", "style": "romantic", "scene": "daily", "fabric": "cotton",
     "colors": ["black", "ivory", "brick_red"], "price": 239, "moq": 6},
    {"id": "RG-1006", "slug": "RG-1006-crewneck-knit",
     "title": {"en": "Fine Gauge Crewneck", "zh": "细针织圆领衫",
               "es": "Jersey de punto fino", "fr": "Pull col rond fin"},
     "category": "knitwear", "style": "minimal", "scene": "daily", "fabric": "knit_cotton",
     "colors": ["oat", "fog_grey", "caramel", "black"], "price": 289, "moq": 6},
]


def regular_product(spec, idx):
    colors = []
    for ci, ck in enumerate(spec["colors"]):
        sizes = []
        for si, sc in enumerate(SIZE_RUN):
            sizes.append({"code": sc, "stock": STOCK_POOL[(ci * len(SIZE_RUN) + si + idx) % len(STOCK_POOL)]})
        colors.append({"code": ck, "sizes": sizes, "images": {}})
    total = sum(s["stock"] for c in colors for s in c["sizes"])
    added = (BASE_TIME - timedelta(days=idx, hours=2)).isoformat(timespec="seconds")
    return {
        "id": spec["id"],
        "zone": "regular",
        "slug": spec["slug"],
        "title": spec["title"],
        "category": spec["category"],
        "style": spec["style"],
        "scene": spec["scene"],
        "fabric": spec["fabric"],
        "colors": colors,
        "sizeCode": "MULTI",
        "sizes": list(SIZE_RUN),
        "totalStock": total,
        "measurements": {},
        "price": spec["price"],
        "moq": spec["moq"],
        "status": "on_sale",
        "addedAt": added,
        "tags": ["core"],
    }


def main():
    products = [tail_product(i) for i in range(60)]
    products += [regular_product(s, i) for i, s in enumerate(REGULAR)]
    payload = {
        "_comment": "演示数据，由 tools/gen_demo_catalog.py 生成。改完请同步 products.seed.json 并运行 tools/gen_static_data.py",
        "products": products,
    }
    for name in ("products.json", "products.seed.json"):
        path = os.path.join(BASE, "server", name)
        with open(path, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, indent=2)
        print("已写入", path)

    reg = [p for p in products if p["zone"] == "regular"]
    print("尾货 {} 件 / 正价 {} 款".format(len(products) - len(reg), len(reg)))
    print("正价颜色数:", {p["id"]: len(p["colors"]) for p in reg})
    print("正价总库存:", {p["id"]: p["totalStock"] for p in reg})
    print("四语标题:", all(set(p["title"]) == {"en", "zh", "es", "fr"} for p in products))
    print("每款都有 colors:", all(p["colors"] for p in products))


if __name__ == "__main__":
    main()
