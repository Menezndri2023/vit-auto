// Conditions générales de vente — traduction anglaise (la version française fait foi).
export default () => ({
  meta: { title: "Terms of sale", description: "Terms applicable to bookings, purchases and import/export transactions on VIT AUTO." },
  icone: "🧾",
  badge: "Terms of sale",
  titre: "General Terms of Sale",
  sousTitre: "July 2026, updated on 30 December 2026 · VIT AUTO",
  sections: [
    { n: "1", titre: "Purpose and scope", blocs: [
      "These General Terms of Sale (the \"Terms of Sale\") apply to every **purchase** transaction concluded on the VIT AUTO platform: cash vehicle sale, purchase on credit or by leasing, and import/export transaction. They supplement, without replacing, the [General Terms of Use](/cgu) that govern access to and general use of the platform.",
      "VIT AUTO is an **intermediation** platform: the sales contract is concluded between the customer and the selling/exporting partner. VIT AUTO is never itself the seller of the vehicle.",
    ] },
    { n: "2", titre: "Formation of the order", blocs: [
      "An order is deemed formed when:",
      { liste: [
        "For the purchase of a vehicle: the sale is concluded **directly between the buyer and the seller**, on the terms set by the seller, after the test-drive or call-back request made on VIT AUTO; VIT AUTO does not collect the sale price",
        "For a booking (rental, driver, activity) or a spare part: the partner confirms the request and a confirmation is sent to the customer",
        "For an import/export transaction: the supplier has confirmed the booking, then sent a **final offer** detailing all costs, explicitly accepted by the customer before any payment",
      ] },
    ] },
    { n: "3", titre: "Prices, currency and costs", blocs: [
      "Prices are shown in the currency chosen or automatically detected for the buyer, for information only — the contractual reference currency remains the one set by the seller/partner when the listing was published. For an import/export transaction, the final amount includes, where applicable:",
      { liste: [
        "The price of the vehicle",
        "Inland transport (garage → port of origin) and sea freight",
        "Transport insurance, port fees, customs duties and taxes of the destination country",
        "Final delivery to the destination city",
        "Applicable VIT AUTO service fees",
      ] },
      "An estimate of these costs may be displayed before booking for information only — only the **final offer** sent by the supplier and accepted by the customer constitutes the definitive contractual commitment.",
    ] },
    { n: "4", titre: "Payment methods", blocs: [
      "The customer pays **the partner directly** (rental company, seller, driver, activity provider, parts seller or exporter): VIT AUTO does not receive, hold or pass on the price of a transaction concluded between a customer and a partner. The applicable payment terms (cash on the spot, on delivery, or any other method agreed with the partner) are specified before each transaction is confirmed.",
      "Online payment (bank card, Orange Money, Wave) is **not yet open**: VIT AUTO is preparing a secure payment solution with an authorised provider. These terms will be updated before it opens.",
      "For import/export transactions, the buyer pays the exporter **directly**, under the contract between them. VIT AUTO does not receive, hold, block or guarantee these funds: the platform only records the payments declared by the parties and the transaction documents.",
    ] },
    { n: "5", titre: "Delivery and lead times", blocs: [
      "The lead times shown (local delivery or international shipping) are **estimates**, not guaranteed results, and depend on factors beyond VIT AUTO's control (carriers, customs, local conditions). In the event of a significant delay, the customer can contact support or, for an import/export transaction, open a dispute directly from the transaction tracking page.",
    ] },
    { n: "5 bis", titre: "Spare parts: delivery, deposit, returns and warranty", blocs: [
      "A spare part ordered on VIT AUTO is **always delivered** to the address given by the customer; the delivery fees (free, flat rate or per-kilometre scale) and, for a part imported to order, the **import costs** and the **announced lead time** appear on the listing and on the summary before validation. Payment is made in cash to the delivery person on receipt; an imported part may require a **deposit** (percentage stated on the listing), paid to the seller on confirmation and non-refundable once the part has been ordered from the supplier, except in the case of non-conformity.",
      "On delivery, the customer has **48 hours** to confirm receipt or report a problem from their account (non-conforming or damaged part, wrong reference). A report opens a dispute decided by VIT AUTO after reviewing both parties' evidence; the seller remains responsible for the part's conformity with its description (reference, compatibility, new / reconditioned / used condition) and for the legal or manufacturer warranty it announces. A part that has been fitted, modified or whose original packaging has been destroyed is not taken back, except in the case of non-conformity.",
    ] },
    { n: "6", titre: "Right of withdrawal", blocs: [
      "Where the law applicable to the buyer grants a right of withdrawal for the purchase concerned, this right is exercised with the selling partner, under the conditions and within the time limits provided for by that law. Its existence and scope vary according to the country, the seller's status (private individual or professional) and the type of transaction: some legislations exclude or limit it, in particular for goods made or customised to order, or once the transport service has begun.",
    ] },
    { n: "7", titre: "Cancellation", blocs: [
      "A booking can be cancelled by the customer as long as it has not been confirmed by the partner, or according to the specific conditions displayed at the booking stage (where applicable, a non-refundable deposit or down payment). For an import/export transaction, cancellation is possible at certain stages of the process (see the details shown on the transaction tracking page); once payment has been confirmed by the exporter, cancellation goes through the dispute procedure (article 9).",
    ] },
    { n: "8", titre: "Condition of the vehicle and warranties", blocs: [
      "Unless explicitly stated otherwise in the listing, used vehicles are sold **as is**, on the basis of the information, photos and any independent inspection report provided by the seller/partner. The customer is invited to check this information before any commitment, and to request an independent inspection when this service is available (import/export transactions).",
      "The legal warranty against hidden defects and, where applicable, the warranty of conformity applicable to sales by a professional to a consumer apply according to the applicable law and cannot be excluded by a simple \"sold as is\" statement.",
    ] },
    { n: "9", titre: "Refunds and dispute resolution", blocs: [
      "As VIT AUTO does not hold the funds, any refund is owed and made **by the partner** who received the payment; it is never automatic. In the event of disagreement, the customer or the partner can report a problem from their account (and, for an import/export transaction, open a dispute from the transaction tracking page): the VIT AUTO team gathers both parties' evidence and proposes an amicable solution. A partner who fails to meet their commitments is exposed to the measures provided for in the partner terms (suspension of their listings, removal from the platform).",
    ] },
    { n: "10", titre: "Liability", blocs: [
      "VIT AUTO acts as a technical intermediary that puts parties in contact. It cannot be held liable for the non-performance or improper performance of the sales contract by the seller/partner, nor for the consequences of inaccurate information provided by the latter.",
    ] },
    { n: "11", titre: "Applicable law and disputes", blocs: [
      "Unless mandatory provisions to the contrary apply in the buyer's country, these Terms of Sale are governed by Moroccan law. In the event of a persistent disagreement after an attempt at amicable resolution through VIT AUTO support, the matter will be brought before the competent courts of Casablanca — subject to the public-policy consumer protection rules applicable in the buyer's country of residence.",
    ] },
  ],
  liens: [
    { to: "/cgu", icone: "📄", label: "General terms of use" },
    { to: "/privacy", icone: "🔒", label: "Privacy policy" },
    { to: "/cookies", icone: "🍪", label: "Cookie policy" },
    { href: "mailto:contact@vit-auto.com", icone: "✉️", label: "Contact us" },
  ],
});
