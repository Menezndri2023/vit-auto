import { describe, it, expect, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, connecter, utilisateurTest, simulerApi, surveillerErreurs, MOTIFS_DE_PLANTAGE } from "../test/renderPage";

import InsuranceRequest from "./InsuranceRequest";

// Référentiel financier v1.0 : VIT AUTO n'encaisse aucune prime d'assurance
// pour le compte d'un assureur (la route de paiement répond 403). L'écran
// affichait pourtant « 💳 Payer cette prime », un bouton toujours refusé.

describe("Demande d'assurance — rendu", () => {
  let erreurs;
  beforeEach(() => { erreurs = surveillerErreurs(); });

  it("prime approuvée : aucun bouton de paiement, règlement direct à l'assureur expliqué", async () => {
    const client = utilisateurTest("client");
    connecter(client);
    simulerApi({ user: client, routes: { "/api/insurance/mine": { requests: [
      { _id: "6aa0000000000000000000a1", status: "approved", premium: 120, devise: "USD", isPaid: false, vehicleType: "Voiture", coverageType: "tous_risques", createdAt: "2026-11-20T00:00:00.000Z" },
    ] } } });
    renderPage(<InsuranceRequest />, { route: "/insurance-request" });
    expect(await screen.findByText(/se règle directement auprès de l'assureur/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Payer cette prime/ })).toBeNull();
    const plantages = erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e));
    expect(plantages).toEqual([]);
  });
});
