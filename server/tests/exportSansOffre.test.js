import { describe, it, expect } from "vitest";
import { createListing } from "../controllers/importExportController.js";
import ImporterPartnerProfile from "../models/ImporterPartnerProfile.js";
import ImportExportListing from "../models/ImportExportListing.js";
import { createUser } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Décision de l'exploitant (2026-12-11) : l'Offre Partenaire est facultative,
// l'export suit la même règle de publication que la location et la vente
// (utils/publishingGate.js). Avant : FOUNDING_PARTNER_REQUIRED pour tous les
// non-fondateurs — un exportateur de l'Espace Gratuit ne pouvait rien publier.
const corps = (o = {}) => ({
  title: "Toyota Land Cruiser", make: "Toyota", model: "Land Cruiser", year: 2021,
  sourceCountry: "Émirats Arabes Unis", price: 25000, availableIn: ["Côte d'Ivoire"], ...o,
});
const exportateurGratuit = (o = {}) => createUser({
  role: "partenaire", isFounder: false, validationPartenaire: { statut: "valide" }, kycStatus: "VERIFIE",
  partnerActivity: "exportateur", ...o,
});

describe("Export sans l'Offre Partenaire", () => {
  it("un partenaire certifié, non fondateur, publie ; son profil exportateur est créé (badge argent)", async () => {
    const p = await exportateurGratuit();
    const { req, res } = mockReqRes({ user: p, body: corps() });
    await createListing(req, res);
    expect(res.statusCode, JSON.stringify(res.body)).toBe(201);
    const profil = await ImporterPartnerProfile.findOne({ userId: p._id }).lean();
    expect(profil.status).toBe("verified");
    expect(profil.badgeLevel).toBe("silver");
    expect(String((await ImportExportListing.findById(res.body.listing._id)).importerProfile)).toBe(String(profil._id));
  });

  it("un partenaire non vérifié est refusé (CERTIFICATION_REQUIRED), sans profil créé", async () => {
    const p = await createUser({ role: "partenaire", isFounder: false, partnerActivity: "exportateur" });
    const { req, res } = mockReqRes({ user: p, body: corps() });
    await createListing(req, res);
    expect(res.statusCode).toBe(403);
    expect(res.body.code).toBe("CERTIFICATION_REQUIRED");
    expect(await ImporterPartnerProfile.exists({ userId: p._id })).toBeNull();
  });

  it("un profil exportateur suspendu par l'admin n'est jamais réactivé", async () => {
    const p = await exportateurGratuit();
    await ImporterPartnerProfile.create({ userId: p._id, companyName: "X", status: "suspended" });
    const { req, res } = mockReqRes({ user: p, body: corps() });
    await createListing(req, res);
    expect(res.statusCode).toBe(403);
    expect(res.body.code).toBe("IMPORTER_PROFILE_BLOCKED");
    expect((await ImporterPartnerProfile.findOne({ userId: p._id })).status).toBe("suspended");
  });

  it("un compte client ne publie pas d'annonce d'export", async () => {
    const c = await createUser({ role: "client" });
    const { req, res } = mockReqRes({ user: c, body: corps() });
    await createListing(req, res);
    expect(res.statusCode).toBe(403);
    expect(res.body.code).toBe("PARTENAIRE_REQUIS");
  });
});
