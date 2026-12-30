// Politiques de confiance et conformité — traduction anglaise (la version française fait foi).
export default () => ({
  meta: { title: "Trust and compliance", description: "Listing moderation, identity verification, dispute handling and compliance at VIT AUTO." },
  icone: "🛡",
  badge: "Trust & compliance",
  titre: "Trust and compliance policies",
  sousTitre: "July 2026, updated on 30 December 2026 · VIT AUTO",
  sommaire: true,
  sections: [
    { id: "fraude", sommaire: "🕵️ Fraud prevention", titre: "🕵️ Fraud prevention", blocs: [
      "VIT AUTO applies several concrete anti-fraud measures:",
      { liste: [
        "Mandatory identity verification for all partners (identity document and selfie), reviewed by the VIT AUTO team",
        "Detection of a document already used on another account (fingerprint of the document and of the extracted number)",
        "Temporary account lock after several failed login attempts",
        "No card payment on VIT AUTO today: the customer pays the partner directly. When online payment opens, it will be handled by a certified provider — VIT AUTO never stores a card number",
        "Import/export: direct payment between buyer and exporter — VIT AUTO does not hold the funds and only records declared payments",
        "Audit log of sensitive administrative actions",
      ] },
      "There is currently no automated fraud-scoring engine (machine learning) and no real-time check against external databases of known fraud — detection relies on the rules above and on human vigilance (moderation, support).",
    ] },
    { id: "kyc", sommaire: "🛡️ KYC policy", titre: "🛡️ KYC (Know Your Customer) policy", blocs: [
      "Every partner (private individual, professional or company) provides, before publishing:",
      { liste: [
        "A valid identity document (national ID card, passport, or equivalent depending on the country)",
        "A selfie, reviewed by the VIT AUTO team together with the identity document — no automatic face analysis is carried out",
      ] },
      "Each partner also provides the documents required for their activity (for example a driver's licence and CV, or the identity document of a company's legal representative). The trade register entry is optional: once checked, it gives the \"Verified company\" badge. The VIT AUTO team can suspend an account at any time after review.",
      "Identity documents (photos and number) have been encrypted at rest since 2026-07-16.",
    ] },
    { id: "aml-sanctions", sommaire: "💰 AML & international sanctions", titre: "💰 AML (anti-money laundering) & international sanctions", blocs: [
      "**Not applicable in their full form at present** — VIT AUTO is a platform that puts parties in contact, not a payment institution or a regulated financial service. These policies will become relevant if VIT AUTO ever offers its own financial services directly (financing, e-wallet, etc.).",
      "There is currently **no automatic screening** against international sanctions lists (OFAC, UN, EU) and no suspicious-activity reporting of the financial intelligence unit type. Before any expansion into markets or financial services subject to these obligations, a compliance audit by a specialised firm is necessary — this is not something an internal policy alone can cover.",
    ] },
    { id: "moderation", sommaire: "📝 Content moderation", titre: "📝 Content moderation", blocs: [
      "Every listing is checked when it is submitted, then remains under the watch of the moderation team:",
      { liste: [
        "Automatic completeness/quality score on submission",
        "Complete listing from a partner whose file is verified: published directly; the team is notified and can remove it at any time",
        "Incomplete listing: reviewed by an administrator before it appears publicly",
        "Mandatory reason in the event of rejection, communicated to the partner",
        "Customer reviews can be moderated afterwards (reversible hiding)",
      ] },
      "No automatic moderation of visual content (detection of inappropriate images) is in place at present — human review is the only protection against this type of content.",
    ] },
    { id: "propriete", sommaire: "©️ Intellectual property", titre: "©️ Intellectual property", blocs: [
      "All elements of the platform (brand, logo, interface, source code, algorithms, texts) are the exclusive property of VIT AUTO or its licensors, protected by applicable law. Any unauthorised reproduction, extraction or reuse is prohibited.",
      "A partner or customer publishing content (photos, descriptions) guarantees that they hold the necessary rights to that content and grants VIT AUTO a licence to use it limited to operating the platform (display, promotion of listings).",
      "In the event of an alleged infringement of an intellectual property right, contact [contact@vit-auto.com](mailto:contact@vit-auto.com) with supporting evidence — the request will be handled manually by our team.",
    ] },
    { id: "signalement", sommaire: "🚩 Reporting", titre: "🚩 Reporting", blocs: [
      "A **\"Report this content\"** button appears on listings (vehicles, spare parts, activities, import-export), on partner and driver profiles, on reviews and in the messaging service. Once signed in, you choose a reason (fraud, inappropriate content, fake listing, illegal content, harassment, other) and can add details. Each report is reviewed by the moderation team, which may close it without action or take measures (removal of the content, suspension of the account).",
      "You can also contact support through the site's chat bubble or [contact@vit-auto.com](mailto:contact@vit-auto.com), giving the link or reference of the listing or order concerned.",
    ] },
    { id: "litiges", sommaire: "⚖️ Dispute handling", titre: "⚖️ Dispute handling", blocs: [
      "For a standard booking, a dispute is examined by an administrator after statements from both parties. For an import/export transaction, a dispute can be opened directly from the transaction tracking page, at any time after booking.",
      "The decision (full/partial refund, payment to the partner, or an intermediate solution) is taken by an administrator after review. No refund is carried out automatically by the platform — see article 9 of the [Terms of sale](/cgv).",
    ] },
    { id: "mineurs", sommaire: "🔞 Protection of minors", titre: "🔞 Protection of minors", blocs: [
      "Use of VIT AUTO is reserved for people aged at least 18 ([Terms of use](/cgu), article 3). On registration, everyone declares that they are 18 or over by ticking a mandatory box. **This is a declaration, not a verification**: the real age is only known at identity verification (date read from the document), which is used in particular to check the minimum age required by a rental company. An account opened by a minor may be suspended as soon as it is reported to us.",
    ] },
    { id: "accessibilite", sommaire: "♿ Accessibility", titre: "♿ Accessibility", blocs: [
      "VIT AUTO has not undergone a formal accessibility audit (WCAG or equivalent) to date. No conformity with a specific accessibility level is therefore claimed. Improving accessibility (contrast, keyboard navigation, screen readers) is an identified area for improvement, not a state already achieved.",
    ] },
    { id: "illicite", sommaire: "⛔ Illegal content", titre: "⛔ Combating illegal content", blocs: [
      "Any listing, message or review of an illegal nature (counterfeiting, stolen or not legally registered vehicle, discriminatory content, incitement to hatred, etc.) is prohibited and leads to the removal of the listing/account concerned once established by the moderation team.",
      "Manifestly illegal content that is reported will be removed as quickly as possible after human verification — there is no instant automatic removal system at present (see [Reporting](#signalement)).",
    ] },
  ],
  liens: [
    { to: "/cgu", icone: "📄", label: "Terms of use" },
    { to: "/cgv", icone: "🧾", label: "Terms of sale" },
    { to: "/privacy", icone: "🔒", label: "Privacy" },
    { to: "/cookies", icone: "🍪", label: "Cookies" },
    { href: "mailto:contact@vit-auto.com", icone: "✉️", label: "Contact us" },
  ],
});
