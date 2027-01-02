// ── Notifications traduites (30/12/2026) ────────────────────────────────────
// [français, anglais, arabe, espagnol, chinois]. Le français est le texte
// EXACT écrit par le serveur (commentaire : fichier d'origine) ; {0}, {1}…
// marquent les valeurs variables (référence, nom, montant, date), recopiées
// telles quelles dans la traduction. Lu par utils/traduireNotification.js.
// Ne figurent ici ni les notifications de l'administration (non traduite,
// décision du 29/12), ni les modèles trop généraux dont la valeur variable est
// elle-même un mot français (« {0} annulée ») : ils restent en français.
// Lot N1 : réservations, avis, identité, publication d'annonces.
// Lot N2 : demandes d'essai, import-export, logistique, transit (les textes
// de l'ancien paiement par entiercement n'y figurent pas).
// Lot N3 : finance, réclamations, abonnements, support, stocks, relances.
export const NOTIFICATIONS_TRADUITES = [
  // activityController.js:377
  ["Annonce activité approuvée ✅", "Activity listing approved ✅", "تمت الموافقة على إعلان النشاط ✅", "Anuncio de actividad aprobado ✅", "活动信息已批准 ✅"],
  // activityController.js:377
  ["Annonce activité rejetée ❌", "Activity listing rejected ❌", "تم رفض إعلان النشاط ❌", "Anuncio de actividad rechazado ❌", "活动信息被拒绝 ❌"],
  // activityController.js:377
  ["Votre annonce \"{0}\" est maintenant visible.", "Your listing \"{0}\" is now visible.", "إعلانك \"{0}\" ظاهر الآن.", "Su anuncio \"{0}\" ya es visible.", "您的信息“{0}”现已可见。"],
  // activityController.js:377
  ["Votre annonce \"{0}\" a été rejetée. {1}", "Your listing \"{0}\" has been rejected. {1}", "تم رفض إعلانك \"{0}\". {1}", "Su anuncio \"{0}\" ha sido rechazado. {1}", "您的信息“{0}”已被拒绝。{1}"],
  // bookingController.js:378
  ["⭐ Comment s'est passée votre expérience ?", "How was your experience?", "كيف كانت تجربتك؟", "¿Qué tal su experiencia?", "您的体验如何？"],
  // bookingController.js:378
  ["Donnez votre avis sur votre commande {0} — ça aide les autres clients à choisir en confiance.", "Rate your order {0} — it helps other customers choose with confidence.", "قيّم طلبك {0} — فذلك يساعد العملاء الآخرين على الاختيار بثقة.", "Valore su pedido {0}: ayuda a otros clientes a elegir con confianza.", "请评价您的订单 {0}——这能帮助其他客户放心选择。"],
  // bookingController.js:433
  ["🎉 Bonus de parrainage !", "Referral bonus!", "مكافأة الإحالة!", "¡Bonificación por recomendación!", "推荐奖励！"],
  // bookingController.js:433
  ["Votre filleul a terminé sa première réservation — +{0} points crédités sur votre compte.", "Your referral completed their first booking — +{0} points credited to your account.", "أتمّ الشخص الذي دعوته أول حجز له — أُضيفت +{0} نقطة إلى حسابك.", "Su recomendado ha completado su primera reserva: +{0} puntos abonados en su cuenta.", "您推荐的用户已完成首次预订——已为您的账户增加 +{0} 积分。"],
  // bookingController.js:509
  ["🎁 Points de fidélité crédités", "Loyalty points credited", "تمت إضافة نقاط الولاء", "Puntos de fidelidad abonados", "忠诚积分已到账"],
  // bookingController.js:509
  ["+{0} points pour votre commande {1} — 100 points = {2} de remise sur vos prochaines réservations dans ce pays (solde plafonné à {3} points).", "+{0} points for your order {1} — 100 points = {2} off your next bookings in this country (balance capped at {3} points).", "+{0} نقطة لطلبك {1} — كل 100 نقطة = خصم {2} على حجوزاتك القادمة في هذا البلد (الرصيد محدود بـ {3} نقطة).", "+{0} puntos por su pedido {1}: 100 puntos = {2} de descuento en sus próximas reservas en este país (saldo limitado a {3} puntos).", "订单 {1} 获得 +{0} 积分——每 100 积分可在本国的下次预订中抵扣 {2}（积分上限 {3}）。"],
  // bookingController.js:514
  ["🏆 Palier {0} atteint !", "Level {0} reached!", "تم بلوغ المستوى {0}!", "¡Nivel {0} alcanzado!", "已达到 {0} 等级！"],
  // bookingController.js:514
  ["Félicitations, vous passez au palier {0} — vos points sont désormais multipliés par {1}.", "Congratulations, you move up to level {0} — your points are now multiplied by {1}.", "تهانينا، انتقلت إلى المستوى {0} — نقاطك تُضاعف الآن بـ {1}.", "Enhorabuena, pasa al nivel {0}: sus puntos se multiplican ahora por {1}.", "恭喜您升至 {0} 等级——您的积分现在乘以 {1}。"],
  // bookingController.js:1712
  ["📋 Nouvelle commande transmise", "New order received", "طلب جديد وارد", "Nuevo pedido recibido", "收到新订单"],
  // bookingController.js:2651
  ["✋ Validation requise", "Confirmation required", "التأكيد مطلوب", "Validación necesaria", "需要确认"],
  // bookingController.js:2651
  ["Le partenaire a enregistré votre transaction de {0}. Veuillez valider dans votre tableau de bord.", "The partner has recorded your transaction of {0}. Please confirm it in your dashboard.", "سجّل الشريك معاملتك بقيمة {0}. يُرجى تأكيدها من لوحة التحكم.", "El socio ha registrado su transacción de {0}. Valídela en su panel.", "合作伙伴已登记您金额为 {0} 的交易。请在控制面板中确认。"],
  // bookingController.js:2720
  ["✅ Transaction validée", "Transaction confirmed", "تم تأكيد المعاملة", "Transacción validada", "交易已确认"],
  // bookingController.js:2720
  ["Le client a validé la transaction {0}. Commission VIT AUTO : {1}.", "The customer has confirmed the transaction {0}. VIT AUTO commission: {1}.", "أكّد العميل المعاملة {0}. عمولة VIT AUTO: {1}.", "El cliente ha validado la transacción {0}. Comisión de VIT AUTO: {1}.", "客户已确认交易 {0}。VIT AUTO 佣金：{1}。"],
  // bookingController.js:2744
  ["⚠️ Réservation contestée", "Booking disputed", "حجز محل اعتراض", "Reserva impugnada", "预订存在争议"],
  // bookingController.js:2744
  ["Le client a signalé un problème sur la commande {0} : {1} Répondez sous 72 h depuis votre espace partenaire.", "The customer reported a problem with order {0}: {1} Reply within 72 h from your partner area.", "أبلغ العميل عن مشكلة في الطلب {0}: {1} يُرجى الرد خلال 72 ساعة من فضاء الشريك.", "El cliente ha señalado un problema en el pedido {0}: {1} Responda en un plazo de 72 h desde su espacio de socio.", "客户报告订单 {0} 存在问题：{1} 请在 72 小时内通过合作伙伴专区回复。"],
  // bookingController.js:3404
  ["⚠️ Absence signalée", "No-show reported", "تم الإبلاغ عن الغياب", "Ausencia señalada", "已报告未到场"],
  // bookingController.js:3404
  ["Le partenaire a signalé votre absence au rendez-vous ({0}).", "The partner reported that you did not show up for the appointment ({0}).", "أبلغ الشريك عن غيابك عن الموعد ({0}).", "El socio ha señalado su ausencia a la cita ({0}).", "合作伙伴报告您未按约到场（{0}）。"],
  // bookingController.js:3476
  ["✋ Confirmez votre transaction", "Confirm your transaction", "أكّد معاملتك", "Confirme su transacción", "请确认您的交易"],
  // bookingController.js:3476
  ["Le partenaire a enregistré votre transaction de {0} ({1}). Confirmez dans votre tableau de bord.", "The partner has recorded your transaction of {0} ({1}). Confirm it in your dashboard.", "سجّل الشريك معاملتك بقيمة {0} ({1}). أكّدها من لوحة التحكم.", "El socio ha registrado su transacción de {0} ({1}). Confírmela en su panel.", "合作伙伴已登记您金额为 {0} 的交易（{1}）。请在控制面板中确认。"],
  // bookingController.js:3651
  ["⚠️ Vérification identité", "Identity check", "التحقق من الهوية", "Verificación de identidad", "身份核验"],
  // bookingController.js:3651
  ["Le partenaire a signalé un problème avec votre pièce d'identité sur la réservation {0}. Contactez le support.", "The partner reported a problem with your ID document on booking {0}. Please contact support.", "أبلغ الشريك عن مشكلة في وثيقة هويتك في الحجز {0}. يُرجى التواصل مع الدعم.", "El socio ha señalado un problema con su documento de identidad en la reserva {0}. Contacte con el soporte.", "合作伙伴报告您在预订 {0} 中的身份证件有问题。请联系客服。"],
  // bookingController.js:3834
  ["📅 Dates de réservation modifiées", "Booking dates changed", "تم تعديل تواريخ الحجز", "Fechas de reserva modificadas", "预订日期已更改"],
  // bookingController.js:3834
  ["Le client a modifié les dates de la réservation {0} ({1} jour(s), du {2} au {3}).", "The customer changed the dates of booking {0} ({1} day(s), from {2} to {3}).", "عدّل العميل تواريخ الحجز {0} ({1} يوم، من {2} إلى {3}).", "El cliente ha modificado las fechas de la reserva {0} ({1} día(s), del {2} al {3}).", "客户修改了预订 {0} 的日期（{1} 天，{2} 至 {3}）。"],
  // bookingController.js:3950
  ["📅 Location prolongée", "Rental extended", "تم تمديد الإيجار", "Alquiler prolongado", "租期已延长"],
  // bookingController.js:3950
  ["Le client a prolongé la réservation {0} de {1} jour(s), nouvelle fin le {2}.", "The customer extended booking {0} by {1} day(s), new end date {2}.", "مدّد العميل الحجز {0} بـ {1} يوم، وتاريخ النهاية الجديد {2}.", "El cliente ha prolongado la reserva {0} {1} día(s); nueva fecha de fin: {2}.", "客户将预订 {0} 延长了 {1} 天，新的结束日期为 {2}。"],
  // bookingController.js:4149
  ["📍 Arrivée confirmée par le client", "Arrival confirmed by the customer", "أكّد العميل وصولك", "Llegada confirmada por el cliente", "客户已确认您到达"],
  // bookingController.js:4149
  ["Le client a confirmé votre arrivée : la mission {0} est en cours.", "The customer confirmed your arrival: mission {0} is in progress.", "أكّد العميل وصولك: المهمة {0} جارية.", "El cliente ha confirmado su llegada: la misión {0} está en curso.", "客户已确认您到达：任务 {0} 正在进行。"],
  // bookingController.js:4207
  ["🏁 Mission terminée", "Mission completed", "انتهت المهمة", "Misión terminada", "任务已完成"],
  // bookingController.js:4207
  ["Le client a marqué la mission {0} comme terminée.", "The customer marked mission {0} as completed.", "أشار العميل إلى أن المهمة {0} انتهت.", "El cliente ha marcado la misión {0} como terminada.", "客户已将任务 {0} 标记为完成。"],
  // bookingController.js:4415
  ["📅 Nouvelle date proposée", "New date proposed", "تم اقتراح تاريخ جديد", "Nueva fecha propuesta", "已提议新日期"],
  // bookingController.js:4415
  ["{0} : le partenaire propose de reporter votre séance au {1}. Acceptez ou refusez depuis votre tableau de bord.", "{0}: the partner proposes to move your session to {1}. Accept or decline from your dashboard.", "{0}: يقترح الشريك تأجيل حصتك إلى {1}. اقبل أو ارفض من لوحة التحكم.", "{0}: el socio propone aplazar su sesión al {1}. Acepte o rechace desde su panel.", "{0}：合作伙伴提议将您的场次改至 {1}。请在控制面板中接受或拒绝。"],
  // bookingController.js:4549
  ["💳 Caution partiellement retenue", "Deposit partly withheld", "تم الاحتفاظ بجزء من مبلغ الضمان", "Fianza retenida parcialmente", "押金部分扣留"],
  // bookingController.js:4549
  ["💳 Caution restituée intégralement", "Deposit returned in full", "تمت إعادة مبلغ الضمان كاملًا", "Fianza devuelta íntegramente", "押金已全额退还"],
  // bookingController.js:4549
  ["Le partenaire a retenu {0} sur votre caution pour {1} ({2}). Montant restitué : {3}.", "The partner withheld {0} from your deposit for {1} ({2}). Amount returned: {3}.", "احتفظ الشريك بـ {0} من مبلغ الضمان الخاص بـ {1} ({2}). المبلغ المُعاد: {3}.", "El socio ha retenido {0} de su fianza por {1} ({2}). Importe devuelto: {3}.", "合作伙伴因 {1}（{2}）从您的押金中扣留了 {0}。退还金额：{3}。"],
  // bookingController.js:4549
  ["Votre caution de {0} pour {1} vous a été intégralement restituée.", "Your deposit of {0} for {1} has been returned in full.", "أُعيد إليك مبلغ الضمان {0} الخاص بـ {1} كاملًا.", "Su fianza de {0} por {1} le ha sido devuelta íntegramente.", "您为 {1} 支付的押金 {0} 已全额退还。"],
  // bookingController.js:4644
  ["Litige résolu", "Dispute resolved", "تم حل النزاع", "Litigio resuelto", "争议已解决"],
  // bookingController.js:4645
  ["Le litige sur la commande {0} a été résolu par l'administration.", "The dispute on order {0} has been resolved by the VIT AUTO team.", "تمت تسوية النزاع المتعلق بالطلب {0} من قبل فريق VIT AUTO.", "El litigio sobre el pedido {0} ha sido resuelto por el equipo de VIT AUTO.", "订单 {0} 的争议已由 VIT AUTO 团队解决。"],
  // bookingController.js:4786
  ["✅ Commande finalisée", "Order finalised", "تم إتمام الطلب", "Pedido finalizado", "订单已完成"],
  // bookingController.js:4786
  ["Votre commande {0} a été finalisée par l'administration.", "Your order {0} has been finalised by the VIT AUTO team.", "تم إتمام طلبك {0} من قبل فريق VIT AUTO.", "Su pedido {0} ha sido finalizado por el equipo de VIT AUTO.", "您的订单 {0} 已由 VIT AUTO 团队完成。"],
  // bookingController.js:4787
  ["La commande {0} a été finalisée.", "Order {0} has been finalised.", "تم إتمام الطلب {0}.", "El pedido {0} ha sido finalizado.", "订单 {0} 已完成。"],
  // bookingController.js:5218
  ["❌ Demande refusée", "Request declined", "تم رفض الطلب", "Solicitud rechazada", "请求被拒绝"],
  // bookingController.js:5218
  ["Votre demande {0} n'a pas pu être validée.{1}", "Your request {0} could not be approved.{1}", "تعذّر قبول طلبك {0}.{1}", "Su solicitud {0} no ha podido validarse.{1}", "您的请求 {0} 未能通过。{1}"],
  // bookingController.js:5382
  ["🧾 Échéance réglée", "Instalment paid", "تم تسديد القسط", "Plazo abonado", "分期款已付"],
  // bookingController.js:5382
  ["Le règlement de l'échéance {0}/{1} de votre mise à disposition a été enregistré.", "Payment of instalment {0}/{1} for your driver hire has been recorded.", "تم تسجيل تسديد القسط {0}/{1} الخاص بخدمة السائق.", "Se ha registrado el pago del plazo {0}/{1} de su servicio de conductor.", "您包车服务第 {0}/{1} 期付款已登记。"],
  // driverController.js:611
  ["Profil chauffeur approuvé ✅", "Driver profile approved ✅", "تمت الموافقة على ملف السائق ✅", "Perfil de conductor aprobado ✅", "司机资料已批准 ✅"],
  // driverController.js:611
  ["Profil chauffeur rejeté ❌", "Driver profile rejected ❌", "تم رفض ملف السائق ❌", "Perfil de conductor rechazado ❌", "司机资料被拒绝 ❌"],
  // driverController.js:611
  ["Votre profil \"{0}\" est maintenant visible.", "Your profile \"{0}\" is now visible.", "ملفك \"{0}\" ظاهر الآن.", "Su perfil \"{0}\" ya es visible.", "您的资料“{0}”现已可见。"],
  // driverController.js:611
  ["Votre profil \"{0}\" a été rejeté. {1}", "Your profile \"{0}\" has been rejected. {1}", "تم رفض ملفك \"{0}\". {1}", "Su perfil \"{0}\" ha sido rechazado. {1}", "您的资料“{0}”已被拒绝。{1}"],
  // driverEmploymentController.js:85
  ["💼 Nouvelle proposition d'embauche", "New job offer", "عرض توظيف جديد", "Nueva oferta de empleo", "新的聘用邀请"],
  // driverEmploymentController.js:85
  ["{0} {1} propose un contrat {2} à {3} {4}.", "{0} {1} offers a {2} contract to {3} {4}.", "يقترح {0} {1} عقد {2} على {3} {4}.", "{0} {1} propone un contrato {2} a {3} {4}.", "{0} {1} 向 {3} {4} 提供 {2} 合同。"],
  // driverEmploymentController.js:175
  ["✅ Embauche acceptée", "Job offer accepted", "تم قبول عرض التوظيف", "Oferta de empleo aceptada", "聘用已接受"],
  // driverEmploymentController.js:175
  ["❌ Embauche refusée", "Job offer declined", "تم رفض عرض التوظيف", "Oferta de empleo rechazada", "聘用被拒绝"],
  // driverEmploymentController.js:175
  ["{0} {1} a accepté votre proposition {2}. Téléchargez le récapitulatif depuis votre tableau de bord.", "{0} {1} accepted your offer {2}. Download the summary from your dashboard.", "قبل {0} {1} عرضك {2}. حمّل الملخص من لوحة التحكم.", "{0} {1} ha aceptado su propuesta {2}. Descargue el resumen desde su panel.", "{0} {1} 已接受您的邀请 {2}。请在控制面板中下载摘要。"],
  // driverEmploymentController.js:175
  ["{0} {1} a décliné votre proposition. {2}", "{0} {1} declined your offer. {2}", "رفض {0} {1} عرضك. {2}", "{0} {1} ha rechazado su propuesta. {2}", "{0} {1} 婉拒了您的邀请。{2}"],
  // driverEmploymentController.js:289
  ["❌ Proposition d'embauche non retenue", "Job offer not approved", "لم يُقبل عرض التوظيف", "Oferta de empleo no aprobada", "聘用邀请未获通过"],
  // driverEmploymentController.js:289
  ["Votre proposition {0} pour {1} {2} n'a pas été retenue par l'administration.{3}", "Your offer {0} for {1} {2} was not approved by the VIT AUTO team.{3}", "لم يقبل فريق VIT AUTO عرضك {0} لـ {1} {2}.{3}", "El equipo de VIT AUTO no ha aprobado su propuesta {0} para {1} {2}.{3}", "您给 {1} {2} 的邀请 {0} 未获 VIT AUTO 团队通过。{3}"],
  // driverEmploymentController.js:352
  ["📄 Contrat d'embauche disponible", "Employment contract available", "عقد التوظيف متاح", "Contrato de empleo disponible", "聘用合同已生成"],
  // driverEmploymentController.js:352
  ["L'administration a finalisé le contrat {0} pour {1} {2}. Téléchargez-le depuis votre tableau de bord.", "The VIT AUTO team has finalised contract {0} for {1} {2}. Download it from your dashboard.", "أنهى فريق VIT AUTO العقد {0} لـ {1} {2}. حمّله من لوحة التحكم.", "El equipo de VIT AUTO ha finalizado el contrato {0} para {1} {2}. Descárguelo desde su panel.", "VIT AUTO 团队已为 {1} {2} 完成合同 {0}。请在控制面板中下载。"],
  // insuranceController.js:129
  ["Votre demande d'assurance a été traitée.{0}{1}", "Your insurance request has been processed.{0}{1}", "تمت معالجة طلب التأمين الخاص بك.{0}{1}", "Su solicitud de seguro ha sido tramitada.{0}{1}", "您的保险申请已处理。{0}{1}"],
  // kycController.js:587
  ["🎉 Bienvenue parmi nos partenaires VIT AUTO !", "Welcome to the VIT AUTO partners!", "مرحبًا بك بين شركاء VIT AUTO!", "¡Bienvenido a los socios de VIT AUTO!", "欢迎成为 VIT AUTO 合作伙伴！"],
  // kycController.js:587
  ["Votre profil a été approuvé par notre équipe. Bienvenue parmi nos partenaires VIT AUTO — vous pouvez dès maintenant publier vos annonces.", "Your profile has been approved by our team. Welcome to the VIT AUTO partners — you can publish your listings right away.", "وافق فريقنا على ملفك. مرحبًا بك بين شركاء VIT AUTO — يمكنك نشر إعلاناتك فورًا.", "Nuestro equipo ha aprobado su perfil. Bienvenido a los socios de VIT AUTO: ya puede publicar sus anuncios.", "您的资料已通过我们团队的审核。欢迎成为 VIT AUTO 合作伙伴——您现在即可发布信息。"],
  // kycController.js:588
  ["✅ Profil vérifié", "Profile verified", "تم التحقق من الملف", "Perfil verificado", "资料已核验"],
  // kycController.js:588
  ["Votre identité a été vérifiée avec succès. Vous pouvez effectuer des réservations en toute confiance.", "Your identity has been verified. You can now make bookings with confidence.", "تم التحقق من هويتك بنجاح. يمكنك إجراء الحجوزات بكل ثقة.", "Su identidad ha sido verificada. Puede hacer reservas con total confianza.", "您的身份已成功核验。您可以放心预订。"],
  // kycController.js:589
  ["❌ Dossier KYC refusé", "Identity file declined", "تم رفض ملف التحقق من الهوية", "Expediente de identidad rechazado", "身份核验材料被拒绝"],
  // kycController.js:589
  ["Votre dossier KYC a été refusé. Motif : {0}", "Your identity verification file has been declined. Reason: {0}", "تم رفض ملف التحقق من هويتك. السبب: {0}", "Su expediente de verificación de identidad ha sido rechazado. Motivo: {0}", "您的身份核验材料被拒绝。原因：{0}"],
  // kycController.js:590
  ["🔍 Dossier en révision", "File under review", "الملف قيد المراجعة", "Expediente en revisión", "材料审核中"],
  // kycController.js:590
  ["Votre dossier KYC est en cours d'examen approfondi par notre équipe. Vous serez notifié sous 48h.", "Your identity verification file is being reviewed in depth by our team. You will be notified within 48 h.", "يخضع ملف التحقق من هويتك لمراجعة معمّقة من فريقنا. ستُبلَّغ خلال 48 ساعة.", "Nuestro equipo está revisando a fondo su expediente de identidad. Recibirá una respuesta en 48 h.", "我们的团队正在深入审核您的身份核验材料。将在 48 小时内通知您。"],
  // kycController.js:591
  ["⏳ Dossier remis en attente", "File back in the queue", "أُعيد الملف إلى قائمة الانتظار", "Expediente de nuevo en espera", "材料已重新排队"],
  // kycController.js:591
  ["Votre dossier KYC a été remis en file d'attente pour examen.", "Your identity verification file has been put back in the review queue.", "أُعيد ملف التحقق من هويتك إلى قائمة انتظار المراجعة.", "Su expediente de identidad ha vuelto a la cola de revisión.", "您的身份核验材料已重新进入审核队列。"],
  // partController.js:603
  ["✅ Pièce approuvée", "Part approved", "تمت الموافقة على القطعة", "Pieza aprobada", "配件已批准"],
  // partController.js:603
  ["Votre annonce « {0} » est en ligne dans la rubrique Pièces détachées.", "Your listing “{0}” is live in the Spare parts section.", "إعلانك «{0}» منشور في قسم قطع الغيار.", "Su anuncio «{0}» está publicado en la sección Piezas de recambio.", "您的信息“{0}”已在配件栏目上线。"],
  // partController.js:605
  ["❌ Pièce rejetée", "Part rejected", "تم رفض القطعة", "Pieza rechazada", "配件被拒绝"],
  // partnerOnboardingController.js:193
  ["🤝 Compte partenaire activé", "Partner account activated", "تم تفعيل حساب الشريك", "Cuenta de socio activada", "合作伙伴账户已激活"],
  // partnerOnboardingController.js:193
  ["Votre compte est maintenant un compte partenaire suite à votre candidature à l'Offre Partenaire Fondateur.", "Your account is now a partner account following your application to the Founding Partner Offer.", "أصبح حسابك حساب شريك بعد ترشحك لعرض الشريك المؤسس.", "Su cuenta es ahora una cuenta de socio tras su candidatura a la Oferta de Socio Fundador.", "您申请创始合作伙伴计划后，账户已升级为合作伙伴账户。"],
  // partnerOnboardingController.js:524
  ["Bienvenue parmi les Partenaires Fondateurs", "Welcome to the Founding Partners", "مرحبًا بك بين الشركاء المؤسسين", "Bienvenido a los Socios Fundadores", "欢迎成为创始合作伙伴"],
  // partnerOnboardingController.js:524
  ["Votre adhésion est signée et active{0} : badge Partenaire Fondateur, Espace Pro offert et commission réduite. Votre accord signé se télécharge depuis la page de l'offre.", "Your membership is signed and active{0}: Founding Partner badge, free Pro Space and reduced commission. Download your signed agreement from the offer page.", "انخراطك موقّع ومفعّل{0}: شارة الشريك المؤسس، وفضاء Pro مجانًا، وعمولة مخفّضة. يمكنك تحميل الاتفاقية الموقّعة من صفحة العرض.", "Su adhesión está firmada y activa{0}: insignia de Socio Fundador, Espacio Pro gratuito y comisión reducida. Descargue su acuerdo firmado desde la página de la oferta.", "您的入会已签署并生效{0}：创始合作伙伴徽章、免费专业版空间和降低的佣金。可在优惠页面下载已签署的协议。"],
  // partnerOnboardingController.js:740
  ["Offre Partenaire Fondateur retirée", "Founding Partner Offer withdrawn", "تم سحب عرض الشريك المؤسس", "Oferta de Socio Fundador retirada", "创始合作伙伴优惠已撤销"],
  // partnerOnboardingController.js:740
  ["L'équipe VIT AUTO a retiré votre Offre Partenaire Fondateur. Motif : {0}. Vos annonces restent en ligne ; écrivez à contact@vit-auto.com pour en parler.", "The VIT AUTO team has withdrawn your Founding Partner Offer. Reason: {0}. Your listings stay online; write to contact@vit-auto.com to discuss it.", "سحب فريق VIT AUTO عرض الشريك المؤسس الخاص بك. السبب: {0}. تبقى إعلاناتك منشورة؛ راسلنا على contact@vit-auto.com للتحدث في الأمر.", "El equipo de VIT AUTO ha retirado su Oferta de Socio Fundador. Motivo: {0}. Sus anuncios siguen publicados; escriba a contact@vit-auto.com para hablarlo.", "VIT AUTO 团队已撤销您的创始合作伙伴优惠。原因：{0}。您的信息仍在线；如需沟通，请写信至 contact@vit-auto.com。"],
  // partnerVerificationController.js:262
  ["Votre dossier de vérification partenaire a été ouvert par l'équipe VIT AUTO.", "Your partner verification file has been opened by the VIT AUTO team.", "فتح فريق VIT AUTO ملف التحقق الخاص بك كشريك.", "El equipo de VIT AUTO ha abierto su expediente de verificación de socio.", "VIT AUTO 团队已开启您的合作伙伴核验档案。"],
  // partnerVerificationController.js:336
  ["Félicitations : tous vos critères de vérification sont validés.", "Congratulations: all your verification criteria are approved.", "تهانينا: تم اعتماد جميع معايير التحقق الخاصة بك.", "Enhorabuena: todos sus criterios de verificación están validados.", "恭喜：您的所有核验条件均已通过。"],
  // partnerVerificationController.js:338
  ["Critère validé : {0}.", "Criterion approved: {0}.", "تم اعتماد المعيار: {0}.", "Criterio validado: {0}.", "条件已通过：{0}。"],
  // reviewController.js:116
  ["Nouvel avis reçu ⭐", "New review received ⭐", "تقييم جديد ⭐", "Nueva opinión recibida ⭐", "收到新评价 ⭐"],
  // reviewController.js:116
  ["{0} a laissé un avis {1}/5 sur votre annonce.", "{0} left a {1}/5 review on your listing.", "ترك {0} تقييمًا {1}/5 على إعلانك.", "{0} ha dejado una opinión de {1}/5 sobre su anuncio.", "{0} 对您的信息给出了 {1}/5 的评价。"],
  // reviewController.js:118
  ["Nouvel avis sur votre agence ⭐", "New review of your agency ⭐", "تقييم جديد لوكالتك ⭐", "Nueva opinión sobre su agencia ⭐", "您的门店收到新评价 ⭐"],
  // reviewController.js:118
  ["{0} a laissé un avis {1}/5 sur votre agence.", "{0} left a {1}/5 review on your agency.", "ترك {0} تقييمًا {1}/5 على وكالتك.", "{0} ha dejado una opinión de {1}/5 sobre su agencia.", "{0} 对您的门店给出了 {1}/5 的评价。"],
  // serviceRequestController.js:188
  ["Votre demande \"{0}\" a été traitée.{1}{2}", "Your request \"{0}\" has been processed.{1}{2}", "تمت معالجة طلبك \"{0}\".{1}{2}", "Su solicitud \"{0}\" ha sido tramitada.{1}{2}", "您的请求“{0}”已处理。{1}{2}"],
  // teamController.js:116
  ["Accès VIT AUTO créé", "VIT AUTO access created", "تم إنشاء الوصول إلى VIT AUTO", "Acceso a VIT AUTO creado", "已创建 VIT AUTO 访问权限"],
  // vehicleController.js:366
  ["✅ Annonce approuvée et publiée !", "Listing approved and published!", "تمت الموافقة على الإعلان ونشره!", "¡Anuncio aprobado y publicado!", "信息已批准并发布！"],
  // vehicleController.js:366
  ["Votre annonce \"{0}\" est maintenant visible dans le catalogue. Score : {1}/100.", "Your listing \"{0}\" is now visible in the catalogue. Score: {1}/100.", "إعلانك \"{0}\" ظاهر الآن في الكتالوج. النتيجة: {1}/100.", "Su anuncio \"{0}\" ya es visible en el catálogo. Puntuación: {1}/100.", "您的信息“{0}”现已在目录中可见。评分：{1}/100。"],
  // vehicleController.js:371
  ["❌ Annonce non conforme", "Listing not compliant", "الإعلان غير مطابق", "Anuncio no conforme", "信息不合规"],
  // vehicleController.js:371
  ["Votre annonce \"{0}\" a été rejetée. Problèmes : {1}.", "Your listing \"{0}\" has been rejected. Issues: {1}.", "تم رفض إعلانك \"{0}\". المشاكل: {1}.", "Su anuncio \"{0}\" ha sido rechazado. Problemas: {1}.", "您的信息“{0}”已被拒绝。问题：{1}。"],
  // vehicleController.js:376
  ["⏳ Annonce en cours d'examen", "Listing under review", "الإعلان قيد المراجعة", "Anuncio en revisión", "信息审核中"],
  // vehicleController.js:376
  ["Votre annonce \"{0}\" est en cours de vérification. Score actuel : {1}/100.", "Your listing \"{0}\" is being checked. Current score: {1}/100.", "إعلانك \"{0}\" قيد التحقق. النتيجة الحالية: {1}/100.", "Su anuncio \"{0}\" está en verificación. Puntuación actual: {1}/100.", "您的信息“{0}”正在核查中。当前评分：{1}/100。"],
  // vehicleController.js:897
  ["Annonce en attente de correction", "Listing awaiting correction", "الإعلان بانتظار التصحيح", "Anuncio pendiente de corrección", "信息待修改"],
  // vehicleController.js:897
  ["Publication reprogrammée", "Publication rescheduled", "تمت إعادة جدولة النشر", "Publicación reprogramada", "发布已重新安排"],
  // vehicleController.js:897
  ["\"{0}\" ne sera pas publiée en l'état : {1}", "\"{0}\" will not be published as it is: {1}", "لن يُنشر \"{0}\" بحالته الحالية: {1}", "\"{0}\" no se publicará tal cual: {1}", "“{0}”无法按现状发布：{1}"],
  // vehicleController.js:897
  ["\"{0}\" paraîtra le {1}.", "\"{0}\" will be published on {1}.", "سيُنشر \"{0}\" في {1}.", "\"{0}\" se publicará el {1}.", "“{0}”将于 {1} 发布。"],
  // vehicleController.js:950
  ["Annonce approuvée ✅", "Listing approved ✅", "تمت الموافقة على الإعلان ✅", "Anuncio aprobado ✅", "信息已批准 ✅"],
  // vehicleController.js:950
  ["Annonce rejetée ❌", "Listing rejected ❌", "تم رفض الإعلان ❌", "Anuncio rechazado ❌", "信息被拒绝 ❌"],
  // vehicleController.js:950
  ["Votre annonce \"{0}\" est maintenant en ligne.", "Your listing \"{0}\" is now online.", "إعلانك \"{0}\" منشور الآن.", "Su anuncio \"{0}\" ya está publicado.", "您的信息“{0}”现已上线。"],
  // index.js:302
  ["🚗 Réservation créée", "Booking created", "تم إنشاء الحجز", "Reserva creada", "预订已创建"],
  // index.js:302
  ["Votre réservation {0} a été enregistrée. En attente de confirmation du partenaire.", "Your booking {0} has been recorded. Waiting for the partner's confirmation.", "تم تسجيل حجزك {0}. بانتظار تأكيد الشريك.", "Su reserva {0} ha sido registrada. A la espera de la confirmación del socio.", "您的预订 {0} 已登记，等待合作伙伴确认。"],
  // index.js:347
  ["✅ Réservation confirmée", "Booking confirmed", "تم تأكيد الحجز", "Reserva confirmada", "预订已确认"],
  // index.js:347
  ["Votre réservation {0} est confirmée.", "Your booking {0} is confirmed.", "تم تأكيد حجزك {0}.", "Su reserva {0} está confirmada.", "您的预订 {0} 已确认。"],
  // index.js:348
  ["🚗 Location en cours", "Rental in progress", "الإيجار جارٍ", "Alquiler en curso", "租赁进行中"],
  // index.js:348
  ["Votre réservation {0} est maintenant en cours.", "Your booking {0} is now in progress.", "حجزك {0} جارٍ الآن.", "Su reserva {0} está ahora en curso.", "您的预订 {0} 正在进行中。"],
  // index.js:349
  ["✅ Location terminée", "Rental completed", "انتهى الإيجار", "Alquiler terminado", "租赁已结束"],
  // index.js:349
  ["Votre réservation {0} est terminée. Merci !", "Your booking {0} is completed. Thank you!", "انتهى حجزك {0}. شكرًا لك!", "Su reserva {0} ha terminado. ¡Gracias!", "您的预订 {0} 已结束。谢谢！"],
  // index.js:350
  ["❌ Réservation annulée", "Booking cancelled", "تم إلغاء الحجز", "Reserva cancelada", "预订已取消"],
  // index.js:350
  ["Votre réservation {0} a été annulée.", "Your booking {0} has been cancelled.", "تم إلغاء حجزك {0}.", "Su reserva {0} ha sido cancelada.", "您的预订 {0} 已取消。"],
  // workers/ocr.worker.js:85
  ["✅ Identité vérifiée automatiquement", "Identity verified automatically", "تم التحقق من الهوية تلقائيًا", "Identidad verificada automáticamente", "身份已自动核验"],
  // workers/ocr.worker.js:85
  ["Votre dossier KYC a été validé. Vous pouvez effectuer des réservations.", "Your identity verification file has been approved. You can make bookings.", "تم اعتماد ملف التحقق من هويتك. يمكنك إجراء الحجوزات.", "Su expediente de identidad ha sido validado. Ya puede hacer reservas.", "您的身份核验材料已通过。您可以预订了。"],
  // bookingActionService.js:52
  ["📍 Livraison confirmée", "Delivery confirmed", "تم تأكيد التوصيل", "Entrega confirmada", "送车已确认"],
  // bookingActionService.js:52
  ["Votre véhicule (réservation {0}) sera livré à {1}{2}. Vous serez informé lorsqu'il sera en route.", "Your vehicle (booking {0}) will be delivered to {1}{2}. You will be told when it is on its way.", "سيتم توصيل مركبتك (الحجز {0}) إلى {1}{2}. سنُعلمك عندما تكون في الطريق.", "Su vehículo (reserva {0}) se entregará en {1}{2}. Le avisaremos cuando esté en camino.", "您的车辆（预订 {0}）将送至 {1}{2}。车辆出发时会通知您。"],
  // bookingActionService.js:174
  ["🔄 Alternative proposée", "Alternative proposed", "تم اقتراح بديل", "Alternativa propuesta", "已提供替代方案"],
  // bookingActionService.js:174
  ["Votre véhicule initial n'est plus disponible pour {0}. Le partenaire propose une alternative — consultez votre tableau de bord.", "Your original vehicle is no longer available for {0}. The partner proposes an alternative — check your dashboard.", "مركبتك الأصلية لم تعد متاحة لـ {0}. يقترح الشريك بديلًا — اطّلع على لوحة التحكم.", "Su vehículo inicial ya no está disponible para {0}. El socio propone una alternativa: consulte su panel.", "您原定的车辆在 {0} 已不可用。合作伙伴提供了替代方案——请查看控制面板。"],
  // bookingActionService.js:351
  ["📦 Véhicule livré", "Vehicle delivered", "تم توصيل المركبة", "Vehículo entregado", "车辆已送达"],
  // bookingActionService.js:351
  ["Votre véhicule (réservation {0}) a été livré.", "Your vehicle (booking {0}) has been delivered.", "تم توصيل مركبتك (الحجز {0}).", "Su vehículo (reserva {0}) ha sido entregado.", "您的车辆（预订 {0}）已送达。"],
  // chauffeur/intervenants.js:189
  ["🔄 Changement de chauffeur", "Change of driver", "تغيير السائق", "Cambio de conductor", "更换司机"],
  // chauffeur/intervenants.js:189
  ["Pour votre mission {0}, la société a confié la course à {1}{2}{3}. Si ce changement ne vous convient pas, vous pouvez annuler sans frais depuis votre espace.", "For your mission {0}, the company has assigned the trip to {1}{2}{3}. If this change does not suit you, you can cancel free of charge from your account.", "بالنسبة لمهمتك {0}، أسندت الشركة الرحلة إلى {1}{2}{3}. إذا لم يناسبك هذا التغيير، يمكنك الإلغاء مجانًا من حسابك.", "Para su misión {0}, la empresa ha asignado el trayecto a {1}{2}{3}. Si este cambio no le conviene, puede cancelar sin coste desde su espacio.", "对于您的任务 {0}，公司已将行程交给 {1}{2}{3}。如不接受此变更，您可以在个人空间免费取消。"],
  // validationPartenaire.js:172
  ["✅ Compte partenaire validé", "Partner account approved", "تم اعتماد حساب الشريك", "Cuenta de socio validada", "合作伙伴账户已通过"],
  // validationPartenaire.js:172
  ["Vos documents sont complets : votre compte est validé et votre profil chauffeur est en ligne.", "Your documents are complete: your account is approved and your driver profile is online.", "وثائقك مكتملة: تم اعتماد حسابك وملفك كسائق منشور.", "Sus documentos están completos: su cuenta está validada y su perfil de conductor está publicado.", "您的材料已齐全：账户已通过，司机资料已上线。"],
  // validationPartenaire.js:172
  ["Vos documents sont complets : votre compte partenaire est validé. Vous pouvez publier vos offres.", "Your documents are complete: your partner account is approved. You can publish your offers.", "وثائقك مكتملة: تم اعتماد حساب الشريك الخاص بك. يمكنك نشر عروضك.", "Sus documentos están completos: su cuenta de socio está validada. Ya puede publicar sus ofertas.", "您的材料已齐全：合作伙伴账户已通过。您可以发布您的服务了。"],
  // verificationRegistre.js:314
  ["Votre registre de commerce est vérifié : le badge « Entreprise vérifiée » s'affiche sur vos annonces.", "Your trade register is verified: the “Verified business” badge is shown on your listings.", "تم التحقق من سجلك التجاري: تظهر شارة «مقاولة موثّقة» على إعلاناتك.", "Su registro mercantil está verificado: la insignia «Empresa verificada» aparece en sus anuncios.", "您的商业登记已核验：您的信息上将显示“已认证企业”徽章。"],
  // bookingReminders.js:95
  ["🚗 Votre location commence bientôt", "Your rental starts soon", "يبدأ إيجارك قريبًا", "Su alquiler empieza pronto", "您的租赁即将开始"],
  // bookingReminders.js:145
  ["🧑‍✈️ Votre chauffeur arrive bientôt", "Your driver is arriving soon", "سائقك سيصل قريبًا", "Su conductor llega pronto", "您的司机即将到达"],
  // bookingReminders.js:149
  ["⏰ Mission dans moins de 3 h", "Mission in less than 3 h", "مهمة بعد أقل من 3 ساعات", "Misión en menos de 3 h", "任务将在 3 小时内开始"],
  // partnerResponseReminders.js:72
  ["⏰ Rappel — réservation en attente", "Reminder — booking awaiting your reply", "تذكير — حجز بانتظار ردك", "Recordatorio: reserva pendiente", "提醒——预订待回复"],
  // partnerResponseReminders.js:72
  ["Réservation {0} toujours en attente de votre réponse.", "Booking {0} is still awaiting your reply.", "الحجز {0} ما يزال بانتظار ردك.", "La reserva {0} sigue esperando su respuesta.", "预订 {0} 仍在等待您的回复。"],
  // partnerResponseReminders.js:85
  ["⏰ Dernier rappel — réservation en attente", "Last reminder — booking awaiting your reply", "تذكير أخير — حجز بانتظار ردك", "Último recordatorio: reserva pendiente", "最后提醒——预订待回复"],
  // partnerResponseReminders.js:85
  ["Réservation {0} expire dans {1} minutes sans réponse de votre part.", "Booking {0} expires in {1} minutes without a reply from you.", "ينتهي الحجز {0} خلال {1} دقيقة دون رد منك.", "La reserva {0} caduca en {1} minutos si no responde.", "预订 {0} 将在 {1} 分钟后因您未回复而失效。"],
  // partnerResponseReminders.js:113
  ["❌ Réservation expirée", "Booking expired", "انتهت صلاحية الحجز", "Reserva caducada", "预订已失效"],
  // partnerResponseReminders.js:113
  ["Votre réservation {0} a expiré faute de réponse du partenaire. Nous vous invitons à réserver un autre véhicule.", "Your booking {0} expired because the partner did not reply. We invite you to book another vehicle.", "انتهت صلاحية حجزك {0} لعدم رد الشريك. ندعوك إلى حجز مركبة أخرى.", "Su reserva {0} ha caducado porque el socio no respondió. Le invitamos a reservar otro vehículo.", "由于合作伙伴未回复，您的预订 {0} 已失效。欢迎您预订其他车辆。"],
  // publicationPlanifiee.js:45
  ["Annonce publiée ✅", "Listing published ✅", "تم نشر الإعلان ✅", "Anuncio publicado ✅", "信息已发布 ✅"],
  // publicationPlanifiee.js:45
  ["\"{0}\" est maintenant visible dans le catalogue.", "\"{0}\" is now visible in the catalogue.", "\"{0}\" ظاهر الآن في الكتالوج.", "\"{0}\" ya es visible en el catálogo.", "“{0}”现已在目录中可见。"],
  // ── Lot N2 : demandes d'essai, import-export, logistique, transit ──
  // ieTransactionController
  ["Rapport d'inspection requis", "Inspection report required", "تقرير الفحص مطلوب", "Informe de inspección requerido", "需要检验报告"],
  // ieTransactionController
  ["Avant l'expédition, fournissez un rapport d'inspection du véhicule (état réel constaté) — obligatoire pour cette transaction.", "Before shipping, provide a vehicle inspection report (actual condition observed) — required for this transaction.", "قبل الشحن، قدّم تقرير فحص للمركبة (الحالة الفعلية المعاينة) — إلزامي لهذه المعاملة.", "Antes del envío, aporte un informe de inspección del vehículo (estado real comprobado): obligatorio para esta transacción.", "发运前，请提供车辆检验报告（实际查验状况）——本交易必需。"],
  // ieTransactionController
  ["Nouveau dossier Import/Export assigné", "New Import/Export file assigned", "تم إسناد ملف استيراد/تصدير جديد", "Nuevo expediente de importación/exportación asignado", "已分配新的进出口档案"],
  // ieTransactionController
  ["Transaction {0} (destination : {1}) vous est confiée automatiquement.", "Transaction {0} (destination: {1}) has been assigned to you automatically.", "تم إسناد المعاملة {0} (الوجهة: {1}) إليك تلقائيًا.", "La transacción {0} (destino: {1}) se le ha asignado automáticamente.", "交易 {0}（目的地：{1}）已自动分配给您。"],
  // ieTransactionController
  ["Votre dossier est pris en charge", "Your file is being handled", "يتم التكفل بملفك", "Su expediente está en manos de un profesional", "您的档案已有专人负责"],
  // ieTransactionController
  ["{0} s'occupe désormais de la logistique de votre import.", "{0} is now handling the logistics of your import.", "يتولى {0} الآن لوجستيات استيرادك.", "{0} se encarga ahora de la logística de su importación.", "{0} 现负责您进口的物流事宜。"],
  // ieTransactionController
  ["Nouvelle réservation !", "New booking!", "حجز جديد!", "¡Nueva reserva!", "新预订！"],
  // ieTransactionController
  ["{0} {1} a réservé votre annonce \"{2}\".", "{0} {1} booked your listing \"{2}\".", "قام {0} {1} بحجز إعلانك \"{2}\".", "{0} {1} ha reservado su anuncio \"{2}\".", "{0} {1} 预订了您的信息“{2}”。"],
  // ieTransactionController
  ["Réservation envoyée !", "Booking sent!", "تم إرسال الحجز!", "¡Reserva enviada!", "预订已发送！"],
  // ieTransactionController
  ["Votre demande pour \"{0}\" a été transmise au fournisseur.{1}", "Your request for \"{0}\" has been sent to the supplier.{1}", "تم إرسال طلبك بخصوص \"{0}\" إلى المورّد.{1}", "Su solicitud para \"{0}\" se ha enviado al proveedor.{1}", "您对“{0}”的请求已转交供应商。{1}"],
  // ieTransactionController
  ["Achat direct !", "Direct purchase!", "شراء مباشر!", "¡Compra directa!", "直接购买！"],
  // ieTransactionController
  ["Un client a acheté directement votre annonce \"{0}\" au prix affiché. En attente de paiement.", "A customer bought your listing \"{0}\" directly at the listed price. Awaiting payment.", "اشترى عميل إعلانك \"{0}\" مباشرة بالسعر المعروض. في انتظار الدفع.", "Un cliente ha comprado directamente su anuncio \"{0}\" al precio indicado. Pendiente de pago.", "一位客户按标价直接购买了您的信息“{0}”。等待付款。"],
  // ieTransactionController
  ["Achat direct validé !", "Direct purchase approved!", "تم اعتماد الشراء المباشر!", "¡Compra directa validada!", "直接购买已确认！"],
  // ieTransactionController
  ["Achat direct transmis", "Direct purchase sent", "تم إرسال الشراء المباشر", "Compra directa transmitida", "直接购买已转交"],
  // ieTransactionController
  ["Votre achat pour \"{0}\" est validé — vous pouvez procéder au paiement.", "Your purchase of \"{0}\" is approved — you can proceed to payment.", "تم اعتماد شرائك لـ \"{0}\" — يمكنك المتابعة إلى الدفع.", "Su compra de \"{0}\" está validada: puede proceder al pago.", "您对“{0}”的购买已确认——可以进行付款。"],
  // ieTransactionController
  ["Votre achat pour \"{0}\" est transmis à l'exportateur — vous pouvez procéder au paiement.", "Your purchase of \"{0}\" has been sent to the exporter — you can proceed to payment.", "تم إرسال شرائك لـ \"{0}\" إلى المصدّر — يمكنك المتابعة إلى الدفع.", "Su compra de \"{0}\" se ha transmitido al exportador: puede proceder al pago.", "您对“{0}”的购买已转交出口商——可以进行付款。"],
  // ieTransactionController
  ["Achat direct refusé", "Direct purchase declined", "تم رفض الشراء المباشر", "Compra directa rechazada", "直接购买被拒绝"],
  // ieTransactionController
  ["Votre achat pour \"{0}\" n'a pas pu être validé.{1}", "Your purchase of \"{0}\" could not be approved.{1}", "تعذّر اعتماد شرائك لـ \"{0}\".{1}", "No se ha podido validar su compra de \"{0}\".{1}", "您对“{0}”的购买未能确认。{1}"],
  // ieTransactionController
  ["Réservation confirmée !", "Booking confirmed!", "تم تأكيد الحجز!", "¡Reserva confirmada!", "预订已确认！"],
  // ieTransactionController
  ["Le fournisseur a confirmé la disponibilité du véhicule. Vous pouvez maintenant échanger directement.", "The supplier has confirmed the vehicle is available. You can now talk directly.", "أكد المورّد توفر المركبة. يمكنكما الآن التواصل مباشرة.", "El proveedor ha confirmado la disponibilidad del vehículo. Ya pueden hablar directamente.", "供应商已确认车辆可供。您现在可以直接沟通。"],
  // ieTransactionController
  ["Inspection indépendante demandée", "Independent inspection requested", "تم طلب فحص مستقل", "Inspección independiente solicitada", "已申请独立检验"],
  // ieTransactionController
  ["Le client a demandé une inspection indépendante VIT AUTO.", "The customer requested an independent VIT AUTO inspection.", "طلب العميل فحصًا مستقلًا من VIT AUTO.", "El cliente ha solicitado una inspección independiente de VIT AUTO.", "客户申请了 VIT AUTO 独立检验。"],
  // ieTransactionController
  ["Rapport d'inspection disponible", "Inspection report available", "تقرير الفحص متاح", "Informe de inspección disponible", "检验报告已出"],
  // ieTransactionController
  ["L'inspection indépendante est terminée. Consultez le rapport dans votre espace.", "The independent inspection is complete. See the report in your account.", "اكتمل الفحص المستقل. اطّلع على التقرير في حسابك.", "La inspección independiente ha terminado. Consulte el informe en su espacio.", "独立检验已完成。请在您的账户中查看报告。"],
  // ieTransactionController
  ["Inspection terminée", "Inspection complete", "اكتمل الفحص", "Inspección terminada", "检验完成"],
  // ieTransactionController
  ["L'inspection indépendante du véhicule est terminée.", "The independent vehicle inspection is complete.", "اكتمل الفحص المستقل للمركبة.", "La inspección independiente del vehículo ha terminado.", "车辆独立检验已完成。"],
  // ieTransactionController
  ["Offre finale reçue !", "Final offer received!", "تم استلام العرض النهائي!", "¡Oferta final recibida!", "已收到最终报价！"],
  // ieTransactionController
  ["Le fournisseur vous a envoyé une offre finale de {0} {1}. Consultez-la pour valider.", "The supplier sent you a final offer of {0} {1}. Review it to approve.", "أرسل لك المورّد عرضًا نهائيًا بقيمة {0} {1}. اطّلع عليه للموافقة.", "El proveedor le ha enviado una oferta final de {0} {1}. Consúltela para validarla.", "供应商向您发送了 {0} {1} 的最终报价。请查看并确认。"],
  // ieTransactionController
  ["Offre acceptée !", "Offer accepted!", "تم قبول العرض!", "¡Oferta aceptada!", "报价已接受！"],
  // ieTransactionController
  ["Le client a accepté votre offre finale. En attente du paiement.", "The customer accepted your final offer. Awaiting payment.", "قبل العميل عرضك النهائي. في انتظار الدفع.", "El cliente ha aceptado su oferta final. Pendiente de pago.", "客户已接受您的最终报价。等待付款。"],
  // ieTransactionController
  ["Règlement déclaré par l'acheteur", "Payment declared by the buyer", "أعلن المشتري عن الدفع", "Pago declarado por el comprador", "买方已申报付款"],
  // ieTransactionController
  ["L'acheteur déclare vous avoir réglé directement. Vérifiez la réception sur votre compte, puis confirmez-la pour lancer la préparation de l'export.", "The buyer states they paid you directly. Check that it reached your account, then confirm it to start preparing the export.", "يصرّح المشتري بأنه دفع لك مباشرة. تحقق من وصول المبلغ إلى حسابك، ثم أكّد ذلك لبدء تجهيز التصدير.", "El comprador declara haberle pagado directamente. Compruebe la recepción en su cuenta y confírmela para iniciar la preparación de la exportación.", "买方声明已直接向您付款。请核实款项已到账，然后确认以开始准备出口。"],
  // ieTransactionController
  ["Réception confirmée par le vendeur", "Receipt confirmed by the seller", "أكد البائع الاستلام", "Recepción confirmada por el vendedor", "卖方已确认收款"],
  // ieTransactionController
  ["Le vendeur déclare avoir reçu votre règlement et prépare l'export.", "The seller states they received your payment and is preparing the export.", "يصرّح البائع بأنه استلم دفعتك ويجهّز التصدير.", "El vendedor declara haber recibido su pago y prepara la exportación.", "卖方声明已收到您的付款，正在准备出口。"],
  // ieTransactionController
  ["Documents en préparation", "Documents being prepared", "المستندات قيد التجهيز", "Documentos en preparación", "文件准备中"],
  // ieTransactionController
  ["Le fournisseur prépare les documents d'export. Vous pouvez suivre l'avancement.", "The supplier is preparing the export documents. You can follow the progress.", "يجهّز المورّد مستندات التصدير. يمكنك متابعة التقدم.", "El proveedor prepara los documentos de exportación. Puede seguir el avance.", "供应商正在准备出口文件。您可以跟踪进度。"],
  // ieTransactionController
  ["Véhicule expédié !", "Vehicle shipped!", "تم شحن المركبة!", "¡Vehículo enviado!", "车辆已发运！"],
  // ieTransactionController
  ["Mise à jour transport", "Shipping update", "تحديث النقل", "Actualización del transporte", "运输更新"],
  // ieTransactionController
  ["Le client a confirmé la réception du véhicule. La transaction est clôturée.", "The customer confirmed receipt of the vehicle. The transaction is closed.", "أكد العميل استلام المركبة. تم إغلاق المعاملة.", "El cliente ha confirmado la recepción del vehículo. La transacción está cerrada.", "客户已确认收到车辆。交易已结束。"],
  // ieTransactionController
  ["Nouvelle évaluation !", "New review!", "تقييم جديد!", "¡Nueva valoración!", "新评价！"],
  // ieTransactionController
  ["{0} vous a laissé une note de {1}/5.", "{0} gave you a rating of {1}/5.", "منحك {0} تقييم {1}/5.", "{0} le ha dejado una nota de {1}/5.", "{0} 给了您 {1}/5 的评分。"],
  // ieTransactionController
  ["Le fournisseur vous a laissé une note de {0}/5.", "The supplier gave you a rating of {0}/5.", "منحك المورّد تقييم {0}/5.", "El proveedor le ha dejado una nota de {0}/5.", "供应商给了您 {0}/5 的评分。"],
  // ieTransactionController
  ["Réservation refusée par le fournisseur", "Booking declined by the supplier", "رفض المورّد الحجز", "Reserva rechazada por el proveedor", "供应商拒绝了预订"],
  // ieTransactionController
  ["Transaction annulée", "Transaction cancelled", "تم إلغاء المعاملة", "Transacción cancelada", "交易已取消"],
  // ieTransactionController
  ["La transaction a été annulée.{0}", "The transaction has been cancelled.{0}", "تم إلغاء المعاملة.{0}", "La transacción ha sido cancelada.{0}", "交易已取消。{0}"],
  // ieTransactionController
  ["Votre dossier a été réassigné", "Your file has been reassigned", "تمت إعادة إسناد ملفك", "Su expediente ha sido reasignado", "您的档案已重新分配"],
  // importExportController
  ["Import / Export", "Import / Export", "استيراد / تصدير", "Importación / Exportación", "进出口"],
  // importExportController
  ["Candidature importateur approuvée !", "Importer application approved!", "تمت الموافقة على طلب المستورد!", "¡Solicitud de importador aprobada!", "进口商申请已批准！"],
  // importExportController
  ["Candidature importateur refusée", "Importer application declined", "تم رفض طلب المستورد", "Solicitud de importador rechazada", "进口商申请被拒绝"],
  // importExportController
  ["Félicitations ! Votre profil importateur a été vérifié. Vous pouvez maintenant publier des annonces import/export.", "Congratulations! Your importer profile has been verified. You can now publish import/export listings.", "تهانينا! تم التحقق من ملفك كمستورد. يمكنك الآن نشر إعلانات الاستيراد/التصدير.", "¡Enhorabuena! Su perfil de importador ha sido verificado. Ya puede publicar anuncios de importación/exportación.", "恭喜！您的进口商资料已通过验证。您现在可以发布进出口信息。"],
  // importExportController
  ["Votre candidature a été refusée.{0}", "Your application has been declined.{0}", "تم رفض طلبك.{0}", "Su solicitud ha sido rechazada.{0}", "您的申请被拒绝。{0}"],
  // importExportController
  ["Annonce import/export publiée !", "Import/export listing published!", "تم نشر إعلان الاستيراد/التصدير!", "¡Anuncio de importación/exportación publicado!", "进出口信息已发布！"],
  // importExportController
  ["Annonce import/export archivée", "Import/export listing archived", "تمت أرشفة إعلان الاستيراد/التصدير", "Anuncio de importación/exportación archivado", "进出口信息已归档"],
  // importExportController
  ["Annonce import/export refusée", "Import/export listing declined", "تم رفض إعلان الاستيراد/التصدير", "Anuncio de importación/exportación rechazado", "进出口信息被拒绝"],
  // importExportController
  ["Votre annonce \"{0}\" est maintenant publiée sur VIT AUTO.", "Your listing \"{0}\" is now published on VIT AUTO.", "إعلانك \"{0}\" منشور الآن على VIT AUTO.", "Su anuncio \"{0}\" ya está publicado en VIT AUTO.", "您的信息“{0}”现已在 VIT AUTO 发布。"],
  // importExportController
  ["Votre annonce \"{0}\" a été retirée du catalogue.{1}", "Your listing \"{0}\" has been removed from the catalogue.{1}", "تمت إزالة إعلانك \"{0}\" من الكتالوج.{1}", "Su anuncio \"{0}\" ha sido retirado del catálogo.{1}", "您的信息“{0}”已从目录中撤下。{1}"],
  // importExportController
  ["Votre annonce \"{0}\" a été refusée.{1}", "Your listing \"{0}\" has been declined.{1}", "تم رفض إعلانك \"{0}\".{1}", "Su anuncio \"{0}\" ha sido rechazado.{1}", "您的信息“{0}”被拒绝。{1}"],
  // dossierImportController
  ["Import {0} annulé", "Import {0} cancelled", "تم إلغاء الاستيراد {0}", "Importación {0} cancelada", "进口 {0} 已取消"],
  // dossierImportController
  ["Assurance transport — {0}", "Transport insurance — {0}", "تأمين النقل — {0}", "Seguro de transporte — {0}", "运输保险 — {0}"],
  // dossierImportController
  ["Proposition : {0} {1} ({2}). Acceptez-la depuis votre dossier.", "Quote: {0} {1} ({2}). Accept it from your file.", "العرض: {0} {1} ({2}). اقبله من ملفك.", "Propuesta: {0} {1} ({2}). Acéptela desde su expediente.", "报价：{0} {1}（{2}）。请在您的档案中接受。"],
  // dossierImportController
  ["Véhicule assuré — {0}", "Vehicle insured — {0}", "المركبة مؤمَّنة — {0}", "Vehículo asegurado — {0}", "车辆已投保 — {0}"],
  // dossierImportController
  ["Police n° {0}. L'attestation sera jointe à vos documents.", "Policy no. {0}. The certificate will be added to your documents.", "رقم البوليصة {0}. ستُرفق الشهادة بمستنداتك.", "Póliza n.º {0}. El certificado se adjuntará a sus documentos.", "保单号 {0}。保险证明将附在您的文件中。"],
  // dossierImportController
  ["Financement — {0}", "Financing — {0}", "التمويل — {0}", "Financiación — {0}", "融资 — {0}"],
  // dossierImportController
  ["Votre demande de financement est à l'étude.", "Your financing request is under review.", "طلب التمويل الخاص بك قيد الدراسة.", "Su solicitud de financiación está en estudio.", "您的融资申请正在审核中。"],
  // dossierImportController
  ["Financement accordé — {0}", "Financing granted — {0}", "تمت الموافقة على التمويل — {0}", "Financiación concedida — {0}", "融资已获批 — {0}"],
  // dossierImportService
  ["Dossier d'import {0} ouvert", "Import file {0} opened", "تم فتح ملف الاستيراد {0}", "Expediente de importación {0} abierto", "进口档案 {0} 已开立"],
  // dossierImportService
  ["Votre demande est enregistrée. Suivez chaque étape de votre importation depuis « Mes importations ».", "Your request is registered. Follow each step of your import from “My imports”.", "تم تسجيل طلبك. تابع كل مرحلة من استيرادك من «وارداتي».", "Su solicitud está registrada. Siga cada etapa de su importación desde «Mis importaciones».", "您的申请已登记。请在“我的进口”中跟踪进口的每一步。"],
  // import.worker
  ["Évaluez votre expérience", "Rate your experience", "قيّم تجربتك", "Valore su experiencia", "评价您的体验"],
  // import.worker
  ["Votre transaction est terminée. Partagez votre avis sur le vendeur/partenaire.", "Your transaction is complete. Share your review of the seller/partner.", "اكتملت معاملتك. شارك رأيك في البائع/الشريك.", "Su transacción ha terminado. Comparta su opinión sobre el vendedor/socio.", "您的交易已完成。请分享您对卖方/合作伙伴的评价。"],
  // import.worker
  ["Évaluez l'acheteur", "Rate the buyer", "قيّم المشتري", "Valore al comprador", "评价买方"],
  // import.worker
  ["La transaction est clôturée. Évaluez l'acheteur pour améliorer la communauté.", "The transaction is closed. Rate the buyer to help the community.", "تم إغلاق المعاملة. قيّم المشتري لتحسين المجتمع.", "La transacción está cerrada. Valore al comprador para mejorar la comunidad.", "交易已结束。请评价买方，共建更好的社区。"],
  // transitController
  ["Invitation à la zone Transit VIT AUTO", "Invitation to the VIT AUTO Transit area", "دعوة إلى منطقة العبور في VIT AUTO", "Invitación a la zona Tránsito de VIT AUTO", "VIT AUTO 转运专区邀请"],
  // transitController
  ["VIT AUTO vous invite à rejoindre son réseau de prestataires logistiques pour suivre les importations qui vous sont confiées. Le lien ci-dessous est personnel et valable 7 jours.", "VIT AUTO invites you to join its network of logistics providers to follow the imports entrusted to you. The link below is personal and valid for 7 days.", "تدعوك VIT AUTO للانضمام إلى شبكة مقدّمي الخدمات اللوجستية لمتابعة الواردات المسندة إليك. الرابط أدناه شخصي وصالح لمدة 7 أيام.", "VIT AUTO le invita a unirse a su red de proveedores logísticos para seguir las importaciones que se le confíen. El enlace de abajo es personal y válido durante 7 días.", "VIT AUTO 邀请您加入其物流服务商网络，以跟踪委托给您的进口业务。下方链接为个人专用，有效期 7 天。"],
  // transitController
  ["Nouveau dossier d'import confié", "New import file assigned", "تم إسناد ملف استيراد جديد", "Nuevo expediente de importación asignado", "已委托新的进口档案"],
  // transitController
  ["{0} — {1}. Suivez-le depuis votre espace transit.", "{0} — {1}. Follow it from your transit area.", "{0} — {1}. تابعه من مساحة العبور الخاصة بك.", "{0} — {1}. Sígalo desde su espacio de tránsito.", "{0} — {1}。请在您的转运空间中跟踪。"],
  // transitController
  ["Import {0} : inspection réalisée", "Import {0}: inspection done", "الاستيراد {0}: تم الفحص", "Importación {0}: inspección realizada", "进口 {0}：检验已完成"],
  // logistiqueController
  ["Transport organisé pour votre commande", "Transport arranged for your order", "تم تنظيم النقل لطلبك", "Transporte organizado para su pedido", "已为您的订单安排运输"],
  // logistiqueController
  ["Demande de transport reçue", "Transport request received", "تم استلام طلب النقل", "Solicitud de transporte recibida", "已收到运输申请"],
  // logistiqueController
  ["{0} — {1} → {2}. VIT AUTO l'examine et consultera des prestataires adaptés.", "{0} — {1} → {2}. VIT AUTO is reviewing it and will consult suitable providers.", "{0} — {1} → {2}. تدرسه VIT AUTO وستستشير مقدّمي خدمات مناسبين.", "{0} — {1} → {2}. VIT AUTO la estudia y consultará a proveedores adecuados.", "{0} — {1} → {2}。VIT AUTO 正在审核，并将咨询合适的服务商。"],
  // logistiqueController
  ["Votre devis a été accepté", "Your quote has been accepted", "تم قبول عرض السعر الخاص بك", "Su presupuesto ha sido aceptado", "您的报价已被接受"],
  // logistiqueController
  ["{0} : confirmez la commande depuis votre espace.", "{0}: confirm the order from your account.", "{0}: أكّد الطلب من حسابك.", "{0}: confirme el pedido desde su espacio.", "{0}：请在您的账户中确认订单。"],
  // logistiqueController
  ["Demande annulée par le client", "Request cancelled by the customer", "ألغى العميل الطلب", "Solicitud cancelada por el cliente", "客户已取消申请"],
  // logistiqueController
  ["Réception confirmée", "Receipt confirmed", "تم تأكيد الاستلام", "Recepción confirmada", "已确认收货"],
  // logistiqueController
  ["{0} est clôturée.", "{0} is closed.", "تم إغلاق {0}.", "{0} está cerrada.", "{0} 已结束。"],
  // logistiqueController
  ["Un devis a été actualisé", "A quote has been updated", "تم تحديث عرض سعر", "Se ha actualizado un presupuesto", "一份报价已更新"],
  // logistiqueController
  ["Nouveau devis logistique", "New logistics quote", "عرض سعر لوجستي جديد", "Nuevo presupuesto logístico", "新的物流报价"],
  // logistiqueController
  ["Informations d'enlèvement confirmées", "Pickup details confirmed", "تم تأكيد معلومات الاستلام", "Datos de recogida confirmados", "提货信息已确认"],
  // logistiqueController
  ["Enlèvement confirmé par l'exportateur", "Pickup confirmed by the exporter", "أكد المصدّر الاستلام", "Recogida confirmada por el exportador", "出口商已确认提货"],
  // logistiqueController
  ["Nouvelle demande logistique", "New logistics request", "طلب لوجستي جديد", "Nueva solicitud logística", "新的物流申请"],
  // salesLeadService
  ["Demande d'essai reçue", "Test drive request received", "تم استلام طلب التجربة", "Solicitud de prueba recibida", "已收到试驾申请"],
  // salesLeadService
  ["Votre demande {0} pour {1} est enregistrée. Le vendeur vous répond rapidement — suivez votre rendez-vous depuis votre espace.", "Your request {0} for {1} is registered. The seller will reply quickly — follow your appointment from your account.", "تم تسجيل طلبك {0} بخصوص {1}. سيرد عليك البائع سريعًا — تابع موعدك من حسابك.", "Su solicitud {0} para {1} está registrada. El vendedor le responderá enseguida: siga su cita desde su espacio.", "您对 {1} 的申请 {0} 已登记。卖方将尽快回复——请在您的账户中跟踪预约。"],
  // salesLeadService
  ["Nouvelle demande d'essai VIT AUTO", "New VIT AUTO test drive request", "طلب تجربة جديد من VIT AUTO", "Nueva solicitud de prueba VIT AUTO", "新的 VIT AUTO 试驾申请"],
  // salesLeadService
  ["Le vendeur va vous rappeler", "The seller will call you back", "سيعاود البائع الاتصال بك", "El vendedor le llamará", "卖方将给您回电"],
  // salesLeadService
  ["{0} — le vendeur a bien reçu votre demande et vous contacte au {1}.", "{0} — the seller has received your request and will contact you at {1}.", "{0} — استلم البائع طلبك وسيتصل بك على {1}.", "{0} — el vendedor ha recibido su solicitud y le contactará en el {1}.", "{0} — 卖方已收到您的申请，将通过 {1} 与您联系。"],
  // salesLeadService
  ["Votre essai est confirmé", "Your test drive is confirmed", "تم تأكيد تجربتك", "Su prueba está confirmada", "您的试驾已确认"],
  // salesLeadService
  ["{0} — {1}.{2} Retrouvez tous les détails et le contact du service client dans votre espace.", "{0} — {1}.{2} Find all the details and customer service contact in your account.", "{0} — {1}.{2} تجد كل التفاصيل وجهة اتصال خدمة العملاء في حسابك.", "{0} — {1}.{2} Encuentre todos los detalles y el contacto del servicio de atención al cliente en su espacio.", "{0} — {1}。{2} 所有详情及客服联系方式请见您的账户。"],
  // salesLeadService
  ["Le vendeur vous propose un nouveau créneau", "The seller suggests a new slot", "يقترح عليك البائع موعدًا جديدًا", "El vendedor le propone una nueva franja", "卖方为您提议新时段"],
  // salesLeadService
  ["Pour {0} : {1}. Acceptez ou choisissez un autre créneau depuis votre espace.", "For {0}: {1}. Accept or choose another slot from your account.", "بخصوص {0}: {1}. اقبل أو اختر موعدًا آخر من حسابك.", "Para {0}: {1}. Acepte o elija otra franja desde su espacio.", "关于 {0}：{1}。请在您的账户中接受或选择其他时段。"],
  // salesLeadService
  ["Créneau accepté par le client", "Slot accepted by the customer", "قبل العميل الموعد", "Franja aceptada por el cliente", "客户已接受时段"],
  // salesLeadService
  ["{0} — {1} a accepté le {2} pour {3}.", "{0} — {1} accepted {2} for {3}.", "{0} — قبل {1} موعد {2} بخصوص {3}.", "{0} — {1} ha aceptado el {2} para {3}.", "{0} — {1} 已接受 {2}，车辆：{3}。"],
  // salesLeadService
  ["Essai non disponible", "Test drive unavailable", "التجربة غير متاحة", "Prueba no disponible", "无法试驾"],
  // salesLeadService
  ["Le vendeur ne peut pas honorer votre demande pour {0} ({1}). Découvrez d'autres véhicules similaires sur VIT AUTO.", "The seller cannot fulfil your request for {0} ({1}). Discover other similar vehicles on VIT AUTO.", "لا يستطيع البائع تلبية طلبك بخصوص {0} ({1}). اكتشف مركبات مشابهة أخرى على VIT AUTO.", "El vendedor no puede atender su solicitud para {0} ({1}). Descubra otros vehículos similares en VIT AUTO.", "卖方无法满足您对 {0} 的申请（{1}）。在 VIT AUTO 上发现其他类似车辆。"],
  // salesLeadService
  ["Demande d'essai annulée", "Test drive request cancelled", "تم إلغاء طلب التجربة", "Solicitud de prueba cancelada", "试驾申请已取消"],
  // salesLeadService
  ["{0} — {1} a annulé sa demande pour {2}.", "{0} — {1} cancelled their request for {2}.", "{0} — ألغى {1} طلبه بخصوص {2}.", "{0} — {1} ha cancelado su solicitud para {2}.", "{0} — {1} 取消了对 {2} 的申请。"],
  // salesLeadService
  ["Votre essai est reporté", "Your test drive has been rescheduled", "تم تأجيل تجربتك", "Su prueba se ha aplazado", "您的试驾已改期"],
  // salesLeadService
  ["{0} — nouvelle date : {1}.", "{0} — new date: {1}.", "{0} — الموعد الجديد: {1}.", "{0} — nueva fecha: {1}.", "{0} — 新日期：{1}。"],
  // salesLeadService
  ["Nous ne vous avons pas vu à l'essai", "We didn't see you at the test drive", "لم نرك في موعد التجربة", "No le vimos en la prueba", "试驾时未见到您"],
  // salesLeadService
  ["Le vendeur signale que l'essai de {0} n'a pas eu lieu. Souhaitez-vous reprogrammer ? Répondez depuis votre espace.", "The seller reports that the test drive of {0} did not take place. Would you like to reschedule? Reply from your account.", "يفيد البائع بأن تجربة {0} لم تتم. هل ترغب في إعادة الجدولة؟ ردّ من حسابك.", "El vendedor indica que la prueba de {0} no se realizó. ¿Desea reprogramarla? Responda desde su espacio.", "卖方反馈 {0} 的试驾未进行。您想重新安排吗？请在您的账户中回复。"],
  // salesLeadService
  ["Comment s'est passé votre essai ?", "How was your test drive?", "كيف كانت تجربتك؟", "¿Qué tal fue su prueba?", "您的试驾体验如何？"],
  // salesLeadService
  ["Nous espérons que votre essai de {0} s'est bien passé. Souhaitez-vous poursuivre votre projet d'achat ? Répondez en un clic depuis votre espace.", "We hope your test drive of {0} went well. Would you like to go ahead with your purchase? Reply in one click from your account.", "نأمل أن تكون تجربة {0} قد مرّت بشكل جيد. هل ترغب في متابعة مشروع الشراء؟ ردّ بنقرة واحدة من حسابك.", "Esperamos que su prueba de {0} haya ido bien. ¿Desea seguir con su proyecto de compra? Responda con un clic desde su espacio.", "希望您对 {0} 的试驾一切顺利。您想继续购车计划吗？在您的账户中一键回复。"],
  // salesLeadService
  ["Le client souhaite poursuivre son projet d'achat", "The customer wants to go ahead with the purchase", "يرغب العميل في متابعة مشروع الشراء", "El cliente desea seguir con su proyecto de compra", "客户希望继续购车计划"],
  // salesLeadService
  ["{0} — {1} ({2}) a effectué l'essai et souhaite poursuivre. Contactez-le pour la suite : négociation, offre, financement.", "{0} — {1} ({2}) did the test drive and wants to go ahead. Contact them for next steps: negotiation, offer, financing.", "{0} — أجرى {1} ({2}) التجربة ويرغب في المتابعة. تواصل معه للخطوات التالية: تفاوض، عرض، تمويل.", "{0} — {1} ({2}) ha realizado la prueba y desea seguir. Contáctele para continuar: negociación, oferta, financiación.", "{0} — {1}（{2}）已完成试驾并希望继续。请联系对方商谈后续：议价、报价、融资。"],
  // salesLeadService
  ["Le client souhaite faire une offre", "The customer wants to make an offer", "يرغب العميل في تقديم عرض", "El cliente desea hacer una oferta", "客户希望出价"],
  // salesLeadService
  ["{0} — {1} souhaite faire une offre sur {2}. Contactez-le pour négocier.", "{0} — {1} wants to make an offer on {2}. Contact them to negotiate.", "{0} — يرغب {1} في تقديم عرض على {2}. تواصل معه للتفاوض.", "{0} — {1} desea hacer una oferta por {2}. Contáctele para negociar.", "{0} — {1} 希望对 {2} 出价。请联系对方议价。"],
  // salesLeadService
  ["Client non intéressé", "Customer not interested", "العميل غير مهتم", "Cliente no interesado", "客户不感兴趣"],
  // salesLeadService
  ["{0} — {1} ne souhaite plus poursuivre pour {2}.", "{0} — {1} no longer wishes to go ahead with {2}.", "{0} — لم يعد {1} يرغب في المتابعة بخصوص {2}.", "{0} — {1} ya no desea seguir con {2}.", "{0} — {1} 不再希望继续 {2}。"],
  // salesLeadService
  ["Véhicule plus disponible", "Vehicle no longer available", "المركبة لم تعد متاحة", "Vehículo ya no disponible", "车辆已不可售"],
  // salesLeadService
  ["{0} vient d'être vendu. Découvrez d'autres véhicules similaires sur VIT AUTO.", "{0} has just been sold. Discover other similar vehicles on VIT AUTO.", "تم بيع {0} للتو. اكتشف مركبات مشابهة أخرى على VIT AUTO.", "{0} acaba de venderse. Descubra otros vehículos similares en VIT AUTO.", "{0} 刚刚售出。在 VIT AUTO 上发现其他类似车辆。"],
  // salesLeadService
  ["Vente confirmée", "Sale confirmed", "تم تأكيد البيع", "Venta confirmada", "销售已确认"],
  // salesLeadService
  ["{0} — {1} : vente confirmée par VIT AUTO. Commission : {2} ({3} % du prix final).", "{0} — {1}: sale confirmed by VIT AUTO. Commission: {2} ({3}% of the final price).", "{0} — {1}: أكدت VIT AUTO البيع. العمولة: {2} ({3}% من السعر النهائي).", "{0} — {1}: venta confirmada por VIT AUTO. Comisión: {2} ({3} % del precio final).", "{0} — {1}：VIT AUTO 已确认销售。佣金：{2}（最终价格的 {3}%）。"],
  // salesLeadService
  ["Félicitations pour votre achat", "Congratulations on your purchase", "تهانينا على شرائك", "Enhorabuena por su compra", "恭喜您购车成功"],
  // salesLeadService
  ["Votre projet {0} est conclu. Merci d'avoir choisi VIT AUTO.", "Your purchase {0} is complete. Thank you for choosing VIT AUTO.", "اكتمل مشروعك {0}. شكرًا لاختيارك VIT AUTO.", "Su proyecto {0} se ha cerrado. Gracias por elegir VIT AUTO.", "您的购车计划 {0} 已完成。感谢您选择 VIT AUTO。"],
  // salesLeadService
  ["Vente non confirmée", "Sale not confirmed", "لم يتم تأكيد البيع", "Venta no confirmada", "销售未确认"],
  // salesLeadService
  ["{0} — la déclaration de vente n'a pas été confirmée{1}. Le dossier reste en négociation.", "{0} — the sale declaration was not confirmed{1}. The file remains under negotiation.", "{0} — لم يتم تأكيد إعلان البيع{1}. يبقى الملف قيد التفاوض.", "{0} — la declaración de venta no se ha confirmado{1}. El expediente sigue en negociación.", "{0} — 销售申报未获确认{1}。档案仍在议价中。"],
  // salesLeadScheduler
  ["Rappel — demande d'essai en attente", "Reminder — test drive request pending", "تذكير — طلب تجربة قيد الانتظار", "Recordatorio — solicitud de prueba pendiente", "提醒 — 试驾申请待处理"],
  // salesLeadScheduler
  ["{0} — {1} : {2} attend votre réponse. Un client répondu vite est un client qui vient.", "{0} — {1}: {2} is waiting for your reply. A customer answered quickly is a customer who comes.", "{0} — {1}: ينتظر {2} ردّك. العميل الذي يُردّ عليه بسرعة هو عميل يحضر.", "{0} — {1}: {2} espera su respuesta. Un cliente al que se responde rápido es un cliente que viene.", "{0} — {1}：{2} 正在等待您的回复。回复越快，客户越会到场。"],
  // salesLeadScheduler
  ["Demande d'essai toujours sans réponse", "Test drive request still unanswered", "طلب التجربة ما زال دون رد", "Solicitud de prueba aún sin respuesta", "试驾申请仍未回复"],
  // salesLeadScheduler
  ["{0} — {1} : {2} attend votre réponse depuis {3} h. Sans action, VIT AUTO prendra le relais.", "{0} — {1}: {2} has been waiting for your reply for {3} h. Without action, VIT AUTO will take over.", "{0} — {1}: ينتظر {2} ردّك منذ {3} ساعة. بدون إجراء، ستتولى VIT AUTO الأمر.", "{0} — {1}: {2} espera su respuesta desde hace {3} h. Sin acción, VIT AUTO tomará el relevo.", "{0} — {1}：{2} 已等待您的回复 {3} 小时。若无操作，VIT AUTO 将接手。"],
  // salesLeadScheduler
  ["Quel est le résultat de cette demande ?", "What is the outcome of this request?", "ما نتيجة هذا الطلب؟", "¿Cuál es el resultado de esta solicitud?", "此申请的结果如何？"],
  // salesLeadScheduler
  ["{0} — {1} avec {2} : essai réalisé, client absent, reporté, intéressé, négociation, vente conclue… Mettez à jour le dossier en un clic.", "{0} — {1} with {2}: test drive done, customer absent, rescheduled, interested, negotiation, sale closed… Update the file in one click.", "{0} — {1} مع {2}: تمت التجربة، العميل غائب، مؤجل، مهتم، تفاوض، تم البيع… حدّث الملف بنقرة واحدة.", "{0} — {1} con {2}: prueba realizada, cliente ausente, aplazada, interesado, negociación, venta cerrada… Actualice el expediente con un clic.", "{0} — {1}，客户 {2}：已试驾、客户缺席、改期、有意向、议价、已成交……一键更新档案。"],
  // salesLeadScheduler
  ["Rappel — résultat de l'essai", "Reminder — test drive outcome", "تذكير — نتيجة التجربة", "Recordatorio — resultado de la prueba", "提醒 — 试驾结果"],
  // salesLeadScheduler
  ["{0} — {1} : indiquez le résultat de l'essai avec {2}.", "{0} — {1}: enter the outcome of the test drive with {2}.", "{0} — {1}: أدخل نتيجة التجربة مع {2}.", "{0} — {1}: indique el resultado de la prueba con {2}.", "{0} — {1}：请填写与 {2} 的试驾结果。"],
  // salesLeadScheduler
  ["Demande d'essai clôturée", "Test drive request closed", "تم إغلاق طلب التجربة", "Solicitud de prueba cerrada", "试驾申请已关闭"],
  // salesLeadScheduler
  ["Le vendeur n'a pas donné suite à votre demande pour {0}. Nous en sommes désolés — d'autres véhicules vous attendent sur VIT AUTO.", "The seller did not follow up on your request for {0}. We are sorry — other vehicles are waiting for you on VIT AUTO.", "لم يتابع البائع طلبك بخصوص {0}. نأسف لذلك — مركبات أخرى بانتظارك على VIT AUTO.", "El vendedor no ha dado curso a su solicitud para {0}. Lo sentimos: otros vehículos le esperan en VIT AUTO.", "卖方未跟进您对 {0} 的申请。我们深表歉意——VIT AUTO 上还有其他车辆等着您。"],
  // ieTransactionController
  ["Votre véhicule est en route ! {0}", "Your vehicle is on its way! {0}", "مركبتك في الطريق! {0}", "¡Su vehículo está en camino! {0}", "您的车辆已在途中！{0}"],
  // salesLeadService
  ["{0} — {1} : {2} ({3}) {4}. Répondez sous 2 h : Accepter, proposer un autre créneau ou refuser.", "{0} — {1}: {2} ({3}) {4}. Reply within 2 h: Accept, suggest another slot or decline.", "{0} — {1}: {2} ({3}) {4}. ردّ خلال ساعتين: قبول أو اقتراح موعد آخر أو رفض.", "{0} — {1}: {2} ({3}) {4}. Responda en 2 h: Aceptar, proponer otra franja o rechazar.", "{0} — {1}：{2}（{3}）{4}。请在 2 小时内回复：接受、提议其他时段或拒绝。"],
  // ── Lot N3 : finance, réclamations, abonnements, support, stocks, relances ──
  // pmsController
  ["Devis accepté", "Quote accepted", "تم قبول عرض السعر", "Presupuesto aceptado", "报价已接受"],
  // pmsController
  ["Devis refusé", "Quote declined", "تم رفض عرض السعر", "Presupuesto rechazado", "报价被拒绝"],
  // pmsController
  ["{0} a accepté le devis {1}.", "{0} accepted quote {1}.", "قبل {0} عرض السعر {1}.", "{0} ha aceptado el presupuesto {1}.", "{0} 已接受报价 {1}。"],
  // pmsController
  ["{0} a refusé le devis {1}.", "{0} declined quote {1}.", "رفض {0} عرض السعر {1}.", "{0} ha rechazado el presupuesto {1}.", "{0} 已拒绝报价 {1}。"],
  // serviceInvoiceController
  ["Récapitulatif de prestation disponible", "Service summary available", "ملخص الخدمة متاح", "Resumen de servicio disponible", "服务摘要已出"],
  // serviceInvoiceController
  ["Récapitulatif {0} pour la commande {1} — commission due à VIT AUTO : {2} {3}, reportée sur votre facture mensuelle.", "Summary {0} for order {1} — commission due to VIT AUTO: {2} {3}, carried over to your monthly invoice.", "الملخص {0} للطلب {1} — العمولة المستحقة لـ VIT AUTO: {2} {3}، تُضاف إلى فاتورتك الشهرية.", "Resumen {0} del pedido {1} — comisión debida a VIT AUTO: {2} {3}, trasladada a su factura mensual.", "订单 {1} 的摘要 {0} — 应付 VIT AUTO 的佣金：{2} {3}，计入您的月度发票。"],
  // subscriptionController
  ["Votre plan est actif", "Your plan is active", "خطتك مفعّلة", "Su plan está activo", "您的方案已生效"],
  // subscriptionController
  ["Le plan « {0} » est actif jusqu'au {1}{2} : classement prioritaire, mises en avant incluses, statistiques et assistance prioritaire.", "The “{0}” plan is active until {1}{2}: priority ranking, featured placements included, statistics and priority support.", "خطة «{0}» مفعّلة حتى {1}{2}: ترتيب ذو أولوية، إبرازات مشمولة، إحصاءات ودعم ذو أولوية.", "El plan «{0}» está activo hasta el {1}{2}: posicionamiento prioritario, destacados incluidos, estadísticas y asistencia prioritaria.", "“{0}”方案有效期至 {1}{2}：优先排名、含推广位、统计数据及优先支持。"],
  // subscriptionController
  ["Mise en avant active", "Featured placement active", "الإبراز مفعّل", "Destacado activo", "推广已生效"],
  // subscriptionController
  ["Votre mise en avant {0} est active jusqu'au {1}.", "Your featured placement {0} is active until {1}.", "إبرازك {0} مفعّل حتى {1}.", "Su destacado {0} está activo hasta el {1}.", "您的推广 {0} 有效期至 {1}。"],
  // services/miseEnAvant — bilan de fin (lot F3b)
  ["Bilan de votre mise en avant", "Your featured placement report", "حصيلة إبرازك", "Balance de su destacado", "您的推广报告"],
  ["Votre mise en avant {0} de « {1} » est terminée. Visites de l'annonce : {2} ; affichages en place sponsorisée : {3} ; demandes reçues : {4} ({5} sur la même durée juste avant). Détail dans Mon espace › Statistiques.",
    "Your featured placement {0} for “{1}” has ended. Listing visits: {2}; sponsored impressions: {3}; requests received: {4} ({5} over the same period just before). Details in My space › Statistics.",
    "انتهى إبرازك {0} لـ «{1}». زيارات الإعلان: {2}؛ الظهور في موضع مموَّل: {3}؛ الطلبات المستلمة: {4} ({5} خلال المدة نفسها قبل ذلك مباشرة). التفاصيل في مساحتي › الإحصاءات.",
    "Su destacado {0} de «{1}» ha terminado. Visitas del anuncio: {2}; impresiones patrocinadas: {3}; solicitudes recibidas: {4} ({5} en el mismo periodo justo antes). Detalle en Mi espacio › Estadísticas.",
    "您对“{1}”的推广 {0} 已结束。信息浏览：{2}；赞助位展示：{3}；收到的请求：{4}（此前同等时长内为 {5}）。详情见 我的空间 › 统计。"],
  ["Votre pack est actif : {0} mises en avant « À la une » de 7 jours à utiliser quand vous voulez.", "Your pack is active: {0} 7-day “Featured” placements to use whenever you like.", "باقتك مفعّلة: {0} إبرازات «في الواجهة» لمدة 7 أيام تستخدمها متى شئت.", "Su paquete está activo: {0} destacados «Portada» de 7 días para usar cuando quiera.", "您的套餐已生效：{0} 次为期 7 天的“置顶”推广，可随时使用。"],
  // supportController
  ["Réponse du support VIT AUTO", "Reply from VIT AUTO support", "رد من دعم VIT AUTO", "Respuesta del soporte de VIT AUTO", "VIT AUTO 客服回复"],
  // supportController
  ["Votre demande « {0} » a reçu une réponse.", "Your request “{0}” has received a reply.", "تلقّى طلبك «{0}» ردًا.", "Su solicitud «{0}» ha recibido una respuesta.", "您的请求“{0}”已获回复。"],
  // supportController
  ["Demande résolue", "Request resolved", "تم حل الطلب", "Solicitud resuelta", "请求已解决"],
  // supportController
  ["Demande clôturée", "Request closed", "تم إغلاق الطلب", "Solicitud cerrada", "请求已关闭"],
  // supportController
  ["« {0} » — marquée comme résolue par le support.", "“{0}” — marked as resolved by support.", "«{0}» — وضع الدعم عليه علامة «تم الحل».", "«{0}» — marcada como resuelta por el soporte.", "“{0}”— 客服已标记为已解决。"],
  // supportController
  ["« {0} » — clôturée par le support.", "“{0}” — closed by support.", "«{0}» — أغلقه الدعم.", "«{0}» — cerrada por el soporte.", "“{0}”— 客服已关闭。"],
  // alertesRecherche
  ["{0} nouvelles annonces pour votre alerte « {1} »", "{0} new listings for your alert “{1}”", "{0} إعلانات جديدة لتنبيهك «{1}»", "{0} anuncios nuevos para su alerta «{1}»", "您的提醒“{1}”有 {0} 条新信息"],
  // alertesRecherche
  ["{0} nouvelle annonce pour votre alerte « {1} »", "{0} new listing for your alert “{1}”", "{0} إعلان جديد لتنبيهك «{1}»", "{0} anuncio nuevo para su alerta «{1}»", "您的提醒“{1}”有 {0} 条新信息"],
  // controleCommercial
  ["Clôturez la réservation", "Close the booking", "أغلق الحجز", "Cierre la reserva", "请结束该预订"],
  // controleCommercial
  ["La date de fin est passée : enregistrez la transaction (montant réel), ou indiquez que le service n'a pas eu lieu. Sans réponse 72 h après la confirmation du client, la commission est calculée sur le montant réservé.", "The end date has passed: record the transaction (actual amount), or state that the service did not take place. Without a reply 72 h after the customer's confirmation, the commission is calculated on the booked amount.", "انقضى تاريخ الانتهاء: سجّل المعاملة (المبلغ الفعلي)، أو أشر إلى أن الخدمة لم تتم. بدون رد خلال 72 ساعة من تأكيد العميل، تُحتسب العمولة على المبلغ المحجوز.", "La fecha de fin ha pasado: registre la transacción (importe real) o indique que el servicio no se realizó. Sin respuesta 72 h después de la confirmación del cliente, la comisión se calcula sobre el importe reservado.", "结束日期已过：请登记交易（实际金额），或说明服务未进行。客户确认后 72 小时内未回复的，佣金按预订金额计算。"],
  // controleCommercial
  ["Votre service s'est-il bien passé ?", "Did your service go well?", "هل مرّت خدمتك بشكل جيد؟", "¿Su servicio fue bien?", "您的服务进展顺利吗？"],
  // controleCommercial
  ["Réservation {0} : dites-nous si le service a bien eu lieu, en un clic depuis votre tableau de bord.", "Booking {0}: let us know whether the service took place, in one click from your dashboard.", "الحجز {0}: أخبرنا هل تمت الخدمة، بنقرة واحدة من لوحة التحكم.", "Reserva {0}: díganos si el servicio se realizó, con un clic desde su panel.", "预订 {0}：请在控制面板中一键告诉我们服务是否已进行。"],
  // controleCommercial
  ["Transaction validée automatiquement", "Transaction approved automatically", "تم اعتماد المعاملة تلقائيًا", "Transacción validada automáticamente", "交易已自动确认"],
  // controleCommercial
  ["Sans réponse de votre part sous 72 h, le montant déclaré pour {0} a été validé. Un problème ? Contactez le support.", "As you did not reply within 72 h, the amount declared for {0} has been approved. A problem? Contact support.", "لعدم ردك خلال 72 ساعة، تم اعتماد المبلغ المصرّح به لـ {0}. هل هناك مشكلة؟ تواصل مع الدعم.", "Sin respuesta suya en 72 h, se ha validado el importe declarado para {0}. ¿Algún problema? Contacte con el soporte.", "您 72 小时内未回复，{0} 的申报金额已确认。有问题？请联系客服。"],
  // controleCommercial
  ["Nouvelles réservations suspendues", "New bookings suspended", "تم تعليق الحجوزات الجديدة", "Nuevas reservas suspendidas", "新预订已暂停"],
  // controleCommercial
  ["Réservations rétablies", "Bookings restored", "تمت إعادة الحجوزات", "Reservas restablecidas", "预订已恢复"],
  // controleCommercial
  ["Vos annonces acceptent de nouveau les réservations.", "Your listings accept bookings again.", "تقبل إعلاناتك الحجوزات من جديد.", "Sus anuncios vuelven a aceptar reservas.", "您的信息已重新接受预订。"],
  // facturationCommissions
  ["Nouvelle facture disponible", "New invoice available", "فاتورة جديدة متاحة", "Nueva factura disponible", "新发票已出"],
  // facturationCommissions
  ["Votre facture {0} de {1} est disponible. Échéance : {2}.", "Your invoice {0} for {1} is available. Due date: {2}.", "فاتورتك {0} بقيمة {1} متاحة. تاريخ الاستحقاق: {2}.", "Su factura {0} de {1} está disponible. Vencimiento: {2}.", "您的发票 {0}（{1}）已出。到期日：{2}。"],
  // reglementsVitAuto
  ["Virement non retrouvé", "Transfer not found", "لم يتم العثور على التحويل", "Transferencia no encontrada", "未找到转账"],
  // reglementsVitAuto
  ["Votre déclaration de virement de {0} {1} (réf. {2}) n'a pas été rapprochée : {3}. La somme reste due ; contactez le support si besoin.", "Your declared transfer of {0} {1} (ref. {2}) could not be matched: {3}. The amount remains due; contact support if needed.", "لم تتم مطابقة تصريحك بالتحويل بقيمة {0} {1} (المرجع {2}): {3}. يبقى المبلغ مستحقًا؛ تواصل مع الدعم عند الحاجة.", "Su declaración de transferencia de {0} {1} (ref. {2}) no se ha podido conciliar: {3}. El importe sigue pendiente; contacte con el soporte si lo necesita.", "您申报的 {0} {1} 转账（参考号 {2}）未能核对：{3}。该款项仍需支付；如有需要请联系客服。"],
  // reglementsVitAuto
  ["Remboursement effectué", "Refund made", "تم الاسترداد", "Reembolso realizado", "已退款"],
  // reglementsVitAuto
  ["VIT GLOBAL vous a remboursé {0} {1} sur votre règlement {2} (virement réf. {3}) : {4}.", "VIT GLOBAL refunded you {0} {1} on your payment {2} (transfer ref. {3}): {4}.", "ردّت لك VIT GLOBAL مبلغ {0} {1} من دفعتك {2} (مرجع التحويل {3}): {4}.", "VIT GLOBAL le ha reembolsado {0} {1} de su pago {2} (transferencia ref. {3}): {4}.", "VIT GLOBAL 已就您的付款 {2}（转账参考号 {3}）向您退款 {0} {1}：{4}。"],
  // reglementsVitAuto
  ["Facture réglée", "Invoice paid", "تم دفع الفاتورة", "Factura pagada", "发票已结清"],
  // reglementsVitAuto
  ["Votre facture {0} est entièrement réglée. Merci.", "Your invoice {0} is fully paid. Thank you.", "تم دفع فاتورتك {0} بالكامل. شكرًا.", "Su factura {0} está totalmente pagada. Gracias.", "您的发票 {0} 已全额结清。谢谢。"],
  // reglementsVitAuto
  ["Règlement reçu", "Payment received", "تم استلام الدفعة", "Pago recibido", "已收到付款"],
  // reglementsVitAuto
  ["Un règlement est imputé sur votre facture {0} (total confirmé : {1} {2}). Reste à régler : {3} {4}.", "A payment has been applied to your invoice {0} (confirmed total: {1} {2}). Remaining balance: {3} {4}.", "تم احتساب دفعة على فاتورتك {0} (الإجمالي المؤكد: {1} {2}). المتبقي للدفع: {3} {4}.", "Se ha imputado un pago a su factura {0} (total confirmado: {1} {2}). Pendiente: {3} {4}.", "一笔付款已计入您的发票 {0}（确认总额：{1} {2}）。待付余额：{3} {4}。"],
  // reglementsVitAuto
  ["Un règlement est imputé sur les frais d'accompagnement du dossier {0}. Reste à régler : {1} {2}.", "A payment has been applied to the support fees for file {0}. Remaining balance: {1} {2}.", "تم احتساب دفعة على رسوم المرافقة للملف {0}. المتبقي للدفع: {1} {2}.", "Se ha imputado un pago a los gastos de acompañamiento del expediente {0}. Pendiente: {1} {2}.", "一笔付款已计入档案 {0} 的陪同服务费。待付余额：{1} {2}。"],
  // reglementsVitAuto
  ["Un règlement est imputé sur votre commande {0}. Reste à régler : {1} {2} ; l'abonnement s'activera dès le solde reçu.", "A payment has been applied to your order {0}. Remaining balance: {1} {2}; the subscription will activate once the balance is received.", "تم احتساب دفعة على طلبك {0}. المتبقي للدفع: {1} {2}؛ سيتفعّل الاشتراك فور استلام الرصيد.", "Se ha imputado un pago a su pedido {0}. Pendiente: {1} {2}; la suscripción se activará al recibir el saldo.", "一笔付款已计入您的订单 {0}。待付余额：{1} {2}；收到余款后订阅即生效。"],
  // reglementsVitAuto
  ["Un règlement est imputé sur votre commande {0}. Reste à régler : {1} {2} ; la mise en avant s'activera dès le solde reçu.", "A payment has been applied to your order {0}. Remaining balance: {1} {2}; the featured placement will activate once the balance is received.", "تم احتساب دفعة على طلبك {0}. المتبقي للدفع: {1} {2}؛ سيتفعّل الإبراز فور استلام الرصيد.", "Se ha imputado un pago a su pedido {0}. Pendiente: {1} {2}; el destacado se activará al recibir el saldo.", "一笔付款已计入您的订单 {0}。待付余额：{1} {2}；收到余款后推广即生效。"],
  // relancesFactures
  ["Rappel : facture {0} à régler avant le {1}", "Reminder: invoice {0} due before {1}", "تذكير: الفاتورة {0} مستحقة قبل {1}", "Recordatorio: factura {0} a pagar antes del {1}", "提醒：发票 {0} 须在 {1} 前支付"],
  // relancesFactures
  ["Votre facture {0} (reste à régler : {1}) arrive à échéance le {2}. Coordonnées de virement et référence à indiquer : Tableau de bord › Finances.", "Your invoice {0} (remaining balance: {1}) is due on {2}. Transfer details and the reference to include: Dashboard › Finances.", "تستحق فاتورتك {0} (المتبقي للدفع: {1}) في {2}. بيانات التحويل والمرجع الواجب ذكره: لوحة التحكم › المالية.", "Su factura {0} (pendiente: {1}) vence el {2}. Datos de transferencia y referencia que indicar: Panel › Finanzas.", "您的发票 {0}（待付余额：{1}）将于 {2} 到期。转账信息及须填写的参考号：控制面板 › 财务。"],
  // relancesFactures
  ["Facture {0} non réglée", "Invoice {0} unpaid", "الفاتورة {0} غير مدفوعة", "Factura {0} impagada", "发票 {0} 未支付"],
  // relancesFactures
  ["Votre facture {0} est échue depuis le {1} ; reste à régler : {2}. Si vous avez déjà viré cette somme, déclarez votre virement dans Tableau de bord › Finances ; sinon, contactez le support en cas de difficulté.", "Your invoice {0} has been overdue since {1}; remaining balance: {2}. If you have already transferred this amount, declare your transfer in Dashboard › Finances; otherwise, contact support if you have any difficulty.", "فاتورتك {0} متأخرة منذ {1}؛ المتبقي للدفع: {2}. إذا كنت قد حوّلت هذا المبلغ، صرّح بتحويلك في لوحة التحكم › المالية؛ وإلا فتواصل مع الدعم عند أي صعوبة.", "Su factura {0} está vencida desde el {1}; pendiente: {2}. Si ya ha transferido este importe, declare su transferencia en Panel › Finanzas; si no, contacte con el soporte en caso de dificultad.", "您的发票 {0} 自 {1} 起已逾期；待付余额：{2}。如已转账，请在控制面板 › 财务中申报；否则如有困难请联系客服。"],
  // invitationAdhesionFondateur
  ["L'Offre Partenaire Fondateur se signe en ligne", "The Founding Partner Offer is signed online", "عرض الشريك المؤسس يُوقَّع عبر الإنترنت", "La Oferta Socio Fundador se firma en línea", "创始合作伙伴优惠可在线签署"],
  // invitationAdhesionFondateur
  ["Votre compte est vérifié : adhérez en ligne en 3 étapes, l'offre est active dès votre signature (Espace Pro offert 12 mois, badge Partenaire Fondateur, commission réduite).", "Your account is verified: join online in 3 steps, the offer is active as soon as you sign (Pro Space free for 12 months, Founding Partner badge, reduced commission).", "حسابك موثّق: انضم عبر الإنترنت في 3 خطوات، ويصبح العرض ساريًا فور توقيعك (المساحة الاحترافية مجانًا لمدة 12 شهرًا، شارة الشريك المؤسس، عمولة مخفّضة).", "Su cuenta está verificada: adhiérase en línea en 3 pasos, la oferta se activa en cuanto firme (Espacio Pro gratis 12 meses, distintivo Socio Fundador, comisión reducida).", "您的账户已验证：在线 3 步即可加入，签署后优惠立即生效（专业空间免费 12 个月、创始合作伙伴徽章、佣金优惠）。"],
  // invitationAdhesionFondateur
  ["Faites vérifier votre identité, puis adhérez en ligne en 3 étapes : l'offre est active dès votre signature (Espace Pro offert 12 mois, badge Partenaire Fondateur, commission réduite).", "Have your identity verified, then join online in 3 steps: the offer is active as soon as you sign (Pro Space free for 12 months, Founding Partner badge, reduced commission).", "وثّق هويتك، ثم انضم عبر الإنترنت في 3 خطوات: يصبح العرض ساريًا فور توقيعك (المساحة الاحترافية مجانًا لمدة 12 شهرًا، شارة الشريك المؤسس، عمولة مخفّضة).", "Verifique su identidad y adhiérase en línea en 3 pasos: la oferta se activa en cuanto firme (Espacio Pro gratis 12 meses, distintivo Socio Fundador, comisión reducida).", "请先完成身份验证，然后在线 3 步加入：签署后优惠立即生效（专业空间免费 12 个月、创始合作伙伴徽章、佣金优惠）。"],
  // litigeService
  ["Réclamation : votre réponse est attendue", "Claim: your reply is expected", "مطالبة: ردّك منتظر", "Reclamación: se espera su respuesta", "投诉：等待您的回复"],
  // litigeService
  ["Le délai de réponse à la réclamation {0} est dépassé. Répondez dès que possible : l'équipe VIT AUTO instruit le dossier avec les deux parties.", "The reply deadline for claim {0} has passed. Reply as soon as possible: the VIT AUTO team is reviewing the case with both parties.", "انقضت مهلة الرد على المطالبة {0}. ردّ في أقرب وقت: يدرس فريق VIT AUTO الملف مع الطرفين.", "El plazo de respuesta a la reclamación {0} ha vencido. Responda lo antes posible: el equipo de VIT AUTO instruye el expediente con ambas partes.", "投诉 {0} 的回复期限已过。请尽快回复：VIT AUTO 团队正与双方共同处理此案。"],
  // litigeService
  ["Réclamation ouverte", "Claim opened", "تم فتح مطالبة", "Reclamación abierta", "投诉已立案"],
  // litigeService
  ["L'équipe VIT AUTO a ouvert la réclamation {0}.{1}", "The VIT AUTO team has opened claim {0}.{1}", "فتح فريق VIT AUTO المطالبة {0}.{1}", "El equipo de VIT AUTO ha abierto la reclamación {0}.{1}", "VIT AUTO 团队已就 {0} 立案。{1}"],
  // litigeService
  ["Une réclamation ({0}) a été ouverte sur la transaction. L'équipe VIT AUTO l'instruit avec les deux parties.{1}", "A claim ({0}) has been opened on the transaction. The VIT AUTO team is reviewing it with both parties.{1}", "تم فتح مطالبة ({0}) بشأن المعاملة. يدرسها فريق VIT AUTO مع الطرفين.{1}", "Se ha abierto una reclamación ({0}) sobre la transacción. El equipo de VIT AUTO la instruye con ambas partes.{1}", "该交易已立案投诉（{0}）。VIT AUTO 团队正与双方共同处理。{1}"],
  // litigeService
  ["Réclamation ouverte : répondez sous 72 h", "Claim opened: reply within 72 h", "تم فتح مطالبة: ردّ خلال 72 ساعة", "Reclamación abierta: responda en 72 h", "投诉已立案：请在 72 小时内回复"],
  // litigeService
  ["Une réclamation ({0}) a été ouverte sur {1} {2}. Répondez sous {3} h ; l'équipe VIT AUTO l'instruit avec les deux parties.", "A claim ({0}) has been opened on {1} {2}. Reply within {3} h; the VIT AUTO team is reviewing it with both parties.", "تم فتح مطالبة ({0}) بشأن {1} {2}. ردّ خلال {3} ساعة؛ يدرسها فريق VIT AUTO مع الطرفين.", "Se ha abierto una reclamación ({0}) sobre {1} {2}. Responda en {3} h; el equipo de VIT AUTO la instruye con ambas partes.", "已就 {1} {2} 立案投诉（{0}）。请在 {3} 小时内回复；VIT AUTO 团队正与双方共同处理。"],
  // litigeService
  ["Réclamation : nouveau message", "Claim: new message", "مطالبة: رسالة جديدة", "Reclamación: nuevo mensaje", "投诉：新消息"],
  // litigeService
  ["Nouveau message sur la réclamation {0}.", "New message on claim {0}.", "رسالة جديدة بشأن المطالبة {0}.", "Nuevo mensaje en la reclamación {0}.", "投诉 {0} 有新消息。"],
  // litigeService
  ["Réclamation : mise à jour", "Claim: update", "مطالبة: تحديث", "Reclamación: actualización", "投诉：更新"],
  // partStock
  ["Pièce épuisée", "Part out of stock", "القطعة نفدت", "Pieza agotada", "配件已售罄"],
  // partStock
  ["Stock bas", "Low stock", "مخزون منخفض", "Stock bajo", "库存偏低"],
  // partStock
  ["« {0} » n'a plus aucune unité en stock. Tant qu'elle n'est pas réapprovisionnée, elle ne peut plus être commandée.", "“{0}” has no units left in stock. Until it is restocked, it can no longer be ordered.", "لم تعد هناك أي وحدة من «{0}» في المخزون. لا يمكن طلبها حتى يُعاد تزويدها.", "«{0}» ya no tiene unidades en stock. Mientras no se reponga, no se puede pedir.", "“{0}”已无库存。补货前无法再下单。"],
  // partStock
  ["« {0} » descend à {1} unités, sous votre seuil de {2}. Réapprovisionnez avant la rupture.", "“{0}” is down to {1} units, below your threshold of {2}. Restock before it runs out.", "انخفض «{0}» إلى {1} وحدات، أقل من حدّك البالغ {2}. أعد التزويد قبل النفاد.", "«{0}» baja a {1} unidades, por debajo de su umbral de {2}. Reponga antes de quedarse sin stock.", "“{0}”降至 {1} 件，低于您设定的 {2} 件阈值。请在缺货前补货。"],
  // partStock
  ["« {0} » descend à {1} unité, sous votre seuil de {2}. Réapprovisionnez avant la rupture.", "“{0}” is down to {1} unit, below your threshold of {2}. Restock before it runs out.", "انخفض «{0}» إلى {1} وحدة، أقل من حدّك البالغ {2}. أعد التزويد قبل النفاد.", "«{0}» baja a {1} unidad, por debajo de su umbral de {2}. Reponga antes de quedarse sin stock.", "“{0}”降至 {1} 件，低于您设定的 {2} 件阈值。请在缺货前补货。"],
  // preavisGrilleGratuite
  ["Votre commission évolue le {0}", "Your commission changes on {0}", "تتغير عمولتك في {0}", "Su comisión cambia el {0}", "您的佣金将于 {0} 调整"],
  // subscriptionRewards
  ["Votre essai VIT AUTO est ouvert", "Your VIT AUTO trial has started", "بدأت فترتك التجريبية في VIT AUTO", "Su prueba de VIT AUTO ha comenzado", "您的 VIT AUTO 试用已开启"],
  // subscriptionRewards
  ["Le plan « {0} » est actif gratuitement jusqu'au {1}. Classement prioritaire, mises en avant incluses, statistiques et assistance prioritaire — sans engagement.", "The “{0}” plan is active free of charge until {1}. Priority ranking, featured placements included, statistics and priority support — no commitment.", "خطة «{0}» مفعّلة مجانًا حتى {1}. ترتيب ذو أولوية، إبرازات مشمولة، إحصاءات ودعم ذو أولوية — بدون التزام.", "El plan «{0}» está activo gratis hasta el {1}. Posicionamiento prioritario, destacados incluidos, estadísticas y asistencia prioritaria, sin compromiso.", "“{0}”方案免费有效期至 {1}。优先排名、含推广位、统计数据及优先支持——无需承诺。"],
  // subscriptionRewards
  ["Parrainage récompensé", "Referral rewarded", "تمت مكافأة الإحالة", "Recomendación recompensada", "推荐奖励已发放"],
  // vehicleImportService
  ["Import d'annonces export terminé", "Export listings import complete", "اكتمل استيراد إعلانات التصدير", "Importación de anuncios de exportación terminada", "出口信息导入完成"],
  // vehicleImportService
  ["Import de flotte terminé", "Fleet import complete", "اكتمل استيراد الأسطول", "Importación de flota terminada", "车队导入完成"],
  // missionCommercial
  ["Compte rendu d'essai", "Test drive report", "تقرير التجربة", "Informe de la prueba", "试驾报告"],
  // partnerReminders
  ["Pièce demandée — votre compte reste actif", "Document requested — your account remains active", "مستند مطلوب — يبقى حسابك نشطًا", "Documento solicitado: su cuenta sigue activa", "需补充材料——您的账户保持有效"],
  // partnerReminders
  ["Votre compte est prêt : publiez votre première annonce", "Your account is ready: publish your first listing", "حسابك جاهز: انشر إعلانك الأول", "Su cuenta está lista: publique su primer anuncio", "您的账户已就绪：发布您的第一条信息"],
  // partnerReminders
  ["Obtenez le badge « Entreprise vérifiée »", "Get the “Verified business” badge", "احصل على شارة «شركة موثّقة»", "Obtenga el distintivo «Empresa verificada»", "获取“已验证企业”徽章"],
  // partnerReminders
  ["Votre compte est validé. Pour obtenir le badge « Entreprise vérifiée » sur vos annonces, déposez votre registre de commerce dans Mon dossier : notre équipe le contrôle, puis le badge s'affiche.", "Your account is approved. To get the “Verified business” badge on your listings, upload your trade register extract in My file: our team checks it, then the badge appears.", "تم اعتماد حسابك. للحصول على شارة «شركة موثّقة» على إعلاناتك، أودِع سجلك التجاري في ملفي: يتحقق منه فريقنا ثم تظهر الشارة.", "Su cuenta está validada. Para obtener el distintivo «Empresa verificada» en sus anuncios, suba su registro mercantil en Mi expediente: nuestro equipo lo revisa y luego aparece el distintivo.", "您的账户已通过审核。如需在信息上显示“已验证企业”徽章，请在“我的档案”中上传商业登记：我们团队审核后即显示徽章。"],
  // recapHebdoPartenaire
  ["Votre semaine sur VIT AUTO", "Your week on VIT AUTO", "أسبوعك على VIT AUTO", "Su semana en VIT AUTO", "您在 VIT AUTO 的一周"],
];

