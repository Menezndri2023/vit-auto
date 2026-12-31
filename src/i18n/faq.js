/**
 * Traductions — page /faq.
 *
 * Cinq réponses ne décrivaient plus la plateforme. Corrigées ici, pas
 * seulement traduites — une FAQ fausse produit des tickets de support et,
 * pour les commissions, un désaccord contractuel :
 *
 *  · « Oui, une réservation invité est possible » — faux depuis le Booking
 *    Engine (server/routes/bookings.js : `optionalAuth` remplacé par
 *    `authenticate`). Un visiteur suivait le conseil et se heurtait à un mur.
 *  · « La confirmation est immédiate » — aucune annonce publiée n'a la
 *    réservation instantanée activée ; la demande passe par le partenaire.
 *    Même correction que la carte « Réservation en 2 minutes » de l'accueil.
 *  · « 15 % sur les locations et 3 % sur les ventes en tarif standard […]
 *    1,5 % ou 2 % sur les ventes » — la grille réellement facturée
 *    (server/scripts/setCommissionRates.mjs) est : standard location 15 %,
 *    vente et essai 5 %, export 5 %, chauffeur 15 % ; fondateur 10 %, 3 %,
 *    3 %, 10 %. Un partenaire pouvait lire 3 % et payer 5 %. Grille unique
 *    depuis le 2026-10-27 : 10 / 2 / 3 (export) / 5-7 (pièces local-export) / 10 / 10.
 *  · « 15 DH de base + 3 DH/km » — tarif marocain servi à tous les pays,
 *    alors que le calcul est par pays (server/services/deliveryFee.js).
 *  · « 20+ pays » — 28 pays configurés.
 */
