/**
 * Traductions — reliquat du catalogue et de la fiche véhicule.
 *
 * Ces deux pages passaient déjà largement par t() (94 et 61 appels) : il n'y
 * restait que des libellés isolés, mais ce sont ceux d'une fiche produit —
 * « Année », « Kilométrage », « Boîte de vitesses ». Un seul d'entre eux
 * suffisait à trahir la page.
 */
export default {

  // ─── Catalogue ────────────────────────────────────────────────────────────
  "catalogue.metaTitle": { fr: "Catalogue de véhicules", en: "Vehicle catalogue", ar: "فهرس المركبات", es: "Catálogo de vehículos", zh: "车辆目录" },
  "catalogue.metaDesc": {
    fr: "Louez ou achetez un véhicule au Maroc sur VIT AUTO : voitures, SUV, utilitaires, chauffeurs privés et activités.",
    en: "Rent or buy a vehicle in Morocco on VIT AUTO: cars, SUVs, vans, private chauffeurs and activities.",
    ar: "استأجر أو اشترِ سيارة في المغرب على VIT AUTO: سيارات، دفع رباعي، مركبات نفعية، سائقون خاصون وأنشطة.",
    es: "Alquila o compra un vehículo en Marruecos en VIT AUTO: coches, SUV, utilitarios, chóferes privados y actividades.",
    zh: "在 VIT AUTO 租车或购车（摩洛哥）：轿车、SUV、商用车、私人司机及休闲活动。",
  },
  "catalogue.weatherDependent": { fr: "· 🌤️ selon météo", en: "· 🌤️ weather permitting", ar: "· 🌤️ حسب الطقس", es: "· 🌤️ según el tiempo", zh: "· 🌤️ 视天气而定" },
  "catalogue.leisureByCity":    { fr: "Activités & loisirs par ville", en: "Activities & leisure by city", ar: "الأنشطة والترفيه حسب المدينة", es: "Actividades y ocio por ciudad", zh: "按城市浏览活动与休闲" },
  "catalogue.partsByBrand":     { fr: "Pièces détachées par marque", en: "Spare parts by brand", ar: "قطع الغيار حسب العلامة", es: "Repuestos por marca", zh: "按品牌浏览零配件" },
  "catalogue.partModeLabel": { fr: "Mode de vente des pièces", en: "Parts sale mode", ar: "طريقة بيع القطع", es: "Modo de venta de las piezas", zh: "配件销售方式" },
  "catalogue.partModeAll": { fr: "Toutes", en: "All", ar: "الكل", es: "Todas", zh: "全部" },
  "catalogue.partModeStock": { fr: "En stock", en: "In stock", ar: "متوفرة", es: "En stock", zh: "现货" },
  "catalogue.partModeImport": { fr: "Importées à la commande", en: "Imported to order", ar: "مستوردة عند الطلب", es: "Importadas bajo pedido", zh: "按需进口" },
  "catalogue.yourCountry":      { fr: "votre pays", en: "your country", ar: "بلدك", es: "tu país", zh: "您所在的国家" },
  "catalogue.electric":         { fr: "Électrique", en: "Electric", ar: "كهربائية", es: "Eléctrico", zh: "电动" },

  // ─── Fiche véhicule ───────────────────────────────────────────────────────
  // Année, kilométrage et état réutilisent les clés vehicle.* déjà présentes
  // dans translations.js — elles étaient appelées avec un repli français mort
  // (`t("vehicle.year") || "Année"` : t() ne renvoie jamais de valeur fausse,
  // il renvoie la clé). Le repli est supprimé côté page.
  "fiche.gearbox":     { fr: "Boîte de vitesses", en: "Gearbox", ar: "ناقل الحركة", es: "Caja de cambios", zh: "变速箱" },
  "fiche.interior":    { fr: "Intérieur", en: "Interior", ar: "المقصورة الداخلية", es: "Interior", zh: "内饰" },
  "fiche.electronics": { fr: "Électronique", en: "Electronics", ar: "الإلكترونيات", es: "Electrónica", zh: "电子系统" },
  "fiche.generalNotes":{ fr: "Observations générales :", en: "General observations:", ar: "ملاحظات عامة:", es: "Observaciones generales:", zh: "总体说明：" },
  "fiche.instantBook": { fr: "Réservation instantanée", en: "Instant booking", ar: "حجز فوري", es: "Reserva instantánea", zh: "即时预订" },
  "fiche.fromDays7":   { fr: "(dès 7 jours)", en: "(from 7 days)", ar: "(ابتداءً من ٧ أيام)", es: "(desde 7 días)", zh: "（7 天起）" },
  "fiche.fromDays30":  { fr: "(dès 30 jours)", en: "(from 30 days)", ar: "(ابتداءً من ٣٠ يوماً)", es: "(desde 30 días)", zh: "（30 天起）" },
  "fiche.seasonal":    { fr: "Tarif variable selon la période — voir le détail aux dates choisies", en: "Rate varies by period — see the detail for your dates", ar: "السعر يتغير حسب الفترة — راجع التفاصيل للتواريخ المختارة", es: "Tarifa variable según el periodo — consulta el detalle en tus fechas", zh: "价格随时段浮动——选定日期后查看明细" },
  "fiche.classicCredit":     { fr: "Crédit classique", en: "Classic credit", ar: "قرض تقليدي", es: "Crédito clásico", zh: "传统信贷" },
  "fiche.classicCreditDesc": { fr: "Financement bancaire — propriété immédiate", en: "Bank financing — immediate ownership", ar: "تمويل بنكي — تملّك فوري", es: "Financiación bancaria — propiedad inmediata", zh: "银行融资——即刻拥有产权" },
  "fiche.monthly":     { fr: "Mensualité", en: "Monthly payment", ar: "القسط الشهري", es: "Cuota mensual", zh: "月供" },
  "fiche.duration":    { fr: "Durée", en: "Term", ar: "المدة", es: "Duración", zh: "期限" },
  "fiche.askCredit":   { fr: "Demander ce crédit", en: "Apply for this credit", ar: "اطلب هذا القرض", es: "Solicitar este crédito", zh: "申请该信贷" },
  "fiche.default":     { fr: "défaut", en: "default", ar: "افتراضي", es: "predeterminado", zh: "默认" },
  "fiche.buyImport":   { fr: "Acheter à l'import", en: "Buy on import", ar: "اشترِ عبر الاستيراد", es: "Comprar en importación", zh: "进口购买" },
  "fiche.addedToCart": { fr: "Véhicule ajouté au panier.", en: "Vehicle added to the cart.", ar: "تمت إضافة المركبة إلى السلة.", es: "Vehículo añadido al carrito.", zh: "车辆已加入购物车。" },
  "fiche.alreadyInCart": { fr: "Déjà dans le panier", en: "Already in the cart", ar: "موجودة في السلة", es: "Ya está en el carrito", zh: "已在购物车中" },

  // ─── Rapport d'inspection (fiche véhicule et annonce Import/Export) ───────
  "insp.title":       { fr: "Rapport d'inspection", en: "Inspection report", ar: "تقرير الفحص", es: "Informe de inspección", zh: "检测报告" },
  "insp.engine":      { fr: "Moteur", en: "Engine", ar: "المحرك", es: "Motor", zh: "发动机" },
  "insp.suspension":  { fr: "Suspension", en: "Suspension", ar: "نظام التعليق", es: "Suspensión", zh: "悬挂" },
  "insp.brakes":      { fr: "Freins", en: "Brakes", ar: "الفرامل", es: "Frenos", zh: "刹车" },
  "insp.tires":       { fr: "Pneus", en: "Tyres", ar: "الإطارات", es: "Neumáticos", zh: "轮胎" },
  "insp.bodywork":    { fr: "Carrosserie", en: "Bodywork", ar: "الهيكل", es: "Carrocería", zh: "车身" },
  "insp.battery":     { fr: "Batterie (VE)", en: "Battery (EV)", ar: "البطارية (كهربائية)", es: "Batería (VE)", zh: "电池（电动车）" },
  "insp.excellent":   { fr: "Excellent", en: "Excellent", ar: "ممتاز", es: "Excelente", zh: "优秀" },
  "insp.bon":         { fr: "Bon", en: "Good", ar: "جيد", es: "Bueno", zh: "良好" },
  "insp.moyen":       { fr: "Moyen", en: "Average", ar: "متوسط", es: "Regular", zh: "一般" },
  "insp.mauvais":     { fr: "Mauvais", en: "Poor", ar: "سيئ", es: "Malo", zh: "较差" },
  "insp.na":          { fr: "N/A", en: "N/A", ar: "غير متاح", es: "N/D", zh: "不适用" },
  "cart.add":         { fr: "Ajouter au panier", en: "Add to cart", ar: "أضف إلى السلة", es: "Añadir al carrito", zh: "加入购物车" },

  // ─── Cartes chauffeur / pièce, fiche véhicule (2026-12-26) ────────────────
  "drv.perHour":            { fr: "/h", en: "/hr", ar: "/ساعة", es: "/h", zh: "/小时" },
  "drv.perDay":             { fr: "/jour", en: "/day", ar: "/يوم", es: "/día", zh: "/天" },
  "drv.perHalfDay":         { fr: "/demi-j.", en: "/half-day", ar: "/نصف يوم", es: "/medio día", zh: "/半天" },
  "drv.perTrip":            { fr: "/trajet", en: "/trip", ar: "/رحلة", es: "/trayecto", zh: "/趟" },
  "drv.transfer":           { fr: "Transfert", en: "Transfer", ar: "نقل", es: "Traslado", zh: "接送" },
  "catalogue.partRef":      { fr: "réf.", en: "ref.", ar: "المرجع", es: "ref.", zh: "编号" },
  "langueParlee.Français":  { fr: "Français", en: "French", ar: "الفرنسية", es: "Francés", zh: "法语" },
  "langueParlee.Anglais":   { fr: "Anglais", en: "English", ar: "الإنجليزية", es: "Inglés", zh: "英语" },
  "langueParlee.Arabe":     { fr: "Arabe", en: "Arabic", ar: "العربية", es: "Árabe", zh: "阿拉伯语" },
  "langueParlee.Darija":    { fr: "Darija", en: "Darija (Moroccan Arabic)", ar: "الدارجة", es: "Darija", zh: "摩洛哥阿拉伯语" },
  "langueParlee.Amazigh":   { fr: "Amazigh", en: "Amazigh", ar: "الأمازيغية", es: "Amazigh", zh: "柏柏尔语" },
  "langueParlee.Espagnol":  { fr: "Espagnol", en: "Spanish", ar: "الإسبانية", es: "Español", zh: "西班牙语" },
  "langueParlee.Portugais": { fr: "Portugais", en: "Portuguese", ar: "البرتغالية", es: "Portugués", zh: "葡萄牙语" },
  "langueParlee.Allemand":  { fr: "Allemand", en: "German", ar: "الألمانية", es: "Alemán", zh: "德语" },
  "langueParlee.Italien":   { fr: "Italien", en: "Italian", ar: "الإيطالية", es: "Italiano", zh: "意大利语" },
  "langueParlee.Wolof":     { fr: "Wolof", en: "Wolof", ar: "الولوفية", es: "Wólof", zh: "沃洛夫语" },
  "fiche.defectsOne":       { fr: "{n} défaut signalé", en: "{n} defect reported", ar: "{n} عيب مُبلَّغ عنه", es: "{n} defecto señalado", zh: "已报告{n}处缺陷" },
  "fiche.defectsMany":      { fr: "{n} défauts signalés", en: "{n} defects reported", ar: "{n} عيوب مُبلَّغ عنها", es: "{n} defectos señalados", zh: "已报告{n}处缺陷" },
  "fiche.percentPerYear":   { fr: "% / an", en: "% / year", ar: "% / سنة", es: "% / año", zh: "% / 年" },
  "fiche.fromNDays":        { fr: "dès {n} jours", en: "from {n} days", ar: "ابتداءً من {n} أيام", es: "desde {n} días", zh: "{n}天起" },
  "fiche.goodToKnowBook":   { fr: "Bon à savoir avant de réserver", en: "Good to know before booking", ar: "معلومات مفيدة قبل الحجز", es: "Conviene saber antes de reservar", zh: "预订前须知" },
  "fiche.goodToKnowBuy":    { fr: "Bon à savoir avant d'acheter", en: "Good to know before buying", ar: "معلومات مفيدة قبل الشراء", es: "Conviene saber antes de comprar", zh: "购买前须知" },
  "fiche.cancellation":     { fr: "Annulation :", en: "Cancellation:", ar: "الإلغاء:", es: "Cancelación:", zh: "取消政策：" },
  "etatVehicule.neuf":      { fr: "Neuf", en: "New", ar: "جديدة", es: "Nuevo", zh: "全新" },
  "etatVehicule.commeNeuf": { fr: "Comme neuf", en: "Like new", ar: "كالجديدة", es: "Como nuevo", zh: "近乎全新" },
  "etatVehicule.bonEtat":   { fr: "Bon état", en: "Good condition", ar: "حالة جيدة", es: "Buen estado", zh: "车况良好" },
  "etatVehicule.aReparer":  { fr: "À réparer", en: "Needs repair", ar: "تحتاج إصلاحًا", es: "Para reparar", zh: "需维修" },
  "fiche.anonymousClient":  { fr: "Client VIT AUTO", en: "VIT AUTO customer", ar: "عميل VIT AUTO", es: "Cliente de VIT AUTO", zh: "VIT AUTO 客户" },
};
