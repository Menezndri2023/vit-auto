// Política de privacidad — traducción española (la versión francesa prevalece).
export default ({ COMPANY, COMPANY_ADDRESS, COMPANY_LEGAL }) => ({
  meta: { title: "Política de privacidad", description: "Cómo VIT AUTO recoge, protege y conserva sus datos personales y sus documentos de identidad." },
  icone: "🔒",
  badge: "Datos y privacidad",
  titre: "Política de privacidad",
  sousTitre: "Última actualización: octubre de 2026 · VIT AUTO · vit-auto.com",
  sections: [
    { titre: "1. Responsable del tratamiento", blocs: [
      `**${COMPANY_LEGAL}**, editora de la plataforma ${COMPANY.name} — ${COMPANY_ADDRESS} (RC ${COMPANY.rc} Casablanca · ICE ${COMPANY.ice}).`,
      "Contacto del DPO: [contact@vit-auto.com](mailto:contact@vit-auto.com) · [+212 6 07 74 26 72](tel:+212607742672)",
    ] },
    { titre: "2. Datos recogidos", blocs: [
      { liste: [
        "**Identidad:** apellidos, nombre, correo electrónico, teléfono, documento de identidad (DNI/pasaporte)",
        "**Fotos tomadas con la cámara:** foto de su documento de identidad y selfi de verificación (KYC), fotos de vehículos al publicar un anuncio",
        "**Ubicación GPS:** al reservar con entrega, o para buscar vehículos cercanos — siempre con su consentimiento explícito (permiso solicitado por su navegador o su teléfono)",
        "**Token de notificaciones push:** en la aplicación móvil, un identificador técnico (facilitado por Apple/Google) nos permite enviarle notificaciones sobre el estado de sus reservas",
        "**Datos de pago:** método e identificador de la transacción (nunca el número completo de la tarjeta)",
        "**Navegación:** cookies de sesión, registros de acceso anonimizados",
        "**Anuncios publicados:** fotos, descripciones, precios, dirección exacta del vehículo",
      ] },
    ] },
    { titre: "3. Finalidades del tratamiento", blocs: [
      { liste: [
        "Creación y gestión de su cuenta de cliente o de socio",
        "Tramitación de reservas, pedidos y pagos",
        "Cálculo automático de los gastos de entrega geolocalizada (Haversine — distancia real socio ↔ cliente)",
        "Envío del vehículo al lugar correcto gracias a la posición GPS del cliente, y visualización de los vehículos disponibles cerca de usted",
        "Verificación de identidad y prevención del fraude (foto del documento de identidad y selfi, revisados por nuestro equipo — sin reconocimiento facial automático)",
        "Publicación de anuncios de vehículos (fotos tomadas o importadas desde su galería)",
        "Envío de notificaciones push sobre el avance de sus reservas, mensajes y documentos por firmar",
        "Comunicación transaccional (confirmaciones, contratos, notificaciones)",
        "Mejora continua de nuestros servicios",
      ] },
    ] },
    { titre: "4. Base jurídica", blocs: [
      { liste: [
        "**Ejecución del contrato** — datos necesarios para la reserva y la entrega",
        "**Consentimiento** — geolocalización GPS y cookies no esenciales",
        "**Interés legítimo** — seguridad, prevención del fraude, mejora del servicio",
      ] },
    ] },
    { titre: "5. Ubicación GPS y entrega", blocs: [
      "Cuando elige la **entrega a domicilio**, recogemos su posición GPS (a través de su navegador en el sitio web, o del sistema de geolocalización nativo en la aplicación móvil, siempre con su consentimiento explícito) para calcular automáticamente la distancia entre usted y el socio y deducir de ella los gastos de entrega. Estas coordenadas se transmiten al socio **únicamente para realizar la entrega**. Si lo autoriza, también utilizamos su posición para proponerle los vehículos disponibles más cercanos — sin compartirla nunca con terceros fuera de este marco.",
    ] },
    { titre: "6. Cámara", blocs: [
      "La aplicación puede solicitar acceso a su cámara en dos casos concretos, siempre por iniciativa suya: la **verificación de identidad** (foto de su documento de identidad y selfi, véase «Verificación de identidad y prevención del fraude») y la **publicación de un anuncio de vehículo** (fotos del vehículo). Siempre puede optar por importar una foto existente desde su galería en lugar de tomar una nueva. Estas imágenes se almacenan de forma segura y nunca se utilizan para fines distintos de los indicados.",
    ] },
    { titre: "7. Notificaciones push", blocs: [
      "En la aplicación móvil, podemos enviarle **notificaciones push** (nueva reserva, mensaje recibido, documento por firmar, actualización de estado) a través de los servicios de notificación de Apple y Google. Puede desactivarlas en cualquier momento desde los ajustes de su teléfono, sin que ello afecte a su acceso a las demás funciones de la aplicación.",
    ] },
    { titre: "8. Conservación de los datos", blocs: [
      "Sus datos personales se conservan mientras su cuenta esté activa y, después, se archivan durante 3 años tras su última actividad.",
    ] },
    { titre: "9. Comunicación de los datos", blocs: [
      "Nunca vendemos sus datos. Pueden comunicarse a:",
      { liste: [
        "**Socios** — información estrictamente necesaria para la reserva y la entrega",
        "**Proveedores de pago** — ninguno por ahora (pago en línea no abierto); cuando se abra, el proveedor elegido (tarjeta o dinero móvil), que se indicará aquí",
        "**Proveedores de alojamiento** — MongoDB Atlas (base de datos, París — Francia), Upstash (caché, Londres — Reino Unido), ImageKit (fotos y documentos, Fráncfort — Alemania), Render (servidor, Estados Unidos), Vercel (sitio web, Estados Unidos y red mundial)",
        "**Mensajería** — Resend (correos electrónicos, Estados Unidos), Twilio (códigos SMS, Estados Unidos), Meta (WhatsApp, Estados Unidos / Irlanda)",
        "**Diagnóstico técnico** — Sentry (informes de errores y de rendimiento, Alemania, sin datos publicitarios)",
        "**Medición de audiencia** — Vercel Web Analytics (Estados Unidos): visitas contadas por página, país, tipo de dispositivo y origen, sin cookies, sin almacenamiento en su dispositivo y sin vínculo con su cuenta",
        "**Notificaciones push** — Apple (APNs) y Google (Firebase Cloud Messaging, Estados Unidos), solo para hacer llegar las notificaciones a su dispositivo",
        "**Inicio de sesión** — Google, si elige «Continuar con Google» (Estados Unidos)",
        "**Autoridades competentes** — únicamente previa requisitoria judicial",
      ] },
      "**Transferencias fuera de Marruecos:** sus datos se alojan y tratan, por tanto, en Francia, Alemania, el Reino Unido y Estados Unidos. Usted lo consiente expresamente al crear su cuenta (casilla específica), conforme al artículo 44 de la Ley 09-08; cada proveedor está sujeto a sus condiciones de protección de datos. Puede retirar este consentimiento eliminando su cuenta.",
    ] },
    { titre: "10. Sus derechos (RGPD y Ley marroquí 09-08)", blocs: [
      { liste: [
        "**Acceso** — obtener una copia de sus datos personales",
        "**Rectificación** — corregir información inexacta",
        "**Supresión** — solicitar la eliminación de su cuenta y de los datos asociados",
        "**Oposición** — oponerse a determinados tratamientos",
        "**Portabilidad** — recibir sus datos en un formato legible",
      ] },
      "Para ejercer sus derechos, escríbanos a [contact@vit-auto.com](mailto:contact@vit-auto.com). El acceso, la rectificación, la oposición y la portabilidad los tramita **manualmente nuestro equipo**, en un plazo razonable y, a más tardar, en el plazo legal aplicable. La eliminación de la cuenta, en cambio, se realiza directamente desde la aplicación (véase más abajo).",
    ] },
    { id: "suppression-compte", titre: "10 bis. Eliminar su cuenta", blocs: [
      "Desde el sitio web o la aplicación VIT AUTO (Android, iOS): inicie sesión, abra **Perfil → Seguridad**, luego **Eliminar la cuenta**, y confirme con su contraseña. La eliminación es inmediata y definitiva; se cerrará la sesión en todos sus dispositivos.",
      "**Datos eliminados:** identidad, documentos de identidad y selfi KYC, foto de perfil, teléfono, dirección, correo electrónico, y sus anuncios que no figuran en ninguna reserva.",
      "**Datos conservados:** si su cuenta figura en reservas, pedidos o facturas, estos documentos siguen siendo legibles para la otra parte (obligaciones contractuales y contables), pero su cuenta queda anonimizada en ellos: ya no se vincula ningún dato personal. Sus anuncios que figuran en una reserva se retiran de la venta.",
      "¿Ya no puede iniciar sesión? Escriba a [contact@vit-auto.com](mailto:contact@vit-auto.com) desde la dirección de su cuenta: procederemos a la eliminación por usted.",
    ] },
    { titre: "11. Cookies y tecnologías similares", blocs: [
      "VIT AUTO no utiliza **ninguna cookie ni rastreador publicitario** (ni Google Analytics, ni Meta Pixel, ni equivalentes). Utilizamos **Sentry**, una herramienta de diagnóstico técnico que nos señala los errores y problemas de rendimiento de la aplicación — no recoge ningún dato con fines publicitarios ni elabora perfiles — y **Vercel Web Analytics**, una medición de audiencia que cuenta las visitas sin cookies ni almacenamiento en su dispositivo, sin identificarle ni seguirle de un sitio a otro. Las direcciones de las páginas privadas (reserva, pago, enlace de restablecimiento) nunca se le transmiten. Sus preferencias (idioma, moneda) y su sesión se conservan en el **almacenamiento local de su navegador** (localStorage), no en cookies en sentido estricto — esta distinción técnica no resta nada a su derecho de control: consulte nuestra [Política de cookies](/cookies) para más detalles.",
    ] },
    { titre: "12. Seguridad", blocs: [
      "Sus datos están protegidos mediante cifrado **TLS 1.3**, *hash* **BCrypt** de las contraseñas y control de acceso mediante **JWT**. Nuestros servidores están alojados en centros de datos con certificación ISO 27001.",
    ] },
  ],
  liens: [
    { to: "/cgu", icone: "📄", label: "Condiciones generales de uso" },
    { to: "/faq", icone: "❓", label: "Preguntas frecuentes" },
    { href: "mailto:contact@vit-auto.com", icone: "✉️", label: "Contactar con el DPO" },
  ],
});
