"""Authenticate operator CLI requests to the shop."""

import getpass
import os
from urllib.parse import urlsplit

import requests


def admin_post(url, payload, timeout=30):
    target = urlsplit(url)
    if target.scheme != "https" and not (target.scheme == "http" and target.hostname in ("127.0.0.1", "localhost", "::1")):
        raise ValueError("管理员请求须使用 HTTPS 或本机地址")
    password = os.environ.get("OFFCUT_ADMIN_PASSWORD") or getpass.getpass("OFFCUT 管理员密码：")
    with requests.Session() as session:
        login = session.post(f"{target.scheme}://{target.netloc}/api/admin/auth/login",
                             json={"role": "admin", "password": password}, timeout=10, allow_redirects=False)
        if login.status_code != 200:
            raise ValueError("无法登录店铺后台，请先在后台设置或核对管理员密码")
        return session.post(url, json=payload, timeout=timeout, allow_redirects=False)
