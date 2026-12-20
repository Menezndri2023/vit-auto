import { describe, it, expect, beforeEach, vi } from "vitest";
import { screen, fireEvent, waitFor, within } from "@testing-library/react";
import { renderPage, simulerApi, surveillerErreurs } from "../test/renderPage";
import CrmClients from "./admin/sections/CrmClients.jsx";
import Desinscription from "./Desinscription.jsx";

// Contacts clients (CRM lot 5) : segments, messages automatiques activés après
// confirmation, campagne clients créée en brouillon ; désinscription client.

const STATS = { envoyes: 4, remis: 4, ouverts: 2, clics: 1, rejetes: 0 };
const AUTO = (cle, titre, actif = false) => ({ cle, titre, quand: "1 jour après l'inscription", actif, activeDepuis: null, textes: { sujet: `Sujet ${titre}`, corps: "Bonjour {prenom}" }, textesModifies: false, stats: STATS });
const VUE = {
  segments: { joignables: 120, avecReservation: 8, sansReservation: 112, inactifs60: 30, desinscrits: 3, pays: [{ valeur: "MA", n: 100 }, { valeur: "FR", n: 20 }] },
  automatiques: [AUTO("bienvenue", "Bienvenue"), AUTO("sans_reservation", "Pas encore de réservation"), AUTO("inactif", "Client inactif")],
  campagnes: [], parJourChoix: [20, 50, 100, 200], services: ["location"], pressionJours: 7,
};
const APERCU = { destinataire: "amina@exemple.ma", prenom: "Amina", sujet: "Amina, l'été arrive", texte: "Bonjour Amina", disponibles: 100 };

describe("CRM — contacts clients", () => {
  beforeEach(() => { surveillerErreurs(); });

  it("segments ; activation d'un message automatique confirmée ; campagne créée en brouillon après aperçu", async () => {
    const { fetchSimule } = simulerApi({ routes: {
      "/automatiques/bienvenue": { ...AUTO("bienvenue", "Bienvenue", true) },
      "/contacts-clients/admin/apercu": APERCU,
      "/contacts-clients/admin/campagnes": { _id: "n1" },
      "/api/contacts-clients/admin": VUE,
    } });
    const toast = vi.fn();
    renderPage(<CrmClients headers={{}} showToast={toast} />);
    const segments = await screen.findByRole("list", { name: "Segments de clients" });
    expect(segments.textContent).toBe("120Joignables8Ont réservé112Sans réservation30Inactifs 60 j3Désinscrits");

    const bienvenue = screen.getByText("Bienvenue").closest("li");
    fireEvent.click(within(bienvenue).getByRole("button", { name: "Activer" }));
    expect(fetchSimule.mock.calls.some(([u]) => String(u).includes("/automatiques/"))).toBe(false);
    fireEvent.click(within(bienvenue).getByRole("button", { name: "Confirmer" }));
    await within(bienvenue).findByText("Actif");
    const appel = fetchSimule.mock.calls.find(([u]) => String(u).includes("/automatiques/bienvenue"));
    expect(JSON.parse(appel[1].body)).toEqual({ actif: true });

    fireEvent.click(screen.getByRole("button", { name: "+ Nouvelle campagne clients" }));
    const form = screen.getByRole("form", { name: "Nouvelle campagne clients" });
    fireEvent.change(within(form).getByLabelText(/Nom de la campagne/), { target: { value: "Été au Maroc" } });
    fireEvent.change(within(form).getByLabelText("Clients visés"), { target: { value: "avec_reservation" } });
    fireEvent.click(within(form).getByRole("checkbox", { name: "Location" }));
    fireEvent.click(within(form).getByRole("checkbox", { name: /MA/ }));
    fireEvent.change(within(form).getByLabelText("Objet"), { target: { value: "{prenom}, l'été arrive" } });
    fireEvent.change(within(form).getByLabelText("Texte"), { target: { value: "Bonjour {prenom}" } });
    fireEvent.click(within(form).getByRole("button", { name: "Aperçu" }));
    await within(form).findByText(`Objet : ${APERCU.sujet}`);
    expect(within(form).getByText(/100 client\(s\) concerné\(s\)/)).toBeTruthy();
    fireEvent.click(within(form).getByRole("button", { name: "Créer en brouillon" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringMatching(/brouillon/)));
    const creation = fetchSimule.mock.calls.find(([u, o]) => String(u).endsWith("/admin/campagnes") && o?.method === "POST");
    expect(JSON.parse(creation[1].body)).toEqual({
      nom: "Été au Maroc", parJour: 50,
      cible: { pays: ["MA"], segment: "avec_reservation", services: ["location"], inactifJours: 60 },
      textes: { sujet: "{prenom}, l'été arrive", corps: "Bonjour {prenom}" },
    });
  });

  it("désinscription d'un client : route clients, texte adapté", async () => {
    const { fetchSimule } = simulerApi({ routes: { "/api/contacts-clients/desinscription": { ok: true, deja: false } } });
    renderPage(<Desinscription />, { route: "/desinscription?type=client&id=abc&t=def", path: "/desinscription" });
    expect(await screen.findByText("Confirmez pour ne plus recevoir les offres de VIT AUTO par e-mail.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Confirmer ma désinscription" }));
    await screen.findByText(/Les e-mails liés à vos réservations/);
    const appel = fetchSimule.mock.calls.find(([u]) => String(u).includes("desinscription"));
    expect(appel[0]).toBe("/api/contacts-clients/desinscription");
    expect(JSON.parse(appel[1].body)).toEqual({ id: "abc", t: "def" });
  });
});
