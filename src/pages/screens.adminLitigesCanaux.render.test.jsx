import { describe, it, expect, beforeEach, vi } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderPage, simulerApi, surveillerErreurs } from "../test/renderPage";
import LitigesSection from "./admin/sections/LitigesSection.jsx";
import NotificationsSection from "./admin/sections/NotificationsSection.jsx";

// 19/12 : l'onglet Litiges montrait le même litige deux fois (réclamations +
// ancien tableau des réservations « disputed »), et ses compteurs ignoraient
// l'import-export. Le centre de notifications affichait des états figés.

const BOOKING = { _id: "b1", reference: "RES-1", status: "waiting_client_validation", montantTotal: 800, devise: "MAD", clientValidation: { disputedAt: new Date().toISOString(), disputeReason: "Rayure" } };
const LITIGES = [
  { _id: "l1", reference: "VA-LIT-1", etat: "opened", motif: "endommage", ouvertLe: new Date().toISOString(), transaction: { type: "reservation", id: "b1" }, cible: { libelle: "Réservation", reference: "RES-1" } },
  { _id: "l2", reference: "VA-LIT-2", etat: "under_review", motif: "non_recu", ouvertLe: new Date().toISOString(), transaction: { type: "ie", id: "t1" }, cible: { libelle: "Import/Export", reference: "T1" } },
  { _id: "l3", reference: "VA-LIT-3", etat: "closed", motif: "autre", ouvertLe: "2026-11-01T10:00:00Z", clotureLe: new Date().toISOString(), transaction: { type: "logistique", id: "d1" } },
];

describe("Admin — Litiges : une seule liste", () => {
  beforeEach(() => { surveillerErreurs(); });

  it("chaque litige une fois, compteurs import-export compris, « Trancher » ouvre la décision", async () => {
    simulerApi({ routes: { "/api/litiges": { litiges: LITIGES } } });
    const setDisputeModal = vi.fn();
    renderPage(<LitigesSection bookings={[BOOKING]} headers={{}} loadAll={vi.fn()} setDisputeModal={setDisputeModal} setDisputeNote={vi.fn()} setDisputeResol={vi.fn()} />);
    await screen.findByText("VA-LIT-1");
    expect(screen.getAllByText(/VA-LIT-1/)).toHaveLength(1);
    expect(screen.queryByText("VA-LIT-3")).toBeNull(); // clos : seulement sous « Tous »
    expect(screen.getByText("Litiges ouverts").parentElement.textContent).toMatch(/2/);
    expect(screen.getByText("Résolus ce mois").parentElement.textContent).toMatch(/1/);
    expect(screen.getByText("Montant en jeu (réservations)").parentElement.textContent).toMatch(/800/);
    expect(screen.getAllByRole("button", { name: "Trancher" })).toHaveLength(1); // réservation seulement
    fireEvent.click(screen.getByRole("button", { name: "Trancher" }));
    expect(setDisputeModal).toHaveBeenCalledWith({ booking: BOOKING });
    fireEvent.click(screen.getByRole("button", { name: /Tous/ }));
    expect(screen.getByText("VA-LIT-3")).toBeTruthy();
  });
});

describe("Admin — Centre de notifications : état réel des canaux", () => {
  beforeEach(() => { surveillerErreurs(); });

  it("lit /api/health : e-mail Resend actif, WhatsApp actif, push désactivé", async () => {
    simulerApi({ routes: { "/api/health": { services: { email: "resend", whatsapp: "configured", push: "disabled" } } } });
    renderPage(<NotificationsSection broadcastForm={{ titre: "", message: "", targetRole: "all" }} broadcastSending={false} sendBroadcast={vi.fn()} setBroadcastForm={vi.fn()} headers={{}} />);
    await waitFor(() => expect(screen.getByText("Actif (Resend)")).toBeTruthy());
    expect(screen.getByText("WhatsApp").parentElement.textContent).toMatch(/Actif/);
    expect(screen.getByText("Notifications push").parentElement.textContent).toMatch(/Désactivé/);
    expect(screen.queryByText(/Nodemailer|Bientôt/)).toBeNull();
  });
});
