import { describe, it, expect, beforeEach, vi } from "vitest";
import { screen, fireEvent, waitFor, within } from "@testing-library/react";
import { renderPage, simulerApi, surveillerErreurs } from "../test/renderPage";
import CrmTaches from "./admin/sections/CrmTaches.jsx";

// CRM — tâches et relances (lot 2, 20/12/2026).
const fiche = (id, entreprise, extra = {}) => ({
  _id: id, entreprise, ville: "Rabat", secteur: "Chauffeur privé", statut: "CONTACTE",
  prochaineAction: "Appeler", nextFollowUpDate: "2026-12-21T10:00:00.000Z", contactTel: "+212661000000", canalConseille: "whatsapp", ...extra,
});
const JOURNEE = {
  enRetard: [fiche("a1", "Atlas Transport", { nextFollowUpDate: "2026-12-18T10:00:00.000Z" })],
  aujourdhui: [fiche("a2", "Rif Chauffeurs", { contactTel: "+212522000000", canalConseille: "phone", contactEmail: "rif@x.ma", assignedTo: { firstName: "Sara", lastName: "B." } })],
  aVenir: [],
  compteurs: { enRetard: 1, aujourdhui: 1, aVenir: 0 },
};

describe("Admin — CRM, tâches et relances", () => {
  beforeEach(() => { surveillerErreurs(); });

  it("journée : retards, aujourd'hui, liens Appeler/WhatsApp, compte rendu en une fois, report", async () => {
    const onCompteur = vi.fn();
    const { fetchSimule } = simulerApi({ routes: {
      "/api/partner-crm/admin/taches": JOURNEE,
      "/suivi": { success: true, statut: "INTERESSE" },
    } });
    renderPage(<CrmTaches headers={{}} showToast={vi.fn()} onCompteur={onCompteur} />);
    const retard = await screen.findByRole("region", { name: "En retard" });
    expect(within(retard).getByText(/Atlas Transport/)).toBeTruthy();
    expect(onCompteur).toHaveBeenCalledWith(2);
    // 29/12/2026 : WhatsApp ouvre la conversation dans la tâche (plus de lien vers le WhatsApp personnel).
    expect(within(retard).getByRole("button", { name: "Conversation WhatsApp — Atlas Transport" })).toBeTruthy();
    expect(within(retard).queryByRole("link", { name: /WhatsApp/ })).toBeNull();
    const jour = screen.getByRole("region", { name: "Aujourd'hui" });
    // Fixe : pas de WhatsApp ; e-mail présent ; responsable affiché.
    expect(within(jour).queryByRole("button", { name: /WhatsApp/ })).toBeNull();
    expect(within(jour).getByRole("link", { name: "Appeler Rif Chauffeurs" }).getAttribute("href")).toBe("tel:+212522000000");
    expect(within(jour).getByText(/Sara B\./)).toBeTruthy();
    expect(screen.getByRole("region", { name: "7 prochains jours" }).textContent).toMatch(/Rien de prévu/);

    // Compte rendu : canal proposé selon le numéro, statut, prochaine action.
    fireEvent.click(within(retard).getByRole("button", { name: "Fait" }));
    const form = screen.getByRole("form", { name: "Compte rendu — Atlas Transport" });
    expect(within(form).getByLabelText("Canal").value).toBe("whatsapp");
    fireEvent.change(within(form).getByLabelText(/Ce qui s'est passé/), { target: { value: "Intéressé, démo jeudi" } });
    fireEvent.change(within(form).getByLabelText("Nouveau statut"), { target: { value: "INTERESSE" } });
    fireEvent.change(within(form).getByLabelText(/Prochaine action/), { target: { value: "Démo" } });
    fireEvent.change(within(form).getByLabelText("Échéance"), { target: { value: "2026-12-24" } });
    fireEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(fetchSimule.mock.calls.some(([u]) => String(u).endsWith("/api/partner-crm/admin/a1/suivi"))).toBe(true));
    const [, opts] = fetchSimule.mock.calls.find(([u]) => String(u).endsWith("/a1/suivi"));
    expect(JSON.parse(opts.body)).toEqual({ canal: "whatsapp", resume: "Intéressé, démo jeudi", statut: "INTERESSE", prochaineAction: "Démo", nextFollowUpDate: "2026-12-24" });

    // Report : PATCH de l'échéance seule.
    fireEvent.change(within(jour).getByLabelText("Reporter — Rif Chauffeurs"), { target: { value: "3" } });
    await waitFor(() => expect(fetchSimule.mock.calls.some(([u, o]) => String(u).endsWith("/api/partner-crm/admin/a2") && o?.method === "PATCH")).toBe(true));
    const [, patch] = fetchSimule.mock.calls.find(([u, o]) => String(u).endsWith("/admin/a2") && o?.method === "PATCH");
    expect(Object.keys(JSON.parse(patch.body))).toEqual(["nextFollowUpDate"]);
  });

  it("WhatsApp : la conversation du prospect s'ouvre dans la tâche, réponse sur le numéro où il a écrit", async () => {
    const CONV = {
      fiche: { _id: "a1", entreprise: "Atlas Transport" }, desinscrit: false,
      messages: [
        { date: "2026-12-20T10:00:00.000Z", numero: "prospection", de: "equipe", auto: true, etat: "lu", texte: "Bonjour Atlas Transport, VIT AUTO aide les chauffeurs de Rabat." },
        { date: "2026-12-21T08:00:00.000Z", numero: "prospection", de: "prospect", texte: "Oui, rappelez-moi demain" },
      ],
      prospection: { ouverte: true, jusqua: "2026-12-22T08:00:00.000Z" }, principal: null,
    };
    const { fetchSimule } = simulerApi({ routes: {
      "/api/partner-crm/admin/taches": JOURNEE,
      "/whatsapp/repondre": { envoye: true },
      "/api/partner-crm/admin/a1/whatsapp": CONV,
    } });
    renderPage(<CrmTaches headers={{}} showToast={vi.fn()} />);
    const retard = await screen.findByRole("region", { name: "En retard" });
    fireEvent.click(within(retard).getByRole("button", { name: "Conversation WhatsApp — Atlas Transport" }));
    const conv = await screen.findByRole("region", { name: "Conversation WhatsApp — Atlas Transport" });
    expect(await within(conv).findByText("Oui, rappelez-moi demain")).toBeTruthy();
    expect(within(conv).getByText(/VIT AUTO aide les chauffeurs de Rabat/)).toBeTruthy();
    expect(within(conv).getByText(/envoi automatique.*numéro de prospection · lu/)).toBeTruthy();
    expect(within(conv).getByText(/Réponse depuis le numéro de prospection/)).toBeTruthy();
    fireEvent.change(within(conv).getByLabelText("Votre réponse WhatsApp"), { target: { value: "Je vous appelle demain à 10 h." } });
    fireEvent.click(within(conv).getByRole("button", { name: "Envoyer" }));
    await waitFor(() => expect(fetchSimule.mock.calls.some(([u]) => String(u).endsWith("/api/partner-crm/admin/a1/whatsapp/repondre"))).toBe(true));
    const [, opts] = fetchSimule.mock.calls.find(([u]) => String(u).endsWith("/a1/whatsapp/repondre"));
    expect(JSON.parse(opts.body)).toEqual({ texte: "Je vous appelle demain à 10 h." });
  });

  it("WhatsApp hors des 24 h : pas de champ de réponse, consigne d'appeler", async () => {
    simulerApi({ routes: {
      "/api/partner-crm/admin/taches": JOURNEE,
      "/api/partner-crm/admin/a1/whatsapp": { fiche: { _id: "a1" }, desinscrit: false, messages: [], prospection: { ouverte: false, jusqua: null }, principal: null },
    } });
    renderPage(<CrmTaches headers={{}} />);
    const retard = await screen.findByRole("region", { name: "En retard" });
    fireEvent.click(within(retard).getByRole("button", { name: "Conversation WhatsApp — Atlas Transport" }));
    const conv = await screen.findByRole("region", { name: "Conversation WhatsApp — Atlas Transport" });
    expect(await within(conv).findByText(/n'a pas encore écrit sur WhatsApp/)).toBeTruthy();
    expect(within(conv).queryByLabelText("Votre réponse WhatsApp")).toBeNull();
  });

  it("pas de réponse en un clic, dernier échange, recherche et filtre par métier", async () => {
    const journee = { ...JOURNEE, enRetard: [fiche("a1", "Atlas Transport", { nextFollowUpDate: "2026-12-18T10:00:00.000Z", echanges: [{ date: "2026-12-17T10:00:00.000Z", resume: "Veut la démo jeudi" }] }), fiche("a3", "Quad Merzouga", { secteur: "Loisirs", nextFollowUpDate: "2026-12-18T10:00:00.000Z" })] };
    const { fetchSimule } = simulerApi({ routes: { "/api/partner-crm/admin/taches": journee, "/suivi": { success: true } } });
    renderPage(<CrmTaches headers={{}} showToast={vi.fn()} />);
    const retard = await screen.findByRole("region", { name: "En retard" });
    expect(within(retard).getByText(/Dernier échange .*Veut la démo jeudi/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Métier"), { target: { value: "Loisirs" } });
    expect(within(screen.getByRole("region", { name: "En retard" })).queryByText(/Atlas Transport/)).toBeNull();
    expect(within(screen.getByRole("region", { name: "En retard" })).getByText(/Quad Merzouga/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Métier"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Chercher un prospect"), { target: { value: "atlas" } });
    expect(within(screen.getByRole("region", { name: "En retard" })).queryByText(/Quad Merzouga/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Pas de réponse — Atlas Transport" }));
    await waitFor(() => expect(fetchSimule.mock.calls.some(([u]) => String(u).endsWith("/a1/suivi"))).toBe(true));
    const [, opts] = fetchSimule.mock.calls.find(([u]) => String(u).endsWith("/a1/suivi"));
    const corps = JSON.parse(opts.body);
    expect(corps).toMatchObject({ canal: "phone", resume: "Appel sans réponse.", tentative: true, prochaineAction: "Appeler" });
    expect(corps.nextFollowUpDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("abandon : le motif remplace la prochaine action", async () => {
    simulerApi({ routes: { "/api/partner-crm/admin/taches": JOURNEE } });
    renderPage(<CrmTaches headers={{}} />);
    const retard = await screen.findByRole("region", { name: "En retard" });
    fireEvent.click(within(retard).getByRole("button", { name: "Fait" }));
    const form = screen.getByRole("form", { name: "Compte rendu — Atlas Transport" });
    fireEvent.change(within(form).getByLabelText("Nouveau statut"), { target: { value: "ABANDONNE" } });
    expect(within(form).getByLabelText(/Motif de l'abandon/)).toBeTruthy();
    expect(within(form).queryByLabelText(/Prochaine action/)).toBeNull();
  });

  it("à contacter : file sans e-mail, filtre par métier, bouton Contacté", async () => {
    const { fetchSimule } = simulerApi({ routes: {
      "/api/partner-crm/admin/taches": JOURNEE,
      "/api/partner-crm/admin/a-contacter": { fiches: [fiche("c1", "Quad Agadir", { secteur: "Loisirs", statut: "LEAD", avisGoogle: 120, prochaineAction: "" })], total: 87, page: 1, pages: 3, parMetier: [{ metier: "Vente de véhicules", n: 50 }, { metier: "Loisirs", n: 37 }] },
    } });
    renderPage(<CrmTaches headers={{}} />);
    await screen.findByRole("region", { name: "En retard" });
    fireEvent.click(screen.getByRole("button", { name: "À contacter" }));
    const file = await screen.findByRole("region", { name: "Prospects à contacter" });
    expect(within(file).getByText(/\(87\)/)).toBeTruthy();
    expect(within(file).getByText(/Loisirs · Rabat · 120 avis Google/)).toBeTruthy();
    expect(within(file).getByText("Page 1 / 3")).toBeTruthy();
    fireEvent.change(within(file).getByLabelText("Métier"), { target: { value: "Loisirs" } });
    await waitFor(() => expect(fetchSimule.mock.calls.some(([u]) => String(u).endsWith("/a-contacter?page=1&metier=Loisirs"))).toBe(true));
    fireEvent.click(within(file).getByRole("button", { name: "Contacté" }));
    expect(screen.getByRole("form", { name: "Compte rendu — Quad Agadir" })).toBeTruthy();
  });

  it("script d'appel : conseillé d'abord, les autres à un clic, objections, message vocal, WhatsApp à copier", async () => {
    const script = (type) => ({
      type, typeConseille: "relance", libelle: type, entreprise: "Atlas Transport",
      types: [{ type: "a_froid", libelle: "Premier appel (à froid)" }, { type: "premier_contact", libelle: "Premier contact après le message" }, { type: "relance", libelle: "Relance" }],
      contexte: ["1 appel sans réponse déjà noté."],
      etapes: [{ titre: "1. Ouverture", repliques: [type === "relance" ? "Je vous rappelle comme convenu." : "Je vous ai envoyé un message."], conseil: "Relisez le dernier échange." }],
      objections: [{ question: "« Combien ça coûte ? »", reponse: "Commission : 10 % sur chaque course." }],
      repondeur: "Bonjour, ici Sara de VIT AUTO.",
      whatsapp: "Bonjour, c'est Sara de VIT AUTO, suite à mon appel.",
      compteRendu: ["Inscrit pendant l'appel → statut « Inscrit »."],
    });
    const { fetchSimule } = simulerApi({ routes: {
      "/script?type=premier_contact": script("premier_contact"),
      "/script": script("relance"),
      "/api/partner-crm/admin/taches": JOURNEE,
    } });
    const ecrire = vi.fn().mockResolvedValue();
    Object.defineProperty(navigator, "clipboard", { value: { writeText: ecrire }, configurable: true });
    renderPage(<CrmTaches headers={{}} />);
    const retard = await screen.findByRole("region", { name: "En retard" });
    fireEvent.click(within(retard).getByRole("button", { name: "Script d'appel — Atlas Transport" }));
    const panneau = await screen.findByRole("region", { name: "Script d'appel — Atlas Transport" });
    await within(panneau).findByText("Je vous rappelle comme convenu.");
    expect(within(panneau).getByRole("button", { name: "Relance (conseillé)" }).getAttribute("aria-pressed")).toBe("true");
    expect(within(panneau).getByText("1 appel sans réponse déjà noté.")).toBeTruthy();
    expect(within(panneau).getByText("Commission : 10 % sur chaque course.")).toBeTruthy();
    expect(within(panneau).getByText("Bonjour, ici Sara de VIT AUTO.")).toBeTruthy();
    fireEvent.click(within(panneau).getByRole("button", { name: "Copier le message" }));
    await waitFor(() => expect(ecrire).toHaveBeenCalledWith("Bonjour, c'est Sara de VIT AUTO, suite à mon appel."));
    expect(await within(panneau).findByRole("button", { name: "Copié" })).toBeTruthy();
    // Autre script : demandé au serveur par son type.
    fireEvent.click(within(panneau).getByRole("button", { name: "Premier contact après le message" }));
    await within(panneau).findByText("Je vous ai envoyé un message.");
    expect(fetchSimule.mock.calls.some(([u]) => String(u).endsWith("/api/partner-crm/admin/a1/script?type=premier_contact"))).toBe(true);
  });

  it("script d'appel aussi depuis « À contacter »", async () => {
    simulerApi({ routes: {
      "/script": { type: "a_froid", typeConseille: "a_froid", types: [{ type: "a_froid", libelle: "Premier appel (à froid)" }], contexte: ["Aucun contact jusqu'ici."], etapes: [{ titre: "1. Ouverture", repliques: ["Bonjour, je suis bien chez Quad Agadir ?"] }], objections: [], repondeur: "r", whatsapp: "w", compteRendu: [] },
      "/api/partner-crm/admin/taches": JOURNEE,
      "/api/partner-crm/admin/a-contacter": { fiches: [fiche("c1", "Quad Agadir", { secteur: "Loisirs", statut: "LEAD", prochaineAction: "" })], total: 1, page: 1, pages: 1, parMetier: [{ metier: "Loisirs", n: 1 }] },
    } });
    renderPage(<CrmTaches headers={{}} />);
    await screen.findByRole("region", { name: "En retard" });
    fireEvent.click(screen.getByRole("button", { name: "À contacter" }));
    const file = await screen.findByRole("region", { name: "Prospects à contacter" });
    fireEvent.click(within(file).getByRole("button", { name: "Script d'appel — Quad Agadir" }));
    expect(await screen.findByText("Bonjour, je suis bien chez Quad Agadir ?")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Premier appel (à froid) (conseillé)" })).toBeTruthy();
  });
});
