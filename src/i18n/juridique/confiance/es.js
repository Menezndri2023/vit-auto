// Políticas de confianza y cumplimiento — traducción española (la versión francesa prevalece).
export default () => ({
  meta: { title: "Confianza y cumplimiento", description: "Moderación de anuncios, verificación de identidades, gestión de litigios y cumplimiento en VIT AUTO." },
  icone: "🛡",
  badge: "Confianza y cumplimiento",
  titre: "Políticas de confianza y cumplimiento",
  sousTitre: "Julio de 2026, actualizadas el 30 de diciembre de 2026 · VIT AUTO",
  sommaire: true,
  sections: [
    { id: "fraude", sommaire: "🕵️ Lucha contra el fraude", titre: "🕵️ Lucha contra el fraude", blocs: [
      "VIT AUTO aplica varias medidas concretas contra el fraude:",
      { liste: [
        "Verificación de identidad obligatoria para todos los socios (documento de identidad y selfi), revisada por el equipo de VIT AUTO",
        "Detección de un documento ya utilizado en otra cuenta (huella del documento y del número extraído)",
        "Bloqueo temporal de la cuenta tras varios intentos fallidos de inicio de sesión",
        "Hoy no hay pagos con tarjeta en VIT AUTO: el cliente paga directamente al socio. Cuando se abra el pago en línea, lo gestionará un proveedor certificado; VIT AUTO nunca almacena números de tarjeta",
        "Importación y exportación: pago directo entre comprador y exportador; VIT AUTO no custodia los fondos y solo registra los pagos declarados",
        "Registro de auditoría de las acciones administrativas sensibles",
      ] },
      "Hoy no existe un motor automatizado de puntuación de fraude (aprendizaje automático) ni una verificación en tiempo real contra bases de datos externas de fraude conocido; la detección se basa en las reglas anteriores y en la vigilancia humana (moderación, soporte).",
    ] },
    { id: "kyc", sommaire: "🛡️ Política KYC", titre: "🛡️ Política KYC (Know Your Customer)", blocs: [
      "Todo socio (particular, profesional o empresa) aporta, antes de publicar:",
      { liste: [
        "Un documento de identidad válido (DNI, pasaporte o equivalente según el país)",
        "Un selfi, revisado por el equipo de VIT AUTO junto con el documento de identidad; no se realiza ningún análisis automático del rostro",
      ] },
      "Cada socio aporta además los documentos exigidos para su actividad (por ejemplo, el permiso de conducir y el CV de un conductor, o el documento de identidad del representante legal de una empresa). La inscripción en el registro mercantil es opcional: una vez comprobada, otorga la insignia «Empresa verificada». El equipo de VIT AUTO puede suspender una cuenta en cualquier momento tras su examen.",
      "Los documentos de identidad (fotos y número) están cifrados en reposo desde el 2026-07-16.",
    ] },
    { id: "aml-sanctions", sommaire: "💰 AML y sanciones internacionales", titre: "💰 AML (prevención del blanqueo) y sanciones internacionales", blocs: [
      "**No aplicables en su forma completa por ahora**: VIT AUTO es una plataforma de puesta en contacto, no una entidad de pago ni un servicio financiero regulado. Estas políticas serán pertinentes si algún día VIT AUTO ofrece directamente servicios financieros propios (financiación, monedero electrónico, etc.).",
      "Hoy **no existe ningún filtrado automático** contra las listas de sanciones internacionales (OFAC, ONU, UE) ni comunicación de operaciones sospechosas del tipo unidad de inteligencia financiera. Antes de cualquier expansión hacia mercados o servicios financieros sujetos a estas obligaciones, es necesaria una auditoría de cumplimiento realizada por un despacho especializado; una política interna por sí sola no puede cubrirlo.",
    ] },
    { id: "moderation", sommaire: "📝 Moderación de contenidos", titre: "📝 Moderación de contenidos", blocs: [
      "Cada anuncio se controla al enviarlo y después sigue bajo la vigilancia del equipo de moderación:",
      { liste: [
        "Puntuación automática de completitud/calidad al enviarlo",
        "Anuncio completo de un socio cuyo expediente está verificado: se publica directamente; el equipo recibe un aviso y puede retirarlo en cualquier momento",
        "Anuncio incompleto: revisado por un administrador antes de cualquier aparición pública",
        "Motivo obligatorio en caso de rechazo, comunicado al socio",
        "Opiniones de clientes moderables a posteriori (ocultación reversible)",
      ] },
      "Por ahora no existe moderación automática del contenido visual (detección de imágenes inapropiadas); la revisión humana es la única protección contra este tipo de contenido.",
    ] },
    { id: "propriete", sommaire: "©️ Propiedad intelectual", titre: "©️ Propiedad intelectual", blocs: [
      "Todos los elementos de la plataforma (marca, logotipo, interfaz, código fuente, algoritmos, textos) son propiedad exclusiva de VIT AUTO o de sus licenciantes y están protegidos por el derecho aplicable. Queda prohibida toda reproducción, extracción o reutilización no autorizada.",
      "El socio o cliente que publica contenido (fotos, descripciones) garantiza que posee los derechos necesarios sobre dicho contenido y concede a VIT AUTO una licencia de uso limitada a la explotación de la plataforma (visualización, promoción de los anuncios).",
      "En caso de presunta vulneración de un derecho de propiedad intelectual, escriba a [contact@vit-auto.com](mailto:contact@vit-auto.com) con los justificantes; nuestro equipo tramitará la solicitud manualmente.",
    ] },
    { id: "signalement", sommaire: "🚩 Denuncias", titre: "🚩 Denuncias", blocs: [
      "Un botón **«Denunciar este contenido»** figura en los anuncios (vehículos, recambios, actividades, importación y exportación), en los perfiles de socios y conductores, en las opiniones y en la mensajería. Tras iniciar sesión, elige un motivo (fraude, contenido inapropiado, anuncio falso, contenido ilícito, acoso, otro) y puede añadir detalles. El equipo de moderación examina cada denuncia y puede archivarla o tomar medidas (retirada del contenido, suspensión de la cuenta).",
      "También puede contactar con el soporte a través de la burbuja de chat del sitio o en [contact@vit-auto.com](mailto:contact@vit-auto.com), indicando el enlace o la referencia del anuncio o del pedido de que se trate.",
    ] },
    { id: "litiges", sommaire: "⚖️ Gestión de litigios", titre: "⚖️ Gestión de litigios", blocs: [
      "En una reserva estándar, un administrador instruye el litigio tras las declaraciones de ambas partes. En una transacción de importación y exportación, el litigio puede abrirse directamente desde el seguimiento de la transacción, en cualquier momento tras la reserva.",
      "La decisión (reembolso total/parcial, pago al socio o solución intermedia) la toma un administrador tras su examen. La plataforma no ejecuta ningún reembolso automáticamente; véase el artículo 9 de las [Condiciones de venta](/cgv).",
    ] },
    { id: "mineurs", sommaire: "🔞 Protección de menores", titre: "🔞 Protección de menores", blocs: [
      "El uso de VIT AUTO está reservado a personas de al menos 18 años ([Condiciones de uso](/cgu), artículo 3). Al registrarse, cada persona declara tener 18 años o más marcando una casilla obligatoria. **Se trata de una declaración, no de una verificación**: la edad real solo se conoce en la verificación de identidad (fecha leída en el documento), que sirve en particular para comprobar la edad mínima exigida por una empresa de alquiler. Una cuenta abierta por un menor puede suspenderse en cuanto se nos comunique.",
    ] },
    { id: "accessibilite", sommaire: "♿ Accesibilidad", titre: "♿ Accesibilidad", blocs: [
      "VIT AUTO no ha sido objeto hasta la fecha de una auditoría formal de accesibilidad (WCAG o equivalente). Por tanto, no se afirma la conformidad con ningún nivel de accesibilidad concreto. La mejora de la accesibilidad (contraste, navegación con teclado, lectores de pantalla) es una línea de mejora identificada, no un estado ya alcanzado.",
    ] },
    { id: "illicite", sommaire: "⛔ Contenidos ilícitos", titre: "⛔ Lucha contra los contenidos ilícitos", blocs: [
      "Todo anuncio, mensaje u opinión de carácter ilícito (falsificación, vehículo robado o no matriculado legalmente, contenido discriminatorio, incitación al odio, etc.) está prohibido y conlleva la retirada del anuncio/cuenta correspondiente tras su constatación por el equipo de moderación.",
      "Un contenido manifiestamente ilícito que se denuncie se retirará lo antes posible tras una verificación humana; por ahora no existe un sistema de retirada automática instantánea (véase [Denuncias](#signalement)).",
    ] },
  ],
  liens: [
    { to: "/cgu", icone: "📄", label: "Condiciones de uso" },
    { to: "/cgv", icone: "🧾", label: "Condiciones de venta" },
    { to: "/privacy", icone: "🔒", label: "Privacidad" },
    { to: "/cookies", icone: "🍪", label: "Cookies" },
    { href: "mailto:contact@vit-auto.com", icone: "✉️", label: "Contáctenos" },
  ],
});
