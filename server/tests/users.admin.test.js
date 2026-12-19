import { describe, it, expect } from "vitest";
import {
  getUsers, getPublicProfile, updateUserRole, updateAdminScope,
  toggleUserActive, deleteUser, adminVerifyIdentity, updateMyProfile,
  adminUpdatePhone,
} from "../controllers/usersController.js";
import User from "../models/User.js";
import AuditLog from "../models/AuditLog.js";
import Vehicle from "../models/Vehicle.js";
import Driver from "../models/Driver.js";
import Booking from "../models/Booking.js";
import { createUser, createVehicleDoc } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

describe("getUsers — aucune fuite de champ sensible via .lean()", () => {
  it("exclut password/refreshTokens/identity images/tokens de la liste", async () => {
    await createUser({
      password: "hashed-secret",
      refreshTokens: ["some-hash"],
      identity: { frontImage: "data:img", backImage: "data:img", selfie: "data:img" },
      passwordResetToken: "reset-token",
      emailVerificationToken: "verify-token",
    });
    const { req, res } = mockReqRes({ query: {} });
    await getUsers(req, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.users).toHaveLength(1);
    const u = res.body.users[0];
    expect(u.password).toBeUndefined();
    expect(u.refreshTokens).toBeUndefined();
    expect(u.passwordResetToken).toBeUndefined();
    expect(u.emailVerificationToken).toBeUndefined();
    expect(u.identity?.frontImage).toBeUndefined();
    expect(u.identity?.backImage).toBeUndefined();
    expect(u.identity?.selfie).toBeUndefined();
  });

  it("filtre par rôle et recherche insensible à la casse", async () => {
    await createUser({ role: "partenaire", firstName: "Alpha", email: "alpha@example.test" });
    await createUser({ role: "client", firstName: "Beta", email: "beta@example.test" });

    const { req, res } = mockReqRes({ query: { role: "partenaire" } });
    await getUsers(req, res);
    expect(res.body.users).toHaveLength(1);
    expect(res.body.users[0].firstName).toBe("Alpha");

    const { req: req2, res: res2 } = mockReqRes({ query: { search: "ALPHA" } });
    await getUsers(req2, res2);
    expect(res2.body.users).toHaveLength(1);
  });

  // Bug réel trouvé en audit : le téléphone n'était jamais cherché — un admin
  // cherchant un partenaire par le numéro qu'il lui a communiqué (plutôt que
  // son nom/email exact) ne trouvait jamais le compte, même existant.
  it("trouve un compte par numéro de téléphone", async () => {
    await createUser({ role: "partenaire", firstName: "Gamma", phone: "0612345678" });
    await createUser({ role: "partenaire", firstName: "Delta", phone: "0798765432" });

    const { req, res } = mockReqRes({ query: { search: "0612345678" } });
    await getUsers(req, res);
    expect(res.body.users).toHaveLength(1);
    expect(res.body.users[0].firstName).toBe("Gamma");
  });
});

describe("getPublicProfile", () => {
  it("404 pour un client (pas un partenaire/admin)", async () => {
    const client = await createUser({ role: "client" });
    const { req, res } = mockReqRes({ params: { id: client._id.toString() } });
    await getPublicProfile(req, res);
    expect(res.statusCode).toBe(404);
  });

  it("404 pour un partenaire désactivé", async () => {
    const partner = await createUser({ role: "partenaire", isActive: false });
    const { req, res } = mockReqRes({ params: { id: partner._id.toString() } });
    await getPublicProfile(req, res);
    expect(res.statusCode).toBe(404);
  });

  it("expose le profil d'un partenaire actif sans email, téléphone ni rôle (audit 2026-08 — aucun contact direct)", async () => {
    const partner = await createUser({ role: "partenaire", isActive: true, phone: "+2250700000000", country: "CI" });
    const { req, res } = mockReqRes({ params: { id: partner._id.toString() } });
    await getPublicProfile(req, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.email).toBeUndefined();
    expect(res.body.role).toBeUndefined();
    expect(res.body.isActive).toBeUndefined();
    // Gate anti-contournement (audit 2026-08) : le téléphone du partenaire
    // n'est plus jamais exposé publiquement — seul `country` l'est, pour que
    // le frontend résolve le numéro de service client centralisé à la place.
    expect(res.body.phone).toBeUndefined();
    expect(res.body.country).toBe("CI");
  });
});

