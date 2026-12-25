# -*- coding: utf-8 -*-
"""把店铺导出成可部署到静态托管（Cloudflare Pages / GitHub Pages）的纯静态站。

特点：
- 每款商品一个真实路径：/p/<SKU>/（英文）、/zh/p/<SKU>/（中文），带独立 title/description/OG/JSON-LD；
- 列表页 /collection/、/deadstock/ 同样生成静态 HTML，方便爬虫顺着链接抓完；
- 生成 sitemap.xml（含 hreflang 双语）、robots.txt、.nojekyll、_headers；
- 顺便把商品写成 site/js/data.js，让原来的单页应用在纯静态环境下也能浏览、加询盘清单。

只依赖标准库，便于在 CI 里直接跑：
    python tools/build_static.py --base-url https://your-domain.com
"""

import argparse
import html
import json
import os
import re
import shutil
import sqlite3
import sys
from datetime import date, datetime
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
SITE_DIR = BASE_DIR / "site"
PRODUCTS_DIR = BASE_DIR / "products"
DB_PATH = BASE_DIR / "server" / "offcut.sqlite3"
SEED_PATH = BASE_DIR / "server" / "products.seed.json"
CONFIG_PATH = BASE_DIR / "server" / "config.json"
TAXONOMY_PATH = BASE_DIR / "server" / "taxonomy.json"

LANGS = ("en", "zh")
HTML_LANG = {"en": "en", "zh": "zh-CN"}
OTHER = {"en": "zh", "zh": "en"}

UI = {
    "en": {
        "collection": "Collection",
        "deadstock": "Deadstock",
        "enquiry": "Enquiry list",
        "home": "Home",
        "all_styles": "All styles",
        "wholesale": "Wholesale",
        "one_off": "One-off stock",
        "sku": "Style no.",
        "category": "Category",
        "style": "Style",
        "scene": "Occasion",
        "fabric": "Fabric",
        "colours": "Colours",
        "sizes": "Sizes & stock",
        "total": "Total stock",
        "stock": "Stock",
        "desc": "Description",
        "enquire": "Add to enquiry list",
        "back": "Back to collection",
        "more": "More styles",
        "moq": "Minimum order",
        "moqFlexible": "Flexible minimums — mixed batches welcome",
        "pieces": "pieces",
        "exw": "All prices are EXW factory price.",
        "empty": "No styles published yet.",
        "switch": "中文",
        "price": "Price",
        "lead": "Men's clothing wholesale for boutiques and multi-brand stores — small-batch mixed wholesale.",
        "forStores": "Small-batch wholesale clothing for boutiques, multi-brand stores and retail shops — mixed batches welcome, low minimums.",
        "related": "More in this category",
        "browseCats": "Browse by category",
        "about": "About OFFCUT",
        "shipping": "Shipping & Returns",
    },
    "zh": {
        "collection": "批发款",
        "deadstock": "尾货",
        "enquiry": "询盘清单",
        "home": "首页",
        "all_styles": "全部款式",
        "wholesale": "批发款",
        "one_off": "尾货单件",
        "sku": "款号",
        "category": "类目",
        "style": "风格",
        "scene": "场景",
        "fabric": "面料",
        "colours": "颜色",
        "sizes": "尺码与库存",
        "total": "总库存",
        "stock": "库存",
        "desc": "商品描述",
        "enquire": "加入询盘清单",
        "back": "返回列表",
        "more": "更多款式",
        "moq": "起订量",
        "moqFlexible": "门槛灵活，支持多款混批",
        "pieces": "件",
        "exw": "所有价格均为 EXW 出厂价。",
        "empty": "暂无已上架款式。",
        "switch": "EN",
        "price": "价格",
        "lead": "面向买手店与多品牌集合店的男装批发，支持散批混批。",
        "forStores": "适合买手店、集合店与零售店的小批量批发，支持混批散批、混款混色混码。",
        "related": "同类款",
        "browseCats": "按品类浏览",
        "about": "关于 OFFCUT",
        "shipping": "发货与售后",
    },
}

PAGE_CSS = """
*,*::before,*::after{box-sizing:border-box}
body{margin:0;background:#fbfaf8;color:#222238;font-family:"DM Sans","PingFang SC","Microsoft YaHei",-apple-system,sans-serif;font-size:15px;line-height:1.7}
a{color:inherit;text-decoration:none}
img{display:block;max-width:100%}
.wrap{max-width:1240px;margin:0 auto;padding:0 28px}
header.site{position:sticky;top:0;z-index:10;background:rgba(251,250,248,.94);backdrop-filter:blur(12px);border-bottom:1px solid #e2dfeb}
header.site .wrap{display:flex;align-items:center;gap:28px;height:64px}
.brand{font-family:"Instrument Serif","Times New Roman",Georgia,serif;font-size:24px;letter-spacing:.02em;color:#222238}
.brand span{font-size:10px;vertical-align:super;color:#656479}
nav.main{display:flex;gap:22px;font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#504f67}
nav.main a:hover{color:#5542a9}
.head-right{margin-left:auto;display:flex;align-items:center;gap:16px;font-size:12px;letter-spacing:.1em;text-transform:uppercase;color:#504f67}
.head-right a:hover{color:#5542a9}
.crumbs{font-size:12px;color:#656479;padding:22px 0 0}
.crumbs a:hover{color:#5542a9}
h1{font-family:"Instrument Serif","Times New Roman",Georgia,serif;font-weight:400;font-size:clamp(26px,3.4vw,40px);line-height:1.18;margin:8px 0 6px}
.meta-line{display:flex;flex-wrap:wrap;gap:10px;align-items:center;font-size:12px;letter-spacing:.08em;color:#656479;text-transform:uppercase}
.tag{border:1px solid #ccc8da;border-radius:999px;padding:2px 10px;color:#504f67}
.tag.tail{border-color:#9e3f36;color:#9e3f36}
.gallery{display:grid;grid-template-columns:1fr;gap:12px}
.gallery .lead-img{background:#f1f1f7;border-radius:4px;overflow:hidden;aspect-ratio:3/4}
.gallery .lead-img img{width:100%;height:100%;object-fit:cover}
.thumbs{display:grid;grid-template-columns:repeat(auto-fill,minmax(84px,1fr));gap:10px}
.thumbs img{aspect-ratio:1;object-fit:cover;background:#f1f1f7;border-radius:3px}
.grid{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,.85fr);gap:56px;padding:26px 0 60px;align-items:start}
.desc p{margin:0 0 14px}
.specs{width:100%;border-collapse:collapse;margin:18px 0 0;font-size:13.5px}
.specs th{text-align:left;font-weight:500;color:#656479;width:112px;padding:9px 0;vertical-align:top;border-top:1px solid #e2dfeb;font-size:12px;letter-spacing:.08em;text-transform:uppercase}
.specs td{padding:9px 0;vertical-align:top;border-top:1px solid #e2dfeb}
.size-table{width:100%;border-collapse:collapse;margin-top:10px;font-size:13px}
.size-table th,.size-table td{border-bottom:1px solid #e2dfeb;padding:7px 0;text-align:left}
.size-table th{font-weight:500;color:#656479;font-size:12px;letter-spacing:.06em;text-transform:uppercase}
.size-table td.num{text-align:right;font-variant-numeric:tabular-nums}
.cta{display:inline-flex;align-items:center;gap:8px;background:#5542a9;color:#fff;border-radius:3px;padding:13px 26px;font-size:12px;letter-spacing:.12em;text-transform:uppercase}
.cta:hover{background:#40318a}
.note{font-size:12.5px;color:#656479;margin-top:14px}
.price{font-size:22px;color:#9e3f36;font-variant-numeric:tabular-nums}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:26px;padding:22px 0 64px}
.card{display:block}
.card .ph{aspect-ratio:3/4;background:#f1f1f7;border-radius:3px;overflow:hidden}
.card .ph img{width:100%;height:100%;object-fit:cover;transition:transform .5s}
.card:hover .ph img{transform:scale(1.03)}
.card h2{font-family:"DM Sans","PingFang SC",sans-serif;font-size:14px;font-weight:500;margin:11px 0 2px;letter-spacing:.01em}
.card .sub{font-size:11.5px;color:#656479;letter-spacing:.08em;text-transform:uppercase}
.card .p{font-size:13px;color:#9e3f36;margin-top:3px}
footer.site{border-top:1px solid #e2dfeb;padding:34px 0 44px;font-size:12px;color:#656479}
footer.site .wrap{display:flex;flex-wrap:wrap;gap:16px;justify-content:space-between}
#visitCount{font-variant-numeric:tabular-nums}
.empty{padding:70px 0;color:#656479}
@media(max-width:860px){.grid{grid-template-columns:1fr;gap:28px}h1{font-size:27px}.wrap{padding:0 18px}}
"""


# ---------------------------------------------------------------- 数据读取

def load_json(path):
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def load_taxonomy():
    try:
        raw = load_json(TAXONOMY_PATH)
    except FileNotFoundError:
        return {}
    return {k: v for k, v in raw.items() if not k.startswith("_") and isinstance(v, list)}


I18N_LABELS = {}


def load_i18n_labels():
    """从 site/js/i18n.js 里取出分类/颜色等枚举的官方译名，避免静态页显示原始 key。"""
    try:
        text = (SITE_DIR / "js" / "i18n.js").read_text(encoding="utf-8")
    except OSError:
        return {}
    out = {}
    sections = [(m.start(), m.group(1)) for m in re.finditer(r"\n\s{4}(en|zh|es|fr):\s*\{", text)]
    for idx, (pos, lang) in enumerate(sections):
        end = sections[idx + 1][0] if idx + 1 < len(sections) else len(text)
        block = text[pos:end]
        entry = {}
        for gm in re.finditer(r"\n\s{8}(category|style|scene|fabric|color):\s*\{", block):
            start = gm.end()
            stop = block.find("}", start)
            if stop < 0:
                continue
            pairs = dict(re.findall(r"([A-Za-z_][A-Za-z0-9_]*):\s*'([^']*)'", block[start:stop]))
            entry.setdefault(gm.group(1), pairs)
        if entry:
            out[lang] = entry
    return out


def label(taxonomy, group, key, lang):
    if not key:
        return ""
    for item in taxonomy.get(group) or []:
        if item.get("key") == key:
            labels = item.get("labels") or {}
            text = labels.get(lang) or labels.get("en")
            if text:
                return text
            break
    text = (I18N_LABELS.get(lang, {}).get(group) or {}).get(key)
    if text:
        return text
    text = (I18N_LABELS.get("en", {}).get(group) or {}).get(key)
    if text:
        return text
    return key.replace("_", " ").strip().title()


def stock_of(product):
    return sum(int(s.get("stock") or 0) for c in product.get("colors") or [] for s in c.get("sizes") or [])


CATALOG_PATH = BASE_DIR / "data" / "catalog.json"


def read_products(source):
    """返回已上架且有库存的商品（与 server 的 visible() 判定一致）。

    优先级：本地数据库 → 仓库内的 data/catalog.json → 空种子。
    CI（Cloudflare Pages）拿不到本地数据库，读的就是提交进仓库的公开快照。
    """
    raw = []
    if source == "seed":
        raw = (load_json(SEED_PATH).get("products") or []) if SEED_PATH.exists() else []
    elif source == "catalog" or not DB_PATH.exists():
        raw = (load_json(CATALOG_PATH).get("products") or []) if CATALOG_PATH.exists() else []
        if not raw and SEED_PATH.exists():
            raw = load_json(SEED_PATH).get("products") or []
    else:
        conn = sqlite3.connect(DB_PATH)
        try:
            for (data,) in conn.execute("select data from products"):
                try:
                    raw.append(json.loads(data))
                except ValueError:
                    continue
        finally:
            conn.close()
    out = [p for p in raw if p.get("status") == "on_sale" and stock_of(p) > 0]
    out.sort(key=lambda p: (p.get("zone") != "regular", p.get("addedAt") or ""), reverse=False)
    return out


