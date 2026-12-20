import { describe, it, expect, beforeEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderPage, simulerApi, surveillerErreurs } from "../test/renderPage";
import EmailsSection from "./admin/sections/EmailsSection.jsx";
import { raisonLisible } from "../utils/raisonEmail";

// Emails & Livraison (20/12/2026) : tous les envois récents, et plus seulement
// les échecs ; statuts et raisons en français ; filtres campagne, métier et statut.

const REBOND = "Resend email.bounced : The recipient's email provider sent a hard bounce message, but didn't specify the reason for the hard bounce. We recommend removing the recipient's email address from your mailing list.";
const ENVOIS = [
  { _id: "1", to: "contact@atlas.ma", template: "crm_recrutement_1", subject: "Atlas : vos voitures…", status: "delivered", openedAt: "2026-12-20T11:00:00Z", context: { metier: "Location de voitures" }, createdAt: "2026-12-20T10:43:00Z" },
  { _id: "2", to: "rif@cars.ma", template: "crm_recrutement_1", status: "delivered", deliveredAt: "2026-12-20T10:44:00Z", createdAt: "2026-12-20T10:43:00Z" },
  { _id: "3", to: "contact@redavip.ma", template: "crm_recrutement_1", status: "bounced", errorMessage: REBOND, createdAt: "2026-12-20T10:43:00Z" },
];

describe("Admin — E-mails et délivrabilité", () => {
  beforeEach(() => { surveillerErreurs(); });

  it("liste les envois remis, ouverts et rejetés, avec une raison en français", async () => {
    const { fetchSimule } = simulerApi({ routes: { "/api/comm/recent": { envois: ENVOIS, resume: { total: 3, remis: 2, ouverts: 1, rejetes: 1 }, campagnes: { recrutement: "Recrutement partenaires" }, metiers: ["Location de voitures", "Pièces détachées"] } } });
    renderPage(<EmailsSection headers={{}} emailStats={{}} loadEmailDelivery={() => {}} />);
    await screen.findByText("contact@atlas.ma");
    expect(screen.getByText("Ouvert")).toBeTruthy();
    expect(screen.getByText("Remis")).toBeTruthy();
    expect(screen.getByText("Rejeté")).toBeTruthy();
    expect(screen.getAllByText("Campagne recrutement — présentation")).toHaveLength(3);
    expect(screen.getByText(/Adresse inexistante ou refusée/)).toBeTruthy();
    expect(screen.getByText("Message d'origine")).toBeTruthy();

    expect(screen.getByText("Location de voitures", { selector: "td" })).toBeTruthy();
    expect(screen.getByRole("note").textContent).toBe("Pour ce filtre : 3 envoyés · 2 remis · 1 ouvert · 1 rejeté");

    // Filtres combinés : campagne + métier + échecs.
    fireEvent.change(screen.getByLabelText("Campagne"), { target: { value: "recrutement" } });
    fireEvent.change(screen.getByLabelText("Métier"), { target: { value: "Pièces détachées" } });
    fireEvent.change(screen.getByLabelText("Statut"), { target: { value: "echecs" } });
    await waitFor(() => expect(fetchSimule.mock.calls.some(([u]) => String(u).includes("/api/comm/recent?limit=150&campagne=recrutement&metier=Pi%C3%A8ces+d%C3%A9tach%C3%A9es&statut=echecs"))).toBe(true));
  });

  it("raisonLisible : rebond définitif, spam, message inconnu raccourci", () => {
    expect(raisonLisible(REBOND)).toMatch(/rejet définitif/);
    expect(raisonLisible("The email was marked as spam (complaint)")).toMatch(/indésirable/);
    expect(raisonLisible("")).toBe("—");
    expect(raisonLisible("x".repeat(300))).toHaveLength(141);
  });
});
