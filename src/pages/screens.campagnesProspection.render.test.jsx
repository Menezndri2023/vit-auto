import { describe, it, expect, beforeEach, vi } from "vitest";
import { screen, fireEvent, waitFor, within } from "@testing-library/react";
import { renderPage, simulerApi, surveillerErreurs } from "../test/renderPage";
import CampagnesProspection from "./admin/sections/CampagnesProspection.jsx";

// Campagnes e-mail créées dans l'admin (CRM lot 4) : création en brouillon,
// activation confirmée, lot manuel seulement après aperçu et confirmation.

const STATS = { envoyes1: 12, envoyes2: 3, desinscrits: 1, reponses: 2, abandons: 0, remis: 11, ouverts: 6, rejetes: 1 };
const CAMPAGNE = {
  _id: "c1", nom: "Garages de Tanger", statut: "brouillon", cible: { secteurs: ["Garage"], pays: [], villes: ["Tanger"] },
  textes: { sujet1: "{entreprise} sur VIT AUTO", corps1: "Bonjour,\n\n{lien}", sujet2: "", corps2: "" },
  avecRelance: false, delaiRelanceJours: 5, parJour: 20, motifPause: "", dernierPassage: null, stats: STATS, pretsEnvoi1: 34, relancesDues: 0,
};
const LISTE = {
  recrutement: { nom: "Recrutement partenaires (textes validés)", actif: true, parJour: 40, stats: { ...STATS, envoyes1: 80 } },
  campagnes: [CAMPAGNE], volumeQuotidien: 40, plafondJour: 100, parJourChoix: [10, 20, 30, 40, 50], lotMax: 50,
};
const OPTIONS = { secteurs: [{ valeur: "Garage", n: 34 }], pays: [{ valeur: "MA", n: 120 }], villes: [{ valeur: "Tanger", n: 40 }], modeles: ["Location de voitures"] };
const MODELE = { sujet1: "{entreprise} : vos voitures visibles", corps1: "Bonjour,\n\nTexte validé {lien}", sujet2: "Re : {entreprise} sur VIT AUTO", corps2: "Bonjour,\n\nRelance {lien}" };
const APERCU = { destinataire: "contact@garage.ma", entreprise: "Garage Atlas", sujet: "Garage Atlas sur VIT AUTO", texte: "Bonjour,\n\nhttps://vit-auto.com/partenaires", disponibles: 34 };

