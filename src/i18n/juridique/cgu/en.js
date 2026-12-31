// Conditions générales d'utilisation — traduction anglaise (la version française fait foi).
export default ({ COMPANY, COMPANY_ADDRESS, COMPANY_LEGAL }) => ({
  meta: { title: "Terms of use", description: "The rules for using the VIT AUTO platform." },
  icone: "📄",
  badge: "Terms of use",
  titre: "General Terms of Use",
  sousTitre: "In force since 1 January 2026 · updated on 31 December 2026 · VIT AUTO · Casablanca, Morocco",
  sections: [
    { n: "1", titre: "Purpose and acceptance", blocs: [
      `These General Terms of Use (the "Terms") govern the use of the **VIT AUTO** platform, available at *vit-auto.com* and through its mobile applications. The platform is published by **${COMPANY_LEGAL}**, with a share capital of ${COMPANY.capital}, RC ${COMPANY.rc} Casablanca, ICE ${COMPANY.ice}, whose registered office is at ${COMPANY_ADDRESS} (hereinafter "VIT AUTO"). By creating an account or using the services, you accept these Terms in full.`,
    ] },
    { n: "2", titre: "Description of the services", blocs: [
      "VIT AUTO is a platform that connects:",
      { liste: [
        "**Customers** — people who wish to rent, buy or test-drive a vehicle",
        "**Partners** — agencies, dealers or private individuals offering vehicles",
        "**Drivers** — professionals offering a chauffeur service",
        "**Activity and leisure providers** — bookable outings and courses (diving, quad biking, jet skiing…)",
        "**Spare parts sellers** — parts in stock or imported to order, delivered to the customer",
      ] },
      "VIT AUTO acts as an intermediary and does not own the vehicles, parts or services offered. An account is required to use a service (to book, order, or request a test drive or an import).",
    ] },
    { n: "3", titre: "Registration and account", blocs: [
      "**The platform is reserved for people aged at least 18** and legally able to enter into contracts. By creating an account, you declare that you meet this condition. VIT AUTO may suspend an account when it appears that this is not the case.",
      "Full access requires creating an account with: name, valid email address, verified phone number. Partners must provide an identity document and an **exact address** (required for the GPS delivery calculation). You alone are responsible for keeping your password confidential.",
    ] },
    { n: "4", titre: "Orders and bookings", blocs: [
      "Every confirmed booking constitutes a contract between the customer and the partner. VIT AUTO gives the customer a booking receipt, which does not replace this contract: the partner may draw up their own written contract, in particular with the VIT AUTO Documents tool. VIT AUTO is not a party to this contract. The customer undertakes to:",
      { liste: [
        "Return the vehicle on the agreed date and in the agreed condition",
        "Pay the deposit directly to the partner when the vehicle is handed over — it is not included in the booking amount and is returned to you on return, less any damage found",
        "Approve or dispute the amount recorded by the partner at the end of the service: without a reply within 72 hours, it is deemed approved. After the end date, VIT AUTO may ask you whether the service took place.",
        "Show the partner, at pick-up, the handover code displayed in your booking. Before a booking is confirmed, contact details exchanged in the messaging service are hidden.",
        "Report any incident within 24 hours",
        "Comply with the age and driving licence conditions of the listing",
        "Provide a precise delivery address (GPS or text) if home delivery is requested",
      ] },
    ] },
    { n: "5", titre: "Geolocated delivery system 🚚", blocs: [
      "VIT AUTO offers **home delivery calculated automatically** by a GPS algorithm (Haversine). The fees are: **a base fee + a per-kilometre rate** for the actual distance between the partner and the customer, set for each country in its currency and displayed before validation.",
      { liste: [
        "The customer shares their GPS position (with consent) when booking",
        "The partner must enter their exact address when publishing",
        "The distance and the fees are calculated and displayed before payment is confirmed",
        "Delivery is carried out by the partner, who is solely responsible for it running smoothly",
      ] },
    ] },
    { n: "6", titre: "Commissions and fees", blocs: [
      { liste: [
        "**Rental:** 10% of the rental price and of the options supplied by VIT AUTO (excluding delivery and options supplied by the partner)",
        "**Vehicle sales:** 2% of the sale price, imported or exported vehicles included",
        "**Spare parts:** 5% of the price of the parts, for local sales and exports alike, excluding delivery and import costs",
        "**Import-export (eligible general transactions):** 3%; never added to the rates for vehicle sales, parts or logistics",
        "**Logistics and transport:** 0% at launch (free connection)",
        "**Driver:** 10% of the fare",
        "**Activities and leisure:** 10% of the booking amount",
        "**Service fees:** none at present (suspended)",
        "**GPS delivery:** base fee + per-kilometre rate, set per country in its currency, calculated dynamically, paid by the customer",
        "**Insurance / Credit / Leasing:** commissions negotiated with the partners concerned",
      ] },
    ] },
    { n: "7", titre: "Partners' obligations", blocs: [
      "Partners undertake to:",
      { liste: [
        "Provide accurate information about the vehicles (real photos, condition, mileage)",
        "Enter the **exact address** for the precise calculation of GPS delivery fees",
        "Confirm or decline each booking within 2 hours; without a reply within that time, the request expires and the customer is informed",
        "Ensure the vehicle is available on the confirmed dates",
        "Keep their documents, insurance and roadworthiness test up to date",
        "Deliver to the GPS address given by the customer",
      ] },
    ] },
    { n: "8", titre: "Liability", blocs: [
      "VIT AUTO is an intermediation platform. Its liability is limited to putting parties in contact and calculating fees. VIT AUTO cannot be held liable for damage resulting from the use of the vehicles, accidents, delivery delays or any dispute between customer and partner.",
    ] },
    { n: "9", titre: "Intellectual property", blocs: [
      "All elements of the platform (logo, design, code, texts, algorithms) are the exclusive property of VIT AUTO and are protected by Moroccan and international law. Any reproduction is prohibited without prior written authorisation.",
    ] },
    { n: "10", titre: "Applicable law and disputes", blocs: [
      "These Terms are governed by **Moroccan law**. In the event of a dispute, an amicable solution will be sought first. Failing that, the matter will be brought before the competent courts of Casablanca.",
      "Contact: [contact@vit-auto.com](mailto:contact@vit-auto.com) · [+212 6 07 74 26 72](tel:+212607742672)",
    ] },
  ],
  liens: [
    { to: "/privacy", icone: "🔒", label: "Privacy policy" },
    { to: "/faq", icone: "❓", label: "FAQ" },
    { href: "mailto:contact@vit-auto.com", icone: "✉️", label: "Contact us" },
  ],
});
