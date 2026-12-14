import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { screen, fireEvent, act } from "@testing-library/react";
import { renderPage, connecter, utilisateurTest, surveillerErreurs, MOTIFS_DE_PLANTAGE } from "../test/renderPage";
import { useNotifications, estAlerte } from "./NotificationContext";

// Audit du 14/12/2026 — sons des notifications :
//  1. couper le son devait aussi couper les sons de la vérification
//     périodique (l'intervalle gardait la fonction du premier rendu) ;
//  2. un seul contexte audio pour la session (il en naissait un par son) ;
//  3. l'alerte admin (litige, paiement à vérifier…) a sa propre sonorité.
const FREQ_SIGNATURE = 587.33; // 1ʳᵉ note de l'arpège de la notification
const FREQ_ALERTE = 1318.51;   // 1ʳᵉ note de l'alerte admin

let contextes, frequences;
class FauxAudioContext {
  constructor() { contextes += 1; this.state = "running"; this.currentTime = 0; this.destination = {}; }
  resume() { return Promise.resolve(); }
  createOscillator() {
    return { type: "", frequency: { setValueAtTime: (f) => frequences.push(f) }, connect() {}, start() {}, stop() {} };
  }
  createGain() {
    return { gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} };
  }
}

// waitFor de testing-library interroge par setInterval — simulé ici : on
// attend donc avec de vrais délais.
async function attendre(condition, delai = 8000) {
  const fin = Date.now() + delai;
  for (;;) {
    try { condition(); return; } catch (e) { if (Date.now() > fin) throw e; }
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
  }
}

function Sonde() {
  const { toggleSound, soundEnabled, unreadCount } = useNotifications();
  return <button onClick={toggleSound}>{soundEnabled ? "couper" : "activer"} ({unreadCount})</button>;
}

describe("Sons des notifications", () => {
  let erreurs;
  beforeEach(() => {
    contextes = 0; frequences = [];
    window.AudioContext = FauxAudioContext;
    localStorage.removeItem("vit-notif-sound");
    erreurs = surveillerErreurs();
  });
  afterEach(() => { vi.useRealTimers(); delete window.AudioContext; });

  it("signature, puis alerte admin distincte ; son coupé = plus aucun son, même par la vérification périodique ; un seul contexte audio", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    let liste = [];
    const { fetchSimule } = connecter(utilisateurTest("admin"));
    const fetchDeBase = fetchSimule.getMockImplementation();
    fetchSimule.mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input?.url || "";
      if (url.includes("/api/notifications")) {
        const nonLues = liste.filter((n) => !n.lu).length;
        return { ok: true, status: 200, json: async () => ({ notifications: liste, nonLues }) };
      }
      return fetchDeBase(input);
    });

    renderPage(<Sonde />);
    await attendre(() => screen.getByText(/couper \(0\)/));
    // Attendre la PREMIÈRE lecture (session résolue) : elle ne sonne jamais.
    await attendre(() => expect(fetchSimule.mock.calls.some(([u]) => String(u?.url || u).includes("/api/notifications"))).toBe(true));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    const tick = async (attendu) => {
      await act(async () => { vi.advanceTimersByTime(20_000); });
      await attendre(() => screen.getByText(new RegExp(`\\(${attendu}\\)`)));
    };

    liste = [{ _id: "n1", type: "new_booking", titre: "Réservation", lu: false }];
    await tick(1);
    await attendre(() => expect(frequences).toContain(FREQ_SIGNATURE));
    expect(frequences).not.toContain(FREQ_ALERTE);

    frequences = [];
    liste = [{ _id: "n2", type: "ie_dispute", titre: "Litige", lu: false }, ...liste];
    await tick(2);
    await attendre(() => expect(frequences).toContain(FREQ_ALERTE));
    expect(frequences).not.toContain(FREQ_SIGNATURE);

    fireEvent.click(screen.getByRole("button", { name: /couper/ }));
    await attendre(() => screen.getByText(/activer/));
    frequences = [];
    liste = [{ _id: "n3", type: "new_booking", titre: "Réservation", lu: false }, ...liste];
    await tick(3);
    expect(frequences).toEqual([]);

    expect(contextes).toBe(1);
    expect(erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e))).toEqual([]);
  });

  it("classement : seules les alertes nécessaires sonnent comme une alerte", () => {
    for (const type of ["ie_dispute", "booking_dispute", "ie_payment", "ie_delivery", "report", "warning", "system", "email_bounce", "dossier_admin"]) {
      expect(estAlerte({ type })).toBe(true);
    }
    for (const type of ["new_booking", "new_vehicle", "kyc_submitted", "new_message", "listing_approved"]) {
      expect(estAlerte({ type })).toBe(false);
    }
    expect(estAlerte(null)).toBe(false);
  });
});
