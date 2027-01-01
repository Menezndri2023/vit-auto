// ═══════════════════════════════════════════════════════════════════════════
// VÉRIFICATION LOCALE AVANT PUBLICATION — dans les conditions de la production
// ═══════════════════════════════════════════════════════════════════════════
// Exerce le paquet CONSTRUIT (dist/) dans un vrai navigateur, servi AVEC les
// en-têtes de vercel.json (CSP comprise) par `npm run preview:csp`. Chaque
// contrôle ci-dessous correspond à un incident réel qu'aucune suite de tests
// ne pouvait voir :
//   • service worker sur une DEUXIÈME navigation — la première n'est jamais
//     sous son contrôle (panne des images, puis des polices) ;
//   • police de la marque réellement chargée (media="print", puis connect-src
//     du worker) ;
//   • requêtes en échec et HTTP ≥ 400, pas seulement les erreurs JS ;
//   • pages CONNECTÉES : KYC (worker OCR sous CSP), espaces client/partenaire,
//     et les 51 écrans d'administration (29 entrées du menu + leurs sous-onglets) — la sonde publique ne les voit pas ;
//   • contenu coupé mesuré par la position des éléments, pas par scrollWidth,
//     qu'un overflow:hidden rend aveugle ; texte sorti de sa carte ou de son
//     cadre, admin compris (20/12/2026).
//
//   npm run build && npm run preview:csp      (dans un terminal)
//   npm run verify:local                      (dans un autre)
//
//   VERIF_ADMIN_ID=… VERIF_ADMIN_PWD=… npm run verify:local
//       → ajoute les pages connectées et le panneau d'administration.
//
// Sort en code 1 à la moindre anomalie. Branché sur le hook pre-push
// (.githooks/pre-push) : rien ne part en production sans être passé ici.
import { chromium } from "playwright-core";
import { readdirSync, existsSync } from "fs";
import { homedir } from "os";
import { join } from "path";

function trouverChromium() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const racine = process.platform === "darwin"
    ? join(homedir(), "Library", "Caches", "ms-playwright")
    : join(homedir(), ".cache", "ms-playwright");
  if (!existsSync(racine)) return null;
  const dossiers = readdirSync(racine)
    .filter((d) => d.startsWith("chromium-"))
    .sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]));
  for (const d of dossiers) {
    for (const rel of [
      ["chrome-mac-x64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing"],
      ["chrome-mac", "Chromium.app", "Contents", "MacOS", "Chromium"],
      ["chrome-linux", "chrome"],
    ]) {
      const p = join(racine, d, ...rel);
      if (existsSync(p)) return p;
    }
  }
  return null;
}

const EXE = trouverChromium();
if (!EXE) {
  console.error("Chromium introuvable. Installez-le : npx playwright install chromium");
  console.error("Ou indiquez son chemin : CHROMIUM_PATH=/chemin/vers/chromium node scripts/verifierLocalement.mjs");
  process.exit(2);
}
const BASE = process.argv[2] || "http://localhost:4180";
const ADMIN_ID = process.env.VERIF_ADMIN_ID, ADMIN_PWD = process.env.VERIF_ADMIN_PWD;

const PAGES_PUBLIQUES = ["/", "/catalogue", "/catalogue?mode=Acheter", "/catalogue?mode=Autres", "/catalogue?mode=Pieces", "/activites/marrakech", "/pieces-detachees/volkswagen", "/plans", "/services", "/login", "/register",
  "/pourquoi", "/partenaires", "/faq", "/import-export", "/import-export/listings", "/cgu", "/privacy", "/stats", "/transit/inscription"];
const PAGES_CONNECTEES = ["/dashboard", "/profile", "/favorites", "/alertes", "/loyalty", "/kyc", "/cart", "/vendor/dashboard",
  "/vendor/dashboard?tab=statistiques", "/vendor/dashboard?tab=assistance", "/vendor/dossier", "/vendor/publish", "/vendor/submit-activity", "/vendor/submit-part", "/partner-onboarding", "/partner-certification", "/vendor/dashboard?tab=prospects", "/vendor/dashboard?tab=vitrine", "/importer-dashboard", "/mes-importations"];
