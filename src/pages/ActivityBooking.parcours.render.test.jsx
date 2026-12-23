import { describe, it, expect } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderPage, simulerApi, connecter, utilisateurTest } from "../test/renderPage";
import ActivityBooking from "./ActivityBooking";

// Parcours client en 3 étapes (exploitant, 22/12/2026) : date et participants
// (total en direct) → vos informations (pré-remplies) → récapitulatif (bon à
// savoir, météo, âge, délai de réponse) → réserver.
const ACT = {
  _id: "6b1096040000000000000a01", title: "Sortie quad 2 h", activityType: "QUAD", status: "approved",
  price: 400, priceUnit: "per_person", prixDevise: "MAD", currency: "MAD", country: "CI", ville: "Agadir",
  durationMinutes: 120, capacity: 6, ageMin: 16, images: [],
};

function monter() {
  const client = utilisateurTest("client", { kycStatus: "VERIFIE", firstName: "Salma", lastName: "Bennani", email: "salma@example.test", phone: "+212600000000" });
  connecter(client);
  simulerApi({ user: client, routes: {
    [`/api/activities/${ACT._id}`]: { activity: ACT, bonASavoir: ["Âge minimum : 16 ans", "Rendez-vous : Parking de la plage"], horaires: null, annulation: { libelle: "gratuite jusqu'à 48 h avant" } },
    "occupied-slots": { slots: [] },
  } });
  renderPage(<ActivityBooking />, { route: `/activity-booking/${ACT._id}`, path: "/activity-booking/:id" });
}

describe("Réservation d'une activité — 3 étapes", () => {
  it("étape 1 → 2 → 3 : date, coordonnées pré-remplies, récapitulatif avec bon à savoir et délai", async () => {
    monter();
    expect(await screen.findByText("Date et participants")).toBeTruthy();
    expect(screen.queryByPlaceholderText("Prénom *")).toBeNull();
    const suivant = screen.getByRole("button", { name: "Suivant →" });
    expect(suivant.disabled).toBe(true);
    fireEvent.change(document.querySelector("input[type=date]"), { target: { value: "2030-06-12" } });
    fireEvent.change(document.querySelector("input[type=time]"), { target: { value: "10:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Suivant →" }));

    expect(screen.getByPlaceholderText("Prénom *").value).toBe("Salma");
    expect(screen.getByPlaceholderText("Téléphone *").value).toBe("+212600000000");
    fireEvent.click(screen.getByRole("button", { name: "Voir le récapitulatif →" }));

    const recap = screen.getByTestId("recapitulatif-activite").textContent;
    expect(recap).toContain("Sortie quad 2 h");
    expect(recap).toContain("1 participant(s)");
    expect(recap).toContain("Salma Bennani");
    expect(screen.getAllByText("Rendez-vous : Parking de la plage").length).toBeGreaterThan(0);
    expect(screen.getByTestId("delai-reponse").textContent).toMatch(/répond sous 2 heures/);
    // Âge minimum : la case doit être cochée avant de réserver.
    const reserver = screen.getByRole("button", { name: "Réserver" });
    expect(reserver.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText(/au moins 16 ans/));
    expect(screen.getByRole("button", { name: "Réserver" }).disabled).toBe(false);
  });
});