describe("updateUserRole", () => {
  it("rejette un rôle invalide", async () => {
    const user = await createUser();
    const { req, res } = mockReqRes({ params: { id: user._id.toString() }, body: { role: "superadmin" } });
    await updateUserRole(req, res);
    expect(res.statusCode).toBe(400);
  });

  it("change le rôle et journalise l'action dans AuditLog", async () => {
    const admin = await createUser({ role: "admin" });
    const target = await createUser({ role: "client" });
    const { req, res } = mockReqRes({
      user: admin, params: { id: target._id.toString() }, body: { role: "partenaire" },
    });
    await updateUserRole(req, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.user.role).toBe("partenaire");

    const logs = await AuditLog.find({ resourceId: target._id.toString(), action: "user.role_change" });
    expect(logs).toHaveLength(1);
    expect(logs[0].changes.before.role).toBe("client");
    expect(logs[0].changes.after.role).toBe("partenaire");
  });
});

// Bug réel corrigé (audit) : aucun formulaire n'exposait ce champ en écriture
// côté admin — un partenaire inscrit sans téléphone, ou avec un numéro faux,
// n'avait aucun moyen d'être corrigé par le support (affiché en lecture
// seule uniquement dans l'onglet Utilisateurs de AdminPanel.jsx).
describe("adminUpdatePhone", () => {
  it("renseigne un numéro et journalise l'action dans AuditLog", async () => {
    const admin = await createUser({ role: "admin" });
    const target = await createUser({ role: "partenaire", phone: null });
    const { req, res } = mockReqRes({ user: admin, params: { id: target._id.toString() }, body: { phone: "+225 07 00 00 00 01" } });
    await adminUpdatePhone(req, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.user.phone).toBe("+225 07 00 00 00 01");

    const logs = await AuditLog.find({ resourceId: target._id.toString(), action: "user.phone_change" });
    expect(logs).toHaveLength(1);
    expect(logs[0].changes.before.phone).toBeNull();
    expect(logs[0].changes.after.phone).toBe("+225 07 00 00 00 01");
  });

  it("réinitialise phoneVerified quand le numéro change réellement", async () => {
    const admin = await createUser({ role: "admin" });
    const target = await createUser({ role: "partenaire", phone: "+225000", phoneVerified: true });
    const { req, res } = mockReqRes({ user: admin, params: { id: target._id.toString() }, body: { phone: "+225111" } });
    await adminUpdatePhone(req, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.user.phoneVerified).toBe(false);
  });

  it("ne réinitialise pas phoneVerified si la valeur ne change pas réellement", async () => {
    const admin = await createUser({ role: "admin" });
    const target = await createUser({ role: "partenaire", phone: "+225000", phoneVerified: true });
    const { req, res } = mockReqRes({ user: admin, params: { id: target._id.toString() }, body: { phone: "+225000" } });
    await adminUpdatePhone(req, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.user.phoneVerified).toBe(true);
  });

  it("409 si le numéro est déjà utilisé par un autre compte", async () => {
    // L'index unique sparse sur `phone` n'est réellement actif qu'une fois sa
    // construction terminée (autoIndex est asynchrone, non bloquant pour les
    // écritures — voir server.js démarrage et le même correctif appliqué à
    // Invoice/CommissionLedger) : sans ce .init(), l'update ci-dessous peut
    // réussir dans un environnement de test tout frais où l'index n'a pas
    // encore fini de se construire.
    await User.init();
    const admin = await createUser({ role: "admin" });
    await createUser({ role: "client", phone: "+225999" });
    const target = await createUser({ role: "partenaire", phone: null });
    const { req, res } = mockReqRes({ user: admin, params: { id: target._id.toString() }, body: { phone: "+225999" } });
    await adminUpdatePhone(req, res);
    expect(res.statusCode).toBe(409);
  });

  it("refuse de retirer le seul moyen de connexion (téléphone sans email)", async () => {
    const admin = await createUser({ role: "admin" });
    const target = await createUser({ role: "partenaire", email: undefined, phone: "+225000" });
    const { req, res } = mockReqRes({ user: admin, params: { id: target._id.toString() }, body: { phone: "" } });
    await adminUpdatePhone(req, res);
    expect(res.statusCode).toBe(400);
    const reloaded = await User.findById(target._id);
    expect(reloaded.phone).toBe("+225000"); // inchangé
  });
});

