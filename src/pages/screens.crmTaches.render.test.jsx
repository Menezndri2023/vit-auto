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
    expect(within(retard).getByRole("link", { name: "WhatsApp Atlas Transport" }).getAttribute("href")).toBe("https://wa.me/212661000000");
    const jour = screen.getByRole("region", { name: "Aujourd'hui" });
    // Fixe : pas de WhatsApp ; e-mail présent ; responsable affiché.
    expect(within(jour).queryByRole("link", { name: /WhatsApp/ })).toBeNull();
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
});