# ---------------------------------------------------------------- 工具函数

def esc(value):
    return html.escape(str(value or ""), quote=True)


def strip_tags(text):
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", str(text or ""))).strip()


def clip(text, limit):
    text = strip_tags(text)
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


def desc_of(product, lang):
    block = (product.get("listing") or {}).get("description") or {}
    if isinstance(block, str):
        return block
    return block.get(lang) or block.get("en") or block.get("zh") or ""


def title_of(product, lang):
    t = product.get("title") or {}
    if isinstance(t, str):
        return t
    return t.get(lang) or t.get("en") or t.get("zh") or product.get("id", "")


def image_url(base, path):
    path = str(path or "").lstrip("/")
    if not path:
        return ""
    return base + "/" + "/".join(_quote(seg) for seg in path.split("/"))


def _quote(seg):
    from urllib.parse import quote
    return quote(seg, safe="")


def product_images(product):
    """按颜色顺序列出全部图片，主图优先。"""
    out = []
    for color in product.get("colors") or []:
        images = color.get("images") or {}
        files = []
        if images.get("main"):
            files.append(images["main"])
        for f in images.get("details") or []:
            if f:
                files.append(f)
        if not files and images.get("outline"):
            files.append(images["outline"])
        for f in files:
            out.append({"file": f, "color": color.get("code") or ""})
    if not out and product.get("coverImage"):
        out.append({"file": product["coverImage"], "color": ""})
    return out


def money(currency_symbol, value):
    try:
        num = float(value)
    except (TypeError, ValueError):
        return ""
    if num <= 0:
        return ""
    return "{}{:,.0f}".format(currency_symbol, num)


# ---------------------------------------------------------------- 页面骨架

def head_block(cfg, lang, title, description, canonical, alternates, image_urls, extra_jsonld):
    site = cfg["site"]
    site_name = site.get("name") or "OFFCUT"
    alts = "\n".join(
        '<link rel="alternate" hreflang="{0}" href="{1}">'.format(
            "zh-CN" if code == "zh" else "en", url) for code, url in alternates.items()
    )
    og_image = "\n".join('<meta property="og:image" content="{0}">'.format(u) for u in image_urls[:3])
    jsonld = "\n".join(
        '<script type="application/ld+json">{0}</script>'.format(
            json.dumps(block, ensure_ascii=False).replace("</", "<\\/"))
        for block in extra_jsonld if block
    )
    return """<!DOCTYPE html>
<html lang="{html_lang}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<meta name="description" content="{description}">
<link rel="canonical" href="{canonical}">
{alts}
<meta property="og:type" content="website">
<meta property="og:site_name" content="{site_name}">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{description}">
<meta property="og:url" content="{canonical}">
{og_image}
<meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="/css/style.css">
<style>{css}</style>
{jsonld}
</head>""".format(
        html_lang=HTML_LANG[lang], title=esc(title), description=esc(description),
        canonical=esc(canonical), alts=alts, site_name=esc(site_name), og_image=og_image,
        css=PAGE_CSS, jsonld=jsonld,
    )


def header_block(lang, switch_href):
    t = UI[lang]
    return """<header class="site"><div class="wrap">
<a class="brand" href="{home}">OFFCUT<span>®</span></a>
<nav class="main">
<a href="{collection}">{c}</a>
<a href="{deadstock}">{d}</a>
</nav>
<div class="head-right">
<a href="{switch}">{sw}</a>
<a href="/#/enquiry">{eq}</a>
</div>
</div></header>""".format(
        home="/zh/" if lang == "zh" else "/",
        collection="/zh/collection/" if lang == "zh" else "/collection/",
        deadstock="/zh/deadstock/" if lang == "zh" else "/deadstock/",
        switch=switch_href, sw=t["switch"], eq=t["enquiry"],
        c=t["collection"], d=t["deadstock"],
    )


def footer_block(cfg, lang):
    site = cfg["site"]
    name = site.get("name") or "OFFCUT"
    t = UI[lang]
    year = date.today().year
    visits_label = "访问量" if lang == "zh" else "Visits"
    return """<footer class="site"><div class="wrap">
<span>© {year} {name} · {lead}</span>
<span id="visitCounter" hidden>{visits_label} <b id="visitCount"></b></span>
<span><a href="{collection}">{c}</a> · <a href="{wholesale}">{w}</a> · <a href="{deadstock}">{d}</a> · <a href="{about}">{ab}</a> · <a href="{shipping}">{sh}</a> · <a href="/#/enquiry">{eq}</a></span>
</div></footer>
<script src="/js/visit-counter.js?v=20261225a"></script>""".format(
        visits_label=visits_label,
        year=year, name=esc(name), lead=esc(t["lead"]),
        collection="/zh/collection/" if lang == "zh" else "/collection/",
        wholesale=wholesale_path(lang), w=WHOLESALE_PAGE[lang]["h1"],
        deadstock="/zh/deadstock/" if lang == "zh" else "/deadstock/",
        eq=t["enquiry"], c=t["collection"], d=t["deadstock"],
        about="/zh/about/" if lang == "zh" else "/about/", ab=t["about"],
        shipping="/zh/shipping-returns/" if lang == "zh" else "/shipping-returns/", sh=t["shipping"],
    )



# ---------------------------------------------------------------- 信任页（About / 政策）

# 站上公开联系方式（与 /api/contact 当前值一致；后台改了联系方式时同步改这里）
CONTACT_EMAIL = "offcutwholesale@gmail.com"
CONTACT_WHATSAPP = "+86 19857119953"
CONTACT_WHATSAPP_URL = "https://wa.me/8619857119953"


def organization_jsonld(cfg, base):
    """Organization 结构化数据：让搜索引擎/AI 准确识别 OFFCUT 是谁、在哪、怎么联系。"""
    return {
        "@context": "https://schema.org",
        "@type": "Organization",
        "name": site_brand(cfg),
        "url": base + "/",
        "logo": base + "/img/editorial-rail.webp",
        "description": ("OFFCUT (offcutwholesale.com) is a men's clothing wholesale supplier "
                        "based in Shenzhen, Guangdong, China, selling brushed washed tees, "
                        "old-money knitwear, leather jackets, hoodies, jackets and cargo pants "
                        "in flexible mixed batches to boutiques and retail shops. "
                        "Small-batch wholesale clothing with factory-direct menswear sourcing "
                        "and low minimums."),
        "email": CONTACT_EMAIL,
        "telephone": CONTACT_WHATSAPP,
        "address": {
            "@type": "PostalAddress",
            "addressLocality": "Shenzhen",
            "addressRegion": "Guangdong",
            "addressCountry": "CN",
        },
        "contactPoint": {
            "@type": "ContactPoint",
            "contactType": "sales",
            "email": CONTACT_EMAIL,
            "telephone": CONTACT_WHATSAPP,
            "url": CONTACT_WHATSAPP_URL,
            "availableLanguage": ["en", "zh-CN"],
        },
    }


ABOUT_PAGE = {
    "slug": "about",
    "en": {
        "title": "About OFFCUT — Men's Clothing Wholesale Supplier in Shenzhen, China",
        "h1": "About OFFCUT",
        "meta": "OFFCUT (offcutwholesale.com) is a menswear wholesale supplier based in Shenzhen, Guangdong, China. Small-batch mixed wholesale: brushed washed tees, old-money knitwear, leather jackets, hoodies and cargo pants.",
        "intro": "OFFCUT is a men's clothing wholesale supplier based in Shenzhen, Guangdong, China. We supply boutiques, multi-brand stores and retail shops with young men's clothing in flexible mixed batches — mix styles, colours and sizes in one order, test a style in a small batch first, and restock the ones that sell instead of committing to deep stock in a single style.",
        "sections": [
            ("What we sell", "Our range is built around two directions. The first is brushed, washed textured fabric: acid-wash and snow-wash tees, heavyweight brushed hoodies and washed long-sleeve tops. The second is old-money quiet luxury: henley and small-V knitwear, textured knits and suede-look lapel jackets in muted tones. Around those two directions we also carry leather jackets, everyday jackets and cargo pants. New styles are added regularly; the public collection shows a selection, and registered buyers can see the full catalogue."),
            ("How ordering works", "Browse the collection on this site and add the styles you like to an enquiry list. Send the enquiry with the colours and sizes you want — mixed batches across styles are welcome. We reply with a quote for your selection, including size runs, lead time and shipping. Once you accept the quote and confirm the order, payment is made by bank transfer; we then prepare the goods, run a quality check before dispatch, ship, and keep you updated on the order status in your account, by email and on WhatsApp."),
            ("Where we are", "OFFCUT is based in Shenzhen, Guangdong, China, close to the garment supply chain we source from. Our factory-direct menswear sourcing means we work directly with source factories and check fabric weight, composition evidence and workmanship before a style is listed — and update styles quickly when the market moves."),
            ("Contact us", "Email: {email}. WhatsApp: {whatsapp} ({wa_url}). Send us the style numbers you are interested in and we will quote them. If you are looking for a style that is not listed, send us a photo through the style-request page or on WhatsApp and we will try to source it."),
            ("A note on our name", "OFFCUT (offcutwholesale.com) is a men's clothing wholesale supplier based in Shenzhen, China, unrelated to similarly named shoe retailers or other businesses using a similar name. If you are checking reviews for this website, please make sure they refer to offcutwholesale.com and men's clothing wholesale — reviews of shoe shops or other same-named businesses are not about us."),
        ],
        "cta": "Browse the collection and send an enquiry",
    },
    "zh": {
        "title": "关于 OFFCUT — 深圳男装批发供应商",
        "h1": "关于 OFFCUT",
        "meta": "OFFCUT（offcutwholesale.com）是位于中国广东深圳的男装批发供应商，主营散批男装一手货源：磨毛水洗T恤、老钱风针织、皮衣、卫衣与工装裤，支持混款混色混码。",
        "intro": "OFFCUT 是位于中国广东深圳的男装批发供应商，做散批男装一手货源，面向买手店、集合店与零售店供应年轻男装批发款，支持灵活混批散批——一次订单里混款、混色、混码搭配，先小批量试款，卖得好再补货，不用整手拿货、不用单款压大货。",
        "sections": [
            ("我们卖什么", "主营两大风格。一是磨毛水洗肌理面料：水洗做旧T恤、炒雪花T恤、重磅磨毛卫衣与水洗长袖。二是老钱风低调质感：亨利领与小V领针织、肌理针织、麂皮绒翻领夹克，色调以低饱和为主。围绕这两大方向另有皮衣、日常夹克与工装裤。新款持续上新，公开区展示精选款，注册买家可看全部目录。"),
            ("订货流程", "在本站浏览选款，把看中的款式加入询盘清单，写明想要的颜色和尺码发询盘，支持跨款混批。我们按你的选款回复报价，含码段、交期与运费。你确认报价与订单后以银行转账付款，我们备货、发货前质检、发货，并在账号内、邮件与 WhatsApp 同步订单状态。"),
            ("我们在哪里", "OFFCUT 位于中国广东深圳，紧邻服装供应链。我们对接源头厂家拿一手货源，上架前逐款核查面料克重、成分证据与做工，离货源近，款式更新也快。"),
            ("联系我们", "邮箱：{email}。WhatsApp：{whatsapp}（{wa_url}）。把感兴趣的款号发给我们即可获取报价。站内没有的款，可以通过找款咨询页或 WhatsApp 发图给我们，我们帮你找。"),
            ("关于我们的名字", "OFFCUT（offcutwholesale.com）是位于中国深圳的男装批发供应商，与同名的鞋类零售品牌及其他同名商家无关。如果你在核查本站评价，请确认评价指向的是 offcutwholesale.com 与男装批发——鞋店或其他同名商家的评价与我们无关。"),
        ],
        "cta": "看款并发询盘",
    },
}


