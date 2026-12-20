import { describe, it, expect, beforeEach, vi } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderPage, simulerApi, surveillerErreurs } from "../test/renderPage";
import CampagneWhatsApp from "./admin/sections/CampagneWhatsApp.jsx";

// Campagne WhatsApp (numéro dédié) : rien ne part sans numéro configuré ni
// modèle Meta ; activation et lot manuel confirmés après lecture du message.

const BASE = {
  configure: true, actif: false, parJour: 20, heure: 11, parJourChoix: [10, 20, 30], motifPause: "", dernierPassage: null,
  modele: { nom: "", langue: "fr", texte: "" }, prets: 42, pretsParMetier: { "Location de voitures": 30, "Chauffeur": 12 },
  exemple: { entreprise: "Agence Atlas", ville: "Agadir" }, stats: { envoyes: 0, echecs: 0, remis: 0, lus: 0, reponses: 0, stops: 0 },
};
const MODELE = { nom: "vit_recrutement_partenaire", langue: "fr", texte: "Bonjour {{1}}, les clients de {{2}} vous attendent." };

describe("CRM — campagne WhatsApp", () => {
  beforeEach(() => { surveillerErreurs(); });

  it("numéro non configuré : avertissement, activation impossible", async () => {
    simulerApi({ routes: { "/campagne/whatsapp": { ...BASE, configure: false } } });
    renderPage(<CampagneWhatsApp headers={{}} />);
    await screen.findByText("Numéro de prospection non configuré.");
    expect(screen.getByRole("button", { name: "Activer" }).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Envoyer un lot" })).toBeNull();
  });

  it("modèle Meta renseigné avec aperçu, puis activation confirmée", async () => {
    const { fetchSimule } = simulerApi({ routes: { "/campagne/whatsapp": BASE } });
    const toast = vi.fn();
    renderPage(<CampagneWhatsApp headers={{}} showToast={toast} />);
    await screen.findByText(/42/);
    expect(screen.getByRole("button", { name: "Activer" }).disabled).toBe(true); // pas de modèle

    fireEvent.click(screen.getByRole("button", { name: "Renseigner le modèle Meta" }));
    fireEvent.change(screen.getByLabelText("Nom du modèle dans Meta"), { target: { value: MODELE.nom } });
    fireEvent.change(screen.getByLabelText("Texte du modèle approuvé"), { target: { value: MODELE.texte } });
    expect(screen.getByText(/Bonjour Agence Atlas, les clients de Agadir vous attendent\./)).toBeTruthy();
    globalThis.fetch.mockImplementationOnce(async () => ({ ok: true, status: 200, json: async () => ({ ...BASE, modele: MODELE }) }));
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer le modèle" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Modèle WhatsApp enregistré."));
    const enreg = fetchSimule.mock.calls.find(([, o]) => o?.method === "PATCH");
    expect(JSON.parse(enreg[1].body)).toEqual({ modele: MODELE });

    fireEvent.click(screen.getByRole("button", { name: "Activer" }));
    expect(screen.getByRole("group", { name: "Confirmation WhatsApp" }).textContent).toMatch(/Bonjour Agence Atlas/);
    expect(fetchSimule.mock.calls.filter(([, o]) => o?.method === "PATCH")).toHaveLength(1);
    globalThis.fetch.mockImplementationOnce(async () => ({ ok: true, status: 200, json: async () => ({ ...BASE, modele: MODELE, actif: true }) }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmer" }));
    await screen.findByText("Envoi automatique : actif");
    const activation = fetchSimule.mock.calls.filter(([, o]) => o?.method === "PATCH")[1];
    expect(JSON.parse(activation[1].body)).toEqual({ actif: true });
  });
});
