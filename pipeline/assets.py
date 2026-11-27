# -*- coding: utf-8 -*-
"""
款 · 颜色 · 图片 三层上款流水线。

目录约定（顶层=区域，中间层=分类，款文件夹下是颜色文件夹）：
    inbox/
      collection/                      -> regular
        shirts/                        -> category
          RG-1001-oxford-shirt/        -> 款（style）
            white/ 01.jpg 02.jpg       -> 颜色 colorway
            navy/  01.jpg
      deadstock/
        dresses/
          DS-2001-slip-dress/
            ivory/ 01.jpg

四态状态机（按「款」而不是按图片）：
    draft      刚扫描，有图未编辑
      | retouch（逐色出白底主图 + 轮廓图）
    retouched  图片已就绪，待补商品信息
      | save_details（四语标题 / 品类 / 风格 / 场景 / 面料 / 尺码库存 / 起订量 / 价格）
    ready      信息齐全，可选择发布
      | publish
    published  已上架，客户页面可见

本模块只做扫描 / 识别 / 出图 / 组装 / 状态持久化，不发起 HTTP。
"""
import hashlib
import json
import os
import re
import sys
import threading
import copy
from datetime import datetime, timedelta, timezone

PIPELINE_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.dirname(PIPELINE_DIR)
if PIPELINE_DIR not in sys.path:
    sys.path.insert(0, PIPELINE_DIR)

import image_processor  # noqa: E402

TZ = timezone(timedelta(hours=8))
_LOCK = threading.RLock()

TAXONOMY_FILE = os.path.join(PROJECT_DIR, "server", "taxonomy.json")

LEX_CAT = {
    "outerwear": {"en": "Coat", "zh": "外套", "es": "Abrigo", "fr": "Manteau"},
    "dresses": {"en": "Dress", "zh": "连衣裙", "es": "Vestido", "fr": "Robe"},
    "shirts": {"en": "Shirt", "zh": "衬衫", "es": "Camisa", "fr": "Chemise"},
    "knitwear": {"en": "Knitwear", "zh": "针织", "es": "Punto", "fr": "Maille"},
    "trousers": {"en": "Trousers", "zh": "裤装", "es": "Pantalón", "fr": "Pantalon"},
    "skirts": {"en": "Skirt", "zh": "半裙", "es": "Falda", "fr": "Jupe"},
    "blazers": {"en": "Blazer", "zh": "西装", "es": "Americana", "fr": "Veston"},
    "trenches": {"en": "Trench", "zh": "风衣", "es": "Trench", "fr": "Trench"},
    "accessories": {"en": "Accessory", "zh": "配饰", "es": "Accesorio", "fr": "Accessoire"},
}
LEX_DEFECT = {
    "A": {"en": "No visible flaws.", "zh": "无可见瑕疵。", "es": "Sin defectos visibles.", "fr": "Aucun défaut visible."},
    "B": {"en": "Slight loose threads or press marks, not visible when worn.", "zh": "局部轻微线头或压痕，穿着时不明显。",
          "es": "Hilos sueltos o marcas leves, imperceptibles al vestir.", "fr": "Fils lâches ou marques légères, invisibles une fois porté."},
    "C": {"en": "Visible flaw, marked in the detail image.", "zh": "存在可辨识的瑕疵，已在细节图中标注。",
          "es": "Defecto visible, señalado en la imagen de detalle.", "fr": "Défaut visible, signalé sur la photo de détail."},
}


def now_iso():
    return datetime.now(TZ).isoformat(timespec="seconds")


def load_config(path=None):
    with open(path or os.path.join(PIPELINE_DIR, "config.json"), "r", encoding="utf-8") as f:
        return json.load(f)


def resolve(cfg, key):
    return os.path.normpath(os.path.join(PIPELINE_DIR, cfg["paths"][key]))


def state_path(cfg):
    return os.path.join(PIPELINE_DIR, cfg["assets"].get("stateFile", "styles.json"))


def load_state(cfg):
    p = state_path(cfg)
    if os.path.isfile(p):
        try:
            with open(p, "r", encoding="utf-8") as f:
                d = json.load(f)
            d.setdefault("styles", {})
            return d
        except (ValueError, OSError):
            pass
    return {"styles": {}, "updatedAt": now_iso()}


