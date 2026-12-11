import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { simulerApi } from "../../../test/renderPage";
import StatsAvancees from "./StatsAvancees";

describe("Statistiques avancées (écran Direction)", () => {
  it("conversion par pays × secteur, délais admin (« indisponible » sans mesure), activité des admins, boutons CSV", async () => {
    simulerApi({ routes: { "/api/analytics/direction/avance": {
      conversion: [{ pays: "MA", secteur: "chauffeur", demandes: 4, acceptees: 2, finalisees: 1, annulees: 1, tauxAcceptation: 50, tauxFinalisation: 25, delaiReponseMedianMin: 30 }],
      delaisAdmin: [{ cle: "chauffeurs", libelle: "Profils chauffeur", n: 0, medianeH: null, maxH: null }, { cle: "kyc", libelle: "Identités (KYC)", n: 3, medianeH: 5.5, maxH: 20 }],
      admins: [{ admin: "Nadia Ops", actions: 12, dernier: new Date().toISOString(), principales: [{ action: "moderation.decision", n: 8 }] }],
    } } });
    render(<StatsAvancees headers={{}} qs="" />);
    expect(await screen.findByText("Conversion par pays et par secteur")).toBeTruthy();
    expect(screen.getByText("Chauffeur")).toBeTruthy();
    expect(screen.getByText("50 %")).toBeTruthy();
    expect(screen.getAllByText("indisponible")).toHaveLength(2);
    expect(screen.getByText("5,5 h")).toBeTruthy();
    expect(screen.getByText("moderation.decision (8)")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /CSV/ })).toHaveLength(3);
  });
});
