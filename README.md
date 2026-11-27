# OFFCUT · Apparel wholesale and one-off stock

Run `startShop.bat` on the machine hosting the shop.

- Storefront [http://127.0.0.1:8787/](http://127.0.0.1:8787/). The catalogue is public. Guests can build a selection, then sign in to submit an enquiry or place an order.
- Operations desk [http://127.0.0.1:8787/admin/](http://127.0.0.1:8787/admin/). Configure the `admin` account on the host computer the first time. `startShop.bat --set-admin-password` resets the administrator password locally.
- In the operations desk, deleting a product hides it from the catalogue and the default product list while retaining its order history. Recover it from the deleted-status filter. Draft deletion retains source images and can be undone under deleted drafts.

## Sales flows

1. **Wholesale.** The buyer selects styles, sizes, colours and quantities, and submits company and destination details. The operator sets a total, currency and terms in the enquiry. The quote expires after seven days. The buyer reviews it, accepts it and pays through an available checkout method. Quote terms should include freight, delivery terms, lead time and applicable taxes. Accepting a quote creates an order and does not automatically deduct wholesale stock.
2. **One-off stock.** Deadstock is allocated per piece and is ordered through the same enquiry as wholesale: there is no instant buy button. Every order has a minimum quantity (100 pieces by default, editable under **运营概览 → 订单设置**); a deadstock piece must therefore travel with a wholesale order. The buyer can edit quantities and styles while an enquiry is quoted or under negotiation, which withdraws the old quote and asks the operator to re-quote.
3. **Operations.** The dashboard shows currently available products, open enquiries and unpaid orders; both the storefront and the operations desk refresh every second. Product publication still requires review. On paid orders, staff can record carrier and tracking details.
4. **Data.** Products, quotes, orders, accounts and sessions stay in `server/offcut.sqlite3`. Back it up before upgrades. Existing visibility, catalog prices and pictures are preserved. Drafts and original/generated images remain in `pipeline/styles.json`, `pipeline/inbox/` and `pipeline/outbox/`.

The public category-led discovery follows patterns from [Faire’s apparel catalogue](https://www.faire.com/en-gb/category/Women/subcategory/Apparel). The procurement form and quote history take cues from [Alibaba.com’s RFQ workflow](https://seller.alibaba.com/learningcenter/content/detail/PX2U9ID5.htm). OFFCUT has its own layout and transaction rules.

## Payment configuration

Set environment variables on the host or in its service configuration. Keep real credentials outside this repository. Use a public HTTPS domain with a reverse proxy preserving the original Host, enable `OFFCUT_SECURE_COOKIES=1`, and restart the shop. Start with test credentials and validate a real sandbox transaction before using production credentials.

| Variable | Purpose |
|---|---|
| `OFFCUT_PUBLIC_URL` | Bare HTTPS origin used for payment returns, for example `https://shop.example.com` |
| `OFFCUT_STRIPE_KEY` | Stripe secret API key |
| `OFFCUT_STRIPE_WEBHOOK_SECRET` | Stripe endpoint signing secret |
| `OFFCUT_PAYPAL_CLIENT_ID`, `OFFCUT_PAYPAL_SECRET` | PayPal application credentials |
| `OFFCUT_PAYPAL_MODE` | Sandbox by default. Use `live` only with live credentials |
| `OFFCUT_TAIL_SHIPPING_MINOR` | Flat shipping charge for one-off stock, in minor currency units. Unset or zero means free shipping |
| `OFFCUT_BANK_INSTRUCTIONS` | Bank recipient and remittance instructions shown to buyers with a pending T/T order, both for wholesale quotes and one-off stock |

- **Stripe.** Register `POST /api/webhooks/stripe` for `checkout.session.completed`, `checkout.session.async_payment_succeeded`, and `checkout.session.expired`. The server checks the raw-body signature, order, currency, amount and paid status. Only card checkout is explicitly enabled. Wallet display depends on the Stripe account and buyer eligibility. A browser return does not settle an order. [Stripe Checkout](https://docs.stripe.com/payments/checkout) · [Webhook signatures](https://docs.stripe.com/webhooks/signature)
- **PayPal.** The browser returns with the local order reference, then the signed-in buyer’s session requests server-side capture. The buyer can retry checking a payment from their account. This integration checks the provider’s completed capture, reference, currency and amount. No PayPal webhook is configured; if the buyer closes the approval flow, reconcile from the order screen before fulfillment. Uncaptured reservations expire after 45 minutes; payment attempts with uncertain capture results stay reserved for review. [PayPal Orders API](https://developer.paypal.com/api/orders/v2)
- **Bank transfer.** The buyer pays outside the site using the order number as reference. Staff compare actual funds, currency and remittance reference with the invoice before recording the payment. The funds are not verified by an automated bank integration.
- **Currency and shipping.** Current catalogue values are CNY. The PayPal interface is enabled only for the currencies allowed by this implementation and supported by the merchant account. It can be used on eligible foreign-currency quotes. Changing the catalogue currency is a data migration; changing its label does not convert prices. Shipping is quoted together with the enquiry; no automatic duties, tax, destination restrictions or carrier rates are calculated.
- **Operations.** Refunds and payment disputes are managed in the provider dashboards. Email verification, email notifications and account recovery for customers are not connected. Legacy demo-payment and data-reset endpoints have been removed.

## Static catalogue (hosting, SEO)

`tools/build_static.py` exports the catalogue as a static site for Cloudflare Pages, so product pages get real URLs
(`/p/<SKU>/`), per-page titles, hreflang, Open Graph and Product JSON-LD, plus `sitemap.xml` and `robots.txt`.

```bash
python tools/build_static.py --base-url https://shop.example.com --export
python -m http.server 8830 -d dist
```

`--export` writes the public snapshot `data/catalog.json`; commit it together with `products/` so the CI build
(which has no local database) can render the same catalogue. Step-by-step hosting and Search Console setup:
[docs/05-静态站与SEO上线.md](docs/05-静态站与SEO上线.md).

## Product media

In **上架商品**, the listing editor creates a style directly: choose wholesale or one-off stock, pick category, style and scene, add colour groups and upload (or drag/paste) their images, set per-size stock, generate the title and description with the configured vision model, then save a draft or publish. Images are stored under `products/<category>/<SKU>/<colour>/`. Re-opening a style from **商品管理 → 编辑** loads it back into the same editor.

The folder pipeline is still available as a CLI for batch work: `pipeline/assets.py --scan --retouch --publish` reads `pipeline/inbox/collection/类别/款号/颜色/` for wholesale and `pipeline/inbox/deadstock/类别/款号/颜色/` for one-off stock, and `pipeline/watch_folder.py --watch` runs it continuously. Put the main image directly under its colour folder and name it `01.jpg`. Extra folders under a colour can organize detail shots. Unknown colour folder names are reported in the workbench. New photos only change the draft until it is reviewed and published.

The desktop packshot workflow is `E:\Comfy-Desktop\json\05_offcut_product_packshot.json`; the site uses `pipeline/workflows/product_packshot_api.json` against local ComfyUI at `127.0.0.1:8188`. Each colour has an independent 1200×1600 main image and gallery. The installed BiRefNet model lives in ComfyUI’s shared `models/background_removal/` directory. The existing ImageGen editorial photograph is `site/img/editorial-rail.webp`.
