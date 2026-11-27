/* OFFCUT — i18n v4 overlay
   Only new / overridden strings for the wholesale-first, multi-colour release.
   Merged into window.I18N.dict at load time, so the base dictionary stays intact.
   Load AFTER js/i18n.js and BEFORE js/app.js.
*/
(function () {
  'use strict';

  var EXTRA = {
    en: {
      announce: ["Wholesale clothing","Multiple colourways","Full size runs"],
      nav: { enquiry: "Enquiry", deadstock: 'LAST CALL', collection: 'COLLECTION' },
      home: {
        eyebrow: 'Wholesale collection · SS26',
        titleA: 'Built to be', titleB: 'reordered.', titleC: 'Offcut.',
        lead: "Wholesale styles with full size runs and multiple colourways. Minimum {n} pieces per colour and size.",
        ctaPrimary: 'VIEW COLLECTION', ctaSecondary: 'LAST CALL',
        metaStyles: 'Styles in stock', metaColours: 'Colourways', metaMoq: 'Min. per colour/size',
        entry1: { index: '01 / COLLECTION', title: 'Always available.', sub: 'WHOLESALE',
          text: 'Six core styles, three to four colourways each, full size runs. Reorder any time; prices quoted per order.', cta: 'VIEW COLLECTION' },
        entry2: { index: '02 / LAST CALL', title: 'The last few.', sub: 'DEADSTOCK',
          text: 'Single pieces, one of each, graded and measured. A small side line — {n} pieces minimum.', cta: 'SEE LAST CALL' },
        latestEyebrow: 'Just in', latestTitle: 'Latest arrivals'
      },
      list: {
        regular: { flag: 'WHOLESALE · ALWAYS AVAILABLE', title: 'Collection',
          lead: 'Core styles with full size runs and multiple colourways, replenished all season. Prices on request — build a selection and send it as an enquiry.' },
        tail: { flag: 'LAST CALL · ONE OF EACH', title: 'Last call',
          lead: 'Single pieces, one of each, graded and measured. A side line: build a selection of {n} pieces or more.' },
        countRegular: 'STYLES · REPLENISHABLE', countTail: 'PIECES · ONE OF EACH',
        filters: { colour: 'COLOUR', fabric: 'FABRIC' }
      },
      card: {
        colours: '{n} COLOURS', moqFrom: 'MOQ {n}', sizeRun: 'SIZE RUN',
        priceOnRequest: 'PRICE ON REQUEST', collection: 'COLLECTION'
      },
      product: {
        colourLabel: 'COLOUR', sizeLabel: 'SIZE', qty: 'QTY',
        coloursCount: '{n} COLOURS', moqNote: 'MINIMUM {n} PER COLOUR / SIZE',
        stockLeft: '{n} IN STOCK', addEnquiry: 'ADD TO ENQUIRY',
        viewEnquiry: 'VIEW ENQUIRY ({n})', matrixHint: 'ENTER QUANTITIES — LEAVE 0 TO SKIP',
        belowMoq: 'MIN {n}', totalPieces: '{n} PIECES', enquiryNote: 'Enquiries are quoted per order. No payment is taken here.',
        sizeRunTitle: 'COLOUR × SIZE'
      },
      enquiry: {
        eyebrow: 'Wholesale enquiry', title: 'Enquiry',
        lead: 'Review the pieces and quantities, then send it over. We reply with pricing and lead times.',
        emptyTitle: 'Your enquiry is empty', emptyText: 'Open a collection style and enter quantities per colour and size.',
        items: 'ITEMS', qty: 'QTY', pieces: '{n} PIECES', total: 'TOTAL PIECES',
        contactTitle: 'YOUR DETAILS', name: 'NAME', company: 'COMPANY', email: 'EMAIL',
        whatsapp: 'WHATSAPP / WECHAT', note: 'NOTE',
        submit: 'SEND ENQUIRY', submitting: 'SENDING…',
        successTitle: 'Enquiry sent', successText: 'We have your enquiry and will reply with pricing and lead times.',
        number: 'REFERENCE', back: 'BACK TO COLLECTION'
      },
      workbench: {
        eyebrow: 'Workbench · Internal', title: 'Upload pipeline',
        lead: "Scan folders, generate images and descriptions, review the listing and publish.",
        steps: { scan: 'SCAN', retouch: 'RETOUCH', details: 'DETAILS', publish: 'PUBLISH' },
        stepHint: {
          scan: 'Refresh every folder level. Each style folder holds one folder per colour.',
          retouch: 'Generate a white-background main image and an outline for each colour.',
          details: 'Fill four-language titles, sizes, stock, MOQ and cost. This is what makes a style publishable.',
          publish: 'Pick the styles marked READY and push them live.'
        },
        toolbar: { refresh: 'SCAN FOLDERS', retouch: 'RETOUCH ALL', save: 'SAVE DETAILS', publish: 'PUBLISH SELECTED', reset: 'RESET DATA', selectAll: 'SELECT ALL', clear: 'CLEAR', newType: 'NEW TYPE' },
        stats: { styles: 'STYLES', draft: 'TO RETOUCH', retouched: 'TO COMPLETE', ready: 'READY', published: 'LIVE', images: 'IMAGES' },
        status: { draft: 'DRAFT', retouched: 'RETOUCHED', ready: 'READY', published: 'LIVE' },
        statusHint: { draft: 'Images not processed', retouched: 'Needs product details', ready: 'Ready to publish', published: 'Live on the storefront' },
        treeTitle: 'Folders', treeHint: 'Region → category → style. Click a style to edit it.',
        gridTitle: 'Styles', gridHint: 'One card per style; colours are listed inside.',
        listEmpty: 'Nothing here yet. Run SCAN FOLDERS.',
        pickStyle: 'Pick a style from the list to edit its details.',
        details: {
          titleEn: 'TITLE · EN', titleZh: 'TITLE · 中文', titleEs: 'TITLE · ES', titleFr: 'TITLE · FR',
          code: 'STYLE NO.', category: 'CATEGORY', style: 'STYLE', scene: 'OCCASION', fabric: 'FABRIC',
          moq: 'MIN. PER COLOUR/SIZE', price: 'COST PRICE (INTERNAL)',
          colours: 'COLOURS & STOCK', stock: 'STOCK', sizes: 'SIZES',
          save: 'SAVE DETAILS', saved: 'Saved', missing: 'Still missing: {list}',
          noImages: 'Retouch this style first'
        },
        types: {
          title: 'Types', hint: 'Add a category, colour, fabric or size without touching code.',
          group: 'GROUP', key: 'KEY (folder name)', labels: 'NAMES IN FOUR LANGUAGES',
          aliases: 'ALIASES (comma separated)', add: 'ADD TYPE', added: 'Type added'
        },
        warnings: {
          missing_style_folder: 'No style folder — images sit directly under a category',
          missing_color_folder: 'No colour folder — colour taken from filename',
          missing_category_folder: 'Category not recognised — using default',
          missing_zone_folder: 'No deadstock/collection folder at the top level'
        },
        msg: { refreshOk: 'Scan complete · {n} styles', retouchOk: 'Retouched {n} images', saveOk: 'Details saved',
          publishOk: 'Published {n} styles', noReady: 'No READY styles selected', noSelection: 'Select a style first',
          apiOnly: 'This needs the local API', typeAdded: 'Type added' }
      },
      toast: {
        enquiryAdded: 'Added · {n} pieces', enquiryCleared: 'Enquiry cleared',
        enquiryOk: 'ENQUIRY SENT · {n} PIECES', retouchOk: 'Retouched {n} images',
        publishOk: 'Published {n} styles', typeOk: 'Type added'
      },
      enums: {
        fabric: {
          cotton: 'COTTON', linen_blend: 'LINEN BLEND', wool_blend: 'WOOL BLEND', twill: 'TWILL',
          knit_cotton: 'KNIT COTTON', tencel: 'TENCEL', tweed: 'TWEED', corduroy: 'CORDUROY',
          acetate: 'ACETATE', silk_blend: 'SILK BLEND', chiffon: 'CHIFFON', brushed: 'BRUSHED COTTON'
        }
      }
    },

    zh: {
      announce: ["服装批发","多色可选","齐码供货"],
      nav: { enquiry: "询盘", deadstock: '尾货特价', collection: '批发' },
      home: {
        eyebrow: '服装批发',
        titleA: '可以一直', titleB: '补货的款。', titleC: 'OFFCUT',
        lead: "批发款齐码、多色可选，每色每码 {n} 件起订。",
        ctaPrimary: '查看批发', ctaSecondary: '尾货特价',
        metaStyles: '在售款数', metaColours: '颜色数', metaMoq: '每色每码起订',
        entry1: { index: '01 / 批发', title: '一直有货。', sub: '批发',
          text: '六款核心单品，每款三到四个颜色，尺码齐全，随时可复购，价格按单报价。', cta: '查看批发' },
        entry2: { index: '02 / 尾货特价', title: '剩下的几件。', sub: '尾货孤品',
          text: '单件孤品，每款仅一件，逐件定级实测。作为补充线，{n} 件起订。', cta: '进入尾货区' },
        latestEyebrow: '最新到货', latestTitle: '刚刚到货'
      },
      list: {
        regular: { flag: '批发 · 稳定供货', title: '批发',
          lead: '核心款，尺码齐全、多色可选、整季可补货。价格面议，选好颜色与数量后提交询盘即可。' },
        tail: { flag: '尾货特价 · 每件仅一件', title: '尾货特价',
          lead: '单件孤品，每件都标注成因、等级与实测尺寸。作为补充线，选满 {n} 件起订。' },
        countRegular: '款 · 可复购', countTail: '件 · 每件仅一件',
        filters: { colour: '颜色', fabric: '面料' }
      },
      card: {
        colours: '{n} 色', moqFrom: '{n} 件起', sizeRun: '尺码',
        priceOnRequest: '价格面议', collection: '批发'
      },
      product: {
        colourLabel: '颜色', sizeLabel: '尺码', qty: '数量',
        coloursCount: '{n} 个颜色', moqNote: '每色每码 {n} 件起', stockLeft: '库存 {n}',
        addEnquiry: '加入询盘单', viewEnquiry: '查看询盘单（{n}）',
        matrixHint: '填写数量，留 0 表示不选', belowMoq: '至少 {n} 件',
        totalPieces: '{n} 件', enquiryNote: '询盘后按单报价，此处不收款。',
        sizeRunTitle: '颜色 × 尺码'
      },
      enquiry: {
        eyebrow: '批发询盘', title: '询盘单',
        lead: '核对款式与数量后提交，我们会回复报价与货期。',
        emptyTitle: '询盘单是空的', emptyText: '打开任意批发商品式，按颜色与尺码填写数量。',
        items: '明细', qty: '数量', pieces: '{n} 件', total: '合计件数',
        contactTitle: '你的联系方式', name: '姓名', company: '公司', email: '邮箱',
        whatsapp: '微信 / WhatsApp', note: '备注',
        submit: '提交询盘', submitting: '提交中…',
        successTitle: '询盘已提交', successText: '我们已收到，会尽快回复报价与货期。',
        number: '询盘编号', back: '返回批发'
      },
      workbench: {
        eyebrow: '工作台 · 内部', title: '上款流水线',
        lead: "扫描素材，生成商品图和介绍，核对资料后发布。",
        steps: { scan: '扫描', retouch: '出图', details: '信息', publish: '发布' },
        stepHint: {
          scan: '刷新每一级文件夹。一个款文件夹下，每个颜色一个子文件夹。',
          retouch: '为每个颜色生成白底主图与轮廓图。',
          details: '填写四语标题、尺码库存、起订量与成本价。这一步决定能不能上架。',
          publish: '勾选 READY 状态的款，一键发布到前台。'
        },
        toolbar: { refresh: '扫描文件夹', retouch: '全部出图', save: '保存信息', publish: '发布所选', reset: '恢复数据', selectAll: '全选', clear: '取消选择', newType: '新增类型' },
        stats: { styles: '款数', draft: '待出图', retouched: '待补信息', ready: '可发布', published: '已上架', images: '图片' },
        status: { draft: '待出图', retouched: '已出图', ready: '可发布', published: '已上架' },
        statusHint: { draft: '图片未处理', retouched: '缺商品信息', ready: '可以发布', published: '已在客户页面展示' },
        treeTitle: '文件夹', treeHint: '区域 → 分类 → 款。点某一款即可编辑。',
        gridTitle: '款列表', gridHint: '一张卡代表一款，颜色列在卡内。',
        listEmpty: '还没有款，先点「扫描文件夹」。',
        pickStyle: '从左侧选一款，编辑它的商品信息。',
        details: {
          titleEn: '标题 · 英文', titleZh: '标题 · 中文', titleEs: '标题 · 西语', titleFr: '标题 · 法语',
          code: '款号', category: '品类', style: '风格', scene: '场景', fabric: '面料',
          moq: '每色每码起订', price: '成本价（内部）',
          colours: '颜色与库存', stock: '库存', sizes: '尺码',
          save: '保存信息', saved: '已保存', missing: '还缺：{list}',
          noImages: '请先给这一款出图'
        },
        types: {
          title: '类型管理', hint: '新增品类、颜色、面料或尺码，不用改代码。',
          group: '分组', key: '标识（文件夹名）', labels: '四种语言名称',
          aliases: '别名（逗号分隔）', add: '新增类型', added: '类型已新增'
        },
        warnings: {
          missing_style_folder: '没有款文件夹——图片直接放在分类目录下',
          missing_color_folder: '没有颜色文件夹——颜色取自文件名',
          missing_category_folder: '分类未识别——用了默认值',
          missing_zone_folder: '顶层缺少 deadstock / collection 文件夹'
        },
        msg: { refreshOk: '扫描完成 · {n} 款', retouchOk: '已出图 {n} 张', saveOk: '信息已保存',
          publishOk: '已发布 {n} 款', noReady: '没有勾选可发布的款', noSelection: '请先选一款',
          apiOnly: '该操作需要启动本地接口', typeAdded: '类型已新增' }
      },
      toast: {
        enquiryAdded: '已加入 · {n} 件', enquiryCleared: '询盘单已清空',
        enquiryOk: '询盘已提交 · 共 {n} 件', retouchOk: '已出图 {n} 张',
        publishOk: '已发布 {n} 款', typeOk: '类型已新增'
      },
      enums: {
        fabric: {
          cotton: '棉质', linen_blend: '亚麻混纺', wool_blend: '羊毛混纺', twill: '斜纹棉',
          knit_cotton: '针织棉', tencel: '天丝', tweed: '粗花呢', corduroy: '灯芯绒',
          acetate: '醋酸', silk_blend: '真丝混纺', chiffon: '雪纺', brushed: '磨毛棉'
        }
      }
    },

    es: {
      announce: ["Moda mayorista","Varios colores","Tallas completas"],
      nav: { enquiry: "Consulta", deadstock: 'ÚLTIMA LLAMADA', collection: 'COLECCIÓN' },
      home: {
        eyebrow: 'Colección mayorista · OI26',
        titleA: 'Hecha para', titleB: 'reponer.', titleC: 'Offcut.',
        lead: "Colección mayorista con varios colores y tallas completas. Mínimo {n} prendas por color y talla.",
        ctaPrimary: 'VER COLECCIÓN', ctaSecondary: 'ÚLTIMA LLAMADA',
        metaStyles: 'Modelos en stock', metaColours: 'Colores', metaMoq: 'Mín. por color/talla',
        entry1: { index: '01 / COLECCIÓN', title: 'Siempre disponible.', sub: 'MAYORISTA',
          text: 'Seis modelos básicos, de tres a cuatro colores cada uno, tallas completas. Reposición en cualquier momento; precio según pedido.', cta: 'VER COLECCIÓN' },
        entry2: { index: '02 / ÚLTIMA LLAMADA', title: 'Las últimas.', sub: 'STOCK FINAL',
          text: 'Piezas únicas, una de cada, clasificadas y medidas. Una línea secundaria: mínimo {n} prendas.', cta: 'VER ÚLTIMA LLAMADA' },
        latestEyebrow: 'Recién llegado', latestTitle: 'Últimas novedades'
      },
      list: {
        regular: { flag: 'MAYORISTA · SIEMPRE DISPONIBLE', title: 'Colección',
          lead: 'Modelos básicos con tallas completas y varios colores, con reposición toda la temporada. Precio bajo consulta: arma una selección y envíala como consulta.' },
        tail: { flag: 'ÚLTIMA LLAMADA · UNA DE CADA', title: 'Última llamada',
          lead: 'Piezas únicas, una de cada, clasificadas y medidas. Línea secundaria: desde {n} prendas.' },
        countRegular: 'MODELOS · REPONIBLES', countTail: 'PRENDAS · UNA DE CADA',
        filters: { colour: 'COLOR', fabric: 'TEJIDO' }
      },
      card: {
        colours: '{n} COLORES', moqFrom: 'MÍN. {n}', sizeRun: 'TALLAS',
        priceOnRequest: 'PRECIO BAJO CONSULTA', collection: 'COLECCIÓN'
      },
      product: {
        colourLabel: 'COLOR', sizeLabel: 'TALLA', qty: 'CANT.',
        coloursCount: '{n} COLORES', moqNote: 'MÍNIMO {n} POR COLOR / TALLA',
        stockLeft: '{n} EN STOCK', addEnquiry: 'AÑADIR A LA CONSULTA',
        viewEnquiry: 'VER CONSULTA ({n})', matrixHint: 'INTRODUCE CANTIDADES — 0 PARA OMITIR',
        belowMoq: 'MÍN. {n}', totalPieces: '{n} PRENDAS', enquiryNote: 'Las consultas se presupuestan por pedido. Aquí no se cobra.',
        sizeRunTitle: 'COLOR × TALLA'
      },
      enquiry: {
        eyebrow: 'Consulta mayorista', title: 'Consulta',
        lead: 'Revisa las piezas y cantidades, y envíala. Respondemos con precio y plazo.',
        emptyTitle: 'Tu consulta está vacía', emptyText: 'Abre un modelo de la colección e introduce cantidades por color y talla.',
        items: 'LÍNEAS', qty: 'CANT.', pieces: '{n} PRENDAS', total: 'TOTAL PRENDAS',
        contactTitle: 'TUS DATOS', name: 'NOMBRE', company: 'EMPRESA', email: 'CORREO',
        whatsapp: 'WHATSAPP / WECHAT', note: 'NOTA',
        submit: 'ENVIAR CONSULTA', submitting: 'ENVIANDO…',
        successTitle: 'Consulta enviada', successText: 'Hemos recibido tu consulta y responderemos con precio y plazo.',
        number: 'REFERENCIA', back: 'VOLVER A LA COLECCIÓN'
      },
      workbench: {
        eyebrow: 'Taller · Interno', title: 'Flujo de publicación',
        lead: "Analiza las carpetas, genera imágenes y descripciones, revisa la ficha y publícala.",
        steps: { scan: 'ANALIZAR', retouch: 'RETOCAR', details: 'DATOS', publish: 'PUBLICAR' },
        stepHint: {
          scan: 'Actualiza cada nivel de carpetas. Cada carpeta de modelo contiene una carpeta por color.',
          retouch: 'Genera una imagen principal sobre fondo blanco y un contorno por color.',
          details: 'Completa títulos en cuatro idiomas, tallas, stock, mínimo y coste. Esto permite publicar.',
          publish: 'Marca los modelos READY y publícalos.'
        },
        toolbar: { refresh: 'ANALIZAR CARPETAS', retouch: 'RETOCAR TODO', save: 'GUARDAR DATOS', publish: 'PUBLICAR SELECCIÓN', reset: 'RESTABLECER', selectAll: 'TODO', clear: 'LIMPIAR', newType: 'NUEVO TIPO' },
        stats: { styles: 'MODELOS', draft: 'POR RETOCAR', retouched: 'POR COMPLETAR', ready: 'LISTOS', published: 'EN LÍNEA', images: 'IMÁGENES' },
        status: { draft: 'BORRADOR', retouched: 'RETOCADO', ready: 'LISTO', published: 'EN LÍNEA' },
        statusHint: { draft: 'Imágenes sin procesar', retouched: 'Faltan datos', ready: 'Listo para publicar', published: 'Visible en la tienda' },
        treeTitle: 'Carpetas', treeHint: 'Región → categoría → modelo. Haz clic en un modelo para editarlo.',
        gridTitle: 'Modelos', gridHint: 'Una tarjeta por modelo; los colores aparecen dentro.',
        listEmpty: 'Aún no hay nada. Pulsa ANALIZAR CARPETAS.',
        pickStyle: 'Elige un modelo de la lista para editar sus datos.',
        details: {
          titleEn: 'TÍTULO · EN', titleZh: 'TÍTULO · 中文', titleEs: 'TÍTULO · ES', titleFr: 'TÍTULO · FR',
          code: 'REFERENCIA', category: 'CATEGORÍA', style: 'ESTILO', scene: 'OCASIÓN', fabric: 'TEJIDO',
          moq: 'MÍN. POR COLOR/TALLA', price: 'COSTE (INTERNO)',
          colours: 'COLORES Y STOCK', stock: 'STOCK', sizes: 'TALLAS',
          save: 'GUARDAR DATOS', saved: 'Guardado', missing: 'Falta: {list}',
          noImages: 'Retoca este modelo primero'
        },
        types: {
          title: 'Tipos', hint: 'Añade categoría, color, tejido o talla sin tocar código.',
          group: 'GRUPO', key: 'CLAVE (carpeta)', labels: 'NOMBRES EN CUATRO IDIOMAS',
          aliases: 'ALIAS (separados por comas)', add: 'AÑADIR TIPO', added: 'Tipo añadido'
        },
        warnings: {
          missing_style_folder: 'Sin carpeta de modelo: las imágenes están bajo la categoría',
          missing_color_folder: 'Sin carpeta de color: color tomado del archivo',
          missing_category_folder: 'Categoría no reconocida: se usa la predeterminada',
          missing_zone_folder: 'Falta deadstock / collection en el nivel superior'
        },
        msg: { refreshOk: 'Análisis completado · {n} modelos', retouchOk: '{n} imágenes retocadas', saveOk: 'Datos guardados',
          publishOk: '{n} modelos publicados', noReady: 'No hay modelos LISTOS seleccionados', noSelection: 'Elige un modelo primero',
          apiOnly: 'Requiere la API local', typeAdded: 'Tipo añadido' }
      },
      toast: {
        enquiryAdded: 'Añadido · {n} prendas', enquiryCleared: 'Consulta vaciada',
        enquiryOk: 'CONSULTA ENVIADA · {n} PRENDAS', retouchOk: '{n} imágenes retocadas',
        publishOk: '{n} modelos publicados', typeOk: 'Tipo añadido'
      },
      enums: {
        fabric: {
          cotton: 'ALGODÓN', linen_blend: 'LINO MEZCLA', wool_blend: 'LANA MEZCLA', twill: 'SARGA',
          knit_cotton: 'PUNTO DE ALGODÓN', tencel: 'TENCEL', tweed: 'TWEED', corduroy: 'PANA',
          acetate: 'ACETATO', silk_blend: 'SEDA MEZCLA', chiffon: 'GASA', brushed: 'ALGODÓN CEPILLADO'
        }
      }
    },

    fr: {
      announce: ["Mode de gros","Plusieurs coloris","Toutes les tailles"],
      nav: { enquiry: "Demande", deadstock: 'DERNIÈRE CHANCE', collection: 'COLLECTION' },
      home: {
        eyebrow: 'Collection en gros · AH26',
        titleA: 'Faites pour', titleB: 'être réassorties.', titleC: 'Offcut.',
        lead: "Collection de gros en plusieurs coloris et dans toutes les tailles. Minimum {n} pièces par coloris et taille.",
        ctaPrimary: 'VOIR LA COLLECTION', ctaSecondary: 'DERNIÈRE CHANCE',
        metaStyles: 'Modèles en stock', metaColours: 'Coloris', metaMoq: 'Min. par coloris/taille',
        entry1: { index: '01 / COLLECTION', title: 'Toujours disponible.', sub: 'GROS',
          text: 'Six modèles permanents, trois à quatre coloris chacun, toutes les tailles. Réassort à tout moment ; prix sur devis.', cta: 'VOIR LA COLLECTION' },
        entry2: { index: '02 / DERNIÈRE CHANCE', title: 'Les dernières.', sub: 'FINS DE SÉRIE',
          text: 'Pièces uniques, un seul de chaque, gradées et mesurées. Une ligne secondaire : minimum {n} pièces.', cta: 'VOIR DERNIÈRE CHANCE' },
        latestEyebrow: 'Vient d’arriver', latestTitle: 'Dernières pièces'
      },
      list: {
        regular: { flag: 'GROS · TOUJOURS DISPONIBLE', title: 'Collection',
          lead: 'Modèles permanents, toutes les tailles et plusieurs coloris, réassort toute la saison. Prix sur demande : composez une sélection et envoyez-la en demande.' },
        tail: { flag: 'DERNIÈRE CHANCE · UN SEUL DE CHAQUE', title: 'Dernière chance',
          lead: 'Pièces uniques, un seul de chaque, gradées et mesurées. Ligne secondaire : à partir de {n} pièces.' },
        countRegular: 'MODÈLES · RÉASSORT', countTail: 'PIÈCES · UN SEUL DE CHAQUE',
        filters: { colour: 'COULEUR', fabric: 'MATIÈRE' }
      },
      card: {
        colours: '{n} COLORIS', moqFrom: 'MIN. {n}', sizeRun: 'TAILLES',
        priceOnRequest: 'PRIX SUR DEMANDE', collection: 'COLLECTION'
      },
      product: {
        colourLabel: 'COULEUR', sizeLabel: 'TAILLE', qty: 'QTÉ',
        coloursCount: '{n} COLORIS', moqNote: 'MINIMUM {n} PAR COULEUR / TAILLE',
        stockLeft: '{n} EN STOCK', addEnquiry: 'AJOUTER À LA DEMANDE',
        viewEnquiry: 'VOIR LA DEMANDE ({n})', matrixHint: 'SAISISSEZ LES QUANTITÉS — 0 POUR IGNORER',
        belowMoq: 'MIN. {n}', totalPieces: '{n} PIÈCES', enquiryNote: 'Les demandes sont devisées par commande. Aucun paiement ici.',
        sizeRunTitle: 'COULEUR × TAILLE'
      },
      enquiry: {
        eyebrow: 'Demande de gros', title: 'Demande',
        lead: 'Vérifiez les pièces et quantités, puis envoyez. Nous répondons avec prix et délais.',
        emptyTitle: 'Votre demande est vide', emptyText: 'Ouvrez un modèle de la collection et saisissez les quantités par couleur et taille.',
        items: 'LIGNES', qty: 'QTÉ', pieces: '{n} PIÈCES', total: 'TOTAL PIÈCES',
        contactTitle: 'VOS COORDONNÉES', name: 'NOM', company: 'SOCIÉTÉ', email: 'E-MAIL',
        whatsapp: 'WHATSAPP / WECHAT', note: 'NOTE',
        submit: 'ENVOYER LA DEMANDE', submitting: 'ENVOI…',
        successTitle: 'Demande envoyée', successText: 'Nous avons reçu votre demande et répondrons avec prix et délais.',
        number: 'RÉFÉRENCE', back: 'RETOUR À LA COLLECTION'
      },
      workbench: {
        eyebrow: 'Atelier · Interne', title: 'Flux de mise en ligne',
        lead: "Analysez les dossiers, générez les images et descriptions, vérifiez la fiche et publiez-la.",
        steps: { scan: 'ANALYSER', retouch: 'RETOUCHER', details: 'INFOS', publish: 'PUBLIER' },
        stepHint: {
          scan: 'Actualisez chaque niveau de dossier. Chaque dossier de modèle contient un dossier par coloris.',
          retouch: 'Générez une image principale sur fond blanc et un contour par coloris.',
          details: 'Renseignez les titres en quatre langues, tailles, stock, minimum et coût. C’est ce qui rend le modèle publiable.',
          publish: 'Sélectionnez les modèles READY et publiez.'
        },
        toolbar: { refresh: 'ANALYSER LES DOSSIERS', retouch: 'TOUT RETOUCHER', save: 'ENREGISTRER', publish: 'PUBLIER LA SÉLECTION', reset: 'RÉINITIALISER', selectAll: 'TOUT', clear: 'EFFACER', newType: 'NOUVEAU TYPE' },
        stats: { styles: 'MODÈLES', draft: 'À RETOUCHER', retouched: 'À COMPLÉTER', ready: 'PRÊTS', published: 'EN LIGNE', images: 'IMAGES' },
        status: { draft: 'BROUILLON', retouched: 'RETOUCHÉ', ready: 'PRÊT', published: 'EN LIGNE' },
        statusHint: { draft: 'Images non traitées', retouched: 'Informations manquantes', ready: 'Prêt à publier', published: 'Visible sur la boutique' },
        treeTitle: 'Dossiers', treeHint: 'Région → catégorie → modèle. Cliquez sur un modèle pour l’éditer.',
        gridTitle: 'Modèles', gridHint: 'Une carte par modèle ; les coloris sont listés dedans.',
        listEmpty: 'Rien pour l’instant. Lancez ANALYSER LES DOSSIERS.',
        pickStyle: 'Choisissez un modèle dans la liste pour éditer ses informations.',
        details: {
          titleEn: 'TITRE · EN', titleZh: 'TITRE · 中文', titleEs: 'TITRE · ES', titleFr: 'TITRE · FR',
          code: 'RÉFÉRENCE', category: 'CATÉGORIE', style: 'STYLE', scene: 'OCCASION', fabric: 'MATIÈRE',
          moq: 'MIN. PAR COULEUR/TAILLE', price: 'COÛT (INTERNE)',
          colours: 'COLORIS ET STOCK', stock: 'STOCK', sizes: 'TAILLES',
          save: 'ENREGISTRER', saved: 'Enregistré', missing: 'Manque : {list}',
          noImages: 'Retouchez ce modèle d’abord'
        },
        types: {
          title: 'Types', hint: 'Ajoutez catégorie, couleur, matière ou taille sans toucher au code.',
          group: 'GROUPE', key: 'CLÉ (dossier)', labels: 'NOMS EN QUATRE LANGUES',
          aliases: 'ALIAS (séparés par des virgules)', add: 'AJOUTER LE TYPE', added: 'Type ajouté'
        },
        warnings: {
          missing_style_folder: 'Pas de dossier modèle — images directement sous la catégorie',
          missing_color_folder: 'Pas de dossier couleur — couleur prise du fichier',
          missing_category_folder: 'Catégorie non reconnue — valeur par défaut',
          missing_zone_folder: 'Pas de deadstock / collection au premier niveau'
        },
        msg: { refreshOk: 'Analyse terminée · {n} modèles', retouchOk: '{n} images retouchées', saveOk: 'Informations enregistrées',
          publishOk: '{n} modèles publiés', noReady: 'Aucun modèle PRÊT sélectionné', noSelection: 'Choisissez un modèle',
          apiOnly: 'Nécessite l’API locale', typeAdded: 'Type ajouté' }
      },
      toast: {
        enquiryAdded: 'Ajouté · {n} pièces', enquiryCleared: 'Demande effacée',
        enquiryOk: 'DEMANDE ENVOYÉE · {n} PIÈCES', retouchOk: '{n} images retouchées',
        publishOk: '{n} modèles publiés', typeOk: 'Type ajouté'
      },
      enums: {
        fabric: {
          cotton: 'COTON', linen_blend: 'LIN MÉLANGÉ', wool_blend: 'LAINE MÉLANGÉE', twill: 'SERGÉ',
          knit_cotton: 'COTON TRICOTÉ', tencel: 'TENCEL', tweed: 'TWEED', corduroy: 'VELOURS CÔTELÉ',
          acetate: 'ACÉTATE', silk_blend: 'SOIE MÉLANGÉE', chiffon: 'MOUSSELINE', brushed: 'COTON GRATTÉ'
        }
      }
    }
  };

  var STORE_COPY = {
  "zh": {
    "nav": {
      "collection": "批发",
      "deadstock": "尾货",
      "admin": "管理后台"
    },
    "footer": {
      "collection": "批发",
      "deadstock": "尾货"
    },
    "home": {
      "lead": "浏览服装批发商品，选好款式后提交询盘。",
      "ctaPrimary": "查看批发",
      "entry1": {
        "index": "批发",
        "sub": "批发",
        "cta": "查看批发",
        "text": "浏览服装批发商品，选好款式后提交询盘。"
      }
    },
    "card": {
      "collection": "批发"
    },
    "list": {
      "regular": {
        "flag": "批发",
        "title": "批发",
        "lead": "浏览服装批发商品，选好款式后提交询盘。"
      },
      "tail": {
        "title": "尾货",
        "lead": "浏览独立尾货商品，可按品类、尺码和品相筛选。"
      }
    },
    "selection": {
      "lead": "挑选喜欢的尾货商品。",
      "emptyText": "前往尾货页选购商品。"
    },
    "modals": {
      "about": {
        "p1": "浏览服装批发商品，选好款式后提交询盘。"
      }
    },
    "product": {
      "matrixHint": "选择商品规格并填写数量。"
    },
    "workbench": {
      "stepHint": {
        "details": "核对商品图、标题和介绍，填写分类和库存。"
      },
      "details": {
        "price": "尾货售价"
      }
    },
    "enquiry": {
      "eyebrow": "批发询盘",
      "emptyText": "从批发商品页选择商品，加入询盘单。",
      "back": "返回批发"
    }
  },
  "en": {
    "nav": {
      "collection": "WHOLESALE",
      "deadstock": "DEADSTOCK",
      "admin": "Admin"
    },
    "footer": {
      "collection": "WHOLESALE",
      "deadstock": "DEADSTOCK"
    },
    "home": {
      "lead": "Browse wholesale clothing and send an enquiry for the styles you need.",
      "ctaPrimary": "BROWSE WHOLESALE",
      "entry1": {
        "index": "WHOLESALE",
        "sub": "WHOLESALE",
        "cta": "BROWSE WHOLESALE",
        "text": "Browse wholesale clothing and send an enquiry for the styles you need."
      }
    },
    "card": {
      "collection": "WHOLESALE"
    },
    "list": {
      "regular": {
        "flag": "WHOLESALE",
        "title": "WHOLESALE",
        "lead": "Browse wholesale clothing and send an enquiry for the styles you need."
      },
      "tail": {
        "title": "DEADSTOCK",
        "lead": "Browse deadstock by category, size and condition."
      }
    },
    "selection": {
      "lead": "Choose the deadstock pieces you want.",
      "emptyText": "Browse the deadstock page to get started."
    },
    "modals": {
      "about": {
        "p1": "Browse wholesale clothing and send an enquiry for the styles you need."
      }
    },
    "product": {
      "matrixHint": "Choose a variant and enter a quantity."
    },
    "workbench": {
      "stepHint": {
        "details": "Choose a variant and enter a quantity."
      },
      "details": {
        "price": "DEADSTOCK PRICE"
      }
    },
    "enquiry": {}
  },
  "es": {
    "nav": {
      "collection": "MAYORISTA",
      "deadstock": "STOCK FINAL",
      "admin": "Administración"
    },
    "footer": {
      "collection": "MAYORISTA",
      "deadstock": "STOCK FINAL"
    },
    "home": {
      "lead": "Explora la ropa al por mayor y consulta por los modelos que te interesan.",
      "ctaPrimary": "VER MAYORISTA",
      "entry1": {
        "index": "MAYORISTA",
        "sub": "MAYORISTA",
        "cta": "VER MAYORISTA",
        "text": "Explora la ropa al por mayor y consulta por los modelos que te interesan."
      }
    },
    "card": {
      "collection": "MAYORISTA"
    },
    "list": {
      "regular": {
        "flag": "MAYORISTA",
        "title": "MAYORISTA",
        "lead": "Explora la ropa al por mayor y consulta por los modelos que te interesan."
      },
      "tail": {
        "title": "STOCK FINAL",
        "lead": "Explora el stock final por categoría, talla y estado."
      }
    },
    "selection": {
      "lead": "Elige las piezas de stock final.",
      "emptyText": "Visita la página de stock final para empezar."
    },
    "modals": {
      "about": {
        "p1": "Explora la ropa al por mayor y consulta por los modelos que te interesan."
      }
    },
    "product": {
      "matrixHint": "Elige una variante e introduce la cantidad."
    },
    "workbench": {
      "stepHint": {
        "details": "Elige una variante e introduce la cantidad."
      },
      "details": {
        "price": "PRECIO"
      }
    },
    "enquiry": {}
  },
  "fr": {
    "nav": {
      "collection": "VENTE EN GROS",
      "deadstock": "FINS DE SÉRIE",
      "admin": "Administration"
    },
    "footer": {
      "collection": "VENTE EN GROS",
      "deadstock": "FINS DE SÉRIE"
    },
    "home": {
      "lead": "Parcourez les vêtements de gros et envoyez une demande pour les modèles qui vous intéressent.",
      "ctaPrimary": "VOIR LA VENTE EN GROS",
      "entry1": {
        "index": "VENTE EN GROS",
        "sub": "VENTE EN GROS",
        "cta": "VOIR LA VENTE EN GROS",
        "text": "Parcourez les vêtements de gros et envoyez une demande pour les modèles qui vous intéressent."
      }
    },
    "card": {
      "collection": "VENTE EN GROS"
    },
    "list": {
      "regular": {
        "flag": "VENTE EN GROS",
        "title": "VENTE EN GROS",
        "lead": "Parcourez les vêtements de gros et envoyez une demande pour les modèles qui vous intéressent."
      },
      "tail": {
        "title": "FINS DE SÉRIE",
        "lead": "Parcourez les fins de série par catégorie, taille et état."
      }
    },
    "selection": {
      "lead": "Choisissez les articles de fin de série.",
      "emptyText": "Consultez la page des fins de série pour commencer."
    },
    "modals": {
      "about": {
        "p1": "Parcourez les vêtements de gros et envoyez une demande pour les modèles qui vous intéressent."
      }
    },
    "product": {
      "matrixHint": "Choisissez une variante, puis saisissez la quantité."
    },
    "workbench": {
      "stepHint": {
        "details": "Choisissez une variante, puis saisissez la quantité."
      },
      "details": {
        "price": "PRIX"
      }
    },
    "enquiry": {}
  }
};

  function merge(base, extra) {
    Object.keys(extra).forEach(function (k) {
      var v = extra[k];
      if (v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object') {
        merge(base[k], v);
      } else {
        base[k] = v;
      }
    });
    return base;
  }

  if (window.I18N && window.I18N.dict) {
    Object.keys(EXTRA).forEach(function (lang) {
      if (window.I18N.dict[lang]) {
        merge(window.I18N.dict[lang], EXTRA[lang]);
        merge(window.I18N.dict[lang], STORE_COPY[lang]);
      }
    });
  }
})();