const ECRANS = [
  { nom: "mobile", width: 390, height: 844, mobile: true },
  { nom: "bureau", width: 1440, height: 900, mobile: false },
];
// Bruit connu, sans effet utilisateur : repli géoloc pour une IP non
// localisable, télémétrie, favicon, et le 403 VOULU d'une statistique
// réservée aux abonnés (PLAN_REQUIS) dans Mon espace › Statistiques.
// Messages internes du cœur Tesseract en initialisation multilingue, émis en
// console.error, sans effet : reproduits en Node sans navigateur ni CSP, la
// reconnaissance aboutit ensuite (vérifié : « ABC 123 » lu à 81 %).
// Filtrés à l'expression exacte — un vrai échec de chargement (importScripts,
// WebAssembly, 4xx sur le CDN) reste signalé.
// La « langue vide » contient en réalité un caractère de contrôle (U+0012),
// invisible dans un terminal : le motif tolère 0 à 2 caractères entre les
// apostrophes, et rien de plus large.
// « AudioContext … audio device » : le son de notification (NotificationContext)
// sur un Chromium sans périphérique audio — artefact du harnais, jamais un
// défaut du site.
const BRUIT_COMMUN = /sentry|favicon|subscriptions\/insights|Parameter not found:|Error opening data file \.\/.{0,2}\.traineddata|TESSDATA_PREFIX|Failed loading language '.{0,2}'|AudioContext encountered an error from the audio device/;
// En local, Google Sign-In refuse l'origine localhost, non enregistrée chez
// Google (« The given origin is not allowed for the given client ID ») —
// artefact du harnais, pas un défaut du site. Jamais ignoré en production.
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1)/.test(BASE);
const BRUIT = LOCAL ? new RegExp(BRUIT_COMMUN.source + "|accounts\\.google\\.com\\/gsi|GSI_LOGGER") : BRUIT_COMMUN;

const cheminFrancais = (chemin) => chemin.replace(/^\/(en|ar|es|zh)(?=\/|$)/, "") || "/";

let anomalies = 0;
const signaler = (ecran, chemin, problemes) => {
  const ok = problemes.length === 0;
  if (!ok) anomalies += 1;
  console.log(`${ok ? "✓" : "✗"} ${ecran.padEnd(7)} ${chemin.padEnd(28)}${ok ? "" : "\n     " + problemes.join("\n     ")}`);
};

// Un 404 sur /partner-onboarding/my est la réponse normale de l'API à un
// compte qui n'a pas commencé son dossier partenaire — la page le gère
// (« Devenir partenaire »). Seul CE statut sur CETTE route est ignoré : un
// 500 y resterait signalé.
const ATTENDU = (statut, url) => statut === 404 && /\/api\/partner-onboarding\/my(\?|$)/.test(url);

// Une erreur levée DANS un cadre Google (bouton « Continuer avec Google »,
// accounts.google.com/gsi/…) n'est pas la nôtre et arrive par intermittence
// (« gis is not defined », 2026-09-16) : elle ne doit pas bloquer un push.
const erreurTierce = (e) => /accounts\.google\.com|gsi\/|apis\.google\.com/.test(String(e?.stack || "")) || /^gis is not defined/.test(String(e?.message || e || ""));
function ecouter(page) {
  const js = [], echecs = [], http = [];
  page.on("pageerror", (e) => { if (!erreurTierce(e)) js.push(String(e).slice(0, 140)); });
  // Le message « Failed to load resource » ne contient pas l'URL : elle est
  // dans m.location(). Filtrer sur le seul texte laissait passer le bruit.
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const texte = m.text(), url = m.location()?.url || "";
    if (BRUIT.test(texte) || BRUIT.test(url)) return;
    if (/status of 404/.test(texte) && ATTENDU(404, url)) return;
    // Coupure passagère du CDN : suivie (et réessayée) par requestfailed ci-dessous.
    if (/ERR_CONNECTION_(CLOSED|RESET)|ERR_HTTP2/.test(texte) && /ik\.imagekit\.io/.test(url)) return;
    js.push("console: " + texte.slice(0, 140) + (url ? ` [${url.slice(0, 70)}]` : ""));
  });
  page.on("requestfailed", async (r) => {
    if (BRUIT.test(r.url())) return;
    const erreur = r.failure()?.errorText || "", url = r.url();
    const entree = `${erreur} ${url.slice(0, 90)}`;
    echecs.push(entree);
    // Coupure passagère du CDN (ERR_CONNECTION_CLOSED/RESET sur ImageKit — trois
    // refus de la garde sur le MÊME fichier, servi en 200 à la main) : l'image
    // est redemandée une fois ; si elle répond, l'échec est retiré et la balise
    // rechargée pour que la mesure des images cassées ne la compte pas.
    if (/ik\.imagekit\.io/.test(url) && /CONNECTION_(CLOSED|RESET)|HTTP2|NETWORK_CHANGED/.test(erreur)) {
      try {
        const rep = await page.request.get(url, { timeout: 15000 });
        if (rep.ok()) {
          const i = echecs.indexOf(entree); if (i !== -1) echecs.splice(i, 1);
          await page.evaluate((u) => { for (const img of document.querySelectorAll("img")) if (img.src === u || img.currentSrc === u) { const src = img.src; img.src = ""; img.src = src; } }, url).catch(() => {});
        }
      } catch { /* l'échec reste compté */ }
    }
  });
  page.on("response", (r) => { if (r.status() >= 400 && !BRUIT.test(r.url()) && !ATTENDU(r.status(), r.url())) http.push(`${r.status()} ${r.url().slice(0, 90)}`); });
  return { js, echecs, http, vider() { js.length = 0; echecs.length = 0; http.length = 0; } };
}

