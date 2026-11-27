# 05 · 静态目录站与 SEO 上线

把店铺导出成纯静态站点，托管到 Cloudflare Pages，让商品页能被搜索引擎收录。
静态站只做「展示 + 询盘入口」，下单、后台、议价仍在本地服务里跑（见 `README.md`）。

## 为什么不用 GitHub Pages

| 项 | 说明 |
|---|---|
| 私有仓库 | GitHub Pages 对私有仓库需要 Pro 订阅；Cloudflare Pages 免费支持私有仓库 |
| 后端 | Pages 只能托管静态文件，`server/app.py`（Python + SQLite + 上传 + webhook）跑不了 |
| 构建 | Cloudflare Pages 自带构建环境（含 Python 3），可直接执行本仓库的构建命令 |

## 数据从哪来

```
本地数据库 server/offcut.sqlite3   （含账号/订单，绝不入库）
        │  python tools/build_static.py --export
        ▼
data/catalog.json                  （公开快照，提交进仓库；批发款不含价格）
products/<类目>/<SKU>/<颜色>/*.jpg  （商品图，提交进仓库）
        │  CI 执行 python tools/build_static.py
        ▼
dist/                              （静态站，不入库）
```

构建时的数据优先级：**本地数据库 → `data/catalog.json` → `server/products.seed.json`**。
本地有数据库时用数据库（最新库存），CI 上没有数据库时用快照。

## 本地生成并预览

```bash
python tools/build_static.py --base-url https://shop.example.com --export
python -m http.server 8830 -d dist
# 打开 http://127.0.0.1:8830/p/RG-A188A0/
```

产物结构：

```
dist/
├── index.html            首页（单页应用 + 静态兜底列表）
├── p/<SKU>/index.html    英文商品页
├── zh/p/<SKU>/index.html 中文商品页
├── collection/           批发款列表
├── deadstock/            尾货列表
├── zh/…                  中文列表 / 首页
├── sitemap.xml  robots.txt  404.html  _headers  .nojekyll
├── css/ js/ img/         （含 js/data.js：静态商品数据）
└── products/…            商品图片
```

每个商品页都有独立 `<title>`、`description`、canonical、hreflang（en / zh-CN）、
Open Graph 与 JSON-LD（`Product` + `BreadcrumbList`；尾货带 `offers` 价格）。

## 部署到 Cloudflare Pages

1. 打开 <https://dash.cloudflare.com/?to=/:account/pages> → **Create a project** → **Connect to Git**；
2. 选择仓库 `offcut-shop`（首次需要授权 Cloudflare 读私有仓库）；
3. 构建设置：

   | 字段 | 值 |
   |---|---|
   | Framework preset | None |
   | Build command | `python tools/build_static.py` |
   | Build output directory | `dist` |
   | 环境变量 `SITE_BASE_URL` | `https://你的域名`（先用 `https://<项目名>.pages.dev` 也能跑，绑好域名后再改） |
   | 环境变量 `PYTHON_VERSION` | `3.11`（可选，构建镜像默认已带 Python 3） |

4. **Save and Deploy**。首次构建约 1 分钟，完成后得到 `https://<项目名>.pages.dev`。

### 照着点（Cloudflare 后台，界面是英文）

> 2026-11 起 Cloudflare 把 Pages 合并进了 Workers：`Create application` 弹窗默认是 Workers 流程，
> **Pages 在弹窗底部的小链接 `Continue to Pages` 里**。本仓库的构建方式（自定义命令 + 输出目录）走 Pages 最省事。

1. 打开 <https://dash.cloudflare.com>，登录（没有账号用邮箱注册，免费，不用买套餐）。
2. 左侧 **Workers & Pages** → 右上角 **Create application**。
3. 弹窗 **Make something new** 里，点最底部那行小字 **Continue to Pages**。
   （若只想先看一眼效果，可以点 **Upload your static files**，直接把本地 `dist` 文件夹拖进去，
   30 秒出链接；但以后每次改商品都要手动重传，不做自动更新。）
4. 进入 Pages 后点 **Connect to Git**；首次会要求授权 GitHub：**Connect GitHub** →
   弹窗选 **Only select repositories** → 勾 `offcut-shop` → **Install & Authorize**。
5. 选中 `offcut-shop` → **Begin setup**。
6. **Project name** 填 `offcut-shop`（决定 `offcut-shop.pages.dev`，填了不能改）；
   **Production branch** 选 `main`。
