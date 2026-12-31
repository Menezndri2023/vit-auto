/**
 * Traductions — page /partenaires.
 *
 * La grille de commissions de cette page était la bonne au 2026-09-12 (15/10,
 * 5/3, 5/3, 15/10, 15/10) — c'est la FAQ qui était fausse. Trois choses ont tout de même
 * été corrigées ici :
 *
 *  · « Frais service client : 15 DH fixe » — la page /plans annonce
 *    max(1,00 $US ; 0,5 % du montant), plafonné à 25,00 $US, et c'est ce que
 *    facture le moteur depuis le passage à l'USD (2026-07-24). Deux pages du
 *    même site donnaient deux tarifs.
 *  · les exemples chiffrés, tous en dirhams, sur une plateforme qui affiche en
 *    dollars par défaut dans 28 pays ;
 *  · « 20+ pays, 9 devises », « des milliers de clients », « Places restantes
 *    limitées » — respectivement périmé, inventé et invérifiable. La rareté
 *    des places n'existe nulle part dans le code.
 *
 * La ligne « pièces détachées » manquait à la grille : elle est ajoutée.
 *
 * GRILLE UNIQUE depuis le 2026-10-27 (exploitant) : une seule colonne pour
 * tous, fondateurs compris — grille officielle du 2026-10-30 : location 10 %,
 * vente de véhicules 2 % (import-export compris), pièces 5 %, chauffeur 10 %,
 * loisirs 10 %, logistique 0 % ; 3 % import-export pour les seules
 * transactions générales éligibles, jamais ajouté
 * (server/config/defaultPricingConfig.js).
 *
 * DEUX GRILLES depuis le 2026-12-11 : la grille ci-dessus reste celle des
 * fondateurs et des abonnés ; l'Espace Gratuit paie une grille plus élevée,
 * en vigueur depuis le 23/12/2026 (constants/grillesCommission.js). La page
 * affiche les deux.
 *
 * VERSION COURTE le 2026-12-16 : les blocs « Qui peut devenir partenaire »,
 * « Espace pro » et « Import-export » sont retirés (deux liens simples en bas
 * de page), comme trois des six arguments ; leurs textes sont supprimés ici.
 */