POLICY_PAGE = {
    "slug": "shipping-returns",
    "en": {
        "title": "Shipping & Returns — OFFCUT Men's Clothing Wholesale",
        "h1": "Shipping & Returns",
        "meta": "OFFCUT shipping and after-sales policy for wholesale orders: quality check before dispatch, lead time and shipping cost confirmed in your quote, and how we handle quality issues on arrival.",
        "intro": "This page explains how shipping and after-sales work for OFFCUT wholesale orders. The binding terms for your order are always the ones confirmed in your written quote and order confirmation.",
        "sections": [
            ("Quality check before dispatch", "Every order is checked before dispatch: style numbers, colours, sizes and quantities against your confirmed order, plus a visual check for obvious defects. If a style or colour becomes unavailable before dispatch, we contact you first and agree a replacement, a partial shipment or a refund for the affected items — we do not silently substitute styles."),
            ("Lead time", "Lead time depends on the styles and quantities in your order and is stated in your quote before you pay. The lead-time clock starts once payment is confirmed. If anything threatens the agreed date, we tell you as soon as we know and agree next steps with you."),
            ("Shipping cost and method", "Shipping is quoted per order. Your quote lists the goods total and the shipping option and cost separately, so you can see the full amount before confirming. The shipping method is agreed with you before dispatch, and we share the tracking number once the goods are on their way."),
            ("If something arrives wrong", "Please check your goods when they arrive. If you find a quality problem — wrong style, wrong colour or size, or a manufacturing defect — photograph the affected pieces and contact us by email ({email}) or WhatsApp ({whatsapp}) with your order number. We will review the photos with you and agree a remedy case by case, such as reshipping the affected pieces, a refund for the affected items, or a price allowance on a future order."),
            ("Returns", "Wholesale orders are prepared to your confirmed selection, so returns for non-quality reasons (for example slow sales or a change of mind) are generally not accepted. This does not affect the quality-issue process above: if the goods are not as confirmed, contact us and we will sort it out with you."),
            ("Samples", "If you want to check fabric, fit and workmanship before a larger order, mention sampling in your enquiry and we will quote sample pieces. Sample terms are confirmed in the quote like any other order."),
        ],
        "cta": "Questions? Send an enquiry",
    },
    "zh": {
        "title": "发货与售后 — OFFCUT 男装批发",
        "h1": "发货与售后",
        "meta": "OFFCUT 批发订单发货与售后政策：发货前质检，交期与运费在报价中确认，到货质量问题如何处理。",
        "intro": "本页说明 OFFCUT 批发订单的发货与售后方式。你的订单以书面报价和订单确认中约定的条款为准。",
        "sections": [
            ("发货前质检", "每笔订单发货前都会核对：款号、颜色、尺码、数量与确认单一致，并做外观瑕疵检查。如某款或某色在发货前断货，我们会先联系你，协商换款、分批发货或退该部分货款，不会悄悄换款发货。"),
            ("交期", "交期按订单的款式与数量而定，在付款前的报价中写明，付款确认后开始计算。如有任何影响约定日期的情况，我们会第一时间告知并与你协商下一步。"),
            ("运费与物流方式", "运费逐单报价：报价中货款与运费分开列明，确认前你能看到总金额。物流方式在发货前与你确认，发货后提供物流单号。"),
            ("到货发现问题怎么办", "到货后请及时验货。如发现质量问题——发错款、错色错码或做工瑕疵——请拍下问题件照片，带订单号通过邮箱（{email}）或 WhatsApp（{whatsapp}）联系我们。我们会与你一起核对照片，个案协商处理方式，如补发问题件、退问题件货款或在后续订单中折让。"),
            ("退货说明", "批发订单按你的确认选款备货，非质量问题（如卖得慢、改变主意）一般不支持退货。这不影响上面的质量问题处理：货不对版时联系我们，我们会与你协商解决。"),
            ("拿样", "想在大货前先验面料、版型与做工，询盘时注明拿样即可，我们会报样品价，条款同样在报价中确认。"),
        ],
        "cta": "有问题？发询盘问我们",
    },
}


def trust_path(page, lang):
    slug = page["slug"]
    return "/zh/{0}/".format(slug) if lang == "zh" else "/{0}/".format(slug)


def build_trust_page(cfg, lang, base, page, schema_type):
    info = page[lang]
    path = trust_path(page, lang)
    canonical = base + path
    alternates = {"en": base + trust_path(page, "en"), "zh": base + trust_path(page, "zh")}
    fmt = {"email": CONTACT_EMAIL, "whatsapp": CONTACT_WHATSAPP, "wa_url": CONTACT_WHATSAPP_URL}
    sections_html = "".join(
        '<h2>{0}</h2><p class="note" style="max-width:720px">{1}</p>'.format(
            esc(h), esc(t.format(**fmt)))
        for h, t in info["sections"])
    jsonld = [{
        "@context": "https://schema.org",
        "@type": schema_type,
        "name": info["h1"],
        "url": canonical,
        "description": clip(info["meta"], 300),
        "inLanguage": lang,
        "isPartOf": {"@type": "WebSite", "name": site_brand(cfg), "url": base + "/"},
        "about": organization_jsonld(cfg, base),
    }, {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": UI[lang]["home"],
             "item": base + ("/zh/" if lang == "zh" else "/")},
            {"@type": "ListItem", "position": 2, "name": info["h1"], "item": canonical},
        ],
    }]
    body = """<div class="wrap">
<div class="crumbs"><a href="{home}">{home_label}</a> / <span>{h1}</span></div>
<h1>{h1}</h1>
<p class="note" style="max-width:720px">{intro}</p>
{sections}
<p style="margin-top:10px"><a class="cta" href="/#/enquiry">{cta} →</a></p>
</div>""".format(
        home="/zh/" if lang == "zh" else "/", home_label=esc(UI[lang]["home"]),
        h1=esc(info["h1"]), intro=esc(info["intro"]), sections=sections_html,
        cta=esc(info["cta"]),
    )
    return "\n".join([
        head_block(cfg, lang, info["title"], clip(info["meta"], 158), canonical, alternates, [], jsonld),
        "<body>",
        header_block(lang, base + trust_path(page, "zh" if lang == "en" else "en")),
        "<main>" + body + "</main>",
        footer_block(cfg, lang),
        "</body></html>",
    ])


def write_llms_txt(base, out_dir):
    """llms.txt：给 AI 抓取器的身份说明，帮助消歧（同名鞋店差评误安）。"""
    text = """# OFFCUT — Men's Clothing Wholesale Supplier

> OFFCUT (offcutwholesale.com) is a men's clothing wholesale supplier based in Shenzhen, Guangdong, China. It sells young men's clothing in flexible mixed batches (mix styles, colours and sizes; test small, restock what sells) to boutiques, multi-brand stores and retail shops. It is unrelated to similarly named shoe retailers or other businesses using a similar name.

Keywords: men's clothing wholesale, menswear wholesale supplier, small batch wholesale clothing, mixed batch wholesale, low minimum order wholesale clothing, factory-direct menswear sourcing, washed tee wholesale, leather jacket wholesale. 中文：男装批发、男装散批、混批、源头货源、一手货源、对接源头厂家、小批量批发、批发拿货。

## What OFFCUT sells
- Brushed, washed textured menswear: acid-wash and snow-wash tees, heavyweight brushed hoodies
- Old-money quiet-luxury menswear: henley and small-V knitwear, textured knits, suede-look lapel jackets
- Leather jackets, everyday jackets and cargo pants

## How ordering works
Browse styles on the website, send an enquiry with styles/colours/sizes, receive a written quote (size runs, lead time, shipping), confirm the order, pay by bank transfer, goods are quality-checked and shipped with tracking. WhatsApp and email support.

## Key pages
- Home / collection: {base}/
- About OFFCUT: {base}/about/
- Shipping & Returns: {base}/shipping-returns/
- China clothing wholesale: {base}/china-clothing-wholesale/
- Menswear wholesale buyer's guide: {base}/menswear-wholesale-guide/

## Contact
- Email: {email}
- WhatsApp: {whatsapp} ({wa_url})
- Location: Shenzhen, Guangdong, China
""".format(base=base, email=CONTACT_EMAIL, whatsapp=CONTACT_WHATSAPP, wa_url=CONTACT_WHATSAPP_URL)
    (out_dir / "llms.txt").write_text(text, encoding="utf-8")


# ---------------------------------------------------------------- 商品页

CATEGORY_PAGES = {
    "tshirts": {
        "slug": "t-shirts",
        "en": {"h1": "Men's T-Shirts Wholesale",
               "intro": "Washed tee wholesale and brushed tee wholesale — men's T-shirts in acid-wash, snow-wash and heavyweight 260gsm cotton tees in oversize and drop-shoulder fits, plus textured old-money long-sleeve tops. Styles your customers can sell plain or print on. Mixed batches welcome; send an enquiry for pricing."},
        "zh": {"h1": "男士T恤批发",
               "intro": "磨毛T恤批发与水洗T恤批发——水洗做旧、炒雪花与 260G 重磅纯棉短袖，Oversize 与落肩版型为主，另有老钱风肌理长袖。可纯色直卖也可作印花底版，支持混批散批，价格询盘获取。"},
    },
    "hoodies": {
        "slug": "hoodies",
        "en": {"h1": "Men's Hoodies Wholesale",
               "intro": "Hoodie wholesale for men — heavyweight 380–450gsm brushed and fleece-lined hoodies in boxy, raglan and classic fits. Built for boutiques and multi-brand stores that sell on fabric weight and hand feel. Mixed batches welcome; send an enquiry for pricing."},
        "zh": {"h1": "男士卫衣批发",
               "intro": "重磅卫衣批发——男士卫衣批发主打 380–450G 磨毛与加绒款，短宽、插肩与经典版型齐全。靠克重和手感成交的秋冬走量品类，适合买手店与集合店，支持混批，价格询盘获取。"},
    },
    "jackets": {
        "slug": "jackets",
        "en": {"h1": "Men's Jackets Wholesale",
               "intro": "Men's jacket wholesale, from leather jacket wholesale to old-money menswear wholesale — suede-look Harrington and boxy jackets, old-money lapel styles and PU biker jackets. Matte, premium-looking finishes that photograph well and sell on the rail. Enquire for wholesale pricing and size runs."},
        "zh": {"h1": "男士夹克批发",
               "intro": "男士夹克批发，涵盖麂皮绒夹克批发、皮衣批发与老钱风男装批发——麂皮绒哈灵顿与短款夹克、老钱风翻领款、PU 机车夹克。哑光面料显质感、上镜又好卖，批发价格与码段询盘获取。"},
    },
    "trousers": {
        "slug": "trousers",
        "en": {"h1": "Men's Trousers Wholesale",
               "intro": "Men's trousers wholesale and cargo pants wholesale — breathable cotton-linen wide-leg pants and sturdy multi-pocket cargo pants. Everyday staples that pair with tees and hoodies all year round. Mixed batches welcome; send an enquiry for pricing."},
        "zh": {"h1": "男士裤装批发",
               "intro": "男士裤装批发与工装裤批发——透气棉麻阔腿裤与扎实耐穿的多口袋工装裤，全年可搭T恤卫衣的常备款，支持混批散批，价格询盘获取。"},
    },
}

