// ── Notifications traduites (30/12/2026) ────────────────────────────────────
// [français, anglais, arabe, espagnol, chinois]. Le français est le texte
// EXACT écrit par le serveur (commentaire : fichier d'origine) ; {0}, {1}…
// marquent les valeurs variables (référence, nom, montant, date), recopiées
// telles quelles dans la traduction. Lu par utils/traduireNotification.js.
// Ne figurent ici ni les notifications de l'administration (non traduite,
// décision du 29/12), ni les modèles trop généraux dont la valeur variable est
// elle-même un mot français (« {0} annulée ») : ils restent en français.
// Lot N1 : réservations, avis, identité, publication d'annonces.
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
];
