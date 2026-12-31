// Audit des fenêtres et étapes (31/12/2026) : textes restés en français dans
// les composants communs — messagerie, bandeaux, quota, verrou d'outil,
// vitrine, carte véhicule, sélection d'adresse sur la carte.
const fenetresCommunes = {
  // Messagerie (components/Chat)
  "fen.chat.assistant": { fr: "Assistant VIT AUTO", en: "VIT AUTO Assistant", ar: "مساعد VIT AUTO", es: "Asistente VIT AUTO", zh: "VIT AUTO 助手" },
  "fen.chat.assistantDesc": { fr: "Réponses instantanées 24h/24", en: "Instant answers 24/7", ar: "إجابات فورية على مدار الساعة", es: "Respuestas instantáneas 24 h/24", zh: "全天候即时解答" },
  "fen.chat.service": { fr: "Service Client", en: "Customer Service", ar: "خدمة العملاء", es: "Atención al cliente", zh: "客户服务" },
  "fen.chat.serviceDesc": { fr: "Notre équipe vous répond", en: "Our team will reply", ar: "فريقنا يرد عليك", es: "Nuestro equipo le responde", zh: "我们的团队为您解答" },
  "fen.chat.serviceVit": { fr: "Service Client VIT AUTO", en: "VIT AUTO Customer Service", ar: "خدمة عملاء VIT AUTO", es: "Atención al cliente VIT AUTO", zh: "VIT AUTO 客户服务" },
  "fen.chat.supportPart": { fr: "Support Partenaires", en: "Partner Support", ar: "دعم الشركاء", es: "Soporte a socios", zh: "合作伙伴支持" },
  "fen.chat.supportPartDesc": { fr: "Aide pour votre espace partenaire", en: "Help with your partner space", ar: "مساعدة في مساحة الشريك الخاصة بك", es: "Ayuda con su espacio de socio", zh: "合作伙伴空间使用帮助" },
  "fen.chat.partenaire": { fr: "Partenaire", en: "Partner", ar: "شريك", es: "Socio", zh: "合作伙伴" },
  "fen.chat.assistance": { fr: "Assistance", en: "Help", ar: "المساعدة", es: "Asistencia", zh: "帮助" },
  "fen.chat.actives": { fr: "Conversations actives", en: "Active conversations", ar: "المحادثات النشطة", es: "Conversaciones activas", zh: "进行中的对话" },
  "fen.chat.conversation": { fr: "Conversation", en: "Conversation", ar: "محادثة", es: "Conversación", zh: "对话" },
  "fen.chat.virtuel": { fr: "Assistant virtuel · 24h/24", en: "Virtual assistant · 24/7", ar: "مساعد افتراضي · على مدار الساعة", es: "Asistente virtual · 24 h/24", zh: "虚拟助手 · 全天候" },
  "fen.chat.bonjour": { fr: "Bonjour {name}", en: "Hello {name}", ar: "مرحبًا {name}", es: "Hola {name}", zh: "您好 {name}" },
  "fen.chat.demarrer": { fr: "Démarrez la conversation", en: "Start the conversation", ar: "ابدأ المحادثة", es: "Inicie la conversación", zh: "开始对话" },
  "fen.chat.bloque": { fr: "Vous avez bloqué cet utilisateur : plus aucun message n'est échangé.", en: "You have blocked this user: no more messages are exchanged.", ar: "لقد حظرت هذا المستخدم: لم تعد تُتبادل أي رسائل.", es: "Ha bloqueado a este usuario: ya no se intercambian mensajes.", zh: "您已屏蔽该用户：双方不再互发消息。" },
  "fen.chat.debloquer": { fr: "Débloquer", en: "Unblock", ar: "إلغاء الحظر", es: "Desbloquear", zh: "解除屏蔽" },
  "fen.chat.debloquerUser": { fr: "Débloquer cet utilisateur", en: "Unblock this user", ar: "إلغاء حظر هذا المستخدم", es: "Desbloquear a este usuario", zh: "解除屏蔽该用户" },
  "fen.chat.bloquerUser": { fr: "Bloquer cet utilisateur", en: "Block this user", ar: "حظر هذا المستخدم", es: "Bloquear a este usuario", zh: "屏蔽该用户" },
  "fen.chat.confirmBloquer": { fr: "Bloquer {name} ? Vous ne recevrez plus ses messages et il ne recevra plus les vôtres.", en: "Block {name}? You will no longer receive their messages and they will no longer receive yours.", ar: "حظر {name}؟ لن تتلقى رسائله بعد الآن ولن يتلقى رسائلك.", es: "¿Bloquear a {name}? Ya no recibirá sus mensajes y esta persona ya no recibirá los suyos.", zh: "屏蔽 {name}？您将不再收到对方的消息，对方也不再收到您的消息。" },
  "fen.chat.votreMessage": { fr: "Votre message...", en: "Your message...", ar: "رسالتك...", es: "Su mensaje...", zh: "您的消息..." },
  "fen.chat.votreMessageAria": { fr: "Votre message", en: "Your message", ar: "رسالتك", es: "Su mensaje", zh: "您的消息" },
  "fen.chat.nonEnvoye": { fr: "Message non envoyé. Réessayez.", en: "Message not sent. Try again.", ar: "لم تُرسل الرسالة. أعد المحاولة.", es: "Mensaje no enviado. Vuelva a intentarlo.", zh: "消息未发送，请重试。" },
  "fen.chat.ouvrirKo": { fr: "Impossible d'ouvrir cette conversation. Réessayez.", en: "This conversation could not be opened. Try again.", ar: "تعذّر فتح هذه المحادثة. أعد المحاولة.", es: "No se ha podido abrir esta conversación. Vuelva a intentarlo.", zh: "无法打开此对话，请重试。" },

  // Bandeaux de connexion et de mise à jour
  "fen.horsLigne": { fr: "Pas de connexion internet — certaines fonctionnalités sont indisponibles.", en: "No internet connection — some features are unavailable.", ar: "لا يوجد اتصال بالإنترنت — بعض الميزات غير متاحة.", es: "Sin conexión a internet: algunas funciones no están disponibles.", zh: "无网络连接——部分功能不可用。" },
  "fen.maj": { fr: "Une nouvelle version de VIT AUTO est disponible.", en: "A new version of VIT AUTO is available.", ar: "يتوفر إصدار جديد من VIT AUTO.", es: "Hay una nueva versión de VIT AUTO disponible.", zh: "VIT AUTO 有新版本可用。" },
  "fen.recharger": { fr: "Recharger", en: "Reload", ar: "إعادة التحميل", es: "Recargar", zh: "重新加载" },

  // Compte vérifié, bandeau de validation
  "fen.cv.titre": { fr: "Votre compte partenaire est vérifié", en: "Your partner account is verified", ar: "حساب الشريك الخاص بك موثّق", es: "Su cuenta de socio está verificada", zh: "您的合作伙伴账户已验证" },
  "fen.cv.texte": { fr: "Vos documents sont complets : aucune démarche n'est requise et vous ne recevrez plus de demande de vérification.", en: "Your documents are complete: no action is required and you will not receive any further verification requests.", ar: "مستنداتك مكتملة: لا يلزم أي إجراء ولن تتلقى طلبات تحقق أخرى.", es: "Sus documentos están completos: no tiene que hacer nada y no recibirá más solicitudes de verificación.", zh: "您的材料已齐全：无需任何操作，也不会再收到验证请求。" },
  "fen.cv.espace": { fr: "Mon espace →", en: "My space →", ar: "مساحتي ←", es: "Mi espacio →", zh: "我的空间 →" },
  "fen.bv.suspenduBadge": { fr: "Dossier suspendu", en: "File suspended", ar: "الملف معلّق", es: "Expediente suspendido", zh: "档案已暂停" },
  "fen.bv.suspendu": { fr: "Votre dossier partenaire est suspendu. Contactez l'assistance VIT AUTO.", en: "Your partner file is suspended. Contact VIT AUTO support.", ar: "ملف الشريك الخاص بك معلّق. تواصل مع دعم VIT AUTO.", es: "Su expediente de socio está suspendido. Contacte con la asistencia de VIT AUTO.", zh: "您的合作伙伴档案已暂停。请联系 VIT AUTO 客服。" },
  "fen.bv.contacter": { fr: "Contacter l'assistance →", en: "Contact support →", ar: "تواصل مع الدعم ←", es: "Contactar con la asistencia →", zh: "联系客服 →" },
  "fen.bv.actif": { fr: "Compte actif", en: "Account active", ar: "الحساب نشط", es: "Cuenta activa", zh: "账户有效" },
  "fen.bv.demande": { fr: "VIT AUTO demande désormais à tous ses partenaires :", en: "VIT AUTO now asks all its partners for:", ar: "تطلب VIT AUTO الآن من جميع شركائها:", es: "VIT AUTO solicita ahora a todos sus socios:", zh: "VIT AUTO 现要求所有合作伙伴提供：" },
  "fen.bv.restent": { fr: "Vos offres restent en ligne.", en: "Your offers remain online.", ar: "تبقى عروضك منشورة.", es: "Sus ofertas siguen en línea.", zh: "您的报价仍在线。" },
  "fen.bv.completer": { fr: "Compléter mon dossier →", en: "Complete my file →", ar: "إكمال ملفي ←", es: "Completar mi expediente →", zh: "完善我的档案 →" },
  "fen.bv.ouverte": { fr: "Publication ouverte", en: "Publishing open", ar: "النشر مفتوح", es: "Publicación abierta", zh: "已开放发布" },
  "fen.bv.aValider": { fr: "Compte à valider", en: "Account pending approval", ar: "الحساب قيد الاعتماد", es: "Cuenta pendiente de validación", zh: "账户待审核" },
  "fen.bv.resteOuverte": { fr: "Vos annonces sont en ligne. Pour finaliser votre compte, il reste : ", en: "Your listings are online. To finalise your account, still needed: ", ar: "إعلاناتك منشورة. لإتمام حسابك، يتبقى: ", es: "Sus anuncios están en línea. Para finalizar su cuenta, falta: ", zh: "您的信息已上线。完成账户还需要：" },
  "fen.bv.resteValider": { fr: "Pour valider votre compte, il reste à fournir : ", en: "To approve your account, still to provide: ", ar: "لاعتماد حسابك، يتبقى تقديم: ", es: "Para validar su cuenta, falta aportar: ", zh: "审核您的账户还需提供：" },

  // Quota d'annonces atteint
  "fen.q.titre": { fr: "Quota atteint — {secteur} : {actives} annonces actives pour {quota} autorisées", en: "Quota reached — {secteur}: {actives} active listings out of {quota} allowed", ar: "تم بلوغ الحد — {secteur}: {actives} إعلانات نشطة من أصل {quota} مسموح بها", es: "Cupo alcanzado — {secteur}: {actives} anuncios activos de {quota} permitidos", zh: "已达配额 — {secteur}：{actives} 条有效信息（允许 {quota} 条）" },
  "fen.q.ceSecteur": { fr: "ce secteur", en: "this sector", ar: "هذا القطاع", es: "este sector", zh: "该业务" },
  "fen.q.texte": { fr: "Vos annonces en ligne restent publiées. Pour en ajouter une nouvelle, archivez-en une depuis « Mes annonces », ou passez à l'Espace Pro.", en: "Your online listings stay published. To add a new one, archive one from “My listings”, or upgrade to the Pro Space.", ar: "تبقى إعلاناتك المنشورة كما هي. لإضافة إعلان جديد، أرشف واحدًا من «إعلاناتي»، أو انتقل إلى المساحة الاحترافية.", es: "Sus anuncios en línea siguen publicados. Para añadir uno nuevo, archive uno desde «Mis anuncios» o pase al Espacio Pro.", zh: "已上线的信息保持发布。如需新增，请在“我的信息”中归档一条，或升级到专业空间。" },
  "fen.q.mesAnnonces": { fr: "Mes annonces", en: "My listings", ar: "إعلاناتي", es: "Mis anuncios", zh: "我的信息" },
  "fen.q.voirPro": { fr: "Voir l'Espace Pro", en: "See the Pro Space", ar: "اطّلع على المساحة الاحترافية", es: "Ver el Espacio Pro", zh: "查看专业空间" },

  // Verrou d'outil
  "fen.verrou.inclus": { fr: "— inclus dans {plan}.", en: "— included in {plan}.", ar: "— مشمول في {plan}.", es: "— incluido en {plan}.", zh: "— 包含于{plan}。" },
  "fen.verrou.premium": { fr: "la formule Premium", en: "the Premium plan", ar: "خطة Premium", es: "la fórmula Premium", zh: "Premium 方案" },
  "fen.verrou.pro": { fr: "l'Espace Pro", en: "the Pro Space", ar: "المساحة الاحترافية", es: "el Espacio Pro", zh: "专业空间" },
  "fen.voirPlans": { fr: "Voir les plans", en: "See the plans", ar: "اطّلع على الخطط", es: "Ver los planes", zh: "查看方案" },

  // Vitrine, catalogue, carte véhicule
  "fen.spot.inter": { fr: "Sélection internationale", en: "International selection", ar: "تشكيلة دولية", es: "Selección internacional", zh: "国际精选" },
  "fen.toutVoir": { fr: "Tout voir", en: "See all", ar: "عرض الكل", es: "Ver todo", zh: "查看全部" },
  "fen.cat.repli": { fr: "Aucune annonce disponible en {pays} pour le moment — voici les annonces disponibles à l'international.", en: "No listings available in {pays} for now — here are the listings available internationally.", ar: "لا توجد إعلانات متاحة في {pays} حاليًا — إليك الإعلانات المتاحة دوليًا.", es: "No hay anuncios disponibles en {pays} por ahora: estos son los anuncios disponibles a nivel internacional.", zh: "{pays}暂无可用信息——以下是国际范围内的信息。" },
  "fen.vc.desJ": { fr: " dès {n} j", en: " from {n} d", ar: " ابتداءً من {n} أيام", es: " desde {n} d", zh: "，{n} 天起" },
  "fen.vc.desJours": { fr: " dès {n} jours", en: " from {n} days", ar: " ابتداءً من {n} أيام", es: " desde {n} días", zh: "，{n} 天起" },

  // Sélection d'adresse sur la carte
  "fen.carte.aide": { fr: "Déplacez le repère ou touchez la carte pour ajuster précisément l'emplacement.", en: "Move the marker or tap the map to adjust the location precisely.", ar: "حرّك العلامة أو المس الخريطة لضبط الموقع بدقة.", es: "Mueva el marcador o toque el mapa para ajustar la ubicación con precisión.", zh: "拖动标记或点按地图以精确调整位置。" },
  "fen.carte.recherche": { fr: "Recherche en cours…", en: "Searching…", ar: "جارٍ البحث…", es: "Buscando…", zh: "正在搜索…" },
  "fen.carte.detectee": { fr: "Adresse détectée", en: "Detected address", ar: "العنوان المكتشف", es: "Dirección detectada", zh: "已识别的地址" },
};

export default fenetresCommunes;
