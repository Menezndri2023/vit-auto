import { describe, it, expect, beforeAll, afterEach } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import Booking from "../models/Booking.js";
import CommissionLedger from "../models/CommissionLedger.js";
import ExchangeRate from "../models/ExchangeRate.js";
import DemandeValidation from "../models/DemandeValidation.js";
import Notification from "../models/Notification.js";
import AuditLog from "../models/AuditLog.js";
import { createUser, createVehicleDoc } from "./helpers/fixtures.js";
import { PARTNER_CANCEL_REASON_CODES } from "../constants/bookingCancelReasons.js";
import { agitEnAdmin, posteDe, ADMIN_POSTES, admin2FAManquante } from "../constants/adminScopes.js";
import { controlerInactiviteAdmins } from "../services/gouvernanceAdmin.js";

// Gouvernance de l'administration (décisions de l'exploitant, 2026-11-30) :
// domaines réellement vérifiés partout, postes, lecture seule, 2FA obligatoire,
// double validation des actions sensibles, suspension des accès inactifs.

let app;
beforeAll(async () => { ({ default: app } = await import("../server.js")); });
afterEach(() => { delete process.env.ADMIN_2FA; delete process.env.ADMIN_2FA_DES; });

const J = 86400000;
const jeton = (u) => jwt.sign({ id: u._id, tokenVersion: u.tokenVersion || 0 }, process.env.JWT_SECRET, { expiresIn: "1h" });
const adminPoste = (poste, extra = {}) => createUser({ role: "admin", adminScope: ADMIN_POSTES[poste].scopes, ...extra });
const direction = (extra = {}) => createUser({ role: "admin", adminScope: ["super_admin"], ...extra });
const get = (u, url) => request(app).get(url).set("Authorization", `Bearer ${jeton(u)}`);
const send = (u, method, url, body = {}) => request(app)[method](url).set("Authorization", `Bearer ${jeton(u)}`).send(body);

