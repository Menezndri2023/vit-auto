import { describe, it, expect, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { renderPage, simulerApi, surveillerErreurs, MOTIFS_DE_PLANTAGE } from "../test/renderPage";
import BilletScan from "./BilletScan";

// Scan d'un billet par le guide sans compte (lot Loisirs, 24/12/2026) : la
// page valide au nom de la séance gardée par le lien du guide.
const BILLET = "b".repeat(64);
const SEANCE = "s".repeat(43);

describe("Billet de séance — validation", () => {
  beforeEach(() => localStorage.clear());

  it("guide sans compte avec un lien de séance ouvert : valide au nom de la séance", async () => {
    localStorage.setItem("vitauto:seance-guide", JSON.stringify({ jeton: SEANCE, jusqua: Date.now() + 3600000 }));
    const erreurs = surveillerErreurs();
    const { fetchSimule } = simulerApi({ routes: {
      [`/api/bookings/mission/${SEANCE}/billet`]: { valide: true, reference: "R1", client: "Salma I.", activite: "Plongée découverte", participants: 2, date: "2027-01-10T09:00:00.000Z", horsCreneau: false },
    } });
    renderPage(<BilletScan />, { route: `/billet/${BILLET}`, path: "/billet/:jeton" });
    expect(await screen.findByText("Billet valide", {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText("Salma I.")).toBeTruthy();
    const envoi = fetchSimule.mock.calls.find(([u, o]) => String(u).endsWith(`/mission/${SEANCE}/billet`) && o?.method === "POST");
    expect(JSON.parse(envoi[1].body)).toEqual({ jeton: BILLET });
    expect(fetchSimule.mock.calls.some(([u]) => String(u).includes("/billet/scan"))).toBe(false);
    expect(screen.getByRole("link", { name: /Retour à la liste des participants/ }).getAttribute("href")).toBe(`/mission/${SEANCE}`);
    expect(erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e))).toEqual([]);
  });

  it("sans compte ni séance (ou séance expirée) : demande la connexion, sans rien envoyer", async () => {
    localStorage.setItem("vitauto:seance-guide", JSON.stringify({ jeton: SEANCE, jusqua: Date.now() - 1000 }));
    const { fetchSimule } = simulerApi({ routes: {} });
    renderPage(<BilletScan />, { route: `/billet/${BILLET}`, path: "/billet/:jeton" });
    expect(await screen.findByText(/Connectez-vous avec votre compte partenaire/, {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText(/ouvrez d'abord le lien de séance/)).toBeTruthy();
    await waitFor(() => expect(fetchSimule.mock.calls.some(([u]) => String(u).includes("/billet"))).toBe(false));
  });
});