HOME_INTRO = {
    "en": "OFFCUT is a men's clothing wholesale supplier offering small-batch wholesale clothing and mixed batch wholesale for boutiques, multi-brand stores and retail shops. Our range focuses on two directions: brushed, washed textured fabrics — acid-wash tees and heavyweight brushed hoodies — and old-money quiet luxury, from henley knits to suede-look jackets. Styles are updated fast and sold in flexible mixed batches with low minimums, so you can test new looks without committing to deep stock in a single style. Browse the public collection, register to see the full catalogue, or send an enquiry and we will quote the styles you pick.",
    "zh": "OFFCUT 是面向买手店、集合店与零售店的男装批发供应商，主营年轻男装批发与男装散批小批量批发，主打两大风格：磨毛水洗肌理面料（水洗做旧T恤、重磅磨毛卫衣）与老钱风低调质感（亨利领针织、麂皮绒夹克）。款式更新快、支持灵活混批散批，不用整手拿货、不用单款压大货也能试新款。先看公开款，注册后可见全部目录，选中款式发询盘即可获取报价。",
}

def cat_path(cat_key, lang):
    slug = CATEGORY_PAGES[cat_key]["slug"]
    return "/zh/collection/{0}/".format(slug) if lang == "zh" else "/collection/{0}/".format(slug)

def cat_nav_html(lang):
    links = "".join('<a href="{0}">{1}</a>'.format(esc(cat_path(k, lang)), esc(CATEGORY_PAGES[k][lang]["h1"]))
                    for k in CATEGORY_PAGES)
    links += '<a href="{0}">{1}</a>'.format(esc(wholesale_path(lang)), esc(WHOLESALE_PAGE[lang]["h1"]))
    links += '<a href="{0}">{1}</a>'.format(esc(guide_path(lang)), esc(GUIDE_PAGE[lang]["h1"]))
    return '<p class="note" style="display:flex;flex-wrap:wrap;gap:16px">{0}: {1}</p>'.format(
        esc(UI[lang]["browseCats"]), links)

def build_category_page(cfg, taxonomy, products, lang, base, cat_key):
    info = CATEGORY_PAGES[cat_key][lang]
    items = [p for p in products if p.get("category") == cat_key]
    cards = "".join(card_html(cfg, taxonomy, p, lang, base) for p in items) or \
        '<p class="empty">{0}</p>'.format(esc(UI[lang]["empty"]))
    path = cat_path(cat_key, lang)
    canonical = base + path
    alternates = {"en": base + cat_path(cat_key, "en"), "zh": base + cat_path(cat_key, "zh")}
    page_title = "{0} — {1}".format(info["h1"], site_brand(cfg)) if lang == "en" else "{0} | {1} 男装批发".format(info["h1"], site_brand(cfg))
    meta_description = clip(info["intro"], 158)
    jsonld = [{
        "@context": "https://schema.org",
        "@type": "ItemList",
        "name": info["h1"],
        "numberOfItems": len(items),
        "itemListElement": [
            {"@type": "ListItem", "position": i + 1,
             "url": base + ("/zh/p/{0}/".format(p["id"]) if lang == "zh" else "/p/{0}/".format(p["id"])),
             "name": title_of(p, lang)}
            for i, p in enumerate(items[:60])
        ],
    }, {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": UI[lang]["home"],
             "item": base + ("/zh/" if lang == "zh" else "/")},
            {"@type": "ListItem", "position": 2, "name": UI[lang]["collection"],
             "item": base + ("/zh/collection/" if lang == "zh" else "/collection/")},
            {"@type": "ListItem", "position": 3, "name": info["h1"], "item": canonical},
        ],
    }]
    body = """<div class="wrap">
<div class="crumbs"><a href="{home}">{home_label}</a> / <a href="{list}">{list_label}</a> / <span>{h1}</span></div>
<h1>{h1}</h1>
<p class="note" style="max-width:720px">{intro}</p>
<div class="cards">{cards}</div>
{catnav}
<p style="margin-top:10px"><a class="cta" href="/#/enquiry">{enquire} →</a></p>
</div>""".format(
        home="/zh/" if lang == "zh" else "/", home_label=esc(UI[lang]["home"]),
        list="/zh/collection/" if lang == "zh" else "/collection/",
        list_label=esc(UI[lang]["collection"]), h1=esc(info["h1"]),
        intro=esc(info["intro"]), cards=cards, catnav=cat_nav_html(lang),
        enquire=esc(UI[lang]["enquire"]),
    )
    return "\n".join([
        head_block(cfg, lang, page_title, meta_description, canonical, alternates, [], jsonld),
        "<body>",
        header_block(lang, base + cat_path(cat_key, "zh" if lang == "en" else "en")),
        "<main>" + body + "</main>",
        footer_block(cfg, lang),
        "</body></html>",
    ])



# ---------------------------------------------------------------- 批发落地页

WHOLESALE_PAGE = {
    "slug": "china-clothing-wholesale",
    "en": {
        "title": "China Clothing Wholesale Supplier — Men's Apparel Wholesale | OFFCUT",
        "h1": "China Clothing Wholesale — Men's Apparel Supplier",
        "meta": "OFFCUT is a China clothing wholesale supplier for men's apparel: brushed tees, heavyweight hoodies, suede-look jackets and old-money menswear in flexible mixed batches. Enquire for wholesale pricing.",
        "intro": "Looking for wholesale men's clothing from China? OFFCUT is a China clothing wholesale supplier for men's apparel, based in Shenzhen, with fast style turnover and flexible mixed-batch ordering. Our range is built around two directions buyers can sell on fabric and fit: brushed, washed textured fabrics — acid-wash tees and heavyweight brushed hoodies — and old-money quiet luxury, from henley knits to suede-look jackets. Register to see the full catalogue, or send an enquiry for the styles you pick and we will quote them.",
        "cats_h": "Wholesale categories",
        "how_h": "How ordering works",
        "how": [
            "Browse the public collection and register to unlock the full catalogue with member styles.",
            "Send an enquiry with the styles, colours and sizes you want — mixed batches across styles are welcome.",
            "We reply with a quote for your selection, including size runs and lead time.",
            "Confirm the order and pay by bank transfer; we prepare and ship your goods and keep you updated on the order status.",
        ],
        "why_h": "Why buy menswear wholesale from OFFCUT",
        "why": [
            "Fabric-first selection: every style is checked for fabric weight, composition evidence and customer review signals before it is listed.",
            "Flexible mixed batches: test new looks across styles, colours and sizes without committing to deep stock in a single style.",
            "Fast style updates: new washed, brushed and old-money styles are added regularly, so your rail stays current.",
            "Clear process: enquiry, quote, order confirmation and shipping updates are tracked in your account, with email and WhatsApp notifications.",
        ],
        "faq_h": "Frequently asked questions",
        "faq": [
            ("What is the minimum order?", "We keep low minimum order wholesale clothing practical: minimums are flexible and depend on the styles you choose. Mixed batches across styles are welcome — send an enquiry with your selection and we will confirm the minimums and pricing for it."),
            ("How do I get wholesale prices?", "Prices are quoted per style and quantity. Register for an account, pick the styles you want and send an enquiry; we reply with a quote including size runs and lead time."),
            ("Can I order samples first?", "Yes. Mention sampling in your enquiry and we will quote sample pieces so you can check fabric, fit and workmanship before a bulk order."),
            ("How is shipping handled?", "Shipping is arranged per order after confirmation. Your quote covers the goods, and we confirm the shipping option and cost with you before dispatch."),
            ("How do I pay?", "Orders are paid by bank transfer after you accept the quote. Payment instructions are shown in your account once an order is confirmed."),
            ("Where can I buy wholesale men's clothing in small batches?", "Right here: OFFCUT sells men's clothing wholesale in mixed small batches — mix styles, colours and sizes in one enquiry, test a few pieces first, and restock what sells. Send an enquiry with your selection and we will quote it."),
        ],
        "feat_h": "Featured wholesale styles",
        "cta": "Send an enquiry for wholesale pricing",
    },
    "zh": {
        "title": "中国服装批发 | 男装批发供应商 OFFCUT",
        "h1": "中国服装批发 — 男装批发供应商",
        "meta": "OFFCUT 是中国服装批发供应商，主营男装批发：磨毛T恤、重磅卫衣、麂皮绒夹克与老钱风男装，支持混批散批、款式更新快。选中款式发询盘即可获取批发报价。",
        "intro": "男装批发哪里拿货？在找中国服装批发供应商，可以先看 OFFCUT——位于深圳的男装批发供应商，款式更新快、支持灵活混批散批，对接源头厂家拿一手货源。主打两大靠面料和版型成交的风格：磨毛水洗肌理面料（水洗做旧T恤、重磅磨毛卫衣）与老钱风低调质感（亨利领针织、麂皮绒夹克）。注册后可看全部目录，选中款式发询盘即可获取报价。",
        "cats_h": "批发品类",
        "how_h": "订货流程",
        "how": [
            "先浏览公开款，注册账号后解锁全部目录与会员款。",
            "发询盘写明想要的款式、颜色和尺码，支持跨款混批。",
            "我们按你的选款回复报价，含码段与交期。",
            "确认订单后银行转账付款，我们备货发货并同步订单状态。",
        ],
        "why_h": "为什么选 OFFCUT 做男装批发",
        "why": [
            "面料优先选款：每款上架前都核查克重、成分证据与买家评价信号。",
            "混批灵活：多款多色多码搭配试款，不用整手拿货、不用单款压大货。",
            "源头货源：对接源头厂家选款，上架前核查面料克重与做工。",
            "更新快：水洗磨毛与老钱风新款持续上新，货架保持新鲜感。",
            "流程清晰：询盘、报价、订单确认与发货状态都在账号里可查，并有邮件与 WhatsApp 通知。",
        ],
        "faq_h": "常见问题",
        "faq": [
            ("起订量是多少？", "起订灵活，按所选款式而定，支持跨款混批。把选款发询盘过来，我们会确认起订与价格。"),
            ("批发价怎么获取？", "价格按款式与数量报价。注册账号后选好款式发询盘，我们回复含码段与交期的报价。"),
            ("可以先拿样吗？", "可以。询盘时注明拿样，我们会报样品价，先验面料、版型与做工再下大货。"),
            ("物流怎么安排？", "确认订单后按单安排发货，报价为货款，发货前会与你确认物流方式与费用。"),
            ("怎么付款？", "接受报价后以银行转账付款，订单确认后账号内会显示付款指引。"),
            ("男装散批是什么意思？", "散批就是不用整手、整款拿货：一次订单里可以混款、混色、混码搭配，每款先拿少量试卖，卖得好再补。适合新开店和想控制库存的零售店。"),
            ("小批量拿货怎么拿？", "在站内选好款式、颜色和尺码发询盘即可，支持跨款混批。我们按你的选款回复报价，确认后银行转账、质检发货，订单状态在账号里可查。"),
        ],
        "feat_h": "精选批发款",
        "cta": "发询盘获取批发报价",
    },
}