async function reservation() {
  const p = await createUser({ role: "partenaire" });
  const client = await createUser({ role: "client", emailVerified: true });
  const v = await createVehicleDoc({ owner: p._id });
  return Booking.create({
    type: "location", vehicle: v._id, client: client._id, status: "pending", adminValidation: { status: "approved" },
    clientInfo: { firstName: "A", lastName: "B", email: "a@b.fr", phone: "+212600000000" },
    montantBase: 90, montantTotal: 90, devise: "USD", reference: `GOV-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    location: { startDate: new Date(Date.now() + J), endDate: new Date(Date.now() + 4 * J), days: 3 },
  });
}

describe("Postes", () => {
  it("chaque poste se déduit de ses domaines ; un mélange est « personnalisé »", () => {
    for (const [cle, p] of Object.entries(ADMIN_POSTES)) expect(posteDe(p.scopes)).toBe(cle);
    expect(posteDe([])).toBe("direction");
    expect(posteDe(["finance", "support"])).toBe("personnalise");
    // Opérations & conformité réunit opérations et KYC (choix de l'exploitant).
    expect(ADMIN_POSTES.operations_conformite.scopes).toEqual(expect.arrayContaining(["bookings", "kyc", "partners"]));
  });

  it("la liste des comptes admin expose le poste et l'état de la 2FA", async () => {
    const d = await direction();
    await adminPoste("support", { twoFactor: { enabled: true } });
    const r = await get(d, "/api/users/admin/accounts");
    expect(r.status).toBe(200);
    const s = r.body.admins.find((a) => a.poste === "support");
    expect(s.deuxFacteurs).toBe(true);
    expect(s.twoFactor).toBeUndefined();
    expect(r.body.postes.direction.label).toBe("Direction");
  });
});

describe("Routes admin qui ne vérifiaient pas le domaine", () => {
  it("litiges : réservés au domaine Réservations", async () => {
    expect((await get(await adminPoste("support"), "/api/litiges")).status).toBe(403);
    expect((await get(await adminPoste("operations_conformite"), "/api/litiges")).status).toBe(200);
  });

  it("tickets d'assistance : Support ; validation des partenaires : Partenaires", async () => {
    expect((await get(await adminPoste("finance"), "/api/support/admin/tickets")).status).toBe(403);
    expect((await get(await adminPoste("support"), "/api/support/admin/tickets")).status).toBe(200);
    expect((await get(await adminPoste("support"), "/api/partner-onboarding/admin/list")).status).toBe(403);
    expect((await get(await adminPoste("operations_conformite"), "/api/partner-onboarding/admin/list")).status).toBe(200);
  });
});

describe("Contrôleurs partagés : être admin ne suffit plus", () => {
  it("agitEnAdmin : domaine, route déjà vérifiée, non-admin", () => {
    const support = { role: "admin", adminScope: ["support"] };
    expect(agitEnAdmin({ user: support, method: "PATCH" }, "bookings")).toBe(false);
    expect(agitEnAdmin({ user: support, method: "PATCH" }, "support")).toBe(true);
    expect(agitEnAdmin({ user: support, method: "PATCH", adminScopeVerifie: true }, "bookings")).toBe(true);
    expect(agitEnAdmin({ user: { role: "admin", adminScope: [] }, method: "PATCH" }, "finance")).toBe(true);
    expect(agitEnAdmin({ user: { role: "partenaire" }, method: "GET" }, "bookings")).toBe(false);
  });

  it("un admin Support ne change plus le statut d'une réservation ; un admin Opérations, si", async () => {
    const b = await reservation();
    const annuler = { status: "cancelled", cancelReasonCode: PARTNER_CANCEL_REASON_CODES[0] };
    const refus = await send(await adminPoste("support"), "patch", `/api/bookings/${b._id}/status`, annuler);
    expect(refus.status).toBe(403);
    expect((await Booking.findById(b._id).lean()).status).toBe("pending");

    const ok = await send(await adminPoste("operations_conformite"), "patch", `/api/bookings/${b._id}/status`, annuler);
    expect(ok.status).toBe(200);
    expect((await Booking.findById(b._id).lean()).status).toBe("cancelled");
  });
});

describe("Lecture seule", () => {
  it("consulte la finance, ne modifie rien, ne voit ni KYC ni comptes", async () => {
    const l = await adminPoste("lecture_seule");
    expect((await get(l, "/api/admin/business-config/exchange-rates")).status).toBe(200);
    expect((await send(l, "post", "/api/admin/business-config/exchange-rates", { code: "EUR", rateFromUSD: 0.9 })).status).toBe(403);
    expect((await get(l, "/api/kyc/admin/list")).status).toBe(403);
    expect((await get(l, "/api/users")).status).toBe(403);
    expect(agitEnAdmin({ user: l, method: "GET" }, "bookings")).toBe(true);
    expect(agitEnAdmin({ user: l, method: "PATCH" }, "bookings")).toBe(false);
  });
});

describe("Double authentification obligatoire", () => {
  it("après l'échéance, un admin sans 2FA est refusé avec ADMIN_2FA_REQUIS ; avec 2FA il passe", async () => {
    process.env.ADMIN_2FA = "on";
    process.env.ADMIN_2FA_DES = new Date(Date.now() - J).toISOString();
    const sans = await direction();
    const r = await get(sans, "/api/litiges");
    expect(r.status).toBe(403);
    expect(r.body.code).toBe("ADMIN_2FA_REQUIS");
    expect(agitEnAdmin({ user: sans, method: "GET" }, "bookings")).toBe(false);

    const avec = await direction({ twoFactor: { enabled: true } });
    expect((await get(avec, "/api/litiges")).status).toBe(200);
  });

  it("sans variable posée, l'échéance décidée par l'exploitant (30/12/2026) s'applique ; valeur illisible = même échéance", async () => {
    process.env.ADMIN_2FA = "on";
    delete process.env.ADMIN_2FA_DES;
    const sans = await direction();
    expect(admin2FAManquante(sans)).toBe(true);
    const r = await get(sans, "/api/users/admin/accounts");
    expect(r.status).toBe(403);
    expect(r.body).toMatchObject({ code: "ADMIN_2FA_REQUIS", depuis: "2026-12-30T00:00:00.000Z" });
    process.env.ADMIN_2FA_DES = "pas une date";
    expect(admin2FAManquante(sans)).toBe(true);
    // Avant l'échéance (horloge du 29/12), l'accès restait ouvert.
    expect(admin2FAManquante(sans, new Date("2026-12-29T12:00:00Z"))).toBe(false);
    // L'administrateur général qui a activé la 2FA garde tout son accès.
    const avec = await direction({ twoFactor: { enabled: true } });
    const ok = await get(avec, "/api/users/admin/accounts");
    expect(ok.status).toBe(200);
    expect(ok.body.obligation2FA).toEqual({ des: "2026-12-30T00:00:00.000Z", active: true });
    // L'échéance est lisible par tout administrateur, quel que soit son poste
    // et même bloqué (bandeau de l'administration), sans refus 403.
    const lecture = await adminPoste("lecture_seule");
    const o = await get(lecture, "/api/auth/2fa/obligation");
    expect(o.status).toBe(200);
    expect(o.body).toEqual({ des: "2026-12-30T00:00:00.000Z", active: true, manquante: true });
    expect((await get(avec, "/api/auth/2fa/obligation")).body.manquante).toBe(false);
    const client = await createUser({ role: "client" });
    expect((await get(client, "/api/auth/2fa/obligation")).body).toEqual({ des: null, active: false, manquante: false });
    // Coupe-circuit de l'exploitant.
    process.env.ADMIN_2FA = "off";
    expect(admin2FAManquante(sans)).toBe(false);
  });

  it("avant l'échéance, l'accès reste ouvert", async () => {
    process.env.ADMIN_2FA = "on";
    process.env.ADMIN_2FA_DES = new Date(Date.now() + 5 * J).toISOString();
    const sans = await direction();
    expect(admin2FAManquante(sans)).toBe(false);
    expect((await get(sans, "/api/litiges")).status).toBe(200);
  });
});

describe("Double validation des actions sensibles", () => {
  // Règle de l'exploitant (2026-12-10) : l'admin général n'attend personne.
  it("admin général : supprime un compte directement, même avec un autre Direction, et c'est tracé", async () => {
    const [a] = [await direction(), await direction()];
    const cible = await createUser({ role: "client" });
    const r = await send(a, "delete", `/api/users/${cible._id}`);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(await User.exists({ _id: cible._id })).toBeFalsy();
    expect(await DemandeValidation.countDocuments({ cible: String(cible._id) })).toBe(0);
    expect(await AuditLog.exists({ action: "double_validation.compte.suppression.admin_general" })).toBeTruthy();
  });

  it("admin délégué : supprimer un compte → 202, puis exécuté quand un admin général approuve", async () => {
    const [b] = [await direction()];
    const ops = await adminPoste("operations_conformite");
    const cible = await createUser({ role: "client" });

    const r = await send(ops, "delete", `/api/users/${cible._id}`);
    expect(r.status).toBe(202);
    expect(r.body.code).toBe("VALIDATION_REQUISE");
    expect(await User.exists({ _id: cible._id })).toBeTruthy();
    expect(await Notification.exists({ titre: "Action à valider" })).toBeTruthy();

    // Même demande renvoyée : pas de doublon.
    const bis = await send(ops, "delete", `/api/users/${cible._id}`);
    expect(bis.status, JSON.stringify(bis.body)).toBe(202);
    expect(String(bis.body.demandeId)).toBe(String(r.body.demandeId));

    // Le demandeur délégué ne valide pas lui-même.
    expect((await send(ops, "post", `/api/admin/validations/${r.body.demandeId}/approuver`)).status).toBe(403);

    const ok = await send(b, "post", `/api/admin/validations/${r.body.demandeId}/approuver`);
    expect(ok.status).toBe(200);
    expect(ok.body.demande.statut).toBe("approuvee");
    expect(await User.exists({ _id: cible._id })).toBeFalsy();

    // Une demande traitée ne se rejoue pas.
    expect((await send(b, "post", `/api/admin/validations/${r.body.demandeId}/approuver`)).status).toBe(409);
  });

  it("refus : l'action n'est pas exécutée ; un admin délégué ne voit que ses demandes", async () => {
    const [a, b] = [await direction(), await direction()];
    const ops = await adminPoste("operations_conformite");
    const cible = await createUser({ role: "client" });
    const r = await send(ops, "delete", `/api/users/${cible._id}`);
    expect(r.status).toBe(202);
    expect((await send(ops, "post", `/api/admin/validations/${r.body.demandeId}/approuver`)).status).toBe(403);

    const liste = await get(ops, "/api/admin/validations");
    expect(liste.body.demandes).toHaveLength(1);
    expect((await send(b, "post", `/api/admin/validations/${r.body.demandeId}/refuser`, { motif: "Compte actif" })).status).toBe(200);
    expect(await User.exists({ _id: cible._id })).toBeTruthy();
    void a;
  });

  it("seul Direction actif : l'action s'exécute directement (la plateforme n'est pas bloquée)", async () => {
    const seul = await direction();
    const cible = await createUser({ role: "client" });
    const r = await send(seul, "delete", `/api/users/${cible._id}`);
    expect(r.status).toBe(200);
    expect(await User.exists({ _id: cible._id })).toBeFalsy();
  });

  it("grille de commissions : validation exigée d'un admin Finance ; admin général et autre section : immédiates", async () => {
    const [a] = [await direction(), await direction()];
    const fin = await adminPoste("finance");
    const r = await send(fin, "patch", "/api/admin/business-config/pricing/commissions", { location: 2 });
    expect(r.status).toBe(202);
    const d = await DemandeValidation.findById(r.body.demandeId).lean();
    expect(d.action).toBe("grille.commissions");
    const autre = await send(fin, "patch", "/api/admin/business-config/pricing/boosts", {});
    expect(autre.status).not.toBe(202);
    const general = await send(a, "patch", "/api/admin/business-config/pricing/commissions", { location: 2 });
    expect(general.body.code, JSON.stringify(general.body).slice(0, 200)).not.toBe("VALIDATION_REQUISE");
    expect(await DemandeValidation.countDocuments({ action: "grille.commissions", demandeur: a._id })).toBe(0);
  });

  it("reversement : au-delà de 10 000 MAD seulement", async () => {
    await direction(); // second Direction
    const fin = await adminPoste("finance");
    await ExchangeRate.create({ code: "MAD", rateFromUSD: 10, active: true, name: "Dirham", symbol: "DH" });
    const ligne = (montant) => CommissionLedger.create({
      grossAmount: montant, commissionRate: 100, commissionAmount: montant, currency: "MAD", type: "driver_share", status: "pending",
      transactionType: "booking", transactionId: `GOV-${montant}`,
    });
    const petit = await ligne(5000);
    expect((await send(fin, "patch", `/api/commission-ledger/admin/${petit._id}/mark-paid`, {})).status).toBe(200);
    const gros = await ligne(25000);
    const r = await send(fin, "patch", `/api/commission-ledger/admin/${gros._id}/mark-paid`, {});
    expect(r.status).toBe(202);
    expect((await CommissionLedger.findById(gros._id).lean()).status).not.toBe("paid");
  });

  // (Un admin délégué ne peut pas nommer d'administrateur : updateUserRole le
  // refuse, quelle que soit la validation.)
  it("nommer un administrateur : l'admin général le fait directement", async () => {
    const [a] = [await direction(), await direction()];
    const futur = await createUser({ role: "client" });
    const r = await send(a, "patch", `/api/users/${futur._id}/role`, { role: "admin" });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect((await User.findById(futur._id).lean()).role).toBe("admin");
  });
});

describe("Inactivité des comptes admin", () => {
  it("délégué inactif 90 j : suspendu et sessions coupées ; Direction : rappel, jamais suspendu", async () => {
    const vieux = new Date(Date.now() - 100 * J);
    const delegue = await adminPoste("support", { adminDerniereActivite: vieux });
    const actif = await adminPoste("finance", { adminDerniereActivite: new Date() });
    const dir = await direction({ adminDerniereActivite: new Date(Date.now() - 70 * J) });

    const r = await controlerInactiviteAdmins();
    expect(r.suspendus.map(String)).toEqual([String(delegue._id)]);
    const d = await User.findById(delegue._id).lean();
    expect(d.isActive).toBe(false);
    expect(d.tokenVersion).toBe((delegue.tokenVersion || 0) + 1);
    expect((await User.findById(actif._id).lean()).isActive).toBe(true);
    expect((await User.findById(dir._id).lean()).isActive).toBe(true);
    expect(r.rappeles.map(String)).toEqual([String(dir._id)]);

    // Pas de second rappel le lendemain.
    const r2 = await controlerInactiviteAdmins(new Date(Date.now() + J));
    expect(r2.rappeles).toHaveLength(0);
  });

  it("un admin réactivé n'est pas re-suspendu au cycle suivant", async () => {
    const dir = await direction();
    const delegue = await adminPoste("support", { adminDerniereActivite: new Date(Date.now() - 100 * J) });
    await controlerInactiviteAdmins();
    const r = await send(dir, "patch", `/api/users/${delegue._id}/toggle`);
    expect(r.status).toBe(200);
    const again = await controlerInactiviteAdmins();
    expect(again.suspendus).toHaveLength(0);
  });
});

describe("Changement de rôle : chaque refus est tracé (2026-12-01)", () => {
  it("un refus est écrit au journal avec son code et son message ; une promotion réussie n'en écrit pas", async () => {
    const support = await adminPoste("support");
    const cible = await createUser({ role: "client" });
    const refus = await send(support, "patch", `/api/users/${cible._id}/role`, { role: "admin" });
    expect(refus.status).toBe(403);
    const trace = await AuditLog.findOne({ action: "user.role_change.refus", resourceId: String(cible._id) }).lean();
    expect(trace.success).toBe(false);
    expect(trace.errorMessage).toMatch(/^403 /);
    expect(String(trace.userId)).toBe(String(support._id));

    const d = await direction();
    const ok = await send(d, "patch", `/api/users/${cible._id}/role`, { role: "admin" });
    expect(ok.status).toBe(200);
    expect(ok.body.user.role).toBe("admin");
    expect(ok.body.user.adminScope).toEqual([]);
    expect(await AuditLog.countDocuments({ action: "user.role_change.refus" })).toBe(1);
  });
});
