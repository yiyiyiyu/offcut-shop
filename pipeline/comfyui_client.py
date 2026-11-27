# -*- coding: utf-8 -*-
"""
ComfyUI API 客户端 —— 把本机 ComfyUI 的抠图工作流接进上新流水线。

调用链：
  /upload/image  上传原图到 ComfyUI input 目录
  /prompt        提交工作流（把 LoadImage 节点的 image 换成上传后的文件名）
  /history/{id}  轮询直到完成
  /view          取回输出图（建议输出带 alpha 的 PNG，便于合成白底）

工作流模板见 workflows/remove_bg_api.json。默认使用随项目提供的 OffcutCutout。
如需使用其他抠图节点，可替换为本机导出的 API 工作流。
脚本会遍历所有 LoadImage 节点自动注入图片名，不依赖固定的节点编号。

本机没装 ComfyUI 或没装抠图节点时，调用方会自动降级到
image_processor.py 的 Pillow 方案，整条链路照样跑通。
"""

import io
import json
import mimetypes
import os
import time
import uuid

import requests
from PIL import Image

PLACEHOLDER = "__INPUT_IMAGE__"


class ComfyUIError(Exception):
    pass


class ComfyUIClient:
    def __init__(self, cfg, pipeline_dir):
        c = cfg["comfyui"]
        self.base = "http://{}:{}".format(c.get("host", "127.0.0.1"), c.get("port", 8188))
        self.poll = float(c.get("pollIntervalSec", 1.0))
        self.timeout = float(c.get("timeoutSec", 180))
        self.workflow_path = os.path.normpath(os.path.join(pipeline_dir, cfg["paths"]["workflow"]))
        self.client_id = str(uuid.uuid4())
        self.session = requests.Session()

    def available(self):
        try:
            r = self.session.get(self.base + "/system_stats", timeout=3)
            return r.status_code == 200
        except requests.RequestException:
            return False

    def busy(self):
        """队列里是否还有任务在跑（含卡住的旧任务）。"""
        try:
            r = self.session.get(self.base + "/queue", timeout=5)
            if r.status_code != 200:
                return False
            data = r.json()
            return bool(data.get("queue_running") or data.get("queue_pending"))
        except requests.RequestException:
            return False

    def load_workflow(self):
        with open(self.workflow_path, "r", encoding="utf-8") as f:
            return json.load(f)

    def _inject_image(self, prompt, image_name):
        """替换工作流中标记为商品原图的输入。"""
        injected = 0
        for node in prompt.values():
            if not isinstance(node, dict):
                continue
            inputs = node.get("inputs", {})
            if inputs.get("image") == PLACEHOLDER:
                inputs["image"] = image_name
                injected += 1
        if injected == 0:
            raise ComfyUIError("工作流里没有找到 LoadImage 节点，请检查 {}".format(self.workflow_path))
        return prompt

    def upload(self, image_path):
        with open(image_path, "rb") as f:
            name = uuid.uuid4().hex + os.path.splitext(image_path)[1]
            files = {"image": (name, f, mimetypes.guess_type(image_path)[0] or "application/octet-stream")}
            data = {"overwrite": "false", "type": "input"}
            r = self.session.post(self.base + "/upload/image", files=files, data=data, timeout=30)
        if r.status_code != 200:
            raise ComfyUIError("上传失败 {}：{}".format(r.status_code, r.text[:200]))
        return r.json().get("name") or os.path.basename(image_path)

    def submit(self, prompt):
        r = self.session.post(
            self.base + "/prompt",
            json={"prompt": prompt, "client_id": self.client_id},
            timeout=30,
        )
        if r.status_code != 200:
            raise ComfyUIError("提交工作流失败 {}：{}".format(r.status_code, r.text[:300]))
        prompt_id = r.json().get("prompt_id")
        if not prompt_id:
            raise ComfyUIError("ComfyUI 未返回任务编号")
        return prompt_id

    def wait(self, prompt_id):
        deadline = time.time() + self.timeout
        while time.time() < deadline:
            try:
                r = self.session.get(self.base + "/history/" + prompt_id, timeout=10)
            except requests.RequestException as e:
                raise ComfyUIError("查询历史失败：{}".format(e))
            if r.status_code == 200:
                hist = r.json()
                if prompt_id in hist:
                    entry = hist[prompt_id]
                    status = (entry.get("status") or {}).get("status_str", "")
                    if status == "error":
                        raise ComfyUIError("ComfyUI 执行出错：{}".format(
                            (entry.get("status") or {}).get("messages", "")))
                    return entry
            time.sleep(self.poll)
        raise ComfyUIError("等待 ComfyUI 出图超时（{}s）".format(self.timeout))

    @staticmethod
    def _first_image(outputs):
        for node_out in outputs.values():
            images = node_out.get("images") if isinstance(node_out, dict) else None
            if images:
                return images[0]
        raise ComfyUIError("工作流没有输出图片，请检查是否接了 SaveImage 节点")

    def fetch_image(self, info):
        params = {
            "filename": info.get("filename", ""),
            "subfolder": info.get("subfolder", ""),
            "type": info.get("type", "output"),
        }
        r = self.session.get(self.base + "/view", params=params, timeout=30)
        if r.status_code != 200:
            raise ComfyUIError("取回图片失败 {}".format(r.status_code))
        return Image.open(io.BytesIO(r.content)).convert("RGBA")

    def run_listing(self, image_path, prompt_text, cfg):
        options = cfg["comfyui"]
        path = os.path.join(os.path.dirname(self.workflow_path), options["listingWorkflow"])
        with open(path, encoding="utf-8") as f:
            prompt = json.load(f)
        node_id = str(options.get("listingOutputNode", "2"))
        inputs = prompt[node_id]["inputs"]
        inputs["prompt"] = prompt_text
        if options.get("listingModel"):
            inputs["model"] = options["listingModel"]
        if options.get("listingEndpoint"):
            inputs["endpoint"] = options["listingEndpoint"]
        self._inject_image(prompt, self.upload(image_path))
        result = self.wait(self.submit(prompt)).get("outputs", {}).get(node_id, {}).get("text")
        if isinstance(result, list) and result:
            result = result[0]
        if not isinstance(result, str):
            raise ComfyUIError("文案工作流未在输出节点返回 text")
        return json.loads(result)

    def run(self, image_path):
        """完整跑一次，返回带 alpha 的抠图结果 PIL.Image。"""
        if not self.available():
            raise ComfyUIError("ComfyUI 未启动（{}）".format(self.base))
        name = self.upload(image_path)
        prompt = self._inject_image(self.load_workflow(), name)
        pid = self.submit(prompt)
        entry = self.wait(pid)
        info = self._first_image(entry.get("outputs", {}))
        return self.fetch_image(info)
