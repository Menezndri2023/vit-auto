import { describe, it, expect } from "vitest";
import { verifierDossierChauffeur, normaliserNom } from "../services/verificationChauffeur.js";
import { getPendingDrivers, updateDriver, updateDriverStatus } from "../controllers/driverController.js";
import { evaluerPartenaire } from "../services/validationPartenaire.js";
import Driver from "../models/Driver.js";
import Notification from "../models/Notification.js";
import { createUser, createDriverDoc } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Exploitant, 2026-12-10 : la fiche chauffeur attend la validation admin ; la
// vérification automatique prépare la décision (score, niveau, contrôles).

const COMPLET = {
  _id: "d1", firstName: "Isaac", lastName: "Bassono", phone: "+212600000001",
  profilePhoto: "https://ik.example/p.jpg", cv: "https://ik.example/cv.pdf",
  identityDocument: { frontImage: "https://ik.example/id.jpg" },
  licenseDocument: { frontImage: "https://ik.example/pr.jpg", backImage: "https://ik.example/pv.jpg" },
  tarif: 500, zone: "Casablanca", experience: "5 ans", description: "Chauffeur privé, aéroport et longues distances, ponctuel.",
  inclus: { carburant: true, peage: false, parking: false },
};
const TITULAIRE = { _id: "o1", firstName: "Isaac", lastName: "Bassono", entityType: "particulier", emailVerified: true, kycStatus: "VERIFIE",
  driverLicenseOcr: { expiryDate: new Date(Date.now() + 365 * 864e5) } };
const controle = (v, code) => v.controles.find((c) => c.code === code);

describe("verificationChauffeur — contrôle automatique du dossier", () => {
  it("dossier complet, permis valide, nom concordant : prêt à valider, 100/100", () => {
    const v = verifierDossierChauffeur(COMPLET, TITULAIRE, []);
    expect(v.niveau).toBe("pret");
    expect(v.score).toBe(100);
  });

  it("permis expiré : incomplet, quel que soit le reste", () => {
    const v = verifierDossierChauffeur(COMPLET, { ...TITULAIRE, driverLicenseOcr: { expiryDate: new Date("2024-01-31T12:00:00Z") } }, []);
    expect(v.niveau).toBe("incomplet");
    expect(controle(v, "permis_valide")).toMatchObject({ ok: false, bloquant: true });
    expect(controle(v, "permis_valide").detail).toContain("31/01/2024");
  });

  it("CV absent : jamais bloquant, même au mois ou à l'embauche (31/12) ; date d'expiration inconnue : « à contrôler », sans points", () => {
    const sansCv = verifierDossierChauffeur({ ...COMPLET, cv: null, proposeEmploi: true }, TITULAIRE, []);
    expect(sansCv.niveau).not.toBe("incomplet");
    expect(controle(sansCv, "cv")).toMatchObject({ ok: false, bloquant: false });
    expect(verifierDossierChauffeur({ ...COMPLET, cv: null, tarifMois: 6000 }, TITULAIRE, []).niveau).not.toBe("incomplet");
    const courseSeule = verifierDossierChauffeur({ ...COMPLET, cv: null }, TITULAIRE, []);
    expect(courseSeule.niveau).not.toBe("incomplet");
    expect(controle(courseSeule, "cv")).toMatchObject({ ok: true, bloquant: false });
    const sansDate = verifierDossierChauffeur(COMPLET, { ...TITULAIRE, driverLicenseOcr: {} }, []);
    expect(controle(sansDate, "permis_valide").ok).toBeNull();
    expect(sansDate.score).toBe(90);
    expect(sansDate.niveau).toBe("pret");
  });

  it("société : permis du chauffeur facultatif, un permis expiré alerte sans bloquer ; indépendant sans permis : incomplet (31/12)", () => {
    const SOCIETE = { ...TITULAIRE, entityType: "entreprise" };
    const sansPermis = verifierDossierChauffeur({ ...COMPLET, licenseDocument: {} }, SOCIETE, []);
    expect(sansPermis.niveau).not.toBe("incomplet");
    expect(controle(sansPermis, "permis_recto")).toMatchObject({ ok: false, bloquant: false });
    const expire = verifierDossierChauffeur({ ...COMPLET, permisExpiration: "2020-01-01" }, SOCIETE, []);
    expect(controle(expire, "permis_valide")).toMatchObject({ ok: false, bloquant: false });
    expect(verifierDossierChauffeur({ ...COMPLET, licenseDocument: {} }, TITULAIRE, []).niveau).toBe("incomplet");
  });

  it("nom différent du compte particulier : à vérifier ; normal pour une entreprise ; ordre et accents ignorés", () => {
    expect(verifierDossierChauffeur({ ...COMPLET, firstName: "Karim" }, TITULAIRE, []).niveau).toBe("a_verifier");
    expect(controle(verifierDossierChauffeur({ ...COMPLET, firstName: "Karim" }, { ...TITULAIRE, entityType: "entreprise" }, []), "nom").ok).toBe(true);
    expect(controle(verifierDossierChauffeur({ ...COMPLET, firstName: "BASSONO", lastName: "Isaác" }, TITULAIRE, []), "nom").ok).toBe(true);
    expect(normaliserNom("  Éléonore-D'Arc ")).toBe("eleonore d arc");
  });

  it("même chauffeur (nom ou téléphone) chez un autre partenaire : doublon signalé ; la démo et le même compte ne comptent pas", () => {
    const autres = [
      { _id: "d2", firstName: "Autre", lastName: "Nom", phone: "06 00 00 00 01", owner: "o2" },
      { _id: "d3", firstName: "Isaac", lastName: "Bassono", owner: "o1" },
      { _id: "d4", firstName: "Isaac", lastName: "Bassono", owner: "o9", demo: true },
    ];
    const v = verifierDossierChauffeur(COMPLET, TITULAIRE, autres);
    expect(controle(v, "doublon")).toMatchObject({ ok: false, detail: "1 fiche(s) d'un autre partenaire au même nom ou téléphone" });
    expect(v.niveau).toBe("a_verifier");
  });

  it("KYC non vérifié et photo absente : signalés mais n'empêchent pas « prêt » (pas exigés d'un chauffeur)", () => {
    const v = verifierDossierChauffeur({ ...COMPLET, profilePhoto: null }, { ...TITULAIRE, kycStatus: "EN_ATTENTE" }, []);
    expect(v.score).toBe(90);
    expect(v.niveau).toBe("pret");
  });
});