async function mesurer(page) {
  return page.evaluate(async () => {
    await document.fonts.ready;
    const coupes = [...document.querySelectorAll("body *")].filter((e) => {
      const b = e.getBoundingClientRect();
      if (b.width < 4 || b.right <= window.innerWidth + 2) return false;
      const s = getComputedStyle(e);
      if (["fixed", "sticky"].includes(s.position) || !(e.textContent || "").trim()) return false;
      for (let p = e.parentElement; p; p = p.parentElement) if (/(auto|scroll)/.test(getComputedStyle(p).overflowX)) return false;
      return true;
    }).length;
    // Texte sorti de son CADRE (20/12/2026) — et pas seulement de l'écran : les
    // libellés « CONVERTIS (DÉCLARÉS) », « À RELANCER » dépassaient de leurs
    // cartes de statistiques dans l'admin sans qu'aucun contrôle ne le voie.
    // Cadre = ancêtre le plus proche avec bordure, fond ou rognage. Ignorés :
    // contenu replié (<details> fermé), coupe voulue (ellipse, line-clamp),
    // élément placé exprès (absolute/fixed), zone défilante, écart de police ≤ 3 px.
    const horsCadre = [];
    const transparent = (c) => c === "transparent" || /rgba\(\d+, \d+, \d+, 0\)/.test(c);
    const estCadre = (el) => {
      if (/^(TR|TBODY|THEAD|TFOOT|TABLE)$/.test(el.tagName)) return false;
      const s = getComputedStyle(el);
      const bord = ["Top", "Right", "Bottom", "Left"].some((c) => parseFloat(s[`border${c}Width`]) > 0 && s[`border${c}Style`] !== "none");
      return bord || !transparent(s.backgroundColor) || s.overflowX !== "visible" || s.overflowY !== "visible";
    };
    const marcheur = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = marcheur.nextNode(); n && horsCadre.length < 5; n = marcheur.nextNode()) {
      const texte = n.textContent.trim();
      const parent = n.parentElement;
      if (!texte || !parent || /^(SCRIPT|STYLE|NOSCRIPT|OPTION|TITLE)$/.test(parent.tagName)) continue;
      const r = document.createRange(); r.selectNodeContents(n);
      const rects = [...r.getClientRects()].filter((x) => x.width > 0 && x.height > 0);
      if (!rects.length) continue;
      const t = { l: Math.min(...rects.map((x) => x.left)), r: Math.max(...rects.map((x) => x.right)), h: Math.min(...rects.map((x) => x.top)), b: Math.max(...rects.map((x) => x.bottom)) };
      let cadre = null, ignorer = false;
      for (let el = parent; el && el !== document.body; el = el.parentElement) {
        const s = getComputedStyle(el);
        if (s.display === "none" || s.visibility === "hidden" || parseFloat(s.opacity) === 0
          || s.textOverflow === "ellipsis" || (s.webkitLineClamp && s.webkitLineClamp !== "none")
          || (el.tagName === "DETAILS" && !el.open && !parent.closest("summary"))) { ignorer = true; break; }
        if (estCadre(el)) { cadre = el; break; }
        if (["absolute", "fixed"].includes(s.position)) { ignorer = true; break; }
      }
      if (ignorer || !cadre) continue;
      const sc = getComputedStyle(cadre);
      if (/(auto|scroll)/.test(sc.overflowX + sc.overflowY)) continue;
      const b = cadre.getBoundingClientRect();
      if (b.width < 8 || b.height < 8 || t.r < 0 || t.l > innerWidth) continue;
      const z = { l: b.left + parseFloat(sc.borderLeftWidth), r: b.right - parseFloat(sc.borderRightWidth), h: b.top + parseFloat(sc.borderTopWidth), b: b.bottom - parseFloat(sc.borderBottomWidth) };
      const dx = Math.max(t.r - z.r, z.l - t.l), dy = Math.max(t.b - z.b, z.h - t.h);
      if (dx <= 1.5 && dy <= 3) continue;
      const rogne = sc.overflowX === "hidden" || sc.overflowY === "hidden" || sc.overflow === "clip";
      if (rogne && (t.l >= z.r || t.r <= z.l || t.h >= z.b || t.b <= z.h)) continue; // diapositive masquée
      horsCadre.push(texte.slice(0, 40));
    }
    return {
      horsCadre,
      sw: !!navigator.serviceWorker?.controller,
      poppins: [...document.fonts].filter((f) => f.family === "Poppins" && f.status === "loaded").length,
      imgKo: [...document.images].filter((i) => i.currentSrc && i.complete && i.naturalWidth === 0 && !/^data:/.test(i.currentSrc)).length,
      coupes,
      vide: (document.body.innerText || "").trim().length < 120,
      boundary: /Une erreur s'est produite/i.test(document.body.innerText || ""),
      racineVide: !document.getElementById("root")?.children.length,
    };
  });
}

