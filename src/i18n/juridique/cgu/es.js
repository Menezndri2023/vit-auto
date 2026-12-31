// Condiciones generales de uso — traducción española (la versión francesa prevalece).
export default ({ COMPANY, COMPANY_ADDRESS, COMPANY_LEGAL }) => ({
  meta: { title: "Condiciones de uso", description: "Las normas de uso de la plataforma VIT AUTO." },
  icone: "📄",
  badge: "Condiciones de uso",
  titre: "Condiciones Generales de Uso",
  sousTitre: "En vigor desde el 1 de enero de 2026 · actualizadas el 31 de diciembre de 2026 · VIT AUTO · Casablanca, Marruecos",
  sections: [
    { n: "1", titre: "Objeto y aceptación", blocs: [
      `Las presentes Condiciones Generales de Uso (las «Condiciones») regulan el uso de la plataforma **VIT AUTO**, accesible en *vit-auto.com* y en sus aplicaciones móviles. La plataforma es editada por **${COMPANY_LEGAL}**, con un capital de ${COMPANY.capital}, RC ${COMPANY.rc} Casablanca, ICE ${COMPANY.ice}, con domicilio social en ${COMPANY_ADDRESS} (en adelante, «VIT AUTO»). Al crear una cuenta o utilizar los servicios, usted acepta íntegramente las presentes Condiciones.`,
    ] },
    { n: "2", titre: "Descripción de los servicios", blocs: [
      "VIT AUTO es una plataforma que pone en contacto a:",
      { liste: [
        "**Clientes** — personas que desean alquilar, comprar o probar un vehículo",
        "**Socios** — agencias, concesionarios o particulares que ofrecen vehículos",
        "**Conductores** — profesionales que ofrecen un servicio con conductor",
        "**Proveedores de actividades y ocio** — salidas y cursos reservables (buceo, quad, moto de agua…)",
        "**Vendedores de recambios** — piezas en stock o importadas bajo pedido, entregadas al cliente",
      ] },
      "VIT AUTO actúa como intermediario y no es propietario de los vehículos, piezas o servicios ofrecidos. Se necesita una cuenta para utilizar un servicio (reservar, pedir, solicitar una prueba o una importación).",
    ] },
    { n: "3", titre: "Registro y cuenta", blocs: [
      "**La plataforma está reservada a personas de al menos 18 años** con capacidad para contratar. Al crear una cuenta, usted declara cumplir esta condición. VIT AUTO puede suspender una cuenta cuando se compruebe que no es así.",
      "El acceso completo requiere crear una cuenta con: nombre, correo electrónico válido y número de teléfono verificado. Los socios deben aportar un documento de identidad y una **dirección exacta** (obligatoria para el cálculo GPS de la entrega). Usted es el único responsable de la confidencialidad de su contraseña.",
    ] },
    { n: "4", titre: "Pedidos y reservas", blocs: [
      "Toda reserva confirmada constituye un contrato entre el cliente y el socio. VIT AUTO entrega al cliente un recibo de reserva, que no sustituye a este contrato: el socio puede redactar su propio contrato escrito, en particular con la herramienta Documentos de VIT AUTO. VIT AUTO no es parte de este contrato. El cliente se compromete a:",
      { liste: [
        "Devolver el vehículo en la fecha y en el estado acordados",
        "Abonar la fianza directamente al socio en la entrega del vehículo — no está incluida en el importe de la reserva y se le devuelve a la devolución, descontados los daños constatados",
        "Validar o impugnar el importe registrado por el socio al final del servicio: sin respuesta en 72 h, se considera validado. Después de la fecha de fin, VIT AUTO puede preguntarle si el servicio se realizó.",
        "Presentar al socio, en la recogida, el código de entrega que aparece en su reserva. Antes de la confirmación de una reserva, los datos de contacto intercambiados en la mensajería están ocultos.",
        "Comunicar cualquier incidente en un plazo de 24 horas",
        "Respetar las condiciones de edad y de permiso de conducir del anuncio",
        "Facilitar una dirección de entrega precisa (GPS o texto) si se solicita la entrega a domicilio",
      ] },
    ] },
    { n: "5", titre: "Sistema de entrega geolocalizada 🚚", blocs: [
      "VIT AUTO ofrece una **entrega a domicilio calculada automáticamente** mediante un algoritmo GPS (Haversine). Los gastos son: **una tarifa base + una tarifa por kilómetro** de distancia real entre el socio y el cliente, fijadas para cada país en su moneda y mostradas antes de la validación.",
      { liste: [
        "El cliente comparte su posición GPS (con su consentimiento) al reservar",
        "El socio debe indicar su dirección exacta al publicar",
        "La distancia y los gastos se calculan y se muestran antes de confirmar el pago",
        "La entrega corre a cargo del socio, único responsable de su buen desarrollo",
      ] },
    ] },
    { n: "6", titre: "Comisiones y gastos", blocs: [
      { liste: [
        "**Alquiler:** 10 % del precio del alquiler y de las opciones suministradas por VIT AUTO (sin incluir la entrega ni las opciones suministradas por el socio)",
        "**Venta de vehículos:** 2 % del precio de venta, vehículos importados o exportados incluidos",
        "**Recambios:** 5 % del precio de las piezas, tanto en venta local como en exportación, sin incluir la entrega ni los gastos de importación",
        "**Importación y exportación (transacciones generales elegibles):** 3 %; nunca se suma a los porcentajes de la venta de vehículos, de los recambios ni de la logística",
        "**Logística y transporte:** 0 % en el lanzamiento (puesta en contacto gratuita)",
        "**Conductor:** 10 % del importe del trayecto",
        "**Actividades y ocio:** 10 % del importe de la reserva",
        "**Gastos de servicio:** ninguno por ahora (suspendidos)",
        "**Entrega GPS:** tarifa base + tarifa por kilómetro, fijadas por país en su moneda, calculada dinámicamente, a cargo del cliente",
        "**Seguro / Crédito / Leasing:** comisiones negociadas con los socios correspondientes",
      ] },
    ] },
    { n: "7", titre: "Obligaciones de los socios", blocs: [
      "Los socios se comprometen a:",
      { liste: [
        "Facilitar información exacta sobre los vehículos (fotos reales, estado, kilometraje)",
        "Indicar la **dirección exacta** para el cálculo preciso de los gastos de entrega GPS",
        "Confirmar o rechazar cada reserva en un plazo de 2 horas; sin respuesta en ese plazo, la solicitud caduca y se informa al cliente",
        "Garantizar la disponibilidad del vehículo en las fechas confirmadas",
        "Mantener en regla sus documentos, seguro e inspección técnica",
        "Realizar la entrega en la dirección GPS facilitada por el cliente",
      ] },
    ] },
    { n: "8", titre: "Responsabilidad", blocs: [
      "VIT AUTO es una plataforma de intermediación. Su responsabilidad se limita a la puesta en contacto y al cálculo de los gastos. VIT AUTO no será responsable de los daños derivados del uso de los vehículos, de accidentes, de retrasos en la entrega ni de cualquier litigio entre cliente y socio.",
    ] },
    { n: "9", titre: "Propiedad intelectual", blocs: [
      "Todos los elementos de la plataforma (logotipo, diseño, código, textos, algoritmos) son propiedad exclusiva de VIT AUTO y están protegidos por el derecho marroquí e internacional. Queda prohibida toda reproducción sin autorización previa por escrito.",
    ] },
    { n: "10", titre: "Derecho aplicable y litigios", blocs: [
      "Las presentes Condiciones se rigen por el **derecho marroquí**. En caso de litigio, se dará prioridad a una solución amistosa. En su defecto, se someterá a los tribunales competentes de Casablanca.",
      "Contacto: [contact@vit-auto.com](mailto:contact@vit-auto.com) · [+212 6 07 74 26 72](tel:+212607742672)",
    ] },
  ],
  liens: [
    { to: "/privacy", icone: "🔒", label: "Política de privacidad" },
    { to: "/faq", icone: "❓", label: "Preguntas frecuentes" },
    { href: "mailto:contact@vit-auto.com", icone: "✉️", label: "Contáctenos" },
  ],
});
