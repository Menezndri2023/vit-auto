import { describe, it, expect, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { renderPage, simulerApi } from "../../test/renderPage";
import DocumentsReservation from "./DocumentsReservation";
import EspaceDocuments from "./EspaceDocuments";

// Documents pro (2026-11-30) : écrans partenaire et client.
const doc = (extra = {}) => ({ _id: "d1", type: "contrat_location", numero: "CL-2026-0001", statut: "envoye", destinataire: { nom: "Sara B" }, totalTTC: 900, devise: "MAD", ...extra });

describe("Documents d'une réservation", () => {
  beforeEach(() => localStorage.clear());

  it("partenaire au palier gratuit : contrat générable, envoi et facture annoncés comme Essentiel", async () => {
    simulerApi({ routes: { "/api/documents-pro/reservation/": { documents: [], droits: { documentsClient: false, factureClient: false, clausesContrat: false } } } });
    renderPage(<DocumentsReservation bookingId="b1" token="t" role="partenaire" typeReservation="location" statutReservation="confirmed" />);
    await waitFor(() => expect(screen.getByRole("button", { name: /Générer le contrat/ })).toBeTruthy());
    expect(screen.getByRole("button", { name: /Émettre la facture/ }).disabled).toBe(true);
    expect(screen.getByText(/Facture client : incluse à partir du palier Essentiel/)).toBeTruthy();
  });

  it("partenaire, demande en attente : rien à émettre, explication", async () => {
    simulerApi({ routes: { "/api/documents-pro/reservation/": { documents: [], droits: { documentsClient: true, factureClient: true } } } });
    renderPage(<DocumentsReservation bookingId="b1" token="t" role="partenaire" typeReservation="location" statutReservation="pending" />);
    await waitFor(() => expect(screen.getByText(/une fois la demande acceptée/)).toBeTruthy());
    expect(screen.queryByRole("button", { name: /Générer/ })).toBeNull();
  });

  it("client : contrat reçu, bouton « Lire et signer » et téléchargement ; rien si aucun document", async () => {
    simulerApi({ routes: { "/api/documents-pro/reservation/": { documents: [doc()], droits: null } } });
    renderPage(<DocumentsReservation bookingId="b1" token="t" role="client" typeReservation="location" statutReservation="confirmed" />);
    await waitFor(() => expect(screen.getByText(/CL-2026-0001/)).toBeTruthy());
    expect(screen.getByRole("button", { name: /Lire et signer/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /PDF/ })).toBeTruthy();
  });

  it("client sans document : la section ne s'affiche pas", async () => {
    const { appels } = simulerApi({ routes: { "/api/documents-pro/reservation/": { documents: [], droits: null } } });
    const { container } = renderPage(<DocumentsReservation bookingId="b1" token="t" role="client" typeReservation="location" statutReservation="confirmed" />);
    await waitFor(() => expect(appels.some((u) => u.includes("/api/documents-pro/reservation/b1"))).toBe(true));
    expect(container.textContent).not.toMatch(/Vos documents/);
  });
});

describe("Onglet Documents du partenaire", () => {
  it("affiche les mentions manquantes, les verrous de palier et le registre", async () => {
    simulerApi({ routes: {
      "/api/documents-pro/profil": { profil: { raisonSociale: "Atlas" }, manque: ["ICE", "registre du commerce (RC)"], droits: { documentsClient: true, factureClient: true, clausesContrat: false }, pays: "MA", clausesStandard: ["Clause A"] },
      "/api/documents-pro/mes-documents": { documents: [doc({ type: "facture", numero: "FA-2026-0001", statut: "consulte" })] },
    } });
    renderPage(<EspaceDocuments token="t" />);
    await waitFor(() => expect(screen.getByText(/il manque : ICE, registre du commerce/)).toBeTruthy());
    expect(screen.getByText(/Vos propres clauses : incluses à partir du palier Business/)).toBeTruthy();
    expect(screen.getByText("FA-2026-0001")).toBeTruthy();
    expect(screen.getByLabelText("Choisir un logo")).toBeTruthy();
  });
});
