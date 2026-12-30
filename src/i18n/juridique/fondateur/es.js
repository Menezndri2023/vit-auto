// Programa Socio Fundador, documentos jurídicos — traducción española (la versión francesa prevalece).
export default ({ COMPANY, COMPANY_ADDRESS }) => ({
  meta: { title: "Socio Fundador — documentos jurídicos", description: "Carta de intención, Acuerdo de Socio Fundador y política de verificación del programa Socio Fundador de VIT AUTO." },
  icone: "🌟",
  badge: "Programa Socio Fundador — marco jurídico",
  titre: "Documentos jurídicos",
  sousTitre: "El programa Socio Fundador se basa en un marco jurídico preciso. Estos son los tres documentos que regulan la relación entre VIT AUTO y sus Socios Fundadores: léalos antes de comprometerse.",
  onglets: [
    { id: "loi", label: "Carta de intención",
      intro: "Vista previa de la carta de intención tipo. Al presentar su candidatura, VIT AUTO genera una versión personalizada para su empresa y su número de expediente, que usted acepta en línea en el marco de su candidatura de Socio Fundador.",
      preambule: `Entre **${COMPANY.legalName} ${COMPANY.legalForm}**, explotadora de la plataforma VIT AUTO, con un capital de ${COMPANY.capital}, RC ${COMPANY.rc} (Casablanca), ICE ${COMPANY.ice}, ${COMPANY_ADDRESS}, representada por ${COMPANY.manager}, fundador y gerente (la «Plataforma»), y la empresa candidata (el «Socio Fundador»).`,
      sections: [
        { n: "1", titre: "Objeto", blocs: [
          "La presente carta de intención expresa la intención común de las partes de establecer una relación comercial duradera, centrada en:",
          { liste: [
            "El alquiler y la venta de vehículos, en Marruecos y para la exportación",
            "La promoción del parque del Socio Fundador en la plataforma VIT AUTO",
            "La puesta en contacto con clientes, concesionarios, empresas de alquiler y gestores de flotas cualificados, en Marruecos y a nivel internacional",
            "Una cooperación futura en servicios automovilísticos, logística y comercio electrónico",
          ] },
        ] },
        { n: "2", titre: "Condición de Socio Fundador", blocs: [
          "Tras la validación por el equipo de verificación de VIT AUTO, la empresa candidata puede recibir la condición de «Socio Fundador verificado» y beneficiarse de:",
          { liste: [
            "Una visibilidad prioritaria en la plataforma",
            "La insignia de Socio Fundador en todos sus anuncios",
            "Un acceso anticipado a las funciones y servicios de la plataforma",
            "Condiciones comerciales preferentes durante la fase de lanzamiento (véase el Acuerdo de Socio Fundador)",
            "Una línea directa con el equipo de socios de VIT AUTO",
          ] },
        ] },
        { n: "3", titre: "Carácter no vinculante", blocs: [
          "La presente carta de intención no es vinculante y no crea ninguna exclusividad entre las partes. Cada una sigue siendo libre de continuar las conversaciones, estudiar las oportunidades y decidir si celebra o no el Acuerdo de Socio Fundador.",
        ] },
        { n: "4", titre: "Cooperación de buena fe", blocs: [
          "Las partes se comprometen a cooperar de buena fe, a compartir información comercial exacta y a construir juntas una red automovilística de confianza.",
        ] },
        { n: "5", titre: "Aceptación", blocs: [
          "Al presentar su candidatura de Socio Fundador en VIT AUTO, el candidato reconoce haber leído y aceptado la presente carta de intención.",
        ] },
      ] },
    { id: "agreement", label: "Acuerdo de Socio Fundador",
      intro: "Vista previa del Acuerdo de Socio Fundador tipo. La versión definitiva, que le vincula, se genera tras la validación de su candidatura y se firma en línea desde su espacio de socio.",
      sections: [
        { n: "1", titre: "Objeto", blocs: [
          "El presente Acuerdo define las condiciones en las que una empresa validada se une a VIT AUTO como Socio Fundador y se beneficia de condiciones preferentes en reconocimiento de su compromiso temprano.",
        ] },
        { n: "2", titre: "Condición de Socio Fundador", blocs: [
          "El Socio es reconocido como Socio Fundador de VIT AUTO, tras haber completado la integración exigida a todo socio de VIT AUTO. Esta condición es intransferible y queda registrada de forma permanente en su perfil con una referencia única. La insignia exclusiva «Socio Fundador» se muestra en todos sus anuncios durante toda la vigencia de la asociación.",
        ] },
        { n: "3", titre: "Condiciones comerciales", blocs: [
          "Porcentajes de comisión aplicables al Socio:",
          { lignes: [
            ["Alquiler de vehículos", "10 %"],
            ["Venta de vehículos — vehículos importados o exportados incluidos (nunca 2 % + 3 %)", "2 %"],
            ["Recambios — locales o para la exportación (precio de las piezas únicamente, sin entrega ni gastos de importación)", "5 %"],
            ["Importación y exportación — solo operaciones generales elegibles, nunca acumulado con los porcentajes anteriores", "3 %"],
            ["Conductor profesional", "10 %"],
            ["Actividades y ocio", "10 %"],
            ["Logística y transporte (puesta en contacto gratuita en el lanzamiento)", "0 %"],
            ["Herramientas pro avanzadas (suscripción)", "GRATUITAS durante 12 meses"],
          ] },
          "Estos porcentajes son los de los Socios Fundadores y los suscriptores del Espacio Pro: son reducidos con respecto a los del Espacio Gratuito (véanse las [Condiciones para socios](/conditions-partenaires), artículo 5). Cada operación tiene un único porcentaje —el vigente en el momento de su creación— y los porcentajes nunca se acumulan. Al cabo de 12 meses, el socio elige libremente entre la suscripción al Espacio Pro, que conserva estos porcentajes, y el Espacio Gratuito; la publicación sigue siendo gratuita.",
        ] },
        { n: "4", titre: "Independencia de las partes", blocs: [
          "El Socio Fundador sigue siendo una empresa independiente, única responsable del precio de los vehículos, las negociaciones, el cobro, los documentos de exportación, el envío, el servicio posventa y el cumplimiento de la normativa local e internacional. VIT AUTO actúa como plataforma digital y no se convierte ni en propietaria ni en vendedora de los vehículos.",
        ] },
        { n: "5", titre: "Obligaciones del Socio", blocs: [
          { liste: [
            "Mantener sus anuncios exactos y actualizados en la plataforma",
            "Confirmar o rechazar cada reserva en un plazo de 2 horas (sin respuesta, la solicitud caduca) y responder a las demás solicitudes de los clientes en un plazo máximo de 48 horas",
            "Respetar los requisitos de calidad y de cumplimiento de VIT AUTO",
            "Mantener sus documentos de verificación actualizados y válidos",
            "Respetar las leyes aplicables en sus países de actividad",
            "Abstenerse de cualquier práctica fraudulenta o engañosa",
          ] },
        ] },
        { n: "6", titre: "Integración del parque", blocs: [
          "Para simplificar la gestión del parque, VIT AUTO ofrece la importación por archivo (CSV, Excel, Google Sheets) y puede admitir otros métodos de sincronización compatibles. El Socio Fundador sigue siendo responsable de la exactitud y la legalidad de los datos del parque transmitidos a VIT AUTO.",
        ] },
        { n: "7", titre: "Propiedad intelectual y confidencialidad", blocs: [
          "El Socio concede a VIT AUTO una licencia no exclusiva de uso de los logotipos, fotos y contenidos multimedia transmitidos para su visualización en la plataforma; cada parte conserva sus derechos sobre sus propios contenidos. Las partes mantienen confidenciales las condiciones comerciales del presente Acuerdo.",
        ] },
        { n: "8", titre: "Verificación y cumplimiento", blocs: [
          "VIT AUTO se reserva el derecho de verificar los documentos de la empresa, licencias, autorizaciones de exportación y cualquier otra información útil antes de conceder o mantener la condición de Socio Fundador; véase la política de verificación.",
        ] },
        { n: "9", titre: "Duración, resolución y controversias", blocs: [
          "El presente Acuerdo se celebra por 24 meses a partir de su firma. Cada parte puede resolverlo con un preaviso escrito de 30 días tras el periodo inicial de 12 meses; VIT AUTO puede resolverlo sin plazo en caso de fraude o incumplimiento grave. Las controversias se resuelven primero mediante una negociación de buena fe y después mediante mediación o arbitraje conforme a la Ley marroquí n.º 95-17; en su defecto, el Tribunal de Comercio de Casablanca es el único competente. El presente Acuerdo se rige por el derecho marroquí.",
        ] },
      ] },
    { id: "policy", label: "Política de verificación",
      intro: "VIT AUTO se compromete a construir una red automovilística de confianza. Esta política protege tanto a los clientes como a los socios profesionales.",
      sections: [
        { n: "1", titre: "Por qué verificar", blocs: [
          "La verificación permite a VIT AUTO garantizar un entorno fiable a clientes, concesionarios, empresas de alquiler y profesionales del automóvil. Cada empresa candidata al programa Socio Fundador se examina antes de recibir la condición de «Socio Fundador verificado».",
        ] },
        { n: "2", titre: "Documentos que pueden solicitarse", blocs: [
          { liste: [
            "Inscripción en el registro mercantil (RC) o equivalente",
            "Dirección y datos de contacto de la empresa",
            "Licencia de exportación o autorización de actividad automovilística (en su caso)",
            "Sitio web o perfil profesional de la empresa",
            "Documento de identidad del representante autorizado",
            "Cualquier documento complementario solicitado por el equipo de verificación",
          ] },
        ] },
        { n: "3", titre: "Examen del expediente", blocs: [
          "La condición de «Socio Fundador verificado» se concede tras un examen favorable por parte del equipo de verificación de VIT AUTO. VIT AUTO puede solicitar información o aclaraciones adicionales en cualquier momento y se reserva el derecho de rechazar una candidatura que no cumpla sus requisitos.",
        ] },
        { n: "4", titre: "Cumplimiento en el tiempo", blocs: [
          "La condición de verificado no es definitiva: VIT AUTO puede solicitar periódicamente documentos actualizados (licencias renovadas, por ejemplo) y suspender la condición de verificado de un Socio si la información facilitada resulta inexacta, caducada o engañosa.",
        ] },
      ] },
  ],
  cta: { to: "/partner-onboarding", label: "Unirse al programa Socio Fundador →" },
});
