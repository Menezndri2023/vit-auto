/**
 * Traductions — chrome present sur toutes les pages : barre de navigation,
 * barre du bas (mobile), héros d'accueil, barre de recherche, carte véhicule.
 *
 * Ce sont les textes les plus vus du site. Tant qu'ils restaient français, une
 * page « traduite » affichait encore « Réserver », « Détails », « Précédent »
 * en français autour d'un contenu anglais ou arabe.
 */
export default {

  // ─── Barre de navigation ──────────────────────────────────────────────────
  "nav.leisureMenu":  { fr: "Activités et Loisirs", en: "Activities & leisure", ar: "الأنشطة والترفيه", es: "Actividades y ocio", zh: "活动与休闲" },
  "nav.allActivities":{ fr: "Toutes les activités →", en: "All activities →", ar: "← كل الأنشطة", es: "Todas las actividades →", zh: "全部活动 →" },
  "nav.openMenu":     { fr: "Ouvrir le menu", en: "Open menu", ar: "افتح القائمة", es: "Abrir el menú", zh: "打开菜单" },
  "nav.closeMenu":    { fr: "Fermer le menu", en: "Close menu", ar: "أغلق القائمة", es: "Cerrar el menú", zh: "关闭菜单" },
  "nav.more":         { fr: "Plus", en: "More", ar: "المزيد", es: "Más", zh: "更多" },
  "nav.moreOptions":  { fr: "Plus d'options", en: "More options", ar: "خيارات إضافية", es: "Más opciones", zh: "更多选项" },

  "nav.leisure":      { fr: "Loisirs", en: "Leisure", ar: "الترفيه", es: "Ocio", zh: "休闲" },
  "nav.chat":         { fr: "Discussion", en: "Chat", ar: "الدردشة", es: "Chat", zh: "消息" },
  "nav.mainNav":      { fr: "Navigation principale", en: "Main navigation", ar: "التنقل الرئيسي", es: "Navegación principal", zh: "主导航" },

  // ─── Héros de la page d'accueil ───────────────────────────────────────────
  "hero.fromAnywhere": { fr: "au Maroc", en: "in Morocco", ar: "في المغرب", es: "en Marruecos", zh: "在摩洛哥" },
  "hero.desc": {
    fr: "Des loueurs vérifiés à Marrakech, Tanger, Casablanca et Rabat. Le prix est celui du loueur : vous le contactez et le réglez directement. Achat, import et chauffeurs restent disponibles.",
    en: "Verified rental agencies in Marrakech, Tangier, Casablanca and Rabat. The price is the agency's own: you contact and pay them directly. Purchase, import and drivers remain available.",
    ar: "وكالات كراء موثّقة في مراكش وطنجة والدار البيضاء والرباط. السعر هو سعر الوكالة: تتواصل معها وتدفع لها مباشرة. الشراء والاستيراد والسائقون متاحون أيضاً.",
    es: "Arrendadores verificados en Marrakech, Tánger, Casablanca y Rabat. El precio es el del arrendador: lo contactas y le pagas directamente. Compra, importación y chóferes siguen disponibles.",
    zh: "马拉喀什、丹吉尔、卡萨布兰卡和拉巴特的认证租车商。价格由租车商自定：您直接联系并付款。购车、进口和司机服务同样提供。",
  },
  "hero.slideGenerique": { fr: "Les offres de nos partenaires", en: "Our partners' offers", ar: "عروض شركائنا", es: "Las ofertas de nuestros socios", zh: "合作伙伴的报价" },
  "hero.voirCatalogue": { fr: "Voir le catalogue →", en: "See the catalogue →", ar: "عرض الكتالوج ←", es: "Ver el catálogo →", zh: "查看目录 →" },
  "hero.badgeIdentity": { fr: "Identité vérifiée", en: "Verified identity", ar: "هوية موثّقة", es: "Identidad verificada", zh: "身份已认证" },
  "hero.badgePayment":  { fr: "Paiement direct", en: "Direct payment", ar: "دفع مباشر", es: "Pago directo", zh: "直接付款" },
  "hero.badgePrice":    { fr: "Prix fixé par le loueur", en: "Price set by the agency", ar: "سعر تحدده الوكالة", es: "Precio fijado por el arrendador", zh: "价格由租车商自定" },
  "hero.rentIn":        { fr: "Louer à :", en: "Rent in:", ar: "استأجر في:", es: "Alquilar en:", zh: "租车城市：" },
  "hero.ctaRent":       { fr: "Trouver une location", en: "Find a rental", ar: "ابحث عن سيارة للكراء", es: "Buscar un alquiler", zh: "查找租车" },
  "hero.ctaPartner":    { fr: "Vous êtes loueur ? →", en: "Rental agency? →", ar: "← هل أنت وكالة كراء؟", es: "¿Eres arrendador? →", zh: "您是租车商？→" },
  "hero.publishedBy":   { fr: "Publié par", en: "Published by", ar: "نشره", es: "Publicado por", zh: "发布者" },
  "hero.importFrom":    { fr: "Import depuis :", en: "Import from:", ar: "استيراد من:", es: "Importación desde:", zh: "进口自：" },
  "hero.previous":      { fr: "Précédent", en: "Previous", ar: "السابق", es: "Anterior", zh: "上一个" },
  "hero.onRequest":     { fr: "Sur demande", en: "On request", ar: "عند الطلب", es: "Bajo petición", zh: "价格面议" },
  "hero.vehicleAlt":    { fr: "Véhicule VIT AUTO", en: "VIT AUTO vehicle", ar: "مركبة VIT AUTO", es: "Vehículo VIT AUTO", zh: "VIT AUTO 车辆" },
  "hero.vehicle":       { fr: "Véhicule", en: "Vehicle", ar: "مركبة", es: "Vehículo", zh: "车辆" },
  "hero.intlSelection": { fr: "Sélection internationale", en: "International selection", ar: "اختيارات دولية", es: "Selección internacional", zh: "国际精选" },
  "hero.nowSelection":  { fr: "Sélection du moment", en: "Picked right now", ar: "اختيار اللحظة", es: "Selección del momento", zh: "当下精选" },

  // Location au Maroc d'abord (audit commercial du 2026-12-06, §5) : les autres
  // services restent en place, au second plan tant qu'ils n'ont pas d'offre réelle.
  "hero.intlBadge":  { fr: "Location chez des loueurs vérifiés", en: "Rentals from verified agencies", ar: "كراء لدى وكالات موثّقة", es: "Alquiler con arrendadores verificados", zh: "认证租车商出租" },
  "hero.h1a":        { fr: "Louez votre voiture", en: "Rent your car", ar: "استأجر سيارتك", es: "Alquila tu coche", zh: "租一辆车" },
  "hero.partnerFallback": { fr: "Partenaire VIT AUTO", en: "VIT AUTO partner", ar: "شريك VIT AUTO", es: "Socio VIT AUTO", zh: "VIT AUTO 合作伙伴" },
  // ─── Pays des contenus (2026-10-09) ────────────────────────────────────────
  "pays.offresPour":       { fr: "Offres affichées pour :", en: "Showing offers for:", ar: "العروض المعروضة لـ:", es: "Ofertas mostradas para:", zh: "显示以下国家的优惠：" },
  "demo.badge": { fr: "Démonstration", en: "Demo", ar: "عرض توضيحي", es: "Demostración", zh: "演示" },
  "demo.infobulle": { fr: "Annonce de démonstration : elle ne se réserve pas.", en: "Demo listing: it cannot be booked.", ar: "إعلان توضيحي: لا يمكن حجزه.", es: "Anuncio de demostración: no se puede reservar.", zh: "演示信息：无法预订。" },
  "demo.bandeau": { fr: "cette annonce montre à quoi ressemblera ce service dans ce pays. Elle ne se réserve pas et disparaît dès qu'un partenaire publie une annonce réelle.", en: "this listing shows what this service will look like in this country. It cannot be booked and disappears as soon as a partner publishes a real listing.", ar: "يوضح هذا الإعلان شكل هذه الخدمة في هذا البلد. لا يمكن حجزه ويختفي بمجرد أن ينشر شريك إعلاناً حقيقياً.", es: "este anuncio muestra cómo será este servicio en este país. No se puede reservar y desaparece en cuanto un socio publique un anuncio real.", zh: "此信息展示该服务在本国的样子。无法预订，一旦合作伙伴发布真实信息即会消失。" },
  "demo.devenirPartenaire": { fr: "Publier la vôtre", en: "Publish yours", ar: "انشر إعلانك", es: "Publica el tuyo", zh: "发布您的信息" },
  "demo.nonReservable": { fr: "Non réservable", en: "Not bookable", ar: "غير قابل للحجز", es: "No reservable", zh: "不可预订" },
  "pays.repliInternational": { fr: "Pas encore de partenaire en {pays} : voici les offres de tous les pays, le Maroc en tête.", en: "No partner in {pays} yet: here are offers from every country, Morocco first.", ar: "لا يوجد شريك في {pays} بعد: إليك عروض جميع البلدان، والمغرب أولاً.", es: "Aún no hay socios en {pays}: aquí tienes las ofertas de todos los países, Marruecos primero.", zh: "{pays} 暂无合作伙伴：以下是所有国家的报价，摩洛哥优先。" },
  "pays.aucuneOffre":      { fr: "Aucune offre en {pays} pour le moment.", en: "No offers in {pays} yet.", ar: "لا توجد عروض في {pays} حاليًا.", es: "Todavía no hay ofertas en {pays}.", zh: "{pays} 暂无优惠。" },
  "pays.voirInternational": { fr: "Voir les offres internationales", en: "See international offers", ar: "عرض العروض الدولية", es: "Ver ofertas internacionales", zh: "查看国际优惠" },
  "pays.devenirPartenaire": { fr: "Devenir partenaire dans ce pays", en: "Become a partner in this country", ar: "كن شريكًا في هذا البلد", es: "Ser socio en este país", zh: "成为该国合作伙伴" },
  "hero.next":       { fr: "Suivant", en: "Next", ar: "التالي", es: "Siguiente", zh: "下一个" },

  // ─── Barre de recherche ───────────────────────────────────────────────────
  // Accueil et cartes en arabe/anglais/espagnol/chinois (26/12/2026) : ces
  // libellés restaient en français quelle que soit la langue choisie.
  "search.mode":        { fr: "Mode", en: "Mode", ar: "الوضع", es: "Modo", zh: "模式" },
  "search.modeRent":    { fr: "Louer", en: "Rent", ar: "استئجار", es: "Alquilar", zh: "租车" },
  "search.modeBuy":     { fr: "Acheter", en: "Buy", ar: "شراء", es: "Comprar", zh: "购车" },
  "search.location":    { fr: "Localisation", en: "Location", ar: "الموقع", es: "Ubicación", zh: "地点" },
  "search.locationPh":  { fr: "Ville, quartier...", en: "City, neighbourhood...", ar: "المدينة، الحي...", es: "Ciudad, barrio...", zh: "城市、街区……" },
  "home.featuredTag":   { fr: "SÉLECTION DU MOMENT", en: "CURRENT SELECTION", ar: "مختارات اللحظة", es: "SELECCIÓN DEL MOMENTO", zh: "本期精选" },
  "home.featuredTagIntl": { fr: "SÉLECTION INTERNATIONALE", en: "INTERNATIONAL SELECTION", ar: "مختارات دولية", es: "SELECCIÓN INTERNACIONAL", zh: "国际精选" },
  "home.featuredTitle": { fr: "Véhicules en vedette", en: "Featured vehicles", ar: "سيارات مميزة", es: "Vehículos destacados", zh: "推荐车辆" },
  "home.seeCatalogue":  { fr: "Voir tout le catalogue →", en: "See the full catalogue →", ar: "← عرض الفهرس كاملاً", es: "Ver todo el catálogo →", zh: "查看全部车源 →" },
  "alerte.create":      { fr: "Créer une alerte", en: "Create an alert", ar: "إنشاء تنبيه", es: "Crear una alerta", zh: "创建提醒" },
  "alerte.mine":        { fr: "Mes alertes", en: "My alerts", ar: "تنبيهاتي", es: "Mis alertas", zh: "我的提醒" },
  "card.or":            { fr: "ou", en: "or", ar: "أو", es: "o", zh: "或" },
  "search.condition":   { fr: "État", en: "Condition", ar: "الحالة", es: "Estado", zh: "车况" },
  "search.model":       { fr: "Modèle", en: "Model", ar: "الطراز", es: "Modelo", zh: "车型" },
  "search.allModels":   { fr: "Tous modèles", en: "All models", ar: "كل الطرازات", es: "Todos los modelos", zh: "全部车型" },
  "search.reset":       { fr: "Réinitialiser", en: "Reset", ar: "إعادة الضبط", es: "Restablecer", zh: "重置" },
  // Remplace « search.located » (2026-12-16), qui s'inscrivait dans le champ de recherche.
  "search.gpsNoCity":   { fr: "Position trouvée, mais la ville n'a pas pu être déterminée : saisissez-la.", en: "Location found, but the city could not be determined: please type it.", ar: "تم تحديد الموقع، لكن تعذّر تحديد المدينة: يرجى كتابتها.", es: "Ubicación encontrada, pero no se pudo determinar la ciudad: escríbela.", zh: "已获取位置，但无法确定城市：请手动输入。" },
  "search.locatedLabel":{ fr: "Position détectée —", en: "Location detected —", ar: "تم تحديد الموقع —", es: "Ubicación detectada —", zh: "已定位 —" },

  "search.all":       { fr: "Tous", en: "All", ar: "الكل", es: "Todos", zh: "全部" },
  "search.new":       { fr: "Neuf", en: "New", ar: "جديدة", es: "Nuevo", zh: "全新" },
  "search.used":      { fr: "Occasion", en: "Used", ar: "مستعملة", es: "Usado", zh: "二手" },
  "search.go":        { fr: "Chercher", en: "Search", ar: "بحث", es: "Buscar", zh: "搜索" },
  "search.use":       { fr: "Utiliser", en: "Use", ar: "استخدام", es: "Usar", zh: "使用" },
  // Les types de carrosserie : affichés, donc traduits. La VALEUR envoyée au
  // catalogue reste la chaîne française — c'est elle que le serveur indexe.
  "bodyType.SUV":        { fr: "SUV",        en: "SUV",          ar: "دفع رباعي",     es: "SUV",         zh: "SUV" },
  "bodyType.Berline":    { fr: "Berline",    en: "Saloon",       ar: "سيدان",         es: "Sedán",       zh: "轿车" },
  "bodyType.Viano":      { fr: "Viano",      en: "Viano",        ar: "فيانو",         es: "Viano",       zh: "威霆" },
  "bodyType.Monospace":  { fr: "Monospace",  en: "MPV",          ar: "سيارة عائلية",  es: "Monovolumen", zh: "MPV" },
  "bodyType.Citadine":   { fr: "Citadine",   en: "City car",     ar: "سيارة مدينة",   es: "Urbano",      zh: "城市小车" },
  "bodyType.4x4":        { fr: "4x4",        en: "4x4",          ar: "دفع رباعي 4x4", es: "4x4",         zh: "四驱" },
  "bodyType.Sportif":    { fr: "Sportif",    en: "Sports car",   ar: "رياضية",        es: "Deportivo",   zh: "跑车" },
  "bodyType.Pick-up":    { fr: "Pick-up",    en: "Pick-up",      ar: "بيك أب",        es: "Pick-up",     zh: "皮卡" },
  "bodyType.Cabriolet":  { fr: "Cabriolet",  en: "Convertible",  ar: "مكشوفة",        es: "Descapotable", zh: "敞篷车" },
  "bodyType.Utilitaire": { fr: "Utilitaire", en: "Van",          ar: "مركبة نفعية",   es: "Furgoneta",   zh: "厢式货车" },
  "bodyType.Minibus":    { fr: "Minibus",    en: "Minibus",      ar: "حافلة صغيرة",   es: "Microbús",    zh: "小巴" },

  // ─── Carte véhicule ───────────────────────────────────────────────────────
  "card.instant":       { fr: "Instantanée", en: "Instant", ar: "فورية", es: "Instantánea", zh: "即时确认" },
  "card.instantTitle":  { fr: "Confirmée automatiquement, sans attendre le partenaire", en: "Confirmed automatically, without waiting for the partner", ar: "تُؤكَّد تلقائياً دون انتظار الشريك", es: "Confirmada automáticamente, sin esperar al socio", zh: "自动确认，无需等待商家回复" },
  "card.details":       { fr: "Détails", en: "Details", ar: "التفاصيل", es: "Detalles", zh: "详情" },
  "card.book":          { fr: "Réserver", en: "Book", ar: "احجز", es: "Reservar", zh: "预订" },
  "card.freeTestDrive": { fr: "Essai gratuit", en: "Free test drive", ar: "تجربة قيادة مجانية", es: "Prueba gratuita", zh: "免费试驾" },
  "card.badgeSale":     { fr: "Vente", en: "Sale", ar: "للبيع", es: "Venta", zh: "出售" },
  "card.badgeRent":     { fr: "Location", en: "Rental", ar: "للإيجار", es: "Alquiler", zh: "出租" },
  "card.booked":        { fr: "Réservé", en: "Booked", ar: "محجوزة", es: "Reservado", zh: "已预订" },
  "card.prevPhoto":     { fr: "Photo précédente", en: "Previous photo", ar: "الصورة السابقة", es: "Foto anterior", zh: "上一张照片" },
  "card.verifiedShort": { fr: "Vérifié", en: "Verified", ar: "موثّق", es: "Verificado", zh: "已认证" },
  "card.companyVerifiedShort": { fr: "Entreprise vérifiée", en: "Verified business", ar: "شركة موثّقة", es: "Empresa verificada", zh: "企业已认证" },
  "card.companyVerified": { fr: "Registre de commerce contrôlé par VIT AUTO", en: "Trade register checked by VIT AUTO", ar: "السجل التجاري تم التحقق منه من VIT AUTO", es: "Registro mercantil verificado por VIT AUTO", zh: "商业登记已由 VIT AUTO 核验" },
  "hero.statImportOrigins": { fr: "Chine · Dubaï · Europe", en: "China · Dubai · Europe", ar: "الصين · دبي · أوروبا", es: "China · Dubái · Europa", zh: "中国 · 迪拜 · 欧洲" },
  "card.identityVerified": { fr: "Identité du partenaire vérifiée par VIT AUTO", en: "Partner identity verified by VIT AUTO", ar: "هوية الشريك موثّقة من VIT AUTO", es: "Identidad del socio verificada por VIT AUTO", zh: "合作伙伴身份已由 VIT AUTO 验证" },
  "card.removeFav":     { fr: "Retirer des favoris", en: "Remove from favourites", ar: "إزالة من المفضلة", es: "Quitar de favoritos", zh: "取消收藏" },
  "card.available":     { fr: "Disponible", en: "Available", ar: "متاحة", es: "Disponible", zh: "可预订" },
  "card.addFav":        { fr: "Ajouter aux favoris", en: "Add to favourites", ar: "إضافة إلى المفضلة", es: "Añadir a favoritos", zh: "加入收藏" },
  "card.advertiser":    { fr: "Annonceur", en: "Advertiser", ar: "المعلن", es: "Anunciante", zh: "发布方" },
  "card.seePartner":    { fr: "Voir le profil du partenaire", en: "See the partner's profile", ar: "عرض ملف الشريك", es: "Ver el perfil del socio", zh: "查看商家资料" },

  // ─── Libellés restés en dur jusqu'au 2026-09-26 ───────────────────────────
  // Trouvés en renforçant i18n.pagesTraduites.test.js : ils s'affichaient en
  // français dans les cinq langues, dans la barre de navigation et la barre
  // mobile — c'est-à-dire sur TOUTES les pages.
  "nav.menu":       { fr: "Menu", en: "Menu", ar: "القائمة", es: "Menú", zh: "菜单" },
  "nav.myPurchases":{ fr: "Mes achats", en: "My purchases", ar: "مشترياتي", es: "Mis compras", zh: "我的订单" },
  "nav.transit":    { fr: "Zone Transit", en: "Transit zone", ar: "منطقة العبور", es: "Zona de tránsito", zh: "转运专区" },
  "nav.myImports":  { fr: "Mes importations", en: "My imports", ar: "وارداتي", es: "Mis importaciones", zh: "我的进口" },
  "nav.cart":       { fr: "Panier", en: "Cart", ar: "السلة", es: "Carrito", zh: "购物车" },
  "nav.myPurchasesIE": { fr: "Mes achats Import/Export", en: "My import/export purchases", ar: "مشترياتي من الاستيراد/التصدير", es: "Mis compras de importación/exportación", zh: "我的进出口订单" },
  "nav.myProfile":  { fr: "Mon profil", en: "My profile", ar: "ملفي الشخصي", es: "Mi perfil", zh: "我的资料" },
  "nav.seeProfile": { fr: "Voir mon profil", en: "View my profile", ar: "عرض ملفي الشخصي", es: "Ver mi perfil", zh: "查看我的资料" },
  // ─── Barre de navigation refondue (2026-12-01) : navigation par intention ──
  "nav.rent":       { fr: "Louer", en: "Rent", ar: "استئجار", es: "Alquilar", zh: "租车" },
  "nav.buy":        { fr: "Acheter", en: "Buy", ar: "شراء", es: "Comprar", zh: "购车" },
  "nav.parts":      { fr: "Pièces", en: "Parts", ar: "قطع الغيار", es: "Repuestos", zh: "配件" },
  // Menu « Acheter » (2026-12-03) : achat = véhicules (vente nationale, essai),
  // pièces détachées et importation.
  "nav.buyMenu":         { fr: "Achat", en: "Buy", ar: "شراء", es: "Comprar", zh: "购买" },
  "nav.buyVehicles":     { fr: "Véhicules à vendre", en: "Vehicles for sale", ar: "سيارات للبيع", es: "Vehículos en venta", zh: "在售车辆" },
  "nav.buyVehiclesHint": { fr: "Dans votre pays, essai sur rendez-vous", en: "In your country, test drive by appointment", ar: "في بلدك، تجربة بموعد", es: "En su país, prueba con cita", zh: "本国车辆，可预约试驾" },
  "nav.buyParts":        { fr: "Pièces détachées", en: "Spare parts", ar: "قطع الغيار", es: "Repuestos", zh: "汽车配件" },
  "nav.buyPartsHint":    { fr: "Commande et livraison", en: "Order and delivery", ar: "طلب وتوصيل", es: "Pedido y entrega", zh: "下单与配送" },
  "nav.buyImport":       { fr: "Importer un véhicule", en: "Import a vehicle", ar: "استيراد سيارة", es: "Importar un vehículo", zh: "进口车辆" },
  "nav.buyImportHint":   { fr: "Achat à l'étranger, rendu chez vous", en: "Bought abroad, delivered to you", ar: "شراء من الخارج وتوصيل إليك", es: "Compra en el extranjero, entregada en su país", zh: "海外购买，送到您手中" },
  "nav.account":    { fr: "Mon compte", en: "My account", ar: "حسابي", es: "Mi cuenta", zh: "我的账户" },
  // Barre du bas d'un partenaire (2026-12-10) : outil métier, pas catalogue.
  "nav.orders":     { fr: "Commandes", en: "Orders", ar: "الطلبات", es: "Pedidos", zh: "订单" },
  "nav.adminPanel": { fr: "Administration", en: "Administration", ar: "الإدارة", es: "Administración", zh: "管理后台" },
  "nav.signedInAs": { fr: "Connecté en tant que", en: "Signed in as", ar: "متصل باسم", es: "Sesión iniciada como", zh: "当前登录" },
  "cat.rentByCity": { fr: "Location de voiture par ville", en: "Car rental by city", ar: "تأجير السيارات حسب المدينة", es: "Alquiler de coches por ciudad", zh: "按城市租车" },
  "hero.seeListing": { fr: "Voir l'annonce →", en: "View the listing →", ar: "عرض الإعلان →", es: "Ver el anuncio →", zh: "查看房源 →" },
  "search.useGps":  { fr: "Utiliser ma position GPS", en: "Use my GPS location", ar: "استخدام موقعي عبر GPS", es: "Usar mi ubicación GPS", zh: "使用我的 GPS 定位" },
  "login.googleError": { fr: "Erreur de connexion Google.", en: "Google sign-in error.", ar: "خطأ في تسجيل الدخول عبر Google.", es: "Error al iniciar sesión con Google.", zh: "Google 登录出错。" },
  "reg.confirmMyEmail": { fr: "Confirmer mon e-mail", en: "Confirm my email", ar: "تأكيد بريدي الإلكتروني", es: "Confirmar mi correo", zh: "确认我的邮箱" },
  "iel.contactBadge": { fr: "DEMANDE DE CONTACT", en: "CONTACT REQUEST", ar: "طلب تواصل", es: "SOLICITUD DE CONTACTO", zh: "联系请求" },
  "iel.destCountry": { fr: "Pays de destination", en: "Destination country", ar: "بلد الوجهة", es: "País de destino", zh: "目的国" },
  "iel.sourcePh":   { fr: "Pays d'origine…", en: "Country of origin…", ar: "بلد المنشأ…", es: "País de origen…", zh: "来源国…" },
  "iel.sending":    { fr: "Envoi en cours…", en: "Sending…", ar: "جارٍ الإرسال…", es: "Enviando…", zh: "发送中…" },
  "iel.submit":     { fr: "Envoyer ma demande →", en: "Send my request →", ar: "إرسال طلبي →", es: "Enviar mi solicitud →", zh: "提交申请 →" },
  "nf.title":       { fr: "Page introuvable", en: "Page not found", ar: "الصفحة غير موجودة", es: "Página no encontrada", zh: "页面未找到" },
  "nf.desc":        { fr: "Cette page n'existe pas ou a été déplacée. Revenez à l'accueil pour explorer nos véhicules.", en: "This page does not exist or has been moved. Head back to the home page to browse our vehicles.", ar: "هذه الصفحة غير موجودة أو تم نقلها. عُد إلى الصفحة الرئيسية لتصفّح مركباتنا.", es: "Esta página no existe o se ha movido. Vuelve al inicio para explorar nuestros vehículos.", zh: "该页面不存在或已被移动。返回首页浏览我们的车辆。" },
  "nf.home":        { fr: "← Retour à l'accueil", en: "← Back to home", ar: "← العودة إلى الرئيسية", es: "← Volver al inicio", zh: "← 返回首页" },
  "nf.catalogue":   { fr: "Voir le catalogue", en: "Browse the catalogue", ar: "تصفّح الفهرس", es: "Ver el catálogo", zh: "浏览目录" },

  // ─── Mise en avant, carrousel, messagerie, prix (2026-12-26) ──────────────
  "spot.duration":          { fr: "{min} min", en: "{min} min", ar: "{min} دقيقة", es: "{min} min", zh: "{min}分钟" },
  "spot.durationCapacity":  { fr: "{min} min · jusqu'à {n} pers.", en: "{min} min · up to {n} people", ar: "{min} دقيقة · حتى {n} أشخاص", es: "{min} min · hasta {n} personas", zh: "{min}分钟 · 最多{n}人" },
  "hero.slideOf":           { fr: "Annonce {i} sur {n}", en: "Listing {i} of {n}", ar: "الإعلان {i} من {n}", es: "Anuncio {i} de {n}", zh: "第{i}条，共{n}条" },
  "hero.importFromCountry": { fr: "Véhicules à importer depuis : {pays}", en: "Vehicles to import from: {pays}", ar: "مركبات للاستيراد من: {pays}", es: "Vehículos para importar desde: {pays}", zh: "可从以下地区进口的车辆：{pays}" },
  "origine.CN":             { fr: "Chine", en: "China", ar: "الصين", es: "China", zh: "中国" },
  "origine.FR":             { fr: "France", en: "France", ar: "فرنسا", es: "Francia", zh: "法国" },
  "origine.AE":             { fr: "Dubaï", en: "Dubai", ar: "دبي", es: "Dubái", zh: "迪拜" },
  "chat.open":              { fr: "Ouvrir le chat", en: "Open chat", ar: "فتح المحادثة", es: "Abrir el chat", zh: "打开聊天" },
  "chat.close":             { fr: "Fermer la messagerie", en: "Close messages", ar: "إغلاق الرسائل", es: "Cerrar la mensajería", zh: "关闭消息" },
  "chat.send":              { fr: "Envoyer", en: "Send", ar: "إرسال", es: "Enviar", zh: "发送" },
  "chat.backToList":        { fr: "Retour à la liste", en: "Back to the list", ar: "العودة إلى القائمة", es: "Volver a la lista", zh: "返回列表" },
  "chat.options":           { fr: "Options de la conversation", en: "Conversation options", ar: "خيارات المحادثة", es: "Opciones de la conversación", zh: "对话选项" },
  "price.real":             { fr: "réel :", en: "actual:", ar: "الفعلي:", es: "real:", zh: "实际：" },
};