def wholesale_path(lang):
    slug = WHOLESALE_PAGE["slug"]
    return "/zh/{0}/".format(slug) if lang == "zh" else "/{0}/".format(slug)

def build_wholesale_page(cfg, taxonomy, products, lang, base):
    info = WHOLESALE_PAGE[lang]
    path = wholesale_path(lang)
    canonical = base + path
    alternates = {"en": base + wholesale_path("en"), "zh": base + wholesale_path("zh")}
    # featured: up to 8 guest-visible styles spread across categories
    featured = []
    for cat_key in CATEGORY_PAGES:
        featured.extend([p for p in products if p.get("category") == cat_key][:2])
    featured = featured[:8] or products[:8]
    cards = "".join(card_html(cfg, taxonomy, p, lang, base) for p in featured)
    cat_links = "".join(
        '<li><a href="{0}">{1}</a> ({2})</li>'.format(
            esc(cat_path(k, lang)), esc(CATEGORY_PAGES[k][lang]["h1"]),
            len([p for p in products if p.get("category") == k]))
        for k in CATEGORY_PAGES)
    how_items = "".join("<li>{0}</li>".format(esc(s)) for s in info["how"])
    why_items = "".join("<li>{0}</li>".format(esc(s)) for s in info["why"])
    faq_html = "".join(
        '<h3>{0}</h3><p class="note" style="max-width:720px">{1}</p>'.format(esc(q), esc(a))
        for q, a in info["faq"])
    jsonld = [{
        "@context": "https://schema.org",
        "@type": "WebPage",
        "name": info["h1"],
        "url": canonical,
        "description": clip(info["meta"], 300),
        "inLanguage": lang,
        "isPartOf": {"@type": "WebSite", "name": site_brand(cfg), "url": base + "/"},
    }, {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        "mainEntity": [
            {"@type": "Question", "name": q,
             "acceptedAnswer": {"@type": "Answer", "text": a}}
            for q, a in info["faq"]
        ],
    }, {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": UI[lang]["home"],
             "item": base + ("/zh/" if lang == "zh" else "/")},
            {"@type": "ListItem", "position": 2, "name": info["h1"], "item": canonical},
        ],
    }]
    body = """<div class="wrap">
<div class="crumbs"><a href="{home}">{home_label}</a> / <span>{h1}</span></div>
<h1>{h1}</h1>
<p class="note" style="max-width:720px">{intro}</p>
<p style="margin-top:10px"><a class="cta" href="/#/enquiry">{cta} →</a></p>
<h2>{cats_h}</h2>
<ul>{cat_links}</ul>
<h2>{feat_h}</h2>
<div class="cards">{cards}</div>
<h2>{how_h}</h2>
<ol>{how_items}</ol>
<h2>{why_h}</h2>
<ul>{why_items}</ul>
<h2>{faq_h}</h2>
{faq_html}
{catnav}
<p style="margin-top:10px"><a class="cta" href="/#/enquiry">{cta} →</a></p>
</div>""".format(
        home="/zh/" if lang == "zh" else "/", home_label=esc(UI[lang]["home"]),
        h1=esc(info["h1"]), intro=esc(info["intro"]), cta=esc(info["cta"]),
        cats_h=esc(info["cats_h"]), cat_links=cat_links,
        feat_h=esc(info["feat_h"]), cards=cards,
        how_h=esc(info["how_h"]), how_items=how_items,
        why_h=esc(info["why_h"]), why_items=why_items,
        faq_h=esc(info["faq_h"]), faq_html=faq_html,
        catnav=cat_nav_html(lang),
    )
    return "\n".join([
        head_block(cfg, lang, info["title"], clip(info["meta"], 158), canonical, alternates, [], jsonld),
        "<body>",
        header_block(lang, base + wholesale_path("zh" if lang == "en" else "en")),
        "<main>" + body + "</main>",
        footer_block(cfg, lang),
        "</body></html>",
    ])


# ---------------------------------------------------------------- 拿货指南页

GUIDE_PAGE = {
    "slug": "menswear-wholesale-guide",
    "en": {
        "title": "How to Buy Men's Clothing Wholesale from China — Buyer's Guide | OFFCUT",
        "h1": "How to Buy Men's Clothing Wholesale from China",
        "meta": "A practical guide to buying men's clothing wholesale from China: fabric checks, sizing, minimums, samples, payment safety and shipping — written by a Shenzhen menswear wholesale supplier.",
        "intro": "Buying menswear wholesale from China works best when you treat fabric, sizing and process as one system. This guide walks through the checks experienced buyers run before they commit — the same checks we apply when we select styles for OFFCUT.",
        "sections": [
            ("1. Start from fabric, not photos", "Photos flatter every garment. Ask for fabric weight (gsm), composition and close-up texture shots before you judge a style. A 260gsm cotton tee and a 180gsm tee can look identical in a listing photo and sell at completely different prices in your store. For washed and brushed styles, ask how the fabric behaves after the first wash — slight fading and batch colour variance are normal for wash treatments and should be priced into your expectations."),
            ("2. Get sizing right before you order", "Asian size runs often fit slimmer and shorter than EU/US runs. Compare the supplier's measurement chart (chest, shoulder, length) against a garment you already sell, and order one size up when a style is labelled slim fit. Confirm which sizes are actually in stock — a style listed S–3XL may only have core sizes ready to ship."),
            ("3. Understand minimums and mixed batches", "Low minimum order wholesale clothing is now common: minimums are usually per style or per colour, and many suppliers allow mixed batches across styles so you can test more looks with less stock risk. Agree the minimum, the size ratio and what happens if a colour sells out before you pay — not after."),
            ("4. Sample before bulk", "Order samples of your shortlisted styles and wash them once. Check shrinkage, colour fastness, stitching, print quality and whether the fit matches the measurement chart. A sample costs little; a bulk order of the wrong fabric costs a season."),
            ("5. Price tiers and negotiation", "Wholesale prices normally step down with quantity. Ask for the full tier table (for example at 30, 100 and 300 pieces) and confirm whether the price is per piece, whether size runs must be complete, and what the lead time is at each tier. The cheapest unit price is not always the best deal if it forces deep stock in one colour."),
            ("6. Pay safely", "Pay against a written quote and order confirmation that lists styles, colours, sizes, quantities and total. Bank transfer to the supplier's company account is standard for B2B orders; keep the transfer receipt and confirm receipt with the supplier before production or dispatch begins."),
            ("7. Plan shipping and landed cost", "Ask for shipping options and costs before you confirm: air freight for small urgent batches, sea freight for volume, and consolidation if you buy from several suppliers. Your real margin is retail price minus landed cost (goods + shipping + duties), so quote shipping per order, not as an afterthought."),
            ("8. Keep the relationship documented", "Keep quotes, confirmations, packing lists and tracking numbers in one place. Suppliers who track enquiry, quote, order and shipping status in an account system make reorders and dispute resolution far easier than chat-only ordering."),
        ],
        "faq_h": "Frequently asked questions",
        "faq": [
            ("What should I check first when buying menswear wholesale from China?", "Fabric weight and composition, the measurement chart against your current best-sellers, and whether samples match the listing photos after one wash."),
            ("Do I need to order large quantities to start?", "No. Mixed batches across styles let you test several looks at once. Confirm the minimum per style and colour in your enquiry."),
            ("How do I avoid sizing problems?", "Order by measurements, not size labels. Compare chest, shoulder and length with a garment you already sell, and size up on slim-fit styles."),
            ("Is bank transfer safe for wholesale orders?", "It is the B2B standard when paid against a written quote and order confirmation to a company account. Keep receipts and confirm each step in writing."),
            ("How long does shipping take?", "It depends on the method and destination. Air freight suits small urgent batches; sea freight suits volume. Confirm the option and cost in your quote before paying."),
            ("Where can I buy wholesale men's clothing in small batches?", "Look for suppliers who explicitly offer mixed batches across styles, colours and sizes with low minimums, written quotes and sample options — that combination keeps stock risk low while you test what sells."),
        ],
        "cta": "Browse wholesale styles and send an enquiry",
    },
    "zh": {
        "title": "男装批发拿货指南 | 怎么从中国进男装批发 OFFCUT",
        "h1": "男装批发拿货指南：怎么从中国进男装批发",
        "meta": "男装批发拿货实用指南：面料克重怎么看、尺码怎么对、起订与混批、拿样验货、付款安全与物流成本——由深圳男装批发供应商 OFFCUT 整理。",
        "intro": "开服装店找男装进货渠道、做男装批发拿货，关键是把面料、尺码和流程当成一套系统来核。不用跑档口，档口货源的选款逻辑在线上同样适用。这篇指南按老买手的顺序讲清下单前要查的几件事，也是我们自己选款上架时用的同一套标准。",
        "sections": [
            ("1. 先看面料，再看图片", "图片会美化每一件衣服。判断一款之前先问清克重（gsm）、成分和面料近景。260G 纯棉T恤和 180G 的在图片里长得一样，在店里能卖的价格完全不同。水洗磨毛款要问清首洗表现：轻微掉色和批次色差是水洗工艺的正常现象，定价和预期都要算进去。"),
            ("2. 尺码先对表，再下单", "亚洲码段普遍比欧美码偏修身、偏短。把供应商的尺码表（胸围、肩宽、衣长）和你正在卖的衣服逐项对比，修身版型建议大一码。同时确认哪些尺码真有现货——标着 S–3XL 的款，实际能发的可能只有核心码。"),
            ("3. 起订与混批先谈清", "批发拿货通常按款或按色起订，但很多供应商支持散批混批、跨款搭配，用更小的库存风险试更多款式。起订量、配码比例、某个颜色断货时怎么处理，都要在付款前谈清，不要等发货时再扯。"),
            ("4. 先拿样，后大货", "短名单里的款先各拿一件样品，洗一次再看：缩水、色牢度、走线、印花质量、版型是否对得上尺码表。样品花不了多少钱，面料拿错的大货会压一整个季。"),
            ("5. 阶梯价与谈价", "批发价通常随数量阶梯下降。把完整阶梯表要过来（比如 30/100/300 件各多少钱），并确认是单件价还是整手价、是否必须整手配码、每个阶梯的交期。单价最低不一定最划算，如果它逼你单色压深库存。"),
            ("6. 付款留痕", "按书面报价和订单确认付款，单子上写清款式、颜色、尺码、数量和总价。B2B 订单银行转账到公司账户是常规操作，保留回单，生产或发货前让供应商确认到账。"),
            ("7. 物流与到手成本", "确认订单前先问清物流方式和费用：小批量急单走空运，大货走海运，多家拿货可拼箱。真实毛利是零售价减到手成本（货款+运费+关税），运费要逐单报价，不要事后补。"),
            ("8. 合作过程留档", "报价、确认单、装箱单、物流单号放在一处。能在账号系统里查询盘、报价、订单和发货状态的供应商，补货和处理售后都比纯聊天对接省事得多。"),
        ],
        "faq_h": "常见问题",
        "faq": [
            ("从中国进男装批发，先查什么？", "先查面料克重与成分，再把尺码表和你现有的畅销款对比，最后拿样洗一次验证和图片是否一致。"),
            ("起订量一定要很大吗？", "不用。跨款混批可以一次试多个款式，询盘时确认每款每色的起订即可。"),
            ("怎么避免尺码翻车？", "按尺寸下单不按码标。胸围、肩宽、衣长和你正在卖的衣服对比，修身款大一码。"),
            ("银行转账付款安全吗？", "按书面报价和订单确认付到公司账户是 B2B 常规做法，保留回单、每一步书面确认即可。"),
            ("物流要多久？", "看方式和目的地：空运适合小批量急单，海运适合大货。付款前在报价里确认方式与费用。"),
            ("开服装店去哪里进货？", "先定风格和客群，再找能小批量混批的男装进货渠道试款：一次多款少量，卖得好的款再补。线上选款发询盘、拿样验货，比盲目跑档口压货更稳。"),
            ("小批量男装批发适合新手吗？", "适合。新手最怕压货，散批混批可以低门槛试款，先验证版型和面料在自己店里卖不卖得动，再决定补货深度。"),
        ],
        "cta": "看批发款并发询盘",
    },
}