7. 展开 **Build settings**：

   | 字段 | 填什么 |
   |---|---|---|
   | Framework preset | `None` |
   | Build command | `python tools/build_static.py` |
   | Build output directory | `dist` |
   | Root directory | 留空 |

8. 同页 **Environment variables (advanced)**，加一条：

   | 变量名 | 值 |
   |---|---|
   | `PYTHON_VERSION` | `3.11` |

   站点自身地址不必配环境变量：写在 `server/config.json` 的 `site.publicUrl` 里（随仓库走，
   换域名只改这一行）。优先级：`--base-url` → `SITE_BASE_URL` → `site.publicUrl` → `CF_PAGES_URL`。
   若都不填，canonical 会退化成相对路径，搜索引擎会拒绝收录，构建日志里会有警告。

9. 点 **Save and Deploy**，等 1–2 分钟，出现 *Success: Your site was deployed* 即完成。
10. 自检：`https://offcut-shop.pages.dev/p/RG-A188A0/` 有图有描述；
    `https://offcut-shop.pages.dev/sitemap.xml` 里每个商品两条（英文 + 中文）。

### 常见报错怎么查

| 现象 | 原因 | 处理 |
|---|---|---|
| 构建失败，日志 `python: command not found` | 镜像没选 Python 版本 | 加环境变量 `PYTHON_VERSION=3.11`，重新部署 |
| 部署成功但打开是 404 | 输出目录填错 | Build output directory 必须是 `dist` |
| 首页能开，商品页 404 | 仓库里没有 `data/catalog.json` | 本地 `--export` 后提交再推 |
| 图片全是空白 | `products/` 没提交 | `git add products` |
| 改了商品线上没变 | 忘了更新快照 | `--export` → 提交 → 推送（自动重建） |

绑定自有域名：项目 → **Custom domains** → 添加域名，按提示在 DNS 加 CNAME；
Cloudflare 会自动签发证书（HTTPS）。

## 上新后如何更新线上

商品数据在本地数据库里，静态站是快照，所以每次改完商品要同步一次：

```bash
python tools/build_static.py --base-url https://你的域名 --export   # 导出快照并本地自检
git add data/catalog.json products
git commit -m "更新商品快照"
git push
```

Cloudflare Pages 检测到推送会自动重建（约 1 分钟）。
`git add products` 是为了让新图片一起上线——图片不进仓库，线上就是空图。

> 图片体积提示：目前商品图共约 2 MB。超过 200 MB 后建议把 `products/` 迁到对象存储
> （Cloudflare R2 / 阿里云 OSS），构建时把图片地址改成 CDN 前缀。

## 搜索引擎收录清单

1. **Google Search Console**：添加资源（域名或 `<项目>.pages.dev`）→ 验证 →
   Sitemaps 提交 `https://你的域名/sitemap.xml`；
2. **Bing Webmaster Tools**：同样提交 sitemap（可直接从 GSC 导入）；
3. **百度搜索资源平台**：面向国内客户时提交，验证方式选 HTML 文件或 CNAME；
4. 用 **Rich Results Test** 检查商品页 JSON-LD 是否被识别为 Product；
5. 首次收录通常 3–14 天，可用 `site:你的域名` 自查；新站建议先在外链平台留 2–3 个入口。

SEO 已内置：真路径（无 `#`）、双语 hreflang、canonical、图片 `alt`、结构化数据、
`robots.txt`、`sitemap.xml`，以及每页唯一的标题与描述。

## 静态站的边界

| 能 | 不能 |
|---|---|
| 浏览批发款与尾货、看图、看库存与尺码 | 登录、下单、付款 |
| 加入询盘清单（存浏览器本地） | 询盘进数据库、后台报价 |
| 被搜索引擎收录、分享链接有预览图 | 上架/改价（需本地服务或后续接后端） |

需要「询盘直接到达你手上」时，把商品页的 CTA 换成第三方表单
（Formspree、飞书表单）或 WhatsApp / 邮箱链接即可，无需后端。

## 以后要做真独立站

静态站可以继续保留做 SEO 门面，交易放到独立服务（见 README 的部署章节）。
届时需要：长驻服务器或 PaaS、Postgres（或挂持久盘的 SQLite）、对象存储、环境变量密钥、
域名与备案（服务器在中国大陆时）、收款主体（Stripe 不支持中国大陆主体，可用 Airwallex / PingPong 或先只开电汇）。
