import { describe, it, expect, afterEach } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderPage, connecter, simulerApi, utilisateurTest } from "../../test/renderPage";
import ConditionsIncoterm from "./ConditionsIncoterm";

// Conditions Incoterms® traduites (28/12/2026) : état de l'accord, rôles,
// étapes de responsabilité, formulaire et historique suivent la langue ; le
// libellé convenu (« FOB Port de Jebel Ali, Incoterms® 2020 ») reste celui
// enregistré.
const ETAT = {
  role: "vendeur", peutModifier: true, peutValider: true, suggestion: null,
  conditions: { regle: "FOB", lieuNomme: "Port de Jebel Ali", version: "2020", statut: "propose", libelle: "FOB Port de Jebel Ali, Incoterms® 2020",
    valideAcheteur: { le: "2026-10-28" }, valideVendeur: { le: null }, avertissements: [],
    historique: [{ action: "proposition", role: "acheteur", regle: "FOB", lieuNomme: "Port de Jebel Ali", le: "2026-10-28" }] },
};

function monter(lang) {
  localStorage.setItem("vit_lang", lang);
  const vendeur = utilisateurTest("partenaire");
  connecter(vendeur);
  simulerApi({ user: vendeur, routes: { "/api/incoterms/commandes/transaction/t1": ETAT } });
  renderPage(<ConditionsIncoterm type="transaction" id="t1" />);
}

afterEach(() => localStorage.clear());

describe("ConditionsIncoterm — langues", () => {
  it("en arabe : accord, responsabilités, formulaire et historique traduits", async () => {
    monter("ar");
    expect(await screen.findByText("FOB Port de Jebel Ali, Incoterms® 2020")).toBeTruthy();
    expect(screen.getByText("مقترح — في انتظار المصادقة")).toBeTruthy();
    expect(screen.getByRole("button", { name: "المصادقة على هذه الشروط" })).toBeTruthy();
    expect(screen.getByText(/التحميل عند الانطلاق/)).toBeTruthy();
    expect(screen.getByText(/المشتري — اقتراح : FOB/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "تعديل" }));
    expect(screen.getByLabelText("المكان أو الميناء المتفق عليه").required).toBe(true);
    expect(screen.queryByText(/en attente de validation|Valider ces conditions|Lieu ou port convenu/)).toBeNull();
  });

  it("en français : textes inchangés", async () => {
    monter("fr");
    expect(await screen.findByText("Proposé — en attente de validation")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Valider ces conditions" })).toBeTruthy();
    expect(screen.getByText(/Chargement au départ/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Modifier" }));
    expect(screen.getByLabelText("Lieu ou port convenu")).toBeTruthy();
    expect(screen.getByText("Votre proposition vaut validation de votre part ; l'acheteur devra la valider à son tour.")).toBeTruthy();
  });
});