describe("updateAdminScope", () => {
  it("rejette des permissions inconnues", async () => {
    const superAdmin = await createUser({ role: "admin", adminScope: ["super_admin"] });
    const target = await createUser({ role: "admin", adminScope: [] });
    const { req, res } = mockReqRes({
      user: superAdmin, params: { id: target._id.toString() }, body: { scope: ["not_a_scope"] },
    });
    await updateAdminScope(req, res);
    expect(res.statusCode).toBe(400);
  });

  it("refuse de scoper un compte qui n'est pas admin", async () => {
    const superAdmin = await createUser({ role: "admin", adminScope: ["super_admin"] });
    const target = await createUser({ role: "client" });
    const { req, res } = mockReqRes({
      user: superAdmin, params: { id: target._id.toString() }, body: { scope: ["finance"] },
    });
    await updateAdminScope(req, res);
    expect(res.statusCode).toBe(400);
  });

  it("un admin scopé non super_admin ne peut pas modifier les permissions d'autrui", async () => {
    const financeAdmin = await createUser({ role: "admin", adminScope: ["finance"] });
    const target = await createUser({ role: "admin", adminScope: [] });
    const { req, res } = mockReqRes({
      user: financeAdmin, params: { id: target._id.toString() }, body: { scope: ["super_admin"] },
    });
    await updateAdminScope(req, res);
    expect(res.statusCode).toBe(403);
  });

  // Faille réelle corrigée (audit) : retirer l'accès complet au DERNIER admin
  // qui l'avait encore rendait la plateforme impossible à administrer depuis
  // l'UI (updateAdminScope exige déjà un accès complet ou super_admin pour
  // modifier des scopes — plus personne n'aurait pu se le rendre).
  // Permissions explicites (2026-09) : « accès complet » = adminScope contenant
  // "super_admin" (ADMIN GÉNÉRAL). Un tableau VIDE ne donne plus accès à rien —
  // auparavant il valait accès complet, si bien qu'un compte promu admin
  // devenait administrateur général par simple oubli.
  it("refuse de retirer son statut au DERNIER administrateur général", async () => {
    const onlyGeneral = await createUser({ role: "admin", adminScope: ["super_admin"] });
    const { req, res } = mockReqRes({
      user: onlyGeneral, params: { id: onlyGeneral._id.toString() }, body: { scope: ["kyc"] },
    });
    await updateAdminScope(req, res);
    expect(res.statusCode).toBe(400);
    const reloaded = await User.findById(onlyGeneral._id);
    expect(reloaded.adminScope).toEqual(["super_admin"]); // inchangé
  });

  // Bug réel corrigé (audit) : le comptage des "autres admins à accès complet"
  // ne filtrait pas isActive — un admin à accès complet mais DÉSACTIVÉ
  // comptait quand même comme filet de sécurité valide, permettant de
  // verrouiller la plateforme en retirant l'accès complet au dernier admin
  // réellement actif.
  it("refuse si le SEUL autre administrateur général est désactivé", async () => {
    const target = await createUser({ role: "admin", adminScope: ["super_admin"] });
    await createUser({ role: "admin", adminScope: ["super_admin"], isActive: false });
    const { req, res } = mockReqRes({
      user: target, params: { id: target._id.toString() }, body: { scope: ["kyc"] },
    });
    await updateAdminScope(req, res);
    expect(res.statusCode).toBe(400);
    const reloaded = await User.findById(target._id);
    expect(reloaded.adminScope).toEqual(["super_admin"]); // inchangé
  });

  it("autorise de restreindre un administrateur général s'il en reste un AUTRE", async () => {
    const admin1 = await createUser({ role: "admin", adminScope: ["super_admin"] });
    const admin2 = await createUser({ role: "admin", adminScope: ["super_admin"] });
    const { req, res } = mockReqRes({
      user: admin1, params: { id: admin2._id.toString() }, body: { scope: ["kyc"] },
    });
    await updateAdminScope(req, res);
    expect(res.statusCode).toBe(200);
  });

  // Seul un ADMIN GÉNÉRAL (aucun domaine assigné, ou "super_admin") peut
  // restreindre un autre admin — un admin restreint ne doit pas pouvoir
  // s'attribuer des droits ni en attribuer à un autre.
  it("un admin RESTREINT ne peut pas modifier les permissions d'un autre", async () => {
    const sansDroit = await createUser({ role: "admin", adminScope: ["users"] });
    const target = await createUser({ role: "admin", adminScope: ["finance"] });
    const { req, res } = mockReqRes({
      user: sansDroit, params: { id: target._id.toString() }, body: { scope: ["kyc", "support"] },
    });
    await updateAdminScope(req, res);
    expect(res.statusCode).toBe(403);
    const unchanged = await User.findById(target._id).select("adminScope");
    expect(unchanged.adminScope).toEqual(["finance"]);
  });

  it("un super_admin peut modifier les permissions d'un autre admin", async () => {
    const superAdmin = await createUser({ role: "admin", adminScope: ["super_admin"] });
    const target = await createUser({ role: "admin", adminScope: ["finance"] });
    const { req, res } = mockReqRes({
      user: superAdmin, params: { id: target._id.toString() }, body: { scope: ["moderation"] },
    });
    await updateAdminScope(req, res);
    expect(res.statusCode).toBe(200);
    const reloaded = await User.findById(target._id);
    expect(reloaded.adminScope).toEqual(["moderation"]);
  });
});

