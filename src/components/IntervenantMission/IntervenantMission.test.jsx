import { describe, it, expect } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderPage, connecter, simulerApi, utilisateurTest } from "../../test/renderPage";
import IntervenantMission from "./IntervenantMission";

// Côté gérant (lot « Intervenants », 24/12/2026) : confier la mission à un
// autre chauffeur, puis envoyer le lien de mission par WhatsApp ou SMS.
const ID = "6b109604e864b2c3ce2a2299";
const donnees = {
  actuel: { id: "d1", nom: "Youssef Amrani", vehicule: null },
  remplacable: true,
  intervenants: [
    { id: "d2", nom: "Karim Benali", vehicule: "Dacia Lodgy", disponible: true, raison: null },
    { id: "d3", nom: "Omar Sans", vehicule: null, disponible: false, raison: "Permis non déposé" },
  ],
};
const lien = { lien: "https://vit-auto.com/mission/abc", message: "Bonjour Karim, voici votre mission https://vit-auto.com/mission/abc", telephone: "+212 611 111 111" };

describe("Intervenant de la mission — gérant", () => {
  it("société : liste les chauffeurs (indisponibles grisés), confie la mission, puis crée le lien WhatsApp/SMS", async () => {
    const gerant = { ...utilisateurTest("partenaire"), entityType: "entreprise" };
    connecter(gerant);
    const { fetchSimule } = simulerApi({ user: gerant, routes: {
      [`/api/bookings/${ID}/intervenants`]: donnees,
      [`/api/bookings/${ID}/intervenant`]: { ok: true, chauffeur: { id: "d2", nom: "Karim Benali", vehicule: "Dacia Lodgy" } },
      [`/api/bookings/${ID}/lien-mission`]: lien,
    } });
    renderPage(<IntervenantMission bookingId={ID} statut="confirmed" />);

    const choix = await screen.findByLabelText(/Confier la mission à un autre/, {}, { timeout: 4000 });
    expect(screen.getByRole("option", { name: /Omar Sans.*Permis non déposé/ }).disabled).toBe(true);
    fireEvent.change(choix, { target: { value: "d2" } });
    fireEvent.click(screen.getByRole("button", { name: "Confier la mission" }));
    expect(await screen.findByText(/Mission confiée à Karim Benali/)).toBeTruthy();
    const envoi = fetchSimule.mock.calls.find(([u, o]) => String(u).endsWith(`/${ID}/intervenant`) && o?.method === "PATCH");
    expect(JSON.parse(envoi[1].body)).toEqual({ driverId: "d2" });

    fireEvent.click(screen.getByRole("button", { name: "Créer le lien de mission" }));
    const wa = await screen.findByRole("link", { name: /WhatsApp/ });
    expect(wa.getAttribute("href")).toMatch(/^https:\/\/wa\.me\/212611111111\?text=/);
    expect(screen.getByRole("link", { name: /SMS/ }).getAttribute("href")).toMatch(/^sms:\+212611111111/);
  });

  it("chauffeur indépendant sans autre fiche : rien ne s'affiche", async () => {
    const seul = { ...utilisateurTest("partenaire"), entityType: "particulier" };
    connecter(seul);
    const { fetchSimule } = simulerApi({ user: seul, routes: { [`/api/bookings/${ID}/intervenants`]: { ...donnees, intervenants: [] } } });
    const { container } = renderPage(<IntervenantMission bookingId={ID} statut="confirmed" />);
    await waitFor(() => expect(fetchSimule.mock.calls.some(([u]) => String(u).includes("/intervenants"))).toBe(true));
    expect(container.querySelector("section[aria-labelledby^='intervenant-']")).toBeNull();
  });
});
