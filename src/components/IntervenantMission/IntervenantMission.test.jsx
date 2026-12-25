import { describe, it, expect } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderPage, connecter, simulerApi, utilisateurTest } from "../../test/renderPage";
import IntervenantMission, { LienDossierExport } from "./IntervenantMission";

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

  it("location d'une société : prénom de l'agent envoyé avec le lien, partage WhatsApp sans numéro", async () => {
    const gerant = { ...utilisateurTest("partenaire"), entityType: "entreprise" };
    connecter(gerant);
    const lienLoc = { lien: "https://vit-auto.com/mission/xyz", message: "Bonjour Mehdi, voici la remise https://vit-auto.com/mission/xyz", telephone: null };
    const { fetchSimule } = simulerApi({ user: gerant, routes: { [`/api/bookings/${ID}/lien-mission`]: lienLoc } });
    renderPage(<IntervenantMission bookingId={ID} statut="confirmed" type="location" />);
    fireEvent.change(await screen.findByLabelText(/Prénom de l'agent/, {}, { timeout: 4000 }), { target: { value: "Mehdi" } });
    fireEvent.click(screen.getByRole("button", { name: "Créer le lien de mission" }));
    const wa = await screen.findByRole("link", { name: /WhatsApp/ });
    expect(wa.getAttribute("href")).toMatch(/^https:\/\/wa\.me\/\?text=/);
    const envoi = fetchSimule.mock.calls.find(([u, o]) => String(u).endsWith(`/api/bookings/${ID}/lien-mission`) && o?.method === "POST");
    expect(JSON.parse(envoi[1].body)).toEqual({ intervenant: "Mehdi" });
    expect(fetchSimule.mock.calls.some(([u]) => String(u).endsWith("/intervenants"))).toBe(false);
  });

  it("location d'un particulier : rien ne s'affiche", async () => {
    connecter(utilisateurTest("partenaire"));
    simulerApi({ routes: {} });
    const { container } = renderPage(<IntervenantMission bookingId={ID} statut="confirmed" type="location" />);
    await new Promise((r) => setTimeout(r, 50));
    expect(container.textContent).not.toMatch(/agent de remise/);
  });

  it("activité d'une société : lien de séance pour le guide, avec son prénom", async () => {
    const gerant = { ...utilisateurTest("partenaire"), entityType: "entreprise" };
    connecter(gerant);
    const lienSeance = { lien: "https://vit-auto.com/mission/sea", message: "Bonjour Nadia, voici la séance https://vit-auto.com/mission/sea", telephone: null };
    const { fetchSimule } = simulerApi({ user: gerant, routes: { [`/api/bookings/${ID}/lien-mission`]: lienSeance } });
    renderPage(<IntervenantMission bookingId={ID} statut="confirmed" type="activite" />);
    expect(await screen.findByText(/Lien de séance pour le guide/, {}, { timeout: 4000 })).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Prénom du guide/), { target: { value: "Nadia" } });
    fireEvent.click(screen.getByRole("button", { name: "Créer le lien de séance" }));
    expect(await screen.findByText(/le lendemain de la séance/)).toBeTruthy();
    const envoi = fetchSimule.mock.calls.find(([u, o]) => String(u).endsWith(`/api/bookings/${ID}/lien-mission`) && o?.method === "POST");
    expect(JSON.parse(envoi[1].body)).toEqual({ intervenant: "Nadia" });
  });

  it("activité en attente d'acceptation : pas de lien de séance", async () => {
    connecter({ ...utilisateurTest("partenaire"), entityType: "entreprise" });
    simulerApi({ routes: {} });
    const { container } = renderPage(<IntervenantMission bookingId={ID} statut="pending" type="activite" />);
    await new Promise((r) => setTimeout(r, 50));
    expect(container.textContent).not.toMatch(/Lien de séance/);
  });

  it("commande de pièces d'une société : lien pour le livreur, avec son prénom ; plus de lien une fois remise", async () => {
    const gerant = { ...utilisateurTest("partenaire"), entityType: "entreprise" };
    connecter(gerant);
    const lienPiece = { lien: "https://vit-auto.com/mission/pie", message: "Bonjour Karim, voici la commande https://vit-auto.com/mission/pie", telephone: null };
    const { fetchSimule } = simulerApi({ user: gerant, routes: { [`/api/bookings/${ID}/lien-mission`]: lienPiece } });
    const { unmount } = renderPage(<IntervenantMission bookingId={ID} statut="preparing" type="piece" />);
    expect(await screen.findByText(/Lien de mission pour le préparateur ou le livreur/, {}, { timeout: 4000 })).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Prénom du livreur/), { target: { value: "Karim" } });
    fireEvent.click(screen.getByRole("button", { name: "Créer le lien de mission" }));
    expect(await screen.findByText(/à la remise de la commande/)).toBeTruthy();
    const envoi = fetchSimule.mock.calls.find(([u, o]) => String(u).endsWith(`/api/bookings/${ID}/lien-mission`) && o?.method === "POST");
    expect(JSON.parse(envoi[1].body)).toEqual({ intervenant: "Karim" });
    unmount();
    const { container } = renderPage(<IntervenantMission bookingId={ID} statut="waiting_client_validation" type="piece" />);
    await new Promise((r) => setTimeout(r, 50));
    expect(container.textContent).not.toMatch(/préparateur ou le livreur/);
  });

  it("vente à l'export d'une société : lien du responsable du dossier ; pas de lien avant le règlement ni après la livraison", async () => {
    const gerant = { ...utilisateurTest("partenaire"), entityType: "entreprise" };
    connecter(gerant);
    const lienIE = { lien: "https://vit-auto.com/mission/ie", message: "Bonjour Yassine, voici le dossier d'export https://vit-auto.com/mission/ie", telephone: null };
    const { fetchSimule } = simulerApi({ user: gerant, routes: { [`/api/import-export/transactions/${ID}/lien-mission`]: lienIE } });
    const { unmount } = renderPage(<LienDossierExport txId={ID} statut="preparing" />);
    expect(await screen.findByText(/Lien du responsable du dossier/, {}, { timeout: 4000 })).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Prénom du responsable/), { target: { value: "Yassine" } });
    fireEvent.click(screen.getByRole("button", { name: "Créer le lien du dossier" }));
    expect(await screen.findByText(/à la livraison du véhicule/)).toBeTruthy();
    const envoi = fetchSimule.mock.calls.find(([u, o]) => String(u).endsWith(`/api/import-export/transactions/${ID}/lien-mission`) && o?.method === "POST");
    expect(JSON.parse(envoi[1].body)).toEqual({ intervenant: "Yassine" });
    unmount();
    for (const statut of ["payment_pending", "delivered"]) {
      const { container, unmount: u } = renderPage(<LienDossierExport txId={ID} statut={statut} />);
      await new Promise((r) => setTimeout(r, 30));
      expect(container.textContent, statut).not.toMatch(/responsable du dossier/);
      u();
    }
  });
});
