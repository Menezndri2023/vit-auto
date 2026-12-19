import { describe, it, expect } from "vitest";
import { getKycList } from "../controllers/kycController.js";
import { monPoste } from "../services/monPoste.js";
import { createUser } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// File unique des identités (19/12/2026). En production, la file « à traiter »
// comptait 29 dossiers dont 27 comptes n'ayant jamais rien envoyé (kycStatus
// vaut « EN_ATTENTE » par défaut), et les pièces déposées depuis le Profil
// vivaient dans une seconde file, avec sa propre décision.
const lister = async (admin, query = {}) => {
  const { req, res } = mockReqRes({ user: admin, query });
  await getKycList(req, res);
  expect(res.statusCode).toBe(200);
  return res.body.users.map((u) => u.email).sort();
};

describe("File unique des identités", () => {
  it("« À examiner » : dossiers réellement soumis, KYC ou profil — jamais un compte vide", async () => {
    const admin = await createUser({ role: "admin" });
    await createUser({ email: "vide@vitauto-fixtures.fr" }); // kycStatus EN_ATTENTE par défaut, rien envoyé
    await createUser({ email: "kyc@vitauto-fixtures.fr", kycStatus: "A_REVOIR_MANUELLEMENT", kycSubmittedAt: new Date() });
    await createUser({ email: "profil@vitauto-fixtures.fr", identity: { type: "cni", status: "pending", frontImage: "enc:r", selfie: "enc:s", submittedAt: new Date() } });
    await createUser({ email: "numero@vitauto-fixtures.fr", identity: { number: "AB1234", status: "pending" } }); // numéro seul : rien à examiner
    await createUser({ email: "ok@vitauto-fixtures.fr", kycStatus: "VERIFIE", kycSubmittedAt: new Date(), identity: { status: "verified" } });

    expect(await lister(admin)).toEqual(["kyc@vitauto-fixtures.fr", "profil@vitauto-fixtures.fr"]);
    expect(await lister(admin, { status: "EN_ATTENTE" })).toEqual(["profil@vitauto-fixtures.fr"]);
    expect((await lister(admin, { status: "ALL" })).length).toBe(6);
  });

  it("Mon poste et la pastille du menu comptent la même file que l'écran (2, pas 1)", async () => {
    const admin = await createUser({ role: "admin" });
    await createUser({ email: "vide2@vitauto-fixtures.fr" });
    await createUser({ email: "kyc2@vitauto-fixtures.fr", kycStatus: "EN_ATTENTE", kycSubmittedAt: new Date() });
    await createUser({ email: "profil2@vitauto-fixtures.fr", identity: { type: "cni", status: "pending", frontImage: "enc:r", selfie: "enc:s", submittedAt: new Date() } });
    const ecran = await lister(admin);
    const { files } = await monPoste(admin);
    expect(files.find((f) => f.cle === "kyc")).toMatchObject({ tab: "kyc", n: ecran.length });
    expect(ecran.length).toBe(2);
  });
});
