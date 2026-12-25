import { describe, it, expect } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderPage, connecter, simulerApi, utilisateurTest, surveillerErreurs, MOTIFS_DE_PLANTAGE } from "../../test/renderPage";
import PartnerOpportunities from "./PartnerOpportunities";

// « Mes opportunités » — lien de mission du commercial (lot Vendeur, 24/12/2026).
const lead = {
  _id: "6b109604e864b2c3ce2a2299", reference: "VIT-LEAD-2026-000010", status: "TEST_DRIVE_SCHEDULED", requestType: "test_drive",
  listingSnapshot: { title: "Peugeot 3008 GT", currency: "MAD" },
  client: { firstName: "Salma", lastName: "Idrissi", phone: "+212600000501" }, contactDisclosed: true,
  appointment: { date: "2027-01-10T10:00:00.000Z", time: "10:00", address: "Showroom Agdal" },
  attribution: { windowDays: 90 },
};
const routes = (extra = {}) => ({
  "/api/sales-leads/partner": { leads: [lead] },
  "/api/sales-leads/partner/stats": { stats: null },
  ...extra,
});

describe("Mes opportunités — lien du commercial", () => {
  it("société : crée le lien avec le prénom du commercial, partage WhatsApp sans numéro", async () => {
    const erreurs = surveillerErreurs();
    const gerant = { ...utilisateurTest("partenaire"), entityType: "entreprise" };
    connecter(gerant);
    const { fetchSimule } = simulerApi({ user: gerant, routes: routes({
      [`/api/sales-leads/${lead._id}/lien-mission`]: { lien: "https://vit-auto.com/mission/abc", message: "Bonjour Yassine https://vit-auto.com/mission/abc", telephone: null },
    }) });
    renderPage(<PartnerOpportunities />);
    fireEvent.click(await screen.findByRole("button", { name: /Lien pour le commercial/ }, { timeout: 4000 }));
    expect(screen.getByText(/vous restez son interlocuteur/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Prénom du commercial/), { target: { value: "Yassine" } });
    fireEvent.click(screen.getByRole("button", { name: "Créer le lien de mission" }));
    const wa = await screen.findByRole("link", { name: /WhatsApp/ });
    expect(wa.getAttribute("href")).toMatch(/^https:\/\/wa\.me\/\?text=/);
    const envoi = fetchSimule.mock.calls.find(([u, o]) => String(u).endsWith(`/api/sales-leads/${lead._id}/lien-mission`) && o?.method === "POST");
    expect(JSON.parse(envoi[1].body)).toEqual({ intervenant: "Yassine" });
    expect(erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e))).toEqual([]);
  });

  it("vendeur particulier : pas de lien de commercial ; la vente n'annonce plus de taux figé", async () => {
    const seul = { ...utilisateurTest("partenaire"), entityType: "particulier" };
    connecter(seul);
    simulerApi({ user: seul, routes: routes() });
    renderPage(<PartnerOpportunities />);
    await screen.findByText("Peugeot 3008 GT", {}, { timeout: 4000 });
    expect(screen.queryByRole("button", { name: /Lien pour le commercial/ })).toBeNull();
    // Le dernier « Vente conclue » est le bouton de la carte (le premier est le filtre).
    fireEvent.click(screen.getAllByRole("button", { name: /Vente conclue/ }).at(-1));
    expect(screen.getByText(/selon la grille de votre formule/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/5 % du prix de vente/);
  });
});
