import { describe, it, expect, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, simulerApi, surveillerErreurs, MOTIFS_DE_PLANTAGE } from "../../test/renderPage";
import VehicleCard from "./VehicleCard";

// Décision de l'exploitant (14/12/2026) : le badge « Vérifié » d'une carte
// n'apparaît que si l'identité du partenaire est vérifiée. La certification
// (ou le statut Fondateur) seule ne l'affiche pas.
describe("Carte d'annonce — badge « Vérifié »", () => {
  let erreurs;
  beforeEach(() => { erreurs = surveillerErreurs(); simulerApi(); });

  const base = { type: "location", listingType: "location", available: true, pricePerDay: 30, images: ["/demo/location.svg"], ville: "Casablanca" };

  it("présent pour une identité vérifiée, absent pour un Fondateur non vérifié", () => {
    renderPage(<>
      <VehicleCard car={{ ...base, _id: "6aa0000000000000000000b1", title: "Dacia Logan", ownerName: "Agence Verifiee", identiteVerifiee: true }} />
      <VehicleCard car={{ ...base, _id: "6aa0000000000000000000b2", title: "Renault Clio", ownerName: "Agence Fondatrice", certificationBadge: "fondateur", identiteVerifiee: false }} />
    </>);
    const badges = screen.getAllByTitle("Identité du partenaire vérifiée par VIT AUTO");
    expect(badges.length).toBe(1);
    expect(badges[0].closest("article, div[class]").textContent).toMatch(/Agence Verifiee/);
    expect(screen.queryAllByText("Vérifié").length).toBe(1);
    expect(erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e))).toEqual([]);
  });
});
