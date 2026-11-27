# -*- coding: utf-8 -*-
"""
本地图片处理（Pillow）—— ComfyUI 不可用时的完整降级方案，也可作为其前后处理。

产出：
  {款号}_0.png  轮廓图（白底纯轮廓，前端「轮廓图」切换用）
  {款号}_1.jpg  白底主图（统一画布 + 可选水印）
  {款号}_2.jpg ... 其余序号原样规范化输出

全部操作只用 Pillow，不依赖 ComfyUI。
"""

import os
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

FONT_CANDIDATES = [
    "C:/Windows/Fonts/msyh.ttc",
    "C:/Windows/Fonts/simhei.ttf",
    "/System/Library/Fonts/PingFang.ttc",
    "/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc",
]


def _font(size):
    for path in FONT_CANDIDATES:
        if os.path.isfile(path):
            try:
                return ImageFont.truetype(path, size)
            except OSError:
                continue
    return ImageFont.load_default()


def _hex(color):
    color = (color or "#FFFFFF").lstrip("#")
    if len(color) == 3:
        color = "".join(c * 2 for c in color)
    return tuple(int(color[i:i + 2], 16) for i in (0, 2, 4))


def fit_canvas(img, cfg):
    """等比缩放并居中放到固定白底画布上。"""
    iw, ih = cfg["image"]["canvas"]
    bg = _hex(cfg["image"].get("background", "#FFFFFF"))
    work = img.convert("RGBA")
    margin = float(cfg["image"].get("margin", 0.06))
    fitted = ImageOps.contain(work, (max(1, round(iw * (1 - 2 * margin))),
                                     max(1, round(ih * (1 - 2 * margin)))), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (iw, ih), bg + (255,))
    x = (iw - fitted.width) // 2
    y = (ih - fitted.height) // 2
    canvas.alpha_composite(fitted, (x, y))
    return canvas.convert("RGB")



def add_watermark(img, cfg):
    if not cfg["image"].get("watermark", False):
        return img
    text = cfg["image"].get("watermarkText", "")
    out = img.copy()
    draw = ImageDraw.Draw(out)
    font = _font(max(16, img.width // 46))
    try:
        box = draw.textbbox((0, 0), text, font=font)
        tw, th = box[2] - box[0], box[3] - box[1]
    except Exception:
        tw, th = len(text) * 14, 20
    x = img.width - tw - 28
    y = img.height - th - 28
    draw.text((x, y), text, font=font, fill=(120, 116, 108, 255))
    return out


def make_outline(img, cfg):
    """由图片生成白底轮廓图。ComfyUI 可用时应改用其抠图 mask，效果更干净。"""
    threshold = int(cfg["image"].get("edgeThreshold", 28))
    gray = img.convert("L")
    edges = gray.filter(ImageFilter.FIND_EDGES)
    bw = edges.point(lambda p: 0 if p > threshold else 255)
    return Image.merge("RGB", (bw, bw, bw))


def save_main(img, out_dir, sku, seq, cfg):
    fmt = cfg["image"].get("outputFormat", "jpg").lower()
    quality = int(cfg["image"].get("jpegQuality", 92))
    name = "{}_{}.{}".format(sku, seq, "jpg" if fmt == "jpg" else fmt)
    path = os.path.join(out_dir, name)
    if fmt == "jpg":
        img.save(path, "JPEG", quality=quality, optimize=True)
    else:
        img.save(path, fmt.upper())
    return name


def save_outline(img, out_dir, sku, cfg):
    path = os.path.join(out_dir, "{}_0.png".format(sku))
    img.save(path, "PNG", optimize=True)
    return "{}_0.png".format(sku)


def process_one(raw_path, out_dir, sku, seq, cfg, comfy_result=None):
    """
    处理单张图片。
    comfy_result: 若 ComfyUI 已返回抠好的 PIL.Image（带 alpha），优先使用它。
    返回生成的相对文件名。
    """
    os.makedirs(out_dir, exist_ok=True)
    if comfy_result is not None and cfg["comfyui"].get("packshotOutput"):
        expected = tuple(cfg["image"]["canvas"])
        if comfy_result.size != expected:
            raise ValueError("ComfyUI 成品图尺寸不符合店铺设定")
        canvas = comfy_result.convert("RGB")
    elif comfy_result is not None:
        src = comfy_result.convert("RGBA")
        bounds = src.getchannel("A").getbbox()
        if not bounds:
            raise ValueError("ComfyUI 返回空的商品主体")
        canvas = fit_canvas(src.crop(bounds), cfg)
    else:
        with Image.open(raw_path) as original:
            canvas = fit_canvas(ImageOps.exif_transpose(original), cfg)

    main = add_watermark(canvas, cfg)
    main_name = save_main(main, out_dir, sku, seq, cfg)

    outline_name = None
    if seq == 1:
        outline = make_outline(canvas, cfg)
        outline_name = save_outline(outline, out_dir, sku, cfg)

    return {"main": main_name, "outline": outline_name, "seq": seq}
