import { describe, it, expect, vi } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderPage, simulerApi, surveillerErreurs, MOTIFS_DE_PLANTAGE } from "../test/renderPage";

// Lien de mission du chauffeur salarié (lot « Intervenants », 24/12/2026) :
// sans compte, la page montre la course, l'étape suivante et l'itinéraire.
vi.mock("../utils/geo", async (orig) => ({ ...(await orig()), getCurrentPosition: vi.fn() }));
import MissionIntervenant from "./MissionIntervenant";

const JETON = "a".repeat(43);
const mission = {
  reference: "VIT-CHAUFF-2026-000042", statut: "confirmed", annulee: false, terminee: false,
  etapes: [
    { cle: "demandee", libelle: "Nouvelle demande", faite: true, courante: false },
    { cle: "acceptee", libelle: "Mission acceptée", faite: false, courante: true },
    { cle: "en_route", libelle: "En route vers le client", faite: false, courante: false },
  ],
  chauffeur: "Karim Benali", vehicule: "Dacia Lodgy", client: "Salma I.",
  date: "2027-01-10T09:00:00.000Z", duree: { unite: "heure", quantite: null, heures: 4 },
  lieuDepart: "Gare Rabat-Agdal", lieuDepartPosition: null, destination: "Aéroport Rabat-Salé",
  passagers: 2, bagages: 3, numeroVol: "AT205", notes: null,
  action: { statut: "preparing", libelle: "Je pars chercher le client", disponibleA: null },
  enRoute: false, partageActif: false,
};

describe("Lien de mission — chauffeur sans compte", () => {
  it("montre la course et envoie l'étape suivante au serveur", async () => {
    const erreurs = surveillerErreurs();
    const { fetchSimule } = simulerApi({ routes: { [`/api/bookings/mission/${JETON}`]: mission } });
    renderPage(<MissionIntervenant />, { route: `/mission/${JETON}`, path: "/mission/:jeton" });
    expect(await screen.findByText("Bonjour Karim", {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText(/Gare Rabat-Agdal → Aéroport Rabat-Salé/)).toBeTruthy();
    expect(screen.getByText(/Vol AT205/)).toBeTruthy();
    expect(screen.getByRole("link", { name: /Itinéraire vers le client/ }).getAttribute("href")).toContain(encodeURIComponent("Gare Rabat-Agdal"));

    fireEvent.click(screen.getByRole("button", { name: /Je pars chercher le client/ }));
    await waitFor(() => {
      const envoi = fetchSimule.mock.calls.find(([u, o]) => String(u).endsWith(`/mission/${JETON}/etape`) && o?.method === "POST");
      expect(envoi).toBeTruthy();
      expect(JSON.parse(envoi[1].body)).toEqual({ statut: "preparing" });
    });
    expect(erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e))).toEqual([]);
  });

  it("lien expiré : le dit clairement, sans formulaire", async () => {
    globalThis.fetch = vi.fn(async () => ({ ok: false, status: 404, json: async () => ({ message: "Lien de mission invalide ou expiré." }) }));
    renderPage(<MissionIntervenant />, { route: `/mission/${JETON}`, path: "/mission/:jeton" });
    expect(await screen.findByText("Lien de mission invalide ou expiré.", {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText(/Demandez un nouveau lien/)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
