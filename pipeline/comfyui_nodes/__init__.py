"""Install this directory under ComfyUI/custom_nodes/offcut_listing."""
import base64
import io
import json
from urllib.request import Request, urlopen

import numpy as np
import torch
from PIL import Image


class OffcutCutout:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"image": ("IMAGE",), "model": ("STRING", {"default": "u2net"})}}

    RETURN_TYPES = ("IMAGE",)
    FUNCTION = "cutout"
    CATEGORY = "OFFCUT"

    def cutout(self, image, model):
        from rembg import new_session, remove

        if getattr(self, "model", None) != model:
            self.session = new_session(model)
            self.model = model
        pixels = (image[0].cpu().numpy().clip(0, 1) * 255).astype(np.uint8)
        result = remove(Image.fromarray(pixels).convert("RGB"), session=self.session).convert("RGBA")
        return (torch.from_numpy(np.asarray(result).astype(np.float32) / 255).unsqueeze(0),)


class OffcutListing:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {
            "image": ("IMAGE",),
            "prompt": ("STRING", {"multiline": True}),
            "model": ("STRING", {"default": "qwen-local"}),
            "endpoint": ("STRING", {"default": "http://127.0.0.1:8080/v1/chat/completions"}),
        }}

    RETURN_TYPES = ()
    OUTPUT_NODE = True
    FUNCTION = "draft"
    CATEGORY = "OFFCUT"

    def draft(self, image, prompt, model, endpoint):
        pixels = (image[0].cpu().numpy().clip(0, 1) * 255).astype(np.uint8)
        stream = io.BytesIO()
        Image.fromarray(pixels).convert("RGB").save(stream, "JPEG", quality=90)
        payload = {
            "model": model,
            "stream": False,
            "response_format": {"type": "json_object"},
            "messages": [{"role": "user", "content": [
                {"type": "text", "text": prompt},
                {"type": "image_url", "image_url": {
                    "url": "data:image/jpeg;base64," + base64.b64encode(stream.getvalue()).decode("ascii"),
                }},
            ]}],
        }
        req = Request(endpoint, data=json.dumps(payload).encode("utf-8"),
                      headers={"Content-Type": "application/json"})
        with urlopen(req, timeout=165) as response:
            result = json.load(response)["choices"][0]["message"]["content"]
        return {"ui": {"text": [result]}}


NODE_CLASS_MAPPINGS = {"OffcutListing": OffcutListing, "OffcutCutout": OffcutCutout}
