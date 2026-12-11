import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { simulerApi } from "../../../test/renderPage";
import MonPosteSection from "./MonPosteSection";

const il = (h) => new Date(Date.now() - h * 3600e3).toISOString();

describe("Mon poste (écran)", () => {
  it("affiche le poste, la file avec ancienneté et retard, et ouvre l'onglet à traiter", async () => {
    simulerApi({ routes: { "/api/admin/mon-poste": {
      poste: { cle: "support", label: "Support client", desc: "Conversations, tickets." },
      files: [
        { cle: "assistance", libelle: "Demandes d'assistance ouvertes", tab: "assistance", n: 3, enRetard: 1, delaiH: 24, urgent: true, plusAncien: il(30) },
        { cle: "signalements", libelle: "Signalements à traiter", tab: "reports", n: 0, enRetard: 0, delaiH: 48, plusAncien: null },
      ],
      miens: [],
    } } });
    const setActiveTab = vi.fn();
    render(<MonPosteSection headers={{}} setActiveTab={setActiveTab} user={{ firstName: "Nadia" }} />);
    expect(await screen.findByText(/Bonjour, Nadia — Support client/)).toBeTruthy();
    expect(screen.getByText("3 dossiers à traiter")).toBeTruthy();
    expect(screen.getByText(/Plus ancien : 30 h · délai cible 24 h/)).toBeTruthy();
    expect(screen.queryByText("Signalements à traiter")).toBeNull();
    expect(screen.queryByText("Charge par poste")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Traiter →" }));
    expect(setActiveTab).toHaveBeenCalledWith("assistance");
  });

  it("Direction : tableau de charge, poste sans titulaire signalé, dossiers en main par administrateur", async () => {
    simulerApi({ routes: { "/api/admin/mon-poste": {
      poste: { cle: "direction", label: "Direction" }, files: [], miens: [],
      charge: [{ cle: "finance", label: "Finance", n: 2, enRetard: 0, titulaires: [] }],
      repartition: [{ admin: { _id: "a1", nom: "Omar Ops" }, n: 2, enRetard: 1 }],
    } } });
    render(<MonPosteSection headers={{}} setActiveTab={() => {}} user={{}} />);
    expect(await screen.findByText("Charge par poste")).toBeTruthy();
    expect(screen.getByText("Aucun — couvert par la Direction")).toBeTruthy();
    expect(screen.getByText(/Omar Ops : 2 dossiers/)).toBeTruthy();
  });

  it("dossiers d'une file dépliés : « Je prends en charge » appelle le serveur ; « Mes dossiers » listés avec « Libérer »", async () => {
    const { fetchSimule } = simulerApi({ routes: {
      "/api/admin/mon-poste/file/chauffeurs": { file: { cle: "chauffeurs" }, dossiers: [
        { _id: "d1", libelle: "Karim Alaoui", depuis: il(5), enRetard: false, priseEnCharge: null },
        { _id: "d2", libelle: "Youssef B", depuis: il(40), enRetard: true, priseEnCharge: { _id: "p2", admin: { _id: "x", nom: "Omar Ops" }, moi: false } },
      ] },
      "/api/admin/mon-poste/prendre": { priseEnCharge: {} },
      "/api/admin/mon-poste": {
        poste: { cle: "operations_conformite", label: "Opérations & conformité" },
        files: [{ cle: "chauffeurs", libelle: "Profils chauffeur à valider", tab: "chauffeurs", n: 2, enRetard: 1, delaiH: 24, plusAncien: il(40) }],
        miens: [{ _id: "p9", file: "kyc", fileLibelle: "Identités (KYC) à examiner", tab: "kyc", libelle: "Sara M", depuis: il(3), confiePar: "Dir Gen" }],
      },
    } });
    const toast = vi.fn();
    render(<MonPosteSection headers={{}} setActiveTab={() => {}} user={{}} showToast={toast} />);
    expect(await screen.findByText("Mes dossiers")).toBeTruthy();
    expect(screen.getByText(/confié par Dir Gen/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Dossiers/ }));
    expect(await screen.findByText("Karim Alaoui")).toBeTruthy();
    expect(screen.getByText(/pris par Omar Ops/)).toBeTruthy();
    // Un admin non-Direction ne peut ni reprendre le dossier d'un collègue, ni confier.
    expect(screen.getAllByRole("button", { name: "Je prends en charge" })).toHaveLength(1);
    expect(screen.queryByText("Reprendre")).toBeNull();
    expect(screen.queryByText("Confier à…")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Je prends en charge" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Dossier pris en charge.", "success"));
    const appel = fetchSimule.mock.calls.find(([u]) => String(u).includes("/prendre"));
    expect(JSON.parse(appel[1].body)).toEqual({ file: "chauffeurs", ref: "d1" });
  });
});
