import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { renderPage, connecter, simulerApi, utilisateurTest, surveillerErreurs, MOTIFS_DE_PLANTAGE } from "../test/renderPage";

import PaiementConfigSection from "./admin/sections/PaiementConfigSection.jsx";
import { RemboursementsSection } from "./admin/sections/RemboursementsSection.jsx";
import ModalitesPaiementPartenaire from "../components/PartnerBusinessManager/ModalitesPaiementPartenaire";

// Paiement, lot 7 (2026-11-28) : écrans de l'exploitant (bornes, politiques,
// activation par pays ; remboursements à décider) et du partenaire (choix des
// modalités). Chaque test vérifie l'état AVANT l'action, puis après.

const CONFIG_VIDE = { modalitesPaiement: { acomptesAutorises: false, parService: {} }, politiquesAnnulation: { modeles: [] }, activationPaiement: {} };

describe("Paiement, lot 7 — rendu", () => {
  let erreurs;
  beforeEach(() => { erreurs = surveillerErreurs(); });
  const verifier = (nom) => {
    const plantages = erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e));
    expect(plantages, `${nom} a levé une exception :\n${plantages.join("\n---\n")}`).toEqual([]);
  };

  it("configuration admin : rien de prérempli ; l'envoi transmet les valeurs saisies, vides comprises", () => {
    const save = vi.fn();
    // Contextes complets : le montant minimal se saisit en dirhams (ChampMontant).
    simulerApi();
    renderPage(<PaiementConfigSection bizConfig={CONFIG_VIDE} bizSaving={null} savePricingSection={save} />);
    expect(screen.getByText(/Aucun modèle : toute annulation/)).toBeTruthy();
    const casesAcompte = screen.getByRole("checkbox", { name: /Autoriser les partenaires à demander un acompte/ });
    expect(casesAcompte.checked).toBe(false);

    fireEvent.click(casesAcompte);
    fireEvent.change(screen.getAllByLabelText(/Acompte min\. \(%\)/)[0], { target: { value: "20" } });
    fireEvent.click(screen.getByRole("button", { name: /Enregistrer les bornes d'acompte/ }));
    expect(save).toHaveBeenCalledWith("modalitesPaiement", expect.objectContaining({
      acomptesAutorises: true,
      parService: expect.objectContaining({ location: expect.objectContaining({ acompteMinPct: "20", acompteMaxPct: "" }), chauffeur: expect.objectContaining({ acompteMinPct: "" }) }),
    }));

    fireEvent.click(screen.getByRole("button", { name: /Nouveau modèle/ }));
    expect(screen.queryByText(/Aucun modèle : toute annulation/)).toBeNull();
    expect(screen.getAllByPlaceholderText("à décider").length).toBe(5);

    fireEvent.change(screen.getByLabelText("Code pays à ajouter"), { target: { value: "ma" } });
    fireEvent.click(screen.getByRole("button", { name: /Ajouter le pays/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: "ChariPay en MA" }));
    fireEvent.click(screen.getByRole("button", { name: /Enregistrer l'activation par pays/ }));
    expect(save).toHaveBeenLastCalledWith("activationPaiement", { parPays: { MA: ["charipay"] } });
    verifier("Configuration paiement");
  });

  it("remboursements : une proposition à décider se classe avec motif obligatoire", async () => {
    const proposition = {
      _id: "6aa0000000000000000000a1", reference: "VA-LOC-2026-000042", type: "location", cancelledAt: "2026-11-27T10:00:00.000Z",
      client: { firstName: "Awa", lastName: "K." },
      remboursementPropose: { regle: 200, montant: null, aDecider: true, cas: "solde_impaye", explication: "Aucune politique acceptée." },
    };
    const { fetchSimule } = simulerApi({ routes: { "/api/payments/admin/remboursements-proposes": { remboursements: [proposition] } } });
    render(<RemboursementsSection headers={{}} />);
    expect(await screen.findByText(/VA-LOC-2026-000042/)).toBeTruthy();
    expect(screen.getByText(/à décider par l'équipe/)).toBeTruthy();
    expect(screen.getByText("Solde non réglé", { exact: false })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Classer sans remboursement" }));
    expect(await screen.findByText(/Le motif est obligatoire/)).toBeTruthy();
    expect(fetchSimule.mock.calls.some(([u]) => String(u).includes("/refund/classer"))).toBe(false);

    fireEvent.change(screen.getByLabelText(/Motif de la décision/), { target: { value: "Prestation consommée" } });
    fireEvent.click(screen.getByRole("button", { name: "Classer sans remboursement" }));
    await waitFor(() => expect(fetchSimule.mock.calls.some(([u]) => String(u).includes(`/booking/${proposition._id}/refund/classer`))).toBe(true));
    verifier("Remboursements à décider");
  });

  it("partenaire : acompte proposé seulement dans les bornes ouvertes par VIT AUTO", async () => {
    connecter(utilisateurTest("partenaire"));
    const { fetchSimule } = simulerApi({
      user: utilisateurTest("partenaire"),
      routes: {
        "/api/partner/businesses/modalites-paiement/bornes": {
          acomptesAutorises: true, services: ["location", "chauffeur"],
          bornes: { location: { acompteMinPct: 10, acompteMaxPct: 50, acompteMinUSD: 5, echeancesSolde: ["au_debut"], joursAvantDebutMax: null } },
          politiquesAnnulation: [{ code: "souple", libelle: "Souple", client: [{ heuresAvantDebutMin: 48, remboursementPct: 100 }] }],
        },
        "/modalites-paiement": { modalitesPaiement: {} },
      },
    });
    // apiClient lit le type de contenu : réponses simulées complétées d'en-têtes.
    globalThis.fetch = vi.fn(async (...args) => ({ ...(await fetchSimule(...args)), headers: new Headers({ "content-type": "application/json" }) }));
    renderPage(<ModalitesPaiementPartenaire business={{ _id: "6aa0000000000000000000b1", companyName: "Loc Rabat", modalitesPaiement: {} }} />);
    const mode = await screen.findByLabelText("Règlement");
    expect(screen.queryByLabelText(/Acompte \(%\)/)).toBeNull();
    fireEvent.change(mode, { target: { value: "acompte" } });
    expect(screen.getByLabelText(/Acompte \(%\) — entre 10 et 50/)).toBeTruthy();

    // Chauffeur : aucune borne → l'acompte n'est pas proposé.
    fireEvent.change(screen.getByLabelText("Service"), { target: { value: "chauffeur" } });
    expect(screen.queryByRole("option", { name: "Acompte puis solde" })).toBeNull();
    expect(screen.getByText(/pas encore fixé les limites d'acompte pour ce service/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Politique d'annulation"), { target: { value: "souple" } });
    expect(screen.getByText(/100 % si annulé au moins 48 h avant/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Enregistrer pour « Chauffeur »/ }));
    await waitFor(() => expect(fetchSimule.mock.calls.some(([u]) => String(u).includes("/6aa0000000000000000000b1/modalites-paiement"))).toBe(true));
    verifier("Modalités partenaire");
  });
});
