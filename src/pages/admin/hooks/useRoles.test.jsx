import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import useRoles from "./useRoles";

// Double authentification obligatoire pour les administrateurs (décision de
// l'exploitant du 30/12/2026) : un compte sans 2FA reçoit ADMIN_2FA_REQUIS sur
// toute l'administration ; le bandeau doit alors dire « Administration fermée ».
afterEach(() => { vi.restoreAllMocks(); });

const reponse = (status, corps) => ({ ok: status < 400, status, json: async () => corps });

describe("useRoles — obligation de double authentification", () => {
  it("un refus ADMIN_2FA_REQUIS marque l'obligation comme active", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      reponse(403, { code: "ADMIN_2FA_REQUIS", depuis: "2026-12-30T00:00:00.000Z" }),
    );
    const { result } = renderHook(() => useRoles({ headers: {}, showToast: () => {}, token: "t" }));
    await act(async () => { await result.current.loadAdminAccounts(); });
    expect(result.current.obligation2FA).toEqual({ des: "2026-12-30T00:00:00.000Z", active: true });
  });

  it("l'échéance est lue sur la route ouverte à tous les postes, pas sur la liste des comptes", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      reponse(200, { des: "2026-12-30T00:00:00.000Z", active: true, manquante: true }),
    );
    const { result } = renderHook(() => useRoles({ headers: {}, showToast: () => {}, token: "t" }));
    await act(async () => { await result.current.loadObligation2FA(); });
    expect(f).toHaveBeenCalledWith("/api/auth/2fa/obligation", expect.anything());
    expect(result.current.obligation2FA).toEqual({ des: "2026-12-30T00:00:00.000Z", active: true });
  });

  it("un autre refus ne prétend pas que l'administration est fermée", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(reponse(403, { message: "Accès réservé." }));
    const { result } = renderHook(() => useRoles({ headers: {}, showToast: () => {}, token: "t" }));
    await act(async () => { await result.current.loadAdminAccounts(); });
    expect(result.current.obligation2FA).toBeNull();
  });
});