function problemesDe(m, e, { exigerSw = true } = {}) {
  const p = [];
  if (m.racineVide) p.push("RACINE VIDE — la page ne s'est pas rendue (fichiers JS/CSS manquants ?)");
  if (m.boundary) p.push("ErrorBoundary déclenché");
  if (m.vide) p.push("page quasi vide");
  if (exigerSw && !m.sw) p.push("service worker non actif sur une navigation suivante");
  if (m.poppins === 0) p.push("police Poppins NON chargée");
  if (m.imgKo) p.push(`${m.imgKo} image(s) cassée(s)`);
  if (m.coupes) p.push(`${m.coupes} élément(s) avec texte coupé(s) à droite`);
  if (m.horsCadre?.length) p.push(`texte sorti de son cadre : « ${m.horsCadre.slice(0, 3).join(" », « ")} »`);
  if (e.js.length) p.push("JS : " + [...new Set(e.js)].slice(0, 2).join(" ; "));
  if (e.echecs.length) p.push("requêtes en échec : " + [...new Set(e.echecs)].slice(0, 2).join(" ; "));
  if (e.http.length) p.push("HTTP ≥ 400 : " + [...new Set(e.http)].slice(0, 3).join(" ; "));
  return p;
}

// /kyc : le worker OCR (Tesseract) charge son script, son cœur WASM et ses
// modèles depuis un CDN — chacun soumis à la CSP ; une erreur importScripts/
// WebAssembly = soumission KYC impossible. Depuis le 2026-11-01 la page ne
// précharge plus rien (modèles chargés à la première analyse, langue du pays
// seulement) : une vraie photo de document est donc analysée ici, sinon la CSP
// de l'OCR ne serait plus vérifiée du tout. Rien n'est envoyé au serveur
// avant la soumission finale, que ce balayage ne fait jamais.
// Un compte déjà VERIFIE voit son résultat, jamais le formulaire : l'analyse
// se fait alors avec VERIF_KYC_ID (compte jamais vérifié, semé par apiLocale).
// Sans lui (vérification manuelle de la production), c'est une anomalie
// signalée — jamais un vert par défaut.
async function analyserDocumentKyc(page, e) {
  const continuer = page.getByRole("button", { name: "Continuer →" });
  if (await continuer.isVisible().catch(() => false)) await continuer.click();
  if (await page.locator("input[type=file]").count()) return analyserSurPage(page, e);
  if (!process.env.VERIF_KYC_ID) return ["compte déjà vérifié et VERIF_KYC_ID absent — l'analyse OCR n'a pas pu être vérifiée"];
  const ctx = await page.context().browser().newContext({ viewport: page.viewportSize(), locale: "fr-FR" });
  const autre = await ctx.newPage();
  const e2 = ecouter(autre);
  try {
    await autre.goto(BASE + "/login", { waitUntil: "domcontentloaded", timeout: 60000 });
    await autre.fill("#login-identifier", process.env.VERIF_KYC_ID); await autre.fill("#login-password", process.env.VERIF_SEME_PWD || "");
    await autre.click("form button[type=submit]");
    await autre.waitForFunction(() => !!localStorage.getItem("vit-auto-token"), null, { timeout: 30000 });
    await autre.goto(BASE + "/kyc", { waitUntil: "domcontentloaded", timeout: 60000 });
    await autre.waitForTimeout(4000);
    const suite = autre.getByRole("button", { name: "Continuer →" });
    if (await suite.isVisible().catch(() => false)) await suite.click();
    if (!(await autre.locator("input[type=file]").count())) return ["étape document introuvable pour VERIF_KYC_ID — l'analyse OCR n'a pas pu être vérifiée"];
    e2.vider();
    return await analyserSurPage(autre, e2);
  } catch (x) {
    return ["analyse OCR avec VERIF_KYC_ID impossible : " + x.message.split("\n")[0].slice(0, 120)];
  } finally { await ctx.close(); }
}

