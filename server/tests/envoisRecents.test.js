import { describe, it, expect } from "vitest";

// Envois e-mail récents (20/12/2026) : filtres campagne, métier et échecs,
// résumé chiffré, métier retrouvé par la fiche CRM pour les anciens envois.
const { getRecentSends } = await import("../services/communication/analytics/CommunicationAnalytics.js");
const { default: CommunicationLog } = await import("../models/CommunicationLog.js");
const { default: PartnerCrm } = await import("../models/PartnerCrm.js");

describe("Envois e-mail récents", () => {
  it("filtre par campagne, par métier (même sans métier tracé) et par échecs", async () => {
    const piece = await PartnerCrm.create({ entreprise: "Pièces Atlas", secteur: "Pièces détachées", pays: "MA" });
    const loueur = await PartnerCrm.create({ entreprise: "Agence Sud", secteur: "Location de voitures", pays: "MA" });
    await CommunicationLog.create([
      { to: "a@x.ma", channel: "email", template: "crm_recrutement_1", status: "delivered", context: { crmId: String(loueur._id), campagne: "recrutement" } },
      { to: "b@x.ma", channel: "email", template: "crm_recrutement_1", status: "bounced", context: { crmId: String(piece._id), campagne: "recrutement", metier: "Pièces détachées" } },
      { to: "c@x.ma", channel: "email", template: "crm_recrutement_2", status: "sent", openedAt: new Date(), context: { crmId: String(piece._id) } },
      { to: "d@x.ma", channel: "email", template: "invoice", status: "failed" },
      { to: "e@x.ma", channel: "whatsapp", template: "crm_recrutement_1", status: "sent" },
    ]);

    const tout = await getRecentSends({});
    expect(tout.envois).toHaveLength(4);
    expect(tout.resume).toEqual({ total: 4, remis: 1, ouverts: 1, rejetes: 2 });

    const camp = await getRecentSends({ campagne: "recrutement" });
    expect(camp.envois.map((e) => e.to).sort()).toEqual(["a@x.ma", "b@x.ma", "c@x.ma"]);
    // Métier complété pour l'envoi qui ne le portait pas ; l'identifiant CRM n'est pas renvoyé.
    const a = camp.envois.find((e) => e.to === "a@x.ma");
    expect(a.context).toEqual({ campagne: "recrutement", metier: "Location de voitures" });

    const pieces = await getRecentSends({ campagne: "recrutement", metier: "Pièces détachées" });
    expect(pieces.envois.map((e) => e.to).sort()).toEqual(["b@x.ma", "c@x.ma"]);
    expect(pieces.resume).toEqual({ total: 2, remis: 0, ouverts: 1, rejetes: 1 });

    const echecs = await getRecentSends({ statut: "echecs" });
    expect(echecs.envois.map((e) => e.to).sort()).toEqual(["b@x.ma", "d@x.ma"]);
    // Ancien paramètre conservé.
    expect((await getRecentSends({ type: "campagne" })).envois).toHaveLength(3);
  });
});
