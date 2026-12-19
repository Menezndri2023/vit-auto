import { describe, it, expect, beforeEach, vi } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderPage, simulerApi, surveillerErreurs } from "../test/renderPage";
import ImportProspects from "./admin/sections/ImportProspects.jsx";
import { ContactsProspect } from "./admin/sections/CrmSuivi.jsx";

// Import de prospects (campagne de recrutement, 19/12/2026) : vérifier d'abord
// (simulation, rien n'est écrit), puis importer.

const RAPPORT = { simulation: true, total: 3, aCreer: 2, crees: 0, doublons: [{ ligne: 4, entreprise: "Atlas bis", raison: "même téléphone" }], dejaPartenaires: [], invalides: [], parCanal: { email: 1, whatsapp: 1, phone: 0, aucun: 0 } };

describe("CRM — import de prospects", () => {
  beforeEach(() => { surveillerErreurs(); });

  it("lit le CSV, vérifie (simulation) puis importe ; les lignes écartées sont listées", async () => {
    const { fetchSimule } = simulerApi({ routes: { "/api/partner-crm/admin/import": RAPPORT } });
    const onImporte = vi.fn();
    renderPage(<ImportProspects headers={{}} showToast={vi.fn()} onImporte={onImporte} onFermer={vi.fn()} />);
    const csv = "﻿entreprise;ville;telephone\nAtlas;Marrakech;0690000001\nTanger Rent;Tanger;0661000002\nAtlas bis;Marrakech;0690000001\n";
    fireEvent.change(screen.getByLabelText("Fichier de prospects"), { target: { files: [new File([csv], "test.csv", { type: "text/csv" })] } });
    await screen.findByText(/3 ligne\(s\) lue\(s\)/);

    fireEvent.click(screen.getByRole("button", { name: "Vérifier le fichier" }));
    await screen.findByText("2 prospect(s) à créer");
    const corps1 = JSON.parse(fetchSimule.mock.calls.find(([u]) => String(u).includes("/import"))[1].body);
    expect(corps1).toMatchObject({ simulation: true, pays: "MA" });
    expect(corps1.lignes[1]).toEqual({ entreprise: "Tanger Rent", ville: "Tanger", telephone: "0661000002" });
    expect(screen.getByText(/1 par e-mail, 1 par WhatsApp/)).toBeTruthy();
    expect(screen.getByText("Ligne 4 — Atlas bis : même téléphone")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Importer 2 prospect(s)" }));
    await waitFor(() => expect(onImporte).toHaveBeenCalled());
    const appels = fetchSimule.mock.calls.filter(([u]) => String(u).includes("/import"));
    expect(JSON.parse(appels[1][1].body).simulation).toBe(false);
  });

  it("refuse un fichier sans colonne « entreprise »", async () => {
    simulerApi();
    renderPage(<ImportProspects headers={{}} onFermer={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Fichier de prospects"), { target: { files: [new File(["nom;ville\nA;B"], "x.csv")] } });
    await screen.findByText(/Colonne « entreprise » introuvable/);
    expect(screen.getByRole("button", { name: "Vérifier le fichier" }).disabled).toBe(true);
  });

  it("fiche prospect : canal conseillé et liens WhatsApp / appel / fiche Google", () => {
    renderPage(<ContactsProspect crm={{ canalConseille: "whatsapp", contactTel: "+212 661 000 002", noteGoogle: 4.6, avisGoogle: 93, liens: { ficheGoogle: "https://maps.google.com/?cid=2" } }} />);
    expect(screen.getByText("WhatsApp", { selector: "strong" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "WhatsApp" }).getAttribute("href")).toBe("https://wa.me/212661000002");
    expect(screen.getByRole("link", { name: "Appeler" }).getAttribute("href")).toBe("tel:+212661000002");
    expect(screen.getByText(/note Google 4,6 \(93 avis\)/)).toBeTruthy();
  });
});
