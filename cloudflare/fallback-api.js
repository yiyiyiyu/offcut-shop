// OFFCUT fallback API v4 hardened (Cloudflare Worker + D1) — rebuilt 2026-12-09 on the
// post-upgrade production code (featured/AI/staff/fx/locale included), NOT yet deployed.
// Hardening vs production: timing-safe admin password compare, per-IP/account rate
// limits (D1 login_attempts, created lazily, fail-open) on admin/staff/customer login,
// register, password change, enquiry/items/message/quote writes and the public AI
// recommend endpoint, expired-session cleanup, nosniff on JSON. Adds admin enquiry
// unarchive. Behaviour otherwise identical to production. The 2026-12-08 hardened
// draft predates the Dec 9 upgrade and must not be deployed (kept as
// fallback-api.hardened-v3-stale-20261209.js.bak).
// B2B 散批独立站动态后端：访客/注册分级可见、价格公开开关、散批配货规则、
// 询盘→报价→订单→银行汇款闭环、后台上下款/图片上传/AI 文案生成。
// Bindings: DB (D1). Secret: ADMIN_PASSWORD. Optional vars: AI_API_KEY/AI_BASE_URL/AI_MODEL.

const MIN_PIECES_DEFAULT = 100;
const CUSTOMER_TTL = 14 * 24 * 3600;
const ADMIN_TTL = 8 * 3600;
const CURRENCIES = ['USD', 'EUR', 'GBP', 'CNY', 'HKD'];

function json(status, obj, cookie) {
  const h = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
  if (cookie) h['set-cookie'] = cookie;
  return new Response(JSON.stringify(obj), { status, headers: h });
}
function nowIso() { return new Date().toISOString().replace(/\.\d{3}Z$/, '+00:00'); }
function hex(bytes) { return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join(''); }
async function sha256hex(s) { return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))); }
// Timing-safe string compare via fixed-length digests (no early exit on mismatch).
async function timingSafeEqual(a, b) {
  const [da, db] = await Promise.all([sha256hex(String(a)), sha256hex(String(b))]);
  let diff = 0;
  for (let i = 0; i < da.length; i++) diff |= da.charCodeAt(i) ^ db.charCodeAt(i);
  return diff === 0;
}
// --- rate limiting (D1 login_attempts, created lazily; fail-open on D1 errors
// so a limiter fault never locks out legitimate buyers/admin/staff) ---
let attemptsReady = false;
async function ensureAttempts(db) {
  if (attemptsReady) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS login_attempts(key TEXT NOT NULL, ts INTEGER NOT NULL)').run();
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_login_attempts_key_ts ON login_attempts(key, ts)').run();
  attemptsReady = true;
}
function clientIp(req) { return req.headers.get('cf-connecting-ip') || 'unknown'; }
// Rate-limit identity: IPv6 clients often rotate suffixes (and /64s) per
// connection, so key limits by /64 prefix; admin/staff also get global caps.
function ipKey(req) {
  const ip = clientIp(req);
  if (ip.includes(':')) {
    const parts = ip.split(':');
    if (parts.length >= 4 && parts[0]) return parts.slice(0, 4).join(':') + '::/64';
  }
  return ip;
}
async function rateCount(db, key, windowSecs) {
  try {
    await ensureAttempts(db);
    const since = Math.floor(Date.now() / 1000) - windowSecs;
    const row = await db.prepare('SELECT COUNT(*) AS n FROM login_attempts WHERE key = ? AND ts > ?').bind(key, since).first();
    return row ? Number(row.n) : 0;
  } catch { return 0; }
}
async function rateHit(db, key) {
  try {
    await ensureAttempts(db);
    const now = Math.floor(Date.now() / 1000);
    await db.prepare('INSERT INTO login_attempts(key, ts) VALUES (?, ?)').bind(key, now).run();
    await db.prepare('DELETE FROM login_attempts WHERE ts <= ?').bind(now - 86400).run();
  } catch { /* fail-open */ }
}
async function rateClear(db, key) {
  try { await ensureAttempts(db); await db.prepare('DELETE FROM login_attempts WHERE key = ?').bind(key).run(); } catch { /* fail-open */ }
}
function tooMany() { return json(429, { message: '尝试次数过多，请稍后再试' }); }

