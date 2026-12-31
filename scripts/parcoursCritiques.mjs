// ═══════════════════════════════════════════════════════════════════════════
// PARCOURS CRITIQUES — scénarios bout en bout dans un vrai navigateur
// ═══════════════════════════════════════════════════════════════════════════
// Complète le balayage de verifierLocalement.mjs (qui vérifie que chaque écran
// se RENDE) par des scénarios qui vérifient que les parcours ABOUTISSENT, sur
// le paquet construit (dist/), sous la CSP de production, contre l'API locale
// semée par server/scripts/apiLocale.mjs. Branché sur le hook pre-push après
// le balayage. Un scénario = une fonction ; en ajouter un = l'ajouter à la
// liste PARCOURS.
//
//   node scripts/parcoursCritiques.mjs http://localhost:4180
//   (VERIF_ADMIN_ID / VERIF_ADMIN_PWD : identifiants de l'admin semé,
//    API_LOCALE_URL : l'API locale, défaut http://localhost:5001)
import { chromium } from "playwright-core";
import { readdirSync, existsSync } from "fs";
import { homedir } from "os";
import { join } from "path";

function trouverChromium() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const racine = process.platform === "darwin" ? join(homedir(), "Library", "Caches", "ms-playwright") : join(homedir(), ".cache", "ms-playwright");
  if (!existsSync(racine)) return null;
  for (const d of readdirSync(racine).filter((d) => d.startsWith("chromium-")).sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]))) {
    for (const rel of [["chrome-mac-x64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing"], ["chrome-mac", "Chromium.app", "Contents", "MacOS", "Chromium"], ["chrome-linux", "chrome"]]) {
      const p = join(racine, d, ...rel); if (existsSync(p)) return p;
    }
  }
  return null;
}

const BASE = (process.argv[2] || "http://localhost:4180").replace(/\/$/, "");
const API  = (process.env.API_LOCALE_URL || "http://localhost:5001").replace(/\/$/, "");
const ADMIN_ID = process.env.VERIF_ADMIN_ID, ADMIN_PWD = process.env.VERIF_ADMIN_PWD;
const EXE = trouverChromium();
if (!EXE) { console.error("Chromium introuvable (npx playwright install chromium)"); process.exit(2); }
if (!ADMIN_ID || !ADMIN_PWD) { console.error("VERIF_ADMIN_ID / VERIF_ADMIN_PWD requis (identifiants de l'admin semé)"); process.exit(2); }