describe("toggleUserActive / deleteUser", () => {
  it("bascule isActive à chaque appel", async () => {
    const user = await createUser({ isActive: true });
    const { req, res } = mockReqRes({ params: { id: user._id.toString() } });
    await toggleUserActive(req, res);
    expect(res.body.user.isActive).toBe(false);

    const { req: req2, res: res2 } = mockReqRes({ params: { id: user._id.toString() } });
    await toggleUserActive(req2, res2);
    expect(res2.body.user.isActive).toBe(true);
  });

  it("refuse de supprimer un compte admin", async () => {
    const admin = await createUser({ role: "admin" });
    const { req, res } = mockReqRes({ params: { id: admin._id.toString() } });
    await deleteUser(req, res);
    expect(res.statusCode).toBe(403);
    expect(await User.findById(admin._id)).not.toBeNull();
  });

  it("supprime un compte non-admin", async () => {
    const client = await createUser({ role: "client" });
    const { req, res } = mockReqRes({ params: { id: client._id.toString() } });
    await deleteUser(req, res);
    expect(res.statusCode).toBe(200);
    expect(await User.findById(client._id)).toBeNull();
  });

  // Bug réel corrigé (audit) : supprimer un partenaire ne touchait QUE son
  // compte User — ses annonces véhicule/profils chauffeur restaient
  // visibles dans le catalogue public avec un `owner` inexistant ("annonces
  // fantômes"). Nettoyage réel demandé : supprimées pour de bon SAUF si une
  // réservation existe déjà dessus (Booking ne stocke aucune copie des
  // détails véhicule/chauffeur — les supprimer casserait l'historique de
  // réservation d'un AUTRE utilisateur), auquel cas elles sont archivées.
  it("supprime réellement une annonce véhicule sans réservation", async () => {
    const partner = await createUser({ role: "partenaire" });
    const vehicle = await createVehicleDoc({ owner: partner._id, status: "approved", available: true });

    const { req, res } = mockReqRes({ params: { id: partner._id.toString() } });
    await deleteUser(req, res);
    expect(res.statusCode).toBe(200);

    expect(await Vehicle.findById(vehicle._id)).toBeNull();
  });

  it("archive (sans la supprimer) une annonce véhicule qui a déjà une réservation", async () => {
    const partner = await createUser({ role: "partenaire" });
    const client = await createUser({ role: "client" });
    const vehicle = await createVehicleDoc({ owner: partner._id, status: "approved", available: true });
    await Booking.create({
      type: "location", vehicle: vehicle._id, client: client._id, status: "completed",
      clientInfo: { firstName: "A", lastName: "B", email: "a@b.test", passportNumber: "P1234567" },
    });

    const { req, res } = mockReqRes({ params: { id: partner._id.toString() } });
    await deleteUser(req, res);
    expect(res.statusCode).toBe(200);

    const reloaded = await Vehicle.findById(vehicle._id);
    expect(reloaded).not.toBeNull(); // jamais supprimé — casserait l'historique du client
    expect(reloaded.status).toBe("archived");
    expect(reloaded.available).toBe(false);
  });

  it("supprime réellement un profil chauffeur sans réservation", async () => {
    const partner = await createUser({ role: "partenaire" });
    const driver = await Driver.create({ owner: partner._id, firstName: "Amara", lastName: "Koné", title: "Chauffeur pro", experience: "5 ans", disponibilite: "Temps plein", zone: "Abidjan", status: "approved" });

    const { req, res } = mockReqRes({ params: { id: partner._id.toString() } });
    await deleteUser(req, res);
    expect(res.statusCode).toBe(200);

    expect(await Driver.findById(driver._id)).toBeNull();
  });

  it("archive un profil chauffeur qui a déjà une réservation", async () => {
    const partner = await createUser({ role: "partenaire" });
    const client = await createUser({ role: "client" });
    const driver = await Driver.create({ owner: partner._id, firstName: "Amara", lastName: "Koné", title: "Chauffeur pro", experience: "5 ans", disponibilite: "Temps plein", zone: "Abidjan", status: "approved" });
    await Booking.create({
      type: "chauffeur", driver: driver._id, client: client._id, status: "completed",
      clientInfo: { firstName: "A", lastName: "B", email: "a@b.test", passportNumber: "P1234567" },
    });

    const { req, res } = mockReqRes({ params: { id: partner._id.toString() } });
    await deleteUser(req, res);
    expect(res.statusCode).toBe(200);

    const reloaded = await Driver.findById(driver._id);
    expect(reloaded).not.toBeNull();
    expect(reloaded.status).toBe("archived");
  });

  it("n'affecte jamais les annonces/chauffeurs d'un AUTRE partenaire", async () => {
    const partner = await createUser({ role: "partenaire" });
    const other = await createUser({ role: "partenaire" });
    const otherVehicle = await createVehicleDoc({ owner: other._id, status: "approved", available: true });
    const otherDriver = await Driver.create({ owner: other._id, firstName: "Fatou", lastName: "Diop", title: "Chauffeur pro", experience: "5 ans", disponibilite: "Temps plein", zone: "Abidjan", status: "approved" });

    const { req, res } = mockReqRes({ params: { id: partner._id.toString() } });
    await deleteUser(req, res);
    expect(res.statusCode).toBe(200);

    const reloadedVehicle = await Vehicle.findById(otherVehicle._id);
    const reloadedDriver  = await Driver.findById(otherDriver._id);
    expect(reloadedVehicle.status).toBe("approved");
    expect(reloadedVehicle.available).toBe(true);
    expect(reloadedDriver.status).toBe("approved");
  });
});

