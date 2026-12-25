import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage } from "../../../test/renderPage";
import WhatsappSection from "./WhatsappSection.jsx";

// Robot WhatsApp (25/12/2026) : motif lisible, fenêtre de 24 h de Meta.
const props = (waActive) => ({
  loadWaConversations: vi.fn(), openWaConversation: vi.fn(), sendWaReply: vi.fn(), setWaFilter: vi.fn(), setWaReply: vi.fn(),
  waActive, waConversations: [{ _id: "c1", phone: "212600000000", status: "escalated", escalationReason: "bot_non_configure", lastMessageAt: new Date().toISOString() }],
  waFilter: "escalated", waLoading: false, waReply: "", waSetStatus: vi.fn(),
});
const conv = (heures) => ({ _id: "c1", phone: "212600000000", status: "escalated", messages: [{ role: "user", content: "Bonjour", timestamp: new Date(Date.now() - heures * 3600000).toISOString() }] });

describe("Robot WhatsApp — admin", () => {
  it("dans les 24 h : réponse possible, échéance affichée ; motif technique lisible", () => {
    renderPage(<WhatsappSection {...props(conv(2))} />);
    expect(screen.getByText(/Robot pas encore configuré/)).toBeTruthy();
    expect(screen.getByText(/Réponse libre possible jusqu'au/)).toBeTruthy();
    expect(screen.getByPlaceholderText("Votre réponse…")).toBeTruthy();
  });

  it("au-delà de 24 h : plus de champ de réponse, consigne d'appeler", () => {
    renderPage(<WhatsappSection {...props(conv(30))} />);
    expect(screen.queryByPlaceholderText("Votre réponse…")).toBeNull();
    expect(screen.getByText(/WhatsApp n'autorise plus de message libre/)).toBeTruthy();
  });
});