def save_state(cfg, state):
    state["updatedAt"] = now_iso()
    p = state_path(cfg)
    tmp = p + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(state, f, ensure_ascii=False, indent=2)
    os.replace(tmp, p)
    return state


# ---------------- taxonomy（类型体系） ----------------

def load_taxonomy():
    try:
        with open(TAXONOMY_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def _aliases(tx, group):
    out = {}
    for item in tx.get(group, []):
        for a in [item["key"]] + list(item.get("aliases") or []):
            out[str(a).strip().lower()] = item["key"]
    return out


def match_key(tx, group, name):
    return _aliases(tx, group).get(str(name).strip().lower())


# ---------------- 路径解析 ----------------

def _style_id(path):
    return "ST-" + hashlib.sha1(path.encode("utf-8")).hexdigest()[:10].upper()


def _humanize(slug):
    s = re.sub(r"^[A-Za-z]{2}-\d{3,}[-_ ]*", "", slug)
    s = re.sub(r"[-_]+", " ", s).strip()
    return s.title() if s else ""


def _extract_code(slug, zone):
    m = re.match(r"^([A-Za-z]{2}-\d{3,})", slug)
    if m:
        return m.group(1).upper()
    prefix = "RG" if zone == "regular" else "TW"
    return "{}-H{}".format(prefix, hashlib.sha1(slug.encode()).hexdigest()[:4].upper())


def _natural_key(name):
    return [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", name)]


def pending_color(code):
    return code == "unknown" or bool(re.fullmatch(r"_photo_[1-9][0-9]*", code))


def parse_style_path(parts, tx, defaults):
    """把相对目录段解析成 zone / category / style / color，并给出警告。"""
    warnings = []
    zone_map = {"deadstock": "tail", "collection": "regular"}
    zone = None
    for p in parts:
        if p.lower() in zone_map:
            zone = zone_map[p.lower()]
            break
    if zone is None:
        zone = defaults.get("zone", "regular")

    has_zone = bool(parts) and parts[0].lower() in zone_map
    body = parts[1:] if has_zone else parts
    if has_zone and len(body) >= 3 and pending_color(body[2]):
        return {"zone": zone, "category": match_key(tx, "category", body[0]) or "",
                "styleSlug": body[1], "styleFolder": parts[:3], "color": body[2], "warnings": []}
    # Once a category is known, the next folder is the style and the next is its colour.
    # Further folders may organize photo angles without creating new styles.
    for index in range(len(body) - 3, -1, -1):
        category_key = match_key(tx, "category", body[index])
        if category_key:
            color_name = body[index + 2]
            return {
                "zone": zone, "category": category_key, "styleSlug": body[index + 1],
                "styleFolder": (parts[:1] if has_zone else []) + body[:index + 2],
                "color": match_key(tx, "color", color_name), "colorFolder": color_name,
                "warnings": [],
            }
    color = None
    if body and match_key(tx, "color", body[-1]):
        color = match_key(tx, "color", body[-1])
        style_body = body[:-1]
    else:
        style_body = body

    if not style_body:
        return None
    style_slug = style_body[-1]
    if match_key(tx, "category", style_slug):
        warnings.append("missing_style_folder")

    category = None
    for part in reversed(style_body[:-1]):
        k = match_key(tx, "category", part)
        if k:
            category = k
            break
    if not category:
        category = defaults.get("category", "")
        if not warnings:
            warnings.append("missing_category_folder")

    folder = (parts[:1] if has_zone else []) + style_body

    return {
        "zone": zone,
        "category": category,
        "styleSlug": style_slug,
        "styleFolder": folder,
        "color": color,
        "warnings": warnings,
    }


def image_fingerprint(path):
    digest = hashlib.sha256()
    with open(path, "rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def validate_style(s, cfg):
    """统一校验规则：去掉繁琐的人工复核卡点，有原图或成品图均可直接上架。"""
    missing = []
    if not any(str(title or "").strip() for title in (s.get("title") or {}).values()):
        missing.append("title")
    if s.get("missing"):
        missing.append("source_missing")
    if not s.get("category"):
        missing.append("category")
    if not s.get("colors") or any(not any(int(x.get("stock", 0) or 0) > 0 for x in c.get("sizes") or []) for c in s["colors"]):
        missing.append("sizes")
    if any(pending_color(c["code"]) for c in s.get("colors", [])):
        missing.append("color")
    if "unmapped_color_folder" in s.get("warnings", []):
        missing.append("unmapped_color_folder")
    if any(not c.get("images", {}).get("main") and not c.get("paths") for c in s.get("colors", [])):
        missing.append("images")
    if s.get("zone") == "tail" and s.get("price", 0) <= 0:
        missing.append("price")
    if any(c.get("imageErrors") for c in s.get("colors", [])):
        missing.append("invalid_images")

    s["missingFields"] = missing
    if s.get("status") != "published":
        has_retouched = all(c.get("images", {}).get("main") for c in s.get("colors", []))
        s["status"] = "ready" if not missing else ("retouched" if has_retouched else "draft")
    return missing


def _collect_images(cfg):
    inbox = resolve(cfg, "inbox")
    exts = tuple(cfg["assets"]["extensions"])
    out = []
    if not os.path.isdir(inbox):
        return out
    for dirpath, dirnames, filenames in os.walk(inbox):
        dirnames[:] = sorted([d for d in dirnames if not d.startswith(".")])
        rel = os.path.relpath(dirpath, inbox).replace(os.sep, "/")
        parts = [] if rel == "." else rel.split("/")
        for name in sorted(filenames, key=_natural_key):
            if name.startswith(".") or os.path.splitext(name)[1].lower() not in exts:
                continue
            out.append((parts, name))
    return out


def scan(cfg, state=None, save=True):
    """递归刷新各级文件夹 → 按「款」归集颜色与图片，保留已填信息与状态。"""
    with _LOCK:
        state = state if state is not None else load_state(cfg)
        tx = load_taxonomy()
        defaults = cfg["defaults"]
        existing = state["styles"]
        images = _collect_images(cfg)
        manifest = state.setdefault("manifest", {})
        duplicates, hashes, changed_count, invalid_count = [], {}, 0, 0
        unmapped_color_folders = set()
        unmapped_styles = set()

        grouped = {}
        for parts, name in images:
            rel = "/".join(parts + [name])
            full = os.path.join(resolve(cfg, "inbox"), *rel.split("/"))
            stat = os.stat(full)
            stamp = [stat.st_size, stat.st_mtime_ns]
            entry = manifest.get(rel, {})
            if entry.get("stamp") != stamp:
                from PIL import Image
                error = ""
                try:
                    with Image.open(full) as im:
                        im.verify()
                except Exception:
                    error = "图片损坏或格式不支持"
                entry = {"stamp": stamp, "hash": image_fingerprint(full), "error": error}
                manifest[rel] = entry
                changed_count += 1
            if entry.get("error"):
                invalid_count += 1
            digest = entry["hash"]
            if digest in hashes:
                duplicates.append({"path": rel, "original": hashes[digest]})
            else:
                hashes[digest] = rel
            info = parse_style_path(parts, tx, defaults)
            if info and info.get("colorFolder") and not info["color"]:
                unmapped_color_folders.add("/".join(info["styleFolder"] + [info["colorFolder"]]))
                path = "/".join(info["styleFolder"])
                unmapped_styles.add(state.get("groupOverrides", {}).get(path, path))
                continue
            if not info:
                info = {"zone": "regular", "category": "", "styleSlug": "", "styleFolder": parts[:], "color": None, "warnings": []}
            # 类目下直接放图：每张建立独立草稿，绝不把整个类目误归为一款。
            if not parts or match_key(tx, "category", parts[-1]) or parts[-1].lower() in ("collection", "deadstock"):
                info["category"] = match_key(tx, "category", parts[-1]) if parts else ""
                info["styleSlug"] = os.path.splitext(name)[0]
                info["styleFolder"] = parts + ["@" + name]
                info["warnings"] = ["loose_image"]
            slug = info["styleSlug"]
            key = "/".join(info["styleFolder"])
            key = state.get("groupOverrides", {}).get(key, key)
            g = grouped.setdefault(key, {
                "info": info, "slug": slug, "colors": {}, "warnings": set(info["warnings"])
            })
            g["warnings"].update(info["warnings"])
            color = info["color"]
            if not color:
                stem = os.path.splitext(name)[0]
                color = match_key(tx, "color", stem.split("__")[0]) or "unknown"
            g["colors"].setdefault(color, []).append(rel)

        seen, new_count = set(), 0
        for key, g in grouped.items():
            sid = _style_id(key)
            if sid in state.get("archivedStyles", {}):
                continue
            seen.add(sid)
            info = g["info"]
            old = existing.get(sid, {})
            old_colors = {c.get("sourceCode", c["code"]): c for c in old.get("colors", [])}

            colors = []
            for code in sorted(g["colors"].keys(), key=_natural_key):
                files = g["colors"][code]
                prev = old_colors.get(code, {})
                fingerprints = {f: manifest[f]["hash"] for f in files}
                same = prev.get("fingerprints") == fingerprints
                # 首次升级时保留完整匹配的已有图片，之后按内容指纹检测修改。
                if not prev.get("fingerprints") and prev.get("paths") == files:
                    same = True
                processed = prev.get("images", {}) if same else {}
                colors.append({
                    "code": prev.get("code", code), "sourceCode": code,
                    "files": [os.path.basename(f) for f in files],
                    "paths": files,
                    "fingerprints": fingerprints,
                    "imageErrors": [f for f in files if manifest[f].get("error")],
                    "images": processed,
                    "imageEngine": prev.get("imageEngine", "") if processed else "",
                    "imageRecipe": prev.get("imageRecipe", "") if processed else "",
                    "sizes": prev.get("sizes", []),
                    "status": "edited" if processed else "raw",
                })

            zone = info["zone"]
            title = old.get("title") or {}
            if not any(title.values()) and not re.search(r"--[0-9a-f]{10}$", g["slug"]):
                guess = _humanize(g["slug"]) or LEX_CAT.get(info["category"], {}).get("en", "")
                if zone == "tail" and colors:
                    col = colors[0]["code"].replace("_", " ").title()
                    guess = "{} {}".format(col, guess).strip()
                title = {"en": guess, "zh": "", "es": "", "fr": ""}
            if not title:
                title = dict.fromkeys(("en", "zh", "es", "fr"), "")

            style = {
                "id": sid,
                "code": old.get("code") or _extract_code(g["slug"], zone),
                "slug": g["slug"],
                "zone": zone,
                "category": old.get("category", info["category"]),
                "folder": info["styleFolder"],
                "path": key,
                "colors": colors,
                "title": title,
                "style": old.get("style", defaults.get("style", "minimal")),
                "scene": old.get("scene", defaults.get("scene", "daily")),
                "fabric": old.get("fabric", ""),
                "price": old.get("price", cfg["defaults"].get("price", 0)),
                "grade": old.get("grade", defaults.get("grade", "A")),
                "reason": old.get("reason", defaults.get("reason", "broken_sizes")),
                "warnings": sorted(g["warnings"] | ({"unmapped_color_folder"} if key in unmapped_styles else set())),
                "status": old.get("status", "draft"),
                "publishedAt": old.get("publishedAt", ""),
                "productId": old.get("productId", ""),
                "createdAt": old.get("createdAt", now_iso()),
            }
            for attr in ("listing", "recognition", "reviewed", "audience", "leadTime", "processingError", "manualFields", "materialNote"):
                if attr in old:
                    style[attr] = old[attr]
            source_hash = hashlib.sha256(json.dumps([c["fingerprints"] for c in colors], sort_keys=True).encode()).hexdigest()
            style["sourceHash"] = source_hash
            if old.get("sourceHash") and old["sourceHash"] != source_hash:
                style["reviewed"] = False
                style["status"] = "draft"
                style.pop("processingError", None)
            validate_style(style, cfg)
            if sid not in existing:
                new_count += 1
            existing[sid] = style

        for sid, s in existing.items():
            s["missing"] = sid not in seen

        styles = sorted([s for s in existing.values() if not s.get("missing")], key=lambda s: s["path"])
        stats = {"styles": len(styles), "draft": 0, "retouched": 0, "ready": 0, "published": 0,
                 "images": 0, "imagesRaw": 0}
        for s in styles:
            stats[s["status"]] = stats.get(s["status"], 0) + 1
            stats["images"] += sum(len(c["files"]) for c in s["colors"])
            stats["imagesRaw"] += sum(len(c["files"]) for c in s["colors"] if c["status"] == "raw")

        result = {
            "styles": styles,
            "tree": _tree(styles),
            "stats": stats,
            "newCount": new_count,
            "scannedAt": now_iso(),
            "inbox": resolve(cfg, "inbox").replace("\\", "/"),
            "mediaBase": "/media/",
            "rawBase": "/raw/",
            "taxonomy": {k: v for k, v in tx.items() if not k.startswith("_")},
            "scanReport": {"newStyles": new_count, "changedImages": changed_count, "duplicates": duplicates,
                           "invalidImages": invalid_count, "unmappedColorFolders": sorted(unmapped_color_folders)},
        }
        if save:
            save_state(cfg, state)
        return result


def _tree(styles):
    root = {}
    for s in styles:
        zone = s["folder"][0] if s["folder"] else "unknown"
        cat = s["folder"][1] if len(s["folder"]) > 1 else "unknown"
        z = root.setdefault(zone, {"name": zone, "path": zone, "count": 0,
                                   "byStatus": {}, "children": {}})
        z["count"] += 1
        z["byStatus"][s["status"]] = z["byStatus"].get(s["status"], 0) + 1
        c = z["children"].setdefault(cat, {"name": cat, "path": zone + "/" + cat, "count": 0,
                                           "byStatus": {}, "children": {}})
        c["count"] += 1
        c["byStatus"][s["status"]] = c["byStatus"].get(s["status"], 0) + 1
        c["children"][s["code"]] = {
            "name": s["code"], "path": s["path"], "count": len(s["colors"]),
            "byStatus": {s["status"]: 1}, "children": {}, "styleId": s["id"],
        }

    def to_list(node):
        kids = sorted(node["children"].values(), key=lambda x: x["name"])
        return {"name": node["name"], "path": node["path"], "count": node["count"],
                "byStatus": node["byStatus"],
                "children": [to_list(k) for k in kids],
                "styleId": node.get("styleId", "")}

    return [to_list(v) for v in sorted(root.values(), key=lambda x: x["name"])]


# ---------------- 出图 ----------------

def retouch(cfg, ids=None, use_comfy=None, state=None, save=True):
    """只处理还没有主图的颜色；已出图的颜色原样跳过。"""
    with _LOCK:
        state = state if state is not None else load_state(cfg)
        outbox = resolve(cfg, "outbox")
        os.makedirs(outbox, exist_ok=True)
        targets = [s for s in state["styles"].values()
                   if not s.get("missing") and (not ids or s["id"] in ids)]
        targets.sort(key=lambda s: s["path"])

        if use_comfy is None:
            use_comfy = bool(cfg["comfyui"].get("enabled"))
        client = None
        if use_comfy:
            try:
                from comfyui_client import ComfyUIClient
                client = ComfyUIClient(cfg, PIPELINE_DIR)
                if not client.available():
                    client = None
            except Exception:
                client = None
            if client is None and not cfg["comfyui"].get("autoFallback", True):
                return {"retouched": 0, "styles": 0, "engine": "comfyui",
                        "failed": [{"styleId": s["id"], "color": "", "error":
                                    "无法连接 ComfyUI，请用 startShop.bat 启动本机服务后重试"} for s in targets]}

        recipe = hashlib.sha256(json.dumps(cfg["image"], sort_keys=True).encode())
        if client is not None:
            with open(resolve(cfg, "workflow"), "rb") as workflow:
                recipe.update(workflow.read())
        recipe = recipe.hexdigest()[:10]
        inbox = resolve(cfg, "inbox")
        done, failed, images_done = [], [], 0
        for s in targets:
            touched = False
            for c in s["colors"]:
                if (c.get("images", {}).get("main") and os.path.isfile(os.path.join(outbox, c["images"]["main"]))
                        and (c.get("imageEngine") == "comfyui" or client is None)
                        and c.get("imageRecipe") == recipe):
                    continue
                main_path = os.path.join(inbox, *c["paths"][0].split("/"))
                version = hashlib.sha256(
                    (json.dumps(c.get("fingerprints", {}), sort_keys=True) + recipe).encode()
                ).hexdigest()[:10]
                try:
                    comfy_result = None
                    if client is not None:
                        try:
                            comfy_result = client.run(main_path)
                        except Exception:
                            if not cfg["comfyui"].get("autoFallback", True):
                                raise
                    engine = "comfyui" if comfy_result is not None else "pillow"
                    prefix = "{}_{}_{}_{}".format(s["id"], c["code"], version, engine)
                    res = image_processor.process_one(main_path, outbox, prefix, 1, cfg, comfy_result)
                    details = []
                    for i, rel in enumerate(c["paths"][1:], start=2):
                        p = os.path.join(inbox, *rel.split("/"))
                        r2 = image_processor.process_one(p, outbox, prefix, i, cfg)
                        details.append(r2["main"])
                    c["images"] = {"main": res["main"], "outline": res["outline"] or "", "details": details}
                    c["imageEngine"] = engine
                    c["imageRecipe"] = recipe
                    s["reviewed"] = False
                    if s.get("status") == "published":
                        s["status"] = "draft"
                    c["status"] = "edited"
                    c.pop("error", None)
                    images_done += 1
                    touched = True
                except Exception as e:
                    c["error"] = "图片处理失败，请检查原图后重试"
                    failed.append({"styleId": s["id"], "color": c["code"], "error": str(e)})
            if touched and all(c.get("images", {}).get("main") for c in s["colors"]):
                if s["status"] == "draft":
                    s["status"] = "retouched"
                done.append(s["id"])
            validate_style(s, cfg)

        if save:
            save_state(cfg, state)
        return {"retouched": images_done, "styles": len(done), "failed": failed,
                "engine": "comfyui" if client is not None else "pillow"}


# ---------------- 信息完善 ----------------

def save_details(cfg, style_id, payload, state=None, save=True):
    """保存商品资料，重新校验发布所需字段。"""
    with _LOCK:
        state = state if state is not None else load_state(cfg)
        s = state["styles"].get(style_id)
        if not s or s.get("missing"):
            return None, "style_not_found"

        if payload.get("sourceHash") and payload["sourceHash"] != s.get("sourceHash"):
            return None, "source_changed"
        if s.get("productId") and payload.get("code", s["code"]).strip().upper() != s["productId"]:
            return None, "published_code_is_fixed"

        before = {key: s.get(key) for key in payload}
        title = payload.get("title") or s.get("title", {})
        s["title"] = {l: str(title.get(l, "")).strip() for l in ("en", "zh", "es", "fr")}
        if not s.get("productId") and payload.get("zone") in ("regular", "tail"):
            s["zone"] = payload["zone"]
        for k in ("category", "style", "scene", "fabric"):
            v = payload.get(k)
            if v is not None:
                s[k] = v
        if payload.get("grade") in ("A", "B", "C"):
            s["grade"] = payload["grade"]
        if payload.get("reason"):
            s["reason"] = str(payload["reason"]).strip()[:60]
        tx = load_taxonomy()
        for k in ("category", "style", "scene", "fabric"):
            if s.get(k) and not match_key(tx, k, s[k]):
                return None, "invalid_" + k
        for k in ("audience", "leadTime", "materialNote"):
            if k in payload:
                s[k] = str(payload[k]).strip()[:2000]
        if "listing" in payload:
            listing = payload["listing"]
            if isinstance(listing, dict):
                s["listing"] = {k: {l: str(v.get(l, ""))[:12000] for l in ("en", "zh", "es", "fr")}
                                for k, v in listing.items() if k in ("description", "bullets", "seoTitle", "seoDescription", "keywords") and isinstance(v, dict)}
        if "reviewed" in payload:
            s["reviewed"] = payload["reviewed"] is True
        try:
            s["price"] = max(0, int(float(payload.get("price", s.get("price", 0)) or 0)))
        except (TypeError, ValueError, OverflowError):
            return None, "invalid_price"
        if payload.get("code"):
            code = str(payload["code"]).strip().upper()
            if code != s["code"] and not re.fullmatch(r"[A-Z0-9][A-Z0-9_-]{1,39}", code):
                return None, "invalid_code"
            s["code"] = code

        sizes_in = payload.get("colors")
        if isinstance(sizes_in, list):
            by_code = {c.get("code"): c for c in sizes_in}
            for c in s["colors"]:
                src = by_code.get(c["code"])
                if not src:
                    continue
                new_code = src.get("newCode", c["code"])
                if new_code != c["code"] and match_key(tx, "color", new_code):
                    c["code"] = new_code
                sizes = []
                for item in src.get("sizes") or []:
                    code = str(item.get("code", "")).upper()
                    if not code:
                        continue
                    try:
                        stock = max(0, int(float(item.get("stock", 0) or 0)))
                    except (TypeError, ValueError):
                        stock = 0
                    if stock > 0:
                        sizes.append({"code": code, "stock": stock})
                c["sizes"] = sizes

        if len({c["code"] for c in s["colors"]}) != len(s["colors"]):
            return None, "duplicate_color"
        editable = set(payload) - {"reviewed", "colors", "sourceHash"}
        changed = {key for key in editable if before[key] != s.get(key)}
        if "listing" in changed and not any(s.get("listing", {}).get("description", {}).values()) and not before["listing"]:
            changed.remove("listing")
        s["manualFields"] = sorted(set(s.get("manualFields", [])) | changed)
        if s.get("status") != "published":
            s["status"] = "draft"
        missing = validate_style(s, cfg)
        if save:
            save_state(cfg, state)
        return s, missing


# ---------------- 发布 ----------------

def _product_from_style(cfg, s, state_tax=None):
    is_tail = s["zone"] == "tail"
    colors = []
    for c in s["colors"]:
        colors.append({
            "code": c["code"],
            "sizes": [{"code": x["code"], "stock": int(x["stock"])} for x in c.get("sizes", [])],
            "images": c.get("images", {}),
        })
    total = sum(x["stock"] for c in colors for x in c["sizes"])
    p = {
        "id": s["code"],
        "zone": s["zone"],
        "slug": s["slug"],
        "title": s["title"],
        "category": s["category"],
        "style": s["style"],
        "scene": s["scene"],
        "fabric": s["fabric"],
        "colors": colors,
        "sizes": sorted({x["code"] for c in colors for x in c["sizes"]}),
        "sizeCode": (sorted({x["code"] for c in colors for x in c["sizes"]})[0]
                     if len({x["code"] for c in colors for x in c["sizes"]}) == 1 else "MULTI"),
        "totalStock": total,
        "price": int(s.get("price", 0)),
        "status": "on_sale",
        "addedAt": now_iso(),
        "tags": ["new_arrival"] if is_tail else ["core"],
        "assetId": s["id"],
        "measurements": {},
        "listing": s.get("listing", {}), "audience": s.get("audience", ""),
        "leadTime": s.get("leadTime", ""), "materialNote": s.get("materialNote", ""),
    }
    if is_tail:
        p["originalRetail"] = 0
        p["reason"] = s.get("reason", "broken_sizes")
        p["grade"] = s.get("grade", "A")
        p["defectNote"] = LEX_DEFECT.get(p["grade"], LEX_DEFECT["A"])
    return p


def ensure_color_images(cfg, s):
    """若颜色尚无白底成品图，直接把原图规范化输出到 outbox，不阻塞直接上架。"""
    outbox = resolve(cfg, "outbox")
    inbox = resolve(cfg, "inbox")
    os.makedirs(outbox, exist_ok=True)
    changed = False
    for c in s.get("colors", []):
        if c.get("images", {}).get("main") and os.path.isfile(os.path.join(outbox, c["images"]["main"])):
            continue
        if not c.get("paths"):
            continue
        main_path = os.path.join(inbox, *c["paths"][0].split("/"))
        if not os.path.isfile(main_path):
            continue
        version = hashlib.sha256(json.dumps(c.get("fingerprints", {}), sort_keys=True).encode()).hexdigest()[:8]
        prefix = "{}_{}_{}_raw".format(s["id"], c["code"], version)
        res = image_processor.process_one(main_path, outbox, prefix, 1, cfg, None)
        details = []
        for i, rel in enumerate(c["paths"][1:], start=2):
            p2 = os.path.join(inbox, *rel.split("/"))
            if os.path.isfile(p2):
                r2 = image_processor.process_one(p2, outbox, prefix, i, cfg, None)
                details.append(r2["main"])
        c["images"] = {"main": res["main"], "outline": res["outline"] or "", "details": details}
        c["imageEngine"] = "pillow"
        c["status"] = "edited"
        changed = True
    return changed


def build_products(cfg, ids, state=None):
    with _LOCK:
        state = state if state is not None else load_state(cfg)
        out = []
        dirty = False
        for sid in ids:
            s = state["styles"].get(sid)
            if not s or s.get("missing"):
                continue
            if validate_style(s, cfg):
                continue
            if ensure_color_images(cfg, s):
                dirty = True
            out.append(_product_from_style(cfg, s))
        if dirty:
            save_state(cfg, state)
        return out


def mark_published(cfg, ids, products, state=None, save=True):
    with _LOCK:
        state = state if state is not None else load_state(cfg)
        by_id = {p.get("assetId"): p for p in products}
        for sid in ids:
            s = state["styles"].get(sid)
            if not s:
                continue
            s["status"] = "published"
            s["publishedAt"] = now_iso()
            p = by_id.get(sid)
            if p:
                s["productId"] = p["id"]
        if save:
            save_state(cfg, state)
        return state


def reset_styles(cfg, state=None, save=True):
    """回复出厂：图片状态与商品信息全部清空，重新演示四步。"""
    with _LOCK:
        state = state if state is not None else load_state(cfg)
        for s in state["styles"].values():
            s["status"] = "draft"
            s["publishedAt"] = ""
            s["productId"] = ""
            s["missingFields"] = []
            for c in s["colors"]:
                c["images"] = {}
                c["status"] = "raw"
                c["sizes"] = []
        if save:
            save_state(cfg, state)
        return state


# ---------------- CLI ----------------

def cli():
    import argparse
    ap = argparse.ArgumentParser(description="款·颜色·图片 三层上款流水线")
    ap.add_argument("--scan", action="store_true")
    ap.add_argument("--retouch", action="store_true")
    ap.add_argument("--publish", action="store_true")
    ap.add_argument("--comfyui", action="store_true")
    ap.add_argument("--ids", default="")
    args = ap.parse_args()
    cfg = load_config()
    ids = [x.strip() for x in args.ids.split(",") if x.strip()] or None

    if not (args.scan or args.retouch or args.publish):
        args.scan = True
    if args.scan:
        r = scan(cfg)
        print("[SCAN] {} styles | {} images ({} raw)".format(
            r["stats"]["styles"], r["stats"]["images"], r["stats"]["imagesRaw"]))
        for s in r["styles"]:
            print("  {} {:<28} {} colors | {}{}".format(
                s["code"], s["path"], len(s["colors"]), s["status"],
                " | " + ",".join(s["warnings"]) if s["warnings"] else ""))
    if args.retouch:
        r = retouch(cfg, ids=ids, use_comfy=True if args.comfyui else None)
        print("[RETOUCH] {} images / {} styles ({})".format(r["retouched"], r["styles"], r["engine"]))
        for f in r["failed"]:
            print("  [FAIL] {} {} : {}".format(f["styleId"], f["color"], f["error"]))
    if args.publish:
        state = load_state(cfg)
        targets = ids or [s["id"] for s in state["styles"].values() if s["status"] == "ready"]
        products = build_products(cfg, targets, state)
        print("[PUBLISH] {} styles ready".format(len(products)))
        if products:
            from admin_api import admin_post
            r = admin_post(cfg["publish"]["localApi"], {"products": products})
            print("  HTTP {} {}".format(r.status_code, r.text[:300]))


if __name__ == "__main__":
    cli()
