// Contrôle VIT AUTO (components/ControleService) : question « le service a-t-il
// eu lieu ? », code de remise côté client et saisie du code côté partenaire.
// Traduit le 31/12/2026 (audit des fenêtres, lot F2).
export default {
  "cs.q.titre": { fr: "Votre service a-t-il bien eu lieu ?", en: "Did your service take place?", ar: "هل تمّت خدمتك فعلاً؟", es: "¿Se prestó su servicio?", zh: "您的服务是否已完成？" },
  "cs.q.texte": { fr: "La date de fin est passée. Votre réponse nous aide à clôturer la réservation avec le partenaire.", en: "The end date has passed. Your answer helps us close the booking with the partner.", ar: "لقد مرّ تاريخ الانتهاء. يساعدنا جوابك على إغلاق الحجز مع الشريك.", es: "La fecha de fin ha pasado. Su respuesta nos ayuda a cerrar la reserva con el socio.", zh: "结束日期已过。您的回答有助于我们与合作伙伴结束此预订。" },
  "cs.q.oui": { fr: "Oui, il a eu lieu", en: "Yes, it took place", ar: "نعم، تمّت", es: "Sí, se prestó", zh: "是，已完成" },
  "cs.q.non": { fr: "Non", en: "No", ar: "لا", es: "No", zh: "否" },
  "cs.q.merci": { fr: "Merci ! Votre réponse est enregistrée.", en: "Thank you! Your answer has been recorded.", ar: "شكراً! تم تسجيل جوابك.", es: "¡Gracias! Su respuesta ha quedado registrada.", zh: "谢谢！您的回答已记录。" },
  "cs.q.echec": { fr: "Réponse non enregistrée.", en: "Answer not recorded.", ar: "لم يُسجَّل الجواب.", es: "Respuesta no registrada.", zh: "回答未能记录。" },
  "cs.code.titre": { fr: "Code de remise", en: "Handover code", ar: "رمز التسليم", es: "Código de entrega", zh: "交接码" },
  "cs.code.piece": { fr: "À donner au livreur à la réception de votre commande : il confirme ainsi qu'elle vous a bien été remise.", en: "Give it to the delivery person when you receive your order: this confirms it was handed to you.", ar: "أعطه لعامل التوصيل عند استلام طلبك: يؤكّد بذلك أنه سُلِّم إليك.", es: "Entrégueselo al repartidor al recibir su pedido: así confirma que se le ha entregado.", zh: "收货时交给配送员：以确认订单已交到您手中。" },
  "cs.code.service": { fr: "À donner au partenaire, ou à son agent, au moment de la prise en charge : il confirme ainsi que votre réservation VIT AUTO a bien commencé.", en: "Give it to the partner, or their agent, at pick-up: this confirms that your VIT AUTO booking has started.", ar: "أعطه للشريك أو لوكيله عند الاستلام: يؤكّد بذلك أن حجزك على VIT AUTO قد بدأ.", es: "Entrégueselo al socio, o a su agente, en el momento de la recogida: así confirma que su reserva VIT AUTO ha comenzado.", zh: "在取车或服务开始时交给合作伙伴或其代理人：以确认您的 VIT AUTO 预订已开始。" },
  "cs.code.aria": { fr: "Votre code de remise", en: "Your handover code", ar: "رمز التسليم الخاص بك", es: "Su código de entrega", zh: "您的交接码" },
  "cs.code.afficher": { fr: "Afficher mon code", en: "Show my code", ar: "عرض رمزي", es: "Mostrar mi código", zh: "显示我的交接码" },
  "cs.code.indispo": { fr: "Code indisponible.", en: "Code unavailable.", ar: "الرمز غير متاح.", es: "Código no disponible.", zh: "交接码暂不可用。" },
  "cs.saisie.titre": { fr: "Code de remise du client", en: "Customer's handover code", ar: "رمز التسليم الخاص بالعميل", es: "Código de entrega del cliente", zh: "客户的交接码" },
  "cs.saisie.piece": { fr: "Demandez au client son code à 6 chiffres à la livraison : c'est la preuve que la commande lui a été remise.", en: "Ask the customer for their 6-digit code on delivery: it proves the order was handed to them.", ar: "اطلب من العميل رمزه المكوّن من 6 أرقام عند التوصيل: هو الدليل على تسليم الطلب إليه.", es: "Pida al cliente su código de 6 cifras en la entrega: es la prueba de que se le entregó el pedido.", zh: "配送时向客户索取 6 位数交接码：这是订单已交付的证明。" },
  "cs.saisie.service": { fr: "Demandez au client son code à 6 chiffres à la prise en charge : c'est la preuve que le service a commencé.", en: "Ask the customer for their 6-digit code at pick-up: it proves the service has started.", ar: "اطلب من العميل رمزه المكوّن من 6 أرقام عند الاستلام: هو الدليل على بدء الخدمة.", es: "Pida al cliente su código de 6 cifras en la recogida: es la prueba de que el servicio ha comenzado.", zh: "服务开始时向客户索取 6 位数交接码：这是服务已开始的证明。" },
  "cs.saisie.champ": { fr: "Code à 6 chiffres", en: "6-digit code", ar: "رمز من 6 أرقام", es: "Código de 6 cifras", zh: "6 位数交接码" },
  "cs.saisie.confirmer": { fr: "Confirmer", en: "Confirm", ar: "تأكيد", es: "Confirmar", zh: "确认" },
  "cs.saisie.confirmeLe": { fr: "Prise en charge confirmée le {date}.", en: "Pick-up confirmed on {date}.", ar: "تم تأكيد الاستلام في {date}.", es: "Recogida confirmada el {date}.", zh: "已于 {date} 确认交接。" },
  "cs.saisie.ok": { fr: "Prise en charge confirmée.", en: "Pick-up confirmed.", ar: "تم تأكيد الاستلام.", es: "Recogida confirmada.", zh: "已确认交接。" },
  "cs.saisie.refuse": { fr: "Code refusé.", en: "Code rejected.", ar: "رُفض الرمز.", es: "Código rechazado.", zh: "交接码无效。" },
};
