// ══════════════════════════════════════════════════════════════════════════════
// Assistant VIT AUTO — connaissances (2026-12-15)
// ══════════════════════════════════════════════════════════════════════════════
// Chaque réponse dit ce que la plateforme FAIT réellement (règles de
// l'exploitant, CGU/CGV, code serveur). À relire à chaque changement de règle :
//  • paiement direct au partenaire, VIT AUTO n'encaisse jamais pour un tiers ;
//  • caution hors du total, versée au partenaire selon ses conditions ;
//  • annulation : libre tant que le partenaire n'a pas confirmé, ensuite selon
//    les conditions affichées à la réservation (CGV art. 7) ;
//  • publication : identité vérifiée pour tous, une annonce complète est en
//    ligne dès l'envoi ;
//  • l'Offre Partenaire Fondateur est facultative et temporaire, elle ne remplace pas la
//    vérification ;
//  • les prix sont dans la devise du pays de l'annonce, sans conversion.
//
// Forme d'une intention :
//   id        identifiant stable (tests, suggestions)
//   roles     rôles autorisés (absent = tous) : visiteur, client, partenaire, admin
//   pages     pages où l'intention est plus probable (bonus de score)
//   question  libellé du bouton de suggestion
//   mots      mots-clés par langue (« * » final = début de mot)
//   reponse   texte, ou fonction (ctx) → { texte, liens } pour les données réelles
//   liens     [{ libelle, to }] liens internes affichés sous la réponse
//   action    "humain" : ouvre le bon canal d'assistance

const L = (fr, en, ar, es, zh) => ({ fr, en, ar, es, zh });

export const LIBELLES = {
  titre:        L("Assistant VIT AUTO", "VIT AUTO assistant", "مساعد VIT AUTO", "Asistente VIT AUTO", "VIT AUTO 助手"),
  sousTitre:    L("Réponses immédiates, selon votre page et votre compte", "Instant answers, based on your page and account", "إجابات فورية حسب صفحتك وحسابك", "Respuestas inmediatas según tu página y tu cuenta", "根据您的页面和账户即时解答"),
  humain:       L("Parler à un humain", "Talk to a person", "التحدث إلى موظف", "Hablar con una persona", "联系人工客服"),
  placeholder:  L("Posez votre question…", "Ask your question…", "اطرح سؤالك…", "Haz tu pregunta…", "请输入您的问题…"),
  suggestions:  L("Questions fréquentes", "Frequent questions", "أسئلة شائعة", "Preguntas frecuentes", "常见问题"),
  incompris:    L(
    "Je n'ai pas trouvé de réponse sûre à cette question. Choisissez une question ci-dessous, ou parlez à notre équipe : elle reprend votre message tel quel.",
    "I couldn't find a reliable answer to that. Pick a question below, or talk to our team: your message is passed on as is.",
    "لم أجد إجابة مؤكدة لهذا السؤال. اختر سؤالاً أدناه أو تحدث إلى فريقنا: ستُنقل رسالتك كما هي.",
    "No encontré una respuesta segura. Elige una pregunta abajo o habla con nuestro equipo: tu mensaje se transmite tal cual.",
    "暂时没有找到可靠的答案。请选择下方的问题，或联系我们的团队：您的消息会原样转交。"),
  salutation:   L("Bonjour ! Comment puis-je vous aider ?", "Hello! How can I help you?", "مرحباً! كيف يمكنني مساعدتك؟", "¡Hola! ¿En qué puedo ayudarte?", "您好！有什么可以帮您？"),
  remerciement: L("Avec plaisir ! Une autre question ?", "You're welcome! Anything else?", "بكل سرور! هل لديك سؤال آخر؟", "¡Con gusto! ¿Algo más?", "不客气！还有其他问题吗？"),
  connexionHumain: L(
    "Pour écrire à notre équipe, connectez-vous ou créez un compte gratuit. Vous pouvez aussi consulter le centre d'aide.",
    "To write to our team, sign in or create a free account. You can also browse the help centre.",
    "للكتابة إلى فريقنا، سجّل الدخول أو أنشئ حساباً مجانياً. يمكنك أيضاً تصفح مركز المساعدة.",
    "Para escribir a nuestro equipo, inicia sesión o crea una cuenta gratuita. También puedes consultar el centro de ayuda.",
    "如需联系我们的团队，请登录或免费注册。您也可以查看帮助中心。"),
  seConnecter:  L("Se connecter", "Sign in", "تسجيل الدخول", "Iniciar sesión", "登录"),
  creerCompte:  L("Créer un compte", "Create an account", "إنشاء حساب", "Crear una cuenta", "注册账户"),
  centreAide:   L("Centre d'aide", "Help centre", "مركز المساعدة", "Centro de ayuda", "帮助中心"),
};

// Libellés des statuts de réservation, côté client (server/models/Booking.js).
export const STATUTS_RESERVATION = {
  pending:                   L("en attente de réponse du partenaire", "waiting for the partner's reply", "في انتظار رد الشريك", "esperando la respuesta del socio", "等待合作伙伴回复"),
  confirmed:                 L("confirmée par le partenaire", "confirmed by the partner", "مؤكَّد من الشريك", "confirmada por el socio", "合作伙伴已确认"),
  preparing:                 L("en préparation", "being prepared", "قيد التحضير", "en preparación", "准备中"),
  ready:                     L("prête", "ready", "جاهز", "lista", "已就绪"),
  in_progress:               L("en cours", "in progress", "جارٍ", "en curso", "进行中"),
  client_arrived:            L("en cours (vous êtes arrivé)", "in progress (you have arrived)", "جارٍ (وصلت)", "en curso (has llegado)", "进行中（您已到达）"),
  driver_arrived:            L("le chauffeur est arrivé", "the driver has arrived", "وصل السائق", "el chófer ha llegado", "司机已到达"),
  waiting_client_validation: L("en attente de votre validation", "waiting for your confirmation", "في انتظار تأكيدك", "esperando tu validación", "等待您确认"),
  transaction_concluded:     L("conclue", "concluded", "منجزة", "concluida", "已成交"),
  transaction_not_concluded: L("non conclue", "not concluded", "غير منجزة", "no concluida", "未成交"),
  client_absent:             L("client absent", "customer absent", "العميل غائب", "cliente ausente", "客户缺席"),
  completed:                 L("terminée", "completed", "منتهية", "terminada", "已完成"),
  cancelled:                 L("annulée", "cancelled", "ملغاة", "cancelada", "已取消"),
  disputed:                  L("en litige", "under dispute", "قيد النزاع", "en disputa", "争议中"),
};

const lien = (libelle, to) => ({ libelle, to });
const LIENS = {
  catalogue:   lien(L("Voir le catalogue", "Browse the catalogue", "تصفح الفهرس", "Ver el catálogo", "浏览目录"), "/catalogue"),
  tableau:     lien(L("Mon tableau de bord", "My dashboard", "لوحة التحكم", "Mi panel", "我的面板"), "/dashboard"),
  cgv:         lien(L("Conditions générales de vente", "Terms of sale", "شروط البيع", "Condiciones de venta", "销售条款"), "/cgv"),
  aide:        lien(LIBELLES.centreAide, "/help"),
  faq:         lien(L("FAQ", "FAQ", "الأسئلة الشائعة", "Preguntas frecuentes", "常见问题"), "/faq"),
  inscription: lien(LIBELLES.creerCompte, "/register"),
  kyc:         lien(L("Vérifier mon identité", "Verify my identity", "التحقق من هويتي", "Verificar mi identidad", "验证我的身份"), "/kyc"),
  dossier:     lien(L("Mon dossier", "My file", "ملفي", "Mi expediente", "我的资料"), "/vendor/dossier"),
  publier:     lien(L("Publier une annonce", "Publish a listing", "نشر إعلان", "Publicar un anuncio", "发布信息"), "/vendor/publish"),
  espace:      lien(L("Mon espace partenaire", "My partner space", "فضاء الشريك", "Mi espacio de socio", "我的合作伙伴空间"), "/vendor/dashboard"),
  formule:     lien(L("Ma formule", "My plan", "صيغتي", "Mi plan", "我的方案"), "/profile?onglet=formule"),
  commandes:   lien(L("Voir les demandes", "See the requests", "عرض الطلبات", "Ver las solicitudes", "查看请求"), "/vendor/dashboard?tab=commandes"),
  documents:   lien(L("Mes documents et factures", "My documents and invoices", "وثائقي وفواتيري", "Mis documentos y facturas", "我的文件和发票"), "/vendor/dashboard?tab=documents"),
  tarifs:      lien(L("Tarifs", "Pricing", "الأسعار", "Precios", "价格"), "/plans"),
  conditionsP: lien(L("Conditions partenaires", "Partner terms", "شروط الشركاء", "Condiciones de socios", "合作伙伴条款"), "/conditions-partenaires"),
  offre:       lien(L("L'Offre Partenaire Fondateur", "The Founding Partner Offer", "عرض الشريك", "La Oferta Socio Fundador", "合作伙伴优惠"), "/partner-onboarding"),
  pro:         lien(L("Outils Pro", "Pro tools", "أدوات Pro", "Herramientas Pro", "专业工具"), "/vendor/dashboard?tab=statistiques"),
  importExport:lien(L("Import-export", "Import-export", "الاستيراد والتصدير", "Importación-exportación", "进出口"), "/import-export"),
  confidentialite: lien(L("Confidentialité", "Privacy", "الخصوصية", "Privacidad", "隐私"), "/privacy"),
  devenir:     lien(L("Devenir partenaire", "Become a partner", "كن شريكاً", "Ser socio", "成为合作伙伴"), "/partenaires"),
};
export { LIENS };

