import { describe, it, expect, beforeEach } from "vitest";
import { screen, fireEvent, within } from "@testing-library/react";
import { renderPage, simulerApi, utilisateurTest, surveillerErreurs, MOTIFS_DE_PLANTAGE } from "../test/renderPage";

import Dashboard from "./Dashboard";

// Refonte 17/12 du tableau de bord client : onglets En cours / Terminées /
// Annulées (une annulation n'est plus rangée avec les services rendus),
// cartes repliées avec une seule action principale, titre sans doublon.

const futur = new Date(Date.now() + 10 * 86400000).toISOString();
const futur2 = new Date(Date.now() + 14 * 86400000).toISOString();
const passe = new Date(Date.now() - 20 * 86400000).toISOString();
const passe2 = new Date(Date.now() - 15 * 86400000).toISOString();

const resa = (id, status, extra = {}) => ({
  _id: "6ab00000000000000000000" + id, reference: "VA-" + id, type: "location", status,
  vehicle: { _id: "6ac00000000000000000000" + id, title: "Kia Sportage 2024", marque: "Kia", modele: "Sportage" },
  startDate: futur, endDate: futur2, total: 2000, devise: "MAD", paidWith: "cash",
  pickupMethod: "agence", ...extra,
});

const RESAS = [
  resa(1, "confirmed"),
  resa(2, "completed", { startDate: passe, endDate: passe2 }),
  resa(3, "cancelled", { startDate: passe, endDate: passe2 }),
];

describe("Tableau de bord client — onglets et cartes repliées", () => {
  let erreurs;
  beforeEach(() => {
    erreurs = surveillerErreurs();
    // Session déjà en cache, comme après un rechargement : sans l'utilisateur
    // mis en cache, la page redirige vers /login avant la réponse de /me.
    localStorage.setItem("vit-auto-token", "jeton-de-test");
    localStorage.setItem("vit-auto-refresh", "r");
    localStorage.setItem("vit-auto-user", JSON.stringify(utilisateurTest("client")));
  });

  it("sépare En cours, Terminées et Annulées ; carte repliée puis dépliée", async () => {
    simulerApi({ user: utilisateurTest("client"), routes: { "/api/bookings/mine": { bookings: RESAS } } });
    renderPage(<Dashboard />, { route: "/dashboard" });

    // Onglet par défaut : En cours — la seule réservation confirmée.
    const titres = await screen.findAllByRole("heading", { level: 3, name: "Kia Sportage 2024" });
    expect(titres).toHaveLength(1);
    expect(screen.queryByText(/Kia Sportage 2024 Kia Sportage/)).toBeNull();

    // Repliée : ni « Mon reçu de réservation » ni « Annuler » avant d'ouvrir les détails.
    expect(screen.queryByText("Mon reçu de réservation")).toBeNull();
    expect(screen.queryByRole("button", { name: "Annuler" })).toBeNull();
    // Une action principale : écrire au partenaire.
    expect(screen.getByRole("button", { name: /Message au partenaire/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Détails/ }));
    expect(screen.getByText("Mon reçu de réservation")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Annuler" })).toBeTruthy();

    // Annulées : la réservation annulée seule, absente de Terminées.
    const onglets = screen.getAllByRole("button").filter((b) => /^(En cours|Terminées|Annulées)/.test(b.textContent));
    const annulees = onglets.find((b) => b.textContent.startsWith("Annulées"));
    const terminees = onglets.find((b) => b.textContent.startsWith("Terminées"));
    expect(within(annulees).getByText("1")).toBeTruthy();
    expect(within(terminees).getByText("1")).toBeTruthy();
    fireEvent.click(annulees);
    expect(await screen.findByText("Commande annulée")).toBeTruthy();
    fireEvent.click(terminees);
    expect(screen.queryByText("Commande annulée")).toBeNull();

    const plantages = erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e));
    expect(plantages).toEqual([]);
  });
});