describe("liste admin et revalidation", () => {
  it("la liste admin joint le verdict à chaque fiche et n'expose du compte que nom + e-mail", async () => {
    const owner = await createUser({ role: "partenaire", firstName: "Isaac", lastName: "Bassono", entityType: "particulier", emailVerified: true });
    await createDriverDoc({ owner: owner._id, status: "pending", firstName: "Isaac", lastName: "Bassono", licenseDocument: { frontImage: "https://ik.example/pr.jpg" } });
    const admin = await createUser({ role: "admin" });
    const { req, res } = mockReqRes({ user: admin, query: { status: "all" } });
    await getPendingDrivers(req, res);
    const d = res.body.drivers.find((x) => String(x.owner?._id) === String(owner._id));
    expect(d.verificationAuto.niveau).toBe("a_verifier"); // description trop courte, verso absent
    expect(d.verificationAuto.controles.find((c) => c.code === "nom").ok).toBe(true);
    expect(Object.keys(d.owner).sort()).toEqual(["_id", "email", "firstName", "lastName"]);
  });

  it("fiche publiée dont le partenaire change le nom : elle reste en ligne (16/12), admin prévenu ; un changement de tarif ne l'alerte pas", async () => {
    const admin = await createUser({ role: "admin", isActive: true });
    const owner = await createUser({ role: "partenaire", partnerActivity: "chauffeur", emailVerified: true });
    const fiche = await createDriverDoc({ owner: owner._id, status: "approved", licenseDocument: { frontImage: "https://ik.example/pr.jpg" } });

    const tarif = mockReqRes({ user: owner, params: { id: String(fiche._id) }, body: { tarifHeure: 3500 } });
    await updateDriver(tarif.req, tarif.res);
    expect((await Driver.findById(fiche._id).lean()).status).toBe("approved");
    await new Promise((r) => setTimeout(r, 150));
    expect(await Notification.exists({ user: admin._id, titre: "🧑‍✈️ Profil chauffeur modifié — à contrôler" })).toBeFalsy();

    const nom = mockReqRes({ user: owner, params: { id: String(fiche._id) }, body: { lastName: "Autre" } });
    await updateDriver(nom.req, nom.res);
    expect((await Driver.findById(fiche._id).lean()).status).toBe("approved");
    // Alerte envoyée en arrière-plan : attendue jusqu'à 3 s (pas un délai fixe).
    let alerte = null;
    for (let i = 0; i < 60 && !alerte; i++) {
      alerte = await Notification.exists({ user: admin._id, titre: "🧑‍✈️ Profil chauffeur modifié — à contrôler" });
      if (!alerte) await new Promise((r) => setTimeout(r, 50));
    }
    expect(alerte).toBeTruthy();
  });

  it("fiche remise en attente par l'admin : marquée retenue, jamais republiée automatiquement ; une approbation lève la marque", async () => {
    const admin = await createUser({ role: "admin", isActive: true });
    const owner = await createUser({ role: "partenaire", partnerActivity: "chauffeur", entityType: "particulier", emailVerified: true, kycStatus: "VERIFIE" });
    const fiche = await createDriverDoc({ owner: owner._id, status: "approved", cv: "https://ik.example/cv.pdf", licenseDocument: { frontImage: "https://ik.example/pr.jpg" } });

    const enAttente = mockReqRes({ user: admin, params: { id: String(fiche._id) }, body: { status: "pending" } });
    await updateDriverStatus(enAttente.req, enAttente.res);
    expect((await Driver.findById(fiche._id).lean())).toMatchObject({ status: "pending", retenuParAdmin: true });
    await evaluerPartenaire(owner._id);
    expect((await Driver.findById(fiche._id).lean()).status).toBe("pending");

    const ok = mockReqRes({ user: admin, params: { id: String(fiche._id) }, body: { status: "approved" } });
    await updateDriverStatus(ok.req, ok.res);
    expect((await Driver.findById(fiche._id).lean())).toMatchObject({ status: "approved", retenuParAdmin: false });
  });
});

