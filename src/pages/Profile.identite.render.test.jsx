import { describe, it, expect, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, connecter, utilisateurTest } from "../test/renderPage";
import Profile from "./Profile";

// 26/12/2026 : un client vérifié par KYC dont la pièce « ancien système »
// était en attente lisait à la fois « En vérification », « KYC vérifié » et
// « dossier en cours d'examen ». Un seul statut, règle du serveur
// (vérifiée si le KYC OU la pièce l'est).
afterEach(() => localStorage.clear());

const monter = (extra) => {
  const u = utilisateurTest("client", { id: "u-profil", ...extra });
  try { localStorage.setItem("vit-auto-user", JSON.stringify(u)); } catch { /* stockage indisponible */ }
  connecter(u);
  renderPage(<Profile />, { route: "/profile", path: "/profile" });
};

describe("Mon compte — statut d'identité unique", () => {
  it("KYC vérifié + pièce en attente : seulement « Vérifiée »", async () => {
    monter({ kycStatus: "VERIFIE", identity: { status: "pending" } });
    expect(await screen.findByText(/Votre identité est vérifiée/, {}, { timeout: 8000 })).toBeTruthy();
    expect(screen.getByText("Vérifiée ✓")).toBeTruthy();
    expect(screen.queryByText("En vérification")).toBeNull();
    expect(screen.queryByText(/cours d'examen/)).toBeNull();
  });

  it("rien de vérifié, pièce en attente : « En vérification » et dossier en examen", async () => {
    monter({ kycStatus: "EN_ATTENTE", identity: { status: "pending" } });
    expect(await screen.findByText("En vérification", {}, { timeout: 8000 })).toBeTruthy();
    expect(screen.getByText(/cours d'examen/)).toBeTruthy();
    expect(screen.queryByText(/Votre identité est vérifiée/)).toBeNull();
  });
});
