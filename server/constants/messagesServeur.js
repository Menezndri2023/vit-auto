// ── Messages du serveur traduits dans la langue de l'utilisateur ───────────
// (30/12/2026, lot 1 : authentification, validations, messages génériques.)
//
// Clé = texte français EXACT renvoyé par le serveur dans `message`. L'en-tête
// X-Langue (envoyé par le site, voir src/utils/fetchSession.js) choisit la
// langue ; middleware/langueReponse.js remplace le message à la volée. Un
// message absent de ce dictionnaire — ou construit avec des valeurs variables —
// reste en français : jamais de texte vide ni de clé brute.
// L'administration n'est pas traduite (décision de l'exploitant du 29/12).
import { MESSAGES_CLIENT } from "./messagesServeurClient.js";
import { MESSAGES_PARTENAIRES } from "./messagesServeurPartenaires.js";
import { MESSAGES_IMPORT_EXPORT } from "./messagesServeurImportExport.js";

const M = (en, ar, es, zh) => ({ en, ar, es, zh });

export const MESSAGES_SERVEUR = {
  // ── Génériques ───────────────────────────────────────────────────────────
  "Erreur serveur.": M("Server error.", "خطأ في الخادم.", "Error del servidor.", "服务器错误。"),
  "Erreur serveur. Réessayez dans un instant.": M("Server error. Try again in a moment.", "خطأ في الخادم. أعد المحاولة بعد لحظات.", "Error del servidor. Inténtelo de nuevo en un momento.", "服务器错误，请稍后重试。"),
  "Accès refusé.": M("Access denied.", "تم رفض الوصول.", "Acceso denegado.", "拒绝访问。"),
  "Non authentifié.": M("Not authenticated.", "غير مصادق عليه.", "No autenticado.", "未登录。"),
  "Données invalides": M("Invalid data", "بيانات غير صالحة", "Datos no válidos", "数据无效"),
  "Statut invalide.": M("Invalid status.", "حالة غير صالحة.", "Estado no válido.", "状态无效。"),
  "Réservé aux partenaires.": M("Partners only.", "مخصّص للشركاء.", "Reservado a los socios.", "仅限合作伙伴。"),
  "Utilisateur introuvable.": M("User not found.", "المستخدم غير موجود.", "Usuario no encontrado.", "未找到用户。"),
  "Commande introuvable.": M("Order not found.", "الطلب غير موجود.", "Pedido no encontrado.", "未找到订单。"),
  "Véhicule introuvable.": M("Vehicle not found.", "المركبة غير موجودة.", "Vehículo no encontrado.", "未找到车辆。"),
  "Réservation introuvable.": M("Booking not found.", "الحجز غير موجود.", "Reserva no encontrada.", "未找到预订。"),
  "Annonce introuvable.": M("Listing not found.", "الإعلان غير موجود.", "Anuncio no encontrado.", "未找到该广告。"),
  "Demande introuvable.": M("Request not found.", "الطلب غير موجود.", "Solicitud no encontrada.", "未找到请求。"),
  "Dossier introuvable.": M("File not found.", "الملف غير موجود.", "Expediente no encontrado.", "未找到档案。"),
  "Entreprise introuvable.": M("Business not found.", "الشركة غير موجودة.", "Empresa no encontrada.", "未找到企业。"),
  "Chauffeur introuvable.": M("Driver not found.", "السائق غير موجود.", "Conductor no encontrado.", "未找到司机。"),
  "Activité introuvable.": M("Activity not found.", "النشاط غير موجود.", "Actividad no encontrada.", "未找到活动。"),
  "Pièce introuvable.": M("Part not found.", "القطعة غير موجودة.", "Pieza no encontrada.", "未找到配件。"),
  "Transaction introuvable.": M("Transaction not found.", "المعاملة غير موجودة.", "Transacción no encontrada.", "未找到交易。"),
  "Conversation introuvable.": M("Conversation not found.", "المحادثة غير موجودة.", "Conversación no encontrada.", "未找到对话。"),
  "Partenaire introuvable.": M("Partner not found.", "الشريك غير موجود.", "Socio no encontrado.", "未找到合作伙伴。"),
  "Facture introuvable.": M("Invoice not found.", "الفاتورة غير موجودة.", "Factura no encontrada.", "未找到发票。"),
  "Devis introuvable.": M("Quote not found.", "عرض السعر غير موجود.", "Presupuesto no encontrado.", "未找到报价。"),
  "Contrat introuvable.": M("Contract not found.", "العقد غير موجود.", "Contrato no encontrado.", "未找到合同。"),
  "Identifiant de réservation invalide.": M("Invalid booking ID.", "معرّف الحجز غير صالح.", "Identificador de reserva no válido.", "预订编号无效。"),
  "Accès refusé à cette réservation.": M("Access to this booking denied.", "تم رفض الوصول إلى هذا الحجز.", "Acceso denegado a esta reserva.", "无权访问此预订。"),
  "Cette demande a déjà été traitée.": M("This request has already been handled.", "تمت معالجة هذا الطلب مسبقًا.", "Esta solicitud ya ha sido tramitada.", "此请求已处理。"),
  "Véhicule non disponible.": M("Vehicle not available.", "المركبة غير متاحة.", "Vehículo no disponible.", "车辆不可用。"),
  "Annonce supprimée.": M("Listing deleted.", "تم حذف الإعلان.", "Anuncio eliminado.", "信息已删除。"),
  "Token invalide ou expiré.": M("Session invalid or expired.", "الجلسة غير صالحة أو منتهية.", "Sesión no válida o caducada.", "会话无效或已过期。"),
  "Trop de requêtes. Réessayez dans quelques minutes.": M("Too many requests. Try again in a few minutes.", "طلبات كثيرة جدًا. أعد المحاولة بعد بضع دقائق.", "Demasiadas solicitudes. Inténtelo de nuevo en unos minutos.", "请求过多，请几分钟后重试。"),

  // ── Connexion, inscription ───────────────────────────────────────────────
  "Identifiants invalides.": M("Invalid credentials.", "بيانات الدخول غير صحيحة.", "Credenciales no válidas.", "账号或密码错误。"),
  "Erreur serveur lors de la connexion.": M("Server error while logging in.", "خطأ في الخادم أثناء تسجيل الدخول.", "Error del servidor al iniciar sesión.", "登录时服务器出错。"),
  "Erreur serveur lors de l'inscription.": M("Server error during registration.", "خطأ في الخادم أثناء التسجيل.", "Error del servidor durante el registro.", "注册时服务器出错。"),
  "Compte bloqué. Contactez le support VIT AUTO.": M("Account blocked. Contact VIT AUTO support.", "الحساب محظور. اتصل بدعم VIT AUTO.", "Cuenta bloqueada. Contacte con el soporte de VIT AUTO.", "账户已被冻结，请联系 VIT AUTO 客服。"),
  "Compte temporairement verrouillé après trop de tentatives. Réessayez dans 15 min.": M("Account temporarily locked after too many attempts. Try again in 15 min.", "الحساب مقفل مؤقتًا بعد محاولات كثيرة. أعد المحاولة بعد 15 دقيقة.", "Cuenta bloqueada temporalmente tras demasiados intentos. Inténtelo de nuevo en 15 min.", "尝试次数过多，账户已暂时锁定，请 15 分钟后重试。"),
  "Compte temporairement verrouillé après trop de codes faux. Réessayez dans 15 min.": M("Account temporarily locked after too many wrong codes. Try again in 15 min.", "الحساب مقفل مؤقتًا بعد رموز خاطئة كثيرة. أعد المحاولة بعد 15 دقيقة.", "Cuenta bloqueada temporalmente tras demasiados códigos erróneos. Inténtelo de nuevo en 15 min.", "错误验证码次数过多，账户已暂时锁定，请 15 分钟后重试。"),
  "Trop de tentatives depuis cet appareil. Réessayez dans 15 min.": M("Too many attempts from this device. Try again in 15 min.", "محاولات كثيرة من هذا الجهاز. أعد المحاولة بعد 15 دقيقة.", "Demasiados intentos desde este dispositivo. Inténtelo de nuevo en 15 min.", "此设备尝试次数过多，请 15 分钟后重试。"),
  "Adresse e-mail déjà utilisée.": M("Email address already in use.", "البريد الإلكتروني مستخدم مسبقًا.", "Correo electrónico ya en uso.", "该邮箱已被使用。"),
  "Cette adresse e-mail est déjà utilisée par un autre compte.": M("This email address is already used by another account.", "هذا البريد الإلكتروني مستخدم في حساب آخر.", "Este correo electrónico ya lo usa otra cuenta.", "该邮箱已被其他账户使用。"),
  "Un compte existe déjà avec cette adresse. Connectez-vous avec votre mot de passe.": M("An account already exists with this address. Log in with your password.", "يوجد حساب بهذا العنوان بالفعل. سجّل الدخول بكلمة المرور.", "Ya existe una cuenta con esta dirección. Inicie sesión con su contraseña.", "该邮箱已有账户，请使用密码登录。"),
  "Ce numéro de téléphone est déjà utilisé.": M("This phone number is already in use.", "رقم الهاتف هذا مستخدم مسبقًا.", "Este número de teléfono ya está en uso.", "该手机号已被使用。"),
  "Une adresse e-mail est requise pour créer un compte.": M("An email address is required to create an account.", "البريد الإلكتروني مطلوب لإنشاء حساب.", "Se necesita un correo electrónico para crear una cuenta.", "创建账户需要提供电子邮箱。"),
  "Adresse e-mail trop longue.": M("Email address too long.", "البريد الإلكتروني طويل جدًا.", "Correo electrónico demasiado largo.", "邮箱地址过长。"),
  "Format d'e-mail invalide.": M("Invalid email format.", "صيغة البريد الإلكتروني غير صالحة.", "Formato de correo no válido.", "邮箱格式无效。"),
  "Format de téléphone invalide.": M("Invalid phone format.", "صيغة الهاتف غير صالحة.", "Formato de teléfono no válido.", "手机号格式无效。"),
  "Email ou téléphone requis.": M("Email or phone required.", "البريد الإلكتروني أو الهاتف مطلوب.", "Se requiere correo o teléfono.", "请填写邮箱或手机号。"),
  "E-mail requis.": M("Email required.", "البريد الإلكتروني مطلوب.", "Correo obligatorio.", "请填写邮箱。"),
  "Numéro de téléphone requis.": M("Phone number required.", "رقم الهاتف مطلوب.", "Número de teléfono obligatorio.", "请填写手机号。"),
  "Pays invalide.": M("Invalid country.", "بلد غير صالح.", "País no válido.", "国家无效。"),
  "Date de naissance invalide.": M("Invalid date of birth.", "تاريخ الميلاد غير صالح.", "Fecha de nacimiento no válida.", "出生日期无效。"),
  "Le prénom doit contenir entre 1 et 100 caractères.": M("First name must be 1 to 100 characters.", "يجب أن يتكوّن الاسم الشخصي من 1 إلى 100 حرف.", "El nombre debe tener entre 1 y 100 caracteres.", "名字长度须为 1 到 100 个字符。"),
  "Le nom doit contenir entre 1 et 100 caractères.": M("Last name must be 1 to 100 characters.", "يجب أن يتكوّن الاسم العائلي من 1 إلى 100 حرف.", "Los apellidos deben tener entre 1 y 100 caracteres.", "姓氏长度须为 1 到 100 个字符。"),
  "Confirmez que vous avez 18 ans ou plus pour créer votre compte.": M("Confirm that you are 18 or older to create your account.", "أكّد أن عمرك 18 سنة أو أكثر لإنشاء حسابك.", "Confirme que tiene 18 años o más para crear su cuenta.", "请确认您已年满 18 岁以创建账户。"),
  "Vous devez avoir au moins 18 ans pour créer un compte VIT AUTO.": M("You must be at least 18 to create a VIT AUTO account.", "يجب أن يكون عمرك 18 سنة على الأقل لإنشاء حساب VIT AUTO.", "Debe tener al menos 18 años para crear una cuenta en VIT AUTO.", "您须年满 18 岁才能创建 VIT AUTO 账户。"),
  "Acceptez les conditions et l'hébergement de vos données pour créer votre compte.": M("Accept the terms and the hosting of your data to create your account.", "وافق على الشروط وعلى استضافة بياناتك لإنشاء حسابك.", "Acepte las condiciones y el alojamiento de sus datos para crear su cuenta.", "请接受条款及数据托管以创建账户。"),
  "Activité et type de compte requis pour un partenaire.": M("Activity and account type are required for a partner.", "النشاط ونوع الحساب مطلوبان للشريك.", "Se requieren la actividad y el tipo de cuenta para un socio.", "合作伙伴须填写业务类型和账户类型。"),
  "Numéro de Registre de Commerce invalide (3 à 60 caractères).": M("Invalid trade register number (3 to 60 characters).", "رقم السجل التجاري غير صالح (من 3 إلى 60 حرفًا).", "Número de registro mercantil no válido (de 3 a 60 caracteres).", "商业登记号无效（3 到 60 个字符）。"),
  "Compte créé ! Saisissez le code reçu par email pour activer votre compte.": M("Account created! Enter the code received by email to activate your account.", "تم إنشاء الحساب! أدخل الرمز المستلم عبر البريد لتفعيل حسابك.", "¡Cuenta creada! Introduzca el código recibido por correo para activar su cuenta.", "账户已创建！请输入邮件中收到的验证码以激活账户。"),
  "Impossible d'envoyer le code SMS pour le moment. Inscrivez-vous avec une adresse e-mail ou réessayez plus tard.": M("The SMS code cannot be sent right now. Sign up with an email address or try again later.", "تعذّر إرسال رمز الرسالة القصيرة حاليًا. سجّل ببريد إلكتروني أو أعد المحاولة لاحقًا.", "No se puede enviar el código SMS en este momento. Regístrese con un correo electrónico o inténtelo más tarde.", "暂时无法发送短信验证码。请使用邮箱注册或稍后重试。"),
  "Le service de vérification par SMS est momentanément indisponible.": M("SMS verification is temporarily unavailable.", "خدمة التحقق عبر الرسائل القصيرة غير متاحة مؤقتًا.", "La verificación por SMS no está disponible temporalmente.", "短信验证服务暂不可用。"),
  "Erreur lors de l'envoi du SMS.": M("Error while sending the SMS.", "خطأ أثناء إرسال الرسالة القصيرة.", "Error al enviar el SMS.", "发送短信时出错。"),

  // ── Connexion Google / Apple ─────────────────────────────────────────────
  "Authentification Google invalide ou expirée.": M("Google sign-in invalid or expired.", "مصادقة Google غير صالحة أو منتهية.", "Autenticación de Google no válida o caducada.", "Google 登录无效或已过期。"),
  "Authentification Apple invalide ou expirée.": M("Apple sign-in invalid or expired.", "مصادقة Apple غير صالحة أو منتهية.", "Autenticación de Apple no válida o caducada.", "Apple 登录无效或已过期。"),
  "Impossible de récupérer votre adresse e-mail depuis Google.": M("Your email address could not be retrieved from Google.", "تعذّر جلب بريدك الإلكتروني من Google.", "No se pudo obtener su correo electrónico de Google.", "无法从 Google 获取您的邮箱。"),
  "La connexion Google n'est pas encore configurée.": M("Google sign-in is not set up yet.", "تسجيل الدخول عبر Google غير مُعدّ بعد.", "El inicio de sesión con Google aún no está configurado.", "Google 登录尚未配置。"),

  // ── Codes, liens, vérification ───────────────────────────────────────────
  "Code incorrect.": M("Incorrect code.", "الرمز غير صحيح.", "Código incorrecto.", "验证码错误。"),
  "Code invalide.": M("Invalid code.", "الرمز غير صالح.", "Código no válido.", "验证码无效。"),
  "Code invalide. Réessayez.": M("Invalid code. Try again.", "الرمز غير صالح. أعد المحاولة.", "Código no válido. Inténtelo de nuevo.", "验证码无效，请重试。"),
  "Code requis.": M("Code required.", "الرمز مطلوب.", "Código obligatorio.", "请输入验证码。"),
  "Code expiré. Demandez un nouveau code.": M("Code expired. Request a new code.", "انتهت صلاحية الرمز. اطلب رمزًا جديدًا.", "Código caducado. Solicite un código nuevo.", "验证码已过期，请重新获取。"),
  "Code invalide ou expiré. Recommencez la procédure.": M("Invalid or expired code. Start the procedure again.", "الرمز غير صالح أو منتهٍ. أعد الإجراء.", "Código no válido o caducado. Vuelva a empezar el procedimiento.", "验证码无效或已过期，请重新操作。"),
  "Code OTP requis.": M("Code required.", "الرمز مطلوب.", "Código obligatorio.", "请输入验证码。"),
  "Code OTP incorrect.": M("Incorrect code.", "الرمز غير صحيح.", "Código incorrecto.", "验证码错误。"),
  "Code OTP incorrect ou expiré.": M("Incorrect or expired code.", "الرمز غير صحيح أو منتهٍ.", "Código incorrecto o caducado.", "验证码错误或已过期。"),
  "Code OTP expiré. Demandez un nouveau code.": M("Code expired. Request a new code.", "انتهت صلاحية الرمز. اطلب رمزًا جديدًا.", "Código caducado. Solicite un código nuevo.", "验证码已过期，请重新获取。"),
  "Aucun code en attente. Demandez-en un nouveau.": M("No pending code. Request a new one.", "لا يوجد رمز قيد الانتظار. اطلب رمزًا جديدًا.", "No hay ningún código pendiente. Solicite uno nuevo.", "没有待验证的验证码，请重新获取。"),
  "Code d'authentification requis.": M("Authentication code required.", "رمز المصادقة مطلوب.", "Código de autenticación obligatorio.", "请输入身份验证码。"),
  "Session de connexion expirée. Reconnectez-vous.": M("Login session expired. Log in again.", "انتهت جلسة تسجيل الدخول. سجّل الدخول من جديد.", "La sesión de inicio ha caducado. Vuelva a iniciar sesión.", "登录会话已过期，请重新登录。"),
  "Session compromise : toutes vos sessions ont été fermées par sécurité. Reconnectez-vous.": M("Session compromised: all your sessions have been closed for security. Log in again.", "الجلسة مخترقة: أُغلقت جميع جلساتك احتياطيًا. سجّل الدخول من جديد.", "Sesión comprometida: se han cerrado todas sus sesiones por seguridad. Vuelva a iniciar sesión.", "会话存在风险：出于安全考虑，您的所有会话已关闭，请重新登录。"),
  "Lien de vérification invalide ou expiré. Demandez un nouveau lien.": M("Verification link invalid or expired. Request a new link.", "رابط التحقق غير صالح أو منتهٍ. اطلب رابطًا جديدًا.", "Enlace de verificación no válido o caducado. Solicite un enlace nuevo.", "验证链接无效或已过期，请重新申请。"),
  "Lien invalide ou expiré. Recommencez la procédure.": M("Invalid or expired link. Start the procedure again.", "رابط غير صالح أو منتهٍ. أعد الإجراء.", "Enlace no válido o caducado. Vuelva a empezar el procedimiento.", "链接无效或已过期，请重新操作。"),
  "Lien de confirmation invalide ou expiré. Relancez la demande de changement d'e-mail.": M("Confirmation link invalid or expired. Request the email change again.", "رابط التأكيد غير صالح أو منتهٍ. أعد طلب تغيير البريد الإلكتروني.", "Enlace de confirmación no válido o caducado. Vuelva a solicitar el cambio de correo.", "确认链接无效或已过期，请重新申请更换邮箱。"),
  "Si ce compte existe, un code ou un lien a été envoyé.": M("If this account exists, a code or link has been sent.", "إذا كان هذا الحساب موجودًا، فقد أُرسل رمز أو رابط.", "Si esta cuenta existe, se ha enviado un código o un enlace.", "如果该账户存在，验证码或链接已发送。"),
  "Si un compte existe avec cette adresse, un nouveau lien a été envoyé.": M("If an account exists with this address, a new link has been sent.", "إذا كان هناك حساب بهذا العنوان، فقد أُرسل رابط جديد.", "Si existe una cuenta con esta dirección, se ha enviado un enlace nuevo.", "如果该邮箱有账户，新链接已发送。"),
  "E-mail vérifié avec succès !": M("Email verified successfully!", "تم التحقق من البريد الإلكتروني بنجاح!", "¡Correo verificado correctamente!", "邮箱验证成功！"),
  "E-mail déjà vérifié.": M("Email already verified.", "البريد الإلكتروني مُتحقق منه مسبقًا.", "Correo ya verificado.", "邮箱已验证。"),
  "Téléphone vérifié avec succès !": M("Phone verified successfully!", "تم التحقق من الهاتف بنجاح!", "¡Teléfono verificado correctamente!", "手机号验证成功！"),
  "Téléphone déjà vérifié.": M("Phone already verified.", "الهاتف مُتحقق منه مسبقًا.", "Teléfono ya verificado.", "手机号已验证。"),
  "Adresse e-mail mise à jour avec succès !": M("Email address updated successfully!", "تم تحديث البريد الإلكتروني بنجاح!", "¡Correo electrónico actualizado correctamente!", "邮箱更新成功！"),
  "Aucune adresse e-mail sur ce compte.": M("No email address on this account.", "لا يوجد بريد إلكتروني في هذا الحساب.", "Esta cuenta no tiene correo electrónico.", "此账户没有邮箱。"),
  "Le service d'envoi de SMS est momentanément indisponible. Contactez le support VIT AUTO (contact@vit-auto.com) pour vérifier votre compte.": M("The SMS service is temporarily unavailable. Contact VIT AUTO support (contact@vit-auto.com) to verify your account.", "خدمة الرسائل القصيرة غير متاحة مؤقتًا. اتصل بدعم VIT AUTO ‏(contact@vit-auto.com) للتحقق من حسابك.", "El servicio de SMS no está disponible temporalmente. Contacte con el soporte de VIT AUTO (contact@vit-auto.com) para verificar su cuenta.", "短信服务暂不可用。请联系 VIT AUTO 客服（contact@vit-auto.com）验证您的账户。"),

  // ── Mots de passe ────────────────────────────────────────────────────────
  "Le mot de passe doit contenir au moins 8 caractères.": M("The password must be at least 8 characters long.", "يجب أن تحتوي كلمة المرور على 8 أحرف على الأقل.", "La contraseña debe tener al menos 8 caracteres.", "密码至少需要 8 个字符。"),
  "Le nouveau mot de passe doit contenir au moins 8 caractères.": M("The new password must be at least 8 characters long.", "يجب أن تحتوي كلمة المرور الجديدة على 8 أحرف على الأقل.", "La nueva contraseña debe tener al menos 8 caracteres.", "新密码至少需要 8 个字符。"),
  "Mot de passe trop long.": M("Password too long.", "كلمة المرور طويلة جدًا.", "Contraseña demasiado larga.", "密码过长。"),
  "Mot de passe trop long": M("Password too long", "كلمة المرور طويلة جدًا", "Contraseña demasiado larga", "密码过长"),
  "Mot de passe : 8 caractères minimum": M("Password: at least 8 characters", "كلمة المرور: 8 أحرف على الأقل", "Contraseña: mínimo 8 caracteres", "密码：至少 8 个字符"),
  "Mot de passe requis": M("Password required", "كلمة المرور مطلوبة", "Contraseña obligatoria", "请输入密码"),
  "Mot de passe requis pour confirmer": M("Password required to confirm", "كلمة المرور مطلوبة للتأكيد", "Se requiere la contraseña para confirmar", "请输入密码以确认"),
  "Mot de passe requis pour désactiver le 2FA": M("Password required to turn off two-factor authentication", "كلمة المرور مطلوبة لتعطيل المصادقة الثنائية", "Se requiere la contraseña para desactivar la verificación en dos pasos", "关闭双重验证需要输入密码"),
  "Mot de passe incorrect.": M("Incorrect password.", "كلمة المرور غير صحيحة.", "Contraseña incorrecta.", "密码错误。"),
  "Mot de passe actuel incorrect.": M("Current password incorrect.", "كلمة المرور الحالية غير صحيحة.", "Contraseña actual incorrecta.", "当前密码错误。"),
  "Mot de passe actuel et nouveau requis.": M("Current and new passwords are required.", "كلمتا المرور الحالية والجديدة مطلوبتان.", "Se requieren la contraseña actual y la nueva.", "请输入当前密码和新密码。"),
  "Mot de passe modifié avec succès.": M("Password changed successfully.", "تم تغيير كلمة المرور بنجاح.", "Contraseña cambiada correctamente.", "密码修改成功。"),
  "Mot de passe réinitialisé avec succès. Vous pouvez vous connecter.": M("Password reset successfully. You can now log in.", "تمت إعادة تعيين كلمة المرور بنجاح. يمكنك تسجيل الدخول.", "Contraseña restablecida correctamente. Ya puede iniciar sesión.", "密码重置成功，您现在可以登录。"),
  "Ce mot de passe est trop courant : les pirates l'essaient en premier. Choisissez-en un autre (une phrase ou un mélange de mots et de chiffres).": M("This password is too common: hackers try it first. Choose another one (a phrase or a mix of words and numbers).", "كلمة المرور هذه شائعة جدًا: يجرّبها المخترقون أولًا. اختر غيرها (جملة أو مزيجًا من كلمات وأرقام).", "Esta contraseña es demasiado común: los piratas la prueban primero. Elija otra (una frase o una mezcla de palabras y cifras).", "此密码过于常见：黑客会首先尝试。请换一个（一句话或单词与数字的组合）。"),

  // ── Double authentification ──────────────────────────────────────────────
  "2FA déjà activé.": M("Two-factor authentication already on.", "المصادقة الثنائية مفعّلة مسبقًا.", "La verificación en dos pasos ya está activada.", "双重验证已开启。"),
  "2FA désactivé.": M("Two-factor authentication turned off.", "تم تعطيل المصادقة الثنائية.", "Verificación en dos pasos desactivada.", "双重验证已关闭。"),
  "2FA non activé.": M("Two-factor authentication is not on.", "المصادقة الثنائية غير مفعّلة.", "La verificación en dos pasos no está activada.", "双重验证未开启。"),
  "Scannez le QR code avec Google Authenticator puis activez le 2FA.": M("Scan the QR code with Google Authenticator, then turn on two-factor authentication.", "امسح رمز QR بتطبيق Google Authenticator ثم فعّل المصادقة الثنائية.", "Escanee el código QR con Google Authenticator y active la verificación en dos pasos.", "请用 Google Authenticator 扫描二维码，然后开启双重验证。"),
  "Code TOTP à 6 chiffres": M("6-digit authenticator code", "رمز المصادقة المكوّن من 6 أرقام", "Código de autenticación de 6 cifras", "6 位验证器代码"),
  "Code TOTP à 6 chiffres requis pour activer": M("6-digit authenticator code required to turn it on", "رمز المصادقة المكوّن من 6 أرقام مطلوب للتفعيل", "Se requiere el código de 6 cifras para activarla", "开启需要输入 6 位验证器代码"),
  "Code OTP à 6 chiffres": M("6-digit code", "رمز من 6 أرقام", "Código de 6 cifras", "6 位验证码"),
  "Déconnecté de tous les autres appareils.": M("Logged out of all other devices.", "تم تسجيل الخروج من جميع الأجهزة الأخرى.", "Sesión cerrada en todos los demás dispositivos.", "已从所有其他设备退出登录。"),
  "Activez la double authentification (Profil › Sécurité) pour accéder à l'administration.": M("Turn on two-factor authentication (Profile › Security) to access the administration.", "فعّل المصادقة الثنائية (الملف الشخصي › الأمان) للوصول إلى الإدارة.", "Active la verificación en dos pasos (Perfil › Seguridad) para acceder a la administración.", "请开启双重验证（个人资料 › 安全）以进入管理后台。"),

  // ── Schémas de validation ────────────────────────────────────────────────
  "Email invalide": M("Invalid email", "بريد إلكتروني غير صالح", "Correo no válido", "邮箱无效"),
  "Email ou téléphone requis": M("Email or phone required", "البريد الإلكتروني أو الهاتف مطلوب", "Se requiere correo o teléfono", "请填写邮箱或手机号"),
  "Numéro de téléphone invalide": M("Invalid phone number", "رقم هاتف غير صالح", "Número de teléfono no válido", "手机号无效"),
  "Un email ou un numéro de téléphone est requis.": M("An email or a phone number is required.", "البريد الإلكتروني أو رقم الهاتف مطلوب.", "Se requiere un correo o un número de teléfono.", "请填写邮箱或手机号。"),
  "Token ou (téléphone + code OTP) requis.": M("Link or (phone + code) required.", "الرابط أو (الهاتف + الرمز) مطلوب.", "Se requiere el enlace o (teléfono + código).", "需要链接或（手机号 + 验证码）。"),

  // ── Lot 2 (30/12/2026) : réservations, annonces, compte, avis, messagerie,
  // notifications, alertes — constants/messagesServeurClient.js.
  ...MESSAGES_CLIENT,
  // Lot 3 : pièces, chauffeurs, activités, paiements, abonnements, inscription
  // partenaire, vérification, factures, assistance — messagesServeurPartenaires.js.
  ...MESSAGES_PARTENAIRES,
  // Lot 4 : import-export, dossiers d'import, logistique, transit, import de
  // flotte — messagesServeurImportExport.js.
  ...MESSAGES_IMPORT_EXPORT,
};

export const LANGUES_MESSAGES = ["en", "ar", "es", "zh"];