describe("adminVerifyIdentity", () => {
  it("400 si aucune pièce n'a été soumise", async () => {
    const user = await createUser();
    const { req, res } = mockReqRes({ params: { id: user._id.toString() }, body: { status: "verified" } });
    await adminVerifyIdentity(req, res);
    expect(res.statusCode).toBe(400);
  });

  it("vérifie une identité soumise et synchronise documentsVerified", async () => {
    const user = await createUser({ identity: { number: "CI1234567", status: "pending", frontImage: "enc:recto", selfie: "enc:selfie" } });
    const { req, res } = mockReqRes({ params: { id: user._id.toString() }, body: { status: "verified" } });
    await adminVerifyIdentity(req, res);
    expect(res.statusCode).toBe(200);
    const reloaded = await User.findById(user._id);
    expect(reloaded.documentsVerified).toBe(true);
    expect(reloaded.identity.status).toBe("verified");
  });

  // Bug réel (19/12/2026) : un dossier photos + selfie SANS numéro apparaissait
  // dans la file « Pièces d'identité » (filtre sur les photos), mais « Valider »
  // répondait « Aucune pièce soumise » (contrôle sur le numéro).
  it("valide un dossier photos + selfie sans numéro saisi", async () => {
    const user = await createUser({ identity: { type: "cni", status: "pending", frontImage: "enc:recto", backImage: "enc:verso", selfie: "enc:selfie" } });
    const { req, res } = mockReqRes({ params: { id: user._id.toString() }, body: { status: "verified" } });
    await adminVerifyIdentity(req, res);
    expect(res.statusCode).toBe(200);
    expect((await User.findById(user._id)).identity.status).toBe("verified");
  });

  // « Identité vérifiée » seulement sur pièces : un numéro seul se refuse,
  // il ne se valide pas.
  it("refuse de VALIDER un numéro seul, sans photo ni selfie, mais permet de le refuser", async () => {
    const user = await createUser({ identity: { number: "CI1234567", status: "pending" } });
    const ok = mockReqRes({ params: { id: user._id.toString() }, body: { status: "verified" } });
    await adminVerifyIdentity(ok.req, ok.res);
    expect(ok.res.statusCode).toBe(400);
    expect((await User.findById(user._id)).identity.status).toBe("pending");
    const non = mockReqRes({ params: { id: user._id.toString() }, body: { status: "rejected", rejectionReason: "Photos manquantes" } });
    await adminVerifyIdentity(non.req, non.res);
    expect(non.res.statusCode).toBe(200);
  });

  it("rejette une identité avec motif et documentsVerified=false", async () => {
    const user = await createUser({ identity: { number: "CI1234567", status: "pending" }, documentsVerified: true });
    const { req, res } = mockReqRes({
      params: { id: user._id.toString() }, body: { status: "rejected", rejectionReason: "Photo illisible" },
    });
    await adminVerifyIdentity(req, res);
    expect(res.statusCode).toBe(200);
    const reloaded = await User.findById(user._id);
    expect(reloaded.documentsVerified).toBe(false);
    expect(reloaded.identity.rejectionReason).toBe("Photo illisible");
  });
});