// ── Fragments français à l'intérieur des valeurs variables ─────────────────
// Certaines valeurs portent un bout de phrase (« Motif : … », « Devis
// estimatif : … », créneau « (Matin) ») : il est traduit dans la valeur, le
// reste (motif saisi, adresse, nom) est recopié tel quel. Les dates longues
// en français et « à 14:00 » sont reformatées par utils/traduireNotification.js.
// [fragment français, anglais, arabe, espagnol, chinois]
export const FRAGMENTS_VALEURS = [
  [" Motif : ", " Reason: ", " السبب: ", " Motivo: ", " 原因："],
  [" Devis estimatif : ", " Estimated quote: ", " عرض سعر تقديري: ", " Presupuesto estimado: ", " 预估报价："],
  [" Instructions : ", " Instructions: ", " تعليمات: ", " Instrucciones: ", " 说明："],
  ["(Matin)", "(Morning)", "(صباحًا)", "(Mañana)", "（上午）"],
  ["(Après-midi)", "(Afternoon)", "(بعد الظهر)", "(Tarde)", "（下午）"],
  ["(Soir)", "(Evening)", "(مساءً)", "(Noche)", "（晚上）"],
  ["(Créneau personnalisé)", "(Custom slot)", "(موعد مخصص)", "(Franja personalizada)", "（自定义时段）"],
  ["N° de suivi : ", "Tracking no.: ", "رقم التتبع: ", "N.º de seguimiento: ", "跟踪号："],
  ["Suivez l'acheminement dans votre espace.", "Follow the shipment in your account.", "تابع الشحن في حسابك.", "Siga el transporte en su espacio.", "请在您的账户中跟踪运输。"],
  ["souhaite être rappelé", "would like a call back", "يرغب في معاودة الاتصال به", "desea que le llamen", "希望您回电"],
  ["souhaite essayer le véhicule le ", "would like to test drive the vehicle on ", "يرغب في تجربة المركبة يوم ", "desea probar el vehículo el ", "希望试驾该车辆，日期："],
  ["ville non précisée", "city not specified", "المدينة غير محددة", "ciudad no indicada", "未注明城市"],
  ["véhicule indisponible", "vehicle unavailable", "المركبة غير متاحة", "vehículo no disponible", "车辆不可用"],
  ["refusé par le vendeur", "declined by the seller", "رفض البائع", "rechazado por el vendedor", "卖方拒绝"],
  [" VIT AUTO ne détient pas les fonds de cette transaction et ne peut pas les récupérer.", " VIT AUTO does not hold the funds for this transaction and cannot recover them.", " لا تحتفظ VIT AUTO بأموال هذه المعاملة ولا يمكنها استردادها.", " VIT AUTO no custodia los fondos de esta transacción y no puede recuperarlos.", " VIT AUTO 不持有此交易的资金，也无法追回。"],
  [" mois offerts par parrainage)", " months free through referral)", " أشهر مجانية عبر الإحالة)", " meses gratis por recomendación)", " 个月为推荐赠送)"],
  [" mois offert par parrainage)", " month free through referral)", " شهر مجاني عبر الإحالة)", " mes gratis por recomendación)", " 个月为推荐赠送)"],
  [" (dont ", " (including ", " (منها ", " (de los cuales ", " (其中 "],
  // Libellés des paliers de mise en avant (LIBELLES_PALIER, lot F3a/F3b).
  ["« À la une »", "“Featured”", "«في الواجهة»", "«Portada»", "“置顶”"],
  ["« Accueil »", "“Home page”", "«الصفحة الرئيسية»", "«Inicio»", "“首页”"],
  [" jours", " days", " أيام", " días", " 天"],
];
