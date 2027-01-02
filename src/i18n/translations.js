/**
 * Traductions VIT AUTO — FR / EN / AR / ES / ZH
 * Structure plate : clé → { fr, en, ar, es, zh }
 *
 * Les vagues de traduction ajoutées à partir du 2026-09-25 vivent dans des
 * modules séparés (accueil.js, pagesPubliques.js…) et sont fusionnées en bas
 * de ce fichier : ce fichier-ci dépassait déjà 800 lignes, et une seule
 * rallonge par surface traduite le rendait inconsultable.
 */
import accueil from "./accueil.js";
import pagesPubliques, { LIBELLES_METIER } from "./pagesPubliques.js";
import services from "./services.js";
import pourquoi from "./pourquoi.js";
import chrome from "./chrome.js";
import faq from "./faq.js";
import aide from "./aide.js";
import catalogue from "./catalogue.js";
import partenaires from "./partenaires.js";
import importExport from "./importExport.js";
import tarifs from "./tarifs.js";
import connexion from "./connexion.js";
import logistique from "./logistique.js";
import reservationActivite from "./reservationActivite.js";
import reservationsServices from "./reservationsServices.js";
import bonASavoir from "./bonASavoir.js";
import espaceClient from "./espaceClient.js";
import espacePartenaire from "./espacePartenaire.js";
import tableauBordPartenaire from "./tableauBordPartenaire.js";
import gestionCommande from "./gestionCommande.js";
import ongletsPartenaire from "./ongletsPartenaire.js";
import messagesTableauBord from "./messagesTableauBord.js";
import fenetresPartenaire from "./fenetresPartenaire.js";
import publicationAnnonce from "./publicationAnnonce.js";
import publicationPieceActivite from "./publicationPieceActivite.js";
import tableauBordClient from "./tableauBordClient.js";
import confirmationReservation from "./confirmationReservation.js";
import incoterms from "./incoterms.js";
import tableauBordExportateur from "./tableauBordExportateur.js";
import annonceImportExport from "./annonceImportExport.js";
import conditionsIncoterm from "./conditionsIncoterm.js";
import suiviImportExport from "./suiviImportExport.js";
import verificationIdentite from "./verificationIdentite.js";
import outilsAvancesPartenaire from "./outilsAvancesPartenaire.js";
import venteEssai from "./venteEssai.js";
import entitesPartenaire from "./entitesPartenaire.js";
import importFlotte from "./importFlotte.js";
import adhesionFondateur from "./adhesionFondateur.js";
import servicesIntervenants from "./servicesIntervenants.js";
import missionIntervenant from "./missionIntervenant.js";
import demandeAssurance from "./demandeAssurance.js";
import transactionsImportClient from "./transactionsImportClient.js";
import embaucheChauffeur from "./embaucheChauffeur.js";
import litigesConditions from "./litigesConditions.js";
import adminLeadsVente from "./adminLeadsVente.js";
import espaceTransit from "./espaceTransit.js";
import statistiquesTableau from "./statistiquesTableau.js";
import vitrinePartenaire from "./vitrinePartenaire.js";
import profilPartenaire from "./profilPartenaire.js";
import suiviReservationTextes from "./suiviReservationTextes.js";
import reponseReservation from "./reponseReservation.js";
import avisInvitation from "./avisInvitation.js";
import devisPublic from "./devisPublic.js";
import pagesCompte from "./pagesCompte.js";
import pagesLien from "./pagesLien.js";
import recuReservation from "./recuReservation.js";
import finitionsLangues from "./finitionsLangues.js";
import fenetresCommunes from "./fenetresCommunes.js";
import documentsReservation from "./documentsReservation.js";
import controleService from "./controleService.js";
import reservationFenetres from "./reservationFenetres.js";
import sommesDues from "./sommesDues.js";
import releveCompte from "./releveCompte.js";
import suiviLivraison from "./suiviLivraison.js";
import doubleAuthentification from "./doubleAuthentification.js";
import inviterAvis from "./inviterAvis.js";
import secteursPartenaire from "./secteursPartenaire.js";
import maFormule from "./maFormule.js";
import miseEnAvant from "./miseEnAvant.js";
import missionsChauffeur from "./missionsChauffeur.js";
import calendrierPartenaire from "./calendrierPartenaire.js";
import decoupageFormules from "./decoupageFormules.js";
import comparatifFormules from "./comparatifFormules.js";
import outilsProEspace from "./outilsProEspace.js";

