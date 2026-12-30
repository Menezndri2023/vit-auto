// Programme Partenaire Fondateur, documents juridiques — traduction anglaise (la version française fait foi).
export default ({ COMPANY, COMPANY_ADDRESS }) => ({
  meta: { title: "Founding Partner — legal documents", description: "Letter of intent, Founding Partner Agreement and verification policy of the VIT AUTO Founding Partner programme." },
  icone: "🌟",
  badge: "Founding Partner programme — legal framework",
  titre: "Legal documents",
  sousTitre: "The Founding Partner programme rests on a precise legal framework. Here are the three documents that govern the relationship between VIT AUTO and its Founding Partners: read them before committing.",
  onglets: [
    { id: "loi", label: "Letter of intent",
      intro: "Preview of the standard letter of intent. When you apply, VIT AUTO generates a version personalised to your company and your file number, which you accept online as part of your Founding Partner application.",
      preambule: `Between **${COMPANY.legalName} ${COMPANY.legalForm}**, operator of the VIT AUTO platform, with a share capital of ${COMPANY.capital}, RC ${COMPANY.rc} (Casablanca), ICE ${COMPANY.ice}, ${COMPANY_ADDRESS}, represented by ${COMPANY.manager}, founder and manager (the "Platform") — and the applicant company (the "Founding Partner").`,
      sections: [
        { n: "1", titre: "Purpose", blocs: [
          "This letter of intent expresses the parties' common intention to establish a lasting business relationship, focused on:",
          { liste: [
            "The rental and sale of vehicles, in Morocco and for export",
            "The promotion of the Founding Partner's fleet on the VIT AUTO platform",
            "Connection with qualified customers, dealers, rental companies and fleet managers, in Morocco and internationally",
            "Future cooperation in automotive services, logistics and e-commerce",
          ] },
        ] },
        { n: "2", titre: "Founding Partner status", blocs: [
          "After validation by the VIT AUTO verification team, the applicant company may receive \"Verified Founding Partner\" status and benefit from:",
          { liste: [
            "Priority visibility on the platform",
            "The Founding Partner badge on all its listings",
            "Early access to the platform's features and services",
            "Preferential commercial terms during the launch phase (see the Founding Partner Agreement)",
            "A direct line to the VIT AUTO partner team",
          ] },
        ] },
        { n: "3", titre: "Non-binding nature", blocs: [
          "This letter of intent is not binding and creates no exclusivity between the parties. Each remains free to continue discussions, study opportunities and decide whether or not to conclude the Founding Partner Agreement.",
        ] },
        { n: "4", titre: "Good-faith cooperation", blocs: [
          "The parties undertake to cooperate in good faith, to share accurate business information and to build a trusted automotive network together.",
        ] },
        { n: "5", titre: "Acceptance", blocs: [
          "By submitting a Founding Partner application on VIT AUTO, the applicant acknowledges having read and accepted this letter of intent.",
        ] },
      ] },
    { id: "agreement", label: "Founding Partner Agreement",
      intro: "Preview of the standard Founding Partner Agreement. The final, binding version is generated after your application is validated and is signed online from your partner space.",
      sections: [
        { n: "1", titre: "Purpose", blocs: [
          "This Agreement sets out the conditions under which a validated company joins VIT AUTO as a Founding Partner and benefits from preferential terms in recognition of its early commitment.",
        ] },
        { n: "2", titre: "Founding Partner status", blocs: [
          "The Partner is recognised as a VIT AUTO Founding Partner, having completed the onboarding required of every VIT AUTO partner. This status is non-transferable and permanently recorded in its profile under a unique reference. The exclusive \"Founding Partner\" badge is displayed on all its listings for the entire duration of the partnership.",
        ] },
        { n: "3", titre: "Commercial terms", blocs: [
          "Commission rates applicable to the Partner:",
          { lignes: [
            ["Vehicle rental", "10%"],
            ["Vehicle sale — imported or exported vehicles included (never 2% + 3%)", "2%"],
            ["Spare parts — local or for export (price of the parts alone, excluding delivery and import costs)", "5%"],
            ["Import-export — eligible general transactions only, never combined with the rates above", "3%"],
            ["Professional driver", "10%"],
            ["Activities and leisure", "10%"],
            ["Logistics and transport (free connection at launch)", "0%"],
            ["Advanced pro tools (subscription)", "FREE for 12 months"],
          ] },
          "These rates are those of Founding Partners and Pro Space subscribers: they are reduced compared with those of the Free Space (see the [Partner terms](/conditions-partenaires), article 5). Each transaction carries a single rate — the one in force when it is created — and rates are never cumulative. After 12 months, the partner chooses freely between a Pro Space subscription, which keeps these rates, and the Free Space; publishing remains free.",
        ] },
        { n: "4", titre: "Independence of the parties", blocs: [
          "The Founding Partner remains an independent company, solely responsible for vehicle prices, negotiations, collecting payment, export documents, shipping, after-sales service and compliance with local and international regulations. VIT AUTO acts as a digital platform and becomes neither the owner nor the seller of the vehicles.",
        ] },
        { n: "5", titre: "Partner obligations", blocs: [
          { liste: [
            "Keep its listings on the platform accurate and up to date",
            "Confirm or decline each booking within 2 hours (without a reply, the request expires) and respond to other customer requests within 48 hours maximum",
            "Comply with VIT AUTO's quality and compliance requirements",
            "Keep its verification documents up to date and valid",
            "Comply with the laws applicable in its countries of activity",
            "Refrain from any fraudulent or misleading practice",
          ] },
        ] },
        { n: "6", titre: "Fleet integration", blocs: [
          "To simplify fleet management, VIT AUTO offers file import (CSV, Excel, Google Sheets) and can support other compatible synchronisation methods. The Founding Partner remains responsible for the accuracy and legality of the fleet data sent to VIT AUTO.",
        ] },
        { n: "7", titre: "Intellectual property and confidentiality", blocs: [
          "The Partner grants VIT AUTO a non-exclusive licence to use the logos, photos and media provided for display on the platform; each party retains its rights to its own content. The parties keep the commercial terms of this Agreement confidential.",
        ] },
        { n: "8", titre: "Verification and compliance", blocs: [
          "VIT AUTO reserves the right to verify the company's documents, licences, export authorisations and any other relevant information before granting or maintaining Founding Partner status — see the verification policy.",
        ] },
        { n: "9", titre: "Term, termination and disputes", blocs: [
          "This Agreement is concluded for 24 months from its signature. Either party may terminate it with 30 days' written notice after the initial 12-month period; VIT AUTO may terminate it with immediate effect in the event of fraud or serious breach. Disputes are first settled by good-faith negotiation, then by mediation or arbitration under Moroccan Law No. 95-17, failing which the Commercial Court of Casablanca has sole jurisdiction. This Agreement is governed by Moroccan law.",
        ] },
      ] },
    { id: "policy", label: "Verification policy",
      intro: "VIT AUTO is committed to building a trusted automotive network. This policy protects customers and professional partners alike.",
      sections: [
        { n: "1", titre: "Why verify", blocs: [
          "Verification allows VIT AUTO to guarantee a reliable environment for customers, dealers, rental companies and automotive professionals. Every company applying to the Founding Partner programme is reviewed before receiving \"Verified Founding Partner\" status.",
        ] },
        { n: "2", titre: "Documents that may be requested", blocs: [
          { liste: [
            "Trade register entry (RC) or equivalent",
            "Company address and contact details",
            "Export licence or automotive business authorisation (where applicable)",
            "Company website or professional profile",
            "Identity document of the authorised representative",
            "Any additional document requested by the verification team",
          ] },
        ] },
        { n: "3", titre: "Review of the file", blocs: [
          "\"Verified Founding Partner\" status is granted after a favourable review by the VIT AUTO verification team. VIT AUTO may request additional information or clarification at any time and reserves the right to refuse an application that does not meet its requirements.",
        ] },
        { n: "4", titre: "Ongoing compliance", blocs: [
          "Verified status is not permanent: VIT AUTO may periodically request up-to-date documents (renewed licences, for example) and suspend a Partner's verified status if the information provided proves inaccurate, expired or misleading.",
        ] },
      ] },
  ],
  cta: { to: "/partner-onboarding", label: "Join the Founding Partner programme →" },
});
