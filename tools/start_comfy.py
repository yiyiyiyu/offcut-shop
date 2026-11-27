"""Start the installed local ComfyUI only when the configured endpoint is down."""

import json
import os
import subprocess
import tempfile
import time
from pathlib import Path
from urllib.error import URLError
from urllib.request import urlopen


def main():
    project = Path(__file__).resolve().parents[1]
    config = json.loads((project / "pipeline" / "config.json").read_text(encoding="utf-8"))["comfyui"]
    host, port = config["host"], int(config["port"])
    if not config.get("enabled") or host not in ("127.0.0.1", "localhost"):
        return
    url = f"http://{host}:{port}/system_stats"

    def ready():
        try:
            with urlopen(url, timeout=1) as response:
                return response.status == 200
        except (URLError, OSError):
            return False

    if ready():
        return

    install = Path(os.environ.get("OFFCUT_COMFY_HOME") or r"E:\ComfyUI-Installs\ComfyUI\ComfyUI")
    interpreter = install / ".venv" / "Scripts" / "python.exe"
    if not interpreter.is_file() or not (install / "main.py").is_file():
        print("ComfyUI installation not found. Start it from ComfyUI Desktop.")
        return
    runtime = Path(tempfile.gettempdir()) / "offcut-comfyui-runtime"
    for name in ("custom_nodes", "input", "output", "temp", "user", "models"):
        (runtime / name).mkdir(parents=True, exist_ok=True)
    args = [
        str(interpreter), "-B", "main.py", "--listen", "127.0.0.1", "--port", str(port),
        "--disable-auto-launch", "--base-directory", str(runtime),
        "--disable-fast-disk", "--disable-dynamic-vram",
        "--extra-model-paths-config", str(project / "pipeline" / "workflows" / "comfy_shared_paths.yaml"),
    ]
    with (runtime / "comfy.log").open("ab") as log:
        process = subprocess.Popen(
            args, cwd=install, stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT,
            creationflags=subprocess.CREATE_NO_WINDOW | subprocess.CREATE_NEW_PROCESS_GROUP,
        )
    print("Starting local ComfyUI...", flush=True)
    deadline = time.monotonic() + 35
    while time.monotonic() < deadline and process.poll() is None:
        if ready():
            print(f"ComfyUI ready at http://127.0.0.1:{port}")
            return
        time.sleep(0.5)
    print(f"ComfyUI is not ready. See {runtime / 'comfy.log'}")


if __name__ == "__main__":
    main()
