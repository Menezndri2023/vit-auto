// Bloc « Documents de cette réservation » (components/DocumentsPro/
// DocumentsReservation.jsx), réorganisé le 31/12/2026 à la demande de
// l'exploitant : trois choses distinctes, dans cet ordre —
//   1. le reçu de réservation, remis par VIT AUTO (il ne remplace pas un contrat) ;
//   2. le contrat et les documents du partenaire (générés ou importés, outil Pro) ;
//   3. les pièces du client, relevées à la réservation (côté partenaire).
// Les libellés venus du serveur (nom d'un type de document, raison d'attente,
// message d'erreur, champs à compléter) restent ceux du serveur.
export default {
  "dres.titre": { fr: "Documents de cette réservation", en: "Documents for this booking", ar: "وثائق هذا الحجز", es: "Documentos de esta reserva", zh: "本次预订的文件" },
  "dres.titreDossier": { fr: "Documents pour le client", en: "Documents for the customer", ar: "وثائق للعميل", es: "Documentos para el cliente", zh: "给客户的文件" },
  "dres.titreDossierClient": { fr: "Vos documents", en: "Your documents", ar: "وثائقك", es: "Tus documentos", zh: "您的文件" },

  "dres.recu.titre": { fr: "Reçu de réservation VIT AUTO", en: "VIT AUTO booking receipt", ar: "إيصال الحجز من VIT AUTO", es: "Recibo de reserva de VIT AUTO", zh: "VIT AUTO 预订收据" },
  "dres.recu.notePart": { fr: "Remis automatiquement au client. Il ne remplace pas votre contrat.", en: "Given to the customer automatically. It does not replace your contract.", ar: "يُسلَّم للعميل تلقائياً، ولا يحلّ محلّ عقدك.", es: "Se entrega automáticamente al cliente. No sustituye a tu contrato.", zh: "系统自动提供给客户，不能替代您的合同。" },
  "dres.recu.noteClient": { fr: "Remis par VIT AUTO. Il ne remplace pas le contrat du partenaire.", en: "Issued by VIT AUTO. It does not replace the partner's contract.", ar: "تسلّمه VIT AUTO، ولا يحلّ محلّ عقد الشريك.", es: "Emitido por VIT AUTO. No sustituye al contrato del socio.", zh: "由 VIT AUTO 提供，不能替代合作伙伴的合同。" },
  "dres.recu.voir": { fr: "Voir le reçu", en: "View the receipt", ar: "عرض الإيصال", es: "Ver el recibo", zh: "查看收据" },

  "dres.part.titre": { fr: "Votre contrat et vos documents", en: "Your contract and documents", ar: "عقدك ووثائقك", es: "Tu contrato y tus documentos", zh: "您的合同与文件" },
  "dres.part.titreClient": { fr: "Documents de votre partenaire", en: "Documents from your partner", ar: "وثائق شريكك", es: "Documentos de tu socio", zh: "合作伙伴的文件" },
  "dres.part.aucunClient": { fr: "Le partenaire ne vous a pas encore envoyé de document.", en: "The partner has not sent you any document yet.", ar: "لم يرسل إليك الشريك أي وثيقة بعد.", es: "El socio aún no te ha enviado ningún documento.", zh: "合作伙伴尚未向您发送任何文件。" },
  "dres.part.importer": { fr: "Vous avez votre propre contrat ? Déposez-le une fois dans l'onglet Documents : il sera joint à chaque contrat, pré-rempli avec la réservation.", en: "Have your own contract? Upload it once in the Documents tab: it will be attached to every contract, pre-filled from the booking.", ar: "لديك عقدك الخاص؟ ارفعه مرة واحدة في تبويب «الوثائق»: سيُرفق بكل عقد، معبّأً مسبقاً ببيانات الحجز.", es: "¿Tienes tu propio contrato? Súbelo una vez en la pestaña Documentos: se adjuntará a cada contrato, rellenado con los datos de la reserva.", zh: "已有自己的合同？在「文件」标签页上传一次即可：之后每份合同都会附上它，并自动填入预订信息。" },

  "dres.pieces.titre": { fr: "Pièces du client", en: "Customer's documents", ar: "وثائق العميل", es: "Documentos del cliente", zh: "客户证件" },
  "dres.pieces.note": { fr: "Relevées à la réservation. Contrôlez les originaux à la remise.", en: "Recorded at booking. Check the originals at handover.", ar: "سُجّلت عند الحجز. تحقّق من الأصول عند التسليم.", es: "Registrados en la reserva. Comprueba los originales en la entrega.", zh: "已在预订时记录。交付时请核对原件。" },
  "dres.pieces.aucune": { fr: "Aucune pièce relevée pour cette réservation.", en: "No document recorded for this booking.", ar: "لم تُسجَّل أي وثيقة لهذا الحجز.", es: "Ningún documento registrado para esta reserva.", zh: "本次预订未记录证件。" },
  "dres.pieces.cni": { fr: "CNI", en: "ID card", ar: "بطاقة التعريف", es: "DNI", zh: "身份证" },
  "dres.pieces.passport": { fr: "Passeport", en: "Passport", ar: "جواز السفر", es: "Pasaporte", zh: "护照" },
  "dres.pieces.permis": { fr: "Permis", en: "Driving licence", ar: "رخصة السياقة", es: "Permiso de conducir", zh: "驾照" },
  "dres.pieces.numero": { fr: "n° {n}", en: "no. {n}", ar: "رقم {n}", es: "n.º {n}", zh: "编号 {n}" },

  "dres.statut.brouillon": { fr: "Brouillon (non envoyé)", en: "Draft (not sent)", ar: "مسودة (لم تُرسل)", es: "Borrador (no enviado)", zh: "草稿（未发送）" },
  "dres.statut.envoye": { fr: "Envoyé au client", en: "Sent to the customer", ar: "أُرسلت إلى العميل", es: "Enviado al cliente", zh: "已发送给客户" },
  "dres.statut.consulte": { fr: "Consulté par le client", en: "Viewed by the customer", ar: "اطّلع عليها العميل", es: "Consultado por el cliente", zh: "客户已查看" },
  "dres.statut.signe": { fr: "Signé par le client", en: "Signed by the customer", ar: "وقّعها العميل", es: "Firmado por el cliente", zh: "客户已签署" },
  "dres.statut.annule": { fr: "Annulé", en: "Cancelled", ar: "أُلغيت", es: "Anulado", zh: "已作废" },
  "dres.aRemettre": { fr: "À remettre au client (il n'a pas de compte VIT AUTO)", en: "To hand to the customer (they have no VIT AUTO account)", ar: "تُسلَّم للعميل يدوياً (ليس لديه حساب في VIT AUTO)", es: "Para entregar al cliente (no tiene cuenta en VIT AUTO)", zh: "需亲手交给客户（客户没有 VIT AUTO 账户）" },
  "dres.document": { fr: "Document", en: "Document", ar: "وثيقة", es: "Documento", zh: "文件" },

  "dres.envoyer": { fr: "Envoyer au client", en: "Send to the customer", ar: "إرسال إلى العميل", es: "Enviar al cliente", zh: "发送给客户" },
  "dres.inclusPro": { fr: "Inclus dans l'Espace Pro", en: "Included in the Pro Space", ar: "مشمول في المساحة الاحترافية", es: "Incluido en el Espacio Pro", zh: "包含于专业空间" },
  "dres.avoir": { fr: "Avoir", en: "Credit note", ar: "إشعار دائن", es: "Nota de crédito", zh: "贷记单" },
  "dres.annuler": { fr: "Annuler", en: "Cancel", ar: "إلغاء", es: "Anular", zh: "作废" },
  "dres.motifAnnulation": { fr: "Motif de l'annulation (le numéro ne sera pas réutilisé) :", en: "Reason for cancelling (the number will not be reused):", ar: "سبب الإلغاء (لن يُعاد استخدام الرقم):", es: "Motivo de la anulación (el número no se reutilizará):", zh: "作废原因（该编号不会再次使用）：" },
  "dres.lireSigner": { fr: "Lire et signer", en: "Read and sign", ar: "اقرأ ووقّع", es: "Leer y firmar", zh: "阅读并签署" },
  "dres.montantAvoir": { fr: "Montant de l'avoir ({devise})", en: "Credit note amount ({devise})", ar: "مبلغ الإشعار الدائن ({devise})", es: "Importe de la nota de crédito ({devise})", zh: "贷记单金额（{devise}）" },
  "dres.motif": { fr: "Motif", en: "Reason", ar: "السبب", es: "Motivo", zh: "原因" },
  "dres.motifExemple": { fr: "Journée non consommée", en: "Unused day", ar: "يوم غير مستهلك", es: "Día no utilizado", zh: "未使用的天数" },
  "dres.emettreAvoir": { fr: "Émettre l'avoir", en: "Issue the credit note", ar: "إصدار الإشعار الدائن", es: "Emitir la nota de crédito", zh: "出具贷记单" },
  "dres.signerAide": { fr: "Téléchargez et lisez le document, puis signez ci-dessous. Votre signature, la date et l'heure sont enregistrées.", en: "Download and read the document, then sign below. Your signature, the date and the time are recorded.", ar: "نزّل الوثيقة واقرأها، ثم وقّع أدناه. يُسجَّل توقيعك والتاريخ والساعة.", es: "Descarga y lee el documento y firma abajo. Se registran tu firma, la fecha y la hora.", zh: "请下载并阅读文件，然后在下方签名。系统会记录您的签名及日期时间。" },
  "dres.signer": { fr: "Signer", en: "Sign", ar: "وقّع", es: "Firmar", zh: "签署" },
  "dres.effacer": { fr: "Effacer", en: "Clear", ar: "مسح", es: "Borrar", zh: "清除" },
  "dres.zoneSignature": { fr: "Zone de signature", en: "Signature area", ar: "منطقة التوقيع", es: "Zona de firma", zh: "签名区域" },
  "dres.fermer": { fr: "Fermer", en: "Close", ar: "إغلاق", es: "Cerrar", zh: "关闭" },

  "dres.genererEnvoyer": { fr: "Générer et envoyer au client", en: "Generate and send to the customer", ar: "إنشاء وإرسال إلى العميل", es: "Generar y enviar al cliente", zh: "生成并发送给客户" },
  "dres.genererContrat": { fr: "Générer le contrat", en: "Generate the contract", ar: "إنشاء العقد", es: "Generar el contrato", zh: "生成合同" },
  "dres.emettreX": { fr: "Émettre : {doc}", en: "Issue: {doc}", ar: "إصدار: {doc}", es: "Emitir: {doc}", zh: "出具：{doc}" },
  "dres.emettreEnvoyerX": { fr: "Émettre et envoyer : {doc}", en: "Issue and send: {doc}", ar: "إصدار وإرسال: {doc}", es: "Emitir y enviar: {doc}", zh: "出具并发送：{doc}" },
  "dres.genererX": { fr: "Générer : {doc}", en: "Generate: {doc}", ar: "إنشاء: {doc}", es: "Generar: {doc}", zh: "生成：{doc}" },
  "dres.verrouF": { fr: "{doc} : incluse dans {formule}.", en: "{doc}: included in {formule}.", ar: "{doc}: مشمولة في {formule}.", es: "{doc}: incluida en {formule}.", zh: "{doc}：包含于{formule}。" },
  "dres.verrouM": { fr: "{doc} : inclus dans {formule}.", en: "{doc}: included in {formule}.", ar: "{doc}: مشمول في {formule}.", es: "{doc}: incluido en {formule}.", zh: "{doc}：包含于{formule}。" },
  "dres.verrouEnvoi": { fr: "Envoi au client, signature en ligne et votre logo : inclus dans l'Espace Pro.", en: "Sending to the customer, online signature and your logo: included in the Pro Space.", ar: "الإرسال إلى العميل والتوقيع الإلكتروني وشعارك: مشمولة في المساحة الاحترافية.", es: "Envío al cliente, firma en línea y tu logotipo: incluidos en el Espacio Pro.", zh: "发送给客户、在线签署及您的标志：包含于专业空间。" },

  "dres.okEmisEnvoye": { fr: "{doc} : émis et envoyé dans l'espace du client.", en: "{doc}: issued and sent to the customer's account.", ar: "{doc}: صدرت وأُرسلت إلى حساب العميل.", es: "{doc}: emitido y enviado a la cuenta del cliente.", zh: "{doc}：已出具并发送到客户账户。" },
  "dres.okGenere": { fr: "{doc} : généré. Téléchargez-le pour le remettre au client.", en: "{doc}: generated. Download it to hand it to the customer.", ar: "{doc}: تم الإنشاء. نزّلها لتسليمها للعميل.", es: "{doc}: generado. Descárgalo para entregarlo al cliente.", zh: "{doc}：已生成。请下载后交给客户。" },
  "dres.okEnvoye": { fr: "Envoyé dans l'espace du client.", en: "Sent to the customer's account.", ar: "أُرسلت إلى حساب العميل.", es: "Enviado a la cuenta del cliente.", zh: "已发送到客户账户。" },
  "dres.okAnnule": { fr: "Document annulé. Vous pouvez en émettre un nouveau.", en: "Document cancelled. You can issue a new one.", ar: "أُلغيت الوثيقة. يمكنك إصدار وثيقة جديدة.", es: "Documento anulado. Puedes emitir uno nuevo.", zh: "文件已作废，您可以重新出具。" },
  "dres.okAvoir": { fr: "Avoir émis et envoyé au client.", en: "Credit note issued and sent to the customer.", ar: "صدر الإشعار الدائن وأُرسل إلى العميل.", es: "Nota de crédito emitida y enviada al cliente.", zh: "贷记单已出具并发送给客户。" },
  "dres.okSigne": { fr: "Document signé. Le partenaire est prévenu.", en: "Document signed. The partner has been notified.", ar: "وُقّعت الوثيقة، وتم إشعار الشريك.", es: "Documento firmado. Se ha avisado al socio.", zh: "文件已签署，已通知合作伙伴。" },
  "dres.impossible": { fr: "Action impossible.", en: "Action not possible.", ar: "تعذّر تنفيذ الإجراء.", es: "Acción imposible.", zh: "无法执行此操作。" },
  "dres.completez": { fr: "Complétez-les dans l'onglet Documents de votre espace.", en: "Complete them in the Documents tab of your space.", ar: "أكمِلها في تبويب «الوثائق» في مساحتك.", es: "Complétalos en la pestaña Documentos de tu espacio.", zh: "请在您空间的「文件」标签页中补全。" },
};
