import { describe, it, expect, vi } from "vitest";
import { screen, waitFor, within, fireEvent } from "@testing-library/react";
import { renderPage, connecter, simulerApi, utilisateurTest } from "../test/renderPage";
import MonDossier from "./MonDossier";

// Lot D (2026-12-10) : un seul endroit pour les pièces du partenaire, qui
// liste exactement celles que le serveur exige pour SON métier et SON entité.
const ATTENTE = { timeout: 5000 };
const doc = (code, libelle, lien) => ({ code, libelle, lien });
const ouvrir = (extra, validation) => {
  const p = utilisateurTest("partenaire", extra);
  connecter(p);
  simulerApi({ user: p, routes: { "/api/users/me/validation": { validation } } });
  renderPage(<MonDossier />, { route: "/vendor/dossier", path: "/vendor/dossier" });
};

describe("Mon dossier", () => {
  it("chauffeur : permis et CV seulement, le manquant mène au formulaire chauffeur", async () => {
    const permis = doc("permis", "Permis de conduire", "/vendor?type=chauffeur");
    const cv = doc("cv", "CV", "/vendor?type=chauffeur");
    ouvrir({ partnerActivity: "chauffeur", activity: "chauffeur" },
      { statut: "a_completer", exiges: [doc("contact", "Adresse e-mail ou numéro de téléphone confirmé", "/profile"), permis, cv], manquants: [cv] });
    const liste = await screen.findByRole("list", { name: "Pièces demandées" }, ATTENTE);
    expect(screen.getByText(/seuls votre permis de conduire et votre CV sont demandés/)).toBeInTheDocument();
    const lignes = within(liste).getAllByRole("listitem");
    expect(lignes).toHaveLength(3);
    const ligneCv = lignes.find((l) => l.textContent.includes("CV"));
    expect(ligneCv.textContent).toMatch(/À fournir/);
    expect(within(ligneCv).getByRole("link", { name: /Déposer/ }).getAttribute("href")).toBe("/vendor?type=chauffeur");
    expect(lignes.find((l) => l.textContent.includes("Permis")).textContent).toMatch(/Fournie/);
    expect(screen.queryByText(/Registre de commerce/)).toBeNull();
    expect(screen.queryByText(/Programme partenaire fondateur/)).toBeNull();
  });

  it("dossier complet d'un fondateur : validé, programme fondateur visible", async () => {
    ouvrir({ partnerActivity: "loueur", activity: "loueur", entityType: "entreprise", isFounder: true },
      { statut: "valide", exiges: [doc("registre", "Registre de commerce (RCCM, patente ou équivalent)", "/partner-certification")], manquants: [] });
    await waitFor(() => expect(screen.getByText(/Votre dossier est complet/)).toBeInTheDocument(), ATTENTE);
    expect(screen.getByText(/Programme partenaire fondateur/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Déposer/ })).toBeNull();
  });

  it("entreprise : le registre se dépose sur place et part vers le dossier de vérification", async () => {
    const registre = doc("registre", "Registre de commerce (RCCM, patente ou équivalent)", "/partner-certification");
    ouvrir({ partnerActivity: "loueur", activity: "loueur", entityType: "entreprise" },
      { statut: "a_completer", exiges: [registre], manquants: [registre] });
    const champ = await screen.findByLabelText(/Déposer : Registre de commerce/, {}, ATTENTE);
    const espion = vi.spyOn(globalThis, "fetch");
    fireEvent.change(champ, { target: { files: [new File(["%PDF-1.4"], "rc.pdf", { type: "application/pdf" })] } });
    await waitFor(() => expect(espion.mock.calls.some(([u]) => String(u).includes("/api/partner-verification/me/document"))).toBe(true), ATTENTE);
    const [, options] = espion.mock.calls.find(([u]) => String(u).includes("/api/partner-verification/me/document"));
    const corps = JSON.parse(options.body);
    expect(corps.code).toBe("registre");
    expect(corps.fichier).toMatch(/^data:application\/pdf;base64,/);
    await waitFor(() => expect(screen.getByText(/Pièce reçue/)).toBeInTheDocument(), ATTENTE);
    espion.mockRestore();
  });
});
