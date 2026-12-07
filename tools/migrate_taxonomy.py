# -*- coding: utf-8 -*-
"""把旧类目/风格数据迁移到新分类体系（幂等，可重复运行）。

用法：
  python tools/migrate_taxonomy.py            # 迁移 server/offcut.sqlite3（或 OFFCUT_DATABASE）
  python tools/migrate_taxonomy.py --catalog  # 同时迁移 data/catalog.json 快照

迁移规则：
- 类目 custom_37a68f（旧「皮衣」自定义类目）→ jackets（机车夹克按夹克归类）
- RG-A188A0：类目 outerwear → jackets，风格 minimal → vintage
- TW-46593F：风格 minimal → street，面料为空时补 fleece（加绒）
迁移后请运行 python tools/build_static.py --export 刷新 data/catalog.json。
"""
import argparse
import json
import os
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(BASE, "server"))


def rewrite_paths(obj):
    if isinstance(obj, str):
        return (obj.replace("products/custom_37a68f/", "products/jackets/")
                   .replace("products/outerwear/RG-A188A0/", "products/jackets/RG-A188A0/"))
    if isinstance(obj, dict):
        return {k: rewrite_paths(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [rewrite_paths(v) for v in obj]
    return obj


def migrate_product(p):
    changed = []
    rewritten = rewrite_paths(p)
    if rewritten != p:
        p.clear()
        p.update(rewritten)
        changed.append("image paths -> products/jackets/")
    if p.get("category") == "custom_37a68f":
        p["category"] = "jackets"
        changed.append("category custom_37a68f->jackets")
    if p.get("id") == "RG-A188A0":
        if p.get("category") == "outerwear":
            p["category"] = "jackets"
            changed.append("RG category->jackets")
        if p.get("style") == "minimal":
            p["style"] = "vintage"
            changed.append("RG style->vintage")
    if p.get("id") == "TW-46593F":
        if p.get("style") == "minimal":
            p["style"] = "street"
            changed.append("TW style->street")
        if not p.get("fabric"):
            p["fabric"] = "fleece"
            changed.append("TW fabric->fleece")
    return changed


def rename_folders():
    import shutil
    base = os.path.join(BASE, "products")
    moves = [
        (os.path.join(base, "custom_37a68f"), os.path.join(base, "jackets")),
        (os.path.join(base, "outerwear", "RG-A188A0"), os.path.join(base, "jackets", "RG-A188A0")),
    ]
    for src, dst in moves:
        if not os.path.isdir(src):
            continue
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        if os.path.isdir(dst):
            for name in os.listdir(src):
                shutil.move(os.path.join(src, name), os.path.join(dst, name))
            os.rmdir(src)
        else:
            shutil.move(src, dst)
        print(f"文件夹迁移：{src} -> {dst}")
    outerwear = os.path.join(base, "outerwear")
    if os.path.isdir(outerwear) and not os.listdir(outerwear):
        os.rmdir(outerwear)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--catalog", action="store_true", help="同时迁移 data/catalog.json")
    args = parser.parse_args()

    rename_folders()

    from database import ShopDatabase
    db_path = os.environ.get("OFFCUT_DATABASE") or os.path.join(BASE, "server", "offcut.sqlite3")
    if os.path.isfile(db_path):
        db = ShopDatabase(db_path)
        data = db.initialize(lambda: {"products": {}, "orders": {}, "enquiries": {}, "activity": {}, "settings": {}})
        products = data["products"]
        total = 0
        for p in products.values():
            changed = migrate_product(p)
            if changed:
                total += 1
                print(p.get("id"), "; ".join(changed))
        if total:
            db.save(products=products)
        print(f"数据库迁移完成：{total} 件商品已更新（{db_path}）")
    else:
        print(f"数据库不存在，跳过：{db_path}")

    if args.catalog:
        path = os.path.join(BASE, "data", "catalog.json")
        with open(path, encoding="utf-8") as f:
            catalog = json.load(f)
        total = 0
        for p in catalog.get("products", []):
            if migrate_product(p):
                total += 1
        with open(path, "w", encoding="utf-8") as f:
            json.dump(catalog, f, ensure_ascii=False, indent=2)
        print(f"catalog.json 迁移完成：{total} 件商品已更新")


if __name__ == "__main__":
    main()