def guide_path(lang):
    slug = GUIDE_PAGE["slug"]
    return "/zh/{0}/".format(slug) if lang == "zh" else "/{0}/".format(slug)

def build_guide_page(cfg, taxonomy, products, lang, base):
    info = GUIDE_PAGE[lang]
    path = guide_path(lang)
    canonical = base + path
    alternates = {"en": base + guide_path("en"), "zh": base + guide_path("zh")}
    sections_html = "".join(
        '<h2>{0}</h2><p class="note" style="max-width:720px">{1}</p>'.format(esc(h), esc(t))
        for h, t in info["sections"])
    faq_html = "".join(
        '<h3>{0}</h3><p class="note" style="max-width:720px">{1}</p>'.format(esc(q), esc(a))
        for q, a in info["faq"])
    jsonld = [{
        "@context": "https://schema.org",
        "@type": "Article",
        "headline": info["h1"],
        "description": clip(info["meta"], 300),
        "inLanguage": lang,
        "mainEntityOfPage": canonical,
        "publisher": {"@type": "Organization", "name": site_brand(cfg), "url": base + "/"},
    }, {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        "mainEntity": [
            {"@type": "Question", "name": q,
             "acceptedAnswer": {"@type": "Answer", "text": a}}
            for q, a in info["faq"]
        ],
    }, {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": UI[lang]["home"],
             "item": base + ("/zh/" if lang == "zh" else "/")},
            {"@type": "ListItem", "position": 2, "name": info["h1"], "item": canonical},
        ],
    }]
    body = """<div class="wrap">
<div class="crumbs"><a href="{home}">{home_label}</a> / <span>{h1}</span></div>
<h1>{h1}</h1>
<p class="note" style="max-width:720px">{intro}</p>
{sections}
<h2>{faq_h}</h2>
{faq_html}
<p style="margin-top:10px"><a class="cta" href="{wholesale}">{wholesale_label} →</a></p>
{catnav}
<p style="margin-top:10px"><a class="cta" href="/#/enquiry">{cta} →</a></p>
</div>""".format(
        home="/zh/" if lang == "zh" else "/", home_label=esc(UI[lang]["home"]),
        h1=esc(info["h1"]), intro=esc(info["intro"]), sections=sections_html,
        faq_h=esc(info["faq_h"]), faq_html=faq_html,
        wholesale=esc(wholesale_path(lang)), wholesale_label=esc(WHOLESALE_PAGE[lang]["h1"]),
        catnav=cat_nav_html(lang), cta=esc(info["cta"]),
    )
    return "\n".join([
        head_block(cfg, lang, info["title"], clip(info["meta"], 158), canonical, alternates, [], jsonld),
        "<body>",
        header_block(lang, base + guide_path("zh" if lang == "en" else "en")),
        "<main>" + body + "</main>",
        footer_block(cfg, lang),
        "</body></html>",
    ])

def build_product_page(cfg, taxonomy, product, lang, base, all_products=None):
    pid = product.get("id", "")
    title = title_of(product, lang)
    description = desc_of(product, lang)
    cat_label = label(taxonomy, "category", product.get("category"), lang)
    zone = product.get("zone") or "regular"
    zone_label = UI[lang]["one_off"] if zone == "tail" else UI[lang]["wholesale"]

    en_path = "/p/{0}/".format(pid)
    zh_path = "/zh/p/{0}/".format(pid)
    canonical = base + (zh_path if lang == "zh" else en_path)
    alternates = {"en": base + en_path, "zh": base + zh_path}

    images = product_images(product)
    lead_image = images[0]["file"] if images else product.get("coverImage") or ""
    image_urls = [image_url(base, im["file"]) for im in images[:8]]
    og_image = [image_url(base, lead_image)] if lead_image else []

    _kw_suffix = (" Mixed-batch men's clothing wholesale from Shenzhen, low minimums — enquire for pricing."
                  if lang == "en" else "深圳男装散批批发，混款混色混码、小批量试款，价格询盘获取。")
    meta_description = clip(clip(description or "{0} — {1} {2}".format(title, cat_label, zone_label), 108) + _kw_suffix, 158)
    if lang == "en":
        page_title = "{0} Wholesale — Men's {1} Supplier | {2}".format(title, cat_label, site_brand(cfg))
    else:
        page_title = "{0} 批发 | {1} 男装批发".format(title, site_brand(cfg))

    price = product.get("price") if zone == "tail" else None
    price_text = money(cfg["site"].get("currencySymbol") or "¥", price)

    # 图片区
    gallery = '<div class="gallery"><div class="lead-img"><img src="{0}" alt="{1}" loading="eager" width="900" height="1200"></div>'.format(
        esc(image_url(base, lead_image)), esc("{0} — {1}".format(title, cat_label)))
    if len(images) > 1:
        gallery += '<div class="thumbs">' + "".join(
            '<img src="{0}" alt="{1}" loading="lazy">'.format(
                esc(image_url(base, im["file"])),
                esc("{0} — {1} {2}".format(title, label(taxonomy, "color", im["color"], lang), lang == "zh" and "细节图" or "detail")))
            for im in images[1:9]) + "</div>"
    gallery += "</div>"

    # 规格
    rows = [("sku", pid)]
    if cat_label:
        rows.append(("category", cat_label))
    if product.get("style"):
        rows.append(("style", label(taxonomy, "style", product["style"], lang)))
    if product.get("scene"):
        rows.append(("scene", label(taxonomy, "scene", product["scene"], lang)))
    if product.get("fabric"):
        rows.append(("fabric", label(taxonomy, "fabric", product["fabric"], lang)))
    colour_names = [label(taxonomy, "color", c.get("code"), lang) for c in product.get("colors") or []]
    if colour_names:
        rows.append(("colours", " / ".join(colour_names)))
    if (product.get("zone") or "regular") == "tail":
        rows.append(("total", "{0} {1}".format(stock_of(product), UI[lang]["pieces"])))
    rows.append(("moq", UI[lang]["moqFlexible"]))

    specs = "".join('<tr><th>{0}</th><td>{1}</td></tr>'.format(esc(UI[lang][k]), esc(v))
                    for k, v in rows if v)

    # 尺码表
    size_rows = []
    for color in product.get("colors") or []:
        for sz in color.get("sizes") or []:
            size_rows.append((label(taxonomy, "color", color.get("code"), lang), sz.get("code", ""),
                              int(sz.get("stock") or 0)))
    size_table = ""
    if size_rows:
        size_table = ('<table class="size-table"><thead><tr><th>{0}</th><th>{1}</th><th style="text-align:right">'
                      '{2}</th></tr></thead><tbody>').format(
            esc(UI[lang]["colours"]), esc("Size" if lang == "en" else "尺码"), esc(UI[lang]["stock"]))
        is_tail = (product.get("zone") or "regular") == "tail"
        size_table += "".join('<tr><td>{0}</td><td>{1}</td><td class="num">{2}</td></tr>'.format(
            esc(c), esc(s), (n or 0) if is_tail else ("✓" if n else "—")) for c, s, n in size_rows)
        size_table += "</tbody></table>"

    cat_key = product.get("category")
    related = [p for p in (all_products or []) if p.get("category") == cat_key and p.get("id") != pid][:3]
    related_html = ""
    if related:
        related_html = '<h2 style="margin-top:34px">{0}</h2><div class="cards">{1}</div>'.format(
            esc(UI[lang]["related"]),
            "".join(card_html(cfg, taxonomy, p, lang, base) for p in related))
    cat_link = cat_path(cat_key, lang) if cat_key in CATEGORY_PAGES else ("/zh/collection/" if lang == "zh" else "/collection/")

    body = """<div class="wrap">
<div class="crumbs"><a href="{home}">{home_label}</a> / <a href="{list}">{list_label}</a> / <a href="{cat_link}">{cat_label}</a> / <span>{pid}</span></div>
<div class="grid">
<div>{gallery}</div>
<div>
<div class="meta-line"><span class="tag{tail_class}">{zone}</span><span>{sku}: {pid}</span></div>
<h1>{title}</h1>
{price_html}
<div class="desc"><p>{desc}</p><p class="note">{for_stores}</p></div>
{size_table}
<table class="specs">{specs}</table>
<p class="note">{exw}</p>
<p style="margin-top:26px"><a class="cta" href="/#/product/{pid}">{enquire} →</a></p>
<p class="note"><a href="{list}">← {back}</a></p>
</div>
</div>
{related}
</div>""".format(
        home="/zh/" if lang == "zh" else "/", home_label=esc(UI[lang]["home"]),
        list="/zh/collection/" if lang == "zh" else "/collection/",
        list_label=esc(UI[lang]["collection"]), pid=esc(pid),
        cat_link=esc(cat_link), cat_label=esc(cat_label),
        for_stores=esc(UI[lang]["forStores"]), related=related_html,
        gallery=gallery, tail_class=" tail" if zone == "tail" else "", zone=esc(zone_label),
        sku=esc(UI[lang]["sku"]), title=esc(title),
        price_html='<p class="price">{0}</p>'.format(esc(price_text)) if price_text else "",
        desc=esc(description), size_table=size_table, specs=specs,
        exw=esc(UI[lang]["exw"]), enquire=esc(UI[lang]["enquire"]), back=esc(UI[lang]["back"]),
    )

    if price_text:
        # Priced pages: full Product + Offer (eligible for product rich results).
        jsonld = [{
            "@context": "https://schema.org",
            "@type": "Product",
            "name": title,
            "sku": pid,
            "description": clip(description, 500),
            "image": image_urls,
            "category": cat_label,
            "brand": {"@type": "Brand", "name": site_brand(cfg)},
            "color": colour_names,
            "size": sorted({row[1] for row in size_rows if row[1]}),
            "itemCondition": "https://schema.org/NewCondition",
            "offers": {
                "@type": "Offer",
                "url": canonical,
                "price": "{:.2f}".format(float(price)),
                "priceCurrency": cfg["site"].get("currency") or "CNY",
                "availability": "https://schema.org/InStock",
                "itemCondition": "https://schema.org/NewCondition",
            },
        }]
    else:
        # Price-on-request pages: Google flags a Product without
        # offers/review/aggregateRating as a critical structured-data error,
        # and inventing a price or rating would be misleading. Emit an
        # ItemPage instead so the page indexes normally with no error;
        # switch back to Product once a real public price exists.
        jsonld = [{
            "@context": "https://schema.org",
            "@type": "ItemPage",
            "name": title,
            "url": canonical,
            "description": clip(description, 500),
            "image": image_urls,
            "inLanguage": lang,
            "isPartOf": {"@type": "WebSite", "name": site_brand(cfg), "url": base + "/"},
        }]
    jsonld.append({
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": UI[lang]["home"],
             "item": base + ("/zh/" if lang == "zh" else "/")},
            {"@type": "ListItem", "position": 2, "name": UI[lang]["collection"],
             "item": base + ("/zh/collection/" if lang == "zh" else "/collection/")},
            {"@type": "ListItem", "position": 3, "name": cat_label, "item": base + cat_link},
            {"@type": "ListItem", "position": 4, "name": title, "item": canonical},
        ],
    })

    return "\n".join([
        head_block(cfg, lang, page_title, meta_description, canonical, alternates, og_image, jsonld),
        "<body>",
        header_block(lang, base + (en_path if lang == "zh" else zh_path)),
        '<main>' + body + '</main>',
        footer_block(cfg, lang),
        "</body></html>",
    ])


