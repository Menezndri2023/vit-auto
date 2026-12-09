import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";

// ═══════════════════════════════════════════════════════════════════════════
// LA VITRINE MÉMORISÉE (2026-12-09)
// ═══════════════════════════════════════════════════════════════════════════
// « Les images sont lentes à l'affichage » : sur mobile, la photo vedette
// attendait la détection du pays puis le moteur de vitrine (1re vraie photo à
// 6,4 s). La dernière vitrine reçue s'affiche désormais tout de suite au
// retour — mais seulement pour le MÊME pays : jamais une vitrine étrangère.

let pays = { catalogCountry: null, paysPret: false };
vi.mock("../context/CurrencyContext", () => ({ useCurrency: () => pays }));

const { useSpotlight } = await import("./useSpotlight");

const reponse = (items) => Promise.resolve({ ok: true, json: () => Promise.resolve({ items, repliMondial: false }) });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  pays = { catalogCountry: null, paysPret: false };
});
afterEach(() => vi.restoreAllMocks());

describe("useSpotlight — vitrine mémorisée", () => {
  it("première visite : rien avant que le pays soit connu, puis la réponse est mémorisée", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(() => reponse([{ id: "a" }]));
    const { result, rerender } = renderHook(() => useSpotlight("hero"));
    expect(result.current.items).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();

    pays = { catalogCountry: "MA", paysPret: true };
    rerender();
    await waitFor(() => expect(result.current.items).toEqual([{ id: "a" }]));
    expect(fetchMock.mock.calls[0][0]).toBe("/api/spotlight/hero?country=MA");
    expect(localStorage.getItem("vit-vitrine-pays")).toBe("MA");
  });

  it("visite suivante, même pays : la vitrine s'affiche AVANT toute requête", async () => {
    localStorage.setItem("vit-vitrine-pays", "MA");
    localStorage.setItem("vit-vitrine-v1:hero::MA", JSON.stringify({ at: Date.now(), items: [{ id: "memo" }] }));
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(() => reponse([{ id: "frais" }]));

    const { result, rerender } = renderHook(() => useSpotlight("hero"));
    expect(result.current.items).toEqual([{ id: "memo" }]);
    expect(fetchMock).not.toHaveBeenCalled();

    pays = { catalogCountry: "MA", paysPret: true };
    rerender();
    await waitFor(() => expect(result.current.items).toEqual([{ id: "frais" }]));
  });

  it("pays différent de la vitrine mémorisée : elle disparaît aussitôt, jamais montrée à tort", async () => {
    localStorage.setItem("vit-vitrine-pays", "MA");
    localStorage.setItem("vit-vitrine-v1:hero::MA", JSON.stringify({ at: Date.now(), items: [{ id: "maroc" }] }));
    let resoudre;
    vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise((r) => { resoudre = r; }));

    const { result, rerender } = renderHook(() => useSpotlight("hero"));
    pays = { catalogCountry: "FR", paysPret: true };
    rerender();
    expect(result.current.items).toEqual([]);

    await act(async () => { resoudre({ ok: true, json: () => Promise.resolve({ items: [{ id: "france" }] }) }); });
    expect(result.current.items).toEqual([{ id: "france" }]);
  });

  it("vitrine trop ancienne (plus de 24 h) : ignorée", () => {
    localStorage.setItem("vit-vitrine-pays", "MA");
    localStorage.setItem("vit-vitrine-v1:hero::MA", JSON.stringify({ at: Date.now() - 25 * 3600 * 1000, items: [{ id: "vieux" }] }));
    const { result } = renderHook(() => useSpotlight("hero"));
    expect(result.current.items).toEqual([]);
  });
});
