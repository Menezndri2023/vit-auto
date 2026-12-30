// Pages ouvertes depuis un lien (30/12/2026) : retour de paiement, inscription
// d'un prestataire de la zone Transit sur invitation, validation d'un billet
// de séance de loisirs. Messages du serveur inchangés (lot à part).
const pagesLien = {
  // Retour de paiement
  "pln.paiementVerif": { fr: "Vérification du paiement…", en: "Checking the payment…", ar: "جارٍ التحقق من الدفع…", es: "Verificando el pago…", zh: "正在核实付款……" },
  "pln.paiementOk": { fr: "Paiement confirmé", en: "Payment confirmed", ar: "تم تأكيد الدفع", es: "Pago confirmado", zh: "付款已确认" },
  "pln.montantRegle": { fr: "Montant réglé :", en: "Amount paid:", ar: "المبلغ المدفوع:", es: "Importe pagado:", zh: "已付金额：" },
  "pln.sandbox": { fr: "Mode sandbox — aucun montant réel n'a été débité.", en: "Sandbox mode — no real amount has been charged.", ar: "وضع التجربة — لم يُخصم أي مبلغ حقيقي.", es: "Modo de prueba: no se ha cobrado ningún importe real.", zh: "沙盒模式——未扣除任何真实金额。" },
  "pln.tableauBord": { fr: "Mon tableau de bord", en: "My dashboard", ar: "لوحة التحكم الخاصة بي", es: "Mi panel", zh: "我的控制面板" },
  "pln.catalogue": { fr: "Explorer le catalogue", en: "Browse the catalogue", ar: "تصفّح الكتالوج", es: "Explorar el catálogo", zh: "浏览目录" },
  "pln.paiementKo": { fr: "Paiement non abouti", en: "Payment not completed", ar: "لم يكتمل الدفع", es: "Pago no completado", zh: "付款未完成" },
  "pln.paiementKoTexte": { fr: "Le paiement a été annulé ou a échoué. Votre réservation reste enregistrée — vous pouvez réessayer depuis votre tableau de bord.", en: "The payment was cancelled or failed. Your booking is still saved — you can try again from your dashboard.", ar: "أُلغي الدفع أو فشل. يبقى حجزك مسجّلًا — يمكنك إعادة المحاولة من لوحة التحكم.", es: "El pago se canceló o falló. Su reserva sigue registrada: puede volver a intentarlo desde su panel.", zh: "付款已取消或失败。您的预订仍然保留——您可以在控制面板中重试。" },
  "pln.paiementAttente": { fr: "Paiement en cours de traitement", en: "Payment being processed", ar: "الدفع قيد المعالجة", es: "Pago en proceso", zh: "付款处理中" },
  "pln.paiementAttenteTexte": { fr: "La confirmation prend un peu plus de temps que prévu — vous recevrez une notification dès qu'elle sera traitée.", en: "Confirmation is taking a little longer than expected — you will be notified as soon as it is processed.", ar: "يستغرق التأكيد وقتًا أطول قليلًا من المتوقع — ستتلقى إشعارًا فور معالجته.", es: "La confirmación tarda un poco más de lo previsto: recibirá una notificación en cuanto se procese.", zh: "确认所需时间比预期稍长——处理完成后您会收到通知。" },

  // Inscription Transit sur invitation
  "pln.transitTitre": { fr: "Zone Transit VIT AUTO", en: "VIT AUTO Transit Zone", ar: "منطقة العبور VIT AUTO", es: "Zona Tránsito VIT AUTO", zh: "VIT AUTO 转运专区" },
  "pln.transitSousTitre": { fr: "Espace des transitaires, commissionnaires en douane et inspecteurs partenaires de VIT AUTO.", en: "Area for VIT AUTO's partner freight forwarders, customs brokers and inspectors.", ar: "فضاء وكلاء العبور والمخلّصين الجمركيين والمفتشين الشركاء لـ VIT AUTO.", es: "Espacio de los transitarios, agentes de aduanas e inspectores asociados de VIT AUTO.", zh: "VIT AUTO 合作货运代理、报关行和检验员专区。" },
  "pln.transitVerif": { fr: "Vérification de votre invitation…", en: "Checking your invitation…", ar: "جارٍ التحقق من دعوتك…", es: "Verificando su invitación…", zh: "正在核实您的邀请……" },
  "pln.transitInvalide": { fr: "Cette inscription se fait uniquement sur invitation de VIT AUTO. Le lien est invalide, expiré (7 jours) ou déjà utilisé : demandez-en un nouveau à votre contact VIT AUTO.", en: "Registration is by VIT AUTO invitation only. The link is invalid, expired (7 days) or already used: ask your VIT AUTO contact for a new one.", ar: "يتم هذا التسجيل بدعوة من VIT AUTO فقط. الرابط غير صالح أو منتهي الصلاحية (7 أيام) أو مستخدم مسبقًا: اطلب رابطًا جديدًا من جهة اتصالك في VIT AUTO.", es: "Este registro solo es posible por invitación de VIT AUTO. El enlace no es válido, ha caducado (7 días) o ya se ha usado: pida uno nuevo a su contacto de VIT AUTO.", zh: "仅限 VIT AUTO 邀请注册。该链接无效、已过期（7 天）或已被使用：请向您的 VIT AUTO 联系人索取新链接。" },
  "pln.dejaCompte": { fr: "Vous avez déjà un compte ? Connectez-vous", en: "Already have an account? Log in", ar: "لديك حساب بالفعل؟ سجّل الدخول", es: "¿Ya tiene una cuenta? Inicie sesión", zh: "已有账户？请登录" },
  "pln.compteCree": { fr: "Compte créé. Redirection vers la connexion…", en: "Account created. Redirecting to log in…", ar: "تم إنشاء الحساب. جارٍ التوجيه إلى تسجيل الدخول…", es: "Cuenta creada. Redirigiendo al inicio de sesión…", zh: "账户已创建。正在跳转到登录页面……" },
  "pln.invitationPour": { fr: "Invitation pour {societe} — identifiant : {email}", en: "Invitation for {societe} — login: {email}", ar: "دعوة لـ {societe} — المعرّف: {email}", es: "Invitación para {societe} — usuario: {email}", zh: "邀请对象：{societe} —— 登录名：{email}" },
  "pln.prenom": { fr: "Prénom", en: "First name", ar: "الاسم الشخصي", es: "Nombre", zh: "名" },
  "pln.nom": { fr: "Nom", en: "Last name", ar: "الاسم العائلي", es: "Apellidos", zh: "姓" },
  "pln.telephone": { fr: "Téléphone", en: "Phone", ar: "الهاتف", es: "Teléfono", zh: "电话" },
  "pln.motDePasse": { fr: "Mot de passe", en: "Password", ar: "كلمة المرور", es: "Contraseña", zh: "密码" },
  "pln.creation": { fr: "Création…", en: "Creating…", ar: "جارٍ الإنشاء…", es: "Creando…", zh: "正在创建……" },
  "pln.creerAcces": { fr: "Créer mon accès", en: "Create my access", ar: "إنشاء حسابي", es: "Crear mi acceso", zh: "创建我的账户" },
  "pln.inscriptionImpossible": { fr: "Inscription impossible.", en: "Registration failed.", ar: "تعذّر التسجيل.", es: "No se pudo completar el registro.", zh: "注册失败。" },

  // Billet de séance
  "pln.billetMetaTitre": { fr: "Validation d'un billet", en: "Ticket validation", ar: "التحقق من تذكرة", es: "Validación de una entrada", zh: "验票" },
  "pln.billetMetaDesc": { fr: "Présentez le billet d'une séance de loisirs à l'arrivée du client.", en: "Check a leisure session ticket when the customer arrives.", ar: "قدّم تذكرة حصة الترفيه عند وصول العميل.", es: "Presente la entrada de una sesión de ocio a la llegada del cliente.", zh: "客户到达时出示休闲活动门票。" },
  "pln.billetRefuseMsg": { fr: "Billet refusé.", en: "Ticket rejected.", ar: "تم رفض التذكرة.", es: "Entrada rechazada.", zh: "门票被拒。" },
  "pln.billetReseau": { fr: "Réseau indisponible — réessayez une fois la connexion revenue.", en: "Network unavailable — try again once the connection is back.", ar: "الشبكة غير متاحة — أعد المحاولة عند عودة الاتصال.", es: "Red no disponible: vuelva a intentarlo cuando se restablezca la conexión.", zh: "网络不可用——请在网络恢复后重试。" },
  "pln.billetTitre": { fr: "Billet de séance", en: "Session ticket", ar: "تذكرة الحصة", es: "Entrada de la sesión", zh: "活动门票" },
  "pln.billetConnexion": { fr: "Connectez-vous avec votre compte partenaire pour valider ce billet.", en: "Log in with your partner account to validate this ticket.", ar: "سجّل الدخول بحساب الشريك للتحقق من هذه التذكرة.", es: "Inicie sesión con su cuenta de socio para validar esta entrada.", zh: "请使用合作伙伴账户登录以验证此门票。" },
  "pln.billetGuide": { fr: "Guide ou moniteur sans compte : ouvrez d'abord le lien de séance envoyé par votre responsable sur ce téléphone, puis scannez à nouveau le billet.", en: "Guide or instructor without an account: first open the session link sent by your manager on this phone, then scan the ticket again.", ar: "مرشد أو مدرّب بدون حساب: افتح أولًا رابط الحصة الذي أرسله مسؤولك على هذا الهاتف، ثم امسح التذكرة من جديد.", es: "Guía o monitor sin cuenta: abra primero en este teléfono el enlace de la sesión enviado por su responsable y vuelva a escanear la entrada.", zh: "没有账户的导游或教练：请先在本手机上打开负责人发送的活动链接，然后重新扫描门票。" },
  "pln.seConnecter": { fr: "Se connecter", en: "Log in", ar: "تسجيل الدخول", es: "Iniciar sesión", zh: "登录" },
  "pln.billetVerif": { fr: "Vérification du billet…", en: "Checking the ticket…", ar: "جارٍ التحقق من التذكرة…", es: "Verificando la entrada…", zh: "正在验票……" },
  "pln.billetValide": { fr: "Billet valide", en: "Valid ticket", ar: "تذكرة صالحة", es: "Entrada válida", zh: "门票有效" },
  "pln.entreeEnregistree": { fr: "Entrée enregistrée à l'instant.", en: "Entry recorded just now.", ar: "تم تسجيل الدخول للتو.", es: "Entrada registrada ahora mismo.", zh: "已登记入场。" },
  "pln.client": { fr: "Client", en: "Customer", ar: "العميل", es: "Cliente", zh: "客户" },
  "pln.seance": { fr: "Séance", en: "Session", ar: "الحصة", es: "Sesión", zh: "活动" },
  "pln.participants": { fr: "Participants", en: "Participants", ar: "المشاركون", es: "Participantes", zh: "参与人数" },
  "pln.datePrevue": { fr: "Date prévue", en: "Scheduled date", ar: "التاريخ المحدد", es: "Fecha prevista", zh: "预定日期" },
  "pln.reference": { fr: "Référence", en: "Reference", ar: "المرجع", es: "Referencia", zh: "编号" },
  "pln.horsCreneau": { fr: "Ce billet n'est pas pour aujourd'hui. À vous de voir si vous l'acceptez.", en: "This ticket is not for today. It is up to you whether to accept it.", ar: "هذه التذكرة ليست لليوم. القرار لك في قبولها.", es: "Esta entrada no es para hoy. Usted decide si la acepta.", zh: "此门票不是今天的。是否接受由您决定。" },
  "pln.billetRefuse": { fr: "Billet refusé", en: "Ticket rejected", ar: "تم رفض التذكرة", es: "Entrada rechazada", zh: "门票被拒" },
  "pln.reessayer": { fr: "Réessayer", en: "Try again", ar: "إعادة المحاولة", es: "Reintentar", zh: "重试" },
  "pln.retourParticipants": { fr: "← Retour à la liste des participants", en: "← Back to the participant list", ar: "→ العودة إلى قائمة المشاركين", es: "← Volver a la lista de participantes", zh: "← 返回参与者名单" },
  "pln.retourTableau": { fr: "← Retour au tableau de bord", en: "← Back to the dashboard", ar: "→ العودة إلى لوحة التحكم", es: "← Volver al panel", zh: "← 返回控制面板" },
};

export default pagesLien;
