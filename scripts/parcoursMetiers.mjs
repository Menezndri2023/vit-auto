// ── Parcours par MÉTIER, bout en bout (2026-12-11) ─────────────────────────
//
// Complète parcoursCritiques.mjs et parcoursServices.mjs par ce qu'ils ne
// couvraient pas (audit global du 11/12) :
//   1. INSCRIPTION partenaire depuis le site pour chacun des six métiers :
//      page d'arrivée, onglets et libellés de l'espace, lien « Publier » du
//      métier, et dossier Founding Partner (parcours de TOUS les partenaires) ;
//   2. FINANCEMENT (crédit, leasing) : page client, demande, décision admin,
//      refus serveur sur un véhicule qui ne le propose pas ;
//   3. ASSURANCE : demande client, décision admin avec prime ;
//   4. PUBLICATION d'une activité de loisirs : en attente → validée par
//      l'admin → visible au catalogue.
// Même pile locale que la garde (apiLocale.mjs + servirAvecCsp.mjs).
//
//   node scripts/parcoursMetiers.mjs [http://localhost:4180] [--seulement inscriptions,financement,…]
import { chromium } from "playwright-core";
import { readdirSync, existsSync } from "fs";
import { join } from "path";
import { homedir } from "os";
import { controlerEcran, doubleAppui } from "./controleEcran.mjs";

const racine = join(homedir(), "Library", "Caches", "ms-playwright");
const dossier = readdirSync(racine).filter((x) => x.startsWith("chromium-")).sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]))[0];
const EXE = process.env.CHROMIUM_PATH || ["chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing", "chrome-mac/Chromium.app/Contents/MacOS/Chromium"].map((r) => join(racine, dossier, r)).find(existsSync);
const BASE = process.argv.find((a) => a.startsWith("http")) || "http://localhost:4180";
const API = process.env.API_LOCALE_URL || "http://localhost:5001";
const idxSeul = process.argv.indexOf("--seulement");
const SEULEMENT = idxSeul !== -1 ? process.argv[idxSeul + 1].split(",") : null;
const PWD = process.env.VERIF_SEME_PWD, CLIENT = process.env.VERIF_CLIENT_ID, PARTNER = process.env.VERIF_PARTNER_ID, ADMIN_ID = process.env.VERIF_ADMIN_ID, ADMIN_PWD = process.env.VERIF_ADMIN_PWD;
if (!PWD || !CLIENT || !PARTNER || !ADMIN_ID || !ADMIN_PWD) { console.error("VERIF_CLIENT_ID / VERIF_PARTNER_ID / VERIF_SEME_PWD / VERIF_ADMIN_ID / VERIF_ADMIN_PWD requis (apiLocale les publie)"); process.exit(2); }

const anomalies = [];
const ok = (m) => console.log(`✓ ${m}`);
const ko = (m) => { anomalies.push(m); console.log(`✗ ${m}`); };
const UNIQUE = `${Date.now()}`.slice(-7);
const MDP = "Verif-Locale-2026!";

