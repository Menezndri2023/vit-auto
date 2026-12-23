import { describe, it, expect } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, simulerApi, connecter, utilisateurTest } from "../test/renderPage";
import SuiviReservation from "./SuiviReservation";

// Page de suivi unique (lot 3b, 22/12/2026) : lue depuis le serveur, même
// frise pour tous les services, contact du partenaire seulement une fois acceptée.
const ID = "6b1096040000000000000b01";

function monter(booking) {
  const client = utilisateurTest("client", { firstName: "Salma" });
  connecter(client);
  simulerApi({ user: client, routes: { [`/api/bookings/${ID}/detail`]: { booking } } });
  renderPage(<SuiviReservation />, { route: `/suivi/${ID}`, path: "/suivi/:id" });
}

const BASE = {
  _id: ID, type: "location", reference: "VIT-LOC-2026-000042", devise: "MAD", montantTotal: 1350,
  location: { startDate: "2030-06-12T00:00:00.000Z", endDate: "2030-06-15T00:00:00.000Z", days: 3, pickupLocation: "Agence Agadir" },
  vehicle: { _id: "v1", title: "Dacia Duster", contactNom: "HO RENT", contactTel: null },
};

describe("Suivi d'une réservation", () => {
  it("en attente : délai de 2 heures annoncé, aucun contact affiché", async () => {
    monter({ ...BASE, status: "pending", contactsMasques: true });
    expect(await screen.findByText("Dacia Duster")).toBeTruthy();
    expect(screen.getByText(/VIT-LOC-2026-000042/)).toBeTruthy();
    expect(screen.getByTestId("suivi-etat").textContent).toMatch(/répond sous 2 heures/);
    expect(screen.getByText("Véhicule remis")).toBeTruthy();
    expect(screen.queryByText("Contact")).toBeNull();
    expect(screen.getByText(/^Total/).textContent).toBe("Total : 1.350 DH");
  });

  it("acceptée : coordonnées du partenaire visibles", async () => {
    monter({ ...BASE, status: "confirmed", vehicle: { ...BASE.vehicle, contactTel: "+212600000001" } });
    expect(await screen.findByText("Demande acceptée")).toBeTruthy();
    expect(screen.getByRole("link", { name: "+212600000001" }).getAttribute("href")).toBe("tel:+212600000001");
  });

  it("expirée faute de réponse : motif expliqué, pas de frise", async () => {
    monter({ ...BASE, status: "cancelled", cancelledBy: "system", cancelReasonCode: "partner_no_response" });
    expect(await screen.findByText("Demande annulée")).toBeTruthy();
    expect(screen.getByTestId("suivi-etat").textContent).toMatch(/n'a pas répondu dans les 2 heures/);
    expect(screen.queryByText("Véhicule remis")).toBeNull();
  });
});
