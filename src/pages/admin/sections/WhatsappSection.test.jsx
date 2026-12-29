import { describe, it, expect, vi } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderPage } from "../../../test/renderPage";
import WhatsappSection from "./WhatsappSection.jsx";

// Robot WhatsApp (25/12/2026) : motif lisible, fenêtre de 24 h de Meta.
const props = (waActive) => ({
  loadWaConversations: vi.fn(), openWaConversation: vi.fn(), sendWaReply: vi.fn(), setWaFilter: vi.fn(), setWaReply: vi.fn(),
  waActive, waConversations: [
    { _id: "c1", phone: "212600000000", status: "escalated", escalationReason: "bot_non_configure", lastMessageAt: new Date().toISOString(), categorie: "prospect", prospect: { entreprise: "Atlas Cars", secteur: "Location de voitures", ville: "Agadir" } },
    { _id: "c2", phone: "212611111111", status: "escalated", lastMessageAt: new Date().toISOString(), categorie: "autre" },
    { _id: "c3", phone: "212622222222", status: "bot", lastMessageAt: new Date().toISOString(), categorie: "utilisateur" },
  ],
  waFilter: "escalated", waLoading: false, waReply: "", waSetStatus: vi.fn(),
});
const conv = (heures) => ({ _id: "c1", phone: "212600000000", status: "escalated", messages: [{ role: "user", content: "Bonjour", timestamp: new Date(Date.now() - heures * 3600000).toISOString() }] });

describe("Robot WhatsApp — admin", () => {
  it("dans les 24 h : réponse possible, échéance affichée ; motif technique lisible", () => {
    renderPage(<WhatsappSection {...props(conv(2))} />);
    expect(screen.getByText(/clé Claude absente/)).toBeTruthy();
    expect(screen.getByText(/Réponse libre possible jusqu'au/)).toBeTruthy();
    expect(screen.getByPlaceholderText("Votre réponse…")).toBeTruthy();
  });

  it("29/12/2026 : seuls les prospects de la campagne par défaut ; clients et autres numéros à part", () => {
    renderPage(<WhatsappSection {...props(null)} />);
    expect(screen.getByRole("button", { name: "Prospects de la campagne (1)" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText(/Atlas Cars/)).toBeTruthy();
    expect(screen.queryByText("212611111111")).toBeNull();
    expect(screen.queryByText("212622222222")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Autres numéros (1)" }));
    expect(screen.getAllByText("212611111111").length).toBeGreaterThan(0);
    expect(screen.queryByText(/Atlas Cars/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Clients et partenaires (1)" }));
    expect(screen.getAllByText("212622222222").length).toBeGreaterThan(0);
  });

  it("au-delà de 24 h : plus de champ de réponse, consigne d'appeler", () => {
    renderPage(<WhatsappSection {...props(conv(30))} />);
    expect(screen.queryByPlaceholderText("Votre réponse…")).toBeNull();
    expect(screen.getByText(/WhatsApp n'autorise plus de message libre/)).toBeTruthy();
  });
});
