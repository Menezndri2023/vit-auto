// ── Autotest du contrôle d'écran (lot 5, 25/12/2026) ───────────────────────
//
// Une garde qui ne peut pas échouer est pire que pas de garde. Ce script
// injecte, sur de vraies pages du paquet construit, chacun des défauts que
// scripts/controleEcran.mjs doit voir — dont ceux réellement trouvés au lot 4
// — et vérifie qu'il les signale, puis qu'il ne signale RIEN sur la page
// intacte. Branché dans le hook avant les parcours.
//
//   node scripts/controleEcran.autotest.mjs [http://localhost:4180]
import { chromium } from "playwright-core";
import { existsSync, readdirSync } from "fs";
import { join } from "path";
import { homedir } from "os";
import { controlerEcran } from "./controleEcran.mjs";

const BASE = process.argv.find((a) => a.startsWith("http")) || "http://localhost:4180";
const racine = join(homedir(), "Library", "Caches", "ms-playwright");
const EXE = process.env.CHROMIUM_PATH || (existsSync(racine) ? readdirSync(racine).filter((d) => d.startsWith("chromium-")).sort().reverse()
  .flatMap((d) => ["chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing", "chrome-mac/Chromium.app/Contents/MacOS/Chromium", "chrome-linux/chrome"].map((r) => join(racine, d, r)))
  .find(existsSync) : undefined);

const CAS = [
  ["page intacte : aucune anomalie", "/", null, null],
  ["débordement horizontal", "/", () => { const d = document.createElement("div"); d.style.cssText = "width:700px;height:20px"; d.textContent = "large"; document.querySelector("main").prepend(d); }, /plus large que l'écran/],
  ["texte sans retour à la ligne qui sort de sa boîte", "/", () => { const p = document.createElement("p"); p.style.cssText = "white-space:nowrap;margin:0 16px"; p.textContent = "Aucune offre dans votre pays pour le moment : voici les offres internationales, Maroc en tête"; document.querySelector("main").prepend(p); }, /plus large que l'écran.*« Aucune offre/],
  ["bouton recouvert", "/", () => {
    const btn = [...document.querySelectorAll("main a[href], main button")].find((e) => { const b = e.getBoundingClientRect(); return b.top > 80 && b.bottom < 600 && b.width > 40; });
    const b = btn.getBoundingClientRect(); const c = document.createElement("div");
    c.style.cssText = `position:absolute;left:${b.left}px;top:${b.top + scrollY}px;width:${b.width}px;height:${b.height}px;background:rgba(0,0,0,.01);z-index:50`;
    document.body.appendChild(c);
  }, /recouvert par/],
  ["lot 4 : carte de bienvenue sous la barre du bas", "/", () => {
    const c = document.createElement("div"); c.setAttribute("role", "dialog"); c.setAttribute("aria-label", "Guide de bienvenue");
    c.style.cssText = "position:fixed;left:10px;right:10px;bottom:10px;height:240px;background:#fff;z-index:900"; c.textContent = "Bienvenue";
    document.body.appendChild(c);
  }, /passe sous la barre du bas/],
  ["lot 4 : pastilles de frise chevauchées", "/vendor/submit-part", () => {
    for (const w of document.querySelectorAll("[class*=stepWrap]")) w.style.marginLeft = "-60px";
  }, /pastilles .* se chevauchent/],
  ["lot 4 : même message deux fois", "/", () => {
    for (let i = 0; i < 2; i++) { const t = document.createElement("div"); t.setAttribute("role", "status"); t.textContent = "Accord signé : votre offre est active."; document.body.appendChild(t); }
  }, /message affiché deux fois/],
  ["lot 4 : « undefined » dans un texte", "/", () => {
    const p = document.createElement("p"); p.textContent = "Référence : VA-FPA-undefined"; document.querySelector("main").prepend(p);
  }, /valeur technique affichée/],
];

const nav = await chromium.launch({ executablePath: EXE, headless: true });
const echecs = [];
const ctx = await nav.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "fr-FR" });
await ctx.addInitScript(() => { try { sessionStorage.setItem("vit_splash_shown", "1"); } catch {} });
const page = await ctx.newPage();
// La frise des parcours de publication exige un partenaire connecté.
if (process.env.VERIF_PARTNER_ID && process.env.VERIF_SEME_PWD) {
  await page.goto(BASE + "/login", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.fill("#login-identifier", process.env.VERIF_PARTNER_ID); await page.fill("#login-password", process.env.VERIF_SEME_PWD);
  await page.locator("button[type=submit]").first().click(); await page.waitForTimeout(2500);
  // Le guide de bienvenue (fenêtre voulue) ne doit pas fausser le cas « intact ».
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith("vit-welcome-guide-seen-")) localStorage.setItem(k, "1"); });
}
for (const [nom, chemin, injecter, attendu] of CAS) {
  await page.goto(BASE + chemin, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(1200);
  if (injecter) await page.evaluate(injecter).catch((e) => echecs.push(`${nom} : injection impossible (${e.message.split("\n")[0]})`));
  await page.waitForTimeout(200);
  const a = await controlerEcran(page, nom);
  const bon = attendu ? a.some((x) => attendu.test(x)) : a.length === 0;
  console.log(`${bon ? "✓" : "✗"} ${nom}${bon ? "" : " — " + (a.join(" | ").slice(0, 300) || "rien signalé")}`);
  if (!bon) echecs.push(nom);
}
await nav.close();
if (echecs.length) { console.log(`\n✗ contrôle d'écran : ${echecs.length} règle(s) qui ne détectent pas leur défaut — la garde n'est pas fiable.`); process.exit(1); }
console.log("\n✓ contrôle d'écran : chaque règle détecte son défaut, rien sur une page intacte.");
