import { chromium } from "playwright-core";
import { readdirSync, existsSync, readFileSync, mkdirSync } from "fs";
import { join } from "path";
import { homedir } from "os";

const racine = join(homedir(), "Library", "Caches", "ms-playwright");
const d = readdirSync(racine).filter((x) => x.startsWith("chromium-")).sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]))[0];
const EXE = ["chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing", "chrome-mac/Chromium.app/Contents/MacOS/Chromium"].map((r) => join(racine, d, r)).find(existsSync);

const SITE = "https://vit-auto.com";
const API = "https://vit-auto-api.onrender.com";
const creds = readFileSync(join(homedir(), "Desktop", "COMPTE-REVIEW-APPLE.txt"), "utf8");
const email = creds.match(/User name : (.*)/)[1].trim();
const password = creds.match(/Password  : (.*)/)[1].trim();
const OUT = join(homedir(), "Desktop", "Captures-App-Store");

// Apple : iPhone 6,7" = 1290×2796 (430×932 @3x) ; iPad 13" = 2064×2752 (1032×1376 @2x)
// Apple accepte, selon le créneau : iPhone 6,9" 1320×2868 · 6,7" 1290×2796 ·
// 6,5" 1284×2778 · iPad 13" 2064×2752 · 12,9" 2048×2732. Le créneau proposé
// par App Store Connect varie selon le compte : on produit les quatre.
const UA_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 VIT-AUTO-iOS";
const UA_IPAD   = "Mozilla/5.0 (iPad; CPU OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 VIT-AUTO-iOS";
const UA_ANDROID     = "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36 VIT-AUTO-Android";
const UA_ANDROID_TAB = "Mozilla/5.0 (Linux; Android 15; Pixel Tablet) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 VIT-AUTO-Android";
const APPAREILS = {
  "iphone-6.7": { viewport: { width: 430,  height: 932  }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: UA_IPHONE },
  "iphone-6.5": { viewport: { width: 428,  height: 926  }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: UA_IPHONE },
  "ipad-13":    { viewport: { width: 1032, height: 1376 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: UA_IPAD },
  "ipad-12.9":  { viewport: { width: 1024, height: 1366 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: UA_IPAD },
  // Google Play refuse une capture dont le grand côté dépasse 2× le petit :
  // les formats iPhone (ratio 2,16) y sont REJETÉS. 9:16 et 16:10 passent.
  "android-telephone": { viewport: { width: 360, height: 640 },  deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: UA_ANDROID },
  "android-tablette":  { viewport: { width: 800, height: 1280 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: UA_ANDROID_TAB },
};
// `node scripts/capturesAppStore.mjs android` → seulement les formats dont le
// nom contient « android » ; sans argument, tous.
const FILTRE = process.argv[2] || "";

const r = await fetch(`${API}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ identifier: email, password }) });
const session = await r.json();
if (!session.token && !session.accessToken) throw new Error("login échoué : " + JSON.stringify(session).slice(0, 200));

const PAGES = [
  ["01-accueil",        "/",                                  false],
  ["02-catalogue",      "/catalogue",                         false],
  ["03-vehicule",       "/vehicle/6aa32ff4ed8dcf57375c543c",  false],
  ["04-import-export",  "/import-export",                     false],
  ["05-reservation",    "/booking/6aa32ff4ed8dcf57375c543c",  true],
  // Loisirs plutôt que l'espace client : le compte de démonstration n'a
  // aucune réservation, la capture montrait « Aucune réservation ».
  ["06-loisirs",        "/catalogue?mode=Autres",             false],
  ["07-verification",   "/kyc",                               true],
];

const browser = await chromium.launch({ executablePath: EXE, headless: true });
for (const [nom, cfg] of Object.entries(APPAREILS).filter(([n]) => n.includes(FILTRE))) {
  const ctx = await browser.newContext({ ...cfg, locale: "fr-FR", timezoneId: "Africa/Abidjan" });
  // Pas de splash/service worker : on capture le site rendu, comme l'app.
  await ctx.addInitScript(() => { try { localStorage.setItem("vit-auto-splash-seen", "1"); localStorage.setItem("vit-auto-guide-client", "1"); sessionStorage.setItem("vit_pays_choisi", "MA"); } catch {} });
  // Pays figé : sinon la détection par IP suit la machine qui capture (un Mac
  // vu « Portugal » affichait « Aucune annonce disponible en Portugal »).
  mkdirSync(join(OUT, nom), { recursive: true });
  const page = await ctx.newPage();
  for (const [fichier, chemin, connecte] of PAGES) {
    if (connecte) {
      await page.goto(SITE + "/", { waitUntil: "domcontentloaded" });
      await page.evaluate((s) => {
        localStorage.setItem("vit-auto-token", s.token || s.accessToken);
        if (s.refreshToken) localStorage.setItem("vit-auto-refresh", s.refreshToken);
        if (s.user) localStorage.setItem("vit-auto-user", JSON.stringify(s.user));
      }, session);
    }
    await page.goto(SITE + chemin, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
    await page.waitForTimeout(chemin === "/catalogue" ? 8000 : 2500);
    // Consentement « Vos données » demandé au compte de démonstration après
    // une mise à jour des conditions : il masquait les écrans connectés.
    if (await page.getByText("Vos données", { exact: true }).isVisible().catch(() => false)) {
      for (const c of await page.locator('[role="dialog"] input[type="checkbox"], input[type="checkbox"]').all()) await c.check().catch(() => {});
      await page.getByRole("button", { name: /J'accepte et je continue/ }).click().catch(() => {});
      await page.waitForTimeout(2500);
    }
    // Ferme les bandeaux (cookies, guide) s'ils existent
    for (const t of ["Accepter", "J'ai compris", "Fermer", "Compris"]) {
      const b = page.getByRole("button", { name: t }).first();
      if (await b.isVisible().catch(() => false)) { await b.click().catch(() => {}); await page.waitForTimeout(400); }
    }
    // Catalogue sur téléphone : l'en-tête (modes, recherche, filtres) occupe
    // tout l'écran ; on fait défiler jusqu'aux premières annonces.
    if (chemin.startsWith("/catalogue") && cfg.viewport.width < 600) {
      const tri = page.locator('select:has(option:text-is("Par défaut"))').first();
      const b = await tri.boundingBox().catch(() => null);
      if (b) { await page.evaluate((y) => window.scrollBy(0, y), b.y + b.height - 44); await page.waitForTimeout(1500); }
      // Le bouton « Retour en haut » apparaît après défilement : hors capture.
      await page.addStyleTag({ content: '[aria-label="Retour en haut"]{display:none!important}' }).catch(() => {});
    }
    const out = join(OUT, nom, `${fichier}.png`);
    await page.screenshot({ path: out, fullPage: false });
    console.log(nom, fichier, "→", page.url().replace(SITE, ""));
  }
  await ctx.close();
}
await browser.close();