// ── Réponses à partir des données réelles du compte ─────────────────────────

function reponseSuivi(ctx) {
  const lang = ctx.lang || "fr";
  const liste = ctx.reservations || [];
  if (ctx.role === "visiteur") {
    return { texte: L(
      "Connectez-vous pour suivre vos réservations : elles s'affichent dans votre tableau de bord, avec leur statut à jour.",
      "Sign in to follow your bookings: they appear in your dashboard with their current status.",
      "سجّل الدخول لمتابعة حجوزاتك: تظهر في لوحة التحكم مع حالتها المحدّثة.",
      "Inicia sesión para seguir tus reservas: aparecen en tu panel con su estado actualizado.",
      "登录后即可跟踪您的预订：它们会显示在您的面板中，并附最新状态。")[lang], liens: [lien(LIBELLES.seConnecter, "/login")] };
  }
  if (!liste.length) {
    return { texte: L(
      "Vous n'avez pas de réservation en cours. Dès que vous en faites une, son statut apparaît ici et dans votre tableau de bord.",
      "You have no current booking. As soon as you make one, its status appears here and in your dashboard.",
      "ليس لديك حجز حالي. بمجرد إجراء حجز، تظهر حالته هنا وفي لوحة التحكم.",
      "No tienes reservas en curso. En cuanto hagas una, su estado aparecerá aquí y en tu panel.",
      "您目前没有进行中的预订。一旦预订，其状态会显示在这里和您的面板中。")[lang], liens: [LIENS.catalogue] };
  }
  const lignes = liste.slice(0, 3).map((b) => `• ${b.titre || "—"} : ${STATUTS_RESERVATION[b.status]?.[lang] || STATUTS_RESERVATION[b.status]?.fr || b.status}`);
  const intro = L("Vos dernières réservations :", "Your latest bookings:", "آخر حجوزاتك:", "Tus últimas reservas:", "您最近的预订：")[lang];
  return { texte: `${intro}\n${lignes.join("\n")}`, liens: [LIENS.tableau] };
}

function reponseVerification(ctx) {
  const lang = ctx.lang || "fr";
  const v = ctx.validation;
  const manquants = (v?.manquants || []).map((m) => (typeof m === "string" ? m : m.code));
  if (ctx.identite !== "VERIFIE") {
    return { texte: L(
      "Votre identité n'est pas encore vérifiée. C'est obligatoire pour tous les partenaires avant de publier : une pièce d'identité et un selfie, en quelques minutes.",
      "Your identity is not verified yet. Every partner must do it before publishing: an ID document and a selfie, in a few minutes.",
      "لم يتم التحقق من هويتك بعد. هذا إلزامي لكل الشركاء قبل النشر: وثيقة هوية وصورة ذاتية في دقائق.",
      "Tu identidad aún no está verificada. Es obligatorio para todos los socios antes de publicar: un documento de identidad y un selfi, en unos minutos.",
      "您的身份尚未验证。所有合作伙伴发布前都必须完成：一份身份证件和一张自拍，几分钟即可。")[lang], liens: [LIENS.kyc, LIENS.dossier] };
  }
  if (manquants.length) {
    return { texte: L(
      "Votre identité est vérifiée. Il reste {n} pièce(s) demandée(s) pour votre activité : vous les trouverez dans « Mon dossier », avec la liste exacte.",
      "Your identity is verified. {n} document(s) are still requested for your activity: you'll find the exact list in “My file”.",
      "تم التحقق من هويتك. لا يزال {n} مستند(ات) مطلوباً لنشاطك: ستجد القائمة الدقيقة في «ملفي».",
      "Tu identidad está verificada. Aún faltan {n} documento(s) para tu actividad: encontrarás la lista exacta en «Mi expediente».",
      "您的身份已验证。您的业务还需提交 {n} 份文件：具体清单见「我的资料」。")[lang].replace("{n}", manquants.length), liens: [LIENS.dossier] };
  }
  return { texte: L(
    "Votre identité est vérifiée et votre dossier est complet : vous pouvez publier.",
    "Your identity is verified and your file is complete: you can publish.",
    "تم التحقق من هويتك وملفك مكتمل: يمكنك النشر.",
    "Tu identidad está verificada y tu expediente está completo: puedes publicar.",
    "您的身份已验证，资料齐全：可以发布了。")[lang], liens: [LIENS.publier] };
}

function reponseDemandes(ctx) {
  const lang = ctx.lang || "fr";
  const n = ctx.demandesEnAttente || 0;
  if (!n) {
    return { texte: L(
      "Aucune demande n'attend votre réponse pour le moment. Chaque nouvelle demande vous est signalée dans l'application, par e-mail et par WhatsApp.",
      "No request is waiting for your reply right now. Each new request is notified in the app, by e-mail and by WhatsApp.",
      "لا يوجد طلب في انتظار ردك حالياً. يُبلَّغ عن كل طلب جديد في التطبيق وعبر البريد الإلكتروني وواتساب.",
      "Ninguna solicitud espera tu respuesta por ahora. Cada nueva solicitud se notifica en la aplicación, por correo y por WhatsApp.",
      "目前没有待您回复的请求。每个新请求都会通过应用、电子邮件和 WhatsApp 通知您。")[lang], liens: [LIENS.espace] };
  }
  return { texte: L(
    "{n} demande(s) attendent votre réponse. Confirmez ou refusez chaque demande dans les 2 heures : sans réponse, la demande expire et le client cherche ailleurs.",
    "{n} request(s) are waiting for your reply. Confirm or decline each one within 2 hours: without a reply, the request expires and the customer looks elsewhere.",
    "{n} طلب(ات) في انتظار ردك. أكّد أو ارفض كل طلب خلال ساعتين: بدون رد تنتهي صلاحية الطلب ويبحث العميل في مكان آخر.",
    "{n} solicitud(es) esperan tu respuesta. Confirma o rechaza cada una en 2 horas: sin respuesta, la solicitud caduca y el cliente busca en otro sitio.",
    "{n} 个请求等待您回复。请在 2 小时内确认或拒绝：没有回复，请求将过期，客户会另寻他处。")[lang].replace("{n}", n), liens: [LIENS.commandes] };
}