async function analyserSurPage(page, e) {
  const p = [];
  const recto = page.locator("input[type=file]").first();
  // Document fictif dessiné dans la page : fond gris, bloc photo sombre, texte
  // lisible — assez contrasté pour passer checkDocumentQuality.
  const base64 = await page.evaluate(() => {
    const c = document.createElement("canvas"); c.width = 900; c.height = 560;
    const g = c.getContext("2d");
    g.fillStyle = "#c8c8c8"; g.fillRect(0, 0, 900, 560);
    g.fillStyle = "#333"; g.fillRect(40, 120, 230, 300);
    g.fillStyle = "#111"; g.font = "bold 34px sans-serif";
    ["CARTE NATIONALE D'IDENTITE", "NOM : KONE", "PRENOM : AWA", "NE LE : 14/05/1992"].forEach((t, i) => g.fillText(t, i ? 310 : 40, i ? 170 + i * 70 : 80));
    return c.toDataURL("image/png").split(",")[1];
  });
  // « ✓ Analysé » s'affiche aussi quand l'OCR échoue (repli « faible qualité »,
  // voir KYC.jsx) : ce texte seul serait un faux vert. Le modèle de langue doit
  // donc avoir été réellement servi, et aucune « OCR error » journalisée.
  const modeles = [];
  const surReponse = (r) => { if (/\.traineddata/.test(r.url())) modeles.push(`${r.status()} ${r.url().split("/").pop()}`); };
  page.on("response", surReponse);
  await recto.setInputFiles({ name: "document.png", mimeType: "image/png", buffer: Buffer.from(base64, "base64") });
  const fini = await page.getByText("✓ Analysé").waitFor({ timeout: 120000 }).then(() => true).catch(() => false);
  page.off("response", surReponse);
  if (!fini) p.push("analyse OCR non aboutie en 120 s (« ✓ Analysé » absent)");
  if (!modeles.some((m) => m.startsWith("200 "))) p.push(`aucun modèle de langue OCR servi (${modeles.join(", ") || "aucune requête"})`);
  else console.log(`     modèles OCR chargés : ${modeles.join(", ")}`);
  const texte = await page.evaluate(() => document.body.innerText);
  if (/Erreur OCR/i.test(texte)) p.push("« Erreur OCR » affichée");
  if (e.js.some((x) => /OCR error/i.test(x))) p.push("le moteur OCR a échoué (console « OCR error »)");
  if (e.js.length) p.push("JS : " + [...new Set(e.js)].slice(0, 2).join(" ; "));
  if (e.echecs.length) p.push("requêtes en échec : " + [...new Set(e.echecs)].slice(0, 2).join(" ; "));
  if (e.http.length) p.push("HTTP ≥ 400 : " + [...new Set(e.http)].slice(0, 3).join(" ; "));
  return p;
}

