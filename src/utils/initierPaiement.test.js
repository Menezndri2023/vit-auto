import { describe, it, expect, vi, afterEach } from "vitest";
import { initierPaiement, messageConversion } from "./initierPaiement.js";

const reponse = (status, body) => ({ ok: status < 400, status, json: async () => body });
const devis = { code: "CONVERSION_A_ACCEPTER", message: "Ce moyen règle en XOF : 12000 XOF au lieu de 200 MAD.", devis: { reglement: { montant: 12000, devise: "XOF", taux: 600, source: "Taux VIT AUTO", fraisConversion: "Frais non communiqués." } } };

afterEach(() => vi.unstubAllGlobals());

describe("initierPaiement", () => {
  it("redirige directement quand aucune conversion n'est nécessaire", async () => {
    const fetchMock = vi.fn(async () => reponse(200, { checkoutUrl: "https://pay.test/1" }));
    vi.stubGlobal("fetch", fetchMock);
    const r = await initierPaiement({ headers: {}, body: { bookingId: "b1", method: "card" }, confirmer: () => { throw new Error("ne doit pas demander"); } });
    expect(r.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("demande l'accord sur le montant converti, puis renvoie exactement ce montant", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(reponse(409, devis))
      .mockResolvedValueOnce(reponse(200, { checkoutUrl: "https://pay.test/2" }));
    vi.stubGlobal("fetch", fetchMock);
    const confirmer = vi.fn(() => true);
    const r = await initierPaiement({ headers: {}, body: { bookingId: "b1", method: "wave" }, confirmer });
    expect(confirmer.mock.calls[0][0]).toMatch(/600 XOF pour 1 USD/);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({ accepteConversion: true, montantAccepte: 12000, deviseAcceptee: "XOF" });
    expect(r.ok).toBe(true);
  });

  it("n'envoie rien si le client refuse la conversion", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(reponse(409, devis));
    vi.stubGlobal("fetch", fetchMock);
    const r = await initierPaiement({ headers: {}, body: { bookingId: "b1", method: "wave" }, confirmer: () => false });
    expect(r).toMatchObject({ ok: false, annule: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("le message cite les frais non communiqués", () => {
    expect(messageConversion(devis)).toMatch(/Frais non communiqués/);
  });
});