// Fiche complète (2026-12-12) : ce que comprend le prix, véhicule du chauffeur,
// date du permis saisie sur la fiche, autorisation de transport d'un professionnel.
describe("verificationChauffeur — fiche complète du 12/12", () => {
  it("prix sans « inclus » précisé : à vérifier, avec la raison", () => {
    const v = verifierDossierChauffeur({ ...COMPLET, inclus: undefined }, TITULAIRE, []);
    expect(controle(v, "inclus")).toMatchObject({ ok: false });
    expect(v.niveau).toBe("a_verifier");
  });

  it("chauffeur avec véhicule sans carte grise ni assurance : signalé ; complet : rien à redire", () => {
    const sans = verifierDossierChauffeur({ ...COMPLET, vehiculePersonnel: true }, TITULAIRE, []);
    expect(controle(sans, "vehicule").detail).toMatch(/carte grise.*assurance.*description/);
    const avec = verifierDossierChauffeur({ ...COMPLET, vehiculePersonnel: true,
      vehicule: { marque: "Dacia", modele: "Lodgy", places: 6 }, vehiculeDocuments: { carteGrise: "https://ik.example/cg.jpg", assurance: "https://ik.example/as.jpg" } }, TITULAIRE, []);
    expect(controle(avec, "vehicule").ok).toBe(true);
    expect(avec.niveau).toBe("pret");
  });

  it("la date de fin du permis saisie sur la fiche prime sur celle du compte", () => {
    const v = verifierDossierChauffeur({ ...COMPLET, permisExpiration: new Date("2024-01-31T12:00:00Z") }, TITULAIRE, []);
    expect(controle(v, "permis_valide")).toMatchObject({ ok: false, bloquant: true });
  });

  it("professionnel sans autorisation de transport : « à demander », sans bloquer", () => {
    const v = verifierDossierChauffeur({ ...COMPLET, firstName: "Karim" }, { ...TITULAIRE, entityType: "professionnel" }, []);
    expect(controle(v, "autorisation")).toMatchObject({ ok: null });
    expect(v.niveau).toBe("pret");
  });
});