describe("CRM — campagnes e-mail multiples", () => {
  beforeEach(() => { surveillerErreurs(); });

  it("liste et suivi ; création d'un brouillon depuis un texte validé, avec aperçu", async () => {
    const { fetchSimule } = simulerApi({ routes: {
      "/campagnes/options": OPTIONS,
      "/campagnes/modele": MODELE,
      "/campagnes/apercu": APERCU,
      "/api/partner-crm/admin/campagnes": LISTE,
    } });
    const toast = vi.fn();
    renderPage(<CampagnesProspection headers={{}} showToast={toast} />);
    await screen.findByText("Garages de Tanger");
    expect(screen.getByText(/Envoi automatique total :/).textContent).toMatch(/40 \/ 100 e-mails par jour/);
    const carte = screen.getByText("Garages de Tanger").closest("li");
    expect(carte.textContent).toMatch(/Cible : Garage · Tanger · 20 par jour · sans relance/);
    expect(carte.textContent).toMatch(/12 présentation\(s\) · 3 relance\(s\) · 11 remis · 6 ouvert\(s\) · 1 rejeté\(s\) · 2 réponse\(s\) · 1 désinscrit\(s\)/);
    // Brouillon : ni envoi de lot ni fin de campagne avant activation.
    expect(within(carte).queryByRole("button", { name: "Envoyer un lot" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "+ Nouvelle campagne" }));
    const form = await screen.findByRole("form", { name: "Nouvelle campagne" });
    await within(form).findByText("Garage");
    fireEvent.change(within(form).getByLabelText(/Nom de la campagne/), { target: { value: "Loueurs d'Agadir" } });
    fireEvent.change(within(form).getByLabelText("Partir d'un texte déjà validé"), { target: { value: "Location de voitures" } });
    await waitFor(() => expect(within(form).getByLabelText("Objet de la présentation").value).toBe(MODELE.sujet1));
    expect(within(form).getByLabelText(/Objet de la relance/).value).toBe(MODELE.sujet2);
    // Métier repris du modèle sans prospect disponible : affiché, donc décochable.
    const loueurs = within(form).getByRole("checkbox", { name: /Location de voitures/ });
    expect(loueurs.checked).toBe(true);

    fireEvent.click(within(form).getByRole("button", { name: "Aperçu de la présentation" }));
    await within(form).findByText(`Objet : ${APERCU.sujet}`);
    expect(within(form).getByText(/34 prospect\(s\) concerné\(s\)/)).toBeTruthy();
    const apercu = fetchSimule.mock.calls.find(([u]) => String(u).includes("/campagnes/apercu"));
    expect(JSON.parse(apercu[1].body)).toMatchObject({ etape: 1, cible: { secteurs: ["Location de voitures"] }, textes: MODELE });

    fireEvent.click(within(form).getByRole("button", { name: "Créer en brouillon" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringMatching(/brouillon/)));
    const creation = fetchSimule.mock.calls.find(([u, o]) => String(u).endsWith("/admin/campagnes") && o?.method === "POST");
    expect(JSON.parse(creation[1].body)).toMatchObject({ nom: "Loueurs d'Agadir", parJour: 20, delaiRelanceJours: 5 });
  });

  it("activation confirmée ; lot manuel : aperçu, puis confirmation, puis envoi", async () => {
    const active = { ...CAMPAGNE, statut: "active" };
    const { fetchSimule } = simulerApi({ routes: {
      "/campagnes/apercu": APERCU,
      "/c1/statut": active,
      "/c1/envoyer": { etape: 1, demandes: 20, envoyes: 20, ecartes: 0, echecs: [] },
      "/api/partner-crm/admin/campagnes": { ...LISTE, campagnes: [active] },
    } });
    renderPage(<CampagnesProspection headers={{}} showToast={vi.fn()} />);
    await screen.findByText("Garages de Tanger");

    fireEvent.click(screen.getByRole("button", { name: "Envoyer un lot" }));
    const groupe = screen.getByRole("group", { name: "Envoi manuel : Garages de Tanger" });
    expect(within(groupe).queryByRole("button", { name: /Envoyer \d+ e-mail/ })).toBeNull(); // pas d'envoi sans aperçu
    fireEvent.click(within(groupe).getByRole("button", { name: "Voir l'aperçu" }));
    await within(groupe).findByText(`Objet : ${APERCU.sujet}`);
    fireEvent.click(within(groupe).getByRole("button", { name: "Envoyer 20 e-mail(s)" }));
    expect(fetchSimule.mock.calls.some(([u]) => String(u).includes("/envoyer"))).toBe(false);
    fireEvent.click(within(groupe).getByRole("button", { name: "Confirmer l'envoi" }));
    await within(groupe).findByText("20 e-mail(s) envoyé(s).");
    const envoi = fetchSimule.mock.calls.find(([u]) => String(u).includes("/c1/envoyer"));
    expect(JSON.parse(envoi[1].body)).toEqual({ etape: 1, taille: 20 });

    // Terminer : confirmation explicite, définitive.
    fireEvent.click(screen.getByRole("button", { name: "Terminer" }));
    expect(screen.getByRole("group", { name: "Confirmation" }).textContent).toMatch(/C'est définitif/);
    fireEvent.click(screen.getByRole("button", { name: "Confirmer" }));
    await waitFor(() => {
      const appel = fetchSimule.mock.calls.find(([u]) => String(u).includes("/c1/statut"));
      expect(JSON.parse(appel[1].body)).toEqual({ statut: "terminee" });
    });
  });
});
