import { describe, it, expect, beforeEach, vi } from "vitest";
import { screen, fireEvent, within } from "@testing-library/react";
import { renderPage, simulerApi, surveillerErreurs, MOTIFS_DE_PLANTAGE } from "../test/renderPage";
import ChauffeursSection from "./admin/sections/ChauffeursSection.jsx";

// 10/12 : une fiche chauffeur publiée automatiquement (dossier complet) était
// invisible pour l'admin — pas de pièce, pas de CV, seul « Retirer ». L'onglet
// montre désormais les pièces et les décisions pour TOUS les statuts.

const OWNER = { _id: "o1", firstName: "Isaac", lastName: "Bassono", email: "partenaire@example.test" };
const fiche = (over) => ({
  _id: "d1", firstName: "Isaac", lastName: "Bassono", title: "Chauffeur privé", owner: OWNER, zone: "Casablanca",
  tarif: 500, prixDevise: "MAD", createdAt: "2026-12-10T12:00:00Z",
  identityDocument: { frontImage: "https://ik.example/id.jpg" },
  licenseDocument: { frontImage: "https://ik.example/permis.jpg", backImage: "https://ik.example/permis-verso.jpg" },
  cv: "https://ik.example/cv.pdf", ...over,
});

function rendre(drivers, actions = {}) {
  const props = {
    bookings: [], drivers, driverRejectModal: null, driverRejectReason: "", fmtUSD: (n) => `${n} $`,
    loadAll: vi.fn(), setConfirm: vi.fn(), setDriverRejectModal: vi.fn(), setDriverRejectReason: vi.fn(),
    updateDriverStatusInPlace: vi.fn(), headers: {}, token: "t", showToast: vi.fn(), ...actions,
  };
  simulerApi();
  renderPage(<ChauffeursSection {...props} />);
  return props;
}

