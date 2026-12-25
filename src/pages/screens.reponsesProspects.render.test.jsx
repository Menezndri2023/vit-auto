import { describe, it, expect, beforeEach, vi } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderPage, simulerApi, surveillerErreurs } from "../test/renderPage";
import ReponsesProspects from "./admin/sections/ReponsesProspects.jsx";

// Réponses des prospects (23/12/2026) : file « à traiter » avec brouillon
// modifiable, envoi en un clic, mode automatique confirmé avant activation.
const REPONSE = {
  _id: "0000000000000000000000c1", de: "atlas@exemple.ma", deNom: "Transferts Atlas", sujet: "Re: Vos clients",
  texte: "Quelle est votre commission sur chaque course ?", recuAt: "2026-12-23T10:00:00Z", secteur: "Chauffeur privé",
  prospect: { entreprise: "Transferts Atlas", ville: "Casablanca" }, statut: "a_valider",
  analyse: { sujets: ["commission"], nonCouvertes: [], motif: "" },
  brouillon: { sujet: "Re: Vos clients", corps: "Bonjour,\n\nCommission : 10 % sur chaque course réalisée via VIT AUTO." },
  envoi: { at: null },
};
const LISTE = { mode: "validation", reponses: [REPONSE], compteurs: { a_faire: 1, envoyees: 0, autres: 0 } };

describe("CRM — réponses des prospects", () => {
  beforeEach(() => { surveillerErreurs(); });

  it("brouillon modifiable puis envoyé en un clic avec le texte corrigé", async () => {
    const { fetchSimule } = simulerApi({ routes: { "/admin/reponses": LISTE } });
    const toast = vi.fn();
    renderPage(<ReponsesProspects headers={{}} showToast={toast} />);
    expect(await screen.findByText("Brouillon prêt")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "À traiter (1)" })).toBeTruthy();
    expect(screen.getByText("Questions : commission")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Transferts Atlas/ }));
    const zone = screen.getByLabelText("Réponse");
    expect(zone.value).toContain("10 % sur chaque course");
    fireEvent.change(zone, { target: { value: "Bonjour,\n\nTexte relu." } });
    fireEvent.click(screen.getByRole("button", { name: "Envoyer la réponse" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Réponse envoyée à atlas@exemple.ma."));
    const [, o] = fetchSimule.mock.calls.find(([u, x]) => u.endsWith(`/admin/reponses/${REPONSE._id}/envoyer`) && x?.method === "POST");
    expect(JSON.parse(o.body)).toEqual({ sujet: "Re: Vos clients", corps: "Bonjour,\n\nTexte relu." });
  });

  it("mode automatique : explication et confirmation avant activation", async () => {
    const { fetchSimule } = simulerApi({ routes: { "/admin/reponses/mode": { mode: "automatique" }, "/admin/reponses": LISTE } });
    renderPage(<ReponsesProspects headers={{}} showToast={vi.fn()} />);
    expect((await screen.findByTestId("mode-reponses")).textContent).toMatch(/validation en un clic/);
    fireEvent.click(screen.getByRole("button", { name: "Activer l'envoi automatique…" }));
    const dialogue = screen.getByRole("dialog", { name: "Confirmer l'envoi automatique" });
    expect(dialogue.textContent).toMatch(/STOP » désinscrit toujours sans réponse/);
    fireEvent.click(screen.getByRole("button", { name: "Activer" }));
    await waitFor(() => expect(screen.getByTestId("mode-reponses").textContent).toMatch(/automatique pour les questions courantes/));
    const [, o] = fetchSimule.mock.calls.find(([u, x]) => u.endsWith("/admin/reponses/mode") && x?.method === "PATCH");
    expect(JSON.parse(o.body)).toEqual({ mode: "automatique" });
  });

  it("« Déjà répondu par e-mail » : la réponse faite à la main sort de la file", async () => {
    const { fetchSimule } = simulerApi({ routes: { "/repondue": { repondue: true }, "/admin/reponses": LISTE } });
    const toast = vi.fn();
    renderPage(<ReponsesProspects headers={{}} showToast={toast} />);
    fireEvent.click(await screen.findByRole("button", { name: /Transferts Atlas/ }));
    fireEvent.click(screen.getByRole("button", { name: "Déjà répondu par e-mail" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringMatching(/réponse faite par e-mail/)));
    expect(fetchSimule.mock.calls.some(([u, x]) => u.endsWith(`/admin/reponses/${REPONSE._id}/repondue`) && x?.method === "PATCH")).toBe(true);
  });
});