const translations = {

  // ─── Navigation ──────────────────────────────────────────────────────────
  "nav.home":         { fr: "Accueil",           en: "Home",             ar: "الرئيسية",          es: "Inicio",          zh: "首页"    },
  "nav.catalogue":    { fr: "Catalogue",          en: "Catalogue",        ar: "الفهرس",            es: "Catálogo",        zh: "目录"    },
  "nav.services":     { fr: "Services",           en: "Services",         ar: "الخدمات",           es: "Servicios",       zh: "服务"    },
  "nav.publishListing": { fr: "Publier une annonce", en: "List a vehicle", ar: "انشر إعلاناً", es: "Publicar un anuncio", zh: "发布信息" },
  "nav.publish":      { fr: "Publier",            en: "Publish",          ar: "نشر",               es: "Publicar",        zh: "发布"    },
  "nav.mySpace":      { fr: "Mon espace",         en: "My Space",         ar: "فضائي",             es: "Mi espacio",      zh: "我的空间" },
  "nav.plans":        { fr: "Tarifs",             en: "Pricing",          ar: "الأسعار",           es: "Precios",         zh: "价格"    },
  "nav.dashboard":    { fr: "Tableau de bord",    en: "Dashboard",        ar: "لوحة التحكم",       es: "Panel",           zh: "仪表盘"  },
  "nav.profile":      { fr: "Profil",             en: "Profile",          ar: "الملف الشخصي",      es: "Perfil",          zh: "个人资料" },
  "nav.login":        { fr: "Connexion",          en: "Sign In",          ar: "تسجيل الدخول",      es: "Iniciar sesión",  zh: "登录"    },
  "nav.register":     { fr: "Inscription",        en: "Sign Up",          ar: "إنشاء حساب",        es: "Registrarse",     zh: "注册"    },
  "nav.logout":       { fr: "Déconnexion",        en: "Sign Out",         ar: "تسجيل الخروج",      es: "Cerrar sesión",   zh: "退出"    },
  "nav.help":         { fr: "Centre d'aide",      en: "Help Center",      ar: "مركز المساعدة",     es: "Centro de ayuda", zh: "帮助中心" },
  "nav.currency":     { fr: "Devise",             en: "Currency",         ar: "العملة",            es: "Moneda",          zh: "货币" },
  "nav.becomePartner":{ fr: "Devenez partenaire", en: "Become a Partner", ar: "كن شريكاً",         es: "Ser socio",       zh: "成为合作伙伴" },

  // ─── Hero ─────────────────────────────────────────────────────────────────
  "hero.title":     { fr: "La plateforme automobile du Maroc", en: "Morocco's automotive platform", ar: "منصة السيارات في المغرب", es: "La plataforma automovilística de Marruecos", zh: "摩洛哥汽车平台" },
  "hero.subtitle":  { fr: "Location, vente et leasing dans plusieurs pays",   en: "Car rental, sales & leasing across countries", ar: "تأجير وبيع السيارات في عدة دول", es: "Alquiler, venta y leasing en varios países", zh: "多国租车、购车与融资" },
  "hero.cta.rent":  { fr: "Louer maintenant",    en: "Rent Now",    ar: "استأجر الآن",  es: "Alquilar ahora",  zh: "立即租车" },
  "hero.cta.buy":   { fr: "Acheter un véhicule", en: "Buy a Car",   ar: "اشترِ سيارة",  es: "Comprar un auto", zh: "购买车辆" },

  // ─── Catalogue ────────────────────────────────────────────────────────────
  "catalogue.title":    { fr: "Catalogue",              en: "Catalogue",         ar: "الفهرس",          es: "Catálogo",          zh: "目录"     },
  "catalogue.all":      { fr: "Tous",                   en: "All",               ar: "الكل",            es: "Todos",             zh: "全部"     },
  "catalogue.rent":     { fr: "Location",               en: "For Rent",          ar: "للإيجار",         es: "En alquiler",       zh: "出租"     },
  "catalogue.sale":     { fr: "Vente",                  en: "For Sale",          ar: "للبيع",           es: "En venta",          zh: "出售"     },
  "catalogue.noResult": { fr: "Aucun véhicule trouvé",  en: "No vehicle found",  ar: "لا توجد نتائج",   es: "Sin resultados",     zh: "未找到车辆" },
  "catalogue.search":   { fr: "Rechercher...",          en: "Search...",         ar: "بحث...",           es: "Buscar...",         zh: "搜索..."  },
  "catalogue.modeDriver":        { fr: "Chauffeur", en: "Driver", ar: "سائق", es: "Chófer", zh: "司机" },
  "catalogue.modeImportExport":  { fr: "Import/Export", en: "Import/Export", ar: "استيراد/تصدير", es: "Importación/Exportación", zh: "进出口" },
  "catalogue.modeActivities":    { fr: "Activités et Loisirs", en: "Activities & Leisure", ar: "الأنشطة والترفيه", es: "Actividades y ocio", zh: "活动与休闲" },
  "catalogue.modeParts":         { fr: "Pièces détachées", en: "Spare parts", ar: "قطع الغيار", es: "Repuestos", zh: "零配件" },
  "catalogue.partImport":        { fr: "Importation", en: "Imported to order", ar: "استيراد", es: "Importación", zh: "进口订购" },
  "catalogue.partDirect":        { fr: "En stock", en: "In stock", ar: "متوفر", es: "En stock", zh: "现货" },
  "catalogue.partFreeShipping":  { fr: "livraison offerte", en: "free delivery", ar: "توصيل مجاني", es: "envío gratis", zh: "免费配送" },
  "catalogue.partDelivered":     { fr: "livrée", en: "delivered", ar: "يتم التوصيل", es: "con entrega", zh: "配送" },
  "catalogue.partInStock":       { fr: "en stock", en: "in stock", ar: "في المخزون", es: "en stock", zh: "件库存" },
  "catalogue.orderPart":         { fr: "Commander →", en: "Order →", ar: "→ اطلب", es: "Pedir →", zh: "订购 →" },
  "catalogue.resultsCountParts": { fr: "{n} pièce(s)", en: "{n} part(s)", ar: "{n} قطعة", es: "{n} pieza(s)", zh: "{n}个配件" },
  "catalogue.partsBannerTitle":  { fr: "Pièces détachées — livrées chez vous", en: "Spare parts — delivered to you", ar: "قطع غيار — توصيل إلى بابك", es: "Repuestos — entregados en su casa", zh: "零配件 — 送货上门" },
  "catalogue.partsBannerDesc":   { fr: "En stock chez nos partenaires ou importées à la commande. Paiement à la livraison, commande transmise directement au vendeur.", en: "In stock with our partners or imported to order. Pay on delivery, order sent straight to the seller.", ar: "متوفرة لدى شركائنا أو مستوردة عند الطلب. الدفع عند الاستلام، والطلب يُرسل مباشرة إلى البائع.", es: "En stock con nuestros socios o importados bajo pedido. Pago contra entrega, pedido enviado directamente al vendedor.", zh: "合作伙伴现货或按订单进口。货到付款，订单直接发送给卖家。" },
  "catalogue.noPartsAvailable":  { fr: "Aucune pièce disponible", en: "No part available", ar: "لا توجد قطع متاحة", es: "No hay piezas disponibles", zh: "暂无可用配件" },
  "catalogue.partsComingSoon":   { fr: "Nos partenaires publieront bientôt des pièces détachées dans votre zone.", en: "Our partners will soon list spare parts in your area.", ar: "سينشر شركاؤنا قطع غيار في منطقتك قريباً.", es: "Nuestros socios pronto publicarán repuestos en su zona.", zh: "我们的合作伙伴即将在您所在地区发布零配件。" },
  "catalogue.allCountries":  { fr: "Tous pays", en: "All countries", ar: "جميع الدول", es: "Todos los países", zh: "所有国家" },
  "catalogue.sortNewestIe":  { fr: "Plus récentes", en: "Newest", ar: "الأحدث", es: "Más recientes", zh: "最新" },
  "catalogue.sortPriceAsc":  { fr: "Prix croissant", en: "Price: low to high", ar: "السعر تصاعدياً", es: "Precio ascendente", zh: "价格从低到高" },
  "catalogue.sortPriceDesc": { fr: "Prix décroissant", en: "Price: high to low", ar: "السعر تنازلياً", es: "Precio descendente", zh: "价格从高到低" },
  "catalogue.fuelGasoline":  { fr: "Essence", en: "Gasoline", ar: "بنزين", es: "Gasolina", zh: "汽油" },
  "catalogue.fuelDiesel":    { fr: "Diesel", en: "Diesel", ar: "ديزل", es: "Diésel", zh: "柴油" },
  "catalogue.fuelHybrid":    { fr: "Hybride", en: "Hybrid", ar: "هجين", es: "Híbrido", zh: "混合动力" },
  "catalogue.fuelPluginHybrid": { fr: "Hybride rech.", en: "Plug-in hybrid", ar: "هجين قابل للشحن", es: "Híbrido enchufable", zh: "插电混动" },
  "catalogue.fuelElectric":  { fr: "Électrique", en: "Electric", ar: "كهربائي", es: "Eléctrico", zh: "电动" },
  "catalogue.fuelLpg":       { fr: "GPL", en: "LPG", ar: "غاز البترول المسال", es: "GLP", zh: "液化石油气" },
  "catalogue.fuelOther":     { fr: "Autre", en: "Other", ar: "أخرى", es: "Otro", zh: "其他" },
  "catalogue.ieBadge":       { fr: "Import/Export", en: "Import/Export", ar: "استيراد/تصدير", es: "Importación/Exportación", zh: "进出口" },
  "catalogue.conditionNew":  { fr: "Neuf", en: "New", ar: "جديد", es: "Nuevo", zh: "全新" },
  "catalogue.conditionUsed": { fr: "Occasion", en: "Used", ar: "مستعمل", es: "Usado", zh: "二手" },
  "catalogue.conditionRefurbished": { fr: "Reconditionné", en: "Refurbished", ar: "مجدّد", es: "Reacondicionado", zh: "翻新" },
  "catalogue.negotiable":    { fr: "Négociable", en: "Negotiable", ar: "قابل للتفاوض", es: "Negociable", zh: "可议价" },
  "catalogue.viewMore":      { fr: "Voir →", en: "View →", ar: "→ عرض", es: "Ver →", zh: "查看 →" },
  "catalogue.driverDefaultTitle": { fr: "Chauffeur professionnel", en: "Professional driver", ar: "سائق محترف", es: "Chófer profesional", zh: "专业司机" },
  "catalogue.driverExperience":   { fr: "{n} ans d'expérience", en: "{n} years of experience", ar: "{n} سنوات خبرة", es: "{n} años de experiencia", zh: "{n}年经验" },
  "catalogue.driverVerifiedBoth": { fr: "Identité et permis vérifiés", en: "ID and licence verified", ar: "تم التحقق من الهوية والرخصة", es: "Identidad y permiso verificados", zh: "身份和驾照已验证" },
  "catalogue.driverVerifiedId":   { fr: "Identité vérifiée", en: "ID verified", ar: "تم التحقق من الهوية", es: "Identidad verificada", zh: "身份已验证" },
  "catalogue.driverVerifiedLicense": { fr: "Permis vérifié", en: "Licence verified", ar: "تم التحقق من الرخصة", es: "Permiso verificado", zh: "驾照已验证" },
  "catalogue.driverWithVehicle":  { fr: "Avec véhicule{type}", en: "With vehicle{type}", ar: "مع سيارة{type}", es: "Con vehículo{type}", zh: "配车{type}" },
  "catalogue.driverNoVehicle":    { fr: "Sans véhicule", en: "No vehicle", ar: "بدون سيارة", es: "Sin vehículo", zh: "无车" },
  "catalogue.priceOnRequest":     { fr: "Sur devis", en: "On request", ar: "عند الطلب", es: "Bajo presupuesto", zh: "面议" },
  "catalogue.hireDriver":         { fr: "Employer →", en: "Hire →", ar: "→ توظيف", es: "Contratar →", zh: "雇佣 →" },
  "catalogue.perSessionSuffix": { fr: " / sortie", en: " / session", ar: " / جلسة", es: " / sesión", zh: " / 次" },
  "catalogue.perPersonSuffix":  { fr: " / pers.", en: " / person", ar: " / شخص", es: " / persona", zh: " / 人" },
  "catalogue.trialAvailableBadge": { fr: "Essai disponible", en: "Trial available", ar: "تجربة متاحة", es: "Prueba disponible", zh: "提供试用" },
  "catalogue.activityDurationCapacity": { fr: "⏱️ {min} min · 👥 jusqu'à {n} pers.", en: "⏱️ {min} min · 👥 up to {n} people", ar: "⏱️ {min} دقيقة · 👥 حتى {n} أشخاص", es: "⏱️ {min} min · 👥 hasta {n} personas", zh: "⏱️ {min}分钟 · 👥 最多{n}人" },
  "catalogue.bookActivity": { fr: "Réserver →", en: "Book →", ar: "→ احجز", es: "Reservar →", zh: "预订 →" },
  "catalogue.filterAll":            { fr: "Tous", en: "All", ar: "الكل", es: "Todos", zh: "全部" },
  "catalogue.transmissionAuto":     { fr: "Automatique", en: "Automatic", ar: "أوتوماتيكي", es: "Automática", zh: "自动挡" },
  "catalogue.transmissionManual":   { fr: "Manuelle", en: "Manual", ar: "يدوي", es: "Manual", zh: "手动挡" },
  "catalogue.sortDefault":          { fr: "Par défaut", en: "Default", ar: "الافتراضي", es: "Predeterminado", zh: "默认排序" },
  "catalogue.sortNewest":           { fr: "Plus récent", en: "Newest", ar: "الأحدث", es: "Más reciente", zh: "最新" },
  "catalogue.countryDetectedToast": { fr: "Pays détecté : {country}", en: "Country detected: {country}", ar: "تم تحديد الدولة: {country}", es: "País detectado: {country}", zh: "已检测到国家：{country}" },
  "catalogue.detectionFailedError": { fr: "Détection impossible.", en: "Detection failed.", ar: "تعذر التحديد.", es: "Detección fallida.", zh: "检测失败。" },
  // « Près de moi » (2026-12-16) : un message par cause — tout échec s'affichait jusqu'ici comme un refus.
  "catalogue.geoUnavailableError":  { fr: "Position indisponible : activez la localisation de l'appareil, puis réessayez.", en: "Location unavailable: turn on your device's location, then try again.", ar: "الموقع غير متاح: فعّل خدمة تحديد الموقع في جهازك ثم أعد المحاولة.", es: "Ubicación no disponible: activa la localización del dispositivo y vuelve a intentarlo.", zh: "无法获取位置：请开启设备定位后重试。" },
  "catalogue.geoTimeoutError":      { fr: "La position met trop de temps à arriver : réessayez près d'une fenêtre.", en: "Your location is taking too long: try again near a window.", ar: "يستغرق تحديد الموقع وقتاً طويلاً: أعد المحاولة بالقرب من نافذة.", es: "La ubicación tarda demasiado: inténtalo de nuevo cerca de una ventana.", zh: "定位耗时过长：请靠近窗户后重试。" },
  "catalogue.nearMeHint":           { fr: "Triés par distance · {n} annonce(s) localisée(s)", en: "Sorted by distance · {n} located listing(s)", ar: "مرتبة حسب المسافة · {n} إعلان محدد الموقع", es: "Ordenados por distancia · {n} anuncio(s) localizado(s)", zh: "按距离排序 · {n} 条已定位信息" },
  "catalogue.nearMeCityHint":       { fr: "puis {n} à {ville}, adresse exacte non indiquée", en: "then {n} in {ville}, exact address not given", ar: "ثم {n} في {ville}، العنوان الدقيق غير محدد", es: "luego {n} en {ville}, dirección exacta no indicada", zh: "其后 {n} 条位于 {ville}，未提供确切地址" },
  "catalogue.addressNotGiven":      { fr: "adresse exacte non indiquée", en: "exact address not given", ar: "العنوان الدقيق غير محدد", es: "dirección exacta no indicada", zh: "未提供确切地址" },
  "catalogue.geoPermissionError":   { fr: "Impossible d'obtenir votre position. Vérifiez les autorisations de localisation.", en: "Could not get your location. Check location permissions.", ar: "تعذر الحصول على موقعك. تحقق من أذونات تحديد الموقع.", es: "No se pudo obtener su ubicación. Verifique los permisos de localización.", zh: "无法获取您的位置，请检查定位权限。" },
  "catalogue.ieRefreshedToast":     { fr: "Annonces Import/Export actualisées", en: "Import/Export listings refreshed", ar: "تم تحديث إعلانات الاستيراد/التصدير", es: "Anuncios de Importación/Exportación actualizados", zh: "进出口信息已刷新" },
  "catalogue.refreshedToast":       { fr: "Catalogue actualisé", en: "Catalogue refreshed", ar: "تم تحديث الفهرس", es: "Catálogo actualizado", zh: "目录已刷新" },
  "catalogue.refreshTooltip":  { fr: "Actualiser", en: "Refresh", ar: "تحديث", es: "Actualizar", zh: "刷新" },
  "catalogue.pageTitleImportExport": { fr: "Import / Export", en: "Import / Export", ar: "استيراد / تصدير", es: "Importación / Exportación", zh: "进口 / 出口" },
  "catalogue.pageTitleDrivers":      { fr: "Chauffeurs", en: "Drivers", ar: "السائقون", es: "Chóferes", zh: "司机" },
  "catalogue.pageTitleActivities":   { fr: "Activités et Loisirs", en: "Activities & Leisure", ar: "الأنشطة والترفيه", es: "Actividades y ocio", zh: "活动与休闲" },
  "catalogue.pageTitleDefault":      { fr: "Catalogue", en: "Catalogue", ar: "الفهرس", es: "Catálogo", zh: "目录" },
  "catalogue.searchPlaceholderIe":       { fr: "Marque, modèle, pays d'origine…", en: "Brand, model, country of origin…", ar: "الماركة، الموديل، بلد المنشأ…", es: "Marca, modelo, país de origen…", zh: "品牌、型号、原产国…" },
  "catalogue.searchPlaceholderDriver":   { fr: "Nom, zone…", en: "Name, area…", ar: "الاسم، المنطقة…", es: "Nombre, zona…", zh: "姓名、区域…" },
  "catalogue.searchPlaceholderActivity": { fr: "Activité, ville…", en: "Activity, city…", ar: "النشاط، المدينة…", es: "Actividad, ciudad…", zh: "活动、城市…" },
  "catalogue.searchPlaceholderDefault":  { fr: "Marque, modèle, ville…", en: "Brand, model, city…", ar: "الماركة، الموديل، المدينة…", es: "Marca, modelo, ciudad…", zh: "品牌、型号、城市…" },
  "catalogue.filterAllShort": { fr: "Tout", en: "All", ar: "الكل", es: "Todo", zh: "全部" },
  "catalogue.resultsCountIe":         { fr: "{n} annonce(s) internationale(s)", en: "{n} international listing(s)", ar: "{n} إعلان/إعلانات دولية", es: "{n} anuncio(s) internacional(es)", zh: "{n}条国际信息" },
  "catalogue.resultsCountDrivers":    { fr: "{n} chauffeur(s)", en: "{n} driver(s)", ar: "{n} سائق/سائقين", es: "{n} chófer(es)", zh: "{n}名司机" },
  "catalogue.resultsCountActivities": { fr: "{n} activité(s)", en: "{n} activity/activities", ar: "{n} نشاط/أنشطة", es: "{n} actividad(es)", zh: "{n}项活动" },
  "catalogue.resultsCountVehicles":   { fr: "{n} véhicule(s)", en: "{n} vehicle(s)", ar: "{n} سيارة/سيارات", es: "{n} vehículo(s)", zh: "{n}辆车" },
  "catalogue.clearAll":  { fr: "Tout effacer", en: "Clear all", ar: "مسح الكل", es: "Borrar todo", zh: "清除全部" },
  "catalogue.filterByCountryTooltip": { fr: "Filtrer les annonces par pays", en: "Filter listings by country", ar: "تصفية الإعلانات حسب الدولة", es: "Filtrar anuncios por país", zh: "按国家筛选信息" },
  "catalogue.allCountriesInternational": { fr: "Tous pays (International)", en: "All countries (International)", ar: "جميع الدول (دولي)", es: "Todos los países (Internacional)", zh: "所有国家（国际）" },
  "catalogue.detectCountryTooltip": { fr: "Détecter mon pays via ma position (plus précis que l'IP)", en: "Detect my country via my location (more accurate than IP)", ar: "تحديد بلدي عبر موقعي (أدق من عنوان IP)", es: "Detectar mi país por ubicación (más preciso que la IP)", zh: "通过位置检测我的国家（比IP更精确）" },
  "catalogue.detectingLabel": { fr: "Détection…", en: "Detecting…", ar: "جارٍ التحديد…", es: "Detectando…", zh: "检测中…" },
  "catalogue.detectLabel":    { fr: "Détecter", en: "Detect", ar: "تحديد", es: "Detectar", zh: "检测" },
  "catalogue.disableNearMeTooltip": { fr: "Désactiver le tri par proximité", en: "Disable sorting by proximity", ar: "إلغاء الترتيب حسب القرب", es: "Desactivar orden por proximidad", zh: "关闭按距离排序" },
  "catalogue.enableNearMeTooltip":  { fr: "Trier les véhicules par distance depuis ma position", en: "Sort vehicles by distance from my location", ar: "ترتيب السيارات حسب المسافة من موقعي", es: "Ordenar vehículos por distancia desde mi ubicación", zh: "按距离我的位置排序车辆" },
  "catalogue.locating":     { fr: "Localisation…", en: "Locating…", ar: "جارٍ تحديد الموقع…", es: "Localizando…", zh: "定位中…" },
  "catalogue.nearMeActive":   { fr: "Près de moi", en: "Near me", ar: "بالقرب مني", es: "Cerca de mí", zh: "附近" },
  "catalogue.nearMeInactive": { fr: "Près de moi", en: "Near me", ar: "بالقرب مني", es: "Cerca de mí", zh: "附近" },
  "catalogue.filtersButton":  { fr: "Filtres", en: "Filters", ar: "الفلاتر", es: "Filtros", zh: "筛选" },
  "catalogue.filtersDrawerTitle": { fr: "Filtres", en: "Filters", ar: "الفلاتر", es: "Filtros", zh: "筛选" },
  "catalogue.resetButton":        { fr: "Réinitialiser", en: "Reset", ar: "إعادة تعيين", es: "Restablecer", zh: "重置" },
  "catalogue.maxPricePerDayTitle":  { fr: "Prix max / jour", en: "Max price / day", ar: "السعر الأقصى / اليوم", es: "Precio máx. / día", zh: "最高价格/天" },
  "catalogue.maxSalePriceTitle":    { fr: "Prix max (vente)", en: "Max price (sale)", ar: "السعر الأقصى (بيع)", es: "Precio máx. (venta)", zh: "最高售价" },
  "catalogue.stateFilterTitle":     { fr: "État", en: "Condition", ar: "الحالة", es: "Estado", zh: "状态" },
  "catalogue.durationFilterTitle":  { fr: "Durée", en: "Duration", ar: "المدة", es: "Duración", zh: "时长" },
  "catalogue.durationShort": { fr: "Courte", en: "Short", ar: "قصيرة", es: "Corta", zh: "短期" },
  "catalogue.durationLong":  { fr: "Longue", en: "Long", ar: "طويلة", es: "Larga", zh: "长期" },
  "catalogue.fuelFilterTitle":         { fr: "Carburant", en: "Fuel", ar: "الوقود", es: "Combustible", zh: "燃料" },
  "catalogue.transmissionFilterTitle": { fr: "Transmission", en: "Transmission", ar: "ناقل الحركة", es: "Transmisión", zh: "变速箱" },
  "catalogue.resetFiltersButton":      { fr: "↺ Réinitialiser les filtres", en: "↺ Reset filters", ar: "↺ إعادة تعيين الفلاتر", es: "↺ Restablecer filtros", zh: "↺ 重置筛选" },
  "catalogue.noVehiclesFoundTitle": { fr: "Aucun véhicule trouvé", en: "No vehicle found", ar: "لم يتم العثور على سيارات", es: "No se encontró ningún vehículo", zh: "未找到车辆" },
  "catalogue.noVehiclesFoundDesc":  { fr: "Modifiez vos filtres ou explorez tout le catalogue.", en: "Adjust your filters or browse the full catalogue.", ar: "عدّل الفلاتر أو تصفّح الفهرس بالكامل.", es: "Ajuste sus filtros o explore todo el catálogo.", zh: "请调整筛选条件或浏览完整目录。" },
  "catalogue.viewAllVehicles":      { fr: "Voir tous les véhicules", en: "View all vehicles", ar: "عرض جميع السيارات", es: "Ver todos los vehículos", zh: "查看所有车辆" },
  "catalogue.shownOf":  { fr: "{n} sur {total} véhicules affichés", en: "{n} of {total} vehicles shown", ar: "عرض {n} من أصل {total} سيارة", es: "{n} de {total} vehículos mostrados", zh: "已显示 {n} / {total} 辆车" },
  "catalogue.showMore": { fr: "Afficher {n} véhicules de plus", en: "Show {n} more vehicles", ar: "عرض {n} سيارات إضافية", es: "Mostrar {n} vehículos más", zh: "再显示 {n} 辆车" },
  "catalogue.noDriverSearchResults": { fr: "Aucun résultat pour cette recherche", en: "No results for this search", ar: "لا توجد نتائج لهذا البحث", es: "Sin resultados para esta búsqueda", zh: "未找到相关结果" },
  "catalogue.noDriversAvailable":    { fr: "Aucun chauffeur disponible", en: "No driver available", ar: "لا يوجد سائق متاح", es: "No hay chóferes disponibles", zh: "暂无可用司机" },
  "catalogue.tryAnotherTerm":        { fr: "Essayez un autre terme.", en: "Try another search term.", ar: "جرّب كلمة بحث أخرى.", es: "Pruebe con otro término.", zh: "请尝试其他关键词。" },
  "catalogue.driversComingSoon":     { fr: "Nos partenaires proposeront bientôt des chauffeurs dans votre zone.", en: "Our partners will soon offer drivers in your area.", ar: "سيقدم شركاؤنا قريباً سائقين في منطقتك.", es: "Nuestros socios pronto ofrecerán chóferes en su zona.", zh: "我们的合作伙伴即将在您所在地区提供司机服务。" },
  "catalogue.carsWithDriverTitle":   { fr: "Voitures avec chauffeur", en: "Cars with a driver", ar: "سيارات مع سائق", es: "Coches con chófer", zh: "带司机的车辆" },
  "catalogue.carsWithDriverDesc":    { fr: "Ces loueurs proposent leur véhicule avec un chauffeur.", en: "These rental partners offer their vehicle with a driver.", ar: "يقدم هؤلاء المؤجرون سياراتهم مع سائق.", es: "Estos arrendadores ofrecen su vehículo con chófer.", zh: "这些租车伙伴提供带司机的车辆。" },
  "catalogue.clearSearch":           { fr: "Effacer la recherche", en: "Clear search", ar: "مسح البحث", es: "Borrar búsqueda", zh: "清除搜索" },
  "catalogue.ieBannerTitle": { fr: "Véhicules disponibles à l'import", en: "Vehicles available for import", ar: "سيارات متاحة للاستيراد", es: "Vehículos disponibles para importar", zh: "可进口车辆" },
  "catalogue.ieBannerDesc":  { fr: "Annonces publiées par nos importateurs certifiés — Chine, Dubaï, Europe & Afrique", en: "Listings published by our certified importers — China, Dubai, Europe & Africa", ar: "إعلانات منشورة من قبل مستوردينا المعتمدين — الصين، دبي، أوروبا وأفريقيا", es: "Anuncios publicados por nuestros importadores certificados — China, Dubái, Europa y África", zh: "由我们认证进口商发布——中国、迪拜、欧洲及非洲" },
  "catalogue.viewAllIeListings": { fr: "Voir toutes les annonces →", en: "View all listings →", ar: "→ عرض جميع الإعلانات", es: "Ver todos los anuncios →", zh: "查看全部信息 →" },
  "catalogue.learnMore":         { fr: "En savoir plus", en: "Learn more", ar: "معرفة المزيد", es: "Saber más", zh: "了解更多" },
  "catalogue.noFilterResults":       { fr: "Aucun résultat pour ce filtre", en: "No results for this filter", ar: "لا توجد نتائج لهذا الفلتر", es: "Sin resultados para este filtro", zh: "该筛选条件无结果" },
  "catalogue.noIeListingsAvailable": { fr: "Aucune annonce disponible", en: "No listing available", ar: "لا يوجد إعلان متاح", es: "No hay anuncios disponibles", zh: "暂无可用信息" },
  "catalogue.tryAnotherFilter":      { fr: "Essayez un autre filtre.", en: "Try another filter.", ar: "جرّب فلتراً آخر.", es: "Pruebe con otro filtro.", zh: "请尝试其他筛选条件。" },
  "catalogue.ieListingsComingSoon":  { fr: "Les importateurs partenaires publieront bientôt leurs annonces.", en: "Partner importers will soon publish their listings.", ar: "سينشر المستوردون الشركاء إعلاناتهم قريباً.", es: "Los importadores socios publicarán pronto sus anuncios.", zh: "合作进口商即将发布相关信息。" },
  "catalogue.clearFilters":          { fr: "Effacer les filtres", en: "Clear filters", ar: "مسح الفلاتر", es: "Borrar filtros", zh: "清除筛选" },
  "catalogue.viewAllNIeListings":    { fr: "Voir les {n} annonces →", en: "View all {n} listings →", ar: "→ عرض الإعلانات الـ {n}", es: "Ver los {n} anuncios →", zh: "查看全部{n}条信息 →" },
  "catalogue.activitiesBannerTitle": { fr: "Activités & sorties", en: "Activities & outings", ar: "أنشطة ورحلات", es: "Actividades y salidas", zh: "活动与出游" },
  "catalogue.activitiesBannerDesc":  { fr: "Quad, Surf, Montgolfière, Jetski, Jet privé, Bateau et bien d'autres — réservez directement, essai possible sur certaines annonces", en: "Quad biking, Surfing, Hot air balloon, Jet ski, Private jet, Boat and more — book directly, trial available on some listings", ar: "دراجة رباعية، ركوب الأمواج، منطاد، جيت سكي، طائرة خاصة، قارب وأكثر — احجز مباشرة، التجربة متاحة على بعض الإعلانات", es: "Quad, Surf, Globo aerostático, Moto acuática, Jet privado, Barco y más — reserve directamente, prueba disponible en algunos anuncios", zh: "沙滩车、冲浪、热气球、水上摩托艇、私人飞机、游艇等——直接预订，部分项目提供试用" },
  "catalogue.noActivitiesAvailable": { fr: "Aucune activité disponible", en: "No activity available", ar: "لا يوجد نشاط متاح", es: "No hay actividades disponibles", zh: "暂无可用活动" },
  "catalogue.activitiesComingSoon":  { fr: "Nos partenaires publieront bientôt des activités dans votre zone.", en: "Our partners will soon publish activities in your area.", ar: "سينشر شركاؤنا أنشطة في منطقتك قريباً.", es: "Nuestros socios pronto publicarán actividades en su zona.", zh: "我们的合作伙伴即将在您所在地区发布相关活动。" },
  "catalogue.drawerMaxPricePerDay": { fr: "Prix max / jour — {price}", en: "Max price / day — {price}", ar: "السعر الأقصى / اليوم — {price}", es: "Precio máx. / día — {price}", zh: "最高价格/天 — {price}" },
  "catalogue.drawerMaxSalePrice":   { fr: "Prix max (vente) — {price}", en: "Max price (sale) — {price}", ar: "السعر الأقصى (بيع) — {price}", es: "Precio máx. (venta) — {price}", zh: "最高售价 — {price}" },
  "catalogue.ieMaxPriceLabel": { fr: "Prix max — {price}", en: "Max price — {price}", ar: "السعر الأقصى — {price}", es: "Precio máx. — {price}", zh: "最高价格 — {price}" },
  "catalogue.modeBuy":  { fr: "Achat", en: "Buy", ar: "شراء", es: "Comprar", zh: "购买" },
  "catalogue.zoneChina":  { fr: "🇨🇳 Chine", en: "🇨🇳 China", ar: "🇨🇳 الصين", es: "🇨🇳 China", zh: "🇨🇳 中国" },
  "catalogue.zoneDubai":  { fr: "🇦🇪 Dubaï / EAU", en: "🇦🇪 Dubai / UAE", ar: "🇦🇪 دبي / الإمارات", es: "🇦🇪 Dubái / EAU", zh: "🇦🇪 迪拜/阿联酋" },
  "catalogue.zoneFrance": { fr: "🇫🇷 France", en: "🇫🇷 France", ar: "🇫🇷 فرنسا", es: "🇫🇷 Francia", zh: "🇫🇷 法国" },
  "catalogue.zoneEurope": { fr: "🇪🇺 Europe", en: "🇪🇺 Europe", ar: "🇪🇺 أوروبا", es: "🇪🇺 Europa", zh: "🇪🇺 欧洲" },
  "catalogue.typeSuv":        { fr: "SUV", en: "SUV", ar: "دفع رباعي", es: "SUV", zh: "SUV" },
  "catalogue.typeSedan":      { fr: "Berline", en: "Sedan", ar: "سيدان", es: "Sedán", zh: "轿车" },
  "catalogue.typeVan":        { fr: "Viano", en: "Viano", ar: "فيانو", es: "Viano", zh: "威霆" },
  "catalogue.typeMinivan":    { fr: "Monospace", en: "Minivan", ar: "ميني فان", es: "Monovolumen", zh: "多功能车" },
  "catalogue.typeCitycar":    { fr: "Citadine", en: "City car", ar: "سيارة مدينة", es: "Coche urbano", zh: "城市代步车" },
  "catalogue.type4x4":        { fr: "4x4", en: "4x4", ar: "دفع رباعي 4x4", es: "4x4", zh: "四驱车" },
  "catalogue.typeSport":      { fr: "Sportif", en: "Sports car", ar: "سيارة رياضية", es: "Deportivo", zh: "跑车" },
  "catalogue.typePickup":     { fr: "Pick-up", en: "Pickup", ar: "بيك أب", es: "Pickup", zh: "皮卡" },
  "catalogue.typeConvertible":{ fr: "Cabriolet", en: "Convertible", ar: "قابلة للتحويل", es: "Descapotable", zh: "敞篷车" },
  "catalogue.typeUtility":    { fr: "Utilitaire", en: "Utility", ar: "مركبة نفعية", es: "Utilitario", zh: "厢式货车" },
  "catalogue.typeMinibus":    { fr: "Minibus", en: "Minibus", ar: "حافلة صغيرة", es: "Minibús", zh: "小型巴士" },

  // ─── Véhicule / Card ─────────────────────────────────────────────────────
  "vehicle.perDay":       { fr: "/ jour",         en: "/ day",           ar: "/ يوم",           es: "/ día",          zh: "/ 天"     },
  "vehicle.available":    { fr: "Disponible",     en: "Available",       ar: "متاح",            es: "Disponible",     zh: "可用"     },
  "vehicle.reserved":     { fr: "Réservé",        en: "Reserved",        ar: "محجوز",           es: "Reservado",      zh: "已预订"   },
  "vehicle.details":      { fr: "Détails",        en: "Details",         ar: "التفاصيل",        es: "Detalles",       zh: "详情"     },
  "vehicle.book":         { fr: "Réserver",       en: "Book Now",        ar: "احجز الآن",       es: "Reservar",       zh: "立即预订" },
  "vehicle.testDrive":    { fr: "Essai gratuit",  en: "Free Test Drive", ar: "تجربة مجانية",    es: "Prueba gratis",  zh: "免费试驾" },
  "vehicle.purchase":     { fr: "Achat",          en: "Purchase",        ar: "الشراء",          es: "Compra",         zh: "购买"     },
  "vehicle.seats":        { fr: "places",         en: "seats",           ar: "مقاعد",           es: "plazas",         zh: "座"       },
  "vehicle.fuel":         { fr: "Carburant",      en: "Fuel",            ar: "الوقود",          es: "Combustible",    zh: "燃料"     },
  "vehicle.transmission": { fr: "Transmission",   en: "Transmission",    ar: "ناقل الحركة",    es: "Transmisión",    zh: "变速箱"   },
  "vehicle.year":         { fr: "Année",          en: "Year",            ar: "السنة",           es: "Año",            zh: "年份"     },
  "vehicle.mileage":      { fr: "Kilométrage",    en: "Mileage",         ar: "المسافة المقطوعة", es: "Kilometraje",   zh: "里程"     },
  "vehicle.color":        { fr: "Couleur",        en: "Color",           ar: "اللون",           es: "Color",          zh: "颜色"     },
  "vehicle.condition":    { fr: "État",           en: "Condition",       ar: "الحالة",          es: "Estado",         zh: "状态"     },

  // ─── Réservation ─────────────────────────────────────────────────────────
  "booking.title":      { fr: "Réservez votre véhicule",   en: "Book your vehicle",      ar: "احجز سيارتك",       es: "Reserva tu vehículo",    zh: "预订您的车辆"  },
  "booking.trial":      { fr: "Demander un essai",         en: "Request a Test Drive",   ar: "طلب تجربة قيادة",   es: "Solicitar prueba",       zh: "申请试驾"     },
  "booking.step1":      { fr: "1. Réservation",            en: "1. Booking",             ar: "١. الحجز",          es: "1. Reserva",             zh: "1. 预订"      },
  "booking.step2":      { fr: "2. Vérification",           en: "2. Verification",        ar: "٢. التحقق",         es: "2. Verificación",        zh: "2. 验证"      },
  "booking.step3":      { fr: "3. Paiement",               en: "3. Payment",             ar: "٣. الدفع",          es: "3. Pago",                zh: "3. 支付"      },
  "booking.delivery":   { fr: "Livraison à domicile",      en: "Home Delivery",          ar: "توصيل للمنزل",      es: "Entrega a domicilio",    zh: "上门送达"     },
  "booking.pickup":     { fr: "Retrait en agence",         en: "Agency Pickup",          ar: "الاستلام من الوكالة", es: "Recogida en agencia",  zh: "门店自取"     },
  "booking.distance":   { fr: "Distance",                  en: "Distance",               ar: "المسافة",            es: "Distancia",             zh: "距离"         },
  "booking.deliveryFee":{ fr: "Frais de livraison",        en: "Delivery Fee",           ar: "رسوم التوصيل",      es: "Gastos de envío",        zh: "配送费"       },
  "booking.gpsDetect":  { fr: "Détecter ma position GPS",  en: "Detect my GPS position", ar: "تحديد موقعي",       es: "Detectar mi posición",   zh: "定位我的位置" },

  // ─── Réservation — étapes & options ────────────────────────────────────────
  "booking.optionBabySeat":   { fr: "Siège bébé",        en: "Baby seat",           ar: "مقعد طفل",           es: "Silla para bebé",     zh: "婴儿座椅"     },
  "booking.optionInsurance":  { fr: "Prime d'assurance", en: "Insurance premium",   ar: "قسط التأمين",        es: "Prima de seguro",     zh: "保险费"       },
  "booking.optionDriver":     { fr: "Chauffeur privé",   en: "Private driver",      ar: "سائق خاص",           es: "Chófer privado",      zh: "私人司机"     },
  "booking.optionGps":        { fr: "GPS intégré",       en: "Built-in GPS",        ar: "نظام تحديد المواقع", es: "GPS integrado",       zh: "内置GPS"      },
  "booking.paymentCard":      { fr: "Carte bancaire",    en: "Credit card",         ar: "بطاقة مصرفية",       es: "Tarjeta bancaria",    zh: "银行卡"       },
  "booking.paymentCash":      { fr: "Espèces sur place", en: "Cash on site",        ar: "نقداً في الموقع",    es: "Efectivo en el lugar",zh: "现场现金支付"  },
  // Parcours client en 3 étapes (22/12/2026).
  "booking.etape1":            { fr: "Dates et options", en: "Dates & options", ar: "التواريخ والخيارات", es: "Fechas y opciones", zh: "日期与选项" },
  "booking.etape1Essai":       { fr: "Date de l'essai", en: "Test drive date", ar: "موعد التجربة", es: "Fecha de la prueba", zh: "试驾日期" },
  "booking.etape1Financement": { fr: "L'offre", en: "The offer", ar: "العرض", es: "La oferta", zh: "方案" },
  "booking.etape2":            { fr: "Vos informations", en: "Your details", ar: "معلوماتك", es: "Sus datos", zh: "您的信息" },
  "booking.etape3":            { fr: "Récapitulatif", en: "Summary", ar: "الملخص", es: "Resumen", zh: "摘要" },
  "booking.delaiReponse":      { fr: "Le partenaire répond sous 2 heures. Sans réponse dans ce délai, la demande est annulée automatiquement et vous êtes prévenu(e).", en: "The partner replies within 2 hours. Without a reply in that time, the request is cancelled automatically and you are notified.", ar: "يرد الشريك خلال ساعتين. إذا لم يرد خلال هذه المدة، تُلغى الطلب تلقائيًا ويتم إبلاغك.", es: "El socio responde en 2 horas. Sin respuesta en ese plazo, la solicitud se cancela automáticamente y se le avisa.", zh: "合作方将在 2 小时内回复。若期间未回复，请求将自动取消并通知您。" },
  "booking.gpsDeniedError":       { fr: "Accès GPS refusé.",       en: "GPS access denied.",       ar: "تم رفض الوصول لتحديد الموقع.", es: "Acceso GPS denegado.",     zh: "GPS访问被拒绝。" },
  "booking.gpsUnavailableError":  { fr: "Position indisponible.",  en: "Position unavailable.",    ar: "الموقع غير متاح.",             es: "Posición no disponible.",  zh: "位置不可用。"   },
  "booking.paymentGatewayDownError": { fr: "La passerelle de paiement est momentanément indisponible. Votre réservation est enregistrée, complétez le paiement depuis votre tableau de bord.", en: "The payment gateway is temporarily unavailable. Your booking is saved — complete payment from your dashboard.", ar: "بوابة الدفع غير متاحة مؤقتاً. تم حفظ حجزك، أكمل الدفع من لوحة التحكم الخاصة بك.", es: "La pasarela de pago no está disponible temporalmente. Su reserva está guardada, complete el pago desde su panel.", zh: "支付网关暂时不可用。您的预订已保存，请从仪表盘完成付款。" },
  "booking.submitFailedGenericError": { fr: "Votre réservation n'a pas pu être enregistrée. Veuillez réessayer.", en: "Your booking could not be saved. Please try again.", ar: "تعذر حفظ حجزك. يرجى المحاولة مرة أخرى.", es: "No se pudo guardar su reserva. Inténtelo de nuevo.", zh: "无法保存您的预订，请重试。" },
  "booking.networkLostError": { fr: "Connexion perdue — votre réservation n'a pas pu être transmise. Vérifiez votre connexion et réessayez.", en: "Connection lost — your booking could not be sent. Check your connection and try again.", ar: "انقطع الاتصال — تعذر إرسال حجزك. تحقق من اتصالك وأعد المحاولة.", es: "Conexión perdida: no se pudo enviar su reserva. Verifique su conexión e inténtelo de nuevo.", zh: "连接中断——无法发送您的预订。请检查网络连接后重试。" },

  // ─── Réservation — KYC gate ─────────────────────────────────────────────────
  "booking.vehicleNotFoundTitle": { fr: "Véhicule introuvable", en: "Vehicle not found", ar: "السيارة غير موجودة", es: "Vehículo no encontrado", zh: "未找到车辆" },
  "booking.vehicleNotFoundDesc":  { fr: "Ce véhicule n'est plus disponible.", en: "This vehicle is no longer available.", ar: "هذه السيارة لم تعد متاحة.", es: "Este vehículo ya no está disponible.", zh: "该车辆已不可用。" },
  "booking.backToCatalogue":      { fr: "← Catalogue", en: "← Catalogue", ar: "→ الفهرس", es: "← Catálogo", zh: "← 返回目录" },
  "booking.back":               { fr: "← Retour", en: "← Back", ar: "→ رجوع", es: "← Volver", zh: "← 返回" },
  "booking.titleTrial":   { fr: "Demande d'essai", en: "Test drive request", ar: "طلب تجربة قيادة", es: "Solicitud de prueba", zh: "试驾申请" },
  "booking.titleCredit":  { fr: "Réserver ce crédit", en: "Reserve this credit plan", ar: "حجز هذا التمويل", es: "Reservar este crédito", zh: "预订此信贷方案" },
  "booking.titleLeasing": { fr: "Réserver ce leasing", en: "Reserve this lease", ar: "حجز هذا الإيجار التمويلي", es: "Reservar este leasing", zh: "预订此租赁方案" },
  "booking.titleRental":  { fr: "Réserver ce véhicule", en: "Book this vehicle", ar: "حجز هذه السيارة", es: "Reservar este vehículo", zh: "预订此车辆" },
  // Affichage client de l'identité (refonte 2026-12-01) : plus de score /100 ni
  // de « INSUFFISANT » — un état clair, et ce qui sera demandé.
  "booking.idOk":      { fr: "Identité vérifiée", en: "Identity verified", ar: "تم التحقق من الهوية", es: "Identidad verificada", zh: "身份已验证" },
  "booking.idPending": { fr: "Pièce d'identité demandée à l'étape « Vos informations »", en: "ID requested at the “Your details” step", ar: "تُطلب وثيقة الهوية في خطوة «معلوماتك»", es: "Documento de identidad solicitado en el paso «Sus datos»", zh: "将在“您的信息”步骤要求提供身份证件" },
  "booking.kycVerifiedScoreBar": { fr: "— Identité vérifiée • {score}/100", en: "— Identity verified • {score}/100", ar: "— تم التحقق من الهوية • {score}/100", es: "— Identidad verificada • {score}/100", zh: "— 身份已验证 • {score}/100" },

  // ─── Réservation — Étape 1 : coordonnées / financement / essai / dates ─────
  "booking.step1ContactTitle":   { fr: "Coordonnées", en: "Contact details", ar: "معلومات الاتصال", es: "Datos de contacto", zh: "联系信息" },
  "booking.firstNamePlaceholder":{ fr: "Prénom *", en: "First name *", ar: "الاسم الأول *", es: "Nombre *", zh: "名字 *" },
  "booking.lastNamePlaceholder": { fr: "Nom *", en: "Last name *", ar: "اسم العائلة *", es: "Apellido *", zh: "姓氏 *" },
  "booking.emailPlaceholder":    { fr: "E-mail *", en: "Email *", ar: "البريد الإلكتروني *", es: "Correo electrónico *", zh: "电子邮箱 *" },
  "booking.phonePlaceholder":    { fr: "Téléphone *", en: "Phone *", ar: "الهاتف *", es: "Teléfono *", zh: "电话 *" },
  "booking.documentsLaterNote":  { fr: "Votre pièce d'identité (et votre permis si nécessaire) vous seront demandés à l'étape « Vos informations », pour conclure la réservation.", en: "Your ID (and driving license if required) will be requested at the “Your details” step, to finalize the booking.", ar: "سيُطلب منك مستند الهوية (ورخصة القيادة إذا لزم الأمر) في خطوة «معلوماتك» لإتمام الحجز.", es: "Se le pedirá su documento de identidad (y su permiso si es necesario) en el paso «Sus datos», para concluir la reserva.", zh: "您的身份证件（如需要还包括驾照）将在“您的信息”步骤用于完成预订。" },
  "booking.documentsTitle":      { fr: "Documents pour conclure la réservation", en: "Documents to finalize the booking", ar: "المستندات لإتمام الحجز", es: "Documentos para concluir la reserva", zh: "完成预订所需文件" },
  "booking.documentsIntro":      { fr: "Ce document est lié à cette réservation : transmis directement au partenaire (il ne vous le redemandera pas) et conservé par VIT AUTO uniquement en cas de litige.", en: "This document is tied to this booking: shared directly with the partner (they won't ask for it again) and kept by VIT AUTO only in case of a dispute.", ar: "هذا المستند مرتبط بهذا الحجز: يُرسل مباشرة إلى الشريك (لن يطلبه مرة أخرى) وتحتفظ به VIT AUTO فقط في حال وجود نزاع.", es: "Este documento está vinculado a esta reserva: se comparte directamente con el socio (no volverá a pedirlo) y VIT AUTO lo conserva solo en caso de litigio.", zh: "此证件与本次预订绑定：直接提供给合作伙伴（他们不会再次索要），VIT AUTO仅在发生纠纷时保留。" },
  "booking.idTypeLabel":         { fr: "Type de pièce", en: "ID type", ar: "نوع المستند", es: "Tipo de documento", zh: "证件类型" },
  "booking.idTypeCni":           { fr: "Carte d'identité", en: "ID card", ar: "بطاقة الهوية", es: "Cédula de identidad", zh: "身份证" },
  "booking.idTypePassport":      { fr: "Passeport", en: "Passport", ar: "جواز السفر", es: "Pasaporte", zh: "护照" },
  "booking.idTypeResidence":     { fr: "Carte de séjour", en: "Residence permit", ar: "بطاقة الإقامة", es: "Tarjeta de residencia", zh: "居留证" },
  "booking.uploadIdFront":       { fr: "Ajouter le recto", en: "Upload front side", ar: "أضف الوجه الأمامي", es: "Subir el anverso", zh: "上传正面" },
  "booking.uploadIdBackOptional":{ fr: "Ajouter le verso (optionnel)", en: "Upload back side (optional)", ar: "أضف الوجه الخلفي (اختياري)", es: "Subir el reverso (opcional)", zh: "上传背面（可选）" },
  "booking.licenseDocTitle":     { fr: "Permis de conduire", en: "Driving license", ar: "رخصة القيادة", es: "Permiso de conducir", zh: "驾驶证" },
  "booking.uploadLicenseFront":  { fr: "Ajouter le recto", en: "Upload front side", ar: "أضف الوجه الأمامي", es: "Subir el anverso", zh: "上传正面" },
  "booking.uploadLicenseBackOptional": { fr: "Ajouter le verso (optionnel)", en: "Upload back side (optional)", ar: "أضف الوجه الخلفي (اختياري)", es: "Subir el reverso (opcional)", zh: "上传背面（可选）" },
  "booking.documentsPrivacyNote":{ fr: "Vos documents sont chiffrés et ne sont jamais partagés au-delà du partenaire et de VIT AUTO.", en: "Your documents are encrypted and never shared beyond the partner and VIT AUTO.", ar: "مستنداتك مشفّرة ولا تتم مشاركتها خارج الشريك و VIT AUTO.", es: "Sus documentos están cifrados y nunca se comparten fuera del socio y VIT AUTO.", zh: "您的证件已加密，仅在合作伙伴和VIT AUTO之间共享。" },
  "booking.documentsMissingNote":{ fr: "Ajoutez les documents requis ci-dessus pour confirmer la réservation.", en: "Add the required documents above to confirm the booking.", ar: "أضف المستندات المطلوبة أعلاه لتأكيد الحجز.", es: "Agregue los documentos requeridos arriba para confirmar la reserva.", zh: "请添加上方所需文件以确认预订。" },
  "booking.docFormatError":      { fr: "Format non autorisé. Utilisez JPG, PNG ou WebP.", en: "Format not allowed. Use JPG, PNG or WebP.", ar: "الصيغة غير مسموحة. استخدم JPG أو PNG أو WebP.", es: "Formato no permitido. Use JPG, PNG o WebP.", zh: "格式不受支持，请使用JPG、PNG或WebP。" },
  "booking.docSizeError":        { fr: "Fichier trop volumineux (max 6 Mo).", en: "File too large (max 6 MB).", ar: "الملف كبير جداً (الحد الأقصى 6 ميغابايت).", es: "Archivo demasiado grande (máx. 6 MB).", zh: "文件过大（最大6MB）。" },
  "booking.leasingConditionsTitle": { fr: "Conditions du leasing", en: "Lease terms", ar: "شروط الإيجار التمويلي", es: "Condiciones del leasing", zh: "租赁条款" },
  "booking.leasingConditionsNote":  { fr: "Ce véhicule est proposé par le partenaire avec les conditions de financement suivantes — non modifiables à cette étape.", en: "This vehicle is offered by the partner with the following financing terms — not editable at this step.", ar: "يقدم الشريك هذه السيارة وفق شروط التمويل التالية — لا يمكن تعديلها في هذه المرحلة.", es: "El socio ofrece este vehículo con las siguientes condiciones de financiación — no editables en este paso.", zh: "此车辆由合作伙伴按以下融资条款提供——此步骤不可修改。" },
  "booking.downPaymentLabel":   { fr: "Apport initial", en: "Down payment", ar: "الدفعة الأولى", es: "Pago inicial", zh: "首付款" },
  "booking.monthlyPaymentLabel":{ fr: "Mensualité", en: "Monthly payment", ar: "القسط الشهري", es: "Cuota mensual", zh: "月供" },
  "booking.durationLabel":      { fr: "Durée", en: "Duration", ar: "المدة", es: "Duración", zh: "期限" },
  "booking.durationMonthsSuffix": { fr: "mois", en: "months", ar: "أشهر", es: "meses", zh: "个月" },
  "booking.monthLabel": { fr: "mois", en: "month", ar: "شهر", es: "mes", zh: "月" },
  "booking.yearLabel":  { fr: "an", en: "year", ar: "سنة", es: "año", zh: "年" },
  "booking.interestRateLabel":  { fr: "Taux d'intérêt", en: "Interest rate", ar: "معدل الفائدة", es: "Tasa de interés", zh: "利率" },
  "booking.financingConditionsLabel": { fr: "Conditions", en: "Terms", ar: "الشروط", es: "Condiciones", zh: "条款" },
  "booking.leasingAcceptCheckboxLabel": { fr: "J'ai lu et j'accepte les conditions de ce financement. L'apport initial et les mensualités se règlent directement auprès du partenaire ou de l'organisme de financement, jamais sur VIT AUTO.", en: "I have read and accept these financing terms. The down payment and monthly instalments are paid directly to the partner or the financing body, never through VIT AUTO.", ar: "لقد قرأت ووافقت على شروط هذا التمويل. يُدفع الدفع الأولي والأقساط الشهرية مباشرة للشريك أو لجهة التمويل، وليس عبر VIT AUTO أبداً.", es: "He leído y acepto las condiciones de esta financiación. El pago inicial y las cuotas se pagan directamente al socio o a la entidad financiera, nunca a través de VIT AUTO.", zh: "我已阅读并接受本融资条款。首付款和月供直接支付给合作伙伴或融资机构，绝不通过 VIT AUTO 支付。" },
  "booking.trialDateTitle": { fr: "Date d'essai", en: "Test drive date", ar: "تاريخ تجربة القيادة", es: "Fecha de prueba", zh: "试驾日期" },
  "booking.trialDateNote":  { fr: "Choisissez un créneau pour venir essayer le véhicule (environ 1h). Le partenaire confirmera le rendez-vous.", en: "Choose a time slot to come test the vehicle (about 1h). The partner will confirm the appointment.", ar: "اختر موعداً لتجربة السيارة (حوالي ساعة). سيؤكد الشريك الموعد.", es: "Elija un horario para probar el vehículo (aprox. 1h). El socio confirmará la cita.", zh: "选择时间试驾车辆（约1小时）。合作伙伴将确认预约。" },
  "booking.preferredDateLabel": { fr: "Date préférée", en: "Preferred date", ar: "التاريخ المفضل", es: "Fecha preferida", zh: "首选日期" },
  "booking.preferredTimeLabel": { fr: "Heure préférée", en: "Preferred time", ar: "الوقت المفضل", es: "Hora preferida", zh: "首选时间" },
  "booking.trialSlotConflict":  { fr: "Un autre essai est déjà prévu sur ce créneau ({date}). Choisissez une autre heure.", en: "Another test drive is already scheduled at this time ({date}). Please choose another time.", ar: "يوجد بالفعل موعد تجربة آخر في هذا الوقت ({date}). يرجى اختيار وقت آخر.", es: "Ya hay otra prueba programada en este horario ({date}). Elija otra hora.", zh: "该时段（{date}）已有其他试驾预约，请选择其他时间。" },
  "booking.notesPlaceholder": { fr: "Notes (optionnel)", en: "Notes (optional)", ar: "ملاحظات (اختياري)", es: "Notas (opcional)", zh: "备注（可选）" },

  // ─── Réservation — dates location & prise en charge ────────────────────────
  "booking.rentalDatesTitle":  { fr: "Dates de location", en: "Rental dates", ar: "تواريخ الإيجار", es: "Fechas de alquiler", zh: "租赁日期" },
  "booking.blockedDaysNotice": { fr: "{n} jour(s) déjà réservé(s) sur ce véhicule.", en: "{n} day(s) already booked on this vehicle.", ar: "{n} يوم/أيام محجوزة بالفعل على هذه السيارة.", es: "{n} día(s) ya reservado(s) en este vehículo.", zh: "该车辆已有{n}天被预订。" },
  "booking.startDateLabel":  { fr: "Début *", en: "Start *", ar: "البداية *", es: "Inicio *", zh: "开始 *" },
  "booking.dateBlockedMsg":  { fr: "Date réservée", en: "Date booked", ar: "التاريخ محجوز", es: "Fecha reservada", zh: "该日期已被预订" },
  "booking.endDateLabel":    { fr: "Fin *", en: "End *", ar: "النهاية *", es: "Fin *", zh: "结束 *" },
  "booking.daysCountLabel":  { fr: "{n} jour(s) de location", en: "{n} day(s) of rental", ar: "{n} يوم/أيام إيجار", es: "{n} día(s) de alquiler", zh: "租期{n}天" },
  "booking.minDurationError":{ fr: "Ce véhicule nécessite une location d'au moins {n} jours.", en: "This vehicle requires a rental of at least {n} days.", ar: "تتطلب هذه السيارة إيجاراً لا يقل عن {n} أيام.", es: "Este vehículo requiere un alquiler de al menos {n} días.", zh: "该车辆最短租期为{n}天。" },
  "booking.pickupModeTitle":     { fr: "Mode de prise en charge", en: "Pickup method", ar: "طريقة الاستلام", es: "Método de recogida", zh: "取车方式" },
  "booking.pickupAgencyLabel":   { fr: "Retrait en agence", en: "Agency pickup", ar: "الاستلام من الوكالة", es: "Recogida en agencia", zh: "门店自取" },
  "booking.pickupAgencyFreeDesc":{ fr: "Gratuit — {address}", en: "Free — {address}", ar: "مجاني — {address}", es: "Gratis — {address}", zh: "免费 — {address}" },
  "booking.pickupDeliveryLabel": { fr: "Livraison à domicile", en: "Home delivery", ar: "توصيل للمنزل", es: "Entrega a domicilio", zh: "上门送达" },
  "booking.pickupDeliveryDesc":  { fr: "Le partenaire livre le véhicule chez vous", en: "The partner delivers the vehicle to you", ar: "يقوم الشريك بتوصيل السيارة إليك", es: "El socio entrega el vehículo en su domicilio", zh: "合作伙伴将车辆送至您家" },
  "booking.gpsDetecting":     { fr: "⏳ Détection…", en: "⏳ Detecting…", ar: "⏳ جارٍ التحديد…", es: "⏳ Detectando…", zh: "⏳ 定位中…" },
  "booking.gpsDetected":      { fr: "Position détectée", en: "Position detected", ar: "تم تحديد الموقع", es: "Posición detectada", zh: "已定位" },
  "booking.gpsUseMyPosition": { fr: "Utiliser ma position", en: "Use my position", ar: "استخدام موقعي", es: "Usar mi posición", zh: "使用我的位置" },
  "booking.chooseOnMap":      { fr: "Choisir sur la carte", en: "Choose on the map", ar: "اختر على الخريطة", es: "Elegir en el mapa", zh: "在地图上选择" },
  "booking.deliveryAddressPlaceholder": { fr: "Votre adresse de livraison", en: "Your delivery address", ar: "عنوان التوصيل الخاص بك", es: "Su dirección de entrega", zh: "您的送货地址" },
  "booking.cityPlaceholder":  { fr: "Ville (optionnel)", en: "City (optional)", ar: "المدينة (اختياري)", es: "Ciudad (opcional)", zh: "城市（可选）" },
  "booking.postalCodePlaceholder": { fr: "Code postal (optionnel)", en: "Postal code (optional)", ar: "الرمز البريدي (اختياري)", es: "Código postal (opcional)", zh: "邮政编码（可选）" },
  "booking.deliveryInstructionsPlaceholder": { fr: "Instructions pour le livreur (optionnel — ex : réception principale)", en: "Instructions for the courier (optional — e.g. main reception)", ar: "تعليمات للموصّل (اختياري — مثال: الاستقبال الرئيسي)", es: "Instrucciones para el repartidor (opcional — ej: recepción principal)", zh: "配送说明（可选——例如：主接待处）" },
  "booking.deliveryFeeLabel": { fr: "Frais de livraison", en: "Delivery fee", ar: "رسوم التوصيل", es: "Gastos de envío", zh: "配送费" },
  "booking.calculating":      { fr: "Calcul…", en: "Calculating…", ar: "جارٍ الحساب…", es: "Calculando…", zh: "计算中…" },
  "booking.enableGpsToCalculate": { fr: "Activez le GPS pour calculer", en: "Enable GPS to calculate", ar: "فعّل تحديد المواقع للحساب", es: "Active el GPS para calcular", zh: "启用GPS以计算" },
  "booking.deliveryFeeToAgree":   { fr: "À convenir avec le loueur (adresse de départ non indiquée)", en: "To be agreed with the rental company (departure address not given)", ar: "يُتفق عليها مع المؤجر (عنوان الانطلاق غير محدد)", es: "A convenir con el arrendador (dirección de salida no indicada)", zh: "与租车方商定（未提供出发地址）" },
  "booking.estimatedDistance": { fr: "Distance estimée : {km} km", en: "Estimated distance: {km} km", ar: "المسافة التقديرية: {km} كم", es: "Distancia estimada: {km} km", zh: "预计距离：{km} 公里" },
  "booking.callCustomerService": { fr: "Appeler le service client", en: "Call customer service", ar: "اتصل بخدمة العملاء", es: "Llamar al servicio al cliente", zh: "致电客服" },
  "booking.freeLabel": { fr: "Gratuit", en: "Free", ar: "مجاني", es: "Gratis", zh: "免费" },
  "booking.next": { fr: "Suivant →", en: "Next →", ar: "→ التالي", es: "Siguiente →", zh: "下一步 →" },

  // ─── Réservation — options & paiement ───────────────────────────────────────
  "booking.optionsTitle":         { fr: "Options supplémentaires", en: "Additional options", ar: "خيارات إضافية", es: "Opciones adicionales", zh: "附加选项" },
  "booking.optionsRateNote":      { fr: "Tarif par jour × {n} jour(s)", en: "Daily rate × {n} day(s)", ar: "السعر اليومي × {n} يوم/أيام", es: "Tarifa diaria × {n} día(s)", zh: "每日费率 × {n} 天" },
  // ── Catalogue vide à cause du filtre pays ─────────────────────────────────
  // Le catalogue s'ouvre sur le pays du visiteur (détecté par IP, ou déclaré au
  // profil). C'est le bon défaut — mais 25 des 28 pays couverts n'ont encore
  // aucune annonce : leurs visiteurs tombaient sur une page vide dont le seul
  // bouton, « Voir tous les véhicules », réinitialisait les filtres SANS
  // toucher au pays. Ils revoyaient donc la même page vide, et repartaient.
  "catalogue.emptyCountryTitle": { fr: "Aucune annonce dans votre pays pour l'instant", en: "No listings in your country yet", ar: "لا توجد إعلانات في بلدك حاليًا", es: "Aún no hay anuncios en tu país", zh: "您所在国家暂无车源" },
  "catalogue.emptyCountryDesc":  { fr: "Aucun partenaire n'est encore présent dans ce pays. Voyez les offres de tous les pays — le Maroc en tête —, ou faites venir un véhicule par l'import.", en: "No partner is present in this country yet. See offers from every country — Morocco first — or bring a vehicle in through import.", ar: "لا يوجد شريك في هذا البلد بعد. اطّلع على عروض جميع البلدان — المغرب أولاً — أو استورد مركبة.", es: "Aún no hay socios en este país. Mira las ofertas de todos los países —Marruecos primero— o trae un vehículo por importación.", zh: "该国家暂无合作伙伴。查看所有国家的报价（摩洛哥优先），或通过进口引入车辆。" },
  "catalogue.emptyCountryCta":   { fr: "Voir les véhicules de tous les pays", en: "See vehicles from all countries", ar: "عرض المركبات من جميع الدول", es: "Ver vehículos de todos los países", zh: "查看所有国家的车辆" },

  "booking.optionsSelectedTotal": { fr: "Options sélectionnées : ", en: "Selected options: ", ar: "الخيارات المختارة: ", es: "Opciones seleccionadas: ", zh: "已选选项：" },

  // ── Conditions du partenaire, affichées à l'étape des options ─────────────
  // Ajoutées avec le bloc PartnerConditions (Booking.jsx). Les CGV (article 6)
  // affirment que ces conditions sont affichées à l'étape de réservation.
  "booking.partnerConditionsTitle": { fr: "Conditions du partenaire", en: "Partner conditions", ar: "شروط الشريك", es: "Condiciones del socio", zh: "合作伙伴条件" },
  "booking.condMinimumAge":     { fr: "Âge minimum : {n} ans", en: "Minimum age: {n} years", ar: "الحد الأدنى للسن: {n} سنة", es: "Edad mínima: {n} años", zh: "最低年龄：{n} 岁" },
  "booking.condLicenseYears":   { fr: "Permis depuis au moins {n} an(s)", en: "Licence held for at least {n} year(s)", ar: "رخصة القيادة منذ {n} سنة على الأقل", es: "Carné desde hace al menos {n} año(s)", zh: "持照至少 {n} 年" },
  "booking.condMinDays":        { fr: "Durée minimale : {n} jours", en: "Minimum duration: {n} days", ar: "المدة الدنيا: {n} أيام", es: "Duración mínima: {n} días", zh: "最短租期：{n} 天" },
  "booking.condIdentityDoc":    { fr: "Pièce d'identité exigée", en: "Identity document required", ar: "بطاقة الهوية مطلوبة", es: "Documento de identidad exigido", zh: "需要身份证件" },
  "booking.condLicense":        { fr: "Permis de conduire exigé", en: "Driving licence required", ar: "رخصة القيادة مطلوبة", es: "Carné de conducir exigido", zh: "需要驾驶执照" },
  "booking.condIntlLicense":    { fr: "Permis international exigé", en: "International licence required", ar: "رخصة دولية مطلوبة", es: "Carné internacional exigido", zh: "需要国际驾照" },
  "booking.condDeposit":        { fr: "Caution exigée", en: "Deposit required", ar: "التأمين مطلوب", es: "Fianza exigida", zh: "需要押金" },
  "booking.condDeliveryRadius": { fr: "Livraison dans un rayon de {n} km", en: "Delivery within {n} km", ar: "التوصيل ضمن {n} كم", es: "Entrega en un radio de {n} km", zh: "{n} 公里内配送" },
  "booking.condFuelPolicy":     { fr: "Carburant : {v}", en: "Fuel: {v}", ar: "الوقود: {v}", es: "Combustible: {v}", zh: "燃油：{v}" },
  "booking.condCancellation":   { fr: "Annulation : {v}", en: "Cancellation: {v}", ar: "الإلغاء: {v}", es: "Cancelación: {v}", zh: "取消：{v}" },

  // ── Avis clients (page d'accueil) — remplacent des témoignages fabriqués ──
  "home.reviewsTag":      { fr: "AVIS CLIENTS", en: "CUSTOMER REVIEWS", ar: "آراء العملاء", es: "OPINIONES DE CLIENTES", zh: "客户评价" },
  "home.reviewsTitle":    { fr: "Ils ont réservé sur VIT AUTO", en: "They booked with VIT AUTO", ar: "لقد حجزوا عبر VIT AUTO", es: "Reservaron en VIT AUTO", zh: "他们在 VIT AUTO 预订" },
  "home.reviewsSubtitle": { fr: "Avis laissés par des clients après une réservation, publiés après modération.", en: "Reviews left by customers after a booking, published after moderation.", ar: "آراء تركها العملاء بعد الحجز، تُنشر بعد المراجعة.", es: "Opiniones dejadas por clientes tras una reserva, publicadas tras moderación.", zh: "客户预订后留下的评价，经审核后发布。" },
  "home.reviewsAverage":  { fr: "sur {n} avis affiché(s)", en: "from {n} review(s) shown", ar: "من {n} رأي معروض", es: "de {n} opinión(es) mostrada(s)", zh: "基于显示的 {n} 条评价" },

  // ── Chiffres réels de la plateforme (page d'accueil) ──────────────────────
  "home.statVehicles":  { fr: "Véhicules disponibles", en: "Vehicles available", ar: "المركبات المتاحة", es: "Vehículos disponibles", zh: "可用车辆" },
  "home.statCountries": { fr: "Pays couverts", en: "Countries covered", ar: "الدول المغطاة", es: "Países cubiertos", zh: "覆盖国家" },
  "home.statCountry":   { fr: "Pays couvert", en: "Country covered", ar: "دولة مغطاة", es: "País cubierto", zh: "覆盖国家" },
  "home.statRating":    { fr: "Note sur {n} avis", en: "Rating from {n} reviews", ar: "التقييم من {n} رأي", es: "Nota sobre {n} opiniones", zh: "基于 {n} 条评价" },
  "booking.paymentMethodTitle": { fr: "Méthode de paiement", en: "Payment method", ar: "طريقة الدفع", es: "Método de pago", zh: "支付方式" },
  "booking.mobileNumberLabel":  { fr: "Numéro mobile *", en: "Mobile number *", ar: "رقم الهاتف المحمول *", es: "Número de móvil *", zh: "手机号码 *" },
  "booking.optionPricePerDay": { fr: "+{price}/jour", en: "+{price}/day", ar: "+{price}/يوم", es: "+{price}/día", zh: "+{price}/天" },
  "booking.monthlyRateApplied": { fr: "Tarif mensuel × {n} mois", en: "Monthly rate × {n} month(s)", ar: "السعر الشهري × {n} شهر", es: "Tarifa mensual × {n} mes(es)", zh: "月租价 × {n} 个月" },
  "booking.weeklyRateApplied": { fr: "Tarif semaine × {n} semaine(s)", en: "Weekly rate × {n} week(s)", ar: "السعر الأسبوعي × {n} أسبوع", es: "Tarifa semanal × {n} semana(s)", zh: "周租价 × {n} 周" },
  "booking.perWeekSuffix": { fr: "/semaine", en: "/week", ar: "/أسبوع", es: "/semana", zh: "/周" },
  "booking.perMonthSuffix": { fr: "/mois", en: "/month", ar: "/شهر", es: "/mes", zh: "/月" },
  "booking.optionPricePerRental": { fr: "+{price} par location", en: "+{price} per rental", ar: "+{price} لكل تأجير", es: "+{price} por alquiler", zh: "+{price}/次租赁" },
  "booking.optionsFlatNote": { fr: "les forfaits sont comptés une seule fois", en: "flat fees are charged once", ar: "الرسوم الثابتة تُحسب مرة واحدة", es: "las tarifas fijas se cobran una vez", zh: "固定费用仅收取一次" },
  "booking.optionAdditionalDriver": { fr: "Conducteur additionnel", en: "Additional driver", ar: "سائق إضافي", es: "Conductor adicional", zh: "额外驾驶员" },
  "booking.optionUnlimitedMileage": { fr: "Kilométrage illimité", en: "Unlimited mileage", ar: "مسافة غير محدودة", es: "Kilometraje ilimitado", zh: "不限里程" },
  "booking.optionAirportDelivery": { fr: "Remise / restitution en gare ou aéroport", en: "Station or airport handover / return", ar: "التسليم / الإرجاع في المحطة أو المطار", es: "Entrega / devolución en estación o aeropuerto", zh: "车站或机场交车/还车" },
  "booking.cardNumberPlaceholder": { fr: "0000 0000 0000 0000", en: "0000 0000 0000 0000", ar: "0000 0000 0000 0000", es: "0000 0000 0000 0000", zh: "0000 0000 0000 0000" },
  "booking.cardExpiryPlaceholder": { fr: "MM/AA", en: "MM/YY", ar: "شهر/سنة", es: "MM/AA", zh: "月/年" },
  "booking.cashPaymentNote":    { fr: "Vous réglez directement le partenaire à la remise du véhicule, en espèces ou par un autre moyen qu'il accepte. VIT AUTO n'encaisse rien. Un reçu PDF vous est envoyé par e-mail dès que vous validez la transaction.", en: "You pay the partner directly at vehicle handover, in cash or by another method they accept. VIT AUTO collects nothing. A PDF receipt is emailed to you as soon as you validate the transaction.", ar: "تدفع للشريك مباشرة عند تسليم السيارة، نقداً أو بوسيلة أخرى يقبلها. لا تحصّل VIT AUTO أي مبلغ. يُرسل إليك إيصال PDF بالبريد الإلكتروني بمجرد تأكيدك للمعاملة.", es: "Pagas directamente al socio al entregar el vehículo, en efectivo o con otro medio que acepte. VIT AUTO no cobra nada. Recibirás un recibo en PDF por correo en cuanto valides la transacción.", zh: "车辆交接时直接向合作伙伴付款，可用现金或其接受的其他方式。VIT AUTO 不收取任何款项。您确认交易后，PDF 收据将通过电子邮件发送给您。" },
  "booking.cardNumberLabel":  { fr: "Numéro de carte *", en: "Card number *", ar: "رقم البطاقة *", es: "Número de tarjeta *", zh: "卡号 *" },
  "booking.cardHolderLabel":  { fr: "Nom sur la carte *", en: "Name on card *", ar: "الاسم على البطاقة *", es: "Nombre en la tarjeta *", zh: "持卡人姓名 *" },
  "booking.cardHolderPlaceholder": { fr: "NOM PRÉNOM", en: "FIRST LAST", ar: "الاسم الكامل", es: "NOMBRE APELLIDO", zh: "姓名" },
  "booking.cardExpiryLabel":  { fr: "Expiration (MM/AA) *", en: "Expiry (MM/YY) *", ar: "تاريخ الانتهاء (شهر/سنة) *", es: "Vencimiento (MM/AA) *", zh: "有效期（月/年）*" },
  "booking.cardCvvLabel":     { fr: "CVV *", en: "CVV *", ar: "CVV *", es: "CVV *", zh: "CVV *" },
  "booking.securePaymentNote":{ fr: "Paiement sécurisé TLS 1.3 — Données chiffrées · CVV jamais stocké sur nos serveurs", en: "Secure TLS 1.3 payment — Encrypted data · CVV never stored on our servers", ar: "دفع آمن TLS 1.3 — بيانات مشفّرة · لا يتم تخزين CVV أبداً على خوادمنا", es: "Pago seguro TLS 1.3 — Datos cifrados · El CVV nunca se almacena en nuestros servidores", zh: "TLS 1.3 安全支付——数据已加密 · CVV绝不存储于我们的服务器" },
  "booking.noPaymentTrialNote": { fr: "Aucun paiement : l'essai est gratuit. Le vendeur vous recontacte pour confirmer le rendez-vous ; si vous achetez, le prix se règle directement avec lui.", en: "No payment: the test drive is free. The seller contacts you to confirm the appointment; if you buy, you pay the price directly to them.", ar: "لا دفع: التجربة مجانية. يتواصل معك البائع لتأكيد الموعد؛ وإذا اشتريت، يُدفع الثمن مباشرة له.", es: "Sin pago: la prueba es gratuita. El vendedor te contacta para confirmar la cita; si compras, el precio se paga directamente a él.", zh: "无需付款：试驾免费。卖家将联系您确认预约；如您购买，车款直接支付给卖家。" },
  "booking.noPaymentLeasingNote": { fr: "Aucun paiement sur VIT AUTO. Votre demande est transmise au partenaire, qui étudie votre dossier avec l'organisme de financement ; l'apport et les mensualités se règlent directement auprès d'eux, une fois le financement accepté.", en: "No payment through VIT AUTO. Your request goes to the partner, who reviews it with the financing body; the down payment and instalments are paid directly to them once financing is approved.", ar: "لا دفع عبر VIT AUTO. يُحال طلبك إلى الشريك الذي يدرسه مع جهة التمويل؛ ويُدفع الدفع الأولي والأقساط مباشرة لهم بعد قبول التمويل.", es: "Ningún pago a través de VIT AUTO. Tu solicitud se envía al socio, que la estudia con la entidad financiera; el pago inicial y las cuotas se pagan directamente a ellos una vez aprobada la financiación.", zh: "无需通过 VIT AUTO 付款。您的申请将转交合作伙伴，由其与融资机构审核；融资获批后，首付款和月供直接支付给他们。" },
  "booking.noPaymentShort": { fr: "Aucun paiement sur VIT AUTO", en: "No payment through VIT AUTO", ar: "لا دفع عبر VIT AUTO", es: "Ningún pago a través de VIT AUTO", zh: "无需通过 VIT AUTO 付款" },
  "booking.viewSummary": { fr: "Voir le récapitulatif →", en: "View summary →", ar: "→ عرض الملخص", es: "Ver resumen →", zh: "查看摘要 →" },

  // ─── Réservation — récapitulatif & sidebar ──────────────────────────────────
  "booking.summaryTitle":   { fr: "Récapitulatif de la réservation", en: "Booking summary", ar: "ملخص الحجز", es: "Resumen de la reserva", zh: "预订摘要" },
  "booking.referenceLabel": { fr: "Référence", en: "Reference", ar: "الرقم المرجعي", es: "Referencia", zh: "参考编号" },
  "booking.clientLabel":    { fr: "Client", en: "Client", ar: "العميل", es: "Cliente", zh: "客户" },
  "booking.emailLabel":     { fr: "Email", en: "Email", ar: "البريد الإلكتروني", es: "Correo electrónico", zh: "邮箱" },
  "booking.phoneLabel":     { fr: "Téléphone", en: "Phone", ar: "الهاتف", es: "Teléfono", zh: "电话" },
  "booking.vehicleLabel":   { fr: "Véhicule", en: "Vehicle", ar: "السيارة", es: "Vehículo", zh: "车辆" },
  "booking.fromLabel":      { fr: "Du", en: "From", ar: "من", es: "Desde", zh: "从" },
  "booking.toLabel":        { fr: "Au", en: "To", ar: "إلى", es: "Hasta", zh: "至" },
  "booking.daysUnit":       { fr: "jour(s)", en: "day(s)", ar: "يوم/أيام", es: "día(s)", zh: "天" },
  "booking.pickupLabel":    { fr: "Prise en charge", en: "Pickup", ar: "الاستلام", es: "Recogida", zh: "取车方式" },
  "booking.pickupSummaryAgency":   { fr: "Retrait — {agency}", en: "Pickup — {agency}", ar: "الاستلام — {agency}", es: "Recogida — {agency}", zh: "取车 — {agency}" },
  "booking.pickupSummaryDelivery": { fr: "Livraison — {address}", en: "Delivery — {address}", ar: "التوصيل — {address}", es: "Entrega — {address}", zh: "配送 — {address}" },
  "booking.agencyFallback": { fr: "Agence", en: "Agency", ar: "الوكالة", es: "Agencia", zh: "门店" },
  "booking.addressAfterConfirmation": { fr: "Adresse communiquée après confirmation", en: "Address provided after confirmation", ar: "سيتم تزويدك بالعنوان بعد التأكيد", es: "Dirección proporcionada tras la confirmación", zh: "确认后提供地址" },
  "booking.baseAmountLabel":  { fr: "Base", en: "Base", ar: "الأساس", es: "Base", zh: "基础费用" },
  "booking.promotionLabel":   { fr: "Promotion{label}", en: "Promotion{label}", ar: "العرض الترويجي{label}", es: "Promoción{label}", zh: "促销{label}" },
  "booking.optionsLabel":     { fr: "Options", en: "Options", ar: "الخيارات", es: "Opciones", zh: "选项" },
  "booking.deliveryLabel":    { fr: "Livraison", en: "Delivery", ar: "التوصيل", es: "Entrega", zh: "配送" },
  "booking.trialDateSummaryLabel": { fr: "Date d'essai", en: "Test drive date", ar: "تاريخ التجربة", es: "Fecha de prueba", zh: "试驾日期" },
  "booking.timeLabel":        { fr: "Heure", en: "Time", ar: "الوقت", es: "Hora", zh: "时间" },
  "booking.useLoyaltyPoints": { fr: "Utiliser mes points de fidélité ({n} dispo)", en: "Use my loyalty points ({n} available)", ar: "استخدام نقاط الولاء ({n} متاحة)", es: "Usar mis puntos de fidelidad ({n} disponibles)", zh: "使用我的积分（可用{n}分）" },
  "booking.serviceFeeLabel":  { fr: "Frais de service", en: "Service fee", ar: "رسوم الخدمة", es: "Gastos de servicio", zh: "服务费" },
  "booking.paymentLabel":     { fr: "Paiement", en: "Payment", ar: "الدفع", es: "Pago", zh: "支付" },
  "booking.totalToPayLabel":  { fr: "Total à payer", en: "Total to pay", ar: "المبلغ الإجمالي", es: "Total a pagar", zh: "应付总额" },
  "booking.identityVerifiedSuffix": { fr: " — Identité vérifiée", en: " — Identity verified", ar: " — تم التحقق من الهوية", es: " — Identidad verificada", zh: " — 身份已验证" },
  "booking.legalAcceptPrefix":    { fr: "En confirmant, vous acceptez les ", en: "By confirming, you accept the ", ar: "بالتأكيد، أنت توافق على ", es: "Al confirmar, acepta los ", zh: "确认即表示您同意" },
  "booking.termsLink":            { fr: "conditions générales", en: "terms & conditions", ar: "الشروط والأحكام", es: "términos y condiciones", zh: "条款与条件" },
  "booking.legalAcceptConnector": { fr: " et la ", en: " and the ", ar: " و", es: " y la ", zh: "和" },
  "booking.privacyLink":          { fr: "politique de confidentialité", en: "privacy policy", ar: "سياسة الخصوصية", es: "política de privacidad", zh: "隐私政策" },
  "booking.legalAcceptSuffix":    { fr: " de VIT AUTO.", en: " of VIT AUTO.", ar: " الخاصة بـ VIT AUTO.", es: " de VIT AUTO.", zh: "（VIT AUTO）。" },
  "booking.editButton": { fr: "← Modifier", en: "← Edit", ar: "→ تعديل", es: "← Editar", zh: "← 修改" },
  "booking.sending":    { fr: "⏳ Envoi…", en: "⏳ Sending…", ar: "⏳ جارٍ الإرسال…", es: "⏳ Enviando…", zh: "⏳ 发送中…" },
  "booking.sendRequestButton": { fr: "Envoyer ma demande", en: "Send my request", ar: "إرسال طلبي", es: "Enviar mi solicitud", zh: "发送我的申请" },
  "booking.confirmButton": { fr: "Confirmer — {total}", en: "Confirm — {total}", ar: "تأكيد — {total}", es: "Confirmar — {total}", zh: "确认 — {total}" },
  "booking.pricePerDayLabel": { fr: "Prix / jour", en: "Price / day", ar: "السعر / اليوم", es: "Precio / día", zh: "价格/天" },
  "booking.daysAbbrev":       { fr: "{n} j", en: "{n} d", ar: "{n} يوم", es: "{n} d", zh: "{n} 天" },
  "booking.loadingEllipsis":  { fr: "…", en: "…", ar: "…", es: "…", zh: "…" },
  "booking.pickupAgencySidebarLabel": { fr: "Retrait agence", en: "Agency pickup", ar: "الاستلام من الوكالة", es: "Recogida en agencia", zh: "门店取车" },
  "booking.serviceFeeShortLabel": { fr: "Frais service", en: "Service fee", ar: "رسوم الخدمة", es: "Gastos de servicio", zh: "服务费" },
  "booking.totalLabel": { fr: "Total", en: "Total", ar: "الإجمالي", es: "Total", zh: "总计" },
  "booking.totalMinLabel": { fr: "Total pour {n} jours minimum", en: "Total for {n}-day minimum", ar: "الإجمالي لمدة {n} أيام كحد أدنى", es: "Total para {n} días mínimo", zh: "最少 {n} 天的总计" },
  "booking.sidebarGuaranteeNoteTrial": { fr: "Identité vérifiée · Rendez-vous confirmé par le partenaire · Sans engagement d'achat", en: "Verified identity · Appointment confirmed by the partner · No obligation to buy", ar: "هوية موثّقة · موعد يؤكده الشريك · دون التزام بالشراء", es: "Identidad verificada · Cita confirmada por el socio · Sin compromiso de compra", zh: "身份已验证 · 由合作伙伴确认预约 · 无购买义务" },
  "booking.sidebarGuaranteeNote": { fr: "Identité vérifiée · Paiement direct au partenaire · Reçu de réservation", en: "Verified identity · Direct payment to the partner · Booking receipt", ar: "هوية موثّقة · دفع مباشر للشريك · إيصال الحجز", es: "Identidad verificada · Pago directo al socio · Recibo de reserva", zh: "身份已验证 · 直接付款给合作伙伴 · 预订收据" },

  // ─── Paiement ─────────────────────────────────────────────────────────────
  "payment.title":   { fr: "Paiement",              en: "Payment",           ar: "الدفع",            es: "Pago",              zh: "支付"     },
  "payment.method":  { fr: "Méthode de paiement",   en: "Payment Method",    ar: "طريقة الدفع",      es: "Método de pago",    zh: "支付方式" },
  "payment.total":   { fr: "Total à payer",          en: "Total to Pay",      ar: "المبلغ الإجمالي",  es: "Total a pagar",     zh: "应付总额" },
  "payment.confirm": { fr: "Confirmer le paiement",  en: "Confirm Payment",   ar: "تأكيد الدفع",      es: "Confirmar pago",    zh: "确认支付" },
  "payment.success": { fr: "Paiement réussi",        en: "Payment Successful", ar: "تم الدفع بنجاح",  es: "Pago exitoso",      zh: "支付成功" },

  // ─── Auth ─────────────────────────────────────────────────────────────────
  "auth.email":       { fr: "Adresse e-mail",       en: "Email address",     ar: "البريد الإلكتروني",  es: "Correo electrónico", zh: "电子邮件"  },
  "auth.password":    { fr: "Mot de passe",          en: "Password",          ar: "كلمة المرور",        es: "Contraseña",         zh: "密码"      },
  "auth.firstName":   { fr: "Prénom",                en: "First Name",        ar: "الاسم الأول",        es: "Nombre",             zh: "名"        },
  "auth.lastName":    { fr: "Nom",                   en: "Last Name",         ar: "اسم العائلة",        es: "Apellido",           zh: "姓"        },
  "auth.phone":       { fr: "Téléphone",             en: "Phone",             ar: "الهاتف",             es: "Teléfono",           zh: "电话"      },
  "auth.country":     { fr: "Pays",                  en: "Country",           ar: "الدولة",             es: "País",               zh: "国家"      },
  "auth.partnerType": { fr: "Type de partenaire",    en: "Partner Type",      ar: "نوع الشريك",         es: "Tipo de socio",      zh: "合作类型"  },
  "auth.loginBtn":    { fr: "Se connecter",          en: "Sign In",           ar: "تسجيل الدخول",       es: "Iniciar sesión",     zh: "登录"      },
  "auth.registerBtn": { fr: "S'inscrire",            en: "Sign Up",           ar: "إنشاء حساب",         es: "Registrarse",        zh: "注册"      },
  "auth.forgotPwd":      { fr: "Mot de passe oublié ?",      en: "Forgot password?",            ar: "نسيت كلمة المرور؟",         es: "¿Olvidaste tu contraseña?",    zh: "忘记密码？"      },
  "auth.loginSubtitle":  { fr: "Connectez-vous à votre espace", en: "Sign in to your account",   ar: "تسجيل الدخول إلى حسابك",     es: "Accede a tu cuenta",           zh: "登录您的账户"    },
  "auth.address":        { fr: "Adresse",                       en: "Address",                   ar: "العنوان",                     es: "Dirección",                    zh: "地址"            },
  "auth.license":        { fr: "Numéro de permis",              en: "License number",            ar: "رقم رخصة القيادة",            es: "Número de licencia",           zh: "驾照号码"        },
  "auth.licenseExpiry":  { fr: "Date d'expiration du permis",   en: "License expiry date",       ar: "تاريخ انتهاء الرخصة",         es: "Fecha de expiración",          zh: "驾照到期日"      },
  "auth.noAccount":      { fr: "Pas encore de compte ? ",    en: "No account yet? ",            ar: "ليس لديك حساب؟ ",             es: "¿Sin cuenta aún? ",            zh: "还没有账户？"    },
  "auth.haveAccount":    { fr: "Déjà un compte ? ",          en: "Already have an account? ",   ar: "لديك حساب بالفعل؟ ",         es: "¿Ya tienes cuenta? ",          zh: "已有账户？"      },
  "auth.verifyEmail":    { fr: "E-mail non vérifié",         en: "Email not verified",          ar: "البريد الإلكتروني غير مؤكد",  es: "Correo no verificado",         zh: "邮箱未验证"     },
  "auth.resend":         { fr: "Renvoyer le lien",           en: "Resend link",                 ar: "إعادة إرسال الرابط",          es: "Reenviar enlace",              zh: "重新发送链接"    },
  "auth.verifyPhone":    { fr: "Vérification téléphone",     en: "Phone verification",          ar: "التحقق من الهاتف",            es: "Verificación de teléfono",     zh: "手机验证"        },
  "auth.validate":       { fr: "Valider",                    en: "Validate",                    ar: "تأكيد",                       es: "Validar",                      zh: "验证"            },
  "auth.backToLogin":    { fr: "Retour à la connexion",      en: "Back to login",               ar: "العودة إلى تسجيل الدخول",    es: "Volver al inicio de sesión",   zh: "返回登录"        },

  // ─── Types de partenaire ──────────────────────────────────────────────────
  "partner.agency":     { fr: "Agence de location",    en: "Car Rental Agency",  ar: "وكالة تأجير سيارات",  es: "Agencia de alquiler",     zh: "租车公司"     },
  "partner.dealer":     { fr: "Concessionnaire",       en: "Car Dealer",         ar: "تاجر سيارات",         es: "Concesionario",           zh: "经销商"       },
  "partner.individual": { fr: "Particulier",           en: "Individual",         ar: "فرد",                 es: "Particular",              zh: "个人"         },
  "partner.fleet":      { fr: "Gestionnaire de flotte",en: "Fleet Manager",      ar: "مدير أسطول",          es: "Gestor de flota",         zh: "车队管理"     },
  "partner.leasing_co": { fr: "Société de leasing",   en: "Leasing Company",    ar: "شركة تمويل",          es: "Empresa de leasing",      zh: "融资公司"     },

  // ─── Général ──────────────────────────────────────────────────────────────
  "common.save":          { fr: "Enregistrer",     en: "Save",          ar: "حفظ",          es: "Guardar",        zh: "保存"   },
  "common.cancel":        { fr: "Annuler",         en: "Cancel",        ar: "إلغاء",        es: "Cancelar",       zh: "取消"   },
  "common.confirm":       { fr: "Confirmer",       en: "Confirm",       ar: "تأكيد",        es: "Confirmar",      zh: "确认"   },
  "common.loading":       { fr: "Chargement…",    en: "Loading…",      ar: "تحميل...",     es: "Cargando…",      zh: "加载中…" },
  "common.error":         { fr: "Erreur",          en: "Error",         ar: "خطأ",          es: "Error",          zh: "错误"   },
  "common.success":       { fr: "Succès",          en: "Success",       ar: "نجح",          es: "Éxito",          zh: "成功"   },
  "common.back":          { fr: "Retour",          en: "Back",          ar: "رجوع",         es: "Volver",         zh: "返回"   },
  "common.next":          { fr: "Suivant",         en: "Next",          ar: "التالي",       es: "Siguiente",      zh: "下一步" },
  "common.close":         { fr: "Fermer",          en: "Close",         ar: "إغلاق",        es: "Cerrar",         zh: "关闭"   },
  "common.km":            { fr: "km",              en: "km",            ar: "كم",           es: "km",             zh: "公里"   },
  "common.selectCountry": { fr: "Choisir un pays", en: "Select a country", ar: "اختر دولة", es: "Selecciona un país", zh: "选择国家" },
  "common.selectLang":    { fr: "Langue",          en: "Language",      ar: "اللغة",        es: "Idioma",         zh: "语言"   },
  "common.refresh":       { fr: "Actualiser",      en: "Refresh",       ar: "تحديث",        es: "Actualizar",     zh: "刷新"   },
  "common.delete":        { fr: "Supprimer",       en: "Delete",        ar: "حذف",          es: "Eliminar",       zh: "删除"   },
  "common.edit":          { fr: "Modifier",        en: "Edit",          ar: "تعديل",        es: "Editar",         zh: "编辑"   },
  "common.view":          { fr: "Voir",            en: "View",          ar: "عرض",          es: "Ver",            zh: "查看"   },
  "common.approve":       { fr: "Approuver",       en: "Approve",       ar: "قبول",         es: "Aprobar",        zh: "批准"   },
  "common.reject":        { fr: "Rejeter",         en: "Reject",        ar: "رفض",          es: "Rechazar",       zh: "拒绝"   },
  "common.suspend":       { fr: "Suspendre",       en: "Suspend",       ar: "تعليق",        es: "Suspender",      zh: "暂停"   },
  "common.actions":       { fr: "Actions",         en: "Actions",       ar: "الإجراءات",    es: "Acciones",       zh: "操作"   },
  "common.status":        { fr: "Statut",          en: "Status",        ar: "الحالة",       es: "Estado",         zh: "状态"   },
  "common.date":          { fr: "Date",            en: "Date",          ar: "التاريخ",      es: "Fecha",          zh: "日期"   },
  "common.amount":        { fr: "Montant",         en: "Amount",        ar: "المبلغ",       es: "Importe",        zh: "金额"   },
  "common.total":         { fr: "Total",           en: "Total",         ar: "الإجمالي",     es: "Total",          zh: "合计"   },
  "common.search":        { fr: "Rechercher",      en: "Search",        ar: "بحث",          es: "Buscar",         zh: "搜索"   },
  "common.filter":        { fr: "Filtrer",         en: "Filter",        ar: "تصفية",        es: "Filtrar",        zh: "筛选"   },
  "common.export":        { fr: "Exporter",        en: "Export",        ar: "تصدير",        es: "Exportar",       zh: "导出"   },
  "common.generate":      { fr: "Générer",         en: "Generate",      ar: "إنشاء",        es: "Generar",        zh: "生成"   },
  "common.pending":       { fr: "En attente",      en: "Pending",       ar: "قيد الانتظار", es: "Pendiente",      zh: "待处理" },
  "common.verified":      { fr: "Vérifié",         en: "Verified",      ar: "تم التحقق",    es: "Verificado",     zh: "已验证" },
  "common.refused":       { fr: "Refusé",          en: "Refused",       ar: "مرفوض",        es: "Rechazado",      zh: "已拒绝" },
  "common.active":        { fr: "Actif",           en: "Active",        ar: "نشط",          es: "Activo",         zh: "活跃"   },
  "common.blocked":       { fr: "Bloqué",          en: "Blocked",       ar: "محظور",        es: "Bloqueado",      zh: "已封禁" },
  "common.noData":        { fr: "Aucune donnée",   en: "No data",       ar: "لا توجد بيانات", es: "Sin datos",   zh: "暂无数据" },
  "common.yes":           { fr: "Oui",             en: "Yes",           ar: "نعم",          es: "Sí",             zh: "是"     },
  "common.no":            { fr: "Non",             en: "No",            ar: "لا",           es: "No",             zh: "否"     },

  // ─── Admin — Navigation ───────────────────────────────────────────────────
  "admin.title":          { fr: "Administration",     en: "Administration",   ar: "الإدارة",          es: "Administración",    zh: "管理后台" },
  "admin.erp":            { fr: "VIT AUTO ERP",       en: "VIT AUTO ERP",     ar: "VIT AUTO ERP",     es: "VIT AUTO ERP",      zh: "VIT AUTO ERP" },
  "admin.overview":       { fr: "Vue d'ensemble",     en: "Overview",         ar: "نظرة عامة",        es: "Resumen",           zh: "总览"     },
  "admin.analytics":      { fr: "Analytics",          en: "Analytics",        ar: "التحليلات",        es: "Analítica",         zh: "数据分析" },
  "admin.users":          { fr: "Comptes",            en: "Accounts",         ar: "الحسابات",         es: "Cuentas",           zh: "账户"     },
  "admin.kyc":            { fr: "KYC / Identités",    en: "KYC / Identity",   ar: "KYC / الهوية",     es: "KYC / Identidades", zh: "KYC 身份" },
  "admin.vehicles":       { fr: "Annonces",           en: "Listings",         ar: "الإعلانات",        es: "Anuncios",          zh: "车辆列表" },
  "admin.validations":    { fr: "Validations",        en: "Validations",      ar: "التحقق",           es: "Validaciones",      zh: "审核队列" },
  "admin.accueil":        { fr: "Accueil & CMS",      en: "Home & CMS",       ar: "الرئيسية & CMS",   es: "Inicio & CMS",      zh: "首页内容" },
  "admin.vedette":        { fr: "Vedette",            en: "Featured",         ar: "المميز",           es: "Destacado",         zh: "精选车辆" },
  "admin.bookings":       { fr: "Réservations",       en: "Bookings",         ar: "الحجوزات",         es: "Reservas",          zh: "预订管理" },
  "admin.litiges":        { fr: "Litiges",            en: "Disputes",         ar: "النزاعات",         es: "Disputas",          zh: "纠纷管理" },
  "admin.chauffeurs":     { fr: "Chauffeurs",         en: "Drivers",          ar: "السائقون",         es: "Conductores",       zh: "司机管理" },
  "admin.importExport":   { fr: "Import / Export",    en: "Import / Export",  ar: "الاستيراد / التصدير", es: "Importación / Exportación", zh: "进出口" },
  "admin.importeurs":     { fr: "Importateurs",       en: "Importers",        ar: "المستوردون",       es: "Importadores",      zh: "进口商"   },
  "admin.transport":      { fr: "Transport Intl.",    en: "Intl. Transport",  ar: "الشحن الدولي",     es: "Transporte Intl.",  zh: "国际运输" },
  "admin.financement":    { fr: "Financement",        en: "Financing",        ar: "التمويل",          es: "Financiación",      zh: "融资"     },
  "admin.assurance":      { fr: "Assurance",          en: "Insurance",        ar: "التأمين",          es: "Seguros",           zh: "保险"     },
  "admin.commissions":    { fr: "Commissions",        en: "Commissions",      ar: "العمولات",         es: "Comisiones",        zh: "佣金"     },
  "admin.factures":       { fr: "Factures",           en: "Invoices",         ar: "الفواتير",         es: "Facturas",          zh: "发票"     },
  "admin.paiements":      { fr: "Paiements",          en: "Payments",         ar: "المدفوعات",        es: "Pagos",             zh: "支付"     },
  "admin.partenaires":    { fr: "Partenariats",       en: "Partnerships",     ar: "الشراكات",         es: "Alianzas",          zh: "合作管理" },
  "admin.ads":            { fr: "Publicités",         en: "Advertisements",   ar: "الإعلانات",        es: "Publicidad",        zh: "广告管理" },
  "admin.notifications":  { fr: "Notifications",      en: "Notifications",    ar: "الإشعارات",        es: "Notificaciones",    zh: "通知"     },
  "admin.support":        { fr: "Support Client",     en: "Customer Support", ar: "دعم العملاء",      es: "Atención al cliente", zh: "客服支持" },
  "admin.roles":          { fr: "Rôles Admin",        en: "Admin Roles",      ar: "أدوار المسؤولين",  es: "Roles de Admin",    zh: "管理员权限" },
  "admin.audit":          { fr: "Audit Logs",         en: "Audit Logs",       ar: "سجلات المراجعة",   es: "Registros de auditoría", zh: "审计日志" },
  "admin.comingSoon":     { fr: "En développement",   en: "Coming Soon",      ar: "قريباً",           es: "Próximamente",      zh: "即将推出" },

  // ─── Admin — Groupes de navigation ───────────────────────────────────────
  "admin.group.dashboard":    { fr: "TABLEAU DE BORD",  en: "DASHBOARD",    ar: "لوحة القيادة",  es: "PANEL",          zh: "控制台"   },
  "admin.group.users":        { fr: "UTILISATEURS",     en: "USERS",        ar: "المستخدمون",    es: "USUARIOS",       zh: "用户管理" },
  "admin.group.catalogue":    { fr: "CATALOGUE",        en: "CATALOGUE",    ar: "الفهرس",        es: "CATÁLOGO",       zh: "车辆目录" },
  "admin.group.content":      { fr: "CONTENU",          en: "CONTENT",      ar: "المحتوى",       es: "CONTENIDO",      zh: "内容管理" },
  "admin.group.services":     { fr: "SERVICES",         en: "SERVICES",     ar: "الخدمات",       es: "SERVICIOS",      zh: "业务服务" },
  "admin.group.finance":      { fr: "FINANCE",          en: "FINANCE",      ar: "المالية",       es: "FINANZAS",       zh: "财务管理" },
  "admin.group.partnerships": { fr: "PARTENARIATS",     en: "PARTNERSHIPS", ar: "الشراكات",      es: "ALIANZAS",       zh: "合作伙伴" },
  "admin.group.communication":{ fr: "COMMUNICATION",    en: "COMMUNICATION",ar: "التواصل",       es: "COMUNICACIÓN",   zh: "通讯"     },
  "admin.group.system":       { fr: "SYSTÈME",          en: "SYSTEM",       ar: "النظام",        es: "SISTEMA",        zh: "系统管理" },

  // ─── Admin — Dashboard ────────────────────────────────────────────────────
  "admin.stat.users":       { fr: "Utilisateurs",      en: "Users",           ar: "المستخدمون",      es: "Usuarios",       zh: "用户"     },
  "admin.stat.partners":    { fr: "Partenaires",       en: "Partners",        ar: "الشركاء",         es: "Socios",         zh: "合作伙伴" },
  "admin.stat.vehicles":    { fr: "Annonces publiées", en: "Published Ads",   ar: "إعلانات منشورة",  es: "Anuncios pub.",  zh: "已发布"   },
  "admin.stat.bookings":    { fr: "Commandes totales", en: "Total Bookings",  ar: "إجمالي الحجوزات", es: "Reservas tot.",  zh: "总预订数" },
  "admin.stat.completed":   { fr: "Terminées",         en: "Completed",       ar: "مكتملة",          es: "Completadas",    zh: "已完成"   },
  "admin.stat.revenue":     { fr: "Revenus totaux",    en: "Total Revenue",   ar: "إجمالي الإيرادات", es: "Ingresos tot.", zh: "总收入"   },
  "admin.stat.disputes":    { fr: "Litiges ouverts",   en: "Open Disputes",   ar: "نزاعات مفتوحة",   es: "Disputas abiertas", zh: "纠纷数" },
  "admin.stat.commissions": { fr: "Commissions",       en: "Commissions",     ar: "العمولات",        es: "Comisiones",     zh: "佣金"     },
  "admin.chart.revenue6m":  { fr: "Revenus — 6 derniers mois", en: "Revenue — Last 6 months", ar: "الإيرادات - 6 أشهر", es: "Ingresos — Últimos 6 meses", zh: "收入 — 近6个月" },
  "admin.chart.byType":     { fr: "Commandes par type",  en: "Bookings by type", ar: "الحجوزات حسب النوع", es: "Reservas por tipo", zh: "预订类型分布" },
  "admin.chart.accounts":   { fr: "Répartition des comptes", en: "Account distribution", ar: "توزيع الحسابات", es: "Distribución de cuentas", zh: "账户分布" },

  // ─── Admin — Utilisateurs ─────────────────────────────────────────────────
  "admin.users.search":   { fr: "Rechercher un utilisateur…",  en: "Search a user…",      ar: "البحث عن مستخدم...", es: "Buscar usuario…",    zh: "搜索用户…" },
  "admin.users.allRoles": { fr: "Tous les rôles",             en: "All roles",            ar: "جميع الأدوار",       es: "Todos los roles",    zh: "所有角色" },
  "admin.users.block":    { fr: "Bloquer",                    en: "Block",                ar: "حظر",                es: "Bloquear",           zh: "封禁"     },
  "admin.users.unblock":  { fr: "Débloquer",                  en: "Unblock",              ar: "إلغاء الحظر",        es: "Desbloquear",        zh: "解封"     },

  // ─── Admin — KYC ──────────────────────────────────────────────────────────
  "admin.kyc.title":     { fr: "Gestion des dossiers KYC",    en: "KYC File Management",  ar: "إدارة ملفات KYC",    es: "Gestión KYC",        zh: "KYC 管理" },
  "admin.kyc.pending":   { fr: "En attente",                  en: "Pending",              ar: "قيد الانتظار",       es: "Pendiente",          zh: "待审核"   },
  "admin.kyc.review":    { fr: "En révision",                 en: "Under Review",         ar: "قيد المراجعة",       es: "En revisión",        zh: "审核中"   },
  "admin.kyc.verified":  { fr: "Vérifiés",                    en: "Verified",             ar: "تم التحقق",          es: "Verificados",        zh: "已验证"   },
  "admin.kyc.refused":   { fr: "Refusés",                     en: "Refused",              ar: "مرفوض",              es: "Rechazados",         zh: "已拒绝"   },
  "admin.kyc.examine":   { fr: "Examiner",                    en: "Examine",              ar: "فحص",                es: "Examinar",           zh: "审核"     },
  "admin.kyc.decision":  { fr: "Décision administrative",     en: "Admin Decision",       ar: "القرار الإداري",     es: "Decisión admin.",    zh: "管理决定" },

  // ─── Admin — Litiges ──────────────────────────────────────────────────────
  "admin.disputes.title":   { fr: "Gestion des litiges",        en: "Dispute Management",    ar: "إدارة النزاعات",      es: "Gestión de disputas", zh: "纠纷管理" },
  "admin.disputes.open":    { fr: "Litiges en cours",           en: "Open Disputes",         ar: "نزاعات مفتوحة",       es: "Disputas abiertas",   zh: "进行中纠纷" },
  "admin.disputes.resolve": { fr: "Résoudre",                   en: "Resolve",               ar: "حل",                  es: "Resolver",            zh: "解决"     },
  "admin.disputes.reason":  { fr: "Raison du litige",           en: "Dispute reason",        ar: "سبب النزاع",          es: "Motivo de disputa",   zh: "纠纷原因" },
  "admin.disputes.validate":{ fr: "Valider — service effectué", en: "Validate — done",       ar: "التحقق - تم",         es: "Validar — hecho",     zh: "确认服务完成" },
  "admin.disputes.cancel":  { fr: "Annuler — non conforme",     en: "Cancel — non-compliant",ar: "إلغاء - غير ملتزم",   es: "Cancelar — no conforme", zh: "取消服务" },

  // ─── Admin — Chauffeurs ───────────────────────────────────────────────────
  "admin.drivers.title":   { fr: "Gestion des chauffeurs",    en: "Driver Management",    ar: "إدارة السائقين",     es: "Gestión de conductores", zh: "司机管理" },
  "admin.drivers.pending": { fr: "En attente de validation",  en: "Pending validation",   ar: "في انتظار الموافقة", es: "Pendientes de validación", zh: "待审核" },
  "admin.drivers.approved":{ fr: "Chauffeurs actifs",         en: "Active drivers",       ar: "سائقون نشطون",       es: "Conductores activos", zh: "活跃司机" },
  "admin.drivers.reject":  { fr: "Rejeter",                   en: "Reject",               ar: "رفض",                es: "Rechazar",            zh: "拒绝"     },

  // ─── Admin — Import/Export ────────────────────────────────────────────────
  "admin.ie.title":      { fr: "Import / Export International",  en: "International Import / Export", ar: "الاستيراد/التصدير الدولي", es: "Importación/Exportación", zh: "国际进出口" },
  "admin.ie.requests":   { fr: "Demandes reçues",                en: "Received requests",             ar: "الطلبات المستلمة",         es: "Solicitudes recibidas",   zh: "收到的请求" },

  // ─── Admin — Commissions ──────────────────────────────────────────────────
  "admin.commissions.title":    { fr: "Commissions VIT AUTO",        en: "VIT AUTO Commissions",      ar: "عمولات VIT AUTO",     es: "Comisiones VIT AUTO",     zh: "VIT AUTO 佣金" },
  "admin.commissions.transactions": { fr: "Transactions terminées",  en: "Completed transactions",    ar: "المعاملات المكتملة",  es: "Transacciones completadas", zh: "已完成交易" },
  "admin.commissions.total":    { fr: "Commissions générées",         en: "Generated commissions",     ar: "العمولات المولدة",    es: "Comisiones generadas",    zh: "已生成佣金" },

  // ─── Admin — Factures ─────────────────────────────────────────────────────
  "admin.invoices.title":    { fr: "Gestion des factures partenaires", en: "Partner Invoice Management", ar: "إدارة فواتير الشركاء", es: "Gestión de facturas",  zh: "合作商发票管理" },
  "admin.invoices.generate": { fr: "Générer les factures du mois",    en: "Generate monthly invoices",  ar: "إنشاء فواتير الشهر",   es: "Generar facturas mensuales", zh: "生成月度发票" },

  // ─── Admin — Notifications ────────────────────────────────────────────────
  "admin.notif.title":    { fr: "Centre de notifications",       en: "Notification Center",     ar: "مركز الإشعارات",       es: "Centro de notificaciones", zh: "通知中心" },
  "admin.notif.broadcast":{ fr: "Envoyer une notification",      en: "Send a notification",     ar: "إرسال إشعار",           es: "Enviar notificación",     zh: "发送通知" },
  "admin.notif.targets":  { fr: "Destinataires",                 en: "Recipients",              ar: "المستلمون",             es: "Destinatarios",           zh: "接收者"   },
  "admin.notif.all":      { fr: "Tous les utilisateurs",         en: "All users",               ar: "جميع المستخدمين",       es: "Todos los usuarios",      zh: "全部用户" },
  "admin.notif.send":     { fr: "Envoyer",                       en: "Send",                    ar: "إرسال",                 es: "Enviar",                  zh: "发送"     },

  // ─── Import/Export service ────────────────────────────────────────────────
  "ie.title":    { fr: "Import & Export automobile",        en: "Car Import & Export",            ar: "استيراد وتصدير السيارات",    es: "Importación y exportación", zh: "汽车进出口" },
  "ie.subtitle": { fr: "Importez vos véhicules depuis l'Europe, la Chine, les EAU et plus encore.", en: "Import vehicles from Europe, China, UAE and more.", ar: "استورد سياراتك من أوروبا والصين والإمارات والمزيد.", es: "Importa vehículos desde Europa, China, EAU y más.", zh: "从欧洲、中国、阿联酋等地进口车辆。" },
  "ie.packLabel":{ fr: "Choisissez votre pack",             en: "Choose your package",            ar: "اختر باقتك",               es: "Elige tu paquete",          zh: "选择服务包" },

  // ─── Services page ────────────────────────────────────────────────────────
  "services.rental":     { fr: "Location de véhicules",   en: "Vehicle Rental",      ar: "تأجير السيارات",    es: "Alquiler de vehículos", zh: "租车服务"   },
  "services.sale":       { fr: "Vente / Achat",           en: "Buy / Sell",          ar: "بيع / شراء",        es: "Compra / Venta",        zh: "买卖车辆"   },
  "services.driver":     { fr: "Chauffeur professionnel", en: "Professional Driver", ar: "سائق محترف",        es: "Conductor profesional", zh: "专业司机"   },
  "services.import":     { fr: "Import / Export",         en: "Import / Export",     ar: "استيراد / تصدير",   es: "Importación / Exportación", zh: "进出口"   },
  "services.financing":  { fr: "Financement auto",        en: "Car Financing",       ar: "تمويل السيارات",    es: "Financiación auto",     zh: "汽车融资"   },
  "services.insurance":  { fr: "Assurance automobile",    en: "Car Insurance",       ar: "تأمين السيارات",    es: "Seguro de auto",        zh: "汽车保险"   },

  // ─── Checkout ─────────────────────────────────────────────────────────────
  "checkout.orderFor":    { fr: "Commande pour",               en: "Order for",              ar: "طلب لـ",                es: "Pedido para",              zh: "订单：" },
  "checkout.yourVehicle": { fr: "votre véhicule",              en: "your vehicle",            ar: "سيارتك",                es: "tu vehículo",              zh: "您的车辆" },
  "checkout.client":      { fr: "Client",                      en: "Customer",                ar: "العميل",                es: "Cliente",                  zh: "客户"    },
  "checkout.mobileNumber":{ fr: "Numéro Mobile Money",         en: "Mobile Money Number",     ar: "رقم Mobile Money",      es: "Número Mobile Money",      zh: "手机号码" },
  "checkout.cardNumber":  { fr: "Numéro de carte",             en: "Card number",             ar: "رقم البطاقة",           es: "Número de tarjeta",        zh: "卡号"    },
  "checkout.cardHolder":  { fr: "Titulaire de la carte",       en: "Card holder",             ar: "حامل البطاقة",          es: "Titular de la tarjeta",    zh: "持卡人"  },
  "checkout.cashInfo":    { fr: "Le paiement en espèces se fait directement à la livraison du véhicule.", en: "Cash payment is made directly upon vehicle delivery.", ar: "يتم الدفع نقداً عند تسليم السيارة.", es: "El pago en efectivo se realiza directamente al entregar el vehículo.", zh: "现金付款在车辆交付时直接进行。" },

  // ─── WIP Modules ──────────────────────────────────────────────────────────
  "wip.title":     { fr: "Module en développement",    en: "Module in development",    ar: "الوحدة قيد التطوير",    es: "Módulo en desarrollo",     zh: "模块开发中"     },
  "wip.text":      { fr: "Cette fonctionnalité sera disponible prochainement.", en: "This feature will be available soon.", ar: "هذه الميزة ستكون متاحة قريباً.", es: "Esta funcionalidad estará disponible pronto.", zh: "此功能即将推出。" },
  "wip.features":  { fr: "Fonctionnalités prévues :", en: "Planned features:", ar: "الميزات المخططة:", es: "Funciones previstas:", zh: "计划功能：" },

  // ─── Transport International ──────────────────────────────────────────────
  "wip.transport.f1": { fr: "Gestion des compagnies maritimes / routières / aériennes", en: "Maritime / road / air carrier management", ar: "إدارة شركات الشحن", es: "Gestión de transportistas", zh: "海运/陆运/空运管理" },
  "wip.transport.f2": { fr: "Suivi GPS des cargaisons en temps réel", en: "Real-time GPS cargo tracking", ar: "تتبع البضائع بنظام GPS", es: "Seguimiento GPS en tiempo real", zh: "货物实时GPS跟踪" },
  "wip.transport.f3": { fr: "Documents de transport : BL, CMR, Factures", en: "Transport documents: BL, CMR, Invoices", ar: "وثائق الشحن: BL، CMR، فواتير", es: "Documentos: BL, CMR, Facturas", zh: "运输单据：提单、CMR、发票" },

  // ─── Financement ──────────────────────────────────────────────────────────
  "wip.financing.f1": { fr: "Demandes de crédit automobile",                 en: "Car loan requests",                      ar: "طلبات قروض السيارات",       es: "Solicitudes de crédito auto",      zh: "汽车贷款申请" },
  "wip.financing.f2": { fr: "Intégration partenaires financiers (banques)",  en: "Financial partner integration (banks)",  ar: "تكامل الشركاء الماليين",   es: "Integración bancos y financieras", zh: "银行合作伙伴集成" },
  "wip.financing.f3": { fr: "Simulation de mensualités",                     en: "Monthly payment simulation",             ar: "محاكاة الأقساط الشهرية",    es: "Simulador de cuotas",              zh: "月供模拟器" },

  // ─── Assurance ────────────────────────────────────────────────────────────
  "wip.insurance.f1": { fr: "Demandes d'assurance auto / location / import", en: "Auto / rental / import insurance requests", ar: "طلبات التأمين", es: "Solicitudes de seguro", zh: "保险申请管理" },
  "wip.insurance.f2": { fr: "Gestion des sinistres",                         en: "Claims management",                      ar: "إدارة المطالبات",       es: "Gestión de siniestros", zh: "理赔管理" },
  "wip.insurance.f3": { fr: "Partenaires assureurs",                         en: "Insurance partners",                     ar: "شركاء التأمين",         es: "Socios aseguradores", zh: "保险合作伙伴" },

  // ─── Paiements ────────────────────────────────────────────────────────────
  "wip.payments.f1": { fr: "Tableau de bord des transactions en temps réel", en: "Real-time transaction dashboard", ar: "لوحة المعاملات", es: "Panel de transacciones", zh: "实时交易面板" },
  "wip.payments.f2": { fr: "Détection de fraude automatique",               en: "Automatic fraud detection",       ar: "كشف الاحتيال التلقائي", es: "Detección de fraude", zh: "自动欺诈检测" },
  "wip.payments.f3": { fr: "Intégration Stripe / Orange Money / Wave",      en: "Stripe / Orange Money / Wave integration", ar: "تكامل بوابات الدفع", es: "Integración Stripe / Orange Money", zh: "支付网关集成" },

  // ─── Escrow ───────────────────────────────────────────────────────────────

  // ─── Partenariats ─────────────────────────────────────────────────────────
  "wip.partners.f1": { fr: "Gestion des contrats partenaires",         en: "Partner contract management", ar: "إدارة عقود الشركاء", es: "Contratos de socios", zh: "合同管理" },
  "wip.partners.f2": { fr: "Catégories : concessionnaires, banques, assureurs", en: "Categories: dealers, banks, insurers", ar: "الفئات: التجار والبنوك", es: "Categorías: concesionarios, bancos", zh: "分类：经销商、银行、保险" },
  "wip.partners.f3": { fr: "Tableau de bord des commissions par partenaire",   en: "Partner commission dashboard", ar: "لوحة عمولات الشركاء", es: "Panel de comisiones por socio", zh: "合作商佣金面板" },

  // ─── Publicités ───────────────────────────────────────────────────────────
  "wip.ads.f1": { fr: "Bannières publicitaires (homepage, catégories)", en: "Ad banners (homepage, categories)", ar: "لافتات إعلانية", es: "Banners publicitarios", zh: "广告横幅" },
  "wip.ads.f2": { fr: "Annonces sponsorisées — mise en avant des véhicules", en: "Sponsored listings — vehicle boost", ar: "إعلانات مدفوعة", es: "Anuncios patrocinados", zh: "推广车辆" },
  "wip.ads.f3": { fr: "Gestion des campagnes et budgets publicitaires", en: "Campaign and ad budget management", ar: "إدارة الحملات", es: "Gestión de campañas", zh: "广告活动管理" },

  // ─── Support ──────────────────────────────────────────────────────────────
  "wip.support.f1": { fr: "Système de tickets (technique, paiement, import)", en: "Ticket system (tech, payment, import)", ar: "نظام التذاكر", es: "Sistema de tickets", zh: "工单系统" },
  "wip.support.f2": { fr: "Priorités : Faible / Moyenne / Urgente",           en: "Priorities: Low / Medium / Urgent",    ar: "الأولويات", es: "Prioridades: Baja / Media / Urgente", zh: "优先级：低/中/紧急" },
  "wip.support.f3": { fr: "Messagerie interne admin ↔ client",                en: "Internal admin ↔ client messaging",    ar: "رسائل داخلية", es: "Mensajería interna admin ↔ cliente", zh: "内部消息：管理员↔客户" },

  // ─── Rôles Admin ──────────────────────────────────────────────────────────
  "wip.roles.f1": { fr: "Super Admin — accès total",                 en: "Super Admin — full access", ar: "المسؤول الرئيسي", es: "Super Admin — acceso total", zh: "超级管理员" },
  "wip.roles.f2": { fr: "Rôles spécialisés : KYC, Finance, Support", en: "Specialized roles: KYC, Finance, Support", ar: "أدوار متخصصة", es: "Roles especializados: KYC, Finanzas, Soporte", zh: "专业角色：KYC/财务/支持" },
  "wip.roles.f3": { fr: "Journaux d'actions par admin",              en: "Per-admin action logs",   ar: "سجلات الإجراءات", es: "Registros por administrador", zh: "管理员操作日志" },

  // ─── Audit Logs ───────────────────────────────────────────────────────────
  "wip.audit.f1": { fr: "Historique complet de toutes les actions admin", en: "Complete history of all admin actions", ar: "سجل كامل لإجراءات المسؤولين", es: "Historial completo de acciones admin", zh: "所有管理员操作完整记录" },
  "wip.audit.f2": { fr: "Filtres par date, admin, type d'action",        en: "Filters by date, admin, action type",  ar: "تصفية حسب التاريخ والمسؤول", es: "Filtros por fecha, admin, tipo", zh: "按日期/管理员/类型筛选" },
  "wip.audit.f3": { fr: "Export CSV / PDF pour conformité",              en: "CSV / PDF export for compliance",      ar: "تصدير للامتثال", es: "Exportación CSV/PDF para cumplimiento", zh: "CSV/PDF导出合规报告" },

  // ─── Analytics ────────────────────────────────────────────────────────────
  "wip.analytics.f1": { fr: "Rapports financiers détaillés (CA, bénéfices, marges)", en: "Detailed financial reports (revenue, profit, margins)", ar: "تقارير مالية مفصلة", es: "Informes financieros detallados", zh: "详细财务报告（营收/利润/利润率）" },
  "wip.analytics.f2": { fr: "Analyse par pays et par devise",                       en: "Analysis by country and currency",                       ar: "تحليل حسب الدولة والعملة", es: "Análisis por país y divisa", zh: "按国家和货币分析" },
  "wip.analytics.f3": { fr: "Prévisions de croissance et tendances du marché",      en: "Growth forecasts and market trends",                     ar: "توقعات النمو واتجاهات السوق", es: "Previsiones de crecimiento", zh: "增长预测和市场趋势" },

  // ─── VehicleDetails ───────────────────────────────────────────────────────
  "vd.loading":          { fr: "Chargement du véhicule…",              en: "Loading vehicle…",               ar: "جارٍ التحميل…",          es: "Cargando vehículo…",        zh: "加载车辆中…"     },
  "vd.notFound":         { fr: "Véhicule introuvable",                 en: "Vehicle not found",              ar: "السيارة غير موجودة",     es: "Vehículo no encontrado",    zh: "未找到车辆"      },
  "vd.notFoundSub":      { fr: "Ce véhicule n'existe plus ou a été retiré.", en: "This vehicle no longer exists or has been removed.", ar: "هذه السيارة لم تعد موجودة أو تمت إزالتها.", es: "Este vehículo ya no existe o ha sido eliminado.", zh: "该车辆已不存在或已被删除。" },
  "vd.back":             { fr: "← Retour au catalogue",               en: "← Back to catalogue",           ar: "← العودة إلى الفهرس",   es: "← Volver al catálogo",     zh: "← 返回目录"     },
  "vd.share":            { fr: "Partager",                          en: "Share",                       ar: "مشاركة",             es: "Compartir",             zh: "分享"        },
  "vd.linkCopied":       { fr: "Lien copié !",                      en: "Link copied!",                ar: "تم نسخ الرابط!",      es: "¡Enlace copiado!",      zh: "链接已复制！"  },
  "vd.sale":             { fr: "Vente",                                en: "Sale",                          ar: "بيع",                   es: "Venta",                    zh: "销售"           },
  "vd.rent":             { fr: "Location",                             en: "Rental",                        ar: "إيجار",                 es: "Alquiler",                 zh: "租赁"           },
  "vd.available":        { fr: "Disponible",                          en: "Available",                     ar: "متاح",                  es: "Disponible",               zh: "可用"           },
  "vd.unavailable":      { fr: "Indisponible",                        en: "Unavailable",                   ar: "غير متاح",              es: "No disponible",            zh: "不可用"         },
  "vd.caution":          { fr: "Caution :",                           en: "Deposit:",                      ar: "التأمين:",              es: "Depósito:",                zh: "押金："         },
  "vd.reviews":          { fr: "avis",                                en: "reviews",                       ar: "تقييم",                 es: "reseñas",                  zh: "评价"           },
  "vd.noReviews":        { fr: "Aucun avis pour le moment.",          en: "No reviews yet.",               ar: "لا توجد تقييمات بعد.",  es: "Sin reseñas por el momento.", zh: "暂无评价。"   },
  // Avis d'un client servi hors du site, invité par le loueur (2026-12-06).
  "avis.horsSite":       { fr: "Client du loueur, location hors VIT AUTO", en: "Renter's own customer, rental outside VIT AUTO", ar: "عميل لدى المؤجر، تأجير خارج VIT AUTO", es: "Cliente del arrendador, alquiler fuera de VIT AUTO", zh: "租车商的客户，非经 VIT AUTO 租赁" },
  "vd.perDay":           { fr: "/ jour",                              en: "/ day",                         ar: "/ يوم",                 es: "/ día",                    zh: "/ 天"           },
  "vd.specs":            { fr: "Caractéristiques",                    en: "Specifications",                ar: "المواصفات",             es: "Características",          zh: "规格"           },
  "vd.description":      { fr: "Description",                         en: "Description",                   ar: "الوصف",                 es: "Descripción",              zh: "描述"           },
  "vd.conditions":       { fr: "Conditions",                          en: "Conditions",                    ar: "الشروط",                es: "Condiciones",              zh: "条件"           },
  "vd.rentalTerms":      { fr: "Conditions particulières de location", en: "Special rental terms",         ar: "شروط استئجار خاصة",     es: "Condiciones particulares de alquiler", zh: "特殊租赁条款" },
  "vd.saleTerms":        { fr: "Conditions particulières de vente",   en: "Special sale terms",            ar: "شروط بيع خاصة",         es: "Condiciones particulares de venta",   zh: "特殊销售条款" },
  "vd.ageMin":           { fr: "Âge minimum :",                       en: "Minimum age:",                  ar: "الحد الأدنى للسن:",     es: "Edad mínima:",             zh: "最低年龄："     },
  "vd.ageUnit":          { fr: "ans",                                 en: "years",                         ar: "سنة",                   es: "años",                     zh: "岁"             },
  "vd.licenseRequired":  { fr: "Permis de conduire requis",           en: "Driver's license required",     ar: "رخصة القيادة مطلوبة",   es: "Carnet de conducir requerido", zh: "需要驾照"     },
  "vd.ac":               { fr: "Climatisation incluse",               en: "Air conditioning included",     ar: "تكييف مشمول",           es: "Aire acondicionado incluido", zh: "含空调"        },
  "vd.withDriver":       { fr: "Option avec chauffeur disponible",    en: "Chauffeur option available",    ar: "خيار مع سائق متاح",     es: "Opción con chófer disponible", zh: "含司机选项"   },
  "vd.minDuration":      { fr: "Location minimum :",                  en: "Minimum rental:",                ar: "الحد الأدنى للإيجار:",  es: "Alquiler mínimo:",         zh: "最短租期："     },
  "vd.daysUnit":         { fr: "jours",                               en: "days",                            ar: "أيام",                  es: "días",                     zh: "天"             },
  "vd.leasing.badge":    { fr: "Leasing disponible",               en: "Leasing available",          ar: "تمويل متاح",         es: "Leasing disponible",    zh: "分期付款"   },
  "vd.leasing.subtitle": { fr: "Achetez en mensualités",              en: "Buy in monthly instalments",   ar: "اشتر بأقساط شهرية",    es: "Compra en cuotas mensuales", zh: "按月分期购买"  },
  "vd.leasing.deposit":  { fr: "Apport initial",                      en: "Initial deposit",               ar: "الدفعة الأولى",         es: "Aporte inicial",           zh: "首付"           },
  "vd.leasing.monthly":  { fr: "Mensualité",                          en: "Monthly payment",               ar: "القسط الشهري",          es: "Cuota mensual",            zh: "月供"           },
  "vd.leasing.duration": { fr: "Durée",                               en: "Duration",                      ar: "المدة",                 es: "Duración",                 zh: "期限"           },
  "vd.leasing.rate":     { fr: "Taux d'intérêt",                     en: "Interest rate",                 ar: "معدل الفائدة",          es: "Tasa de interés",          zh: "利率"           },
  "vd.leasing.total":    { fr: "Total estimé sur",                    en: "Estimated total over",          ar: "الإجمالي المقدر على",   es: "Total estimado en",        zh: "预估总额"       },
  "vd.leasing.months":   { fr: "mois",                                en: "months",                        ar: "أشهر",                  es: "meses",                    zh: "个月"           },
  "vd.leasing.request":  { fr: "Demander un leasing",              en: "Request leasing",            ar: "طلب تمويل",          es: "Solicitar leasing",     zh: "申请分期"   },
  "vd.rentalPolicies":   { fr: "Politiques de location",              en: "Rental policies",               ar: "سياسات الإيجار",        es: "Políticas de alquiler",    zh: "租赁政策"       },
  "vd.fuelPolicy":       { fr: "Politique de carburant",              en: "Fuel policy",                   ar: "سياسة الوقود",          es: "Política de combustible", zh: "燃油政策"       },
  "vd.cancellationPolicy": { fr: "Annulation",                        en: "Cancellation",                  ar: "الإلغاء",               es: "Cancelación",              zh: "取消政策"       },
  "vd.insuranceIncluded": { fr: "Assurance complète incluse",         en: "Full insurance included",       ar: "تأمين شامل مشمول",      es: "Seguro completo incluido", zh: "含全险"         },
  "vd.customerService":  { fr: "Service client VIT AUTO",             en: "VIT AUTO customer service",     ar: "خدمة عملاء VIT AUTO",   es: "Servicio al cliente VIT AUTO", zh: "VIT AUTO 客服" },
  "vd.partnerPhoneInfo": { fr: "Tél. partenaire (info) :",             en: "Partner phone (info):",         ar: "هاتف الشريك (معلومة):", es: "Tel. socio (info):",       zh: "合作伙伴电话（信息）：" },
  "vd.publisher":        { fr: "À propos de l'annonceur",             en: "About the seller",              ar: "عن المُعلن",            es: "Sobre el anunciante",      zh: "关于卖家"       },
  "vd.publisherProfile": { fr: "Voir le profil →",                    en: "View profile →",                ar: "عرض الملف الشخصي →",    es: "Ver perfil →",             zh: "查看主页 →"    },
  "vd.call":             { fr: "Appeler",                           en: "Call",                       ar: "اتصل",               es: "Llamar",                zh: "致电"        },
  "vd.bookBtn":          { fr: "Réserver ce véhicule",              en: "Book this vehicle",          ar: "احجز هذه السيارة",   es: "Reservar este vehículo", zh: "预订此车辆" },
  "vd.testDriveBtn":     { fr: "Demander un essai",                en: "Request a test drive",       ar: "طلب تجربة قيادة",    es: "Solicitar prueba",      zh: "申请试驾"   },
  "vd.callbackBtn":      { fr: "Être rappelé",                     en: "Request a call back",        ar: "اطلب معاودة الاتصال", es: "Que me llamen",         zh: "请回电"     },
  "vd.contactSellerBtn": { fr: "Contacter le vendeur",             en: "Contact the seller",         ar: "اتصل بالبائع",        es: "Contactar al vendedor", zh: "联系卖家"   },
  "vd.unavailMsg":       { fr: "Ce véhicule n'est pas disponible pour le moment.", en: "This vehicle is not available at the moment.", ar: "هذه السيارة غير متاحة في الوقت الحالي.", es: "Este vehículo no está disponible por el momento.", zh: "该车辆目前不可用。" },
  "vd.seeOther":         { fr: "Voir d'autres véhicules",             en: "See other vehicles",            ar: "عرض سيارات أخرى",       es: "Ver otros vehículos",      zh: "查看其他车辆"   },
  "vd.agency":           { fr: "Agence de location",                  en: "Rental agency",                 ar: "وكالة تأجير",           es: "Agencia de alquiler",      zh: "租车公司"       },
  "vd.dealer":           { fr: "Concessionnaire",                     en: "Dealer",                        ar: "وكيل",                  es: "Concesionario",            zh: "经销商"         },
  "vd.fleet":            { fr: "Gestionnaire de flotte",              en: "Fleet manager",                 ar: "مدير أسطول",            es: "Gestor de flota",          zh: "车队管理"       },
  "vd.partner":          { fr: "Partenaire",                          en: "Partner",                       ar: "شريك",                  es: "Socio",                    zh: "合作伙伴"       },

  // ─── Plans / Abonnements ─────────────────────────────────────────────────
  "plans.hero.tag":      { fr: "PARTENAIRES VIT AUTO",             en: "VIT AUTO PARTNERS",          ar: "شركاء فيت أوتو",     es: "SOCIOS VIT AUTO",       zh: "VIT AUTO合作商" },
  "plans.hero.title":    { fr: "Tarifs & Abonnements",                en: "Pricing & Plans",               ar: "الأسعار والاشتراكات",   es: "Precios y Planes",         zh: "价格与套餐"     },
  "plans.hero.sub":      { fr: "Publiez vos véhicules, gagnez en visibilité et développez votre activité. Changez de plan à tout moment.", en: "Publish your vehicles, gain visibility and grow your business. Change plan at any time.", ar: "انشر سياراتك، اكسب ظهوراً أكبر وطوّر نشاطك. غيّر خطتك في أي وقت.", es: "Publica tus vehículos, gana visibilidad y haz crecer tu negocio. Cambia de plan cuando quieras.", zh: "发布您的车辆，提升曝光，发展您的业务。随时更换套餐。" },
  "plans.hero.pill1":    { fr: "Sans engagement",                  en: "No commitment",              ar: "بدون التزام",         es: "Sin compromiso",        zh: "无需承诺"    },
  "plans.hero.pill2":    { fr: "Maroc et France", en: "Morocco and France", ar: "المغرب وفرنسا", es: "Marruecos y Francia", zh: "摩洛哥与法国" },
  "plans.hero.pill3":    { fr: "Paiement direct",                 en: "Direct payment",             ar: "دفع مباشر",            es: "Pago seguro",           zh: "安全支付"    },
  "plans.founder.title": { fr: "Offre Partenaire Fondateur — l'Espace Pro offert 12 mois", en: "Founding Partner Offer — the Pro space free for 12 months", ar: "عرض الشريك — الفضاء الاحترافي مجاناً لمدة 12 شهراً", es: "Oferta Socio Fundador — el Espacio Pro gratis 12 meses", zh: "合作伙伴优惠 — 专业空间免费 12 个月" },
  "plans.founder.sub": { fr: "Espace Pro offert (tous les outils métier, statistiques, 4 mises en avant par mois) · Commission réduite · Badge Fondateur", en: "Pro space included (every trade tool, statistics, 4 boosts a month) · Reduced commission · Founder badge", ar: "الفضاء الاحترافي مجاناً (كل أدوات المهنة، الإحصاءات، 4 تمييزات شهرياً) · عمولة مخفّضة · شارة المؤسس", es: "Espacio Pro incluido (todas las herramientas del oficio, estadísticas, 4 destacados al mes) · Comisión reducida · Insignia Fundador", zh: "免费专业空间（全部业务工具、统计、每月 4 次推广）· 佣金优惠 · 创始人徽章" },
  "plans.founder.cta": { fr: "Découvrir l'offre →", en: "See the offer →", ar: "اكتشف العرض →", es: "Ver la oferta →", zh: "了解优惠 →" },
  "plans.choose.title":  { fr: "Choisissez votre plan",              en: "Choose your plan",              ar: "اختر خطتك",             es: "Elige tu plan",            zh: "选择您的套餐"   },
  "plans.choose.sub":    { fr: "Tous les plans incluent le reçu de réservation, la gestion des réservations et le paiement direct par vos clients.", en: "All plans include the booking receipt, booking management and direct payment by your customers.", ar: "تشمل جميع الخطط إيصال الحجز وإدارة الحجوزات والدفع المباشر من عملائك.", es: "Todos los planes incluyen el recibo de reserva, la gestión de reservas y el pago directo de tus clientes.", zh: "所有套餐均包含预订收据、预订管理，以及客户直接向您付款。" },
  "plans.free":          { fr: "Gratuit",                             en: "Free",                          ar: "مجاني",                 es: "Gratis",                   zh: "免费"           },
  "plans.quote":         { fr: "Sur devis",                           en: "Custom quote",                  ar: "حسب الطلب",             es: "Bajo cotización",          zh: "按需报价"       },
  "plans.activating":    { fr: "Activation…",                         en: "Activating…",                   ar: "جارٍ التفعيل…",         es: "Activando…",               zh: "激活中…"        },
  "plans.success":       { fr: "Votre formule est active. Son montant figurera sur votre facture VIT AUTO du mois.", en: "Your plan is active. Its amount will appear on your monthly VIT AUTO invoice.", ar: "باقتك مفعّلة. سيظهر مبلغها في فاتورتك الشهرية من VIT AUTO.", es: "Su plan está activo. Su importe figurará en su factura mensual de VIT AUTO.", zh: "您的套餐已生效，费用将列入您本月的 VIT AUTO 账单。" },
  "plans.error":         { fr: "Erreur lors de l'activation. Réessayez ou contactez le support.", en: "Activation error. Retry or contact support.", ar: "خطأ في التفعيل. أعد المحاولة أو تواصل مع الدعم.", es: "Error de activación. Reintenta o contacta soporte.", zh: "激活失败，请重试或联系支持。" },
  "plans.comm.title":    { fr: "Grille des commissions VIT AUTO",     en: "VIT AUTO commission grid",      ar: "جدول عمولات فيت أوتو",  es: "Tabla de comisiones VIT AUTO", zh: "VIT AUTO佣金表" },
  "plans.comm.sub": { fr: "Fondateurs et abonnés à l'Espace Pro paient la grille standard ; l'Espace Gratuit a sa propre grille, plus élevée. Une transaction ne porte qu'un taux : ils ne se cumulent jamais.", en: "Founders and Pro space subscribers pay the standard grid; the Free space has its own, higher grid. A transaction bears a single rate: rates are never cumulated.", ar: "يدفع المؤسسون والمشتركون في الفضاء الاحترافي الجدول العادي؛ وللفضاء المجاني جدوله الخاص الأعلى. لا تحمل المعاملة إلا نسبة واحدة: لا تُجمع النسب أبداً.", es: "Fundadores y suscriptores del Espacio Pro pagan la tabla estándar; el Espacio Gratuito tiene su propia tabla, más alta. Una transacción lleva un solo porcentaje: nunca se acumulan.", zh: "创始伙伴与专业空间订阅用户适用标准费率表；免费空间适用更高的独立费率表。每笔交易仅适用一个费率，绝不叠加。" },
  "plans.comm.service":  { fr: "Service",                             en: "Service",                       ar: "الخدمة",                es: "Servicio",                 zh: "服务"           },
  "plans.comm.founder":  { fr: "Fondateur",                        en: "Founding",                   ar: "المؤسس",             es: "Fundador",              zh: "创始人"      },
  "plans.comm.standard": { fr: "Standard (tous plans)",               en: "Standard (all plans)",          ar: "قياسي (جميع الخطط)",   es: "Estándar (todos los planes)", zh: "标准（所有套餐）" },
  "plans.comm.example":  { fr: "Exemple (standard)",                  en: "Example (standard)",            ar: "مثال (قياسي)",          es: "Ejemplo (estándar)",       zh: "示例（标准）"   },
  "plans.how.title":     { fr: "Comment ça marche ?",                 en: "How does it work?",             ar: "كيف يعمل؟",             es: "¿Cómo funciona?",          zh: "如何运作？"     },
  "plans.cta.tag":       { fr: "DEVENEZ PARTENAIRE",               en: "BECOME A PARTNER",           ar: "كن شريكاً",          es: "SÉ SOCIO",             zh: "成为合作商"  },
  "plans.cta.title":     { fr: "Prêt à publier votre première annonce ?", en: "Ready to publish your first listing?", ar: "مستعد لنشر إعلانك الأول؟", es: "¿Listo para publicar tu primer anuncio?", zh: "准备好发布第一个车辆了吗？" },
  "plans.cta.sub":       { fr: "Rejoignez les partenaires VIT AUTO au Maroc et en France, et les exportateurs de Chine et des Émirats.", en: "Join VIT AUTO partners in Morocco and France, and exporters from China and the UAE.", ar: "انضم إلى شركاء VIT AUTO في المغرب وفرنسا، وإلى مصدّري الصين والإمارات.", es: "Únete a los socios de VIT AUTO en Marruecos y Francia, y a los exportadores de China y los Emiratos.", zh: "加入 VIT AUTO 在摩洛哥和法国的合作方，以及来自中国和阿联酋的出口商。" },
  "plans.cta.publish":   { fr: "Publier une annonce",                 en: "Publish a listing",             ar: "انشر إعلاناً",          es: "Publicar un anuncio",      zh: "发布车辆"       },
  "plans.cta.faq":       { fr: "Lire la FAQ",                         en: "Read the FAQ",                  ar: "اقرأ الأسئلة الشائعة",  es: "Leer la FAQ",              zh: "查看常见问题"   },
  "plans.currency":      { fr: "Devise :",                            en: "Currency:",                     ar: "العملة:",               es: "Divisa:",                  zh: "货币："         },
  "plans.limited": { fr: "OUVERTE JUSQU'AU {date}", en: "OPEN UNTIL {date}", ar: "مفتوح حتى {date}", es: "ABIERTA HASTA EL {date}", zh: "开放至 {date}" },
  "plans.perMonth":      { fr: "mois",                                en: "month",                         ar: "شهر",                   es: "mes",                      zh: "月"             },

  // ─── Dashboard client ─────────────────────────────────────────────────────
  "dash.title":          { fr: "Tableau de bord",                     en: "Dashboard",                     ar: "لوحة التحكم",           es: "Panel",                    zh: "仪表盘"         },
  "dash.welcome":        { fr: "Bienvenue,",                          en: "Welcome,",                      ar: "مرحباً،",               es: "Bienvenido,",              zh: "欢迎，"         },
  "dash.myBookings":     { fr: "Mes réservations",                    en: "My bookings",                   ar: "حجوزاتي",               es: "Mis reservas",             zh: "我的预订"       },
  "dash.myOrders":       { fr: "Mes commandes",                       en: "My orders",                     ar: "طلباتي",                es: "Mis pedidos",              zh: "我的订单"       },
  "dash.myDrivers":      { fr: "Mes chauffeurs",                      en: "My drivers",                    ar: "سائقيي",                es: "Mis chóferes",             zh: "我的司机"       },
  "dash.noBookings":     { fr: "Aucune réservation pour le moment.",  en: "No bookings yet.",              ar: "لا توجد حجوزات بعد.",   es: "No hay reservas por ahora.", zh: "暂无预订。"    },
  "dash.book":           { fr: "Réserver un véhicule",                en: "Book a vehicle",                ar: "احجز سيارة",            es: "Reservar un vehículo",     zh: "预订车辆"       },
  "dash.status.pending": { fr: "En attente",                         en: "Pending",                       ar: "في الانتظار",           es: "Pendiente",                zh: "待处理"         },
  "dash.status.confirmed": { fr: "Confirmé",                         en: "Confirmed",                     ar: "مؤكد",                  es: "Confirmado",               zh: "已确认"         },
  "dash.status.completed": { fr: "Terminé",                          en: "Completed",                     ar: "مكتمل",                 es: "Completado",               zh: "已完成"         },
  "dash.status.cancelled": { fr: "Annulé",                           en: "Cancelled",                     ar: "ملغى",                  es: "Cancelado",                zh: "已取消"         },
  "dash.tab.active":     { fr: "En cours",   en: "Ongoing",   ar: "جارية",   es: "En curso",    zh: "进行中" },
  "dash.tab.done":       { fr: "Terminées",  en: "Completed", ar: "منتهية",  es: "Terminadas",  zh: "已完成" },
  "dash.tab.cancelled":  { fr: "Annulées",   en: "Cancelled", ar: "ملغاة",   es: "Canceladas",  zh: "已取消" },
  "dash.status.active":  { fr: "Actif",                              en: "Active",                        ar: "نشط",                   es: "Activo",                   zh: "进行中"         },
  "dash.total":          { fr: "Total",                               en: "Total",                         ar: "المجموع",               es: "Total",                    zh: "总计"           },
  "dash.viewDetails":    { fr: "Voir les détails",                    en: "View details",                  ar: "عرض التفاصيل",          es: "Ver detalles",             zh: "查看详情"       },
  "dash.cancel":         { fr: "Annuler",                             en: "Cancel",                        ar: "إلغاء",                 es: "Cancelar",                 zh: "取消"           },
  "dash.contract":       { fr: "Contrat",                             en: "Contract",                      ar: "العقد",                 es: "Contrato",                 zh: "合同"           },
  "dash.invoice":        { fr: "Facture",                             en: "Invoice",                       ar: "الفاتورة",              es: "Factura",                  zh: "发票"           },
  "dash.review":         { fr: "Laisser un avis",                     en: "Leave a review",                ar: "اترك تقييماً",          es: "Dejar una reseña",         zh: "发表评价"       },
  "dash.kycNeeded":      { fr: "Vérification d'identité requise",     en: "Identity verification required", ar: "التحقق من الهوية مطلوب", es: "Verificación de identidad requerida", zh: "需要身份验证" },
  "dash.kycVerify":      { fr: "Vérifier maintenant",                 en: "Verify now",                    ar: "تحقق الآن",             es: "Verificar ahora",          zh: "立即验证"       },
  "dash.spend":          { fr: "Total dépensé",                       en: "Total spent",                   ar: "إجمالي الإنفاق",        es: "Total gastado",            zh: "总消费"         },
  "dash.saved":          { fr: "Économisé",                           en: "Saved",                         ar: "توفير",                 es: "Ahorrado",                 zh: "已省"           },
  "dash.trips":          { fr: "Trajets",                             en: "Trips",                         ar: "الرحلات",               es: "Viajes",                   zh: "行程"           },
  "dash.loading":        { fr: "Chargement…",                         en: "Loading…",                      ar: "جارٍ التحميل…",         es: "Cargando…",                zh: "加载中…"        },

  // ─── Profile ──────────────────────────────────────────────────────────────
  "profile.title":       { fr: "Mon profil",                          en: "My profile",                    ar: "ملفي الشخصي",           es: "Mi perfil",                zh: "我的个人资料"   },
  "profile.edit":        { fr: "Modifier le profil",                  en: "Edit profile",                  ar: "تعديل الملف الشخصي",    es: "Editar perfil",            zh: "编辑资料"       },
  "profile.save":        { fr: "Enregistrer les modifications",       en: "Save changes",                  ar: "حفظ التغييرات",         es: "Guardar cambios",          zh: "保存更改"       },
  "profile.cancel":      { fr: "Annuler",                             en: "Cancel",                        ar: "إلغاء",                 es: "Cancelar",                 zh: "取消"           },
  "profile.saved":       { fr: "Profil mis à jour !",                 en: "Profile updated!",              ar: "تم تحديث الملف الشخصي!", es: "¡Perfil actualizado!",    zh: "资料已更新！"   },
  "profile.firstName":   { fr: "Prénom",                              en: "First name",                    ar: "الاسم الأول",           es: "Nombre",                   zh: "名"             },
  "profile.lastName":    { fr: "Nom",                                 en: "Last name",                     ar: "اللقب",                 es: "Apellido",                 zh: "姓"             },
  "profile.email":       { fr: "Adresse email",                       en: "Email address",                 ar: "البريد الإلكتروني",      es: "Correo electrónico",       zh: "邮箱"           },
  "profile.phone":       { fr: "Téléphone",                           en: "Phone",                         ar: "الهاتف",                es: "Teléfono",                 zh: "电话"           },
  "profile.oldPwd":      { fr: "Mot de passe actuel",                 en: "Current password",              ar: "كلمة المرور الحالية",   es: "Contraseña actual",        zh: "当前密码"       },
  "profile.newPwd":      { fr: "Nouveau mot de passe",                en: "New password",                  ar: "كلمة المرور الجديدة",   es: "Nueva contraseña",         zh: "新密码"         },
  "profile.confirmPwd":  { fr: "Confirmer le mot de passe",           en: "Confirm password",              ar: "تأكيد كلمة المرور",     es: "Confirmar contraseña",     zh: "确认密码"       },
  "profile.changePwd":   { fr: "Changer le mot de passe",             en: "Change password",               ar: "تغيير كلمة المرور",     es: "Cambiar contraseña",       zh: "修改密码"       },
  "profile.kycStatus":   { fr: "Statut KYC",                          en: "KYC Status",                    ar: "حالة التحقق",           es: "Estado KYC",               zh: "KYC状态"        },
  "profile.verified":    { fr: "Vérifié",                             en: "Verified",                      ar: "موثق",                  es: "Verificado",               zh: "已验证"         },
  "profile.pending":     { fr: "En attente",                          en: "Pending",                       ar: "في الانتظار",           es: "Pendiente",                zh: "待审核"         },
  "profile.doKyc":       { fr: "Compléter la vérification",           en: "Complete verification",         ar: "إكمال التحقق",          es: "Completar verificación",   zh: "完成验证"       },
  "profile.memberSince": { fr: "Membre depuis",                       en: "Member since",                  ar: "عضو منذ",               es: "Miembro desde",            zh: "加入时间"       },
  "profile.role":        { fr: "Rôle",                                en: "Role",                          ar: "الدور",                 es: "Rol",                      zh: "角色"           },
  "profile.stats":       { fr: "Statistiques",                        en: "Statistics",                    ar: "الإحصائيات",            es: "Estadísticas",             zh: "统计"           },
  "profile.revenue":      { fr: "Revenus nets",                       en: "Net revenue",                   ar: "صافي الدخل",            es: "Ingresos netos",           zh: "净收益"         },
  "profile.bookings":    { fr: "Réservations",                        en: "Bookings",                      ar: "الحجوزات",              es: "Reservas",                 zh: "预订数"         },
  "profile.partnerSpace": { fr: "Espace partenaire complet →",        en: "Full partner space →",          ar: "فضاء الشريك الكامل →",  es: "Espacio de socio completo →", zh: "完整合作伙伴空间 →" },
  "profile.publications": { fr: "Publications",                       en: "Listings",                      ar: "الإعلانات",             es: "Publicaciones",            zh: "发布"           },
  "profile.security":    { fr: "Sécurité",                            en: "Security",                      ar: "الأمان",                es: "Seguridad",                zh: "安全"           },
  "profile.info":        { fr: "Informations",                        en: "Information",                   ar: "المعلومات",             es: "Información",              zh: "信息"           },
};

