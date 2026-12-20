import { describe, it, expect, beforeEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderPage, simulerApi, surveillerErreurs } from "../test/renderPage";
import EmailsSection from "./admin/sections/EmailsSection.jsx";
import { raisonLisible } from "../utils/raisonEmail";

// Emails & Livraison (20/12/2026) : tous les envois récents, et plus seulement
// les échecs ; statuts et raisons en français ; filtre « Campagne ».

const REBOND = "Resend email.bounced : The recipient's email provider sent a hard bounce message, but didn't specify the reason for the hard bounce. We recommend removing the recipient's email address from your mailing list.";
const ENVOIS = [
  { _id: "1", to: "contact@atlas.ma", template: "crm_recrutement_1", subject: "Atlas : vos voitures…", status: "delivered", openedAt: "2026-12-20T11:00:00Z", createdAt: "2026-12-20T10:43:00Z" },
  { _id: "2", to: "rif@cars.ma", template: "crm_recrutement_1", status: "delivered", deliveredAt: "2026-12-20T10:44:00Z", createdAt: "2026-12-20T10:43:00Z" },
  { _id: "3", to: "contact@redavip.ma", template: "crm_recrutement_1", status: "bounced", errorMessage: REBOND, createdAt: "2026-12-20T10:43:00Z" },
];

describe("Admin — E-mails et délivrabilité", () => {
  beforeEach(() => { surveillerErreurs(); });

  it("liste les envois remis, ouverts et rejetés, avec une raison en français", async () => {
    const { fetchSimule } = simulerApi({ routes: { "/api/comm/recent": { envois: ENVOIS } } });
    renderPage(<EmailsSection headers={{}} emailStats={{}} loadEmailDelivery={() => {}} />);
    await screen.findByText("contact@atlas.ma");
    expect(screen.getByText("Ouvert")).toBeTruthy();
    expect(screen.getByText("Remis")).toBeTruthy();
    expect(screen.getByText("Rejeté")).toBeTruthy();
    expect(screen.getAllByText("Campagne recrutement — présentation")).toHaveLength(3);
    expect(screen.getByText(/Adresse inexistante ou refusée/)).toBeTruthy();
    expect(screen.getByText("Message d'origine")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Filtrer les envois"), { target: { value: "campagne" } });
    await waitFor(() => expect(fetchSimule.mock.calls.some(([u]) => String(u).includes("/api/comm/recent?limit=150&type=campagne"))).toBe(true));
  });

  it("raisonLisible : rebond définitif, spam, message inconnu raccourci", () => {
    expect(raisonLisible(REBOND)).toMatch(/rejet définitif/);
    expect(raisonLisible("The email was marked as spam (complaint)")).toMatch(/indésirable/);
    expect(raisonLisible("")).toBe("—");
    expect(raisonLisible("x".repeat(300))).toHaveLength(141);
  });
});
