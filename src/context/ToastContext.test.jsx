import { describe, it, expect, vi, afterEach } from "vitest";
import { useEffect } from "react";
import { render, screen, act } from "@testing-library/react";
import { ToastProvider, useToast } from "./ToastContext";

// Lot 4 (25/12/2026) : un même message n'est jamais empilé deux fois (double
// appui, même succès signalé par deux chemins), et deux toasts créés dans la
// même milliseconde restent deux toasts distincts.
let api;
function Sonde() {
  const ctx = useToast();
  useEffect(() => { api = ctx; });
  return <ul>{ctx.toasts.map((t) => <li key={t.id}>{t.type}:{t.message}</li>)}</ul>;
}
const monter = () => render(<ToastProvider><Sonde /></ToastProvider>);

afterEach(() => vi.useRealTimers());

describe("Toasts", () => {
  it("un message identique déjà affiché n'est pas empilé ; son délai repart", () => {
    vi.useFakeTimers();
    monter();
    act(() => { api.success("Enregistré"); api.success("Enregistré"); });
    expect(screen.getAllByText("success:Enregistré")).toHaveLength(1);
    act(() => { vi.advanceTimersByTime(2500); api.success("Enregistré"); });
    act(() => { vi.advanceTimersByTime(2500); });
    expect(screen.getAllByText("success:Enregistré")).toHaveLength(1); // délai reparti
    act(() => { vi.advanceTimersByTime(600); });
    expect(screen.queryByText("success:Enregistré")).toBeNull();
  });

  it("deux messages différents dans la même milliseconde restent deux toasts", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-25T10:00:00Z"));
    monter();
    act(() => { api.success("A"); api.error("B"); });
    expect(screen.getByText("success:A")).toBeTruthy();
    expect(screen.getByText("error:B")).toBeTruthy();
    act(() => { vi.advanceTimersByTime(3100); });
    expect(screen.queryByText("success:A")).toBeNull();
    expect(screen.getByText("error:B")).toBeTruthy(); // l'erreur dure 5 s
  });

  it("le même texte en succès puis en erreur n'est pas confondu", () => {
    monter();
    act(() => { api.success("Envoi"); api.error("Envoi"); });
    expect(screen.getByText("success:Envoi")).toBeTruthy();
    expect(screen.getByText("error:Envoi")).toBeTruthy();
  });
});
