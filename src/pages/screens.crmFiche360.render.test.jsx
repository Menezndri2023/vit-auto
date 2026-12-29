import { describe, it, expect, beforeEach, vi } from "vitest";
import { screen, fireEvent, waitFor, within } from "@testing-library/react";
import { renderPage, simulerApi, surveillerErreurs } from "../test/renderPage";
import { BandeauAction, HistoriqueFiche, LierCompte } from "./admin/sections/CrmFiche360.jsx";

// CRM — fiche contact à 360° (lot 3, 20/12/2026).
const HISTO = {
  evenements: [
    { type: "compte", date: "2026-12-18T10:00:00Z", titre: "Première annonce publiée", detail: "Dacia Logan" },
    { type: "email", date: "2026-12-16T10:00:00Z", titre: "E-mail : Campagne — relance", etat: "rejeté", echec: "boîte pleine" },
    { type: "echange", date: "2026-12-13T10:00:00Z", canal: "phone", titre: "Gérant intéressé", par: "Sara B." },
    { type: "email", date: "2026-12-11T10:00:00Z", titre: "E-mail : Campagne — présentation", etat: "ouvert", detail: "Atlas : vos voitures…", suivi: "ouvert le 12/12/2026" },
    { type: "creation", date: "2026-12-10T10:00:00Z", titre: "Fiche importée (Google Maps)" },
  ],
  compteurs: { compte: 1, email: 2, echange: 1, creation: 1 },
  compte: null,
};

describe("Admin — CRM, fiche contact à 360°", () => {
  beforeEach(() => { surveillerErreurs(); });

  it("historique : tous les événements, états des e-mails, filtres par type (seulement ceux présents)", async () => {
    simulerApi({ routes: { "/api/partner-crm/admin/f1/historique": HISTO } });
    renderPage(<HistoriqueFiche crmId="f1" headers={{}} />);
    const bloc = await screen.findByRole("region", { name: "Historique complet" });
    const items = within(bloc).getAllByRole("listitem");
    expect(items).toHaveLength(5);
    expect(items[1].textContent).toMatch(/Campagne — relance\(rejeté\)boîte pleine/);
    expect(items[2].textContent).toMatch(/^Téléphone — Gérant intéressé/);
    expect(items[2].textContent).toMatch(/Sara B\./);
    expect(items[3].textContent).toMatch(/\(ouvert\)Atlas : vos voitures… · ouvert le 12\/12\/2026/);
    const filtres = within(bloc).getByRole("group", { name: "Filtrer l'historique" });
    expect(within(filtres).getAllByRole("button").map((b) => b.textContent)).toEqual(["Tout", "Échanges (1)", "E-mails (2)", "Compte partenaire (1)"]);
    fireEvent.click(within(filtres).getByRole("button", { name: "E-mails (2)" }));
    expect(within(bloc).getAllByRole("listitem")).toHaveLength(2);
  });

  it("bandeau : prochaine action en retard, contacts, compte rendu", async () => {
    const onFait = vi.fn();
    const { fetchSimule } = simulerApi({ routes: { "/suivi": { success: true } } });
    renderPage(<BandeauAction crm={{ _id: "f1", entreprise: "Atlas", statut: "CONTACTE", contactTel: "+212661000000", prochaineAction: "Rappeler", nextFollowUpDate: "2026-12-01T10:00:00Z" }} headers={{}} onFait={onFait} />);
    expect(screen.getByText("Rappeler")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Conversation WhatsApp — Atlas" })).toBeTruthy(); // 29/12/2026 : conversation dans la fiche
    fireEvent.click(screen.getByRole("button", { name: "Compte rendu" }));
    const form = screen.getByRole("form", { name: "Compte rendu — Atlas" });
    fireEvent.change(within(form).getByLabelText(/Ce qui s'est passé/), { target: { value: "Pas joignable" } });
    fireEvent.click(within(form).getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(onFait).toHaveBeenCalled());
    expect(fetchSimule.mock.calls.some(([u]) => String(u).endsWith("/api/partner-crm/admin/f1/suivi"))).toBe(true);
  });

  it("bandeau : prospect désinscrit — aucun raccourci de contact ni compte rendu", () => {
    simulerApi();
    renderPage(<BandeauAction crm={{ _id: "f2", entreprise: "Rif", statut: "ABANDONNE", contactTel: "+212661000000", contactEmail: "a@b.ma", campagne: { desinscritAt: "2026-12-19T10:00:00Z" } }} headers={{}} />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("button", { name: "Compte rendu" })).toBeNull();
  });

  it("liaison : comptes suggérés d'abord, puis recherche ; « Lier » transmet l'identifiant", async () => {
    const onLier = vi.fn();
    const { fetchSimule } = simulerApi({ routes: { "/api/partner-crm/admin/comptes": { comptes: [{ _id: "u2", firstName: "Youssef", lastName: "R.", email: "y@rif.ma", phone: "+212662112233" }] } } });
    renderPage(<LierCompte headers={{}} onLier={onLier} suggestions={[{ _id: "u1", type: "compte", libelle: "Karim A. — karim@atlas.ma" }]} />);
    expect(screen.getByText(/Comptes qui correspondent/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Lier" }));
    expect(onLier).toHaveBeenCalledWith("u1");
    fireEvent.change(screen.getByLabelText("Chercher un compte partenaire"), { target: { value: "youssef" } });
    await screen.findByText("Youssef R.");
    expect(fetchSimule.mock.calls.some(([u]) => String(u).endsWith("/api/partner-crm/admin/comptes?q=youssef"))).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Lier" }));
    expect(onLier).toHaveBeenLastCalledWith("u2");
  });
});