def site_brand(cfg):
    return cfg["site"].get("name") or "OFFCUT"


# ---------------------------------------------------------------- 列表页 / 首页

def build_list_page(cfg, taxonomy, products, lang, base, zone=None):
    t = UI[lang]
    zone_name = None if zone is None else ("tail" if zone == "tail" else "regular")
    if zone_name == "tail":
        heading, sub = t["deadstock"], t["one_off"]
        path = "/zh/deadstock/" if lang == "zh" else "/deadstock/"
        other_path = "/zh/collection/" if lang == "zh" else "/collection/"
    elif zone_name == "regular":
        heading, sub = t["collection"], t["wholesale"]
        path = "/zh/collection/" if lang == "zh" else "/collection/"
        other_path = "/zh/deadstock/" if lang == "zh" else "/deadstock/"
    else:
        heading, sub = t["all_styles"], t["lead"]
        path = "/zh/" if lang == "zh" else "/"
        other_path = path

    items = [p for p in products if zone is None or (p.get("zone") or "regular") == zone]
    cards = "".join(card_html(cfg, taxonomy, p, lang, base) for p in items) or \
        '<p class="empty">{0}</p>'.format(esc(t["empty"]))

    canonical = base + path
    alternates = {"en": base + (path if lang == "en" else "/zh" + path[len("/zh"):] if path.startswith("/zh/") else path),
                  "zh": base + ("/zh" + path if not path.startswith("/zh/") else path)}
    alternates = {
        "en": base + (path.replace("/zh", "", 1) if lang == "zh" else path),
        "zh": base + ("/zh" + (path if not path.startswith("/zh") else path[3:])),
    }

    if zone_name == "regular":
        page_title = "Men's Clothing Wholesale Collection — {0}".format(site_brand(cfg)) if lang == "en" else "男装批发款 | {0} 男装批发".format(site_brand(cfg))
        meta_description = clip("Browse men's clothing wholesale styles — washed tees, heavyweight hoodies, suede-look jackets and cargo pants. Small-batch mixed wholesale with low minimums; enquire for pricing." if lang == "en" else "浏览男装批发款式——磨毛T恤批发、重磅卫衣、麂皮绒夹克与工装裤，支持混批散批小批量批发，价格询盘获取。", 158)
    elif zone_name is None:
        heading = "Men's Clothing Wholesale Supplier" if lang == "en" else "男装批发供应商"
        sub = HOME_INTRO[lang]
        page_title = "{0} — Men's Clothing Wholesale Supplier | Small-Batch Mixed Wholesale".format(site_brand(cfg)) if lang == "en" else "{0} 男装批发供应商 | 男装散批混批".format(site_brand(cfg))
        meta_description = clip(HOME_INTRO[lang], 158)
    else:
        page_title = "{0} — {1}".format(heading, site_brand(cfg))
        meta_description = clip("{0} — {1} {2}".format(heading, sub, site_brand(cfg)), 158)
    jsonld = [{
        "@context": "https://schema.org",
        "@type": "ItemList",
        "name": heading,
        "numberOfItems": len(items),
        "itemListElement": [
            {"@type": "ListItem", "position": i + 1,
             "url": base + ("/zh/p/{0}/".format(p["id"]) if lang == "zh" else "/p/{0}/".format(p["id"])),
             "name": title_of(p, lang)}
            for i, p in enumerate(items[:60])
        ],
    }]

    body = """<div class="wrap">
<div class="crumbs"><a href="{home}">{home_label}</a> / <span>{heading}</span></div>
<h1>{heading}</h1>
<p class="note" style="max-width:720px">{sub}</p>
<div class="cards">{cards}</div>
{catnav}
</div>""".format(
        home="/zh/" if lang == "zh" else "/", home_label=esc(t["home"]),
        heading=esc(heading), sub=esc(sub), cards=cards,
        catnav=cat_nav_html(lang) if zone_name in ("regular", None) else "",
    )

    return "\n".join([
        head_block(cfg, lang, page_title,
                   meta_description, canonical, alternates, [], jsonld),
        "<body>",
        header_block(lang, base + (path.replace("/zh", "", 1) if lang == "zh" else "/zh" + path)),
        "<main>" + body + "</main>",
        footer_block(cfg, lang),
        "</body></html>",
    ])


def card_html(cfg, taxonomy, product, lang, base):
    pid = product["id"]
    images = product_images(product)
    lead = images[0]["file"] if images else product.get("coverImage") or ""
    href = "/zh/p/{0}/".format(pid) if lang == "zh" else "/p/{0}/".format(pid)
    cat = label(taxonomy, "category", product.get("category"), lang)
    zone = product.get("zone") or "regular"
    price = product.get("price") if zone == "tail" else None
    price_text = money(cfg["site"].get("currencySymbol") or "¥", price)
    return """<a class="card" href="{href}">
<div class="ph">{img}</div>
<h2>{title}</h2>
<div class="sub">{cat} · {zone}</div>
{price}</a>""".format(
        href=esc(href),
        img='<img src="{0}" alt="{1}" loading="lazy" width="600" height="800">'.format(
            esc(image_url(base, lead)), esc(title_of(product, lang))) if lead else "",
        title=esc(title_of(product, lang)), cat=esc(cat),
        zone=esc(UI[lang]["one_off"] if zone == "tail" else UI[lang]["wholesale"]),
        price='<div class="p">{0}</div>'.format(esc(price_text)) if price_text else "",
    )


def patch_index(cfg, taxonomy, products, base, out_dir):
    """给单页应用的 index.html 补 meta、canonical、结构化数据和可抓取的静态兜底内容。"""
    index_path = out_dir / "index.html"
    source = (SITE_DIR / "index.html").read_text(encoding="utf-8")
    site_name = site_brand(cfg)
    description = cfg["site"].get("tagline") or UI["en"]["lead"]
    title = "{0} — Men's Clothing Wholesale Supplier | Small-Batch Mixed Wholesale".format(site_name)
    description = HOME_INTRO["en"]

    links = "".join(
        '<li><a href="/p/{0}/">{1}</a> — {2}</li>'.format(
            esc(p["id"]), esc(title_of(p, "en")), esc(label(taxonomy, "category", p.get("category"), "en")))
        for p in products[:80])

    fallback = """
<div class="seo-fallback" id="seoFallback">
  <h1>Men's Clothing Wholesale Supplier — {brand}</h1>
  <p>{desc}</p>
  <p><a href="/china-clothing-wholesale/">China Clothing Wholesale — Men's Apparel Supplier</a> · <a href="/menswear-wholesale-guide/">How to Buy Men's Clothing Wholesale from China</a> · <a href="/about/">About OFFCUT</a> · <a href="/shipping-returns/">Shipping &amp; Returns</a> · <a href="/zh/china-clothing-wholesale/">中国服装批发 · 男装批发哪里拿货</a> · <a href="/zh/about/">散批男装一手货源</a></p>
  {catnav}
  <ul>{links}</ul>
</div>
<script>try{{var n=document.getElementById('seoFallback');if(n&&window.requestAnimationFrame){{n.style.display='none';}}}}catch(e){{}}</script>
""".format(brand=esc(site_name), desc=esc(description), links=links, catnav=cat_nav_html("en"))

    source = source.replace('<script src="js/app.js"></script>',
                            '<script src="/js/data.js"></script>\n<script src="js/app.js"></script>')
    source = source.replace('<link rel="stylesheet" href="css/style.css">',
                            '<link rel="stylesheet" href="/css/style.css">')
    source = source.replace('<link rel="stylesheet" href="css/market.css">',
                            '<link rel="stylesheet" href="/css/market.css">')

    jsonld = [organization_jsonld(cfg, base), {
        "@context": "https://schema.org",
        "@type": "WebSite",
        "name": site_name,
        "url": base + "/",
        "publisher": {"@type": "Organization", "name": site_name, "url": base + "/"},
    }]
    head_extra = """<link rel="canonical" href="{0}/">
<meta property="og:type" content="website">
<meta property="og:site_name" content="{1}">
<meta property="og:title" content="{2}">
<meta property="og:description" content="{3}">
<meta property="og:url" content="{0}/">
<meta name="twitter:card" content="summary_large_image">
{4}
""".format(base, esc(site_name), esc(title), esc(description),
           "\n".join('<script type="application/ld+json">{0}</script>'.format(
               json.dumps(b, ensure_ascii=False).replace("</", "<\\/")) for b in jsonld))

    source = re.sub(r"<title>.*?</title>", "<title>{0}</title>".format(esc(title)), source, count=1, flags=re.S)
    source = re.sub(r'<meta name="description" content="[^"]*">',
                    '<meta name="description" content="{0}">'.format(esc(clip(description, 158))),
                    source, count=1)
    source = source.replace("</head>", head_extra + "</head>", 1)
    source = re.sub(r'(<main id="app">)', lambda m: m.group(1) + fallback, source, count=1)

    (out_dir / "index.html").write_text(source, encoding="utf-8")


def write_data_js(cfg, taxonomy, products, out_dir):
    payload = {
        "site": cfg["site"],
        "minPieces": int(cfg.get("order", {}).get("minPieces") or 100),
        "filters": {
            group: [item.get("key") for item in items if item.get("key")][:80]
            for group, items in taxonomy.items() if group in ("category", "style", "scene", "fabric", "color")
        },
        "products": [public_view(p) for p in products],
    }
    target = out_dir / "js" / "data.js"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text("/* 由 tools/build_static.py 生成的静态商品数据 */\nwindow.DEMO_DATA = " +
                      json.dumps(payload, ensure_ascii=False, indent=1) + ";\n", encoding="utf-8")


def public_view(product):
    """静态导出 = 访客视角：只含访客可见商品，价格仅公开价可见。"""
    fields = ("id", "zone", "slug", "title", "category", "gender", "style", "scene", "fabric",
              "colors", "sizeCode", "sizes", "totalStock", "measurements", "price", "originalRetail",
              "status", "images", "addedAt", "tags", "assetId", "listing", "audience", "leadTime",
              "materialNote", "coverImage", "visibility", "priceVisibility", "packRule",
              "minPerVariant", "priceTiers", "grade", "reason", "defectNote")
    data = {k: product[k] for k in fields if k in product}
    pv = product.get("priceVisibility") or ("public" if product.get("zone") == "tail" else "hidden")
    data["priceState"] = "public" if pv == "public" else ("login" if pv == "member" else "quote")
    if pv != "public":
        data.pop("price", None)
        data.pop("originalRetail", None)
        data["priceTiers"] = []
    return data