const anomalies = [];
const ok = (m) => console.log(`✓ ${m}`);
const ko = (m) => { anomalies.push(m); console.log(`✗ ${m}`); };
const dateISO = (jours) => { const d = new Date(Date.now() + jours * 86400000); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

// Clic robuste : attend la fin des animations d'entrée finies de la page
// (rise/slideIn — un clic pendant l'animation échoue « not stable ») avec un
// plafond de 3 s, puis clique. Deux refus de la garde le 2026-09-17 sur ce
// seul motif, sans défaut de code (rejoués verts en local).
async function clicStable(locator, options = {}) {
  await locator.waitFor({ timeout: options.timeout || 30000 });
  await locator.page().evaluate(() => Promise.race([
    Promise.all(document.getAnimations().filter((a) => { const t = a.effect?.getTiming?.(); return t && t.iterations !== Infinity; }).map((a) => a.finished.catch(() => {}))),
    new Promise((r) => setTimeout(r, 3000)),
  ]));
  await locator.scrollIntoViewIfNeeded().catch(() => {});
  await locator.click({ timeout: options.timeout || 30000 });
}

async function apiAdmin() {
  const r = await fetch(`${API}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://vit-auto.com" }, body: JSON.stringify({ identifier: ADMIN_ID, password: ADMIN_PWD }) });
  const d = await r.json().catch(() => ({}));
  if (!d.token) throw new Error(`connexion admin API impossible (${r.status})`);
  return async (path, { method = "GET", body } = {}) => {
    const res = await fetch(`${API}${path}`, { method, headers: { "Content-Type": "application/json", Origin: "https://vit-auto.com", Authorization: `Bearer ${d.token}` }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
}

// Une erreur levée DANS un cadre Google (bouton « Continuer avec Google »,
// accounts.google.com/gsi/…) n'est pas la nôtre et arrive par intermittence
// (« gis is not defined », 2026-09-16) : elle ne doit pas bloquer un push.
const erreurTierce = (e) => /accounts\.google\.com|gsi\/|apis\.google\.com/.test(String(e?.stack || "")) || /^gis is not defined/.test(String(e?.message || e || ""));
function surveiller(page, nom, journal) {
  page.on("pageerror", (e) => { if (!erreurTierce(e)) journal.push(`[${nom}] pageerror: ${e.message.slice(0, 160)}`); });
  page.on("response", (r) => { if (r.status() >= 400 && r.url().startsWith(BASE) && !/auth\/me|auth\/refresh|\/api\/geo\/|business-config\/pricing/.test(r.url())) journal.push(`[${nom}] HTTP ${r.status()} ${r.url()}`); });
}

async function connecter(page, id, pwd) {
  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.fill("#login-identifier", id); await page.fill("#login-password", pwd);
  await page.click("button[type=submit]");
  await page.waitForFunction(() => !!localStorage.getItem("vit-auto-token"), null, { timeout: 30000 });
}

// ── Parcours 1 : vente par demande d'essai (docs/vente-demande-essai.md) ──
async function demandeEssai(browser) {
  const journal = [];
  const admin = await apiAdmin();
  // Un véhicule en vente semé (prix ≥ 15 000 USD → niveau 2 : passe par la qualification admin).
  const cat = await admin("/api/vehicles?limit=100");
  const vehicule = (cat.data.vehicles || []).find((v) => v.type === "vente" && v.status === "approved");
  if (!vehicule) throw new Error("aucun véhicule en vente semé");

  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const pc = await ctx.newPage(); surveiller(pc, "client", journal);
  // Tout service exige un compte (règle de l'exploitant, 2026-09-14) : le
  // client se connecte d'abord — un visiteur est renvoyé vers la connexion.
  const PWD = process.env.VERIF_SEME_PWD, CLIENT = process.env.VERIF_CLIENT_ID;
  if (!PWD || !CLIENT) throw new Error("VERIF_CLIENT_ID / VERIF_SEME_PWD requis");
  await pc.goto(`${BASE}/vehicle/${vehicule._id}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await pc.getByRole("button", { name: /Demander un essai|Request a test drive/i }).click({ timeout: 60000 });
  await pc.getByRole("link", { name: /Se connecter/ }).first().waitFor({ timeout: 30000 });
  ok("visiteur : la demande d'essai renvoie vers la connexion");
  await connecter(pc, CLIENT, PWD);
  await pc.goto(`${BASE}/vehicle/${vehicule._id}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await pc.getByRole("button", { name: /Demander un essai|Request a test drive/i }).click({ timeout: 60000 });
  // Saisie puis VÉRIFICATION de chaque valeur : sous charge (build ou tests
  // en parallèle), une frappe peut être perdue et le bouton reste désactivé
  // sans qu'on sache quel champ manque — on relit le formulaire avant d'envoyer.
  const telephone = `+212600${String(Date.now()).slice(-6)}`;
  const saisir = async (selector, valeur) => {
    for (let essai = 0; essai < 3; essai++) {
      await pc.fill(selector, valeur);
      if ((await pc.inputValue(selector)) === valeur) return;
    }
    throw new Error(`saisie perdue : ${selector}`);
  };
  await saisir("input[autocomplete=given-name]", "Parcours");
  await saisir("input[autocomplete=tel]", telephone);
  await saisir("input[autocomplete=address-level2]", "Casablanca");
  await saisir("input[type=date]", dateISO(3));
  await pc.getByRole("radio", { name: "Matin" }).click();
  await pc.getByRole("checkbox").last().check(); // consentement (le premier est « même numéro WhatsApp »)
  const envoyer = pc.getByRole("button", { name: /Envoyer ma demande d'essai/ });
  try {
    await envoyer.waitFor({ state: "visible", timeout: 10000 });
    await pc.waitForFunction(() => { const b = [...document.querySelectorAll("button")].find((x) => /Envoyer ma demande/.test(x.textContent)); return b && !b.disabled; }, null, { timeout: 15000 });
  } catch {
    const etat = await pc.evaluate(() => ({
      prenom: document.querySelector("input[autocomplete=given-name]")?.value, tel: document.querySelector("input[autocomplete=tel]")?.value,
      date: document.querySelector("input[type=date]")?.value, creneau: document.querySelector("[role=radio][aria-checked=true]")?.textContent,
      consentement: [...document.querySelectorAll("input[type=checkbox]")].map((c) => c.checked),
    }));
    throw new Error(`bouton d'envoi toujours désactivé — état du formulaire : ${JSON.stringify(etat)}`);
  }
  await clicStable(envoyer);
  await pc.getByText(/Demande d'essai envoyée/).first().waitFor({ timeout: 30000 });
  const ref = (await pc.locator("strong").filter({ hasText: /VA-LEAD-/ }).first().textContent()).trim();
  ok(`demande d'essai créée (${ref})`);
  await clicStable(pc.getByRole("link", { name: /Suivre ma demande/ }));
  await pc.getByText(/Qualification en cours|Transmise au vendeur/).first().waitFor({ timeout: 30000 });

  // Admin : qualifie et transmet depuis l'onglet Leads vente.
  const lead = (await admin(`/api/sales-leads/admin?search=${ref}`)).data.leads?.[0];
  if (!lead) throw new Error("lead absent de la liste admin");
  const ctxA = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const pa = await ctxA.newPage(); surveiller(pa, "admin", journal);
  await connecter(pa, ADMIN_ID, ADMIN_PWD);
  await pa.goto(`${BASE}/admin?tab=sales_leads&lead=${lead._id}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  // Transmission directe (2026-09-14) : le lead est déjà chez le vendeur,
  // quel que soit son niveau — l'admin le voit transmis, sans rien à valider.
  if (lead.status !== "SENT_TO_PARTNER") throw new Error(`lead non transmis directement au vendeur (statut ${lead.status})`);
  await pa.locator("aside").filter({ hasText: "VA-LEAD-" }).getByText("Transmise au vendeur").first().waitFor({ timeout: 30000 });
  ok("admin : lead déjà transmis au vendeur (transmission directe), visible dans l'onglet Leads vente");

  // Vendeur (via API, l'admin peut agir sur le lead) : autre créneau → client accepte sur le site.
  let r = await admin(`/api/sales-leads/${lead._id}/propose-alternative`, { method: "POST", body: { date: dateISO(4), time: "15:00" } });
  if (r.status !== 200) throw new Error(`propose-alternative ${r.status} ${JSON.stringify(r.data).slice(0, 120)}`);
  await pc.reload({ waitUntil: "domcontentloaded" });
  await pc.getByText(/Le vendeur vous propose un nouveau créneau/).first().waitFor({ timeout: 30000 });
  await pc.getByRole("button", { name: "Accepter" }).click();
  await pc.getByText(/Essai confirmé/).first().waitFor({ timeout: 30000 });
  ok("client : autre créneau accepté → essai confirmé");

  // Lien du COMMERCIAL sans compte (lot Vendeur, 24/12/2026) : rendez-vous
  // sans coordonnées du client, puis compte rendu (ici un report, l'essai
  // étant dans 4 jours) — même fonction que le tableau de bord.
  r = await admin(`/api/sales-leads/${lead._id}/lien-mission`, { method: "POST", body: { intervenant: "Yassine" } });
  if (r.status !== 200 || !/\/mission\//.test(r.data.lien || "")) throw new Error(`lien du commercial ${r.status} ${JSON.stringify(r.data).slice(0, 120)}`);
  const ctxC = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "fr-FR" });
  await ctxC.addInitScript(() => { try { sessionStorage.setItem("vit_splash_shown", "1"); } catch {} });
  const pcom = await ctxC.newPage(); surveiller(pcom, "commercial", journal);
  await pcom.goto(r.data.lien.replace(/^https?:\/\/[^/]+/, BASE), { waitUntil: "domcontentloaded", timeout: 60000 });
  await pcom.getByRole("heading", { name: "Bonjour Yassine" }).waitFor({ timeout: 30000 });
  const vueCommercial = await pcom.evaluate(() => document.body.innerText);
  // Les 6 derniers chiffres comme nombre isolé (pas au milieu d'une référence
  // ou d'un horodatage : faux positif du 31/12) ; l'extrait trouvé est affiché.
  const finTel = new RegExp(`(?<!\\d)(?:\\+?212\\s?6?0?0?)?${telephone.slice(-6)}(?!\\d)`);
  const fuite = vueCommercial.includes(telephone) ? telephone : vueCommercial.match(finTel)?.[0];
  if (fuite) {
    const i = vueCommercial.indexOf(fuite);
    throw new Error(`la page du commercial expose le téléphone du client — « ${vueCommercial.slice(Math.max(0, i - 60), i + 60).replace(/\s+/g, " ")} »`);
  }
  if (!/Client : Parcours/.test(vueCommercial)) throw new Error("client absent de la page du commercial — écran : " + vueCommercial.replace(/\s+/g, " ").slice(0, 300));
  await pcom.getByLabel("Essai reporté").check();
  await pcom.getByLabel("Nouvelle date").fill(dateISO(5));
  await pcom.getByLabel("Heure").fill("16:30");
  await pcom.getByLabel(/Remarque pour votre responsable/).fill("Le client préfère venir en fin de journée.");
  await clicStable(pcom.getByRole("button", { name: /Envoyer le compte rendu/ }));
  await pcom.getByText(/Compte rendu envoyé : Essai reporté/).waitFor({ timeout: 30000 });
  const apresRapport = (await admin(`/api/sales-leads/${lead._id}`)).data.lead;
  if (apresRapport?.appointment?.time !== "16:30" || apresRapport?.status !== "TEST_DRIVE_SCHEDULED") throw new Error(`report du commercial non appliqué : ${JSON.stringify({ statut: apresRapport?.status, heure: apresRapport?.appointment?.time })}`);
  await ctxC.close();
  ok("commercial (lien sans compte) : rendez-vous sans coordonnées du client, essai reporté par compte rendu");

  r = await admin(`/api/sales-leads/${lead._id}/outcome`, { method: "POST", body: { testDrive: "completed", commercial: "interested" } });
  if (r.status !== 200) throw new Error(`outcome ${r.status}`);
  // Lot 4b : vente déclarée sans devise = devise de l'annonce ; commission
  // dans cette devise, exactement prix × taux, jamais convertie.
  r = await admin(`/api/sales-leads/${lead._id}/declare-sale`, { method: "POST", body: { finalPrice: 180000 } });
  const com = r.data.lead?.commission;
  const deviseVente = r.data.lead?.sale?.currency;
  if (r.status !== 200 || !com?.rate || Math.abs(com.amount - 180000 * com.rate) > 1) throw new Error(`declare-sale ${r.status} commission=${JSON.stringify(com)}`);
  if (!deviseVente || com.devise !== deviseVente || deviseVente !== (r.data.lead?.listingSnapshot?.currency || deviseVente)) throw new Error(`devise de la vente/commission incohérente : ${JSON.stringify({ vente: deviseVente, com })}`);
  ok(`vendeur : essai réalisé, vente déclarée 180 000 ${deviseVente} → commission ${com.amount} ${com.devise} (${com.rate * 100} %)`);

  await pa.goto(`${BASE}/admin?tab=sales_leads&lead=${lead._id}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await pa.getByRole("button", { name: /Confirmer la vente/ }).click({ timeout: 60000 });
  await pa.locator("aside").filter({ hasText: "VA-LEAD-" }).getByText("Vente conclue").first().waitFor({ timeout: 30000 });
  ok("admin : vente confirmée depuis le site");
  await pc.reload({ waitUntil: "domcontentloaded" });
  await pc.getByText("Vente conclue").first().waitFor({ timeout: 30000 });
  ok("client : statut final « Vente conclue »");
  await ctx.close(); await ctxA.close();
  for (const j of journal) ko(`demande d'essai — ${j}`);
}

// ── Parcours 2 : chauffeur — mission à la journée puis embauche CDD ────────
// Client (UI) → réservation d'une mission → validation auto → partenaire
// accepte → mission → client confirme l'arrivée et clôt → commission.
// Puis proposition d'embauche (UI) → admin transmet → partenaire accepte →
// contrat PDF téléchargeable par l'employeur.
async function chauffeur(browser) {
  const journal = [];
  const admin = await apiAdmin();
  const PWD = process.env.VERIF_SEME_PWD, CLIENT = process.env.VERIF_CLIENT_ID, PARTNER = process.env.VERIF_PARTNER_ID;
  if (!PWD || !CLIENT || !PARTNER) throw new Error("VERIF_CLIENT_ID / VERIF_PARTNER_ID / VERIF_SEME_PWD requis (apiLocale les publie)");
  const apiAs = async (id) => {
    const r = await fetch(`${API}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://vit-auto.com" }, body: JSON.stringify({ identifier: id, password: PWD }) });
    const d = await r.json().catch(() => ({}));
    if (!d.token) throw new Error(`connexion ${id} impossible (${r.status})`);
    return async (path, { method = "GET", body } = {}) => {
      const res = await fetch(`${API}${path}`, { method, headers: { "Content-Type": "application/json", Origin: "https://vit-auto.com", Authorization: `Bearer ${d.token}` }, body: body ? JSON.stringify(body) : undefined });
      return { status: res.status, data: await res.json().catch(() => ({})), raw: res };
    };
  };
  const partner = await apiAs(PARTNER);
  const client = await apiAs(CLIENT);
  // Le chauffeur du partenaire connecté (un autre partenaire recevrait 403 — c'est voulu).
  const miens = (await partner("/api/drivers/mine")).data;
  const chauffeurDoc = (miens.drivers || miens).find((d) => d.status === "approved" && d.tarif > 0);
  if (!chauffeurDoc) throw new Error("le partenaire semé n'a aucun chauffeur avec tarif journée");

  // 1. Client : réservation d'une mission à la JOURNÉE (2 jours) depuis la page.
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const pc = await ctx.newPage(); surveiller(pc, "client", journal);
  await connecter(pc, CLIENT, PWD);
  await pc.goto(`${BASE}/driver-booking/${chauffeurDoc._id}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await pc.getByRole("button", { name: /Journée complète/ }).click({ timeout: 60000 });
  await pc.fill("input[type=number]", "2");
  await pc.fill("input[type=date]", dateISO(5));
  await pc.fill("input[type=time]", "08:00");
  await pc.fill("input[placeholder*='Aéroport']", "Gare de Casa-Voyageurs");
  await pc.fill("#destination", "Hôtel Hyatt Regency");
  await pc.fill("#notes-mission", "Deux valises");
  await pc.getByRole("button", { name: /Réserver ce chauffeur/ }).click();
  await pc.waitForURL(/booking\/success/, { timeout: 30000 });
  ok("client : mission chauffeur réservée (journée × 2) depuis le site");

  const mine = (await client("/api/bookings/mine")).data;
  const booking = (mine.bookings || mine).find((b) => b.type === "chauffeur");
  if (!booking) throw new Error("réservation chauffeur absente de « mes réservations »");
  if (booking.chauffeur?.unite !== "journee" || booking.chauffeur?.quantite !== 2 || booking.chauffeur?.heures !== 48) throw new Error(`unité/quantité inattendues : ${JSON.stringify(booking.chauffeur)}`);
  if (booking.chauffeur?.destination !== "Hôtel Hyatt Regency" || booking.chauffeur?.notes !== "Deux valises") throw new Error(`destination/précisions non transmises : ${JSON.stringify(booking.chauffeur)}`);
  // Tarif dans la devise du pays du chauffeur (lot 3b-1, 2026-12-03) ; la
  // réservation est dans sa propre devise (USD jusqu'au lot 3b-2) → ramenée
  // au taux du jour si les deux diffèrent.
  const deviseTarif = chauffeurDoc.prixDevise || "USD";
  const deviseResa = booking.devise || "USD";
  let attenduChauffeur = chauffeurDoc.tarif * 2;
  if (deviseTarif !== deviseResa) {
    const taux = Object.fromEntries(((await client("/api/pricing/currencies")).data.currencies || []).map((c) => [c.code, c.rateFromUSD]));
    taux.USD = 1;
    if (!taux[deviseTarif] || !taux[deviseResa]) throw new Error(`taux ${deviseTarif}/${deviseResa} introuvable dans /api/pricing/currencies`);
    attenduChauffeur = (attenduChauffeur / taux[deviseTarif]) * taux[deviseResa];
  }
  if (Math.abs(booking.montantBase - attenduChauffeur) > 0.01) throw new Error(`montant ${booking.montantBase} ${deviseResa} ≠ tarif journée × 2 (${chauffeurDoc.tarif * 2} ${deviseTarif})`);
  ok(`montant = tarif journée × 2 = ${chauffeurDoc.tarif * 2} ${deviseTarif} → ${booking.montantBase} ${deviseResa}, 48 h bloquées`);

  // 2. Transmission DIRECTE (2026-09-14) : aucune validation admin, le
  //    partenaire voit la mission immédiatement et l'accepte.
  const detail = (await admin(`/api/bookings/${booking._id}/detail`)).data.booking || booking;
  if (detail.adminValidation?.status !== "approved") throw new Error(`mission chauffeur non transmise au partenaire (adminValidation ${detail.adminValidation?.status})`);
  if (detail.adminValidation?.validatedByType !== "SYSTEM") throw new Error(`transmission attendue par le SYSTÈME, obtenue ${detail.adminValidation?.validatedByType}`);
  if (!detail.partnerNotifiedAt) throw new Error("partnerNotifiedAt absent : le délai de réponse partenaire ne court pas");
  ok("mission transmise directement au partenaire (sans validation admin)");
  let r = await partner(`/api/bookings/${booking._id}/status`, { method: "PATCH", body: { status: "confirmed" } });
  if (r.status !== 200) throw new Error(`partenaire confirme : ${r.status} ${JSON.stringify(r.data).slice(0, 120)}`);
  // Parcours unique (constants/parcoursChauffeur.js, 2026-12-10) : la mission
  // est dans 5 jours — le chauffeur ne peut ni partir ni la démarrer d'avance.
  r = await partner(`/api/bookings/${booking._id}/status`, { method: "PATCH", body: { status: "preparing" } });
  if (r.status !== 409 || r.data.code !== "TROP_TOT") throw new Error(`départ 5 jours d'avance accepté : ${r.status} ${JSON.stringify(r.data).slice(0, 120)}`);
  ok("partenaire : mission acceptée ; départ anticipé refusé (TROP_TOT)");
  // Le jour venu (simulé par l'administration, exemptée de la garde horaire) :
  // le chauffeur part, le client voit « Chauffeur en route » sur la carte.
  r = await admin(`/api/bookings/${booking._id}/status`, { method: "PATCH", body: { status: "preparing" } });
  if (r.status !== 200) throw new Error(`preparing (admin) : ${r.status} ${JSON.stringify(r.data).slice(0, 120)}`);
  const suivi = (await client(`/api/bookings/${booking._id}/suivi-livraison`)).data;
  if (suivi.etapes?.find((e) => e.courante)?.cle !== "en_route" || !suivi.enRoute) throw new Error(`suivi client incohérent après le départ : ${JSON.stringify(suivi.etapes?.find((e) => e.courante))}`);
  ok("chauffeur parti : le client voit « Chauffeur en route » et la carte");
  r = await client(`/api/bookings/${booking._id}/driver-arrived`, { method: "PATCH" });
  if (r.status !== 200) throw new Error(`driver-arrived : ${r.status} ${JSON.stringify(r.data).slice(0, 120)}`);
  ok("client : « mon chauffeur est arrivé » → mission en cours");
  // Lot D (test réel du 2026-12-11) : le client ne peut pas clore une mission
  // avant son heure prévue (ici dans 5 jours) ; l'administration, exemptée,
  // clôt « le jour venu ».
  r = await client(`/api/bookings/${booking._id}/complete-mission`, { method: "PATCH" });
  if (r.status !== 409 || r.data.code !== "TROP_TOT") throw new Error(`clôture client 5 jours d'avance acceptée : ${r.status} ${JSON.stringify(r.data).slice(0, 120)}`);
  ok("client : clôture avant l'heure de la mission refusée (TROP_TOT)");
  r = await admin(`/api/bookings/${booking._id}/admin-force-complete`, { method: "PATCH", body: { note: "Parcours local : mission terminée (jour simulé)" } });
  if (r.status !== 200) throw new Error(`admin-force-complete : ${r.status} ${JSON.stringify(r.data).slice(0, 120)}`);
  const fini = (await client(`/api/bookings/${booking._id}/detail`)).data.booking;
  if (fini?.status !== "completed") throw new Error(`statut final ${fini?.status}`);
  if (!(fini.commissionAmount > 0)) throw new Error("commission non calculée");
  ok(`arrivée confirmée par le client, mission clôturée → completed, commission ${fini.commissionAmount} ${fini.devise || "USD"} (${Math.round(fini.commissionRate * 100)} %)`);

  // 3. Embauche CDD depuis la page employeur. Depuis le 24/12/2026, l'embauche
  // n'est possible que si le partenaire la propose sur la fiche : refusée
  // avant, acceptée une fois la case cochée.
  r = await client("/api/driver-employment", { method: "POST", body: { driverId: chauffeurDoc._id, contractType: "cdi", startDate: dateISO(10), proposedSalary: 4000, currency: "MAD", ville: "Casablanca" } });
  if (!chauffeurDoc.proposeEmploi && r.data?.code !== "EMBAUCHE_NON_PROPOSEE") throw new Error(`embauche acceptée sans être proposée (${r.status} ${JSON.stringify(r.data).slice(0, 120)})`);
  r = await partner(`/api/drivers/${chauffeurDoc._id}`, { method: "PATCH", body: { proposeEmploi: true } });
  if (r.status !== 200) throw new Error(`le partenaire ne peut pas proposer l'embauche (${r.status} ${JSON.stringify(r.data).slice(0, 120)})`);
  ok("embauche refusée tant que le partenaire ne la propose pas, puis ouverte par la case de la fiche");
  await pc.goto(`${BASE}/driver-employment/${chauffeurDoc._id}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await pc.locator("input[type=radio][value=cdd]").check();
  const dates = pc.locator("input[type=date]");
  await dates.nth(1).waitFor({ timeout: 10000 });
  await dates.nth(0).fill(dateISO(10));
  await dates.nth(1).fill(dateISO(100));
  await pc.fill("input[type=number]", "4000");
  await pc.locator("select[aria-label='Devise du salaire']").selectOption("MAD");
  await pc.fill("input[placeholder*='Casablanca']", "Casablanca");
  await pc.getByRole("button", { name: /Envoyer la proposition|Proposer|Envoyer/ }).first().click();
  await pc.getByText(/Proposition envoyée/).first().waitFor({ timeout: 30000 });
  ok("employeur : proposition CDD envoyée (4 000 MAD/mois)");
  const reqs = (await client("/api/driver-employment/mine")).data.requests || [];
  const dem = reqs[0];
  if (!dem || dem.currency !== "MAD" || dem.proposedSalary !== 4000) throw new Error(`demande d'embauche inattendue : ${JSON.stringify(dem).slice(0, 160)}`);
  // Le partenaire ne doit rien voir avant la validation admin.
  // Transmission directe (2026-09-14) : le partenaire voit la demande à
  // l'instant ; « forward » admin n'a plus d'objet (409).
  const recu = (await partner("/api/driver-employment/received")).data.requests || [];
  if (!recu.some((x) => x._id === dem._id)) throw new Error("le partenaire ne voit pas la demande d'embauche transmise directement");
  r = await admin(`/api/driver-employment/${dem._id}/admin-review`, { method: "PATCH", body: { action: "forward" } });
  if (r.status !== 409) throw new Error(`admin-review forward attendu 409 (déjà transmise), obtenu ${r.status}`);
  r = await partner(`/api/driver-employment/${dem._id}/respond`, { method: "PATCH", body: { action: "accept" } });
  if (r.status !== 200) throw new Error(`respond : ${r.status} ${JSON.stringify(r.data).slice(0, 100)}`);
  const pdf = await client(`/api/driver-employment/${dem._id}/contract-pdf`);
  if (pdf.status !== 200 || !(pdf.raw.headers.get("content-type") || "").includes("pdf")) throw new Error(`contrat PDF : ${pdf.status} ${pdf.raw.headers.get("content-type")}`);
  ok("demande transmise directement → partenaire accepte → contrat PDF servi à l'employeur");
  await ctx.close();
  for (const j of journal) ko(`chauffeur — ${j}`);
}

// ── Parcours : intervenants d'une société (lot du 24/12/2026) ─────────────
// La société confie une course réservée sur Youssef à Hamza (second chauffeur
// semé) → client prévenu, annulation gratuite → l'ancien lien de mission est
// coupé → le nouveau lien s'ouvre SANS compte, sans téléphone ni e-mail du
// client → étapes gardées par l'horaire → position GPS acceptée.
async function intervenants(browser) {
  const journal = [];
  const admin = await apiAdmin();
  const PWD = process.env.VERIF_SEME_PWD, CLIENT = process.env.VERIF_CLIENT_ID, PARTNER = process.env.VERIF_PARTNER_ID;
  if (!PWD || !CLIENT || !PARTNER) throw new Error("VERIF_CLIENT_ID / VERIF_PARTNER_ID / VERIF_SEME_PWD requis (apiLocale les publie)");
  const apiAs = async (id) => {
    const r = await fetch(`${API}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://vit-auto.com" }, body: JSON.stringify({ identifier: id, password: PWD }) });
    const d = await r.json().catch(() => ({}));
    if (!d.token) throw new Error(`connexion ${id} impossible (${r.status})`);
    return async (path, { method = "GET", body } = {}) => {
      const res = await fetch(`${API}${path}`, { method, headers: { "Content-Type": "application/json", Origin: "https://vit-auto.com", ...(d.token ? { Authorization: `Bearer ${d.token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
      return { status: res.status, data: await res.json().catch(() => ({})) };
    };
  };
  const publique = async (path, { method = "GET", body } = {}) => {
    const res = await fetch(`${API}${path}`, { method, headers: { "Content-Type": "application/json", Origin: "https://vit-auto.com" }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
  const partner = await apiAs(PARTNER), client = await apiAs(CLIENT);
  const miens = (await partner("/api/drivers/mine")).data;
  const liste = miens.drivers || miens;
  const youssef = liste.find((d) => d.firstName === "Youssef"), hamza = liste.find((d) => d.firstName === "Hamza");
  if (!youssef || !hamza) throw new Error("chauffeurs semés Youssef / Hamza absents du partenaire n°1");

  // Course de 3 h dans 8 jours au moins, hors dimanche (horaires de Youssef).
  let j = 8; while (new Date(`${dateISO(j)}T10:00:00`).getDay() === 0) j++;
  let r = await client("/api/bookings", { method: "POST", body: {
    type: "chauffeur", driverId: youssef._id, clientInfo: { firstName: "Parcours", lastName: "Intervenant", email: CLIENT, phone: "+212600000999" },
    chauffeur: { date: new Date(`${dateISO(j)}T10:00:00`).toISOString(), unite: "heure", quantite: 3, heures: 3, lieuDepart: "Gare Marrakech", destination: "Aéroport Marrakech-Ménara" },
    payment: { method: "cash" } } });
  const booking = r.data.booking || r.data;
  if (r.status !== 201 && r.status !== 200 || !booking?._id) throw new Error(`réservation de Youssef : ${r.status} ${JSON.stringify(r.data).slice(0, 160)}`);

  r = await partner(`/api/bookings/${booking._id}/intervenants`);
  const propHamza = (r.data.intervenants || []).find((x) => String(x.id) === String(hamza._id));
  if (r.status !== 200 || !r.data.remplacable || !propHamza?.disponible) throw new Error(`liste des intervenants : ${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);
  r = await partner(`/api/bookings/${booking._id}/lien-mission`, { method: "POST" });
  if (r.data.code !== "STATUT_LIEN") throw new Error(`lien de mission émis avant acceptation : ${r.status} ${JSON.stringify(r.data).slice(0, 120)}`);
  ok("société : Hamza proposé comme intervenant ; pas de lien de mission avant acceptation");

  r = await partner(`/api/bookings/${booking._id}/status`, { method: "PATCH", body: { status: "confirmed" } });
  if (r.status !== 200) throw new Error(`acceptation : ${r.status} ${JSON.stringify(r.data).slice(0, 120)}`);
  r = await partner(`/api/bookings/${booking._id}/lien-mission`, { method: "POST" });
  const ancien = (r.data.lien || "").split("/mission/")[1];
  if (r.status !== 200 || !ancien) throw new Error(`lien de mission : ${r.status} ${JSON.stringify(r.data).slice(0, 120)}`);
  r = await partner(`/api/bookings/${booking._id}/intervenant`, { method: "PATCH", body: { driverId: hamza._id } });
  if (r.status !== 200) throw new Error(`remplacement : ${r.status} ${JSON.stringify(r.data).slice(0, 160)}`);
  const notifs = (await client("/api/notifications")).data;
  const notif = (notifs.notifications || notifs || []).find((n) => /Changement de chauffeur/.test(n.titre || n.title || ""));
  if (!notif || !/Hamza/.test(notif.message || "") || !/sans frais/.test(notif.message || "")) throw new Error(`client non prévenu du changement : ${JSON.stringify(notif).slice(0, 200)}`);
  if ((await publique(`/api/bookings/mission/${ancien}`)).status !== 404) throw new Error("l'ancien lien de mission répond encore après le changement de chauffeur");
  ok("course confiée à Hamza → client prévenu (annulation sans frais), ancien lien coupé");

  r = await partner(`/api/bookings/${booking._id}/lien-mission`, { method: "POST" });
  const jeton = (r.data.lien || "").split("/mission/")[1];
  if (r.status !== 200 || !jeton) throw new Error(`nouveau lien : ${r.status}`);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const pm = await ctx.newPage(); surveiller(pm, "intervenant", journal);
  await pm.goto(`${BASE}/mission/${jeton}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await pm.getByRole("heading", { name: /Bonjour Hamza/ }).waitFor({ timeout: 30000 });
  await pm.getByText("Gare Marrakech").first().waitFor({ timeout: 10000 });
  const texte = await pm.locator("body").innerText();
  if (/\+212600000999|@vitauto-fixtures/.test(texte)) throw new Error("la page de mission expose le téléphone ou l'e-mail du client");
  ok("lien de mission ouvert sans compte : itinéraire affiché, ni téléphone ni e-mail du client");

  r = await publique(`/api/bookings/mission/${jeton}/etape`, { method: "POST", body: { statut: "preparing" } });
  if (r.data.code !== "TROP_TOT") throw new Error(`départ 8 jours d'avance accepté par le lien : ${r.status} ${JSON.stringify(r.data).slice(0, 120)}`);
  r = await admin(`/api/bookings/${booking._id}/status`, { method: "PATCH", body: { status: "preparing" } });
  if (r.status !== 200) throw new Error(`preparing (admin) : ${r.status}`);
  r = await publique(`/api/bookings/mission/${jeton}/position`, { method: "POST", body: { lat: 31.6295, lng: -7.9811, precision: 20 } });
  if (r.status !== 200) throw new Error(`position par le lien : ${r.status} ${JSON.stringify(r.data).slice(0, 120)}`);
  ok("étape anticipée refusée (TROP_TOT) ; en route, la position GPS du lien est acceptée");

  r = await client(`/api/bookings/${booking._id}/cancel`, { method: "PATCH", body: { reasonCode: "chauffeur_remplace" } });
  if (r.status !== 200) throw new Error(`annulation gratuite après changement : ${r.status} ${JSON.stringify(r.data).slice(0, 160)}`);
  if ((await publique(`/api/bookings/mission/${jeton}`)).data?.annulee !== true) throw new Error("le lien de mission ne signale pas la course annulée");
  ok("client : annulation sans frais même chauffeur en route ; le lien affiche la course annulée");
  await ctx.close();
  for (const l of journal) ko(`intervenants — ${l}`);
}

// ── Profil partenaire : présentation publique rédigée depuis /profile,
//    visible par un visiteur sur /partner/:id avec les annonces (2026-09-14).
async function profilPartenaire(browser) {
  const journal = [];
  const PWD = process.env.VERIF_SEME_PWD, PARTNER = process.env.VERIF_PARTNER_ID;
  if (!PWD || !PARTNER) throw new Error("VERIF_PARTNER_ID / VERIF_SEME_PWD requis");
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pp = await ctx.newPage(); surveiller(pp, "partenaire", journal);
  await connecter(pp, PARTNER, PWD);
  await pp.goto(`${BASE}/profile`, { waitUntil: "domcontentloaded", timeout: 60000 });
  const texte = `Centre de démonstration — vérification ${Date.now()}`;
  await pp.fill("input[placeholder='Ex : NEMO Diving']", "Atlas Loisirs Démo");
  await pp.fill("input[placeholder='Ex : Fnideq']", "Marrakech");
  await pp.fill("textarea[placeholder*='Décrivez votre activité']", texte);
  await pp.fill("input[type=url]", "https://exemple.test/atlas");
  await pp.getByRole("button", { name: /Enregistrer|Sauvegarder|Save/i }).first().click();
  await pp.getByText(/Profil mis à jour/).first().waitFor({ timeout: 30000 }); // toast + bouton « ✓ »
  await pp.getByText(/Erreur/).first().waitFor({ timeout: 1500 }).then(() => { throw new Error("la sauvegarde du profil a échoué"); }, () => {});
  ok("partenaire : présentation publique enregistrée depuis la page profil");

  const moi = await (await fetch(`${API}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://vit-auto.com" }, body: JSON.stringify({ identifier: PARTNER, password: PWD }) })).json();
  const id = moi.user?._id || moi.user?.id;
  if (!id) throw new Error("identifiant du partenaire introuvable après connexion");
  const pub = await (await fetch(`${API}/api/users/${id}/public`)).json();
  if (pub.business?.description !== texte || pub.defaultLocation?.city !== "Marrakech") throw new Error(`profil public incomplet : ${JSON.stringify(pub).slice(0, 200)}`);
  if (pub.business?.website !== undefined) throw new Error("le site web du partenaire est exposé au public");

  const pv = await ctx.newPage(); surveiller(pv, "visiteur", journal);
  await pv.goto(`${BASE}/partner/${id}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await pv.getByText(texte).waitFor({ timeout: 30000 });
  await pv.getByRole("heading", { name: /Atlas Loisirs Démo/ }).first().waitFor({ timeout: 30000 });
  await pv.getByText(/Activités & loisirs \(\d+\)/).waitFor({ timeout: 30000 });
  const reserver = await pv.getByRole("link", { name: /Réserver/ }).count();
  if (reserver < 1) throw new Error("aucune activité réservable sur la page publique du partenaire");
  if (await pv.getByText(/exemple\.test/).count()) throw new Error("le site web du partenaire apparaît sur la page publique");
  ok(`visiteur : page publique avec présentation (sans site web) et ${reserver} annonce(s) réservable(s)`);

  // ── Le lien de vitrine partageable (2026-09-25) ──────────────────────────
  // Consigne de l'exploitant : chaque partenaire dispose d'un lien qu'il peut
  // partager, ne contenant QUE ses annonces. Vérifié de bout en bout parce que
  // les trois maillons peuvent casser séparément : l'écran qui DONNE le lien,
  // la résolution du nom en identifiant, et la réécriture SPA de /p/:slug —
  // cette dernière n'existe que dans vercel.json, invisible aux tests unitaires.
  await pp.goto(`${BASE}/vendor/dashboard`, { waitUntil: "domcontentloaded", timeout: 60000 });
  // UNE seule adresse depuis le 2026-09-25 : l'écran en proposait deux (courte
  // et longue), le partenaire ne savait plus laquelle donner. On vérifie donc
  // aussi qu'il n'y en a qu'une — deux champs signifieraient la régression.
  const champsLien = pp.getByLabel(/Adresse de la vitrine/);
  await champsLien.first().waitFor({ timeout: 30000 });
  const nbChamps = await champsLien.count();
  if (nbChamps !== 1) throw new Error(`${nbChamps} adresses de vitrine proposées au partage, il n'en faut qu'une`);
  const lienVitrine = await champsLien.first().inputValue();
  if (!lienVitrine) throw new Error("le tableau de bord partenaire n'affiche aucun lien de vitrine");
  ok(`partenaire : une seule adresse proposée au partage (${lienVitrine})`);

  // On ne suit pas le lien tel quel — il porte le domaine de production. C'est
  // son CHEMIN qui doit fonctionner sur l'aperçu local, avec ses en-têtes.
  const chemin = new URL(lienVitrine).pathname;
  const pl = await ctx.newPage(); surveiller(pl, "vitrine", journal);
  await pl.goto(`${BASE}${chemin}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await pl.getByRole("heading", { name: /Atlas Loisirs Démo/ }).first().waitFor({ timeout: 30000 });
  ok(`visiteur : ${chemin} ouvre bien la vitrine du partenaire`);

  await ctx.close();
  for (const j of journal) ko(`profil partenaire — ${j}`);
}

// ── Parcours 4 : pièce détachée — commande livrée, de la fiche au « reçu » ──
// Client (UI) → commande d'une pièce en stock avec adresse → transmise au
// vendeur → vendeur accepte ; son livreur, par le lien de mission sans compte,
// prépare, part livrer et remet contre le code du client → client confirme la
// réception → completed, commission sur la pièce seule.
async function pieceDetachee(browser) {
  const journal = [];
  const PWD = process.env.VERIF_SEME_PWD, CLIENT = process.env.VERIF_CLIENT_ID, PARTNER = process.env.VERIF_PARTNER_ID;
  if (!PWD || !CLIENT || !PARTNER) throw new Error("VERIF_CLIENT_ID / VERIF_PARTNER_ID / VERIF_SEME_PWD requis");
  const apiAs = async (id) => {
    const r = await fetch(`${API}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://vit-auto.com" }, body: JSON.stringify({ identifier: id, password: PWD }) });
    const d = await r.json().catch(() => ({}));
    if (!d.token) throw new Error(`connexion ${id} impossible (${r.status})`);
    return async (path, { method = "GET", body } = {}) => {
      const res = await fetch(`${API}${path}`, { method, headers: { "Content-Type": "application/json", Origin: "https://vit-auto.com", Authorization: `Bearer ${d.token}` }, body: body ? JSON.stringify(body) : undefined });
      return { status: res.status, data: await res.json().catch(() => ({})) };
    };
  };
  const partner = await apiAs(PARTNER);
  const client = await apiAs(CLIENT);
  const miennes = (await partner("/api/parts/mine")).data.parts || [];
  const piece = miennes.find((p) => p.status === "approved" && p.saleMode === "direct" && p.stock > 0);
  if (!piece) throw new Error("le partenaire semé n'a aucune pièce en stock approuvée");
  const stockAvant = piece.stock;

  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const pc = await ctx.newPage(); surveiller(pc, "client", journal);
  await connecter(pc, CLIENT, PWD);
  await pc.goto(`${BASE}/part/${piece._id}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await pc.getByRole("button", { name: /Commander cette pièce/ }).waitFor({ timeout: 60000 });
  await pc.fill("input[autocomplete=street-address]", "12 rue des Orangers, résidence Yasmine");
  await pc.fill("input[autocomplete=address-level2]", "Marrakech");
  await pc.locator("select").filter({ hasText: "Pays" }).selectOption("MA");
  await pc.fill("input[type=number]", "2");
  await pc.getByText(/Total estimé/).waitFor({ timeout: 30000 });
  await pc.getByRole("button", { name: /Commander cette pièce/ }).click();
  await pc.waitForURL(/booking\/success/, { timeout: 30000 });
  ok("client : pièce commandée (×2, livraison) depuis le site");

  const mine = (await client("/api/bookings/mine")).data;
  const cmd = (mine.bookings || mine).find((b) => b.type === "piece");
  if (!cmd) throw new Error("commande pièce absente de « mes réservations »");
  if (cmd.piece?.quantity !== 2 || Math.abs(cmd.montantBase - piece.price * 2) > 0.01) throw new Error(`quantité/montant inattendus : ${JSON.stringify(cmd.piece)} ${cmd.montantBase}`);
  // Lot 4a : la commande est dans la devise de la pièce, jamais convertie.
  if ((cmd.devise || "USD") !== (piece.prixDevise || "USD")) throw new Error(`devise de la commande ${cmd.devise} ≠ devise de la pièce ${piece.prixDevise || "USD"}`);
  if (cmd.adminValidation?.status !== "approved") throw new Error("commande non transmise directement au vendeur");
  const apres = (await partner("/api/parts/mine")).data.parts.find((p) => p._id === piece._id);
  if (apres.stock !== stockAvant - 2) throw new Error(`stock non réservé : ${stockAvant} → ${apres.stock}`);
  ok(`montant = prix × 2 + livraison = ${cmd.montantTotal} ${cmd.devise || piece.prixDevise}, stock ${stockAvant} → ${apres.stock}, transmise au vendeur`);

  let r = await partner(`/api/bookings/${cmd._id}/status`, { method: "PATCH", body: { status: "confirmed" } });
  if (r.status !== 200) throw new Error(`vendeur → confirmed : ${r.status} ${JSON.stringify(r.data).slice(0, 120)}`);
  ok("vendeur : commande acceptée");

  // Lot Pièces (25/12/2026) : le livreur, sans compte, suit la commande par le
  // lien de mission — préparation, départ (GPS), remise contre le code du client.
  r = await partner(`/api/bookings/${cmd._id}/lien-mission`, { method: "POST", body: { intervenant: "Karim" } });
  if (r.status !== 200 || !r.data.lien) throw new Error(`lien du livreur : ${r.status} ${JSON.stringify(r.data).slice(0, 160)}`);
  const cheminLien = new URL(r.data.lien).pathname;
  const ctxL = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, permissions: ["geolocation"], geolocation: { latitude: 31.63, longitude: -8.0 } });
  const pl = await ctxL.newPage(); surveiller(pl, "livreur", journal);
  await pl.goto(`${BASE}${cheminLien}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await pl.getByRole("heading", { name: "Bonjour Karim" }).waitFor({ timeout: 60000 });
  const texteLien = await pl.locator("main").last().innerText();
  if (!texteLien.includes("2 × ")) throw new Error("quantité absente de la page du livreur");
  if (!texteLien.includes("12 rue des Orangers")) throw new Error("adresse de livraison absente de la page du livreur");
  if (/@|\+212/.test(texteLien)) throw new Error("coordonnées du client visibles sur la page du livreur");
  await pl.getByRole("button", { name: /Je prépare la commande/ }).click();
  await pl.getByRole("button", { name: /Je pars livrer/ }).click();
  await pl.getByLabel("Code de remise du client").waitFor({ timeout: 30000 });
  const codeClient = (await client(`/api/bookings/${cmd._id}/code-remise`)).data.code;
  if (!/^\d{6}$/.test(String(codeClient || ""))) throw new Error("code de remise du client indisponible");
  await pl.getByLabel("Code de remise du client").fill(codeClient);
  await pl.getByRole("button", { name: /Commande remise/ }).click();
  await pl.getByText(/Commande remise : c'est enregistré/).waitFor({ timeout: 30000 });
  await ctxL.close();
  const remise = (await partner(`/api/bookings/${cmd._id}/detail`)).data.booking;
  if (remise?.status !== "waiting_client_validation") throw new Error(`statut après la remise par le livreur : ${remise?.status}`);
  if (!remise?.controle?.remiseConfirmeeLe) throw new Error("remise non prouvée par le code du client");
  ok("livreur (lien sans compte) : préparée → en route → remise contre le code du client, sans coordonnées du client");
  r = await client(`/api/bookings/${cmd._id}/validate`, { method: "PATCH", body: { action: "validate" } });
  if (r.status !== 200) throw new Error(`réception : ${r.status} ${JSON.stringify(r.data).slice(0, 120)}`);
  const fini = (await client(`/api/bookings/${cmd._id}/detail`)).data.booking;
  if (fini?.status !== "completed") throw new Error(`statut final ${fini?.status}`);
  if (Math.abs(fini.commissionAmount - fini.montantBase * fini.commissionRate) > 0.01) throw new Error(`commission ${fini.commissionAmount} ≠ pièce × taux`);
  ok(`client : réception confirmée → completed, commission ${fini.commissionAmount} ${fini.devise || "USD"} (${Math.round(fini.commissionRate * 100)} % de la pièce seule)`);
  await ctx.close();
  for (const j of journal) ko(`pièce détachée — ${j}`);
}

const PARCOURS = [["Vente par demande d'essai", demandeEssai], ["Chauffeur — mission et embauche", chauffeur], ["Chauffeur — intervenants d'une société", intervenants], ["Profil partenaire — présentation publique", profilPartenaire], ["Pièce détachée — commande livrée", pieceDetachee]];

const browser = await chromium.launch({ executablePath: EXE, headless: true });
for (const [nom, fn] of PARCOURS) {
  console.log(`── ${nom} ──`);
  try { await fn(browser); } catch (err) { ko(`${nom} : ${err.message}`); }
}
await browser.close();
console.log(anomalies.length ? `\n✗ ${anomalies.length} anomalie(s) dans les parcours critiques — NE PAS pousser.` : "\n✓ Parcours critiques aboutis.");
process.exit(anomalies.length ? 1 : 0);