// Aperçus de partage (2026-11-02) : un robot WhatsApp reçoit l'aperçu de
// l'annonce (titre, photo), un navigateur reçoit l'application. Les deux sens
// comptent : un aperçu servi aux visiteurs leur couperait le site.
{
  const p = [];
  const veh = ((await (await fetch(BASE + "/api/vehicles?limit=1")).json().catch(() => ({}))).vehicles || [])[0];
  if (!veh) p.push("aucune annonce pour tester l'aperçu de partage");
  else {
    const robot = await (await fetch(`${BASE}/vehicle/${veh._id}`, { headers: { "User-Agent": "WhatsApp/2.24.1.6 A" } })).text();
    const titre = (robot.match(/<meta property="og:title" content="([^"]*)"/) || [])[1] || "";
    if (!/sur VIT AUTO$/.test(titre) || !titre.includes((veh.title || "").slice(0, 10).replace(/[<>&"']/g, ""))) p.push(`robot WhatsApp : aperçu inattendu (« ${titre.slice(0, 80)} »)`);
    const humain = await (await fetch(`${BASE}/vehicle/${veh._id}`, { headers: { "User-Agent": "Mozilla/5.0 (iPhone) Safari" } })).text();
    if (!/<div id="root">/.test(humain)) p.push("navigateur : l'application n'est pas servie sur /vehicle/:id");
  }
  signaler("partage", "/vehicle/:id (robot / humain)", p);
}

// Pages ville (2026-12-06) : un robot de moteur de réponse (ClaudeBot, GPTBot…)
// reçoit la page ville rendue par l'API, un navigateur reçoit l'application.
{
  const p = [];
  const liste = (await (await fetch(BASE + "/api/vehicles?limit=50")).json().catch(() => ({}))).vehicles || [];
  const veh = liste.find((v) => v.ville && (v.type === "location" || v.listingType === "location"));
  if (!veh) p.push("aucune annonce de location avec ville pour tester la page ville");
  else {
    const slug = String(veh.ville).trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    const robot = await (await fetch(`${BASE}/location-voiture/${slug}`, { headers: { "User-Agent": "Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)" } })).text();
    if (!/<h1>Location de voiture à /.test(robot)) p.push(`robot ClaudeBot : page ville inattendue (« ${robot.slice(0, 80)} »)`);
    const humain = await (await fetch(`${BASE}/location-voiture/${slug}`, { headers: { "User-Agent": "Mozilla/5.0 (iPhone) Safari" } })).text();
    if (!/<div id="root">/.test(humain)) p.push("navigateur : l'application n'est pas servie sur /location-voiture/:ville");
  }
  signaler("partage", "/location-voiture/:ville (robot / humain)", p);
}

// Annonces et vitrines lues par les moteurs de réponse (2026-12-14) : GPTBot
// reçoit le contenu (titre h1, données structurées), plus seulement l'aperçu ;
// la vitrine sans adresse courte (/partner/:id) est servie elle aussi.
{
  const p = [];
  const veh = ((await (await fetch(BASE + "/api/vehicles?limit=1")).json().catch(() => ({}))).vehicles || [])[0];
  const proprietaire = veh && (veh.owner?._id || veh.owner);
  if (!veh || !proprietaire) p.push("aucune annonce avec propriétaire pour tester les pages des moteurs de réponse");
  else {
    const gpt = { headers: { "User-Agent": "Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)" } };
    const annonce = await (await fetch(`${BASE}/vehicle/${veh._id}`, gpt)).text();
    if (!/<h1>/.test(annonce) || !/"@type":"Car"/.test(annonce)) p.push(`GPTBot : annonce sans contenu (« ${annonce.slice(0, 80)} »)`);
    const vitrine = await (await fetch(`${BASE}/partner/${proprietaire}`, gpt)).text();
    if (!/<h1>/.test(vitrine) || !/"@type":"Auto(Rental|Dealer)"/.test(vitrine)) p.push(`GPTBot : vitrine /partner/:id sans contenu (« ${vitrine.slice(0, 80)} »)`);
    const humain = await (await fetch(`${BASE}/partner/${proprietaire}`, { headers: { "User-Agent": "Mozilla/5.0 (iPhone) Safari" } })).text();
    if (!/<div id="root">/.test(humain)) p.push("navigateur : l'application n'est pas servie sur /partner/:id");
  }
  signaler("partage", "/vehicle/:id et /partner/:id (GPTBot / humain)", p);
}

const nav = await chromium.launch({ executablePath: EXE, headless: true });

for (const ecran of ECRANS) {
  const ctx = await nav.newContext({ viewport: { width: ecran.width, height: ecran.height }, isMobile: ecran.mobile, hasTouch: ecran.mobile });
  const page = await ctx.newPage();
  const e = ecouter(page);
  // Amorçage : la première navigation n'est jamais contrôlée par le worker.
  await page.goto(BASE + "/", { waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(5000);
  for (const chemin of PAGES_PUBLIQUES) {
    e.vider();
    await page.goto(BASE + chemin, { waitUntil: "domcontentloaded", timeout: 60000 }).catch((x) => e.js.push("navigation : " + x.message.slice(0, 80)));
    await page.waitForTimeout(6000);
    signaler(ecran.nom, chemin, problemesDe(await mesurer(page), e));
  }
  await ctx.close();
}

// ═══ LE VISITEUR QUI REVIENT ═══════════════════════════════════════════════
// Tout ce qui précède est vu par un visiteur neuf. Celui qui REVIENT après un
// déploiement a un service worker installé et une page déjà chargée — c'est
// lui qui a vu du HTML nu le 2026-09-12. Deux situations rejouées :
{
  const ctx = await nav.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto(BASE + "/", { waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(4000);
  await page.goto(BASE + "/plans", { waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(4000);

  // 1) Réseau coupé : il doit voir la page hors ligne autonome — jamais un
  //    index.html en cache dont les fichiers n'existent plus.
  await ctx.setOffline(true);
  await page.goto(BASE + "/services", { waitUntil: "domcontentloaded", timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const horsLigne = await page.evaluate(() => ({
    texte: (document.body.innerText || "").slice(0, 200),
    styles: document.styleSheets.length,
    racine: !!document.getElementById("root"),
  }));
  await ctx.setOffline(false);
  const pbHL = [];
  if (!/Connexion indisponible/.test(horsLigne.texte)) pbHL.push("hors ligne : page de repli non servie — " + JSON.stringify(horsLigne.texte.slice(0, 80)));
  if (horsLigne.racine && horsLigne.styles === 0) pbHL.push("hors ligne : index.html servi SANS ses styles (HTML nu)");
  signaler("retour", "réseau coupé", pbHL);

  // 2) Fichier de l'ancienne version manquant après un déploiement : la page
  //    se recharge UNE fois, puis, si le fichier manque toujours, affiche
  //    l'écran d'erreur — sans jamais boucler.
  let chargements = 0;
  page.on("load", () => { chargements++; });
  await page.route(/\/assets\/Plans-[^/]+\.js$/, (r) => r.abort());
  await page.goto(BASE + "/plans", { waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(9000);
  const apres = await page.evaluate(() => ({
    boundary: /Une erreur s'est produite|Something went wrong/i.test(document.body.innerText || ""),
    drapeau: (() => { try { return !!sessionStorage.getItem("vit-auto-rechargement-apres-deploiement"); } catch { return false; } })(),
  }));
  await page.unroute(/\/assets\/Plans-[^/]+\.js$/);
  const pbDep = [];
  if (!apres.drapeau) pbDep.push("fichier manquant : aucun rechargement tenté");
  if (chargements > 3) pbDep.push(`fichier manquant : ${chargements} chargements — la page BOUCLE`);
  if (!apres.boundary && chargements >= 2) pbDep.push("fichier toujours absent après rechargement : l'écran d'erreur devrait s'afficher");
  signaler("retour", "fichier manquant après déploiement", pbDep);
  await ctx.close();
}

if (ADMIN_ID && ADMIN_PWD) {
  const ctx = await nav.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const e = ecouter(page);
  await page.goto(BASE + "/login", { waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(5000);
  await page.fill("#login-identifier", ADMIN_ID); await page.fill("#login-password", ADMIN_PWD);
  await page.click("form button[type=submit]"); await page.waitForTimeout(8000);
  const connecte = await page.evaluate(() => !!localStorage.getItem("vit-auto-token"));
  if (!connecte) { signaler("connecté", "/login", ["connexion impossible avec les identifiants fournis"]); }
  else {
    for (const chemin of PAGES_CONNECTEES) {
      e.vider();
      await page.goto(BASE + chemin, { waitUntil: "domcontentloaded", timeout: 60000 }).catch((x) => e.js.push("navigation : " + x.message.slice(0, 80)));
      await page.waitForTimeout(chemin === "/kyc" ? 12000 : 7000);
      signaler("connecté", chemin, problemesDe(await mesurer(page), e));
      if (chemin === "/kyc") { e.vider(); signaler("connecté", "/kyc › analyse OCR", await analyserDocumentKyc(page, e)); }
    }

    // Panneau d'administration : chaque entrée du menu, comme un vrai admin.
    e.vider();
    await page.goto(BASE + "/admin", { waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {});
    await page.waitForTimeout(10000);
    // Menu à 29 entrées (14/12/2026) : une entrée peut regrouper plusieurs
    // écrans, présentés en sous-onglets ([data-sous-onglet]). Chaque écran
    // est visité : entrée seule, ou entrée puis chacun de ses sous-onglets.
    const entrees = await page.evaluate(() => [...document.querySelectorAll("button[data-onglet]")].map((b) => b.dataset.onglet));
    if (entrees.length < 25) signaler("admin", "/admin", [`${entrees.length} entrée(s) de menu trouvée(s), au moins 25 attendues`]);
    const ecrans = [];
    for (const id of entrees) {
      await page.evaluate((x) => document.querySelector(`button[data-onglet="${x}"]`)?.click(), id);
      await page.waitForTimeout(1200);
      const sous = await page.evaluate(() => [...document.querySelectorAll("button[data-sous-onglet]")].map((b) => b.dataset.sousOnglet));
      if (sous.length) sous.forEach((k) => ecrans.push({ id, sous: k })); else ecrans.push({ id, sous: null });
    }
    if (ecrans.length < 45) signaler("admin", "/admin", [`${ecrans.length} écran(s) atteint(s) par le menu, au moins 45 attendus`]);
    // Deux temps : les sous-onglets n'existent qu'après le rendu de l'entrée.
    const ouvrir = async ({ id, sous }) => {
      const entree = await page.evaluate((x) => { const b = document.querySelector(`button[data-onglet="${x}"]`); b?.click(); return (b?.textContent || "").trim().slice(0, 22); }, id);
      if (!sous) return entree;
      await page.waitForTimeout(400);
      const sl = await page.evaluate((k) => { const b = document.querySelector(`button[data-sous-onglet="${k}"]`); b?.click(); return (b?.textContent || "").trim().slice(0, 22); }, sous);
      return `${entree} › ${sl}`;
    };
    for (const cible of ecrans) {
      e.vider();
      const nom = await ouvrir(cible);
      await page.waitForTimeout(3000);
      const m = await mesurer(page);
      signaler("admin", nom, problemesDe({ ...m, coupes: 0 }, e, { exigerSw: false }));

      // Actions de CONSULTATION dans l'onglet (jamais valider/refuser/supprimer) :
      // « Afficher les pièces justificatives » plantait tout l'onglet KYC en
      // production (composant jamais importé, 2026-09-16) alors que l'onglet
      // lui-même s'ouvrait sans erreur. Chaque bouton de ce genre est cliqué,
      // l'écran est vérifié, puis l'onglet est rouvert.
      const CONSULTATION = [/afficher les pièces/i, /^examiner/i, /voir les documents/i, /voir le dossier/i, /^(📄 )?documents?( →)?$/i, /^détails?( →)?$/i, /voir le détail/i];
      // Jamais un bouton qui AGIT — le libellé exclut tout verbe de modification.
      const INTERDIT = /g[ée]n[ée]r|valid|refus|supprim|envoy|approuv|relanc|pay|cr[ée]|ajout|enregistr|activ|bloqu|réinitialis|export|import|publi|rejet|accept|résou|clôtur/i;
      for (const motif of CONSULTATION) {
        const libelle = await page.evaluate(({ src, interditSrc }) => {
          const re = new RegExp(src, "i"), interdit = new RegExp(interditSrc, "i");
          const b = [...document.querySelectorAll("button")].find((x) => { const t = (x.textContent || "").trim(); return re.test(t) && !interdit.test(t) && !x.disabled; });
          if (!b) return null; b.click(); return (b.textContent || "").trim().slice(0, 40);
        }, { src: motif.source, interditSrc: INTERDIT.source });
        if (!libelle) continue;
        e.vider();
        await page.waitForTimeout(3500);
        const ma = await mesurer(page);
        signaler("admin", `${nom} › ${libelle}`, problemesDe({ ...ma, coupes: 0 }, e, { exigerSw: false }));
        await page.keyboard.press("Escape").catch(() => {});
        if (ma.boundary) {
          // La frontière d'erreur a remplacé le panneau : le rouvrir pour la suite.
          await page.goto(BASE + "/admin", { waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {});
          await page.waitForTimeout(6000);
          await ouvrir(cible);
          await page.waitForTimeout(3000);
        }
      }
    }

    // Déconnexion PROPRE en fin de vérification : chaque connexion ajoute un
    // appareil à la session du compte, plafonnée à cinq. Sans cela, quelques
    // pushs suffisaient à évincer la session de l'exploitant sur son propre
    // téléphone. Même appel que le bouton « Déconnexion » de l'interface.
    const deconnexion = await page.evaluate(async () => {
      try {
        const r = await fetch("/api/auth/revoke-token", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("vit-auto-token")}` },
          body: JSON.stringify({ refreshToken: localStorage.getItem("vit-auto-refresh") }),
        });
        return r.status;
      } catch { return 0; }
    });
    if (deconnexion !== 200) signaler("admin", "déconnexion de la session de vérification", [`HTTP ${deconnexion} — la session restera comptée parmi les cinq appareils`]);
  }
  await ctx.close();
} else {
  console.log("\n(pages connectées et administration non vérifiées : VERIF_ADMIN_ID / VERIF_ADMIN_PWD absents)");
}

// ═══ LES VERSIONS LINGUISTIQUES ════════════════════════════════════════════
// Le balayage ci-dessus ne visite que les chemins FRANÇAIS. Depuis que le
// sitemap annonce /en/, /ar/, /es/ et /zh/, plus rien ne prouvait que ces
// adresses s'affichent : sur une application monopage, TOUTE adresse renvoie
// 200, y compris une route qui ne résout pas. Seul un vrai navigateur le dit.
//
// On vérifie trois choses par langue, chacune correspondant à une panne déjà
// vue ailleurs : la page rend du contenu (basename du routeur correct),
// <html lang>/dir suivent l'adresse (l'arabe doit passer en RTL), et
// useDocumentMeta pose bien canonical + les cinq alternates réciproques —
// c'est le pendant navigateur du test serveur sur le sitemap.
{
  const ATTENDU = [
    { chemin: "/en/faq",        lang: "en",      dir: "ltr" },
    { chemin: "/ar/catalogue",  lang: "ar",      dir: "rtl" },
    { chemin: "/es/plans",      lang: "es",      dir: "ltr" },
    { chemin: "/zh/services",   lang: "zh-Hans", dir: "ltr" },
  ];
  const ctx = await nav.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  for (const cas of ATTENDU) {
    const problemes = [];
    await page.goto(BASE + cas.chemin, { waitUntil: "domcontentloaded", timeout: 60000 })
      .catch((x) => problemes.push("navigation : " + x.message.slice(0, 80)));
    await page.waitForTimeout(5000);
    const vu = await page.evaluate(() => ({
      lang: document.documentElement.lang,
      dir: document.documentElement.dir || "ltr",
      texte: (document.querySelector("main, #root") || document.body).innerText.trim().length,
      canonical: document.querySelector('link[rel="canonical"]')?.href || "",
      alternates: [...document.querySelectorAll('link[rel="alternate"]')].map((l) => `${l.hreflang} ${l.href}`),
    }));
    if (vu.lang !== cas.lang) problemes.push(`<html lang> vaut « ${vu.lang} » au lieu de « ${cas.lang} »`);
    if (vu.dir !== cas.dir) problemes.push(`direction « ${vu.dir} » au lieu de « ${cas.dir} »`);
    // Une route non résolue rend une page quasi vide : le seuil attrape le cas
    // où le basename du routeur ne correspond pas au préfixe de l'adresse.
    if (vu.texte < 400) problemes.push(`page quasi vide (${vu.texte} caractères) — le préfixe de langue ne résout pas`);
    if (!vu.canonical.includes(cas.chemin)) problemes.push(`canonical « ${vu.canonical} » ne désigne pas cette version`);
    // Cinq langues + x-default, chacune devant se désigner elle-même.
    if (vu.alternates.length !== 6) problemes.push(`${vu.alternates.length} alternates au lieu de 6`);
    // Les alternates portent le domaine PUBLIC (vit-auto.com), pas celui du
    // serveur local : on compare le chemin, pas l'origine.
    if (!vu.alternates.some((a) => a.startsWith("x-default ") && new URL(a.slice(10)).pathname === cheminFrancais(cas.chemin))) {
      problemes.push(`x-default absent ou ne renvoyant pas au français : ${vu.alternates.join(" | ").slice(0, 160)}`);
    }
    if (!vu.alternates.some((a) => a.startsWith(`${cas.lang} `) && a.endsWith(cas.chemin))) {
      problemes.push(`la page ne se déclare pas elle-même comme version ${cas.lang}`);
    }
    signaler("langues", cas.chemin, problemes);
  }
  await ctx.close();
}

await nav.close();
console.log(anomalies === 0 ? "\n✓ Aucune anomalie — publication possible." : `\n✗ ${anomalies} anomalie(s) — NE PAS pousser.`);
process.exit(anomalies === 0 ? 0 : 1);
