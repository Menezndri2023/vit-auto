import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { simulerApi, surveillerErreurs, MOTIFS_DE_PLANTAGE } from "../test/renderPage";

import { I18nProvider } from "../context/I18nContext";
import SommesDuesVitAuto from "../components/SommesDuesVitAuto/SommesDuesVitAuto.jsx";
import { RapprochementSection } from "./admin/sections/RapprochementSection.jsx";
import VirementConfigSection from "./admin/sections/VirementConfigSection.jsx";

// Référentiel financier v1.0 (2026-11-28) — circuit A : écrans du partenaire
// (sommes dues, déclaration de virement) et de l'administrateur
// (rapprochement, coordonnées bancaires, relances). Chaque test vérifie l'état
// AVANT l'action, puis l'appel réellement envoyé.

const COORDS = { renseignees: true, beneficiaire: "VIT GLOBAL TECHNOLOGIES GROUP SARLAU", banque: "Banque Test", rib: "011 780 0000 1234", iban: null, bic: null, devises: ["MAD", "USD"], instructions: null, contact: "finance@vit-auto.com" };
const FACTURE = { type: "facture_commission", id: "6aa0000000000000000000f1", entree: null, reference: "FACT-2026-000042", libelle: "Commissions octobre 2026", statut: "partially_paid", echeance: "2026-11-15T00:00:00.000Z", pdf: "/api/invoices/6aa0000000000000000000f1/pdf", du: 300, devise: "USD", regle: 100, reste: 200, enVerification: [] };
const corpsDe = (fetchSimule, motif) => {
  const appel = fetchSimule.mock.calls.find(([u, o]) => String(u).includes(motif) && o?.method === "POST");
  return appel ? JSON.parse(appel[1].body) : null;
};