async function pbkdf2(password, saltHex) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const salt = Uint8Array.from(saltHex.match(/.{2}/g).map((h) => parseInt(h, 16)));
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 }, key, 256);
  return hex(bits);
}
function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.get('cookie') || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}
function cookieHeader(role, token, ttl) {
  return `offcut_${role}=${token}; Path=/; Max-Age=${token ? ttl : 0}; HttpOnly; SameSite=Strict; Secure`;
}
async function kvGet(db, key, fallback) {
  const row = await db.prepare('SELECT value FROM kv WHERE key = ?').bind(key).first();
  if (!row) return fallback;
  try { return JSON.parse(row.value); } catch { return fallback; }
}
async function audit(db, entry) {
  try {
    const log = await kvGet(db, 'auditLog', []);
    log.unshift({ at: new Date().toISOString(), actor: entry.actor || 'admin', ...entry });
    await kvSet(db, 'auditLog', log.slice(0, 300));
  } catch (e) { /* audit must never break writes */ }
}
async function kvSet(db, key, value) {
  await db.prepare('INSERT INTO kv(key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .bind(key, JSON.stringify(value)).run();
}
// --- site visit counter (footer; one increment per page load) ---
// Atomic UPDATE ... RETURNING so concurrent visits never lose a count.
// Known crawlers/bots and health checks read the count without adding to it.
const BOT_UA = /bot|crawl|spider|slurp|bingpreview|facebookexternalhit|headless|lighthouse|pingdom|uptime|monitor|curl|wget|python-requests/i;
let counterReady = false;
async function visitCount(db, increment) {
  if (!counterReady) {
    await db.prepare('CREATE TABLE IF NOT EXISTS site_counter(id INTEGER PRIMARY KEY, visits INTEGER NOT NULL DEFAULT 0)').run();
    await db.prepare('INSERT OR IGNORE INTO site_counter(id, visits) VALUES (1, 0)').run();
    counterReady = true;
  }
  if (!increment) {
    const row = await db.prepare('SELECT visits FROM site_counter WHERE id = 1').first();
    return row ? Number(row.visits) : 0;
  }
  const row = await db.prepare('UPDATE site_counter SET visits = visits + 1 WHERE id = 1 RETURNING visits').first();
  return row ? Number(row.visits) : 0;
}

const NOTIFY_TEMPLATES = {
  quote: { zh: ['报价已发送', '询盘 {id} 已报价：{amount} {currency}（EXW）。请登录查看明细并确认。'], en: ['Your quote is ready', 'Enquiry {id} has been quoted: {amount} {currency} (EXW). Sign in to review and accept.'], es: ['Tu presupuesto está listo', 'La consulta {id} ha sido cotizada: {amount} {currency} (EXW). Inicia sesión para revisar y aceptar.'], fr: ['Votre devis est prêt', 'La demande {id} a été chiffrée : {amount} {currency} (EXW). Connectez-vous pour vérifier et accepter.'] },
  reply: { zh: ['商家回复了你的询盘', '询盘 {id} 有新回复，请登录查看。'], en: ['We replied to your enquiry', 'Enquiry {id} has a new reply. Sign in to read it.'], es: ['Respondimos a tu consulta', 'La consulta {id} tiene una nueva respuesta.'], fr: ['Nous avons répondu à votre demande', 'La demande {id} a une nouvelle réponse.'] },
  order_submitted: { zh: ['订单已提交', '订单 {id} 已提交，等待商家确认。'], en: ['Order submitted', 'Order {id} has been submitted and is awaiting confirmation.'], es: ['Pedido enviado', 'El pedido {id} fue enviado y espera confirmación.'], fr: ['Commande envoyée', 'La commande {id} a été envoyée et attend confirmation.'] },
  order_confirmed: { zh: ['订单已确认，请付款', '订单 {id} 已确认，金额 {amount} {currency}。银行收款信息已显示在你的账户订单页，请按信息汇款。'], en: ['Order confirmed — payment details ready', 'Order {id} is confirmed: {amount} {currency}. Bank payment details are now shown on your account order page.'], es: ['Pedido confirmado: datos de pago listos', 'El pedido {id} está confirmado: {amount} {currency}. Los datos bancarios ya están en tu página de pedidos.'], fr: ['Commande confirmée — paiement', 'La commande {id} est confirmée : {amount} {currency}. Les coordonnées bancaires sont sur votre page de commande.'] },
  paid: { zh: ['付款已确认', '订单 {id} 付款已确认，我们将尽快备货发货。'], en: ['Payment received', 'Payment for order {id} is confirmed. We will prepare and ship soon.'], es: ['Pago recibido', 'El pago del pedido {id} está confirmado. Prepararemos el envío pronto.'], fr: ['Paiement reçu', 'Le paiement de la commande {id} est confirmé. Préparation en cours.'] },
  shipped: { zh: ['订单已发货', '订单 {id} 已发货。承运商 {carrier}，运单号 {tracking}。'], en: ['Your order has shipped', 'Order {id} has shipped. Carrier {carrier}, tracking {tracking}.'], es: ['Tu pedido fue enviado', 'El pedido {id} fue enviado. Transportista {carrier}, seguimiento {tracking}.'], fr: ['Votre commande est expédiée', 'La commande {id} est expédiée. Transporteur {carrier}, suivi {tracking}.'] },
  completed: { zh: ['订单已完成', '订单 {id} 已完成，感谢合作。'], en: ['Order completed', 'Order {id} is completed. Thank you for your business.'], es: ['Pedido completado', 'El pedido {id} está completado. Gracias.'], fr: ['Commande terminée', 'La commande {id} est terminée. Merci.'] },
  cancelled: { zh: ['订单已取消', '订单 {id} 已取消，询盘已恢复议价，可重新报价。'], en: ['Order cancelled', 'Order {id} was cancelled. Your enquiry is back to negotiation and can be re-quoted.'], es: ['Pedido cancelado', 'El pedido {id} fue cancelado. Tu consulta volvió a negociación.'], fr: ['Commande annulée', 'La commande {id} a été annulée. Votre demande est de retour en négociation.'] },
  expired: { zh: ['订单已过期', '订单 {id} 已过期取消，询盘已恢复议价，可重新报价。'], en: ['Order expired', 'Order {id} expired and was cancelled. Your enquiry is back to negotiation and can be re-quoted.'], es: ['Pedido vencido', 'El pedido {id} venció y fue cancelado. Tu consulta volvió a negociación.'], fr: ['Commande expirée', 'La commande {id} a expiré et a été annulée. Votre demande est de retour en négociation.'] },
  sr_reply: { zh: ['找款咨询有回复', '你的找款咨询 {id} 有新回复，请登录查看。'], en: ['Reply to your style request', 'Your style request {id} has a new reply. Sign in to read it.'], es: ['Respuesta a tu búsqueda', 'Tu búsqueda {id} tiene una nueva respuesta.'], fr: ['Réponse à votre recherche', 'Votre recherche {id} a une nouvelle réponse.'] },
  sr_found: { zh: ['你要找的款找到了', '找款咨询 {id} 已找到对应款式 {product}，请登录查看并询价。'], en: ['We found your style', 'Style request {id}: we found a match ({product}). Sign in to view and enquire.'], es: ['Encontramos tu modelo', 'Búsqueda {id}: encontramos una opción ({product}). Inicia sesión para verla.'], fr: ['Modèle trouvé', 'Recherche {id} : modèle trouvé ({product}). Connectez-vous pour le voir.'] },
  sr_notfound: { zh: ['找款结果通知', '找款咨询 {id} 暂时没有找到合适的款式，我们已在咨询中说明，可继续留言补充需求。'], en: ['Style request update', 'Style request {id}: no suitable match yet. See our reply and add more details if you like.'], es: ['Resultado de búsqueda', 'Búsqueda {id}: aún sin opción adecuada. Revisa nuestra respuesta.'], fr: ['Résultat de recherche', 'Recherche {id} : pas encore de modèle adapté. Voir notre réponse.'] },
  refunded: { zh: ['订单已退款', '订单 {id} 已退款，询盘已恢复议价。'], en: ['Order refunded', 'Order {id} has been refunded. Your enquiry is back to negotiation.'], es: ['Pedido reembolsado', 'El pedido {id} fue reembolsado. Tu consulta volvió a negociación.'], fr: ['Commande remboursée', 'La commande {id} a été remboursée. Votre demande est de retour en négociation.'] },
};
function enqCtx(enq) { return { lang: (enq && enq.lang) || 'en', phone: (enq && enq.contact && enq.contact.whatsapp) || '' }; }
function orderCtx(order) { return { lang: (order && order.lang) || 'en', phone: (order && order.shipping && order.shipping.phone) || '' }; }
async function notifyCustomer(db, email, type, vars, ctx) {
  try {
    if (!email || !NOTIFY_TEMPLATES[type]) return;
    const lang = ['zh', 'en', 'es', 'fr'].includes((ctx || {}).lang) ? ctx.lang : 'en';
    const tpl = NOTIFY_TEMPLATES[type][lang] || NOTIFY_TEMPLATES[type].en;
    const fill = (t) => String(t).replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] != null ? String(vars[k]) : m));
    const title = fill(tpl[0]); const body = fill(tpl[1]);
    const settings = await getSettings(db);
    const wa = 'https://wa.me/' + settings.whatsappDigits;
    const link = 'https://offcutwholesale.com/#/account';
    const nid = 'N' + hex(crypto.getRandomValues(new Uint8Array(6))).toUpperCase();
    const notes = await kvGet(db, 'notifications', []);
    notes.unshift({ id: nid, email, type, title, body, link: '#/account', at: nowIso(), read: false });
    await kvSet(db, 'notifications', notes.slice(0, 600));
    const outbox = await kvGet(db, 'outbox', []);
    outbox.unshift({ id: nid + 'E', channel: 'email', to: email, subject: title + ' · OFFCUT', body: body + '\n\n' + link + '\nWhatsApp: ' + wa + '\n— OFFCUT', status: 'pending', createdAt: nowIso(), ref: nid });
    const digits = String((ctx || {}).phone || '').replace(/\D/g, '');
    if (digits.length >= 7 && digits.length <= 15)
      outbox.unshift({ id: nid + 'W', channel: 'whatsapp', phone: digits, text: 'OFFCUT: ' + title + '\n' + body + '\n' + link, status: 'pending', createdAt: nowIso(), ref: nid });
    await kvSet(db, 'outbox', outbox.slice(0, 400));
  } catch (e) { /* notifications must never break writes */ }
}
async function notifyAdmin(db, text) {
  try {
    const outbox = await kvGet(db, 'outbox', []);
    outbox.unshift({ id: 'A' + hex(crypto.getRandomValues(new Uint8Array(6))).toUpperCase(), channel: 'admin', text: String(text).slice(0, 500), status: 'pending', createdAt: nowIso() });
    await kvSet(db, 'outbox', outbox.slice(0, 400));
  } catch (e) { /* never break writes */ }
}
async function getStyleRequests(db) { return kvGet(db, 'styleRequests', []); }
async function saveStyleRequests(db, list) { await kvSet(db, 'styleRequests', list.slice(0, 300)); }
function srCtx(sr) { return { lang: (sr && sr.lang) || 'en', phone: (sr && sr.whatsapp) || '' }; }
async function getSettings(db) {
  const s = await kvGet(db, 'settings', {});
  const whatsapp = typeof s.whatsapp === 'string' && s.whatsapp.trim() ? s.whatsapp.trim() : '+86 19857119953';
  return {
    minPieces: Number(s.minPieces) || MIN_PIECES_DEFAULT,
    bankInstructions: s.bankInstructions || '',
    ai: s.ai || {},
    contactEmail: typeof s.contactEmail === 'string' && s.contactEmail.trim() ? s.contactEmail.trim() : 'yzjyuyuyu@gmail.com',
    whatsapp,
    whatsappDigits: whatsapp.replace(/\D/g, ''),
  };
}
function publicContact(settings) {
  return { email: settings.contactEmail, whatsapp: settings.whatsapp, whatsappDigits: settings.whatsappDigits };
}
async function minPieces(db) { return (await getSettings(db)).minPieces; }
function stockOf(p) {
  if (!p.colors) return Number(p.stock || 0);
  let t = 0;
  for (const c of p.colors) for (const s of c.sizes || []) t += Number(s.stock || 0);
  return t;
}
function visible(p) { return p.status === 'on_sale' && ((p.zone || 'regular') !== 'tail' || stockOf(p) > 0); }
function sizeCodes(p) {
  const out = [];
  for (const c of p.colors || []) for (const s of c.sizes || []) {
    const code = String(s.code || '').toUpperCase();
    if (code && Number(s.stock || 0) > 0 && !out.includes(code)) out.push(code);
  }
  return out;
}
// 商品字段归一：给旧数据补默认值（访客可见性/价格公开/配货规则）
function normalize(p) {
  const zone = p.zone || 'regular';
  return {
    ...p,
    zone,
    visibility: p.visibility === 'member' ? 'member' : 'public',
    priceVisibility: ['public', 'member', 'hidden'].includes(p.priceVisibility)
      ? p.priceVisibility : (zone === 'tail' ? 'public' : 'hidden'),
    packRule: p.packRule === 'full_run' ? 'full_run' : 'free',
    minPerVariant: Math.max(1, Number(p.minPerVariant) || 5),
    priceTiers: Array.isArray(p.priceTiers) ? p.priceTiers : [],
    manufacturer: String(p.manufacturer || '').trim().slice(0, 120),
    totalStock: stockOf(p),
  };
}
function publicView(p0, isMember) {
  const p = normalize(p0);
  const pv = p.priceVisibility;
  const showPrice = pv === 'public' || (pv === 'member' && isMember);
  const out = { ...p };
  delete out.manufacturer; // internal sourcing info, never public
  delete out.materialNote; // internal sourcing evidence, never public
  out.leadTime = String(out.leadTime || '').replace(/（待供应商确认）/g, '').trim();
  out.priceState = showPrice ? 'public' : (pv === 'member' ? 'login' : 'quote');
  if (!showPrice) { delete out.price; out.priceTiers = []; }
  return out;
}
async function sessionUser(db, req, role) {
  const token = parseCookies(req)[`offcut_${role}`];
  if (!token) return null;
  const th = await sha256hex(token);
  const row = await db.prepare('SELECT email, expires_at FROM sessions WHERE token_hash = ? AND role = ?').bind(th, role).first();
  if (!row || row.expires_at < Math.floor(Date.now() / 1000)) return null;
  if (role === 'staff') {
    const staff = await kvGet(db, 'staffAccounts', {});
    const rec = staff[row.email];
    if (!rec || rec.disabled) {
      await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(th).run();
      return null;
    }
  }
  if (role === 'customer') {
    const u = await db.prepare('SELECT disabled FROM users WHERE email = ?').bind(row.email).first();
    if (!u || u.disabled) {
      await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(th).run();
      return null;
    }
  }
  return row.email;
}
async function startSession(db, role, email, ttl) {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const th = await sha256hex(token);
  const now = Math.floor(Date.now() / 1000);
  await db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now).run();
  await db.prepare('INSERT INTO sessions(token_hash, role, email, expires_at) VALUES (?,?,?,?)')
    .bind(th, role, email, now + ttl).run();
  return cookieHeader(role, token, ttl);
}
async function endSession(db, req, role) {
  const token = parseCookies(req)[`offcut_${role}`];
  if (token) await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256hex(token)).run();
}
function cleanItems(products0, items, minimum) {
  const products = products0.map(normalize);
  if (!Array.isArray(items) || !items.length) return { err: [400, { error: 'empty_enquiry', message: '请填写有效的询盘资料' }] };
  const cleaned = []; const seen = new Set();
  let total = 0, wholesale = 0, tail = 0, tailSubtotal = 0;
  const runs = new Map();
  for (const it of items) {
    if (!it || typeof it.styleId !== 'string') return { err: [400, { message: '询盘包含无效商品，请检查后再提交。' }] };
    const prod = products.find((p) => p.id === it.styleId);
    if (!prod || !visible(prod)) return { err: [409, { message: '有商品已下架或无库存，请移除后再提交询盘。' }] };
    const zone = prod.zone;
    const color = String(it.color || '');
    const size = String(it.size || '').toUpperCase();
    const qty = it.qty;
    const key = `${prod.id}|${color}|${size}`;
    if (!Number.isInteger(qty) || qty <= 0 || seen.has(key)) return { err: [400, { message: '请检查询盘数量和重复规格。' }] };
    seen.add(key);
    let matched = 0, found = false;
    for (const c of prod.colors || []) if (c.code === color) for (const s of c.sizes || []) if (s.code === size) { matched = Number(s.stock || 0); found = true; }
    if (!found) return { err: [409, { message: `${prod.id} (${color}/${size}) 规格不存在，请更新后再提交。` }] };
    if (zone === 'tail' && matched <= 0) return { err: [409, { message: `${prod.id} (${color}/${size}) 暂无库存，请更新后再提交。` }] };
    if (zone === 'tail' && qty > matched) return { err: [409, { message: `尾货 ${prod.id} (${color}/${size}) 当前库存仅 ${matched} 件。` }] };
    if (zone === 'regular' && prod.packRule === 'free' && qty < prod.minPerVariant)
      return { err: [400, { message: `${prod.id} (${color}/${size}) 散批每码至少 ${prod.minPerVariant} 件。` }] };
    const unitPrice = zone === 'tail' ? Number(prod.price || 0) : 0;
    cleaned.push({ styleId: prod.id, zone, title: prod.title || {}, color, size, qty, unitPrice });
    total += qty;
    if (zone === 'tail') { tail += qty; tailSubtotal += unitPrice * qty; } else wholesale += qty;
    if (zone === 'regular' && prod.packRule === 'full_run') {
      const rk = `${prod.id}|${color}`;
      if (!runs.has(rk)) runs.set(rk, { prod, color, qtys: new Map() });
      runs.get(rk).qtys.set(size, qty);
    }
  }
  if (total < minimum) return { err: [400, { error: 'moq', message: `每笔订单至少 ${minimum} 件（可多款混批），当前 ${total} 件。` }] };
  if (tail > 0 && wholesale === 0) return { err: [400, { message: '尾货须与批发款凑单，请至少加入一款批发商品。' }] };
  for (const run of runs.values()) {
    const sizes = [];
    for (const c of run.prod.colors || []) if (c.code === run.color) for (const s of c.sizes || []) sizes.push(s.code);
    const qtys = sizes.map((s) => run.qtys.get(s) || 0);
    if (qtys.some((q) => q !== qtys[0]) || qtys[0] === 0)
      return { err: [400, { message: `${run.prod.id} (${run.color}) 为齐码整手款（每个尺码数量一致）。` }] };
  }
  return { cleaned, totalQty: total, wholesaleQty: wholesale, tailQty: tail, tailSubtotal };
}
async function getEnquiry(db, id) {
  const row = await db.prepare('SELECT payload FROM enquiries WHERE id = ?').bind(id).first();
  return row ? JSON.parse(row.payload) : null;
}
async function saveEnquiry(db, enq) {
  await db.prepare('INSERT INTO enquiries(id, customer, status, payload, created_at, updated_at, archived) VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status, payload=excluded.payload, updated_at=excluded.updated_at, archived=excluded.archived')
    .bind(enq.id, enq.customer || '', enq.status, JSON.stringify(enq), enq.createdAt, nowIso(), enq.archivedAt ? 1 : 0).run();
}
async function getOrder(db, id) {
  const row = await db.prepare('SELECT payload FROM orders WHERE id = ?').bind(id).first();
  return row ? JSON.parse(row.payload) : null;
}
async function saveOrder(db, order) {
  await db.prepare('INSERT INTO orders(id, customer, status, payload, created_at) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status, payload=excluded.payload')
    .bind(order.id, order.customer || '', order.status, JSON.stringify(order), order.createdAt).run();
}
function tailStockOf(products, pid, color, size) {
  const p = products.find((x) => x.id === pid);
  if (!p) return 0;
  for (const c of p.colors || []) if (c.code === color) for (const s of c.sizes || []) if (s.code === size) return Number(s.stock || 0);
  return 0;
}
async function adjustTailStock(db, order, delta) {
  const products = await kvGet(db, 'products', []);
  let changed = false;
  for (const d of order.itemDetails || []) {
    if (d.zone !== 'tail') continue;
    const p = products.find((x) => x.id === d.id);
    if (!p) continue;
    for (const c of p.colors || []) if (c.code === d.color) for (const s of c.sizes || []) if (s.code === d.size) {
      s.stock = Math.max(0, Number(s.stock || 0) + delta * d.qty); changed = true;
    }
  }
  if (changed) await kvSet(db, 'products', products);
}
async function rollbackEnquiryAfterCancel(db, order) {
  if (!order.enquiryId) return;
  const enq = await getEnquiry(db, order.enquiryId);
  if (!enq || enq.status !== 'accepted') return;
  enq.status = 'negotiating';
  delete enq.quote;
  enq.messages.push({ sender: 'system', text: '订单已取消，询盘已恢复为议价中，可重新报价。', time: nowIso() });
  await saveEnquiry(db, enq);
}
async function expireOrders(db) {
  const rows = await db.prepare("SELECT payload FROM orders WHERE status IN ('pending','awaiting_confirm')").all();
  const now = Date.now();
  for (const r of rows.results) {
    const o = JSON.parse(r.payload);
    if (o.status === 'pending' && o.lockUntil && Date.parse(o.lockUntil) < now) {
      if (o.reserved) { await adjustTailStock(db, o, +1); o.reserved = false; }
      o.status = 'expired';
      await saveOrder(db, o);
      await rollbackEnquiryAfterCancel(db, o);
      await notifyCustomer(db, o.customer, 'expired', { id: o.id }, orderCtx(o));
    } else if (o.status === 'awaiting_confirm') {
      const enq = o.enquiryId ? await getEnquiry(db, o.enquiryId) : null;
      const quoteExpired = enq && enq.quote && Date.parse(enq.quote.expiresAt) < now;
      const stale = o.createdAt && Date.parse(o.createdAt) + 7 * 86400000 < now;
      if (quoteExpired || stale) {
        o.status = 'expired';
        await saveOrder(db, o);
        await rollbackEnquiryAfterCancel(db, o);
        await notifyCustomer(db, o.customer, 'expired', { id: o.id }, orderCtx(o));
      }
    }
  }
}
async function tailAwaitingReserved(db, excludeEnquiryId) {
  const rows = await db.prepare("SELECT payload FROM orders WHERE status = 'awaiting_confirm'").all();
  const map = new Map();
  for (const r of rows.results) {
    const o = JSON.parse(r.payload);
    if (excludeEnquiryId && o.enquiryId === excludeEnquiryId) continue;
    for (const d of o.itemDetails || []) if (d.zone === 'tail') {
      const k = `${d.id}|${d.color}|${d.size}`;
      map.set(k, (map.get(k) || 0) + Number(d.qty || 0));
    }
  }
  return map;
}
function orderView(o) { const { reserved, ...rest } = o; return rest; }
function referencedAssetIds(products) {
  const ids = new Set();
  const take = (u) => { const m = /\/media\/([A-Za-z0-9]+)/.exec(String(u || '')); if (m) ids.add(m[1]); };
  for (const p of products || []) {
    take(p.coverImage);
    for (const c of p.colors || []) {
      const im = c.images || {};
      if (Array.isArray(im)) im.forEach((x) => take(x && (x.url || x)));
      else { take(im.main); (im.details || []).forEach(take); }
    }
  }
  return ids;
}
async function storeAsset(db, dataUrl, name) {
  const m = /^data:([^;]+);base64,(.*)$/.exec(String(dataUrl || ''));
  if (!m) return '';
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(m[1].toLowerCase())) return '';
  if (m[2].length > 4500000) return ''; // ~3.3MB decoded cap
  const id = 'A' + hex(crypto.getRandomValues(new Uint8Array(8))).toUpperCase();
  await db.prepare('INSERT INTO assets(id, name, mime, data, created_at) VALUES (?,?,?,?,?)')
    .bind(id, String(name || '').slice(0, 120), m[1], m[2], nowIso()).run();
  return '/media/' + id;
}
function aiConfig(env, settings) {
  const ai = settings.ai || {};
  return {
    baseUrl: (env.AI_BASE_URL || ai.baseUrl || 'https://api.openai.com/v1').replace(/\/$/, ''),
    model: env.AI_MODEL || ai.model || '',
    apiKey: env.AI_API_KEY || ai.apiKey || '',
  };
}
function aiPublic(env, settings) {
  const c = aiConfig(env, settings);
  return { baseUrl: c.baseUrl, model: env.AI ? '@cf/meta/llama-3.2-11b-vision-instruct' : c.model, apiKeySet: !!c.apiKey, engine: env.AI ? 'workers-ai' : (c.apiKey && c.model ? 'api' : 'template') };
}
function labelOf(tx, group, key, lang) {
  const item = ((tx || {})[group] || []).find((x) => x.key === key);
  if (!item) return key || '';
  const labels = item.labels || {};
  return labels[lang] || labels.en || labels.zh || key;
}
function templateListing(tx, hint) {
  const cat = hint.category || 'jackets';
  const style = hint.style || 'minimal';
  const scene = hint.scene || 'daily';
  const fabric = hint.fabric || '';
  const zone = hint.zone || 'regular';
  const L = (g, k, lang) => labelOf(tx, g, k, lang);
  const title = {
    zh: `${L('style', style, 'zh')}${L('category', cat, 'zh')}`.slice(0, 60),
    en: `${L('style', style, 'en')} ${L('category', cat, 'en')}`.trim().slice(0, 60),
    es: `${L('category', cat, 'es')} ${L('style', style, 'es')}`.trim().slice(0, 60),
    fr: `${L('category', cat, 'fr')} ${L('style', style, 'fr')}`.trim().slice(0, 60),
  };
  const fabZh = fabric ? `面料为${L('fabric', fabric, 'zh')}，` : '';
  const fabEn = fabric ? `Made in ${L('fabric', fabric, 'en')}, it ` : 'It ';
  const tailZh = zone === 'tail' ? '尾货现货，售完不补。' : '支持多色多码散批混批，可按整单凑量。';
  const tailEn = zone === 'tail' ? 'Deadstock on hand; once sold out it will not be restocked.' : 'Available for mixed small-batch wholesale across colours and sizes.';
  const description = {
    zh: `这款${L('category', cat, 'zh')}走${L('style', style, 'zh')}路线，版型利落，适合${L('scene', scene, 'zh')}场景穿搭。${fabZh}细节做工扎实，内里与走线处理干净，适合精品店与买手店组货。搭配牛仔裤、半裙或休闲裤都成立，一年多季可穿。${tailZh}EXW 出厂价，提交询盘后 48 小时内给出阶梯报价与交期。`,
    en: `A ${L('style', style, 'en')} ${L('category', cat, 'en')} with a clean, easy silhouette made for ${L('scene', scene, 'en')} dressing. ${fabEn}offers tidy finishing inside and out, ready for boutique and concept-store rails. Style it with denim, skirts or relaxed trousers across seasons. ${tailEn} EXW pricing; send an enquiry and receive a tiered quote with lead time within 48 hours.`,
    es: `Un/a ${L('category', cat, 'es')} de estilo ${L('style', style, 'es')} con silueta limpia, pensado para uso ${L('scene', scene, 'es')}. Confección cuidada por dentro y por fuera, ideal para boutiques. Combina con denim, faldas o pantalones relajados durante varias temporadas. Precio EXW; envía tu consulta y recibe cotización por volumen en 48 horas.`,
    fr: `Un(e) ${L('category', cat, 'fr')} au style ${L('style', style, 'fr')}, à la silhouette nette, pensé pour le ${L('scene', scene, 'fr')}. Finitions soignées, parfait pour les boutiques. À porter avec du denim, des jupes ou des pantalons souples, en toute saison. Prix EXW ; envoyez votre demande et recevez un devis dégressif sous 48 heures.`,
  };
  return { gender: hint.gender || 'unisex', category: cat, style, scene, fabric, colors: hint.colors || [], title, description, notes: '模板生成（未调用视觉模型），建议人工润色后再上架。', engine: 'template' };
}
async function aiListing(env, settings, tx, body) {
  const hint = { category: body.category || '', zone: body.zone || 'regular', style: body.style || '', scene: body.scene || '', fabric: body.fabric || '', gender: body.gender || '', colors: body.colors || [] };
  if (body.mode === 'colors') {
    return { colors: hint.colors || [], notes: '云端兜底无视觉识别，请手动选择颜色或在本地完整版使用大模型识别。', engine: 'template' };
  }
  const cfg = aiConfig(env, settings);
  if (env.AI) {
    try {
      const vocab = {};
      for (const g of ['category', 'style', 'scene', 'fabric', 'color']) vocab[g] = ((tx || {})[g] || []).map((x) => x.key);
      const prompt = 'You are a senior apparel merchandiser writing a wholesale listing. Look at the garment photo(s) and return ONLY compact JSON (no markdown): {"gender":"women|men|unisex","category":one_key,"style":one_key,"scene":one_key,"fabric":one_key_or_empty,"colors":["key_for_each_photo"],"title":{"zh":"","en":"","es":"","fr":""},"description":{"zh":"","en":"","es":"","fr":""},"notes":"brief Chinese note"}. Keys must come from: ' + JSON.stringify(vocab) + '. Description: 4-6 sentences per language covering silhouette, collar, sleeves, closure, pockets, styling; only describe what is visible; never invent fabric percentages, brand, price, MOQ or lead time.';
      const content = [{ type: 'text', text: prompt }];
      for (const img of (body.images || []).slice(0, 4)) if (typeof img === 'string' && img) content.push({ type: 'image_url', image_url: { url: img } });
      const out = await env.AI.run('@cf/meta/llama-3.2-11b-vision-instruct', { messages: [{ role: 'user', content }], max_tokens: body.mode === 'fast' ? 500 : 1200 });
      const raw = (out && out.response) || '';
      const start = raw.indexOf('{'); const end = raw.lastIndexOf('}');
      const parsed = JSON.parse(raw.slice(start, end + 1));
      const valid = (g, v) => (vocab[g] || []).includes(v) ? v : '';
      return {
        gender: ['women', 'men', 'unisex'].includes(parsed.gender) ? parsed.gender : 'unisex',
        category: valid('category', parsed.category) || hint.category || 'jackets',
        style: valid('style', parsed.style) || 'minimal',
        scene: valid('scene', parsed.scene) || 'daily',
        fabric: valid('fabric', parsed.fabric),
        colors: (parsed.colors || []).filter((c) => (vocab.color || []).includes(c)),
        title: parsed.title || {}, description: parsed.description || {}, notes: parsed.notes || '', engine: 'workers-ai',
      };
    } catch (e) {
      const t = templateListing(tx, hint);
      t.notes = '免费大模型调用失败（' + String((e && e.message) || e) + '），已降级为模板生成。';
      return t;
    }
  }
  if (cfg.apiKey && cfg.model) {
    try {
      const vocab = {};
      for (const g of ['category', 'style', 'scene', 'fabric', 'color']) vocab[g] = ((tx || {})[g] || []).map((x) => x.key);
      const prompt = 'You are a senior apparel merchandiser writing a wholesale listing. Look at the garment photo(s) and return ONLY compact JSON (no markdown): {"gender":"women|men|unisex","category":one_key,"style":one_key,"scene":one_key,"fabric":one_key_or_empty,"colors":["key_for_each_photo"],"title":{"zh":"","en":"","es":"","fr":""},"description":{"zh":"","en":"","es":"","fr":""},"notes":"brief Chinese note"}. Keys must come from: ' + JSON.stringify(vocab) + '. Description: 4-6 sentences per language covering silhouette, collar, sleeves, closure, pockets, styling; only describe what is visible; never invent fabric percentages, brand, price, MOQ or lead time.';
      const content = [{ type: 'text', text: prompt }];
      for (const img of (body.images || []).slice(0, 4)) if (typeof img === 'string' && img) content.push({ type: 'image_url', image_url: { url: img } });
      const resp = await fetch(cfg.baseUrl + '/chat/completions', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + cfg.apiKey },
        body: JSON.stringify({ model: cfg.model, messages: [{ role: 'user', content }], max_tokens: body.mode === 'fast' ? 500 : 1200, temperature: 0.4 }),
      });
      if (!resp.ok) throw new Error('AI 接口返回 ' + resp.status);
      const data = await resp.json();
      const raw = (((data.choices || [])[0] || {}).message || {}).content || '';
      const start = raw.indexOf('{'); const end = raw.lastIndexOf('}');
      const parsed = JSON.parse(raw.slice(start, end + 1));
      const valid = (g, v) => (vocab[g] || []).includes(v) ? v : '';
      return {
        gender: ['women', 'men', 'unisex'].includes(parsed.gender) ? parsed.gender : 'unisex',
        category: valid('category', parsed.category) || hint.category || 'jackets',
        style: valid('style', parsed.style) || 'minimal',
        scene: valid('scene', parsed.scene) || 'daily',
        fabric: valid('fabric', parsed.fabric),
        colors: (parsed.colors || []).filter((c) => (vocab.color || []).includes(c)),
        title: parsed.title || {}, description: parsed.description || {}, notes: parsed.notes || '', engine: 'api',
      };
    } catch (e) {
      const t = templateListing(tx, hint);
      t.notes = '大模型调用失败（' + String((e && e.message) || e) + '），已降级为模板生成。';
      return t;
    }
  }
  return templateListing(tx, hint);
}