// ── Intentions ──────────────────────────────────────────────────────────────
// Ordre = priorité en cas d'égalité de score : les plus précises d'abord.
export const INTENTIONS = [
  {
    id: "humain",
    question: LIBELLES.humain,
    mots: {
      fr: ["humain", "conseiller", "agent", "quelqu un", "une personne", "parler a", "service client", "joindre", "appeler"],
      en: ["human", "agent", "real person", "someone", "customer service", "talk to"],
      ar: ["موظف", "خدمة العملاء", "شخص"],
      es: ["humano", "agente", "una persona", "atencion al cliente"],
      zh: ["人工", "客服"],
    },
    action: "humain",
  },
  {
    id: "suivi",
    roles: ["client", "partenaire", "visiteur", "admin"],
    question: L("Où en est ma réservation ?", "Where is my booking at?", "ما حالة حجزي؟", "¿Cómo va mi reserva?", "我的预订进展如何？"),
    mots: {
      fr: ["ma reservation~", "mes reservations~", "suivi", "suivre", "statut", "ou en est", "confirmee", "confirme", "toujours rien", "pas de reponse", "ne repond pas", "repond pas"],
      en: ["my booking~", "my bookings~", "status", "track", "confirmed", "no answer"],
      ar: ["حجزي~", "حالة", "متابعة"],
      es: ["mi reserva~", "mis reservas~", "estado", "seguimiento"],
      zh: ["我的预订~", "状态", "进展"],
    },
    pages: ["reservation", "tableauClient"],
    reponse: reponseSuivi,
  },
  {
    id: "verification",
    roles: ["partenaire"],
    question: L("Que me manque-t-il pour publier ?", "What do I still need to publish?", "ما الذي ينقصني للنشر؟", "¿Qué me falta para publicar?", "发布还缺什么？"),
    mots: {
      fr: ["verification", "verifier", "verifie", "identite", "kyc", "selfie", "dossier", "piece*", "documents", "registre", "manque", "bloque"],
      en: ["verification", "verify", "identity", "kyc", "selfie", "documents", "missing", "blocked"],
      ar: ["التحقق", "هوية", "وثائق", "مستندات"],
      es: ["verificacion", "identidad", "documentos", "falta"],
      zh: ["验证", "身份", "文件"],
    },
    pages: ["kyc", "dossier", "publier", "espacePartenaire"],
    reponse: reponseVerification,
  },
  {
    id: "demandes",
    roles: ["partenaire"],
    question: L("Ai-je des demandes à traiter ?", "Do I have requests to handle?", "هل لدي طلبات للمعالجة؟", "¿Tengo solicitudes pendientes?", "我有待处理的请求吗？"),
    mots: {
      fr: ["demande*", "commande*", "reservation*", "client*~", "accepter", "refuser", "confirmer"],
      en: ["request*", "order*", "booking*", "accept", "decline", "confirm"],
      ar: ["طلبات", "طلب", "حجوزات"],
      es: ["solicitud*", "pedido*", "reserva*", "aceptar", "rechazar"],
      zh: ["请求", "订单", "预订"],
    },
    pages: ["espacePartenaire"],
    reponse: reponseDemandes,
  },
  {
    id: "publier",
    roles: ["partenaire"],
    question: L("Comment publier une annonce ?", "How do I publish a listing?", "كيف أنشر إعلاناً؟", "¿Cómo publico un anuncio?", "如何发布信息？"),
    mots: {
      fr: ["publier", "publication", "annonce*", "mettre en ligne", "ajouter", "flotte", "import csv"],
      en: ["publish", "listing*", "add", "fleet", "go live"],
      ar: ["نشر", "إعلان", "أسطول"],
      es: ["publicar", "anuncio*", "flota"],
      zh: ["发布", "车队"],
    },
    pages: ["publier", "espacePartenaire"],
    reponse: L(
      "Ouvrez « Publier une annonce » et remplissez la fiche de votre métier. Une annonce complète est mise en ligne dès l'envoi ; si un élément demande une vérification (prix, photos, informations), notre équipe la contrôle et vous prévient. Votre identité doit être vérifiée avant la première publication.",
      "Open “Publish a listing” and fill in the form for your trade. A complete listing goes live as soon as it is sent; if something needs checking (price, photos, details), our team reviews it and lets you know. Your identity must be verified before your first listing.",
      "افتح «نشر إعلان» واملأ النموذج الخاص بنشاطك. يُنشر الإعلان المكتمل فور إرساله؛ وإذا احتاج عنصر إلى تحقق (السعر، الصور، المعلومات) يراجعه فريقنا ويُعلمك. يجب التحقق من هويتك قبل أول نشر.",
      "Abre «Publicar un anuncio» y completa la ficha de tu actividad. Un anuncio completo se publica en cuanto se envía; si algo necesita revisión (precio, fotos, datos), nuestro equipo lo revisa y te avisa. Tu identidad debe estar verificada antes de la primera publicación.",
      "打开「发布信息」并填写您业务的表单。完整的信息提交后立即上线；如有需要核查的内容（价格、照片、信息），团队会审核并通知您。首次发布前需完成身份验证。"),
    liens: [LIENS.publier, LIENS.dossier],
  },
  {
    id: "commissions",
    roles: ["partenaire"],
    question: L("Quelles commissions vais-je payer ?", "What commission will I pay?", "ما العمولة التي سأدفعها؟", "¿Qué comisión pagaré?", "我需要支付多少佣金？"),
    mots: {
      fr: ["commission*", "taux", "pourcentage", "combien je paie", "vous prenez", "frais", "combien~"],
      en: ["commission*", "rate", "percentage", "fees"],
      ar: ["عمولة", "نسبة", "رسوم"],
      es: ["comision*", "porcentaje", "tasa"],
      zh: ["佣金", "费率"],
    },
    reponse: L(
      "Vos taux exacts, calculés par le serveur selon votre formule et votre métier, sont affichés dans « Ma formule », dans Mon compte. La commission vous est facturée à part : vos clients vous paient directement. La grille complète est sur la page Tarifs et dans les Conditions partenaires.",
      "Your exact rates, computed by the server for your plan and trade, are shown in “My plan”, in My account. The commission is invoiced separately: customers pay you directly. The full grid is on the Pricing page and in the Partner terms.",
      "تظهر نسبك الدقيقة، المحسوبة حسب صيغتك ونشاطك، في «صيغتي» داخل حسابي. تُفوتَر العمولة بشكل منفصل: يدفع لك عملاؤك مباشرة. الجدول الكامل في صفحة الأسعار وشروط الشركاء.",
      "Tus tasas exactas, calculadas según tu plan y tu actividad, aparecen en «Mi plan», en Mi cuenta. La comisión se factura aparte: los clientes te pagan directamente. La tabla completa está en Precios y en las Condiciones de socios.",
      "您的确切费率（按您的方案和业务计算）显示在「我的账户」中的「我的方案」里。佣金单独开票：客户直接向您付款。完整费率表见价格页面和合作伙伴条款。"),
    liens: [LIENS.formule, LIENS.tarifs, LIENS.conditionsP],
  },
  {
    id: "factures",
    roles: ["partenaire"],
    question: L("Où sont mes factures ?", "Where are my invoices?", "أين فواتيري؟", "¿Dónde están mis facturas?", "我的发票在哪里？"),
    mots: {
      fr: ["facture*", "payer vit auto", "regler", "virement", "releve"],
      en: ["invoice*", "statement", "bank transfer"],
      ar: ["فاتورة", "فواتير", "تحويل"],
      es: ["factura*", "transferencia"],
      zh: ["发票", "账单"],
    },
    reponse: L(
      "Les commissions du mois sont regroupées dans une facture mensuelle, une par devise. Vous la trouvez dans l'onglet « Documents » de votre espace, avec vos contrats.",
      "The month's commissions are grouped into one monthly invoice per currency. You'll find it in the “Documents” tab of your space, with your contracts.",
      "تُجمع عمولات الشهر في فاتورة شهرية واحدة لكل عملة. تجدها في تبويب «الوثائق» في فضائك مع عقودك.",
      "Las comisiones del mes se agrupan en una factura mensual por moneda. La encontrarás en la pestaña «Documentos» de tu espacio, con tus contratos.",
      "每月佣金按币种汇总为一张月度发票。可在您空间的「文件」标签中与合同一起查看。"),
    liens: [LIENS.documents],
  },
  {
    id: "offre",
    roles: ["partenaire", "visiteur"],
    question: L("C'est quoi l'Offre Partenaire Fondateur ?", "What is the Founding Partner Offer?", "ما هو عرض الشريك؟", "¿Qué es la Oferta Socio Fundador?", "什么是合作伙伴优惠？"),
    mots: {
      fr: ["Offre Partenaire Fondateur", "fondateur", "founding", "12 mois", "offert"],
      en: ["partner offer", "founder", "founding"],
      ar: ["عرض الشريك", "مؤسس"],
      es: ["oferta de socio", "fundador"],
      zh: ["合作伙伴优惠", "创始"],
    },
    reponse: L(
      "L'Offre Partenaire Fondateur est facultative et temporaire : l'Espace Pro offert 12 mois et une commission réduite. Une fois votre vérification terminée, vous adhérez en ligne en 3 étapes et l'offre est active dès votre signature. Elle ne remplace pas la vérification, obligatoire pour tous. Vous pouvez aussi continuer gratuitement.",
      "The Founding Partner Offer is optional and temporary: the Pro space free for 12 months and a reduced commission. Once your verification is complete, you join online in 3 steps and the offer is active as soon as you sign. It does not replace verification, which is mandatory for everyone. You can also continue for free.",
      "عرض الشريك اختياري ومؤقت: فضاء Pro مجاناً لمدة 12 شهراً وعمولة مخفّضة. بعد اكتمال التحقق، تنضم عبر الإنترنت في 3 خطوات ويصبح العرض فعّالاً فور توقيعك. لا يحل محل التحقق الإلزامي للجميع. يمكنك أيضاً المتابعة مجاناً.",
      "La Oferta Socio Fundador es opcional y temporal: el Espacio Pro gratis 12 meses y una comisión reducida. Una vez completada tu verificación, te adhieres en línea en 3 pasos y la oferta se activa en cuanto firmas. No sustituye la verificación, obligatoria para todos. También puedes seguir gratis.",
      "合作伙伴优惠为可选且限时：免费使用专业空间 12 个月并享受较低佣金。完成验证后，您可在线分 3 步加入，签署后立即生效。它不能替代所有人都必须完成的验证。您也可以继续免费使用。"),
    liens: [LIENS.offre],
  },
  {
    id: "abonnement",
    roles: ["partenaire", "visiteur"],
    question: L("Quelles formules existent ?", "Which plans exist?", "ما الصيغ المتاحة؟", "¿Qué planes existen?", "有哪些方案？"),
    mots: {
      fr: ["abonnement", "formule", "pro", "business", "quota", "limite", "nombre d annonces", "combien d annonces", "outils", "gratuit", "payant"],
      en: ["subscription", "plan", "pro", "quota", "limit", "tools", "free"],
      ar: ["اشتراك", "صيغة", "حد", "مجاني"],
      es: ["suscripcion", "plan", "cuota", "limite", "gratis"],
      zh: ["订阅", "方案", "限额", "免费"],
    },
    reponse: L(
      "L'inscription et la publication sont sans frais. La formule gratuite a un nombre d'annonces limité ; l'Espace Pro ouvre plus d'annonces et les outils de votre métier, à un prix fixe dans la devise de votre pays. Le détail est sur la page Tarifs.",
      "Signing up and publishing are free of charge. The free plan has a limited number of listings; the Pro space opens more listings and your trade's tools, at a fixed price in your country's currency. Details are on the Pricing page.",
      "التسجيل والنشر بدون رسوم. للصيغة المجانية عدد محدود من الإعلانات؛ ويفتح فضاء Pro إعلانات أكثر وأدوات نشاطك بسعر ثابت بعملة بلدك. التفاصيل في صفحة الأسعار.",
      "Registrarse y publicar no tiene coste. El plan gratuito tiene un número limitado de anuncios; el Espacio Pro abre más anuncios y las herramientas de tu actividad, a un precio fijo en la moneda de tu país. Detalles en Precios.",
      "注册和发布免费。免费方案的信息数量有限；专业空间可发布更多信息并使用业务工具，价格以您所在国家的货币固定。详情见价格页面。"),
    liens: [LIENS.tarifs, LIENS.pro],
  },
  {
    id: "encaisser",
    roles: ["partenaire"],
    question: L("Comment suis-je payé ?", "How do I get paid?", "كيف أتقاضى أموالي؟", "¿Cómo cobro?", "我如何收款？"),
    mots: {
      fr: ["paye", "payer", "paiement", "encaisser", "argent", "recevoir", "recoi*", "touche*"],
      en: ["paid", "payment", "money", "receive"],
      ar: ["دفع", "أموال", "استلام"],
      es: ["cobrar", "pago", "dinero"],
      zh: ["收款", "付款", "钱"],
    },
    reponse: L(
      "Vos clients vous paient directement, par les moyens que vous acceptez (espèces, carte, virement…). VIT AUTO n'encaisse jamais l'argent à votre place. À la fin du service, vous enregistrez le montant réel de la transaction dans votre espace.",
      "Customers pay you directly, by the methods you accept (cash, card, transfer…). VIT AUTO never collects the money on your behalf. At the end of the service, you record the actual amount in your space.",
      "يدفع لك عملاؤك مباشرة بالوسائل التي تقبلها (نقداً، بطاقة، تحويل…). لا تحصّل VIT AUTO المال نيابة عنك أبداً. في نهاية الخدمة تسجّل المبلغ الفعلي في فضائك.",
      "Los clientes te pagan directamente, con los medios que aceptas (efectivo, tarjeta, transferencia…). VIT AUTO nunca cobra el dinero en tu lugar. Al final del servicio, registras el importe real en tu espacio.",
      "客户通过您接受的方式（现金、银行卡、转账等）直接向您付款。VIT AUTO 从不代您收款。服务结束后，您在空间中登记实际金额。"),
    liens: [LIENS.espace],
  },
  {
    id: "devenir",
    roles: ["visiteur", "client"],
    question: L("Comment devenir partenaire ?", "How do I become a partner?", "كيف أصبح شريكاً؟", "¿Cómo ser socio?", "如何成为合作伙伴？"),
    mots: {
      fr: ["devenir partenaire", "partenaire~", "loueur~", "agence~", "je suis loueur", "je suis une agence", "agence de location", "publier", "vendre ma voiture", "mettre ma voiture"],
      en: ["become a partner", "partner", "rental company", "agency", "sell my car", "list my car"],
      ar: ["كن شريكاً", "شريك", "وكالة"],
      es: ["ser socio", "socio", "agencia", "vender mi coche"],
      zh: ["成为合作伙伴", "合作伙伴", "车行"],
    },
    reponse: L(
      "Créez un compte partenaire gratuit en choisissant votre métier (location, vente, chauffeur, loisirs, pièces, import-export). Vous vérifiez ensuite votre identité, puis vous publiez : une annonce complète est en ligne dès l'envoi, et vos clients vous paient directement.",
      "Create a free partner account by choosing your trade (rental, sales, chauffeur, leisure, parts, import-export). Then verify your identity and publish: a complete listing goes live as soon as it is sent, and customers pay you directly.",
      "أنشئ حساب شريك مجانياً باختيار نشاطك (تأجير، بيع، سائق، ترفيه، قطع غيار، استيراد وتصدير). ثم تحقّق من هويتك وانشر: يُنشر الإعلان المكتمل فور إرساله ويدفع لك العملاء مباشرة.",
      "Crea una cuenta de socio gratuita eligiendo tu actividad (alquiler, venta, chófer, ocio, piezas, importación-exportación). Luego verifica tu identidad y publica: un anuncio completo se publica en cuanto se envía y los clientes te pagan directamente.",
      "选择您的业务（租车、销售、司机、休闲、配件、进出口），免费创建合作伙伴账户。然后验证身份并发布：完整的信息提交后立即上线，客户直接向您付款。"),
    liens: [lien(L("Créer mon compte partenaire", "Create my partner account", "إنشاء حساب الشريك", "Crear mi cuenta de socio", "创建合作伙伴账户"), "/register?role=partenaire"), LIENS.devenir],
  },
  {
    id: "annulation",
    question: L("Puis-je annuler ?", "Can I cancel?", "هل يمكنني الإلغاء؟", "¿Puedo cancelar?", "可以取消吗？"),
    mots: {
      fr: ["annul*", "rembourse*", "changer de date", "modifier", "modifier les dates"],
      en: ["cancel*", "refund*", "change the date", "modify"],
      ar: ["إلغاء", "استرداد", "تعديل"],
      es: ["cancelar", "cancelacion", "reembolso", "modificar"],
      zh: ["取消", "退款", "修改"],
    },
    pages: ["reservation", "tableauClient"],
    reponse: L(
      "Tant que le partenaire n'a pas confirmé, vous pouvez annuler librement depuis votre tableau de bord. Après confirmation, ce sont les conditions d'annulation affichées au moment de la réservation qui s'appliquent (celles du partenaire, ou la règle commune de VIT AUTO). Un éventuel remboursement se fait dans la devise de la transaction.",
      "Until the partner confirms, you can cancel freely from your dashboard. After confirmation, the cancellation terms shown when you booked apply (the partner's own, or VIT AUTO's common rule). Any refund is made in the transaction currency.",
      "ما لم يؤكد الشريك، يمكنك الإلغاء بحرية من لوحة التحكم. بعد التأكيد تُطبّق شروط الإلغاء المعروضة عند الحجز (شروط الشريك أو القاعدة العامة لـ VIT AUTO). يتم أي استرداد بعملة المعاملة.",
      "Mientras el socio no haya confirmado, puedes cancelar libremente desde tu panel. Tras la confirmación, se aplican las condiciones mostradas al reservar (las del socio o la regla común de VIT AUTO). Cualquier reembolso se hace en la moneda de la transacción.",
      "合作伙伴确认前，您可在面板中自由取消。确认后，适用预订时显示的取消条款（合作伙伴自己的条款或 VIT AUTO 通用规则）。如有退款，以交易币种退还。"),
    liens: [LIENS.tableau, LIENS.cgv],
  },
  {
    id: "conditions",
    question: L("Quelles sont les conditions pour louer ?", "What are the rental conditions?", "ما هي شروط الاستئجار؟", "¿Cuáles son las condiciones para alquilar?", "租车需要什么条件？"),
    mots: {
      fr: ["age", "ans minimum", "permis", "kilometrage", "kilometre*", "illimite", "carburant", "essence", "plein", "assurance", "assure", "conditions", "jeune conducteur"],
      en: ["age", "licence", "license", "mileage", "unlimited", "fuel", "insurance", "insured", "conditions", "young driver"],
      ar: ["السن", "رخصة", "كيلومتر", "وقود", "تأمين", "شروط"],
      es: ["edad", "carne", "permiso", "kilometraje", "ilimitado", "combustible", "seguro", "condiciones"],
      zh: ["年龄", "驾照", "驾龄", "里程", "燃油", "保险", "条件"],
    },
    pages: ["annonce", "reservation"],
    reponse: L(
      "Chaque loueur fixe ses conditions et les affiche sur l'annonce, dans « Bon à savoir » : âge minimum et années de permis, kilométrage (illimité ou limité par jour, avec le prix du kilomètre supplémentaire), règle de carburant, assurance incluse ou non et franchise éventuelle. Lisez-les avant de réserver : elles s'appliquent telles quelles.",
      "Each rental company sets its own conditions and shows them on the listing, under “Good to know”: minimum age and years of licence, mileage (unlimited or limited per day, with the extra-km price), fuel rule, insurance included or not and any excess. Read them before booking: they apply as written.",
      "يحدد كل مؤجر شروطه ويعرضها في الإعلان ضمن «معلومات مفيدة»: الحد الأدنى للسن وسنوات الرخصة، الكيلومترات (غير محدودة أو محدودة يومياً مع سعر الكيلومتر الإضافي)، قاعدة الوقود، التأمين مشمول أم لا والتحمل إن وجد. اقرأها قبل الحجز: تُطبّق كما هي.",
      "Cada empresa de alquiler fija sus condiciones y las muestra en el anuncio, en «Bueno saber»: edad mínima y años de carné, kilometraje (ilimitado o limitado por día, con el precio del km extra), regla de combustible, seguro incluido o no y franquicia. Léelas antes de reservar: se aplican tal cual.",
      "每家租车商都会在信息页面的「须知」中列出条件：最低年龄和驾龄、里程（不限或每日限额及超出单价）、燃油规则、是否含保险及免赔额。预订前请仔细阅读，条件按所写执行。"),
    liens: [LIENS.catalogue],
  },
  {
    id: "contrat",
    roles: ["client", "partenaire", "admin"],
    question: L("Où est mon contrat ?", "Where is my contract?", "أين عقدي؟", "¿Dónde está mi contrato?", "我的合同在哪里？"),
    mots: {
      fr: ["contrat*", "etat des lieux", "billet", "recu", "justificatif"],
      en: ["contract*", "inspection report", "ticket", "receipt"],
      ar: ["عقد", "تذكرة", "إيصال"],
      es: ["contrato*", "entrada", "recibo"],
      zh: ["合同", "门票", "收据"],
    },
    reponse: L(
      "Une fois la réservation confirmée, son contrat (ou le billet, pour une activité) est accessible depuis la réservation dans votre tableau de bord ; vous pouvez le consulter et le télécharger à tout moment.",
      "Once the booking is confirmed, its contract (or the ticket, for an activity) is available from the booking in your dashboard; you can view and download it at any time.",
      "بعد تأكيد الحجز يصبح عقده (أو التذكرة للنشاط) متاحاً من الحجز في لوحة التحكم، ويمكنك الاطلاع عليه وتنزيله في أي وقت.",
      "Una vez confirmada la reserva, su contrato (o la entrada, para una actividad) está disponible desde la reserva en tu panel; puedes consultarlo y descargarlo cuando quieras.",
      "预订确认后，可在面板中的该预订里查看合同（活动则为门票），并可随时下载。"),
    liens: [LIENS.tableau],
  },
  {
    id: "caution",
    question: L("Comment fonctionne la caution ?", "How does the deposit work?", "كيف تعمل الوديعة؟", "¿Cómo funciona la fianza?", "押金如何运作？"),
    mots: {
      fr: ["caution", "depot de garantie", "franchise", "empreinte"],
      en: ["deposit", "security deposit", "excess"],
      ar: ["وديعة", "ضمان"],
      es: ["fianza", "deposito", "franquicia"],
      zh: ["押金", "保证金"],
    },
    pages: ["annonce", "reservation"],
    reponse: L(
      "Le montant de la caution est affiché sur l'annonce, avant de réserver, et il ne fait pas partie du prix total. Elle est versée au partenaire selon ses conditions et vous est restituée au retour du véhicule, s'il n'y a pas de dommage.",
      "The deposit amount is shown on the listing before you book, and it is not part of the total price. It is paid to the partner under their terms and returned when the vehicle comes back undamaged.",
      "يُعرض مبلغ الوديعة في الإعلان قبل الحجز ولا يدخل في السعر الإجمالي. تُدفع للشريك وفق شروطه وتُعاد إليك عند إرجاع المركبة دون أضرار.",
      "El importe de la fianza se muestra en el anuncio antes de reservar y no forma parte del precio total. Se paga al socio según sus condiciones y se te devuelve al devolver el vehículo sin daños.",
      "押金金额在预订前显示于信息页面，不计入总价。按合作伙伴条款支付给对方，车辆无损归还后退还给您。"),
  },
  {
    id: "paiement",
    roles: ["visiteur", "client", "admin"],
    question: L("Comment je paie ?", "How do I pay?", "كيف أدفع؟", "¿Cómo pago?", "我如何付款？"),
    mots: {
      fr: ["payer", "paiement", "carte", "especes", "virement", "acompte", "prix", "tarif", "combien~", "coute", "frais"],
      en: ["pay", "payment", "card", "cash", "price", "how much", "fees"],
      ar: ["دفع", "بطاقة", "نقداً", "سعر", "كم"],
      es: ["pagar", "pago", "tarjeta", "efectivo", "precio", "cuanto"],
      zh: ["付款", "支付", "价格", "多少钱"],
    },
    pages: ["annonce", "reservation"],
    reponse: L(
      "Vous payez directement le partenaire, par les moyens qu'il accepte (indiqués sur l'annonce et dans votre réservation). VIT AUTO n'encaisse pas le paiement à sa place et ne vous facture aucun frais de service. Le prix est celui du partenaire, dans la devise de son pays.",
      "You pay the partner directly, by the methods they accept (shown on the listing and in your booking). VIT AUTO does not collect the payment on their behalf and charges you no service fee. The price is the partner's own, in their country's currency.",
      "تدفع للشريك مباشرة بالوسائل التي يقبلها (المذكورة في الإعلان وفي حجزك). لا تحصّل VIT AUTO الدفع نيابة عنه ولا تفرض عليك أي رسوم خدمة. السعر هو سعر الشريك بعملة بلده.",
      "Pagas directamente al socio, con los medios que acepta (indicados en el anuncio y en tu reserva). VIT AUTO no cobra el pago en su lugar ni te cobra comisión de servicio. El precio es el del socio, en la moneda de su país.",
      "您直接向合作伙伴付款，使用其接受的方式（见信息页面和预订）。VIT AUTO 不代收款项，也不向您收取服务费。价格为合作伙伴所定，以其所在国家货币计价。"),
  },
  {
    id: "reserver",
    question: L("Comment réserver ?", "How do I book?", "كيف أحجز؟", "¿Cómo reservo?", "如何预订？"),
    mots: {
      fr: ["reserver", "reservation", "louer", "location~", "book*", "disponib*", "dates~"],
      en: ["book*", "rent", "rental", "availab*", "dates"],
      ar: ["حجز", "استئجار", "تأجير"],
      es: ["reservar", "alquilar", "alquiler", "disponib*"],
      zh: ["预订", "租车", "租"],
    },
    pages: ["annonce", "catalogue", "accueil"],
    reponse: L(
      "Choisissez un véhicule dans le catalogue, indiquez vos dates puis cliquez sur « Réserver ». Il faut être connecté. Le partenaire confirme ou refuse votre demande dans les 2 heures, et vous êtes prévenu ; sans réponse, la demande expire et vous pouvez réserver un autre véhicule. Ses conditions (âge minimum, années de permis, kilométrage, carburant, assurance) sont affichées sur l'annonce.",
      "Choose a vehicle in the catalogue, enter your dates and click “Book”. You need to be signed in. The partner confirms or declines within 2 hours, and you are notified; without a reply, the request expires and you can book another vehicle. Their conditions (minimum age, years of licence, mileage, fuel, insurance) are shown on the listing.",
      "اختر مركبة من الفهرس وحدد التواريخ ثم اضغط «احجز». يجب تسجيل الدخول. يؤكد الشريك طلبك أو يرفضه خلال ساعتين ويتم إعلامك؛ وبدون رد تنتهي صلاحية الطلب ويمكنك حجز مركبة أخرى. شروطه (الحد الأدنى للسن، سنوات الرخصة، الكيلومترات، الوقود، التأمين) معروضة في الإعلان.",
      "Elige un vehículo en el catálogo, indica tus fechas y pulsa «Reservar». Debes iniciar sesión. El socio confirma o rechaza en 2 horas, y se te avisa; sin respuesta, la solicitud caduca y puedes reservar otro vehículo. Sus condiciones (edad mínima, años de carné, kilometraje, combustible, seguro) aparecen en el anuncio.",
      "在目录中选择车辆，填写日期后点击「预订」。需要登录。合作伙伴会在 2 小时内确认或拒绝，并会通知您；如未回复，请求将过期，您可以预订其他车辆。其条件（最低年龄、驾龄、里程、燃油、保险）显示在信息页面上。"),
    liens: [LIENS.catalogue],
  },
  {
    id: "livraison",
    question: L("Le véhicule peut-il être livré ?", "Can the vehicle be delivered?", "هل يمكن توصيل المركبة؟", "¿Pueden entregar el vehículo?", "车辆可以送达吗？"),
    mots: {
      fr: ["livraison", "livrer", "domicile", "aeroport", "recuperer", "retrait", "agence"],
      en: ["deliver*", "home", "airport", "pick up", "pickup"],
      ar: ["توصيل", "المنزل", "المطار", "استلام"],
      es: ["entrega", "domicilio", "aeropuerto", "recoger"],
      zh: ["送车", "送达", "机场", "取车"],
    },
    pages: ["annonce", "reservation"],
    reponse: L(
      "La livraison dépend du partenaire : s'il la propose, l'option apparaît à la réservation avec son prix (forfait en ville, puis prix au kilomètre au-delà). Sinon, vous récupérez le véhicule à l'adresse indiquée sur l'annonce.",
      "Delivery depends on the partner: if they offer it, the option appears when you book, with its price (a flat fee in town, then a per-km price beyond). Otherwise, you collect the vehicle at the address shown on the listing.",
      "يعتمد التوصيل على الشريك: إذا كان يقدمه يظهر الخيار عند الحجز مع سعره (مبلغ ثابت داخل المدينة ثم سعر لكل كيلومتر بعد ذلك). وإلا تستلم المركبة من العنوان المذكور في الإعلان.",
      "La entrega depende del socio: si la ofrece, la opción aparece al reservar con su precio (tarifa fija en la ciudad y luego precio por km). Si no, recoges el vehículo en la dirección del anuncio.",
      "是否送车取决于合作伙伴：如提供，预订时会显示该选项及价格（市内固定费用，超出部分按公里计费）。否则，请到信息页面所示地址取车。"),
  },
  {
    id: "essai",
    question: L("Comment essayer un véhicule à vendre ?", "How do I test-drive a car for sale?", "كيف أجرّب مركبة معروضة للبيع؟", "¿Cómo pruebo un coche en venta?", "如何试驾在售车辆？"),
    mots: {
      fr: ["essai", "essayer", "tester", "acheter", "achat", "vente", "occasion", "neuf"],
      en: ["test drive", "try", "buy", "purchase", "for sale", "used", "new car"],
      ar: ["تجربة", "شراء", "للبيع", "مستعملة"],
      es: ["prueba", "probar", "comprar", "en venta", "usado"],
      zh: ["试驾", "购买", "买车", "二手"],
    },
    pages: ["annonce"],
    reponse: L(
      "Sur l'annonce d'un véhicule à vendre, cliquez sur « Demander un essai » et choisissez un créneau parmi ceux proposés par le vendeur. La demande est gratuite ; le vendeur la confirme et vous recevez le rendez-vous.",
      "On a car-for-sale listing, click “Request a test drive” and pick one of the seller's time slots. The request is free; the seller confirms and you receive the appointment.",
      "في إعلان مركبة للبيع اضغط «طلب تجربة» واختر موعداً من المواعيد التي يقترحها البائع. الطلب مجاني؛ يؤكده البائع وتتلقى الموعد.",
      "En el anuncio de un coche en venta, pulsa «Solicitar una prueba» y elige uno de los horarios del vendedor. La solicitud es gratuita; el vendedor la confirma y recibes la cita.",
      "在在售车辆信息页面点击「申请试驾」，从卖家提供的时段中选择。申请免费；卖家确认后您会收到预约。"),
    liens: [lien(L("Véhicules à vendre", "Cars for sale", "مركبات للبيع", "Coches en venta", "在售车辆"), "/catalogue?mode=Acheter")],
  },
  {
    id: "leasing",
    question: L("Le leasing est-il possible ?", "Is leasing possible?", "هل التأجير التمويلي ممكن؟", "¿Es posible el leasing?", "可以融资租赁吗？"),
    mots: {
      fr: ["leasing", "credit", "financement", "mensualite*", "loa", "lld"],
      en: ["leasing", "lease", "credit", "financing", "monthly"],
      ar: ["تمويل", "إيجار تمويلي", "قرض", "أقساط"],
      es: ["leasing", "credito", "financiacion", "cuota*"],
      zh: ["融资", "租赁", "贷款", "月供"],
    },
    reponse: L(
      "Sur les véhicules qui le proposent, le bouton « Leasing » affiche l'apport, la durée, l'option d'achat et l'organisme. Vous déclarez votre situation, sans envoyer de documents ; c'est le vendeur qui étudie et répond à votre demande.",
      "On vehicles that offer it, the “Leasing” button shows the down payment, term, purchase option and lender. You declare your situation without sending documents; the seller reviews and answers your request.",
      "في المركبات التي تتيحه، يعرض زر «التأجير التمويلي» الدفعة الأولى والمدة وخيار الشراء والجهة الممولة. تصرّح بوضعك دون إرسال وثائق؛ ويدرس البائع طلبك ويرد عليه.",
      "En los vehículos que lo ofrecen, el botón «Leasing» muestra la entrada, la duración, la opción de compra y la entidad. Declaras tu situación sin enviar documentos; el vendedor estudia y responde tu solicitud.",
      "在提供该服务的车辆上，「融资租赁」按钮会显示首付、期限、购买选择权和金融机构。您只需申报个人情况，无需上传文件；由卖家审核并回复。"),
  },
  {
    id: "chauffeur",
    question: L("Comment réserver un chauffeur ?", "How do I book a driver?", "كيف أحجز سائقاً؟", "¿Cómo reservo un chófer?", "如何预订司机？"),
    mots: {
      fr: ["chauffeur*", "conducteur", "driver", "transfert", "mise a disposition"],
      en: ["driver*", "chauffeur*", "transfer"],
      ar: ["سائق", "نقل"],
      es: ["chofer*", "conductor", "traslado"],
      zh: ["司机", "接送"],
    },
    reponse: L(
      "Dans le catalogue, rubrique « Chauffeur », choisissez un chauffeur puis réservez une mise à disposition ou un transfert. Chaque chauffeur publié a fourni son permis, et le partenaire qui le propose a fait vérifier son identité. Si le chauffeur appartient à une société, c'est elle qui confirme votre course. Vous suivez la mission depuis votre tableau de bord.",
      "In the catalogue's “Driver” section, choose a driver and book hourly service or a transfer. Every listed driver has provided their licence, and the partner offering them has had their identity verified. If the driver belongs to a company, the company confirms your trip. You follow the trip from your dashboard.",
      "في قسم «سائق» من الفهرس اختر سائقاً واحجز خدمة بالساعة أو نقلاً. كل سائق منشور قدّم رخصته، والشريك الذي يقترحه تحقق من هويته. إذا كان السائق تابعاً لشركة، فهي التي تؤكد رحلتك. تتابع المهمة من لوحة التحكم.",
      "En la sección «Chófer» del catálogo, elige un chófer y reserva un servicio por horas o un traslado. Cada chófer publicado ha aportado su permiso, y el socio que lo ofrece ha verificado su identidad. Si el chófer pertenece a una empresa, es ella quien confirma tu servicio. Sigues el servicio desde tu panel.",
      "在目录的「司机」栏目中选择司机，预订按时服务或接送。每位上线司机都已提交驾照，提供该司机的合作伙伴已完成身份验证。如司机隶属公司，则由公司确认您的行程。您可在面板中跟踪行程。"),
    liens: [lien(L("Trouver un chauffeur", "Find a driver", "ابحث عن سائق", "Buscar un chófer", "寻找司机"), "/catalogue?mode=Chauffeur")],
  },
  {
    id: "societe",
    roles: ["partenaire", "visiteur"],
    question: L("Je suis une société avec des chauffeurs : comment ça marche ?", "I'm a company with drivers: how does it work?", "أنا شركة لديها سائقون: كيف يعمل ذلك؟", "Soy una empresa con chóferes: ¿cómo funciona?", "我是有司机的公司：如何运作？"),
    mots: {
      fr: ["societe", "entreprise", "sarl", "flotte", "gerant", "mes chauffeurs", "salarie*", "cv", "lien de mission", "changer de chauffeur", "remplacer", "agent de remise", "agence de location", "mon guide", "mes guides", "moniteur", "lien de seance", "mon commercial", "mes commerciaux", "compte rendu d'essai", "mon livreur", "mes livreurs", "preparateur"],
      en: ["company", "fleet", "manager", "my drivers", "employees", "cv", "resume"],
      ar: ["شركة", "أسطول", "مسير", "سائقيني", "سيرة"],
      es: ["empresa", "flota", "gerente", "mis choferes", "empleados", "cv"],
      zh: ["公司", "车队", "经理", "我的司机", "简历"],
    },
    pages: ["publier", "espacePartenaire", "dossier"],
    reponse: L(
      "Le compte appartient à la société et c'est le gérant qui le gère : il fait vérifier son identité une seule fois (pièce + selfie). Chaque chauffeur a ensuite sa fiche, avec son véhicule et son permis de conduire ; son CV n'est demandé que s'il est proposé au mois ou à l'embauche. Les demandes des clients arrivent sur le compte de la société (application, e-mail, WhatsApp) : c'est vous qui confirmez et organisez la course. Avant le départ, vous pouvez confier la mission à un autre de vos chauffeurs (le client est prévenu et peut annuler sans frais), puis lui envoyer un lien de mission par WhatsApp ou SMS : sans compte, il suit les étapes et partage sa position. Un loueur fait de même pour l'agent qui remet le véhicule : avec le lien, il saisit le code de remise du client et fait l'état des lieux photo. Pour une activité de loisirs, le lien de séance sert au guide ou au moniteur : il voit la liste des participants et valide leurs billets à QR code. Chez un vendeur, le commercial qui reçoit l'essai voit le rendez-vous sans les coordonnées du client et envoie son compte rendu. Un vendeur de pièces envoie le lien à son préparateur ou à son livreur : il voit l'adresse de livraison et remet la commande contre le code de remise du client. Un exportateur envoie le lien à son responsable du dossier : il joint les documents d'export, déclare l'expédition et met à jour le transport. Le registre de commerce est facultatif et donne le badge « Entreprise vérifiée ».",
      "The account belongs to the company and is run by its manager, who verifies their identity once (ID + selfie). Each driver then has a profile with their vehicle and driving licence; a CV is only required if the driver is offered monthly or for hire. Customer requests arrive on the company account (app, email, WhatsApp): you confirm and organise the trip. Before departure you can hand the job to another of your drivers (the customer is told and may cancel free of charge), then send them a mission link by WhatsApp or SMS: without an account, they follow the steps and share their location. A rental company does the same for the agent who hands over the vehicle: with the link, they enter the customer's handover code and take the photo inspection. For a leisure activity, the session link is for the guide or instructor: they see the participant list and validate their QR-code tickets. At a dealer, the salesperson who hosts the test drive sees the appointment without the customer's contact details and sends a report afterwards. A parts seller sends the link to their packer or delivery person: they see the delivery address and hand over the order against the customer's handover code. An exporter sends the link to the person in charge of the file: they attach the export documents, declare the shipment and update the transport. The trade register is optional and gives the “Verified company” badge.",
      "الحساب ملك للشركة ويديره المسير، الذي يتحقق من هويته مرة واحدة (وثيقة + صورة ذاتية). لكل سائق بعد ذلك بطاقته مع سيارته ورخصة السياقة؛ ولا تُطلب سيرته الذاتية إلا إذا عُرض شهرياً أو للتوظيف. تصل طلبات العملاء إلى حساب الشركة (التطبيق، البريد، واتساب): أنت من يؤكد الرحلة وينظمها. قبل الانطلاق يمكنك إسناد المهمة إلى سائق آخر من سائقيك (يُبلَّغ العميل ويمكنه الإلغاء مجاناً)، ثم إرسال رابط المهمة له عبر واتساب أو رسالة قصيرة: دون حساب، يتابع المراحل ويشارك موقعه. ويفعل وكيل الكراء الشيء نفسه مع العون الذي يسلّم السيارة: بالرابط يُدخل رمز التسليم الخاص بالعميل ويُجري معاينة الحالة بالصور. وفي أنشطة الترفيه، يُرسل رابط الحصة إلى المرشد أو المدرب: يرى قائمة المشاركين ويصادق على تذاكرهم برمز QR. وعند البائع، يرى المندوب الذي يستقبل التجربة الموعد دون بيانات العميل ويرسل تقريره بعدها. ويرسل بائع قطع الغيار الرابط إلى المكلف بالتحضير أو التوصيل: يرى عنوان التسليم ويسلّم الطلب مقابل رمز التسليم الخاص بالعميل. ويرسل المصدّر الرابط إلى المسؤول عن الملف: يرفق وثائق التصدير ويصرّح بالشحن ويحدّث حالة النقل. السجل التجاري اختياري ويمنح شارة «شركة موثقة».",
      "La cuenta pertenece a la empresa y la gestiona su gerente, que verifica su identidad una sola vez (documento + selfie). Cada chófer tiene luego su ficha, con su vehículo y su permiso de conducir; su CV solo se pide si se ofrece por meses o para contratación. Las solicitudes de los clientes llegan a la cuenta de la empresa (aplicación, correo, WhatsApp): usted confirma y organiza el servicio. Antes de la salida puede confiar el servicio a otro de sus chóferes (el cliente es avisado y puede cancelar sin coste) y enviarle un enlace de misión por WhatsApp o SMS: sin cuenta, sigue las etapas y comparte su ubicación. Una empresa de alquiler hace lo mismo con el agente que entrega el vehículo: con el enlace, introduce el código de entrega del cliente y hace el estado del vehículo con fotos. Para una actividad de ocio, el enlace de sesión es para el guía o monitor: ve la lista de participantes y valida sus entradas con código QR. En un vendedor, el comercial que recibe la prueba ve la cita sin los datos de contacto del cliente y envía su informe después. Un vendedor de recambios envía el enlace a su preparador o repartidor: ve la dirección de entrega y entrega el pedido a cambio del código de entrega del cliente. Un exportador envía el enlace al responsable del expediente: adjunta los documentos de exportación, declara el envío y actualiza el transporte. El registro mercantil es opcional y da la insignia «Empresa verificada».",
      "账户属于公司，由经理管理：经理只需验证一次身份（证件＋自拍）。之后每位司机都有自己的资料，包括车辆和驾照；只有按月提供或可供雇用的司机才需要简历。客户请求发送到公司账户（应用、邮件、WhatsApp）：由您确认并安排行程。出发前，您可以把任务交给公司另一位司机（客户会收到通知并可免费取消），再通过 WhatsApp 或短信发送任务链接：司机无需账户即可按步骤操作并共享位置。租车公司也可以同样把链接发给交车的员工：员工凭链接输入客户的交车码，并拍照记录车况。休闲活动则可把场次链接发给导游或教练：他们可查看参与者名单并验证二维码门票。车商的销售员接待试驾时可查看预约（不含客户联系方式），并在试驾后提交报告。配件卖家可把链接发给备货员或送货员：他们可查看送货地址，并凭客户的交货码交付订单。出口商可把链接发给档案负责人：他可上传出口文件、申报发运并更新运输状态。商业登记为可选项，可获得「已验证企业」徽章。"),
    liens: [lien(L("Ajouter un chauffeur", "Add a driver", "أضف سائقاً", "Añadir un chófer", "添加司机"), "/vendor?type=chauffeur")],
  },
  {
    id: "loisirs",
    question: L("Quelles activités proposez-vous ?", "Which activities do you offer?", "ما الأنشطة المتاحة؟", "¿Qué actividades ofrecéis?", "有哪些活动？"),
    mots: {
      fr: ["activite*", "loisir*", "quad", "jet ski", "jetski", "plongee", "excursion", "buggy", "billet"],
      en: ["activit*", "leisure", "quad", "jet ski", "diving", "excursion", "ticket"],
      ar: ["أنشطة", "ترفيه", "غوص", "رحلة"],
      es: ["actividad*", "ocio", "buceo", "excursion"],
      zh: ["活动", "休闲", "潜水", "游览"],
    },
    reponse: L(
      "Les activités (quad, jet ski, plongée, excursions…) sont dans la rubrique Loisirs du catalogue. Chaque fiche indique la durée, ce qui est inclus, l'âge minimum, le niveau requis, le lieu de rendez-vous et les horaires du partenaire. Après réservation, vous recevez votre billet.",
      "Activities (quad, jet ski, diving, excursions…) are in the catalogue's Leisure section. Each page shows the duration, what's included, minimum age, required level, meeting point and the partner's schedule. After booking, you receive your ticket.",
      "الأنشطة (كواد، جت سكي، غوص، رحلات…) موجودة في قسم الترفيه من الفهرس. تعرض كل صفحة المدة وما هو مشمول والحد الأدنى للسن والمستوى ومكان اللقاء ومواعيد الشريك. بعد الحجز تتلقى تذكرتك.",
      "Las actividades (quad, moto de agua, buceo, excursiones…) están en la sección Ocio del catálogo. Cada ficha indica duración, lo incluido, edad mínima, nivel, punto de encuentro y horarios del socio. Tras reservar, recibes tu entrada.",
      "活动（四驱车、水上摩托、潜水、游览等）位于目录的休闲栏目。每个页面都写明时长、包含项目、最低年龄、所需水平、集合地点和合作伙伴的时间安排。预订后您会收到门票。"),
    liens: [lien(L("Voir les activités", "See activities", "عرض الأنشطة", "Ver actividades", "查看活动"), "/catalogue?mode=Autres")],
  },
  {
    id: "pieces",
    question: L("Comment commander une pièce ?", "How do I order a part?", "كيف أطلب قطعة غيار؟", "¿Cómo pido una pieza?", "如何订购配件？"),
    mots: {
      fr: ["piece*", "detachee*", "accessoire*", "compatib*", "garantie", "retour", "expedition", "frein*", "plaquette*", "filtre*", "batterie", "pneu*", "amortisseur*", "phare*", "embrayage"],
      en: ["part", "parts", "spare*", "accessor*", "compatib*", "warranty", "return", "shipping"],
      ar: ["قطع غيار", "قطعة", "ضمان", "إرجاع", "شحن"],
      es: ["pieza*", "repuesto*", "garantia", "devolucion", "envio"],
      zh: ["配件", "零件", "保修", "退货", "发货"],
    },
    reponse: L(
      "Les pièces sont dans la rubrique Pièces du catalogue. Chaque fiche indique la compatibilité, la garantie, les conditions de retour et l'état si la pièce est d'occasion. Sauf condition contraire du vendeur, l'annulation est gratuite avant l'expédition.",
      "Parts are in the catalogue's Parts section. Each page shows compatibility, warranty, return terms and condition if used. Unless the seller says otherwise, cancellation is free before shipping.",
      "قطع الغيار موجودة في قسم القطع من الفهرس. تعرض كل صفحة التوافق والضمان وشروط الإرجاع والحالة إذا كانت مستعملة. ما لم يحدد البائع خلاف ذلك، الإلغاء مجاني قبل الشحن.",
      "Las piezas están en la sección Piezas del catálogo. Cada ficha indica compatibilidad, garantía, condiciones de devolución y estado si es usada. Salvo que el vendedor diga otra cosa, la cancelación es gratuita antes del envío.",
      "配件位于目录的配件栏目。每个页面都写明适配车型、保修、退货条件及二手配件的成色。除卖家另有规定外，发货前取消免费。"),
    liens: [lien(L("Voir les pièces", "See parts", "عرض القطع", "Ver piezas", "查看配件"), "/catalogue?mode=Pieces")],
  },
  {
    id: "import",
    question: L("Comment importer un véhicule ?", "How do I import a vehicle?", "كيف أستورد مركبة؟", "¿Cómo importo un vehículo?", "如何进口车辆？"),
    mots: {
      fr: ["import*", "export*", "chine", "dubai", "douane", "incoterm", "transit", "conteneur", "fob", "cif"],
      en: ["import*", "export*", "china", "dubai", "customs", "incoterm", "container", "shipping"],
      ar: ["استيراد", "تصدير", "الصين", "دبي", "جمارك", "حاوية"],
      es: ["importa*", "exporta*", "china", "aduana", "contenedor"],
      zh: ["进口", "出口", "中国", "迪拜", "海关", "集装箱"],
    },
    pages: ["importExport"],
    reponse: L(
      "Les annonces d'import (Chine, Dubaï, Europe…) indiquent l'Incoterm et le lieu, le délai et le mode de transport, les documents fournis et le numéro de châssis (VIN). Vous traitez directement avec l'exportateur et suivez chaque étape dans « Mes importations ». Les frais de transport et de douane restent à prévoir selon l'Incoterm.",
      "Import listings (China, Dubai, Europe…) show the Incoterm and place, lead time and transport mode, documents provided and the chassis number (VIN). You deal directly with the exporter and follow each step in “My imports”. Transport and customs costs depend on the Incoterm.",
      "تعرض إعلانات الاستيراد (الصين، دبي، أوروبا…) شرط التسليم والمكان والمدة ووسيلة النقل والوثائق ورقم الهيكل (VIN). تتعامل مباشرة مع المصدّر وتتابع كل مرحلة في «وارداتي». تكاليف النقل والجمارك حسب شرط التسليم.",
      "Los anuncios de importación (China, Dubái, Europa…) indican el Incoterm y el lugar, el plazo y el transporte, los documentos y el número de bastidor (VIN). Tratas directamente con el exportador y sigues cada etapa en «Mis importaciones». Transporte y aduana dependen del Incoterm.",
      "进口信息（中国、迪拜、欧洲等）写明贸易术语及地点、周期和运输方式、所附文件及车架号（VIN）。您直接与出口商对接，并在「我的进口」中跟踪每个环节。运输和清关费用视贸易术语而定。"),
    liens: [LIENS.importExport, lien(L("Mes importations", "My imports", "وارداتي", "Mis importaciones", "我的进口"), "/mes-importations")],
  },
  {
    id: "probleme",
    question: L("J'ai un problème avec une réservation", "I have a problem with a booking", "لدي مشكلة في حجز", "Tengo un problema con una reserva", "我的预订有问题"),
    mots: {
      fr: ["probleme", "litige", "reclamation", "plainte", "arnaque", "dommage", "accident", "panne", "retard", "pas venu"],
      en: ["problem", "issue", "dispute", "complaint", "scam", "damage", "accident", "breakdown", "late"],
      ar: ["مشكلة", "نزاع", "شكوى", "حادث", "عطل", "تأخير"],
      es: ["problema", "disputa", "reclamacion", "queja", "dano", "accidente", "averia"],
      zh: ["问题", "纠纷", "投诉", "事故", "故障", "延误"],
    },
    reponse: L(
      "Ouvrez la réservation dans votre tableau de bord et signalez le problème : le partenaire est prévenu dans l'application, par e-mail et par WhatsApp, et dispose de 72 heures pour répondre. Sans réponse, notre équipe est alertée. Vous pouvez aussi écrire tout de suite à notre équipe.",
      "Open the booking in your dashboard and report the problem: the partner is notified in the app, by e-mail and WhatsApp, and has 72 hours to reply. Without a reply, our team is alerted. You can also write to our team right away.",
      "افتح الحجز في لوحة التحكم وأبلغ عن المشكلة: يُبلَّغ الشريك في التطبيق وعبر البريد وواتساب ولديه 72 ساعة للرد. بدون رد يُنبَّه فريقنا. يمكنك أيضاً الكتابة إلى فريقنا فوراً.",
      "Abre la reserva en tu panel y señala el problema: el socio recibe un aviso en la aplicación, por correo y WhatsApp, y tiene 72 horas para responder. Sin respuesta, se alerta a nuestro equipo. También puedes escribir ya a nuestro equipo.",
      "在面板中打开该预订并报告问题：合作伙伴会通过应用、电子邮件和 WhatsApp 收到通知，并需在 72 小时内回复。无回复时会通知我们的团队。您也可以立即联系我们的团队。"),
    liens: [LIENS.tableau],
    proposerHumain: true,
  },
  {
    id: "compte",
    question: L("Comment créer un compte ?", "How do I create an account?", "كيف أنشئ حساباً؟", "¿Cómo creo una cuenta?", "如何注册账户？"),
    mots: {
      fr: ["compte", "inscription", "inscrire", "creer", "connexion", "mot de passe", "connecter"],
      en: ["account", "sign up", "register", "sign in", "password", "log in"],
      ar: ["حساب", "تسجيل", "كلمة المرور"],
      es: ["cuenta", "registrarse", "contrasena", "iniciar sesion"],
      zh: ["账户", "注册", "密码", "登录"],
    },
    reponse: L(
      "L'inscription est gratuite et réservée aux personnes de 18 ans ou plus : nom, e-mail ou téléphone, mot de passe, puis un code de confirmation. Mot de passe oublié ? Utilisez « Mot de passe oublié » sur la page de connexion.",
      "Signing up is free and for people aged 18 or over: name, e-mail or phone, password, then a confirmation code. Forgot your password? Use “Forgot password” on the sign-in page.",
      "التسجيل مجاني ومخصص لمن بلغوا 18 عاماً أو أكثر: الاسم والبريد أو الهاتف وكلمة المرور ثم رمز التأكيد. نسيت كلمة المرور؟ استخدم «نسيت كلمة المرور» في صفحة الدخول.",
      "El registro es gratuito y para mayores de 18 años: nombre, correo o teléfono, contraseña y luego un código de confirmación. ¿Olvidaste la contraseña? Usa «Olvidé mi contraseña» en la página de acceso.",
      "注册免费，仅限年满 18 岁者：姓名、电子邮件或电话、密码，然后输入确认码。忘记密码？请在登录页使用「忘记密码」。"),
    liens: [LIENS.inscription, lien(L("Mot de passe oublié", "Forgot password", "نسيت كلمة المرور", "Olvidé mi contraseña", "忘记密码"), "/forgot-password")],
  },
  {
    id: "confiance",
    question: L("Les partenaires sont-ils vérifiés ?", "Are partners verified?", "هل الشركاء موثّقون؟", "¿Están verificados los socios?", "合作伙伴经过验证吗？"),
    mots: {
      fr: ["confiance", "fiable", "serieux", "verifie", "securite", "securise", "c est sur", "est ce sur", "arnaque", "badge"],
      en: ["trust", "reliable", "verified", "safe", "security", "badge"],
      ar: ["ثقة", "موثوق", "موثّق", "أمان"],
      es: ["confianza", "fiable", "verificado", "seguro"],
      zh: ["信任", "可靠", "认证", "安全"],
    },
    reponse: L(
      "Chaque partenaire doit faire vérifier son identité avant de publier, et une entreprise fournit aussi ses documents. Le badge « Identité vérifiée » n'apparaît que lorsque cette vérification est faite. Les avis affichés viennent de clients ayant réellement réservé.",
      "Every partner must have their identity verified before publishing, and a company also provides its documents. The “Verified identity” badge only appears once this check is done. The reviews shown come from customers who actually booked.",
      "يجب على كل شريك التحقق من هويته قبل النشر، وتقدم الشركة أيضاً وثائقها. لا تظهر شارة «هوية موثّقة» إلا بعد إتمام التحقق. التقييمات المعروضة من عملاء حجزوا فعلاً.",
      "Cada socio debe verificar su identidad antes de publicar, y una empresa aporta también sus documentos. La insignia «Identidad verificada» solo aparece cuando se ha hecho esta verificación. Las opiniones proceden de clientes que reservaron de verdad.",
      "每位合作伙伴发布前都必须验证身份，企业还需提交证件。只有完成验证后才会显示「身份已验证」徽章。展示的评价均来自真实预订的客户。"),
  },
  {
    id: "donnees",
    question: L("Que faites-vous de mes données ?", "What do you do with my data?", "ماذا تفعلون ببياناتي؟", "¿Qué hacéis con mis datos?", "你们如何处理我的数据？"),
    mots: {
      fr: ["donnees", "confidentialite", "vie privee", "supprimer mon compte", "rgpd", "cndp"],
      en: ["data", "privacy", "delete my account", "gdpr"],
      ar: ["بيانات", "خصوصية", "حذف حسابي"],
      es: ["datos", "privacidad", "borrar mi cuenta"],
      zh: ["数据", "隐私", "删除账户"],
    },
    reponse: L(
      "Vos données servent uniquement au fonctionnement de vos réservations et de votre compte ; elles ne sont pas vendues. Vous pouvez les consulter, les corriger ou supprimer votre compte depuis votre profil. Tout est détaillé dans la politique de confidentialité.",
      "Your data is only used to run your bookings and your account; it is not sold. You can view it, correct it or delete your account from your profile. Everything is detailed in the privacy policy.",
      "تُستخدم بياناتك فقط لتشغيل حجوزاتك وحسابك ولا تُباع. يمكنك الاطلاع عليها أو تصحيحها أو حذف حسابك من ملفك الشخصي. التفاصيل في سياسة الخصوصية.",
      "Tus datos solo sirven para tus reservas y tu cuenta; no se venden. Puedes consultarlos, corregirlos o borrar tu cuenta desde tu perfil. Todo se detalla en la política de privacidad.",
      "您的数据仅用于处理预订和账户，不会被出售。您可在个人资料中查看、更正数据或删除账户。详情见隐私政策。"),
    liens: [LIENS.confidentialite, lien(L("Mon profil", "My profile", "ملفي الشخصي", "Mi perfil", "我的资料"), "/profile")],
  },
];

