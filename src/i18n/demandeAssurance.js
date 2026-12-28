// Demande d'assurance (/insurance-request) : textes propres à l'assurance.
// Les textes communs avec la demande de service reprennent les clés si.dem.*.
const demandeAssurance = {
  "as.t.auto": { fr: "Assurance auto (véhicule personnel)", en: "Car insurance (personal vehicle)", ar: "تأمين السيارة (مركبة شخصية)", es: "Seguro de auto (vehículo personal)", zh: "汽车保险（私家车）" },
  "as.t.location": { fr: "Assurance location (véhicule loué)", en: "Rental insurance (rented vehicle)", ar: "تأمين الكراء (مركبة مكتراة)", es: "Seguro de alquiler (vehículo alquilado)", zh: "租车保险（租赁车辆）" },
  "as.t.import_export": { fr: "Assurance import/export", en: "Import/export insurance", ar: "تأمين الاستيراد/التصدير", es: "Seguro de importación/exportación", zh: "进出口保险" },
  "as.mois1": { fr: "{n} mois", en: "{n} month", ar: "{n} شهر", es: "{n} mes", zh: "{n} 个月" },
  "as.mois": { fr: "{n} mois", en: "{n} months", ar: "{n} شهر", es: "{n} meses", zh: "{n} 个月" },
  "as.titre": { fr: "Demande d'assurance", en: "Insurance request", ar: "طلب تأمين", es: "Solicitud de seguro", zh: "保险申请" },
  "as.intro": { fr: "Auto, location ou import/export — notre équipe étudie votre dossier et vous propose une prime adaptée.", en: "Car, rental or import/export — our team reviews your file and offers you a suitable premium.", ar: "سيارة أو كراء أو استيراد/تصدير — يدرس فريقنا ملفك ويقترح عليك قسطًا مناسبًا.", es: "Auto, alquiler o importación/exportación: nuestro equipo estudia su expediente y le propone una prima adaptada.", zh: "汽车、租车或进出口——我们的团队会审核您的资料并为您提供合适的保费。" },
  "as.type": { fr: "Type d'assurance", en: "Insurance type", ar: "نوع التأمين", es: "Tipo de seguro", zh: "保险类型" },
  "as.duree": { fr: "Durée de couverture souhaitée", en: "Desired coverage period", ar: "مدة التغطية المرغوبة", es: "Duración de cobertura deseada", zh: "期望的保障期限" },
  "as.notesEx": { fr: "Précisez votre besoin (usage, antécédents, etc.)", en: "Describe your needs (use, history, etc.)", ar: "حدّد احتياجك (الاستعمال، السوابق، إلخ)", es: "Precise su necesidad (uso, antecedentes, etc.)", zh: "请说明您的需求（用途、既往记录等）" },
  "as.prime": { fr: "Prime proposée : {montant}", en: "Premium offered: {montant}", ar: "القسط المقترح: {montant}", es: "Prima propuesta: {montant}", zh: "建议保费：{montant}" },
  "as.payee": { fr: "Payée", en: "Paid", ar: "مدفوعة", es: "Pagada", zh: "已支付" },
  "as.direct": { fr: "Cette prime se règle directement auprès de l'assureur, qui vous transmet son contrat. VIT AUTO vous met en relation et n'encaisse pas la prime.", en: "This premium is paid directly to the insurer, who sends you their contract. VIT AUTO puts you in touch and does not collect the premium.", ar: "يُدفع هذا القسط مباشرة لشركة التأمين التي ترسل إليك عقدها. VIT AUTO تضعك على اتصال ولا تحصّل القسط.", es: "Esta prima se paga directamente a la aseguradora, que le envía su contrato. VIT AUTO le pone en contacto y no cobra la prima.", zh: "该保费直接支付给保险公司，由其向您发送合同。VIT AUTO 仅为您牵线，不代收保费。" },
};

export default demandeAssurance;
