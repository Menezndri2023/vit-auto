import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import * as front from "../constants/parcoursChauffeur.js";

// Parcours chauffeur (2026-12-10) : une seule définition, copiée côté serveur
// et côté site — elles ne doivent jamais diverger (au test réel, trois
// vocabulaires différents décrivaient la même mission).
describe("parcours chauffeur — copies serveur et site identiques", () => {
  it("même contenu, au commentaire d'en-tête près", () => {
    const lire = (p) => readFileSync(join(globalThis.process.cwd(), p), "utf8").replace(/^\/\/ Copie conforme : .*$/m, "");
    expect(lire("src/constants/parcoursChauffeur.js")).toBe(lire("server/constants/parcoursChauffeur.js"));
  });

  it("chaque étape a un libellé client et chauffeur ; le statut « en route » est le départ du chauffeur", () => {
    for (const e of front.ETAPES_CHAUFFEUR) expect(e.client && e.chauffeur && e.descClient).toBeTruthy();
    expect(front.ETAPES_CHAUFFEUR[front.RANG_STATUT_CHAUFFEUR.preparing].cle).toBe("en_route");
    expect(front.ETAPES_CHAUFFEUR[front.RANG_STATUT_CHAUFFEUR.in_progress].cle).toBe("a_bord");
  });

  it("garde horaire : départ 3 h avant, démarrage 1 h avant", () => {
    const debut = new Date("2026-12-11T18:00:00Z");
    expect(front.tropTot("preparing", debut, new Date("2026-12-11T14:59:00Z").getTime())?.toISOString()).toBe("2026-12-11T15:00:00.000Z");
    expect(front.tropTot("preparing", debut, new Date("2026-12-11T15:00:00Z").getTime())).toBeNull();
    expect(front.tropTot("in_progress", debut, new Date("2026-12-11T16:30:00Z").getTime())?.toISOString()).toBe("2026-12-11T17:00:00.000Z");
    expect(front.tropTot("client_arrived", debut, 0)).toBeNull();
  });
});

describe("géolocalisation — second essai en précision normale", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it("délai dépassé en haute précision : nouvel essai, la position arrive ; un refus ne relance pas", async () => {
    const { getCurrentPosition, messageErreurPosition } = await import("../utils/geo.js");
    const appels = [];
    const geo = { getCurrentPosition: vi.fn((ok, ko, opts) => { appels.push(opts); if (opts.enableHighAccuracy) ko({ code: 3 }); else ok({ coords: { latitude: 33.5, longitude: -7.6 } }); }) };
    vi.stubGlobal("navigator", { ...navigator, geolocation: geo });
    const pos = await new Promise((res, rej) => getCurrentPosition(res, rej, { enableHighAccuracy: true, timeout: 15000 }));
    expect(pos.coords.latitude).toBe(33.5);
    expect(appels.map((o) => o.enableHighAccuracy)).toEqual([true, false]);

    geo.getCurrentPosition = vi.fn((ok, ko) => ko({ code: 1 }));
    const err = await new Promise((res) => getCurrentPosition(() => {}, res, { enableHighAccuracy: true }));
    expect(err.code).toBe(1);
    expect(geo.getCurrentPosition).toHaveBeenCalledTimes(1);
    expect(messageErreurPosition(err)).toMatch(/Localisation refusée/);
  });
});
