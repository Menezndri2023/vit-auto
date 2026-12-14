// ── Administration POSTE PAR POSTE, dans un vrai navigateur (2026-12-14) ────
//
// La garde ne balayait le panneau qu'avec l'administrateur GÉNÉRAL, qui passe
// partout. Les cinq postes restreints (gouvernance du 30/11) n'étaient jamais
// ouverts : un écran affiché à un poste mais refusé par le serveur (403), ou
// un écran réservé à la Direction resté visible, passait inaperçu.
// Pour chaque poste semé par apiLocale.mjs (poste-<clé>@vitauto-fixtures.fr) :
//   1. chaque entrée du menu et chacun de ses sous-onglets s'ouvre sans
//      plantage ni réponse HTTP ≥ 400 ;
//   2. les écrans hors du poste sont absents du menu (rôles et journal d'audit
//      pour tous ; identités et conversations pour la lecture seule…) ;
//   3. un lien direct ?tab= vers un écran interdit n'affiche pas cet écran.
// Rien n'est modifié : seules des consultations.
//
//   node scripts/parcoursPostes.mjs [http://localhost:4180]
import { chromium } from "playwright-core";
import { readdirSync, existsSync } from "fs";
import { join } from "path";
import { homedir } from "os";

const racine = join(homedir(), "Library", "Caches", "ms-playwright");
const dossier = readdirSync(racine).filter((x) => x.startsWith("chromium-")).sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]))[0];
const EXE = process.env.CHROMIUM_PATH || ["chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing", "chrome-mac/Chromium.app/Contents/MacOS/Chromium", "chrome-linux/chrome"].map((r) => join(racine, dossier, r)).find(existsSync);
const BASE = process.argv.find((a) => a.startsWith("http")) || "http://localhost:4180";
const PWD = process.env.VERIF_SEME_PWD;
if (!PWD) { console.error("VERIF_SEME_PWD requis (apiLocale le publie)"); process.exit(2); }

// Écrans qu'un poste ne doit PAS voir (clé d'onglet → raison). Miroir de
// TAB_SCOPES (AdminPanel.jsx) et de LECTURE_SEULE_DOMAINES (serveur).
const DIRECTION = ["roles", "audit"];
const POSTES = {
  operations_conformite: { interdits: [...DIRECTION, "factures", "commissions", "support", "whatsapp", "import_export"] },
  support:               { interdits: [...DIRECTION, "factures", "kyc", "users", "catalogue", "bookings"] },
  finance:               { interdits: [...DIRECTION, "kyc", "users", "support", "reviews", "catalogue"] },
  import_export:         { interdits: [...DIRECTION, "kyc", "users", "factures", "support", "bookings"] },
  lecture_seule:         { interdits: [...DIRECTION, "kyc", "partner_verif", "users", "support", "whatsapp", "chat_supervision"] },
};

const anomalies = [];
const ok = (m) => console.log(`✓ ${m}`);
const ko = (m) => { anomalies.push(m); console.log(`✗ ${m}`); };
const BRUIT = /ipapi\.co|sentry|favicon|accounts\.google\.com\/gsi|GSI_LOGGER|AudioContext/;