def write_sitemap(base, products, out_dir):
    today = date.today().isoformat()
    urls = []

    def entry(path, alternates=None, priority="0.6", changefreq="weekly"):
        alts = ""
        if alternates:
            alts = "".join('<xhtml:link rel="alternate" hreflang="{0}" href="{1}"/>'.format(h, u)
                           for h, u in alternates.items())
        urls.append(
            "<url><loc>{0}{1}</loc>{2}<lastmod>{3}</lastmod><changefreq>{4}</changefreq>"
            "<priority>{5}</priority></url>".format(base, path, alts, today, changefreq, priority))

    entry("/", {"en": base + "/", "zh-CN": base + "/zh/"}, "1.0", "daily")
    entry("/zh/", {"en": base + "/", "zh-CN": base + "/zh/"}, "1.0", "daily")
    entry("/collection/", {"en": base + "/collection/", "zh-CN": base + "/zh/collection/"}, "0.9", "daily")
    entry("/zh/collection/", {"en": base + "/collection/", "zh-CN": base + "/zh/collection/"}, "0.9", "daily")
    for cat_key, info in CATEGORY_PAGES.items():
        entry("/collection/{0}/".format(info["slug"]),
              {"en": base + "/collection/{0}/".format(info["slug"]),
               "zh-CN": base + "/zh/collection/{0}/".format(info["slug"])}, "0.85", "daily")
        entry("/zh/collection/{0}/".format(info["slug"]),
              {"en": base + "/collection/{0}/".format(info["slug"]),
               "zh-CN": base + "/zh/collection/{0}/".format(info["slug"])}, "0.85", "daily")
    entry("/china-clothing-wholesale/",
          {"en": base + "/china-clothing-wholesale/", "zh-CN": base + "/zh/china-clothing-wholesale/"}, "0.9", "daily")
    entry("/zh/china-clothing-wholesale/",
          {"en": base + "/china-clothing-wholesale/", "zh-CN": base + "/zh/china-clothing-wholesale/"}, "0.9", "daily")
    entry("/menswear-wholesale-guide/",
          {"en": base + "/menswear-wholesale-guide/", "zh-CN": base + "/zh/menswear-wholesale-guide/"}, "0.85", "weekly")
    entry("/zh/menswear-wholesale-guide/",
          {"en": base + "/menswear-wholesale-guide/", "zh-CN": base + "/zh/menswear-wholesale-guide/"}, "0.85", "weekly")
    entry("/about/",
          {"en": base + "/about/", "zh-CN": base + "/zh/about/"}, "0.7", "monthly")
    entry("/zh/about/",
          {"en": base + "/about/", "zh-CN": base + "/zh/about/"}, "0.7", "monthly")
    entry("/shipping-returns/",
          {"en": base + "/shipping-returns/", "zh-CN": base + "/zh/shipping-returns/"}, "0.7", "monthly")
    entry("/zh/shipping-returns/",
          {"en": base + "/shipping-returns/", "zh-CN": base + "/zh/shipping-returns/"}, "0.7", "monthly")
    entry("/deadstock/", {"en": base + "/deadstock/", "zh-CN": base + "/zh/deadstock/"}, "0.9", "daily")
    entry("/zh/deadstock/", {"en": base + "/deadstock/", "zh-CN": base + "/zh/deadstock/"}, "0.9", "daily")
    for p in products:
        pid = p["id"]
        entry("/p/{0}/".format(pid), {"en": base + "/p/{0}/".format(pid),
                                      "zh-CN": base + "/zh/p/{0}/".format(pid)}, "0.8")
        entry("/zh/p/{0}/".format(pid), {"en": base + "/p/{0}/".format(pid),
                                         "zh-CN": base + "/zh/p/{0}/".format(pid)}, "0.8")

    xml = ('<?xml version="1.0" encoding="UTF-8"?>\n'
           '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" '
           'xmlns:xhtml="http://www.w3.org/1999/xhtml">\n' + "\n".join(urls) + "\n</urlset>\n")
    (out_dir / "sitemap.xml").write_text(xml, encoding="utf-8")
    (out_dir / "robots.txt").write_text(
        "User-agent: *\nAllow: /\n\nSitemap: {0}/sitemap.xml\n".format(base), encoding="utf-8")


def write_headers(out_dir):
    (out_dir / "_headers").write_text(
        "/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n"
        "/css/*\n  Cache-Control: public, max-age=604800\n"
        "/js/*\n  Cache-Control: public, max-age=604800\n"
        "/products/*\n  Cache-Control: public, max-age=2592000\n"
        "/p/*\n  Cache-Control: public, max-age=600\n", encoding="utf-8")


def write_404(cfg, out_dir):
    body = """<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>404 — {0}</title><meta name="robots" content="noindex">
<link rel="stylesheet" href="/css/style.css"><style>{1}</style></head><body>
<div class="wrap" style="padding:90px 0"><h1>404</h1>
<p class="note">页面不存在或已下架。<a href="/">返回首页</a> · <a href="/collection/">批发款</a> · <a href="/deadstock/">尾货</a></p>
</div></body></html>""".format(esc(site_brand(cfg)), PAGE_CSS)
    (out_dir / "404.html").write_text(body, encoding="utf-8")


# ---------------------------------------------------------------- 主流程

def main():
    parser = argparse.ArgumentParser(description="导出静态店铺站点")
    parser.add_argument("--out", default="dist", help="输出目录（默认 dist）")
    parser.add_argument("--base-url", default="", help="站点根地址，如 https://shop.example.com")
    parser.add_argument("--source", choices=["db", "catalog", "seed"], default="db", help="数据来源")
    parser.add_argument("--export", action="store_true",
                        help="把当前数据库里的公开商品写成 data/catalog.json（提交进仓库后 CI 才能构建）")
    args = parser.parse_args()

    out_dir = (BASE_DIR / args.out).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    # 增量构建：覆盖同名文件，避免整目录删除
    shutil.copytree(SITE_DIR, out_dir, dirs_exist_ok=True)
    # 后台随站发布：/admin/ 连接同域名 /api（Cloudflare 兜底或店铺服务）
    for junk in ("_smoke.html",):
        (out_dir / junk).unlink(missing_ok=True)

    cfg = load_json(CONFIG_PATH)
    taxonomy = load_taxonomy()
    global I18N_LABELS
    I18N_LABELS = load_i18n_labels()
    products = read_products(args.source)
    # 静态站只导出访客可见款：注册专属款只经 API 下发，不进 SEO 页与公开快照
    products = [p for p in products if p.get("visibility") != "member"]
    # 站点根地址优先级：命令行 → 环境变量 → server/config.json 的 site.publicUrl → Cloudflare 部署地址
    base = (args.base_url
            or os.environ.get("SITE_BASE_URL")
            or (cfg.get("site", {}).get("publicUrl") or "")
            or os.environ.get("CF_PAGES_URL")
            or "").rstrip("/")
    if not base:
        print("警告：未提供站点根地址，canonical / sitemap 将是相对路径，搜索引擎会拒绝收录。")
        print("      请在 server/config.json 的 site.publicUrl 填写正式域名，或设置环境变量 SITE_BASE_URL。")

    # 图片：整目录复制，路径与前端 mediaUrl 的约定一致
    if PRODUCTS_DIR.exists():
        shutil.copytree(PRODUCTS_DIR, out_dir / "products", dirs_exist_ok=True)

    for product in products:
        pid = product["id"]
        for lang in LANGS:
            target = out_dir / ("zh/p/{0}".format(pid) if lang == "zh" else "p/{0}".format(pid))
            target.mkdir(parents=True, exist_ok=True)
            (target / "index.html").write_text(
                build_product_page(cfg, taxonomy, product, lang, base, products), encoding="utf-8")

    # 清掉已下架/已删除商品的旧页面
    keep = {p["id"] for p in products}
    for prefix in ("p", "zh/p"):
        folder = out_dir / prefix
        if not folder.is_dir():
            continue
        for child in folder.iterdir():
            if child.is_dir() and child.name not in keep:
                shutil.rmtree(child, ignore_errors=True)

    for lang in LANGS:
        for zone, slug in (("regular", "collection"), ("tail", "deadstock"), (None, "")):
            folder = ("zh/" if lang == "zh" else "") + (slug + "/" if slug else "")
            target = out_dir / folder
            target.mkdir(parents=True, exist_ok=True)
            (target / "index.html").write_text(
                build_list_page(cfg, taxonomy, products, lang, base, zone), encoding="utf-8")

    for lang in LANGS:
        for cat_key in CATEGORY_PAGES:
            folder = ("zh/collection/" if lang == "zh" else "collection/") + CATEGORY_PAGES[cat_key]["slug"] + "/"
            target = out_dir / folder
            target.mkdir(parents=True, exist_ok=True)
            (target / "index.html").write_text(
                build_category_page(cfg, taxonomy, products, lang, base, cat_key), encoding="utf-8")

    for lang in LANGS:
        folder = ("zh/" if lang == "zh" else "") + WHOLESALE_PAGE["slug"] + "/"
        target = out_dir / folder
        target.mkdir(parents=True, exist_ok=True)
        (target / "index.html").write_text(
            build_wholesale_page(cfg, taxonomy, products, lang, base), encoding="utf-8")

    for lang in LANGS:
        folder = ("zh/" if lang == "zh" else "") + GUIDE_PAGE["slug"] + "/"
        target = out_dir / folder
        target.mkdir(parents=True, exist_ok=True)
        (target / "index.html").write_text(
            build_guide_page(cfg, taxonomy, products, lang, base), encoding="utf-8")

    for lang in LANGS:
        for page, schema_type in ((ABOUT_PAGE, "AboutPage"), (POLICY_PAGE, "WebPage")):
            folder = ("zh/" if lang == "zh" else "") + page["slug"] + "/"
            target = out_dir / folder
            target.mkdir(parents=True, exist_ok=True)
            (target / "index.html").write_text(
                build_trust_page(cfg, lang, base, page, schema_type), encoding="utf-8")

    patch_index(cfg, taxonomy, products, base, out_dir)
    if args.export:
        CATALOG_PATH.parent.mkdir(parents=True, exist_ok=True)
        CATALOG_PATH.write_text(json.dumps(
            {"generatedAt": datetime.now().isoformat(timespec="seconds"),
             "products": [public_view(p) for p in products]},
            ensure_ascii=False, indent=1), encoding="utf-8")
        print("  已导出公开商品快照：{0}".format(CATALOG_PATH))

    write_data_js(cfg, taxonomy, products, out_dir)
    write_sitemap(base, products, out_dir)
    write_llms_txt(base, out_dir)
    write_headers(out_dir)
    write_404(cfg, out_dir)
    (out_dir / ".nojekyll").write_text("", encoding="utf-8")

    pages = 2 + 4 * 2 + len(products) * 2
    print("静态站已生成：{0}".format(out_dir))
    print("  商品 {0} 款 / 页面约 {1} 个 / 根地址 {2}".format(len(products), pages, base or "（未设置 --base-url）"))
    if not base:
        print("  提示：canonical 与 sitemap 需要正式域名，部署前请用 --base-url https://你的域名 重新生成。")


if __name__ == "__main__":
    sys.exit(main())
