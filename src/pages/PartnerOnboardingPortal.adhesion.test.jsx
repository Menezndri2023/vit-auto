import { describe, it, expect } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderPage, connecter, simulerApi, utilisateurTest } from "../test/renderPage";
import PartnerOnboardingPortal from "./PartnerOnboardingPortal";

// Adhésion en ligne à l'Offre Partenaire Fondateur (exploitant, 23/12/2026) :
// 3 étapes (offre, informations, signature), active dès la signature, réservée
// aux partenaires vérifiés.
const ATTENTE = { timeout: 5000 };

function ouvrir(adhesion) {
  const p = utilisateurTest("partenaire", { kycStatus: "VERIFIE", firstName: "Amine", lastName: "Test" });
  connecter(p);
  try { localStorage.setItem("vit-auto-user", JSON.stringify(p)); } catch { /* indisponible */ }
  // Ordre important : « /adhesion/apercu » avant « /adhesion » (correspondance par inclusion).
  const api = simulerApi({ user: p, routes: {
    "/api/partner-onboarding/adhesion/apercu": { texte: "ACCORD DE PARTENARIAT FONDATEUR — texte de test" },
    "/api/partner-onboarding/adhesion": {
      offreOuverte: true, finInscriptions: "2027-06-30T23:59:59Z", partenaireVerifie: true, fondateur: false, retire: false,
      finOffre: null, dossier: { activity: "loueur", legalEntityType: "particulier", raisonSociale: "" }, ...adhesion,
    },
  } });
  renderPage(<PartnerOnboardingPortal />, { route: "/partner-onboarding", path: "/partner-onboarding" });
  return api;
}

describe("Offre Partenaire Fondateur — adhésion en ligne", () => {
  it("partenaire non vérifié : la vérification d'abord, lien vers Mon dossier", async () => {
    ouvrir({ partenaireVerifie: false });
    const lien = await screen.findByRole("link", { name: "Terminer ma vérification" }, ATTENTE);
    expect(lien.getAttribute("href")).toBe("/vendor/dossier");
    expect(screen.queryByText("Signer et activer l'offre")).toBeNull();
  });

  it("3 étapes : l'offre, les informations, puis l'accord à lire avant de signer", async () => {
    const { appels } = ouvrir({});
    await screen.findByText("Ce que comprend l'offre", undefined, ATTENTE);
    fireEvent.click(screen.getByRole("button", { name: "Continuer" }));
    expect(screen.getByLabelText("Votre métier principal")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Lire l'accord" }));
    await screen.findByText(/texte de test/, undefined, ATTENTE);
    expect(appels.some((u) => u.includes("/adhesion/apercu"))).toBe(true);
    const bouton = screen.getByRole("button", { name: "Signer et activer l'offre" });
    expect(bouton.disabled).toBe(true);          // case non cochée
    expect(screen.getByLabelText("Signature : votre nom complet").value).toBe("Amine Test");
    fireEvent.click(screen.getByRole("checkbox"));
    expect(bouton.disabled).toBe(false);
  });

  it("une entreprise doit donner son nom avant de lire l'accord", async () => {
    ouvrir({});
    await screen.findByText("Ce que comprend l'offre", undefined, ATTENTE);
    fireEvent.click(screen.getByRole("button", { name: "Continuer" }));
    fireEvent.click(screen.getByLabelText(/Entreprise/));
    fireEvent.click(screen.getByRole("button", { name: "Lire l'accord" }));
    expect(screen.getByLabelText("Nom de l'entreprise")).toBeTruthy();
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByRole("button", { name: "Signer et activer l'offre" })).toBeNull();
  });

  it("déjà fondateur : date de fin, accord signé à télécharger", async () => {
    ouvrir({ fondateur: true, finOffre: "2027-12-24T12:00:00Z", dossier: { signeLe: "2026-12-24T12:00:00Z", signataire: "Amine Test", referenceNumber: "VA-FP-2026-001" } });
    await screen.findByText("Vous êtes Partenaire Fondateur", undefined, ATTENTE);
    await waitFor(() => expect(screen.getByText(/24 décembre 2027/)).toBeTruthy());
    expect(screen.getByRole("button", { name: /Télécharger mon accord signé/ })).toBeTruthy();
  });
});
