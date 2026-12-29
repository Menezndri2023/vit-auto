import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { JournalSecurite } from "./JournalSecurite.jsx";

// Journal de sécurité dans Santé système (2026-12-29) : les tentatives
// d'intrusion n'étaient visibles nulle part dans l'administration.
afterEach(() => { vi.unstubAllGlobals(); });

describe("JournalSecurite", () => {
  it("affiche les évènements par type et le compte administrateur visé", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({
      jours: 7, total: 3,
      parType: [{ type: "force_brute", libelle: "Force brute : compte verrouillé (tentatives depuis plusieurs adresses)", nombre: 2, dernier: "2026-12-29T10:00:00Z" },
        { type: "rejeu_jeton", libelle: "Jeton de session réutilisé (vol probable) : sessions fermées", nombre: 1, dernier: "2026-12-29T09:00:00Z" }],
      derniers: [{ type: "force_brute", libelle: "Force brute : compte verrouillé (tentatives depuis plusieurs adresses)", compte: "chef@vit-auto.com", role: "admin", ip: "198.51.100.4", le: "2026-12-29T10:00:00Z" }],
    }) }));
    render(<JournalSecurite headers={{}} />);
    expect(await screen.findByText(/3 évènements de sécurité/)).toBeTruthy();
    expect(screen.getAllByText(/Force brute : compte verrouillé/).length).toBeGreaterThan(0);
    expect(screen.getByText("chef@vit-auto.com (administrateur)")).toBeTruthy();
    expect(screen.getByText("198.51.100.4")).toBeTruthy();
  });

  it("dit clairement qu'il n'y a rien, ou que le journal est indisponible", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ jours: 7, total: 0, parType: [], derniers: [] }) }));
    const { unmount } = render(<JournalSecurite headers={{}} />);
    expect(await screen.findByText("Aucune tentative d'intrusion détectée.")).toBeTruthy();
    unmount();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({ message: "Accès refusé" }) }));
    render(<JournalSecurite headers={{}} />);
    expect(await screen.findByText(/Journal de sécurité indisponible : Accès refusé/)).toBeTruthy();
  });
});