describe("updateMyProfile", () => {
  it("réinitialise phoneVerified quand le numéro change (anti-contournement)", async () => {
    const user = await createUser({ phone: "+2250700000001", phoneVerified: true });
    const { req, res } = mockReqRes({ user, body: { phone: "+2250700000002" } });
    await updateMyProfile(req, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.user.phoneVerified).toBe(false);
  });

  it("ne réinitialise pas phoneVerified si le numéro ne change pas", async () => {
    const user = await createUser({ phone: "+2250700000001", phoneVerified: true });
    const { req, res } = mockReqRes({ user, body: { phone: "+2250700000001", firstName: "Nouveau" } });
    await updateMyProfile(req, res);
    expect(res.body.user.phoneVerified).toBe(true);
  });

  it("refuse de vider le téléphone sur un compte sans email", async () => {
    const user = await createUser({ email: null, phone: "+2250700000001" });
    const { req, res } = mockReqRes({ user, body: { phone: "" } });
    await updateMyProfile(req, res);
    expect(res.statusCode).toBe(400);
  });

  it("rejette un code pays invalide", async () => {
    const user = await createUser();
    const { req, res } = mockReqRes({ user, body: { country: "ZZ" } });
    await updateMyProfile(req, res);
    expect(res.statusCode).toBe(400);
  });

  it("n'exige plus une data URI quand la photo renvoyée est déjà une URL hébergée (comptes migrés vers ImageKit)", async () => {
    const user = await createUser({ profilePhoto: "https://ik.imagekit.io/vitauto/vit-auto/avatars/x.webp" });
    const { req, res } = mockReqRes({ user, body: { firstName: "Migré", profilePhoto: user.profilePhoto } });
    await updateMyProfile(req, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.user.firstName).toBe("Migré");
    expect(res.body.user.profilePhoto).toBe("https://ik.imagekit.io/vitauto/vit-auto/avatars/x.webp");
  });

  it("partenaire : enregistre sa présentation publique (nom, description, site, ville) sans toucher rccm/taxId", async () => {
    const user = await createUser({ role: "partenaire", business: { rccm: "RC-123", taxId: "TX-9" } });
    const { req, res } = mockReqRes({ user, body: {
      business: { companyName: "  NEMO Diving ", description: "Centre de plongée à Fnideq.", website: "https://www.nemodiving.ma/", logo: "" },
      defaultLocation: { city: "Fnideq" },
    } });
    await updateMyProfile(req, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.user.business.companyName).toBe("NEMO Diving");
    expect(res.body.user.business.description).toBe("Centre de plongée à Fnideq.");
    expect(res.body.user.business.website).toBe("https://www.nemodiving.ma/");
    expect(res.body.user.business.logo).toBeNull();
    expect(res.body.user.business.rccm).toBe("RC-123");
    expect(res.body.user.business.taxId).toBe("TX-9");
    expect(res.body.user.defaultLocation.city).toBe("Fnideq");
  });

  it("le site web du partenaire n'est jamais exposé par le profil public (décision 2026-09-14)", async () => {
    const user = await createUser({ role: "partenaire", business: { companyName: "Atlas", website: "https://atlas.example.test", description: "Loueur à Marrakech" } });
    const { req, res } = mockReqRes({ params: { id: user._id.toString() } });
    await getPublicProfile(req, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.business.description).toBe("Loueur à Marrakech");
    expect(res.body.business.website).toBeUndefined();
  });

  it("partenaire : refuse un site web qui n'est pas une adresse http(s)", async () => {
    const user = await createUser({ role: "partenaire" });
    const { req, res } = mockReqRes({ user, body: { business: { website: "javascript:alert(1)" } } });
    await updateMyProfile(req, res);
    expect(res.statusCode).toBe(400);
  });

  it("client : la présentation d'entreprise est ignorée (réservée aux partenaires)", async () => {
    const user = await createUser({ role: "client" });
    const { req, res } = mockReqRes({ user, body: { business: { companyName: "Faux", description: "x" } } });
    await updateMyProfile(req, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.user.business?.companyName ?? null).toBeNull();
  });

  it("ignore les champs hors whitelist (mass assignment) — ex: role", async () => {
    const user = await createUser({ role: "client" });
    const { req, res } = mockReqRes({ user, body: { role: "admin", firstName: "Renommé" } });
    await updateMyProfile(req, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.user.firstName).toBe("Renommé");
    const reloaded = await User.findById(user._id);
    expect(reloaded.role).toBe("client");
  });
});