export default {
  async fetch(req, env) {
    const db = env.DB;
    const url = new URL(req.url);
    const path = url.pathname;
    const method = req.method;
    try {
      if (method === 'GET' && path.startsWith('/media/')) {
        const id = decodeURIComponent(path.slice('/media/'.length));
        const row = await db.prepare('SELECT mime, data FROM assets WHERE id = ?').bind(id).first();
        if (!row) return new Response('not found', { status: 404 });
        const bytes = Uint8Array.from(atob(row.data), (c) => c.charCodeAt(0));
        return new Response(bytes, { headers: { 'content-type': row.mime || 'image/jpeg', 'cache-control': 'public, max-age=31536000, immutable' } });
      }
      if (method === 'POST' && req.headers.get('sec-fetch-site') === 'cross-site')
        return json(403, { message: '请在店铺页面内操作' });
      const body = method === 'POST' ? await req.json().catch(() => ({})) : {};

      if (method === 'GET' && path === '/api/health') {
        const settings = await getSettings(db);
        return json(200, { ok: true, mode: 'api', service: 'offcut-fallback', languages: ['en', 'zh', 'es', 'fr'], defaultLang: 'en', assets: true, minPieces: settings.minPieces, currency: 'CNY', time: nowIso(), contact: publicContact(settings) });
      }
      if (method === 'GET' && path === '/api/contact')
        return json(200, publicContact(await getSettings(db)));
      if (method === 'GET' && path === '/api/visits')
        return json(200, { visits: await visitCount(db, false) });
      if (method === 'POST' && path === '/api/visits') {
        if (BOT_UA.test(req.headers.get('user-agent') || ''))
          return json(200, { visits: await visitCount(db, false), counted: false });
        // Cap runaway refresh/script loops at 60 counted visits per IP per hour.
        const visitKey = 'visit:' + ipKey(req);
        if ((await rateCount(db, visitKey, 3600)) >= 60)
          return json(200, { visits: await visitCount(db, false), counted: false });
        await rateHit(db, visitKey);
        return json(200, { visits: await visitCount(db, true), counted: true });
      }

      if (method === 'GET' && path === '/api/featured') {
        const isMember = !!(await sessionUser(db, req, 'customer'));
        const all = (await kvGet(db, 'products', [])).map(normalize).filter(visible).filter((p) => isMember || p.visibility !== 'member');
        const featured = all.filter((p) => p.featured).slice(0, 6).map((p) => {
          const c0 = (p.colors || [])[0] || {};
          const cover = (typeof p.coverImage === 'string' && p.coverImage) || (c0.images && c0.images.main) || '';
          return { id: p.id, title: p.title, category: p.category, cover, visibility: p.visibility || 'public' };
        });
        return json(200, { featured });
      }
      if (method === 'GET' && path === '/api/products') {
        const isMember = !!(await sessionUser(db, req, 'customer'));
        const all = (await kvGet(db, 'products', [])).map(normalize).filter(visible);
        let items = isMember ? all : all.filter((p) => p.visibility === 'public');
        const q = url.searchParams;
        const zone = q.get('zone'); if (zone) items = items.filter((p) => p.zone === zone);
        const kw = (q.get('q') || '').trim().toLowerCase();
        if (kw) items = items.filter((p) => JSON.stringify([p.id, p.title, p.category, p.style, p.scene, p.fabric]).toLowerCase().includes(kw));
        const gender = q.get('gender'); if (gender) items = items.filter((p) => (p.gender || 'unisex') === gender);
        for (const k of ['category', 'style', 'scene', 'fabric', 'grade', 'reason']) {
          const v = q.get(k); if (v) items = items.filter((p) => p[k] === v);
        }
        const color = q.get('color');
        if (color) items = items.filter((p) => (p.colors || []).some((c) => c.code === color && (c.sizes || []).some((s) => Number(s.stock || 0) > 0)));
        const size = q.get('size'); if (size) items = items.filter((p) => sizeCodes(p).includes(size));
        const sort = q.get('sort') || 'newest';
        if (isMember && sort === 'price_asc') items.sort((a, b) => (a.price || 0) - (b.price || 0));
        else if (isMember && sort === 'price_desc') items.sort((a, b) => (b.price || 0) - (a.price || 0));
        else items.sort((a, b) => String(b.addedAt || '').localeCompare(String(a.addedAt || '')));
        return json(200, { total: items.length, totalAll: all.length, guest: !isMember, products: items.map((p) => publicView(p, isMember)) });
      }
      if (method === 'GET' && path.startsWith('/api/products/')) {
        const id = decodeURIComponent(path.slice('/api/products/'.length));
        const products = (await kvGet(db, 'products', [])).map(normalize);
        const p = products.find((x) => x.id === id);
        if (!p) return json(404, { error: 'not_found', message: '商品不存在' });
        if (!visible(p)) return json(410, { error: 'gone', message: '这一款已经下架' });
        const isMember = !!(await sessionUser(db, req, 'customer'));
        if (!isMember && p.visibility === 'member') return json(404, { error: 'member_only', message: '该款式注册后可见' });
        return json(200, publicView(p, isMember));
      }
      if (method === 'GET' && path === '/api/taxonomy')
        return json(200, { taxonomy: await kvGet(db, 'taxonomy', {}) });
      if (method === 'GET' && path === '/api/locale') {
        const country = String((req.cf && req.cf.country) || req.headers.get('cf-ipcountry') || '').toUpperCase();
        const ZH = ['CN','TW','HK','MO','SG','MY'];
        const ES = ['ES','MX','AR','CO','CL','PE','VE','EC','GT','CU','BO','DO','HN','PY','SV','NI','CR','PA','UY','PR'];
        const FR = ['FR','BE','CH','CA','LU','MC','SN','CI','CM','ML','BF','NE','TD','MG','CD','CG','GA','BJ','TG','GN','RW'];
        const lang = ZH.includes(country) ? 'zh' : ES.includes(country) ? 'es' : FR.includes(country) ? 'fr' : 'en';
        return json(200, { country: country || null, lang });
      }
      if (method === 'GET' && path === '/api/fx') {
        const FX_TTL = 6 * 3600 * 1000;
        let cache = await kvGet(db, 'fxCache', null);
        if (!cache || !cache.rates || Date.now() - (cache.updatedAt || 0) > FX_TTL) {
          try {
            const r = await fetch('https://open.er-api.com/v6/latest/CNY');
            if (r.ok) {
              const d = await r.json();
              if (d && d.rates && d.rates.USD) {
                cache = { base: 'CNY', rates: d.rates, updatedAt: Date.now(), source: 'open.er-api.com' };
                await kvSet(db, 'fxCache', cache);
              }
            }
          } catch (e) { /* keep stale cache */ }
        }
        if (!cache || !cache.rates) cache = { base: 'CNY', rates: { CNY: 1, USD: 0.14, EUR: 0.13, GBP: 0.11, JPY: 21, KRW: 190, AUD: 0.21, CAD: 0.19, SGD: 0.18, HKD: 1.09, TWD: 4.4, MYR: 0.62, THB: 4.8, VND: 3500, PHP: 8.2, IDR: 2250, INR: 11.8, AED: 0.51, SAR: 0.53, BRL: 0.85, MXN: 2.4, ZAR: 2.55, TRY: 4.85, RUB: 13.5 }, updatedAt: 0, source: 'fallback' };
        return json(200, cache);
      }

      // --- customer auth ---
      if (method === 'GET' && path === '/api/auth/session') {
        const cust = await sessionUser(db, req, 'customer');
        let name = '';
        if (cust) {
          const row = await db.prepare('SELECT payload FROM enquiries WHERE customer = ? ORDER BY created_at DESC LIMIT 5').bind(cust).all();
          for (const r of row.results) { const e = JSON.parse(r.payload); if (e.contact && e.contact.name) { name = e.contact.name; break; } }
          if (!name) name = cust.split('@')[0];
        }
        return json(200, { customer: cust, customerName: name });
      }
      if (method === 'POST' && path.startsWith('/api/auth/')) {
        const action = path.slice('/api/auth/'.length);
        if (action === 'logout') { await endSession(db, req, 'customer'); return json(200, { ok: true }, cookieHeader('customer', '', 0)); }
        if (action === 'password') {
          const cust = await sessionUser(db, req, 'customer');
          if (!cust) return json(401, { message: '请先登录' });
          const pwKey = `pw:${cust}`;
          if (await rateCount(db, pwKey, 900) >= 5) return tooMany();
          const u = await db.prepare('SELECT pass_salt, pass_hash FROM users WHERE email = ?').bind(cust).first();
          if (!u || (await pbkdf2(String(body.currentPassword || ''), u.pass_salt)) !== u.pass_hash) { await rateHit(db, pwKey); return json(400, { message: '当前密码不正确' }); }
          await rateClear(db, pwKey);
          if (String(body.password || '').length < 8) return json(400, { message: '新密码至少 8 位' });
          const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
          await db.prepare('UPDATE users SET pass_salt = ?, pass_hash = ? WHERE email = ?').bind(salt, await pbkdf2(String(body.password), salt), cust).run();
          const curTok = (parseCookies(req).offcut_customer || '');
          const curHash = curTok ? await sha256hex(curTok) : '';
          await db.prepare("DELETE FROM sessions WHERE email = ? AND role = 'customer' AND token_hash != ?").bind(cust, curHash).run();
          await endSession(db, req, 'customer');
          return json(200, { ok: true }, cookieHeader('customer', '', 0));
        }
        if (action === 'register' || action === 'login') {
          const email = String(body.email || '').trim().toLowerCase();
          const password = String(body.password || '');
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json(400, { message: '请输入有效邮箱' });
          if (password.length < 8) return json(400, { message: '密码至少 8 位' });
          const ip = ipKey(req);
          if (action === 'register') {
            if (await rateCount(db, `reg:${ip}`, 3600) >= 5) return tooMany();
            const exists = await db.prepare('SELECT email FROM users WHERE email = ?').bind(email).first();
            if (exists) { await rateHit(db, `reg:${ip}`); return json(400, { message: '该邮箱已注册，请直接登录' }); }
            const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
            await db.prepare('INSERT INTO users(email, pass_salt, pass_hash, created_at, disabled) VALUES (?,?,?,?,0)')
              .bind(email, salt, await pbkdf2(password, salt), nowIso()).run();
            await rateHit(db, `reg:${ip}`);
          } else {
            const key = `cust:${ip}:${email}`;
            if (await rateCount(db, key, 900) >= 10) return tooMany();
            const u = await db.prepare('SELECT pass_salt, pass_hash, disabled FROM users WHERE email = ?').bind(email).first();
            if (!u || u.disabled || (await pbkdf2(password, u.pass_salt)) !== u.pass_hash) { await rateHit(db, key); return json(401, { message: '账号或密码不正确' }); }
            await rateClear(db, key);
          }
          await endSession(db, req, 'customer');
          return json(200, { role: 'customer', identifier: email }, await startSession(db, 'customer', email, CUSTOMER_TTL));
        }
        return json(404, { message: '接口不存在' });
      }

      if (method === 'POST' && path === '/api/ai/recommend') {
        const aiKey = `ai:${ipKey(req)}`;
        if (await rateCount(db, aiKey, 3600) >= 30) return tooMany();
        await rateHit(db, aiKey);
        const message = String(body.message || '').slice(0, 500);
        const lang = ['zh', 'en', 'es', 'fr'].includes(body.lang) ? body.lang : 'en';
        const isMember = !!(await sessionUser(db, req, 'customer'));
        const allRaw = (await kvGet(db, 'products', [])).map(normalize).filter(visible);
        const all = allRaw.filter((p) => isMember || p.visibility !== 'member');
        const kw = message.toLowerCase();
        const CAT_KW = [
          ['polos', /polo|保罗衫/], ['tshirts', /t恤|t-shirt|tshirt|tee|短袖衫/],
          ['hoodies', /卫衣|hoodie|sweatshirt/], ['shirts', /衬衫|shirt(?!s)|chemise|camisa/],
          ['knitwear', /针织|毛衣|knit|sweater/], ['jackets', /夹克|jacket|皮衣|外套/],
          ['coats', /棉服|羽绒|大衣|coat|parka|派克/], ['trousers', /长裤|裤子|trousers|pants|西裤/],
          ['jeans', /牛仔|jeans|denim/], ['shorts', /短裤|shorts/], ['activewear', /运动服|activewear|速干衣/],
        ];
        const wantCats = CAT_KW.filter(([, re]) => re.test(kw)).map(([c]) => c);
        const score = (p) => {
          let s = p.featured ? 1 : 0;
          const hay = JSON.stringify([p.id, p.title, p.category, p.style, p.scene, p.fabric]).toLowerCase();
          if (wantCats.length && wantCats.includes(p.category)) s += 100;
          for (const tok of kw.split(/[^\p{L}\p{N}]+/u).filter((x) => x.length >= 2)) if (hay.includes(tok)) s += 3;
          if (/正式|商务|通勤|正装|上班|office|formal|business/.test(kw)) { if (p.scene === 'work') s += 20; if (['classic', 'workwear', 'minimal'].includes(p.style)) s += 8; if (['shirts', 'polos', 'trousers'].includes(p.category)) s += 6; }
          if (/夏|summer|凉|透气|速干|冰丝|清凉/.test(kw) && /ice|冰丝|速干|linen|棉麻|提花|匹印|满印/.test(hay)) s += 4;
          if (/冬|winter|保暖|加绒|厚|羽绒|棉服/.test(kw) && /fleece|加绒|加厚|毛衣|棉服|knit|派克/.test(hay)) s += 4;
          if (/街头|street|潮|oversize|宽松|微阔|落肩/.test(kw)) { if (['street', 'oversize'].includes(p.style)) s += 6; if (/oversize|宽松|落肩|微阔/.test(hay)) s += 3; }
          if (/便宜|低价|cheap|budget|走量/.test(kw) && ['tshirts', 'shorts', 'polos'].includes(p.category)) s += 2;
          if (/提花|jacquard/.test(kw) && /提花/.test(hay)) s += 6;
          if (/印花|print/.test(kw) && /印花|满印|匹印/.test(hay)) s += 6;
          if (/皮衣|皮夹克|leather/.test(kw) && /皮/.test(hay)) s += 6;
          return s;
        };
        let pool = all.map((p) => [score(p), p]).sort((a, b) => b[0] - a[0]);
        if (wantCats.length) {
          const inCat = pool.filter(([, p]) => wantCats.includes(p.category));
          if (inCat.length) pool = inCat;
        }
        const candidates = pool.slice(0, 12).map(([, p]) => p);
        const catHidden = !isMember && wantCats.length && !all.some((p) => wantCats.includes(p.category)) && allRaw.some((p) => wantCats.includes(p.category));
        let reply = ''; let ids = []; let engine = 'scoring'; let aiDebug = '';
        if (env.AI && message && candidates.length && !catHidden) {
          try {
            const cand = candidates.map((p) => ({ id: p.id, title: (p.title || {})[lang] || (p.title || {}).en || '', category: p.category, style: p.style, scene: p.scene, fabric: p.fabric, colors: (p.colors || []).length }));
            const prompt = 'You are OFFCUT\'s wholesale buying assistant. A buyer describes what they want. From the candidate products JSON below (already filtered to the right category), pick up to 4 best-matching products. Reply ONLY compact JSON: {"reply":"one or two friendly sentences in the buyer language explaining the picks","ids":["RG-XXXX"]}. Use only ids from the candidates. Buyer language code: ' + lang + '. Buyer request: ' + JSON.stringify(message) + '. Candidates: ' + JSON.stringify(cand);
            const out = await env.AI.run('@cf/meta/llama-3.1-8b-instruct-fast', { messages: [{ role: 'user', content: prompt }], max_tokens: 400 });
            const resp = out && out.response;
            const raw = (typeof resp === 'string' ? resp : JSON.stringify(resp || '')).replace(/```json|```/g, '');
            aiDebug = raw.slice(0, 300);
            try {
              const parsed = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
              reply = String(parsed.reply || '');
              ids = (parsed.ids || []).filter((id) => candidates.some((c) => c.id === id)).slice(0, 4);
            } catch (e2) {
              ids = [...new Set((raw.match(/RG-[A-Z0-9]+/g) || []))].filter((id) => candidates.some((c) => c.id === id)).slice(0, 4);
            }
            if (ids.length) engine = 'workers-ai';
          } catch (e) { aiDebug = 'ERR: ' + String(e && e.message || e).slice(0, 200); /* fall through to scoring */ }
        }
        if (!ids.length) {
          ids = candidates.slice(0, 4).map((p) => p.id);
          reply = catHidden
            ? (lang === 'zh' ? '你要的这类款式目前是会员可见款，免费注册登录后就能看到全部。我先给你看几款公开的相近款式，点开看详情。' : 'Styles like that are member-only right now — register free to see them all. Meanwhile, here are a few similar public styles.')
            : (lang === 'zh' ? '按你的偏好，我从在售款里挑了这几款，点开看详情，喜欢就加入询盘清单问价。' : 'Based on your preferences, here are a few styles worth a look — open one and add it to your enquiry list for a quote.');
        }
        const products = ids.map((id) => all.find((p) => p.id === id)).filter(Boolean).map((p) => {
          const c0 = (p.colors || [])[0] || {};
          return { id: p.id, title: p.title, category: p.category, cover: (typeof p.coverImage === 'string' && p.coverImage) || (c0.images && c0.images.main) || '', visibility: p.visibility || 'public', colors: (p.colors || []).length };
        });
        const opsOk = !!env.OPS_TOKEN && (await timingSafeEqual(req.headers.get('x-ops-token') || '', env.OPS_TOKEN));
        return json(200, opsOk ? { reply, products, engine, aiDebug } : { reply, products, engine });
      }

      // --- admin auth ---
      if (method === 'GET' && path === '/api/admin/auth/session')
        return json(200, { admin: await sessionUser(db, req, 'admin'), staff: await sessionUser(db, req, 'staff'), setup: false, adminConfigured: true });
      if (method === 'POST' && path === '/api/staff/auth/login') {
        const username = String(body.username || '').trim().toLowerCase();
        const staffKey = `staff:${ipKey(req)}:${username}`;
        const staffGlobalKey = `staff-global:${username}`;
        if (await rateCount(db, staffKey, 900) >= 5 || await rateCount(db, staffGlobalKey, 900) >= 15) return tooMany();
        const staff = await kvGet(db, 'staffAccounts', {});
        const rec = staff[username];
        const hash = await pbkdf2(String(body.password || ''), rec ? rec.salt : '00000000000000000000000000000000');
        if (!rec || rec.disabled || hash !== rec.hash) { await rateHit(db, staffKey); await rateHit(db, staffGlobalKey); return json(401, { message: '账号或密码不正确' }); }
        await rateClear(db, staffKey);
        await endSession(db, req, 'staff');
        return json(200, { role: 'staff', identifier: username }, await startSession(db, 'staff', username, ADMIN_TTL));
      }
      if (method === 'POST' && path === '/api/staff/auth/logout') { await endSession(db, req, 'staff'); return json(200, { ok: true }, cookieHeader('staff', '', 0)); }
      if (method === 'POST' && path.startsWith('/api/admin/auth/')) {
        const action = path.slice('/api/admin/auth/'.length);
        if (action === 'logout') { await endSession(db, req, 'admin'); return json(200, { ok: true }, cookieHeader('admin', '', 0)); }
        if (action === 'login') {
          const key = `admin:${ipKey(req)}`;
          if (await rateCount(db, key, 900) >= 5 || await rateCount(db, 'admin:global', 900) >= 30) return tooMany();
          const ok = !!env.ADMIN_PASSWORD && (await timingSafeEqual(String(body.password || ''), env.ADMIN_PASSWORD));
          if (!ok) { await rateHit(db, key); await rateHit(db, 'admin:global'); return json(401, { message: '账号或密码不正确' }); }
          await rateClear(db, key);
          await endSession(db, req, 'admin');
          return json(200, { role: 'admin', identifier: 'admin' }, await startSession(db, 'admin', 'admin', ADMIN_TTL));
        }
        return json(404, { message: '接口不存在' });
      }

      // --- customer enquiry + commerce ---
      if (method === 'POST' && path === '/api/enquiries') {
        const cust = await sessionUser(db, req, 'customer');
        if (!cust) return json(401, { message: '请先登录顾客账号' });
        if (await rateCount(db, `enq:${cust}`, 3600) >= 20) return tooMany();
        const products = await kvGet(db, 'products', []);
        const r = cleanItems(products, body.items || [], await minPieces(db));
        if (r.err) return json(r.err[0], r.err[1]);
        const contact = {};
        for (const k of ['name', 'company', 'email', 'whatsapp', 'country', 'destination', 'timeline', 'note'])
          contact[k] = String((body.contact || {})[k] || '').trim().slice(0, 2000);
        if (!contact.email && !contact.whatsapp) contact.email = cust;
        const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
        const enq = {
          id: 'ENQ' + stamp + hex(crypto.getRandomValues(new Uint8Array(2))).toUpperCase(),
          items: r.cleaned, totalQty: r.totalQty, wholesaleQty: r.wholesaleQty, tailQty: r.tailQty, tailSubtotal: r.tailSubtotal,
          priceType: 'EXW', contact, status: 'new', createdAt: nowIso(), customer: cust, messages: [], lang: ['zh', 'en', 'es', 'fr'].includes(body.lang) ? body.lang : 'en',
        };
        await saveEnquiry(db, enq);
        await rateHit(db, `enq:${cust}`);
        return json(201, { enquiryId: enq.id, itemCount: r.cleaned.length, totalQty: r.totalQty, wholesaleQty: r.wholesaleQty, tailQty: r.tailQty, message: '询盘单已提交' });
      }
      if (method === 'POST' && path === '/api/customer/enquiry/items') {
        const cust = await sessionUser(db, req, 'customer');
        if (!cust) return json(401, { message: '请先登录顾客账号' });
        if (await rateCount(db, `items:${cust}`, 3600) >= 30) return tooMany();
        const enq = await getEnquiry(db, String(body.id || ''));
        if (!enq || enq.archivedAt || enq.customer !== cust) return json(404, { message: '询盘不存在。' });
        if (!['new', 'contacted', 'quoted', 'negotiating'].includes(enq.status)) return json(409, { message: '该询盘已转订单或已关闭，不能修改。' });
        const r = cleanItems(await kvGet(db, 'products', []), body.items || [], await minPieces(db));
        if (r.err) return json(r.err[0], r.err[1]);
        Object.assign(enq, { items: r.cleaned, totalQty: r.totalQty, wholesaleQty: r.wholesaleQty, tailQty: r.tailQty, tailSubtotal: r.tailSubtotal, status: 'negotiating' });
        delete enq.quote;
        enq.messages.push({ sender: 'customer', text: '客户更新了询盘清单。', time: nowIso() });
        await saveEnquiry(db, enq);
        await rateHit(db, `items:${cust}`);
        return json(200, { id: enq.id, status: enq.status, totalQty: enq.totalQty, wholesaleQty: enq.wholesaleQty, tailQty: enq.tailQty, itemCount: enq.items.length, message: '清单已更新，等待商家重新报价' });
      }
      if (method === 'POST' && path === '/api/customer/enquiry/message') {
        const cust = await sessionUser(db, req, 'customer');
        if (!cust) return json(401, { message: '请先登录顾客账号' });
        if (await rateCount(db, `msg:${cust}`, 3600) >= 60) return tooMany();
        const enq = await getEnquiry(db, String(body.id || ''));
        if (!enq || enq.customer !== cust) return json(404, { message: '询盘不存在。' });
        if (enq.archivedAt || ['closed', 'invalid'].includes(enq.status)) return json(409, { message: '该询盘已关闭，不能再留言。' });
        const text = String(body.text || '').trim().slice(0, 2000);
        if (!text) return json(400, { message: '请输入消息内容' });
        enq.messages.push({ sender: 'customer', text, time: nowIso() });
        if (enq.status === 'quoted') enq.status = 'negotiating';
        await saveEnquiry(db, enq);
        await rateHit(db, `msg:${cust}`);
        return json(200, { ok: true });
      }
      if (method === 'POST' && path === '/api/customer/quote') {
        const cust = await sessionUser(db, req, 'customer');
        if (!cust) return json(401, { message: '请先登录顾客账号' });
        if (await rateCount(db, `quote:${cust}`, 3600) >= 30) return tooMany();
        const enq = await getEnquiry(db, String(body.id || ''));
        if (!enq || enq.archivedAt || enq.customer !== cust) return json(404, { message: '询盘不存在。' });
        const existing = await db.prepare("SELECT payload FROM orders WHERE customer = ? AND status NOT IN ('expired','cancelled','refunded')").bind(cust).all();
        const linked = existing.results.map((r) => JSON.parse(r.payload)).find((o) => o.enquiryId === enq.id);
        if (linked) return json(200, { orderId: linked.id });
        const details = enq.quote;
        if (!['quoted', 'negotiating', 'accepted'].includes(enq.status) || !details || Date.parse(details.expiresAt) < Date.now())
          return json(409, { message: '报价缺失或已过期。' });
        if ((body.provider || 'bank') !== 'bank') return json(409, { message: '该收款方式未启用。' });
        const products = (await kvGet(db, 'products', [])).map(normalize);
        const reservedMap = await tailAwaitingReserved(db, enq.id);
        const short = [];
        for (const r of enq.items) if (r.zone === 'tail') {
          const have = tailStockOf(products, r.styleId, r.color, r.size) - (reservedMap.get(`${r.styleId}|${r.color}|${r.size}`) || 0);
          if (r.qty > have) short.push(`${r.styleId} (${r.color}/${r.size}) 可订 ${Math.max(0, have)} 件`);
        }
        if (short.length) return json(409, { message: '尾货库存不足：' + short.join('；') + '。请联系商家调整后再接受报价。' });
        const qItems = details.items || [];
        const zones = new Set(qItems.map((it) => it.zone || 'regular'));
        const kind = zones.size > 1 ? 'mixed' : (zones.has('tail') ? 'tail' : 'wholesale');
        const oid = (kind === 'mixed' ? 'ORD' : kind === 'tail' ? 'TW' : 'B2B') + hex(crypto.getRandomValues(new Uint8Array(7))).toUpperCase();
        const qMap = new Map(qItems.map((qi) => [`${qi.styleId}|${qi.color}|${qi.size}`, qi]));
        const itemDetails = enq.items.map((r) => {
          const prod = products.find((p) => p.id === r.styleId) || {};
          const qi = qMap.get(`${r.styleId}|${r.color}|${r.size}`) || {};
          let image = prod.coverImage || '';
          for (const c of prod.colors || []) if (c.code === r.color && c.images && c.images.main) image = c.images.main;
          return { id: r.styleId, zone: r.zone, title: prod.title || r.title || {}, color: r.color, size: r.size, qty: r.qty, unitPriceMinor: qi.unitPriceMinor || 0, lineTotalMinor: qi.lineTotalMinor || 0, image };
        });
        const contact = enq.contact || {};
        const order = {
          id: oid, kind, priceType: 'EXW', provider: 'bank', customer: cust, status: 'awaiting_confirm',
          createdAt: nowIso(), items: enq.items.map((r) => r.styleId), itemDetails, enquiryId: enq.id,
          currency: details.currency, wholesaleTotalMinor: details.wholesaleTotalMinor || 0, tailTotalMinor: details.tailTotalMinor || 0,
          amountMinor: details.amountMinor, amount: details.amountMinor / 100, terms: details.terms,
          shipping: { name: contact.name || '', phone: contact.whatsapp || '', line1: contact.destination || '', country: contact.country || '' },
          reserved: false, lang: enq.lang || 'en',
        };
        await saveOrder(db, order);
        enq.status = 'accepted';
        await saveEnquiry(db, enq);
        await rateHit(db, `quote:${cust}`);
        await notifyCustomer(db, cust, 'order_submitted', { id: oid }, orderCtx(order));
        return json(200, { orderId: oid, status: 'awaiting_confirm', message: '订单已提交，等待商家确定' });
      }
      if (method === 'POST' && path === '/api/checkout/cancel') {
        const cust = await sessionUser(db, req, 'customer');
        if (!cust) return json(401, { message: '请先登录顾客账号' });
        const order = await getOrder(db, String(body.orderId || body.id || ''));
        if (!order || order.customer !== cust) return json(404, { message: '订单不存在。' });
        if (!['awaiting_confirm', 'pending'].includes(order.status)) return json(409, { message: '该订单状态不可取消。' });
        if (order.reserved) { await adjustTailStock(db, order, +1); order.reserved = false; }
        order.status = 'cancelled';
        await saveOrder(db, order);
        await rollbackEnquiryAfterCancel(db, order);
        await notifyCustomer(db, cust, 'cancelled', { id: order.id }, orderCtx(order));
        return json(200, { ok: true, status: 'cancelled' });
      }
      if (method === 'POST' && path === '/api/style-requests') {
        const cust = await sessionUser(db, req, 'customer');
        if (!cust) return json(401, { message: '请先登录顾客账号' });
        if (await rateCount(db, `sr:${cust}`, 3600) >= 10) return tooMany();
        const description = String(body.description || '').trim().slice(0, 2000);
        if (description.length < 5) return json(400, { message: '请简单描述你想找的款式' });
        let image = '';
        if (body.image) { image = await storeAsset(db, body.image, 'style-request'); if (!image) return json(400, { message: '图片无效或过大（仅 JPG/PNG/WebP，3MB 内）' }); }
        const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
        const sr = {
          id: 'SR' + stamp + hex(crypto.getRandomValues(new Uint8Array(2))).toUpperCase(),
          customer: cust, description, image,
          category: String(body.category || '').trim().slice(0, 60),
          qty: Math.max(0, Math.min(100000, parseInt(body.qty, 10) || 0)),
          targetPrice: String(body.targetPrice || '').trim().slice(0, 60),
          whatsapp: String(body.whatsapp || '').trim().slice(0, 40),
          lang: ['zh', 'en', 'es', 'fr'].includes(body.lang) ? body.lang : 'en',
          status: 'new', foundProductId: '', messages: [], createdAt: nowIso(), updatedAt: nowIso(),
        };
        const list = await getStyleRequests(db);
        list.unshift(sr);
        await saveStyleRequests(db, list);
        await rateHit(db, `sr:${cust}`);
        await notifyAdmin(db, 'OFFCUT 新找款咨询 ' + sr.id + '（' + cust + '）：' + description.slice(0, 120) + (image ? '（附图）' : '') + '。后台「找款咨询」处理。');
        return json(201, { id: sr.id, status: sr.status });
      }
      if (method === 'GET' && path === '/api/style-requests') {
        const cust = await sessionUser(db, req, 'customer');
        if (!cust) return json(401, { message: '请先登录顾客账号' });
        const mine = (await getStyleRequests(db)).filter((x) => x.customer === cust);
        return json(200, { requests: mine });
      }
      if (method === 'POST' && path === '/api/style-requests/message') {
        const cust = await sessionUser(db, req, 'customer');
        if (!cust) return json(401, { message: '请先登录顾客账号' });
        const list = await getStyleRequests(db);
        const sr = list.find((x) => x.id === String(body.id || '') && x.customer === cust);
        if (!sr) return json(404, { message: '找款咨询不存在。' });
        if (sr.status === 'closed') return json(409, { message: '该咨询已关闭。' });
        const text = String(body.text || '').trim().slice(0, 2000);
        if (!text) return json(400, { message: '请输入留言内容' });
        sr.messages.push({ sender: 'customer', text, time: nowIso() });
        sr.updatedAt = nowIso();
        await saveStyleRequests(db, list);
        await notifyAdmin(db, 'OFFCUT 找款咨询 ' + sr.id + ' 有客户新留言：' + text.slice(0, 100));
        return json(200, { ok: true });
      }
      if (method === 'GET' && path === '/api/notifications') {
        const cust = await sessionUser(db, req, 'customer');
        if (!cust) return json(401, { message: '请先登录顾客账号' });
        const mine = (await kvGet(db, 'notifications', [])).filter((n) => n.email === cust).slice(0, 50);
        return json(200, { notifications: mine, unread: mine.filter((n) => !n.read).length });
      }
      if (method === 'POST' && path === '/api/notifications/read') {
        const cust = await sessionUser(db, req, 'customer');
        if (!cust) return json(401, { message: '请先登录顾客账号' });
        const notes = await kvGet(db, 'notifications', []);
        const ids = new Set((body.ids || []).map(String));
        let changed = false;
        for (const n of notes) if (n.email === cust && !n.read && (body.all || ids.has(n.id))) { n.read = true; changed = true; }
        if (changed) await kvSet(db, 'notifications', notes);
        return json(200, { ok: true });
      }
      if (method === 'GET' && path === '/api/customer/activity') {
        const cust = await sessionUser(db, req, 'customer');
        if (!cust) return json(401, { message: '请先登录顾客账号' });
        await expireOrders(db);
        const rows = await db.prepare('SELECT payload FROM enquiries WHERE customer = ? AND archived = 0 ORDER BY created_at DESC').bind(cust).all();
        const orows = await db.prepare('SELECT payload FROM orders WHERE customer = ? ORDER BY created_at DESC').bind(cust).all();
        const settings = await getSettings(db);
        const myOrders = orows.results.map((r) => orderView(JSON.parse(r.payload)));
        const hasPending = myOrders.some((o) => o.status === 'pending');
        return json(200, {
          orders: myOrders,
          enquiries: rows.results.map((r) => { const e = JSON.parse(r.payload); return { ...e, paymentMethods: e.quote ? ['bank'] : [] }; }),
          bankInstructions: hasPending ? settings.bankInstructions : '',
        });
      }
      if (path.startsWith('/api/checkout/'))
        return json(400, { message: '在线支付（Stripe/PayPal）随完整后台上线，当前订单请用银行汇款' });

      // --- admin ---
      if (path.startsWith('/api/admin/') || path.startsWith('/api/assets') || (path.startsWith('/api/taxonomy') && method === 'POST')) {
        let admin = await sessionUser(db, req, 'admin');
        if (!admin) {
          // Automation token (monitoring crons): independent of the human admin
          // password so password rotation never breaks ops checks.
          const opsTok = req.headers.get('x-ops-token') || '';
          if (opsTok && env.OPS_TOKEN) {
            const opsKey = `ops:${ipKey(req)}`;
            if (await rateCount(db, opsKey, 900) >= 10) return tooMany();
            if (await timingSafeEqual(opsTok, env.OPS_TOKEN)) { admin = 'ops'; await rateClear(db, opsKey); }
            else await rateHit(db, opsKey);
          }
        }
        const staffUser = admin ? null : await sessionUser(db, req, 'staff');
        const actorName = admin === 'ops' ? 'ops' : admin ? 'admin' : 'staff:' + staffUser;
        if (!admin && !staffUser) return json(401, { message: '请先登录管理后台' });
        if (staffUser) {
          const staffOk =
            (method === 'GET' && (path === '/api/admin/products' || path.startsWith('/api/admin/products/') || path === '/api/assets' || path === '/api/admin/overview' || path === '/api/admin/sourcing')) ||
            (method === 'POST' && ['/api/admin/products/save', '/api/admin/products/edit', '/api/admin/products/status', '/api/admin/products/featured', '/api/admin/products/category', '/api/assets/upload', '/api/admin/ai/generate-listing', '/api/admin/sourcing/reply', '/api/admin/sourcing/status'].includes(path));
          if (!staffOk) return json(403, { message: '上货员账号无此权限' });
        }
        const settings = await getSettings(db);

        if (method === 'GET' && path === '/api/admin/overview') {
          await expireOrders(db);
          const products = (await kvGet(db, 'products', [])).map(normalize);
          const rows = await db.prepare("SELECT COUNT(*) AS n FROM enquiries WHERE archived = 0 AND status IN ('new','contacted','quoted','negotiating')").first();
          const users = await db.prepare('SELECT COUNT(*) AS n FROM users').first();
          const orows = await db.prepare('SELECT status, COUNT(*) AS n FROM orders GROUP BY status').all();
          const oc = Object.fromEntries(orows.results.map((r) => [r.status, r.n]));
          return json(200, { overview: {
            wholesale: products.filter((p) => p.zone === 'regular' && visible(p)).length,
            tail: products.filter((p) => p.zone === 'tail' && visible(p)).length,
            offSale: products.filter((p) => p.status === 'off_sale').length,
            drafts: products.filter((p) => p.status === 'draft').length,
            enquiries: rows.n, sourcingNew: (await getStyleRequests(db)).filter((x) => x.status === 'new').length, awaitingConfirm: oc.awaiting_confirm || 0, pending: oc.pending || 0,
            paid: oc.paid || 0, shipped: oc.shipped || 0,
            users: users.n, minPieces: settings.minPieces, contactEmail: settings.contactEmail, whatsapp: settings.whatsapp, bankInstructions: settings.bankInstructions, stripe: false, paypal: false, bank: !!settings.bankInstructions } });
        }
        if (method === 'GET' && path === '/api/admin/enquiries') {
          const rows = await db.prepare('SELECT payload FROM enquiries ORDER BY created_at DESC').all();
          return json(200, { total: rows.results.length, enquiries: rows.results.map((r) => JSON.parse(r.payload)) });
        }
        if (method === 'GET' && path === '/api/admin/products') {
          const products = (await kvGet(db, 'products', [])).map(normalize);
          return json(200, { total: products.length, products });
        }
        if (method === 'GET' && path.startsWith('/api/admin/products/')) {
          const id = decodeURIComponent(path.slice('/api/admin/products/'.length));
          const p = (await kvGet(db, 'products', [])).map(normalize).find((x) => x.id === id);
          if (!p) return json(404, { message: '商品不存在' });
          return json(200, { product: p });
        }
        if (method === 'GET' && path === '/api/admin/orders') {
          await expireOrders(db);
          const rows = await db.prepare('SELECT payload FROM orders ORDER BY created_at DESC').all();
          const allOrders = rows.results.map((r) => orderView(JSON.parse(r.payload)));
          const summary = { total: allOrders.length };
          for (const o of allOrders) summary[o.status] = (summary[o.status] || 0) + 1;
          const q = new URL(req.url).searchParams;
          const fStatus = q.get('status') || ''; const fKind = q.get('kind') || ''; const fQ = (q.get('q') || '').toLowerCase();
          const orders = allOrders.filter((o) =>
            (!fStatus || o.status === fStatus) &&
            (!fKind || o.kind === fKind) &&
            (!fQ || JSON.stringify(o).toLowerCase().includes(fQ)));
          return json(200, { total: orders.length, orders, summary });
        }
        if (method === 'GET' && path === '/api/admin/logs') return json(200, { logs: await kvGet(db, 'auditLog', []) });
        if (method === 'GET' && path === '/api/admin/sourcing') {
          const list = await getStyleRequests(db);
          const summary = { total: list.length, new: 0, searching: 0, found: 0, notfound: 0, closed: 0 };
          for (const x of list) if (summary[x.status] != null) summary[x.status]++;
          return json(200, { sourcing: list, summary });
        }
        if (method === 'POST' && path === '/api/admin/sourcing/reply') {
          const list = await getStyleRequests(db);
          const sr = list.find((x) => x.id === String(body.id || ''));
          if (!sr) return json(404, { message: '找款咨询不存在。' });
          if (sr.status === 'closed') return json(409, { message: '该咨询已关闭。' });
          const text = String(body.text || '').trim().slice(0, 2000);
          if (!text) return json(400, { message: '请输入回复内容' });
          sr.messages.push({ sender: staffUser ? 'staff' : 'admin', text, time: nowIso() });
          if (sr.status === 'new') sr.status = 'searching';
          sr.updatedAt = nowIso();
          await saveStyleRequests(db, list);
          await notifyCustomer(db, sr.customer, 'sr_reply', { id: sr.id }, srCtx(sr));
          await audit(db, { actor: actorName, action: 'sourcing.reply', id: sr.id });
          return json(200, { ok: true, status: sr.status });
        }
        if (method === 'POST' && path === '/api/admin/sourcing/status') {
          const list = await getStyleRequests(db);
          const sr = list.find((x) => x.id === String(body.id || ''));
          if (!sr) return json(404, { message: '找款咨询不存在。' });
          const next = String(body.status || '');
          if (!['searching', 'found', 'notfound', 'closed'].includes(next)) return json(400, { message: '状态无效' });
          if (next === 'found') {
            const pid = String(body.productId || '').trim();
            const products = (await kvGet(db, 'products', [])).map(normalize);
            if (!pid || !products.some((x) => x.id === pid)) return json(400, { message: '请填写已上架的商品款号' });
            sr.foundProductId = pid;
          }
          sr.status = next;
          sr.updatedAt = nowIso();
          await saveStyleRequests(db, list);
          if (next === 'found') await notifyCustomer(db, sr.customer, 'sr_found', { id: sr.id, product: sr.foundProductId }, srCtx(sr));
          if (next === 'notfound') await notifyCustomer(db, sr.customer, 'sr_notfound', { id: sr.id }, srCtx(sr));
          await audit(db, { actor: actorName, action: 'sourcing.status', id: sr.id, to: next, productId: sr.foundProductId || '' });
          return json(200, { ok: true, status: sr.status });
        }

        if (method === 'GET' && path === '/api/admin/outbox') {
          const outbox = await kvGet(db, 'outbox', []);
          return json(200, { pending: outbox.filter((o) => o.status === 'pending'), total: outbox.length });
        }
        if (method === 'POST' && path === '/api/admin/outbox/ack') {
          const outbox = await kvGet(db, 'outbox', []);
          const item = outbox.find((o) => o.id === String(body.id || ''));
          if (!item) return json(404, { message: '发件记录不存在。' });
          item.status = ['sent', 'handed', 'skipped', 'failed'].includes(body.status) ? body.status : 'sent';
          item.ackedAt = nowIso();
          if (body.note) item.note = String(body.note).slice(0, 300);
          await kvSet(db, 'outbox', outbox);
          return json(200, { ok: true, id: item.id, status: item.status });
        }

        if (method === 'GET' && path === '/api/admin/users') {
          const rows = await db.prepare('SELECT email, created_at, disabled FROM users ORDER BY created_at DESC').all();
          const counts = await db.prepare('SELECT customer, COUNT(*) AS n FROM enquiries GROUP BY customer').all();
          const cmap = Object.fromEntries(counts.results.map((r) => [r.customer, r.n]));
          const ocounts = await db.prepare('SELECT customer, COUNT(*) AS n FROM orders GROUP BY customer').all();
          const omap = Object.fromEntries(ocounts.results.map((r) => [r.customer, r.n]));
          const nowSec = Math.floor(Date.now() / 1000);
          const scounts = await db.prepare("SELECT email, COUNT(*) AS n FROM sessions WHERE role = 'customer' AND expires_at > ? GROUP BY email").bind(nowSec).all();
          const smap = Object.fromEntries(scounts.results.map((r) => [r.email, r.n]));
          let users = rows.results.map((u) => ({ email: u.email, createdAt: u.created_at, disabled: !!u.disabled, status: u.disabled ? 'disabled' : 'active', enquiries: cmap[u.email] || 0, enquiryCount: cmap[u.email] || 0, orderCount: omap[u.email] || 0, activeSessions: smap[u.email] || 0 }));
          const summary = { total: users.length, active: users.filter((u) => !u.disabled).length, disabled: users.filter((u) => u.disabled).length };
          const qStatus = url.searchParams.get('status') || '';
          const qText = (url.searchParams.get('q') || '').toLowerCase();
          if (qStatus) users = users.filter((u) => u.status === qStatus);
          if (qText) users = users.filter((u) => u.email.toLowerCase().includes(qText));
          return json(200, { users, summary });
        }
        if (method === 'GET' && path === '/api/admin/settings')
          return json(200, { minPieces: settings.minPieces, bankInstructions: settings.bankInstructions, contactEmail: settings.contactEmail, whatsapp: settings.whatsapp, fallback: true });
        if (method === 'POST' && path === '/api/admin/settings') {
          const next = { ...settings };
          if (body.minPieces !== undefined) {
            const v = Number(body.minPieces);
            if (!Number.isInteger(v) || v < 1) return json(400, { message: '起订量无效' });
            next.minPieces = v;
          }
          if (body.bankInstructions !== undefined) next.bankInstructions = String(body.bankInstructions).slice(0, 3000);
          if (body.contactEmail !== undefined) {
            const v = String(body.contactEmail).trim().slice(0, 200);
            if (v && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return json(400, { message: '联系邮箱格式无效' });
            next.contactEmail = v;
          }
          if (body.whatsapp !== undefined) {
            const v = String(body.whatsapp).trim().slice(0, 40);
            const digits = v.replace(/\D/g, '');
            if (v && (digits.length < 7 || digits.length > 15)) return json(400, { message: 'WhatsApp 号码无效' });
            next.whatsapp = v;
          }
          await kvSet(db, 'settings', next);
          await kvSet(db, 'minPieces', next.minPieces);
          const saved = await getSettings(db);
          return json(200, { ok: true, minPieces: saved.minPieces, contactEmail: saved.contactEmail, whatsapp: saved.whatsapp });
        }
        if (method === 'POST' && path === '/api/admin/enquiries/status') {
          const enq = await getEnquiry(db, String(body.id || ''));
          if (!enq) return json(404, { message: '询盘不存在。' });
          const TRANSITIONS = {
            new: ['contacted', 'closed', 'invalid'],
            contacted: ['quoted', 'negotiating', 'closed', 'invalid'],
            quoted: ['negotiating', 'closed', 'invalid'],
            negotiating: ['quoted', 'closed', 'invalid'],
            accepted: ['closed'],
            closed: ['negotiating'],
            invalid: ['new'],
          };
          if (!(TRANSITIONS[enq.status] || []).includes(body.status))
            return json(409, { message: `询盘当前为 ${enq.status}，不能直接改为 ${body.status}。` });
          if (body.status === 'quoted' && !enq.quote) return json(409, { message: '该询盘还没有报价，请先报价。' });
          const from = enq.status;
          enq.status = body.status;
          await saveEnquiry(db, enq);
          await audit(db, { actor: actorName, action: 'enquiry.status', id: enq.id, from, to: enq.status });
          return json(200, { ok: true, id: enq.id, status: enq.status });
        }
        if (method === 'POST' && path === '/api/admin/enquiries/reply') {
          const enq = await getEnquiry(db, String(body.id || ''));
          if (!enq) return json(404, { message: '询盘不存在。' });
          if (enq.archivedAt || ['closed', 'invalid'].includes(enq.status)) return json(409, { message: '该询盘已关闭或已归档，不能回复。' });
          const text = String(body.text || '').trim().slice(0, 2000);
          if (!text) return json(400, { message: '请输入回复内容' });
          enq.messages.push({ sender: 'admin', text, time: nowIso() });
          if (enq.status === 'new') enq.status = 'contacted';
          await saveEnquiry(db, enq);
          await notifyCustomer(db, enq.customer, 'reply', { id: enq.id }, enqCtx(enq));
          return json(200, { ok: true });
        }
        if (method === 'POST' && (path === '/api/admin/enquiries/archive' || path === '/api/admin/enquiries/purge')) {
          const ids = body.ids || (body.id ? [body.id] : []);
          if (!path.endsWith('purge') && body.restore) {
            for (const id of ids) { const e = await getEnquiry(db, String(id)); if (e) { delete e.archivedAt; await saveEnquiry(db, e); } }
            await audit(db, { actor: actorName, action: 'enquiry.restore', ids });
            return json(200, { ok: true });
          }
          if (!path.endsWith('purge')) {
            const orows = await db.prepare("SELECT payload FROM orders WHERE status IN ('awaiting_confirm','pending','paid','shipped')").all();
            const activeEnq = new Set(orows.results.map((r) => JSON.parse(r.payload).enquiryId));
            const blocked = ids.filter((id) => activeEnq.has(String(id)));
            if (blocked.length) return json(409, { message: '以下询盘有进行中的订单，不能归档：' + blocked.join('、') });
          }
          for (const id of ids) {
            if (path.endsWith('purge')) await db.prepare('DELETE FROM enquiries WHERE id = ?').bind(String(id)).run();
            else { const e = await getEnquiry(db, String(id)); if (e) { e.archivedAt = nowIso(); await saveEnquiry(db, e); } }
          }
          await audit(db, { actor: actorName, action: path.endsWith('purge') ? 'enquiry.purge' : 'enquiry.archive', ids });
          return json(200, { ok: true });
        }
        if (method === 'POST' && path === '/api/admin/enquiries/unarchive') {
          const enq = await getEnquiry(db, String(body.id || ''));
          if (!enq) return json(404, { message: '询盘不存在。' });
          delete enq.archivedAt;
          await saveEnquiry(db, enq);
          return json(200, { ok: true, id: enq.id, status: enq.status });
        }
        if (method === 'POST' && path === '/api/admin/quote') {
          const enq = await getEnquiry(db, String(body.id || ''));
          if (!enq || enq.archivedAt) return json(404, { message: '询盘不存在。' });
          if (['closed', 'accepted'].includes(enq.status)) return json(409, { message: '已关闭或已转订单的询盘不能重新报价。' });
          const currency = body.currency;
          const terms = String(body.terms || 'EXW 出厂价，不含运费与税费。').trim().slice(0, 3000);
          if (!CURRENCIES.includes(currency) || !terms) return json(400, { message: '请选择币种并填写 EXW 交付条款。' });
          const quotedItems = []; let wholesaleTotal = 0, tailTotal = 0, amount = 0;
          if (Array.isArray(body.items) && body.items.length) {
            const lookup = new Map(body.items.map((x) => [`${x.styleId}|${x.color}|${String(x.size || '').toUpperCase()}`, Number(x.unitPriceMinor || 0)]));
            for (const r of enq.items) {
              const unit = lookup.get(`${r.styleId}|${r.color}|${String(r.size).toUpperCase()}`) || 0;
              if (unit <= 0) return json(400, { message: `请为 ${r.styleId} (${r.color}/${r.size}) 填写大于 0 的 EXW 单价。` });
              const line = unit * r.qty;
              if (r.zone === 'tail') tailTotal += line; else wholesaleTotal += line;
              quotedItems.push({ styleId: r.styleId, zone: r.zone, title: r.title || {}, color: r.color, size: r.size, qty: r.qty, unitPriceMinor: unit, lineTotalMinor: line });
            }
            amount = wholesaleTotal + tailTotal;
          } else {
            amount = body.amountMinor;
            if (!Number.isInteger(amount) || amount <= 0 || amount > 999999999) return json(400, { message: '请填写有效的 EXW 报价金额。' });
          }
          enq.quote = { priceType: 'EXW', currency, items: quotedItems, wholesaleTotalMinor: wholesaleTotal, tailTotalMinor: tailTotal, amountMinor: amount, terms, expiresAt: new Date(Date.now() + 7 * 86400000).toISOString() };
          enq.status = 'quoted';
          await saveEnquiry(db, enq);
          await notifyCustomer(db, enq.customer, 'quote', { id: enq.id, amount: (amount / 100).toFixed(2), currency }, enqCtx(enq));
          await audit(db, { actor: actorName, action: 'enquiry.quote', id: enq.id, amountMinor: amount, currency });
          return json(200, { quote: enq.quote });
        }
        if (method === 'POST' && path.startsWith('/api/admin/orders/')) {
          const action = path.slice('/api/admin/orders/'.length);
          const order = await getOrder(db, String(body.id || ''));
          if (!order) return json(404, { message: '订单不存在。' });
          if (action === 'confirm-order') {
            if (order.status !== 'awaiting_confirm') return json(409, { message: '该订单不在待确认状态。' });
            const products = (await kvGet(db, 'products', [])).map(normalize);
            const short = [];
            for (const d of order.itemDetails || []) if (d.zone === 'tail') {
              const have = tailStockOf(products, d.id, d.color, d.size);
              if (d.qty > have) short.push(`${d.id} (${d.color}/${d.size}) 库存 ${have} 件`);
            }
            if (short.length) return json(409, { message: '尾货库存不足：' + short.join('；') });
            await adjustTailStock(db, order, -1);
            order.reserved = true;
            order.status = 'pending';
            order.lockUntil = new Date(Date.now() + 72 * 3600000).toISOString();
            await saveOrder(db, order);
            await notifyCustomer(db, order.customer, 'order_confirmed', { id: order.id, amount: (order.amountMinor / 100).toFixed(2), currency: order.currency }, orderCtx(order));
            return json(200, { ok: true, status: 'pending' });
          }
          if (action === 'bank' || action === 'confirm-paid') {
            const ref = String(body.reference || '').trim().slice(0, 160);
            if (order.provider !== 'bank' || !ref) return json(400, { message: '请选择电汇订单并填写银行回单编号。' });
            if (order.status !== 'pending') return json(409, { message: '该订单不在待付款状态。' });
            if (body.amountMinor !== order.amountMinor || body.currency !== order.currency) return json(409, { message: '实收金额或币种与订单不符。' });
            const all = await db.prepare('SELECT payload FROM orders').all();
            if (all.results.some((r) => { const o = JSON.parse(r.payload); return o.id !== order.id && o.provider === 'bank' && o.paymentReference === ref; }))
              return json(409, { message: '该银行回单已登记。' });
            order.status = 'paid'; order.paymentReference = ref; order.paidAt = nowIso();
            await saveOrder(db, order);
            await notifyCustomer(db, order.customer, 'paid', { id: order.id }, orderCtx(order));
            return json(200, { ok: true, status: 'paid' });
          }
          if (action === 'ship') {
            if (!['paid', 'shipped'].includes(order.status)) return json(409, { message: '仅已付款订单可发货。' });
            const carrier = String(body.carrier || '').trim().slice(0, 80);
            const tracking = String(body.tracking || '').trim().slice(0, 120);
            if (!carrier || !tracking) return json(400, { message: '请填写承运商与运单号。' });
            const updating = order.status === 'shipped';
            order.status = 'shipped'; order.carrier = carrier; order.tracking = tracking;
            if (!updating) order.shippedAt = nowIso();
            await saveOrder(db, order);
            await audit(db, { actor: actorName, action: updating ? 'order.ship.update' : 'order.ship', id: order.id, carrier, tracking });
            await notifyCustomer(db, order.customer, 'shipped', { id: order.id, carrier, tracking }, orderCtx(order));
            return json(200, { ok: true, status: 'shipped' });
          }
          if (action === 'refund') {
            if (!['paid', 'shipped', 'completed'].includes(order.status)) return json(409, { message: '仅已付款订单可退款。' });
            if (order.reserved) { await adjustTailStock(db, order, +1); order.reserved = false; }
            order.status = 'refunded'; order.refundedAt = nowIso();
            await saveOrder(db, order);
            await rollbackEnquiryAfterCancel(db, order);
            await audit(db, { actor: actorName, action: 'order.refund', id: order.id });
            await notifyCustomer(db, order.customer, 'refunded', { id: order.id }, orderCtx(order));
            return json(200, { ok: true, status: 'refunded' });
          }
          if (action === 'complete') {
            if (order.status !== 'shipped') return json(409, { message: '仅已发货订单可完成。' });
            order.status = 'completed';
            await saveOrder(db, order);
            await notifyCustomer(db, order.customer, 'completed', { id: order.id }, orderCtx(order));
            return json(200, { ok: true, status: 'completed' });
          }
          if (action === 'cancel') {
            if (!['awaiting_confirm', 'pending'].includes(order.status)) return json(409, { message: '该订单状态不可取消。' });
            if (order.reserved) { await adjustTailStock(db, order, +1); order.reserved = false; }
            order.status = 'cancelled';
            await saveOrder(db, order);
            await rollbackEnquiryAfterCancel(db, order);
            await audit(db, { actor: actorName, action: 'order.cancel', id: order.id });
            await notifyCustomer(db, order.customer, 'cancelled', { id: order.id }, orderCtx(order));
            return json(200, { ok: true, status: 'cancelled' });
          }
          if (action === 'note') {
            order.adminNote = String(body.note || '').slice(0, 1000);
            await saveOrder(db, order);
            return json(200, { ok: true });
          }
          if (action === 'reconcile') {
            const lineSum = (order.itemDetails || []).reduce((t, d) => t + Number(d.lineTotalMinor || 0), 0);
            const matched = lineSum > 0 && lineSum === order.amountMinor;
            return json(200, { ok: true, matched, amountMinor: order.amountMinor, lineSumMinor: lineSum, message: matched ? '订单金额与明细合计一致' : '订单金额与明细合计不一致，请核对报价' });
          }
          return json(404, { message: '接口不存在' });
        }
        if (method === 'POST' && (path === '/api/admin/products/save' || path === '/api/admin/products/edit')) {
          const src = body.product && typeof body.product === 'object' ? body.product : body;
          const products = await kvGet(db, 'products', []);
          const zone = src.zone === 'tail' ? 'tail' : 'regular';
          let id = String(src.id || '').trim().toUpperCase();
          if (!id) id = (zone === 'tail' ? 'TW-' : 'RG-') + hex(crypto.getRandomValues(new Uint8Array(3))).toUpperCase();
          const existingIdx = products.findIndex((p) => p.id === id);
          const existing = existingIdx >= 0 ? products[existingIdx] : null;
          if (existing && body.baseUpdatedAt && existing.updatedAt && String(body.baseUpdatedAt) !== String(existing.updatedAt))
            return json(409, { message: '该商品刚被他人修改，请刷新后重试，以免覆盖。' });
          const title = src.title || {};
          if (!String(title.zh || '').trim() && !String(title.en || '').trim()) return json(400, { message: '请填写商品标题（中文或英文至少一项）' });
          if (!String(src.category || '').trim()) return json(400, { message: '请选择商品类目' });
          const colors = [];
          for (const col of src.colors || []) {
            const urls = [];
            for (const im of col.images || []) {
              if (im.url) urls.push(String(im.url));
              else if (im.data) { const u = await storeAsset(db, im.data, im.name); if (u) urls.push(u); }
            }
            const mainIdx = Math.min(Math.max(0, Number(col.mainIndex) || 0), Math.max(0, urls.length - 1));
            const sizes = (col.sizes || []).map((s) => ({ code: String(s.code || '').toUpperCase(), stock: Math.max(0, Number(s.stock) || 0) })).filter((s) => s.code);
            colors.push({ code: String(col.code || 'black'), sizes, images: { main: urls[mainIdx] || '', details: urls.filter((_, i) => i !== mainIdx) } });
          }
          if (!colors.length || !colors.some((c) => c.sizes.length)) return json(400, { message: '请至少添加一个颜色及其尺码库存' });
          let coverImage = existing ? existing.coverImage || '' : '';
          if (src.coverImage) {
            if (src.coverImage.url) coverImage = String(src.coverImage.url);
            else if (src.coverImage.data) coverImage = (await storeAsset(db, src.coverImage.data, 'cover')) || coverImage;
            else if (src.coverImage.colorIndex != null) {
              const c = colors[src.coverImage.colorIndex];
              if (c) coverImage = c.images.main || coverImage;
            }
          }
          if (!coverImage) { const first = colors.find((c) => c.images.main); if (first) coverImage = first.images.main; }
          let publish = src.publish === true;
          if (staffUser) {
            // Merchandisers maintain listings but cannot change pricing or publish brand-new styles.
            if (existing) {
              src.price = existing.price; src.priceTiers = existing.priceTiers;
              src.priceVisibility = existing.priceVisibility; src.visibility = existing.visibility;
            } else publish = false;
          }
          const product = normalize({
            ...(existing || {}),
            id, zone, slug: (existing && existing.slug) || id.toLowerCase(),
            title: { zh: '', en: '', es: '', fr: '', ...title },
            listing: { description: { zh: '', en: '', es: '', fr: '', ...(src.description || (existing && existing.listing && existing.listing.description) || {}) } },
            category: String(src.category), style: String(src.style || 'minimal'), scene: String(src.scene || 'daily'),
            fabric: String(src.fabric || ''), gender: String(src.gender || 'unisex'),
            price: Number(src.price) || 0,
            grade: String(src.grade || 'A'), reason: String(src.reason || 'sample'), defectNote: String(src.defectNote || ''),
            visibility: src.visibility === 'member' ? 'member' : 'public',
            featured: 'featured' in src ? !!src.featured : !!(existing && existing.featured),
            priceVisibility: ['public', 'member', 'hidden'].includes(src.priceVisibility) ? src.priceVisibility : (zone === 'tail' ? 'public' : 'hidden'),
            packRule: src.packRule === 'full_run' ? 'full_run' : 'free',
            minPerVariant: Math.max(1, Number(src.minPerVariant) || 5),
            priceTiers: Array.isArray(src.priceTiers) ? src.priceTiers.filter((t) => Number(t.minQty) > 0 && Number(t.price) > 0).map((t) => ({ minQty: Number(t.minQty), price: Number(t.price) })) : [],
            measurements: src.measurements || (existing && existing.measurements) || '',
            manufacturer: 'manufacturer' in src ? String(src.manufacturer || '').trim().slice(0, 120) : String((existing && existing.manufacturer) || ''),
            materialNote: String(src.materialNote || ''),
            leadTime: String(src.leadTime || ''),
            colors, coverImage,
            status: publish ? 'on_sale' : (existing ? existing.status : 'draft'),
            addedAt: (existing && existing.addedAt) || nowIso(),
            updatedAt: nowIso(),
          });
          if (existingIdx >= 0) products[existingIdx] = product; else products.push(product);
          await kvSet(db, 'products', products);
          await audit(db, { actor: actorName, action: 'product.save', id, from: existing ? existing.status : null, to: product.status, publish: !!publish });
          return json(200, { ok: true, id, status: product.status, updatedAt: product.updatedAt, message: publish ? '商品已上架' : '草稿已保存' });
        }
        if (method === 'POST' && path === '/api/admin/products/status') {
          const ids = body.ids || (body.id ? [body.id] : []);
          if (!['on_sale', 'off_sale', 'draft'].includes(body.status)) return json(400, { message: '状态无效' });
          const products = await kvGet(db, 'products', []);
          const changes = [];
          for (const p of products) if (ids.includes(p.id)) { changes.push({ id: p.id, from: p.status, to: body.status }); p.status = body.status; p.updatedAt = nowIso(); }
          await kvSet(db, 'products', products);
          await audit(db, { actor: actorName, action: 'product.status', changes });
          return json(200, { ok: true, status: body.status });
        }
        if (method === 'POST' && path === '/api/admin/products/category') {
          const products = await kvGet(db, 'products', []);
          const p = products.find((x) => x.id === body.id);
          if (!p) return json(404, { message: '商品不存在' });
          const from = p.category;
          const cat = String(body.category || '').trim();
          const tx = await kvGet(db, 'taxonomy', {});
          const validCats = new Set(((tx && tx.categories) || []).map((c) => c.key));
          if (!cat || (validCats.size && !validCats.has(cat))) return json(400, { message: '类目无效，请从类目列表中选择。' });
          p.category = cat; p.updatedAt = nowIso();
          await kvSet(db, 'products', products);
          await audit(db, { actor: actorName, action: 'product.category', id: p.id, from, to: p.category });
          return json(200, { ok: true, category: p.category });
        }
        if (method === 'POST' && path === '/api/admin/products/featured') {
          const products = await kvGet(db, 'products', []);
          const p = products.find((x) => x.id === body.id);
          if (!p) return json(404, { message: '商品不存在' });
          if (body.featured && p.status !== 'on_sale') return json(400, { message: '只有在售商品可以设为首页主图。' });
          p.featured = !!body.featured; p.updatedAt = nowIso();
          await kvSet(db, 'products', products);
          await audit(db, { actor: actorName, action: 'product.featured', id: p.id, featured: p.featured });
          return json(200, { ok: true, featured: p.featured });
        }
        if (method === 'GET' && path === '/api/admin/audit') {
          return json(200, { log: await kvGet(db, 'auditLog', []) });
        }
        if (method === 'POST' && (path === '/api/admin/products/archive' || path === '/api/admin/products/purge')) {
          const ids = body.ids || (body.id ? [body.id] : []);
          let products = await kvGet(db, 'products', []);
          if (path.endsWith('purge')) products = products.filter((p) => !ids.includes(p.id));
          else if (body.restore) { for (const p of products) if (ids.includes(p.id) && p.status === 'archived') { p.status = 'on_sale'; p.updatedAt = nowIso(); } }
          else { for (const p of products) if (ids.includes(p.id)) { p.status = 'archived'; p.updatedAt = nowIso(); } }
          await kvSet(db, 'products', products);
          await audit(db, { actor: actorName, action: path.endsWith('purge') ? 'product.purge' : 'product.archive', ids });
          return json(200, { ok: true });
        }
        if (method === 'GET' && path === '/api/admin/staff') {
          const staff = await kvGet(db, 'staffAccounts', {});
          return json(200, { staff: Object.entries(staff).map(([username, r]) => ({ username, disabled: !!r.disabled, createdAt: r.createdAt })) });
        }
        if (method === 'POST' && path.startsWith('/api/admin/staff/')) {
          const action = path.slice('/api/admin/staff/'.length);
          const username = String(body.username || '').trim().toLowerCase();
          if (!/^[a-z0-9_.-]{3,32}$/.test(username)) return json(400, { message: '用户名需 3-32 位字母/数字' });
          const staff = await kvGet(db, 'staffAccounts', {});
          if (action === 'create') {
            const password = String(body.password || '');
            if (password.length < 8) return json(400, { message: '密码至少 8 位' });
            if (staff[username]) return json(400, { message: '该上货员账号已存在' });
            const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
            staff[username] = { salt, hash: await pbkdf2(password, salt), disabled: false, createdAt: nowIso() };
          } else if (action === 'status') {
            if (!staff[username]) return json(404, { message: '账号不存在' });
            staff[username].disabled = !!body.disabled;
            if (body.disabled) await db.prepare("DELETE FROM sessions WHERE email = ? AND role = 'staff'").bind(username).run();
          } else if (action === 'delete') {
            delete staff[username];
            await db.prepare("DELETE FROM sessions WHERE email = ? AND role = 'staff'").bind(username).run();
          } else return json(404, { message: '接口不存在' });
          await kvSet(db, 'staffAccounts', staff);
          await audit(db, { actor: actorName, action: 'staff.' + action, username });
          return json(200, { ok: true });
        }
        if (method === 'POST' && path.startsWith('/api/admin/users/')) {
          const action = path.slice('/api/admin/users/'.length);
          const email = String(body.email || '').trim().toLowerCase();
          if (action === 'status') {
            const disabled = body.status !== undefined ? body.status === 'disabled' : !!body.disabled;
            await db.prepare('UPDATE users SET disabled = ? WHERE email = ?').bind(disabled ? 1 : 0, email).run();
            if (disabled) await db.prepare("DELETE FROM sessions WHERE email = ? AND role = 'customer'").bind(email).run();
            return json(200, { ok: true, status: disabled ? 'disabled' : 'active' });
          }
          if (action === 'delete') {
            await db.prepare('DELETE FROM users WHERE email = ?').bind(email).run();
            await db.prepare("DELETE FROM sessions WHERE email = ? AND role = 'customer'").bind(email).run();
            return json(200, { ok: true });
          }
          if (action === 'create' || action === 'password') {
            const password = String(body.password || '');
            if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || password.length < 8) return json(400, { message: '邮箱或密码无效（密码至少 8 位）' });
            const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
            const hash = await pbkdf2(password, salt);
            if (action === 'create') {
              const exists = await db.prepare('SELECT email FROM users WHERE email = ?').bind(email).first();
              if (exists) return json(400, { message: '该邮箱已存在' });
              await db.prepare('INSERT INTO users(email, pass_salt, pass_hash, created_at, disabled) VALUES (?,?,?,?,0)').bind(email, salt, hash, nowIso()).run();
            } else {
              await db.prepare('UPDATE users SET pass_salt = ?, pass_hash = ? WHERE email = ?').bind(salt, hash, email).run();
              await db.prepare("DELETE FROM sessions WHERE email = ? AND role = 'customer'").bind(email).run();
            }
            return json(200, { ok: true });
          }
          return json(404, { message: '接口不存在' });
        }
        if (method === 'POST' && path === '/api/taxonomy') {
          const tx = await kvGet(db, 'taxonomy', {});
          const group = String(body.group || ''); const key = String(body.key || '').trim();
          if (!tx[group] || !key) return json(400, { message: '类目组或键无效' });
          const item = { key, labels: body.labels || { zh: key, en: key } };
          if (body.catGroup) item.group = String(body.catGroup);
          if (body.order != null) item.order = Number(body.order);
          const idx = tx[group].findIndex((x) => x.key === key);
          if (idx >= 0) tx[group][idx] = Object.assign({}, tx[group][idx], item); else tx[group].push(item);
          await kvSet(db, 'taxonomy', tx);
          return json(200, { ok: true, taxonomy: tx });
        }
        if (method === 'POST' && path === '/api/taxonomy/delete') {
          const tx = await kvGet(db, 'taxonomy', {});
          const group = String(body.group || ''); const key = String(body.key || '');
          if (group === 'categories') {
            const inUse = (await kvGet(db, 'products', [])).filter((p) => p.category === key && p.status !== 'archived').length;
            if (inUse) return json(409, { message: `该类目下还有 ${inUse} 款商品，请先把商品移到其他类目再删除。` });
          }
          if (tx[group]) tx[group] = tx[group].filter((x) => x.key !== key);
          await kvSet(db, 'taxonomy', tx);
          return json(200, { ok: true, taxonomy: tx });
        }
        if (method === 'GET' && path === '/api/assets') {
          const referenced = referencedAssetIds(await kvGet(db, 'products', []));
          const rows = await db.prepare('SELECT id, name, mime, created_at FROM assets ORDER BY created_at DESC').all();
          const assets = rows.results.map((r) => ({ id: r.id, url: '/media/' + r.id, name: r.name, mime: r.mime, createdAt: r.created_at, referenced: referenced.has(r.id) }));
          return json(200, { assets, archived: assets.filter((a) => !a.referenced), taxonomy: await kvGet(db, 'taxonomy', {}), ai: aiPublic(env, settings) });
        }
        if (method === 'POST' && path === '/api/assets/upload') {
          const u = await storeAsset(db, body.data, body.name);
          if (!u) return json(400, { message: '图片数据无效' });
          return json(200, { ok: true, url: u });
        }
        if (method === 'POST' && (path === '/api/assets/purge' || path === '/api/assets/archive')) {
          const referenced = referencedAssetIds(await kvGet(db, 'products', []));
          const ids = (body.ids || (body.id ? [body.id] : [])).map((x) => String(x).replace('/media/', ''));
          const targets = ids.length ? ids : [...(await db.prepare('SELECT id FROM assets').all()).results.map((r) => r.id)];
          let deleted = 0; const kept = [];
          for (const id of targets) {
            if (referenced.has(id)) { kept.push(id); continue; }
            const r = await db.prepare('DELETE FROM assets WHERE id = ?').bind(id).run();
            if (r.meta && r.meta.changes) deleted++;
          }
          await audit(db, { actor: actorName, action: 'assets.purge', deleted, kept });
          return json(200, { ok: true, deleted, kept });
        }
        if (method === 'GET' && path === '/api/admin/ai/test') {
          const cfg = aiConfig(env, settings);
          if (cfg.apiKey && cfg.model) {
            try {
              const resp = await fetch(cfg.baseUrl + '/models', { headers: { authorization: 'Bearer ' + cfg.apiKey } });
              const data = await resp.json().catch(() => ({}));
              const models = (data.data || []).map((m) => m.id).filter(Boolean);
              return json(200, { ok: resp.ok, engine: 'api', baseUrl: cfg.baseUrl, model: cfg.model, models, error: resp.ok ? '' : '接口返回 ' + resp.status });
            } catch (e) { return json(200, { ok: false, engine: 'api', baseUrl: cfg.baseUrl, model: cfg.model, error: String((e && e.message) || e) }); }
          }
          if (env.AI) return json(200, { ok: true, engine: 'workers-ai', model: 'llama-3.2-11b-vision', message: 'Workers AI 已启用（上架生成与选品助手）' });
          return json(200, { ok: true, engine: 'template', model: 'template', message: '未配置云端大模型，当前使用模板生成' });
        }
        if (method === 'POST' && (path === '/api/admin/ai/configure' || path === '/api/admin/ai/settings')) {
          const next = { ...settings, ai: { baseUrl: String(body.baseUrl || '').slice(0, 300), model: String(body.model || '').slice(0, 120), apiKey: body.apiKey ? String(body.apiKey).slice(0, 300) : (settings.ai && settings.ai.apiKey) || '' } };
          await kvSet(db, 'settings', next);
          return json(200, { ok: true, ai: aiPublic(env, next) });
        }
        if (method === 'POST' && (path === '/api/admin/ai/generate-listing' || path === '/api/assets/ai')) {
          const tx = await kvGet(db, 'taxonomy', {});
          return json(200, await aiListing(env, settings, tx, body));
        }
        if (method === 'POST' && path === '/api/admin/ai/packshot')
          return json(400, { message: '云端兜底不支持抠图生成电商图，请直接上传图片，或在本地完整版用 ComfyUI 生成后再上传。' });
        return json(404, { message: '接口不存在' });
      }

      return json(404, { message: '接口不存在' });
    } catch (e) {
      return json(500, { message: '服务器错误', detail: String((e && e.message) || e) });
    }
  },
};