async function session(token) {
  return async (path, { method = "GET", body } = {}) => {
    const res = await fetch(`${API}${path}`, { method, headers: { "Content-Type": "application/json", Origin: "https://vit-auto.com", Authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
}
async function apiAs(id, pwd = PWD) {
  const r = await fetch(`${API}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://vit-auto.com" }, body: JSON.stringify({ identifier: id, password: pwd }) });
  const d = await r.json().catch(() => ({}));
  if (!d.token) throw new Error(`connexion ${id} impossible (${r.status})`);
  return session(d.token);
}
const attendu = (r, statut, quoi) => { const bon = Array.isArray(statut) ? statut.includes(r.status) : r.status === statut; if (!bon) throw new Error(`${quoi} : ${r.status} ${JSON.stringify(r.data).slice(0, 160)}`); return r.data; };
const erreurTierce = (e) => /accounts\.google\.com|gsi\/|apis\.google\.com/.test(String(e?.stack || "")) || /^gis is not defined/.test(String(e?.message || e || ""));
const texte = (page) => page.evaluate(() => document.body.innerText.replace(/\s+/g, " "));

async function contexte(browser, nom, journal) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "fr-FR" });
  await ctx.addInitScript(() => { try { sessionStorage.setItem("vit_splash_shown", "1"); } catch {} });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => { if (!erreurTierce(e)) journal.push(`[${nom}] pageerror: ${e.message.slice(0, 160)}`); });
  page.on("response", async (r) => {
    if (r.status() >= 500 && r.url().startsWith(BASE)) journal.push(`[${nom}] HTTP ${r.status()} ${r.request().method()} ${r.url().replace(BASE, "")}`);
  });
  return { ctx, page };
}
async function pageSaine(page, chemin, nom, journal) {
  await page.goto(`${BASE}${chemin}`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(800);
  const t = await texte(page);
  if (/Une erreur s'est produite/.test(t)) { journal.push(`[${nom}] page de secours sur ${chemin}`); return ""; }
  // Écran propre à 390 px (lot 5) : débordement, cible recouverte, fenêtre
  // sous la barre du bas, frise chevauchée, message en double, « undefined ».
  for (const a of await controlerEcran(page, `${nom} ${chemin}`)) journal.push(a);
  return t;
}

// ── 1. Inscription de chaque métier ─────────────────────────────────────────
const METIERS = [
  // [activité, entité, page d'arrivée, libellé d'onglet propre au métier, lien « Publier »]
  // Lot C (21/12/2026) : tous arrivent sur leur espace (carte « Démarrer »).
  ["loueur",      "particulier", "/vendor/dashboard", "Ma flotte",        "/vendor"],
  ["vendeur",     "particulier", "/vendor/dashboard", "Demandes d'essai", "/vendor"],
  ["exportateur", "particulier", "/vendor/dashboard", "Annonces export",  "/importer-dashboard"],
  ["chauffeur",   "particulier", "/vendor/dashboard", "Missions",         "/vendor?type=chauffeur"],
  ["loisirs",     "particulier", "/vendor/dashboard", "Mes activités",    "/vendor/submit-activity"],
  ["pieces",      "entreprise",  "/vendor/dashboard", "Mon catalogue",    "/vendor/submit-part"],
];

async function inscriptions(browser) {
  for (const [i, [activite, entite, arrivee, libelle, publier]] of METIERS.entries()) {
    const journal = [];
    const nom = `inscription ${activite}`;
    const { ctx, page } = await contexte(browser, nom, journal);
    try {
      await page.goto(`${BASE}/register?role=partenaire`, { waitUntil: "networkidle", timeout: 60000 });
      await page.locator("#register-activity").waitFor({ timeout: 20000 });
      await page.selectOption("#register-activity", activite);
      await page.selectOption("#register-entityType", entite);
      // Inscription allégée (2026-12-14) : ni registre, ni date de naissance, ni
      // confirmation du mot de passe ; une case « 18 ans ou plus » à cocher.
      for (const champ of ["#register-rccm", "#register-birthDate", "#register-confirmPassword"]) {
        if (await page.locator(champ).count()) journal.push(`[${nom}] champ retiré encore présent : ${champ}`);
      }
      await page.fill("#register-firstName", "Partenaire"); await page.fill("#register-lastName", `Métier ${activite}`);
      const pays = page.locator("#register-country"); if (await pays.count()) await pays.selectOption("MA").catch(() => {});
      await page.fill("#register-email", `metier-${activite}-${UNIQUE}@vitauto-fixtures.fr`);
      // Téléphone facultatif replié derrière un lien (lot B, 21/12/2026).
      if (!(await page.locator("#register-phone").isVisible().catch(() => false))) await page.getByRole("button", { name: /Ajouter mon téléphone/ }).click();
      await page.fill("#register-phone", `+2126${UNIQUE.slice(-6)}${i}${i}`.slice(0, 13));
      await page.fill("#register-password", MDP);
      for (const c of await page.locator("input[type=checkbox]").all()) { if (await c.isVisible() && !(await c.isChecked())) await c.check().catch(() => {}); }
      await page.locator("button[type=submit]").first().click();
      await page.waitForURL((u) => !u.pathname.startsWith("/register"), { timeout: 30000 }).catch(async () => {
        const toast = await page.evaluate(() => [...document.querySelectorAll("[role=alert], [class*=toast], [class*=err]")].map((e) => e.innerText).join(" | ").slice(0, 200));
        throw new Error(`inscription bloquée — ${toast}`);
      });
      // Inscription en 3 étapes (lot 2, 24/12/2026) : Compte → Contact →
      // Identité. Le partenaire arrive sur la vérification d'identité, avec un
      // lien « Plus tard » qui ramène à son espace.
      const url = new URL(page.url());
      const etape3 = `/kyc?parcours=inscription&returnTo=${encodeURIComponent(arrivee)}`;
      if (`${url.pathname}${url.search}` !== etape3) throw new Error(`arrivée sur ${url.pathname}${url.search}, attendu ${etape3}`);
      await page.getByText("Étape 3 sur 3").first().waitFor({ timeout: 15000 }).catch(() => journal.push(`[${nom}] repère « Étape 3 sur 3 » absent de la vérification d'identité`));
      for (const a of await controlerEcran(page, `${nom} › inscription étape 3`)) journal.push(a);
      const plusTard = page.getByRole("link", { name: /Plus tard/ }).first();
      if ((await plusTard.getAttribute("href").catch(() => null)) !== arrivee) journal.push(`[${nom}] le lien « Plus tard » ne mène pas à ${arrivee}`);
      ok(`${activite} (${entite}) : inscrit depuis le site → étape 3 (identité), « Plus tard » → ${arrivee}`);

      const token = await page.evaluate(() => localStorage.getItem("vit-auto-token"));
      if (!token) throw new Error("aucune session après inscription");
      const moi = await session(token);
      await page.evaluate(() => { try { const u = JSON.parse(localStorage.getItem("vit-auto-user") || "{}"); if (u.id) localStorage.setItem(`vit-welcome-guide-seen-${u.id}`, "1"); } catch {} });

      // Espace partenaire : libellé du métier et lien « Publier » de la barre du bas.
      const espace = await pageSaine(page, "/vendor/dashboard", nom, journal);
      if (!espace.includes(libelle)) journal.push(`[${nom}] onglet « ${libelle} » absent de l'espace partenaire`);
      if (activite === "chauffeur" && espace.includes("Mes opportunités")) journal.push(`[${nom}] onglet vente « Mes opportunités » montré à un chauffeur`);
      if (!(await page.locator(`a[href="${publier}"]`).count())) journal.push(`[${nom}] lien « Publier » vers ${publier} absent`);
      if (activite === "exportateur") {
        await page.getByRole("button", { name: /Annonces export/ }).first().click().catch(() => {});
        await page.getByText("Gérer mes annonces export").first().waitFor({ timeout: 10000 }).catch(() => journal.push(`[${nom}] onglet Annonces export sans accès à l'espace export`));
      }
      ok(`${activite} : espace partenaire « ${libelle} », publier → ${publier}`);

      // Page de publication du métier : elle s'ouvre sans page de secours.
      const pub = await pageSaine(page, publier, nom, journal);
      if (activite === "chauffeur" && !/profil chauffeur/i.test(pub)) journal.push(`[${nom}] /vendor?type=chauffeur n'ouvre pas le formulaire chauffeur`);

      // Offre Fondateur (lot 2, 24/12/2026) : adhésion signée en ligne,
      // réservée au partenaire VÉRIFIÉ. Un partenaire qui vient de s'inscrire
      // est renvoyé vers sa vérification, et l'API refuse l'adhésion sans
      // créer de dossier.
      const portail = await pageSaine(page, "/partner-onboarding", nom, journal);
      if (!/Terminer ma vérification/.test(portail)) journal.push(`[${nom}] le portail ne renvoie pas un partenaire non vérifié vers sa vérification`);
      if (/Signer et activer/.test(portail)) journal.push(`[${nom}] le portail propose la signature à un partenaire non vérifié`);
      const refus = await moi("/api/partner-onboarding/adhesion", { method: "POST", body: { accepte: true, signataire: `Partenaire Métier ${activite}`, raisonSociale: "Société test" } });
      if (refus.status !== 403 || refus.data?.code !== "PARTENAIRE_NON_VERIFIE") journal.push(`[${nom}] adhésion d'un partenaire non vérifié : ${refus.status} ${refus.data?.code || ""}`);
      if (((await moi("/api/partner-onboarding/my/all")).data.onboardings || []).length) journal.push(`[${nom}] un dossier Offre Partenaire a été créé sans signature`);
      ok(`${activite} : offre Fondateur réservée au partenaire vérifié, aucun dossier créé`);
    } catch (err) {
      journal.push(`[${nom}] ${err.message}`);
    }
    await ctx.close();
    for (const j of journal) ko(`métiers — ${j}`);
  }
}

// ── 2. Financement (crédit et leasing) ─────────────────────────────────────
async function financement(browser) {
  const journal = [];
  const client = await apiAs(CLIENT), admin = await apiAs(ADMIN_ID, ADMIN_PWD);
  const cat = attendu(await client("/api/vehicles?limit=50&type=vente"), 200, "catalogue vente");
  const ventes = cat.vehicles || [];
  const finance = ventes.find((v) => v.credit?.disponible && v.leasing?.disponible);
  const sansFinancement = ventes.find((v) => !v.credit?.disponible && !v.leasing?.disponible);
  if (!finance) throw new Error("aucun véhicule semé ne propose crédit et leasing");

  const { ctx, page } = await contexte(browser, "financement", journal);
  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.fill("#login-identifier", CLIENT); await page.fill("#login-password", PWD);
  await page.click("button[type=submit]");
  await page.waitForFunction(() => !!localStorage.getItem("vit-auto-token"), null, { timeout: 30000 });
  const fiche = await pageSaine(page, `/vehicle/${finance._id}`, "financement", journal);
  if (!/crédit/i.test(fiche)) journal.push("[financement] la fiche du véhicule n'annonce pas le crédit");
  const demande = await pageSaine(page, `/booking/${finance._id}?type=credit`, "financement", journal);
  if (!/crédit/i.test(demande)) journal.push("[financement] la page de demande de crédit ne parle pas de crédit");
  await ctx.close();
  ok("client : fiche et page de demande de crédit affichées");

  const t = finance.credit;
  const corps = (financingType) => ({ type: "leasing", vehicleId: finance._id,
    clientInfo: { firstName: "Client", lastName: "Démo", email: CLIENT, phone: "+212600000200" },
    leasing: { financingType, apportInitial: t.apportInitial, mensualite: t.mensualite, duree: t.duree, tauxInteret: t.tauxInteret, totalLeasing: t.apportInitial + t.mensualite * t.duree } });
  const credit = attendu(await client("/api/bookings", { method: "POST", body: corps("credit") }), 201, "demande de crédit").booking;
  const leasing = attendu(await client("/api/bookings", { method: "POST", body: corps("leasing") }), 201, "demande de leasing").booking;
  ok("client : demandes de crédit et de leasing envoyées");
  if (sansFinancement) {
    const refus = await client("/api/bookings", { method: "POST", body: { ...corps("credit"), vehicleId: sansFinancement._id } });
    if (refus.status !== 400) journal.push(`[financement] crédit accepté (${refus.status}) sur un véhicule qui ne le propose pas`);
    else ok("serveur : crédit refusé sur un véhicule qui ne le propose pas");
  }
  const liste = attendu(await admin("/api/bookings/admin/financing"), 200, "liste admin financement");
  const ids = new Set((liste.bookings || liste.requests || liste).map((b) => String(b._id)));
  if (!ids.has(String(credit._id)) || !ids.has(String(leasing._id))) throw new Error("demandes absentes de l'onglet admin Financement");
  attendu(await admin(`/api/bookings/${credit._id}/financing-decision`, { method: "PATCH", body: { decision: "accepte", note: "Dossier complet." } }), 200, "accord crédit");
  attendu(await admin(`/api/bookings/${leasing._id}/financing-decision`, { method: "PATCH", body: { decision: "refuse", note: "Revenus insuffisants." } }), 200, "refus leasing");
  const lu = attendu(await client(`/api/bookings/${credit._id}/detail`), 200, "détail crédit").booking;
  if (lu?.leasing?.decision !== "accepte") throw new Error(`décision vue par le client : ${lu?.leasing?.decision}`);
  ok("admin : crédit accepté, leasing refusé ; le client voit la décision");
  for (const j of journal) ko(`financement — ${j}`);
}

// ── 3. Assurance ────────────────────────────────────────────────────────────
async function assurance() {
  const client = await apiAs(CLIENT), admin = await apiAs(ADMIN_ID, ADMIN_PWD);
  const dem = attendu(await client("/api/insurance", { method: "POST", body: { type: "auto", vehicleInfo: "Dacia Duster 2022", coveragePeriodMonths: 12, notes: "Tous risques." } }), 201, "demande d'assurance").request;
  if (dem.devise !== "MAD") throw new Error(`demande d'un client marocain en ${dem.devise} (attendu MAD)`);
  const liste = attendu(await admin("/api/insurance/admin/list"), 200, "liste admin assurance");
  if (!(liste.requests || liste).some((r) => String(r._id) === String(dem._id))) throw new Error("demande absente de l'onglet admin Assurance");
  attendu(await admin(`/api/insurance/${dem._id}/decision`, { method: "PATCH", body: { status: "approved", premium: 4800, devise: "MAD", note: "Prime annuelle." } }), 200, "proposition de prime");
  const mine = attendu(await client("/api/insurance/mine"), 200, "mes demandes");
  const relue = (mine.requests || mine).find((r) => String(r._id) === String(dem._id));
  if (relue?.status !== "approved" || Number(relue?.premium) !== 4800) throw new Error(`le client voit ${relue?.status} / ${relue?.premium}`);
  ok("assurance : demande en MAD → prime proposée par l'admin → visible par le client");
}

// ── 4. Publication d'une activité de loisirs ───────────────────────────────
async function publicationActivite() {
  // Prestataire de loisirs semé pour ce scénario (apiLocale) : dans la garde,
  // les partenaires n°1/n°2 se voient déclarer d'autres secteurs par
  // parcoursServices et ne couvrent plus les loisirs (SECTEUR_REQUIS).
  const partner = await apiAs("partenaire-loisirs@vitauto-fixtures.fr"), admin = await apiAs(ADMIN_ID, ADMIN_PWD);
  // La liste publique est un tableau (activityController.getActivities).
  const liste = async () => { const d = await (await fetch(`${API}/api/activities`)).json(); return Array.isArray(d) ? d : d.activities || []; };
  const modele = (await liste())[0];
  if (!modele) throw new Error("aucune activité semée pour reprendre une photo");
  const titre = `Balade en jet-ski ${UNIQUE}`;
  const creee = attendu(await partner("/api/activities", { method: "POST", body: { activityType: modele.activityType, title: titre, description: "Sortie encadrée d'une heure.",
    price: 600, priceUnit: "per_person", images: modele.images, thumbnail: modele.images?.[0], ville: "Agadir", durationMinutes: 60, capacity: 4 } }), 201, "publication activité");
  const act = creee.activity || creee;
  // Publication directe (exploitant, 2026-12-16) : partenaire vérifié → en ligne
  // dès l'envoi ; l'admin peut la retirer après coup.
  if (act.status !== "approved") throw new Error(`activité publiée au statut ${act.status} (attendu : publiée directement)`);
  if (!(await liste()).some((a) => String(a._id) === String(act._id))) throw new Error("activité publiée absente du catalogue");
  attendu(await admin(`/api/activities/${act._id}/status`, { method: "PATCH", body: { status: "rejected", rejectionReason: "Contrôle" } }), 200, "retrait admin");
  if ((await liste()).some((a) => String(a._id) === String(act._id))) throw new Error("activité retirée encore visible au catalogue");
  ok("loisirs : activité publiée directement → visible au catalogue → retirée par l'admin → disparue");
}

// ── 5. Offre Partenaire fermée (interrupteur de l'admin général) ───────────
async function offreFermee(browser) {
  const journal = [];
  const admin = await apiAs(ADMIN_ID, ADMIN_PWD);
  const etat = attendu(await admin("/api/admin/business-config/offre-fondateur"), 200, "état de l'offre");
  if (!etat.ouverte) throw new Error("l'offre devrait être ouverte au départ (fin automatique au 30/06/2027)");
  attendu(await admin("/api/admin/business-config/offre-fondateur", { method: "PATCH", body: { ouverte: false } }), 200, "fermeture de l'offre");
  try {
    const dispo = await (await fetch(`${API}/api/partner-onboarding/availability`)).json();
    if (dispo.available !== false) throw new Error("offre fermée mais annoncée disponible");
    const email = `offre-fermee-${UNIQUE}@vitauto-fixtures.fr`;
    const r = await fetch(`${API}/api/auth/register`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://vit-auto.com" }, body: JSON.stringify({ firstName: "Offre", lastName: "Fermée", email, password: MDP, phone: `+2126${UNIQUE.slice(-6)}77`.slice(0, 13), role: "partenaire", activity: "loueur", entityType: "particulier", country: "MA", birthDate: "1990-01-01", consentements: { cgu: true, transfert: true } }) });
    if (![200, 201].includes(r.status)) throw new Error(`inscription : ${r.status}`);
    const nouveau = await apiAs(email, MDP);
    const refus = await nouveau("/api/partner-onboarding/apply", { method: "POST" });
    if (refus.status !== 403 || !refus.data.offreFermee) throw new Error(`candidature acceptée alors que l'offre est fermée (${refus.status})`);
    const refusAdhesion = await nouveau("/api/partner-onboarding/adhesion", { method: "POST", body: { accepte: true, signataire: "Partenaire Offre Fermée" } });
    if (refusAdhesion.status !== 403 || refusAdhesion.data?.code !== "OFFRE_FERMEE") throw new Error(`adhésion acceptée alors que l'offre est fermée (${refusAdhesion.status})`);
    const { ctx, page } = await contexte(browser, "offre fermée", journal);
    await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.fill("#login-identifier", email); await page.fill("#login-password", MDP);
    await page.click("button[type=submit]");
    await page.waitForFunction(() => !!localStorage.getItem("vit-auto-token"), null, { timeout: 30000 });
    const t = await pageSaine(page, "/partner-onboarding", "offre fermée", journal);
    if (!/Offre Partenaire Fondateur est terminée/.test(t)) journal.push("[offre fermée] le portail n'annonce pas la fin de l'offre");
    if (!(await page.getByRole("link", { name: /Mon espace partenaire/ }).count())) journal.push("[offre fermée] aucune issue vers l'espace partenaire (impasse)");
    await ctx.close();
    ok("offre fermée par l'admin général : plus de candidature, portail sans impasse");
  } finally {
    attendu(await admin("/api/admin/business-config/offre-fondateur", { method: "PATCH", body: { ouverte: true } }), 200, "réouverture de l'offre");
  }
  for (const j of journal) ko(`offre — ${j}`);
}

// ── Carte « Ma formule » (lot C, 2026-12-11) ───────────────────────────────
// Un loueur gratuit voit ses taux d'aujourd'hui ET ceux de la grille gratuit
// à sa date d'effet, calculés par le serveur ; le partenaire semé voit sa carte.
async function maFormule(browser) {
  const journal = [];
  const email = `ma-formule-${UNIQUE}@vitauto-fixtures.fr`;
  const r = await fetch(`${API}/api/auth/register`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://vit-auto.com" }, body: JSON.stringify({ firstName: "Ma", lastName: "Formule", email, password: MDP, phone: `+2126${UNIQUE.slice(-6)}78`.slice(0, 13), role: "partenaire", activity: "loueur", entityType: "particulier", country: "MA", birthDate: "1990-01-01", consentements: { cgu: true, transfert: true } }) });
  if (![200, 201].includes(r.status)) throw new Error(`inscription : ${r.status}`);
  const gratuit = await apiAs(email, MDP);
  const me = attendu(await gratuit("/api/subscriptions/me"), 200, "abonnement du gratuit");
  const c = me.commissions;
  // Grille gratuit dès maintenant (lot 3, 23/12/2026) : un compte créé depuis
  // sa date paie 15 % tout de suite, sans grille future ; avant cette date
  // (base locale amorcée plus tôt), 10 % puis 15 % à la fin du préavis.
  if (c?.future) {
    if (c.actuelle?.location !== 0.10 || c.future.location !== 0.15 || c.future.import_export !== 0.05) throw new Error(`préavis inattendu : ${JSON.stringify(c)}`);
  } else if (c?.actuelle?.location !== 0.15 || c.actuelle.import_export !== 0.05) {
    throw new Error(`grille gratuit attendue pour un nouveau compte : ${JSON.stringify(c?.actuelle)}`);
  }
  const { ctx, page } = await contexte(browser, "ma formule", journal);
  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.fill("#login-identifier", email); await page.fill("#login-password", MDP);
  await page.click("button[type=submit]");
  await page.waitForFunction(() => !!localStorage.getItem("vit-auto-token"), null, { timeout: 30000 });
  // « Ma formule » vit dans Mon compte, et là seulement (exploitant
  // 31/12/2026) : ni carte ni lien en double dans l'espace partenaire.
  await pageSaine(page, "/vendor/dashboard", "ma formule", journal);
  if (await page.locator("[data-ma-formule]").count()) journal.push("[ma formule] carte encore affichée dans l'espace partenaire");
  if (await page.locator("a[data-lien-formule]").count()) journal.push("[ma formule] lien « Ma formule » en double dans l'espace partenaire");
  await pageSaine(page, "/profile?onglet=formule", "ma formule", journal);
  const carte = page.locator("[data-ma-formule=gratuit]");
  await carte.waitFor({ timeout: 30000 }).catch(() => {});
  const t = (await carte.count()) ? (await carte.innerText()).replace(/\s+/g, " ") : "";
  if (!t) journal.push("[ma formule] carte absente pour un gratuit");
  else {
    if (!new RegExp(`Location ${c.future ? 10 : 15}\\s?%`).test(t)) journal.push(`[ma formule] taux actuel absent : ${t.slice(0, 200)}`);
    if (c.future && !/À partir du \d\d\/\d\d\/\d{4}/i.test(t)) journal.push(`[ma formule] grille future absente : ${t.slice(0, 200)}`);
    if (/Chauffeur/.test(t)) journal.push("[ma formule] taux d'un métier qui n'est pas celui du partenaire");
    if (c.future && !/Le Pro \(.+ par mois\) se rembourse dès .+ de locations par mois/.test(t)) journal.push(`[ma formule] phrase de rentabilité absente : ${t.slice(-200)}`);
    if (!(await page.getByRole("link", { name: /Passer à l'Espace Pro/ }).count())) journal.push("[ma formule] aucun lien vers l'Espace Pro");
  }
  await ctx.close();
  ok(`loueur gratuit : carte « Ma formule » — ${t.slice(0, 120)}…`);
  for (const j of journal) ko(`ma formule — ${j}`);
}

// ── Offre Partenaire Fondateur sur téléphone (lot 5, 25/12/2026) ───────────
// Le parcours complet d'un partenaire vérifié : les 3 étapes, écran contrôlé à
// chacune (frise, débordement, « undefined » dans l'accord), signature par
// DEUX appuis rapprochés → une seule signature, un seul message, et la
// formule passe à « Fondateur » dans Mon compte.
async function fondateurMobile(browser) {
  const journal = [];
  const nom = "fondateur";
  const { ctx, page } = await contexte(browser, nom, journal);
  try {
    await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.fill("#login-identifier", "partenaire-futur-fondateur@vitauto-fixtures.fr"); await page.fill("#login-password", PWD);
    await page.locator("button[type=submit]").first().click();
    await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30000 });
    await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith("vit-welcome-guide-seen-")) localStorage.setItem(k, "1"); });

    const etape1 = await pageSaine(page, "/partner-onboarding", nom, journal);
    if (!/Ce que comprend l'offre/.test(etape1)) throw new Error(`étape 1 absente : ${etape1.slice(0, 160)}`);
    await page.getByRole("button", { name: "Continuer" }).tap();
    await page.locator("#adh-activite").waitFor({ timeout: 10000 });
    for (const a of await controlerEcran(page, `${nom} › étape 2`)) journal.push(a);
    await page.getByRole("button", { name: "Lire l'accord" }).tap();
    await page.locator("pre").first().waitFor({ timeout: 20000 });
    for (const a of await controlerEcran(page, `${nom} › étape 3`)) journal.push(a);
    const accord = await page.locator("pre").first().innerText();
    if (/undefined|null|NaN/.test(accord)) journal.push(`[${nom}] valeur technique dans l'accord : ${accord.match(/.{0,30}(undefined|null|NaN).{0,10}/)?.[0]}`);

    await page.fill("#adh-signataire", "Salma Fondatrice");
    await page.locator("input[type=checkbox]").check();
    const envois = await doubleAppui(page, page.getByRole("button", { name: "Signer et activer l'offre" }), /\/api\/partner-onboarding\/adhesion$/);
    if (envois !== 1) journal.push(`[${nom}] double appui sur « Signer » : ${envois} signature(s) envoyée(s), attendu 1`);
    await page.getByText("Vous êtes Partenaire Fondateur").first().waitFor({ timeout: 15000 }).catch(() => journal.push(`[${nom}] écran « Vous êtes Partenaire Fondateur » absent après la signature`));
    for (const a of await controlerEcran(page, `${nom} › signée`)) journal.push(a);

    const moi = await apiAs("partenaire-futur-fondateur@vitauto-fixtures.fr");
    const etat = attendu(await moi("/api/partner-onboarding/adhesion"), 200, "état de l'adhésion");
    if (!etat.fondateur) journal.push(`[${nom}] l'offre n'est pas active après la signature`);
    const formule = await pageSaine(page, "/profile?onglet=formule", nom, journal);
    if (!/Fondateur/.test(formule)) journal.push(`[${nom}] « Ma formule » n'affiche pas Fondateur après la signature`);
    ok(`offre Fondateur signée sur téléphone : 3 étapes contrôlées, ${envois} signature pour 2 appuis, formule Fondateur`);
  } catch (err) {
    journal.push(`[${nom}] ${err.message}`);
  }
  await ctx.close();
  for (const j of journal) ko(`fondateur — ${j}`);
}

const PARCOURS = [
  ["Inscription des six métiers — arrivée, espace, publier, Founding Partner", "inscriptions", inscriptions],
  ["Financement — crédit et leasing, décision admin", "financement", financement],
  ["Assurance — demande, prime, lecture client", "assurance", assurance],
  ["Publication d'une activité — directe, retrait admin", "activite", publicationActivite],
  ["Offre Fondateur sur téléphone — 3 étapes, double appui, formule", "fondateur", fondateurMobile],
  ["Offre Partenaire fermée — interrupteur, plus de candidature, aucune impasse", "offre", offreFermee],
  ["Ma formule — dans Mon compte, formule, inclus, taux du partenaire (grille gratuit)", "formule", maFormule],
];
const browser = await chromium.launch({ executablePath: EXE, headless: true });
for (const [nom, cle, fn] of PARCOURS) {
  if (SEULEMENT && !SEULEMENT.includes(cle)) continue;
  console.log(`── ${nom} ──`);
  try { await fn(browser); } catch (err) { ko(`${nom} : ${err.message}`); }
}
await browser.close();
console.log(anomalies.length ? `\n✗ ${anomalies.length} anomalie(s).` : "\n✓ Parcours par métier aboutis.");
process.exit(anomalies.length ? 1 : 0);
