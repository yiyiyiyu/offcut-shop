/* OFFCUT — Storefront v4
   - Wholesale-first: collection with colourways + size runs + enquiry flow
   - Deadstock kept as a smaller side line (100-piece minimum per order, reserved on confirm, auto-delist on payment)
   - Workbench: SCAN → RETOUCH → DETAILS → PUBLISH, one style at a time
   - Four languages, one on screen at a time
*/
(function () {
  'use strict';

  var DEMO = window.DEMO_DATA || { site: { name: 'OFFCUT' }, filters: {}, products: [] };
  var SITE = DEMO.site || {};
  var I = window.I18N;

  var LANG_KEY = 'offcut_lang_v4';
  var ENQ_KEY = 'offcut_enquiry_v4';

  function readLang() {
    try { var v = localStorage.getItem(LANG_KEY); return I.valid(v) ? v : 'en'; } catch (e) { return 'en'; }
  }

  var state = {
    lang: readLang(),
    mode: 'local',
    products: [],
    minPieces: 100,
    contact: { email: 'yzjyuyuyu@gmail.com', whatsapp: '+86 19857119953', whatsappDigits: '8619857119953' },
    enquiry: [],
    enquiryContact: {},
    editingEnquiry: '',
    route: { name: 'home', param: '' },
    filters: { tail: {}, regular: {} },
    sort: { tail: 'newest', regular: 'newest' },
    pdColor: {},
    pdImage: {},
    pdQty: {},
    logs: [],
    taxonomy: null,
    fx: { rates: null, currency: 'CNY' },
    admin: { tab: '', loading: false, error: '', records: {}, summary: {}, userSummary: {}, userFilter: { status: '', q: '' }, orderFilter: { status: '', kind: '', q: '' }, userResetEmail: '' },
    auth: { admin: null, customer: null, setup: false, adminConfigured: false },
    account: { activity: null, loading: false, error: '' },
    wb: {
      archived: [], ai: null, typeGroup: 'category', typeMsg: '', typeOpen: false,
      creator: {
        visibility: 'public', priceVisibility: 'hidden', packRule: 'free', minPerVariant: 5, priceTiersText: '', measurements: '', materialNote: '', leadTime: '', defectNote: '', manufacturer: '',
        open: true,
        zone: 'regular',
        gender: 'unisex',
        id: '',
        category: '',
        style: 'minimal',
        scene: 'daily',
        fabric: '',
        price: '',
        grade: 'A',
        reason: 'sample',
        title: { zh: '', en: '', es: '', fr: '' },
        description: { zh: '', en: '', es: '', fr: '' },
        cover: null,
        colors: [{ code: 'black', images: [], mainIndex: 0, sizes: { S: 0, M: 10, L: 10, XL: 0 } }],
        autoAi: true,
        fastAi: false,
        aiBusy: false,
        aiNote: '',
        saving: false
      }
    }
  };

  /* ---------------- i18n ---------------- */

  function t(path, vars) { return I.get(state.lang, path, vars); }
  function traw(path) { var v = I.raw(state.lang, path); return v === undefined ? I.raw('en', path) : v; }
  var GENDER_LABELS = {
    women: { zh: '女款', en: 'Women', es: 'Mujer', fr: 'Femme' },
    men: { zh: '男款', en: 'Men', es: 'Hombre', fr: 'Homme' },
    unisex: { zh: '男女同款', en: 'Unisex', es: 'Unisex', fr: 'Mixte' }
  };
  function txLabel(group, key) {
    if (!key) return '';
    if (group === 'gender' && GENDER_LABELS[key]) {
      return GENDER_LABELS[key][state.lang] || GENDER_LABELS[key].en || key;
    }
    var items = (state.taxonomy && state.taxonomy[group]) || [];
    for (var i = 0; i < items.length; i++) {
      if (items[i].key === key && items[i].labels) {
        var lab = items[i].labels[state.lang] || items[i].labels.en;
        if (lab) return lab;
        break;
      }
    }
    var v = I.raw(state.lang, 'enums.' + group + '.' + key);
    if (v === undefined) v = I.raw('en', 'enums.' + group + '.' + key);
    return typeof v === 'string' ? v : String(key);
  }
  function field(obj, fallback) {
    if (obj && typeof obj === 'object') return obj[state.lang] || obj.en || obj.zh ||
      Object.values(obj).find(Boolean) || fallback || '';
    return obj || fallback || '';
  }
  function titleOf(p) { return field(p.title, ''); }
  function defectOf(p) { return field(p.defectNote, ''); }

  var LOG_TEXT = {
    en: { order_created: 'Order created · stock locked', webhook_verified: 'Signature verified',
      webhook_rejected: 'Signature rejected', auto_delisted: 'Delisted after payment',
      lock_expired: 'Lock expired', assets_edited: 'Images retouched',
      assets_details: 'Details saved', assets_published: 'Styles published',
      enquiry_received: 'Enquiry received', taxonomy_added: 'Type added', user_created: 'User created', user_password_reset: 'User password reset', user_status: 'User status updated', user_deleted: 'User deleted', reset: 'System reset' },
    zh: { order_created: '下单并锁定库存', webhook_verified: '验签通过',
      webhook_rejected: '验签失败', auto_delisted: '支付后自动下架',
      lock_expired: '锁定超时', assets_edited: '已出图',
      assets_details: '已保存商品信息', assets_published: '款已上架',
      enquiry_received: '收到询盘', taxonomy_added: '新增类型', user_created: '新增用户', user_password_reset: '重置用户密码', user_status: '更新用户状态', user_deleted: '删除用户', reset: '系统已重置' },
    es: { order_created: 'Pedido creado · stock bloqueado', webhook_verified: 'Firma verificada',
      webhook_rejected: 'Firma rechazada', auto_delisted: 'Retirada tras el pago',
      lock_expired: 'Bloqueo caducado', assets_edited: 'Imágenes retocadas',
      assets_details: 'Datos guardados', assets_published: 'Modelos publicados',
      enquiry_received: 'Consulta recibida', taxonomy_added: 'Tipo añadido', reset: 'Demo restablecida' },
    fr: { order_created: 'Commande créée · stock bloqué', webhook_verified: 'Signature vérifiée',
      webhook_rejected: 'Signature rejetée', auto_delisted: 'Retirée après paiement',
      lock_expired: 'Blocage expiré', assets_edited: 'Images retouchées',
      assets_details: 'Informations enregistrées', assets_published: 'Modèles publiés',
      enquiry_received: 'Demande reçue', taxonomy_added: 'Type ajouté', reset: 'Démo réinitialisée' }
  };
  function logText(kind) { return (LOG_TEXT[state.lang] || LOG_TEXT.en)[kind] || kind; }

  /* ---------------- helpers ---------------- */

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  var CCY_LIST = ['CNY','USD','EUR','GBP','JPY','KRW','AUD','CAD','SGD','HKD','TWD','MYR','THB','VND','PHP','IDR','INR','AED','SAR','BRL','MXN','ZAR','TRY','RUB'];
  var COUNTRY_CCY = { US:'USD', GB:'GBP', JP:'JPY', KR:'KRW', AU:'AUD', CA:'CAD', SG:'SGD', HK:'HKD', TW:'TWD', MY:'MYR', TH:'THB', VN:'VND', PH:'PHP', ID:'IDR', IN:'INR', AE:'AED', SA:'SAR', BR:'BRL', MX:'MXN', ZA:'ZAR', TR:'TRY', RU:'RUB', CN:'CNY', MO:'CNY',
    DE:'EUR', FR:'EUR', ES:'EUR', IT:'EUR', NL:'EUR', BE:'EUR', AT:'EUR', PT:'EUR', IE:'EUR', FI:'EUR', GR:'EUR', LU:'EUR', MT:'EUR', CY:'EUR', EE:'EUR', LV:'EUR', LT:'EUR', SK:'EUR', SI:'EUR', HR:'EUR' };
  var ZERO_DEC = { JPY:1, KRW:1, VND:1, IDR:1 };
  function fxRate() {
    var fx = state.fx || {};
    if (!fx.rates || !fx.currency || fx.currency === 'CNY') return 0;
    var r = Number(fx.rates[fx.currency]);
    return r > 0 ? r : 0;
  }
  function moneyCny(n) { return 'CNY ' + Number(n || 0).toLocaleString(state.lang); }
  function money(n) {
    if (adminPage) return moneyCny(n);
    var r = fxRate();
    if (!r) return moneyCny(n);
    var v = Number(n || 0) * r;
    var dec = ZERO_DEC[state.fx.currency] ? 0 : 2;
    return state.fx.currency + ' \u2248' + v.toLocaleString(state.lang, { minimumFractionDigits: dec, maximumFractionDigits: dec });
  }
  function fxNote() {
    if (adminPage || !fxRate()) return '';
    var L = { zh: '\u6c47\u7387\u53c2\u8003\u4ef7\uff0c\u7ed3\u7b97\u4ee5\u4eba\u6c11\u5e01\u62a5\u4ef7\u4e3a\u51c6', en: 'Indicative FX rate \u2014 invoiced in CNY', es: 'Tipo de cambio orientativo \u2014 facturado en CNY', fr: 'Taux indicatif \u2014 factur\u00e9 en CNY' };
    return '<p class="small muted">' + esc(L[state.lang] || L.en) + '</p>';
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function int(v, d) { var n = parseInt(v, 10); return isNaN(n) ? (d || 0) : n; }

  function toast(msg, type) {
    var wrap = $('#toastWrap');
    if (!wrap) return;
    var el = document.createElement('div');
    el.className = 'toast' + (type ? ' ' + type : '');
    el.textContent = msg;
    wrap.appendChild(el);
    setTimeout(function () {
      el.style.opacity = '0'; el.style.transition = 'opacity .25s';
      setTimeout(function () { el.remove(); }, 260);
    }, 3400);
  }
  function readJSON(key, fb) { try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : fb; } catch (e) { return fb; } }
  function writeJSON(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* noop */ } }

  function api(method, path, body) {
    var base = (location.protocol === 'file:') ? 'http://127.0.0.1:' + (SITE.apiPort || 8787) : '';
    return fetch(base + path, {
      method: method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      return r.json().then(function (j) { return { status: r.status, data: j }; });
    });
  }
  function isVisible(p) {
    if (p.status !== 'on_sale' || Number(p.totalStock) <= 0) return false;
    return true;
  }
  /* ---------------- media ---------------- */

  var COLOR_HEX = {
    white: '#F5F4F0', ivory: '#E8E2D4', black: '#2B2B2B', navy: '#2E3F5C', indigo: '#3F5A7A',
    light_grey: '#C6C9C6', stone_grey: '#8A8F8C', fog_grey: '#9AA3A2', oat: '#D6C7AC', sand: '#B08A66',
    wheat: '#DDD0B6', caramel: '#A9713F', brick_red: '#A8493A', deep_green: '#3E5B4C', pale_apricot: '#E4C9A8',
    red: '#C0392B', blue: '#3A6EA5', green: '#4A7C59', pink: '#E8A2B8', yellow: '#E9C46A',
    purple: '#7B5EA7', brown: '#7A4A2B', beige: '#D9C6A5', grey: '#9A9A9A',
    multicolor: 'linear-gradient(135deg,#C0392B,#E9C46A,#4A7C59,#3A6EA5)',
    khaki: '#B8A77E', wine_red: '#722F37', army_green: '#5A6148', coffee: '#6F4E37', light_blue: '#A8C8E8',
    dark_grey: '#555555', mid_grey: '#8C8C8C', dark_blue: '#1F3A5F', haze_blue: '#8FA3B8', sea_green: '#5E8C7B',
    peacock_blue: '#1F6F8B', klein_blue: '#002FA7', taro_purple: '#B8A9C9', glow_purple: '#C39BD3',
    scallion_green: '#7FB069', veg_green: '#6FA287', sage_green: '#9CAF88', retro_blue: '#5B7FA6',
    nostalgic_blue: '#6B7F9E', dark_brown: '#4B2E2B', light_brown: '#B08968', mustard: '#D9A441',
    midnight_blue: '#191970', apricot: '#F2C49B', royal_blue: '#2B50AA', mud_yellow: '#C2A15C',
    dark_green: '#2F4F2F', deep_royal: '#1E3A8A', black_red: '#5C1F24', light_orange: '#F5B97F',
    olive: '#7A7A3A', red_black: '#6E1423', lemon: '#F2E14C', orange: '#E8833A', orange_red: '#E4572E',
    sky_blue: '#87CEEB', cream: '#F3EAD3', charcoal: '#3C3C3C', blue_grey: '#7A8B99',
    peacock_green: '#1F7A6D', light_green: '#A9D6A5', shrimp_cyan: '#2A9D8F', black_grey: '#4A4A4A',
    white_blue: '#DCE9F5', wine: '#722F37', camel: '#C19A6B', heather_grey: '#A8A8A0',
    snow_black: '#3A3A3A', snow_white: '#FAFAF7', snow_black_grey: '#6B6B6B', snow_khaki: '#C4B48A',
    washed_black: '#4C4C4C', rose_red: '#C2185B', light_purple: '#C5A3E0', deep_purple: '#5E2B97',
    violet: '#8E44AD', lilac: '#C8A2C8', dark_red: '#8B1E1E', bright_blue: '#2E86DE',
    mottled_red: '#B04A4A', grass_green: '#5FA85F', mottled_orange: '#D98E4A', mottled_blue: '#5B84B1',
    mottled_light_blue: '#9CC3E5', jujube_red: '#9E2A2B', watermelon_red: '#E63946',
    light_yellow: '#F7E08B', rust_red: '#B7410E', grey_blue: '#7D8FA3', chocolate: '#5C3A21',
    cream_yellow: '#F5E6B8', bean_green: '#8FA98F', seagull_grey: '#B0B7BC', light_khaki: '#D2C29A',
    off_white: '#F1EDE3', cardamom: '#A8B08A', army_coffee: '#6B5B45'
  };

  function colorHex(code) {
    if (COLOR_HEX[code]) return COLOR_HEX[code];
    var k = String(code || '');
    if (/black/.test(k)) return '#333333';
    if (/white|cream|ivory|beige/.test(k)) return '#EDE8DC';
    if (/grey|gray|charcoal/.test(k)) return '#9A9A9A';
    if (/blue|indigo|navy|cyan/.test(k)) return '#3A6EA5';
    if (/green|olive/.test(k)) return '#4A7C59';
    if (/red|wine|rose/.test(k)) return '#A63A3A';
    if (/brown|coffee|chocolate|camel/.test(k)) return '#7A4A2B';
    if (/khaki|sand|wheat|oat/.test(k)) return '#B8A77E';
    if (/purple|violet|lilac/.test(k)) return '#7B5EA7';
    if (/pink/.test(k)) return '#E8A2B8';
    if (/yellow|mustard|lemon/.test(k)) return '#E9C46A';
    if (/orange/.test(k)) return '#E8833A';
    return '#8F8B80';
  }

  function garmentPaths(cat) {
    var upper = 'M112 62 L88 72 L58 104 L72 136 L96 120 L96 292 L204 292 L204 120 L228 136 L242 104 L212 72 L188 62 L150 82 Z';
    switch (cat) {
      case 'dresses':
        return { body: 'M112 60 L88 70 L60 102 L74 132 L98 118 L98 168 L66 300 L234 300 L202 168 L202 118 L226 132 L240 102 L212 70 L188 60 L150 80 Z',
          lines: ['M98 168 L202 168', 'M112 60 L150 80 L188 60', 'M66 300 L234 300'] };
      case 'trousers':
        return { body: 'M100 62 L200 62 L206 178 L196 302 L158 302 L150 186 L142 302 L104 302 L94 178 Z',
          lines: ['M100 82 L200 82', 'M150 82 L150 182', 'M104 302 L142 302', 'M158 302 L196 302'] };
      case 'skirts':
        return { body: 'M108 76 L192 76 L228 296 L72 296 Z',
          lines: ['M108 94 L192 94', 'M126 94 L108 296', 'M174 94 L192 296', 'M150 94 L150 296'] };
      case 'accessories':
        return { body: 'M88 132 L212 132 L224 272 L76 272 Z',
          lines: ['M110 132 Q110 92 150 92 Q190 92 190 132', 'M88 158 L212 158'] };
      case 'blazers':
        return { body: 'M112 62 L88 72 L58 104 L72 136 L96 120 L96 306 L204 306 L204 120 L228 136 L242 104 L212 72 L188 62 L150 82 Z',
          lines: ['M112 62 L150 82 L188 62 L128 116 L150 100 L172 116 Z', 'M150 100 L150 306',
            'M108 190 L142 190', 'M158 190 L192 190', 'M100 236 L200 236'] };
      case 'knitwear':
        return { body: upper, lines: ['M112 62 Q150 96 188 62', 'M96 268 L204 268', 'M72 132 L96 120', 'M204 120 L228 132'] };
      default:
        return { body: upper, lines: ['M112 62 L150 82 L188 62 L128 116 L150 100 L172 116 Z',
          'M150 100 L150 292', 'M108 210 L140 210', 'M160 210 L192 210'] };
    }
  }

  function garmentSVG(p, outline, colorCode) {
    var g = garmentPaths(p.category);
    var c = colorHex(colorCode);
    var fill = outline ? '#141412' : c;
    var stroke = outline ? '#E2FF4A' : '#0B0B0A';
    var lines = g.lines.map(function (d) {
      return '<path d="' + d + '" fill="none" stroke="' + (outline ? 'rgba(226,255,74,.55)' : 'rgba(0,0,0,.32)') +
        '" stroke-width="1.1" stroke-linecap="round"/>';
    }).join('');
    var label = outline
      ? '<text x="150" y="336" text-anchor="middle" font-size="10" fill="#E2FF4A" letter-spacing="2">' +
        esc(t('product.outline')) + '</text>' : '';
    return '<svg viewBox="0 0 300 360" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="' +
      esc(titleOf(p)) + '"><g transform="translate(0,6)"><path d="' + g.body + '" fill="' + fill + '" stroke="' + stroke +
      '" stroke-width="' + (outline ? 2 : 1.4) + '" stroke-linejoin="round"/>' + lines + label + '</g></svg>';
  }

  function minPieces() { return Number(state.minPieces) || 100; }

  function waDigits() { return (state.contact && state.contact.whatsappDigits) || '8619857119953'; }
  function contactLine() {
    var c = state.contact || {};
    return 'WhatsApp: ' + (c.whatsapp || '+86 19857119953') + (c.email ? ' · ' + c.email : '') + ' · offcutwholesale.com';
  }
  var WA_ICON = '<svg class="fc-ic fc-wa" viewBox="0 0 32 32" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M16 3C9.4 3 4 8.3 4 14.9c0 2.6.8 5 2.4 7L4.6 27l5.3-1.7c1.8 1 3.9 1.5 6.1 1.5 6.6 0 12-5.3 12-11.9C28 8.3 22.6 3 16 3zm0 21.6c-1.9 0-3.8-.5-5.4-1.5l-.4-.2-4 1.3 1.3-3.9-.3-.4c-1.1-1.7-1.7-3.7-1.7-5.8C5.5 9.5 10.2 4.8 16 4.8s10.5 4.7 10.5 10.5S21.8 24.6 16 24.6zm5.8-7.9c-.3-.2-1.9-.9-2.2-1-.3-.1-.5-.2-.7.2-.2.3-.8 1-.9 1.2-.2.2-.3.2-.6.1-.3-.2-1.3-.5-2.5-1.6-.9-.8-1.6-1.9-1.7-2.2-.2-.3 0-.5.1-.6l.5-.5c.1-.2.2-.3.3-.5.1-.2 0-.4 0-.5l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.5s1 2.9 1.2 3.1c.1.2 2 3.2 4.9 4.4.7.3 1.2.5 1.7.6.7.2 1.3.2 1.8.1.5-.1 1.7-.7 1.9-1.4.2-.7.2-1.3.2-1.4-.1-.2-.3-.3-.6-.4z"/></svg>';
  var MAIL_ICON = '<svg class="fc-ic" viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"/></svg>';
  function applyContact() {
    var c = state.contact || {};
    var wa = document.getElementById('footerWa');
    if (wa && c.whatsappDigits) { wa.href = 'https://wa.me/' + c.whatsappDigits; wa.innerHTML = WA_ICON + '<span>' + esc(c.whatsapp || c.whatsappDigits) + '</span>'; }
    var em = document.getElementById('footerEmail');
    if (em && c.email) { em.href = 'mailto:' + c.email; em.innerHTML = MAIL_ICON + '<span>' + esc(c.email) + '</span>'; }
    var fl = document.querySelector('.wa-float');
    if (fl && c.whatsappDigits) fl.href = 'https://wa.me/' + c.whatsappDigits;
  }

  function firstColor(p) {
    return (p.colors && p.colors[0]) || { code: 'fog_grey', sizes: [], images: {} };
  }
  function findColor(p, code) {
    var list = p.colors || [];
    for (var i = 0; i < list.length; i++) if (list[i].code === code) return list[i];
    return null;
  }
  function colourOf(p) {
    var selected = findColor(p, state.pdColor[p.id]);
    return selected ? selected.code : firstColor(p).code;
  }
  function sizesOf(p) {
    var out = [];
    (p.colors || []).forEach(function (c) {
      (c.sizes || []).forEach(function (s) { if (out.indexOf(s.code) < 0) out.push(s.code); });
    });
    return out.length ? out : ['ONE'];
  }
  function stockOf(p, color, size) {
    var c = findColor(p, color);
    if (!c) return 0;
    var hit = (c.sizes || []).filter(function (s) { return s.code === size; })[0];
    return hit ? hit.stock : 0;
  }

  function mediaUrl(file) {
    if (!file) return '';
    if (/^https?:\/\//i.test(String(file))) return String(file);
    var path = String(file).replace(/^\/+/, '');
    if (!path) return '';
    return '/' + path.split('/').map(encodeURIComponent).join('/');
  }

  function galleryEntries(p) {
    var out = [];
    (p.colors || []).forEach(function (c) {
      var imgs = c.images || {};
      var files = [];
      if (imgs.main) files.push(imgs.main);
      (imgs.details || []).forEach(function (file) { if (file) files.push(file); });
      files.forEach(function (file, index) {
        out.push({
          color: c.code,
          file: file,
          index: index,
          label: txLabel('color', c.code) + (index ? ' · ' + (index + 1) : '')
        });
      });
    });
    return out;
  }

  function productGallery(p, colorCode) {
    var entries = galleryEntries(p);
    var color = findColor(p, colorCode) || firstColor(p);
    var chosen = state.pdImage[p.id] || '';
    if (!chosen || !entries.some(function (e) { return e.file === chosen; })) {
      var own = entries.filter(function (e) { return e.color === color.code; });
      chosen = (own[0] && own[0].file) || (entries[0] && entries[0].file) || p.coverImage || '';
    }
    if (!chosen && p.coverImage) chosen = p.coverImage;
    var main = chosen
      ? '<img data-action="pd-zoom" src="' + mediaUrl(chosen) + '" alt="' + esc(titleOf(p) + ' · ' + txLabel('color', color.code)) + '">'
      : mediaOf(p, false, color.code);
    var thumbs = entries.length ? entries : (p.coverImage ? [{ color: color.code, file: p.coverImage, index: 0, label: '' }] : []);
    return '<div><div class="pd-main-img">' + main + '</div>' +
      (thumbs.length > 1 ? '<div class="pd-gallery">' + thumbs.map(function (entry) {
        var on = entry.file === chosen;
        return '<button class="pd-gallery-thumb' + (on ? ' on' : '') +
          '" data-action="gallery-pick" data-color="' + esc(entry.color) + '" data-file="' + esc(entry.file) +
          '" title="' + esc(entry.label) + '" aria-label="' + esc(entry.label) +
          '" aria-pressed="' + on + '"><img src="' + mediaUrl(entry.file) + '" alt=""></button>';
      }).join('') + '</div>' : '') + '</div>';
  }

  function mediaOf(p, outline, colorCode) {
    var c = findColor(p, colorCode) || firstColor(p);
    var imgs = c.images || {};
    var useCover = !outline && !state.pdColor[p.id] && p.coverImage;
    var file = outline ? imgs.outline : (useCover ? p.coverImage : imgs.main);
    if (file && (state.mode === 'api' || location.protocol !== 'file:')) {
      return '<img src="' + mediaUrl(file) + '" alt="' + esc(titleOf(p)) + '" loading="lazy">';
    }
    return garmentSVG(p, outline, c.code);
  }

  /* ---------------- chrome ---------------- */

  function applyChrome() {
    document.documentElement.lang = state.lang;
    $$('[data-i18n]').forEach(function (el) { el.textContent = t(el.getAttribute('data-i18n')); });
    var cur = (I.langs.filter(function (l) { return l.code === state.lang; })[0] || I.langs[0]);
    var lc = $('#langCurrent');
    if (lc) lc.textContent = cur.label;
    renderLangMenu();
    renderCcyMenu();
    syncHeader();
  }

  function renderLangMenu() {
    var menu = $('#langMenu');
    if (!menu) return;
    menu.innerHTML = I.langs.map(function (l) {
      return '<button class="lang-item' + (l.code === state.lang ? ' on' : '') +
        '" data-action="lang-set" data-code="' + l.code + '">' + '<span>' + esc(l.name) +
        '</span><small>' + esc(l.code.toUpperCase()) + '</small></button>';
    }).join('');
  }

  function renderCcyMenu() {
    var menu = $('#ccyMenu');
    var cur = $('#ccyCurrent');
    if (cur) cur.textContent = (state.fx && state.fx.currency) || 'CNY';
    if (!menu) return;
    menu.innerHTML = CCY_LIST.map(function (c) {
      return '<button class="lang-item' + (c === state.fx.currency ? ' on' : '') +
        '" data-action="ccy-set" data-code="' + c + '"><span>' + c + '</span></button>';
    }).join('');
  }

  function setCcy(code) {
    if (CCY_LIST.indexOf(code) < 0) return;
    state.fx.currency = code;
    try { localStorage.setItem('offcut_ccy', code); } catch (e) { /* noop */ }
    var wrap = $('#ccyWrap'); if (wrap) wrap.classList.remove('open');
    applyChrome(); render(true);
  }

  function setLang(code) {
    if (!I.valid(code)) return;
    state.lang = code;
    try { localStorage.setItem(LANG_KEY, code); } catch (e) { /* noop */ }
    var wrap = $('#langWrap'); if (wrap) wrap.classList.remove('open');
    applyChrome(); render(true);
  }

  function syncHeader() {
    var enq = enquiryCount();
    var accountLink = $('#accountLink');
    if (accountLink) {
      if (state.auth && state.auth.customer) {
        accountLink.textContent = state.auth.customerName || state.auth.customer.split('@')[0];
      } else {
        accountLink.textContent = (customerCopy[state.lang] || customerCopy.zh).account;
      }
    }
    var btn = $('#selectionBtn');
    if (btn) {
      var binLabel = state.lang === 'zh' ? '询盘清单' : (state.lang === 'es' ? 'Lista de consulta' : (state.lang === 'fr' ? 'Sélection' : 'Enquiry List'));
      btn.setAttribute('href', '#/enquiry');
      btn.innerHTML = '<span>' + esc(binLabel) + '</span><b>' + enq + '</b>';
    }
    var obtn = $('#ordersNavBtn');
    if (obtn) {
      var ordLabel = state.lang === 'zh' ? '订单' : (state.lang === 'es' ? 'Pedidos' : (state.lang === 'fr' ? 'Commandes' : 'Orders'));
      obtn.innerHTML = '<span>' + esc(ordLabel) + '</span>';
    }
    var nbtn = $('#notifLink');
    if (nbtn) {
      var logged = !!(state.auth && state.auth.customer);
      nbtn.hidden = !logged;
      if (logged) {
        var nLabel = state.lang === 'zh' ? '通知' : (state.lang === 'es' ? 'Avisos' : 'Notifications');
        var unread = (state.notifications && state.notifications.unread) || 0;
        nbtn.innerHTML = '<span>' + esc(nLabel) + '</span>' + (unread ? '<b class="notif-badge">' + unread + '</b>' : '');
      }
    }
  }

  function currentProduct() {
    if (state.route.name !== 'product') return null;
    return state.products.filter(function (p) { return p.id === state.route.param; })[0] || null;
  }

  /* ---------------- boot ---------------- */

  var adminPage = /^\/admin(?:\/|$)/.test(location.pathname);

  function authPath(role, action) {
    return (role === 'admin' ? '/api/admin/auth/' : '/api/auth/') + action;
  }

  function isStaff() { return !state.auth.admin && !!state.auth.staff; }
  function canAdmin() { return !!state.auth.admin || !!state.auth.staff; }

  function refreshSession() {
    return api('GET', authPath(adminPage ? 'admin' : 'customer', 'session')).then(function (r) {
      if (r.status !== 200) throw new Error('无法读取登录状态');
      state.auth = r.data;
    });
  }

  function boot() {
    if (!adminPage && /^#\/(admin|workbench)(?:\/|$)/.test(location.hash)) {
      location.replace('/admin/' + location.hash);
      return;
    }
    bindEvents();
    var hasStoredLang = false;
    try { hasStoredLang = I.valid(localStorage.getItem(LANG_KEY)); } catch (e) { hasStoredLang = false; }
    var storedCcy = null;
    try { storedCcy = localStorage.getItem('offcut_ccy'); } catch (e) { storedCcy = null; }
    if (storedCcy && CCY_LIST.indexOf(storedCcy) >= 0) state.fx.currency = storedCcy;
    if (!adminPage) api('GET', '/api/fx').then(function (r) {
      if (r.status === 200 && r.data && r.data.rates) { state.fx.rates = r.data.rates; renderCcyMenu(); render(true); }
    }).catch(function () {});
    var localeP = api('GET', '/api/locale').then(function (r) {
      if (r.status === 200 && r.data) {
        if (!hasStoredLang && I.valid(r.data.lang)) state.lang = r.data.lang;
        if (!storedCcy && r.data.country && COUNTRY_CCY[r.data.country]) state.fx.currency = COUNTRY_CCY[r.data.country];
      }
    }).catch(function () {
      var nav = String(navigator.language || '').toLowerCase();
      if (nav.indexOf('zh') === 0) state.lang = 'zh';
      else if (nav.indexOf('es') === 0) state.lang = 'es';
      else if (nav.indexOf('fr') === 0) state.lang = 'fr';
    });
    if (location.protocol === 'file:') {
      applyChrome();
      render();
      return;
    }
    api('GET', '/api/health').then(function (r) {
      if (r.status !== 200 || !r.data.ok) throw new Error('店铺服务不可用');
      state.mode = 'api';
      if (r.data.minPieces) state.minPieces = Number(r.data.minPieces) || 100;
      if (r.data.contact) { state.contact = r.data.contact; applyContact(); }
      if (r.data.currency) state.checkout = { currency: r.data.currency };
      if (adminPage) {
        return Promise.all([
          refreshSession(),
          api('GET', '/api/taxonomy').then(function (tr) { if (tr.status === 200) state.taxonomy = tr.data.taxonomy || null; })
        ]);
      }
      return refreshSession().then(loadAll).then(loadLocal);
    }).catch(function () {
      state.mode = 'local';
      // 纯静态托管（无后端）时，用构建脚本写入的 data.js 渲染目录
      state.products = Array.isArray(DEMO.products) ? DEMO.products : [];
      state.taxonomy = DEMO.taxonomy || null;
      if (DEMO.minPieces) state.minPieces = Number(DEMO.minPieces) || 100;
      if (DEMO.site && DEMO.site.currency) state.checkout = { currency: DEMO.site.currency };
      loadLocal();
    }).then(function () { return localeP; }).then(function () {
      applyChrome();
      render();
      if (adminPage) loadAdmin();
      else if (new URLSearchParams(location.search).has('payment')) handlePaymentReturn(); else loadAccount();
      startPolling();
    });
  }

  /* ---------------- live refresh (5s) ---------------- */

  var pollState = { busy: false, products: '', activity: '', admin: '' };

  function isEditingField() {
    var el = document.activeElement;
    if (!el) return false;
    var tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
  }

  function startPolling() {
    if (state.mode !== 'api') return;
    setInterval(pollOnce, 5000);
  }

  function pollOnce() {
    if (pollState.busy || document.hidden) return;
    pollState.busy = true;
    var done = function () { pollState.busy = false; };
    if (adminPage) pollAdmin().then(done, done);
    else pollCustomer().then(done, done);
  }

  function pollCustomer() {
    var jobs = [api('GET', '/api/featured').then(function (r) {
      state.featuredLoaded = true;
      if (r.status === 200) {
        var list = r.data.featured || [];
        var fsig = JSON.stringify(list);
        if (fsig !== pollState.featured) {
          pollState.featured = fsig;
          state.featured = list;
          if (!isEditingField() && state.route.name === 'home') render(true);
        }
      } else if (state.route.name === 'home') render(true);
    }).catch(function () { state.featuredLoaded = true; if (state.route.name === 'home') render(true); }), api('GET', '/api/products').then(function (r) {
      if (r.status !== 200) return;
      var list = r.data.products || [];
      state.totalAll = r.data.totalAll || list.length; state.guest = !!r.data.guest;
      var sig = JSON.stringify(list);
      if (sig === pollState.products) return;
      pollState.products = sig;
      state.products = list;
      if (!isEditingField() && ['home', 'regular', 'tail', 'product'].indexOf(state.route.name) >= 0) render(true);
    })];
    if (state.auth.customer) {
      jobs.push(api('GET', '/api/notifications').then(function (r) {
        if (r.status !== 200) return;
        var sig = JSON.stringify(r.data);
        if (sig === pollState.notifications) return;
        pollState.notifications = sig;
        state.notifications = { list: r.data.notifications || [], unread: r.data.unread || 0, loaded: true };
        syncHeader();
        if (!isEditingField() && state.route.name === 'notifications') render(true);
      }).catch(function () {}));
    }
    if (state.auth.customer && ['account', 'orders'].indexOf(state.route.name) >= 0) {
      jobs.push(api('GET', '/api/customer/activity').then(function (r) {
        if (r.status !== 200) return;
        var sig = JSON.stringify(r.data);
        if (sig === pollState.activity) return;
        pollState.activity = sig;
        state.account.activity = r.data;
        state.account.error = '';
        if (!isEditingField()) render(true);
      }));
    }
    return Promise.all(jobs).catch(function () {});
  }

  function pollAdmin() {
    if (!state.auth.admin) return Promise.resolve();
    var tab = state.route.param;
    if (['overview', 'products', 'orders', 'enquiries', 'users', 'logs', 'sourcing'].indexOf(tab) < 0) return Promise.resolve();
    if (document.querySelector('#modalRoot .modal')) return Promise.resolve();
    var path = '/api/admin/' + tab;
    if (tab === 'orders') {
      var of = state.admin.orderFilter || {};
      var qs = [];
      if (of.status) qs.push('status=' + encodeURIComponent(of.status));
      if (of.kind) qs.push('kind=' + encodeURIComponent(of.kind));
      if (of.q) qs.push('q=' + encodeURIComponent(of.q));
      if (qs.length) path += '?' + qs.join('&');
    }
    if (tab === 'users') {
      var uf = state.admin.userFilter || {};
      var uqs = [];
      if (uf.status) uqs.push('status=' + encodeURIComponent(uf.status));
      if (uf.q) uqs.push('q=' + encodeURIComponent(uf.q));
      if (uqs.length) path += '?' + uqs.join('&');
    }
    return api('GET', path).then(function (r) {
      if (r.status >= 400) return;
      var payload = tab === 'overview' ? r.data.overview : (r.data[tab] || []);
      var sig = JSON.stringify(payload) + '|' + JSON.stringify(r.data.summary || null);
      if (sig === pollState.admin) return;
      pollState.admin = sig;
      state.admin.records[tab] = payload;
      if (r.data.summary) {
        if (tab === 'orders') state.admin.summary = r.data.summary;
        if (tab === 'users') state.admin.userSummary = r.data.summary;
      }
      state.admin.loading = false;
      state.admin.error = '';
      if (!isEditingField() && state.route.param === tab) render(true);
    }).catch(function () {});
  }

  function loadAll() {
    if (state.mode !== 'api') return Promise.resolve();
    return Promise.all([
      api('GET', '/api/products').then(function (r) {
        if (r.status === 200) { state.products = r.data.products || []; state.totalAll = r.data.totalAll || state.products.length; state.guest = !!r.data.guest; }
      }),
      api('GET', '/api/taxonomy').then(function (r) {
        if (r.status === 200) state.taxonomy = r.data.taxonomy || null;
      })
    ]).catch(function () { /* keep existing view */ });
  }

  function customerKey(key) {
    return key + ':' + (state.auth.customer || '');
  }

  function loadLocal() {
    try {
      if (state.auth.customer) {
        var guestEnquiry = readJSON(ENQ_KEY + ':', []);
        var merged = (readJSON(customerKey(ENQ_KEY), []) || []).concat(guestEnquiry);
        writeJSON(customerKey(ENQ_KEY), Array.from(new Map(merged.map(function (i) {return [[i.styleId,i.color,i.size].join(':'),i];})).values()));
        writeJSON(ENQ_KEY + ':', []);
      }
      state.enquiry = readJSON(customerKey(ENQ_KEY), []) || [];
    } catch (e) { state.enquiry = []; }
  }

  /* ---------------- enquiry (wholesale) ---------------- */

  function saveEnquiry() { writeJSON(customerKey(ENQ_KEY), state.enquiry); }
  function enquiryCount() {
    return state.enquiry.reduce(function (n, it) { return n + int(it.qty, 0); }, 0);
  }

  function addToEnquiry(p) {
    if (!p) return;
    var added = 0;
    (p.colors || []).forEach(function (c) {
      (c.sizes || []).forEach(function (s) {
        var qty = int(state.pdQty[p.id + ':' + c.code + ':' + s.code], 0);
        if (qty <= 0) return;
        if (p.zone === 'tail' && qty > int(s.stock, 0)) {
          qty = int(s.stock, 0);
        }
        var idx = -1;
        state.enquiry.forEach(function (it, i) {
          if (it.styleId === p.id && it.color === c.code && it.size === s.code) idx = i;
        });
        var row = {
          styleId: p.id, zone: p.zone || 'regular', color: c.code, size: s.code,
          qty: qty, unitPrice: p.zone === 'tail' ? Number(p.price || 0) : 0, title: p.title
        };
        if (idx >= 0) state.enquiry[idx] = row; else state.enquiry.push(row);
        added += qty;
      });
    });
    if (!added) { toast(t('product.matrixHint'), 'warn'); return; }
    var packWarned = false;
    if (p.zone !== 'tail' && (p.packRule || 'free') === 'free') {
      var minPer = p.minPerVariant || 5;
      var badFree = state.enquiry.filter(function (it) { return it.styleId === p.id && int(it.qty, 0) < minPer; })[0];
      if (badFree) {
        packWarned = true;
        toast(state.lang === 'zh'
          ? ('已加入，但散批每码至少 ' + minPer + ' 件（' + badFree.color + '/' + badFree.size + ' 当前 ' + badFree.qty + ' 件），提交前请调高数量')
          : ('Added, but mixed wholesale needs at least ' + minPer + ' pcs per size (' + badFree.color + '/' + badFree.size + ' now ' + badFree.qty + ') — increase before submitting'), 'warn');
      }
    }
    if (p.zone !== 'tail' && (p.packRule || 'free') === 'full_run') {
      var runBroken = (p.colors || []).some(function (c) {
        var qtys = (c.sizes || []).filter(function (s) { return int(s.stock, 0) > 0; }).map(function (s) {
          var row = state.enquiry.filter(function (it) { return it.styleId === p.id && it.color === c.code && it.size === s.code; })[0];
          return row ? int(row.qty, 0) : 0;
        });
        return qtys.some(function (q) { return q > 0; }) && qtys.some(function (q) { return q !== qtys[0] || q <= 0; });
      });
      if (runBroken) {
        packWarned = true;
        toast(state.lang === 'zh' ? '已加入，但该款为齐码整手：同一颜色各尺码数量须一致且齐码，提交前请补齐' : 'Added, but this style needs full size runs: equal quantities across sizes per colour — complete the run before submitting', 'warn');
      }
    }
    saveEnquiry();
    if (!packWarned) toast((state.lang === 'zh' ? '已加入询盘清单 · ' : 'Added to Enquiry List · ') + added, 'ok');
    render(true);
  }
  function startEnquiryEdit(eid) {
    var activity = state.account.activity || {};
    var record = (activity.enquiries || []).filter(function (e) { return e.id === eid; })[0];
    if (!record) { toast('询盘不存在', 'warn'); return; }
    state.enquiry = (record.items || []).map(function (it) {
      return {
        styleId: it.styleId, zone: it.zone || 'regular', color: it.color, size: it.size,
        qty: it.qty, unitPrice: it.unitPrice || 0, title: it.title || {}
      };
    });
    if (!state.editingEnquiry) state.enquiryBackup = JSON.parse(JSON.stringify(state.enquiry || []));
    state.editingEnquiry = eid;
    saveEnquiry();
    location.hash = '#/enquiry';
    render(true);
  }

  function cancelEnquiryEdit() {
    state.editingEnquiry = '';
    state.enquiry = state.enquiryBackup || [];
    state.enquiryBackup = null;
    saveEnquiry();
    location.hash = '#/account';
    render(true);
  }

  function removeEnquiryLine(i) {
    captureEnquiryContact();
    state.enquiry.splice(i, 1); saveEnquiry(); render(true);
  }
  function clearEnquiry() { state.enquiry = []; saveEnquiry(); toast(t('toast.enquiryCleared')); render(true); }

  var ENQ_CONTACT_FIELDS = ['name', 'company', 'email', 'whatsapp', 'country', 'destination', 'timeline', 'note'];
  function captureEnquiryContact() {
    var out = {};
    ENQ_CONTACT_FIELDS.forEach(function (key) {
      var el = $('#enq' + key.charAt(0).toUpperCase() + key.slice(1));
      if (el) out[key] = el.value;
    });
    state.enquiryContact = out;
    return out;
  }

  function submitEnquiry() {
    if (!state.enquiry.length) return;
    if (enquiryCount() < minPieces()) {
      toast(state.lang === 'zh'
        ? ('每笔订单至少 ' + minPieces() + ' 件，当前 ' + enquiryCount() + ' 件')
        : ('Minimum ' + minPieces() + ' pieces per order (' + enquiryCount() + ' now)'), 'warn');
      return;
    }
    var regQty = 0, tailQty = 0;
    state.enquiry.forEach(function (it) { if (it.zone === 'tail') tailQty += int(it.qty, 0); else regQty += int(it.qty, 0); });
    if (tailQty > 0 && regQty === 0) {
      toast(state.lang === 'zh' ? '尾货须与批发款一起下单，请先加入批发款' : 'Deadstock must be ordered together with wholesale styles', 'warn');
      return;
    }
    var packBad = '';
    state.enquiry.forEach(function (it) {
      if (packBad || it.zone === 'tail') return;
      var p = state.products.filter(function (x) { return x.id === it.styleId; })[0];
      if (!p) return;
      if ((p.packRule || 'free') === 'free' && int(it.qty, 0) < (p.minPerVariant || 5))
        packBad = state.lang === 'zh'
          ? (it.styleId + ' 散批每码至少 ' + (p.minPerVariant || 5) + ' 件（' + it.color + '/' + it.size + '）')
          : (it.styleId + ' needs at least ' + (p.minPerVariant || 5) + ' pcs per size for mixed wholesale (' + it.color + '/' + it.size + ')');
    });
    if (!packBad) {
      var byRun = {};
      state.enquiry.forEach(function (it) {
        if (it.zone !== 'tail') {
          var k = it.styleId + ':' + it.color;
          (byRun[k] = byRun[k] || {})[it.size] = int(it.qty, 0);
        }
      });
      Object.keys(byRun).forEach(function (k) {
        if (packBad) return;
        var parts = k.split(':');
        var p = state.products.filter(function (x) { return x.id === parts[0]; })[0];
        if (!p || (p.packRule || 'free') !== 'full_run') return;
        var col = (p.colors || []).filter(function (c) { return c.code === parts[1]; })[0];
        if (!col) return;
        var qtys = (col.sizes || []).filter(function (s) { return int(s.stock, 0) > 0; })
          .map(function (s) { return byRun[k][s.code] || 0; });
        if (qtys.length && qtys.some(function (q) { return q !== qtys[0] || q <= 0; }))
          packBad = state.lang === 'zh'
            ? ('该款为齐码整手：同一颜色各尺码数量须一致且齐码（' + k + '）')
            : ('This style needs full size runs: equal quantities across sizes per colour (' + k + ')');
      });
    }
    if (packBad) { toast(packBad, 'warn'); return; }
    var contact = {
      name: ($('#enqName') || {}).value || '',
      company: ($('#enqCompany') || {}).value || '',
      email: ($('#enqEmail') || {}).value || '',
      whatsapp: ($('#enqWhatsapp') || {}).value || '',
      country: ($('#enqCountry') || {}).value || '',
      destination: ($('#enqDestination') || {}).value || '',
      timeline: ($('#enqTimeline') || {}).value || '',
      note: ($('#enqNote') || {}).value || ''
    };
    var items = state.enquiry.map(function (it) {
      return { styleId: it.styleId, color: it.color, size: it.size, qty: it.qty };
    });
    var btn = $('[data-action="enquiry-submit"]');
    if (btn) { btn.disabled = true; btn.textContent = t('enquiry.submitting'); }
    var done = function (ref, count) {
      state.enquiry = []; saveEnquiry();
      state.enquiryContact = {};
      $('#app').innerHTML = '<div class="wrap section" style="max-width:720px">' +
        '<p class="eyebrow">' + esc(t('enquiry.eyebrow')) + '</p>' +
        '<h1 class="display" style="font-size:clamp(40px,6vw,72px)">' + esc(t('enquiry.successTitle')) + '</h1>' +
        '<p class="muted" style="margin:18px 0 30px">' + esc(t('enquiry.successText')) + '</p>' +
        '<div class="co-box"><div class="co-line"><span>' + esc(t('enquiry.number')) + '</span><b>' + esc(ref) +
        '</b></div><div class="co-line"><span>' + esc(t('enquiry.total')) + '</span><b>' + count + '</b></div></div>' +
        '<p style="margin-top:26px"><a class="btn" href="#/regular">' + esc(t('enquiry.back')) + '</a></p></div>';
      syncHeader();
    };
    if (state.mode === 'api') {
      var editing = state.editingEnquiry;
      var request = editing
        ? api('POST', '/api/customer/enquiry/items', { id: editing, items: items })
        : api('POST', '/api/enquiries', { items: items, contact: contact, lang: state.lang });
      request.then(function (r) {
        if (r.status >= 400) throw new Error(r.data.message || 'failed');
        if (editing) {
          state.editingEnquiry = '';
          state.enquiry = []; saveEnquiry();
          state.enquiryContact = {};
          toast(state.lang === 'zh' ? '清单已更新，等待商家重新报价' : 'Enquiry updated, awaiting a new quote', 'ok');
          location.hash = '#/account';
          loadAccount(true);
          return;
        }
        done(r.data.enquiryId, r.data.totalQty);
        toast(t('toast.enquiryOk', { n: r.data.totalQty }), 'ok');
      }).catch(function (e) {
        toast(String(e.message || e), 'warn');
        if (btn) { btn.disabled = false; btn.textContent = t('enquiry.submit'); }
      });
    } else {
      if (btn) { btn.disabled = false; btn.textContent = t('enquiry.submit'); }
      toast('The shop is offline. Your enquiry is still saved on this device.', 'warn');
    }
  }

  /* ---------------- products & filters ---------------- */

  function filterProducts(zone) {
    var f = state.filters[zone] || {};
    var search = (f.query || '').toLowerCase().trim();
    var list = state.products.filter(function (p) {
      if (p.zone !== zone || !isVisible(p)) return false;
      if (search) {
        var hay = [p.id, p.category, p.style, p.scene, p.fabric,
          txLabel('category', p.category), txLabel('style', p.style), txLabel('scene', p.scene), txLabel('fabric', p.fabric)]
          .concat(Object.values(p.title || {}))
          .concat((p.colors || []).map(function (c) { return c.code + ' ' + txLabel('color', c.code); }))
          .join(' ').toLowerCase();
        if (hay.indexOf(search) < 0) return false;
      }
      if (f.gender && (p.gender || 'unisex') !== f.gender) return false;
      if (f.category && p.category !== f.category) return false;
      if (f.style && p.style !== f.style) return false;
      if (f.scene && p.scene !== f.scene) return false;
      if (f.fabric && p.fabric !== f.fabric) return false;
      if (f.sizeCode && sizesOf(p).indexOf(f.sizeCode) < 0) return false;
      if (f.color) {
        var hit = (p.colors || []).filter(function (c) {
          return c.code === f.color && (c.sizes || []).some(function (s) {
            return s.stock > 0 && (!f.sizeCode || s.code === f.sizeCode);
          });
        });
        if (!hit.length) return false;
      }
      if (f.grade && p.grade !== f.grade) return false;
      if (f.reason && p.reason !== f.reason) return false;
      if (f.priceBand && !matchesBand(p.price, f.priceBand)) return false;
      return true;
    });
    var s = state.sort[zone];
    if (s === 'price_asc') list.sort(function (a, b) { return a.price - b.price; });
    else if (s === 'price_desc') list.sort(function (a, b) { return b.price - a.price; });
    else list.sort(function (a, b) { return String(b.addedAt).localeCompare(String(a.addedAt)); });
    return list;
  }

  /* ---------------- order (deadstock) ---------------- */

  var paymentNames = {stripe:'Card / Stripe', paypal:'PayPal', bank:'Bank transfer / T/T'};
  function currencyAmount(currency, minor) {
    return currency + ' ' + (Number(minor) / 100).toFixed(2);
  }

  // ---------- Quotation PDF (canvas -> image PDF, downloadable) ----------
  function quotePdfPages(enq, q) {
    var W = 1240, H = 1754, M = 90;
    var isZh = state.lang === 'zh';
    var L = isZh ? {
      title: '报价单', sub: 'QUOTATION', no: '报价单号', date: '日期', valid: '有效期至', buyer: '客户',
      style: '款号', name: '品名', color: '颜色', size: '尺码', qty: '数量', unit: '单价', amount: '金额',
      totalQty: '总件数', subW: '批发小计', subT: '尾货小计', total: 'EXW 总计',
      terms: '条款说明', note: '价格可议：对任何款式价格有疑问，欢迎 WhatsApp 沟通，我们会尽量配合。',
      contact: contactLine(), page: '第', of: '页'
    } : {
      title: 'QUOTATION', sub: '报价单', no: 'Quote No.', date: 'Date', valid: 'Valid until', buyer: 'Buyer',
      style: 'Style', name: 'Item', color: 'Colour', size: 'Size', qty: 'Qty', unit: 'Unit', amount: 'Amount',
      totalQty: 'Total pcs', subW: 'Wholesale subtotal', subT: 'Deadstock subtotal', total: 'EXW Total',
      terms: 'Terms', note: 'Prices are negotiable — message us on WhatsApp about any line and we will do our best.',
      contact: contactLine(), page: 'Page', of: 'of'
    };
    var items = (q.items || []).slice();
    var rowsPerPage = 26;
    var pages = [];
    var totalPages = Math.max(1, Math.ceil(items.length / rowsPerPage));
    var contact = enq.contact || {};
    var buyerName = contact.company || contact.name || (state.customer && state.customer.name) || '-';
    var fmt = function (minor) { return (Number(minor) / 100).toFixed(2); };
    for (var pg = 0; pg < totalPages; pg++) {
      var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      var x = cv.getContext('2d');
      x.fillStyle = '#ffffff'; x.fillRect(0, 0, W, H);
      x.fillStyle = '#14342a'; x.fillRect(0, 0, W, 150);
      x.fillStyle = '#ffffff'; x.font = 'bold 54px sans-serif'; x.fillText('OFFCUT', M, 82);
      x.font = '24px sans-serif'; x.fillStyle = '#ffd98a';
      x.fillText(isZh ? '服装散批 · 工厂直供' : 'Mixed small-batch apparel wholesale', M, 122);
      x.fillStyle = '#ffffff'; x.font = 'bold 44px sans-serif'; x.textAlign = 'right';
      x.fillText(L.title, W - M, 82);
      x.font = '22px sans-serif'; x.fillStyle = '#cfe0d6'; x.fillText(L.sub, W - M, 118);
      x.textAlign = 'left'; x.fillStyle = '#222';
      var y = 215;
      x.font = '25px sans-serif';
      var meta = [
        [L.no, enq.id], [L.date, new Date().toLocaleDateString(isZh ? 'zh-CN' : 'en-GB')],
        [L.valid, q.expiresAt ? new Date(q.expiresAt).toLocaleDateString(isZh ? 'zh-CN' : 'en-GB') : '-'],
        [L.buyer, buyerName]
      ];
      meta.forEach(function (m, i) {
        var mx = M + (i % 2) * 560, my = y + Math.floor(i / 2) * 40;
        x.fillStyle = '#666'; x.fillText(m[0] + ':', mx, my);
        x.fillStyle = '#222'; x.fillText(String(m[1]), mx + 150, my);
      });
      y += 110;
      var cols = [
        [L.style, M, 150], [L.name, M + 150, 330], [L.color, M + 480, 140], [L.size, M + 620, 90],
        [L.qty, M + 710, 90], [L.unit, M + 800, 130], [L.amount, M + 930, 130]
      ];
      x.fillStyle = '#14342a'; x.fillRect(M, y - 32, W - M * 2, 44);
      x.fillStyle = '#fff'; x.font = 'bold 23px sans-serif';
      cols.forEach(function (c) { x.fillText(c[0], c[1] + 8, y); });
      y += 30;
      x.font = '23px sans-serif';
      var slice = items.slice(pg * rowsPerPage, (pg + 1) * rowsPerPage);
      slice.forEach(function (it, i) {
        var ry = y + i * 42;
        if (i % 2 === 0) { x.fillStyle = '#f4f1e8'; x.fillRect(M, ry - 28, W - M * 2, 40); }
        x.fillStyle = '#222';
        var prod = (state.products || []).find(function (p) { return p.id === it.styleId; });
        var nm = (prod && prod.title && (prod.title[state.lang] || prod.title.en)) || it.title || '';
        var nmFit = String(nm);
        while (nmFit.length > 4 && x.measureText(nmFit).width > 315) nmFit = nmFit.slice(0, -1);
        if (nmFit !== String(nm)) nmFit = nmFit.slice(0, -1) + '…';
        var vals = [it.styleId, nmFit, txLabel('color', it.color), it.size, String(it.qty), fmt(it.unitPriceMinor), fmt(it.lineTotalMinor)];
        cols.forEach(function (c, ci) {
          if (ci >= 4) { x.textAlign = 'right'; x.fillText(vals[ci], c[1] + c[2] - 8, ry); x.textAlign = 'left'; }
          else x.fillText(vals[ci], c[1] + 8, ry);
        });
      });
      y += slice.length * 42 + 26;
      if (pg === totalPages - 1) {
        x.strokeStyle = '#14342a'; x.lineWidth = 2; x.beginPath(); x.moveTo(M, y); x.lineTo(W - M, y); x.stroke();
        y += 48;
        var totQty = items.reduce(function (a, i) { return a + Number(i.qty || 0); }, 0);
        var lines = [[L.totalQty, totQty + (isZh ? ' 件' : ' pcs')]];
        if (q.wholesaleTotalMinor != null) lines.push([L.subW, q.currency + ' ' + fmt(q.wholesaleTotalMinor)]);
        if (q.tailTotalMinor) lines.push([L.subT, q.currency + ' ' + fmt(q.tailTotalMinor)]);
        lines.forEach(function (ln) {
          x.fillStyle = '#444'; x.font = '25px sans-serif'; x.fillText(ln[0], W - M - 480, y);
          x.fillStyle = '#222'; x.textAlign = 'right'; x.fillText(ln[1], W - M, y); x.textAlign = 'left'; y += 42;
        });
        x.font = 'bold 32px sans-serif'; x.fillStyle = '#14342a';
        x.fillText(L.total, W - M - 480, y);
        x.textAlign = 'right'; x.fillText(q.currency + ' ' + fmt(q.amountMinor), W - M, y); x.textAlign = 'left';
        y += 70;
        x.font = 'bold 25px sans-serif'; x.fillStyle = '#222'; x.fillText(L.terms, M, y); y += 38;
        x.font = '23px sans-serif'; x.fillStyle = '#444';
        var wrap = function (text, maxW) {
          var out = [], line = '';
          String(text || '').split('').forEach(function (ch) {
            if (x.measureText(line + ch).width > maxW) { out.push(line); line = ch; } else line += ch;
          });
          if (line) out.push(line); return out;
        };
        wrap(q.terms || '', W - M * 2).forEach(function (ln) { x.fillText(ln, M, y); y += 34; });
        y += 14; x.fillStyle = '#8a6d1f';
        wrap(L.note, W - M * 2).forEach(function (ln) { x.fillText(ln, M, y); y += 34; });
      }
      x.font = '22px sans-serif'; x.fillStyle = '#888';
      x.fillText(L.contact, M, H - 70);
      x.textAlign = 'right';
      x.fillText(isZh ? (L.page + ' ' + (pg + 1) + ' ' + L.of + ' / ' + totalPages) : (L.page + ' ' + (pg + 1) + ' ' + L.of + ' ' + totalPages), W - M, H - 70);
      x.textAlign = 'left';
      pages.push(cv);
    }
    return pages;
  }
  function canvasesToPdf(pages) {
    var W = 595, H = 842;
    var objs = [], offsets = [];
    var pdf = '%PDF-1.4\n';
    var addObj = function (body) { objs.push(body); return objs.length; };
    var pageIds = [], contentIds = [], imgIds = [];
    pages.forEach(function (cv) {
      var dataUrl = cv.toDataURL('image/jpeg', 0.88);
      var b64 = dataUrl.split(',')[1];
      var bin = atob(b64);
      var imgId = addObj('<< /Type /XObject /Subtype /Image /Width ' + cv.width + ' /Height ' + cv.height + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + bin.length + ' >>\nstream\n' + bin + '\nendstream');
      imgIds.push(imgId);
      var content = 'q ' + W + ' 0 0 ' + H + ' 0 0 cm /Im' + imgId + ' Do Q';
      var cId = addObj('<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream');
      contentIds.push(cId);
    });
    var pagesId = objs.length + pages.length + 1;
    pages.forEach(function (cv, i) {
      var pId = addObj('<< /Type /Page /Parent ' + pagesId + ' 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /Resources << /XObject << /Im' + imgIds[i] + ' ' + imgIds[i] + ' 0 R >> >> /Contents ' + contentIds[i] + ' 0 R >>');
      pageIds.push(pId);
    });
    var pagesObj = addObj('<< /Type /Pages /Kids [' + pageIds.map(function (i) { return i + ' 0 R'; }).join(' ') + '] /Count ' + pageIds.length + ' >>');
    var catId = addObj('<< /Type /Catalog /Pages ' + pagesObj + ' 0 R >>');
    objs.forEach(function (body, i) {
      offsets[i] = pdf.length;
      pdf += (i + 1) + ' 0 obj\n' + body + '\nendobj\n';
    });
    var xrefPos = pdf.length;
    pdf += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n';
    offsets.forEach(function (o) { pdf += String(o).padStart(10, '0') + ' 00000 n \n'; });
    pdf += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root ' + catId + ' 0 R >>\nstartxref\n' + xrefPos + '\n%%EOF';
    var bytes = new Uint8Array(pdf.length);
    for (var i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i) & 0xff;
    return new Blob([bytes], { type: 'application/pdf' });
  }
  function downloadQuotePdf(enq) {
    var q = enq && enq.quote;
    if (!q || !(q.items || []).length) { toast(state.lang === 'zh' ? '暂无报价单可下载' : 'No quotation yet', 'warn'); return; }
    try {
      var blob = canvasesToPdf(quotePdfPages(enq, q));
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'OFFCUT-quotation-' + enq.id + '.pdf';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      toast(state.lang === 'zh' ? '报价单 PDF 已生成' : 'Quotation PDF downloaded', 'ok');
    } catch (err) {
      toast((state.lang === 'zh' ? 'PDF 生成失败：' : 'PDF failed: ') + err.message, 'warn');
    }
  }

  async function paymentRequest(path, payload, element) {
    var controls = element ? Array.from(element.querySelectorAll('button')) : [];
    controls.forEach(function (button) { button.disabled = true; });
    try {
      var response = await api('POST', path, payload);
      if (response.status >= 400) throw new Error(response.data.message || 'Payment request failed.');
      if (response.data.url) window.location.assign(response.data.url);
      return response.data;
    } catch (err) {
      toast(err.message, 'warn');
      return null;
    } finally {
      controls.forEach(function (button) { button.disabled = false; });
    }
  }
  async function handlePaymentReturn() {
    var params = new URLSearchParams(location.search);
    if (!state.auth.customer || !params.has('payment')) return;
    var order = params.get('order'), provider = params.get('payment');
    history.replaceState(null, '', location.pathname + '#/account');
    if (provider === 'paypal' && order) {
      await paymentRequest('/api/checkout/paypal/capture', {orderId:order});
    }
    loadAccount(true);
  }

  /* ---------------- components ---------------- */

  function colourDot(code, active, productId) {
    return '<button class="cdot' + (active ? ' on' : '') + '" data-action="pd-colour" data-product="' + esc(productId) + '" data-code="' + esc(code) +
      '" title="' + esc(txLabel('color', code)) + '"><i style="background:' + colorHex(code) + '"></i></button>';
  }


  function heroMedia() {
    if (!state.featuredLoaded) return '<div class="hero-skeleton" aria-hidden="true"></div>';
    var feats = (state.featured || []).slice(0, 3);
    if (!feats.length) return '<img src="img/editorial-rail.webp" alt="OFFCUT Showroom" fetchpriority="high">';
    var lock = state.lang === 'zh' ? '注册查看批发价' : 'Register for wholesale prices';
    return '<div class="hero-collage">' + feats.map(function (f, i) {
      return '<a class="hero-tile' + (i === 0 ? ' hero-tile-main' : '') + '" href="#/product/' + encodeURIComponent(f.id) + '">' +
        '<img src="' + esc(mediaUrl(f.cover || '')) + '" alt="' + esc(titleOf(f)) + '"' + (i === 0 ? ' fetchpriority="high"' : ' loading="lazy"') + '>' +
        '<span class="hero-tile-cap"><b>' + esc(f.id) + '</b>' + esc(titleOf(f)) +
        (f.visibility === 'member' && !state.user ? '<em>' + esc(lock) + '</em>' : '') + '</span></a>';
    }).join('') + '</div>';
  }

  function trustItems() {
    var items = state.lang === 'zh'
      ? [['源头工厂价', '直达工厂，中间环节更少'], ['件件质检', '发货前逐件检查'], ['快速报价', '询盘后尽快回复报价'], ['灵活散批', '小批量也能起步']]
      : [['Factory-direct prices', 'Fewer middlemen, better margins'], ['Inspected piece by piece', 'Checked before dispatch'], ['Fast quotations', 'Quotes replied promptly'], ['Flexible small batches', 'Start small, scale up']];
    var icons = ['<path d="M4 21V10l6 4v-4l6 4V6h4v15z"/>', '<path d="M12 3l7 3v5c0 4.6-3 8.4-7 10-4-1.6-7-5.4-7-10V6z"/><path d="M9 12l2 2 4-4"/>', '<path d="M13 2L4 14h6l-1 8 9-12h-6z"/>', '<path d="M4 8h16M4 16h16M8 4v16M16 4v16"/>'];
    return items.map(function (it, i) {
      return '<div class="trust-item"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[i] + '</svg><div><b>' + esc(it[0]) + '</b><span>' + esc(it[1]) + '</span></div></div>';
    }).join('');
  }


  /* ---------- AI buying assistant ---------- */
  var aiChat = { open: false, busy: false, msgs: [] };
  function aiCopy() {
    return state.lang === 'zh'
      ? { btn: 'AI 选品助手', title: 'AI 选品助手', hello: '告诉我你想要的风格、季节或预算，我从在售款里帮你挑。', ph: '比如：夏天穿的、凉快透气的宽松T恤', send: '发送', thinking: '正在帮你挑款…', lock: '注册后看批发价', chips: ['夏天凉快透气', '冬天保暖加绒', '街头宽松风', '商务通勤', '便宜走量款'] }
      : { btn: 'AI Style Assistant', title: 'AI Style Assistant', hello: 'Tell me the style, season or budget you have in mind and I will pick matching styles.', ph: 'e.g. loose breathable tees for summer', send: 'Send', thinking: 'Picking styles for you…', lock: 'Register for wholesale prices', chips: ['Cool for summer', 'Warm fleece for winter', 'Street oversize', 'Smart workwear', 'Budget bestsellers'] };
  }
  function aiWidgetHtml() {
    var c = aiCopy();
    var msgs = aiChat.msgs.map(function (m) {
      if (m.role === 'user') return '<div class="ai-msg ai-msg-user">' + esc(m.text) + '</div>';
      var cards = (m.products || []).map(function (p) {
        return '<a class="ai-card" href="#/product/' + encodeURIComponent(p.id) + '"><img src="' + esc(mediaUrl(p.cover || '')) + '" alt="" loading="lazy"><span><b>' + esc(p.id) + '</b>' + esc(titleOf(p)) + (p.visibility === 'member' && !state.user ? '<em>' + esc(c.lock) + '</em>' : '') + '</span></a>';
      }).join('');
      return '<div class="ai-msg ai-msg-bot"><p>' + esc(m.text) + '</p>' + (cards ? '<div class="ai-cards">' + cards + '</div>' : '') + '</div>';
    }).join('');
    return '<button type="button" class="ai-fab" data-action="ai-toggle" aria-label="' + esc(c.btn) + '">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/><circle cx="12" cy="12" r="3.2"/></svg><span>' + esc(c.btn) + '</span></button>' +
      (aiChat.open ? '<section class="ai-panel" role="dialog" aria-label="' + esc(c.title) + '">' +
        '<header><b>' + esc(c.title) + '</b><button type="button" class="link-btn" data-action="ai-toggle">×</button></header>' +
        '<div class="ai-msgs">' + (msgs || '<div class="ai-msg ai-msg-bot"><p>' + esc(c.hello) + '</p></div>') +
        (aiChat.busy ? '<div class="ai-msg ai-msg-bot"><p>' + esc(c.thinking) + '</p></div>' : '') + '</div>' +
        '<div class="ai-chips">' + c.chips.map(function (ch) { return '<button type="button" class="ai-chip" data-action="ai-chip" data-q="' + esc(ch) + '">' + esc(ch) + '</button>'; }).join('') + '</div>' +
        '<form id="aiForm" class="ai-form"><input name="q" maxlength="500" placeholder="' + esc(c.ph) + '" autocomplete="off"><button class="btn btn-accent" ' + (aiChat.busy ? 'disabled' : '') + '>' + esc(c.send) + '</button></form>' +
      '</section>' : '');
  }
  function renderAiWidget() {
    var root = document.getElementById('aiRoot');
    if (!root) return;
    root.innerHTML = adminPage ? '' : aiWidgetHtml();
    var box = root.querySelector('.ai-msgs');
    if (box) box.scrollTop = box.scrollHeight;
  }
  function aiAsk(q) {
    q = String(q || '').trim();
    if (!q || aiChat.busy) return;
    aiChat.msgs.push({ role: 'user', text: q });
    aiChat.busy = true;
    renderAiWidget();
    api('POST', '/api/ai/recommend', { message: q, lang: state.lang }).then(function (r) {
      aiChat.busy = false;
      if (r.status >= 400) throw new Error(r.data.message || 'AI 暂时不可用');
      aiChat.msgs.push({ role: 'bot', text: r.data.reply || '', products: r.data.products || [] });
      renderAiWidget();
    }).catch(function (err) {
      aiChat.busy = false;
      aiChat.msgs.push({ role: 'bot', text: String(err.message || err) });
      renderAiWidget();
    });
  }

  function card(p) {
    var isReg = p.zone === 'regular';
    var c = colourOf(p);
    var colours = p.colors || [];
    var ps = p.priceState || (isReg ? 'quote' : 'public');
    var priceBlock = ps === 'public'
      ? '<span class="price">EXW ' + money(p.price) + '</span>' +
        (p.originalRetail > 0 ? '<span class="price-old">' + money(p.originalRetail) + '</span>' : '')
      : (ps === 'login'
        ? '<span class="poa">' + esc(t('card.loginPrice')) + '</span>'
        : '<span class="poa">EXW · ' + esc(t('card.priceOnRequest')) + '</span>');
    var dots = colours.length > 1
      ? '<div class="cdot-row">' + colours.map(function (x) { return colourDot(x.code, x.code === c, p.id); }).join('') + '</div>'
      : '';
    return '<div class="card reveal">' +
      '<div class="card-img-wrap">' +
        '<a class="card-img" href="#/product/' + encodeURIComponent(p.id) + '">' + mediaOf(p, false, c) +
          (isReg ? '' : '<div class="card-corner"><span class="tag tag-accent">' +
            esc(state.lang === 'zh' ? '尾货 · EXW' : 'DEADSTOCK · EXW') + '</span></div>') +
        '</a>' +
      '</div>' +
      '<a class="card-body" href="#/product/' + encodeURIComponent(p.id) + '">' +
        '<div class="card-en">' + esc(p.id) + (p.fabric ? ' · ' + esc(txLabel('fabric', p.fabric)) : '') + '</div>' +
        '<div class="card-title">' + esc(titleOf(p)) + '</div>' +
        '<div class="card-meta">' + (p.gender ? esc(txLabel('gender', p.gender)) + ' · ' : '') + esc(txLabel('category', p.category)) + ' · ' +
          esc(txLabel('style', p.style)) + ' · ' + esc(sizesOf(p).join(' / ')) + '</div>' +
        '<div class="card-foot">' + priceBlock +
          '<span class="card-hint">' + (isReg
            ? esc(t('card.colours', { n: colours.length }))
            : esc((p.totalStock || 1) + (state.lang === 'zh' ? ' 件现货' : ' pcs'))) + '</span></div>' +
      '</a>' + dots + '</div>';
  }

  function matchesBand(price, band) {
    var bounds = band.split('-');
    return Number(price) >= parseInt(bounds[0], 10) &&
      (bounds.length === 1 || Number(price) <= Number(bounds[1]));
  }

  function filterRow(key, label, values, zone, sourceKey) {
    var current = state.filters[zone][key];
    if (!values.length && !current) return '';
    var chips = values.map(function (v) {
      return '<button class="chip' + (current === v ? ' on' : '') + '" data-action="filter" data-key="' + key +
        '" data-val="' + esc(v) + '">' + esc(txLabel(sourceKey || key, v)) + '</button>';
    }).join('');
    return '<div class="filter-row"><div class="filter-key">' + esc(label) + '</div><div class="filter-opts">' +
      '<button class="chip' + (!current ? ' on' : '') + '" data-action="filter" data-key="' + key + '" data-val="">' +
      esc(t('common.all')) + '</button>' + chips + '</div></div>';
  }

  function categoryRows(zone, catKeys) {
    var items = (state.taxonomy && state.taxonomy.category) || [];
    var groups = (state.taxonomy && state.taxonomy.category_groups) || [];
    var byKey = {};
    items.forEach(function (it) { byKey[it.key] = it; });
    var grouped = {};
    var plain = [];
    catKeys.forEach(function (k) {
      var g = byKey[k] && byKey[k].group;
      if (g) (grouped[g] = grouped[g] || []).push(k); else plain.push(k);
    });
    var html = plain.length ? filterRow('category', t('list.filters.category'), plain, zone) : '';
    groups.slice().sort(function (a, b) { return (a.order || 0) - (b.order || 0); }).forEach(function (g) {
      if (grouped[g.key] && grouped[g.key].length) html += filterRow('category', txLabel('category_groups', g.key), grouped[g.key], zone);
    });
    Object.keys(grouped).forEach(function (g) {
      if (!groups.some(function (x) { return x.key === g; })) html += filterRow('category', g, grouped[g], zone);
    });
    return html;
  }

  function filterBar(zone) {
    var products = state.products.filter(function (p) { return p.zone === zone && isVisible(p); });
    function unique(items) { return Array.from(new Set(items.filter(Boolean))); }
    function keys(key) { return unique(products.map(function (p) { return p[key]; })); }
    var colorKeys = unique(products.flatMap(function (p) {
      return (p.colors || []).filter(function (c) {
        return (c.sizes || []).some(function (size) { return size.stock > 0; });
      }).map(function (c) { return c.code; });
    }));
    var sizeKeys = unique(products.flatMap(function (p) {
      return (p.colors || []).flatMap(function (c) {
        return (c.sizes || []).filter(function (s) { return s.stock > 0; }).map(function (s) { return s.code; });
      });
    }));
    function ordered(group, list) {
      var items = (state.taxonomy && state.taxonomy[group]) || [];
      var rank = {};
      items.forEach(function (it, i) { rank[it.key] = (it.groupOrder || 0) * 1000 + (it.order || i); });
      return list.slice().sort(function (a, b) {
        return (rank[a] == null ? 99999 : rank[a]) - (rank[b] == null ? 99999 : rank[b]);
      });
    }
    var rows = filterRow('gender', state.lang === 'zh' ? '男女款' : 'GENDER', keys('gender'), zone) +
      categoryRows(zone, ordered('category', keys('category'))) +
      filterRow('style', t('list.filters.style'), ordered('style', keys('style')), zone) +
      filterRow('scene', t('list.filters.occasion'), ordered('scene', keys('scene')), zone) +
      filterRow('fabric', t('list.filters.fabric'), ordered('fabric', keys('fabric')), zone) +
      filterRow('color', t('list.filters.colour'), ordered('color', colorKeys), zone) +
      filterRow('sizeCode', t('list.filters.size'), ordered('size', sizeKeys), zone, 'size');
    if (zone === 'tail') {
      var bands = ['0-199', '200-399', '400-699', '700+'].filter(function (band) {
        return products.some(function (product) { return matchesBand(product.price, band); });
      });
      rows += filterRow('grade', t('list.filters.grade'), keys('grade').sort(), zone) +
        filterRow('reason', t('list.filters.reason'), keys('reason'), zone) +
        filterRow('priceBand', t('list.filters.price'), bands, zone);
    }
    return rows ? '<div class="filterbar">' + rows + '</div>' : '';
  }

  function listFoot(zone, total) {
    var s = state.sort[zone], isTail = zone === 'tail';
    var sort = isTail
      ? '<select class="sort-select" data-action="sort">' +
        ['newest', 'price_asc', 'price_desc'].map(function (k) {
          return '<option value="' + k + '"' + (s === k ? ' selected' : '') + '>' + esc(t('list.sort.' + (k === 'newest' ? 'newest' : (k === 'price_asc' ? 'priceAsc' : 'priceDesc')))) + '</option>';
        }).join('') + '</select>' : '';
    return '<div class="filter-foot">' +
      '<div class="result-count"><b>' + total + '</b> ' + esc(isTail ? t('list.countTail') : t('list.countRegular')) + '</div>' +
      '<div style="display:flex;gap:20px;align-items:center">' +
        '<button class="link-btn" data-action="clear-filter">' + esc(t('common.clearFilters')) + '</button>' + sort +
      '</div></div>';
  }

  /* ---------------- views ---------------- */

  function guestBanner() {
    if (!state.guest || !state.totalAll || state.totalAll <= state.products.length) return '';
    return '<div class="guest-banner"><div><b>' + esc(t('guest.bannerTitle', { total: state.totalAll, shown: state.products.length })) + '</b>' +
      '<p>' + esc(t('guest.bannerSub')) + '</p></div>' +
      '<div class="guest-banner-actions"><a class="btn btn-accent" href="#/account">' + esc(t('guest.ctaRegister')) + '</a>' +
      '<a class="btn btn-ghost" href="#/account">' + esc(t('guest.ctaLogin')) + '</a></div></div>';
  }

  function viewHome() {
    var copy = {
      en: {
        kicker: 'GLOBAL WHOLESALE · MIXED SMALL-BATCH · FACTORY DIRECT',
        h1: 'An efficient, fast, stable and affordable supply channel.',
        lead: 'OFFCUT supplies wholesalers and retail shops worldwide: trending styles refreshed constantly, mixed small batches with flexible minimums — no single-style bulk lock-in. Ask on WhatsApp for our fastest quote.',
        catTitle: 'Shop by category',
        catSub: 'Explore ready-to-order wholesale lines',
        latestTitle: 'Latest wholesale arrivals',
        latestSub: 'Replenishable core styles with multi-colour options',
        tailTitle: 'One-off deadstock',
        tailSub: 'Limited deadstock pieces — graded, measured, ready to ship. Sold out means gone.',
        tailEmpty: 'New deadstock pieces are inspected and added regularly.',
        pillars: [
          ['Trend-fast, in batches', 'Global best-sellers refreshed constantly, sourced in bulk so you sell this season — without hunting for styles on your own.'],
          ['No single-style bulk lock-in', 'Traditional wholesale wants big volume per style. We mix styles in one order with flexible quantities. Restock what sells, keep inventory light.'],
          ['Start small, grow fast', 'New sellers can test with a small first order. Ask prices on WhatsApp anytime; register to see the full range and tier pricing on priced styles.'],
          ['No hefty platform fees', 'Big marketplaces take commissions and annual fees. We skip that layer, so the savings go straight into your prices.']
        ],
        advTitle: 'Why buyers switch to OFFCUT',
        audTitle: 'Thinking of starting your own business?',
        audBody: 'You do not need a warehouse of stock to begin. Pick a few styles you believe in and ask us the price on WhatsApp — asking costs nothing. Test small, then scale what sells.',
        audCta: 'Ask a price on WhatsApp',
        findTitle: 'Can’t find a style?', findBody: 'Send us a photo or description of the style you want — our team will source it and reply with a quote.', findCta: 'Request a style',
        howTitle: 'How ordering works',
        steps: [
          ['Pick styles', 'Add colours and sizes to your enquiry list.'],
          ['Send enquiry', 'Submit here or message us on WhatsApp.'],
          ['Fast quote', 'Tiered EXW pricing and lead time, confirmed with you at our fastest speed.'],
          ['Ship', 'Dispatched promptly after confirmation.']
        ],
        faqTitle: 'Common questions',
        faqs: [
          ['What is the minimum order?', 'Minimums are low and mixed batches are welcome — ask us and we will quote the best setup for your order.'],
          ['How do I see prices?', 'Register to see the full range: priced styles show tier pricing, quote-only styles are priced fast on WhatsApp.'],
          ['Can deadstock join a wholesale order?', 'Yes. Deadstock pieces ship together with wholesale styles in the same order.'],
          ['How do payment and shipping work?', 'We confirm the order and payment with you on WhatsApp, then dispatch promptly.']
        ],
        ctaTitle: 'Why not ask for a price?',
        ctaBody: 'Browse the styles, or just message us on WhatsApp — tell us what you sell and we will point you to what is moving now.',
        waBtn: 'Ask on WhatsApp', statStyles: 'styles in stock', statMoq: 'mixed batches', statMoqB: 'FLEX', statQuote: 'fastest quote', statQuoteB: 'FAST', floatTag: 'WHOLESALE & ONE-OFF'
      },
      zh: {
        kicker: '全球批发 · 散批混批 · 工厂直供',
        h1: '高效、快捷、稳定、实惠的进货渠道。',
        lead: 'OFFCUT 专为批发商和零售店供货：全球热销款持续上新，散批混批、灵活起订，不用单款压大货。WhatsApp 询价，最快速度报价。',
        catTitle: '按品类探索',
        catSub: '快速筛选常青现货与季节主力款',
        latestTitle: '批发上新精选',
        latestSub: '支持多色选货与持续补货的核心款式',
        tailTitle: '尾货专区',
        tailSub: '限量现货，已完成成色分级与实拍，付款即发，售完不补。',
        tailEmpty: '新一期孤品尾货正在整理质检中，敬请期待。',
        pillars: [
          ['跟款快，批量拿现货', '全球热销款持续上新，我们批量跟款备货，你直接卖当季，不用自己到处找款试错。'],
          ['不用单款压大货', '传统批发单款大批量起订；我们支持多款混批、灵活配货，卖动再补，库存压力小。'],
          ['低成本起步', '新人也能先小单试款，WhatsApp 直接问价；注册后看全部款式，标价款可见阶梯价。'],
          ['没有高昂的平台管理费', '我们不走大平台抽成和年费那一套，省下的成本直接让利到价格里，你拿到的就是更实在的批发价。']
        ],
        advTitle: '为什么买家转来 OFFCUT',
        audTitle: '想自己做生意？先问个价。',
        audBody: '不用先囤一仓库货。挑几款你看好的，WhatsApp 问我们价格——问价不要钱，合适再下单。低成本试错，卖动了再放大。',
        audCta: 'WhatsApp 问价格',
        findTitle: '找不到想要的款？', findBody: '把款式照片或描述发给我们，我们帮你找款并报价。', findCta: '咨询找款',
        howTitle: '下单流程',
        steps: [
          ['选款', '把颜色尺码加入询盘清单。'],
          ['发询盘', '站内提交，或 WhatsApp 直接问。'],
          ['快速报价', 'EXW 报价与交期，以最快速度和你确认。'],
          ['发货', '确认后尽快发出。']
        ],
        faqTitle: '常见问题',
        faqs: [
          ['起订量是多少？', '门槛很低，支持多款混批，具体以报价为准——先问价不吃亏。'],
          ['价格怎么看？', '注册后可看全部款式：标价款显示阶梯价，询价款 WhatsApp 直接问，快速回复。'],
          ['尾货能和批发款一起下单吗？', '可以，尾货与批发款同单一起发。'],
          ['付款和发货怎么走？', 'WhatsApp 确认订单与付款后尽快发货。']
        ],
        ctaTitle: '为什么不试着来问一下价格？',
        ctaBody: '浏览款式，或直接 WhatsApp 告诉我们你卖什么，我们帮你挑现在好卖的。',
        waBtn: 'WhatsApp 咨询', statStyles: '款在售', statMoq: '多款混批', statMoqB: '灵活', statQuote: '极速报价', statQuoteB: '极速', floatTag: '批发 · 尾货'
      },
      es: {
        kicker: 'MAYORISTA GLOBAL · VENTA MIXTA · DIRECTO DE FÁBRICA',
        h1: 'Un canal de suministro eficiente, rápido, estable y económico.',
        lead: 'OFFCUT abastece a mayoristas y tiendas en todo el mundo: modelos en tendencia siempre renovados, lotes mixtos con mínimos flexibles. Pide precio por WhatsApp y te respondemos lo antes posible.',
        catTitle: 'Explorar por categoría',
        catSub: 'Líneas mayoristas listas para pedido',
        latestTitle: 'Novedades al por mayor',
        latestSub: 'Modelos base reponibles en varios colores',
        tailTitle: 'Stock único (Deadstock)',
        tailSub: 'Piezas únicas verificadas, medidas y listas para envío.',
        tailEmpty: 'Nuevas piezas únicas en preparación.',
        pillars: [
          ['Tendencias rápidas, por lotes', 'Éxitos globales siempre renovados, comprados en volumen para que vendas esta temporada.'],
          ['Sin stock enorme por modelo', 'El mayorista tradicional pide mucho por modelo. Nosotros mezclamos modelos con cantidades flexibles.'],
          ['Empieza con poco', 'Prueba con un pedido pequeño. Pregunta precios por WhatsApp; regístrate para ver precios por volumen.'],
          ['Sin comisiones de plataforma', 'Sin los gastos anuales ni comisiones de los grandes marketplaces: el ahorro va directo a tus precios.']
        ],
        advTitle: 'Por qué los compradores eligen OFFCUT',
        audTitle: '¿Quieres empezar tu propio negocio?',
        audBody: 'No necesitas un almacén lleno para empezar. Elige unos modelos y pregúntanos el precio por WhatsApp: preguntar no cuesta nada. Prueba en pequeño y escala lo que se vende.',
        audCta: 'Preguntar precio por WhatsApp',
        findTitle: '¿No encuentras un modelo?', findBody: 'Envíanos una foto o descripción del modelo que buscas. Lo buscamos y te cotizamos.', findCta: 'Buscar un modelo',
        howTitle: 'Cómo pedir',
        steps: [
          ['Elige modelos', 'Añade colores y tallas a tu lista de consulta.'],
          ['Envía la consulta', 'Desde la web o por WhatsApp.'],
          ['Presupuesto rápido', 'Precio EXW por volumen y plazo, confirmados lo antes posible.'],
          ['Envío', 'Salida inmediata tras confirmar.']
        ],
        faqTitle: 'Preguntas frecuentes',
        faqs: [
          ['¿Cuál es el pedido mínimo?', 'Mínimos bajos y lotes mixtos bienvenidos: pregúntanos y te cotizamos la mejor opción.'],
          ['¿Cómo veo los precios?', 'Los compradores registrados ven precios por volumen. O pregunta por WhatsApp.'],
          ['¿El deadstock puede ir con el pedido?', 'Sí, viaja junto a los modelos mayoristas en el mismo pedido.'],
          ['¿Pago y envío?', 'Confirmamos pedido y pago por WhatsApp y enviamos enseguida.']
        ],
        ctaTitle: '¿Por qué no preguntas el precio?',
        ctaBody: 'Explora los modelos o escríbenos por WhatsApp: cuéntanos qué vendes y te mostramos lo que se mueve ahora.',
        waBtn: 'Preguntar por WhatsApp', statStyles: 'modelos en stock', statMoq: 'lotes mixtos', statMoqB: 'FLEX', statQuote: 'respuesta rápida', statQuoteB: 'RÁPIDO', floatTag: 'MAYORISTA · STOCK ÚNICO'
      },
      fr: {
        kicker: 'GROS MONDIAL · VENTE MIXTE · DIRECT USINE',
        h1: 'Un canal d’approvisionnement efficace, rapide, stable et abordable.',
        lead: 'OFFCUT approvisionne grossistes et boutiques dans le monde entier : modèles tendance renouvelés en continu, lots mixtes aux minimums flexibles. Demandez un prix sur WhatsApp, réponse au plus vite.',
        catTitle: 'Parcourir par catégorie',
        catSub: 'Collections de gros disponibles',
        latestTitle: 'Nouveautés en gros',
        latestSub: 'Modèles permanents multi-coloris',
        tailTitle: 'Pièces uniques (Deadstock)',
        tailSub: 'Pièces individuelles contrôlées, mesurées et prêtes à expédier.',
        tailEmpty: 'De nouvelles pièces uniques arrivent bientôt.',
        pillars: [
          ['Tendances rapides, par lots', 'Best-sellers mondiaux renouvelés en continu, achetés en volume pour vendre cette saison.'],
          ['Pas de gros stock par modèle', 'Le gros traditionnel exige beaucoup par modèle. Nous mélangeons les modèles en quantités flexibles.'],
          ['Commencez petit', 'Testez avec une petite commande. Demandez les prix sur WhatsApp ; inscrivez-vous pour les prix par volume.'],
          ['Pas de frais de plateforme élevés', 'Pas de commissions ni de frais annuels de marketplace : l’économie se retrouve directement dans vos prix.']
        ],
        advTitle: 'Pourquoi les acheteurs choisissent OFFCUT',
        audTitle: 'Envie de lancer votre affaire ?',
        audBody: 'Pas besoin d’un entrepôt plein pour commencer. Choisissez quelques modèles et demandez-nous le prix sur WhatsApp : demander ne coûte rien. Testez petit, développez ce qui marche.',
        audCta: 'Demander un prix sur WhatsApp',
        findTitle: 'Vous ne trouvez pas un modèle ?', findBody: 'Envoyez-nous une photo ou une description du modèle recherché. Nous le sourçons et vous répondons.', findCta: 'Demander un modèle',
        howTitle: 'Comment commander',
        steps: [
          ['Choisissez', 'Ajoutez coloris et tailles à votre liste de demande.'],
          ['Envoyez la demande', 'Sur le site ou via WhatsApp.'],
          ['Devis rapide', 'Prix EXW par volume et délai, confirmés au plus vite.'],
          ['Expédition', 'Départ rapide après confirmation.']
        ],
        faqTitle: 'Questions fréquentes',
        faqs: [
          ['Quel est le minimum de commande ?', 'Minimums bas et lots mixtes bienvenus : demandez-nous, nous vous proposerons la meilleure formule.'],
          ['Comment voir les prix ?', 'Les acheteurs inscrits voient les prix par volume. Ou demandez sur WhatsApp.'],
          ['Le deadstock peut-il rejoindre la commande ?', 'Oui, il part avec les modèles de gros dans la même commande.'],
          ['Paiement et livraison ?', 'Nous confirmons commande et paiement sur WhatsApp, puis expédions rapidement.']
        ],
        ctaTitle: 'Pourquoi ne pas demander un prix ?',
        ctaBody: 'Parcourez les modèles ou écrivez-nous sur WhatsApp : dites-nous ce que vous vendez, nous vous montrerons ce qui marche.',
        waBtn: 'Demander sur WhatsApp', statStyles: 'modèles en stock', statMoq: 'lots mixtes', statMoqB: 'FLEX', statQuote: 'réponse rapide', statQuoteB: 'RAPIDE', floatTag: 'GROS · PIÈCES UNIQUES'
      }
    }[state.lang] || {};
    var regStyles = state.products.filter(function (p) { return p.zone === 'regular' && isVisible(p); });
    var tailStyles = state.products.filter(function (p) { return p.zone === 'tail' && isVisible(p); });
    var catCounts = {};
    var regCounts = {};
    regStyles.forEach(function (p) { regCounts[p.category] = (regCounts[p.category] || 0) + 1; });
    regStyles.concat(tailStyles).forEach(function (p) { catCounts[p.category] = (catCounts[p.category] || 0) + 1; });
    var categories = (state.taxonomy && state.taxonomy.category || []).filter(function (c) { return catCounts[c.key] > 0; }).slice(0, 8);

    var trustLine = (state.totalAll || (regStyles.length + tailStyles.length)) + ' ' + copy.statStyles + '  ·  ' + copy.statMoq + '  ·  ' + copy.statQuote;
    var catChips = categories.map(function (c) {
      var cnt = catCounts[c.key] || 0;
      return '<a class="cat-chip" href="#/' + (regCounts[c.key] ? 'regular/' + encodeURIComponent(c.key) : 'tail') + '">' +
        esc(txLabel('category', c.key)) + '<span>' + cnt + '</span></a>';
    }).join('');

    return '<div class="wrap market-wrap home-v3">' +
      '<section class="showroom-hero">' +
        '<div class="showroom-hero-copy">' +
          '<span class="showroom-kicker">' + esc(copy.kicker) + '</span>' +
          '<h1>' + esc(copy.h1) + '</h1>' +
          '<p class="showroom-lead">' + esc(copy.lead) + '</p>' +
          '<div class="market-actions">' +
            '<a class="btn btn-accent" href="#/regular">' + esc(t('home.ctaPrimary')) + '</a>' +
            '<a class="btn btn-wa" target="_blank" rel="noopener" href="https://wa.me/' + waDigits() + '">' + esc(copy.waBtn) + '</a>' +
          '</div>' +
          '<p class="hero-trust">' + esc(trustLine) + '</p>' +
        '</div>' +
        '<div class="showroom-hero-media">' + heroMedia() +
        '</div>' +
      '</section>' +
      '<section class="trust-bar">' + trustItems() + '</section>' +

      '<section class="market-section">' +
        '<div class="market-heading"><div><h2>' + esc(copy.latestTitle) + '</h2><p class="muted">' + esc(copy.latestSub) + '</p></div>' +
        '<a class="link-btn" href="#/regular">' + esc(t('common.viewAll')) + ' \u2192</a></div>' +
        (catChips ? '<div class="cat-chips">' + catChips + '</div>' : '') +
        guestBanner() +
        (regStyles.length ? '<div class="grid">' + regStyles.slice(0, 8).map(card).join('') + '</div>' :
          '<p class="muted">' + esc(t('list.emptyTitle')) + '</p>') +
      '</section>' +

      (tailStyles.length ? '<section class="market-section tail-showcase">' +
        '<div class="market-heading"><div><h2>' + esc(copy.tailTitle) + '</h2><p class="muted">' + esc(copy.tailSub) + '</p></div>' +
        '<a class="link-btn" href="#/tail">' + esc(t('nav.deadstock')) + ' \u2192</a></div>' +
        '<div class="grid">' + tailStyles.slice(0, 4).map(card).join('') + '</div></section>' : '') +

      '<section class="market-section home-split">' +
        '<div class="home-split-col"><h2>' + esc(copy.advTitle) + '</h2>' +
          copy.pillars.map(function (item) {
            return '<div class="pillar-row"><h3>' + esc(item[0]) + '</h3><p>' + esc(item[1]) + '</p></div>';
          }).join('') +
        '</div>' +
        '<div class="home-split-col"><h2>' + esc(copy.howTitle) + '</h2><ol class="steps-list">' +
          copy.steps.map(function (item) {
            return '<li><div><h3>' + esc(item[0]) + '</h3><p>' + esc(item[1]) + '</p></div></li>';
          }).join('') +
        '</ol></div>' +
      '</section>' +

      '<section class="market-section">' +
        '<div class="market-heading"><div><h2>' + esc(copy.faqTitle) + '</h2></div></div>' +
        '<div class="faq-grid">' +
          copy.faqs.map(function (item) {
            return '<div class="faq-item"><h3>' + esc(item[0]) + '</h3><p>' + esc(item[1]) + '</p></div>';
          }).join('') +
        '</div></section>' +

            '<section class="market-section"><div class="wb-card find-style-card"><h2>' + esc(copy.findTitle) + '</h2><p>' + esc(copy.findBody) + '</p>' +
        '<div class="market-actions"><a class="btn btn-accent" href="#/find-style">' + esc(copy.findCta) + '</a></div></div></section>' +

      '<section class="cta-band home-cta"><h2>' + esc(copy.audTitle) + '</h2><p>' + esc(copy.audBody) + '</p>' +
        '<div class="market-actions"><a class="btn btn-accent" href="#/regular">' + esc(t('home.ctaPrimary')) + '</a>' +
        '<a class="btn btn-wa" target="_blank" rel="noopener" href="https://wa.me/' + waDigits() + '">' + esc(copy.audCta) + '</a></div>' +
      '</section>' +
    '</div>';
  }

  function viewList(zone) {
    var isTail = zone === 'tail';
    var list = filterProducts(zone);
    var head = isTail
      ? '<p class="zone-flag">' + esc(t('list.tail.flag')) + '</p><h1 class="display">' + esc(t('list.tail.title')) + '</h1>' +
        '<p class="lead">' + esc(t('list.tail.lead')) + '</p>'
      : '<p class="zone-flag regular">' + esc(t('list.regular.flag')) + '</p><h1 class="display">' + esc(t('list.regular.title')) + '</h1>' +
        '<p class="lead">' + esc(t('list.regular.lead')) + '</p>';
    return guestBanner() + '<div class="wrap">' +
      '<div class="page-head">' + head + '</div>' +
      '<form class="catalog-search" data-search-zone="' + zone + '"><input type="search" name="query" aria-label="Search by style or SKU" placeholder="' +
      (state.lang === 'zh' ? '搜索款式或款号' : 'Search by style or SKU') + '" value="' +
      esc(state.filters[zone].query || '') + '"><button class="wb-tool">' + (state.lang === 'zh' ? '搜索' : 'Search') +
      '</button></form>' + filterBar(zone) + listFoot(zone, list.length) +
      (list.length
        ? '<div class="grid" style="padding-bottom:90px">' + list.map(function (p, i) { return card(p, i); }).join('') + '</div>'
        : '<div class="empty"><h3>' + esc(t('list.emptyTitle')) + '</h3><p>' + esc(t('list.emptyText')) + '</p></div>') +
      '</div>';
  }

  function viewProduct(id) {
    var p = state.products.filter(function (x) { return x.id === id; })[0];
    if (!p) {
      var f = state.pdFetch;
      if (f && f.id === id && f.done) {
        if (f.error === 'member_only') {
          return '<div class="wrap" style="padding:100px 0"><div class="sold-banner">' +
            esc(state.lang === 'zh' ? '该款式注册后可见' : 'This style is visible after registration') + '</div>' +
            '<p style="margin-top:26px"><a class="btn btn-accent" href="#/account">' +
            esc(state.lang === 'zh' ? '登录 / 注册' : 'Log in / Register') + '</a> ' +
            '<a class="btn btn-wa" target="_blank" rel="noopener" href="https://wa.me/' + waDigits() + '">' +
            esc(state.lang === 'zh' ? 'WhatsApp 问这款' : 'Ask on WhatsApp') + '</a></p></div>';
        }
        if (f.error === 'gone') {
          return '<div class="wrap" style="padding:100px 0"><div class="sold-banner">' + esc(t('product.sold')) + '</div>' +
            '<p style="margin-top:26px"><a class="btn" href="#/regular">' + esc(t('common.backHome')) + '</a></p></div>';
        }
        return notFound('not found');
      }
      if (!f || f.id !== id) {
        state.pdFetch = { id: id, done: false, status: 0, error: '' };
        api('GET', '/api/products/' + encodeURIComponent(id)).then(function (r) {
          state.pdFetch.done = true;
          state.pdFetch.status = r.status;
          state.pdFetch.error = (r.data && r.data.error) || '';
          if (r.status === 200 && r.data && r.data.id) {
            if (!state.products.some(function (x) { return x.id === r.data.id; })) state.products.push(r.data);
          }
          if (state.route.name === 'product') render(true);
        }).catch(function () {
          state.pdFetch.done = true;
          if (state.route.name === 'product') render(true);
        });
      }
      return '<div class="wrap" style="padding:100px 0"><div class="hero-skeleton" aria-hidden="true"></div></div>';
    }
    if (!isVisible(p)) {
      return '<div class="wrap" style="padding:100px 0"><div class="sold-banner">' + esc(t('product.sold')) + '</div>' +
        '<p style="margin-top:26px"><a class="btn" href="#/' + (p.zone === 'tail' ? 'tail' : 'regular') + '">' +
        esc(t('common.backHome')) + '</a></p></div>';
    }
    return p.zone === 'regular' ? productRegular(p) : productTail(p);
  }

  function productRegular(p) {
    var c = colourOf(p);
    var colours = p.colors || [];
    var sizes = sizesOf(p);
    var dots = colours.map(function (x) {
      return '<button class="swatch' + (x.code === c ? ' on' : '') + '" data-action="pd-colour" data-product="' + esc(p.id) + '" data-code="' + esc(x.code) + '">' +
        '<i style="background:' + colorHex(x.code) + '"></i><span>' + esc(txLabel('color', x.code)) + '</span></button>';
    }).join('');
    var rows = colours.map(function (col) {
      var cells = sizes.map(function (sz) {
        var st = stockOf(p, col.code, sz);
        var key = p.id + ':' + col.code + ':' + sz;
        var v = state.pdQty[key] || '';
        return '<td class="mx-cell' + (st ? '' : ' out') + '">' +
          (st ? '<input type="number" min="0" step="1" class="mx-input" data-qty data-color="' +
            esc(col.code) + '" data-size="' + esc(sz) + '" value="' + esc(v) + '" placeholder="0">'
            : '<span class="mx-out">—</span>') + '</td>';
      }).join('');
      return '<tr><th><span class="mx-dot" style="background:' + colorHex(col.code) + '"></span>' +
        esc(txLabel('color', col.code)) + '</th>' + cells + '</tr>';
    }).join('');
    return '<div class="wrap pd">' +
      '<div class="crumb"><a href="#/">' + esc(t('product.home')) + '</a> / <a href="#/regular">' +
        esc(t('nav.collection')) + '</a> / ' + esc(p.id) + '</div>' +
      '<div class="pd-grid">' +
        productGallery(p, c) +
        '<div>' +
          '<div class="pd-badges"><span class="tag">' + esc(t('card.collection')) + '</span>' +
            '<span class="tag">' + esc(txLabel('category', p.category)) + '</span>' +
            (p.fabric ? '<span class="tag">' + esc(txLabel('fabric', p.fabric)) + '</span>' : '') + '</div>' +
          '<div class="pd-en">' + esc(p.id) + ' · ' + esc(t('product.coloursCount', { n: colours.length })) + '</div>' +
          '<h1 class="pd-title">' + esc(titleOf(p)) + '</h1>' +
          productDescription(p) +
          pdPriceHtml(p) +
          '<p class="pd-sub">' + esc(txLabel('style', p.style)) + ' · ' + esc(txLabel('scene', p.scene)) +
            '</p>' +
          '<div class="pd-block"><h3>' + esc(t('product.colourLabel')) + '</h3><div class="swatches">' + dots + '</div></div>' +
          '<div class="pd-block"><h3>' + esc(t('product.sizeRunTitle')) + '</h3>' +
            '<p class="small muted" style="margin-bottom:12px">' + esc(p.packRule === 'full_run' ? t('product.matrixHint') : t('product.freePackHint', { n: p.minPerVariant || 5, m: minPieces() })) + '</p>' +
            '<div class="pd-bulk" style="display:flex;gap:8px;align-items:center;margin-bottom:12px;flex-wrap:wrap">' +
              '<input type="number" min="0" step="1" id="pdBulkQty" class="mx-input" style="width:90px" placeholder="' + (state.lang === 'zh' ? '每码件数' : 'Qty / size') + '">' +
              '<button type="button" class="wb-tool" data-action="pd-fill-all" data-id="' + esc(p.id) + '">' + (state.lang === 'zh' ? '填满所有色码' : 'Fill all colours & sizes') + '</button>' +
              '<button type="button" class="wb-tool" data-action="pd-clear-qty" data-id="' + esc(p.id) + '">' + (state.lang === 'zh' ? '清空' : 'Clear') + '</button>' +
            '</div>' +
            '<table class="mx"><thead><tr><th></th>' + sizes.map(function (s) { return '<th>' + esc(s) + '</th>'; }).join('') +
            '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
          '<div class="buy-area">' +
            '<button class="btn btn-accent" data-action="enquiry-add" data-id="' + esc(p.id) + '">' +
              esc(t('product.addEnquiry')) + '</button>' +
            '<a class="btn btn-ghost" href="#/enquiry">' + esc(t('product.viewEnquiry', { n: enquiryCount() })) + '</a>' +
            waAskBtn(p) +
          '</div>' +
          '<div class="buy-note">' + esc(t('product.enquiryNote')) + '</div>' +
        '</div>' +
      '</div></div>';
  }

  function waAskBtn(p) {
    var msg = t('product.waAskText', { id: p.id, title: titleOf(p) });
    return '<a class="btn btn-wa" target="_blank" rel="noopener" href="https://wa.me/' + waDigits() + '?text=' + encodeURIComponent(msg) + '">' + esc(t('product.waAsk')) + '</a>';
  }

  function pdPriceHtml(p) {
    var ps = p.priceState || (p.zone === 'tail' ? 'public' : 'quote');
    if (ps === 'public') {
      var tiers = (p.priceTiers || []).slice().sort(function (a, b) { return a.minQty - b.minQty; });
      var tierHtml = tiers.length ? '<div class="pd-tiers"><h3>' + esc(t('product.tierTitle')) + '</h3>' +
        tiers.map(function (x) { return '<div class="pd-tier-row"><span>≥ ' + esc(x.minQty) + ' ' + esc(t('product.pcs')) + '</span><b>EXW ' + money(x.price) + '</b></div>'; }).join('') + '</div>' : '';
      return '<div class="pd-price">EXW ' + money(p.price) + '</div>' + tierHtml + fxNote();
    }
    if (ps === 'login') return '<div class="pd-price poa">' + esc(t('product.loginPrice')) + '</div>' +
      '<p class="small muted"><a href="#/account">' + esc(t('guest.ctaRegister')) + '</a> · ' + esc(t('product.loginPriceHint')) + '</p>';
    return '<div class="pd-price poa">' + esc(t('product.priceOnRequest')) + '</div>';
  }

  function productDescription(p) {
    var description = field((p.listing || {}).description, '');
    return description ? '<p class="pd-description">' + esc(description) + '</p>' : '';
  }

  function productTail(p) {
    var c = colourOf(p);
    var colours = p.colors || [];
    var sizes = sizesOf(p);
    var dots = colours.map(function (x) {
      return '<button class="swatch' + (x.code === c ? ' on' : '') + '" data-action="pd-colour" data-product="' + esc(p.id) + '" data-code="' + esc(x.code) + '">' +
        '<i style="background:' + colorHex(x.code) + '"></i><span>' + esc(txLabel('color', x.code)) + '</span></button>';
    }).join('');
    var rows = colours.map(function (col) {
      var cells = sizes.map(function (sz) {
        var st = stockOf(p, col.code, sz);
        var key = p.id + ':' + col.code + ':' + sz;
        var v = state.pdQty[key] || '';
        return '<td class="mx-cell' + (st ? '' : ' out') + '">' +
          (st ? '<input type="number" min="0" max="' + st + '" step="1" class="mx-input" data-qty data-color="' +
            esc(col.code) + '" data-size="' + esc(sz) + '" value="' + esc(v) + '" placeholder="0">' +
            '<span class="mx-stock">' + esc(t('product.stockLeft', { n: st })) + '</span>'
            : '<span class="mx-out">—</span>') + '</td>';
      }).join('');
      return '<tr><th><span class="mx-dot" style="background:' + colorHex(col.code) + '"></span>' +
        esc(txLabel('color', col.code)) + '</th>' + cells + '</tr>';
    }).join('');

    return '<div class="wrap pd">' +
      '<div class="crumb"><a href="#/">' + esc(t('product.home')) + '</a> / <a href="#/tail">' +
        esc(t('nav.deadstock')) + '</a> / ' + esc(p.id) + '</div>' +
      '<div class="pd-grid">' +
        productGallery(p, c) +
        '<div>' +
          '<div class="pd-badges">' + gradeTag(p) + '<span class="tag">' + esc(txLabel('category', p.category)) + '</span>' +
            (p.gender ? '<span class="tag">' + esc(txLabel('gender', p.gender)) + '</span>' : '') + '</div>' +
          '<div class="pd-en">' + esc(p.id) + ' · ' + esc(t('product.coloursCount', { n: colours.length })) + '</div>' +
          '<h1 class="pd-title">' + esc(titleOf(p)) + '</h1>' +
          productDescription(p) +
          '<div class="pd-price">EXW ' + money(p.price) + '<small>' + esc(state.lang === 'zh' ? '出厂价 · 不含运费税费' : 'Ex-Works Factory Price') + '</small></div>' +
          '<p class="pd-sub">' + esc(txLabel('style', p.style)) + ' · ' + esc(txLabel('scene', p.scene)) + ' · ' + esc(txLabel('reason', p.reason)) + '</p>' +
          '<div class="pd-block"><h3>' + esc(t('product.colourLabel')) + '</h3><div class="swatches">' + dots + '</div></div>' +
          '<div class="pd-block"><h3>' + esc(t('product.sizeRunTitle')) + '</h3>' +
            '<p class="small muted" style="margin-bottom:12px">' + esc(t('product.matrixHint')) + '</p>' +
            '<table class="mx"><thead><tr><th></th>' + sizes.map(function (s) { return '<th>' + esc(s) + '</th>'; }).join('') +
            '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
          '<div class="pd-block"><h3>' + esc(t('product.condition')) + '</h3><div class="defect-card' +
            (p.grade === 'A' ? ' clean' : '') + '">' + esc(defectOf(p) || '—') + '</div></div>' +
          '<div class="buy-area">' +
            '<button class="btn btn-accent" data-action="enquiry-add" data-id="' + esc(p.id) + '">' +
              esc(state.lang === 'zh' ? '加入询盘清单' : 'Add to Enquiry List') + '</button>' +
            '<a class="btn btn-ghost" href="#/enquiry">' + esc((state.lang === 'zh' ? '查看询盘清单' : 'Enquiry List') + ' (' + enquiryCount() + ')') + '</a>' +
            waAskBtn(p) +
          '</div>' +
          '<div class="buy-note">' + esc(state.lang === 'zh'
            ? ('尾货按件配货，每笔订单至少 ' + minPieces() + ' 件起订，请与批发款一起加入询盘清单提交报价。')
            : ('Deadstock is allocated per piece. Minimum ' + minPieces() + ' pieces per order — add it to your enquiry together with wholesale styles.')) + '</div>' +
        '</div>' +
      '</div></div>';
  }

  function gradeTag(p) {
    if (p.zone !== 'tail') return '<span class="tag">' + esc(t('card.collection')) + '</span>';
    var cls = p.grade === 'A' ? 'tag-a' : (p.grade === 'B' ? 'tag-b' : 'tag-c');
    return '<span class="tag ' + cls + '">' + esc(txLabel('grade', p.grade)) + '</span>';
  }

  function viewEnquiry() {
    var items = state.enquiry;
    var total = enquiryCount();
    var isZh = state.lang === 'zh';
    var enqContact = state.enquiryContact || {};
    if (!items.length) {
      return '<div class="wrap sel-page"><p class="eyebrow">' + esc(isZh ? '询盘清单 · EXW 出厂价' : 'ENQUIRY LIST · EXW') + '</p>' +
        '<h1 class="display">' + esc(isZh ? '询盘清单' : 'Enquiry List') + '</h1>' +
        '<div class="empty"><h3>' + esc(isZh ? '询盘清单还是空的' : 'Your enquiry list is empty') + '</h3>' +
        '<p>' + esc(isZh ? '浏览批发或尾货商品，填入数量并加入询盘清单，确认后再统一提交给商家报价。' : 'Browse wholesale or deadstock styles and add quantities here before submitting.') + '</p>' +
        '<p style="margin-top:22px;display:flex;gap:12px;justify-content:center"><a class="btn btn-accent" href="#/regular">' + esc(t('home.ctaPrimary')) + '</a>' +
        '<a class="btn btn-ghost" href="#/tail">' + esc(t('nav.deadstock')) + '</a></p></div></div>';
    }
    var regItems = [], tailItems = [];
    items.forEach(function (it, idx) {
      var prod = state.products.filter(function (x) { return x.id === it.styleId; })[0];
      var z = it.zone || (prod && prod.zone) || 'regular';
      var up = it.unitPrice || (z === 'tail' && prod ? Number(prod.price || 0) : 0);
      var row = Object.assign({}, it, { _idx: idx, zone: z, unitPrice: up, _invalid: !prod || !isVisible(prod) });
      if (z === 'tail') tailItems.push(row); else regItems.push(row);
    });
    var regQty = regItems.reduce(function (n, it) { return n + int(it.qty, 0); }, 0);
    var tailQty = tailItems.reduce(function (n, it) { return n + int(it.qty, 0); }, 0);
    var tailSum = tailItems.reduce(function (n, it) { return n + int(it.qty, 0) * Number(it.unitPrice || 0); }, 0);

    function renderLines(list, showPrice) {
      return list.map(function (it) {
        return '<div class="enq-line"' + (it._invalid ? ' style="outline:1px solid #c0392b;background:#fdf0ee"' : '') + '><div class="enq-name"><b>' + esc(field(it.title, it.styleId)) + '</b>' +
          '<span>' + esc(it.styleId) + ' · ' + esc(txLabel('color', it.color)) + ' · ' + esc(it.size) +
          (it._invalid ? ' · ' + (isZh ? '该款已下架，请移除' : 'No longer available, please remove') : '') + '</span></div>' +
          '<div class="enq-meta">' + (showPrice ? 'EXW ' + money(it.unitPrice) + ' / 件' : (isZh ? 'EXW 待报价' : 'EXW Quote')) + '</div>' +
          '<div class="enq-qty"><input type="number" min="1" step="1" class="mx-input" data-action="enq-qty" data-i="' + it._idx + '" value="' + it.qty + '"></div>' +
          '<button class="sel-remove" data-action="enq-remove" data-i="' + it._idx + '">' + esc(t('common.remove')) + '</button></div>';
      }).join('');
    }

    var editingId = state.editingEnquiry || '';
    return '<div class="wrap sel-page">' +
      '<p class="eyebrow">' + esc(isZh ? '询盘清单 · 报价均为 EXW 出厂价（非 FOB）' : 'ENQUIRY LIST · ALL QUOTES ARE EXW FACTORY PRICE') + '</p>' +
      (editingId ? '<div class="wb-banner warn" style="margin-bottom:14px">' +
        esc(isZh
          ? ('正在修改询盘 ' + editingId + '：可以调整数量、删除或继续添加款式；提交后原报价作废，商家会按新清单重新报价。')
          : ('Editing enquiry ' + editingId + '. Adjust quantities, remove or add styles; the previous quote will be withdrawn.')) +
        '</div>' : '') +
      '<h1 class="display">' + esc(isZh ? '询盘清单' : 'Enquiry List') + '</h1>' +
      '<p class="lead">' + esc(isZh ? '可在清单内调整数量或删除商品。批发款与尾货款在单据中分开核算，确认后统一提交给商家生成 EXW 逐项报价单。' : 'Adjust quantities or remove items here. Wholesale and deadstock totals are separated in one unified enquiry.') + '</p>' +

      (regItems.length ? '<div class="wb-card" style="margin-bottom:16px"><div class="listing-heading"><h3>' +
        esc(isZh ? '① 批发常规款明细（EXW 待商家报价）' : '1. Wholesale Items (EXW Quote)') + '</h3><span>' + regQty + (isZh ? ' 件' : ' pcs') + '</span></div>' +
        '<div class="enq-lines">' + renderLines(regItems, false) + '</div></div>' : '') +

      (tailItems.length ? '<div class="wb-card" style="margin-bottom:16px"><div class="listing-heading"><h3>' +
        esc(isZh ? '② 尾货特价款明细（EXW 参考总价：' + money(tailSum) + '）' : '2. Deadstock Items (EXW Est.: ' + money(tailSum) + ')') + '</h3><span>' + tailQty + (isZh ? ' 件' : ' pcs') + '</span></div>' +
        '<div class="enq-lines">' + renderLines(tailItems, true) + '</div></div>' : '') +

      '<div class="wb-banner ' + (total >= minPieces() ? 'ok' : 'warn') + '" style="margin-bottom:20px">' +
        esc(isZh
          ? ('合计 ' + total + ' 件（批发 ' + regQty + ' 件 + 尾货 ' + tailQty + ' 件）· 每单至少 ' + minPieces() + ' 件' +
             (total >= minPieces() ? ' ✓' : '，还差 ' + (minPieces() - total) + ' 件') + ' · 价格类型：EXW 出厂价')
          : ('Total ' + total + ' pcs (Wholesale ' + regQty + ' + Deadstock ' + tailQty + ') · Minimum ' + minPieces() +
             ' pcs per order' + (total >= minPieces() ? ' ✓' : ', ' + (minPieces() - total) + ' more needed') + ' · EXW')) +
      '</div>' +

      '<div class="form-grid">' +
        '<label><span>' + esc(t('enquiry.name')) + '</span><input id="enqName" autocomplete="name" value="' + esc(enqContact.name || state.auth.customerName || '') + '"></label>' +
        '<label><span>' + esc(t('enquiry.company')) + '</span><input id="enqCompany" autocomplete="organization" value="' + esc(enqContact.company || '') + '"></label>' +
        '<label><span>' + esc(t('enquiry.email')) + '</span><input id="enqEmail" type="email" autocomplete="email" value="' + esc(enqContact.email || state.auth.customer || '') + '"></label>' +
        '<label><span>' + esc(t('enquiry.whatsapp')) + '</span><input id="enqWhatsapp" autocomplete="tel" value="' + esc(enqContact.whatsapp || '') + '"></label>' +
        '<label><span>' + esc(isZh ? '国家 / 地区' : 'Country / region') + '</span><input id="enqCountry" autocomplete="country-name" value="' + esc(enqContact.country || '') + '"></label>' +
        '<label><span>' + esc(isZh ? '收货地址' : 'Delivery destination') + '</span><input id="enqDestination" value="' + esc(enqContact.destination || '') + '"></label>' +
        '<label><span>' + esc(isZh ? '期望交期' : 'Target delivery date') + '</span><input id="enqTimeline" type="date" value="' + esc(enqContact.timeline || '') + '"></label>' +
        '<label class="full"><span>' + esc(t('enquiry.note')) + '</span><textarea id="enqNote" rows="3">' + esc(enqContact.note || '') + '</textarea></label>' +
      '</div><div class="sel-actions">' +
        '<button class="btn btn-accent" data-action="enquiry-submit">' +
          esc(editingId ? (isZh ? '提交修改' : 'Submit changes') : (isZh ? '确认并提交 EXW 询盘单' : t('enquiry.submit'))) + '</button>' +
        (editingId
          ? '<button class="btn btn-ghost" data-action="enq-edit-cancel">' + esc(isZh ? '放弃修改' : 'Discard changes') + '</button>'
          : '<button class="btn btn-ghost" data-action="clear-enquiry">' + esc(isZh ? '清空清单' : 'Clear List') + '</button>') +
        '<a class="btn btn-ghost" href="#/regular">' + esc(t('enquiry.back')) + '</a></div></div>';
  }

  function payLabel(method) {
    var isZh = state.lang === 'zh';
    if (method === 'bank') return isZh ? '银行汇款 / T/T' : 'Bank transfer / T/T';
    if (method === 'stripe') return isZh ? '银行卡（Stripe）' : 'Card / Stripe';
    if (method === 'paypal') return 'PayPal';
    return paymentNames[method] || method;
  }

  function wbOptions(group, value) {
    return ((state.taxonomy && state.taxonomy[group]) || []).map(function (option) {
      return '<option value="' + esc(option.key) + '"' + (option.key === value ? ' selected' : '') + '>' +
        esc(txLabel(group, option.key)) + '</option>';
    }).join('');
  }

  function typePanel() {
    var groups = [
      ['category', '商品类目'],
      ['color', '颜色'],
      ['fabric', '面料'],
      ['style', '风格'],
      ['scene', '场景'],
      ['size', '尺码']
    ];
    var g = state.wb.typeGroup || 'category';
    var items = (state.taxonomy && state.taxonomy[g]) || [];
    return '<div class="type-panel wb-card" id="typePanel">' +
      '<div class="listing-heading"><div><h3>自定义类型管理</h3>' +
        '<p class="muted small">自由添加或删除各种类目、颜色、面料、风格、场景和尺码；只需填写中文名称即可添加。</p></div>' +
        '<button type="button" class="wb-tool" data-action="type-open">收起</button></div>' +
      '<div class="order-tabs" style="margin:12px 0">' +
        groups.map(function (gr) {
          return '<button type="button" class="chip' + (gr[0] === g ? ' on' : '') + '" data-action="type-group" data-group="' + gr[0] + '">' + gr[1] + '</button>';
        }).join('') +
      '</div>' +
      '<div class="type-chips-wrap">' + items.map(function (it) {
        return '<span class="type-pill"><b>' + esc((it.labels && (it.labels.zh || it.labels.en)) || it.key) + '</b>' +
          '<small>' + esc(it.key) + '</small>' +
          '<button type="button" title="删除此类型" data-action="type-delete" data-group="' + esc(g) + '" data-key="' + esc(it.key) + '">×</button></span>';
      }).join('') + '</div>' +
      '<div class="form-grid" style="margin-top:16px">' +
        '<label><span>名称（中文，必填）</span><input id="typeZh" placeholder="例如：牛仔外套 / 羊绒 / 雾霾蓝"></label>' +
        '<label><span>英文名称（选填）</span><input id="typeEn" placeholder="例如：Denim Jacket（留空自动补全）"></label>' +
        '<label><span>西语名称（选填）</span><input id="typeEs" placeholder="选填"></label>' +
        '<label><span>法语名称（选填）</span><input id="typeFr" placeholder="选填"></label>' +
        '<label><span>英文标识 Key（选填）</span><input id="typeKey" placeholder="例如：denim_jacket（留空自动生成）"></label>' +
        '<label><span>别名（选填，逗号分隔）</span><input id="typeAliases" placeholder="例如：牛仔, denim"></label>' +
      '</div>' +
      '<div class="df-foot"><button type="button" class="btn btn-accent" data-action="type-add">＋ 添加到当前分组</button>' +
        '<span class="small muted">' + esc(state.wb.typeMsg || '') + '</span></div>' +
      '</div>';
  }

  var adminTabs = {
    overview: '运营概览',
    products: '商品管理', upload: '上架商品', enquiries: '批发询盘', sourcing: '找款咨询',
    orders: '订单管理', users: '用户管理', logs: '操作记录', security: '账号安全'
  };

  function loadAdmin(force) {
    if (state.mode !== 'api' || state.route.name !== 'admin' || !canAdmin()) return Promise.resolve();
    if (isStaff() && ['products', 'upload', 'preview', 'sourcing'].indexOf(state.route.param) < 0) { location.hash = '#/admin/products'; return Promise.resolve(); }
    var tab = state.route.param;
    if (tab !== 'preview' && !Object.prototype.hasOwnProperty.call(adminTabs, tab)) return Promise.resolve();
    var admin = state.admin;
    var id = state.route.id;
    if (admin.tab === tab && admin.previewId === id && !force && !admin.error) return Promise.resolve();
    admin.tab = tab;
    admin.previewId = id;
    if (tab === 'security') { admin.loading = false; admin.error = ''; render(true); return Promise.resolve(); }
    if (tab === 'upload') {
      admin.loading = false;
      admin.error = '';
      render(true);
      return refreshAssets().then(function () {
        if (state.route.name === 'admin' && state.route.param === 'upload') render(true);
      }).catch(function () {});
    }
    admin.loading = true;
    admin.error = '';
    render(true);
    var path = tab === 'upload' ? '/api/assets' :
      (tab === 'preview' ? '/api/admin/products/' + encodeURIComponent(id || '') : '/api/admin/' + tab);
    if (tab === 'orders') {
      var of = admin.orderFilter || {};
      var qs = [];
      if (of.status) qs.push('status=' + encodeURIComponent(of.status));
      if (of.kind) qs.push('kind=' + encodeURIComponent(of.kind));
      if (of.q) qs.push('q=' + encodeURIComponent(of.q));
      if (qs.length) path += '?' + qs.join('&');
    }
    if (tab === 'users') {
      var uf = admin.userFilter || {};
      var uqs = [];
      if (uf.status) uqs.push('status=' + encodeURIComponent(uf.status));
      if (uf.q) uqs.push('q=' + encodeURIComponent(uf.q));
      if (uqs.length) path += '?' + uqs.join('&');
    }
    var request = tab === 'upload' ? refreshAssets() : api('GET', path).then(function (r) {
      if (r.status >= 400) throw new Error(r.status === 401 || r.status === 403 ? '需要后台访问权限' : '读取失败');
      if (admin.tab === tab && admin.previewId === id) {
        admin.records[tab] = tab === 'preview' ? r.data.product : (r.data[tab] || []);
        if (tab === 'orders' && r.data.summary) admin.summary = r.data.summary;
        if (tab === 'users' && r.data.summary) admin.userSummary = r.data.summary;
      }
    });
    return request.catch(function (err) {
      if (admin.tab === tab && admin.previewId === id) admin.error = err.message;
    })
      .then(function () {
        if (admin.tab !== tab || admin.previewId !== id) return;
        admin.loading = false;
        if (state.route.name === 'admin' && state.route.param === tab) render(true);
      });
  }

  function adminEdit(id) {
    var product = (state.admin.records.products || []).find(function (p) { return p.id === id; });
    if (!product) return;
    var mappedColors = (product.colors || []).map(function (c) {
      var imgs = [];
      var im = c.images || {};
      if (im.main) imgs.push({ url: im.main });
      (im.details || []).forEach(function (d) { imgs.push({ url: d }); });
      var szMap = {};
      (c.sizes || []).forEach(function (s) { szMap[s.code] = s.stock; });
      return { code: c.code, images: imgs, mainIndex: 0, sizes: szMap };
    });
    state.wb.creator = {
      open: true,
      editingId: product.id,
      zone: product.zone || 'regular',
      gender: product.gender || 'unisex',
      id: product.id,
      category: product.category || '',
      style: product.style || 'minimal',
      scene: product.scene || 'daily',
      fabric: product.fabric || '',
      price: product.price || '',
      visibility: product.visibility || 'public',
      featured: !!product.featured,
      priceVisibility: product.priceVisibility || 'hidden',
      packRule: product.packRule || 'free',
      minPerVariant: product.minPerVariant || 5,
      priceTiersText: (product.priceTiers || []).map(function (x) { return x.minQty + ':' + x.price; }).join('\n'),
      measurements: typeof product.measurements === 'string' ? product.measurements : '',
      materialNote: product.materialNote || '',
      manufacturer: product.manufacturer || '',
      leadTime: product.leadTime || '',
      defectNote: product.defectNote || '',
      grade: product.grade || 'A',
      reason: product.reason || 'sample',
      title: Object.assign({ zh: '', en: '', es: '', fr: '' }, product.title || {}),
      description: Object.assign({ zh: '', en: '', es: '', fr: '' }, (product.listing && product.listing.description) || {}),
      cover: product.coverImage ? { url: product.coverImage, previewUrl: mediaUrl(product.coverImage) } : null,
      editingStatus: product.status || '',
      baseUpdatedAt: product.updatedAt || '',
      colors: mappedColors.length ? mappedColors : [{ code: 'black', images: [], mainIndex: 0, sizes: { M: 10 } }],
      autoAi: false, aiBusy: false, aiNote: '', saving: false
    };
    location.hash = '#/admin/upload';
  }

  function adminAction(method, path, body, control) {
    control.disabled = true;
    return api(method, path, body).then(function (r) {
      if (r.status >= 400) throw new Error(r.data.message || '保存失败');
      return r.data;
    }).catch(function (err) {
      control.disabled = false;
      toast(err.message, 'warn');
      loadAdmin(true);
      return null;
    }).then(function (result) {
      if (result) control.disabled = false;
      return result;
    });
  }

  function adminRecords(tab) {
    var rows = state.admin.records[tab] || [];
    if (tab === 'sourcing') {
      var srNames = { new: '待处理', searching: '寻找中', found: '已找到', notfound: '未找到', closed: '已关闭' };
      if (!rows.length) return '<p class="wb-empty">暂无找款咨询</p>';
      return rows.map(function (x) {
        var thread = (x.messages || []).map(function (m) {
          return '<div class="sr-msg ' + (m.sender === 'customer' ? 'me' : 'them') + '"><b>' + esc(m.sender === 'customer' ? '客户' : (m.sender === 'staff' ? '上货员' : '管理者')) + '</b><p>' + esc(m.text) + '</p><span class="small muted">' + esc(String(m.time || '').slice(0, 16).replace('T', ' ')) + '</span></div>';
        }).join('');
        return '<article class="wb-card sr-admin-item"><div class="sr-head"><b>' + esc(x.id) + '</b><span class="sr-status st-' + esc(x.status) + '">' + esc(srNames[x.status] || x.status) + '</span>' +
          '<span class="small muted">' + esc(x.customer) + ' · ' + esc(String(x.createdAt || '').slice(0, 16).replace('T', ' ')) + '</span></div>' +
          (x.image ? '<p><img class="sr-thumb" src="' + mediaUrl(x.image) + '" alt=""></p>' : '') +
          '<p>' + esc(x.description) + '</p>' +
          '<p class="small muted">' + esc(['品类 ' + (x.category || '-'), '数量 ' + (x.qty || '-'), '目标价 ' + (x.targetPrice || '-'), 'WhatsApp ' + (x.whatsapp || '-')].join(' · ')) + '</p>' +
          (x.foundProductId ? '<p>已关联款式：<b>' + esc(x.foundProductId) + '</b></p>' : '') +
          '<div class="sr-thread">' + thread + '</div>' +
          '<div class="sr-reply"><input id="srAdminReply-' + esc(x.id) + '" placeholder="回复客户…"><button type="button" class="wb-tool primary" data-action="sr-reply" data-id="' + esc(x.id) + '">回复</button></div>' +
          '<div class="wb-toolbar"><input id="srProduct-' + esc(x.id) + '" placeholder="已上架款号，如 RG-CT313A" value="' + esc(x.foundProductId || '') + '">' +
          '<button type="button" class="wb-tool" data-action="sr-status" data-id="' + esc(x.id) + '" data-val="searching">寻找中</button>' +
          '<button type="button" class="wb-tool primary" data-action="sr-status" data-id="' + esc(x.id) + '" data-val="found">已找到（关联款号）</button>' +
          '<button type="button" class="wb-tool" data-action="sr-status" data-id="' + esc(x.id) + '" data-val="notfound">未找到</button>' +
          '<button type="button" class="wb-tool" data-action="sr-status" data-id="' + esc(x.id) + '" data-val="closed">关闭</button></div></article>';
      }).join('');
    }
    if (tab === 'enquiries') {
      var trash = Boolean(state.admin.enquiryTrash);
      var toolbar = '<div class="wb-toolbar"><button class="wb-tool" data-action="enquiry-trash">' +
        (trash ? '返回询盘' : '查看已删除') + '</button>' +
        '<button class="wb-tool" data-action="enquiry-archive" data-restore="' + trash + '">' +
        (trash ? '批量恢复' : '批量删除') + '</button>' +
        (trash ? '<button class="wb-tool danger" data-action="enquiry-purge">批量彻底删除</button>' : '') + '</div>';
      var filtered = rows.filter(function (e) { return Boolean(e.archivedAt) === trash; });
      return toolbar + (filtered.length ? filtered.map(function (e) {
      var c = e.contact || {}, q = e.quote || {};
      var states = {new:'新询盘',contacted:'已联系',quoted:'已报价',negotiating:'客户议价中',accepted:'已转订单',closed:'已关闭'};
      return '<article class="wb-card commerce-record"><div class="market-heading"><h2>' +
        esc(c.company || c.name || e.id) + '</h2><span class="commerce-badge">' + esc(states[e.status] || e.status) +
        '</span></div><div class="wb-toolbar"><label><input type="checkbox" data-admin-enquiry value="' +
        esc(e.id) + '"> 选择</label><button class="wb-tool" data-action="enquiry-archive" data-id="' +
        esc(e.id) + '" data-restore="' + trash + '">' + (trash ? '恢复' : '删除') + '</button>' +
        (trash ? '<button class="wb-tool danger" data-action="enquiry-purge" data-id="' + esc(e.id) + '">彻底删除</button>' : '') + '</div>' +
        (!trash && ['new','contacted','quoted','negotiating'].includes(e.status) ? '<div class="wb-toolbar">' +
          (e.status === 'new' ? '<button class="wb-tool" data-action="enquiry-transition" data-status="contacted" data-id="' +
            esc(e.id) + '">标记已联系</button>' : '') +
          '<button class="wb-tool" data-action="enquiry-transition" data-status="closed" data-id="' +
          esc(e.id) + '">关闭询盘</button></div>' : '') +
        '<p class="muted">' + esc(e.id + ' · ' + e.createdAt) + '</p><p>' +
        esc([c.email,c.whatsapp,c.country,c.destination,c.timeline,c.note].filter(Boolean).join(' · ')) +
        '</p><p class="small"><b>统计：</b>批发 ' + (e.wholesaleQty || 0) + ' 件 · 尾货 ' + (e.tailQty || 0) + ' 件 · 价格条款：EXW 出厂价</p>' +
        '<ul>' + e.items.map(function (i) {
          return '<li>' + esc([(i.zone === 'tail' ? '[尾货]' : '[批发]'), i.styleId, txLabel('color',i.color), i.size, '× ' + i.qty, (i.unitPrice ? '参考 EXW ' + i.unitPrice : '')].filter(Boolean).join(' · ')) + '</li>';
        }).join('') + '</ul>' +
        ((e.messages && e.messages.length) ? '<div class="msg-thread">' + e.messages.map(function (m) {
          return '<div class="msg-bubble ' + (m.sender === 'admin' ? 'from-admin' : 'from-cust') + '"><b>' +
            (m.sender === 'admin' ? '商家回复' : '客户议价/留言') + '：</b>' + esc(m.text) + ' <small class="muted">' + esc(m.time || '') + '</small></div>';
        }).join('') + '</div>' : '') +
        (!trash && e.status !== 'accepted' && e.status !== 'closed' ?
        '<form class="ops-form" data-commerce="reply" style="margin-bottom:8px"><input type="hidden" name="id" value="' + esc(e.id) + '">' +
        '<input name="text" required placeholder="回复客户议价与咨询（可同时修改下方报价单，或直接发送留言）" style="flex:1;min-width:220px">' +
        '<button class="wb-tool">发送回复</button></form>' : '') +
        (!trash && e.status !== 'accepted' && e.status !== 'closed' ?
        '<details open><summary>生成 EXW 逐商品报价单</summary><form class="ops-form" data-commerce="quote"><input type="hidden" name="id" value="' + esc(e.id) + '">' +
        '<div class="quote-items-table">' + e.items.map(function (it) {
          var qItem = (q.items || []).find(function (x) { return x.styleId === it.styleId && x.color === it.color && x.size === it.size; });
          var defPrice = qItem ? (qItem.unitPriceMinor / 100) : (it.unitPrice || '');
          return '<div class="quote-item-row">' +
            '<span>' + (it.zone === 'tail' ? '[尾货]' : '[批发]') + ' <b>' + esc(it.styleId) + '</b> · ' + esc(txLabel('color', it.color)) + ' · ' + esc(it.size) + ' × ' + it.qty + '</span>' +
            '<input type="number" min="0.01" step="0.01" required placeholder="EXW 单价" data-quote-unit data-style="' + esc(it.styleId) + '" data-color="' + esc(it.color) + '" data-size="' + esc(it.size) + '" value="' + esc(defPrice) + '">' +
          '</div>';
        }).join('') + '</div>' +
        '<label>报价币种<select name="currency">' +
        ['CNY','USD','EUR','GBP','HKD'].map(function (v) { return '<option' + (v === (q.currency || 'CNY') ? ' selected' : '') + '>' + v + '</option>'; }).join('') +
        '</select></label><label class="ops-terms">EXW 交期与说明<textarea name="terms" maxlength="3000" required>' +
        esc(q.terms || 'EXW 出厂价（不含运费及税费），确认付款后安排发货。') + '</textarea></label><button class="wb-tool primary">生成 EXW 报价单 · 7 天有效</button></form></details>' : '') +
        ((q.items && q.items.length) ? '<div class="wb-toolbar"><button class="wb-tool primary" data-action="quote-pdf" data-id="' + esc(e.id) + '">下载报价单 PDF（发给客户）</button></div>' : '') + '</article>';
      }).join('') : '<p class="wb-empty">暂无记录</p>');
    }
    var stateNames = {awaiting_confirm:'待确认订单', pending:'待付款', paid:'待发货', shipped:'已发货', completed:'已完成', cancelled:'已取消', expired:'已过期', refunded:'已退款'};
    if (tab === 'orders') {
      var sum = state.admin.summary || {};
      var of = state.admin.orderFilter || {};
      var tabs = [
        ['', '全部 (' + (sum.total || 0) + ')'],
        ['awaiting_confirm', '待确认 (' + (sum.awaiting_confirm || 0) + ')'],
        ['pending', '待付款 (' + (sum.pending || 0) + ')'],
        ['paid', '待发货 (' + (sum.paid || 0) + ')'],
        ['shipped', '已发货 (' + (sum.shipped || 0) + ')'],
        ['completed', '已完成 (' + (sum.completed || 0) + ')'],
        ['closed', '已关闭/退款 (' + (sum.cancelled || 0) + ')']
      ];
      var header = '<div class="ops-overview">' +
        '<div class="wb-card"><span>全部订单</span><strong>' + Number(sum.total || 0) + '</strong></div>' +
        '<div class="wb-card"><span>待确认订单</span><strong>' + Number(sum.awaiting_confirm || 0) + '</strong></div>' +
        '<div class="wb-card"><span>待付款</span><strong>' + Number(sum.pending || 0) + '</strong></div>' +
        '<div class="wb-card"><span>待发货 (已收款)</span><strong>' + Number(sum.paid || 0) + '</strong></div>' +
        '<div class="wb-card"><span>已发货 / 已完成</span><strong>' + Number((sum.shipped || 0) + (sum.completed || 0)) + '</strong></div>' +
      '</div>' +
      '<div class="wb-card order-toolbar">' +
        '<div class="order-tabs">' + tabs.map(function (tb) {
          return '<button type="button" class="chip' + ((of.status || '') === tb[0] ? ' on' : '') + '" data-action="order-filter-status" data-val="' + tb[0] + '">' + esc(tb[1]) + '</button>';
        }).join('') + '</div>' +
        '<div class="wb-toolbar" style="padding:12px 0 0;border:0;margin:0">' +
          '<select id="orderKindFilter" aria-label="订单类型">' +
            [['','全部类型'],['tail','尾货直购'],['wholesale','批发订单']].map(function (k) {
              return '<option value="' + k[0] + '"' + ((of.kind || '') === k[0] ? ' selected' : '') + '>' + k[1] + '</option>';
            }).join('') +
          '</select>' +
          '<input id="orderSearchInput" type="search" placeholder="搜索订单号 / 买家邮箱 / 收货人 / 运单号" value="' + esc(of.q || '') + '">' +
          '<button type="button" class="wb-tool" data-action="order-search">筛选</button>' +
        '</div>' +
      '</div>';

      var listHtml = rows.map(function (o) {
        var a = o.shipping || {};
        var details = o.itemDetails || [];
        var itemsHtml = details.length
          ? '<div class="order-items-grid">' + details.map(function (it) {
              return '<div class="order-item-row">' +
                (it.image ? '<img src="' + mediaUrl(it.image) + '" alt="">' : '<span class="draft-placeholder"></span>') +
                '<div><b>' + esc(it.id) + '</b> · ' + esc(field(it.title, it.id)) +
                '<small class="muted"> · ' + [it.color ? txLabel('color', it.color) : '', it.size, '× ' + (it.qty || 1)].filter(Boolean).join(' · ') + '</small></div>' +
              '</div>';
            }).join('') + '</div>'
          : '<p class="muted">' + esc((o.items || []).join(' / ')) + '</p>';

        return '<article class="wb-card commerce-record order-card">' +
          '<div class="market-heading">' +
            '<div><strong>' + esc(o.id) + '</strong>' +
              '<span class="commerce-badge">' + esc(o.kind === 'mixed' ? '批发+尾货 (EXW)' : (o.kind === 'wholesale' ? '批发 (EXW)' : '尾货直购')) + '</span>' +
              '<span class="commerce-badge state-' + esc(o.status) + '">' + esc(stateNames[o.status] || o.status) + '</span>' +
            '</div>' +
            '<strong class="order-amount">' + esc(o.amountMinor == null ? moneyCny(o.amount) : currencyAmount(o.currency, o.amountMinor)) + '</strong>' +
          '</div>' +
          '<p class="muted small">' + esc(o.createdAt || '') + ' · ' + esc(o.provider ? payLabel(o.provider) : '其他方式') +
            (o.paymentReference ? ' · 凭证: ' + esc(o.paymentReference) : '') + '</p>' +
          itemsHtml +
          '<p class="small"><b>收货信息：</b>' + esc([o.customer, a.name, a.phone, a.line1, a.line2, a.city, a.region, a.postalCode, a.country].filter(Boolean).join(' · ') || '—') + '</p>' +
          (o.carrier || o.tracking ? '<p class="small"><b>物流信息：</b>' + esc((o.carrier || '') + ' · ' + (o.tracking || '')) + '</p>' : '') +
          '<form class="ops-form order-note-form" data-commerce="note"><input type="hidden" name="id" value="' + esc(o.id) + '">' +
            '<input name="note" placeholder="管理员内部备注（仅后台可见）" value="' + esc(o.adminNote || '') + '">' +
            '<button class="wb-tool">保存备注</button></form>' +

          (o.status === 'awaiting_confirm' ? '<div class="order-actions-bar">' +
            '<button type="button" class="wb-tool primary" data-action="order-confirm" data-id="' + esc(o.id) + '">✓ 确认订单</button>' +
            '<button type="button" class="wb-tool" data-action="order-cancel" data-id="' + esc(o.id) + '">取消订单</button>' +
          '</div>' : '') +
          (o.status === 'pending' ? '<div class="order-actions-bar">' +
            (o.gatewayId && ['stripe','paypal'].indexOf(o.provider) !== -1 ?
              '<form class="ops-form" data-commerce="check"><input type="hidden" name="id" value="' + esc(o.id) + '"><button class="wb-tool">核对平台付款</button></form>' : '') +
            '<button type="button" class="wb-tool" data-action="order-cancel" data-id="' + esc(o.id) + '">取消订单并释放库存</button>' +
          '</div>' : '') +

          (o.provider === 'bank' && o.status === 'pending' ?
            '<form class="ops-form" data-commerce="bank"><input type="hidden" name="id" value="' + esc(o.id) +
            '"><label>银行回单编号<input name="reference" required></label><label>实收金额<input name="amount" type="number" min="0.01" step="0.01" required></label><label>实收币种<input name="currency" maxlength="3" required value="' + esc(o.currency || 'CNY') + '"></label><button class="wb-tool">按电汇核销</button></form>' : '') +

          (o.status === 'paid' || o.status === 'shipped' ?
            '<div class="order-actions-bar">' +
              '<form class="ops-form" data-commerce="ship"><input type="hidden" name="id" value="' + esc(o.id) +
                '"><label>承运商<input name="carrier" required value="' + esc(o.carrier || '') + '"></label>' +
                '<label>运单号<input name="tracking" required value="' + esc(o.tracking || '') + '"></label>' +
                '<button class="wb-tool primary">' + (o.status === 'shipped' ? '更新物流' : '登记发货') + '</button></form>' +
              (o.status === 'shipped' ? '<button type="button" class="wb-tool" data-action="order-complete" data-id="' + esc(o.id) + '">标记已完成</button>' : '') +
              '<button type="button" class="wb-tool" data-action="order-refund" data-id="' + esc(o.id) + '">退款并恢复库存</button>' +
            '</div>' : '') +
        '</article>';
      }).join('') || '<p class="wb-empty">暂无符合条件的订单</p>';

      return header + listHtml;
    }
    if (!rows.length) return '<p class="wb-empty">暂无记录</p>';
    return '<section class="wb-card">' + rows.map(function (item) {
      return '<div class="manage-row"><time>' + esc(item.time) + '</time><b>' + esc(logText(item.kind)) +
        '</b><span>' + esc(item.detail || '') + '</span></div>';
    }).join('') + '</section>';
  }

  var customerCopy = {
    "zh": {
      "customer": "顾客登录",
      "caption": "登录后查看商品、提交询盘和跟进订单。",
      "email": "邮箱",
      "password": "密码",
      "login": "登录",
      "register": "注册顾客账号",
      "account": "顾客账户",
      "logout": "退出登录",
      "service": "请通过店铺服务打开此页面。"
    },
    "en": {
      "customer": "Customer sign in",
      "caption": "Sign in to browse clothing, send enquiries and track orders.",
      "email": "Email",
      "password": "Password",
      "login": "Sign in",
      "register": "Create an account",
      "account": "My account",
      "logout": "Sign out",
      "service": "Open this page through the shop server."
    },
    "es": {
      "customer": "Acceso de clientes",
      "caption": "Inicia sesión para ver productos, enviar consultas y seguir pedidos.",
      "email": "Correo electrónico",
      "password": "Contraseña",
      "login": "Iniciar sesión",
      "register": "Crear una cuenta",
      "account": "Mi cuenta",
      "logout": "Cerrar sesión",
      "service": "Abre esta página desde el servidor de la tienda."
    },
    "fr": {
      "customer": "Connexion client",
      "caption": "Connectez-vous pour consulter les articles, envoyer des demandes et suivre vos commandes.",
      "email": "Adresse e-mail",
      "password": "Mot de passe",
      "login": "Se connecter",
      "register": "Créer un compte",
      "account": "Mon compte",
      "logout": "Se déconnecter",
      "service": "Ouvrez cette page via le serveur de la boutique."
    }
  };

  function authView(role) {
    var admin = role === 'admin';
    var setup = admin && state.auth.setup;
    var register = !admin && state.registerMode;
    var copy = customerCopy[state.lang] || customerCopy.zh;
    var staffMode = admin && state.staffMode;
    var title = admin ? (setup ? '设置管理员密码' : staffMode ? '上货员登录' : '管理员登录') : (register ? copy.register : copy.customer);
    var message = state.mode !== 'api' ? copy.service :
      (admin && !state.auth.adminConfigured && !setup ? '请先在运行店铺服务的电脑上设置管理员密码。' : '');
    var caption = admin ? (setup ? '首次使用。管理员账号为 admin。' : '使用管理员账号访问商品、询盘和订单。') :
      copy.caption;
    return '<section class="auth-page wrap"><div class="auth-visual" aria-hidden="true"></div>' +
      '<div class="auth-panel"><h1>' + title + '</h1><p class="muted">' + caption + '</p>' +
      (message ? '<p role="status">' + esc(message) + '</p>' : '<form id="authForm" data-role="' + role +
        '" data-auth-action="' + (setup ? 'setup' : register ? 'register' : 'login') + '">' +
        (staffMode ? '<label>上货员账号<input name="email" required autocomplete="username" placeholder="如 merch01"></label>' :
          admin ? '<label>账号<input name="email" value="admin" readonly autocomplete="username"></label>' :
          '<label>' + copy.email + '<input name="email" type="email" maxlength="254" required autocomplete="username"></label>') +
        '<label>' + (admin ? '密码' : copy.password) + '<input name="password" type="password" maxlength="128" required' +
        (setup || register ? ' minlength="10"' : '') + ' autocomplete="' +
        (setup || register ? 'new-password' : 'current-password') + '"></label>' +
        (setup || register ? '<label>' + (admin || state.lang === 'zh' ? '确认密码' : 'Confirm password') +
          '<input name="confirmPassword" type="password" minlength="10" maxlength="128" required autocomplete="new-password"></label>' : '') +
        '<p class="form-error" role="alert"></p><div class="auth-actions"><button class="btn btn-accent">' +
        (setup ? '设置并登录' : (admin ? '登录' : register ? copy.register : copy.login)) + '</button>' +
        (!admin ? '<button type="button" class="btn btn-ghost" data-action="auth-mode">' +
          (register ? copy.login : copy.register) + '</button>' : '') +
        (admin && !setup ? '<button type="button" class="btn btn-ghost" data-action="staff-mode">' + (staffMode ? '管理员登录' : '上货员登录') + '</button>' : '') +
        '</div></form>') +
      (!admin && !register ? '<p class="muted small" style="margin-top:12px">' +
        (state.lang === 'zh' ? '忘记密码？通过 WhatsApp 或邮箱联系我们即可重置。' : 'Forgot your password? Contact us on WhatsApp or by email to reset it.') + '</p>' : '') +
      (admin ? '<a class="link-btn" href="/">返回店铺</a>' : '') + '</div></section>';
  }

  function passwordForm(role) {
    if (role === 'admin') {
      return '<section class="auth-panel password-panel"><h2>管理员密码</h2>' +
        '<p>管理员密码保存在服务器密钥中，不在后台页面修改。轮换方式：通过安全入口设置新密码后重新部署密钥即生效，旧密码立即失效。</p>' +
        '<p class="muted small">监控使用独立运维令牌，换密码不会中断监控。输错 5 次会锁定当前网络 15 分钟，可换手机流量绕过。</p></section>';
    }
    return '<form class="auth-panel password-panel" id="passwordForm" data-role="' + role + '">' +
      '<h2>修改密码</h2><label>当前密码<input type="password" name="currentPassword" required autocomplete="current-password"></label>' +
      '<label>新密码<input type="password" name="password" minlength="10" maxlength="128" required autocomplete="new-password"></label>' +
      '<label>确认新密码<input type="password" name="confirmPassword" minlength="10" maxlength="128" required autocomplete="new-password"></label>' +
      '<p class="form-error" role="alert"></p><button class="btn btn-accent">更新密码</button></form>';
  }

  function submitAuth(form) {
    var role = form.dataset.role;
    var action = form.id === 'passwordForm' ? 'password' : form.dataset.authAction;
    var fields = new FormData(form);
    var password = fields.get('password');
    var error = form.querySelector('.form-error');
    if ((action === 'setup' || action === 'register' || action === 'password') && password !== fields.get('confirmPassword')) {
      error.textContent = '两次输入的密码不一致';
      return;
    }
    if (action === 'register' && password.length < 10) {
      error.textContent = '注册密码至少需要 10 个字符';
      return;
    }
    var buttons = Array.from(form.querySelectorAll('button'));
    buttons.forEach(function (button) { button.disabled = true; });
    error.textContent = '';
    var staffLogin = role === 'admin' && state.staffMode && action === 'login';
    api('POST', staffLogin ? '/api/staff/auth/login' : authPath(role, action), staffLogin
      ? { username: fields.get('email'), password: password }
      : { role: role, email: fields.get('email'), password: password, currentPassword: fields.get('currentPassword') }).then(function (r) {
      if (r.status >= 400) throw new Error(r.data.message || '登录失败');
      if (action === 'password') {
        cleanSession(role);
        toast('密码已修改，请重新登录', 'ok');
      }
      return refreshSession();
    }).then(loadAll).then(function () {
      if (role === 'customer') { state.registerMode = false; loadLocal(); }
      render();
      loadAdmin(true);
      if (new URLSearchParams(location.search).has('payment')) handlePaymentReturn(); else loadAccount(true);
    }).catch(function (err) { error.textContent = err.message; })
      .finally(function () { buttons.forEach(function (button) { button.disabled = false; }); });
  }

  function cleanSession(role) {
    state.auth[role] = null;
    if (role === 'admin') {
      state.admin = { tab: '', loading: false, error: '', records: {}, summary: {}, userSummary: {}, userFilter: { status: '', q: '' }, orderFilter: { status: '', kind: '', q: '' }, userResetEmail: '' };
      state.wb.archived = [];
      state.wb.typeOpen = false;
    } else {
      state.enquiry = [];
      state.editingEnquiry = '';
      state.pdQty = {};
      state.account = { activity: null, loading: false, error: '' };
    }

  }

  function logout(role) {
    var staffOut = role === 'admin' && isStaff();
    api('POST', staffOut ? '/api/staff/auth/logout' : authPath(role, 'logout'), { role: role }).then(function (r) {
      if (r.status !== 200) throw new Error(r.data.message || '退出失败');
      cleanSession(role);
      return refreshSession();
    }).then(function () { render(); })
      .catch(function (err) { toast(err.message, 'warn'); });
  }

  function loadAccount(force) {
    if ((state.route.name !== 'account' && state.route.name !== 'orders') || !state.auth.customer || state.account.loading) return;
    var account = state.account;
    if (account.activity && !force) return;
    account.loading = true;
    api('GET', '/api/customer/activity').then(function (r) {
      if (r.status >= 400) throw new Error(r.data.message || '读取失败');
      account.activity = r.data;
      account.error = '';
    }).catch(function (err) { account.error = err.message; }).then(function () {
      account.loading = false;
      if (state.account === account && (state.route.name === 'account' || state.route.name === 'orders')) render(true);
    });
  }

  function srStatusLabel(st) {
    var zh = state.lang === 'zh';
    return { new: zh ? '待处理' : 'New', searching: zh ? '寻找中' : 'Searching', found: zh ? '已找到' : 'Found', notfound: zh ? '未找到' : 'Not found', closed: zh ? '已关闭' : 'Closed' }[st] || st;
  }
  function loadStyleRequests() {
    return api('GET', '/api/style-requests').then(function (r) {
      if (r.status !== 200) return;
      state.styleRequests = { list: r.data.requests || [], loaded: true };
      if (state.route.name === 'find-style') render(true);
    }).catch(function () {});
  }
  function viewFindStyle() {
    var zh = state.lang === 'zh';
    var L = zh ? { title: '咨询找款', sub: '网站上没有的款？把照片或描述发给我们，管理者/上货员会帮你找款并回复报价。', desc: '款式描述（必填）：品类、版型、面料、颜色、细节…', img: '款式图片（可选，JPG/PNG/WebP，3MB 内）', cat: '品类（可选）', qty: '预计数量（件）', price: '目标价（可选）', wa: 'WhatsApp 号（可选，方便我们联系你）', submit: '提交找款咨询', mine: '我的找款咨询', empty: '还没有找款咨询。', replyPh: '补充留言…', send: '发送', found: '已找到对应款式', view: '查看款式', ok: '已提交，我们会尽快找款并回复。' }
      : { title: 'Request a style', sub: 'Can’t find it on the site? Send a photo or description — our team will source it and reply with a quote.', desc: 'Describe the style (required): category, fit, fabric, colours, details…', img: 'Style photo (optional, JPG/PNG/WebP, under 3MB)', cat: 'Category (optional)', qty: 'Estimated quantity (pcs)', price: 'Target price (optional)', wa: 'WhatsApp number (optional)', submit: 'Submit request', mine: 'My style requests', empty: 'No style requests yet.', replyPh: 'Add a message…', send: 'Send', found: 'Matching style found', view: 'View style', ok: 'Submitted — we will source it and reply soon.' };
    var sr = state.styleRequests || { list: [], loaded: false };
    if (!sr.loaded) loadStyleRequests();
    var cats = [];
    (state.products || []).forEach(function (x) { if (x.category && cats.indexOf(x.category) < 0) cats.push(x.category); });
    var form = '<section class="wb-card"><h2>' + esc(L.title) + '</h2><p class="muted">' + esc(L.sub) + '</p>' +
      '<div class="sr-form"><label>' + esc(L.desc) + '<textarea id="srDesc" rows="4" maxlength="2000"></textarea></label>' +
      '<label>' + esc(L.img) + '<input type="file" id="srImageFile" accept="image/jpeg,image/png,image/webp"></label>' +
      (state.srImage ? '<p><img class="sr-preview" src="' + state.srImage + '" alt=""></p>' : '') +
      '<div class="sr-grid"><label>' + esc(L.cat) + '<input id="srCategory" list="srCats"><datalist id="srCats">' + cats.map(function (c) { return '<option value="' + esc(c) + '">'; }).join('') + '</datalist></label>' +
      '<label>' + esc(L.qty) + '<input id="srQty" type="number" min="0"></label>' +
      '<label>' + esc(L.price) + '<input id="srTargetPrice" type="text"></label>' +
      '<label>' + esc(L.wa) + '<input id="srWhatsapp" type="tel"></label></div>' +
      '<p><button type="button" class="btn btn-accent" data-action="sr-submit">' + esc(L.submit) + '</button></p></div></section>';
    var mine = '<section class="wb-card"><h2>' + esc(L.mine) + '</h2>' + (sr.list.length ? sr.list.map(function (x) {
      var thread = (x.messages || []).map(function (m) {
        return '<div class="sr-msg ' + (m.sender === 'customer' ? 'me' : 'them') + '"><b>' + esc(m.sender === 'customer' ? (zh ? '我' : 'Me') : 'OFFCUT') + '</b><p>' + esc(m.text) + '</p><span class="small muted">' + esc(String(m.time || '').slice(0, 16).replace('T', ' ')) + '</span></div>';
      }).join('');
      return '<article class="sr-item"><div class="sr-head"><b>' + esc(x.id) + '</b><span class="sr-status st-' + esc(x.status) + '">' + esc(srStatusLabel(x.status)) + '</span></div>' +
        (x.image ? '<p><img class="sr-thumb" src="' + mediaUrl(x.image) + '" alt=""></p>' : '') +
        '<p>' + esc(x.description) + '</p>' +
        '<p class="small muted">' + esc([x.category, x.qty ? (x.qty + ' pcs') : '', x.targetPrice].filter(Boolean).join(' · ')) + '</p>' +
        (x.status === 'found' && x.foundProductId ? '<p class="sr-found">' + esc(L.found) + '：<a href="#/product/' + esc(x.foundProductId) + '">' + esc(x.foundProductId) + ' · ' + esc(L.view) + '</a></p>' : '') +
        '<div class="sr-thread">' + thread + '</div>' +
        (x.status !== 'closed' ? '<div class="sr-reply"><input id="srReply-' + esc(x.id) + '" placeholder="' + esc(L.replyPh) + '"><button type="button" class="wb-tool" data-action="sr-customer-reply" data-id="' + esc(x.id) + '">' + esc(L.send) + '</button></div>' : '') +
        '</article>';
    }).join('') : '<p class="muted">' + esc(L.empty) + '</p>') + '</section>';
    return '<div class="wrap">' + form + mine + '</div>';
  }

  function viewNotifications() {
    var L = state.lang === 'zh' ? { title: '通知', empty: '暂无通知。报价、订单确认、发货等动态会出现在这里，同时也会通过邮件和 WhatsApp 提醒你。', view: '查看我的订单', wa: 'WhatsApp 联系商家' }
      : state.lang === 'es' ? { title: 'Avisos', empty: 'Sin avisos todavía. Presupuestos, confirmaciones y envíos aparecerán aquí y también por correo y WhatsApp.', view: 'Ver mis pedidos', wa: 'WhatsApp' }
      : state.lang === 'fr' ? { title: 'Notifications', empty: 'Aucune notification. Devis, confirmations et expéditions apparaîtront ici et aussi par e-mail et WhatsApp.', view: 'Voir mes commandes', wa: 'WhatsApp' }
      : { title: 'Notifications', empty: 'No notifications yet. Quotes, order confirmations and shipments will appear here, and also reach you by email and WhatsApp.', view: 'View my orders', wa: 'Chat on WhatsApp' };
    var ns = state.notifications || { list: [], unread: 0, loaded: false };
    if (!ns.loaded) {
      api('GET', '/api/notifications').then(function (r) {
        if (r.status !== 200) return;
        state.notifications = { list: r.data.notifications || [], unread: r.data.unread || 0, loaded: true };
        if (state.route.name === 'notifications') render(true);
      }).catch(function () {});
      return '<div class="wrap"><section class="wb-card"><h2>' + esc(L.title) + '</h2><p class="muted">…</p></section></div>';
    }
    if (ns.unread > 0) {
      state.notifications.unread = 0;
      state.notifications.list.forEach(function (n) { n.read = true; });
      api('POST', '/api/notifications/read', { all: true }).then(function () { syncHeader(); }).catch(function () {});
    }
    var items = ns.list.map(function (n) {
      return '<div class="notif-item' + (n.read ? '' : ' unread') + '"><div class="notif-main"><b>' + esc(n.title) + '</b><p>' + esc(n.body) + '</p>' +
        '<p class="small muted">' + esc(String(n.at || '').slice(0, 16).replace('T', ' ')) + '</p></div>' +
        '<a class="btn btn-ghost" href="#/account">' + esc(L.view) + '</a></div>';
    }).join('');
    return '<div class="wrap"><section class="wb-card"><h2>' + esc(L.title) + '</h2>' +
      (items || '<p class="muted">' + esc(L.empty) + '</p>') +
      '<p style="margin-top:16px"><a class="btn btn-accent" target="_blank" rel="noopener" href="https://wa.me/' + waDigits() + '">' + esc(L.wa) + '</a></p></section></div>';
  }

  function viewAccount() {
    var activity = state.account.activity || {};
    var isZh = state.lang === 'zh';
    var orderStates = isZh
      ? { awaiting_confirm: '待商家确认', pending: '待付款', paid: '已付款', shipped: '已发货', completed: '已完成', cancelled: '已取消', expired: '已过期', refunded: '已退款' }
      : { awaiting_confirm: 'Awaiting merchant confirmation', pending: 'Awaiting payment', paid: 'Paid', shipped: 'Shipped', completed: 'Completed', cancelled: 'Cancelled', expired: 'Expired', refunded: 'Refunded' };
    var inquiryStates = isZh
      ? { new: '已提交', contacted: '沟通中', quoted: '已报价', negotiating: '议价中', accepted: '已转订单', closed: '已关闭' }
      : { new: 'Received', contacted: 'In review', quoted: 'Quote ready', negotiating: 'Negotiating', accepted: 'Ordered', closed: 'Closed' };

    var quotes = (activity.enquiries || []).map(function (item) {
      var q = item.quote;
      var linked = (activity.orders || []).some(function (order) { return order.enquiryId === item.id && ['expired', 'cancelled', 'refunded'].indexOf(order.status) < 0; });
      var qRows = (q && q.items || []).map(function (qi) {
        return '<div class="small">' + (qi.zone === 'tail' ? '[尾货]' : '[批发]') + ' ' + esc(qi.styleId) + ' (' + esc(txLabel('color', qi.color)) + '/' + esc(qi.size) + ') × ' + qi.qty +
          ' · EXW ' + esc(currencyAmount(q.currency, qi.unitPriceMinor)) + ' = <b>' + esc(currencyAmount(q.currency, qi.lineTotalMinor)) + '</b></div>';
      }).join('');
      var msgs = (item.messages || []).map(function (m) {
        return '<div class="msg-bubble ' + (m.sender === 'admin' ? 'from-admin' : 'from-cust') + '">' +
          '<b>' + (m.sender === 'admin' ? (isZh ? '商家回复' : 'Merchant') : (isZh ? '我的留言' : 'You')) + '：</b>' +
          esc(m.text) + ' <small class="muted">' + esc(m.time || '') + '</small></div>';
      }).join('');
      var canAct = q && ['quoted', 'negotiating', 'accepted'].indexOf(item.status) >= 0 && !linked && Date.parse(q.expiresAt) >= Date.now();

      return '<article class="commerce-record"><strong>' + esc(item.id) + '</strong><span class="commerce-badge">' +
        esc(inquiryStates[item.status] || item.status) + '</span>' +
        (q ? '<div style="margin:8px 0">' + qRows + '<p style="margin-top:6px"><b>EXW 总计: ' +
          esc(currencyAmount(q.currency, q.amountMinor)) + '</b> · ' + esc(new Date(q.expiresAt).toLocaleDateString(state.lang)) +
          '</p><p class="pd-description">' + esc(q.terms) + '</p><div class="market-actions"><button class="wb-tool primary" data-action="quote-pdf" data-id="' + esc(item.id) + '">' + esc(isZh ? '下载报价单 PDF' : 'Download quotation PDF') + '</button></div></div>' : '') +
        (msgs ? '<div class="msg-thread">' + msgs + '</div>' : '') +
        (!linked && ['new', 'contacted', 'quoted', 'negotiating'].indexOf(item.status) >= 0 ?
          '<div class="market-actions" style="margin-bottom:8px"><button class="wb-tool" data-action="enq-edit" data-id="' +
          esc(item.id) + '">' + esc(isZh ? '修改数量 / 款式' : 'Edit quantities / styles') + '</button></div>' : '') +
        (canAct ?
          '<form class="ops-form" data-cust-msg="' + esc(item.id) + '" style="margin-bottom:10px">' +
            '<input name="text" required placeholder="' + esc(isZh ? '对某款价格有疑问？可填写期望价格或降价诉求发送给商家…' : 'Question about a price? Ask the merchant...') + '" style="flex:1;min-width:220px">' +
            '<button class="wb-tool">' + esc(isZh ? '议价 / 留言' : 'Negotiate Price') + '</button>' +
          '</form>' +
          '<div class="market-actions">' +
            (item.paymentMethods || []).map(function (method) {
              return '<button class="btn btn-accent btn-sm" data-action="accept-quote" data-id="' + esc(item.id) +
                '" data-provider="' + method + '">' + esc((isZh ? '选择此报价单下单 (' : 'Order via ') + payLabel(method) + (isZh ? ')' : '')) + '</button>';
            }).join('') +
          '</div>' : '') +
      '</article>';
    }).join('');

    var orders = (activity.orders || []).map(function (item) {
      var online = item.provider === 'stripe' || item.provider === 'paypal';
      return '<article class="commerce-record"><strong>' + esc(item.id) + '</strong><span class="commerce-badge state-' + esc(item.status) + '">' +
        esc(orderStates[item.status] || item.status) + '</span><p>EXW ' + esc(item.amountMinor != null ?
        currencyAmount(item.currency, item.amountMinor) : moneyCny(item.amount)) + ' · ' +
        esc(payLabel(item.provider)) + '</p>' +
        (item.status === 'awaiting_confirm' ? '<p class="muted small">' + esc(isZh ? '订单已提交，等待商家确认后即可付款。' : 'Order submitted. Waiting for merchant confirmation.') + '</p>' : '') +
        (item.tracking ? '<p>' + esc(item.carrier + ' · ' + item.tracking) + '</p>' : '') +
        (item.status === 'awaiting_confirm' ? '<div class="market-actions"><button class="wb-tool" data-action="cancel-order" data-id="' + esc(item.id) + '">' + esc(isZh ? '取消订单' : 'Cancel order') + '</button></div>' : '') +
        (item.status === 'pending' && online ? '<div class="market-actions"><button class="wb-tool" data-action="resume-order" data-id="' +
          esc(item.id) + '">' + esc(isZh ? '继续付款' : 'Continue payment') + '</button>' + (item.provider === 'paypal' && item.gatewayId ?
          '<button class="wb-tool" data-action="capture-order" data-id="' + esc(item.id) + '">Check PayPal</button>' : '') + '<button class="wb-tool" data-action="cancel-order" data-id="' + esc(item.id) + '">' + esc(isZh ? '取消订单' : 'Cancel') + '</button></div>'
          : '') +
        (item.provider === 'bank' && item.status === 'pending' ?
          '<div class="pd-description"><p><b>' + esc(isZh ? '汇款信息' : 'Remittance details') + '</b></p>' +
          '<p>' + esc(activity.bankInstructions || (isZh ? '请联系商家获取收款账户信息' : 'Contact the merchant for bank details')) + '</p>' +
          '<p>' + esc(isZh ? '应付金额' : 'Amount due') + '：<b>' + esc(currencyAmount(item.currency, item.amountMinor || 0)) +
          '</b> · ' + esc(isZh ? '附言' : 'Reference') + '：<b>' + esc(item.id) + '</b></p>' +
          '<p class="small muted">' + esc(isZh
            ? '到账后商家会在后台核销并发货；库存为你保留 72 小时，如不再需要可直接取消。'
            : 'The merchant confirms receipt before dispatch. Stock is held for 72 hours; you can cancel any time.') + '</p>' +
          '<div class="market-actions"><button class="wb-tool" data-action="cancel-order" data-id="' + esc(item.id) + '">' +
          esc(isZh ? '取消订单' : 'Cancel order') + '</button></div></div>'
          : '') + '</article>';
    }).join('');

    return '<section class="wrap account-page"><div class="account-heading"><div><h1>' + esc(isZh ? '报价单与订单中心' : 'Quotes & Orders') + '</h1><p>' +
      esc((state.auth.customerName ? state.auth.customerName + ' · ' : '') + state.auth.customer) + '</p></div><button type="button" class="btn btn-ghost" data-action="logout" data-role="customer">' +
      esc(customerCopy[state.lang].logout) + '</button></div>' +
      (state.account.error ? '<p role="alert">' + esc(state.account.error) + '</p>' : '') +
      '<section class="wb-card find-style-card"><h2>' + esc(isZh ? '咨询找款' : 'Style requests') + '</h2><p class="muted">' +
        esc(isZh ? '网站上没有的款，把照片或描述发给我们，我们帮你找并报价。' : 'Send a photo or description of a style we don’t list yet — we will source it and quote.') +
        '</p><p><a class="btn btn-accent" href="#/find-style">' + esc(isZh ? '去咨询找款' : 'Request a style') + '</a></p></section>' +
      '<div class="account-grid"><div><section class="wb-card"><h2>' + esc(isZh ? '我的询盘与报价单' : 'Quotes & enquiries') + '</h2>' +
      (quotes || '<p class="muted">' + esc(isZh ? '暂无询盘或报价单。' : 'No enquiries yet.') + '</p>') + '</section><section class="wb-card"><h2>' + esc(isZh ? '我的订单' : 'Orders') + '</h2>' +
      (orders || '<p class="muted">' + esc(isZh ? '暂无订单。' : 'No orders yet.') + '</p>') + '</section></div>' + passwordForm('customer') + '</div></section>';
  }


  function userManagement() {
    var users = state.admin.records.users || [];
    var sum = state.admin.userSummary || {};
    var uf = state.admin.userFilter || {};
    var resetTarget = state.admin.userResetEmail || '';
    var header = '<div class="ops-overview">' +
      '<div class="wb-card"><span>注册用户总数</span><strong>' + Number(sum.total || 0) + '</strong></div>' +
      '<div class="wb-card"><span>正常账号</span><strong>' + Number(sum.active || 0) + '</strong></div>' +
      '<div class="wb-card"><span>已禁用账号</span><strong>' + Number(sum.disabled || 0) + '</strong></div>' +
    '</div>';

    if (!state.admin.staffList && !state.admin.staffLoading) {
      state.admin.staffLoading = true;
      api('GET', '/api/admin/staff').then(function (r) {
        state.admin.staffLoading = false;
        state.admin.staffList = (r.data && r.data.staff) || [];
        render(true);
      }).catch(function () { state.admin.staffLoading = false; state.admin.staffList = []; });
    }
    var staffCard = '<details class="wb-card" style="margin-bottom:14px" open>' +
      '<summary><b>上货员账号（只能上下架商品，不能删除/改设置）</b></summary>' +
      '<form id="createStaffForm" class="form-grid" style="margin-top:12px">' +
        '<label><span>用户名（3-32 位字母/数字）</span><input name="username" maxlength="32" required placeholder="merch01"></label>' +
        '<label><span>初始密码（至少 8 位）</span><input name="password" type="password" minlength="8" maxlength="128" required autocomplete="new-password"></label>' +
        '<div class="listing-actions" style="align-items:end"><button class="wb-tool primary">创建上货员</button><p class="form-error" role="alert"></p></div>' +
      '</form>' +
      ((state.admin.staffList || []).map(function (s) {
        return '<div class="manage-row"><div><b>' + esc(s.username) + '</b> <span class="muted">' + (s.disabled ? '已停用' : '正常') + '</span></div><div>' +
          '<button class="wb-tool" data-action="staff-status" data-id="' + esc(s.username) + '" data-disabled="' + (s.disabled ? '0' : '1') + '">' + (s.disabled ? '启用' : '停用') + '</button> ' +
          '<button class="wb-tool danger" data-action="staff-delete" data-id="' + esc(s.username) + '">删除账号</button></div></div>';
      }).join('') || '<p class="muted">暂无上货员账号</p>') +
    '</details>';

    var createCard = '<details class="wb-card" style="margin-bottom:14px">' +
      '<summary><b>＋ 新增顾客账号</b></summary>' +
      '<form id="createUserForm" class="form-grid" style="margin-top:12px">' +
        '<label><span>用户邮箱</span><input name="email" type="email" maxlength="254" required placeholder="buyer@example.com"></label>' +
        '<label><span>初始密码（10–128 位）</span><input name="password" type="password" minlength="10" maxlength="128" required autocomplete="new-password"></label>' +
        '<label><span>确认密码</span><input name="confirmPassword" type="password" minlength="10" maxlength="128" required autocomplete="new-password"></label>' +
        '<div class="listing-actions" style="align-items:end"><button class="wb-tool primary">创建用户</button><p class="form-error" role="alert"></p></div>' +
      '</form>' +
    '</details>';

    var toolbar = '<div class="wb-card"><div class="wb-toolbar" style="padding:0 0 12px;margin-bottom:12px">' +
      '<input id="userSearchInput" type="search" placeholder="搜索用户邮箱" value="' + esc(uf.q || '') + '">' +
      '<select id="userStatusFilter" aria-label="账号状态">' +
        [['', '全部状态'], ['active', '正常'], ['disabled', '已禁用']].map(function (item) {
          return '<option value="' + item[0] + '"' + ((uf.status || '') === item[0] ? ' selected' : '') + '>' + item[1] + '</option>';
        }).join('') +
      '</select>' +
      '<button type="button" class="wb-tool" data-action="user-search">筛选</button>' +
    '</div>';

    var rowsHtml = users.map(function (u) {
      var isActive = u.status === 'active';
      var showReset = resetTarget === u.email;
      return '<div class="manage-row" style="flex-wrap:wrap;gap:10px">' +
        '<div>' +
          '<b>' + esc(u.email) + '</b> ' +
          '<span class="commerce-badge ' + (isActive ? '' : 'state-cancelled') + '">' + (isActive ? '正常' : '已禁用') + '</span>' +
          '<div class="muted small" style="margin-top:4px">' +
            '注册时间：' + esc(u.createdAt ? u.createdAt.slice(0, 19).replace('T', ' ') : '—') +
            ' · 询盘 ' + Number(u.enquiryCount || 0) + ' 条' +
            ' · 订单 ' + Number(u.orderCount || 0) + ' 笔' +
            ' · 在线会话 ' + Number(u.activeSessions || 0) +
          '</div>' +
        '</div>' +
        '<div class="listing-actions">' +
          '<button type="button" class="wb-tool" data-action="user-reset-pw-toggle" data-email="' + esc(u.email) + '">' + (showReset ? '收起' : '重置密码') + '</button>' +
          '<button type="button" class="wb-tool" data-action="user-toggle-status" data-email="' + esc(u.email) + '" data-status="' + (isActive ? 'disabled' : 'active') + '">' + (isActive ? '禁用账号' : '启用账号') + '</button>' +
          '<button type="button" class="wb-tool danger" data-action="user-delete" data-email="' + esc(u.email) + '">删除账号</button>' +
        '</div>' +
        (showReset ? '<form class="ops-form" data-user-reset-form="' + esc(u.email) + '" style="width:100%;padding-top:8px;border-top:1px dashed var(--line)">' +
          '<input name="password" type="password" minlength="10" maxlength="128" required placeholder="输入新密码（10–128 位）" autocomplete="new-password">' +
          '<input name="confirmPassword" type="password" minlength="10" maxlength="128" required placeholder="确认新密码" autocomplete="new-password">' +
          '<button class="wb-tool primary">确认重置</button>' +
          '<span class="form-error small" role="alert"></span>' +
        '</form>' : '') +
      '</div>';
    }).join('') || '<p class="wb-empty">暂无注册用户</p>';

    return header + staffCard + createCard + toolbar + rowsHtml + '</div>';
  }

  function adminOverview() {
    var metrics = state.admin.records.overview || {};
    var cards = [
      ['wholesale', '在售批发款', '#/admin/products'],
      ['tail', '在售尾货', '#/admin/products'],
      ['drafts', '草稿', '#/admin/products'],
      ['offSale', '已下架', '#/admin/products'],
      ['enquiries', '待处理询盘', '#/admin/enquiries'],
      ['sourcingNew', '待处理找款', '#/admin/sourcing'],
      ['awaitingConfirm', '待确认订单', '#/admin/orders'],
      ['pending', '待付款订单', '#/admin/orders'],
      ['paid', '待发货订单', '#/admin/orders'],
      ['users', '注册用户', '#/admin/users']
    ];
    return '<div class="ops-overview">' + cards.map(function (m) {
        return '<a class="wb-card" href="' + m[2] + '"><span>' + m[1] + '</span><strong>' + Number(metrics[m[0]] || 0) + '</strong></a>';
      }).join('') + '</div>' +
      '<section class="wb-card"><h2>订单设置</h2>' +
        '<form id="moqForm" class="ops-form" style="align-items:flex-end;gap:12px">' +
          '<label style="flex:0 0 240px"><span>每笔订单最低起订量（件）</span>' +
          '<input name="minPieces" type="number" min="1" max="100000" step="1" required value="' + Number(metrics.minPieces || 100) + '"></label>' +
          '<button class="wb-tool primary">保存起订量</button>' +
          '<span class="form-error" role="alert"></span>' +
        '</form>' +
        '<p class="muted small">询盘提交与修改都会校验该数量；尾货按件配货，不设立即购买。</p>' +
      '</section>' +
      (isStaff() ? '' :
      '<section class="wb-card"><h2>联系方式设置</h2>' +
        '<form id="contactForm" class="ops-form" style="align-items:flex-end;gap:12px">' +
          '<label style="flex:1 1 240px"><span>联系邮箱（前台页脚与报价单显示）</span>' +
          '<input name="contactEmail" type="email" value="' + esc(metrics.contactEmail || state.contact.email || '') + '"></label>' +
          '<label style="flex:1 1 240px"><span>WhatsApp 号码（含国家码，如 +86 19857119953）</span>' +
          '<input name="whatsapp" type="text" value="' + esc(metrics.whatsapp || state.contact.whatsapp || '') + '"></label>' +
          '<button class="wb-tool primary">保存联系方式</button>' +
          '<span class="form-error" role="alert"></span>' +
        '</form>' +
        '<p class="muted small">保存后前台页脚、WhatsApp 按钮与报价单联系方式立即更新，无需重新部署。</p>' +
      '</section>') +
      (isStaff() ? '' :
      '<section class="wb-card"><h2>银行收款信息</h2>' +
        '<form id="bankForm" class="ops-form" style="align-items:flex-end;gap:12px">' +
          '<label style="flex:1 1 100%"><span>买家订单待付款时显示的收款说明（账户名/账号/银行/SWIFT 等）</span>' +
          '<textarea name="bankInstructions" rows="4" style="width:100%">' + esc(metrics.bankInstructions || '') + '</textarea></label>' +
          '<button class="wb-tool primary">保存收款信息</button>' +
          '<span class="form-error" role="alert"></span>' +
        '</form>' +
        '<p class="muted small">仅当买家有待付款订单时才向其显示；未填写时买家会看到「请联系商家获取收款账户信息」。</p>' +
      '</section>') +
      '<section class="wb-card"><h2>收款配置状态</h2>' + ['stripe','paypal','bank'].map(function (method) {
        return '<div class="manage-row"><strong>' + esc(payLabel(method)) + '</strong><span>' +
          (metrics[method] ? '✓ 已配置' : '未配置（可在订单管理手动确认收款）') + '</span></div>';
      }).join('') + '</section>';
  }

  async function submitCommerceAdmin(form) {
    var f = Object.fromEntries(new FormData(form));
    var path = {
      quote: '/api/admin/quote',
      reply: '/api/admin/enquiries/reply',
      bank: '/api/admin/orders/bank',
      note: '/api/admin/orders/note',
      ship: '/api/admin/orders/ship',
      check: '/api/admin/orders/reconcile'
    }[form.dataset.commerce];
    if (form.dataset.commerce === 'bank') f.amountMinor = Math.round(Number(f.amount) * 100);
    if (form.dataset.commerce === 'quote') {
      f.items = Array.from(form.querySelectorAll('[data-quote-unit]')).map(function (inp) {
        return {
          styleId: inp.dataset.style, color: inp.dataset.color, size: inp.dataset.size,
          unitPriceMinor: Math.round(Number(inp.value) * 100)
        };
      });
    }
    if (f.currency) f.currency = f.currency.trim().toUpperCase();
    var result = await paymentRequest(path, f, form);
    if (result) { toast('已保存', 'ok'); loadAdmin(true); }
  }

  function viewAdmin(tab) {
    if (!canAdmin()) return authView('admin');
    if (tab !== 'preview' && !Object.prototype.hasOwnProperty.call(adminTabs, tab)) return notFound();
    var nav = Object.keys(adminTabs).filter(function (key) { return !isStaff() || key === 'products' || key === 'upload' || key === 'sourcing'; }).map(function (key) {
      return '<a href="#/admin/' + key + '"' + (tab === key ? ' aria-current="page"' : '') + '>' + adminTabs[key] + '</a>';
    }).join('');
    var content;
    if (state.mode !== 'api') content = '<p class="wb-empty">启动店铺服务后可使用管理后台。</p>';
    else if (state.admin.tab !== tab || state.admin.loading) {
      if (state.admin.tab !== tab && !state.admin.loading) {
        setTimeout(function () { loadAdmin(true); }, 0);
      }
      content = '<p class="wb-empty" role="status">加载中...</p>';
    }
    else if (state.admin.error) content = '<p class="wb-empty" role="alert">' + esc(state.admin.error) + '</p>';
    else if (tab === 'overview') content = adminOverview();
    else if (tab === 'products') content = productManagement();
    else if (tab === 'preview' && state.admin.records.preview) {
      var preview = state.admin.records.preview;
      content = '<div class="admin-preview"><a href="#/admin/products" class="link-btn">返回商品管理</a>' +
        (preview.zone === 'tail' ? productTail(preview) : productRegular(preview)) + '</div>';
    }
    else if (tab === 'upload') content = viewWorkbench();
    else if (tab === 'users') content = userManagement();
    else if (tab === 'security') content = passwordForm('admin');
    else content = adminRecords(tab);
    return '<div class="admin-shell wrap"><header class="admin-top"><strong>OFFCUT 管理后台</strong>' +
      '<div class="session-links"><a href="/">返回店铺</a>' +
      '<button type="button" class="link-btn" data-action="logout" data-role="admin">退出</button></div></header><div class="admin-layout"><nav aria-label="后台菜单">' +
      (isStaff() ? '<p class="muted" style="padding:0 4px 8px">上货员账号：' + esc(state.auth.staff) + '（仅商品上下架）</p>' : '') +
      nav + '</nav><div class="admin-content"><div class="admin-heading"><h1>' + (tab === 'preview' ? '商品页预览' : adminTabs[tab]) + '</h1>' +
      (state.mode === 'api' && tab !== 'upload' && tab !== 'security' ? '<button class="wb-tool" data-action="admin-reload">刷新</button>' : '') +
      '</div>' + content + '</div></div></div>';
  }


  function adminThumb(p) {
    var src = '';
    var ci = p.coverImage;
    if (typeof ci === 'string') src = ci;
    else if (ci && ci.url) src = ci.url;
    if (!src && p.colors && p.colors[0]) {
      var im = p.colors[0].images;
      if (im && im.main) src = typeof im.main === 'string' ? im.main : (im.main.url || '');
      else if (Array.isArray(im) && im[0]) src = im[0].url || '';
    }
    return src ? '<img class="manage-thumb" src="' + esc(mediaUrl(src)) + '" alt="" loading="lazy">' : '<span class="manage-thumb manage-thumb-empty"></span>';
  }

  function managedProducts() {
    var query = (state.wb.query || '').trim().toLowerCase();
    var status = state.wb.productStatus || '';
    var labels = { on_sale: '在售', off_sale: '已下架', draft: '草稿', locked: '已锁定', sold: '已售罄', archived: '已删除' };
    var zone = state.wb.productZone || '';
    var gender = state.wb.productGender || '';
    var products = (state.admin.records.products || []).filter(function (p) {
      return (status ? p.status === status : p.status !== 'archived') && (!zone || p.zone === zone) && (!gender || (p.gender || 'unisex') === gender) && [p.id, p.manufacturer || ''].concat(Object.values(p.title || {}))
        .join(' ').toLowerCase().indexOf(query) !== -1;
    });
    products.sort(function (a, b) { return Number(a.zone === 'tail') - Number(b.zone === 'tail'); });
    return products.map(function (p) {
      var target = p.status === 'on_sale' ? 'off_sale' : 'on_sale';
      var adjustable = ['on_sale', 'off_sale', 'draft'].indexOf(p.status) >= 0;
      return '<div class="manage-row"><div class="manage-main">' + adminThumb(p) + '<div>' +
        (p.status !== 'locked' ? '<input type="checkbox" data-admin-product aria-label="选择 ' + esc(p.id) +
          '" value="' + esc(p.id) + '"' + (adjustable ? ' data-statusable' : '') + '> ' : '') +
        '<b>' + esc(p.id) + '</b> ' + esc(titleOf(p)) + (p.featured ? ' <span class="tag tag-accent">主页主图</span>' : '') +
        ' <span class="muted">' + esc(labels[p.status] || p.status) + ' · ' + esc(p.totalStock) + ' 件' +
        (p.zone === 'tail' ? ' · 尾货' : '') + ' · ' + (p.visibility === 'member' ? '仅注册可见' : '访客可见') + ' · ' +
        ({ public: '公开价', member: '注册价', hidden: '询价' }[p.priceVisibility] || '询价') + ' · ' +
        (p.packRule === 'full_run' ? '整手' : '散批') +
        (p.manufacturer ? ' · 厂家 ' + esc(p.manufacturer) : '') + '</span></div></div><div>' +
        '<a class="wb-tool" href="#/admin/preview/' + encodeURIComponent(p.id) + '">预览</a> ' +
        (p.status !== 'locked' && p.status !== 'sold' && p.status !== 'archived'
          ? '<button class="wb-tool" data-action="admin-edit" data-id="' + esc(p.id) + '">编辑</button> ' : '') +
        (!isStaff() && p.status !== 'locked' ? '<button class="wb-tool" data-action="product-archive" data-id="' +
          esc(p.id) + '" data-restore="' + (p.status === 'archived') + '">' +
          (p.status === 'archived' ? '恢复' : '删除') + '</button> ' : '') +
        (!isStaff() && p.status === 'archived' ? '<button class="wb-tool danger" data-action="product-purge" data-id="' + esc(p.id) + '">彻底删除</button> ' : '') +
        (adjustable
          ? '<button class="wb-tool" data-action="product-status" data-id="' + esc(p.id) + '" data-status="' +
            target + '">' + (target === 'on_sale' ? '上架' : '下架') + '</button> ' : '') +
        (p.status === 'on_sale' ? '<button class="wb-tool" data-action="product-featured" data-id="' + esc(p.id) + '">' + (p.featured ? '取消主图' : '设为主图') + '</button>' : '') + '</div></div>';
    }).join('') || '<p class="muted">没有符合条件的商品</p>';
  }

  function refreshManagedRows() {
    $('#wbProducts').innerHTML = managedProducts();
    $('#wbSelectAll').checked = false;
    $('#wbSelectAll').indeterminate = false;
  }

  function productManagement() {
    var statuses = [['', '未删除商品'], ['on_sale', '在售'], ['draft', '草稿'], ['off_sale', '已下架'], ['locked', '已锁定'], ['sold', '已售罄'], ['archived', '已删除']];
    return '<section class="wb-card"><div class="wb-toolbar">' +
      '<input id="wbSearch" aria-label="搜索商品" placeholder="搜索款号或标题" value="' + esc(state.wb.query || '') + '">' +
      '<select id="wbStatus" aria-label="商品状态">' + statuses.map(function (item) {
        return '<option value="' + item[0] + '"' + ((state.wb.productStatus || '') === item[0] ? ' selected' : '') +
          '>' + item[1] + '</option>';
      }).join('') + '</select><select id="wbZone" aria-label="商品分区">' +
      [['', '全部分区'], ['regular', '批发'], ['tail', '尾货']].map(function (item) {
        return '<option value="' + item[0] + '"' + ((state.wb.productZone || '') === item[0] ? ' selected' : '') +
          '>' + item[1] + '</option>';
      }).join('') + '</select><select id="wbGender" aria-label="男女款">' +
      [['', '全部性别'], ['women', '女款'], ['men', '男款'], ['unisex', '男女同款']].map(function (item) {
        return '<option value="' + item[0] + '"' + ((state.wb.productGender || '') === item[0] ? ' selected' : '') +
          '>' + item[1] + '</option>';
      }).join('') + '</select></div><div class="wb-toolbar">' +
      '<label><input type="checkbox" id="wbSelectAll"> 选择筛选结果</label>' +
      '<button class="wb-tool" data-action="admin-batch-status" data-status="on_sale">批量上架</button>' +
      '<button class="wb-tool" data-action="admin-batch-status" data-status="off_sale">批量下架</button>' +
      (isStaff() ? '' : '<button class="wb-tool" data-action="product-archive" data-restore="' + (state.wb.productStatus === 'archived') + '">' +
      (state.wb.productStatus === 'archived' ? '批量恢复' : '批量删除') + '</button>' +
      (state.wb.productStatus === 'archived' ? '<button class="wb-tool danger" data-action="product-purge">批量彻底删除</button>' : '')) + '</div>' +
      '<p class="muted small">首页主图显示前 3 款（接口最多 6 款）；访客只看到公开款主图，会员款主图仅注册买家可见。尾货库存为 0 时上架后前台不展示。</p>' +
      '<div id="wbProducts">' + managedProducts() + '</div></section>';
  }

  function renderDirectCreator() {
    var c = state.wb.creator;
    var isTail = c.zone === 'tail';
    var sizesList = ((state.taxonomy && state.taxonomy.size) || []).map(function (x) { return x.key; });
    if (!sizesList.length) sizesList = ['S', 'M', 'L', 'XL'];

    var colorCards = c.colors.map(function (col, ci) {
      var thumbs = col.images.map(function (img, ii) {
        var isMain = ii === col.mainIndex;
        var srcUrl = img.previewUrl || mediaUrl(img.url || '');
        return '<div class="upload-thumb' + (isMain ? ' is-main' : '') + '">' +
          '<img src="' + esc(srcUrl) + '" alt="" data-action="creator-set-main" data-ci="' + ci + '" data-ii="' + ii + '">' +
          (isMain ? '<span class="main-badge">颜色主图</span>' : '<button type="button" class="set-main-btn" data-action="creator-set-main" data-ci="' + ci + '" data-ii="' + ii + '">设为颜色主图</button>') +
          '<button type="button" class="set-cover-btn" data-action="creator-set-cover-from-color" data-ci="' + ci + '" data-ii="' + ii + '">设为封面</button>' +
          '<button type="button" class="del-img-btn" data-action="creator-del-img" data-ci="' + ci + '" data-ii="' + ii + '">×</button>' +
        '</div>';
      }).join('');

      var sizeInputs = sizesList.map(function (sz) {
        var qty = (col.sizes && col.sizes[sz]) || 0;
        return '<label class="stock-cell"><span>' + esc(sz) + '</span>' +
          '<input type="number" min="0" max="1000000" step="1" data-creator-stock data-ci="' + ci + '" data-size="' + esc(sz) + '" value="' + qty + '"></label>';
      }).join('');

      return '<div class="creator-color-card" data-ci="' + ci + '">' +
        '<div class="listing-heading">' +
          '<div class="listing-actions">' +
            '<span class="mx-dot" style="background:' + colorHex(col.code) + '"></span>' +
            '<strong>颜色 ' + (ci + 1) + '</strong>' +
            '<select data-creator-color data-ci="' + ci + '">' + wbOptions('color', col.code) + '</select>' +
            '<button type="button" class="wb-tool" data-action="creator-detect-color" data-ci="' + ci + '">🎨 识别颜色</button>' +
            '<button type="button" class="wb-tool" data-action="creator-packshot" data-ci="' + ci + '">🖼 生成电商图</button>' +
            '<button type="button" class="wb-tool" data-action="quick-add-type" data-group="color">＋ 自定义颜色</button>' +
          '</div>' +
          (c.colors.length > 1 ? '<button type="button" class="wb-tool" data-action="creator-del-color" data-ci="' + ci + '">移除此颜色</button>' : '') +
        '</div>' +
        '<div class="creator-upload-zone" data-drop-ci="' + ci + '">' +
          '<label class="upload-drop-btn">' +
            '<input type="file" accept=".jpg,.jpeg,.png,.webp" multiple data-creator-upload data-ci="' + ci + '">' +
            '<span>＋ 选择或拖入该颜色图片（可多张 / 支持 Ctrl+V 粘贴）</span>' +
          '</label>' +
          '<span class="muted small">无需选择文件夹，直接选图片即可；点击缩略图设为「主图」，图片将保存至 products/' + esc(c.category || '类目') + '/' + esc(c.id || '款号') + '/' + esc(col.code) + '/</span>' +
        '</div>' +
        (col.images.length ? '<div class="upload-thumbs-grid">' + thumbs + '</div>' : '<p class="muted small" style="margin:8px 0">暂未上传该颜色的图片</p>') +
        '<div class="creator-stock-row">' +
          '<div class="listing-heading" style="margin-bottom:6px"><span class="small"><b>该颜色尺码库存</b>' +
            (isTail ? '（尾货仅限 1 件，请在对应尺码填 1）' : '') + '</span>' +
            (!isTail ? '<span class="listing-actions" style="gap:6px"><input class="fill-qty" type="number" min="1" max="100000" step="1" value="20" data-fill-qty data-ci="' + ci + '" aria-label="每码库存数量">' +
              '<button type="button" class="wb-tool" data-action="creator-fill-stock" data-ci="' + ci + '">按此数量填满各码</button></span>' : '') +
          '</div>' +
          '<div class="stock-cells">' + sizeInputs + '</div>' +
        '</div>' +
      '</div>';
    }).join('');

    return '<div class="wb-card creator-panel">' +
      '<div class="listing-heading">' +
        '<div><h2>新建 / 上架商品</h2><p class="muted small">选择类型与批发/尾货 → 添加颜色并上传多图选主图 → 调用 AI 视觉模型生成描述 → 确认库存上架</p></div>' +
        '<button type="button" class="wb-tool" data-action="creator-reset">清空重填</button>' +
      '</div>' +

      '<section class="listing-section"><h3>1. 商品分区与类型</h3>' +
        '<div class="zone-switch">' +
          '<button type="button" class="zone-opt' + (!isTail ? ' on' : '') + '" data-action="creator-zone" data-zone="regular"><strong>批发常规款</strong><span>多色多码 · 买手询盘报价</span></button>' +
          '<button type="button" class="zone-opt' + (isTail ? ' on' : '') + '" data-action="creator-zone" data-zone="tail"><strong>孤品尾货</strong><span>单色单件 · 随批发单配货</span></button>' +
        '</div>' +
        '<div class="form-grid" style="margin-top:14px">' +
          '<label><span>款号（留空自动生成）</span><input id="crId" value="' + esc(c.id) + '" placeholder="例如：RG-2026-01"></label>' +
          '<label><span>适用性别（男女款）</span><select id="crGender">' +
            [['women','女款'],['men','男款'],['unisex','男女同款 / 中性']].map(function (g) {
              return '<option value="' + g[0] + '"' + ((c.gender || 'unisex') === g[0] ? ' selected' : '') + '>' + g[1] + '</option>';
            }).join('') +
          '</select></label>' +
          '<label><span>商品类目（必填）<button type="button" class="inline-add-link" data-action="quick-add-type" data-group="category">＋ 新增类目</button></span>' +
            '<select id="crCategory"><option value="">请选择类目</option>' + wbOptions('category', c.category) + '</select></label>' +
          '<label><span>风格 <button type="button" class="inline-add-link" data-action="quick-add-type" data-group="style">＋ 新增</button></span>' +
            '<select id="crStyle"><option value="">未选择</option>' + wbOptions('style', c.style) + '</select></label>' +
          '<label><span>场景 <button type="button" class="inline-add-link" data-action="quick-add-type" data-group="scene">＋ 新增</button></span>' +
            '<select id="crScene"><option value="">未选择</option>' + wbOptions('scene', c.scene) + '</select></label>' +
          '<label><span>面料 <button type="button" class="inline-add-link" data-action="quick-add-type" data-group="fabric">＋ 新增</button></span>' +
            '<select id="crFabric"><option value="">未选择</option>' + wbOptions('fabric', c.fabric) + '</select></label>' +
          (isTail ?
            '<label><span>尾货售价 CNY（必填）</span><input id="crPrice" type="number" min="1" value="' + esc(c.price) + '" placeholder="例如：299"></label>' +
            '<label><span>成色等级</span><select id="crGrade">' +
              ['A','B','C'].map(function (g) { return '<option value="' + g + '"' + (c.grade === g ? ' selected' : '') + '>' + g + ' 级</option>'; }).join('') +
            '</select></label>' +
            '<label><span>尾货原因</span><select id="crReason">' +
              [['broken_sizes','断码'],['past_season','过季'],['sample','样衣'],['overstock','余单'],['minor_flaw','微瑕'],['store_pull','撤柜']].map(function (r) {
                return '<option value="' + r[0] + '"' + (c.reason === r[0] ? ' selected' : '') + '>' + r[1] + '</option>';
              }).join('') +
            '</select></label>' : '') +
        '</div>' +
        '<div class="form-grid" style="margin-top:14px">' +
          '<label><span>可见性（谁能看到这款）</span><select id="crVisibility">' +
            [['public','访客可见（引流款）'],['member','仅注册用户可见']].map(function (o) { return '<option value="' + o[0] + '"' + ((c.visibility || 'public') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') +
          '</select></label>' +
          '<label><span>主页展示</span><select id="crFeatured">' +
            [['','不展示'],['1','设为主页主图款']].map(function (o) { return '<option value="' + o[0] + '"' + ((c.featured ? '1' : '') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') +
          '</select></label>' +
          '<label><span>价格公开方式</span><select id="crPriceVisibility">' +
            [['public','公开标价（所有人可见）'],['member','注册用户可见批发价'],['hidden','询价（不显示价格）']].map(function (o) { return '<option value="' + o[0] + '"' + ((c.priceVisibility || 'hidden') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') +
          '</select></label>' +
          '<label><span>批发价 CNY（价格公开/注册可见时填）</span><input id="crPriceReg" type="number" min="0" step="0.01" value="' + esc(c.price) + '" placeholder="例如：85"></label>' +
          '<label><span>配货规则</span><select id="crPackRule">' +
            [['free','散批自由选码（可混批）'],['full_run','齐码整手（各码等量）']].map(function (o) { return '<option value="' + o[0] + '"' + ((c.packRule || 'free') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') +
          '</select></label>' +
          '<label><span>散批每码最少件数</span><input id="crMinPerVariant" type="number" min="1" value="' + esc(c.minPerVariant || 5) + '"></label>' +
          '<label><span>阶梯价（每行 起订量:单价，如 100:85）</span><textarea id="crPriceTiers" rows="2" placeholder="100:85\n300:78">' + esc(c.priceTiersText || '') + '</textarea></label>' +
          '<label><span>面料成分说明</span><input id="crMaterialNote" value="' + esc(c.materialNote || '') + '" placeholder="例如：65%棉 35%涤纶"></label>' +
          '<label><span>厂家（选填，仅后台可见）</span><input id="crManufacturer" value="' + esc(c.manufacturer || '') + '" placeholder="例如：潮领域 / 老马"></label>' +
          '<label><span>交期说明</span><input id="crLeadTime" value="' + esc(c.leadTime || '') + '" placeholder="例如：现货3天 / 订货15天"></label>' +
          '<label class="full"><span>实测尺寸（每行 尺码:胸围/衣长/肩宽/袖长）</span><textarea id="crMeasurements" rows="2" placeholder="M:104/68/44/60\nL:108/70/46/62">' + esc(typeof c.measurements === 'string' ? c.measurements : '') + '</textarea></label>' +
          (isTail ? '<label class="full"><span>尾货瑕疵/成色说明</span><textarea id="crDefectNote" rows="2">' + esc(c.defectNote || '') + '</textarea></label>' : '') +
        '</div>' +
      '</section>' +

      '<section class="listing-section">' +
        '<div class="listing-heading"><h3>2. 商品封面图、颜色图片与库存</h3>' +
          '<div class="listing-actions"><button type="button" class="wb-tool" data-action="creator-detect-all-colors">🎨 AI 识别全部颜色</button>' +
          (!isTail ? '<button type="button" class="wb-tool primary" data-action="creator-add-color">＋ 添加一个颜色</button>' : '') + '</div>' +
        '</div>' +
        '<div class="cover-picker-box">' +
          '<div class="cover-preview-thumb">' +
            (c.cover && (c.cover.previewUrl || c.cover.url)
              ? '<img src="' + esc(c.cover.previewUrl || mediaUrl(c.cover.url)) + '" alt="商品封面">'
              : (c.colors[0] && c.colors[0].images[c.colors[0].mainIndex]
                  ? '<img src="' + esc(c.colors[0].images[c.colors[0].mainIndex].previewUrl || mediaUrl(c.colors[0].images[c.colors[0].mainIndex].url || '')) + '" alt="默认封面">'
                  : '<span class="muted small">暂无封面</span>')) +
          '</div>' +
          '<div>' +
            '<strong>商品封面主图（前台首页与列表展示图）</strong>' +
            '<p class="muted small">可单独上传一张封面图，或在下方颜色缩略图中点击「设为封面」；若不单独设置，默认使用第一个颜色的主图。</p>' +
            '<div class="listing-actions" style="margin-top:8px">' +
              '<label class="upload-drop-btn"><input type="file" accept=".jpg,.jpeg,.png,.webp" id="crCoverUpload"><span>＋ 上传独立封面图</span></label>' +
              (c.cover ? '<button type="button" class="wb-tool" data-action="creator-clear-cover">清除独立封面</button>' : '') +
            '</div>' +
          '</div>' +
        '</div>' +
        colorCards +
      '</section>' +

      '<section class="listing-section">' +
        '<div class="listing-heading"><h3>3. 商品标题与多语言描述（支持 AI 视觉模型自动生成）</h3>' +
          '<div class="listing-actions">' +
            '<label class="small" style="display:inline-flex;align-items:center;gap:5px;cursor:pointer"><input type="checkbox" id="crAutoAi"' + (c.autoAi ? ' checked' : '') + '> 上传图片后自动调用大模型填写</label>' +
            '<label class="small" style="display:inline-flex;align-items:center;gap:5px;cursor:pointer"><input type="checkbox" id="crFastAi"' + (c.fastAi ? ' checked' : '') + '> ⚡ 极速模式（仅中/英+颜色）</label>' +
            '<button type="button" class="btn btn-accent" data-action="creator-ai-gen"' + (c.aiBusy ? ' disabled' : '') + '>' +
            (c.aiBusy ? '⏳ 正在调用 AI 模型识别图片…' : '✨ 调用 AI 模型自动生成描述与标题') +
          '</button></div>' +
        '</div>' +
        (c.aiNote ? '<div class="wb-banner ok">' + esc(c.aiNote) + '</div>' : '') +
        '<div class="form-grid" style="margin-top:12px">' +
          '<label><span>中文标题（必填）</span><input id="crTitleZh" value="' + esc(c.title.zh) + '" placeholder="可手动填写，或点击上方按钮由大模型生成"></label>' +
          '<label><span>英文标题</span><input id="crTitleEn" value="' + esc(c.title.en) + '" placeholder="English title"></label>' +
          '<label class="full"><span>中文商品描述</span><textarea id="crDescZh" rows="3" placeholder="点击上方大模型按钮自动生成后，在此人工核对修改">' + esc(c.description.zh) + '</textarea></label>' +
          '<label class="full"><span>英文商品描述</span><textarea id="crDescEn" rows="3">' + esc(c.description.en) + '</textarea></label>' +
        '</div>' +
        '<details class="listing-translations" style="margin-top:10px"><summary>查看 / 编辑 西班牙语、法语标题与描述</summary>' +
          '<div class="form-grid" style="margin-top:10px">' +
            '<label><span>西班牙语标题</span><input id="crTitleEs" value="' + esc(c.title.es) + '"></label>' +
            '<label><span>法语标题</span><input id="crTitleFr" value="' + esc(c.title.fr) + '"></label>' +
            '<label><span>西班牙语描述</span><textarea id="crDescEs" rows="2">' + esc(c.description.es) + '</textarea></label>' +
            '<label><span>法语描述</span><textarea id="crDescFr" rows="2">' + esc(c.description.fr) + '</textarea></label>' +
          '</div>' +
        '</details>' +
      '</section>' +

      '<div class="listing-footer">' +
        '<span class="muted small">图片将直接保存至项目当前目录 <code>products/类型/款号/颜色/</code></span>' +
        '<div class="listing-actions">' +
          '<button type="button" class="btn btn-ghost" data-action="creator-submit" data-publish="false"' + (c.saving ? ' disabled' : '') + '>' +
          (c.editingStatus === 'on_sale' ? '保存并更新线上（在售款直接生效）' : '保存草稿（暂不上架）') + '</button>' +
          '<button type="button" class="btn btn-accent" data-action="creator-submit" data-publish="true"' + (c.saving ? ' disabled' : '') + '>' +
            (c.saving ? '提交中…' : '确认库存并立即上架') +
          '</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function viewWorkbench() {
    var ai = state.wb.ai || { baseUrl: 'http://127.0.0.1:8080/v1', model: 'qwen-local' };
    return '<section class="listing-page">' +
      '<div class="listing-toolbar">' +
        '<button type="button" class="btn btn-accent" data-action="creator-toggle">＋ 新建商品</button>' +
        '<button type="button" class="wb-tool" data-action="type-open">⚙ 自定义类型管理（类目/颜色/面料/风格/尺码）</button>' +
        '<button type="button" class="wb-tool" data-action="ai-test">🔌 测试 AI 模型连接</button>' +
      '</div>' +
      '<details class="wb-card" style="margin-bottom:14px"><summary>AI 模型接口设置（兼容 OpenAI / llama-server）· 当前：' +
        esc(ai.baseUrl) + ' (' + esc(ai.model) + ')</summary>' +
        '<form id="listingAiForm" class="form-grid" style="margin-top:12px">' +
          '<label><span>接口地址 (Base URL)</span><input id="aiBaseUrl" name="baseUrl" type="url" value="' + esc(ai.baseUrl) + '" required></label>' +
          '<label><span>模型别名 (Model)</span><input id="aiModel" name="model" value="' + esc(ai.model) + '" required></label>' +
          '<label><span>API 密钥（本地部署可留空）</span><input name="apiKey" type="password" autocomplete="off" placeholder="如使用本地部署可留空"></label>' +
          '<div class="listing-actions" style="align-items:end">' +
            '<button class="wb-tool primary">保存模型设置</button>' +
            '<button type="button" class="wb-tool" data-action="ai-preset-local">填入 llama-server 默认 (127.0.0.1:8080 / qwen-local)</button>' +
            '<p class="form-error" role="status"></p>' +
          '</div>' +
        '</form>' +
      '</details>' +
      (state.wb.typeOpen ? typePanel() : '') +
      renderDirectCreator() +
      ((state.wb.archived || []).length ? '<details class="wb-card" style="margin-top:16px" open><summary><b>已删除草稿回收站（' + state.wb.archived.length + '）</b></summary>' +
        '<div class="wb-toolbar" style="padding:10px 0;margin:0;border:0">' +
          '<button type="button" class="wb-tool danger" data-action="draft-purge-all">清空全部已删除草稿</button>' +
        '</div>' +
        state.wb.archived.map(function (row) {
          return '<div class="manage-row"><span><b>' + esc(row.code) + '</b> <small class="muted">' + esc(row.path || '') + '</small></span>' +
            '<div class="listing-actions">' +
              '<button type="button" class="wb-tool" data-action="draft-archive" data-restore="true" data-id="' + esc(row.id) + '">恢复</button>' +
              '<button type="button" class="wb-tool danger" data-action="draft-purge" data-id="' + esc(row.id) + '">彻底删除</button>' +
            '</div></div>';
        }).join('') + '</details>' : '') +
    '</section>';
  }

  function notFound(msg) {
    return '<div class="wrap" style="padding:120px 0"><h1 class="display">404</h1>' +
      '<p class="muted">' + esc(msg || '') + '</p>' +
      '<p style="margin-top:24px"><a class="btn" href="#/">' + esc(t('common.backHome')) + '</a></p></div>';
  }

  /* ---------------- workbench actions ---------------- */

  function needApi() {
    if (state.mode !== 'api') { toast(t('workbench.msg.apiOnly'), 'warn'); return true; }
    return false;
  }

  function refreshAssets() {
    return api('GET', '/api/assets').then(function (r) {
      if (r.status >= 400) throw new Error(r.data.message || '读取失败');
      state.wb.archived = r.data.archived || [];
      state.wb.ai = r.data.ai || state.wb.ai;
      state.taxonomy = r.data.taxonomy || state.taxonomy;
      return r.data;
    });
  }

  function typeAdd() {
    if (needApi()) return;
    var g = state.wb.typeGroup || 'category';
    var body = {
      group: g,
      key: ($('#typeKey') || {}).value || '',
      labels: { en: ($('#typeEn') || {}).value || '', zh: ($('#typeZh') || {}).value || '',
        es: ($('#typeEs') || {}).value || '', fr: ($('#typeFr') || {}).value || '' },
      aliases: (($('#typeAliases') || {}).value || '').split(',')
    };
    api('POST', '/api/taxonomy', body).then(function (r) {
      if (r.status >= 400) throw new Error(r.data.message || '添加失败');
      state.taxonomy = r.data.taxonomy;
      state.wb.typeMsg = '已添加：' + ((r.data.item && r.data.item.labels && r.data.item.labels.zh) || '');
      toast('类型已添加', 'ok');
      render(true);
    }).catch(function (e) { state.wb.typeMsg = String(e.message || e); toast(state.wb.typeMsg, 'warn'); render(true); });
  }

  function syncCreatorFieldsFromDOM() {
    var c = state.wb.creator;
    if ($('#crId')) c.id = $('#crId').value.trim().toUpperCase();
    if ($('#crGender')) c.gender = $('#crGender').value;
    if ($('#crCategory')) c.category = $('#crCategory').value;
    if ($('#crStyle')) c.style = $('#crStyle').value;
    if ($('#crScene')) c.scene = $('#crScene').value;
    if ($('#crFabric')) c.fabric = $('#crFabric').value;
    if ($('#crPrice')) c.price = $('#crPrice').value;
    if ($('#crGrade')) c.grade = $('#crGrade').value;
    if ($('#crReason')) c.reason = $('#crReason').value;
    if ($('#crTitleZh')) c.title.zh = $('#crTitleZh').value;
    if ($('#crTitleEn')) c.title.en = $('#crTitleEn').value;
    if ($('#crTitleEs')) c.title.es = $('#crTitleEs').value;
    if ($('#crTitleFr')) c.title.fr = $('#crTitleFr').value;
    if ($('#crDescZh')) c.description.zh = $('#crDescZh').value;
    if ($('#crDescEn')) c.description.en = $('#crDescEn').value;
    if ($('#crDescEs')) c.description.es = $('#crDescEs').value;
    if ($('#crDescFr')) c.description.fr = $('#crDescFr').value;
    if ($('#crVisibility')) c.visibility = $('#crVisibility').value;
    if ($('#crFeatured')) c.featured = $('#crFeatured').value === '1';
    if ($('#crPriceVisibility')) c.priceVisibility = $('#crPriceVisibility').value;
    if ($('#crPriceReg')) c.price = $('#crPriceReg').value;
    if ($('#crPackRule')) c.packRule = $('#crPackRule').value;
    if ($('#crMinPerVariant')) c.minPerVariant = $('#crMinPerVariant').value;
    if ($('#crPriceTiers')) c.priceTiersText = $('#crPriceTiers').value;
    if ($('#crMaterialNote')) c.materialNote = $('#crMaterialNote').value;
    if ($('#crManufacturer')) c.manufacturer = $('#crManufacturer').value;
    if ($('#crLeadTime')) c.leadTime = $('#crLeadTime').value;
    if ($('#crMeasurements')) c.measurements = $('#crMeasurements').value;
    if ($('#crDefectNote')) c.defectNote = $('#crDefectNote').value;
  }

  function shrinkDataUrlForAi(dataUrl, maxSide, quality) {
    maxSide = maxSide || 384;
    quality = quality || 0.72;
    return new Promise(function (resolve) {
      if (!dataUrl || typeof dataUrl !== 'string') return resolve(dataUrl);
      var img = new Image();
      img.onload = function () {
        var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
        if (!w || !h || (w <= maxSide && h <= maxSide && dataUrl.length < 80000)) return resolve(dataUrl);
        var scale = Math.min(1, maxSide / Math.max(w, h));
        var cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale));
        var canvas = document.createElement('canvas');
        canvas.width = cw; canvas.height = ch;
        var ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, cw, ch);
        try { resolve(canvas.toDataURL('image/jpeg', quality)); } catch (e) { resolve(dataUrl); }
      };
      img.onerror = function () { resolve(dataUrl); };
      img.src = dataUrl;
    });
  }

  function detectCreatorColors(targetCi, silent) {
    syncCreatorFieldsFromDOM();
    var cr = state.wb.creator;
    var targets = [];
    if (targetCi != null && targetCi >= 0) {
      var one = cr.colors[targetCi];
      var m = one && (one.images[one.mainIndex] || one.images[0]);
      if (m && m.data) targets.push({ ci: targetCi, data: m.data });
    } else {
      cr.colors.forEach(function (col, idx) {
        var m = col.images[col.mainIndex] || col.images[0];
        if (m && m.data) targets.push({ ci: idx, data: m.data });
      });
    }
    if (!targets.length) {
      if (!silent) toast('请先上传对应颜色的商品图片', 'warn');
      return Promise.resolve();
    }
    if (!silent) toast('正在快速识别颜色…', 'ok');
    return Promise.all(targets.map(function (t) { return shrinkDataUrlForAi(t.data, 256); })).then(function (shrunk) {
      return api('POST', '/api/admin/ai/generate-listing', {
        images: shrunk, category: cr.category, zone: cr.zone, mode: 'colors'
      });
    }).then(function (r) {
      if (r.status >= 400) throw new Error(r.data.message || '颜色识别失败');
      var cols = (r.data && r.data.colors) || [];
      var names = [];
      targets.forEach(function (t, i) {
        var code = cols[i];
        if (code && cr.colors[t.ci]) {
          cr.colors[t.ci].code = code;
          names.push(txLabel('color', code) || code);
        }
      });
      if (names.length) {
        cr.aiNote = '🎨 已识别颜色：' + names.join('、');
        if (!silent) toast(cr.aiNote, 'ok');
      } else if (!silent) {
        toast('未能匹配到预设颜色，请手动选择或新增自定义颜色', 'warn');
      }
      render(true);
    }).catch(function (err) {
      if (!silent) toast(err.message, 'warn');
    });
  }

  function runCreatorAi(silent) {
    syncCreatorFieldsFromDOM();
    var cr = state.wb.creator;
    var imgs = [];
    var colorIdxMap = [];
    cr.colors.forEach(function (col, idx) {
      var main = col.images[col.mainIndex] || col.images[0];
      if (main && main.data) { imgs.push(main.data); colorIdxMap.push(idx); }
    });
    if (!imgs.length) {
      if (!silent) toast('请先上传至少一张商品图片，再调用大模型生成描述', 'warn');
      return;
    }
    cr.aiBusy = true; cr.aiNote = ''; render(true);
    Promise.all(imgs.map(function (d) { return shrinkDataUrlForAi(d, 384); })).then(function (shrunkImgs) {
      return api('POST', '/api/admin/ai/generate-listing', {
        images: shrunkImgs, category: cr.category, zone: cr.zone, mode: cr.fastAi ? 'fast' : 'full'
      });
    }).then(function (r) {
      cr.aiBusy = false;
      if (r.status >= 400) throw new Error(r.data.message || '大模型生成失败');
      var d = r.data;
      if (d.gender) cr.gender = d.gender;
      var catKeys = ((state.taxonomy && state.taxonomy.category) || []).map(function (x) { return x.key; });
      if (d.category && (!catKeys.length || catKeys.indexOf(d.category) >= 0)) {
        cr.category = d.category;
        cr.aiCategory = d.category;
      }
      if (d.style) cr.style = d.style;
      if (d.scene) cr.scene = d.scene;
      if (d.fabric) cr.fabric = d.fabric;
      var colorNames = [];
      if (Array.isArray(d.colors) && d.colors.length) {
        var usedCols = [];
        colorIdxMap.forEach(function (ci, i) {
          var detected = d.colors[i];
          if (detected && cr.colors[ci]) {
            if (colorIdxMap.length === 1 || usedCols.indexOf(detected) === -1) {
              cr.colors[ci].code = detected;
              usedCols.push(detected);
            }
            colorNames.push(txLabel('color', cr.colors[ci].code) || cr.colors[ci].code);
          }
        });
      }
      if (d.title) cr.title = Object.assign({}, cr.title, d.title);
      if (d.description) cr.description = Object.assign({}, cr.description, d.description);
      var colorTip = colorNames.length ? (' · 已识别颜色：' + colorNames.join('、')) : '';
      cr.aiNote = '✓ AI 已填写' + (cr.aiCategory ? '类目（' + txLabel('category', cr.aiCategory) + '）、' : '') + '标题、属性与描述' + colorTip + '，请核对后点击「确认库存并立即上架」。' + (d.notes ? '（识别备注：' + d.notes + '）' : '');
      toast('大模型已生成描述与颜色并填入表单', 'ok');
      render(true);
    }).catch(function (err) {
      cr.aiBusy = false;
      if (!silent) toast(err.message, 'warn');
      else cr.aiNote = '自动识别未完成（' + err.message + '），可手动填写或点击按钮重试。';
      render(true);
    });
  }

  function handleCreatorFiles(ci, fileList) {
    syncCreatorFieldsFromDOM();
    var files = Array.from(fileList || []).filter(function (f) { return /\.(jpe?g|png|webp)$/i.test(f.name) || /^image\//i.test(f.type); });
    if (!files.length) return;
    Promise.all(files.map(function (f) {
      return fileToDataUrl(f).then(function (dataUrl) {
        return { name: f.name || 'image.png', data: dataUrl, previewUrl: dataUrl };
      });
    })).then(function (loaded) {
      var col = state.wb.creator.colors[ci];
      if (col) col.images = col.images.concat(loaded);
      render(true);
      if (state.wb.creator.autoAi && !state.wb.creator.aiBusy) {
        if (!state.wb.creator.description.zh) runCreatorAi(true);
        else detectCreatorColors(ci, true);
      }
    }).catch(function (err) { toast(err.message, 'warn'); });
  }

  function imageToDataUrl(im) {
    if (!im) return Promise.resolve('');
    if (im.data) return Promise.resolve(im.data);
    if (im.previewUrl && im.previewUrl.indexOf('data:') === 0) return Promise.resolve(im.previewUrl);
    if (!im.url) return Promise.resolve('');
    return fetch(mediaUrl(im.url)).then(function (response) {
      if (!response.ok) throw new Error('读取图片失败');
      return response.blob();
    }).then(function (blob) {
      return new Promise(function (resolve, reject) {
        var reader = new FileReader();
        reader.onload = function () { resolve(String(reader.result)); };
        reader.onerror = function () { reject(new Error('读取图片失败')); };
        reader.readAsDataURL(blob);
      });
    });
  }

  function generatePackshotForColor(ci, button) {
    syncCreatorFieldsFromDOM();
    var col = state.wb.creator.colors[ci];
    if (!col || !col.images.length) { toast('请先为该颜色上传图片', 'warn'); return; }
    var main = col.images[col.mainIndex] || col.images[0];
    var original = button ? button.textContent : '';
    if (button) { button.disabled = true; button.textContent = '⏳ ComfyUI 出图…'; }
    imageToDataUrl(main).then(function (data) {
      if (!data) throw new Error('读取图片失败');
      return shrinkDataUrlForAi(data, 1600, 0.9);
    }).then(function (data) {
      return api('POST', '/api/admin/ai/packshot', { images: [data] });
    }).then(function (r) {
      if (r.status >= 400) throw new Error(r.data.message || '出图失败');
      var out = (r.data.images || [])[0];
      if (!out) throw new Error('未返回图片');
      col.images.push({ data: out, previewUrl: out, name: 'comfyui-' + Date.now() + '.jpg', generated: true });
      col.mainIndex = col.images.length - 1;
      toast('已生成电商图，并设为该颜色主图', 'ok');
      render(true);
    }).catch(function (err) {
      toast(err.message, 'warn');
      if (button) { button.disabled = false; button.textContent = original; }
    });
  }

  function fileToDataUrl(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result)); };
      reader.onerror = function () { reject(new Error('读取图片失败：' + file.name)); };
      reader.readAsDataURL(file);
    });
  }

  /* ---------------- routing ---------------- */

  function parseRoute() {
    var h = (location.hash || '#/').replace(/^#\/?/, '');
    var parts = h.split('/').filter(Boolean);
    if (!parts.length) return adminPage ? {name:'admin', param:'overview'} : {name:'home', param:''};
    if (adminPage && parts[0] === 'workbench') return { name: 'admin', param: 'upload' };
    if (parts[0] === 'regular') return {name:'regular', param:decodeURIComponent(parts[1] || '')};
    if (adminPage && parts[0] === 'admin') return { name: 'admin', param: parts[1] || 'overview',
      id: decodeURIComponent(parts[2] || '') };
    if (parts[0] === 'product') return { name: 'product', param: decodeURIComponent(parts[1] || '') };
    return { name: parts[0], param: '' };
  }

  function observeReveals() {
    var nodes = $$('.reveal');
    if (!('IntersectionObserver' in window)) { nodes.forEach(function (n) { n.classList.add('in'); }); return; }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { threshold: 0.08, rootMargin: '0px 0px -30px 0px' });
    nodes.forEach(function (n) { io.observe(n); });
  }

  function render(keepScroll) {
    var y = window.scrollY;
    var previous = state.route;
    var r = state.route = parseRoute();
    if ((r.name === 'product' || r.param === 'preview') &&
        (previous.name !== r.name || previous.param !== r.param || previous.id !== r.id)) {
      if (r.name === 'product') state.pdImage = {
  };
    }
    var html;
    if (adminPage && r.name !== 'admin') html = notFound();
    else if (!adminPage && ['account','orders','enquiry','notifications','find-style'].indexOf(r.name) >= 0 && !state.auth.customer) html = authView('customer');
    else switch (r.name) {
      case 'regular':
        if (r.param && previous.param !== r.param) state.filters.regular.category = r.param;
        else if (!r.param && previous.name === 'regular' && previous.param) delete state.filters.regular.category;
        html = viewList('regular'); break;
      case 'tail': html = viewList('tail'); break;
      case 'product': html = viewProduct(r.param); break;
      case 'enquiry': html = viewEnquiry(); break;
      case 'admin': html = viewAdmin(r.param); break;
      case 'home': html = viewHome(); break;
      case 'account':
      case 'orders': html = viewAccount(); break;
      case 'notifications': html = viewNotifications(); break;
      case 'find-style': html = viewFindStyle(); break;
      default: html = notFound();
    }
    document.body.classList.toggle('admin-mode', adminPage);
    $('#app').innerHTML = html;
    $$('#nav a').forEach(function (a) {
      var route = a.getAttribute('data-route');
      var active = route === r.name || (r.name === 'product' && route === 'tail' && (currentProduct() || {}).zone === 'tail')
        || (r.name === 'product' && route === 'regular' && (currentProduct() || {}).zone === 'regular')
        || (r.name === 'enquiry' && route === 'regular');
      a.classList.toggle('active', active);
    });
    syncHeader();
    renderAiWidget();
    observeReveals();
    window.scrollTo(0, keepScroll ? y : 0);
  }

  /* ---------------- events ---------------- */

  function bindEvents() {
    window.addEventListener('hashchange', function () {
      var enteringAdmin = state.route.name !== 'admin';
      render();
      loadAdmin(enteringAdmin);
      loadAccount(true);
    });

    document.addEventListener('click', function (e) {
      var langWrap = $('#langWrap');
      if (e.target.closest('#langTrigger')) { if (langWrap) langWrap.classList.toggle('open'); return; }
      if (langWrap && !e.target.closest('.lang-menu')) langWrap.classList.remove('open');
      var ccyWrap = $('#ccyWrap');
      if (ccyWrap && !e.target.closest('#ccyWrap')) ccyWrap.classList.remove('open');

      var el = e.target.closest('[data-action]');
      if (!el) return;
      var action = el.getAttribute('data-action');

      if (['accept-quote','resume-order','capture-order','cancel-order'].indexOf(action) >= 0) {
        var path = {'accept-quote':'/api/customer/quote','resume-order':'/api/checkout/resume','capture-order':'/api/checkout/paypal/capture','cancel-order':'/api/checkout/cancel'}[action];
        if (action === 'cancel-order' && !window.confirm('Cancel this unpaid order?')) return;
        paymentRequest(path, {id:el.dataset.id,orderId:el.dataset.id,provider:el.dataset.provider}, el.parentElement).then(function (result) {if(result){ if(result.message) toast(result.message,'ok'); loadAccount(true); }});
        return;
      }
      if (action === 'quote-pdf') {
        var eid = el.dataset.id;
        var enq = ((state.admin.records && state.admin.records.enquiries) || []).find(function (e) { return e.id === eid; })
          || ((state.account.activity && state.account.activity.enquiries) || []).find(function (e) { return e.id === eid; });
        downloadQuotePdf(enq);
        return;
      }
      if (action === 'ai-toggle') { aiChat.open = !aiChat.open; renderAiWidget(); return; }
      if (action === 'ai-chip') { aiAsk(el.dataset.q); return; }
      if (action === 'staff-mode') { state.staffMode = !state.staffMode; render(true); return; }
      if (action === 'auth-mode') { state.registerMode = !state.registerMode; render(true); return; }
      if (action === 'logout') { logout(el.dataset.role); return; }
      if (action === 'lang-set') { setLang(el.getAttribute('data-code')); return; }
      if (action === 'ccy-set') { setCcy(el.getAttribute('data-code')); return; }
      if (action === 'ccy-toggle') { var cw = $('#ccyWrap'); if (cw) cw.classList.toggle('open'); return; }
      if (action === 'close-modal') {
        if (e.target.closest('[data-stop]') && el === $('.modal-mask')) return;
        $('#modalRoot').innerHTML = ''; return;
      }
      if (action === 'about') { e.preventDefault(); $('#modalRoot').innerHTML = aboutModal(); return; }
      if (action === 'pd-fill-all' || action === 'pd-clear-qty') {
        var pid = el.dataset.id;
        var prod = state.products.filter(function (x) { return x.id === pid; })[0];
        if (prod) {
          var qty = action === 'pd-clear-qty' ? '' : String(Math.max(0, int(($('#pdBulkQty') || {}).value, 0)) || '');
          (prod.colors || []).forEach(function (col) {
            (col.sizes || []).forEach(function (sz) {
              if (Number(sz.stock || 0) > 0) state.pdQty[pid + ':' + col.code + ':' + sz.code] = qty;
            });
          });
          render(true);
        }
        return;
      }
      if (action === 'pd-colour') {
        var pid = el.dataset.product || (currentProduct() || {}).id;
        if (pid) {
          state.pdColor[pid] = el.dataset.code;
          state.pdImage[pid] = '';
          render(true);
        }
        return;
      }
      if (action === 'filter') {
        var zone = state.route.name === 'tail' ? 'tail' : 'regular';
        var key = el.getAttribute('data-key'), val = el.getAttribute('data-val');
        if (!val) delete state.filters[zone][key]; else state.filters[zone][key] = val;
        if (key === 'priceBand' && val) state.filters[zone][key] = val;
        render(true); return;
      }
      if (action === 'clear-filter') {
        state.filters[state.route.name === 'tail' ? 'tail' : 'regular'] = {};
        render(true); return;
      }
      if (action === 'pd-zoom') {
        var zoomImg = document.querySelector('.pd-main-img img');
        if (zoomImg && zoomImg.src) {
          var lb = document.createElement('div');
          lb.className = 'pd-lightbox';
          lb.innerHTML = '<img src="' + zoomImg.src + '" alt=""><button class="pd-lightbox-close" aria-label="Close">\u00d7</button>';
          lb.addEventListener('click', function () { lb.remove(); document.body.style.overflow = ''; });
          document.body.appendChild(lb);
          document.body.style.overflow = 'hidden';
        }
        return;
      }
      if (action === 'gallery-pick') {
        var galleryProduct = currentProduct();
        if (galleryProduct) {
          var pickedColor = el.getAttribute('data-color');
          var pickedFile = el.getAttribute('data-file');
          if (pickedColor) state.pdColor[galleryProduct.id] = pickedColor;
          state.pdImage[galleryProduct.id] = pickedFile || '';
        }
        render(true); return;
      }
      if (action === 'enquiry-add') {
        var p = state.products.filter(function (x) { return x.id === el.getAttribute('data-id'); })[0];
        addToEnquiry(p); return;
      }
      if (action === 'enq-remove') { removeEnquiryLine(int(el.getAttribute('data-i'), 0)); return; }
      if (action === 'enq-edit') { startEnquiryEdit(el.getAttribute('data-id')); return; }
      if (action === 'enq-edit-cancel') { cancelEnquiryEdit(); return; }
      if (action === 'clear-enquiry') { clearEnquiry(); return; }
      if (action === 'enquiry-submit') { submitEnquiry(); return; }
      if (action === 'sr-submit') {
        var desc = ($('#srDesc') || {}).value || '';
        if (desc.trim().length < 5) { toast(state.lang === 'zh' ? '请简单描述你想找的款式' : 'Please describe the style', 'warn'); return; }
        el.disabled = true;
        api('POST', '/api/style-requests', { description: desc, image: state.srImage || '', category: ($('#srCategory') || {}).value || '', qty: parseInt(($('#srQty') || {}).value, 10) || 0, targetPrice: ($('#srTargetPrice') || {}).value || '', whatsapp: ($('#srWhatsapp') || {}).value || '', lang: state.lang }).then(function (r) {
          el.disabled = false;
          if (r.status >= 400) { toast(r.data.message || '提交失败', 'warn'); return; }
          state.srImage = '';
          state.styleRequests = { list: [], loaded: false };
          toast(state.lang === 'zh' ? '已提交，我们会尽快找款并回复。' : 'Submitted — we will source it and reply soon.', 'ok');
          loadStyleRequests();
        }).catch(function () { el.disabled = false; });
        return;
      }
      if (action === 'sr-customer-reply') {
        var input = document.getElementById('srReply-' + el.dataset.id);
        var text = input ? input.value.trim() : '';
        if (!text) return;
        el.disabled = true;
        api('POST', '/api/style-requests/message', { id: el.dataset.id, text: text }).then(function (r) {
          el.disabled = false;
          if (r.status >= 400) { toast(r.data.message || '发送失败', 'warn'); return; }
          state.styleRequests.loaded = false;
          loadStyleRequests();
        }).catch(function () { el.disabled = false; });
        return;
      }
      if (action === 'sr-reply') {
        var rinput = document.getElementById('srAdminReply-' + el.dataset.id);
        var rtext = rinput ? rinput.value.trim() : '';
        if (!rtext) { toast('请输入回复内容', 'warn'); return; }
        adminAction('POST', '/api/admin/sourcing/reply', { id: el.dataset.id, text: rtext }, el).then(function (result) { if (result) loadAdmin(true); });
        return;
      }
      if (action === 'sr-status') {
        var body = { id: el.dataset.id, status: el.dataset.val };
        if (el.dataset.val === 'found') {
          var pinput = document.getElementById('srProduct-' + el.dataset.id);
          body.productId = pinput ? pinput.value.trim() : '';
          if (!body.productId) { toast('请先填写已上架款号', 'warn'); return; }
        }
        adminAction('POST', '/api/admin/sourcing/status', body, el).then(function (result) { if (result) loadAdmin(true); });
        return;
      }


      /* workbench */
      if (action === 'enquiry-trash') { state.admin.enquiryTrash = !state.admin.enquiryTrash; render(true); return; }
      if (action === 'enquiry-transition') {
        if (el.dataset.status === 'closed' && !window.confirm('关闭后，买家无法接受这条询盘的报价。确定关闭？')) return;
        adminAction('POST', '/api/admin/enquiries/status', {id:el.dataset.id,status:el.dataset.status}, el)
          .then(function (result) { if (result) loadAdmin(true); });
        return;
      }
      if (['product-archive','draft-archive','enquiry-archive'].includes(action)) {
        var restore = el.dataset.restore === 'true';
        var kind = action.split('-')[0];
        var label = {product:'商品',draft:'草稿',enquiry:'询盘'}[kind];
        var ids = el.dataset.id ? [el.dataset.id] : $$('[data-admin-' + kind + ']:checked').map(function (input) {return input.value;});
        if (!ids.length) { toast('请先选择' + label, 'warn'); return; }
        if (!restore && !window.confirm('删除选中的 ' + ids.length + ' 条' + label + '？删除后可恢复。')) return;
        var endpoint = {product:'/api/admin/products/archive',draft:'/api/assets/archive',enquiry:'/api/admin/enquiries/archive'}[kind];
        adminAction('POST', endpoint, {ids:ids,restore:restore}, el).then(function (result) {
          if (!result) return;
          return Promise.all([loadAll(), loadAdmin(true)]);
        });
        return;
      }
      if (action === 'admin-reload') { loadAdmin(true); return; }
      if (action === 'admin-edit') { adminEdit(el.dataset.id); return; }
      if (action === 'admin-batch-status') {
        var ids = $$('[data-admin-product]:checked[data-statusable]').map(function (input) { return input.value; });
        if (!ids.length) { toast('请先选择商品', 'warn'); return; }
        if (el.dataset.status === 'on_sale') {
          var zeroTail = (state.admin.records.products || []).filter(function (p) { return ids.indexOf(p.id) >= 0 && p.zone === 'tail' && !(p.totalStock > 0); });
          if (zeroTail.length) toast('注意：' + zeroTail.map(function (p) { return p.id; }).join('、') + ' 尾货库存为 0，上架后前台不展示', 'warn');
        }
        adminAction('POST', '/api/admin/products/status', { ids: ids, status: el.dataset.status }, el)
          .then(function (result) {
            if (result) return Promise.all([loadAll(), loadAdmin(true)]);
          });
        return;
      }
      if (action === 'staff-status' || action === 'staff-delete') {
        if (action === 'staff-delete' && !window.confirm('确定删除上货员账号「' + el.dataset.id + '」？')) return;
        el.disabled = true;
        api('POST', '/api/admin/staff/' + (action === 'staff-delete' ? 'delete' : 'status'), { username: el.dataset.id, disabled: el.dataset.disabled === '1' })
          .then(function (r) {
            if (r.status >= 400) throw new Error(r.data.message);
            state.admin.staffList = null;
            render(true);
          }).catch(function (err) { el.disabled = false; toast(String(err.message || err), 'warn'); });
        return;
      }
      if (action === 'product-featured') {
        el.disabled = true;
        var prod = (state.admin.records.products || []).find(function (p) { return p.id === el.dataset.id; });
        api('POST', '/api/admin/products/featured', { id: el.dataset.id, featured: !(prod && prod.featured) })
          .then(function (r) {
            if (r.status >= 400) throw new Error(r.data.message);
            return loadAdmin(true);
          }).then(function () { render(true); toast('主页主图已更新'); })
          .catch(function (err) { el.disabled = false; toast(String(err.message || err), 'warn'); });
        return;
      }
      if (action === 'product-status') {
        el.disabled = true;
        api('POST', '/api/admin/products/status', { id: el.dataset.id, status: el.dataset.status })
          .then(function (r) {
            if (r.status >= 400) throw new Error(r.data.message);
            return Promise.all([loadAll(), loadAdmin(true)]);
          }).then(function () { render(true); })
          .catch(function (err) { el.disabled = false; toast(String(err.message || err), 'warn'); });
        return;
      }
      if (action === 'type-open') {
        state.wb.typeOpen = !state.wb.typeOpen;
        render(true);
        return;
      }
      if (action === 'type-add') { typeAdd(); return; }
      if (action === 'type-group') { state.wb.typeGroup = el.dataset.group; state.wb.typeMsg = ''; render(true); return; }
      if (action === 'type-delete') {
        if (!window.confirm('确定删除类型「' + el.dataset.key + '」？')) return;
        api('POST', '/api/admin/taxonomy/delete', { group: el.dataset.group, key: el.dataset.key }).then(function (r) {
          if (r.status >= 400) throw new Error(r.data.message || '删除失败');
          state.taxonomy = r.data.taxonomy;
          toast('类型已删除', 'ok');
          render(true);
        }).catch(function (err) { toast(err.message, 'warn'); });
        return;
      }
      if (action === 'quick-add-type') {
        syncCreatorFieldsFromDOM();
        var grp = el.dataset.group;
        var grpNames = { category: '类目', color: '颜色', style: '风格', scene: '场景', fabric: '面料', size: '尺码' };
        var zhName = window.prompt('请输入新' + (grpNames[grp] || grp) + '名称（中文或英文）：');
        if (!zhName || !zhName.trim()) return;
        api('POST', '/api/taxonomy', { group: grp, labels: { zh: zhName.trim() } }).then(function (r) {
          if (r.status >= 400) throw new Error(r.data.message || '添加失败');
          state.taxonomy = r.data.taxonomy;
          if (r.data.item && grp !== 'color' && grp !== 'size') {
            state.wb.creator[grp] = r.data.item.key;
          }
          toast('已新增' + (grpNames[grp] || '') + '：' + zhName.trim(), 'ok');
          render(true);
        }).catch(function (err) { toast(err.message, 'warn'); });
        return;
      }
      if (action === 'ai-preset-local') {
        if ($('#aiBaseUrl')) $('#aiBaseUrl').value = 'http://127.0.0.1:8080/v1';
        if ($('#aiModel')) $('#aiModel').value = 'qwen-local';
        toast('已填入本地 llama-server 默认地址与模型别名，请点击保存模型设置', 'ok');
        return;
      }
      if (action === 'ai-test') {
        api('GET', '/api/admin/ai/test').then(function (r) {
          if (r.data && r.data.ok) {
            toast('连接成功！可用模型：' + ((r.data.models || []).join(', ') || r.data.model), 'ok');
          } else {
            toast('连接失败：' + ((r.data && r.data.error) || '请确认 llama-server 已在 127.0.0.1:8080 启动'), 'warn');
          }
        });
        return;
      }
      if (action === 'creator-toggle') { state.wb.creator.open = true; render(true); return; }
      if (action === 'creator-reset') {
        state.wb.creator = {
          open: true, zone: 'regular', gender: 'unisex', id: '', category: '', style: 'minimal', scene: 'daily', fabric: '',
          price: '', grade: 'A', reason: 'sample',
          title: { zh: '', en: '', es: '', fr: '' }, description: { zh: '', en: '', es: '', fr: '' },
          cover: null,
        colors: [{ code: 'black', images: [], mainIndex: 0, sizes: { S: 0, M: 10, L: 10, XL: 0 } }],
          autoAi: true, aiBusy: false, aiNote: '', saving: false
        };
        render(true); return;
      }
      if (action === 'creator-zone') {
        syncCreatorFieldsFromDOM();
        state.wb.creator.zone = el.dataset.zone;
        if (el.dataset.zone === 'tail' && state.wb.creator.colors.length > 1) {
          state.wb.creator.colors = [state.wb.creator.colors[0]];
        }
        render(true); return;
      }
      if (action === 'creator-add-color') {
        syncCreatorFieldsFromDOM();
        var used = state.wb.creator.colors.map(function (x) { return x.code; });
        var avail = ((state.taxonomy && state.taxonomy.color) || []).map(function (x) { return x.key; })
          .filter(function (k) { return used.indexOf(k) === -1; });
        state.wb.creator.colors.push({ code: avail[0] || 'white', images: [], mainIndex: 0, sizes: { S: 0, M: 10, L: 10, XL: 0 } });
        render(true); return;
      }
      if (action === 'creator-del-color') {
        syncCreatorFieldsFromDOM();
        state.wb.creator.colors.splice(int(el.dataset.ci, 0), 1);
        render(true); return;
      }
      if (action === 'creator-set-cover-from-color') {
        syncCreatorFieldsFromDOM();
        var ci = int(el.dataset.ci, 0), ii = int(el.dataset.ii, 0);
        var imgObj = state.wb.creator.colors[ci] && state.wb.creator.colors[ci].images[ii];
        if (imgObj) {
          state.wb.creator.cover = imgObj.url
            ? { url: imgObj.url, previewUrl: mediaUrl(imgObj.url) }
            : { colorIndex: ci, imageIndex: ii, previewUrl: imgObj.previewUrl };
          toast('已设为商品封面主图', 'ok');
          render(true);
        }
        return;
      }
      if (action === 'creator-clear-cover') {
        syncCreatorFieldsFromDOM();
        state.wb.creator.cover = null;
        render(true);
        return;
      }
      if (action === 'creator-set-main') {
        syncCreatorFieldsFromDOM();
        var ci = int(el.dataset.ci, 0), ii = int(el.dataset.ii, 0);
        if (state.wb.creator.colors[ci]) state.wb.creator.colors[ci].mainIndex = ii;
        render(true); return;
      }
      if (action === 'creator-del-img') {
        syncCreatorFieldsFromDOM();
        var ci = int(el.dataset.ci, 0), ii = int(el.dataset.ii, 0);
        var col = state.wb.creator.colors[ci];
        if (col) {
          col.images.splice(ii, 1);
          if (col.mainIndex >= col.images.length) col.mainIndex = Math.max(0, col.images.length - 1);
        }
        render(true); return;
      }
      if (action === 'creator-fill-stock') {
        syncCreatorFieldsFromDOM();
        var ci = int(el.dataset.ci, 0);
        var col = state.wb.creator.colors[ci];
        var qtyInput = el.parentElement ? el.parentElement.querySelector('[data-fill-qty]') : null;
        var fillQty = Math.max(1, Math.min(100000, int(qtyInput && qtyInput.value, 20)));
        if (col) {
          ((state.taxonomy && state.taxonomy.size) || [{key:'S'},{key:'M'},{key:'L'},{key:'XL'}]).forEach(function (sz) {
            col.sizes[sz.key] = fillQty;
          });
        }
        toast('已把各码库存填为 ' + fillQty + ' 件', 'ok');
        render(true); return;
      }
      if (action === 'creator-packshot') {
        generatePackshotForColor(int(el.dataset.ci, 0), el);
        return;
      }
      if (action === 'creator-detect-color') { detectCreatorColors(int(el.dataset.ci, 0), false); return; }
      if (action === 'creator-detect-all-colors') { detectCreatorColors(null, false); return; }
      if (action === 'creator-ai-gen') {
        runCreatorAi(false);
        return;
      }
      if (action === 'product-purge' || action === 'draft-purge' || action === 'enquiry-purge') {
        var kind = action.split('-')[0];
        var label = { product: '商品', draft: '草稿', enquiry: '询盘' }[kind];
        var ids = el.dataset.id ? [el.dataset.id] : $$('[data-admin-' + kind + ']:checked').map(function (inp) { return inp.value; });
        if (!ids.length) { toast('请先选择要彻底删除的' + label, 'warn'); return; }
        if (!window.confirm('彻底删除选中的 ' + ids.length + ' 条' + label + '？此操作不可恢复！')) return;
        var ep = { product: '/api/admin/products/purge', draft: '/api/assets/purge', enquiry: '/api/admin/enquiries/purge' }[kind];
        adminAction('POST', ep, { ids: ids }, el).then(function (res) {
          if (!res) return;
          toast('已彻底删除 ' + (res.purged || ids.length) + ' 条' + label, 'ok');
          return Promise.all([loadAll(), loadAdmin(true)]);
        });
        return;
      }
      if (action === 'draft-purge-all') {
        var allIds = (state.wb.archived || []).map(function (x) { return x.id; });
        if (!allIds.length) return;
        if (!window.confirm('确定清空回收站中的全部 ' + allIds.length + ' 条已删除草稿？此操作不可恢复！')) return;
        adminAction('POST', '/api/assets/purge', { ids: allIds }, el).then(function (res) {
          if (!res) return;
          toast('已清空全部已删除草稿', 'ok');
          return loadAdmin(true);
        });
        return;
      }
      if (action === 'creator-submit') {
        syncCreatorFieldsFromDOM();
        var cr = state.wb.creator;
        var publish = el.dataset.publish === 'true';
        var payload = {
          baseUpdatedAt: cr.baseUpdatedAt || '',
          id: cr.id,
          zone: cr.zone,
          gender: cr.gender || 'unisex',
          publish: publish,
          category: cr.category,
          style: cr.style,
          scene: cr.scene,
          fabric: cr.fabric,
          price: cr.price,
          grade: cr.grade,
          reason: cr.reason,
          visibility: cr.visibility || 'public',
          featured: !!cr.featured,
          priceVisibility: cr.priceVisibility || 'hidden',
          packRule: cr.packRule || 'free',
          minPerVariant: int(cr.minPerVariant, 5),
          priceTiers: String(cr.priceTiersText || '').split(/\n+/).map(function (line) {
            var parts = line.split(/[:：]/);
            return { minQty: int(parts[0], 0), price: parseFloat(parts[1]) || 0 };
          }).filter(function (x) { return x.minQty > 0 && x.price > 0; }),
          measurements: cr.measurements || '',
          materialNote: cr.materialNote || '',
          manufacturer: cr.manufacturer || '',
          leadTime: cr.leadTime || '',
          defectNote: cr.defectNote || '',
          title: cr.title,
          description: cr.description,
          coverImage: cr.cover ? (cr.cover.url ? { url: cr.cover.url } : (cr.cover.colorIndex != null ? { colorIndex: cr.cover.colorIndex, imageIndex: cr.cover.imageIndex } : { data: cr.cover.data })) : null,
          colors: cr.colors.map(function (col) {
            return {
              code: col.code,
              mainIndex: col.mainIndex,
              images: col.images.map(function (im) { return im.url ? { url: im.url } : { data: im.data, name: im.name }; }),
              sizes: Object.keys(col.sizes || {}).map(function (sz) { return { code: sz, stock: int(col.sizes[sz], 0) }; })
            };
          })
        };
        cr.saving = true; render(true);
        api('POST', '/api/admin/products/save', payload).then(function (r) {
          cr.saving = false;
          if (r.status >= 400) throw new Error(r.data.message || '保存失败');
          toast(r.data.message || '操作成功', 'ok');
          if (r.data.updatedAt) cr.baseUpdatedAt = r.data.updatedAt;
          if (publish) cr.editingStatus = 'on_sale';
          loadAll();
          if (publish) {
            state.wb.creator = {
              open: true, zone: 'regular', gender: 'unisex', id: '', category: '', style: 'minimal', scene: 'daily', fabric: '',
              price: '', grade: 'A', reason: 'sample',
              visibility: 'public', priceVisibility: 'hidden', packRule: 'free', minPerVariant: 5, priceTiersText: '', measurements: '', materialNote: '', leadTime: '', defectNote: '', manufacturer: '',
              title: { zh: '', en: '', es: '', fr: '' }, description: { zh: '', en: '', es: '', fr: '' },
              cover: null,
        colors: [{ code: 'black', images: [], mainIndex: 0, sizes: { S: 0, M: 10, L: 10, XL: 0 } }],
              autoAi: true, aiBusy: false, aiNote: '', saving: false
            };
          }
          render(true);
        }).catch(function (err) {
          cr.saving = false;
          toast(err.message, 'warn');
          render(true);
        });
        return;
      }
      if (action === 'order-filter-status') {
        state.admin.orderFilter.status = el.dataset.val || '';
        loadAdmin(true);
        return;
      }
      if (action === 'order-search') {
        state.admin.orderFilter.kind = ($('#orderKindFilter') || {}).value || '';
        state.admin.orderFilter.q = ($('#orderSearchInput') || {}).value || '';
        loadAdmin(true);
        return;
      }
      if (action === 'user-search') {
        state.admin.userFilter.status = ($('#userStatusFilter') || {}).value || '';
        state.admin.userFilter.q = ($('#userSearchInput') || {}).value || '';
        loadAdmin(true);
        return;
      }
      if (action === 'user-reset-pw-toggle') {
        var targetEmail = el.dataset.email || '';
        state.admin.userResetEmail = state.admin.userResetEmail === targetEmail ? '' : targetEmail;
        render(true);
        return;
      }
      if (action === 'user-toggle-status') {
        var nextStatus = el.dataset.status;
        var email = el.dataset.email;
        var tip = nextStatus === 'disabled' ? ('确定禁用用户 ' + email + '？禁用后该用户将被强制下线且无法登录。') : ('确定启用用户 ' + email + '？');
        if (!window.confirm(tip)) return;
        adminAction('POST', '/api/admin/users/status', { email: email, status: nextStatus }, el).then(function (res) {
          if (res) { toast(nextStatus === 'disabled' ? '用户已禁用' : '用户已启用', 'ok'); loadAdmin(true); }
        });
        return;
      }
      if (action === 'user-delete') {
        var delEmail = el.dataset.email;
        if (!window.confirm('确定删除用户 ' + delEmail + '？删除后该账号无法登录，但历史订单与询盘记录会保留。')) return;
        adminAction('POST', '/api/admin/users/delete', { email: delEmail }, el).then(function (res) {
          if (res) { toast('用户已删除', 'ok'); loadAdmin(true); }
        });
        return;
      }
      if (action === 'order-confirm') {
        adminAction('POST', '/api/admin/orders/confirm-order', { id: el.dataset.id }, el).then(function (res) {
          if (res) { toast('订单已确认，客户可进行付款', 'ok'); loadAdmin(true); }
        });
        return;
      }
      if (action === 'order-cancel' || action === 'order-complete' || action === 'order-refund') {
        var msg = {
          'order-cancel': '确定取消这笔待付款订单并释放锁定的库存？',
          'order-complete': '确认将订单标记为已完成？',
          'order-refund': '确认办理退款并将尾货恢复为在售状态？'
        }[action];
        if (!window.confirm(msg)) return;
        var ep = {
          'order-cancel': '/api/admin/orders/cancel',
          'order-complete': '/api/admin/orders/complete',
          'order-refund': '/api/admin/orders/refund'
        }[action];
        adminAction('POST', ep, { id: el.dataset.id, restock: true }, el).then(function (res) {
          if (res) { toast('订单状态已更新', 'ok'); loadAll(); loadAdmin(true); }
        });
        return;
      }
    });

    document.addEventListener('submit', function (e) {
      if (e.target.id === 'moqForm') {
        e.preventDefault();
        var moqForm = e.target;
        var moqError = moqForm.querySelector('.form-error');
        var minPieces = Number(new FormData(moqForm).get('minPieces'));
        if (!minPieces || minPieces < 1) { moqError.textContent = '请输入有效的件数'; return; }
        moqError.textContent = '';
        api('POST', '/api/admin/settings', { minPieces: minPieces }).then(function (r) {
          if (r.status >= 400) throw new Error(r.data.message || '保存失败');
          state.minPieces = Number(r.data.minPieces) || minPieces;
          toast('起订量已更新为 ' + state.minPieces + ' 件', 'ok');
          loadAdmin(true);
        }).catch(function (err) { moqError.textContent = err.message; });
        return;
      }
      if (e.target.id === 'contactForm') {
        e.preventDefault();
        var contactForm = e.target;
        var contactError = contactForm.querySelector('.form-error');
        var fd = new FormData(contactForm);
        contactError.textContent = '';
        api('POST', '/api/admin/settings', { contactEmail: String(fd.get('contactEmail') || '').trim(), whatsapp: String(fd.get('whatsapp') || '').trim() }).then(function (r) {
          if (r.status >= 400) throw new Error(r.data.message || '保存失败');
          state.contact = { email: r.data.contactEmail, whatsapp: r.data.whatsapp, whatsappDigits: String(r.data.whatsapp || '').replace(/\D/g, '') };
          applyContact();
          toast('联系方式已更新', 'ok');
          loadAdmin(true);
        }).catch(function (err) { contactError.textContent = err.message; });
        return;
      }
      if (e.target.id === 'bankForm') {
        e.preventDefault();
        var bankForm = e.target;
        var bankError = bankForm.querySelector('.form-error');
        var bfd = new FormData(bankForm);
        bankError.textContent = '';
        api('POST', '/api/admin/settings', { bankInstructions: String(bfd.get('bankInstructions') || '') }).then(function (r) {
          if (r.status >= 400) throw new Error(r.data.message || '保存失败');
          toast('收款信息已更新', 'ok');
          loadAdmin(true);
        }).catch(function (err) { bankError.textContent = err.message; });
        return;
      }
      if (e.target.id === 'aiForm') {
        e.preventDefault();
        var q = new FormData(e.target).get('q');
        e.target.reset();
        aiAsk(q);
        return;
      }
      if (e.target.id === 'createStaffForm') {
        e.preventDefault();
        var sf = e.target;
        var sfd = new FormData(sf);
        var serr = sf.querySelector('.form-error');
        serr.textContent = '';
        api('POST', '/api/admin/staff/create', { username: sfd.get('username'), password: sfd.get('password') }).then(function (r) {
          if (r.status >= 400) throw new Error(r.data.message || '创建失败');
          toast('上货员已创建', 'ok');
          state.admin.staffList = null;
          sf.reset();
          render(true);
        }).catch(function (err) { serr.textContent = err.message; });
        return;
      }
      if (e.target.id === 'createUserForm') {
        e.preventDefault();
        var cf = e.target;
        var fd = new FormData(cf);
        var cerr = cf.querySelector('.form-error');
        var pw = fd.get('password');
        if (pw !== fd.get('confirmPassword')) { cerr.textContent = '两次输入的密码不一致'; return; }
        cerr.textContent = '';
        api('POST', '/api/admin/users/create', { email: fd.get('email'), password: pw }).then(function (r) {
          if (r.status >= 400) throw new Error(r.data.message || '创建失败');
          toast('用户已创建：' + r.data.email, 'ok');
          cf.reset();
          loadAdmin(true);
        }).catch(function (err) { cerr.textContent = err.message; });
        return;
      }
      if (e.target.dataset.userResetForm) {
        e.preventDefault();
        var rf = e.target;
        var rfd = new FormData(rf);
        var rerr = rf.querySelector('.form-error');
        var rpw = rfd.get('password');
        if (rpw !== rfd.get('confirmPassword')) { rerr.textContent = '两次输入的密码不一致'; return; }
        rerr.textContent = '';
        api('POST', '/api/admin/users/password', { email: rf.dataset.userResetForm, password: rpw }).then(function (r) {
          if (r.status >= 400) throw new Error(r.data.message || '重置失败');
          toast('已重置密码：' + r.data.email, 'ok');
          state.admin.userResetEmail = '';
          loadAdmin(true);
        }).catch(function (err) { rerr.textContent = err.message; });
        return;
      }
      if (e.target.id === 'authForm' || e.target.id === 'passwordForm') {
        e.preventDefault();
        submitAuth(e.target);
      }
      if (e.target.dataset.searchZone) {
        e.preventDefault();
        state.filters[e.target.dataset.searchZone].query = new FormData(e.target).get('query');
        render(true); return;
      }
      if (e.target.dataset.custMsg) {
        e.preventDefault();
        var eid = e.target.dataset.custMsg;
        var text = (e.target.elements.text && e.target.elements.text.value || '').trim();
        if (!text) return;
        api('POST', '/api/customer/enquiry/message', { id: eid, text: text }).then(function (r) {
          if (r.status >= 400) throw new Error(r.data.message || '发送失败');
          toast('已发送给商家', 'ok');
          loadAccount(true);
        }).catch(function (err) { toast(err.message, 'warn'); });
        return;
      }
      if (e.target.dataset.commerce) { e.preventDefault(); submitCommerceAdmin(e.target); return; }
      if (e.target.id === 'listingAiForm') {
        e.preventDefault();
        var aiForm = e.target;
        var fields = new FormData(aiForm);
        var aiStatus = aiForm.querySelector('[role="status"]');
        api('POST', '/api/assets/ai', Object.fromEntries(fields)).then(function (r) {
          if (r.status >= 400 || !r.data.configured) throw new Error(r.data.message || '请检查模型名称和 API 密钥');
          state.wb.ai = r.data;
          aiForm.elements.apiKey.value = '';
          render(true);
          toast('视觉模型设置已应用，可运行文案生成。', 'ok');
        }).catch(function (err) { aiStatus.textContent = err.message; });
      }
    });

    document.addEventListener('change', function (e) {
      if (e.target.id === 'srImageFile') {
        var sf = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!sf) return;
        fileToDataUrl(sf).then(function (dataUrl) { state.srImage = dataUrl; render(true); }).catch(function (err) { toast(err.message, 'warn'); });
        return;
      }

      if (e.target.id === 'crAutoAi') {
        state.wb.creator.autoAi = e.target.checked;
        return;
      }
      if (e.target.id === 'crFastAi') {
        state.wb.creator.fastAi = e.target.checked;
        return;
      }
      if (e.target.id === 'crCoverUpload') {
        syncCreatorFieldsFromDOM();
        var f = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!f) return;
        fileToDataUrl(f).then(function (dataUrl) {
          state.wb.creator.cover = { name: f.name, data: dataUrl, previewUrl: dataUrl };
          toast('已选择商品封面图', 'ok');
          render(true);
        }).catch(function (err) { toast(err.message, 'warn'); });
        return;
      }
      if (e.target.matches('[data-creator-upload]')) {
        var ci = int(e.target.dataset.ci, 0);
        var files = Array.prototype.slice.call(e.target.files || []);
        e.target.value = '';
        handleCreatorFiles(ci, files);
        return;
      }
      if (e.target.matches('[data-creator-color]')) {
        syncCreatorFieldsFromDOM();
        var ci = int(e.target.dataset.ci, 0);
        if (state.wb.creator.colors[ci]) state.wb.creator.colors[ci].code = e.target.value;
        render(true);
        return;
      }
      if (e.target.matches('[data-creator-stock]')) {
        var ci = int(e.target.dataset.ci, 0), sz = e.target.dataset.size;
        if (state.wb.creator.colors[ci]) state.wb.creator.colors[ci].sizes[sz] = Math.max(0, int(e.target.value, 0));
        return;
      }
      if (e.target.matches('[data-enquiry-status]')) {
        var select = e.target;
        adminAction('POST', '/api/admin/enquiries/status', { id: select.dataset.enquiryStatus, status: select.value }, select)
          .then(function (result) {
            if (!result || state.route.param !== 'enquiries') return;
            var record = (state.admin.records.enquiries || []).find(function (item) { return item.id === result.id; });
            if (record) record.status = result.status;
          });
        return;
      }
      if (e.target.id === 'wbSelectAll') {
        $$('[data-admin-product]').forEach(function (input) { input.checked = e.target.checked; });
        return;
      }
      if (e.target.matches('[data-admin-product]')) {
        var options = $$('[data-admin-product]');
        var selected = options.filter(function (input) { return input.checked; }).length;
        $('#wbSelectAll').checked = selected === options.length;
        $('#wbSelectAll').indeterminate = selected > 0 && selected < options.length;
        return;
      }
      if (e.target.id === 'wbStatus' || e.target.id === 'wbZone' || e.target.id === 'wbGender') {
        var mapKey = { wbStatus: 'productStatus', wbZone: 'productZone', wbGender: 'productGender' }[e.target.id];
        state.wb[mapKey] = e.target.value;
        refreshManagedRows();
      }
      if (e.target.matches && e.target.matches('[data-action="sort"]')) {
        state.sort[state.route.name === 'tail' ? 'tail' : 'regular'] = e.target.value;
        render(true); return;
      }
      if (e.target.matches && e.target.matches('[data-action="enq-qty"]')) {
        var idx = int(e.target.dataset.i, -1);
        var val = Math.max(1, int(e.target.value, 1));
        if (state.enquiry[idx]) {
          captureEnquiryContact();
          state.enquiry[idx].qty = val;
          saveEnquiry();
          render(true);
        }
        return;
      }
      if (e.target.matches && e.target.matches('[data-qty]')) {
        var prod = currentProduct();
        if (!prod) return;
        var k = prod.id + ':' + e.target.getAttribute('data-color') + ':' + e.target.getAttribute('data-size');
        state.pdQty[k] = int(e.target.value, 0);
      }
    });
    document.addEventListener('input', function (e) {
      if (e.target.id === 'wbSearch') {
        state.wb.query = e.target.value;
        refreshManagedRows();
      }
      if (e.target.matches && e.target.matches('[data-qty]')) {
        var prod = currentProduct();
        if (!prod) return;
        var k = prod.id + ':' + e.target.getAttribute('data-color') + ':' + e.target.getAttribute('data-size');
        state.pdQty[k] = int(e.target.value, 0);
      }
    });
    document.addEventListener('dragover', function (e) {
      if (e.target.closest && e.target.closest('[data-drop-ci]')) e.preventDefault();
    });
    document.addEventListener('drop', function (e) {
      var zone = e.target.closest && e.target.closest('[data-drop-ci]');
      if (!zone) return;
      e.preventDefault();
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        handleCreatorFiles(int(zone.dataset.dropCi, 0), e.dataTransfer.files);
      }
    });
    document.addEventListener('paste', function (e) {
      if (state.route.name !== 'admin' || state.route.param !== 'upload') return;
      var items = (e.clipboardData && e.clipboardData.items) || [];
      var files = [];
      for (var i = 0; i < items.length; i++) {
        if (items[i].kind === 'file' && /^image\//i.test(items[i].type)) {
          var f = items[i].getAsFile();
          if (f) files.push(f);
        }
      }
      if (files.length) {
        e.preventDefault();
        handleCreatorFiles(0, files);
      }
    });
  }

  function aboutModal() {
    return '<div class="modal-mask" data-action="close-modal"><div class="modal" data-stop="1">' +
      '<h2 class="display">OFFCUT</h2><p>' + esc(t('modals.about.p1')) + '</p>' +
      '<div class="modal-actions"><button class="btn btn-sm" data-action="close-modal">' + esc(t('common.close')) + '</button></div></div></div>';
  }

  boot();
})();