function ecouter(page) {
  const js = [], http = [];
  page.on("pageerror", (e) => js.push(String(e).slice(0, 140)));
  // Même filtre que verifierLocalement.mjs : le texte ET l'URL d'origine
  // (« Failed to load resource » ne porte l'URL que dans location()).
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const texte = m.text(), url = m.location()?.url || "";
    if (BRUIT.test(texte) || BRUIT.test(url) || /status of \d{3}/.test(texte)) return;
    js.push(texte.slice(0, 120) + (url ? ` [${url.replace(/^https?:\/\/[^/]+/, "").slice(0, 70)}]` : ""));
  });
  // URL de la requête en échec : le message console « Failed to load
  // resource » ne la donne pas.
  page.on("requestfailed", (r) => { if (!BRUIT.test(r.url())) js.push(`requête en échec (${r.failure()?.errorText}) ${r.url().replace(/^https?:\/\/[^/]+/, "").slice(0, 80)}`); });
  page.on("response", (r) => { if (r.status() >= 400 && /\/api\//.test(r.url()) && !BRUIT.test(r.url())) http.push(`${r.status()} ${r.request().method()} ${r.url().replace(/^https?:\/\/[^/]+/, "").slice(0, 80)}`); });
  return { js, http, vider() { js.length = 0; http.length = 0; } };
}

const browser = await chromium.launch({ executablePath: EXE });
for (const [cle, attendu] of Object.entries(POSTES)) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const e = ecouter(page);
  await page.goto(BASE + "/login", { waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {});
  await page.waitForSelector("#login-identifier", { timeout: 20000 }).catch(() => {});
  await page.fill("#login-identifier", `poste-${cle}@vitauto-fixtures.fr`).catch(() => {});
  await page.fill("#login-password", PWD).catch(() => {});
  await page.click("form button[type=submit]").catch(() => {});
  await page.waitForTimeout(6000);
  if (!(await page.evaluate(() => !!localStorage.getItem("vit-auto-token")))) { ko(`${cle} : connexion impossible`); await ctx.close(); continue; }

  e.vider();
  await page.goto(BASE + "/admin", { waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(8000);
  const entrees = await page.evaluate(() => [...document.querySelectorAll("button[data-onglet]")].map((b) => b.dataset.onglet));
  if (!entrees.length) { ko(`${cle} : menu vide`); await ctx.close(); continue; }
  if (e.http.length || e.js.length) ko(`${cle} › ouverture du panneau : ${[...new Set([...e.http, ...e.js])].slice(0, 4).join(" ; ")}`);

  // 1. Chaque écran visible s'ouvre proprement.
  const vus = new Set();
  let ecrans = 0;
  for (const id of entrees) {
    e.vider();
    const nom = await page.evaluate((x) => { const b = document.querySelector(`button[data-onglet="${x}"]`); b?.click(); return (b?.textContent || "").trim().slice(0, 28); }, id);
    await page.waitForTimeout(2500);
    const sous = await page.evaluate(() => [...document.querySelectorAll("button[data-sous-onglet]")].map((b) => b.dataset.sousOnglet));
    const cibles = sous.length ? sous : [null];
    for (const k of cibles) {
      if (k) { e.vider(); await page.evaluate((x) => document.querySelector(`button[data-sous-onglet="${x}"]`)?.click(), k); await page.waitForTimeout(2500); }
      const cleEcran = k || await page.evaluate(() => new URL(location.href).searchParams.get("tab")) || id;
      vus.add(cleEcran); ecrans += 1;
      const boundary = await page.evaluate(() => /Une erreur s'est produite/i.test(document.body.innerText || ""));
      const p = [];
      if (boundary) p.push("ErrorBoundary");
      if (e.js.length) p.push("JS : " + [...new Set(e.js)].slice(0, 2).join(" ; "));
      if (e.http.length) p.push("HTTP ≥ 400 : " + [...new Set(e.http)].slice(0, 4).join(" ; "));
      const libelle = `${cle} › ${nom}${k ? " › " + k : ""}`;
      if (p.length) ko(`${libelle} — ${p.join(" | ")}`);
    }
  }
  ok(`${cle} : ${entrees.length} entrée(s), ${ecrans} écran(s) parcourus`);

  // 2. Écrans interdits absents du menu (clés vues via data-sous-onglet, ou
  //    via data-onglet pour une entrée à écran unique).
  const presentsInterdits = attendu.interdits.filter((k) => vus.has(k) || entrees.includes(k));
  if (presentsInterdits.length) ko(`${cle} : écrans hors du poste visibles dans le menu → ${presentsInterdits.join(", ")}`);
  else ok(`${cle} : aucun écran hors du poste dans le menu (${attendu.interdits.length} contrôlés)`);

  // 3. Lien direct vers un écran réservé à la Direction.
  e.vider();
  await page.goto(BASE + "/admin?tab=roles", { waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(5000);
  const rolesAffiche = await page.evaluate(() => /Rôles et permissions|Nommer un administrateur|Promouvoir/i.test(document.querySelector("main")?.innerText || document.body.innerText || ""));
  if (rolesAffiche) ko(`${cle} : /admin?tab=roles affiche l'écran des rôles`);
  else ok(`${cle} : lien direct vers « Rôles » sans effet`);

  await ctx.close();
}
await browser.close();

console.log(anomalies.length ? `\n✗ ${anomalies.length} anomalie(s) sur les postes d'administration.` : "\n✓ Postes d'administration : aucune anomalie.");
process.exit(anomalies.length ? 1 : 0);