// ── Suggestions affichées selon la page et le rôle ──────────────────────────
const SUGGESTIONS = {
  partenaire: {
    kyc:              ["verification", "publier", "humain"],
    dossier:          ["verification", "publier", "humain"],
    publier:          ["publier", "verification", "abonnement"],
    offre:            ["offre", "verification", "abonnement"],
    espacePartenaire: ["demandes", "verification", "commissions", "factures"],
    defaut:           ["demandes", "verification", "publier", "commissions"],
  },
  client: {
    annonce:       ["reserver", "conditions", "caution", "livraison"],
    reservation:   ["suivi", "annulation", "contrat", "probleme"],
    tableauClient: ["suivi", "annulation", "probleme", "humain"],
    importExport:  ["import", "paiement", "humain"],
    defaut:        ["suivi", "reserver", "annulation", "paiement"],
  },
  visiteur: {
    annonce:      ["reserver", "conditions", "caution", "paiement"],
    importExport: ["import", "compte", "devenir"],
    partenaires:  ["devenir", "offre", "abonnement"],
    defaut:       ["reserver", "paiement", "devenir", "compte"],
  },
};

export function suggestionsPour(ctx = {}) {
  const role = ctx.role === "admin" ? "client" : (ctx.role || "visiteur");
  const table = SUGGESTIONS[role] || SUGGESTIONS.visiteur;
  const ids = table[ctx.page] || table.defaut;
  return ids.map((id) => INTENTIONS.find((it) => it.id === id)).filter(Boolean);
}

