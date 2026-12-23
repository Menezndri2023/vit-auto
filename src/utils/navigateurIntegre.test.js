import { describe, it, expect } from "vitest";
import { navigateurIntegre, lienOuvrirChrome } from "./navigateurIntegre";

// Navigateur de Facebook / Instagram (23/12/2026) : Google y refuse la connexion.
const FB_ANDROID = "Mozilla/5.0 (Linux; Android 14; SM-A546B) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/490.0.0.38.109;]";
const FB_IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/490.0.0.40.107;]";
const INSTAGRAM = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 360.0.0.30.109";
const CHROME = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
const SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1";

describe("navigateurIntegre", () => {
  it("reconnaît Facebook (Android et iPhone) et Instagram", () => {
    for (const ua of [FB_ANDROID, FB_IOS, INSTAGRAM]) expect(navigateurIntegre(ua)).toBe(true);
  });
  it("ne se trompe pas sur Chrome ni Safari", () => {
    for (const ua of [CHROME, SAFARI, ""]) expect(navigateurIntegre(ua)).toBe(false);
  });
});

describe("lienOuvrirChrome", () => {
  it("Android : rouvre la même page, paramètres compris, dans Chrome", () => {
    expect(lienOuvrirChrome("https://vit-auto.com/register?role=partenaire&activite=loisirs", FB_ANDROID))
      .toBe("intent://vit-auto.com/register?role=partenaire&activite=loisirs#Intent;scheme=https;package=com.android.chrome;end");
  });
  it("iPhone ou adresse non sécurisée : aucun lien", () => {
    expect(lienOuvrirChrome("https://vit-auto.com/register", FB_IOS)).toBeNull();
    expect(lienOuvrirChrome("http://localhost:5173/register", FB_ANDROID)).toBeNull();
  });
});
