// ── Parcours de service, client ET partenaire, bout en bout ────────────────
//
// Complète scripts/parcoursCritiques.mjs (garde avant push : essai, chauffeur,
// profil partenaire, pièce détachée) avec les services qu'il ne couvre pas :
// LOCATION (le cœur du service), LOISIRS, IMPORT/EXPORT, et le côté partenaire
// (publication d'annonce, secteurs, PMS, import de flotte) et le compte client
// (favoris, panier, profil). Même pile locale que la garde (apiLocale.mjs +
// servirAvecCsp.mjs), mêmes variables VERIF_*.
//
//   node scripts/parcoursServices.mjs [http://localhost:4180] [--seulement location,loisirs,…]
// Sort en code 1 à la moindre anomalie. Chaque scénario est indépendant.
import { chromium } from "playwright-core";
import { controlerEcran } from "./controleEcran.mjs";
import { readdirSync, existsSync } from "fs";
import { join } from "path";
import { homedir } from "os";
import { FIN_IMMUNITE_OUTILS } from "../server/constants/planFeatures.js";

// Véhicule de démonstration récent (2 ans), calculé à la date du jour : une
// année fixe vieillissait avec le calendrier et finissait refusée par la
// limite d'âge à l'importation du pays (Côte d'Ivoire : 5 ans, échec du 01/01/2027).
const ANNEE_RECENTE = new Date().getFullYear() - 2;

const racine = join(homedir(), "Library", "Caches", "ms-playwright");
const dossier = readdirSync(racine).filter((x) => x.startsWith("chromium-")).sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]))[0];
const EXE = process.env.CHROMIUM_PATH || ["chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing", "chrome-mac/Chromium.app/Contents/MacOS/Chromium"].map((r) => join(racine, dossier, r)).find(existsSync);
const BASE = process.argv.find((a) => a.startsWith("http")) || "http://localhost:4180";
const API = process.env.API_LOCALE_URL || "http://localhost:5001";
const idxSeul = process.argv.indexOf("--seulement");
const SEULEMENT = idxSeul !== -1 ? process.argv[idxSeul + 1].split(",") : null;
const PWD = process.env.VERIF_SEME_PWD, CLIENT = process.env.VERIF_CLIENT_ID, PARTNER = process.env.VERIF_PARTNER_ID, ADMIN_ID = process.env.VERIF_ADMIN_ID, ADMIN_PWD = process.env.VERIF_ADMIN_PWD;
if (!PWD || !CLIENT || !PARTNER || !ADMIN_ID) { console.error("VERIF_CLIENT_ID / VERIF_PARTNER_ID / VERIF_SEME_PWD / VERIF_ADMIN_ID / VERIF_ADMIN_PWD requis (apiLocale les publie)"); process.exit(2); }

// PNG 1×1 valide, pour les champs « pièce d'identité » et « permis ».
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const anomalies = [];
const ok = (m) => console.log(`✓ ${m}`);
const ko = (m) => { anomalies.push(m); console.log(`✗ ${m}`); };
// Décalage aléatoire par exécution : la base locale persiste entre deux
// lancements, et deux réservations aux mêmes dates sur le même véhicule se
// bloqueraient l'une l'autre (409 indisponible) — un faux échec.
const DECALAGE = 20 + Math.floor(Math.random() * 300);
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

