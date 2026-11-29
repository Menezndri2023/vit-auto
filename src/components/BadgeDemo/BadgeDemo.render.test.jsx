import { describe, it, expect, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, simulerApi, surveillerErreurs, MOTIFS_DE_PLANTAGE } from "../../test/renderPage";
import VehicleCard from "../VehicleCard/VehicleCard";

// Annonce de démonstration (exploitant, 2026-11-29) : toujours signalée,
// jamais réservable depuis l'écran.
describe("Annonce de démonstration — carte du catalogue", () => {
  let erreurs;
  beforeEach(() => { erreurs = surveillerErreurs(); simulerApi(); });

  it("badge « Démonstration » et bouton « Non réservable » désactivé ; une annonce réelle reste réservable", () => {
    const base = { title: "Démonstration — Citadine à louer", type: "location", listingType: "location", available: true, pricePerDay: 30, images: ["/demo/location.svg"], ville: "Dakar" };
    renderPage(<>
      <VehicleCard car={{ ...base, _id: "6aa0000000000000000000a1", demo: true }} />
      <VehicleCard car={{ ...base, _id: "6aa0000000000000000000a2", title: "Renault Clio 5" }} />
    </>);
    expect(screen.getAllByText("Démonstration").length).toBe(1);
    const nonReservable = screen.getByRole("button", { name: "Non réservable" });
    expect(nonReservable.disabled).toBe(true);
    expect(screen.getByRole("button", { name: /Réserver/ }).disabled).toBe(false);
    expect(erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e))).toEqual([]);
  });
});
