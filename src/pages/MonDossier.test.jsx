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
  // Identité pour tous (13/12/2026) : le chauffeur fournit son identité, son
  // permis et son CV — plus de mention « seuls votre permis et votre CV ».
  it("chauffeur : identité + permis + CV, chaque manquant mène à son formulaire", async () => {
    const identite = doc("identite", "Pièce d'identité et selfie (vérification d'identité)", "/kyc");
    const permis = doc("permis", "Permis de conduire", "/vendor?type=chauffeur");
    const cv = doc("cv", "CV", "/vendor?type=chauffeur");
    ouvrir({ partnerActivity: "chauffeur", activity: "chauffeur" },
      { statut: "a_completer", exiges: [doc("contact", "Adresse e-mail ou numéro de téléphone confirmé", "/profile"), identite, permis, cv], manquants: [identite, cv] });
    const liste = await screen.findByRole("list", { name: "Pièces demandées" }, ATTENTE);
    expect(screen.queryByText(/seuls votre permis de conduire/)).toBeNull();
    const lignes = within(liste).getAllByRole("listitem");
    expect(lignes).toHaveLength(4);
    const ligneCv = lignes.find((l) => l.textContent.includes("CV"));
    expect(ligneCv.textContent).toMatch(/À fournir/);
    expect(within(ligneCv).getByRole("link", { name: /Déposer/ }).getAttribute("href")).toBe("/vendor?type=chauffeur");
    const ligneId = lignes.find((l) => l.textContent.includes("selfie"));
    expect(within(ligneId).getByRole("link", { name: /Déposer/ }).getAttribute("href")).toBe("/kyc");
    expect(lignes.find((l) => l.textContent.includes("Permis")).textContent).toMatch(/Fournie/);
    expect(screen.queryByText(/Registre de commerce/)).toBeNull();
    expect(screen.queryByText(/Programme partenaire fondateur/)).toBeNull();
  });

  it("partenaire déjà validé à qui l'identité est demandée : compte actif, la pièce reste à fournir", async () => {
    const identite = doc("identite", "Pièce d'identité et selfie (vérification d'identité)", "/kyc");
    ouvrir({ partnerActivity: "chauffeur", activity: "chauffeur" },
      { statut: "valide", exiges: [identite, doc("cv", "CV", "/vendor?type=chauffeur")], manquants: [identite] });
    await waitFor(() => expect(screen.getByTestId("piece-demandee").textContent).toMatch(/validé et reste actif/), ATTENTE);
    expect(screen.queryByText(/Votre dossier est complet/)).toBeNull();
    const lignes = within(screen.getByRole("list", { name: "Pièces demandées" })).getAllByRole("listitem");
    expect(lignes.find((l) => l.textContent.includes("selfie")).textContent).toMatch(/À fournir/);
    expect(lignes.find((l) => l.textContent.includes("CV")).textContent).toMatch(/Fournie/);
  });

  // 21/12/2026 : registre FACULTATIF — hors des pièces demandées, proposé à
  // part pour le badge « Entreprise vérifiée », déposable sur place.
  it("entreprise validée sans registre : registre proposé en facultatif, puis « en cours de contrôle », puis « badge obtenu »", async () => {
    const rep = doc("identite_representant", "Pièce d'identité du représentant légal", "/partner-certification");
    const fac = (fournie) => [{ ...doc("registre", "Registre de commerce (RCCM, patente ou équivalent)", "/partner-certification"), fournie }];
    ouvrir({ partnerActivity: "loueur", activity: "loueur", entityType: "entreprise" },
      { statut: "valide", exiges: [rep], manquants: [], facultatifs: fac(false), entrepriseVerifiee: false });
    const section = await screen.findByTestId("pieces-facultatives", {}, ATTENTE);
    expect(screen.getByText(/Votre dossier est complet/)).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Pièces demandées" })).queryByText(/Registre/)).toBeNull();
    expect(section.textContent).toMatch(/pas obligatoires pour publier/);
    expect(section.textContent).toMatch(/Facultatif/);
    expect(within(section).getByLabelText(/Déposer : Registre de commerce/)).toBeInTheDocument();
  });

  it("registre reçu mais pas encore contrôlé : aucun badge annoncé", async () => {
    ouvrir({ partnerActivity: "vendeur", activity: "vendeur", entityType: "professionnel" },
      { statut: "valide", exiges: [], manquants: [], facultatifs: [{ ...doc("registre", "Registre de commerce (RCCM, patente ou équivalent)", "/partner-certification"), fournie: true }], entrepriseVerifiee: false });
    const section = await screen.findByTestId("pieces-facultatives", {}, ATTENTE);
    expect(section.textContent).toMatch(/Reçue, en cours de contrôle/);
    expect(section.textContent).not.toMatch(/Badge obtenu/);
    expect(within(section).queryByLabelText(/Déposer/)).toBeNull();
  });

  it("registre contrôlé : « Badge obtenu »", async () => {
    ouvrir({ partnerActivity: "vendeur", activity: "vendeur", entityType: "professionnel" },
      { statut: "valide", exiges: [], manquants: [], facultatifs: [{ ...doc("registre", "Registre de commerce (RCCM, patente ou équivalent)", "/partner-certification"), fournie: true }], entrepriseVerifiee: true });
    const section = await screen.findByTestId("pieces-facultatives", {}, ATTENTE);
    expect(section.textContent).toMatch(/Badge obtenu/);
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
    await waitFor(() => expect(espion.mock.calls.some(([u]) => String(u).includes("/api/partner-verif/me/document"))).toBe(true), ATTENTE);
    const [, options] = espion.mock.calls.find(([u]) => String(u).includes("/api/partner-verif/me/document"));
    const corps = JSON.parse(options.body);
    expect(corps.code).toBe("registre");
    expect(corps.fichier).toMatch(/^data:application\/pdf;base64,/);
    await waitFor(() => expect(screen.getByText(/Pièce reçue/)).toBeInTheDocument(), ATTENTE);
    espion.mockRestore();
  });
});
