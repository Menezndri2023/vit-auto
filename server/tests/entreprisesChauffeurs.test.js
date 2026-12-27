import { describe, it, expect } from "vitest";
import { createDriver, updateDriver, getDriverPublic } from "../controllers/driverController.js";
import { createEmploymentRequest } from "../controllers/driverEmploymentController.js";
import Driver from "../models/Driver.js";
import PartnerBusiness from "../models/PartnerBusiness.js";
import { cvRequis, pieceDocument } from "../constants/documentsPartenaire.js";
import { createUser, createDriverDoc } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Lot « Entreprises » A (exploitant, 24/12/2026) : le CV d'un chauffeur n'est
// exigé que s'il est proposé au mois ou à l'embauche ; une société lit les
// pièces de SES chauffeurs, pas les siennes ; le client voit la société.

const IMG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const fiche = (overrides = {}) => ({
  firstName: "Youssef", lastName: "Amrani", title: "Chauffeur Rabat",
  tarif: 400, disponibilite: "Temps plein", zone: "Rabat", experience: "6 ans",
  horaires: { jours: ["lun", "mar", "mer"], debut: "08:00", fin: "19:00" },
  inclus: { carburant: true, peage: false, parking: false },
  profilePhoto: "https://cdn.example.test/p.jpg",
  licenseDocument: { frontImage: IMG },
  ...overrides,
});
const publier = async (user, body) => {
  const { req, res } = mockReqRes({ user, body });
  await createDriver(req, res);
  return res;
};

describe("CV d'un chauffeur : seulement au mois ou à l'embauche", () => {
  it("règle unique cvRequis", () => {
    expect(cvRequis({ tarif: 400 })).toBe(false);
    expect(cvRequis({ tarifMois: 7000 })).toBe(true);
    expect(cvRequis({ proposeEmploi: true })).toBe(true);
    expect(cvRequis({ miseADisposition: { active: true } })).toBe(true);
  });

  it("création : course ou journée sans CV acceptée ; proposé à l'embauche ou au mois sans CV refusé", async () => {
    const societe = await createUser({ role: "partenaire", entityType: "entreprise", sellerType: "entreprise", partnerActivity: "chauffeur" });
    const ok = await publier(societe, fiche());
    expect(ok.statusCode).toBe(201);
    expect(ok.body.driver.cv).toBeNull();
    expect(ok.body.driver.proposeEmploi).toBe(false);

    const embauche = await publier(societe, fiche({ proposeEmploi: true }));
    expect(embauche.statusCode).toBe(400);
    expect(embauche.body.code).toBe("CV_REQUIS");
    const auMois = await publier(societe, fiche({ tarifMois: 7000 }));
    expect(auMois.body.code).toBe("CV_REQUIS");

    const avecCv = await publier(societe, fiche({ proposeEmploi: true, cv: "https://cdn.example.test/cv.pdf" }));
    expect(avecCv.statusCode).toBe(201);
    expect(avecCv.body.driver.proposeEmploi).toBe(true);
  });

  it("modification : cocher « proposé à l'embauche » sans CV est refusé", async () => {
    const p = await createUser({ role: "partenaire", partnerActivity: "chauffeur" });
    const d = await createDriverDoc({ owner: p._id, cv: null, profilePhoto: "https://cdn.example.test/p.jpg" });
    const { req, res } = mockReqRes({ user: p, params: { id: String(d._id) }, body: { proposeEmploi: true } });
    await updateDriver(req, res);
    expect(res.statusCode).toBe(400);
    expect(res.body.code).toBe("CV_REQUIS");
    expect((await Driver.findById(d._id).lean()).proposeEmploi).toBe(false);
  });

  it("embauche : refusée sur une fiche que le partenaire ne propose pas à l'embauche", async () => {
    const d = await createDriverDoc({ status: "approved" });
    const employeur = await createUser({ role: "client" });
    const { req, res } = mockReqRes({ user: employeur, body: { driverId: String(d._id), contractType: "cdi", startDate: "2027-02-01", proposedSalary: 6000, currency: "MAD" } });
    await createEmploymentRequest(req, res);
    expect(res.statusCode).toBe(400);
    expect(res.body.code).toBe("EMBAUCHE_NON_PROPOSEE");
  });
});

describe("Société : pièces de ses chauffeurs, nom affiché au client", () => {
  it("libellés : une société lit « permis de vos chauffeurs » et « identité du gérant » ; un particulier, « Permis de conduire »", () => {
    const societe = { entityType: "entreprise" };
    expect(pieceDocument("permis", societe).libelle).toMatch(/de vos chauffeurs/);
    expect(pieceDocument("cv", societe).libelle).toMatch(/proposés au mois ou à l'embauche/);
    expect(pieceDocument("identite_representant", societe).libelle).toMatch(/gérant/);
    expect(pieceDocument("permis", { entityType: "particulier" }).libelle).toBe("Permis de conduire");
    expect(pieceDocument("permis", { entityType: "professionnel" }).libelle).toBe("Permis de conduire");
    expect(pieceDocument("inconnu", societe)).toBeNull();
    // Variante retenue, pour la traduction côté site (doc.<code>.<variante>).
    expect(pieceDocument("permis", societe).variante).toBe("societe");
    expect(pieceDocument("cv", { entityType: "particulier" }).variante).toBe("particulier");
    expect(pieceDocument("permis", { entityType: "particulier" }).variante).toBeUndefined();
  });

  it("fiche publique : « Chauffeur de <société> » pour une entreprise, rien pour un particulier", async () => {
    const societe = await createUser({ role: "partenaire", entityType: "entreprise", firstName: "Gérant" });
    const biz = await PartnerBusiness.create({ owner: societe._id, companyName: "Transports Atlas SARL", country: "MA", ville: "Rabat" });
    const d = await createDriverDoc({ owner: societe._id, status: "approved", business: biz._id });
    const { req, res } = mockReqRes({ params: { id: String(d._id) } });
    await getDriverPublic(req, res);
    expect(res.body.driver.societe).toEqual({ nom: "Transports Atlas SARL", entrepriseVerifiee: false });
    expect(String(res.body.driver.business)).toBe(String(biz._id));

    const particulier = await createDriverDoc({ status: "approved" });
    const r2 = mockReqRes({ params: { id: String(particulier._id) } });
    await getDriverPublic(r2.req, r2.res);
    expect(r2.res.body.driver.societe).toBeNull();
  });
});
