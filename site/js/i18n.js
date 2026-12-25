/* OFFCUT — i18n dictionary
   Four languages, one language on screen at a time. No mixed-language UI.
   Every language object has the same shape; missing keys fall back to English.
   Usage: I18N.get(lang, 'home.titleA', {n: 50})
*/
(function () {
  'use strict';

  var D = {
    en: {
      guest: { bannerTitle: 'Showing {shown} of {total} styles', bannerSub: 'Register a free buyer account to see the full range, wholesale prices and tier pricing.', ctaRegister: 'Register free', ctaLogin: 'Sign in' },
      langName: 'English',
      nav: { home: 'HOME', collection: 'COLLECTION', deadstock: 'DEADSTOCK', workbench: 'WORKBENCH', notifications: 'NOTIFICATIONS' },
      announce: ['CURATED DEADSTOCK', 'MINIMUM ORDER 50 PIECES', 'ONE OF EACH', 'EST. 2026'],
      mode: { connecting: 'CONNECTING…', api: 'API CONNECTED', demo: 'OFFLINE MODE' },
      header: { selection: 'SELECTION', language: 'LANGUAGE' },
      common: {
        all: 'ALL', viewAll: 'VIEW ALL', clearFilters: 'CLEAR FILTERS', backHome: 'BACK HOME',
        close: 'CLOSE', remove: 'REMOVE', continue: 'CONTINUE', oneOfOne: '1 OF 1'
      },
      footer: {
        shop: 'SHOP', info: 'INFO', contact: 'CONTACT',
        deadstock: 'Deadstock', collection: 'Collection', selection: 'Your selection',
        workbench: 'Workbench', order: 'Order & MOQ', about: 'About', shipping: 'Shipping & Returns',
        whatsapp: 'WhatsApp / WeChat', email: 'hello@offcut.studio',
        note: 'Every piece is listed with its reason, condition grade and flat measurements. We do not sell unauthorised branded goods.',
        copyright: '© 2026 OFFCUT', visits: 'Visits', moq: 'MINIMUM ORDER {n} PIECES'
      },
      home: { terms: 'Mixed small-batch wholesale · Flexible minimums · EXW factory pricing · Fastest quote on WhatsApp',
        eyebrow: 'Curated deadstock · Est. 2026',
        scroll: 'SCROLL',
        titleA: 'The pieces', titleB: 'nobody', titleC: 'kept.',
        lead: 'Unconventional cuts, discontinued sizes, samples and the last unit of a run. Selected one by one, graded and measured, listed exactly as they are.',
        ctaPrimary: 'SHOP DEADSTOCK', ctaSecondary: 'VIEW COLLECTION',
        metaPieces: 'One-of-a-kind', metaMin: 'Minimum order', metaEach: 'Of each',
        entry1: { index: '01 / DEADSTOCK', title: 'One of each.', sub: 'DEADSTOCK',
          text: 'Hand-picked deadstock, one piece per style. Filter by category, size and grade, then build a selection of {n} pieces or more.', cta: 'EXPLORE DEADSTOCK' },
        entry2: { index: '02 / COLLECTION', title: 'Always available.', sub: 'COLLECTION',
          text: 'Core styles with full size runs, available to reorder. Prices on request — send an enquiry for terms.', cta: 'VIEW COLLECTION' },
        latestEyebrow: 'Just in', latestTitle: 'Latest arrivals'
      },
      list: {
        tail: { flag: 'DEADSTOCK · ONE OF EACH', title: 'Deadstock',
          lead: 'One-of-a-kind pieces, each listed with its reason, condition grade and flat measurements. Build a selection and order from {n} pieces.' },
        regular: { flag: 'COLLECTION · ALWAYS AVAILABLE', title: 'Collection',
          lead: 'Core styles with full size runs, available to reorder. Prices on request — send an enquiry for terms.' },
        moqStrong: 'MINIMUM {n} PIECES', moqSpan: 'YOU HAVE {c} / {n} SELECTED',
        filters: { category: 'CATEGORY', style: 'STYLE', occasion: 'OCCASION', size: 'SIZE', grade: 'GRADE', reason: 'REASON', price: 'PRICE' },
        countTail: 'PIECES · ONE OF EACH', countRegular: 'PIECES · ALWAYS AVAILABLE',
        sort: { newest: 'LATEST', priceAsc: 'PRICE · LOW TO HIGH', priceDesc: 'PRICE · HIGH TO LOW' },
        emptyTitle: 'Nothing matches', emptyText: 'Clear the filters or try another combination.'
      },
      card: { loginPrice: 'WHOLESALE PRICE AFTER SIGN-IN', add: '+ ADD', added: '✓ ADDED', enquire: 'ENQUIRE', onePiece: 'ONE PIECE',
        collection: 'COLLECTION', priceOnRequest: 'PRICE ON REQUEST', originalRetail: 'ORIGINAL RETAIL' },
      product: { loginPrice: 'Wholesale price after sign-in', loginPriceHint: 'Register a buyer account to see wholesale pricing and the full range.', tierTitle: 'Tier pricing (EXW)', pcs: 'pcs', freePackHint: 'Mixed wholesale: pick any colours and sizes, at least {n} pcs per size. Order minimum {m} pcs across styles.', waAsk: 'Ask on WhatsApp', waAskText: 'Hi OFFCUT, I would like a quote for {id} ({title}). Please share EXW pricing and lead time.',
        home: 'HOME', back: 'BACK TO DEADSTOCK', photo: 'PHOTO', outline: 'OUTLINE',
        condition: 'Condition note', details: 'Piece details', info: 'Product information',
        priceOnRequest: 'PRICE ON REQUEST', originalRetail: 'ORIGINAL RETAIL', originalUnknown: 'ORIGINAL RETAIL UNKNOWN',
        add: '+ ADD TO SELECTION', remove: '✓ REMOVE FROM SELECTION', viewSelection: 'VIEW SELECTION ({n})',
        enquire: 'SEND ENQUIRY',
        sold: 'This piece is no longer available. Each deadstock item exists once.',
        buyNoteTail: 'A minimum of {n} pieces is required to place an order. Once payment is confirmed, every piece in the order is delisted automatically.',
        buyNoteRegular: 'Collection pieces are quoted on request, with full size runs and repeat availability.',
        availability1: '1 PIECE', availabilityN: '{n} PIECES',
        table: { styleNo: 'STYLE NO.', reason: 'REASON', grade: 'GRADE', size: 'SIZE',
          measurements: 'MEASUREMENTS', colour: 'COLOUR', listed: 'LISTED', availability: 'AVAILABILITY' },
        thumbs: ['FRONT', 'BACK', 'DETAIL', 'LABEL', 'OUTLINE']
      },
      selection: {
        eyebrow: 'Your selection', title: 'Selection',
        lead: 'Build a mixed selection of one-of-a-kind pieces. Minimum order {n} pieces.',
        progressLabel: 'PIECES SELECTED', ready: 'Minimum reached — ready to place your order.',
        needMore: 'Add {n} more pieces to reach the minimum order.',
        estimatedTotal: 'ESTIMATED TOTAL', pieces: '{n} PIECES', shipping: 'SHIPPING CALCULATED SEPARATELY',
        emptyTitle: 'Your selection is empty', emptyText: 'Pick pieces from the deadstock section; {n} are needed to place an order.',
        continue: 'CONTINUE SELECTING', proceed: 'PROCEED TO ORDER →', clearAll: 'CLEAR ALL', min: 'MINIMUM {n} PIECES'
      },
      checkout: {
        eyebrow: 'Checkout', notReadyTitle: 'Not ready yet', notReadyLead: 'Your selection needs {n} pieces; you have {c} so far.',
        title: 'Confirm order', lead: '{c} deadstock pieces · minimum {n}',
        steps: ['1 · SELECT {n}+', '2 · LOCK & PAY', '3 · AUTO DELIST'],
        pieces: 'PIECES', minimum: 'MINIMUM ORDER', shipping: 'SHIPPING', calculated: 'CALCULATED SEPARATELY',
        total: 'TOTAL', note: 'Supports Stripe, PayPal, or bank transfer. Once payment is verified, all one-off items in the order are automatically delisted.',
        pay: 'CONFIRM & PAY', back: 'BACK TO SELECTION', processing: 'PROCESSING…'
      },
      workbench: {
        eyebrow: 'Workbench · Internal', title: 'Upload pipeline',
        lead: 'Refresh the nested folders, auto-number and recognise each image, edit what has not been edited, then publish the finished ones to the storefront. Both deadstock and collection follow the same flow.',
        toolbar: { refresh: 'REFRESH SCAN', edit: 'EDIT UNEDITED', publish: 'PUBLISH SELECTED', reset: 'RESET DATA', selectAll: 'SELECT ALL', clear: 'CLEAR' },
        treeTitle: 'Folder tree', treeHint: 'Each folder level is a category. The top level sets the zone.',
        gridTitle: 'Assets', gridHint: 'Select edited images to publish.',
        status: { raw: 'RAW', edited: 'EDITED', published: 'LIVE' },
        statusHint: { raw: 'Not edited', edited: 'Ready to publish', published: 'On the storefront' },
        filters: { all: 'ALL', raw: 'UNEDITED', edited: 'EDITED', published: 'PUBLISHED' },
        stats: { total: 'TOTAL', raw: 'UNEDITED', edited: 'READY', published: 'LIVE' },
        asset: { no: 'NO.', folder: 'FOLDER', recognised: 'RECOGNISED', category: 'CATEGORY', none: '—', select: 'SELECT' },
        logTitle: 'Activity log', logHint: 'Scanning, editing, publishing, orders and delisting are all recorded.', logEmpty: 'No activity yet. Run a scan to begin.',
        logCols: { time: 'TIME', event: 'EVENT', ref: 'STYLE / ORDER', detail: 'DETAIL' },
        cfgTitle: 'Default parameters', cfgHint: 'From pipeline/config.json; a sidecar JSON can override any single piece.',
        cfg: [
          { k: 'WATCH FOLDER', v: 'pipeline/inbox/' }, { k: 'COMFYUI', v: 'http://127.0.0.1:8188' },
          { k: 'CANVAS', v: '1200 × 1600 · WHITE' }, { k: 'WATERMARK', v: 'BOTTOM RIGHT · ON' },
          { k: 'DEFAULT CATEGORY', v: 'OUTERWEAR' }, { k: 'DEFAULT GRADE', v: 'B' },
          { k: 'MINIMUM ORDER', v: '{n} PIECES' }, { k: 'MARKUP', v: '3.2 × COST' },
          { k: 'PUBLISH TARGET', v: 'LOCAL API' }, { k: 'REQUIRED CHECK', v: 'MISSING FIELDS → DRAFT' }
        ],
        msg: { refreshOk: 'Scan complete · {n} assets', editOk: 'Edited {n} images', publishOk: 'Published {n} pieces',
          noSelection: 'Select edited assets first', noRaw: 'Nothing to edit', resetOk: 'Demo data restored',
          apiOnly: 'This action requires the local API server', selectFolder: 'SELECT FOLDER' }
      },
      modals: {
        about: { title: 'OFFCUT',
          p1: 'Curated deadstock, piece by piece. OFFCUT collects the pieces mainstream racks leave behind — discontinued sizes, past-season cuts, samples and final units — and lists each one with its reason, condition grade and flat measurements.',
          p2: 'Deadstock is ordered from {n} pieces, one of each. The collection has full size runs, is available to reorder, and is quoted on request.',
          p3: 'This is a working prototype. Field specifications live in the docs/ folder.' },
        enquire: { title: 'Enquiries', lead: 'For collection pieces, size runs and wholesale terms, reach us directly.',
          whatsapp: 'WHATSAPP / WECHAT', email: 'EMAIL', hours: 'HOURS', hoursVal: 'MON–SAT · 10:00–19:00' }
      },
      toast: {
        added: 'Added · {c} / {n}', needMore: 'Added · {left} more to reach minimum', ready: 'Minimum reached · ready to order',
        removed: 'Removed · {c} / {n}', cleared: 'Selection cleared',
        published: 'Published {n} pieces', reset: 'Demo data restored',
        payOk: 'ORDER CONFIRMED · {n} PIECES DELISTED', payFail: 'Payment failed: {msg}'
      },
      enums: {
        category: { shirts: 'CHEMISES', tshirts: 'T-SHIRTS', tops: 'TOPS ET DÉBARDEURS', knitwear: 'MAILLE', hoodies: 'SWEATS', jackets: 'VESTES', blazers: 'BLAZERS', trenches: 'TRENCHS', outerwear: 'VÊTEMENTS D’EXTÉRIEUR', leather_jackets: 'VESTES EN CUIR', trousers: 'PANTALONS', jeans: 'JEANS', shorts: 'SHORTS', skirts: 'JUPES', dresses: 'ROBES', sets: 'ENSEMBLES', jumpsuits: 'COMBINAISONS', activewear: 'VÊTEMENTS DE SPORT', loungewear: 'VÊTEMENTS D’INTÉRIEUR', underwear: 'SOUS-VÊTEMENTS', swimwear: 'MAILLOTS DE BAIN', accessories: 'ACCESSOIRES' },
        style: { minimal: 'MINIMAL', vintage: 'VINTAGE', utility: 'UTILITY', workwear: 'WORKWEAR', casual: 'CASUAL', classic: 'CLASSIC', oversize: 'OVERSIZE', sport: 'SPORT',
          romantic: 'ROMANTIC', street: 'STREET', outdoor: 'OUTDOOR' },
        scene: { work: 'WORK', daily: 'DAILY', resort: 'RESORT', occasion: 'OCCASION', home: 'HOME', active: 'ACTIVE' },
        reason: { broken_sizes: 'BROKEN SIZES', past_season: 'PAST SEASON', sample: 'SAMPLE',
          overstock: 'OVERSTOCK', minor_flaw: 'MINOR FLAW', store_pull: 'STORE PULL' },
        grade: { A: 'GRADE A', B: 'GRADE B', C: 'GRADE C' },
        sizeCode: { S: 'S', M: 'M', L: 'L', XL: 'XL', ONE: 'ONE SIZE', MULTI: 'MULTI SIZE' },
        color: { white: 'Blanc', ivory: 'Ivoire', black: 'Noir', navy: 'Bleu marine', indigo: 'Indigo', light_grey: 'Gris clair', stone_grey: 'Gris pierre', fog_grey: 'Gris brume', oat: 'Avoine', sand: 'Sable', wheat: 'Blé', caramel: 'Caramel', brick_red: 'Rouge brique', deep_green: 'Vert profond', pale_apricot: 'Abricot pâle', red: 'Rouge', blue: 'Bleu', green: 'Vert', pink: 'Rose', yellow: 'Jaune', purple: 'Violet', brown: 'Marron', beige: 'Beige', grey: 'Gris', multicolor: 'Multicolore' },
          fabric: { cotton_blend: 'Coton mélangé', nylon: 'Nylon', cotton: 'Coton', linen_blend: 'Lin mélangé', wool_blend: 'Laine mélangée', twill: 'Serge', denim: 'Denim', knit_cotton: 'Jersey coton', tencel: 'Tencel', tweed: 'Tweed', corduroy: 'Velours côtelé', acetate: 'Acétate', silk_blend: 'Soie mélangée', chiffon: 'Mousseline', brushed: 'Gratte', fleece: 'Polaire', leather: 'Cuir', faux_leather: 'Similicuir' },
          fabric: { cotton_blend: 'Algodón mezclado', nylon: 'Nailon', cotton: 'Algodón', linen_blend: 'Lino', wool_blend: 'Lana', twill: 'Sarga', denim: 'Denim', knit_cotton: 'Punto de algodón', tencel: 'Tencel', tweed: 'Tweed', corduroy: 'Pana', acetate: 'Acetato', silk_blend: 'Seda', chiffon: 'Gasa', brushed: 'Cepillado', fleece: 'Polar', leather: 'Cuero', faux_leather: 'Cuero sintético' },
          fabric: { cotton_blend: '棉混纺', nylon: '锦纶', cotton: '棉', linen_blend: '亚麻混纺', wool_blend: '羊毛混纺', twill: '斜纹', denim: '牛仔布', knit_cotton: '针织棉', tencel: '天丝', tweed: '粗花呢', corduroy: '灯芯绒', acetate: '醋酸', silk_blend: '真丝混纺', chiffon: '雪纺', brushed: '磨毛', fleece: '加绒', leather: '真皮', faux_leather: '仿皮' },
          fabric: { cotton_blend: 'Cotton blend', nylon: 'Nylon', cotton: 'Cotton', linen_blend: 'Linen blend', wool_blend: 'Wool blend', twill: 'Twill', denim: 'Denim', knit_cotton: 'Knit cotton', tencel: 'Tencel', tweed: 'Tweed', corduroy: 'Corduroy', acetate: 'Acetate', silk_blend: 'Silk blend', chiffon: 'Chiffon', brushed: 'Brushed', fleece: 'Fleece', leather: 'Leather', faux_leather: 'Faux leather' },
        measurement: { shoulder: 'Shoulder', chest: 'Chest', length: 'Length', sleeve: 'Sleeve',
          waist: 'Waist', hip: 'Hip', inseam: 'Inseam', hem: 'Hem', width: 'Width', height: 'Height', depth: 'Depth' },
        tag: { new_arrival: 'NEW IN', one_of_a_kind: 'ONE OF A KIND', core: 'CORE STYLE' },
        defect: { A: 'No visible flaws.', B: 'Slight loose threads or press marks, not visible when worn.',
          C: 'Visible flaw, marked in the detail image.' },
        folder: { deadstock: 'Deadstock', collection: 'Collection', outerwear: 'Outerwear', coats: 'Coats',
          dresses: 'Dresses', knitwear: 'Knitwear', shirts: 'Shirts', trousers: 'Trousers', skirts: 'Skirts',
          blazers: 'Blazers', trenches: 'Trenches', accessories: 'Accessories', jackets: 'Jackets', tops: 'Tops' }
      }
    },

    zh: {
      guest: { bannerTitle: '当前展示 {shown} 款，共 {total} 款在售', bannerSub: '免费注册买家账号，即可查看全部款式、批发价与阶梯价。', ctaRegister: '免费注册', ctaLogin: '登录' },
      langName: '简体中文',
      nav: { home: '首页', collection: '正价系列', deadstock: '尾货选货', workbench: '工作台', notifications: '通知' },
      announce: ['精选尾货', '50 件起订', '每件仅一件', '创立于 2026'],
      mode: { connecting: '连接中…', api: '接口已连接', demo: '离线浏览' },
      header: { selection: '选货篮', language: '语言' },
      common: {
        all: '全部', viewAll: '查看全部', clearFilters: '清空筛选', backHome: '返回首页',
        close: '关闭', remove: '移除', continue: '继续', oneOfOne: '仅此一件'
      },
      footer: {
        shop: '选购', info: '信息', contact: '联系',
        deadstock: '尾货选货', collection: '正价系列', selection: '我的选货篮',
        workbench: '工作台', order: '订单与起订', about: '关于我们', shipping: '发货与售后',
        whatsapp: '微信 / WhatsApp', email: 'hello@offcut.studio',
        note: '每件商品均标注尾货成因、瑕疵等级与平铺实测尺寸；不销售未授权品牌商品。',
        copyright: '© 2026 OFFCUT', visits: '访问量', moq: '尾货 {n} 件起订'
      },
      home: { terms: '服装散批 · 多款混批灵活起订 · EXW 出厂价 · WhatsApp 快速报价',
        eyebrow: '精选尾货 · 创立于 2026',
        scroll: '向下滚动',
        titleA: '那些', titleB: '没人留下', titleC: '的衣服。',
        lead: '非常规版型、断码、样衣与季末最后一件。逐件挑选、逐件定级实测，如实呈现，不修饰也不隐瞒。',
        ctaPrimary: '选购尾货', ctaSecondary: '查看正价系列',
        metaPieces: '在售孤品', metaMin: '最低起订', metaEach: '每件仅一件',
        entry1: { index: '01 / 尾货选货', title: '每件只有一件。', sub: '尾货孤品区',
          text: '逐件挑选的尾货，每款仅一件。按品类、风格、尺码与等级筛选，选满 {n} 件即可提交订单。', cta: '进入尾货区' },
        entry2: { index: '02 / 正价系列', title: '稳定在售。', sub: '正价系列',
          text: '尺码齐、可复购的常规款。价格面议，欢迎询盘洽谈合作条件。', cta: '查看系列' },
        latestEyebrow: '最新上架', latestTitle: '刚刚到货'
      },
      list: {
        tail: { flag: '尾货选货 · 每件仅一件', title: '尾货选货',
          lead: '每件只有一件的孤品，均标注成因、瑕疵等级与平铺实测尺寸。按多维筛选后加入选货篮，选满 {n} 件提交订单。' },
        regular: { flag: '正价系列 · 稳定在售', title: '正价系列',
          lead: '尺码齐、可复购的常规款。价格面议，欢迎询盘洽谈合作条件。' },
        moqStrong: '最低 {n} 件起', moqSpan: '已选 {c} / {n} 件',
        filters: { category: '品类', style: '风格', occasion: '场景', size: '尺码', grade: '等级', reason: '成因', price: '价格' },
        countTail: '件 · 每件仅一件', countRegular: '件 · 稳定在售',
        sort: { newest: '最新上架', priceAsc: '价格 · 从低到高', priceDesc: '价格 · 从高到低' },
        emptyTitle: '没有匹配的商品', emptyText: '清空筛选，或换一个维度组合试试。'
      },
      card: { loginPrice: '登录查看批发价', add: '+ 加入', added: '✓ 已加入', enquire: '询盘', onePiece: '仅此一件',
        collection: '正价系列', priceOnRequest: '价格面议', originalRetail: '原零售价' },
      product: { loginPrice: '登录后查看批发价', loginPriceHint: '注册买家账号后可查看批发价、阶梯价与全部款式。', tierTitle: '阶梯价（EXW）', pcs: '件', freePackHint: '散批自由选码：颜色尺码任意搭配，每码至少 {n} 件；整单 {m} 件起，可多款混批。', waAsk: 'WhatsApp 问这款', waAskText: '你好 OFFCUT，我想询价 {id}（{title}），请发 EXW 价格和交期。',
        home: '首页', back: '返回尾货区', photo: '实拍', outline: '轮廓图',
        condition: '瑕疵说明', details: '商品信息', info: '商品信息',
        priceOnRequest: '价格面议', originalRetail: '原零售价', originalUnknown: '原零售价不详',
        add: '+ 加入选货篮', remove: '✓ 从选货篮移除', viewSelection: '查看选货篮（{n}）',
        enquire: '发送询盘',
        sold: '这件已被挑走。尾货每件只存在一次。',
        buyNoteTail: '尾货满 {n} 件方可提交订单；支付成功后，本单全部商品由服务端回调自动下架。',
        buyNoteRegular: '正价系列按询盘报价，尺码齐、可复购。',
        availability1: '1 件', availabilityN: '{n} 件',
        table: { styleNo: '款号', reason: '尾货成因', grade: '瑕疵等级', size: '尺码',
          measurements: '平铺尺寸', colour: '颜色', listed: '上架日期', availability: '库存' },
        thumbs: ['正面', '背面', '细节', '标签', '轮廓图']
      },
      selection: {
        eyebrow: '我的选货篮', title: '选货篮',
        lead: '把一件件的孤品组合成你的选货单。最低起订 {n} 件。',
        progressLabel: '已选件数', ready: '已满足起订量，可以提交订单。',
        needMore: '再加 {n} 件即可达到最低起订量。',
        estimatedTotal: '预估金额', pieces: '{n} 件', shipping: '运费另计',
        emptyTitle: '选货篮是空的', emptyText: '去尾货区逐件挑选，满 {n} 件即可提交订单。',
        continue: '继续挑选', proceed: '提交订单 →', clearAll: '清空全部', min: '满 {n} 件起订'
      },
      checkout: {
        eyebrow: '结算', notReadyTitle: '还不能提交', notReadyLead: '选货篮需满 {n} 件才能提交订单，当前 {c} 件。',
        title: '确认订单', lead: '{c} 件尾货 · 满 {n} 件起订',
        steps: ['1 · 选满 {n} 件', '2 · 锁库存并付款', '3 · 自动下架'],
        pieces: '件数', minimum: '最低起订', shipping: '运费', calculated: '另计',
        total: '合计', note: '支持 Stripe、PayPal 在线支付或银行电汇。支付成功后，本单对应的孤品尾货将自动下架。',
        pay: '确认并付款', back: '返回选货篮', processing: '处理中…'
      },
      workbench: {
        eyebrow: '工作台 · 内部', title: '上款流水线',
        lead: '刷新各级嵌套文件夹，自动编号并识别图片，编辑尚未处理的图片，再把编辑好的图片选择上架，客户页面即可看到。尾货与正价走完全相同的流程。',
        toolbar: { refresh: '刷新扫描', edit: '编辑未处理', publish: '上架所选', reset: '恢复数据', selectAll: '全选', clear: '取消选择' },
        treeTitle: '文件夹树', treeHint: '每一级文件夹代表一个分类层级，顶层文件夹决定所属区域。',
        gridTitle: '素材列表', gridHint: '勾选已编辑的图片，即可上架。',
        status: { raw: '未编辑', edited: '已编辑', published: '已上架' },
        statusHint: { raw: '尚未处理', edited: '可以上架', published: '已在客户页面展示' },
        filters: { all: '全部', raw: '未编辑', edited: '已编辑', published: '已上架' },
        stats: { total: '总数', raw: '未编辑', edited: '待上架', published: '已上架' },
        asset: { no: '编号', folder: '所在文件夹', recognised: '识别结果', category: '品类', none: '—', select: '选择' },
        logTitle: '操作日志', logHint: '刷新、编辑、上架、下单与自动下架均留痕。', logEmpty: '暂无操作记录，先刷新扫描一次。',
        logCols: { time: '时间', event: '事件', ref: '款号 / 订单', detail: '说明' },
        cfgTitle: '默认参数', cfgHint: '来自 pipeline/config.json，单款可用同名 JSON 覆盖。',
        cfg: [
          { k: '监听文件夹', v: 'pipeline/inbox/' }, { k: '抠图服务', v: 'http://127.0.0.1:8188' },
          { k: '画布', v: '1200 × 1600 · 白底' }, { k: '水印', v: '右下角 · 开启' },
          { k: '默认品类', v: '外套' }, { k: '默认等级', v: 'B' },
          { k: '最低起订', v: '{n} 件' }, { k: '加价倍率', v: '3.2 × 成本' },
          { k: '发布目标', v: '本地接口' }, { k: '必填校验', v: '缺字段 → 留草稿' }
        ],
        msg: { refreshOk: '扫描完成 · {n} 个素材', editOk: '已编辑 {n} 张图片', publishOk: '已上架 {n} 件',
          noSelection: '请先勾选已编辑的素材', noRaw: '没有需要编辑的图片', resetOk: '数据已重置',
          apiOnly: '该操作需要启动本地接口服务', selectFolder: '选择文件夹' }
      },
      modals: {
        about: { title: 'OFFCUT',
          p1: '逐件挑选的精选尾货。OFFCUT 收集主流货架留下的那些衣服——断码、过季版型、样衣与季末最后一件——并为每一件标注成因、瑕疵等级与平铺实测尺寸。',
          p2: '尾货满 {n} 件起订，每件仅一件；正价系列尺码齐、可复购，按询盘报价。',
          p3: '这是一个可运行的原型，字段规范见 docs/ 目录。' },
        enquire: { title: '询盘', lead: '正价系列的尺码、复购与批发条件，欢迎直接联系。',
          whatsapp: '微信 / WhatsApp', email: '邮箱', hours: '服务时间', hoursVal: '周一至周六 · 10:00–19:00' }
      },
      toast: {
        added: '已加入 · {c} / {n}', needMore: '已加入 · 还差 {left} 件达到起订量', ready: '已满足起订量，可以下单了',
        removed: '已移除 · {c} / {n}', cleared: '选货篮已清空',
        published: '已上架 {n} 件', reset: '数据已重置',
        payOk: '订单已确认 · {n} 件已自动下架', payFail: '流程失败：{msg}'
      },
      enums: {
        category: { outerwear: '外套', dresses: '连衣裙', shirts: '衬衫', knitwear: '针织',
          trousers: '裤装', skirts: '半裙', blazers: '西装', trenches: '风衣', accessories: '配饰' },
        style: { minimal: '极简', vintage: '复古', utility: '工装', workwear: '通勤', casual: '休闲', classic: '经典', oversize: '宽松', sport: '运动风',
          romantic: '浪漫', street: '街头', outdoor: '户外' },
        scene: { work: '通勤', daily: '日常', resort: '度假', occasion: '宴会', home: '居家', active: '运动' },
        reason: { broken_sizes: '断码', past_season: '过季', sample: '样衣',
          overstock: '整批库存', minor_flaw: '微瑕', store_pull: '撤柜' },
        grade: { A: 'A 级', B: 'B 级', C: 'C 级' },
        sizeCode: { S: 'S', M: 'M', L: 'L', XL: 'XL', ONE: '均码', MULTI: '多码' },
        color: { black_grey: '黑灰色', white_blue: '白蓝色', wine: '酒红色', camel: '驼色', heather_grey: '麻灰色', snow_black: '雪山黑', snow_white: '雪山白', snow_black_grey: '雪山黑灰', snow_khaki: '雪山卡其', dark_grey: '深灰色', khaki: '卡其色', coffee: '咖啡色', mid_grey: '中灰色', apricot: '杏色', wine_red: '酒红色', light_green: '浅绿色', peacock_green: '孔雀绿', blue_grey: '蓝灰色', haze_blue: '雾霾蓝', klein_blue: '克莱因蓝', olive: '橄榄绿', charcoal: '炭灰色', retro_blue: '复古蓝', sea_green: '海绿色', dark_green: '暗绿色', veg_green: '菜绿色', light_blue: '浅蓝色', cream: '奶油色', orange: '橙色', orange_red: '橘红色', dark_blue: '深蓝色', peacock_blue: '孔雀蓝', army_green: '军绿色', midnight_blue: '午夜蓝', nostalgic_blue: '怀旧蓝', dark_brown: '深棕色', light_brown: '浅棕色', mustard: '土黄色', sage_green: '灰绿色', shrimp_cyan: '虾青色', fog_grey: '雾灰', caramel: '焦糖棕', ivory: '米白', deep_green: '墨绿',
          navy: '藏青', brick_red: '砖红', oat: '燕麦色', black: '黑色', pale_apricot: '浅杏',
          white: '白色', indigo: '靛蓝', light_grey: '浅灰', wheat: '米杏', stone_grey: '岩灰', sand: '浅棕' },
        measurement: { shoulder: '肩宽', chest: '胸围', length: '衣长', sleeve: '袖长',
          waist: '腰围', hip: '臀围', inseam: '裤长', hem: '脚口', width: '宽', height: '高', depth: '深' },
        tag: { new_arrival: '今日新到', one_of_a_kind: '仅此一件', core: '稳定在售' },
        defect: { A: '无可见瑕疵。', B: '局部轻微线头或压痕，穿着时不明显。',
          C: '存在可辨识的瑕疵，已在细节图中标注。' },
        folder: { deadstock: '尾货', collection: '正价', outerwear: '外套', coats: '大衣',
          dresses: '连衣裙', knitwear: '针织', shirts: '衬衫', trousers: '裤装', skirts: '半裙',
          blazers: '西装', trenches: '风衣', accessories: '配饰', jackets: '夹克', tops: '上装' }
      }
    },

    es: {
      guest: { bannerTitle: 'Mostrando {shown} de {total} modelos', bannerSub: 'Crea una cuenta gratuita para ver todo el catálogo, precios mayoristas y precios por volumen.', ctaRegister: 'Registro gratuito', ctaLogin: 'Iniciar sesión' },
      langName: 'Español',
      nav: { home: 'INICIO', collection: 'COLECCIÓN', deadstock: 'STOCK FINAL', workbench: 'TALLER', notifications: 'AVISOS' },
      announce: ['STOCK FINAL SELECCIONADO', 'PEDIDO MÍNIMO 50 PRENDAS', 'UNA SOLA UNIDAD', 'DESDE 2026'],
      mode: { connecting: 'CONECTANDO…', api: 'API CONECTADA', demo: 'MODO SIN CONEXIÓN' },
      header: { selection: 'SELECCIÓN', language: 'IDIOMA' },
      common: {
        all: 'TODO', viewAll: 'VER TODO', clearFilters: 'LIMPIAR FILTROS', backHome: 'VOLVER AL INICIO',
        close: 'CERRAR', remove: 'QUITAR', continue: 'CONTINUAR', oneOfOne: 'PIEZA ÚNICA'
      },
      footer: {
        shop: 'COMPRAR', info: 'INFORMACIÓN', contact: 'CONTACTO',
        deadstock: 'Stock final', collection: 'Colección', selection: 'Tu selección',
        workbench: 'Taller', order: 'Pedidos y mínimos', about: 'Nosotros', shipping: 'Envíos y devoluciones',
        whatsapp: 'WhatsApp / WeChat', email: 'hello@offcut.studio',
        note: 'Cada prenda se publica con su motivo, grado de estado y medidas tomadas en plano. No vendemos artículos de marca no autorizados.',
        copyright: '© 2026 OFFCUT', visits: 'Visitas', moq: 'PEDIDO MÍNIMO {n} PRENDAS'
      },
      home: { terms: 'Venta mixta · Mínimos flexibles · Precio EXW de fábrica · Presupuesto rápido por WhatsApp',
        eyebrow: 'Stock final seleccionado · Desde 2026',
        scroll: 'DESLIZA',
        titleA: 'Las prendas', titleB: 'que nadie', titleC: 'guardó.',
        lead: 'Cortes poco convencionales, tallas descatalogadas, muestras y la última unidad de una serie. Seleccionadas una a una, clasificadas, medidas y publicadas tal como son.',
        ctaPrimary: 'COMPRAR STOCK FINAL', ctaSecondary: 'VER COLECCIÓN',
        metaPieces: 'Piezas únicas', metaMin: 'Pedido mínimo', metaEach: 'Una de cada',
        entry1: { index: '01 / STOCK FINAL', title: 'Una de cada.', sub: 'STOCK FINAL',
          text: 'Stock final escogido a mano, una prenda por modelo. Filtra por categoría, talla y grado y reúne una selección de {n} prendas o más.', cta: 'EXPLORAR STOCK FINAL' },
        entry2: { index: '02 / COLECCIÓN', title: 'Siempre disponible.', sub: 'COLECCIÓN',
          text: 'Modelos básicos con todas las tallas, disponibles para reposición. Precio bajo consulta: escríbenos para conocer las condiciones.', cta: 'VER COLECCIÓN' },
        latestEyebrow: 'Recién llegado', latestTitle: 'Últimas novedades'
      },
      list: {
        tail: { flag: 'STOCK FINAL · UNA DE CADA', title: 'Stock final',
          lead: 'Piezas únicas, cada una con su motivo, grado de estado y medidas en plano. Reúne una selección y haz tu pedido desde {n} prendas.' },
        regular: { flag: 'COLECCIÓN · SIEMPRE DISPONIBLE', title: 'Colección',
          lead: 'Modelos básicos con todas las tallas, disponibles para reposición. Precio bajo consulta: escríbenos para conocer las condiciones.' },
        moqStrong: 'MÍNIMO {n} PRENDAS', moqSpan: 'LLEVAS {c} / {n} SELECCIONADAS',
        filters: { category: 'CATEGORÍA', style: 'ESTILO', occasion: 'OCASIÓN', size: 'TALLA', grade: 'GRADO', reason: 'MOTIVO', price: 'PRECIO' },
        countTail: 'PRENDAS · UNA DE CADA', countRegular: 'PRENDAS · SIEMPRE DISPONIBLES',
        sort: { newest: 'NOVEDADES', priceAsc: 'PRECIO · MENOR A MAYOR', priceDesc: 'PRECIO · MAYOR A MENOR' },
        emptyTitle: 'Sin resultados', emptyText: 'Limpia los filtros o prueba otra combinación.'
      },
      card: { loginPrice: 'PRECIO MAYORISTA TRAS REGISTRO', add: '+ AÑADIR', added: '✓ AÑADIDA', enquire: 'CONSULTAR', onePiece: 'PIEZA ÚNICA',
        collection: 'COLECCIÓN', priceOnRequest: 'PRECIO BAJO CONSULTA', originalRetail: 'PVP ORIGINAL' },
      product: { loginPrice: 'Precio mayorista tras registro', loginPriceHint: 'Crea una cuenta de comprador para ver precios mayoristas y todo el catálogo.', tierTitle: 'Precios por volumen (EXW)', pcs: 'uds', freePackHint: 'Venta mixta: elige colores y tallas libremente, mínimo {n} uds por talla. Pedido mínimo {m} uds entre modelos.', waAsk: 'Preguntar por WhatsApp', waAskText: 'Hola OFFCUT, quiero un presupuesto de {id} ({title}). Precio EXW y plazo, por favor.',
        home: 'INICIO', back: 'VOLVER AL STOCK FINAL', photo: 'FOTO', outline: 'CONTORNO',
        condition: 'Estado de la prenda', details: 'Ficha de la prenda', info: 'Información del producto',
        priceOnRequest: 'PRECIO BAJO CONSULTA', originalRetail: 'PVP ORIGINAL', originalUnknown: 'PVP ORIGINAL DESCONOCIDO',
        add: '+ AÑADIR A LA SELECCIÓN', remove: '✓ QUITAR DE LA SELECCIÓN', viewSelection: 'VER SELECCIÓN ({n})',
        enquire: 'ENVIAR CONSULTA',
        sold: 'Esta prenda ya no está disponible. Cada pieza de stock final existe una sola vez.',
        buyNoteTail: 'Se requieren {n} prendas para tramitar el pedido. Una vez confirmado el pago, todas las prendas del pedido se retiran automáticamente.',
        buyNoteRegular: 'Las prendas de colección se presupuestan bajo consulta, con todas las tallas y disponibilidad de reposición.',
        availability1: '1 PRENDA', availabilityN: '{n} PRENDAS',
        table: { styleNo: 'REFERENCIA', reason: 'MOTIVO', grade: 'GRADO', size: 'TALLA',
          measurements: 'MEDIDAS', colour: 'COLOR', listed: 'PUBLICADA', availability: 'DISPONIBILIDAD' },
        thumbs: ['FRENTE', 'ESPALDA', 'DETALLE', 'ETIQUETA', 'CONTORNO']
      },
      selection: {
        eyebrow: 'Tu selección', title: 'Selección',
        lead: 'Reúne una selección mixta de piezas únicas. Pedido mínimo de {n} prendas.',
        progressLabel: 'PRENDAS SELECCIONADAS', ready: 'Mínimo alcanzado: ya puedes tramitar el pedido.',
        needMore: 'Añade {n} prendas más para alcanzar el pedido mínimo.',
        estimatedTotal: 'TOTAL ESTIMADO', pieces: '{n} PRENDAS', shipping: 'ENVÍO CALCULADO APARTE',
        emptyTitle: 'Tu selección está vacía', emptyText: 'Elige prendas en la sección de stock final; se necesitan {n} para tramitar el pedido.',
        continue: 'SEGUIR ELIGIENDO', proceed: 'TRAMITAR PEDIDO →', clearAll: 'VACIAR TODO', min: 'MÍNIMO {n} PRENDAS'
      },
      checkout: {
        eyebrow: 'Pago', notReadyTitle: 'Aún no está listo', notReadyLead: 'La selección necesita {n} prendas; llevas {c}.',
        title: 'Confirmar pedido', lead: '{c} prendas de stock final · mínimo {n}',
        steps: ['1 · ELEGIR {n}+', '2 · BLOQUEAR Y PAGAR', '3 · RETIRADA AUTOMÁTICA'],
        pieces: 'PRENDAS', minimum: 'PEDIDO MÍNIMO', shipping: 'ENVÍO', calculated: 'CALCULADO APARTE',
        total: 'TOTAL', note: 'Demo local: al pagar, el servidor firma y dispara la notificación de pago simulando una pasarela. En producción, PayPal o Stripe envían el webhook directamente y la tienda nunca ve la clave de firma. Tras el pago, todas las prendas del pedido se retiran.',
        pay: 'CONFIRMAR Y PAGAR', back: 'VOLVER A LA SELECCIÓN', processing: 'PROCESANDO…'
      },
      workbench: {
        eyebrow: 'Taller · Interno', title: 'Flujo de publicación',
        lead: 'Actualiza las carpetas anidadas, numera y reconoce cada imagen automáticamente, edita las que aún no se han procesado y publica las terminadas en la tienda. El stock final y la colección siguen el mismo flujo.',
        toolbar: { refresh: 'ACTUALIZAR', edit: 'EDITAR PENDIENTES', publish: 'PUBLICAR SELECCIÓN', reset: 'RESTABLECER', selectAll: 'SELECCIONAR TODO', clear: 'LIMPIAR' },
        treeTitle: 'Árbol de carpetas', treeHint: 'Cada nivel de carpeta es una categoría. El nivel superior define la sección.',
        gridTitle: 'Imágenes', gridHint: 'Marca las imágenes editadas para publicarlas.',
        status: { raw: 'SIN EDITAR', edited: 'EDITADA', published: 'PUBLICADA' },
        statusHint: { raw: 'Sin procesar', edited: 'Lista para publicar', published: 'Visible en la tienda' },
        filters: { all: 'TODAS', raw: 'SIN EDITAR', edited: 'EDITADAS', published: 'PUBLICADAS' },
        stats: { total: 'TOTAL', raw: 'SIN EDITAR', edited: 'LISTAS', published: 'PUBLICADAS' },
        asset: { no: 'N.º', folder: 'CARPETA', recognised: 'RECONOCIDO', category: 'CATEGORÍA', none: '—', select: 'ELEGIR' },
        logTitle: 'Registro de actividad', logHint: 'Escaneo, edición, publicación, pedidos y retiradas quedan registrados.', logEmpty: 'Sin actividad. Ejecuta un escaneo para empezar.',
        logCols: { time: 'HORA', event: 'EVENTO', ref: 'REF. / PEDIDO', detail: 'DETALLE' },
        cfgTitle: 'Parámetros por defecto', cfgHint: 'De pipeline/config.json; un JSON del mismo nombre puede sobrescribir cada prenda.',
        cfg: [
          { k: 'CARPETA VIGILADA', v: 'pipeline/inbox/' }, { k: 'COMFYUI', v: 'http://127.0.0.1:8188' },
          { k: 'LIENZO', v: '1200 × 1600 · BLANCO' }, { k: 'MARCA DE AGUA', v: 'INFERIOR DERECHA · SÍ' },
          { k: 'CATEGORÍA POR DEFECTO', v: 'PRENDAS EXTERIORES' }, { k: 'GRADO POR DEFECTO', v: 'B' },
          { k: 'PEDIDO MÍNIMO', v: '{n} PRENDAS' }, { k: 'MARGEN', v: '3,2 × COSTE' },
          { k: 'DESTINO DE PUBLICACIÓN', v: 'API LOCAL' }, { k: 'VALIDACIÓN', v: 'FALTAN CAMPOS → BORRADOR' }
        ],
        msg: { refreshOk: 'Escaneo completado · {n} imágenes', editOk: '{n} imágenes editadas', publishOk: '{n} prendas publicadas',
          noSelection: 'Selecciona primero las imágenes editadas', noRaw: 'No hay nada que editar', resetOk: 'Datos de demo restablecidos',
          apiOnly: 'Esta acción requiere el servidor de API local', selectFolder: 'ELEGIR CARPETA' }
      },
      modals: {
        about: { title: 'OFFCUT',
          p1: 'Stock final seleccionado, prenda a prenda. OFFCUT recoge las piezas que los percheros convencionales dejan atrás — tallas descatalogadas, cortes de temporadas pasadas, muestras y últimas unidades — y publica cada una con su motivo, grado de estado y medidas en plano.',
          p2: 'El stock final se pide desde {n} prendas, una de cada. La colección tiene todas las tallas, se puede reponer y se presupuesta bajo consulta.',
          p3: 'Este es un prototipo funcional. Las especificaciones de campos están en la carpeta docs/.' },
        enquire: { title: 'Consultas', lead: 'Para prendas de colección, tallas y condiciones mayoristas, escríbenos directamente.',
          whatsapp: 'WHATSAPP / WECHAT', email: 'CORREO', hours: 'HORARIO', hoursVal: 'LUN–SÁB · 10:00–19:00' }
      },
      toast: {
        added: 'Añadida · {c} / {n}', needMore: 'Añadida · faltan {left} para el mínimo', ready: 'Mínimo alcanzado · lista para pedir',
        removed: 'Quitada · {c} / {n}', cleared: 'Selección vaciada',
        published: '{n} prendas publicadas', reset: 'Datos de demo restablecidos',
        payOk: 'PEDIDO CONFIRMADO · {n} PRENDAS RETIRADAS', payFail: 'Fallo en el pago: {msg}'
      },
      enums: {
        category: { outerwear: 'PRENDAS EXTERIORES', dresses: 'VESTIDOS', shirts: 'CAMISAS', knitwear: 'PUNTO',
          trousers: 'PANTALONES', skirts: 'FALDAS', blazers: 'AMERICANAS', trenches: 'TRENCHES', accessories: 'ACCESORIOS' },
        style: { minimal: 'MINIMALISTA', vintage: 'VINTAGE', utility: 'UTILITY', workwear: 'OFICINA', casual: 'CASUAL', classic: 'CLÁSICO', oversize: 'OVERSIZE', sport: 'DEPORTIVO',
          romantic: 'ROMÁNTICO', street: 'URBANO', outdoor: 'OUTDOOR' },
        scene: { work: 'TRABAJO', daily: 'DIARIO', resort: 'VACACIONES', occasion: 'EVENTO', home: 'CASA', active: 'DEPORTE' },
        reason: { broken_sizes: 'TALLAS SUELTAS', past_season: 'TEMPORADA ANTERIOR', sample: 'MUESTRA',
          overstock: 'EXCEDENTE', minor_flaw: 'DEFECTO LEVE', store_pull: 'RETIRO DE TIENDA' },
        grade: { A: 'GRADO A', B: 'GRADO B', C: 'GRADO C' },
        sizeCode: { S: 'S', M: 'M', L: 'L', XL: 'XL', ONE: 'TALLA ÚNICA', MULTI: 'VARIAS TALLAS' },
        color: { fog_grey: 'Gris niebla', caramel: 'Caramelo', ivory: 'Marfil', deep_green: 'Verde oscuro',
          navy: 'Azul marino', brick_red: 'Rojo ladrillo', oat: 'Avena', black: 'Negro', pale_apricot: 'Albaricoque pálido',
          white: 'Blanco', indigo: 'Índigo', light_grey: 'Gris claro', wheat: 'Trigo', stone_grey: 'Gris piedra', sand: 'Arena' },
        measurement: { shoulder: 'Hombros', chest: 'Pecho', length: 'Largo', sleeve: 'Manga',
          waist: 'Cintura', hip: 'Caderas', inseam: 'Entre pierna', hem: 'Bajo', width: 'Ancho', height: 'Alto', depth: 'Fondo' },
        tag: { new_arrival: 'NOVEDAD', one_of_a_kind: 'PIEZA ÚNICA', core: 'BÁSICO' },
        defect: { A: 'Sin defectos visibles.', B: 'Hilos sueltos o marcas leves, imperceptibles al vestir.',
          C: 'Defecto visible, señalado en la imagen de detalle.' },
        folder: { deadstock: 'Stock final', collection: 'Colección', outerwear: 'Exteriores', coats: 'Abrigos',
          dresses: 'Vestidos', knitwear: 'Punto', shirts: 'Camisas', trousers: 'Pantalones', skirts: 'Faldas',
          blazers: 'Americanas', trenches: 'Trenchs', accessories: 'Accesorios', jackets: 'Chaquetas', tops: 'Prendas superiores' }
      }
    },

    fr: {
      guest: { bannerTitle: '{shown} modèles affichés sur {total}', bannerSub: 'Créez un compte gratuit pour voir tout le catalogue, les prix de gros et les prix dégressifs.', ctaRegister: 'Inscription gratuite', ctaLogin: 'Se connecter' },
      langName: 'Français',
      nav: { home: 'ACCUEIL', collection: 'COLLECTION', deadstock: 'FINS DE SÉRIE', workbench: 'ATELIER', notifications: 'NOTIFICATIONS' },
      announce: ['FINS DE SÉRIE CHOISIS', 'COMMANDE MINIMALE 50 PIÈCES', 'UN SEUL EXEMPLAIRE', 'DEPUIS 2026'],
      mode: { connecting: 'CONNEXION…', api: 'API CONNECTÉE', demo: 'MODE HORS LIGNE' },
      header: { selection: 'SÉLECTION', language: 'LANGUE' },
      common: {
        all: 'TOUT', viewAll: 'TOUT VOIR', clearFilters: 'EFFACER LES FILTRES', backHome: 'RETOUR À L’ACCUEIL',
        close: 'FERMER', remove: 'RETIRER', continue: 'CONTINUER', oneOfOne: 'PIÈCE UNIQUE'
      },
      footer: {
        shop: 'BOUTIQUE', info: 'INFORMATIONS', contact: 'CONTACT',
        deadstock: 'Fins de série', collection: 'Collection', selection: 'Votre sélection',
        workbench: 'Atelier', order: 'Commandes et minimum', about: 'À propos', shipping: 'Livraison et retours',
        whatsapp: 'WhatsApp / WeChat', email: 'hello@offcut.studio',
        note: 'Chaque pièce est publiée avec son motif, son grade d’état et ses mesures à plat. Nous ne vendons aucun article de marque non autorisé.',
        copyright: '© 2026 OFFCUT', visits: 'Visites', moq: 'COMMANDE MINIMALE {n} PIÈCES'
      },
      home: { terms: 'Vente mixte · Minimums flexibles · Prix EXW usine · Devis rapide sur WhatsApp',
        eyebrow: 'Fins de série choisis · Depuis 2026',
        scroll: 'DÉFILER',
        titleA: 'Les pièces', titleB: 'que personne', titleC: 'n’a gardées.',
        lead: 'Coupes atypiques, tailles épuisées, prototypes et dernière unité d’une série. Choisis une à une, classées, mesurées et présentées exactement telles qu’elles sont.',
        ctaPrimary: 'VOIR LES FINS DE SÉRIE', ctaSecondary: 'VOIR LA COLLECTION',
        metaPieces: 'Pièces uniques', metaMin: 'Commande minimale', metaEach: 'Un seul de chaque',
        entry1: { index: '01 / FINS DE SÉRIE', title: 'Un seul de chaque.', sub: 'FINS DE SÉRIE',
          text: 'Fins de série triés à la main, une pièce par modèle. Filtre par catégorie, taille et grade, puis compose une sélection d’au moins {n} pièces.', cta: 'EXPLORER LES FINS DE SÉRIE' },
        entry2: { index: '02 / COLLECTION', title: 'Toujours disponible.', sub: 'COLLECTION',
          text: 'Modèles permanents avec toutes les tailles, réassort possibles. Prix sur demande — contacte-nous pour les conditions.', cta: 'VOIR LA COLLECTION' },
        latestEyebrow: 'Vient d’arriver', latestTitle: 'Dernières pièces'
      },
      list: {
        tail: { flag: 'FINS DE SÉRIE · UN SEUL DE CHAQUE', title: 'Fins de série',
          lead: 'Pièces uniques, chacune publiée avec son motif, son grade d’état et ses mesures à plat. Compose une sélection et commande à partir de {n} pièces.' },
        regular: { flag: 'COLLECTION · TOUJOURS DISPONIBLE', title: 'Collection',
          lead: 'Modèles permanents avec toutes les tailles, réassort possibles. Prix sur demande — contacte-nous pour les conditions.' },
        moqStrong: 'MINIMUM {n} PIÈCES', moqSpan: 'VOUS AVEZ {c} / {n} PIÈCES',
        filters: { category: 'CATÉGORIE', style: 'STYLE', occasion: 'OCCASION', size: 'TAILLE', grade: 'GRADE', reason: 'MOTIF', price: 'PRIX' },
        countTail: 'PIÈCES · UN SEUL DE CHAQUE', countRegular: 'PIÈCES · TOUJOURS DISPONIBLES',
        sort: { newest: 'NOUVEAUTÉS', priceAsc: 'PRIX · CROISSANT', priceDesc: 'PRIX · DÉCROISSANT' },
        emptyTitle: 'Aucun résultat', emptyText: 'Effacez les filtres ou essayez une autre combinaison.'
      },
      card: { loginPrice: 'PRIX DE GROS APRÈS INSCRIPTION', add: '+ AJOUTER', added: '✓ AJOUTÉE', enquire: 'DEMANDER', onePiece: 'PIÈCE UNIQUE',
        collection: 'COLLECTION', priceOnRequest: 'PRIX SUR DEMANDE', originalRetail: 'PRIX D’ORIGINE' },
      product: { loginPrice: 'Prix de gros après inscription', loginPriceHint: 'Créez un compte acheteur pour voir les prix de gros et tout le catalogue.', tierTitle: 'Prix dégressifs (EXW)', pcs: 'pcs', freePackHint: 'Vente mixte : couleurs et tailles au choix, minimum {n} pcs par taille. Commande minimum {m} pcs tous modèles confondus.', waAsk: 'Demander sur WhatsApp', waAskText: 'Bonjour OFFCUT, je souhaite un devis pour {id} ({title}). Prix EXW et délai, merci.',
        home: 'ACCUEIL', back: 'RETOUR AUX FINS DE SÉRIE', photo: 'PHOTO', outline: 'CONTOUR',
        condition: 'État de la pièce', details: 'Fiche de la pièce', info: 'Informations produit',
        priceOnRequest: 'PRIX SUR DEMANDE', originalRetail: 'PRIX D’ORIGINE', originalUnknown: 'PRIX D’ORIGINE INCONNU',
        add: '+ AJOUTER À LA SÉLECTION', remove: '✓ RETIRER DE LA SÉLECTION', viewSelection: 'VOIR LA SÉLECTION ({n})',
        enquire: 'ENVOYER UNE DEMANDE',
        sold: 'Cette pièce n’est plus disponible. Chaque fin de série n’existe qu’en un exemplaire.',
        buyNoteTail: 'Il faut {n} pièces pour valider une commande. Une fois le paiement confirmé, toutes les pièces de la commande sont retirées automatiquement.',
        buyNoteRegular: 'Les pièces de collection sont devisées sur demande, avec toutes les tailles et un réassort possible.',
        availability1: '1 PIÈCE', availabilityN: '{n} PIÈCES',
        table: { styleNo: 'RÉFÉRENCE', reason: 'MOTIF', grade: 'GRADE', size: 'TAILLE',
          measurements: 'MESURES', colour: 'COULEUR', listed: 'PUBLIÉE LE', availability: 'DISPONIBILITÉ' },
        thumbs: ['DEVANT', 'DOS', 'DÉTAIL', 'ÉTIQUETTE', 'CONTOUR']
      },
      selection: {
        eyebrow: 'Votre sélection', title: 'Sélection',
        lead: 'Composez une sélection mêlant des pièces uniques. Commande minimale de {n} pièces.',
        progressLabel: 'PIÈCES SÉLECTIONNÉES', ready: 'Minimum atteint — votre commande est prête.',
        needMore: 'Ajoutez encore {n} pièces pour atteindre le minimum.',
        estimatedTotal: 'TOTAL ESTIMÉ', pieces: '{n} PIÈCES', shipping: 'LIVRAISON CALCULÉE SÉPARÉMENT',
        emptyTitle: 'Votre sélection est vide', emptyText: 'Choisissez des pièces dans les fins de série ; {n} sont nécessaires pour commander.',
        continue: 'CONTINUER À CHOISIR', proceed: 'VALIDER LA COMMANDE →', clearAll: 'TOUT EFFACER', min: 'MINIMUM {n} PIÈCES'
      },
      checkout: {
        eyebrow: 'Paiement', notReadyTitle: 'Pas encore prêt', notReadyLead: 'La sélection doit contenir {n} pièces ; vous en avez {c}.',
        title: 'Confirmer la commande', lead: '{c} pièces de fin de série · minimum {n}',
        steps: ['1 · CHOISIR {n}+', '2 · BLOQUER ET PAYER', '3 · RETRAIT AUTO'],
        pieces: 'PIÈCES', minimum: 'COMMANDE MINIMALE', shipping: 'LIVRAISON', calculated: 'CALCULÉE SÉPARÉMENT',
        total: 'TOTAL', note: 'Démo locale : le clic sur payer fait signer le serveur et déclenche la notification de paiement, simulant une passerelle. En production, PayPal ou Stripe envoient le webhook directement et la boutique ne voit jamais la clé de signature. Après le paiement, toutes les pièces de la commande sont retirées.',
        pay: 'CONFIRMER ET PAYER', back: 'RETOUR À LA SÉLECTION', processing: 'TRAITEMENT…'
      },
      workbench: {
        eyebrow: 'Atelier · Interne', title: 'Flux de mise en ligne',
        lead: 'Actualisez les dossiers imbriqués, numérotez et reconnaissez automatiquement chaque image, retouchez celles qui ne le sont pas encore, puis publiez les images terminées sur la boutique. Fins de série et collection suivent exactement le même flux.',
        toolbar: { refresh: 'ACTUALISER', edit: 'RETOUCHER EN ATTENTE', publish: 'PUBLIER LA SÉLECTION', reset: 'RÉINITIALISER', selectAll: 'TOUT SÉLECTIONNER', clear: 'EFFACER' },
        treeTitle: 'Arborescence', treeHint: 'Chaque niveau de dossier correspond à une catégorie. Le premier niveau définit la section.',
        gridTitle: 'Images', gridHint: 'Cochez les images retouchées à publier.',
        status: { raw: 'BRUTE', edited: 'RETOUCHÉE', published: 'EN LIGNE' },
        statusHint: { raw: 'Non traitée', edited: 'Prête à publier', published: 'Visible sur la boutique' },
        filters: { all: 'TOUTES', raw: 'BRUTES', edited: 'RETOUCHÉES', published: 'PUBLIÉES' },
        stats: { total: 'TOTAL', raw: 'BRUTES', edited: 'PRÊTES', published: 'EN LIGNE' },
        asset: { no: 'N°', folder: 'DOSSIER', recognised: 'RECONNU', category: 'CATÉGORIE', none: '—', select: 'CHOISIR' },
        logTitle: 'Journal d’activité', logHint: 'Analyses, retouches, publications, commandes et retraits sont consignés.', logEmpty: 'Aucune activité. Lancez une analyse pour commencer.',
        logCols: { time: 'HEURE', event: 'ÉVÉNEMENT', ref: 'RÉF. / COMMANDE', detail: 'DÉTAIL' },
        cfgTitle: 'Paramètres par défaut', cfgHint: 'Depuis pipeline/config.json ; un JSON du même nom peut remplacer chaque pièce.',
        cfg: [
          { k: 'DOSSIER SURVEILLÉ', v: 'pipeline/inbox/' }, { k: 'COMFYUI', v: 'http://127.0.0.1:8188' },
          { k: 'TOILE', v: '1200 × 1600 · BLANC' }, { k: 'FILIGRANE', v: 'BAS DROITE · ACTIF' },
          { k: 'CATÉGORIE PAR DÉFAUT', v: 'VÊTEMENTS D’EXTÉRIEUR' }, { k: 'GRADE PAR DÉFAUT', v: 'B' },
          { k: 'COMMANDE MINIMALE', v: '{n} PIÈCES' }, { k: 'COEFFICIENT', v: '3,2 × COÛT' },
          { k: 'DESTINATION', v: 'API LOCALE' }, { k: 'CONTRÔLE', v: 'CHAMPS MANQUANTS → BROUILLON' }
        ],
        msg: { refreshOk: 'Analyse terminée · {n} images', editOk: '{n} images retouchées', publishOk: '{n} pièces publiées',
          noSelection: 'Sélectionnez d’abord les images retouchées', noRaw: 'Rien à retoucher', resetOk: 'Données de démo réinitialisées',
          apiOnly: 'Cette action nécessite le serveur d’API local', selectFolder: 'CHOISIR UN DOSSIER' }
      },
      modals: {
        about: { title: 'OFFCUT',
          p1: 'Fins de série choisis, pièce par pièce. OFFCUT rassemble les vêtements que les rayons classiques laissent de côté — tailles épuisées, coupes de saisons passées, prototypes et dernières unités — et publie chacun avec son motif, son grade d’état et ses mesures à plat.',
          p2: 'Les fins de série se commandent à partir de {n} pièces, une seule de chaque. La collection propose toutes les tailles, se réassortit et se devis sur demande.',
          p3: 'Ceci est un prototype fonctionnel. Les spécifications des champs se trouvent dans le dossier docs/.' },
        enquire: { title: 'Demandes', lead: 'Pour les pièces de collection, les tailles et les conditions de gros, contactez-nous directement.',
          whatsapp: 'WHATSAPP / WECHAT', email: 'E-MAIL', hours: 'HORAIRES', hoursVal: 'LUN–SAM · 10:00–19:00' }
      },
      toast: {
        added: 'Ajoutée · {c} / {n}', needMore: 'Ajoutée · encore {left} avant le minimum', ready: 'Minimum atteint · prête à commander',
        removed: 'Retirée · {c} / {n}', cleared: 'Sélection effacée',
        published: '{n} pièces publiées', reset: 'Données de démo réinitialisées',
        payOk: 'COMMANDE CONFIRMÉE · {n} PIÈCES RETIRÉES', payFail: 'Échec du paiement : {msg}'
      },
      enums: {
        category: { outerwear: 'VÊTEMENTS D’EXTÉRIEUR', dresses: 'ROBES', shirts: 'CHEMISES', knitwear: 'MAILLE',
          trousers: 'PANTALONS', skirts: 'JUPES', blazers: 'VESTONS', trenches: 'TRENCHS', accessories: 'ACCESSOIRES' },
        style: { minimal: 'MINIMALISTE', vintage: 'VINTAGE', utility: 'UTILITY', workwear: 'BUREAU', casual: 'DÉCONTRACTÉ', classic: 'CLASSIQUE', oversize: 'OVERSIZE', sport: 'SPORT',
          romantic: 'ROMANTIQUE', street: 'URBAIN', outdoor: 'OUTDOOR' },
        scene: { work: 'TRAVAIL', daily: 'QUOTIDIEN', resort: 'VACANCES', occasion: 'ÉVÉNEMENT', home: 'MAISON', active: 'SPORT' },
        reason: { broken_sizes: 'TAILLES ISOLÉES', past_season: 'SAISON PASSÉE', sample: 'PROTOTYPE',
          overstock: 'SURSTOCK', minor_flaw: 'DÉFAUT LÉGER', store_pull: 'RETRAIT MAGASIN' },
        grade: { A: 'GRADE A', B: 'GRADE B', C: 'GRADE C' },
        sizeCode: { S: 'S', M: 'M', L: 'L', XL: 'XL', ONE: 'TAILLE UNIQUE', MULTI: 'PLUSIEURS TAILLES' },
        color: { fog_grey: 'Gris brume', caramel: 'Caramel', ivory: 'Ivoire', deep_green: 'Vert profond',
          navy: 'Bleu marine', brick_red: 'Rouge brique', oat: 'Avoine', black: 'Noir', pale_apricot: 'Abricot pâle',
          white: 'Blanc', indigo: 'Indigo', light_grey: 'Gris clair', wheat: 'Blé', stone_grey: 'Gris pierre', sand: 'Sable' },
        measurement: { shoulder: 'Épaules', chest: 'Poitrine', length: 'Longueur', sleeve: 'Manche',
          waist: 'Taille', hip: 'Hanches', inseam: 'Entrejambe', hem: 'Bas', width: 'Largeur', height: 'Hauteur', depth: 'Profondeur' },
        tag: { new_arrival: 'NOUVEAUTÉ', one_of_a_kind: 'PIÈCE UNIQUE', core: 'PERMANENT' },
        defect: { A: 'Aucun défaut visible.', B: 'Fils lâches ou marques légères, invisibles une fois porté.',
          C: 'Défaut visible, signalé sur la photo de détail.' },
        folder: { deadstock: 'Fins de série', collection: 'Collection', outerwear: 'Extérieurs', coats: 'Manteaux',
          dresses: 'Robes', knitwear: 'Maille', shirts: 'Chemises', trousers: 'Pantalons', skirts: 'Jupes',
          blazers: 'Vestons', trenches: 'Trenchs', accessories: 'Accessoires', jackets: 'Vestes', tops: 'Hauts' }
      }
    }
  };

  function pick(dict, path) {
    var cur = dict, parts = path.split('.');
    for (var i = 0; i < parts.length; i++) {
      if (cur == null || typeof cur !== 'object') return undefined;
      cur = cur[parts[i]];
    }
    return cur;
  }

  function fill(val, vars) {
    if (typeof val !== 'string' || !vars) return val;
    return val.replace(/\{(\w+)\}/g, function (m, k) {
      return Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : m;
    });
  }

  var LANGS = [
    { code: 'en', label: 'EN', name: 'English' },
    { code: 'zh', label: '中文', name: '简体中文' },
    { code: 'es', label: 'ES', name: 'Español' },
    { code: 'fr', label: 'FR', name: 'Français' }
  ];

  window.I18N = {
    langs: LANGS,
    dict: D,
    valid: function (code) { return !!D[code]; },
    get: function (lang, path, vars) {
      var v = pick(D[lang] || D.en, path);
      if (v === undefined) v = pick(D.en, path);
      if (v === undefined) return path;
      return fill(v, vars);
    },
    /* Return the raw value (array / object) for a path, no string interpolation. */
    raw: function (lang, path) {
      var v = pick(D[lang] || D.en, path);
      return v === undefined ? pick(D.en, path) : v;
    }
  };
})();
