import { describe, it, expect, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, simulerApi, connecter, utilisateurTest } from "../test/renderPage";
import Favorites from "./Favorites";
import Cart from "./Cart";
import Loyalty from "./Loyalty";
import MesAlertes from "./MesAlertes";
import MesImportations from "./MesImportations";
import Profile from "./Profile";

// 27/12/2026 : les pages du compte client (favoris, panier, fidélité,
// alertes, importations, profil) restaient en français pour un visiteur qui
// parcourait le site en arabe.
const choisirLangue = (code) => { try { localStorage.setItem("vit_lang", code); } catch { /* stockage indisponible */ } };
afterEach(() => { try { localStorage.removeItem("vit_lang"); localStorage.removeItem("vit-auto-user"); } catch { /* idem */ } });

// Session déjà ouverte au premier rendu (utilisateur mémorisé) : ces pages
// renvoient vers la connexion tant qu'aucun utilisateur n'est connu.
const client = () => {
  const u = utilisateurTest("client", { kycStatus: "VERIFIE", firstName: "Salma", lastName: "Bennani", email: "s@example.test", referralCode: "SALMA1" });
  try { localStorage.setItem("vit-auto-user", JSON.stringify(u)); } catch { /* stockage indisponible */ }
  return u;
};

describe("Compte client — pages traduites en arabe", () => {
  it("favoris, panier et alertes vides", async () => {
    choisirLangue("ar");
    const u = client(); connecter(u);
    simulerApi({ user: u, routes: { "/api/favorites": { favorites: [] }, "/api/alertes": { alertes: [] } } });

    const f = renderPage(<Favorites />, { route: "/ar/favorites", path: "/ar/favorites" });
    expect(await screen.findByText("لا توجد مفضلات حتى الآن.")).toBeTruthy();
    expect(f.container.textContent).not.toMatch(/Mes favoris|Aucun favori|Explorer le catalogue/);
    f.unmount();

    const c = renderPage(<Cart />, { route: "/ar/cart", path: "/ar/cart" });
    expect(screen.getByText("سلتك فارغة.")).toBeTruthy();
    expect(c.container.textContent).not.toMatch(/Mon panier|Votre panier est vide|Réservez plusieurs/);
    c.unmount();

    const a = renderPage(<MesAlertes />, { route: "/ar/alertes", path: "/ar/alertes" });
    expect(await screen.findByText("فتح الكتالوج")).toBeTruthy();
    expect(a.container.textContent).not.toMatch(/Aucune alerte|Nous vous prévenons|Ouvrir le catalogue/);
  });

  it("fidélité : paliers, avantages et historique", async () => {
    choisirLangue("ar");
    const u = client(); connecter(u);
    simulerApi({ user: u, routes: {
      "/api/loyalty/me/history": { transactions: [{ _id: "t1", type: "credit", reason: "booking_completed", points: 120, createdAt: "2026-12-20T10:00:00Z" }], pages: 1 },
      "/api/loyalty/me": { points: 120, lifetimePoints: 120, tier: { key: "bronze", label: "Bronze", minLifetimePoints: 0 }, nextTier: { key: "argent", label: "Argent", minLifetimePoints: 5000 }, pointsToNextTier: 4880, pointsValueUSD: 1.2 },
      "/api/loyalty/tiers": { tiers: [
        { key: "bronze", label: "Bronze", minLifetimePoints: 0, multiplier: 1, perks: ["Points sur chaque commande complétée"] },
        { key: "argent", label: "Argent", minLifetimePoints: 5000, multiplier: 1.25, perks: ["+25% de points sur chaque commande", "Support prioritaire"] },
      ] },
    } });
    const { container } = renderPage(<Loyalty />, { route: "/ar/loyalty", path: "/ar/loyalty" });

    expect(await screen.findByText(/برنامج الولاء/)).toBeTruthy();
    expect(container.textContent).toMatch(/تبقّى 4880 نقطة لبلوغ مستوى فضي/);
    expect(container.textContent).toMatch(/دعم ذو أولوية/);
    expect(container.textContent).toMatch(/طلب مكتمل/);
    expect(container.textContent).not.toMatch(/Programme de fidélité|Plus que|Les paliers|Support prioritaire|Commande complétée|Argent|Dès l'inscription|Historique/);
  });

  it("importations : liste vide", async () => {
    choisirLangue("ar");
    const u = client(); connecter(u);
    simulerApi({ user: u, routes: { "/api/dossiers-import/mes": { dossiers: [] } } });
    const { container } = renderPage(<MesImportations />, { route: "/ar/mes-importations", path: "/ar/mes-importations" });
    expect(await screen.findByText("ليس لديك ملف استيراد بعد.")).toBeTruthy();
    expect(container.textContent).not.toMatch(/Mes importations|Faire importer|Suivez chaque étape/);
  });

  it("profil : vérification d'identité et onglets", async () => {
    choisirLangue("ar");
    const u = client(); connecter(u);
    simulerApi({ user: u, routes: { "/api/users/me": { user: u } } });
    const { container } = renderPage(<Profile />, { route: "/ar/profile", path: "/ar/profile" });
    expect(await screen.findByText("التحقق من الهوية")).toBeTruthy();
    expect(container.textContent).toMatch(/تم التحقق من هويتك/);
    expect(container.textContent).not.toMatch(/Vérification d'identité|Statut de votre pièce|Votre identité est vérifiée|Détermine les annonces|Notifications|Pays/);
  });
});
