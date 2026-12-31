import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("../config/email.js", async (orig) => ({ ...(await orig()), sendEmail: vi.fn(async () => ({ messageId: "test" })) }));
import { sendEmail } from "../config/email.js";
import { exigeOutil } from "../services/planAccess.js";
import { planOuvre } from "../constants/planFeatures.js";
import { maVitrine } from "../controllers/vitrinePartenaireController.js";
import { createBusiness } from "../controllers/partnerBusinessController.js";
import { annoncerDecoupageFormules, TITRE_ANNONCE } from "../services/annonceDecoupageFormules.js";
import PartnerBusiness from "../models/PartnerBusiness.js";
import Notification from "../models/Notification.js";
import { createUser, donnerPalier, rendreFondateur } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Découpage des formules (exploitant 31/12/2026) : le Gratuit garde ce qu'il
// faut pour traiter son métier ; partage de vitrine, Ma flotte, fichier
// clients et plusieurs entreprises ouvrent au Pro, pour tous, tout de suite.

const passe = async (user, feature) => {
  const { req, res } = mockReqRes({ user });
  let suivant = false;
  await exigeOutil(feature)(req, res, () => { suivant = true; });
  return { suivant, res };
};

const entreprise = (user, nom) => {
  const { req, res } = mockReqRes({ user, body: { companyName: nom, country: "MA", ville: "Casablanca" } });
  return createBusiness(req, res).then(() => res);
};

describe("Découpage des formules — outils passés au Pro", () => {
  beforeEach(() => vi.mocked(sendEmail).mockClear());

  it("la matrice : fermés au Gratuit, ouverts au Pro ; l'import par fichier reste gratuit", () => {
    for (const f of ["maFlotte", "fichierClients", "multiEntreprises", "lienCourtVitrine"]) {
      expect(planOuvre("free", f), f).toBe(false);
      expect(planOuvre("business", f), f).toBe(true);
      expect(planOuvre("exportateur", f), f).toBe(true);
    }
    expect(planOuvre("free", "importFlotte")).toBe(true);
    expect(planOuvre("free", "importCatalogue")).toBe(true);
  });

  it("Ma flotte : refusée au gratuit (403 PLAN_REQUIS), ouverte à l'abonné Pro et au Fondateur", async () => {
    const gratuit = await createUser({ role: "partenaire" });
    const refus = await passe(gratuit, "maFlotte");
    expect(refus.suivant).toBe(false);
    expect(refus.res.statusCode).toBe(403);
    expect(refus.res.body.code).toBe("PLAN_REQUIS");

    const pro = await createUser({ role: "partenaire" });
    await donnerPalier(pro, "business");
    expect((await passe(pro, "maFlotte")).suivant).toBe(true);

    const fondateur = await createUser({ role: "partenaire" });
    await rendreFondateur(fondateur);
    expect((await passe(fondateur, "maFlotte")).suivant).toBe(true);
  });

  it("vitrine à partager : 403 PLAN_REQUIS au gratuit, lien et QR au Pro", async () => {
    const gratuit = await createUser({ role: "partenaire" });
    const a = mockReqRes({ user: gratuit });
    await maVitrine(a.req, a.res);
    expect(a.res.statusCode).toBe(403);
    expect(a.res.body).toMatchObject({ code: "PLAN_REQUIS", feature: "lienCourtVitrine", planRequis: "business" });
    expect(a.res.body.lien).toBeUndefined();

    const pro = await createUser({ role: "partenaire", business: { companyName: "Atlas Location" } });
    await donnerPalier(pro, "business");
    const b = mockReqRes({ user: pro });
    await maVitrine(b.req, b.res);
    expect(b.res.statusCode).toBe(200);
    expect(b.res.body.lien).toContain(`/partner/${pro._id}`);
    expect(b.res.body.lienCourt).toMatch(/\/p\//);
    expect(b.res.body.qr).toMatch(/^data:image\/png/);
  });

  it("entreprises : le gratuit crée la sienne, pas une deuxième ; le Pro en crée plusieurs", async () => {
    const gratuit = await createUser({ role: "partenaire" });
    expect((await entreprise(gratuit, "Première")).statusCode).toBe(201);
    const refus = await entreprise(gratuit, "Deuxième");
    expect(refus.statusCode).toBe(403);
    expect(refus.body).toMatchObject({ code: "PLAN_REQUIS", feature: "multiEntreprises" });
    expect(await PartnerBusiness.countDocuments({ owner: gratuit._id })).toBe(1);

    const pro = await createUser({ role: "partenaire" });
    await donnerPalier(pro, "business");
    expect((await entreprise(pro, "Une")).statusCode).toBe(201);
    expect((await entreprise(pro, "Deux")).statusCode).toBe(201);
  });

  it("annonce : seuls les partenaires pour qui ces outils se ferment sont prévenus (application + e-mail)", async () => {
    const gratuit = await createUser({ role: "partenaire" });
    const pro = await createUser({ role: "partenaire" });
    await donnerPalier(pro, "business");
    const fondateur = await createUser({ role: "partenaire" });
    await rendreFondateur(fondateur);
    const client = await createUser({ role: "client" });

    const r = await annoncerDecoupageFormules();
    expect(r.prevenus).toBeGreaterThanOrEqual(1);
    const notifs = await Notification.find({ titre: TITRE_ANNONCE }).lean();
    const dest = notifs.map((n) => String(n.user));
    expect(dest).toContain(String(gratuit._id));
    expect(dest).not.toContain(String(pro._id));
    expect(dest).not.toContain(String(fondateur._id));
    expect(dest).not.toContain(String(client._id));
    expect(notifs.find((n) => String(n.user) === String(gratuit._id)).message).toMatch(/Rien n'est supprimé/);
    const destinatairesEmail = vi.mocked(sendEmail).mock.calls.map(([o]) => o.to);
    expect(destinatairesEmail).toContain(gratuit.email);
    expect(destinatairesEmail).not.toContain(pro.email);
  });
});
