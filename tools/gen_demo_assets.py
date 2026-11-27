# -*- coding: utf-8 -*-
"""
生成「款 / 颜色 / 图片」三层结构的演示原图。

目录：
  pipeline/inbox/
    collection/shirts/RG-1001-oxford-shirt/white/01.jpg 02.jpg
    collection/shirts/RG-1001-oxford-shirt/navy/01.jpg
    ...
    deadstock/dresses/DS-2001-slip-dress/ivory/01.jpg

文件名只用序号（01.jpg / 02.jpg），颜色由文件夹名决定。
用法：
  python tools/gen_demo_assets.py            # 生成
  python tools/gen_demo_assets.py --clean    # 先清空 inbox 再生成
"""
import argparse
import os
import shutil

from PIL import Image, ImageDraw, ImageFont

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INBOX = os.path.join(BASE, "pipeline", "inbox")

PALETTE = {
    "white": ((239, 237, 230), (250, 249, 245)),
    "ivory": ((232, 226, 212), (247, 244, 236)),
    "navy": ((46, 63, 92), (236, 238, 242)),
    "light_grey": ((198, 201, 198), (244, 244, 242)),
    "black": ((58, 58, 56), (236, 234, 228)),
    "indigo": ((63, 90, 122), (234, 238, 244)),
    "oat": ((214, 199, 172), (248, 244, 234)),
    "stone_grey": ((138, 143, 140), (242, 242, 240)),
    "fog_grey": ((154, 163, 162), (238, 236, 230)),
    "caramel": ((169, 113, 63), (240, 232, 218)),
    "brick_red": ((168, 73, 58), (244, 234, 230)),
}

# (目录, 颜色, 图片序号, 版型)
FILES = [
    ("collection/shirts/RG-1001-oxford-shirt", "white", "01", "upper"),
    ("collection/shirts/RG-1001-oxford-shirt", "white", "02", "upper"),
    ("collection/shirts/RG-1001-oxford-shirt", "navy", "01", "upper"),
    ("collection/shirts/RG-1001-oxford-shirt", "light_grey", "01", "upper"),
    ("collection/blazers/RG-1003-wool-blazer", "navy", "01", "upper"),
    ("collection/blazers/RG-1003-wool-blazer", "black", "01", "upper"),
    ("collection/trousers/RG-1004-straight-denim", "indigo", "01", "trousers"),
    ("deadstock/dresses/DS-2001-slip-dress", "ivory", "01", "dresses"),
    ("deadstock/knitwear/DS-2002-crewneck", "oat", "01", "upper"),
]

FONT_CANDIDATES = ["C:/Windows/Fonts/arial.ttf", "C:/Windows/Fonts/msyh.ttc",
                   "/System/Library/Fonts/Helvetica.ttc",
                   "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"]


def font(size):
    for p in FONT_CANDIDATES:
        if os.path.isfile(p):
            try:
                return ImageFont.truetype(p, size)
            except OSError:
                pass
    return ImageFont.load_default()


def garment(draw, kind, color, w, h):
    cx, top = w // 2, int(h * 0.17)
    if kind == "dresses":
        pts = [(cx - 80, top), (cx - 120, top + 20), (cx - 150, top + 80),
               (cx - 110, top + 110), (cx - 95, top + 190), (cx - 175, h - 60),
               (cx + 175, h - 60), (cx + 95, top + 190), (cx + 110, top + 110),
               (cx + 150, top + 80), (cx + 120, top + 20), (cx + 80, top)]
    elif kind == "trousers":
        pts = [(cx - 92, top), (cx + 92, top), (cx + 102, h - 60),
               (cx + 26, h - 60), (cx, top + 250), (cx - 26, h - 60), (cx - 102, h - 60)]
    else:
        pts = [(cx - 82, top), (cx - 124, top + 18), (cx - 168, top + 78),
               (cx - 130, top + 118), (cx - 100, top + 88), (cx - 100, h - 92),
               (cx + 100, h - 92), (cx + 100, top + 88), (cx + 130, top + 118),
               (cx + 168, top + 78), (cx + 124, top + 18), (cx + 82, top)]
    draw.polygon(pts, fill=color)
    ink = (40, 38, 34)
    draw.line([(cx - 82, top), (cx, top + 48), (cx + 82, top)], fill=ink, width=5)
    draw.line([(cx, top + 48), (cx, h - 96)], fill=ink, width=3)
    if kind != "trousers":
        draw.rectangle([(cx - 132, top + 214), (cx - 70, top + 240)], outline=ink, width=3)
        draw.rectangle([(cx + 70, top + 214), (cx + 132, top + 240)], outline=ink, width=3)


def make(path, color_key, code, seq, kind):
    w, h = 900, 1200
    fg, bg = PALETTE.get(color_key, ((160, 160, 155), (240, 240, 236)))
    img = Image.new("RGB", (w, h), bg)
    d = ImageDraw.Draw(img)
    for x in range(0, w, 90):
        d.line([(x, 0), (x, h)], fill=(222, 218, 208), width=1)
    for y in range(0, h, 90):
        d.line([(0, y), (w, y)], fill=(222, 218, 208), width=1)
    d.text((34, 30), "{} / {} / {}".format(code, color_key.upper(), seq), fill=(120, 116, 108), font=font(24))
    d.text((34, h - 58), "OFFCUT", fill=(120, 116, 108), font=font(22))
    garment(d, kind, fg, w, h)
    d.rectangle([(0, 0), (w - 1, h - 1)], outline=(200, 196, 186), width=2)
    img.save(path, "JPEG", quality=88)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--clean", action="store_true", help="先清空 inbox（保留 README）")
    args = ap.parse_args()

    if args.clean and os.path.isdir(INBOX):
        for name in os.listdir(INBOX):
            p = os.path.join(INBOX, name)
            if p.endswith("README.txt"):
                continue
            if os.path.isdir(p):
                shutil.rmtree(p)
            else:
                os.remove(p)
        print("已清空 inbox")

    for folder, color, seq, kind in FILES:
        d = os.path.join(INBOX, *folder.split("/"), color)
        os.makedirs(d, exist_ok=True)
        code = folder.split("/")[-1].split("-")[0] + "-" + folder.split("/")[-1].split("-")[1]
        make(os.path.join(d, seq + ".jpg"), color, code.upper(), seq, kind)
        print("已生成", os.path.join(folder, color, seq + ".jpg"))

    styles = len({f[0] for f in FILES})
    colors = len({(f[0], f[1]) for f in FILES})
    print("\n共 {} 个款 / {} 个颜色 / {} 张图".format(styles, colors, len(FILES)))


if __name__ == "__main__":
    main()
