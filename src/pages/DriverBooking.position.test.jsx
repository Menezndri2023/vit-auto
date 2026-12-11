import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderPage, connecter, simulerApi, utilisateurTest } from "../test/renderPage";

// Demande de l'exploitant (2026-12-10) : la position du client se met
// automatiquement dans « Où vous prend-il ? », et le bouton « Utiliser ma
// position » doit fonctionner. Le GPS de l'appareil est simulé ici.
const geo = vi.hoisted(() => ({ etat: "granted", reponse: null }));
vi.mock("../utils/geo", async (orig) => {
  const vrai = await orig();
  return {
    ...vrai,
    permissionPosition: vi.fn(async () => geo.etat),
    getCurrentPosition: vi.fn((ok, ko) => { const r = geo.reponse; setTimeout(() => (r.erreur ? ko(r.erreur) : ok(r)), 0); }),
    adresseDePosition: vi.fn(async () => "12 Boulevard Zerktouni, Casablanca"),
  };
});
import { getCurrentPosition } from "../utils/geo";
import DriverBooking from "./DriverBooking";

const chauffeur = { _id: "6b109604e864b2c3ce2a2280", firstName: "Isaac", lastName: "B", status: "approved", tarifHeure: 10, currency: "MAD", country: "MA" };
const POS = { coords: { latitude: 33.589, longitude: -7.63, accuracy: 18 } };

const ouvrir = () => {
  const client = utilisateurTest("client");
  connecter(client);
  simulerApi({ user: client, routes: { [`/api/drivers/${chauffeur._id}`]: { driver: chauffeur } } });
  return renderPage(<DriverBooking />, { route: `/driver-booking/${chauffeur._id}`, path: "/driver-booking/:id" });
};

describe("Réservation chauffeur — position du client", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("autorisation déjà donnée : position lue à l'ouverture, adresse lisible remplie, précision affichée", async () => {
    geo.etat = "granted"; geo.reponse = POS;
    ouvrir();
    const champ = await screen.findByLabelText("Où vous prend-il ?", {}, { timeout: 4000 });
    await waitFor(() => expect(champ.value).toBe("12 Boulevard Zerktouni, Casablanca"));
    expect(screen.getByRole("status").textContent).toMatch(/précision ± 18 m/);
  });

  it("refus déjà donné : rien de demandé à l'ouverture ; le bouton relance la lecture et explique le refus", async () => {
    geo.etat = "denied"; geo.reponse = { erreur: { code: 1 } };
    ouvrir();
    const bouton = await screen.findByRole("button", { name: "Utiliser ma position actuelle" }, { timeout: 4000 });
    expect(getCurrentPosition).not.toHaveBeenCalled();
    fireEvent.click(bouton);
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    expect((await screen.findByRole("alert")).textContent).toMatch(/Localisation refusée/);
  });

  it("le bouton ne remplace jamais une adresse tapée par le client", async () => {
    geo.etat = "denied"; geo.reponse = POS;
    ouvrir();
    const champ = await screen.findByLabelText("Où vous prend-il ?", {}, { timeout: 4000 });
    fireEvent.change(champ, { target: { value: "Gare Casa-Port" } });
    fireEvent.click(screen.getByRole("button", { name: "Utiliser ma position actuelle" }));
    await screen.findByRole("status");
    expect(champ.value).toBe("Gare Casa-Port");
  });
});
