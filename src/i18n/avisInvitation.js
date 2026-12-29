// Avis sur invitation d'un loueur (AvisInvitation, /avis/:jeton) — 29/12/2026.
const avisInvitation = {
  "avi.inexistant": { fr: "Ce lien d'avis n'existe pas.", en: "This review link does not exist.", ar: "رابط التقييم هذا غير موجود.", es: "Este enlace de opinión no existe.", zh: "此评价链接不存在。" },
  "avi.choisirNote": { fr: "Choisissez une note de 1 à 5 étoiles.", en: "Choose a rating from 1 to 5 stars.", ar: "اختر تقييمًا من 1 إلى 5 نجوم.", es: "Elija una nota de 1 a 5 estrellas.", zh: "请选择 1 到 5 星评分。" },
  "avi.impossible": { fr: "Impossible d'enregistrer votre avis.", en: "Your review could not be saved.", ar: "تعذّر حفظ تقييمك.", es: "No se pudo guardar su opinión.", zh: "无法保存您的评价。" },
  "avi.indisponible": { fr: "Lien indisponible", en: "Link unavailable", ar: "الرابط غير متاح", es: "Enlace no disponible", zh: "链接不可用" },
  "avi.accueil": { fr: "Aller à l'accueil", en: "Go to the home page", ar: "الذهاب إلى الصفحة الرئيسية", es: "Ir a la página de inicio", zh: "前往首页" },
  "avi.merci": { fr: "Merci pour votre avis", en: "Thank you for your review", ar: "شكرًا على تقييمك", es: "Gracias por su opinión", zh: "感谢您的评价" },
  "avi.publie": { fr: "Il est publié sur la page de {nom} et aide d'autres clients à choisir en confiance.", en: "It is published on {nom}'s page and helps other customers choose with confidence.", ar: "نُشر على صفحة {nom} ويساعد عملاء آخرين على الاختيار بثقة.", es: "Se publica en la página de {nom} y ayuda a otros clientes a elegir con confianza.", zh: "评价已发布在 {nom} 的页面上，帮助其他客户放心选择。" },
  "avi.voirLoueur": { fr: "Voir la page du loueur", en: "See the rental company's page", ar: "عرض صفحة وكالة الكراء", es: "Ver la página de la agencia", zh: "查看租车公司页面" },
  "avi.deja": { fr: "Avis déjà déposé", en: "Review already submitted", ar: "تم إرسال التقييم مسبقًا", es: "Opinión ya enviada", zh: "评价已提交" },
  "avi.expire": { fr: "Lien expiré", en: "Link expired", ar: "انتهت صلاحية الرابط", es: "Enlace caducado", zh: "链接已过期" },
  "avi.dejaServi": { fr: "Ce lien a déjà servi. Merci !", en: "This link has already been used. Thank you!", ar: "استُخدم هذا الرابط مسبقًا. شكرًا!", es: "Este enlace ya se ha usado. ¡Gracias!", zh: "此链接已使用过。谢谢！" },
  "avi.expireAide": { fr: "Ce lien a expiré. Demandez-en un nouveau à {nom}.", en: "This link has expired. Ask {nom} for a new one.", ar: "انتهت صلاحية هذا الرابط. اطلب رابطًا جديدًا من {nom}.", es: "Este enlace ha caducado. Pida uno nuevo a {nom}.", zh: "此链接已过期，请向 {nom} 索取新链接。" },
  "avi.titre": { fr: "Votre avis sur {nom}", en: "Your review of {nom}", ar: "تقييمك لـ {nom}", es: "Su opinión sobre {nom}", zh: "您对 {nom} 的评价" },
  "avi.invite": { fr: "{nom} vous invite à partager votre expérience de location.", en: "{nom} invites you to share your rental experience.", ar: "يدعوك {nom} إلى مشاركة تجربة الكراء.", es: "{nom} le invita a compartir su experiencia de alquiler.", zh: "{nom} 邀请您分享租车体验。" },
  "avi.mention": { fr: "Votre avis sera publié avec la mention « Client du loueur, location hors VIT AUTO ».", en: "Your review will be published with the note “Customer of the rental company, rental outside VIT AUTO”.", ar: "سيُنشر تقييمك مع عبارة «عميل لدى وكالة الكراء، كراء خارج VIT AUTO».", es: "Su opinión se publicará con la mención «Cliente de la agencia, alquiler fuera de VIT AUTO».", zh: "您的评价将附注“租车公司客户，未通过 VIT AUTO 租车”后发布。" },
  "avi.seConnecter": { fr: "Se connecter pour noter", en: "Log in to leave a rating", ar: "سجّل الدخول للتقييم", es: "Inicie sesión para valorar", zh: "登录后评分" },
  "avi.creerCompte": { fr: "Créer un compte gratuit", en: "Create a free account", ar: "إنشاء حساب مجاني", es: "Crear una cuenta gratuita", zh: "创建免费账户" },
  "avi.note": { fr: "Votre note", en: "Your rating", ar: "تقييمك", es: "Su nota", zh: "您的评分" },
  "avi.etoile1": { fr: "{n} étoile sur 5", en: "{n} star out of 5", ar: "{n} نجمة من 5", es: "{n} estrella de 5", zh: "5 星中的 {n} 星" },
  "avi.etoilesN": { fr: "{n} étoiles sur 5", en: "{n} stars out of 5", ar: "{n} نجوم من 5", es: "{n} estrellas de 5", zh: "5 星中的 {n} 星" },
  "avi.commentaire": { fr: "Votre commentaire (facultatif)", en: "Your comment (optional)", ar: "تعليقك (اختياري)", es: "Su comentario (opcional)", zh: "您的评论（选填）" },
  "avi.placeholder": { fr: "Véhicule, accueil, ponctualité, prix…", en: "Vehicle, welcome, punctuality, price…", ar: "المركبة، الاستقبال، الالتزام بالمواعيد، السعر…", es: "Vehículo, atención, puntualidad, precio…", zh: "车辆、接待、准时、价格……" },
  "avi.publier": { fr: "Publier mon avis", en: "Publish my review", ar: "نشر تقييمي", es: "Publicar mi opinión", zh: "发布我的评价" },
};

export default avisInvitation;
