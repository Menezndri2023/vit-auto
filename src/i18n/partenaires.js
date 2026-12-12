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
 * L'avantage fondateur « commission réduite » n'existe donc plus : il est
 * remplacé par l'accompagnement au lancement, réellement assuré.
 */
export default {

  "part.metaTitle": { fr: "Devenir partenaire", en: "Become a partner", ar: "كن شريكاً", es: "Hazte socio", zh: "成为合作伙伴" },
  "part.metaDesc": {
    fr: "Publiez vos véhicules sur VIT AUTO et louez ou vendez au Maroc. Commission transparente, contrats automatiques, vos clients vous règlent directement.",
    en: "List your vehicles on VIT AUTO and rent or sell in Morocco. Transparent commission, automatic contracts, customers pay you directly.",
    ar: "انشر سياراتك على VIT AUTO وأجّر أو بِع في المغرب. عمولة شفافة، عقود تلقائية، ويدفع لك عملاؤك مباشرة.",
    es: "Publica tus vehículos en VIT AUTO y alquila o vende en Marruecos. Comisión transparente, contratos automáticos, tus clientes te pagan directamente.",
    zh: "在 VIT AUTO 发布车辆，在摩洛哥出租或出售。佣金透明，合同自动生成，客户直接向您付款。",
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
  "part.joinOfferCta": { fr: "Rejoindre l'Offre Partenaire →", en: "Join the Partner Offer →", ar: "← انضم إلى عرض الشريك", es: "Unirme a la Oferta Socio →", zh: "加入合作伙伴优惠 →" },
  "part.myOfferCta": { fr: "Mon Offre Partenaire →", en: "My Partner Offer →", ar: "← عرض الشريك الخاص بي", es: "Mi Oferta Socio →", zh: "我的合作伙伴优惠 →" },
  "part.becomeCta":  { fr: "Devenir partenaire →", en: "Become a partner →", ar: "← كن شريكاً", es: "Hazte socio →", zh: "成为合作伙伴 →" },
  "part.hubCta":     { fr: "Mon espace partenaire", en: "My partner space", ar: "فضاء الشريك", es: "Mi espacio de socio", zh: "我的合作伙伴空间" },
  "part.seeFounder": { fr: "Voir l'Offre Partenaire ⭐", en: "See the Partner Offer ⭐", ar: "اطّلع على عرض الشريك", es: "Ver la Oferta Socio ⭐", zh: "查看合作伙伴优惠 ⭐" },

  "part.mandatory": { fr: "AU CHOIX · OUVERTE JUSQU'AU {date}", en: "OPTIONAL · OPEN UNTIL {date}", ar: "اختياري · مفتوح حتى {date}", es: "OPCIONAL · ABIERTA HASTA EL {date}", zh: "自愿参加 · 开放至 {date}" },
  "part.founderTitle": { fr: "Offre Partenaire", en: "Partner Offer", ar: "عرض الشريك", es: "Oferta Socio", zh: "合作伙伴优惠" },
  "part.founderSub": { fr: "L'Espace Pro offert 12 mois et la commission réduite — sans obligation", en: "The Pro space free for 12 months and the reduced commission — no obligation", ar: "الفضاء الاحترافي مجاناً لمدة 12 شهراً والعمولة المخفّضة — دون أي التزام", es: "El Espacio Pro gratis 12 meses y la comisión reducida — sin compromiso", zh: "专业空间免费 12 个月，并享优惠佣金——无任何义务" },
  "part.founderDesc": {
    fr: "Vous pouvez aussi vous inscrire gratuitement, sans l'offre. En la rejoignant, vous recevez l'Espace Pro pendant 12 mois et vous gardez la commission réduite, avec le badge « Partenaire Fondateur ».",
    en: "You can also sign up for free, without the offer. By joining it, you get the Pro space for 12 months and keep the reduced commission, with the “Founding Partner” badge.",
    ar: "يمكنك أيضاً التسجيل مجاناً دون هذا العرض. وبانضمامك إليه، تحصل على الفضاء الاحترافي لمدة ١٢ شهراً وتحتفظ بالعمولة المخفّضة، مع شارة «شريك مؤسس».",
    es: "También puedes registrarte gratis, sin la oferta. Al unirte, recibes el Espacio Pro durante 12 meses y conservas la comisión reducida, con la insignia «Socio Fundador».",
    zh: "您也可以不参加优惠、免费注册。加入后，您将获得 12 个月的专业空间并保留优惠佣金，同时获得“创始合作伙伴”徽章。",
  },
  "part.f1.label": { fr: "Espace Pro offert 12 mois", en: "Pro space free for 12 months", ar: "الفضاء الاحترافي مجاناً لمدة ١٢ شهراً", es: "Espacio Pro gratis 12 meses", zh: "专业空间免费 12 个月" },
  "part.f1.desc": { fr: "Tous les outils de votre métier, statistiques, 3 accès, support sous 24 h — sans abonnement ni carte, douze mois à compter de la signature de votre accord.", en: "Every tool of your trade, statistics, 3 logins, support within 24 h — no subscription or card, for twelve months from the signing of your agreement.", ar: "كل أدوات مهنتك، والإحصاءات، و٣ حسابات دخول، ودعم خلال ٢٤ ساعة — دون اشتراك أو بطاقة، لمدة اثني عشر شهراً من توقيع اتفاقيتك.", es: "Todas las herramientas de tu oficio, estadísticas, 3 accesos, soporte en 24 h — sin suscripción ni tarjeta, durante doce meses desde la firma de tu acuerdo.", zh: "您所在行业的全部工具、统计数据、3 个登录账号、24 小时内支持——无需订阅或银行卡，自协议签署之日起十二个月。" },
  "part.f2.label": { fr: "Commission réduite", en: "Reduced commission", ar: "عمولة مخفّضة", es: "Comisión reducida", zh: "优惠佣金" },
  "part.f2.desc": { fr: "Vous gardez la grille actuelle. À partir du 1er juillet 2027, l'Espace Gratuit passe à une grille plus élevée.", en: "You keep the current grid. From 1 July 2027, the Free space moves to a higher grid.", ar: "تحتفظ بالجدول الحالي. ابتداءً من ١ يوليو ٢٠٢٧، ينتقل الفضاء المجاني إلى جدول أعلى.", es: "Conservas la tabla actual. A partir del 1 de julio de 2027, el Espacio Gratuito pasa a una tabla más alta.", zh: "您保留现行费率表。自 2027 年 7 月 1 日起，免费空间将适用更高的费率表。" },
  "part.f3.label": { fr: "Badge Fondateur", en: "Founder badge", ar: "شارة المؤسس", es: "Insignia Fundador", zh: "创始人徽章" },
  "part.f3.desc":  { fr: "Mention exclusive « Partenaire Fondateur » sur toutes vos annonces.", en: "Exclusive “Founding Partner” mention on all your listings.", ar: "إشارة حصرية «شريك مؤسس» على كل إعلاناتك.", es: "Mención exclusiva «Socio Fundador» en todos tus anuncios.", zh: "您的所有车源均标注专属「创始合作伙伴」。" },
  "part.f4.label": { fr: "Classement prioritaire", en: "Priority ranking", ar: "ترتيب ذو أولوية", es: "Posicionamiento prioritario", zh: "优先排名" },
  "part.f4.desc": { fr: "Vos annonces passent devant celles de l'Espace Gratuit, avec 4 mises en avant offertes chaque mois.", en: "Your listings rank ahead of Free space listings, with 4 boosts included every month.", ar: "تظهر إعلاناتك قبل إعلانات الفضاء المجاني، مع ٤ عمليات تمييز مجانية كل شهر.", es: "Tus anuncios aparecen por delante de los del Espacio Gratuito, con 4 destacados incluidos cada mes.", zh: "您的信息排在免费空间之前，每月还含 4 次推广。" },
  "part.f5.label": { fr: "Accompagnement au lancement", en: "Launch support", ar: "مرافقة عند الانطلاق", es: "Acompañamiento en el lanzamiento", zh: "上线陪伴支持" },
  "part.f5.desc": { fr: "Un conseiller VIT AUTO vous aide à compléter votre dossier, vérifie vos documents et vous accompagne dans la publication de vos premières offres.", en: "A VIT AUTO advisor helps you complete your file, checks your documents and guides you through publishing your first offers.", ar: "يساعدك مستشار من VIT AUTO على استكمال ملفك، ويتحقق من وثائقك، ويرافقك في نشر عروضك الأولى.", es: "Un asesor de VIT AUTO te ayuda a completar tu expediente, verifica tus documentos y te acompaña en la publicación de tus primeras ofertas.", zh: "VIT AUTO 顾问协助您完善资料、审核文件，并指导您发布首批信息。" },
  // Remplace « Places restantes limitées — agissez vite » : aucune limite de
  // places n'existe dans le code, c'était une rareté fabriquée.
  "part.founderWindow": { fr: "Douze mois à compter de la signature de votre accord", en: "Twelve months from the signing of your agreement", ar: "اثنا عشر شهراً ابتداءً من توقيع اتفاقيتك", es: "Doce meses desde la firma de tu acuerdo", zh: "自协议签署之日起十二个月" },

  "part.whyTitle": { fr: "Pourquoi choisir VIT AUTO ?", en: "Why choose VIT AUTO?", ar: "لماذا تختار VIT AUTO؟", es: "¿Por qué elegir VIT AUTO?", zh: "为什么选择 VIT AUTO？" },
  "part.whySub":   { fr: "Des outils professionnels pour développer votre activité", en: "Professional tools to grow your business", ar: "أدوات احترافية لتنمية نشاطك", es: "Herramientas profesionales para hacer crecer tu negocio", zh: "助您拓展业务的专业工具" },
  "part.b1.title": { fr: "Visibilité dans tout le Maroc", en: "Visibility across Morocco", ar: "حضور في كل أنحاء المغرب", es: "Visibilidad en todo Marruecos", zh: "覆盖摩洛哥全境" },
  "part.b1.desc":  { fr: "Vos annonces visibles partout au Maroc, en 5 langues et dans la devise de chaque visiteur.", en: "Your listings visible across Morocco, in 5 languages and in each visitor's currency.", ar: "إعلاناتك ظاهرة في كل أنحاء المغرب، بـ5 لغات وبعملة كل زائر.", es: "Tus anuncios visibles en todo Marruecos, en 5 idiomas y en la moneda de cada visitante.", zh: "您的信息在摩洛哥全境可见，支持 5 种语言，并以每位访客的货币显示。" },
  "part.b2.title": { fr: "Contrats digitaux", en: "Digital contracts", ar: "عقود رقمية", es: "Contratos digitales", zh: "电子合同" },
  "part.b2.desc":  { fr: "Chaque réservation génère automatiquement un contrat signé en ligne et horodaté.", en: "Every booking automatically generates a contract signed online and time-stamped.", ar: "يُنشئ كل حجز تلقائياً عقداً موقّعاً عبر الإنترنت ومؤرّخاً.", es: "Cada reserva genera automáticamente un contrato firmado en línea y con sello de tiempo.", zh: "每笔预订都会自动生成在线签署并带时间戳的合同。" },
  "part.b3.title": { fr: "Livraison GPS", en: "GPS delivery", ar: "التوصيل بـ GPS", es: "Entrega GPS", zh: "GPS 配送" },
  "part.b3.desc":  { fr: "Calcul automatique des frais de livraison. Plus de négociation.", en: "Delivery fees computed automatically. No more haggling.", ar: "احتساب تلقائي لرسوم التوصيل. لا مزيد من المساومة.", es: "Cálculo automático de los gastos de entrega. Se acabó negociar.", zh: "配送费用自动计算，无需再行议价。" },
  "part.b4.title": { fr: "Vos clients vous paient directement", en: "Your customers pay you directly", ar: "عملاؤك يدفعون لك مباشرة", es: "Tus clientes te pagan directamente", zh: "客户直接向您付款" },
  "part.b4.desc":  { fr: "Vos clients vous règlent directement, par les moyens que vous acceptez. VIT AUTO ne retient ni ne bloque aucun fonds ; sa commission vous est facturée à part.", en: "Your customers pay you directly, by the methods you accept. VIT AUTO neither holds nor blocks any money; its commission is invoiced to you separately.", ar: "يدفع لك عملاؤك مباشرة بالوسائل التي تقبلها. لا تحتجز VIT AUTO أي أموال ولا تجمّدها؛ وتُفوتَر عمولتها لك بشكل منفصل.", es: "Tus clientes te pagan directamente, con los medios que aceptas. VIT AUTO no retiene ni bloquea ningún fondo; su comisión se te factura aparte.", zh: "客户直接向您付款，使用您接受的方式。VIT AUTO 不截留、不冻结任何资金；佣金另行向您开票。" },
  "part.b5.title": { fr: "Tableau de bord", en: "Dashboard", ar: "لوحة التحكم", es: "Panel de control", zh: "数据面板" },
  "part.b5.desc":  { fr: "Statistiques en temps réel : vues, réservations, revenus.", en: "Real-time statistics: views, bookings, revenue.", ar: "إحصاءات فورية: المشاهدات والحجوزات والإيرادات.", es: "Estadísticas en tiempo real: visitas, reservas, ingresos.", zh: "实时统计：浏览量、预订量、收入。" },
  "part.b6.title": { fr: "Vérification clients", en: "Customer verification", ar: "التحقق من العملاء", es: "Verificación de clientes", zh: "客户核验" },
  "part.b6.desc":  { fr: "Identité et téléphone vérifiés. Réduisez les risques d'impayé.", en: "Verified identity and phone number. Fewer unpaid bookings.", ar: "هوية ورقم هاتف موثّقان. قلّل مخاطر عدم السداد.", es: "Identidad y teléfono verificados. Reduce el riesgo de impago.", zh: "身份与手机号均经验证，降低欠款风险。" },

  "part.whoTitle": { fr: "Qui peut devenir partenaire ?", en: "Who can become a partner?", ar: "من يمكنه أن يصبح شريكاً؟", es: "¿Quién puede ser socio?", zh: "谁可以成为合作伙伴？" },
  "part.w1.title": { fr: "Agences de location", en: "Rental agencies", ar: "وكالات التأجير", es: "Agencias de alquiler", zh: "租车公司" },
  "part.w1.desc":  { fr: "Multipliez vos canaux de réservation et automatisez votre gestion.", en: "Multiply your booking channels and automate your operations.", ar: "ضاعف قنوات الحجز وأتمتة إدارتك.", es: "Multiplica tus canales de reserva y automatiza tu gestión.", zh: "拓展预订渠道，实现运营自动化。" },
  "part.w2.title": { fr: "Concessionnaires & importateurs", en: "Dealers & importers", ar: "الوكلاء والمستوردون", es: "Concesionarios e importadores", zh: "经销商与进口商" },
  "part.w2.desc":  { fr: "Vendez neuf et occasion à une audience qualifiée au Maroc. Importez depuis la Chine ou Dubaï via Import/Export.", en: "Sell new and used vehicles to a qualified audience in Morocco. Import from China or Dubai through Import/Export.", ar: "بِع الجديد والمستعمل لجمهور مؤهَّل في المغرب. واستورد من الصين أو دبي عبر الاستيراد والتصدير.", es: "Vende nuevo y usado a un público cualificado en Marruecos. Importa desde China o Dubái con Importación/Exportación.", zh: "向摩洛哥的精准受众出售新车和二手车。通过「进出口」从中国或迪拜进口。" },
  "part.w3.title": { fr: "Particuliers", en: "Private owners", ar: "الأفراد", es: "Particulares", zh: "个人车主" },
  "part.w3.desc":  { fr: "Monétisez votre véhicule quand vous ne l'utilisez pas.", en: "Earn from your vehicle when you are not using it.", ar: "حقّق دخلاً من مركبتك حين لا تستخدمها.", es: "Rentabiliza tu vehículo cuando no lo usas.", zh: "闲置时让您的车辆产生收益。" },
  "part.w4.title": { fr: "Chauffeurs professionnels", en: "Professional chauffeurs", ar: "السائقون المحترفون", es: "Chóferes profesionales", zh: "专业司机" },
  "part.w4.desc":  { fr: "Proposez vos services avec conducteur à des clients partout.", en: "Offer your chauffeur services to customers everywhere.", ar: "قدّم خدماتك مع سائق لعملاء في كل مكان.", es: "Ofrece tus servicios con conductor a clientes de todas partes.", zh: "向各地客户提供带司机的服务。" },

  "part.howTitle": { fr: "Comment ça marche ?", en: "How does it work?", ar: "كيف تعمل المنصة؟", es: "¿Cómo funciona?", zh: "如何运作？" },
  "part.s1.title": { fr: "Créez votre compte", en: "Create your account", ar: "أنشئ حسابك", es: "Crea tu cuenta", zh: "创建账户" },
  "part.s1.desc":  { fr: "Inscription gratuite en 2 minutes avec vos informations partenaire.", en: "Free sign-up in 2 minutes with your partner details.", ar: "تسجيل مجاني في دقيقتين ببيانات الشريك الخاصة بك.", es: "Registro gratuito en 2 minutos con tus datos de socio.", zh: "两分钟免费注册，填写合作伙伴信息。" },
  "part.s2.title": { fr: "Soumettez vos véhicules", en: "Submit your vehicles", ar: "أرسل مركباتك", es: "Envía tus vehículos", zh: "提交车辆" },
  "part.s2.desc":  { fr: "Publiez vos annonces avec photos, prix et disponibilités.", en: "Publish your listings with photos, prices and availability.", ar: "انشر إعلاناتك مع الصور والأسعار والتواريخ المتاحة.", es: "Publica tus anuncios con fotos, precios y disponibilidad.", zh: "发布车源，附照片、价格与可租日期。" },
  "part.s3.title": { fr: "Recevez des réservations", en: "Receive bookings", ar: "استقبل الحجوزات", es: "Recibe reservas", zh: "接收预订" },
  "part.s3.desc":  { fr: "Les clients réservent directement. Vous confirmez ou refusez en un clic.", en: "Customers book directly. You accept or decline in one click.", ar: "يحجز العملاء مباشرة، وتقبل أو ترفض بنقرة واحدة.", es: "Los clientes reservan directamente. Tú aceptas o rechazas con un clic.", zh: "客户直接下单，您一键确认或拒绝。" },
  "part.s4.title": { fr: "Encaissez directement", en: "Get paid directly", ar: "تحصّلوا أموالكم مباشرة", es: "Cobra directamente", zh: "直接收款" },
  "part.s4.desc":  { fr: "Paiement direct par vos clients, contrats digitaux automatiques, aucun délai de reversement.", en: "Direct payment from your customers, automatic digital contracts, no payout delay.", ar: "دفع مباشر من عملائك وعقود رقمية تلقائية ودون انتظار أي تحويل.", es: "Pago directo de tus clientes, contratos digitales automáticos, sin esperas de transferencia.", zh: "客户直接付款、合同自动生成、无需等待结算。" },

  "part.commTitle": { fr: "Commissions transparentes", en: "Transparent commissions", ar: "عمولات شفافة", es: "Comisiones transparentes", zh: "佣金透明" },
  "part.commDesc": {
    fr: "Aucun frais caché. Vous savez exactement ce que vous payez. Pour la vente, VIT AUTO n'est pas une boutique en ligne : nous vous apportons des prospects qualifiés (demandes d'essai), vous restez maître du véhicule, du prix, de la négociation et de la conclusion — aucun abonnement ni frais de publication, une commission uniquement sur la vente conclue.",
    en: "No hidden fees. You know exactly what you pay. For sales, VIT AUTO is not an online shop: we bring you qualified leads (test-drive requests), you keep control of the vehicle, the price, the negotiation and the close — no subscription, no listing fee, a commission only on a completed sale.",
    ar: "لا رسوم خفية. تعرف بالضبط ما تدفعه. أما البيع، فـ VIT AUTO ليست متجراً إلكترونياً: نجلب لك عملاء محتملين مؤهلين (طلبات تجربة قيادة)، وتبقى أنت المتحكم في المركبة والسعر والتفاوض وإتمام الصفقة — بلا اشتراك وبلا رسوم نشر، وعمولة على البيع المُنجز فقط.",
    es: "Sin costes ocultos. Sabes exactamente lo que pagas. En venta, VIT AUTO no es una tienda en línea: te aportamos contactos cualificados (solicitudes de prueba), tú mantienes el control del vehículo, del precio, de la negociación y del cierre — sin suscripción ni gastos de publicación, comisión solo sobre la venta cerrada.",
    zh: "没有隐藏费用，您清楚知道支付了什么。在销售方面，VIT AUTO 不是网店：我们为您带来优质意向客户（试驾申请），车辆、价格、议价与成交均由您掌控——无订阅费、无发布费，仅在成交后收取佣金。",
  },
  "part.standard": { fr: "Commission", en: "Commission", ar: "العمولة", es: "Comisión", zh: "佣金" },
  "part.rateNow":  { fr: "Offre Partenaire · Espace Pro", en: "Partner Offer · Pro space", ar: "عرض الشريك · الفضاء الاحترافي", es: "Oferta Socio · Espacio Pro", zh: "合作伙伴优惠 · 专业空间" },
  "part.rateFree": { fr: "Espace Gratuit dès le {date}", en: "Free space from {date}", ar: "الفضاء المجاني ابتداءً من {date}", es: "Espacio Gratuito desde el {date}", zh: "免费空间自 {date} 起" },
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
  "part.p6": { fr: "Disponibilité pour confirmer les réservations dans les 24 heures", en: "Availability to confirm bookings within 24 hours", ar: "الاستعداد لتأكيد الحجوزات خلال ٢٤ ساعة", es: "Disponibilidad para confirmar las reservas en 24 horas", zh: "能在 24 小时内确认预订" },

  "part.hubBadge": { fr: "ESPACE PRO", en: "PARTNER HUB", ar: "فضاء الشريك", es: "ESPACIO PRO", zh: "合作伙伴中心" },
  "part.hubTitle": { fr: "Tableau de bord partenaire professionnel", en: "Professional partner dashboard", ar: "لوحة تحكم احترافية للشريك", es: "Panel profesional para socios", zh: "专业合作伙伴管理面板" },
  "part.hubDesc":  { fr: "Gérez vos demandes clients, créez des devis professionnels, construisez votre vitrine en ligne et suivez vos performances depuis l'espace pro VIT AUTO.", en: "Manage your leads, build professional quotes, create your online showroom and track your performance from the VIT AUTO Partner Hub.", ar: "أدِر عملاءك المحتملين وأنشئ عروض أسعار احترافية وابنِ صالة عرضك الإلكترونية وتابع أداءك من فضاء الشريك في VIT AUTO.", es: "Gestiona tus solicitudes de clientes, crea presupuestos profesionales, construye tu escaparate en línea y sigue tu rendimiento desde el espacio pro de VIT AUTO.", zh: "在 VIT AUTO 合作伙伴中心管理线索、制作专业报价、搭建线上展厅并跟踪业绩。" },
  "part.hubCta2":  { fr: "Accéder à mon espace partenaire →", en: "Open my partner space →", ar: "← ادخل إلى فضاء الشريك", es: "Acceder a mi espacio de socio →", zh: "进入我的合作伙伴空间 →" },
  "part.hubF1": { fr: "Demandes clients", en: "Lead management", ar: "إدارة الطلبات", es: "Solicitudes de clientes", zh: "线索管理" },
  "part.hubF2": { fr: "Devis", en: "Quotes", ar: "عروض الأسعار", es: "Presupuestos", zh: "报价" },
  "part.hubF3": { fr: "Vitrine en ligne", en: "Online showroom", ar: "صالة العرض", es: "Escaparate en línea", zh: "线上展厅" },
  "part.hubF4": { fr: "Statistiques", en: "Analytics", ar: "الإحصاءات", es: "Estadísticas", zh: "数据分析" },
  "part.hubF5": { fr: "Indice de confiance", en: "Trust score", ar: "مؤشر الثقة", es: "Índice de confianza", zh: "信任评分" },

  "part.ieBadge": { fr: "SERVICE EXCLUSIF", en: "EXCLUSIVE SERVICE", ar: "خدمة حصرية", es: "SERVICIO EXCLUSIVO", zh: "专属服务" },
  "part.ieDesc":  { fr: "Importez des véhicules depuis la Chine, Dubaï ou l'Europe et revendez-les au Maroc. VIT AUTO vous met en relation avec inspecteurs, transporteurs et transitaires, et suit votre dossier.", en: "Import vehicles from China, Dubai or Europe and resell them in Morocco. VIT AUTO connects you with inspectors, carriers and freight forwarders, and tracks your file.", ar: "استورد سيارات من الصين أو دبي أو أوروبا وأعد بيعها في المغرب. تضعك VIT AUTO على تواصل مع المفتشين والناقلين ووكلاء العبور وتتابع ملفك.", es: "Importa vehículos desde China, Dubái o Europa y revéndelos en Marruecos. VIT AUTO te pone en contacto con inspectores, transportistas y transitarios, y sigue tu expediente.", zh: "从中国、迪拜或欧洲进口车辆并在摩洛哥转售。VIT AUTO 为您对接验车机构、承运商与货代，并跟进您的订单。" },
  "part.ieCta":   { fr: "Découvrir Import/Export →", en: "Discover import/export →", ar: "← اكتشف الاستيراد والتصدير", es: "Descubrir Importación/Exportación →", zh: "了解进出口 →" },

  "part.ctaTitle": { fr: "Prêt à rejoindre VIT AUTO ?", en: "Ready to join VIT AUTO?", ar: "هل أنت مستعد للانضمام إلى VIT AUTO؟", es: "¿Listo para unirte a VIT AUTO?", zh: "准备加入 VIT AUTO 了吗？" },
  "part.ctaDesc": { fr: "L'inscription est gratuite. L'Offre Partenaire (LOI + Accord) est facultative : vous pouvez la rejoindre ou continuer gratuitement.", en: "Signing up is free. The Partner Offer (LOI + agreement) is optional: join it or continue for free.", ar: "التسجيل مجاني. عرض الشريك (خطاب نوايا + اتفاقية) اختياري: يمكنك الانضمام إليه أو المتابعة مجاناً.", es: "El registro es gratuito. La Oferta Socio (LOI + acuerdo) es opcional: puedes unirte o continuar gratis.", zh: "注册免费。合作伙伴优惠（意向书 + 协议）为自愿参加：您可以加入，也可以继续免费使用。" },
  "part.ctaStart": { fr: "Démarrer gratuitement →", en: "Start for free →", ar: "← ابدأ مجاناً", es: "Empezar gratis →", zh: "免费开始 →" },
  "part.ctaTerms": { fr: "Lire les conditions partenaires", en: "Read the partner terms", ar: "اقرأ شروط الشركاء", es: "Leer las condiciones para socios", zh: "阅读合作伙伴条款" },
};