// ── Page courante → nom de contexte ─────────────────────────────────────────
export function pageDepuisChemin(chemin = "/") {
  const p = String(chemin).split("?")[0];
  if (p.startsWith("/vehicle/") || p.startsWith("/part/") || p.startsWith("/partner/") || p.startsWith("/p/")) return "annonce";
  if (/^\/(booking|driver-booking|activity-booking|contract)\//.test(p) || p.startsWith("/booking/success")) return "reservation";
  if (p === "/dashboard") return "tableauClient";
  if (p === "/kyc") return "kyc";
  if (p === "/vendor/dossier" || p === "/partner-certification") return "dossier";
  if (p === "/vendor/publish" || p === "/vendor" || p.startsWith("/vendor/submit")) return "publier";
  if (p.startsWith("/vendor") || p.startsWith("/importer-dashboard") || p.startsWith("/partner-pms")) return "espacePartenaire";
  if (p.startsWith("/partner-onboarding") || p.startsWith("/founding-partner")) return "offre";
  if (p.startsWith("/import-export") || p.startsWith("/mes-importations") || p.startsWith("/import-voiture")) return "importExport";
  if (p === "/partenaires" || p === "/plans") return "partenaires";
  if (p === "/catalogue" || p.startsWith("/location-voiture") || p.startsWith("/achat-voiture") || p.startsWith("/activites") || p.startsWith("/pieces-detachees")) return "catalogue";
  if (p === "/") return "accueil";
  return "autre";
}
