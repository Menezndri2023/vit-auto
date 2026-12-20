import { describe, it, expect } from "vitest";

// Tableau de bord commercial du CRM (lot 1, 20/12/2026) : entonnoir calculé
// sur l'étape la plus avancée atteinte, découpage par métier, ville, campagne.
const { tableauBord, rangAtteint } = await import("../services/crmTableauBord.js");
const { adminTableauBord } = await import("../controllers/partnerCrmController.js");
const { default: PartnerCrm } = await import("../models/PartnerCrm.js");
const { default: CommunicationLog } = await import("../models/CommunicationLog.js");
const { mockReqRes } = await import("./helpers/mockReqRes.js");

const L = "Location de voitures";
const P = "Pièces détachées";
const fiche = (n, extra = {}) => PartnerCrm.create({ entreprise: `E${n}`, pays: "MA", ville: "Marrakech", secteur: L, ...extra });

describe("Tableau de bord commercial du CRM", () => {
  it("rangAtteint : l'historique et l'e-mail de campagne comptent", () => {
    expect(rangAtteint({ statut: "LEAD" })).toBe(0);
    expect(rangAtteint({ statut: "LEAD", campagne: { envoi1At: new Date() } })).toBe(1);
    expect(rangAtteint({ statut: "ABANDONNE", statusHistory: [{ statut: "CONTACTE" }, { statut: "INTERESSE" }, { statut: "ABANDONNE" }] })).toBe(2);
  });

  it("entonnoir, taux, découpage par métier et ville, bilan de campagne, filtres", async () => {
    const maintenant = new Date("2026-12-20T12:00:00Z");
    await fiche(1, { contactEmail: "e1@x.ma" });                                         // prospect seul
    const f2 = await fiche(2, { contactEmail: "e2@x.ma", statut: "CONTACTE", campagne: { envoi1At: maintenant } });
    await fiche(3, { statut: "ABANDONNE", statusHistory: [{ statut: "INTERESSE" }, { statut: "ABANDONNE" }] });
    await fiche(4, { statut: "INSCRIT", ville: "casablanca ", nextFollowUpDate: new Date("2026-12-19T09:00:00Z"),
      echanges: [{ date: new Date("2026-12-18T09:00:00Z"), canal: "phone", resume: "appel" }, { date: new Date("2026-11-01T09:00:00Z"), canal: "phone", resume: "vieux" }] });
    const f5 = await fiche(5, { secteur: P, ville: "Casablanca", contactEmail: "e5@x.ma", statut: "ACTIF" });

    await CommunicationLog.create([
      { to: "e2@x.ma", channel: "email", template: "crm_recrutement_1", status: "delivered", openedAt: maintenant, context: { crmId: String(f2._id) } },
      { to: "e5@x.ma", channel: "email", template: "crm_recrutement_1", status: "bounced", context: { crmId: String(f5._id) } },
      { to: "e2@x.ma", channel: "email", template: "crm_recrutement_2", status: "sent", context: { crmId: String(f2._id) } },
    ]);

    const t = await tableauBord({ maintenant });
    expect(t.entonnoir.map((e) => [e.cle, e.nombre])).toEqual([
      ["prospects", 5], ["contactes", 4], ["interesses", 3], ["inscrits", 2], ["actifs", 1],
    ]);
    expect(t.entonnoir[1].taux).toBe(80);
    expect(t.tauxReponse).toBe(75);       // 3 réponses / 4 contactés
    expect(t.tauxConversion).toBe(50);    // 2 inscrits / 4 contactés
    expect(t.abandonnes).toBe(1);

    expect(t.parMetier[0]).toMatchObject({ cle: L, total: 4, avecEmail: 2, contactes: 3, interesses: 2, inscrits: 1, abandonnes: 1, tauxReponse: 66.7 });
    expect(t.parMetier[1]).toMatchObject({ cle: P, total: 1, inscrits: 1, tauxConversion: 100 });
    // « casablanca » et « Casablanca » regroupées.
    expect(t.parVille.map((v) => [v.cle.toLowerCase(), v.total])).toEqual([["marrakech", 3], ["casablanca", 2]]);
    expect(t.activite).toMatchObject({ aRelancerAujourdhui: 1, echanges7j: 1, echanges30j: 1 });
    expect(t.campagne).toMatchObject({ envoyes: 3, presentations: 2, relances: 1, remis: 1, ouverts: 1, rejetes: 1, tauxOuverture: 100 });

    const pieces = await tableauBord({ metier: P, maintenant });
    expect(pieces.entonnoir[0].nombre).toBe(1);
    expect(pieces.campagne).toMatchObject({ envoyes: 1, rejetes: 1 });
    const casa = await tableauBord({ ville: "CASABLANCA", maintenant });
    expect(casa.entonnoir[0].nombre).toBe(2); // casse ignorée
  });

  it("contrôleur : filtres bornés, réponse JSON", async () => {
    await fiche(1);
    const { req, res } = mockReqRes({ query: { metier: L, ville: ["x"] } });
    await adminTableauBord(req, res);
    expect(res.body.filtre).toEqual({ metier: L, ville: "" });
    expect(res.body.entonnoir[0].nombre).toBe(1);
  });
});
