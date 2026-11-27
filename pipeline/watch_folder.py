# -*- coding: utf-8 -*-
"""
嵌套文件夹上款流水线 —— 命令行入口（基于 assets.py 款式状态机）。

目录约定：
    pipeline/inbox/
      deadstock/            <- 顶层决定区域
        outerwear/coats/    <- 每一级子文件夹代表分类层级
          *.jpg
      collection/
        shirts/
          *.jpg

状态：draft（草稿）→ retouched（出图）→ ready（已审核）→ published（已发布）

常用：
  python pipeline/watch_folder.py --scan                 刷新扫描各级文件夹
  python pipeline/watch_folder.py --edit                编辑所有未编辑图片
  python pipeline/watch_folder.py --publish             上架所有已编辑图片（需后端在跑）
  python pipeline/watch_folder.py --all                 扫描 → 编辑 → 上架
  python pipeline/watch_folder.py --watch               持续监听（递归）并自动刷新
  python pipeline/watch_folder.py --edit --comfyui      强制走本机 ComfyUI 抠图
"""
import argparse
import os
import sys
import time

PIPELINE_DIR = os.path.dirname(os.path.abspath(__file__))
if PIPELINE_DIR not in sys.path:
    sys.path.insert(0, PIPELINE_DIR)

import assets  # noqa: E402
from admin_api import admin_post  # noqa: E402


def do_scan(cfg):
    r = assets.scan(cfg)
    print("[SCAN] {} styles ({} new) | draft {} / retouched {} / ready {} / published {}".format(
        r["stats"]["styles"], r["newCount"], r["stats"]["draft"], r["stats"]["retouched"],
        r["stats"]["ready"], r["stats"]["published"]))
    for n in r["tree"]:
        print("  {:<14} {:>3}  {}".format(n["name"], n["count"], n["byStatus"]))
    return r


def do_edit(cfg, ids, use_comfy):
    r = assets.retouch(cfg, ids=ids, use_comfy=use_comfy)
    print("[EDIT] {} images ({})".format(r["retouched"], r.get("engine", "-")))
    for f in r["failed"]:
        print("  [FAIL] {} : {}".format(f["styleId"], f["error"]))
    return r


def do_publish(cfg, ids):
    state = assets.load_state(cfg)
    targets = ids or [a["id"] for a in state["styles"].values()
                      if a["status"] == "ready" and not a.get("missing")]
    if not targets:
        print("[PUBLISH] nothing to publish")
        return
    products = assets.build_products(cfg, targets, state)
    url = cfg["publish"]["localApi"]
    print("[PUBLISH] {} pieces → {}".format(len(products), url))
    try:
        r = admin_post(url, {"products": products})
        print("  HTTP {} {}".format(r.status_code, r.text[:300]))
    except Exception as e:
        print("  [FAIL] {}".format(e))


def main():
    ap = argparse.ArgumentParser(description="嵌套文件夹上款流水线")
    ap.add_argument("--config", default=os.path.join(PIPELINE_DIR, "config.json"))
    ap.add_argument("--scan", action="store_true", help="刷新扫描各级文件夹")
    ap.add_argument("--retouch", "--edit", dest="edit", action="store_true", help="编辑未处理的图片")
    ap.add_argument("--publish", action="store_true", help="上架所有已审核商品")
    ap.add_argument("--all", action="store_true", help="扫描 → 编辑 → 上架")
    ap.add_argument("--watch", action="store_true", help="持续递归监听并自动刷新")
    ap.add_argument("--once", action="store_true", help="兼容旧参数：等价于 --scan")
    ap.add_argument("--comfyui", action="store_true", help="强制启用 ComfyUI")
    ap.add_argument("--ids", default="", help="逗号分隔的素材 ID")
    args = ap.parse_args()

    cfg = assets.load_config(args.config)
    ids = [x.strip() for x in args.ids.split(",") if x.strip()] or None
    use_comfy = True if args.comfyui else None

    if args.all:
        args.scan = args.edit = args.publish = True
    if args.once and not (args.edit or args.publish):
        args.scan = True
    if not (args.scan or args.edit or args.publish or args.watch):
        args.scan = True

    print("OFFCUT · upload pipeline")
    print("  inbox  : {}".format(assets.resolve(cfg, "inbox")))
    print("  outbox : {}".format(assets.resolve(cfg, "outbox")))
    print("  engine : {}\n".format("ComfyUI" if use_comfy else "Pillow / ComfyUI if enabled"))

    if args.scan:
        do_scan(cfg)
    if args.edit:
        do_edit(cfg, ids, use_comfy)
    if args.publish:
        do_publish(cfg, ids)
    if args.watch:
        inbox = assets.resolve(cfg, "inbox")
        try:
            from watchdog.observers import Observer
            from watchdog.events import FileSystemEventHandler

            class Handler(FileSystemEventHandler):
                def on_any_event(self, event):
                    if not event.is_directory:
                        do_scan(cfg)

            observer = Observer()
            observer.schedule(Handler(), inbox, recursive=True)
            observer.start()
            print("[WATCH] recursive, waiting for changes… (Ctrl+C to stop)")
            while True:
                time.sleep(cfg["watch"].get("pollSeconds", 3))
        except ImportError:
            print("[WATCH] watchdog not installed, polling instead")
            while True:
                time.sleep(cfg["watch"].get("pollSeconds", 3))
                do_scan(cfg)
        except KeyboardInterrupt:
            print("\nstopped")


if __name__ == "__main__":
    main()
