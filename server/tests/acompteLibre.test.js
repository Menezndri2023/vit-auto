import { describe, it, expect } from "vitest";
import PricingConfig from "../models/PricingConfig.js";
import { retirerLimitesAcompte } from "../utils/acompteLibre.js";

// Exploitant, 2026-12-05 : « pas de seuil d'acompte pour tous les services, à
// la décision des partenaires ». Les limites par service sont retirées de la
// configuration ; l'interrupteur général est conservé.
describe("retrait des limites d'acompte", () => {
  it("retire parService, garde acomptesAutorises, renvoie les anciennes valeurs ; second passage sans effet", async () => {
    await PricingConfig.collection.insertOne({
      key: "global",
      modalitesPaiement: { acomptesAutorises: true, parService: { location: { acompteMinPct: 10, acompteMaxPct: 50, acompteMinUSD: 5 } } },
    });
    const r = await retirerLimitesAcompte(PricingConfig);
    expect(r.configs).toBe(1);
    expect(r.anciennes).toEqual([{ location: { acompteMinPct: 10, acompteMaxPct: 50, acompteMinUSD: 5 } }]);
    const c = await PricingConfig.collection.findOne({ key: "global" });
    expect(c.modalitesPaiement).toEqual({ acomptesAutorises: true });
    expect(await retirerLimitesAcompte(PricingConfig)).toEqual({ configs: 0, anciennes: [] });
  });
});