describe("Règlements dus à VIT AUTO — rendu", () => {
  let erreurs;
  beforeEach(() => { erreurs = surveillerErreurs(); });
  const verifier = (nom) => {
    const plantages = erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e));
    expect(plantages, `${nom} a levé une exception :\n${plantages.join("\n---\n")}`).toEqual([]);
  };

  it("partenaire, coordonnées non publiées : aucun RIB, aucune déclaration possible", async () => {
    // Formule commandée, pas encore facturée (01/01/2027) : annoncée « sur vos prochaines factures », avec son mois.
    const aFacturer = [{ reference: "VA-ABO-2027-AAAA1111", libelle: "Abonnement Pro — 6 mois", montant: 995, devise: "MAD", le: "2027-01-01T10:00:00Z" }];
    simulerApi({ routes: { "/api/reglements/mine": { coordonnees: { renseignees: false, contact: null }, dues: [FACTURE], reglements: [], aFacturer } } });
    render(<I18nProvider><SommesDuesVitAuto token="t" /></I18nProvider>);
    expect(await screen.findByText(/pas encore publiées/)).toBeTruthy();
    expect(screen.getByText("Sur vos prochaines factures")).toBeTruthy();
    // Mois de facturation affiché par ligne (celui où la commande démarre).
    expect(document.querySelector("[data-mois-facture]").textContent).toMatch(/facture de janvier 2027/);
    expect(screen.getByText(/Abonnement Pro — 6 mois/)).toBeTruthy();
    expect(screen.getByText(/rien à régler avant/)).toBeTruthy();
    expect(screen.getByText("FACT-2026-000042")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /J'ai fait un virement/ })).toBeNull();
    verifier("Sommes dues sans coordonnées");
  });

  it("partenaire : coordonnées, reste dû, déclaration envoyée avec la cible et la devise choisie", async () => {
    const { fetchSimule } = simulerApi({ routes: {
      "/api/reglements/mine": { coordonnees: COORDS, dues: [FACTURE], reglements: [{ _id: "6aa0000000000000000000r1", reference: "FACT-2026-000042", libelle: "Commissions octobre 2026", statut: "confirme", montantConfirme: 100, deviseConfirmee: "USD", verifieLe: "2026-11-20T00:00:00.000Z" }] },
      "/api/reglements/declarer": { message: "Virement déclaré." },
    } });
    render(<I18nProvider><SommesDuesVitAuto token="t" /></I18nProvider>);
    expect(await screen.findByText("VIT GLOBAL TECHNOLOGIES GROUP SARLAU")).toBeTruthy();
    expect(screen.getByText("011 780 0000 1234")).toBeTruthy();
    expect(screen.getByText("Partiellement réglée")).toBeTruthy();
    expect(screen.getByText("200 USD")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Reçu/ })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /J'ai fait un virement/ }));
    const montant = screen.getByLabelText(/Montant viré/);
    expect(montant.value).toBe("200");
    fireEvent.change(montant, { target: { value: "1800" } });
    fireEvent.change(screen.getByLabelText("Devise"), { target: { value: "MAD" } });
    fireEvent.click(screen.getByRole("button", { name: /Déclarer ce virement/ }));
    await waitFor(() => expect(corpsDe(fetchSimule, "/api/reglements/declarer")).toBeTruthy());
    expect(corpsDe(fetchSimule, "/api/reglements/declarer")).toMatchObject({ cible: { type: "facture_commission", id: FACTURE.id }, montant: 1800, devise: "MAD" });
    verifier("Déclaration de virement");
  });

  it("administrateur : rejet sans motif bloqué ; confirmation avec référence et conversion", async () => {
    const declare = {
      _id: "6aa0000000000000000000d1", reference: "VA-ABO-2026-0000ABCD", libelle: "Abonnement Business", statut: "declare", origine: "declaration_partenaire",
      cible: { type: "abonnement" }, partenaire: { firstName: "Awa", lastName: "K." }, montantDu: 49, deviseDu: "USD",
      montantDeclare: 490, deviseDeclaree: "MAD", dateOperation: "2026-11-27T00:00:00.000Z", createdAt: "2026-11-27T10:00:00.000Z",
    };
    const { fetchSimule } = simulerApi({ routes: {
      "/api/reglements/admin/synthese": { recus: [{ type: "boost", devise: "USD", montant: 20, nombre: 1 }], enVerification: [{ devise: "MAD", montant: 490, nombre: 1 }], facturesOuvertes: [], commandesEnAttente: { abonnements: 1, boosts: 0 } },
      "/confirmer": { message: "Règlement confirmé : activation faite." },
      "/api/reglements/admin?": { reglements: [declare] },
    } });
    render(<RapprochementSection headers={{}} />);
    expect(await screen.findByText(/VA-ABO-2026-0000ABCD/)).toBeTruthy();
    expect(screen.getAllByText("490 MAD")).toHaveLength(2); // synthèse « à vérifier » + ligne déclarée

    fireEvent.click(screen.getByRole("button", { name: "Rejeter" }));
    expect(await screen.findByText(/Motif obligatoire/)).toBeTruthy();
    expect(fetchSimule.mock.calls.some(([u]) => String(u).includes("/rejeter"))).toBe(false);

    // Reçu en MAD, dû en USD : la conversion est demandée.
    expect(screen.getByText(/autre devise que celle due/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Référence sur le relevé/), { target: { value: "RLV-778" } });
    fireEvent.change(screen.getByLabelText(/Imputé \(USD\)/), { target: { value: "49" } });
    fireEvent.change(screen.getByLabelText(/^Taux/), { target: { value: "0.1" } });
    fireEvent.change(screen.getByLabelText(/Source du taux/), { target: { value: "Bank Al-Maghrib" } });
    fireEvent.click(screen.getByRole("button", { name: /Confirmer la réception/ }));
    await waitFor(() => expect(corpsDe(fetchSimule, "/confirmer")).toBeTruthy());
    expect(corpsDe(fetchSimule, `/api/reglements/admin/${declare._id}/confirmer`)).toMatchObject({
      montantConfirme: 490, deviseConfirmee: "MAD", montantImpute: 49, tauxConversion: 0.1, sourceTaux: "Bank Al-Maghrib",
      referenceBancaire: "RLV-778", sourceRapprochement: "releve_bancaire",
    });
    verifier("Rapprochement");
  });

  it("administrateur : remboursement d'un règlement confirmé — rien d'envoyé sans référence ni motif, trop-perçu sans retrait de la créance", async () => {
    const confirme = {
      _id: "6aa0000000000000000000c1", reference: "FACT-2026-000042", libelle: "Commissions octobre 2026", statut: "confirme", origine: "saisie_admin",
      cible: { type: "facture_commission" }, partenaire: { firstName: "Awa", lastName: "K." }, montantDu: 100, deviseDu: "USD",
      montantConfirme: 120, deviseConfirmee: "USD", montantImpute: 100, referenceBancaire: "RLV-1", verifieLe: "2026-11-20T00:00:00.000Z", createdAt: "2026-11-20T00:00:00.000Z",
      montantRembourse: 0, remboursements: [],
    };
    const { fetchSimule } = simulerApi({ routes: {
      "/api/reglements/admin/synthese": { recus: [], enVerification: [], facturesOuvertes: [], commandesEnAttente: { abonnements: 0, boosts: 0 } },
      "/rembourser": { message: "Remboursement enregistré ; le partenaire est prévenu." },
      "/api/reglements/admin?": { reglements: [confirme] },
    } });
    render(<RapprochementSection headers={{}} />);
    fireEvent.click(await screen.findByRole("button", { name: /Enregistrer un remboursement/ }));
    expect(screen.getByText(/Au plus 120 USD/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Remboursé \(USD\)/), { target: { value: "20" } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer le remboursement" }));
    expect(await screen.findByText(/sont obligatoires/)).toBeTruthy();
    expect(fetchSimule.mock.calls.some(([u]) => String(u).includes("/rembourser"))).toBe(false);

    fireEvent.change(screen.getByLabelText(/Référence du virement retour/), { target: { value: "VR-1" } });
    fireEvent.change(screen.getByLabelText(/Motif \(lu par le partenaire\)/), { target: { value: "Trop-perçu rendu" } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer le remboursement" }));
    await waitFor(() => expect(corpsDe(fetchSimule, "/rembourser")).toBeTruthy());
    expect(corpsDe(fetchSimule, `/api/reglements/admin/${confirme._id}/rembourser`)).toEqual({ montant: 20, montantDesimpute: 0, referenceBancaire: "VR-1", motif: "Trop-perçu rendu" });
    verifier("Remboursement");
  });

  it("configuration : rien de prérempli ; devises découpées ; relances désactivées par défaut", () => {
    const save = vi.fn();
    render(<VirementConfigSection bizConfig={{}} bizSaving={null} savePricingSection={save} />);
    expect(screen.getByLabelText(/Bénéficiaire/).value).toBe("");
    expect(screen.getByRole("checkbox", { name: /Activer les relances/ }).checked).toBe(false);

    fireEvent.change(screen.getByLabelText(/Bénéficiaire/), { target: { value: "VIT GLOBAL" } });
    fireEvent.change(screen.getByLabelText(/Devises acceptées/), { target: { value: "mad, usd" } });
    fireEvent.click(screen.getByRole("button", { name: /Enregistrer les coordonnées/ }));
    expect(save).toHaveBeenCalledWith("coordonneesBancaires", expect.objectContaining({ beneficiaire: "VIT GLOBAL", devises: ["MAD", "USD"], rib: "" }));

    fireEvent.click(screen.getByRole("button", { name: /Enregistrer le calendrier/ }));
    expect(save).toHaveBeenLastCalledWith("relancesFactures", { actif: false, joursAvantEcheance: "", premiereRelanceJoursApres: "", frequenceJours: "", maxRelances: "" });
    verifier("Configuration virement");
  });
});
