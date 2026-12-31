// Suivi de livraison et du chauffeur (components/SuiviLivraison) — traduit le
// 31/12/2026 (audit des fenêtres, lot F3). Les noms d'étapes viennent du serveur.
export default {
  "sl.indispo": { fr: "Suivi indisponible.", en: "Tracking unavailable.", ar: "التتبّع غير متاح.", es: "Seguimiento no disponible.", zh: "暂无法跟踪。" },
  "sl.connexion": { fr: "Connexion impossible : le suivi se met à jour dès le retour du réseau.", en: "Cannot connect: tracking will update as soon as the network is back.", ar: "تعذّر الاتصال: سيُحدَّث التتبّع فور عودة الشبكة.", es: "No hay conexión: el seguimiento se actualizará en cuanto vuelva la red.", zh: "无法连接：网络恢复后跟踪信息将自动更新。" },
  "sl.reseau": { fr: "Réseau indisponible : la position sera renvoyée dès le retour de la connexion.", en: "Network unavailable: your position will be sent again once the connection is back.", ar: "الشبكة غير متاحة: سيُعاد إرسال الموقع فور عودة الاتصال.", es: "Red no disponible: la posición se reenviará en cuanto vuelva la conexión.", zh: "网络不可用：连接恢复后将重新发送位置。" },
  "sl.nonTransmise": { fr: "Position non transmise.", en: "Position not sent.", ar: "لم يُرسَل الموقع.", es: "Posición no enviada.", zh: "位置未发送。" },
  "sl.titreChauffeur": { fr: "Suivi du chauffeur", en: "Driver tracking", ar: "تتبّع السائق", es: "Seguimiento del chófer", zh: "司机跟踪" },
  "sl.titreLivraison": { fr: "Suivi de la livraison", en: "Delivery tracking", ar: "تتبّع التوصيل", es: "Seguimiento de la entrega", zh: "配送跟踪" },
  "sl.annulee": { fr: "Commande annulée.", en: "Order cancelled.", ar: "أُلغي الطلب.", es: "Pedido cancelado.", zh: "订单已取消。" },
  "sl.enCours": { fr: " — en cours", en: " — in progress", ar: " — جارٍ", es: " — en curso", zh: " — 进行中" },
  "sl.restants": { fr: "{km} km restants · arrivée estimée vers {heure}", en: "{km} km to go · estimated arrival around {heure}", ar: "تبقّى {km} كم · الوصول المتوقع حوالي {heure}", es: "Quedan {km} km · llegada estimada hacia las {heure}", zh: "剩余 {km} 公里 · 预计 {heure} 左右到达" },
  "sl.positionDe": { fr: " (position de {heure})", en: " (position at {heure})", ar: " (الموقع عند {heure})", es: " (posición de las {heure})", zh: "（{heure} 的位置）" },
  "sl.expediee": { fr: "Expédiée", en: "Shipped", ar: "تم الشحن", es: "Enviado", zh: "已发货" },
  "sl.par": { fr: " par {nom}", en: " by {nom}", ar: " عبر {nom}", es: " por {nom}", zh: " 承运方：{nom}" },
  "sl.numSuivi": { fr: " — n° de suivi", en: " — tracking no.", ar: " — رقم التتبّع", es: " — n.º de seguimiento", zh: " — 运单号" },
  "sl.chauffeurEnRoute": { fr: "Le chauffeur est en route. Sa position s'affichera ici dès qu'il la partage.", en: "The driver is on the way. Their position will appear here as soon as they share it.", ar: "السائق في الطريق. سيظهر موقعه هنا فور مشاركته.", es: "El chófer está en camino. Su posición aparecerá aquí en cuanto la comparta.", zh: "司机正在途中。司机共享位置后将显示在此处。" },
  "sl.livreurEnRoute": { fr: "En route. La position du livreur s'affichera ici dès qu'il la partage.", en: "On the way. The delivery person's position will appear here as soon as they share it.", ar: "في الطريق. سيظهر موقع عامل التوصيل هنا فور مشاركته.", es: "En camino. La posición del repartidor aparecerá aquí en cuanto la comparta.", zh: "配送中。配送员共享位置后将显示在此处。" },
  "sl.partager": { fr: "Partager ma position avec le client", en: "Share my position with the customer", ar: "مشاركة موقعي مع العميل", es: "Compartir mi posición con el cliente", zh: "与客户共享我的位置" },
  "sl.arreter": { fr: "Arrêter le partage", en: "Stop sharing", ar: "إيقاف المشاركة", es: "Dejar de compartir", zh: "停止共享" },
  "sl.itineraire": { fr: "Itinéraire Google Maps", en: "Google Maps directions", ar: "المسار على Google Maps", es: "Ruta en Google Maps", zh: "Google 地图路线" },
  "sl.noteChauffeur": { fr: "Position envoyée toutes les 20 secondes tant que cet écran reste ouvert. Elle est effacée à votre arrivée auprès du client.", en: "Position sent every 20 seconds while this screen stays open. It is deleted when you reach the customer.", ar: "يُرسَل الموقع كل 20 ثانية ما دامت هذه الشاشة مفتوحة، ويُحذف عند وصولك إلى العميل.", es: "La posición se envía cada 20 segundos mientras esta pantalla siga abierta. Se borra al llegar junto al cliente.", zh: "此页面保持打开时每 20 秒发送一次位置；到达客户处后位置即被删除。" },
  "sl.noteLivreur": { fr: "Position envoyée toutes les 20 secondes tant que cet écran reste ouvert. Elle est effacée à la remise.", en: "Position sent every 20 seconds while this screen stays open. It is deleted at handover.", ar: "يُرسَل الموقع كل 20 ثانية ما دامت هذه الشاشة مفتوحة، ويُحذف عند التسليم.", es: "La posición se envía cada 20 segundos mientras esta pantalla siga abierta. Se borra en la entrega.", zh: "此页面保持打开时每 20 秒发送一次位置；交付后位置即被删除。" },
};
