// Politique cookies — traduction anglaise (la version française fait foi).
export default () => ({
  meta: { title: "Cookie policy", description: "The cookies used by VIT AUTO and how to control them." },
  icone: "🍪",
  badge: "Cookies & trackers",
  titre: "Cookie Policy",
  sousTitre: "Last updated: July 2026 · VIT AUTO · vit-auto.com",
  avertissement: "**Document written on 2026-07-16, to be validated by a lawyer before any official communication.** The content below accurately describes what the site actually does at that date — it must be kept up to date whenever a tracker is added.",
  sections: [
    { titre: "1. What VIT AUTO does not use", blocs: [
      "VIT AUTO **does not install any audience-measurement, advertising or third-party tracking cookie** (no Google Analytics, Meta Pixel, TikTok Pixel or equivalent), and **stores nothing on your device** to measure audience. No consent banner is therefore displayed: nothing non-essential is placed.",
    ] },
    { titre: "2. What VIT AUTO actually uses", blocs: [
      "The site uses your **browser's local storage** (localStorage), a technology close to cookies but handled differently (it is not automatically sent with every network request). What is stored there:",
      { liste: [
        "**Login session** — authentication token (JWT) and refresh token, so you stay logged in",
        "**Currency preference** — the currency chosen or detected for displaying prices",
        "**Catalogue country preference** — the country selected to filter listings",
      ] },
      "These items are **strictly necessary** for the site to work (staying logged in, showing the right prices) — they are used neither for advertising tracking nor for resale to third parties.",
    ] },
    { titre: "3. Cookieless audience measurement (since 06/12/2026)", blocs: [
      "To find out which pages are useful, VIT AUTO counts visits with **Vercel Web Analytics**. This tool **places no cookie and writes nothing on your device**: it receives the address of the page viewed, the country, the type of device and the source of the visit (campaign link), without identifying you, without any link to your account and without tracking you from one site to another. The addresses of private pages (booking, payment, password reset link) are never sent.",
    ] },
    { titre: "4. Third-party technical cookies (hosting)", blocs: [
      "Our hosting and payment providers may place their own technical cookies needed for their operation (e.g. Stripe anti-fraud during a card payment). These cookies are managed directly by those providers under their own policy — VIT AUTO has no access to them and does not use them.",
    ] },
    { titre: "5. Your choices", blocs: [
      { liste: [
        "You can delete the content of local storage at any time from your browser settings — this will log you out of the site",
        "Blocking local storage may prevent some features from working properly (login, currency preferences)",
      ] },
    ] },
    { titre: "6. Changes to this policy", blocs: [
      "If VIT AUTO adds in the future a tool that places a cookie or writes on your device (audience measurement, advertising tracker), this page will be updated and a consent banner will be added **before** any activation, in accordance with applicable regulations (Law 09-08, GDPR / ePrivacy directive for European users).",
    ] },
  ],
  liens: [
    { to: "/privacy", icone: "🔒", label: "Privacy policy" },
    { to: "/cgu", icone: "📄", label: "Terms of use" },
    { href: "mailto:contact@vit-auto.com", icone: "✉️", label: "Contact us" },
  ],
});
