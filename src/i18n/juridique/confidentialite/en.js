// Politique de confidentialité — traduction anglaise (la version française fait foi).
export default ({ COMPANY, COMPANY_ADDRESS, COMPANY_LEGAL }) => ({
  meta: { title: "Privacy policy", description: "How VIT AUTO collects, protects and keeps your personal data and identity documents." },
  icone: "🔒",
  badge: "Data & privacy",
  titre: "Privacy policy",
  sousTitre: "Last updated: October 2026 · VIT AUTO · vit-auto.com",
  sections: [
    { titre: "1. Data controller", blocs: [
      `**${COMPANY_LEGAL}**, publisher of the ${COMPANY.name} platform — ${COMPANY_ADDRESS} (RC ${COMPANY.rc} Casablanca · ICE ${COMPANY.ice}).`,
      "DPO contact: [contact@vit-auto.com](mailto:contact@vit-auto.com) · [+212 6 07 74 26 72](tel:+212607742672)",
    ] },
    { titre: "2. Data collected", blocs: [
      { liste: [
        "**Identity:** surname, first name, email, phone, identity document (national ID card/passport)",
        "**Photos taken with the camera:** photo of your identity document and verification selfie (KYC), photos of vehicles when publishing a listing",
        "**GPS location:** when booking with delivery, or to search for vehicles nearby — always with your explicit consent (permission requested by your browser or your phone)",
        "**Push notification token:** on the mobile app, a technical identifier (provided by Apple/Google) lets us send you notifications about the status of your bookings",
        "**Payment data:** method and transaction identifier (never the full card number)",
        "**Browsing:** session cookies, anonymised access logs",
        "**Published listings:** photos, descriptions, prices, exact address of the vehicle",
      ] },
    ] },
    { titre: "3. Purposes of processing", blocs: [
      { liste: [
        "Creating and managing your customer or partner account",
        "Processing bookings, orders and payments",
        "Automatic calculation of geolocated delivery fees (Haversine — actual partner ↔ customer distance)",
        "Sending the vehicle to the right place using the customer's GPS position, and showing available vehicles near you",
        "Identity verification and fraud prevention (identity document photo and selfie, reviewed by our team — no automatic facial recognition)",
        "Publishing vehicle listings (photos taken or imported from your gallery)",
        "Sending push notifications about the progress of your bookings, messages and documents to sign",
        "Transactional communication (confirmations, contracts, notifications)",
        "Continuous improvement of our services",
      ] },
    ] },
    { titre: "4. Legal basis", blocs: [
      { liste: [
        "**Performance of the contract** — data needed for the booking and delivery",
        "**Consent** — GPS geolocation and non-essential cookies",
        "**Legitimate interest** — security, fraud prevention, service improvement",
      ] },
    ] },
    { titre: "5. GPS location & delivery", blocs: [
      "When you choose **home delivery**, we collect your GPS position (through your browser on the website, or through the native geolocation system on the mobile app, always with your explicit agreement) to calculate automatically the distance between you and the partner, and to work out the delivery fees. These coordinates are passed to the partner **only to carry out the delivery**. If you allow it, we also use your position to suggest the available vehicles closest to you — without ever sharing it with a third party outside this scope.",
    ] },
    { titre: "6. Camera", blocs: [
      "The app may ask for access to your camera in two specific cases, always at your initiative: **identity verification** (photo of your identity document and selfie, see \"Identity verification and fraud prevention\") and **publishing a vehicle listing** (photos of the vehicle). You can always choose to import an existing photo from your gallery rather than take a new one. These images are stored securely and are never used for any purpose other than those stated.",
    ] },
    { titre: "7. Push notifications", blocs: [
      "On the mobile app, we may send you **push notifications** (new booking, message received, document to sign, status update) through Apple's and Google's notification services. You can turn these notifications off at any time in your phone's settings, without affecting your access to the app's other features.",
    ] },
    { titre: "8. Data retention", blocs: [
      "Your personal data is kept for as long as your account is active, then archived for 3 years after your last activity.",
    ] },
    { titre: "9. Data sharing", blocs: [
      "We never sell your data. It may be shared with:",
      { liste: [
        "**Partners** — only the information strictly necessary for the booking and delivery",
        "**Payment providers** — none today (online payment not open); when it opens, the chosen provider (card or mobile money), who will be named here",
        "**Hosting providers** — MongoDB Atlas (database, Paris — France), Upstash (cache, London — United Kingdom), ImageKit (photos and documents, Frankfurt — Germany), Render (server, United States), Vercel (website, United States and global network)",
        "**Messaging** — Resend (emails, United States), Twilio (SMS codes, United States), Meta (WhatsApp, United States / Ireland)",
        "**Technical diagnostics** — Sentry (error and performance reports, Germany, no advertising data)",
        "**Audience measurement** — Vercel Web Analytics (United States): visits counted by page, country, device type and source, without cookies, without storage on your device and with no link to your account",
        "**Push notifications** — Apple (APNs) and Google (Firebase Cloud Messaging, United States), only to deliver notifications to your device",
        "**Sign-in** — Google, if you choose \"Continue with Google\" (United States)",
        "**Competent authorities** — on judicial request only",
      ] },
      "**Transfers outside Morocco:** your data is therefore hosted and processed in France, Germany, the United Kingdom and the United States. You expressly consent to this when creating your account (dedicated checkbox), in accordance with Article 44 of Law 09-08; each provider is bound by its own data protection terms. You can withdraw this consent by deleting your account.",
    ] },
    { titre: "10. Your rights (GDPR & Moroccan Law 09-08)", blocs: [
      { liste: [
        "**Access** — obtain a copy of your personal data",
        "**Rectification** — correct inaccurate information",
        "**Erasure** — request the deletion of your account and the associated data",
        "**Objection** — object to certain processing",
        "**Portability** — receive your data in a readable format",
      ] },
      "To exercise your rights, contact us at [contact@vit-auto.com](mailto:contact@vit-auto.com). Access, rectification, objection and portability are handled **manually by our team**, within a reasonable time and at the latest within the applicable legal deadline. Account deletion, however, is done directly from the app (see below).",
    ] },
    { id: "suppression-compte", titre: "10a. Delete your account", blocs: [
      "From the VIT AUTO website or app (Android, iOS): sign in, open **Profile → Security**, then **Delete account**, and confirm with your password. Deletion is immediate and permanent; you are signed out of all your devices.",
      "**Data deleted:** identity, identity documents and KYC selfie, profile photo, phone, address, email, and your listings that are not referenced by any booking.",
      "**Data kept:** if your account appears in bookings, orders or invoices, these documents remain readable by the other party (contractual and accounting obligations), but your account is anonymised in them: no personal data remains attached. Your listings referenced by a booking are withdrawn from sale.",
      "Can no longer sign in? Write to [contact@vit-auto.com](mailto:contact@vit-auto.com) from your account's email address: we will delete it for you.",
    ] },
    { titre: "11. Cookies and similar technologies", blocs: [
      "VIT AUTO uses **no advertising cookies or trackers** (no Google Analytics, Meta Pixel or equivalent). We use **Sentry**, a technical diagnostics tool that reports the app's errors and performance problems to us — it collects no data for advertising purposes and does not profile you — and **Vercel Web Analytics**, an audience measurement that counts visits without cookies or storage on your device, without identifying you or tracking you from one site to another. The addresses of private pages (booking, payment, reset link) are never sent to it. Your preferences (language, currency) and your sign-in session are kept in your **browser's local storage** (localStorage), not in cookies in the strict sense — this technical distinction takes nothing away from your right of control: see our dedicated [Cookie policy](/cookies) for details.",
    ] },
    { titre: "12. Security", blocs: [
      "Your data is protected by **TLS 1.3** encryption, **BCrypt** password hashing, and access control by **JWT**. Our servers are hosted in ISO 27001-certified data centres.",
    ] },
  ],
  liens: [
    { to: "/cgu", icone: "📄", label: "General terms of use" },
    { to: "/faq", icone: "❓", label: "FAQ" },
    { href: "mailto:contact@vit-auto.com", icone: "✉️", label: "Contact the DPO" },
  ],
});
