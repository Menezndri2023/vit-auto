// Aviso legal — traducción española (la versión francesa prevalece).
export default ({ COMPANY, COMPANY_ADDRESS, COMPANY_LEGAL }) => ({
  meta: { title: "Aviso legal", description: "Editor, alojamiento e información legal de la plataforma VIT AUTO." },
  icone: "⚖️",
  badge: "Información legal",
  titre: "Aviso legal",
  sousTitre: `Conforme a las disposiciones legales vigentes · ${COMPANY_LEGAL} · vit-auto.com`,
  sections: [
    { titre: "1. Editor de la plataforma", blocs: [
      `La plataforma **${COMPANY.name}** es editada y explotada por la sociedad **${COMPANY_LEGAL}**.`,
      { lignes: [
        ["Denominación social", COMPANY.legalName],
        ["Forma jurídica", `${COMPANY.legalFormLong} — sociedad de responsabilidad limitada unipersonal (${COMPANY.legalForm})`],
        ["Capital social", COMPANY.capital],
        ["Domicilio social", COMPANY_ADDRESS],
        ["Registro mercantil", `RC n.º ${COMPANY.rc} — Tribunal de Comercio de Casablanca`],
        ["ICE", COMPANY.ice],
        ["Identificador fiscal (IF)", COMPANY.taxId],
        ["Impuesto profesional", COMPANY.tp],
        ["Marca explotada", COMPANY.name],
        ["Gerente", COMPANY.manager],
        ["Director de publicación", COMPANY.manager],
        ["Correo de contacto", COMPANY.email],
        ["Teléfono", COMPANY.phoneMADisplay],
      ] },
    ] },
    { titre: "2. Alojamiento", blocs: [
      { lignes: [
        ["Frontend", "Vercel Inc. — 340 Pine Street, Suite 701, San Francisco, CA 94104, EE. UU."],
        ["Backend / API", "Render Services, Inc. — San Francisco, CA, EE. UU."],
        ["Base de datos", "MongoDB Atlas — MongoDB Inc., Nueva York, EE. UU."],
      ] },
      "Los servidores están alojados en centros de datos con certificación ISO 27001 y cifrado TLS 1.3.",
    ] },
    { titre: "3. Actividad de la plataforma", blocs: [
      "VIT AUTO es una plataforma digital que pone en contacto a clientes que desean alquilar, comprar o probar un vehículo con socios (agencias, concesionarios, particulares) que ofrecen vehículos o servicios de conductor.",
      "VIT AUTO actúa como **intermediario** y no es propietario de los vehículos ofrecidos en la plataforma. VIT AUTO no puede ser considerado responsable de las transacciones directas entre clientes y socios más allá del marco de la puesta en contacto.",
    ] },
    { titre: "4. Propiedad intelectual", blocs: [
      `Todos los elementos que componen la plataforma VIT AUTO —incluidos, entre otros: el nombre de marca, el logotipo, el diseño, las maquetas, los textos, los algoritmos, el código fuente y las bases de datos— son propiedad exclusiva de ${COMPANY_LEGAL} y están protegidos por el derecho marroquí de propiedad intelectual y los convenios internacionales.`,
      `Queda estrictamente prohibida toda reproducción, representación, modificación, publicación, adaptación o explotación, total o parcial, por cualquier medio, sin la autorización previa y por escrito de ${COMPANY_LEGAL}.`,
    ] },
    { titre: "5. Cookies", blocs: [
      "La plataforma solo utiliza cookies **estrictamente necesarias** para su funcionamiento (gestión de la sesión, preferencias de idioma y de moneda). No se instala ninguna cookie publicitaria ni de seguimiento de terceros sin su consentimiento explícito. La medición de audiencia (Vercel Web Analytics) funciona sin cookies ni almacenamiento en su dispositivo.",
    ] },
    { titre: "6. Limitación de responsabilidad", blocs: [
      "VIT AUTO se esfuerza por garantizar la disponibilidad y la exactitud de la información publicada en la plataforma. No obstante, VIT AUTO no será responsable:",
      { liste: [
        "De las interrupciones temporales del servicio por mantenimiento o por causa de fuerza mayor",
        "De las inexactitudes de los anuncios publicados por socios terceros",
        "De los daños derivados del uso de los vehículos o de los litigios entre cliente y socio",
        "Del acceso a sitios externos enlazados desde la plataforma",
      ] },
    ] },
    { titre: "7. Derecho aplicable y jurisdicción", blocs: [
      "El presente aviso legal se rige por el **derecho marroquí**. En caso de litigio relativo al uso de la plataforma, se dará prioridad a una solución amistosa. En su defecto, los tribunales competentes de **Casablanca (Marruecos)** tendrán jurisdicción exclusiva.",
    ] },
    { titre: "8. Contacto", blocs: [
      "Para cualquier pregunta sobre el presente aviso legal: [contact@vit-auto.com](mailto:contact@vit-auto.com) · [+212 6 07 74 26 72](tel:+212607742672)",
    ] },
  ],
  liens: [
    { to: "/cgu", icone: "📄", label: "Condiciones de uso" },
    { to: "/privacy", icone: "🔒", label: "Política de privacidad" },
    { to: "/conditions-partenaires", icone: "🤝", label: "Condiciones para socios" },
  ],
});