async function apiAs(id, pwd = PWD) {
  const r = await fetch(`${API}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://vit-auto.com" }, body: JSON.stringify({ identifier: id, password: pwd }) });
  const d = await r.json().catch(() => ({}));
  if (!d.token) throw new Error(`connexion ${id} impossible (${r.status})`);
  return async (path, { method = "GET", body } = {}) => {
    const res = await fetch(`${API}${path}`, { method, headers: { "Content-Type": "application/json", Origin: "https://vit-auto.com", Authorization: `Bearer ${d.token}` }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, data: await res.json().catch(() => ({})), raw: res };
  };
}
const attendu = (r, statut, quoi) => { const ok = Array.isArray(statut) ? statut.includes(r.status) : r.status === statut; if (!ok) throw new Error(`${quoi} : ${r.status} ${JSON.stringify(r.data).slice(0, 160)}`); return r.data; };

// Une erreur levée DANS un cadre Google (bouton « Continuer avec Google »,
// accounts.google.com/gsi/…) n'est pas la nôtre et arrive par intermittence
// (« gis is not defined », 2026-09-16) : elle ne doit pas bloquer un push.
const erreurTierce = (e) => /accounts\.google\.com|gsi\/|apis\.google\.com/.test(String(e?.stack || "")) || /^gis is not defined/.test(String(e?.message || e || ""));
function surveiller(page, nom, journal) {
  page.on("pageerror", (e) => { if (!erreurTierce(e)) journal.push(`[${nom}] pageerror: ${e.message.slice(0, 160)}`); });
  page.on("response", async (r) => {
    if (r.status() >= 400 && r.url().startsWith(BASE) && !/auth\/me|auth\/refresh|\/api\/geo\/|business-config\/pricing|partner-onboarding\/my/.test(r.url())) {
      const corps = await r.text().catch(() => "");
      journal.push(`[${nom}] HTTP ${r.status()} ${r.request().method()} ${r.url().replace(BASE, "")} ${corps.slice(0, 160)}`);
    }
  });
}
async function connecter(page, id, pwd = PWD) {
  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.evaluate(() => { try { sessionStorage.setItem("vit_splash_shown", "1"); } catch {} });
  await page.fill("#login-identifier", id); await page.fill("#login-password", pwd);
  await page.click("button[type=submit]");
  await page.waitForFunction(() => !!localStorage.getItem("vit-auto-token"), null, { timeout: 30000 });
  // Guide de bienvenue : fermé s'il apparaît, il recouvre les boutons d'action.
  await page.evaluate(() => { try { const u = JSON.parse(localStorage.getItem("vit-auto-user") || "{}"); if (u.id) localStorage.setItem(`vit-welcome-guide-seen-${u.id}`, "1"); } catch {} });
}
const texte = (page) => page.evaluate(() => document.body.innerText.replace(/\s+/g, " ").slice(0, 600));
async function contexte(browser, nom, journal) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "fr-FR" });
  await ctx.addInitScript(() => { try { sessionStorage.setItem("vit_splash_shown", "1"); } catch {} });
  const page = await ctx.newPage(); surveiller(page, nom, journal);
  return { ctx, page };
}

// ── LOCATION : réservation depuis le site → partenaire confirme → prolongation → clôture → avis ──
async function location(browser) {
  const journal = [];
  const client = await apiAs(CLIENT), partner = await apiAs(PARTNER);
  // Une annonce du partenaire connecté (un autre partenaire recevrait 403 — c'est voulu).
  const miens = (await partner("/api/vehicles/mine")).data;
  const veh = (miens.vehicles || miens).find((v) => v.status === "approved" && v.type === "location" && v.pricePerDay > 0);
  if (!veh) throw new Error("le partenaire semé n'a aucune annonce de location approuvée");
  const { ctx, page } = await contexte(browser, "client", journal);
  await connecter(page, CLIENT);
  await page.goto(`${BASE}/booking/${veh._id}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.locator("input[type=date]").first().waitFor({ timeout: 30000 });
  const dates = page.locator("input[type=date]");
  await dates.nth(0).fill(dateISO(DECALAGE)); await dates.nth(1).fill(dateISO(DECALAGE + 3));
  // Parcours en 3 étapes (22/12/2026) : dates et options → vos informations
  // (coordonnées pré-remplies, pièces, paiement) → récapitulatif.
  await page.getByRole("button", { name: /Suivant/ }).first().click();
  await page.waitForTimeout(800);
  // Étape 2 : le permis (et l'identité si non vérifiée) sont joints à la
  // réservation elle-même. Une image PNG minimale suffit au formulaire.
  const fichiers = page.locator("input[type=file]");
  for (let i = 0; i < await fichiers.count(); i++) await fichiers.nth(i).setInputFiles({ name: `doc-${i}.png`, mimeType: "image/png", buffer: PNG });
  await page.waitForTimeout(600);
  // Paiement : espèces à la prise en charge (seulement s'il y a un choix).
  const cash = page.locator("input[type=radio][value=cash]");
  if (await cash.count()) await cash.check().catch(() => {});
  const recap = page.getByRole("button", { name: /récapitulatif/i }).first();
  await recap.waitFor({ timeout: 15000 }).catch(async () => { throw new Error("bouton du récapitulatif absent — écran : " + (await texte(page)).slice(0, 300)); });
  if (!(await recap.isEnabled())) throw new Error("récapitulatif inaccessible après les coordonnées et les documents — écran : " + (await texte(page)).slice(0, 300));
  await recap.click(); await page.waitForTimeout(800);
  const confirmer = page.getByRole("button", { name: /Confirmer/ }).first();
  await confirmer.waitFor({ timeout: 15000 }).catch(async () => { throw new Error("bouton Confirmer absent — écran : " + (await texte(page)).slice(0, 300)); });
  if (!(await page.getByText(/répond sous 2 heures/).count())) throw new Error("délai de réponse absent du récapitulatif");
  if (!(await confirmer.isEnabled())) throw new Error("Confirmer désactivé au récapitulatif — écran : " + (await texte(page)).slice(0, 300));
  await confirmer.click();
  await page.waitForURL(/booking\/success|dashboard/, { timeout: 30000 }).catch(async () => {
    const toast = await page.evaluate(() => [...document.querySelectorAll("[role=alert], [class*=toast]")].map((e) => e.innerText).join(" | ").slice(0, 200));
    throw new Error("pas de confirmation après Confirmer — toast : " + toast + " — écran : " + (await texte(page)).slice(0, 200));
  });
  ok("client : location réservée depuis le site (3 jours, espèces)");

  // Page de suivi unique (lot 3b) : depuis la confirmation, puis après
  // actualisation — elle relit la réservation sur le serveur.
  if (/booking\/success/.test(page.url())) {
    const lienSuivi = page.getByTestId("lien-suivi");
    await lienSuivi.waitFor({ timeout: 10000 }).catch(() => { throw new Error("bouton « Suivre ma demande » absent de la confirmation"); });
    await lienSuivi.click();
    await page.waitForURL(/\/suivi\//, { timeout: 15000 });
    await page.reload();
    const etat = page.getByTestId("suivi-etat");
    await etat.waitFor({ timeout: 15000 }).catch(async () => { throw new Error("page de suivi vide — écran : " + (await texte(page)).slice(0, 300)); });
    if (!/répond sous 2 heures/.test(await etat.innerText())) throw new Error("suivi : délai de réponse absent — " + (await etat.innerText()));
    ok("client : page de suivi ouverte depuis la confirmation, à jour après actualisation");
  }

  const mine = (await client("/api/bookings/mine")).data;
  const b = (mine.bookings || mine).find((x) => x.type === "location" && String(x.vehicle?._id || x.vehicle) === String(veh._id));
  if (!b) throw new Error("réservation absente de « mes réservations »");
  // Lot 3b-2 (zéro conversion) : la réservation est dans la devise de
  // l'annonce, montant = tarif × jours, sans aucun taux.
  const devise = veh.prixDevise || "USD";
  if ((b.devise || "USD") !== devise) throw new Error(`réservation en ${b.devise || "USD"}, annonce en ${devise}`);
  if (Math.abs(b.montantBase - veh.pricePerDay * 3) > 0.01) throw new Error(`montant ${b.montantBase} ≠ ${veh.pricePerDay} ${devise} × 3`);
  ok(`montant = ${veh.pricePerDay} ${devise} × 3 = ${b.montantBase} ${b.devise}`);
  attendu(await partner(`/api/bookings/${b._id}/status`, { method: "PATCH", body: { status: "confirmed" } }), 200, "partenaire confirme");
  ok("partenaire : réservation confirmée");
  // Prolongation par le client (PATCH /extend, statuts prolongeables), avant la remise.
  const ext = await client(`/api/bookings/${b._id}/extend`, { method: "PATCH", body: { newEndDate: dateISO(DECALAGE + 5) } });
  attendu(ext, 200, "prolongation");
  const prolongee = (await client(`/api/bookings/${b._id}/detail`)).data.booking;
  if (Math.abs(prolongee.montantBase - veh.pricePerDay * 5) > 0.01) throw new Error(`après prolongation, montant ${prolongee.montantBase} ≠ ${veh.pricePerDay} ${devise} × 5 (devise de la réservation ${prolongee.devise}, de l'annonce ${veh.prixDevise || "?"})`);
  ok(`client : prolongée de 2 jours → ${prolongee.montantBase} ${prolongee.devise || devise}`);
  // Remise du véhicule par l'AGENT du loueur, sans compte (lot Loueur,
  // 24/12/2026) : lien de mission → étape préalable → code de remise du
  // client (+ état des lieux photo si la formule l'inclut) → véhicule remis.
  const lien = await partner(`/api/bookings/${b._id}/lien-mission`, { method: "POST", body: { intervenant: "Mehdi" } });
  attendu(lien, 200, "lien de mission de l'agent");
  const agent = await contexte(browser, "agent", journal);
  await agent.page.goto(lien.data.lien.replace(/^https?:\/\/[^/]+/, BASE), { waitUntil: "domcontentloaded", timeout: 60000 });
  await agent.page.getByRole("heading", { name: "Bonjour Mehdi" }).waitFor({ timeout: 30000 });
  if (/@vitauto-fixtures|\+2126000/.test(await texte(agent.page))) throw new Error("la page de l'agent expose l'e-mail ou le téléphone du client");
  await clicStable(agent.page.getByRole("button", { name: /Le véhicule est prêt à l'agence|Je pars livrer le véhicule/ }));
  const champCode = agent.page.getByLabel("Code de remise du client");
  await champCode.waitFor({ timeout: 15000 });
  const code = (await client(`/api/bookings/${b._id}/code-remise`)).data.code;
  if (!/^\d{6}$/.test(code || "")) throw new Error(`code de remise du client indisponible : ${code}`);
  await champCode.fill(code);
  const photos = agent.page.locator("#edl-depart-photos");
  const avecEdl = (await photos.count()) > 0;
  if (avecEdl) {
    await photos.setInputFiles({ name: "vehicule.png", mimeType: "image/png", buffer: PNG });
    await agent.page.locator("img[src^='data:image']").first().waitFor({ timeout: 15000 });
  }
  await clicStable(agent.page.getByRole("button", { name: /Remettre le véhicule/ }));
  await agent.page.getByText(/Véhicule remis : c'est enregistré/).waitFor({ timeout: 30000 });
  const remis = (await client(`/api/bookings/${b._id}/detail`)).data.booking;
  if (remis?.status !== "client_arrived") throw new Error(`après la remise par l'agent : statut ${remis?.status}`);
  ok(`agent du loueur (lien sans compte) : véhicule remis contre le code du client${avecEdl ? ", état des lieux photo compris" : ""}`);
  await agent.ctx.close();
  // Puis la transaction est conclue et le client valide — la machine à états des rendez-vous.
  for (const status of ["transaction_concluded", "waiting_client_validation"]) {
    attendu(await partner(`/api/bookings/${b._id}/status`, { method: "PATCH", body: { status } }), 200, `partenaire → ${status}`);
  }
  attendu(await client(`/api/bookings/${b._id}/validate`, { method: "PATCH", body: { action: "validate" } }), 200, "validation client");
  const fini = (await client(`/api/bookings/${b._id}/detail`)).data.booking;
  if (fini?.status !== "completed") throw new Error(`statut final ${fini?.status}`);
  if (!(fini.commissionAmount > 0)) throw new Error("commission non calculée");
  ok(`remise → conclue → validée par le client → completed, commission ${fini.commissionAmount} ${fini.devise || "USD"} (${Math.round(fini.commissionRate * 100)} %)`);
  // Avis du client sur le véhicule, puis sur le partenaire ; avis du partenaire sur le client.
  attendu(await client("/api/reviews", { method: "POST", body: { bookingId: b._id, targetType: "vehicle", note: 5, commentaire: "Parfait, véhicule propre et ponctuel." } }), 201, "avis véhicule");
  attendu(await client("/api/reviews", { method: "POST", body: { bookingId: b._id, targetType: "partner", note: 5, commentaire: "Partenaire réactif." } }), 201, "avis partenaire");
  attendu(await partner("/api/reviews", { method: "POST", body: { bookingId: b._id, targetType: "client", note: 5, commentaire: "Client sérieux." } }), 201, "avis client par le partenaire");
  ok("avis croisés déposés (véhicule, partenaire, client)");
  await ctx.close();
  for (const j of journal) ko(`location — ${j}`);
}

// ── LOISIRS : réservation d'une activité depuis le site → partenaire confirme → séance → clôture ──
async function loisirs(browser) {
  const journal = [];
  const client = await apiAs(CLIENT), partner = await apiAs(PARTNER);
  const miennes = (await partner("/api/activities/mine")).data;
  const act = (miennes.activities || miennes).find((a) => a.status === "approved");
  if (!act) throw new Error("le partenaire semé n'a aucune activité approuvée");
  const { ctx, page } = await contexte(browser, "client", journal);
  await connecter(page, CLIENT);
  await page.goto(`${BASE}/activity-booking/${act._id}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.locator("input[type=date]").first().waitFor({ timeout: 30000 });
  // Parcours en 3 étapes (22/12/2026) : date et participants → vos
  // informations → récapitulatif (météo, âge) → réserver.
  await page.locator("input[type=date]").first().fill(dateISO(DECALAGE + 1));
  await page.locator("input[type=time]").first().fill("10:00");
  const participants = page.locator("input[type=number]").first();
  if (await participants.count()) await participants.fill("2");
  await clicStable(page.getByRole("button", { name: /Suivant/ }).first());
  const passeport = page.locator("input[placeholder*='passeport']");
  await passeport.waitFor({ timeout: 15000 }).catch(async () => { throw new Error("étape « Vos informations » absente — écran : " + (await texte(page)).slice(0, 300)); });
  await passeport.fill("CI-PASS-2026");
  const cash = page.locator("input[type=radio][value=cash]");
  if (await cash.count()) await cash.check().catch(() => {});
  await clicStable(page.getByRole("button", { name: /récapitulatif/i }).first());
  await page.getByTestId("recapitulatif-activite").waitFor({ timeout: 15000 });
  // Récapitulatif : condition météo et âge minimum à confirmer, s'ils existent.
  const cases = page.locator("input[type=checkbox]");
  for (let i = 0; i < await cases.count(); i++) await cases.nth(i).check().catch(() => {});
  const bouton = page.getByRole("button", { name: /^Réserver/ }).first();
  if (!(await bouton.isEnabled())) throw new Error("Réserver désactivé — écran : " + (await texte(page)).slice(0, 300));
  await bouton.click();
  await page.waitForURL(/booking\/success/, { timeout: 30000 }).catch(async () => {
    const toast = await page.evaluate(() => [...document.querySelectorAll("[role=alert], [class*=toast]")].map((e) => e.innerText).join(" | ").slice(0, 200));
    throw new Error("pas de confirmation — toast : " + toast + " — écran : " + (await texte(page)).slice(0, 200));
  });
  ok(`client : activité « ${act.title} » réservée depuis le site (2 participants)`);
  const mine = (await client("/api/bookings/mine")).data;
  const b = (mine.bookings || mine).find((x) => x.type === "activite" && String(x.activity?._id || x.activity) === String(act._id));
  if (!b) throw new Error("réservation d'activité absente de « mes réservations »");
  // Prix dans la devise du pays de l'activité (lot 3b-1) ; la réservation
  // est dans sa propre devise (USD jusqu'au lot 3b-2) → taux du jour si elles diffèrent.
  const deviseAct = act.prixDevise || "USD";
  const deviseResaAct = b.devise || "USD";
  let attenduBase = act.priceUnit === "per_person" ? act.price * 2 : act.price;
  if (deviseAct !== deviseResaAct) {
    const taux = Object.fromEntries(((await client("/api/pricing/currencies")).data.currencies || []).map((c) => [c.code, c.rateFromUSD]));
    taux.USD = 1;
    if (!taux[deviseAct] || !taux[deviseResaAct]) throw new Error(`taux ${deviseAct}/${deviseResaAct} introuvable dans /api/pricing/currencies`);
    attenduBase = (attenduBase / taux[deviseAct]) * taux[deviseResaAct];
  }
  if (Math.abs(b.montantBase - attenduBase) > 0.01) throw new Error(`montant ${b.montantBase} ${deviseResaAct} ≠ ${attenduBase} (${act.priceUnit}, prix en ${deviseAct})`);
  ok(`montant = ${b.montantBase} ${deviseResaAct} (${act.priceUnit === "per_person" ? "par personne × 2" : "forfait"}, prix en ${deviseAct})`);
  attendu(await partner(`/api/bookings/${b._id}/status`, { method: "PATCH", body: { status: "confirmed" } }), 200, "partenaire confirme");
  // Lien de séance du GUIDE, sans compte (lot Loisirs, 24/12/2026) : liste
  // des participants sans coordonnées, puis billet du client scanné avec le
  // téléphone du guide (validé au nom de la séance gardée par le lien).
  const lienSeance = attendu(await partner(`/api/bookings/${b._id}/lien-mission`, { method: "POST", body: { intervenant: "Nadia" } }), 200, "lien de séance du guide");
  const guide = await contexte(browser, "guide", journal);
  const urlSeance = lienSeance.lien.replace(/^https?:\/\/[^/]+/, BASE);
  await guide.page.goto(urlSeance, { waitUntil: "domcontentloaded", timeout: 60000 });
  await guide.page.getByRole("heading", { name: "Bonjour Nadia" }).waitFor({ timeout: 30000 });
  await guide.page.getByText(/personne\(s\) arrivée\(s\)/).waitFor({ timeout: 15000 });
  const vueGuide = await guide.page.evaluate(() => document.body.innerText);
  if (/@vitauto-fixtures|@example\.test|\+2126000/.test(vueGuide)) throw new Error("la page du guide expose l'e-mail ou le téléphone d'un client");
  if (!/2 pers\./.test(vueGuide)) throw new Error("la réservation (2 participants) n'apparaît pas dans la liste du guide — écran : " + vueGuide.replace(/\s+/g, " ").slice(0, 300));
  const emission = await client(`/api/bookings/${b._id}/billet`);
  if (emission.status === 200) {
    const jetonBillet = (await client(`/api/bookings/${b._id}/detail`)).data.booking?.activite?.billet?.jeton;
    if (!/^[0-9a-f]{64}$/.test(jetonBillet || "")) throw new Error("jeton du billet introuvable après émission");
    await guide.page.goto(`${BASE}/billet/${jetonBillet}`, { waitUntil: "domcontentloaded", timeout: 60000 });
    await guide.page.getByRole("heading", { name: "Billet valide" }).waitFor({ timeout: 30000 }).catch(async () => { throw new Error("billet non validé par le guide — écran : " + (await texte(guide.page)).slice(0, 300)); });
    await clicStable(guide.page.getByRole("link", { name: /Retour à la liste des participants/ }));
    await guide.page.getByText(/^2 \/ \d+ personne\(s\) arrivée\(s\)$/).waitFor({ timeout: 15000 });
    const scanne = (await partner(`/api/bookings/${b._id}/detail`)).data.booking?.activite?.billet?.scanneLe;
    if (!scanne) throw new Error("billet scanné par le guide mais non enregistré");
    ok("guide (lien de séance sans compte) : participants sans coordonnées, billet QR validé depuis son téléphone");
  } else if (emission.status === 403 && emission.data.code === "PLAN_REQUIS") {
    ok("guide (lien de séance sans compte) : participants sans coordonnées (billet QR hors formule du partenaire semé)");
  } else {
    throw new Error(`émission du billet : ${emission.status} ${JSON.stringify(emission.data).slice(0, 160)}`);
  }
  await guide.ctx.close();
  for (const status of ["in_progress", "client_arrived", "transaction_concluded", "waiting_client_validation"]) {
    attendu(await partner(`/api/bookings/${b._id}/status`, { method: "PATCH", body: { status } }), 200, `partenaire → ${status}`);
  }
  attendu(await client(`/api/bookings/${b._id}/validate`, { method: "PATCH", body: { action: "validate" } }), 200, "validation client");
  const fini = (await client(`/api/bookings/${b._id}/detail`)).data.booking;
  if (fini?.status !== "completed") throw new Error(`statut final ${fini?.status}`);
  if (!(fini.commissionAmount > 0)) throw new Error("commission non calculée");
  if (Math.abs(fini.commissionRate - 0.10) > 0.001 && Math.abs(fini.commissionRate - 0.15) > 0.001) throw new Error(`taux loisirs inattendu ${fini.commissionRate}`);
  ok(`séance conclue → completed, commission ${fini.commissionAmount} ${fini.devise || "USD"} (${Math.round(fini.commissionRate * 100)} %)`);

  // Réclamation sur une réservation (2026-11-01) : la contestation du client
  // ouvre un dossier commun, visible du partenaire et de l'admin ; la
  // résolution de l'admin le clôt avec sa décision.
  const admin = await apiAs(ADMIN_ID, ADMIN_PWD);
  const resa = attendu(await client("/api/bookings", { method: "POST", body: {
    type: "activite", activityId: act._id,
    clientInfo: { firstName: "Ama", lastName: "Koné", email: "ama.kone@example.test", passportNumber: "CI-PASS-2026" },
    activite: { date: dateISO(DECALAGE + 3), participants: 1, weatherAcknowledged: true },
  } }), 201, "seconde réservation d'activité").booking;
  attendu(await partner(`/api/bookings/${resa._id}/status`, { method: "PATCH", body: { status: "confirmed" } }), 200, "partenaire confirme (2)");
  for (const status of ["in_progress", "client_arrived", "transaction_concluded", "waiting_client_validation"]) {
    attendu(await partner(`/api/bookings/${resa._id}/status`, { method: "PATCH", body: { status } }), 200, `partenaire → ${status} (2)`);
  }
  attendu(await client(`/api/bookings/${resa._id}/validate`, { method: "PATCH", body: { action: "dispute", disputeReason: "Séance écourtée de moitié sans explication." } }), 200, "contestation client");
  const statutApres = attendu(await client(`/api/bookings/${resa._id}/detail`), 200, "détail après contestation").booking?.status;
  if (statutApres !== "waiting_client_validation") throw new Error(`la contestation a changé le statut (${statutApres})`);
  if (attendu(await partner(`/api/bookings/${resa._id}/status`, { method: "PATCH", body: { status: "completed" } }), 409, "clôture partenaire pendant la contestation").code !== "CONTESTATION_EN_COURS") throw new Error("clôture partenaire non refusée pendant la contestation");
  const vuePartenaire = attendu(await partner(`/api/litiges/cible/reservation/${resa._id}`), 200, "dossier vu par le partenaire");
  const dossier = vuePartenaire.litiges?.[0];
  if (vuePartenaire.partie !== "vendeur" || dossier?.etat !== "opened" || !/écourtée/.test(dossier.description)) throw new Error(`dossier de réclamation inattendu : ${JSON.stringify(vuePartenaire).slice(0, 200)}`);
  if (!(attendu(await admin("/api/litiges"), 200, "liste admin").litiges || []).some((l) => l._id === dossier._id)) throw new Error("réclamation absente de la liste admin");
  attendu(await admin(`/api/bookings/${resa._id}/resolve-dispute`, { method: "PATCH", body: { resolution: "cancelled", note: "Séance non rendue : annulation." } }), 200, "résolution admin");
  const clos = attendu(await client(`/api/litiges/cible/reservation/${resa._id}`), 200, "dossier vu par le client").litiges?.[0];
  if (clos?.etat !== "closed" || clos.issue?.justification !== "Séance non rendue : annulation.") throw new Error(`dossier non clos par la résolution : ${JSON.stringify(clos).slice(0, 200)}`);
  ok("réservation contestée → statut inchangé, clôture partenaire refusée → dossier ouvert (partenaire, admin) → clos par la résolution admin");
  await ctx.close();
  for (const j of journal) ko(`loisirs — ${j}`);
}

// ── IMPORT/EXPORT : profil importateur → annonce → demande client → réservation → offre → séquestre → expédition → livraison → fonds ──
async function importExport(browser) {
  const journal = [];
  // Second partenaire semé : le premier porte déjà le secteur Location (plan
  // gratuit = un seul secteur), et l'export exige le secteur Import / Export.
  const PARTNER2 = PARTNER.replace("partenaire1", "partenaire2");
  const client = await apiAs(CLIENT), partner = await apiAs(PARTNER2), admin = await apiAs(ADMIN_ID, ADMIN_PWD);
  // 0. Secteur Import / Export demandé et accordé (parcours réel d'un exportateur).
  const secteurs = attendu(await partner("/api/partner-sectors/me"), 200, "mes secteurs");
  if (!secteurs.secteurs.some((x) => x.secteur === "exportateur")) {
    const dem = attendu(await partner("/api/partner-sectors/requests", { method: "POST", body: { secteur: "exportateur", motif: "Export de véhicules vers l'Afrique de l'Ouest" } }), 201, "demande secteur export");
    attendu(await admin(`/api/partner-sectors/admin/requests/${dem.demande._id}`, { method: "PATCH", body: { decision: "approve" } }), 200, "approbation secteur export");
    ok("secteurs : « Import / Export » demandé puis accordé par l'admin");
  }
  // 1. Partenaire : profil importateur soumis, vérifié par l'admin.
  // Rejouable : un profil déjà vérifié (exécution précédente) est conservé tel quel.
  const dejaProfil = attendu(await partner("/api/import-export/importer-profile"), 200, "mon profil importateur");
  if ((dejaProfil.profile || dejaProfil)?.status !== "verified") {
    attendu(await partner("/api/import-export/importer-profile", { method: "POST", body: { companyName: "Atlas Export SARL", country: "MA", city: "Casablanca", activityType: ["export"], operatingCountries: ["CI", "SN"], vehicleCategories: ["usedVehicles"], description: "Export de véhicules d'occasion vers l'Afrique de l'Ouest." } }), 201, "profil importateur");
    const profils = attendu(await admin("/api/import-export/importer-profiles"), 200, "profils (admin)");
    const profil = (profils.profiles || profils).find((x) => x.companyName === "Atlas Export SARL");
    if (!profil) throw new Error("profil importateur introuvable côté admin");
    attendu(await admin(`/api/import-export/importer-profiles/${profil._id}/review`, { method: "PATCH", body: { status: "verified", badgeLevel: "silver" } }), 200, "vérification du profil");
  }
  ok("partenaire : profil importateur soumis puis vérifié par l'admin");
  // 2. Annonce d'export, approuvée par l'admin, visible au public.
  const creee = attendu(await partner("/api/import-export/listings", { method: "POST", body: { title: `Toyota Land Cruiser ${ANNEE_RECENTE}`, make: "Toyota", model: "Land Cruiser", year: ANNEE_RECENTE, sourceCountry: "Émirats Arabes Unis", price: 25000, currency: "USD", availableIn: ["Côte d'Ivoire", "Sénégal"], incoterm: "CIF", description: "Véhicule inspecté, export clé en main." } }), 201, "création annonce export");
  const listing = creee.listing;
  attendu(await admin(`/api/import-export/listings/${listing._id}/status`, { method: "PATCH", body: { status: "approved" } }), 200, "approbation annonce");
  const publiques = attendu(await client("/api/import-export/listings"), 200, "annonces publiques");
  if (!(publiques.listings || publiques).some((l) => l._id === listing._id)) throw new Error("annonce approuvée absente de la liste publique");
  ok("annonce d'export créée, approuvée, visible au public");
  // 2 bis. Publication depuis l'espace exportateur, en 4 étapes (lot 4a).
  let annonceEcran = null;
  {
    const { ctx: ctxP, page: pageP } = await contexte(browser, "exportateur", journal);
    await connecter(pageP, PARTNER2);
    await pageP.goto(`${BASE}/importer-dashboard`, { waitUntil: "networkidle", timeout: 60000 });
    await clicStable(pageP.getByRole("button", { name: /Nouvelle annonce|Créer ma première annonce/ }).first());
    await pageP.getByText("Étape 1 sur 4 — Le véhicule").waitFor({ timeout: 15000 });
    const titreIE = `Hilux export ${DECALAGE}`;
    await pageP.getByPlaceholder("Toyota Land Cruiser V8 Import Dubaï").fill(titreIE);
    await pageP.getByPlaceholder("Émirats Arabes Unis").fill("Émirats Arabes Unis");
    await pageP.getByPlaceholder("Toyota", { exact: true }).fill("Toyota");
    await pageP.getByPlaceholder("Land Cruiser", { exact: true }).fill("Hilux");
    await pageP.locator("#ie-mileage").fill("61000");
    await pageP.locator("#ie-vin").fill(`MR0HA3CD${String(100000000 + DECALAGE)}`);
    await clicStable(pageP.getByRole("button", { name: "Suivant →" }));
    await pageP.getByText("Étape 2 sur 4 — Export").waitFor({ timeout: 10000 }).catch(async () => { throw new Error("export 4a : étape 2 non atteinte — " + (await texte(pageP)).slice(0, 200)); });
    await pageP.locator("#ie-transport").selectOption("maritime");
    await pageP.locator("#ie-incoterm").selectOption("FOB");
    await pageP.locator("#ie-port-depart").fill("Jebel Ali");
    await pageP.locator("#ie-delai").fill("30-45 jours");
    await pageP.locator("#ie-documents").fill("Facture commerciale");
    await pageP.getByPlaceholder("Maroc, France…").fill("Côte d'Ivoire");
    await pageP.getByPlaceholder("Maroc, France…").press("Enter");
    await clicStable(pageP.getByRole("button", { name: "Suivant →" }));
    await pageP.getByText("Étape 3 sur 4 — Prix et paiement").waitFor({ timeout: 10000 }).catch(async () => { throw new Error("export 4a : étape 3 non atteinte — " + (await texte(pageP)).slice(0, 200)); });
    await pageP.getByPlaceholder("25000").fill("21500");
    await clicStable(pageP.getByRole("button", { name: "Suivant →" }));
    await pageP.getByTestId("apercu-annonce-ie").waitFor({ timeout: 10000 });
    await clicStable(pageP.getByRole("button", { name: /Publier l'annonce/ }));
    await pageP.getByText("Étape 4 sur 4").waitFor({ state: "detached", timeout: 20000 }).catch(async () => { throw new Error("export 4a : la fenêtre reste ouverte après Publier — " + (await texte(pageP)).slice(0, 300)); });
    const miennes = attendu(await partner("/api/import-export/listings/mine"), 200, "mes annonces export");
    const publiee = (miennes.listings || miennes).find((l) => l.title === titreIE);
    if (!publiee) throw new Error("export 4a : annonce publiée depuis l'écran introuvable");
    if (publiee.incoterm !== "FOB" || publiee.portDepart !== "Jebel Ali") throw new Error(`export 4a : Incoterm/port enregistrés ${publiee.incoterm}/${publiee.portDepart}`);
    annonceEcran = publiee;
    ok("exportateur : annonce publiée depuis l'écran en 4 étapes (FOB Jebel Ali, aperçu)");
    await ctxP.close();
  }
  // 3. Client : la page publique de l'annonce se rend, puis demande d'accompagnement (connectée).
  const { ctx, page } = await contexte(browser, "client", journal);
  await connecter(page, CLIENT);
  await page.goto(`${BASE}/import-export/listings/${listing._id}`, { waitUntil: "networkidle", timeout: 60000 });
  const t = await texte(page);
  if (!/Land Cruiser/.test(t)) throw new Error("fiche annonce export sans le titre — écran : " + t.slice(0, 200));
  ok("client : fiche publique de l'annonce export rendue");
  // 3 bis. Réservation en 3 étapes depuis l'écran (lot 4b), sur l'annonce
  // publiée à l'écran : destination → vos informations → récapitulatif (72 h).
  if (annonceEcran) {
    if (annonceEcran.status !== "approved") attendu(await admin(`/api/import-export/listings/${annonceEcran._id}/status`, { method: "PATCH", body: { status: "approved" } }), 200, "approbation annonce écran");
    await page.goto(`${BASE}/import-export/listings/${annonceEcran._id}`, { waitUntil: "networkidle", timeout: 60000 });
    await clicStable(page.getByRole("button", { name: /Réserver gratuitement/ }));
    await page.getByText("Étape 1 sur 3 — Destination").waitFor({ timeout: 10000 });
    await page.getByPlaceholder("Ex : Maroc, France…").fill("Côte d'Ivoire");
    await page.getByPlaceholder("Ex : Casablanca, Marrakech…").first().fill("Abidjan");
    await clicStable(page.getByRole("button", { name: "Suivant →" }));
    await page.getByTestId("vos-informations-ie").waitFor({ timeout: 10000 });
    await clicStable(page.getByRole("button", { name: "Voir le récapitulatif →" }));
    if (!/72 heures pour confirmer/.test(await page.getByTestId("delai-reponse").innerText())) throw new Error("réservation IE : délai de 72 h absent du récapitulatif");
    await clicStable(page.getByRole("button", { name: /Confirmer la réservation gratuite/ }));
    await page.waitForURL(/\/import-export\/transaction\//, { timeout: 20000 }).catch(async () => { throw new Error("réservation IE : pas de page de suivi — " + (await texte(page)).slice(0, 300)); });
    await page.getByTestId("echeance-reservation").waitFor({ timeout: 15000 }).catch(async () => { throw new Error("suivi IE : échéance des 72 h absente — " + (await texte(page)).slice(0, 300)); });
    ok("client : réservation import-export en 3 étapes, suivi avec l'échéance des 72 h");
  }
  // 3 ter. Demande logistique en 3 étapes depuis l'écran (lot 4c) : quoi et
  // trajet → détails et contact (repris du compte) → récapitulatif → envoi.
  await page.goto(`${BASE}/logistique`, { waitUntil: "networkidle", timeout: 60000 });
  if (!(await page.getByTestId("log-etape").count())) await clicStable(page.getByRole("button", { name: "Nouvelle demande" }));
  await page.getByText("Étape 1 sur 3 — Quoi et trajet").waitFor({ timeout: 10000 });
  await page.locator("#log-dep-pays").selectOption("FR");
  await page.locator("#log-dep-ville").fill("Marseille");
  await page.locator("#log-arr-pays").selectOption("MA");
  await page.locator("#log-arr-ville").fill("Casablanca");
  await page.locator("#log-marque").fill("Peugeot");
  await page.locator("#log-modele").fill("3008");
  await clicStable(page.getByRole("button", { name: "Suivant →" }));
  await page.getByText("Étape 2 sur 3 — Détails et contact").waitFor({ timeout: 10000 });
  if (!(await page.locator("#log-mail").inputValue())) throw new Error("logistique : e-mail du compte non repris à l'étape 2");
  await clicStable(page.getByRole("button", { name: "Voir le récapitulatif →" }));
  const recapLog = await page.getByTestId("recap-logistique").innerText();
  if (!/Marseille[\s\S]*Casablanca/.test(recapLog) || !recapLog.includes("Peugeot 3008")) throw new Error("logistique : récapitulatif incomplet — " + recapLog.slice(0, 300));
  await clicStable(page.getByRole("button", { name: "Envoyer la demande" }));
  await page.waitForURL(/\/logistique\/demandes\/[a-f0-9]{24}/, { timeout: 20000 }).catch(async () => { throw new Error("logistique : pas de page de suivi après envoi — " + (await texte(page)).slice(0, 300)); });
  ok("client : demande logistique en 3 étapes (contact repris du compte), récapitulatif puis suivi");
  attendu(await client("/api/import-export/requests", { method: "POST", body: { firstName: "Client", lastName: "Démo", email: CLIENT, phone: "+2250700000000", serviceType: "import", sourceCountry: "AE", destCountry: "CI", vehicleType: "SUV", vehicleMake: "Toyota", vehicleModel: "Land Cruiser", vehicleYear: ANNEE_RECENTE, budget: 30000, currency: "USD", message: "Je souhaite importer ce véhicule à Abidjan." } }), 201, "demande import/export");
  ok("client : demande d'accompagnement import déposée");
  // Dossier d'import ouvert aussitôt, visible du client (2026-10-07).
  const mesDossiers = attendu(await client("/api/dossiers-import/mes"), 200, "mes dossiers d'import").dossiers || [];
  if (!mesDossiers.some((x) => x.source?.type === "accompagnement" && x.destination?.pays === "CI")) throw new Error("aucun dossier d'import ouvert pour la demande");
  ok(`client : dossier d'import ${mesDossiers[0].reference} ouvert et visible`);
  // 4. Réservation → confirmation → offre → acceptation.
  const resa = attendu(await client("/api/import-export/transactions", { method: "POST", body: { listingId: listing._id, destCountry: "Côte d'Ivoire", destCity: "Abidjan", notes: "Livraison au port d'Abidjan." } }), 201, "réservation");
  const tx = resa.transaction || resa.tx || resa;
  attendu(await partner(`/api/import-export/transactions/${tx._id}/confirm`, { method: "PATCH" }), 200, "confirmation partenaire");
  attendu(await partner(`/api/import-export/transactions/${tx._id}/final-offer`, { method: "POST", body: { vehiclePrice: 25000, exportFees: 1200, shippingCost: 1800, insurance: 300, currency: "USD", estimatedDelay: "45 jours", notes: "CIF Abidjan" } }), 200, "offre finale");
  attendu(await client(`/api/import-export/transactions/${tx._id}/accept-offer`, { method: "PATCH" }), 200, "acceptation offre");
  ok("réservation confirmée → offre finale envoyée → acceptée par le client");
  // 5. Séquestre fermé (décision du 2026-10-30) : le paiement via VIT AUTO est
  //    refusé, l'acheteur règle l'exportateur directement et le déclare, l'exportateur confirme.
  const viaSequestre = await client(`/api/import-export/transactions/${tx._id}/pay`, { method: "POST", body: { method: "virement", transactionRef: "VIR-VERIF-2026-001" } });
  if (viaSequestre.status !== 503) throw new Error(`paiement sous séquestre accepté alors qu'il est fermé : ${viaSequestre.status}`);
  // Règle du 2026-10-31 : conditions acceptées par les DEUX parties → déclaration
  // de l'acheteur → confirmation du vendeur ; tout autre ordre est refusé (409).
  const avantAccord = await client(`/api/import-export/transactions/${tx._id}/reglement-direct`, { method: "POST", body: { reference: "VIR-VERIF-2026-001" } });
  if (avantAccord.status !== 409 || avantAccord.data.code !== "CONDITIONS_NON_ACCEPTEES") throw new Error(`déclaration acceptée sans accord des deux parties : ${avantAccord.status}`);
  const avantDeclaration = await partner(`/api/import-export/transactions/${tx._id}/reglement-direct`, { method: "POST", body: { note: "Virement reçu." } });
  if (avantDeclaration.status !== 409) throw new Error(`réception confirmée avant la déclaration de l'acheteur : ${avantDeclaration.status}`);
  const cond = attendu(await client(`/api/import-export/transactions/${tx._id}/conditions`), 200, "conditions (version 1)");
  if (cond.courante?.version !== 1) throw new Error("aucune version 1 des conditions créée à l'acceptation de l'offre");
  attendu(await client(`/api/import-export/transactions/${tx._id}/conditions/accepter`, { method: "POST", body: { version: 1, hash: cond.courante.hash } }), 201, "conditions acceptées (acheteur)");
  attendu(await partner(`/api/import-export/transactions/${tx._id}/conditions/accepter`, { method: "POST", body: { version: 1, hash: cond.courante.hash } }), 201, "conditions acceptées (vendeur)");
  attendu(await client(`/api/import-export/transactions/${tx._id}/reglement-direct`, { method: "POST", body: { reference: "VIR-VERIF-2026-001" } }), 200, "règlement direct déclaré");
  attendu(await partner(`/api/import-export/transactions/${tx._id}/reglement-direct`, { method: "POST", body: { note: "Virement reçu." } }), 200, "réception confirmée par le vendeur");
  let detail = attendu(await client(`/api/import-export/transactions/${tx._id}`), 200, "détail").transaction;
  if (detail.status !== "preparing") throw new Error(`statut après confirmation ${detail.status}, attendu preparing`);
  if (detail.reglementDirect?.etat !== "payment_confirmed") throw new Error(`état du règlement ${detail.reglementDirect?.etat}, attendu payment_confirmed`);
  ok("séquestre refusé (503) → déclaration refusée sans accord → conditions v1 acceptées par les deux → règlement déclaré → réception confirmée par le vendeur");
  // 6. Documents d'export (rapport d'inspection joint) → expédition → suivi → livraison → clôture.
  const pdf = "data:application/pdf;base64," + Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF").toString("base64");
  attendu(await partner(`/api/import-export/transactions/${tx._id}/documents`, { method: "PATCH", body: { documents: { inspectionDocs: { status: "fourni", url: pdf }, commercialInvoice: { status: "fourni", url: pdf } } } }), 200, "documents");
  attendu(await partner(`/api/import-export/transactions/${tx._id}/ship`, { method: "PATCH", body: { carrier: "CMA CGM", trackingNumber: "CMAU-VERIF-1", shippingType: "maritime", departureDate: dateISO(3), estimatedArrival: dateISO(45) } }), 200, "expédition");
  attendu(await partner(`/api/import-export/transactions/${tx._id}/tracking`, { method: "PATCH", body: { currentStatus: "En mer — Méditerranée", location: "Gibraltar" } }), 200, "suivi");
  const liberation = await admin(`/api/import-export/transactions/${tx._id}/release-funds`, { method: "PATCH" });
  if (liberation.status !== 503) throw new Error(`libération de fonds acceptée alors que VIT AUTO n'en détient aucun : ${liberation.status}`);
  attendu(await client(`/api/import-export/transactions/${tx._id}/deliver`, { method: "PATCH", body: { deliveryNotes: "Véhicule reçu conforme au port d'Abidjan." } }), 200, "livraison confirmée");
  detail = attendu(await client(`/api/import-export/transactions/${tx._id}`), 200, "détail final").transaction;
  if (detail.status !== "completed") throw new Error(`statut final ${detail.status}, attendu completed`);
  const dossierTx = (attendu(await client("/api/dossiers-import/mes"), 200, "dossiers après livraison").dossiers || []).find((x) => x.source?.transaction === tx._id);
  if (!dossierTx) throw new Error("aucun dossier d'import lié à la réservation");
  if (dossierTx.etape !== "livre") throw new Error(`dossier d'import à l'étape ${dossierTx.etape}, attendu livre`);
  ok("dossier d'import lié à la réservation, mené jusqu'à « Livré » par la transaction");
  const recu = await client(`/api/import-export/transactions/${tx._id}/receipt`);
  // Réception déclarée par l'exportateur : attestation de règlement (pas un reçu VIT AUTO).
  if (recu.status !== 200 || !/pdf/.test(recu.raw.headers.get("content-type") || "")) journal.push(`[client] attestation de règlement indisponible : ${recu.status}`);
  ok(`documents joints → expédiée (CMA CGM) → aucune libération de fonds (503) → livrée, clôturée (statut ${detail.status})`);
  // 6 bis. Réclamation (2026-10-31) : ouverte après clôture, elle ne change PAS le statut.
  const reclamation = attendu(await client(`/api/import-export/transactions/${tx._id}/litiges`, { method: "POST", body: { motif: "endommage", description: "Rayure profonde constatée sur la portière arrière." } }), 201, "réclamation ouverte");
  if (!/^VA-LIT-\d{4}-\d{6}$/.test(reclamation.litige?.reference || "")) throw new Error(`référence de réclamation inattendue : ${reclamation.litige?.reference}`);
  const apresReclamation = attendu(await client(`/api/import-export/transactions/${tx._id}`), 200, "détail après réclamation").transaction;
  if (apresReclamation.status !== detail.status) throw new Error(`la réclamation a changé le statut : ${detail.status} → ${apresReclamation.status}`);
  const listeReclamations = attendu(await partner(`/api/import-export/transactions/${tx._id}/litiges`), 200, "réclamations (vendeur)").litiges || [];
  if (!listeReclamations.some((l) => l.reference === reclamation.litige.reference)) throw new Error("réclamation invisible pour le vendeur");
  ok(`réclamation ${reclamation.litige.reference} ouverte par le client, visible du vendeur, statut inchangé (${apresReclamation.status})`);
  // 7. Tableau de bord client IE rendu.
  await page.goto(`${BASE}/import-export/dashboard`, { waitUntil: "networkidle", timeout: 60000 });
  if (!/Land Cruiser|CMAU-VERIF-1|transaction/i.test(await texte(page))) journal.push("[client] tableau de bord import/export sans la transaction");
  else ok("client : la transaction apparaît dans son tableau de bord import/export");
  await ctx.close();
  for (const j of journal) ko(`import/export — ${j}`);

  // 8. Zone Transit : inscription sur invitation seulement, puis travail du
  //    transitaire sur le dossier qui lui est affecté (2026-10-07).
  const sansJeton = await fetch(`${API}/api/transit/inscription`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://vit-auto.com" }, body: JSON.stringify({ jeton: "x".repeat(64), firstName: "A", lastName: "B", password: "Verif-Locale-2026!" }) });
  if (sansJeton.status !== 404) throw new Error(`inscription transit sans invitation : ${sansJeton.status}`);
  const emailPresta = `transit.verif.${Date.now()}@vitauto-fixtures.fr`;
  const inv = attendu(await admin("/api/transit/admin/invitations", { method: "POST", body: { email: emailPresta, raisonSociale: "Transit Abidjan Vérif", types: ["transitaire"], pays: ["CI"] } }), 201, "invitation transit");
  const jeton = new URL(inv.lien, "https://x").searchParams.get("jeton");
  const insc = await fetch(`${API}/api/transit/inscription`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://vit-auto.com" }, body: JSON.stringify({ jeton, firstName: "Koffi", lastName: "Transit", password: "Verif-Locale-2026!" }) });
  if (insc.status !== 201) throw new Error(`inscription transit : ${insc.status}`);
  const presta = await apiAs(emailPresta, "Verif-Locale-2026!");
  const prestaId = (attendu(await presta("/api/auth/me"), 200, "profil prestataire").user || {}).id;
  const dossierCI = (attendu(await client("/api/dossiers-import/mes"), 200, "dossiers client").dossiers || []).find((x) => x.source?.type === "accompagnement");
  attendu(await admin(`/api/transit/admin/dossiers/${dossierCI._id}/prestataires`, { method: "POST", body: { prestataireUserId: prestaId } }), 200, "affectation transitaire");
  const vuPresta = attendu(await presta(`/api/transit/dossiers/${dossierCI._id}`), 200, "dossier côté transitaire").dossier;
  if (vuPresta.pack || vuPresta.devis) throw new Error("le transitaire voit les montants du dossier");
  attendu(await presta(`/api/transit/dossiers/${dossierCI._id}/etape`, { method: "POST", body: { etape: "arrive_port", note: "Navire à quai à Abidjan" } }), 200, "étape posée par le transitaire");
  const apresTransit = attendu(await client(`/api/dossiers-import/${dossierCI._id}`), 200, "dossier après transit").dossier;
  if (apresTransit.etape !== "arrive_port") throw new Error(`étape vue par le client : ${apresTransit.etape}`);
  ok("zone Transit : refus sans invitation → invitation → inscription → affectation → étape « Arrivé au port » vue par le client");
}

// Remplit les champs vides visibles d'une étape de formulaire avec des valeurs
// plausibles (d'après le type et l'indication), coche les cases obligatoires
// et choisit la première option réelle des listes vides. Sert aux assistants
// multi-étapes (publication d'annonce) sans coder chaque champ à la main.
async function remplirEtape(page, valeurs = {}) {
  await page.evaluate((valeurs) => {
    const set = (el, v) => { const proto = el.tagName === "SELECT" ? HTMLSelectElement : el.tagName === "TEXTAREA" ? HTMLTextAreaElement : HTMLInputElement; Object.getOwnPropertyDescriptor(proto.prototype, "value").set.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); };
    const visible = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    for (const el of document.querySelectorAll("input, select, textarea")) {
      if (!visible(el) || el.disabled || el.readOnly) continue;
      const ph = (el.placeholder || el.name || "").toLowerCase();
      const cle = Object.keys(valeurs).find((k) => ph.includes(k.toLowerCase()) || (el.name || "").toLowerCase() === k.toLowerCase());
      if (el.tagName === "SELECT") { if (!el.value && el.options.length > 1) set(el, el.options[1].value); continue; }
      if (el.type === "checkbox") { if (el.required && !el.checked) el.click(); continue; }
      if (["radio", "file", "hidden", "submit", "button"].includes(el.type)) continue;
      if (el.value) continue;
      if (cle) { set(el, String(valeurs[cle])); continue; }
      if (el.type === "number") set(el, /ann[ée]e/.test(ph) ? String(ANNEE_RECENTE) : /km|kilom/.test(ph) ? "45000" : "100");
      else if (el.type === "tel") set(el, "+212600000101");
      else if (el.type === "email") set(el, "partenaire1@vitauto-fixtures.fr");
      else if (el.type === "date") set(el, "2027-01-15");
      else set(el, /ville|city/.test(ph) ? "Casablanca" : /adresse|rue/.test(ph) ? "12 rue des Parcs, Casablanca" : /prénom|prenom/.test(ph) ? "Atlas" : /^nom|nom de famille|nom \*/.test(ph) ? "Location" : "Vérification locale");
    }
  }, valeurs);
}

// ── PARTENAIRE : publication d'une annonce depuis l'assistant, approbation admin, visibilité, secteurs, PMS, import de flotte ──
async function partenaire(browser) {
  const journal = [];
  const partner = await apiAs(PARTNER), admin = await apiAs(ADMIN_ID, ADMIN_PWD), client = await apiAs(CLIENT);
  // 0. Secteurs : le partenaire semé n'en déclare aucun (compte historique).
  //    Il demande « Location », l'admin l'accorde — c'est le parcours réel d'un
  //    ancien compte — puis on vérifie que le cumul d'un second secteur est
  //    refusé sur le plan gratuit (PLAN_REQUIS), et accepté une fois abonné.
  const avant = attendu(await partner("/api/partner-sectors/me"), 200, "mes secteurs");
  if (!avant.secteurs.some((x) => x.secteur === "loueur")) {
    const dem = attendu(await partner("/api/partner-sectors/requests", { method: "POST", body: { secteur: "loueur", motif: "Vérification locale : parc de location" } }), 201, "demande secteur Location");
    attendu(await admin(`/api/partner-sectors/admin/requests/${dem.demande._id}`, { method: "PATCH", body: { decision: "approve" } }), 200, "approbation Location");
    ok("secteurs : « Location » demandé puis accordé par l'admin (compte sans secteur déclaré)");
  }
  // ⚠️ Le partenaire semé porte désormais un abonnement Business RÉEL (voir
  // server/scripts/apiLocale.mjs) : depuis que le verrou des outils est actif
  // (2026-09-27), un compte sans palier ne peut plus rien exercer, et le
  // parcours PMS plus bas serait refusé. Le cumul de secteurs DOIT donc lui
  // être accordé — c'est précisément ce que son plan achète.
  // Idempotent comme le reste du script : la base locale persiste entre deux
  // exécutions, et une demande déjà déposée (409 DEMANDE_EN_COURS) prouve la
  // même chose qu'une demande acceptée — le palier n'a pas refusé le cumul.
  const cumul = await partner("/api/partner-sectors/requests", { method: "POST", body: { secteur: "vendeur", motif: "Vérification locale" } });
  if (!(cumul.status === 201 || cumul.data?.code === "DEMANDE_EN_COURS")) {
    throw new Error(`cumul sur plan Business : attendu 201 ou DEMANDE_EN_COURS, obtenu ${cumul.status} ${JSON.stringify(cumul.data).slice(0, 120)}`);
  }
  ok("secteurs : un second secteur n'est pas refusé au plan Business");

  // Et le refus, lui, se vérifie sur un compte RÉELLEMENT gratuit — inscrit à
  // l'instant. Le vérifier sur un abonné ne prouverait rien.
  const emailGratuit = `partenaire-gratuit-${DECALAGE}-${Date.now()}@vitauto-fixtures.fr`;
  const inscritGratuit = await fetch(`${API}/api/auth/register`, {
    method: "POST", headers: { "Content-Type": "application/json", Origin: "https://vit-auto.com" },
    body: JSON.stringify({ firstName: "Partenaire", lastName: "Gratuit", email: emailGratuit, password: "Verif-Locale-2026!",
      phone: `+2250702${String(100000 + (DECALAGE * 71) % 900000)}`, role: "partenaire", country: "CI", birthDate: "1990-04-04",
      // Un partenaire déclare son activité et son type de compte à
      // l'inscription (« Activité et type de compte requis pour un partenaire »).
      activity: "loueur", entityType: "particulier", consentements: { cgu: true, transfert: true } }),
  });
  if (![200, 201].includes(inscritGratuit.status)) throw new Error(`inscription partenaire gratuit : ${inscritGratuit.status}`);
  const gratuit = await apiAs(emailGratuit, "Verif-Locale-2026!");
  // L'activité déclarée à l'inscription DONNE déjà le premier secteur : le
  // demander à nouveau rendrait 409. On enchaîne donc sur le second.
  const second = await gratuit("/api/partner-sectors/requests", { method: "POST", body: { secteur: "vendeur", motif: "Vérification locale" } });
  if (!(second.status === 403 && second.data.code === "PLAN_REQUIS")) throw new Error(`cumul sur plan gratuit : attendu 403 PLAN_REQUIS, obtenu ${second.status} ${JSON.stringify(second.data).slice(0, 120)}`);
  ok("secteurs : un second secteur est refusé à un compte RÉELLEMENT gratuit (PLAN_REQUIS)");

  // Le verrou des outils, sur ce même compte gratuit : un outil vendu doit être
  // refusé, et le refus doit nommer le palier — règle entrée en vigueur le
  // 2026-09-27, vérifiée ici de bout en bout. Depuis le 2026-12-08 (décision
  // de l'exploitant), les outils sont ROUVERTS à tous jusqu'au 31/03/2027 :
  // le résultat attendu dépend donc de la date (FIN_IMMUNITE_OUTILS).
  const outilFerme = await gratuit("/api/pms/leads", { method: "POST", body: { firstName: "Test", lastName: "Verrou", phone: "+2250700000000" } });
  if (new Date() < FIN_IMMUNITE_OUTILS) {
    if (![200, 201].includes(outilFerme.status)) throw new Error(`outils ouverts jusqu'au ${FIN_IMMUNITE_OUTILS.toISOString().slice(0, 10)} : attendu 201, obtenu ${outilFerme.status} ${JSON.stringify(outilFerme.data).slice(0, 120)}`);
    ok(`outils : ouverts à un compte gratuit jusqu'au ${FIN_IMMUNITE_OUTILS.toISOString().slice(0, 10)} (décision du 2026-12-08)`);
  } else {
    if (!(outilFerme.status === 403 && outilFerme.data.code === "PLAN_REQUIS")) throw new Error(`outil verrouillé : attendu 403 PLAN_REQUIS, obtenu ${outilFerme.status} ${JSON.stringify(outilFerme.data).slice(0, 120)}`);
    ok("outils : un outil d'abonnement est refusé à un compte gratuit, avec le palier nommé");
  }
  const { ctx, page } = await contexte(browser, "partenaire", journal);
  await connecter(page, PARTNER);
  // 1. Assistant de publication (4 étapes depuis le 2026-12-22), annonce de
  // location : le véhicule (identité résumée, type replié ou à choisir) →
  // bon à savoir → prix et disponibilité → photos et aperçu.
  const titre = `Peugeot 3008 vérif ${DECALAGE}`;
  await page.goto(`${BASE}/vendor`, { waitUntil: "networkidle", timeout: 60000 });
  await page.getByRole("heading", { name: /Publier une annonce/ }).waitFor({ timeout: 30000 });
  for (let etape = 1; etape <= 4; etape++) {
    if (etape === 1) {
      // Compte multi-secteurs : le choix du type s'affiche ; loueur seul : déjà choisi.
      const choixLocation = page.getByRole("button", { name: /Location de véhicule/ }).first();
      if (await choixLocation.isVisible().catch(() => false)) { await choixLocation.click(); await page.waitForTimeout(300); }
      // Coordonnées incomplètes : le résumé propose « Compléter », qui ouvre les champs.
      const completer = page.getByRole("button", { name: "Compléter" }).first();
      if (await completer.isVisible().catch(() => false)) { await completer.click(); await page.waitForTimeout(300); }
    }
    if (etape === 4) {
      const fichiers = page.locator("input[type=file]");
      for (let i = 0; i < Math.min(2, await fichiers.count()); i++) await fichiers.nth(i).setInputFiles([{ name: "photo-1.png", mimeType: "image/png", buffer: PNG }, { name: "photo-2.png", mimeType: "image/png", buffer: PNG }]).catch(() => {});
      await page.waitForTimeout(800);
    }
    // Fiche location complète (2026-12-12) : kilométrage, assurance et
    // livraison sont des choix obligatoires (boutons radio, ignorés par remplirEtape).
    const choixObligatoires = { 2: ["Illimité", "Incluse dans le prix"], 3: ["Retrait en agence uniquement"] }[etape];
    if (choixObligatoires) {
      for (const libelle of choixObligatoires) {
        await page.locator("label", { hasText: libelle }).first().click().catch(() => {});
      }
    }
    await remplirEtape(page, { "permisAnneesMin": "2", "BMW X5": titre, "Toyota": "Peugeot", "Hilux": `3008 V${DECALAGE}`, "45000": "60", "50000": "60", "28000": "60", "Rue 10": "12 rue des Parcs, Casablanca", "Dakar": "Casablanca", "Grand Dakar": "Casablanca", "kilométrage": "Kilométrage 200 km/jour inclus", "Noir": "Gris" });
    if (etape === 4) {
      for (const c of await page.locator("input[type=checkbox]").all()) { if (await c.isVisible() && !(await c.isChecked())) await c.check().catch(() => {}); }
      await clicStable(page.getByRole("button", { name: /Publier l'annonce/ }));
      break;
    }
    const avantClic = (await texte(page)).slice(0, 120);
    await clicStable(page.getByRole("button", { name: /Suivant/ }).first());
    await page.waitForTimeout(600);
    const toast = await page.evaluate(() => [...document.querySelectorAll("[role=alert], [class*=toast]")].map((e) => e.innerText).join(" | ").slice(0, 200));
    if (/obligatoire|requis|invalide|veuillez|manquant/i.test(toast)) throw new Error(`étape ${etape} refusée : ${toast} — écran : ${avantClic}`);
  }
  // La publication confirme SUR PLACE, sans redirection : « approuvée et
  // publiée » (annonce complète, publication directe depuis le 23/12/2026) ou
  // « en cours d'examen » (incomplète, en attente d'un administrateur).
  await page.getByText(/en cours d'examen|approuvée et publiée|Annonce publiée|soumise/i).first().waitFor({ timeout: 45000 }).catch(async () => {
    const toast = await page.evaluate(() => [...document.querySelectorAll("[role=alert], [class*=toast]")].map((e) => e.innerText).join(" | ").slice(0, 200));
    throw new Error("pas de confirmation de publication — toast : " + toast + " — réponses : " + journal.join(" ; ").slice(0, 300) + " — écran : " + (await texte(page)).slice(0, 200));
  });
  const miens = (await partner("/api/vehicles/mine")).data;
  const veh = (miens.vehicles || miens).find((v) => v.title === titre);
  if (!veh) throw new Error("annonce publiée absente de « mes annonces »");
  // Partenaire vérifié + annonce complète : en ligne tout de suite (23/12/2026).
  if (veh.status !== "approved") throw new Error(`statut après publication ${veh.status}, attendu approved (publication directe d'une annonce complète)`);
  ok(`partenaire : annonce « ${titre} » publiée depuis l'assistant (4 étapes) → en ligne directement`);
  // 2. L'admin garde la main : l'approbation reste possible et sans effet de bord.
  attendu(await admin(`/api/vehicles/${veh._id}/status`, { method: "PATCH", body: { status: "approved" } }), 200, "approbation admin");
  const fiche = attendu(await client(`/api/vehicles/${veh._id}`), 200, "fiche publique");
  if ((fiche.vehicle || fiche).status !== "approved") throw new Error("fiche non approuvée");
  await page.goto(`${BASE}/vehicle/${veh._id}`, { waitUntil: "networkidle", timeout: 60000 });
  if (!(await texte(page)).includes("3008")) throw new Error("fiche véhicule publique sans le titre");
  ok("admin : approuvée → fiche publique rendue");
  // 4. PMS : lead, devis, showroom publié → page publique.
  const lead = attendu(await partner("/api/pms/leads", { method: "POST", body: { buyer: { name: "Prospect Vérif", phone: "+2250700000001", email: "prospect@vitauto-fixtures.fr", country: "CI" }, vehicle: { make: "Peugeot", model: "3008", conditions: "occasion" }, source: "website", status: "nouveau" } }), 201, "lead PMS");
  const leadId = (lead.lead || lead)._id;
  attendu(await partner(`/api/pms/leads/${leadId}/followup`, { method: "POST", body: { note: "Rappel prévu demain", method: "phone", outcome: "à rappeler", nextAction: dateISO(1) } }), 200, "relance lead");
  const devis = await partner("/api/pms/quotes", { method: "POST", body: { leadId, buyer: { name: "Prospect Vérif", email: "prospect@vitauto-fixtures.fr", country: "CI" }, lines: [{ description: "Location 3008 — 30 jours", quantity: 30, unitPrice: 60, category: "vehicule" }], currency: "USD", incoterm: "DAP", validityDays: 15 } });
  if (![200, 201].includes(devis.status)) throw new Error(`devis : ${devis.status} ${JSON.stringify(devis.data).slice(0, 140)}`);
  const quoteId = (devis.data.quote || devis.data)._id;
  attendu(await partner(`/api/pms/quotes/${quoteId}/send`, { method: "POST" }), 200, "envoi devis");
  ok("PMS : lead créé, relancé, devis émis et envoyé");
  const showroom = await partner("/api/pms/showroom/me", { method: "PUT", body: { companyName: "Atlas Location", tagline: "Location premium à Casablanca", description: "Flotte récente, livraison à l'aéroport.", city: "Casablanca", country: "MA" } });
  if (![200, 201].includes(showroom.status)) throw new Error(`showroom : ${showroom.status} ${JSON.stringify(showroom.data).slice(0, 140)}`);
  const pub = attendu(await partner("/api/pms/showroom/me/publish", { method: "POST" }), 200, "publication showroom");
  const slug = (pub.showroom || pub).slug || (showroom.data.showroom || showroom.data).slug;
  if (!slug) throw new Error("showroom publié sans slug");
  await page.goto(`${BASE}/showroom/${slug}`, { waitUntil: "networkidle", timeout: 60000 });
  if (!/Atlas Location/.test(await texte(page))) throw new Error("page showroom publique sans le nom — écran : " + (await texte(page)).slice(0, 200));
  ok(`PMS : showroom publié → /showroom/${slug} rendu`);
  // 5. Import de flotte : aperçu puis import d'un fichier CSV de deux lignes.
  const csv = "titre,marque,modele,annee,type,prix_jour,ville\nRenault Captur vérif,Renault,Captur,2022,location,40,Casablanca\nDacia Logan vérif,Dacia,Logan,2020,location,25,Marrakech";
  const apercu = await partner("/api/vehicles/import/preview", { method: "POST", body: { source: "csv", fileName: "flotte.csv", fileBase64: Buffer.from(csv).toString("base64"), targetType: "vehicle" } });
  if (![200, 201].includes(apercu.status)) journal.push(`[partenaire] aperçu import de flotte : ${apercu.status} ${JSON.stringify(apercu.data).slice(0, 160)}`);
  else {
    const lignes = apercu.data.rows || apercu.data.preview || apercu.data.items || apercu.data.vehicles || [];
    ok(`import de flotte : aperçu CSV accepté (${lignes.length || apercu.data.total || "?"} lignes, ${JSON.stringify(apercu.data).slice(0, 80)}…)`);
  }
  // 6. Tableau de bord partenaire : l'annonce et le calendrier se rendent.
  await page.goto(`${BASE}/vendor/dashboard?tab=annonces`, { waitUntil: "networkidle", timeout: 60000 });
  await page.getByText(/3008/).first().waitFor({ timeout: 15000 }).catch(() => journal.push("[partenaire] onglet Annonces sans la nouvelle annonce"));
  await page.goto(`${BASE}/vendor/dashboard?tab=calendrier`, { waitUntil: "networkidle", timeout: 60000 });
  await ctx.close();
  for (const j of journal) ko(`partenaire — ${j}`);
}

// ── CLIENT : inscription, favoris, panier, profil, notifications, chat, KYC, fidélité ──
async function compteClient(browser) {
  const journal = [];
  const client = await apiAs(CLIENT), partner = await apiAs(PARTNER);
  const { ctx, page } = await contexte(browser, "client", journal);
  // 1. Inscription depuis le site. Lot B (21/12/2026) : le client n'attend
  // plus sur l'écran du code — il arrive dans son espace et saisit le code à
  // sa première transaction (fenêtre ConfirmerContact).
  const email = `verif-${DECALAGE}-${Date.now()}@vitauto-fixtures.fr`;
  await page.goto(`${BASE}/register`, { waitUntil: "networkidle", timeout: 60000 });
  await page.fill("#register-firstName", "Awa"); await page.fill("#register-lastName", "Koné");
  const pays = page.locator("#register-country"); if (await pays.count()) await pays.selectOption("CI").catch(() => {});
  await page.fill("#register-email", email);
  // Téléphone facultatif replié derrière un lien (lot B).
  if (!(await page.locator("#register-phone").isVisible().catch(() => false))) await page.getByRole("button", { name: /Ajouter mon téléphone/ }).click();
  await page.fill("#register-phone", `+2250700${String(100000 + (DECALAGE * 37) % 900000)}`);
  await page.fill("#register-password", "Verif-Locale-2026!");
  for (const c of await page.locator("input[type=checkbox]").all()) { if (await c.isVisible() && !(await c.isChecked())) await c.check().catch(() => {}); }
  await page.locator("button[type=submit]").first().click();
  // Production comme pile locale : le client arrive sur son tableau de bord,
  // jamais sur l'écran du code (réservé aux partenaires).
  await page.waitForURL(/dashboard/, { timeout: 30000 }).catch(async () => {
    const toast = await page.evaluate(() => [...document.querySelectorAll("[role=alert], [class*=toast], [class*=err]")].map((e) => e.innerText).join(" | ").slice(0, 200));
    throw new Error("inscription client : tableau de bord non atteint — " + toast + " — réponses : " + journal.join(" ; ").slice(0, 200));
  });
  if (await page.locator("#register-code").isVisible().catch(() => false)) throw new Error("inscription client : l'écran du code bloque encore le client");
  ok("client : inscription depuis le site → tableau de bord ouvert sans attendre le code (demandé à la 1re transaction)");
  // 2. Compte client semé : favoris, panier, profil, notifications, chat, fidélité.
  await connecter(page, CLIENT);
  const cat = (await client("/api/vehicles?limit=5&type=location")).data;
  const veh = (cat.vehicles || [])[0]; if (!veh) throw new Error("aucun véhicule au catalogue");
  attendu(await client("/api/favorites", { method: "POST", body: { itemType: "vehicle", itemId: veh._id } }), [200, 201], "ajout favori");
  let favs = attendu(await client("/api/favorites"), 200, "favoris");
  if (!(favs.favorites || favs).some((f) => String(f.item?._id || f.itemId?._id || f.itemId) === String(veh._id))) throw new Error("favori absent après ajout");
  await page.goto(`${BASE}/favorites`, { waitUntil: "networkidle", timeout: 60000 });
  await page.getByText(new RegExp(veh.marque || veh.title.split(" ")[0])).first().waitFor({ timeout: 15000 }).catch(() => journal.push("[client] page Favoris sans le véhicule ajouté"));
  attendu(await client(`/api/favorites/vehicle/${veh._id}`, { method: "DELETE" }), 200, "retrait favori");
  ok("client : favori ajouté (visible sur /favorites) puis retiré");
  // Panier (localStorage) : ajout depuis la fiche véhicule, page panier rendue.
  await page.goto(`${BASE}/vehicle/${veh._id}`, { waitUntil: "networkidle", timeout: 60000 });
  const panier = page.getByRole("button", { name: /panier/i }).first();
  if (await panier.isVisible().catch(() => false)) {
    await panier.click(); await page.waitForTimeout(600);
    await page.goto(`${BASE}/cart`, { waitUntil: "networkidle", timeout: 60000 });
    if (!(await texte(page)).includes(veh.marque || veh.title.split(" ")[0])) journal.push("[client] panier sans le véhicule ajouté");
    else ok("client : véhicule ajouté au panier, page Panier rendue");
  }
  // Profil : modification du téléphone et de l'adresse depuis la page.
  await page.goto(`${BASE}/profile`, { waitUntil: "networkidle", timeout: 60000 });
  const tel = page.locator("input[type=tel]").first(); await tel.waitFor({ timeout: 15000 });
  await tel.fill("+2250701020304");
  const adresse = page.locator("input[placeholder*='adresse' i]").first(); if (await adresse.count()) await adresse.fill("Cocody, Riviera 3, Abidjan");
  await page.locator("button[type=submit]").first().click(); await page.waitForTimeout(1500);
  const moi = attendu(await client("/api/users/me"), 200, "mon profil");
  const u = moi.user || moi;
  if (u.phone !== "+2250701020304") throw new Error(`téléphone non enregistré (${u.phone})`);
  ok("client : profil modifié depuis la page (téléphone, adresse) et relu depuis l'API");
  // Notifications : liste, marquage lu.
  const notifs = attendu(await client("/api/notifications"), 200, "notifications");
  const liste = notifs.notifications || notifs;
  if (liste.length) attendu(await client(`/api/notifications/${liste[0]._id}/read`, { method: "PATCH" }), 200, "notification lue");
  attendu(await client("/api/notifications/read-all", { method: "PATCH" }), 200, "tout marquer lu");
  ok(`client : ${liste.length} notification(s), marquage lu`);
  // Chat client ↔ partenaire depuis une réservation, puis support.
  const mine = (await client("/api/bookings/mine")).data;
  const b = (mine.bookings || mine).find((x) => x.type === "location");
  if (b) {
    const chat = attendu(await client("/api/chats", { method: "POST", body: { type: "client_partner", bookingId: b._id } }), 200, "chat réservation");
    const chatId = (chat.chat || chat)._id;
    attendu(await client(`/api/chats/${chatId}`, { method: "POST", body: { content: "Bonjour, le véhicule sera-t-il disponible à 9 h ?" } }), [200, 201], "message client");
    attendu(await partner(`/api/chats/${chatId}`, { method: "POST", body: { content: "Oui, à 9 h à l'agence." } }), [200, 201], "réponse partenaire");
    const msgs = attendu(await client(`/api/chats/${chatId}`), 200, "messages");
    if ((msgs.messages || msgs).length < 2) throw new Error("échange incomplet dans le chat");
    ok("client ↔ partenaire : chat ouvert depuis la réservation, deux messages échangés");
  }
  const support = attendu(await client("/api/chats", { method: "POST", body: { type: "client_support" } }), 200, "chat support");
  attendu(await client(`/api/chats/${(support.chat || support)._id}`, { method: "POST", body: { content: "Question sur ma facture." } }), [200, 201], "message support");
  ok("client : chat support ouvert et message envoyé");
  // Fidélité et KYC.
  const fid = attendu(await client("/api/loyalty/me"), 200, "fidélité");
  ok(`client : fidélité lue (${fid.points ?? fid.loyalty?.points ?? "?"} points, palier ${fid.tier?.label ?? fid.tier?.key ?? "?"})`);
  await page.goto(`${BASE}/loyalty`, { waitUntil: "networkidle", timeout: 60000 });
  await page.goto(`${BASE}/kyc`, { waitUntil: "networkidle", timeout: 60000 });
  if (!/identité/i.test(await texte(page))) journal.push("[client] page KYC vide");
  await ctx.close();
  for (const j of journal) ko(`client — ${j}`);
}

// ── VISITEUR et client NON VÉRIFIÉ : chaque page dynamique se rend sans page de secours ──
// La garde visitait ces pages connectée en admin ; la réservation d'un
// chauffeur plantait pour tout visiteur (2026-09-15, production). Ici : les
// mêmes pages hors connexion, puis avec un client tout juste inscrit (KYC
// EN_ATTENTE) — le profil de la majorité des vrais utilisateurs.
async function visiteur(browser) {
  const journal = [];
  const client = await apiAs(CLIENT);
  const api = async (chemin) => (await fetch(`${API}${chemin}`)).json().catch(() => ({}));
  const veh = ((await api("/api/vehicles?limit=1")).vehicles || [])[0];
  const drv = ((await api("/api/drivers")) || [])[0];
  // Tableau (activityController.getActivities) : lu `.activities`, il
  // valait toujours undefined et /activity-booking n'était jamais visité.
  const act = ((a) => (Array.isArray(a) ? a : a.activities || []))(await api("/api/activities"))[0];
  const ie = (((await api("/api/import-export/listings")).listings) || [])[0];
  const showroom = (((await api("/api/pms/showrooms")).showrooms) || [])[0];
  const pages = [
    veh && `/vehicle/${veh._id}`, veh && `/booking/${veh._id}`,
    drv && `/driver-booking/${drv._id}`, drv && `/driver-employment/${drv._id}`,
    act && `/activity-booking/${act._id}`,
    ie && `/import-export/listings/${ie._id}`,
    showroom && `/showroom/${showroom.slug}`,
    veh?.owner && `/partner/${veh.owner._id || veh.owner}`,
    "/activites/casablanca", "/pieces-detachees/bosch", "/location-voiture/casablanca",
    "/catalogue?mode=Chauffeur", "/catalogue?mode=Autres", "/catalogue?mode=Pieces", "/catalogue?mode=Acheter",
  ].filter(Boolean);
  // Client non vérifié : inscrit à l'instant par l'API (hors prod, e-mail vérifié d'office).
  const email = `visiteur-${DECALAGE}-${Date.now()}@vitauto-fixtures.fr`;
  const inscription = await fetch(`${API}/api/auth/register`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://vit-auto.com" }, body: JSON.stringify({ firstName: "Nouveau", lastName: "Client", email, password: "Verif-Locale-2026!", phone: `+2250701${String(100000 + (DECALAGE * 53) % 900000)}`, role: "client", country: "CI", birthDate: "1995-03-03", consentements: { cgu: true, transfert: true } }) });
  if (![200, 201].includes(inscription.status)) throw new Error(`inscription API : ${inscription.status} ${(await inscription.text()).slice(0, 120)}`);
  for (const [role, id] of [["visiteur", null], ["client non vérifié", email]]) {
    const { ctx, page } = await contexte(browser, role, journal);
    if (id) await connecter(page, id, "Verif-Locale-2026!");
    let rendues = 0;
    for (const chemin of pages) {
      await page.goto(`${BASE}${chemin}`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
      await page.waitForTimeout(1200);
      const t = await texte(page);
      if (/Une erreur s'est produite/.test(t)) {
        await page.getByText(/Détails techniques/).click().catch(() => {});
        const detail = await page.evaluate(() => (document.querySelector("details")?.innerText || "").replace(/\s+/g, " ").slice(0, 160));
        journal.push(`[${role}] page de secours sur ${chemin} — ${detail}`);
      } else if (t.trim().length < 80) journal.push(`[${role}] page vide sur ${chemin}`);
      else {
        rendues++;
        // Écran propre à 390 px (lot 5) : débordement, cible recouverte, message en double…
        for (const a of await controlerEcran(page, `${role} ${chemin}`)) journal.push(a);
      }
    }
    ok(`${role} : ${rendues}/${pages.length} pages dynamiques rendues sans page de secours`);
    await ctx.close();
  }
  // Passe ORDINATEUR (25/12/2026) : le contrôle ne tournait qu'à 390 px, et le
  // bouton « ↑ » caché sous la bulle de discussion (visible au-delà de 900 px
  // seulement, après défilement) n'était vu par aucune garde.
  // Pages CONNECTÉES aussi (26/12/2026) : tableau de bord, Mon compte, formule.
  for (const [profil, id, chemins] of [
    ["visiteur", null, ["/", "/catalogue", "/plans", "/partenaires", "/faq", "/import-export"]],
    ["client", CLIENT, ["/dashboard", "/profile", "/favorites"]],
    ["partenaire", PARTNER, ["/vendor/dashboard", "/vendor/dashboard?tab=annonces", "/profile", "/profile?onglet=formule"]],
  ]) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "fr-FR" });
    await ctx.addInitScript(() => { try { sessionStorage.setItem("vit_splash_shown", "1"); } catch {} });
    const page = await ctx.newPage();
    if (id) await connecter(page, id);
    for (const chemin of chemins) {
      await page.goto(`${BASE}${chemin}`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
      await page.waitForTimeout(1000);
      for (const a of await controlerEcran(page, `ordinateur ${profil} ${chemin}`)) journal.push(a);
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight / 2));
      await page.waitForTimeout(500);
      for (const a of await controlerEcran(page, `ordinateur ${profil} ${chemin} (défilé)`)) journal.push(a);
    }
    ok(`ordinateur 1280 px (${profil}) : ${chemins.length} pages contrôlées en haut et après défilement`);
    await ctx.close();
  }
  for (const j of journal) ko(`visiteur — ${j}`);
}

const PARCOURS = [
  ["Location — réservation, prolongation, clôture, avis", "location", location],
  ["Loisirs — réservation, séance, clôture", "loisirs", loisirs],
  ["Import/Export — du profil importateur aux fonds libérés", "ie", importExport],
  ["Partenaire — publication, approbation, secteurs, PMS, import de flotte", "partenaire", partenaire],
  ["Client — inscription, favoris, panier, profil, notifications, chat, fidélité, KYC", "client", compteClient],
  ["Visiteur et client non vérifié — pages dynamiques sans page de secours", "visiteur", visiteur],
];
const browser = await chromium.launch({ executablePath: EXE, headless: true });
for (const [nom, cle, fn] of PARCOURS) {
  if (SEULEMENT && !SEULEMENT.includes(cle)) continue;
  console.log(`── ${nom} ──`);
  try { await fn(browser); } catch (err) { ko(`${nom} : ${err.message}`); }
}
await browser.close();
console.log(anomalies.length ? `\n✗ ${anomalies.length} anomalie(s).` : "\n✓ Parcours de service aboutis.");
process.exit(anomalies.length ? 1 : 0);