describe("Admin — onglet Chauffeurs", () => {
  let erreurs;
  beforeEach(() => { erreurs = surveillerErreurs(); });

  it("une fiche publiée montre ses pièces (identité, permis recto/verso, CV) et le partenaire en entier", () => {
    rendre([fiche({ status: "approved" })]);
    const section = screen.getByText(/Chauffeurs publiés \(1\)/).closest("div");
    expect(within(section).getByAltText("Identité").getAttribute("src")).toBe("https://ik.example/id.jpg");
    expect(within(section).getByAltText("Permis (verso)").getAttribute("src")).toBe("https://ik.example/permis-verso.jpg");
    expect(within(section).getByText("CV").getAttribute("href")).toBe("https://ik.example/cv.pdf");
    expect(within(section).getByText("partenaire@example.test")).toBeTruthy();
    expect(screen.getByRole("heading", { name: /^En attente \(0\)/ })).toBeTruthy();
    expect(erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e))).toEqual([]);
  });

  it("« À revoir » remet la fiche publiée en attente ; « Retirer » ouvre le motif", () => {
    const p = rendre([fiche({ status: "approved" })]);
    fireEvent.click(screen.getByRole("button", { name: /À revoir/ }));
    expect(p.setConfirm).toHaveBeenCalledTimes(1);
    p.setConfirm.mock.calls[0][0].action();
    expect(p.updateDriverStatusInPlace).toHaveBeenCalledWith("d1", "pending");
    fireEvent.click(screen.getByRole("button", { name: /Retirer/ }));
    expect(p.setDriverRejectModal).toHaveBeenCalledWith({ id: "d1", name: "Isaac Bassono" });
  });

  it("en attente : verdict du contrôle automatique et détail ; un dossier incomplet demande une confirmation explicite", () => {
    const verificationAuto = { score: 60, niveau: "incomplet", controles: [
      { code: "cv", libelle: "CV", ok: false, bloquant: true, detail: "Pièce indispensable" },
      { code: "permis_valide", libelle: "Permis en cours de validité", ok: null, detail: "Date d'expiration non lue — à contrôler sur la photo" },
    ] };
    const p = rendre([fiche({ status: "pending", cv: null, verificationAuto })]);
    expect(screen.getByText("Incomplet · 60/100")).toBeTruthy();
    expect(screen.getByText("Date d'expiration non lue — à contrôler sur la photo")).toBeTruthy();
    expect(screen.getByText("Manque bloquant relevé par le contrôle automatique")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Publier" }));
    expect(p.setConfirm.mock.calls[0][0].message).toMatch(/INCOMPLET \(CV\)/);
  });

  it("publication directe : une fiche publiée automatiquement depuis moins de 7 jours vient en tête, marquée « Nouveau »", () => {
    const hier = new Date(Date.now() - 86400000).toISOString();
    rendre([
      fiche({ _id: "ancienne", status: "approved", firstName: "Ancien", lastName: "Chauffeur" }),
      fiche({ _id: "nouvelle", status: "approved", firstName: "Nouveau", lastName: "Chauffeur", publieAutoLe: hier }),
    ]);
    expect(screen.getByText(/Chauffeurs publiés \(2 dont 1 nouvelle\)/)).toBeTruthy();
    const lignes = screen.getAllByText(/^(Ancien|Nouveau) Chauffeur$/).map((n) => n.textContent);
    expect(lignes).toEqual(["Nouveau Chauffeur", "Ancien Chauffeur"]);
    expect(screen.getByText("Nouveau")).toBeTruthy();
  });

  it("une fiche remise en attente par l'admin le dit", () => {
    rendre([fiche({ status: "pending", retenuParAdmin: true })]);
    expect(screen.getByText("Remise en attente par un administrateur")).toBeTruthy();
  });

  it("une fiche retirée affiche son motif et peut être republiée ; une pièce manquante est signalée", () => {
    const p = rendre([fiche({ _id: "d2", status: "rejected", rejectionReason: "Permis expiré", cv: null })]);
    expect(screen.getByText("Permis expiré")).toBeTruthy();
    expect(screen.getByText("CV ✕")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Republier/ }));
    p.setConfirm.mock.calls[0][0].action();
    expect(p.updateDriverStatusInPlace).toHaveBeenCalledWith("d2", "approved");
  });

  // 19/12/2026 : écran UNIQUE des chauffeurs (la sous-rubrique « Chauffeurs »
  // de Véhicules y est fusionnée). Les 2 fiches archivées de la production
  // étaient comptées dans « Tous » sans pouvoir être affichées.
  it("montre les fiches archivées, filtre par statut et par recherche", () => {
    rendre([
      fiche({ _id: "a1", firstName: "Karim", lastName: "Fantôme", status: "archived", owner: null }),
      fiche({ _id: "p1", status: "approved" }),
      fiche({ _id: "p2", firstName: "Sara", lastName: "Alaoui", status: "approved", zone: "Rabat" }),
    ]);
    expect(screen.getByRole("heading", { name: /Archivées — compte propriétaire supprimé \(1\)/ })).toBeTruthy();
    expect(screen.getByText("Toutes (3)")).toBeTruthy();
    fireEvent.click(screen.getByText("Archivées (1)"));
    expect(screen.queryByRole("heading", { name: /Chauffeurs publiés/ })).toBeNull();
    expect(screen.getByText("Karim Fantôme")).toBeTruthy();
    fireEvent.click(screen.getByText("Toutes (3)"));
    fireEvent.change(screen.getByLabelText("Rechercher un chauffeur"), { target: { value: "rabat" } });
    expect(screen.getByRole("heading", { name: /Chauffeurs publiés \(1\)/ })).toBeTruthy();
    expect(screen.getByText("Sara Alaoui")).toBeTruthy();
    expect(screen.queryByText("Karim Fantôme")).toBeNull();
  });

  it("supprime seulement les fiches sélectionnées ET visibles, après confirmation", async () => {
    const p = rendre([fiche({ _id: "p1", status: "approved" }), fiche({ _id: "p2", firstName: "Sara", lastName: "Alaoui", status: "approved", zone: "Rabat" })]);
    fireEvent.click(screen.getByLabelText("Sélectionner Isaac Bassono"));
    fireEvent.click(screen.getByLabelText("Sélectionner Sara Alaoui"));
    // Sara masquée par la recherche : elle ne doit pas partir.
    fireEvent.change(screen.getByLabelText("Rechercher un chauffeur"), { target: { value: "casablanca" } });
    fireEvent.click(screen.getByRole("button", { name: /Supprimer la sélection \(1\)/ }));
    const appels = [];
    globalThis.fetch = vi.fn(async (url, opts) => { appels.push([url, JSON.parse(opts.body)]); return { ok: true, json: async () => ({ message: "ok" }) }; });
    await p.setConfirm.mock.calls[0][0].action();
    expect(appels).toEqual([["/api/drivers/bulk-delete", { ids: ["p1"] }]]);
    expect(p.loadAll).toHaveBeenCalled();
  });

  it("un poste sans le domaine Partenaires ne charge pas les propositions d'embauche (403 évité)", () => {
    const appels = [];
    rendre([fiche({ _id: "p1", status: "approved" })], { voitEmbauches: false });
    globalThis.fetch = vi.fn(async (url) => { appels.push(url); return { ok: true, json: async () => ({}) }; });
    expect(screen.queryByText(/Propositions d'embauche/)).toBeNull();
    expect(appels.filter((u) => String(u).includes("driver-employment"))).toEqual([]);
  });

  it("propose le transfert d'une fiche vers un autre compte", () => {
    rendre([fiche({ _id: "p1", status: "approved" })]);
    fireEvent.click(screen.getByLabelText("Transférer Isaac Bassono"));
    expect(screen.getByText(/Transférer « Isaac Bassono » \(chauffeur\)/)).toBeTruthy();
  });
});
