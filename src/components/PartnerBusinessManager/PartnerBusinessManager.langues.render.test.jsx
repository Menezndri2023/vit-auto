import { describe, it, expect, vi, afterEach } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderPage, connecter, simulerApi, utilisateurTest } from "../../test/renderPage";
import PartnerBusinessManager from "./PartnerBusinessManager";
import ModalitesPaiementPartenaire from "./ModalitesPaiementPartenaire";

// Entreprises du partenaire et modalités de paiement (28/12/2026) : dans la langue choisie.
const BORNES = {
  acomptesAutorises: true, services: ["location", "chauffeur"],
  echeancesSolde: ["avant_debut", "au_debut", "a_la_fin"],
  politiquesAnnulation: [{ code: "souple", libelle: "Souple", client: [{ heuresAvantDebutMin: 48, remboursementPct: 100 }] }],
};
const ENTREPRISE = { _id: "6aa0000000000000000000b1", companyName: "Loc Rabat", country: "MA", ville: "Rabat", isDefault: true, rentalPolicy: { minimumAge: 23 } };

function monter(lang, ui) {
  localStorage.setItem("vit_lang", lang);
  const p = utilisateurTest("partenaire");
  connecter(p);
  const { fetchSimule } = simulerApi({ user: p, routes: {
    "/api/partner/businesses/modalites-paiement/bornes": BORNES,
    "/api/partner/businesses": { businesses: [ENTREPRISE] },
  } });
  // apiClient lit le type de contenu : réponses simulées complétées d'en-têtes.
  globalThis.fetch = vi.fn(async (...args) => ({ ...(await fetchSimule(...args)), headers: new Headers({ "content-type": "application/json" }) }));
  renderPage(ui);
}

describe("Entreprises du partenaire — langues", () => {
  afterEach(() => localStorage.removeItem("vit_lang"));

  it("en arabe : liste des entreprises (titre, badge, pays, âge, actions) traduite", async () => {
    monter("ar", <PartnerBusinessManager />);
    expect(await screen.findByText("Loc Rabat")).toBeTruthy();
    expect(screen.getByText("مقاولاتي")).toBeTruthy();
    expect(screen.getByText("افتراضية")).toBeTruthy();
    expect(screen.getByText(/السن الأدنى 23 سنة/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "شروط الأداء" })).toBeTruthy();
    expect(screen.queryByText(/Maroc/)).toBeNull();
    expect(screen.queryByText("Mes entreprises")).toBeNull();
  });

  it("en arabe : modalités de paiement (champs, échéances, résumé de politique) traduites", async () => {
    monter("ar", <ModalitesPaiementPartenaire business={ENTREPRISE} />);
    const mode = await screen.findByLabelText("الأداء");
    fireEvent.change(mode, { target: { value: "acompte" } });
    expect(screen.getAllByRole("option", { name: /قبل البداية|عند بداية الخدمة|عند نهاية الخدمة/ })).toHaveLength(3);
    fireEvent.change(screen.getByLabelText("سياسة الإلغاء"), { target: { value: "souple" } });
    expect(screen.getByText(/100% إذا أُلغي قبل 48 ساعة على الأقل/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "حفظ لـ «الكراء»" })).toBeTruthy();
  });

  it("en français : textes inchangés", async () => {
    monter("fr", <PartnerBusinessManager />);
    expect(await screen.findByText("Loc Rabat")).toBeTruthy();
    expect(screen.getByText("Mes entreprises")).toBeTruthy();
    expect(screen.getByText("Par défaut")).toBeTruthy();
    expect(screen.getByText(/Âge min\. 23 ans/)).toBeTruthy();
    expect(screen.getByText(/Maroc/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Modalités de paiement" })).toBeTruthy();
  });
});
