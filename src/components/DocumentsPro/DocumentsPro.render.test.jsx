import { describe, it, expect, beforeEach } from "vitest";
import { screen, waitFor, fireEvent } from "@testing-library/react";
import { renderPage, simulerApi } from "../../test/renderPage";
import DocumentsReservation from "./DocumentsReservation";
import EspaceDocuments from "./EspaceDocuments";

// Documents pro (lots 1 à 3, 2026-11-30) : écrans partenaire et client. Les
// types possibles viennent du serveur (`possibles`) ; l'écran les affiche.
const doc = (extra = {}) => ({ _id: "d1", type: "contrat_location", libelle: "Contrat de location", signable: true, client: "c1", numero: "CL-2026-0001", statut: "envoye", destinataire: { nom: "Sara B" }, totalTTC: 900, devise: "MAD", ...extra });
const possible = (extra = {}) => ({ type: "contrat_location", libelle: "Contrat de location", ouvert: true, raison: null, champs: [{ nom: "immatriculation", libelle: "Immatriculation", type: "text" }], ...extra });
const DROITS_GRATUIT = { documentsClient: false, factureClient: false, clausesContrat: false, etatDesLieux: false, contratTeleverse: false, exportComptable: false };

describe("Documents d'un dossier", () => {
  beforeEach(() => localStorage.clear());

  it("partenaire au palier gratuit : contrat générable ; facture et état des lieux annoncés à leur palier", async () => {
    simulerApi({ routes: { "/api/documents-pro/reservation/": { documents: [], droits: DROITS_GRATUIT, possibles: [
      possible(),
      { type: "etat_des_lieux", libelle: "État des lieux", ouvert: false, palier: "Pro", raison: "Enregistrez d'abord l'état des lieux de départ.", champs: [] },
      { type: "facture", libelle: "Facture", financier: true, ouvert: false, palier: "Pro", raison: null, champs: [] },
    ] } } });
    renderPage(<DocumentsReservation bookingId="b1" token="t" role="partenaire" typeReservation="location" statutReservation="confirmed" />);
    await waitFor(() => expect(screen.getByRole("button", { name: /Générer le contrat/ })).toBeTruthy());
    expect(screen.getByText(/Facture : incluse dans l'Espace Pro/)).toBeTruthy();
    expect(screen.getByText(/État des lieux : inclus dans l'Espace Pro/)).toBeTruthy();
    // Un outil fermé ne renvoie pas vers une étape qu'il ne permet pas.
    expect(screen.queryByText(/Enregistrez d'abord/)).toBeNull();
    expect(screen.getByText(/Envoi au client, signature en ligne et votre logo : inclus dans l'Espace Pro/)).toBeTruthy();
  });

  it("partenaire, demande en attente : rien à émettre, la raison du serveur est affichée", async () => {
    simulerApi({ routes: { "/api/documents-pro/reservation/": { documents: [], droits: { documentsClient: true, factureClient: true }, possibles: [
      possible({ raison: "Contrat de location : s'émet une fois la demande acceptée." }),
      { type: "facture", libelle: "Facture", financier: true, ouvert: true, raison: "Facture : s'émet une fois la demande acceptée.", champs: [] },
    ] } } });
    renderPage(<DocumentsReservation bookingId="b1" token="t" role="partenaire" typeReservation="location" statutReservation="pending" />);
    await waitFor(() => expect(screen.getAllByText(/une fois la demande acceptée/)).toHaveLength(2));
    expect(screen.queryByRole("button", { name: /Générer|Émettre/ })).toBeNull();
  });

  it("vente : le vendeur ouvre le bon de commande, saisit le prix et émet vers la bonne source", async () => {
    const { appels } = simulerApi({ routes: {
      "/api/documents-pro/source/lead/": { documents: [], droits: { documentsClient: true, factureClient: true }, possibles: [
        { type: "bon_commande", libelle: "Bon de commande", ouvert: true, raison: null, signable: true, champs: [{ nom: "prix", libelle: "Prix de vente convenu", type: "number", requis: true }] },
        { type: "facture", libelle: "Facture", financier: true, ouvert: true, raison: "La facture de vente s'émet une fois la vente déclarée.", champs: [] },
      ] },
      "/api/documents-pro/emission": { document: { _id: "n1" } },
    } });
    renderPage(<DocumentsReservation source="lead" sourceId="l1" token="t" role="partenaire" />);
    await waitFor(() => expect(screen.getByRole("button", { name: /Bon de commande/ })).toBeTruthy());
    expect(screen.getByText(/s'émet une fois la vente déclarée/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Bon de commande/ }));
    fireEvent.change(screen.getByLabelText(/Prix de vente convenu/), { target: { value: "150000" } });
    fireEvent.click(screen.getByRole("button", { name: /Émettre et envoyer : bon de commande/ }));
    await waitFor(() => expect(appels.some((u) => u.includes("/api/documents-pro/emission"))).toBe(true));
    expect(appels.some((u) => u.includes("/api/documents-pro/source/lead/l1"))).toBe(true);
  });

  it("partenaire : une facture émise propose l'avoir ; un document sans compte client est « à remettre »", async () => {
    simulerApi({ routes: { "/api/documents-pro/reservation/": { droits: { documentsClient: true, factureClient: true }, possibles: [], documents: [
      doc({ _id: "f1", type: "facture", libelle: "Facture", signable: false, numero: "FA-2026-0004" }),
      doc({ _id: "b2", type: "devis", libelle: "Devis", signable: false, numero: "DV-2026-0001", client: null, statut: "brouillon" }),
    ] } } });
    renderPage(<DocumentsReservation bookingId="b1" token="t" role="partenaire" typeReservation="piece" />);
    await waitFor(() => expect(screen.getByText(/FA-2026-0004/)).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /Avoir/ }));
    expect(screen.getByLabelText(/Montant de l'avoir \(MAD\)/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Émettre l'avoir/ }).disabled).toBe(true);
    expect(screen.getByText(/À remettre au client/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Envoyer au client/ })).toBeNull();
  });

  it("client : « Lire et signer » pour un document signable seulement ; téléchargement pour tous", async () => {
    simulerApi({ routes: { "/api/documents-pro/source/ie/": { droits: null, possibles: [], documents: [
      doc({ _id: "m1", type: "mandat_import", libelle: "Mandat d'importation", numero: "MI-2026-0001" }),
      doc({ _id: "p1", type: "proforma", libelle: "Facture proforma", signable: false, numero: "PF-2026-0001" }),
    ] } } });
    renderPage(<DocumentsReservation source="ie" sourceId="t1" token="t" role="client" />);
    await waitFor(() => expect(screen.getByText(/MI-2026-0001/)).toBeTruthy());
    expect(screen.getAllByRole("button", { name: /Lire et signer/ })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: /PDF/ })).toHaveLength(2);
  });

  it("client sans document : la section ne s'affiche pas", async () => {
    const { appels } = simulerApi({ routes: { "/api/documents-pro/reservation/": { documents: [], droits: null, possibles: [] } } });
    const { container } = renderPage(<DocumentsReservation bookingId="b1" token="t" role="client" typeReservation="location" statutReservation="confirmed" />);
    await waitFor(() => expect(appels.some((u) => u.includes("/api/documents-pro/reservation/b1"))).toBe(true));
    expect(container.textContent).not.toMatch(/Vos documents/);
  });

  // 31/12/2026 : reçu VIT AUTO, documents du partenaire, pièces du client.
  it("client, réservation acceptée sans document du partenaire : le reçu VIT AUTO est là, le contrat viendra du partenaire", async () => {
    simulerApi({ routes: { "/api/documents-pro/reservation/": { documents: [], droits: null, possibles: [] } } });
    renderPage(<DocumentsReservation bookingId="b9" token="t" role="client" typeReservation="location" statutReservation="confirmed" recu />);
    await waitFor(() => expect(screen.getByText("Reçu de réservation VIT AUTO")).toBeTruthy());
    expect(screen.getByText(/Il ne remplace pas le contrat du partenaire/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Voir le reçu" }).getAttribute("href")).toBe("/contract/b9");
    expect(screen.getByText("Le partenaire ne vous a pas encore envoyé de document.")).toBeTruthy();
  });

  it("partenaire : reçu, son contrat (avec l'import de son propre modèle au Pro) et pièces relevées du client", async () => {
    simulerApi({ routes: { "/api/documents-pro/reservation/": { documents: [], droits: { documentsClient: true, factureClient: true, contratTeleverse: true }, possibles: [possible()] } } });
    renderPage(<DocumentsReservation bookingId="b1" token="t" role="partenaire" typeReservation="location" statutReservation="confirmed" recu
      pieces={{ idType: "cni", idNumber: "BK123456", licenseNumber: "11/223344", passportNumber: null }} />);
    await waitFor(() => expect(screen.getByText("Documents de cette réservation")).toBeTruthy());
    expect(screen.getByText(/Il ne remplace pas votre contrat/)).toBeTruthy();
    expect(screen.getByText("Votre contrat et vos documents")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Générer et envoyer au client/ })).toBeTruthy();
    expect(screen.getByText(/Vous avez votre propre contrat \?/)).toBeTruthy();
    expect(screen.getByText("CNI n° BK123456")).toBeTruthy();
    expect(screen.getByText("Permis n° 11/223344")).toBeTruthy();
    expect(screen.getByText(/Contrôlez les originaux à la remise/)).toBeTruthy();
  });

  it("en anglais : titres, reçu, statut et pièces traduits ; le libellé venu du serveur reste le sien", async () => {
    localStorage.setItem("vit_lang", "en");
    simulerApi({ routes: { "/api/documents-pro/reservation/": { droits: { documentsClient: true }, possibles: [], documents: [doc({ statut: "signe" })] } } });
    renderPage(<DocumentsReservation bookingId="b1" token="t" role="partenaire" typeReservation="location" statutReservation="confirmed" recu
      pieces={{ idType: "passport", idNumber: "X99", licenseNumber: null }} />);
    await waitFor(() => expect(screen.getByText("Documents for this booking")).toBeTruthy());
    expect(screen.getByText("VIT AUTO booking receipt")).toBeTruthy();
    expect(screen.getByText("Signed by the customer")).toBeTruthy();
    expect(screen.getByText("Passport no. X99")).toBeTruthy();
    expect(screen.getByText(/Contrat de location CL-2026-0001/)).toBeTruthy();
  });
});

describe("Onglet Documents du partenaire", () => {
  it("mentions manquantes, verrous de palier (clauses, contrat propre, export) et registre de tous les types", async () => {
    simulerApi({ routes: {
      "/api/documents-pro/profil": { profil: { raisonSociale: "Atlas" }, manque: ["ICE", "registre du commerce (RC)"], droits: { documentsClient: true, factureClient: true, clausesContrat: false, contratTeleverse: false, exportComptable: false }, pays: "MA", clausesStandard: ["Clause A"] },
      "/api/documents-pro/mes-documents": { documents: [doc({ type: "facture", numero: "FA-2026-0001", statut: "consulte" }), doc({ _id: "d2", type: "bon_livraison", numero: "BL-2026-0001" })] },
    } });
    renderPage(<EspaceDocuments token="t" />);
    await waitFor(() => expect(screen.getByText(/il manque : ICE, registre du commerce/)).toBeTruthy());
    expect(screen.getByText(/Vos propres clauses : incluses dans l'Espace Pro/)).toBeTruthy();
    expect(screen.getByText(/Votre propre contrat, complété automatiquement : inclus dans l'Espace Pro/)).toBeTruthy();
    expect(screen.getByText(/Export comptable \(factures, avoirs, reçus\) : inclus dans l'Espace Pro/)).toBeTruthy();
    expect(screen.getByText("FA-2026-0001")).toBeTruthy();
    expect(screen.getByText("Bon de livraison")).toBeTruthy();
    expect(screen.getByLabelText("Choisir un logo")).toBeTruthy();
  });

  it("Business : téléversement du contrat et export comptable proposés", async () => {
    simulerApi({ routes: {
      "/api/documents-pro/profil": { profil: { raisonSociale: "Atlas", contratModele: { url: "https://x/c.pdf", nom: "conditions.pdf", pages: 3 } }, manque: [], droits: { documentsClient: true, factureClient: true, clausesContrat: true, contratTeleverse: true, exportComptable: true }, pays: "MA", clausesStandard: [] },
      "/api/documents-pro/mes-documents": { documents: [] },
    } });
    renderPage(<EspaceDocuments token="t" />);
    await waitFor(() => expect(screen.getByText(/conditions\.pdf \(3 pages\)/)).toBeTruthy());
    expect(screen.getByLabelText("Téléverser votre contrat")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Export comptable/ })).toBeTruthy();
  });
});