export default {

  "part.metaTitle": { fr: "Devenir partenaire", en: "Become a partner", ar: "كن شريكاً", es: "Hazte socio", zh: "成为合作伙伴" },
  "part.metaDesc": {
    fr: "Publiez vos véhicules sur VIT AUTO et louez ou vendez au Maroc. Commission transparente, contrats en un clic, vos clients vous règlent directement.",
    en: "List your vehicles on VIT AUTO and rent or sell in Morocco. Transparent commission, one-click contracts, customers pay you directly.",
    ar: "انشر سياراتك على VIT AUTO وأجّر أو بِع في المغرب. عمولة شفافة، عقود بنقرة واحدة، ويدفع لك عملاؤك مباشرة.",
    es: "Publica tus vehículos en VIT AUTO y alquila o vende en Marruecos. Comisión transparente, contratos en un clic, tus clientes te pagan directamente.",
    zh: "在 VIT AUTO 发布车辆，在摩洛哥出租或出售。佣金透明，一键生成合同，客户直接向您付款。",
  },
  "part.badge":  { fr: "PROGRAMME PARTENAIRES VIT AUTO", en: "VIT AUTO PARTNER PROGRAMME", ar: "برنامج شركاء VIT AUTO", es: "PROGRAMA DE SOCIOS VIT AUTO", zh: "VIT AUTO 合作伙伴计划" },
  "part.h1a":    { fr: "Rejoignez la plateforme automobile", en: "Join the car platform", ar: "انضم إلى المنصة الأولى للسيارات", es: "Únete a la plataforma automotriz", zh: "加入这个汽车平台" },
  "part.h1b":    { fr: "qui propulse vos revenus", en: "that grows your revenue", ar: "التي تنمّي دخلك", es: "que impulsa tus ingresos", zh: "让您的收入更上一层楼" },
  "part.heroDesc": {
    fr: "Agences, concessionnaires, particuliers — publiez vos véhicules sur VIT AUTO et touchez des clients partout au Maroc. Commission transparente, vos clients vous règlent directement.",
    en: "Agencies, dealers, private sellers — list your vehicles on VIT AUTO and reach customers across Morocco. Transparent commission, customers pay you directly.",
    ar: "وكالات ووكلاء وأفراد — انشروا سياراتكم على VIT AUTO وصِلوا إلى عملاء في كل أنحاء المغرب. عمولة شفافة، ويدفع لكم العملاء مباشرة.",
    es: "Agencias, concesionarios, particulares — publicad vuestros vehículos en VIT AUTO y llegad a clientes en todo Marruecos. Comisión transparente, los clientes os pagan directamente.",
    zh: "车行、经销商、个人卖家——在 VIT AUTO 发布车辆，触达摩洛哥各地客户。佣金透明，客户直接向您付款。",
  },
  // Accroche selon la publicité d'arrivée (23/12/2026) — mêmes promesses que
  // les publicités Meta de recrutement (utils/origineInscription.js metierDeCampagne).
  "part.m.loueur.h1a": { fr: "Agences de location :", en: "Car rental agencies:", ar: "وكالات كراء السيارات:", es: "Agencias de alquiler:", zh: "汽车租赁公司：" },
  "part.m.loueur.h1b": { fr: "vos voitures méritent d'être vues", en: "your cars deserve to be seen", ar: "سياراتكم تستحق أن تُرى", es: "vuestros coches merecen ser vistos", zh: "您的车辆值得被看见" },
  "part.m.loueur.desc": {
    fr: "Les clients de votre ville trouvent votre flotte sur VIT AUTO et vous envoient leurs demandes de réservation. Vous gardez vos prix et vos conditions, et vos clients vous règlent directement.",
    en: "Customers in your city find your fleet on VIT AUTO and send you their booking requests. You keep your prices and terms, and customers pay you directly.",
    ar: "يجد عملاء مدينتكم أسطولكم على VIT AUTO ويرسلون إليكم طلبات الحجز. تحتفظون بأسعاركم وشروطكم، ويدفع لكم العملاء مباشرة.",
    es: "Los clientes de vuestra ciudad encuentran vuestra flota en VIT AUTO y os envían sus solicitudes de reserva. Mantenéis vuestros precios y condiciones, y los clientes os pagan directamente.",
    zh: "您所在城市的客户在 VIT AUTO 上找到您的车队并向您发送预订请求。价格和条件由您决定，客户直接向您付款。",
  },
  "part.m.vendeur.h1a": { fr: "Concessionnaires et vendeurs :", en: "Dealers and sellers:", ar: "الوكلاء والبائعون:", es: "Concesionarios y vendedores:", zh: "经销商与卖家：" },
  "part.m.vendeur.h1b": { fr: "vendez vos véhicules plus vite", en: "sell your vehicles faster", ar: "بيعوا سياراتكم بسرعة أكبر", es: "vended vuestros vehículos más rápido", zh: "更快售出您的车辆" },
  "part.m.vendeur.desc": {
    fr: "Publiez vos annonces avec fiche technique et historique, recevez les demandes d'essai d'acheteurs connectés et choisissez vos créneaux.",
    en: "Publish listings with full specs and history, receive test-drive requests from signed-in buyers and choose your time slots.",
    ar: "انشروا إعلاناتكم مع البطاقة التقنية والسجل، واستقبلوا طلبات التجربة من مشترين مسجّلين، واختاروا مواعيدكم.",
    es: "Publicad vuestros anuncios con ficha técnica e historial, recibid solicitudes de prueba de compradores registrados y elegid vuestros horarios.",
    zh: "发布附带技术参数和历史记录的车辆信息，接收已登录买家的试驾请求，并自行选择时段。",
  },
  "part.m.pieces.h1a": { fr: "Magasins de pièces détachées :", en: "Spare parts shops:", ar: "متاجر قطع الغيار:", es: "Tiendas de recambios:", zh: "汽车配件店：" },
  "part.m.pieces.h1b": { fr: "de nouveaux clients, sans changer vos habitudes", en: "new customers, without changing how you work", ar: "عملاء جدد دون تغيير عاداتكم", es: "nuevos clientes, sin cambiar vuestros hábitos", zh: "获得新客户，无需改变经营方式" },
  "part.m.pieces.desc": {
    fr: "Mettez votre catalogue en ligne avec la compatibilité par véhicule : les commandes arrivent directement chez vous. Vos prix, votre stock.",
    en: "Put your catalogue online with vehicle compatibility: orders come straight to you. Your prices, your stock.",
    ar: "ضعوا كتالوجكم على الإنترنت مع التوافق حسب السيارة: تصلكم الطلبات مباشرة. أسعاركم ومخزونكم.",
    es: "Poned vuestro catálogo en línea con la compatibilidad por vehículo: los pedidos os llegan directamente. Vuestros precios, vuestro stock.",
    zh: "将您的配件目录上线并标注适配车型：订单直接发送给您。价格和库存由您掌控。",
  },
  "part.m.loisirs.h1a": { fr: "Quad, jet-ski, excursions :", en: "Quad, jet-ski, excursions:", ar: "كواد، جت سكي، رحلات:", es: "Quad, moto de agua, excursiones:", zh: "四轮摩托、水上摩托、短途游：" },
  "part.m.loisirs.h1b": { fr: "plus de réservations pour vos activités", en: "more bookings for your activities", ar: "حجوزات أكثر لأنشطتكم", es: "más reservas para vuestras actividades", zh: "为您的活动带来更多预订" },
  "part.m.loisirs.desc": {
    fr: "Touristes et locaux découvrent vos activités sur VIT AUTO et réservent selon vos horaires. Vos tarifs, vos conditions, et vos clients vous règlent directement.",
    en: "Tourists and locals discover your activities on VIT AUTO and book according to your schedule. Your rates, your terms, and customers pay you directly.",
    ar: "يكتشف السياح والسكان المحليون أنشطتكم على VIT AUTO ويحجزون حسب مواعيدكم. أسعاركم وشروطكم، ويدفع لكم العملاء مباشرة.",
    es: "Turistas y residentes descubren vuestras actividades en VIT AUTO y reservan según vuestros horarios. Vuestras tarifas, vuestras condiciones, y los clientes os pagan directamente.",
    zh: "游客和本地居民在 VIT AUTO 上发现您的活动，并按您的时间安排预订。价格和条件由您决定，客户直接向您付款。",
  },

  "part.m.chauffeur.h1a": { fr: "Chauffeurs privés :", en: "Private drivers:", ar: "السائقون الخاصون:", es: "Chóferes privados:", zh: "私人司机：" },
  "part.m.chauffeur.h1b": { fr: "des clients qui réservent vos trajets", en: "customers who book your rides", ar: "عملاء يحجزون رحلاتكم", es: "clientes que reservan vuestros trayectos", zh: "预订您行程的客户" },
  "part.m.chauffeur.desc": {
    fr: "Transferts aéroport, mise à disposition à l'heure, à la journée ou au mois : les clients vous trouvent sur VIT AUTO et vous envoient leurs demandes. Vous fixez vos prix et vos zones, et vos clients vous règlent directement.",
    en: "Airport transfers, hourly, daily or monthly hire: customers find you on VIT AUTO and send you their requests. You set your prices and areas, and customers pay you directly.",
    ar: "نقل من وإلى المطار، أو خدمة بالساعة أو باليوم أو بالشهر: يجدكم العملاء على VIT AUTO ويرسلون إليكم طلباتهم. تحددون أسعاركم ومناطقكم، ويدفع لكم العملاء مباشرة.",
    es: "Traslados al aeropuerto, servicio por horas, por día o por mes: los clientes os encuentran en VIT AUTO y os envían sus solicitudes. Fijáis vuestros precios y zonas, y los clientes os pagan directamente.",
    zh: "机场接送、按小时/天/月包车：客户在 VIT AUTO 上找到您并发送需求。价格和服务区域由您决定，客户直接向您付款。",
  },

  "part.joinOfferCta": { fr: "Rejoindre l'Offre Partenaire Fondateur →", en: "Join the Founding Partner Offer →", ar: "← انضم إلى عرض الشريك", es: "Unirme a la Oferta Socio Fundador →", zh: "加入合作伙伴优惠 →" },
  "part.myOfferCta": { fr: "Mon Offre Partenaire Fondateur →", en: "My Founding Partner Offer →", ar: "← عرض الشريك الخاص بي", es: "Mi Oferta Socio Fundador →", zh: "我的合作伙伴优惠 →" },
  "part.becomeCta":  { fr: "Devenir partenaire →", en: "Become a partner →", ar: "← كن شريكاً", es: "Hazte socio →", zh: "成为合作伙伴 →" },
  "part.hubCta":     { fr: "Mon espace partenaire", en: "My partner space", ar: "فضاء الشريك", es: "Mi espacio de socio", zh: "我的合作伙伴空间" },

  "part.mandatory": { fr: "AU CHOIX · OUVERTE JUSQU'AU {date}", en: "OPTIONAL · OPEN UNTIL {date}", ar: "اختياري · مفتوح حتى {date}", es: "OPCIONAL · ABIERTA HASTA EL {date}", zh: "自愿参加 · 开放至 {date}" },
  "part.founderTitle": { fr: "Offre Partenaire Fondateur", en: "Founding Partner Offer", ar: "عرض الشريك", es: "Oferta Socio Fundador", zh: "合作伙伴优惠" },
  "part.founderDesc": {
    fr: "Vous pouvez aussi vous inscrire gratuitement, sans l'offre. En la rejoignant, vous recevez l'Espace Pro pendant 12 mois et vous gardez la commission réduite, avec le badge « Partenaire Fondateur ».",
    en: "You can also sign up for free, without the offer. By joining it, you get the Pro space for 12 months and keep the reduced commission, with the “Founding Partner” badge.",
    ar: "يمكنك أيضاً التسجيل مجاناً دون هذا العرض. وبانضمامك إليه، تحصل على الفضاء الاحترافي لمدة ١٢ شهراً وتحتفظ بالعمولة المخفّضة، مع شارة «شريك مؤسس».",
    es: "También puedes registrarte gratis, sin la oferta. Al unirte, recibes el Espacio Pro durante 12 meses y conservas la comisión reducida, con la insignia «Socio Fundador».",
    zh: "您也可以不参加优惠、免费注册。加入后，您将获得 12 个月的专业空间并保留优惠佣金，同时获得“创始合作伙伴”徽章。",
  },
  "part.f1.label": { fr: "Espace Pro offert 12 mois", en: "Pro space free for 12 months", ar: "الفضاء الاحترافي مجاناً لمدة ١٢ شهراً", es: "Espacio Pro gratis 12 meses", zh: "专业空间免费 12 个月" },
  "part.f2.label": { fr: "Commission réduite", en: "Reduced commission", ar: "عمولة مخفّضة", es: "Comisión reducida", zh: "优惠佣金" },
  "part.f3.label": { fr: "Badge Fondateur", en: "Founder badge", ar: "شارة المؤسس", es: "Insignia Fundador", zh: "创始人徽章" },
  "part.f4.label": { fr: "Classement prioritaire", en: "Priority ranking", ar: "ترتيب ذو أولوية", es: "Posicionamiento prioritario", zh: "优先排名" },
  "part.f5.label": { fr: "Accompagnement au lancement", en: "Launch support", ar: "مرافقة عند الانطلاق", es: "Acompañamiento en el lanzamiento", zh: "上线陪伴支持" },
  // Remplace « Places restantes limitées — agissez vite » : aucune limite de
  // places n'existe dans le code, c'était une rareté fabriquée.
  "part.founderWindow": { fr: "Douze mois à compter de la signature de votre accord", en: "Twelve months from the signing of your agreement", ar: "اثنا عشر شهراً ابتداءً من توقيع اتفاقيتك", es: "Doce meses desde la firma de tu acuerdo", zh: "自协议签署之日起十二个月" },

  "part.whyTitle": { fr: "Pourquoi choisir VIT AUTO ?", en: "Why choose VIT AUTO?", ar: "لماذا تختار VIT AUTO؟", es: "¿Por qué elegir VIT AUTO?", zh: "为什么选择 VIT AUTO？" },
  "part.b1.title": { fr: "Visibilité dans tout le Maroc", en: "Visibility across Morocco", ar: "حضور في كل أنحاء المغرب", es: "Visibilidad en todo Marruecos", zh: "覆盖摩洛哥全境" },
  // 2026-12-16 : « dans la devise de chaque visiteur » était faux depuis la
  // règle « zéro conversion » (03/12) — les prix restent dans la devise du pays.
  "part.b1.desc":  { fr: "Vos annonces visibles partout au Maroc, en 5 langues, avec vos prix dans la devise de votre pays.", en: "Your listings visible across Morocco, in 5 languages, with your prices in your country's currency.", ar: "إعلاناتك ظاهرة في كل أنحاء المغرب، بـ5 لغات، وأسعارك بعملة بلدك.", es: "Tus anuncios visibles en todo Marruecos, en 5 idiomas, con tus precios en la moneda de tu país.", zh: "您的信息在摩洛哥全境可见，支持 5 种语言，价格以您所在国家的货币显示。" },
  "part.b2.title": { fr: "Vos contrats en un clic", en: "Your contracts in one click", ar: "عقودك بنقرة واحدة", es: "Tus contratos en un clic", zh: "一键生成您的合同" },
  "part.b2.desc":  { fr: "VIT AUTO remet le reçu de réservation au client. Vous générez votre contrat, ou importez le vôtre, pré-rempli avec la réservation.", en: "VIT AUTO gives the customer the booking receipt. You generate your contract, or upload your own, pre-filled from the booking.", ar: "تسلّم VIT AUTO العميلَ إيصال الحجز. وتُنشئ أنت عقدك أو ترفع عقدك الخاص، معبّأً مسبقاً ببيانات الحجز.", es: "VIT AUTO entrega al cliente el recibo de reserva. Tú generas tu contrato, o subes el tuyo, rellenado con los datos de la reserva.", zh: "VIT AUTO 向客户提供预订收据。您可一键生成合同，或上传自己的合同，并自动填入预订信息。" },
  "part.b4.title": { fr: "Vos clients vous paient directement", en: "Your customers pay you directly", ar: "عملاؤك يدفعون لك مباشرة", es: "Tus clientes te pagan directamente", zh: "客户直接向您付款" },
  "part.b4.desc":  { fr: "Vos clients vous règlent directement, par les moyens que vous acceptez. VIT AUTO ne retient ni ne bloque aucun fonds ; sa commission vous est facturée à part.", en: "Your customers pay you directly, by the methods you accept. VIT AUTO neither holds nor blocks any money; its commission is invoiced to you separately.", ar: "يدفع لك عملاؤك مباشرة بالوسائل التي تقبلها. لا تحتجز VIT AUTO أي أموال ولا تجمّدها؛ وتُفوتَر عمولتها لك بشكل منفصل.", es: "Tus clientes te pagan directamente, con los medios que aceptas. VIT AUTO no retiene ni bloquea ningún fondo; su comisión se te factura aparte.", zh: "客户直接向您付款，使用您接受的方式。VIT AUTO 不截留、不冻结任何资金；佣金另行向您开票。" },

  "part.howTitle": { fr: "Comment ça marche ?", en: "How does it work?", ar: "كيف تعمل المنصة؟", es: "¿Cómo funciona?", zh: "如何运作？" },
  "part.s1.title": { fr: "Créez votre compte", en: "Create your account", ar: "أنشئ حسابك", es: "Crea tu cuenta", zh: "创建账户" },
  "part.s1.desc":  { fr: "Inscription gratuite en 2 minutes avec vos informations partenaire.", en: "Free sign-up in 2 minutes with your partner details.", ar: "تسجيل مجاني في دقيقتين ببيانات الشريك الخاصة بك.", es: "Registro gratuito en 2 minutos con tus datos de socio.", zh: "两分钟免费注册，填写合作伙伴信息。" },
  "part.s2.title": { fr: "Publiez vos annonces", en: "Publish your listings", ar: "انشر إعلاناتك", es: "Publica tus anuncios", zh: "发布您的信息" },
  "part.s2.desc":  { fr: "Véhicules, prestations de chauffeur, activités ou pièces : avec photos, prix et disponibilités.", en: "Vehicles, driver services, activities or parts: with photos, prices and availability.", ar: "سيارات أو خدمات سائق أو أنشطة أو قطع غيار: مع الصور والأسعار والتوفر.", es: "Vehículos, servicios de chófer, actividades o recambios: con fotos, precios y disponibilidad.", zh: "车辆、司机服务、活动或配件：附照片、价格和可预订时间。" },
  "part.s3.title": { fr: "Recevez des réservations", en: "Receive bookings", ar: "استقبل الحجوزات", es: "Recibe reservas", zh: "接收预订" },
  "part.s3.desc":  { fr: "Les clients réservent directement. Vous confirmez ou refusez en un clic.", en: "Customers book directly. You accept or decline in one click.", ar: "يحجز العملاء مباشرة، وتقبل أو ترفض بنقرة واحدة.", es: "Los clientes reservan directamente. Tú aceptas o rechazas con un clic.", zh: "客户直接下单，您一键确认或拒绝。" },
  "part.s4.title": { fr: "Encaissez directement", en: "Get paid directly", ar: "تحصّلوا أموالكم مباشرة", es: "Cobra directamente", zh: "直接收款" },
  "part.s4.desc":  { fr: "Paiement direct par vos clients, contrats en un clic, aucun délai de reversement.", en: "Direct payment from your customers, contracts in one click, no payout delay.", ar: "دفع مباشر من عملائك وعقود بنقرة واحدة ودون انتظار أي تحويل.", es: "Pago directo de tus clientes, contratos en un clic, sin esperas de transferencia.", zh: "客户直接付款、一键生成合同、无需等待结算。" },

  "part.commTitle": { fr: "Commissions transparentes", en: "Transparent commissions", ar: "عمولات شفافة", es: "Comisiones transparentes", zh: "佣金透明" },
  "part.commDesc": {
    fr: "Aucun frais caché. Vous savez exactement ce que vous payez. Pour la vente, VIT AUTO n'est pas une boutique en ligne : nous vous apportons des prospects qualifiés (demandes d'essai), vous restez maître du véhicule, du prix, de la négociation et de la conclusion — aucun abonnement ni frais de publication, une commission uniquement sur la vente conclue.",
    en: "No hidden fees. You know exactly what you pay. For sales, VIT AUTO is not an online shop: we bring you qualified leads (test-drive requests), you keep control of the vehicle, the price, the negotiation and the close — no subscription, no listing fee, a commission only on a completed sale.",
    ar: "لا رسوم خفية. تعرف بالضبط ما تدفعه. أما البيع، فـ VIT AUTO ليست متجراً إلكترونياً: نجلب لك عملاء محتملين مؤهلين (طلبات تجربة قيادة)، وتبقى أنت المتحكم في المركبة والسعر والتفاوض وإتمام الصفقة — بلا اشتراك وبلا رسوم نشر، وعمولة على البيع المُنجز فقط.",
    es: "Sin costes ocultos. Sabes exactamente lo que pagas. En venta, VIT AUTO no es una tienda en línea: te aportamos contactos cualificados (solicitudes de prueba), tú mantienes el control del vehículo, del precio, de la negociación y del cierre — sin suscripción ni gastos de publicación, comisión solo sobre la venta cerrada.",
    zh: "没有隐藏费用，您清楚知道支付了什么。在销售方面，VIT AUTO 不是网店：我们为您带来优质意向客户（试驾申请），车辆、价格、议价与成交均由您掌控——无订阅费、无发布费，仅在成交后收取佣金。",
  },
  "part.commSub": { fr: "Aucun frais caché, aucun abonnement obligatoire : une commission uniquement sur les réservations et les ventes conclues.", en: "No hidden fees, no mandatory subscription: a commission only on completed bookings and sales.", ar: "لا رسوم خفية ولا اشتراك إلزامي: عمولة فقط على الحجوزات والمبيعات المُنجزة.", es: "Sin costes ocultos ni suscripción obligatoria: una comisión solo sobre las reservas y ventas cerradas.", zh: "无隐藏费用，无强制订阅：仅对已完成的预订和销售收取佣金。" },
  "part.commCol":    { fr: "Métier", en: "Activity", ar: "النشاط", es: "Actividad", zh: "业务" },
  "part.commDetail": { fr: "Détail et exemples de calcul", en: "Details and worked examples", ar: "التفاصيل وأمثلة الحساب", es: "Detalle y ejemplos de cálculo", zh: "详情与计算示例" },
  "part.moreLinks":  { fr: "Liens utiles", en: "Useful links", ar: "روابط مفيدة", es: "Enlaces útiles", zh: "实用链接" },
  "part.rateNow":  { fr: "Offre Partenaire Fondateur · Espace Pro", en: "Founding Partner Offer · Pro space", ar: "عرض الشريك · الفضاء الاحترافي", es: "Oferta Socio Fundador · Espacio Pro", zh: "合作伙伴优惠 · 专业空间" },
  "part.rateFree": { fr: "Espace Gratuit", en: "Free space", ar: "الفضاء المجاني", es: "Espacio Gratuito", zh: "免费空间" },
  "part.negotiated": { fr: "Négociée", en: "Negotiated", ar: "تفاوضية", es: "Negociada", zh: "面议" },
  "part.c.rental":    { fr: "Location", en: "Rental", ar: "التأجير", es: "Alquiler", zh: "租赁" },
  "part.c.rentalNote": { fr: "Ex. 500 DH loué → 50 DH de commission", en: "E.g. MAD 500 rented → MAD 50 commission", ar: "مثال: تأجير بـ ٥٠٠ درهم ← عمولة ٥٠ درهماً", es: "Ej. 500 MAD alquilado → 50 MAD de comisión", zh: "例：租金 500 迪拉姆 → 佣金 50 迪拉姆" },
  "part.c.sale":      { fr: "Vente", en: "Sale", ar: "البيع", es: "Venta", zh: "销售" },
  "part.c.saleNote":  { fr: "Du prix de vente final, uniquement si la vente est conclue avec un prospect apporté par VIT AUTO (90 jours). Ex. 100 000 DH → 2 000 DH. Un véhicule importé ou exporté paie aussi 2 %, jamais 2 % + 3 %.", en: "On the final sale price, only if the sale closes with a lead brought by VIT AUTO (90 days). E.g. MAD 100,000 → MAD 2,000. An imported or exported vehicle also pays 2%, never 2% + 3%.", ar: "على سعر البيع النهائي، فقط إذا أُبرم البيع مع عميل محتمل جلبته VIT AUTO (٩٠ يوماً). مثال: ١٠٠٬٠٠٠ درهم ← ٢٬٠٠٠ درهم. المركبة المستوردة أو المصدّرة تدفع أيضاً ٢٪، وليس ٢٪ + ٣٪ أبداً.", es: "Sobre el precio de venta final, solo si la venta se cierra con un contacto aportado por VIT AUTO (90 días). Ej. 100 000 MAD → 2 000 MAD. Un vehículo importado o exportado también paga 2 %, nunca 2 % + 3 %.", zh: "按最终成交价计算，仅当成交客户由 VIT AUTO 引荐（90 天内）时收取。例：100,000 迪拉姆 → 2,000 迪拉姆。进口或出口车辆同样按 2%，绝不按 2% + 3%。" },
  "part.c.export": { fr: "Import-export (transactions générales éligibles)", en: "Import-export (eligible general transactions)", ar: "الاستيراد والتصدير (المعاملات العامة المؤهلة)", es: "Importación-exportación (transacciones generales elegibles)", zh: "进出口（符合条件的一般交易）" },
  "part.c.exportNote": { fr: "Ne s'ajoute jamais aux autres taux : une vente de véhicule importé ou exporté paie 2 %, une vente de pièces 5 %, la logistique 0 %.", en: "Never added to the other rates: an imported or exported vehicle sale pays 2%, a parts sale 5%, logistics 0%.", ar: "لا تُضاف أبداً إلى النسب الأخرى: بيع مركبة مستوردة أو مصدّرة ٢٪، وبيع القطع ٥٪، والخدمات اللوجستية ٠٪.", es: "Nunca se suma a las demás tasas: la venta de un vehículo importado o exportado paga 2 %, la de repuestos 5 %, la logística 0 %.", zh: "绝不与其他费率叠加：进口或出口车辆销售按 2%，零配件销售按 5%，物流 0%。" },
  "part.c.driver":     { fr: "Chauffeur", en: "Chauffeur", ar: "السائق", es: "Chófer", zh: "司机服务" },
  "part.c.driverNote": { fr: "Ex. 300 DH → 30 DH de commission", en: "E.g. MAD 300 → MAD 30 commission", ar: "مثال: ٣٠٠ درهم ← عمولة ٣٠ درهماً", es: "Ej. 300 MAD → 30 MAD de comisión", zh: "例：300 迪拉姆 → 佣金 30 迪拉姆" },
  "part.c.leisure":     { fr: "Activités et loisirs", en: "Activities & leisure", ar: "الأنشطة والترفيه", es: "Actividades y ocio", zh: "活动与休闲" },
  "part.c.leisureNote": { fr: "Quad, plongée, jetski… Ex. 400 DH → 40 DH", en: "Quad biking, diving, jet ski… E.g. MAD 400 → MAD 40", ar: "دراجات رباعية وغوص وجت سكي… مثال: ٤٠٠ درهم ← ٤٠ درهماً", es: "Quad, buceo, moto de agua… Ej. 400 MAD → 40 MAD", zh: "四驱摩托、潜水、水上摩托…… 例：400 迪拉姆 → 40 迪拉姆" },
  // Ligne absente de la grille alors que le secteur existe depuis 2026-09-14.
  "part.c.parts":      { fr: "Pièces détachées", en: "Spare parts", ar: "قطع الغيار", es: "Repuestos", zh: "零配件" },
  "part.c.partsNote": { fr: "Sur le prix des pièces seul, jamais sur la livraison ni les frais d'importation. Même taux en vente locale et à l'export.", en: "On the parts price alone, never on delivery or import charges. Same rate for local and export sales.", ar: "على سعر القطع فقط، وليس على التوصيل أو رسوم الاستيراد. النسبة نفسها للبيع المحلي والتصدير.", es: "Solo sobre el precio de los repuestos, nunca sobre el envío ni los gastos de importación. Misma tasa en venta local y exportación.", zh: "仅按零配件价格计算，不含配送和进口费用。本地销售与出口销售费率相同。" },
  "part.c.leasing":     { fr: "Leasing / crédit", en: "Leasing / financing", ar: "الإيجار التمويلي / القرض", es: "Leasing / crédito", zh: "租赁 / 贷款" },
  "part.c.leasingNote": { fr: "Sur le montant de l'opération conclue par le partenaire.", en: "On the amount of the deal closed by the partner.", ar: "على مبلغ العملية التي يبرمها الشريك.", es: "Sobre el importe de la operación cerrada por el socio.", zh: "按合作伙伴达成交易的金额计算。" },
  "part.c.logistics": { fr: "Logistique et transport", en: "Logistics & transport", ar: "الخدمات اللوجستية والنقل", es: "Logística y transporte", zh: "物流与运输" },
  "part.c.logisticsNote": { fr: "Mise en relation gratuite au lancement : aucune commission ni frais automatique.", en: "Free matchmaking at launch: no commission or automatic fee.", ar: "وساطة مجانية عند الإطلاق: بلا عمولة ولا رسوم تلقائية.", es: "Puesta en contacto gratuita en el lanzamiento: sin comisión ni cargos automáticos.", zh: "上线期间免费对接：不收取佣金或自动费用。" },
  "part.c.insurance":     { fr: "Assurance", en: "Insurance", ar: "التأمين", es: "Seguro", zh: "保险" },
  "part.c.insuranceNote": { fr: "Selon accord partenaire", en: "According to the partner agreement", ar: "حسب اتفاقية الشريك", es: "Según el acuerdo con el socio", zh: "依合作协议而定" },
  // Annonçait « 15 DH fixe », alors que /plans et le moteur appliquent
  // max(1 $US ; 0,5 %) plafonné à 25 $US, en dollars, depuis 2026-07-24.

  "part.provideTitle": { fr: "Ce que vous devez fournir", en: "What you need to provide", ar: "ما يجب أن تقدّمه", es: "Lo que debes aportar", zh: "您需要提供的材料" },
  "part.p1": { fr: "Pièce d'identité valide (CNI ou passeport)", en: "Valid identity document (ID card or passport)", ar: "وثيقة هوية سارية (بطاقة وطنية أو جواز سفر)", es: "Documento de identidad válido (DNI o pasaporte)", zh: "有效身份证件（身份证或护照）" },
  "part.p2": { fr: "Numéro de téléphone vérifié pour les notifications", en: "Verified phone number for notifications", ar: "رقم هاتف موثّق لاستقبال الإشعارات", es: "Número de teléfono verificado para las notificaciones", zh: "用于接收通知的已验证手机号" },
  "part.p3": { fr: "Adresse exacte du véhicule (indispensable pour le calcul GPS de livraison)", en: "Exact vehicle address (required for the GPS delivery calculation)", ar: "العنوان الدقيق للمركبة (ضروري لاحتساب التوصيل بـ GPS)", es: "Dirección exacta del vehículo (imprescindible para el cálculo GPS de entrega)", zh: "车辆的准确地址（GPS 配送计费必需）" },
  "part.p4": { fr: "Photos réelles et récentes des véhicules publiés", en: "Real, recent photos of the vehicles you list", ar: "صور حقيقية وحديثة للمركبات المنشورة", es: "Fotos reales y recientes de los vehículos publicados", zh: "所发布车辆的真实近期照片" },
  "part.p5": { fr: "Documents en règle : assurance, carte grise, contrôle technique", en: "Valid documents: insurance, registration, roadworthiness certificate", ar: "وثائق سارية: التأمين وبطاقة التسجيل والفحص التقني", es: "Documentos en regla: seguro, permiso de circulación, inspección técnica", zh: "证件齐全：保险、行驶证、年检证明" },
  "part.p6": { fr: "Disponibilité pour confirmer les réservations dans les 2 heures", en: "Availability to confirm bookings within 2 hours", ar: "الاستعداد لتأكيد الحجوزات خلال ساعتين", es: "Disponibilidad para confirmar las reservas en 2 horas", zh: "能在 2 小时内确认预订" },

  "part.ieCta":   { fr: "Découvrir Import/Export →", en: "Discover import/export →", ar: "← اكتشف الاستيراد والتصدير", es: "Descubrir Importación/Exportación →", zh: "了解进出口 →" },

  "part.ctaTitle": { fr: "Prêt à rejoindre VIT AUTO ?", en: "Ready to join VIT AUTO?", ar: "هل أنت مستعد للانضمام إلى VIT AUTO؟", es: "¿Listo para unirte a VIT AUTO?", zh: "准备加入 VIT AUTO 了吗？" },
  "part.ctaDesc": { fr: "L'inscription est gratuite. L'Offre Partenaire Fondateur est facultative : vous l'acceptez en ligne quand vous voulez, ou vous continuez gratuitement.", en: "Signing up is free. The Founding Partner Offer is optional: accept it online whenever you like, or continue for free.", ar: "التسجيل مجاني. عرض الشريك المؤسس اختياري: يمكنك قبوله عبر الإنترنت متى شئت، أو المتابعة مجاناً.", es: "El registro es gratuito. La Oferta Socio Fundador es opcional: acéptala en línea cuando quieras o continúa gratis.", zh: "注册免费。创始合作伙伴优惠为自愿参加：您可随时在线接受，也可以继续免费使用。" },
  "part.ctaStart": { fr: "Démarrer gratuitement →", en: "Start for free →", ar: "← ابدأ مجاناً", es: "Empezar gratis →", zh: "免费开始 →" },
  "part.ctaTerms": { fr: "Lire les conditions partenaires", en: "Read the partner terms", ar: "اقرأ شروط الشركاء", es: "Leer las condiciones para socios", zh: "阅读合作伙伴条款" },
};
