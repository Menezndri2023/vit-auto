// Mentions légales — traduction anglaise (la version française fait foi).
export default ({ COMPANY, COMPANY_ADDRESS, COMPANY_LEGAL }) => ({
  meta: { title: "Legal notice", description: "Publisher, hosting and legal information for the VIT AUTO platform." },
  icone: "⚖️",
  badge: "Legal information",
  titre: "Legal notice",
  sousTitre: `In accordance with the legal provisions in force · ${COMPANY_LEGAL} · vit-auto.com`,
  sections: [
    { titre: "1. Platform publisher", blocs: [
      `The **${COMPANY.name}** platform is published and operated by the company **${COMPANY_LEGAL}**.`,
      { lignes: [
        ["Company name", COMPANY.legalName],
        ["Legal form", `${COMPANY.legalFormLong} — single-member limited liability company (${COMPANY.legalForm})`],
        ["Share capital", COMPANY.capital],
        ["Registered office", COMPANY_ADDRESS],
        ["Trade register", `RC No. ${COMPANY.rc} — Commercial Court of Casablanca`],
        ["ICE", COMPANY.ice],
        ["Tax identifier (IF)", COMPANY.taxId],
        ["Business tax", COMPANY.tp],
        ["Trademark operated", COMPANY.name],
        ["Manager", COMPANY.manager],
        ["Publication director", COMPANY.manager],
        ["Contact email", COMPANY.email],
        ["Phone", COMPANY.phoneMADisplay],
      ] },
    ] },
    { titre: "2. Hosting", blocs: [
      { lignes: [
        ["Frontend", "Vercel Inc. — 340 Pine Street, Suite 701, San Francisco, CA 94104, USA"],
        ["Backend / API", "Render Services, Inc. — San Francisco, CA, USA"],
        ["Database", "MongoDB Atlas — MongoDB Inc., New York, USA"],
      ] },
      "The servers are hosted in ISO 27001-certified data centres with TLS 1.3 encryption.",
    ] },
    { titre: "3. Platform activity", blocs: [
      "VIT AUTO is a digital platform that connects customers who wish to rent, buy or test-drive a vehicle with partners (agencies, dealers, private individuals) offering vehicles or driver services.",
      "VIT AUTO acts as an **intermediary** and does not own the vehicles offered on the platform. VIT AUTO cannot be held liable for direct transactions between customers and partners beyond the scope of putting them in contact.",
    ] },
    { titre: "4. Intellectual property", blocs: [
      `All the elements making up the VIT AUTO platform — including, without limitation: the brand name, logo, design, mock-ups, texts, algorithms, source code and databases — are the exclusive property of ${COMPANY_LEGAL} and are protected by Moroccan intellectual property law and international conventions.`,
      `Any reproduction, representation, modification, publication, adaptation or exploitation, in whole or in part, by any means whatsoever, is strictly prohibited without the prior written authorisation of ${COMPANY_LEGAL}.`,
    ] },
    { titre: "5. Cookies", blocs: [
      "The platform only uses cookies that are **strictly necessary** for it to work (session management, language and currency preferences). No advertising or third-party tracking cookie is installed without your explicit consent. Audience measurement (Vercel Web Analytics) works without cookies or storage on your device.",
    ] },
    { titre: "6. Limitation of liability", blocs: [
      "VIT AUTO strives to ensure the availability and accuracy of the information published on the platform. However, VIT AUTO cannot be held liable for:",
      { liste: [
        "Temporary service interruptions for maintenance or in cases of force majeure",
        "Inaccuracies in listings published by third-party partners",
        "Damage resulting from the use of vehicles or from disputes between customer and partner",
        "Access to external sites linked from the platform",
      ] },
    ] },
    { titre: "7. Applicable law and jurisdiction", blocs: [
      "This legal notice is governed by **Moroccan law**. In the event of a dispute relating to the use of the platform, an amicable resolution will be sought first. Failing that, the competent courts of **Casablanca, Morocco** will have exclusive jurisdiction.",
    ] },
    { titre: "8. Contact", blocs: [
      "For any question about this legal notice: [contact@vit-auto.com](mailto:contact@vit-auto.com) · [+212 6 07 74 26 72](tel:+212607742672)",
    ] },
  ],
  liens: [
    { to: "/cgu", icone: "📄", label: "Terms of use" },
    { to: "/privacy", icone: "🔒", label: "Privacy policy" },
    { to: "/conditions-partenaires", icone: "🤝", label: "Partner terms" },
  ],
});
