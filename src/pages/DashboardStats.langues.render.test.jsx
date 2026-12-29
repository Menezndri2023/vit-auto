import { describe, it, expect, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, connecter, utilisateurTest, simulerApi, surveillerErreurs, MOTIFS_DE_PLANTAGE } from "../test/renderPage";

import DashboardStats from "./DashboardStats";

// Page des statistiques (29/12/2026) : les vrais chiffres du registre unique
// des transactions, tous services, chacun dans sa devise — jamais convertis
// ni additionnés entre devises —, dans la langue de l'interface.
const mois = ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"].map((m, i) => ({ mois: m, terminees: i === 5 ? 7 : 0, volume: i === 5 ? { MAD: 153080, EUR: 12150 } : {} }));
const plateforme = {
  portee: "plateforme", jours: 30, transactions: 11,
  parStatut: { en_cours: 2, terminee: 7, annulee: 2, litige: 0 }, tauxConversion: 64, tauxAnnulation: 18,
  volumeTermine: { MAD: 153080, EUR: 12150 }, montantEnCours: { EUR: 50000, MAD: 900 }, panierMoyen: { MAD: 38270, EUR: 6075 },
  logistiqueDeclaree: { EUR: 800 },
  parService: {
    location: { total: 4, terminees: 2, enCours: 1, annulees: 1, litiges: 0, volume: { MAD: 2200, EUR: 150 } },
    loisirs: { total: 1, terminees: 1, enCours: 0, annulees: 0, litiges: 0, volume: { MAD: 500 } },
    vente: { total: 2, terminees: 1, enCours: 0, annulees: 1, litiges: 0, volume: { MAD: 150000 } },
    import_export: { total: 2, terminees: 1, enCours: 1, annulees: 0, litiges: 0, volume: { EUR: 12000 } },
    logistique: { total: 1, terminees: 1, enCours: 0, annulees: 0, litiges: 0, volume: { EUR: 800 } },
  },
  parMois: mois,
  classement: [{ service: "vente", libelle: "Dacia Duster", terminees: 1, volume: { MAD: 150000 } }],
  detailVerrouille: null,
  commissions: { ecritures: 3, total: { MAD: 3220, EUR: 240 }, parEtat: { pending: { MAD: 220, EUR: 240 }, confirmed: { MAD: 3000 } } },
  offres: { publiees: 12, enAttente: 3 },
};
const partenaireGratuit = {
  ...plateforme, portee: "partenaire", volumeTermine: { MAD: 153080 }, parMois: null, classement: null,
  detailVerrouille: "Les statistiques sont réservées à l'Espace Pro.",
};

const ouvrir = (role, reponse, lang) => {
  if (lang) localStorage.setItem("vit_lang", lang);
  const u = utilisateurTest(role, { firstName: "Rachid" });
  connecter(u);
  localStorage.setItem("vit-auto-user", JSON.stringify(u));
  const api = simulerApi({ user: u, routes: { "/api/analytics/transactions": reponse } });
  renderPage(<DashboardStats />, { route: "/stats" });
  return api;
};
const texte = (el) => el.textContent.replace(/\s/g, " ");

describe("Statistiques — vrais chiffres, par devise, dans la langue", () => {
  afterEach(() => { localStorage.removeItem("vit_lang"); localStorage.removeItem("vit-auto-user"); });

  it("administration en français : toute la plateforme, chaque devise à part, commissions du registre", async () => {
    const { appels } = ouvrir("admin", plateforme);
    expect(await screen.findByText("Statistiques globales", {}, { timeout: 4000 })).toBeTruthy();
    expect(appels.some((u) => u.includes("/api/analytics/transactions?jours=30"))).toBe(true);
    const volume = screen.getByText("Volume d'affaires terminé").previousSibling;
    expect(texte(volume)).toMatch(/153[ .]080 DH · 12[ .]150([,.]00)? €/);
    expect(texte(screen.getByText("Montant en cours").previousSibling)).toMatch(/50[ .]000([,.]00)? € · 900 DH/);
    expect(screen.getByText("Commissions VIT AUTO")).toBeTruthy();
    expect(texte(screen.getByText("Total calculé").previousSibling)).toMatch(/3[ .]220 DH · 240([,.]00)? €/);
    expect(screen.getByText("Loisirs")).toBeTruthy();
    expect(screen.getByText("Import-export")).toBeTruthy();
    expect(screen.getByText(/800([,.]00)? € \(déclaré\)/)).toBeTruthy();
    expect(screen.getByText("Dacia Duster")).toBeTruthy();
    expect(screen.getByText("7 terminées")).toBeTruthy();
  });

  it("partenaire sans Espace Pro : ses totaux, le détail statistique remplacé par le message de la formule", async () => {
    ouvrir("partenaire", partenaireGratuit);
    expect(await screen.findByText("Mes performances", {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText("Statistiques de Rachid — 12 annonces publiées.")).toBeTruthy();
    expect(texte(screen.getByText("Revenus sur la période").previousSibling)).toMatch(/153[ .]080 DH$/);
    expect(screen.getByText("Commissions dues à VIT AUTO")).toBeTruthy();
    expect(screen.getAllByText("Les statistiques sont réservées à l'Espace Pro.")).toHaveLength(2);
    expect(screen.queryByText("Dacia Duster")).toBeNull();
  });

  it("en arabe : textes traduits, montants toujours dans leur devise", async () => {
    const erreurs = surveillerErreurs();
    ouvrir("admin", plateforme, "ar");
    expect(await screen.findByText("الإحصائيات العامة", {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText("حجم الأعمال المنجز")).toBeTruthy();
    expect(screen.getByText("عمولات VIT AUTO")).toBeTruthy();
    expect(screen.getByText("حسب الخدمة")).toBeTruthy();
    expect(screen.getByText("الترفيه")).toBeTruthy();
    expect(screen.getByRole("button", { name: "30 يومًا" })).toBeTruthy();
    expect(screen.queryByText(/Statistiques globales|Volume d'affaires|Par service|Loisirs/)).toBeNull();
    expect(erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e))).toEqual([]);
  });
});
