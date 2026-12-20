import { describe, it, expect, beforeEach, vi } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderPage, simulerApi, surveillerErreurs } from "../test/renderPage";
import CampagneEmail from "./admin/sections/CampagneEmail.jsx";
import Desinscription from "./Desinscription.jsx";
import { ContactsProspect } from "./admin/sections/CrmSuivi.jsx";

// Campagne e-mail de recrutement (19/12/2026) : aperçu obligatoire, puis
// confirmation, avant tout envoi ; désinscription confirmée par un bouton.

const ETAT = { secteurs: ["Location de voitures", "Pièces détachées"], pretsParMetier: { "Location de voitures": 110, "Pièces détachées": 4 }, pretsEnvoi1: 114, relancesDues: 0, envoyes1: 0, envoyes2: 0, desinscrits: 0, prochaineRelance: null, lotMax: 50 };
const APERCU = { destinataire: "contact@atlas.ma", entreprise: "Atlas Cars", sujet: "Atlas Cars : vos voitures visibles par les clients de Marrakech sur VIT AUTO", texte: "Bonjour,\n\nOffre Partenaire Fondateur, valable jusqu'au 30 juin 2027" };

describe("CRM — campagne e-mail", () => {
  beforeEach(() => { surveillerErreurs(); });

  it("aperçu, puis confirmation : seul le second clic envoie le lot", async () => {
    const { fetchSimule } = simulerApi({ routes: {
      "/campagne/apercu": APERCU,
      "/campagne/envoyer": { etape: 1, demandes: 20, envoyes: 19, ecartes: 0, echecs: [{ entreprise: "Rif Cars", raison: "envoi refusé" }] },
      "/api/partner-crm/admin/campagne": ETAT,
    } });
    const onEnvoye = vi.fn();
    renderPage(<CampagneEmail headers={{}} showToast={vi.fn()} onEnvoye={onEnvoye} />);
    await screen.findByText(/prêt\(s\) pour la présentation/);
    expect(screen.getByRole("list", { name: /par métier/ }).textContent).toBe("Location de voitures : 110Pièces détachées : 4");
    expect(screen.queryByRole("button", { name: /Envoyer/ })).toBeNull(); // pas d'envoi sans aperçu

    fireEvent.click(screen.getByRole("button", { name: "Voir l'aperçu" }));
    await screen.findByText(`Objet : ${APERCU.sujet}`);
    expect(screen.getByText(/30 juin 2027/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Envoyer 20 e-mail(s)" }));
    expect(fetchSimule.mock.calls.some(([u]) => String(u).includes("/envoyer"))).toBe(false);
    screen.getByText("Confirmer l'envoi à 20 agence(s) ?");

    fireEvent.click(screen.getByRole("button", { name: "Confirmer l'envoi" }));
    await waitFor(() => expect(onEnvoye).toHaveBeenCalled());
    const envoi = fetchSimule.mock.calls.find(([u]) => String(u).includes("/envoyer"));
    expect(JSON.parse(envoi[1].body)).toEqual({ etape: 1, taille: 20 });
    expect(screen.getByText("19 e-mail(s) envoyé(s).")).toBeTruthy();
    expect(screen.getByText("Rif Cars : envoi refusé")).toBeTruthy();
  });

  it("envoi automatique (état, pause) ; relance : rien à envoyer tant qu'aucune n'est due", async () => {
    const AUTO = { actif: true, parJour: 20, heure: 10, motifPause: "", dernierPassage: { date: "2026-12-21T10:05:00.000Z", presentations: 20, relances: 0, echecs: 0 } };
    const { fetchSimule } = simulerApi({ routes: {
      "/campagne/auto": { ...AUTO, actif: false },
      "/api/partner-crm/admin/campagne": { ...ETAT, envoyes1: 40, prochaineRelance: "2026-12-24T10:00:00.000Z", auto: AUTO },
    } });
    renderPage(<CampagneEmail headers={{}} />);
    await screen.findByText(/prochaine le 24 décembre/);
    // Envoi automatique : état, dernier passage, pause.
    expect(screen.getByText("Envoi automatique : actif")).toBeTruthy();
    expect(screen.getByText(/Dernier passage le 21 décembre : 20 présentation\(s\), 0 relance\(s\)/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Mettre en pause" }));
    await screen.findByText("Envoi automatique : en pause");
    const appel = fetchSimule.mock.calls.find(([u]) => String(u).includes("/campagne/auto"));
    expect(appel[1].method).toBe("PATCH");
    expect(JSON.parse(appel[1].body)).toEqual({ actif: false });
    // Volume par jour réglable.
    expect(screen.getByLabelText("E-mails par jour").value).toBe("20");
    fireEvent.change(screen.getByLabelText("E-mails par jour"), { target: { value: "40" } });
    await waitFor(() => expect(fetchSimule.mock.calls.filter(([u]) => String(u).includes("/campagne/auto"))).toHaveLength(2));
    const reglage = fetchSimule.mock.calls.filter(([u]) => String(u).includes("/campagne/auto"))[1];
    expect(JSON.parse(reglage[1].body)).toEqual({ parJour: 40 });
    fireEvent.change(screen.getByLabelText("Message à envoyer"), { target: { value: "2" } });
    expect(screen.getByText("Aucune relance due pour l'instant.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Voir l'aperçu" }).disabled).toBe(true);
  });

  it("état illisible (API pas encore à jour) : l'erreur est affichée avec « Réessayer », pas un panneau muet", async () => {
    simulerApi();
    globalThis.fetch = vi.fn(async () => ({ ok: false, status: 400, json: async () => ({ message: "Identifiant invalide." }) }));
    renderPage(<CampagneEmail headers={{}} />);
    await screen.findByText(/Impossible de lire l'état de la campagne \(Identifiant invalide\.\)/);
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeTruthy();
  });

  it("page de désinscription : envoie l'identifiant et le jeton du lien après confirmation", async () => {
    const { fetchSimule } = simulerApi({ routes: { "/api/partner-crm/desinscription": { ok: true, deja: false } } });
    renderPage(<Desinscription />, { route: `/desinscription?id=${"a".repeat(24)}&t=${"b".repeat(32)}`, path: "/desinscription" });
    expect(fetchSimule.mock.calls.some(([u]) => String(u).includes("desinscription"))).toBe(false); // rien à l'ouverture
    fireEvent.click(screen.getByRole("button", { name: "Confirmer ma désinscription" }));
    await screen.findByText("Vous êtes désinscrit");
    const appel = fetchSimule.mock.calls.find(([u]) => String(u).includes("desinscription"));
    expect(JSON.parse(appel[1].body)).toEqual({ id: "a".repeat(24), t: "b".repeat(32) });
  });

  it("fiche d'un prospect désinscrit : plus aucun raccourci de contact", () => {
    renderPage(<ContactsProspect crm={{ canalConseille: "email", contactEmail: "x@y.ma", contactTel: "+212661000002", campagne: { desinscritAt: "2026-12-20T09:00:00.000Z" } }} />);
    expect(screen.getByRole("note").textContent).toMatch(/ne plus être contacté.*20\/12\/2026/);
    expect(screen.queryByRole("link")).toBeNull();
  });
});
