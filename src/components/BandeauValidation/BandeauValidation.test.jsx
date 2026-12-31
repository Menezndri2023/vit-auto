import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import BandeauValidation from "./BandeauValidation.jsx";
import { I18nProvider } from "../../context/I18nContext";

const etat = vi.hoisted(() => ({ v: null }));
vi.mock("../../hooks/useValidationPartenaire", () => ({ default: () => etat.v }));

const identite = { code: "identite", libelle: "Pièce d'identité et selfie (vérification d'identité)", lien: "/kyc" };
const afficher = (v, props = {}) => { etat.v = v; return render(<I18nProvider><MemoryRouter><BandeauValidation token="t" styles={{}} {...props} /></MemoryRouter></I18nProvider>); };

// Identité pour tous (13/12/2026) : un partenaire déjà validé à qui une pièce
// est demandée voit un bandeau « Compte actif », jamais « Compte à valider ».
describe("Bandeau de validation", () => {
  it("validé + pièce demandée : « Compte actif », lien vers la pièce et Mon dossier", () => {
    afficher({ statut: "valide", manquants: [identite] });
    const b = screen.getByTestId("bandeau-piece-demandee");
    expect(b.textContent).toContain("Compte actif");
    expect(b.textContent).toContain("Vos offres restent en ligne");
    expect(b.textContent).not.toContain("Compte à valider");
    expect(screen.getByRole("link", { name: identite.libelle }).getAttribute("href")).toBe("/kyc");
    expect(screen.getByRole("link", { name: /Compléter mon dossier/ }).getAttribute("href")).toBe("/vendor/dossier");
  });

  it("validé et complet : aucun bandeau", () => {
    const { container } = afficher({ statut: "valide", manquants: [] });
    expect(container.textContent).toBe("");
  });

  it("à compléter : bandeau « Compte à valider » inchangé", () => {
    afficher({ statut: "a_completer", manquants: [identite] });
    expect(screen.getByText(/Compte à valider/)).toBeTruthy();
    expect(screen.queryByTestId("bandeau-piece-demandee")).toBeNull();
  });

  // 26/12/2026 : sur le tableau de bord, la carte « Démarrer » liste déjà les
  // pièces — pas de doublon ; la suspension, elle, reste toujours affichée.
  it("tableau de bord (carte Démarrer visible) : pas de bandeau en double", () => {
    const { container } = afficher({ statut: "a_completer", manquants: [identite] }, { carteDemarrageVisible: true });
    expect(container.textContent).toBe("");
  });

  it("tableau de bord : la suspension reste affichée", () => {
    afficher({ statut: "suspendu", manquants: [] }, { carteDemarrageVisible: true });
    expect(screen.getByText(/Dossier suspendu/)).toBeTruthy();
  });
});

// Fenêtres et bandeaux traduits (31/12/2026).
describe("Bandeau de validation — autres langues", () => {
  it("en anglais : badge, phrase et lien traduits, pièce demandée telle que fournie", () => {
    localStorage.setItem("vit_lang", "en");
    try {
      afficher({ statut: "valide", manquants: [identite] });
      const b = screen.getByTestId("bandeau-piece-demandee");
      expect(b.textContent).toContain("Account active");
      expect(b.textContent).toContain("VIT AUTO now asks all its partners for:");
      expect(b.textContent).toContain("Your offers remain online.");
      expect(screen.getByRole("link", { name: /Complete my file/ }).getAttribute("href")).toBe("/vendor/dossier");
    } finally { localStorage.removeItem("vit_lang"); }
  });
});