export default {

  "faq.metaTitle": { fr: "Questions fréquentes", en: "Frequently asked questions", ar: "الأسئلة الشائعة", es: "Preguntas frecuentes", zh: "常见问题" },
  "faq.metaDesc": {
    fr: "Tout ce qu'il faut savoir avant de louer, acheter ou importer un véhicule avec VIT AUTO.",
    en: "Everything you need to know before renting, buying or importing a vehicle with VIT AUTO.",
    ar: "كل ما تحتاج معرفته قبل استئجار أو شراء أو استيراد مركبة مع VIT AUTO.",
    es: "Todo lo que necesitas saber antes de alquilar, comprar o importar un vehículo con VIT AUTO.",
    zh: "在 VIT AUTO 租车、购车或进口前需要了解的一切。",
  },
  "faq.badge":    { fr: "AIDE & SUPPORT", en: "HELP & SUPPORT", ar: "المساعدة والدعم", es: "AYUDA Y SOPORTE", zh: "帮助与支持" },
  "faq.notFound": { fr: "Vous ne trouvez pas votre réponse ?", en: "Can't find your answer?", ar: "لم تجد إجابتك؟", es: "¿No encuentras tu respuesta?", zh: "没有找到答案？" },
  "faq.callUs":   { fr: "Appelez-nous", en: "Call us", ar: "اتصل بنا", es: "Llámanos", zh: "致电我们" },
  "faq.or":       { fr: "ou", en: "or", ar: "أو", es: "o", zh: "或" },
  "faq.chatUs":   { fr: "chattez avec nous", en: "chat with us", ar: "تحدث معنا", es: "chatea con nosotros", zh: "在线咨询" },

  // ─── Réservation ──────────────────────────────────────────────────────────
  "faq.cat.booking": { fr: "Réservation", en: "Booking", ar: "الحجز", es: "Reserva", zh: "预订" },
  "faq.booking.1.q": { fr: "Comment réserver un véhicule ?", en: "How do I book a vehicle?", ar: "كيف أحجز مركبة؟", es: "¿Cómo reservo un vehículo?", zh: "如何预订车辆？" },
  "faq.booking.1.a": {
    fr: "Depuis le catalogue, choisissez un véhicule, cliquez sur « Réserver » puis suivez les 3 étapes : informations personnelles, vérification d'identité et paiement. Votre reçu de réservation est généré automatiquement ; le partenaire confirme ensuite votre demande, et vous suivez sa réponse par e-mail et dans votre espace.",
    en: "From the catalogue, pick a vehicle, click “Book” and follow the 3 steps: personal details, identity verification and payment. Your booking receipt is generated automatically; the partner then confirms your request, and you follow their reply by email and in your account.",
    ar: "من الفهرس، اختر مركبة واضغط «احجز» ثم اتبع الخطوات الثلاث: المعلومات الشخصية والتحقق من الهوية والدفع. يُنشأ إيصال حجزك تلقائياً، ثم يؤكد الشريك طلبك، وتتابع رده بالبريد وفي حسابك.",
    es: "Desde el catálogo, elige un vehículo, haz clic en «Reservar» y sigue los 3 pasos: datos personales, verificación de identidad y pago. Tu recibo de reserva se genera automáticamente; después el socio confirma tu solicitud y sigues su respuesta por correo y en tu cuenta.",
    zh: "在车源页选择车辆，点击「预订」并完成三步：填写个人信息、身份验证、支付。系统自动生成预订收据；随后由商家确认您的申请，您可通过邮件和账户查看答复。",
  },
  "faq.booking.2.q": { fr: "Puis-je réserver sans compte ?", en: "Can I book without an account?", ar: "هل يمكنني الحجز بدون حساب؟", es: "¿Puedo reservar sin cuenta?", zh: "没有账户可以预订吗？" },
  "faq.booking.2.a": {
    fr: "Non. Un compte est obligatoire pour toute réservation : la réservation doit être rattachée à une identité vérifiée, et c'est ce qui vous permet de suivre votre demande, de retrouver votre reçu et les documents du partenaire, et d'être assisté en cas de litige.",
    en: "No. An account is required for every booking: the booking must be tied to a verified identity, and that is what lets you follow your request, find your receipt and the partner's documents, and be helped in case of a dispute.",
    ar: "لا. الحساب إلزامي لأي حجز: يجب أن يرتبط الحجز بهوية موثّقة، وهذا ما يتيح لك متابعة طلبك واسترجاع إيصالك ووثائق الشريك والحصول على المساعدة عند أي نزاع.",
    es: "No. Se requiere una cuenta para toda reserva: la reserva debe vincularse a una identidad verificada, y eso es lo que te permite seguir tu solicitud, recuperar tu recibo y los documentos del socio, y recibir ayuda en caso de litigio.",
    zh: "不可以。所有预订均需账户：预订必须绑定经验证的身份，您也因此能跟进申请、取回收据和合作伙伴的文件，并在发生纠纷时获得协助。",
  },
  "faq.booking.3.q": { fr: "Comment annuler une réservation ?", en: "How do I cancel a booking?", ar: "كيف ألغي حجزاً؟", es: "¿Cómo cancelo una reserva?", zh: "如何取消预订？" },
  "faq.booking.3.a": {
    fr: "Rendez-vous dans Tableau de bord > Mes réservations, puis cliquez sur « Annuler ». Les conditions d'annulation (remboursement, délai) sont affichées sur l'annonce et rappelées dans votre réservation.",
    en: "Go to Dashboard > My bookings, then click “Cancel”. The cancellation terms (refund, notice period) are shown on the listing and repeated in your booking.",
    ar: "اذهب إلى لوحة التحكم < حجوزاتي، ثم اضغط «إلغاء». شروط الإلغاء (الاسترداد والمهلة) معروضة في الإعلان ومذكورة في حجزك.",
    es: "Ve a Panel > Mis reservas y haz clic en «Cancelar». Las condiciones de cancelación (reembolso, plazo) se muestran en el anuncio y se recuerdan en tu reserva.",
    zh: "进入「仪表盘 > 我的预订」，点击「取消」。退款与时限等取消条款显示在车源页面，并在您的预订中再次列明。",
  },
  "faq.booking.4.q": { fr: "Quelle est la durée minimale de location ?", en: "What is the minimum rental period?", ar: "ما هي المدة الدنيا للإيجار؟", es: "¿Cuál es la duración mínima de alquiler?", zh: "最短租期是多久？" },
  "faq.booking.4.a": {
    fr: "La durée minimale est de 1 jour (24 h). Certains partenaires proposent des locations à l'heure — cela est précisé dans l'annonce.",
    en: "The minimum is 1 day (24 hours). Some partners offer hourly rentals — this is stated in the listing.",
    ar: "الحد الأدنى يوم واحد (٢٤ ساعة). بعض الشركاء يقدمون تأجيراً بالساعة، ويُذكر ذلك في الإعلان.",
    es: "La duración mínima es de 1 día (24 h). Algunos socios ofrecen alquiler por horas — se indica en el anuncio.",
    zh: "最短租期为 1 天（24 小时）。部分商家提供按小时租赁，车源页面会注明。",
  },

  // ─── Paiement ─────────────────────────────────────────────────────────────
  "faq.cat.payment": { fr: "Paiement", en: "Payment", ar: "الدفع", es: "Pago", zh: "支付" },
  "faq.payment.1.q": { fr: "Quels modes de paiement acceptez-vous ?", en: "Which payment methods do you accept?", ar: "ما طرق الدفع المقبولة؟", es: "¿Qué métodos de pago aceptáis?", zh: "支持哪些支付方式？" },
  "faq.payment.1.a": {
    fr: "Vous payez directement le partenaire, par les moyens qu'il accepte : selon le pays, mobile money (Orange Money, Wave, MTN, Moov…), carte, virement ou espèces. Ils sont indiqués sur l'annonce et dans votre réservation. VIT AUTO n'encaisse pas le paiement pour le compte des partenaires.",
    en: "You pay the partner directly, by the methods they accept: depending on the country, mobile money (Orange Money, Wave, MTN, Moov…), card, bank transfer or cash. They are shown on the listing and in your booking. VIT AUTO does not collect payment on partners' behalf.",
    ar: "تدفع للشريك مباشرة بالوسائل التي يقبلها: حسب البلد، الدفع عبر الهاتف (أورنج موني، ويف، MTN، موف…) أو البطاقة أو التحويل أو نقداً. وهي مذكورة في الإعلان وفي حجزك. لا تحصّل VIT AUTO المدفوعات نيابةً عن الشركاء.",
    es: "Pagas directamente al socio, con los medios que acepta: según el país, dinero móvil (Orange Money, Wave, MTN, Moov…), tarjeta, transferencia o efectivo. Se indican en el anuncio y en tu reserva. VIT AUTO no cobra por cuenta de los socios.",
    zh: "您直接向商家付款，使用其接受的方式：视国家而定，可用移动支付（Orange Money、Wave、MTN、Moov 等）、银行卡、转账或现金。具体方式显示在信息页及您的预订中。VIT AUTO 不代商家收款。",
  },
  "faq.payment.2.q": { fr: "Le paiement est-il sécurisé ?", en: "Is payment secure?", ar: "هل الدفع آمن؟", es: "¿El pago es seguro?", zh: "支付安全吗？" },
  "faq.payment.2.a": {
    fr: "Oui. Toutes les transactions sont chiffrées (TLS 1.3). Les données bancaires ne sont jamais stockées sur nos serveurs.",
    en: "Yes. All transactions are encrypted (TLS 1.3). Banking details are never stored on our servers.",
    ar: "نعم. جميع المعاملات مشفّرة (TLS 1.3)، ولا تُخزَّن البيانات البنكية أبداً على خوادمنا.",
    es: "Sí. Todas las transacciones están cifradas (TLS 1.3). Los datos bancarios nunca se almacenan en nuestros servidores.",
    zh: "是的。所有交易均经 TLS 1.3 加密，银行信息绝不存储于我们的服务器。",
  },
  "faq.payment.3.q": { fr: "Qu'est-ce que la caution ?", en: "What is the deposit?", ar: "ما هي الوديعة؟", es: "¿Qué es la fianza?", zh: "什么是押金？" },
  "faq.payment.3.a": {
    fr: "La caution est un dépôt de garantie remboursé intégralement après restitution du véhicule en bon état. Son montant est précisé dans chaque annonce, et il est réglé directement au partenaire : il ne fait pas partie du total payé sur VIT AUTO.",
    en: "The deposit is a security amount refunded in full once the vehicle is returned in good condition. Its amount is stated in each listing, and it is paid directly to the partner: it is not part of the total paid on VIT AUTO.",
    ar: "الوديعة مبلغ ضمان يُعاد بالكامل بعد إرجاع المركبة بحالة جيدة. يُذكر مقدارها في كل إعلان، وتُدفع مباشرة إلى الشريك: فهي ليست جزءاً من المبلغ الإجمالي المدفوع على VIT AUTO.",
    es: "La fianza es un depósito de garantía reembolsado íntegramente tras devolver el vehículo en buen estado. Su importe se indica en cada anuncio y se paga directamente al socio: no forma parte del total pagado en VIT AUTO.",
    zh: "押金是一笔保证金，车辆完好归还后全额退还。金额在每条车源中注明，并直接支付给商家：不计入在 VIT AUTO 支付的总额。",
  },
  "faq.payment.4.q": { fr: "Quand suis-je débité ?", en: "When am I charged?", ar: "متى يتم الخصم مني؟", es: "¿Cuándo se me cobra?", zh: "何时扣款？" },
  "faq.payment.4.a": {
    fr: "Vous ne payez rien à VIT AUTO pour réserver : vous réglez directement le partenaire, au moment et par les moyens indiqués dans votre réservation. En cas d'annulation, un éventuel remboursement se règle avec le partenaire, selon les conditions affichées sur l'annonce.",
    en: "You pay nothing to VIT AUTO to book: you pay the partner directly, at the time and by the methods shown in your booking. If you cancel, any refund is settled with the partner, under the terms shown on the listing.",
    ar: "لا تدفع أي شيء لـ VIT AUTO عند الحجز: تدفع للشريك مباشرة، في الوقت وبالوسائل المبيّنة في حجزك. عند الإلغاء، تتم تسوية أي استرداد مع الشريك وفق الشروط المعروضة في الإعلان.",
    es: "No pagas nada a VIT AUTO para reservar: pagas directamente al socio, en el momento y por los medios indicados en tu reserva. Si cancelas, el posible reembolso se acuerda con el socio, según las condiciones indicadas en el anuncio.",
    zh: "预订时您无需向 VIT AUTO 支付任何费用：您按预订中注明的时间和方式直接向合作伙伴付款。如取消预订，任何退款均按车辆页面上显示的条件与合作伙伴协商处理。",
  },

  // ─── Livraison ────────────────────────────────────────────────────────────
  "faq.cat.delivery": { fr: "Livraison GPS", en: "GPS delivery", ar: "التوصيل بـ GPS", es: "Entrega GPS", zh: "GPS 配送" },
  "faq.delivery.1.q": { fr: "Comment fonctionne la livraison à domicile ?", en: "How does home delivery work?", ar: "كيف يعمل التوصيل إلى المنزل؟", es: "¿Cómo funciona la entrega a domicilio?", zh: "送车上门如何运作？" },
  "faq.delivery.1.a": {
    fr: "Sélectionnez « Livraison à domicile » lors de la réservation. Votre position GPS sert à calculer la distance réelle entre le partenaire et vous (formule de Haversine). Les frais dépendent de cette distance et du tarif de votre pays ; ils sont affichés avant la confirmation. Le partenaire se déplace ensuite avec le véhicule.",
    en: "Choose “Home delivery” when booking. Your GPS position is used to compute the real distance between you and the partner (Haversine formula). The fee depends on that distance and your country's rate, and is shown before you confirm. The partner then brings the vehicle to you.",
    ar: "اختر «التوصيل إلى المنزل» عند الحجز. يُستخدم موقعك عبر GPS لحساب المسافة الفعلية بينك وبين الشريك (صيغة هافرساين). تعتمد الرسوم على هذه المسافة وعلى تعرفة بلدك، وتُعرض قبل التأكيد. ثم يتنقل الشريك بالمركبة إليك.",
    es: "Selecciona «Entrega a domicilio» al reservar. Tu posición GPS sirve para calcular la distancia real entre el socio y tú (fórmula de Haversine). La tarifa depende de esa distancia y del precio de tu país, y se muestra antes de confirmar. El socio se desplaza después con el vehículo.",
    zh: "预订时选择「送车上门」。系统用您的 GPS 位置计算您与商家之间的实际距离（Haversine 公式）。费用取决于该距离与您所在国的费率，并在确认前显示。随后由商家将车辆送达。",
  },
  "faq.delivery.2.q": { fr: "Comment le partenaire trouve mon adresse ?", en: "How does the partner find my address?", ar: "كيف يجد الشريك عنواني؟", es: "¿Cómo encuentra el socio mi dirección?", zh: "商家如何找到我的地址？" },
  "faq.delivery.2.a": {
    fr: "Lors de la réservation, vous partagez votre position GPS ou saisissez une adresse précise. Cette information est transmise au partenaire après confirmation du paiement.",
    en: "When booking, you share your GPS position or enter a precise address. That information is passed to the partner once payment is confirmed.",
    ar: "عند الحجز، تشارك موقعك عبر GPS أو تُدخل عنواناً دقيقاً. تُرسَل هذه المعلومة إلى الشريك بعد تأكيد الدفع.",
    es: "Al reservar, compartes tu posición GPS o introduces una dirección precisa. Esa información se transmite al socio tras confirmar el pago.",
    zh: "预订时，您可共享 GPS 位置或填写准确地址。付款确认后，该信息将转交商家。",
  },
  "faq.delivery.3.q": { fr: "Puis-je retirer le véhicule en agence ?", en: "Can I pick the vehicle up at the agency?", ar: "هل يمكنني استلام المركبة من الوكالة؟", es: "¿Puedo recoger el vehículo en la agencia?", zh: "可以到店取车吗？" },
  "faq.delivery.3.a": {
    fr: "Oui. Choisissez « Retrait en agence » — c'est gratuit. L'adresse exacte du partenaire vous est communiquée après confirmation de la réservation.",
    en: "Yes. Choose “Agency pickup” — it is free. The partner's exact address is given to you once the booking is confirmed.",
    ar: "نعم. اختر «الاستلام من الوكالة» — وهو مجاني. يُبلَّغ عنوان الشريك الدقيق بعد تأكيد الحجز.",
    es: "Sí. Elige «Recogida en agencia» — es gratis. La dirección exacta del socio se te comunica tras confirmar la reserva.",
    zh: "可以。选择「到店自取」，免费。预订确认后将告知商家的准确地址。",
  },
  "faq.delivery.4.q": { fr: "Dans quelles villes livrez-vous ?", en: "Which cities do you deliver to?", ar: "في أي مدن تقومون بالتوصيل؟", es: "¿En qué ciudades entregáis?", zh: "配送覆盖哪些城市？" },
  "faq.delivery.4.a": {
    fr: "VIT AUTO est d'abord présent au Maroc, et aussi en France. La couverture d'une ville dépend des partenaires qui y publient : les pages par ville en donnent la liste réelle.",
    en: "VIT AUTO operates first and foremost in Morocco, and also in France. Coverage of a city depends on the partners listing there: the city pages show the actual list.",
    ar: "تتواجد VIT AUTO أولاً في المغرب، وكذلك في فرنسا. تتوقف تغطية أي مدينة على الشركاء الذين ينشرون فيها: صفحات المدن تعرض القائمة الفعلية.",
    es: "VIT AUTO está presente ante todo en Marruecos, y también en Francia. La cobertura de una ciudad depende de los socios que publican en ella: las páginas por ciudad muestran la lista real.",
    zh: "VIT AUTO 主要服务摩洛哥，同时覆盖法国。某个城市能否提供服务取决于当地发布车辆的合作方：各城市页面列出实际情况。",
  },

  // ─── Partenaires ──────────────────────────────────────────────────────────
  "faq.cat.partners": { fr: "Partenaires", en: "Partners", ar: "الشركاء", es: "Socios", zh: "合作伙伴" },
  "faq.partners.1.q": { fr: "Comment devenir partenaire ?", en: "How do I become a partner?", ar: "كيف أصبح شريكاً؟", es: "¿Cómo me hago socio?", zh: "如何成为合作伙伴？" },
  "faq.partners.1.a": {
    fr: "Créez un compte avec le rôle « Partenaire », puis choisissez : rejoindre l'Offre Partenaire Fondateur (lettre d'intention + accord, Espace Pro offert 12 mois) ou continuer gratuitement. Renseignez ensuite votre identité et publiez votre première annonce ; l'adresse exacte est obligatoire pour le calcul de livraison.",
    en: "Create an account with the “Partner” role, then choose: join the Founding Partner Offer (letter of intent + agreement, Pro space free for 12 months) or continue for free. Then fill in your identity and publish your first listing; the exact address is required for the delivery calculation.",
    ar: "أنشئ حساباً بدور «شريك»، ثم اختر: الانضمام إلى عرض الشريك (خطاب نوايا + اتفاقية، الفضاء الاحترافي مجاناً لمدة 12 شهراً) أو المتابعة مجاناً. بعدها أدخل بيانات هويتك وانشر إعلانك الأول؛ العنوان الدقيق إلزامي لاحتساب التوصيل.",
    es: "Crea una cuenta con el rol «Socio» y elige: unirte a la Oferta Socio Fundador (carta de intenciones + acuerdo, Espacio Pro gratis 12 meses) o continuar gratis. Después indica tu identidad y publica tu primer anuncio; la dirección exacta es obligatoria para el cálculo de entrega.",
    zh: "以「合作伙伴」角色注册账户，然后选择：加入合作伙伴优惠（意向书 + 协议，免费享用专业空间 12 个月），或继续免费使用。随后填写身份信息并发布首条车源；配送费用计算需要准确地址。",
  },
  "faq.partners.2.q": { fr: "Quelles sont les commissions ?", en: "What are the commission rates?", ar: "ما هي نسب العمولة؟", es: "¿Cuáles son las comisiones?", zh: "佣金是多少？" },
  "faq.partners.2.a": {
    fr: "Grille des fondateurs et des abonnés à l'Espace Pro : 10 % sur les locations, 2 % sur les ventes de véhicules (importés ou exportés compris) et demandes d'essai, 5 % sur les pièces détachées, en local comme à l'export (sur le prix des pièces seul), 10 % sur les courses chauffeur, 10 % sur les activités et loisirs. Une transaction ne porte qu'un seul taux : ils ne se cumulent jamais (une vente de véhicule importé paie 2 %, jamais 2 % + 3 % ; le 3 % import-export ne vise que des transactions générales éligibles). La logistique est à 0 %. L'Espace Gratuit paie une grille plus élevée : 15 % location, chauffeur et loisirs, 3 % vente, 7 % pièces et leasing, 5 % import-export général.",
    en: "Grid for founders and Pro space subscribers: 10% on rentals, 2% on vehicle sales (imported or exported included) and test-drive requests, 5% on spare parts, local or exported (on the parts price alone), 10% on chauffeur trips, 10% on activities and leisure. A transaction bears a single rate: rates are never cumulated (an imported vehicle sale pays 2%, never 2% + 3%; the 3% import-export rate only covers eligible general transactions). Logistics is at 0%. The Free space pays a higher grid: 15% rental, chauffeur and leisure, 3% sales, 7% parts and leasing, 5% general import-export.",
    ar: "جدول المؤسسين والمشتركين في الفضاء الاحترافي: ١٠٪ على التأجير، و٢٪ على بيع المركبات (بما فيها المستوردة أو المصدّرة) وطلبات تجربة القيادة، و٥٪ على قطع الغيار محلياً أو للتصدير (على ثمن القطع وحده)، و١٠٪ على رحلات السائق، و١٠٪ على الأنشطة والترفيه. لا تحمل المعاملة إلا نسبة واحدة: لا تُجمع النسب أبداً (بيع مركبة مستوردة ٢٪، وليس ٢٪ + ٣٪؛ ونسبة ٣٪ للاستيراد والتصدير تخص المعاملات العامة المؤهلة فقط). الخدمات اللوجستية بنسبة ٠٪. ويدفع الفضاء المجاني جدولاً أعلى: ١٥٪ للتأجير والسائق والترفيه، ٣٪ للبيع، ٧٪ لقطع الغيار والتأجير التمويلي، ٥٪ للاستيراد والتصدير العام.",
    es: "Tabla de fundadores y suscriptores del Espacio Pro: 10 % en alquileres, 2 % en ventas de vehículos (importados o exportados incluidos) y solicitudes de prueba, 5 % en repuestos, locales o exportados (solo sobre el precio de las piezas), 10 % en trayectos con chófer, 10 % en actividades y ocio. Una transacción lleva un solo porcentaje: nunca se acumulan (la venta de un vehículo importado paga 2 %, nunca 2 % + 3 %; el 3 % de importación-exportación solo cubre transacciones generales elegibles). La logística está al 0 %. El Espacio Gratuito paga una tabla más alta: 15 % alquiler, chófer y ocio, 3 % venta, 7 % repuestos y leasing, 5 % importación-exportación general.",
    zh: "创始伙伴与专业空间订阅用户费率：租赁 10%，车辆销售（含进口或出口车辆）与试驾申请 2%，零配件 5%，本地与出口相同（仅按配件价格），司机服务 10%，活动与休闲 10%。每笔交易仅适用一个费率，绝不叠加（进口车辆销售按 2%，绝不按 2% + 3%；3% 进出口费率仅适用于符合条件的一般交易）。物流为 0%。免费空间适用更高费率：租赁、司机与休闲 15%，销售 3%，配件与融资租赁 7%，一般进出口 5%。",
  },

  "faq.partners.3.q": { fr: "Comment sont versés mes revenus ?", en: "How are my earnings paid out?", ar: "كيف تُدفع أرباحي؟", es: "¿Cómo se abonan mis ingresos?", zh: "我的收入如何结算？" },
  "faq.partners.3.a": {
    fr: "Vos clients vous paient directement, par les moyens que vous acceptez : VIT AUTO ne détient jamais votre argent et ne fait aucun reversement. La commission VIT AUTO vous est facturée séparément, pour les transactions conclues sur la plateforme.",
    en: "Your customers pay you directly, by the methods you accept: VIT AUTO never holds your money and makes no payouts. The VIT AUTO commission is invoiced to you separately, for transactions concluded on the platform.",
    ar: "يدفع لكم عملاؤكم مباشرة بالوسائل التي تقبلونها: لا تحتفظ VIT AUTO بأموالكم أبداً ولا تقوم بأي تحويل. تُفوتَر لكم عمولة VIT AUTO بشكل منفصل، عن المعاملات المبرمة عبر المنصة.",
    es: "Tus clientes te pagan directamente, por los medios que aceptas: VIT AUTO nunca retiene tu dinero ni realiza transferencias. La comisión de VIT AUTO se te factura por separado, por las transacciones cerradas en la plataforma.",
    zh: "客户通过您接受的方式直接向您付款：VIT AUTO 从不持有您的资金，也不进行任何转账。VIT AUTO 的佣金针对平台上达成的交易另行向您开具发票。",
  },
  "faq.partners.4.q": { fr: "Puis-je publier depuis l'étranger ?", en: "Can I publish from abroad?", ar: "هل يمكنني النشر من الخارج؟", es: "¿Puedo publicar desde el extranjero?", zh: "可以从国外发布吗？" },
  "faq.partners.4.a": {
    fr: "Oui. VIT AUTO se concentre sur le Maroc, mais vous pouvez publier depuis la France ; les exportateurs (Chine, Émirats arabes unis, Europe…) publient leurs véhicules dans l'espace Import/Export.",
    en: "Yes. VIT AUTO focuses on Morocco, but you can list from France; exporters (China, the UAE, Europe…) list their vehicles in the Import/Export area.",
    ar: "نعم. تركّز VIT AUTO على المغرب، لكن يمكنك النشر من فرنسا؛ وينشر المصدّرون (الصين، الإمارات، أوروبا…) سياراتهم في قسم الاستيراد والتصدير.",
    es: "Sí. VIT AUTO se centra en Marruecos, pero puedes publicar desde Francia; los exportadores (China, Emiratos Árabes Unidos, Europa…) publican sus vehículos en el espacio de Importación/Exportación.",
    zh: "可以。VIT AUTO 以摩洛哥为重点，但您也可以从法国发布；出口商（中国、阿联酋、欧洲等）在「进出口」专区发布车辆。",
  },

  // ─── Import / Export ──────────────────────────────────────────────────────
  "faq.cat.ie": { fr: "Import / Export International", en: "International import / export", ar: "الاستيراد والتصدير الدولي", es: "Importación / exportación internacional", zh: "国际进出口" },
  "faq.ie.1.q": { fr: "Qu'est-ce que le service Import/Export ?", en: "What is the import/export service?", ar: "ما هي خدمة الاستيراد والتصدير؟", es: "¿Qué es el servicio de importación/exportación?", zh: "进出口服务是什么？" },
  "faq.ie.1.a": {
    fr: "VIT AUTO vous permet d'importer des véhicules depuis la Chine, Dubaï ou l'Europe, ou d'en exporter vers l'Afrique et le Maghreb. Nous vous mettons en relation avec des exportateurs, inspecteurs, transporteurs et transitaires, et suivons votre dossier ; chaque prestation est assurée par le professionnel choisi.",
    en: "VIT AUTO lets you import vehicles from China, Dubai or Europe, or export them to Africa and the Maghreb. We connect you with exporters, inspectors, carriers and freight forwarders and track your file; each service is performed by the professional you choose.",
    ar: "تتيح لك VIT AUTO استيراد المركبات من الصين أو دبي أو أوروبا، أو تصديرها إلى إفريقيا والمغرب العربي. نضعك على تواصل مع المصدّرين والمفتشين والناقلين ووكلاء العبور ونتابع ملفك؛ ويؤدي كل خدمة المحترفُ الذي تختاره.",
    es: "VIT AUTO te permite importar vehículos desde China, Dubái o Europa, o exportarlos a África y el Magreb. Te ponemos en contacto con exportadores, inspectores, transportistas y transitarios y seguimos tu expediente; cada servicio lo presta el profesional que elijas.",
    zh: "VIT AUTO 可帮您从中国、迪拜或欧洲进口车辆，或出口至非洲与马格里布地区。我们为您对接出口商、验车机构、承运商与货代，并跟进您的订单；各项服务由您选定的专业方提供。",
  },
  "faq.ie.2.q": { fr: "Quels sont les packs disponibles ?", en: "Which packages are available?", ar: "ما الباقات المتاحة؟", es: "¿Qué paquetes hay disponibles?", zh: "有哪些服务套餐？" },
  "faq.ie.2.a": {
    fr: "Trois formules : Silver (à partir de 299 €) pour la vérification vendeur et l'assistance achat, Gold (à partir de 599 €) avec inspection et suivi logistique, Platinum sur devis pour une gestion complète incluant dédouanement et livraison porte-à-porte.",
    en: "Three tiers: Silver (from €299) for seller verification and purchase assistance, Gold (from €599) with inspection and logistics tracking, Platinum on quotation for full handling including customs clearance and door-to-door delivery.",
    ar: "ثلاث باقات: سيلفر (ابتداءً من ٢٩٩ يورو) للتحقق من البائع ومساعدة الشراء، وجولد (ابتداءً من ٥٩٩ يورو) مع الفحص ومتابعة الشحن، وبلاتينيوم حسب عرض السعر لإدارة كاملة تشمل التخليص الجمركي والتسليم من الباب إلى الباب.",
    es: "Tres fórmulas: Silver (desde 299 €) para verificación del vendedor y asistencia en la compra, Gold (desde 599 €) con inspección y seguimiento logístico, Platinum bajo presupuesto para una gestión completa con despacho aduanero y entrega puerta a puerta.",
    zh: "三档方案：Silver（299 欧元起）含卖方核验与购车协助；Gold（599 欧元起）含验车与物流跟踪；Platinum 按需报价，提供含清关与门到门交付的全流程服务。",
  },
  "faq.ie.3.q": { fr: "Combien coûte une inspection avant achat ?", en: "How much does a pre-purchase inspection cost?", ar: "كم تكلفة الفحص قبل الشراء؟", es: "¿Cuánto cuesta una inspección previa a la compra?", zh: "购前验车的费用是多少？" },
  "faq.ie.3.a": {
    fr: "L'inspection Standard démarre à 79 €, l'inspection Premium à 199 €. Le rapport est transmis avant tout engagement d'achat.",
    en: "The Standard inspection starts at €79, the Premium inspection at €199. The report is delivered before any purchase commitment.",
    ar: "يبدأ الفحص القياسي من ٧٩ يورو، والفحص المميز من ١٩٩ يورو. يُسلَّم التقرير قبل أي التزام بالشراء.",
    es: "La inspección Estándar empieza en 79 €, la Premium en 199 €. El informe se entrega antes de cualquier compromiso de compra.",
    zh: "标准验车 79 欧元起，高级验车 199 欧元起。报告在您作出任何购买承诺前交付。",
  },
  "faq.ie.4.q": { fr: "Qui peut utiliser le service Import/Export ?", en: "Who can use the import/export service?", ar: "من يمكنه استخدام خدمة الاستيراد والتصدير؟", es: "¿Quién puede usar el servicio de importación/exportación?", zh: "谁可以使用进出口服务？" },
  "faq.ie.4.a": {
    fr: "Toute personne souhaitant acheter un véhicule à l'international, particulier comme professionnel. Les importateurs et concessionnaires bénéficient de conditions préférentielles via le plan Premium.",
    en: "Anyone wishing to buy a vehicle internationally, private individual or professional. Importers and dealers get preferential terms through the Premium plan.",
    ar: "أي شخص يرغب في شراء مركبة دولياً، فرداً كان أو محترفاً. يحصل المستوردون والوكلاء على شروط تفضيلية عبر باقة بريميوم.",
    es: "Cualquier persona que desee comprar un vehículo a nivel internacional, particular o profesional. Importadores y concesionarios obtienen condiciones preferentes con el plan Premium.",
    zh: "任何希望跨境购车的个人或企业均可使用。进口商与经销商可通过 Premium 套餐享受优惠条件。",
  },
  "faq.ie.5.q": { fr: "Depuis quels pays puis-je importer ?", en: "Which countries can I import from?", ar: "من أي بلدان يمكنني الاستيراد؟", es: "¿Desde qué países puedo importar?", zh: "可以从哪些国家进口？" },
  "faq.ie.5.a": {
    fr: "Principalement depuis la Chine (BYD, Geely, Chery…), les Émirats arabes unis (Dubaï) et l'Europe (Allemagne, France, Belgique, Pays-Bas, Espagne, Italie). La liste s'étend régulièrement.",
    en: "Mainly from China (BYD, Geely, Chery…), the United Arab Emirates (Dubai) and Europe (Germany, France, Belgium, the Netherlands, Spain, Italy). The list keeps growing.",
    ar: "بشكل أساسي من الصين (BYD وGeely وChery…) والإمارات العربية المتحدة (دبي) وأوروبا (ألمانيا وفرنسا وبلجيكا وهولندا وإسبانيا وإيطاليا). القائمة تتوسع باستمرار.",
    es: "Principalmente desde China (BYD, Geely, Chery…), los Emiratos Árabes Unidos (Dubái) y Europa (Alemania, Francia, Bélgica, Países Bajos, España, Italia). La lista se amplía con regularidad.",
    zh: "主要来自中国（比亚迪、吉利、奇瑞等）、阿联酋（迪拜）以及欧洲（德国、法国、比利时、荷兰、西班牙、意大利）。清单会持续扩展。",
  },

  // ─── Sécurité ─────────────────────────────────────────────────────────────
  "faq.cat.security": { fr: "Sécurité & Données", en: "Security & data", ar: "الأمان والبيانات", es: "Seguridad y datos", zh: "安全与数据" },
  "faq.security.1.q": { fr: "Comment mes données sont-elles protégées ?", en: "How is my data protected?", ar: "كيف تُحمى بياناتي؟", es: "¿Cómo se protegen mis datos?", zh: "我的数据如何受到保护？" },
  "faq.security.1.a": {
    fr: "Conformément au RGPD et à la loi marocaine 09-08, vos données sont chiffrées (TLS 1.3), ne sont jamais revendues et sont supprimables sur demande. Consultez notre politique de confidentialité.",
    en: "In line with the GDPR and Moroccan law 09-08, your data is encrypted (TLS 1.3), never resold and can be deleted on request. See our privacy policy.",
    ar: "وفقاً للائحة العامة لحماية البيانات والقانون المغربي ٠٩-٠٨، بياناتك مشفّرة (TLS 1.3) ولا تُباع أبداً ويمكن حذفها عند الطلب. راجع سياسة الخصوصية لدينا.",
    es: "Conforme al RGPD y a la ley marroquí 09-08, tus datos están cifrados (TLS 1.3), nunca se revenden y se pueden eliminar a petición. Consulta nuestra política de privacidad.",
    zh: "依据 GDPR 与摩洛哥 09-08 号法律，您的数据经 TLS 1.3 加密，绝不转售，并可应要求删除。详见我们的隐私政策。",
  },
  "faq.security.2.q": { fr: "Que se passe-t-il en cas d'accident ?", en: "What happens in case of an accident?", ar: "ماذا يحدث في حالة وقوع حادث؟", es: "¿Qué ocurre en caso de accidente?", zh: "发生事故怎么办？" },
  "faq.security.2.a": {
    fr: "Mettez-vous en sécurité et appelez les secours si nécessaire. Prévenez ensuite le loueur, dont les coordonnées figurent sur votre contrat : la déclaration se fait auprès de l'assurance du véhicule, selon les conditions du loueur indiquées dans l'annonce et le contrat. Le service client VIT AUTO, joignable 7j/7, vous accompagne dans vos échanges avec le loueur.",
    en: "Get to safety and call the emergency services if needed. Then inform the rental company, whose details are on your contract: the claim is made with the vehicle's insurer, under the rental company's conditions stated in the listing and the contract. VIT AUTO customer service, available 7 days a week, helps you in your exchanges with the rental company.",
    ar: "احرص على سلامتك واتصل بالإسعاف عند الحاجة. ثم أبلغ شركة التأجير، وتجد بياناتها في عقدك: يتم التصريح لدى تأمين السيارة وفق شروط المؤجر المذكورة في الإعلان والعقد. تساعدك خدمة عملاء VIT AUTO، المتاحة طوال أيام الأسبوع، في تواصلك مع المؤجر.",
    es: "Ponte a salvo y llama a los servicios de emergencia si es necesario. Después avisa a la empresa de alquiler, cuyos datos figuran en tu contrato: la declaración se hace ante el seguro del vehículo, según las condiciones del arrendador indicadas en el anuncio y el contrato. El servicio de atención al cliente de VIT AUTO, disponible los 7 días de la semana, te acompaña en tus gestiones con el arrendador.",
    zh: "请先确保安全，必要时拨打急救电话。然后通知租车公司（联系方式见您的合同）：事故申报向车辆的保险公司提出，依照广告和合同中写明的租车方条件办理。VIT AUTO 客服每周 7 天在线，协助您与租车方沟通。",
  },
  "faq.security.3.q": { fr: "Les véhicules sont-ils vérifiés ?", en: "Are the vehicles checked?", ar: "هل يتم التحقق من المركبات؟", es: "¿Se verifican los vehículos?", zh: "车辆经过核验吗？" },
  "faq.security.3.a": {
    fr: "Seuls les partenaires vérifiés publient : leur identité est contrôlée (pièce d'identité et selfie), et un chauffeur indépendant fournit en plus son permis ; une société répond de ses chauffeurs. Le badge « Entreprise vérifiée » signale les entreprises dont notre équipe a contrôlé le registre de commerce. Une annonce complète est publiée tout de suite ; un contrôle automatique signale les annonces à revoir, et notre équipe suspend celles qui ne respectent pas les règles.",
    en: "Only verified partners can publish: their identity is checked (ID document and selfie), an independent chauffeur also provides their driving licence; a company answers for its drivers. The “Verified business” badge marks companies whose trade register our team has checked. A complete listing goes live right away; an automatic check flags listings to review, and our team suspends any that break the rules.",
    ar: "لا ينشر إلا الشركاء الموثَّقون: يتم التحقق من هويتهم (وثيقة الهوية وصورة ذاتية)، ويقدّم السائق المستقل أيضاً رخصة السياقة؛ والشركة مسؤولة عن سائقيها. تشير شارة «شركة موثّقة» إلى الشركات التي تحقق فريقنا من سجلها التجاري. يُنشر الإعلان المكتمل فوراً؛ ويرصد فحص تلقائي الإعلانات التي تحتاج إلى مراجعة، ويعلّق فريقنا ما يخالف القواعد.",
    es: "Solo publican los socios verificados: se comprueba su identidad (documento de identidad y selfi), y un chófer independiente aporta además su permiso de conducir; una empresa responde de sus conductores. La insignia «Empresa verificada» señala las empresas cuyo registro mercantil ha comprobado nuestro equipo. Un anuncio completo se publica de inmediato; un control automático señala los anuncios que revisar y nuestro equipo suspende los que incumplen las reglas.",
    zh: "只有经过认证的合作伙伴才能发布：须核验身份（身份证件和自拍），独立司机还须提供驾照；公司对其司机负责。“企业已认证”徽章表示我们的团队已核验其商业登记。资料完整的车源立即上线；自动检查会标记需复核的内容，我们的团队会暂停违规发布。",
  },
  "faq.security.4.q": { fr: "Ma position GPS est-elle stockée ?", en: "Is my GPS position stored?", ar: "هل يُخزَّن موقعي عبر GPS؟", es: "¿Se almacena mi posición GPS?", zh: "我的 GPS 位置会被保存吗？" },
  "faq.security.4.a": {
    fr: "Votre position GPS n'est collectée que lors d'une réservation avec livraison, avec votre consentement explicite, et uniquement pour calculer les frais et guider la livraison. Elle est supprimée après 90 jours.",
    en: "Your GPS position is only collected for a booking with delivery, with your explicit consent, and solely to compute the fee and guide the delivery. It is deleted after 90 days.",
    ar: "لا يُجمع موقعك عبر GPS إلا عند حجز مع توصيل، وبموافقتك الصريحة، وفقط لاحتساب الرسوم وتوجيه التسليم. ويُحذف بعد ٩٠ يوماً.",
    es: "Tu posición GPS solo se recoge en una reserva con entrega, con tu consentimiento explícito, y únicamente para calcular la tarifa y guiar la entrega. Se elimina a los 90 días.",
    zh: "仅在含配送的预订中、经您明确同意后才会采集 GPS 位置，且仅用于计算费用与指引配送。90 天后删除。",
  },
};