// Fusion des vagues. En cas de clé en double, le module le plus récent gagne —
// mais i18n.completude.test.js refuse les doublons : deux définitions d'une
// même clé, c'est une traduction qu'on croit corriger sans effet.
export default { ...translations, ...accueil, ...pagesPubliques, ...LIBELLES_METIER, ...services, ...pourquoi, ...chrome, ...faq, ...aide, ...catalogue, ...partenaires, ...importExport, ...tarifs, ...connexion, ...logistique, ...reservationActivite, ...reservationsServices, ...bonASavoir, ...espaceClient, ...espacePartenaire, ...tableauBordPartenaire, ...gestionCommande, ...ongletsPartenaire, ...messagesTableauBord, ...fenetresPartenaire, ...publicationAnnonce, ...publicationPieceActivite, ...tableauBordClient, ...confirmationReservation, ...incoterms, ...tableauBordExportateur, ...annonceImportExport, ...conditionsIncoterm, ...suiviImportExport, ...verificationIdentite, ...outilsAvancesPartenaire, ...venteEssai, ...entitesPartenaire, ...importFlotte, ...adhesionFondateur, ...servicesIntervenants, ...missionIntervenant, ...demandeAssurance, ...transactionsImportClient, ...embaucheChauffeur, ...litigesConditions, ...adminLeadsVente, ...espaceTransit, ...statistiquesTableau, ...vitrinePartenaire, ...profilPartenaire, ...suiviReservationTextes, ...reponseReservation, ...avisInvitation, ...devisPublic, ...pagesCompte, ...pagesLien, ...recuReservation, ...finitionsLangues, ...fenetresCommunes, ...documentsReservation, ...controleService, ...reservationFenetres, ...sommesDues, ...suiviLivraison, ...doubleAuthentification, ...inviterAvis, ...secteursPartenaire, ...maFormule, ...missionsChauffeur, ...calendrierPartenaire, ...decoupageFormules, ...comparatifFormules, ...outilsProEspace, ...miseEnAvant, ...releveCompte };
