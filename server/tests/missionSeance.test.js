import { describe, it, expect } from "vitest";
import crypto from "crypto";
import Booking from "../models/Booking.js";
import MissionSeance from "../models/MissionSeance.js";
import { emettreLienMission, lireMissionParLien, billetSeanceParLien } from "../controllers/bookingController.js";
import { createUser, createActivityDoc } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// ── Lien de séance du guide / moniteur (lot Loisirs, 24/12/2026) ────────────
// Le lien couvre une séance (activité + date), montre les participants sans
// coordonnées et valide uniquement les billets de CETTE séance.
const H = 3600 * 1000;
const billet = () => ({ jeton: crypto.randomBytes(32).toString("hex"), emisLe: new Date(), scanneLe: null, scannePar: null, refus: 0 });

const appel = async (handler, { user = null, params = {}, body = {} } = {}) => {
  const { req, res } = mockReqRes({ user, params, body });
  await handler(req, res);
  return res;
};
const jetonDe = (lien) => lien.split("/mission/")[1];

async function seance({ dans = 3 * H } = {}) {
  const gerant = await createUser({ role: "partenaire", entityType: "entreprise", partnerActivity: "loisirs" });
  const client = await createUser({ role: "client", emailVerified: true });
  const activite = await createActivityDoc({ owner: gerant._id, title: "Plongée découverte", durationMinutes: 90, pointRendezVous: "Port de plaisance, ponton B" });
  const autreActivite = await createActivityDoc({ owner: gerant._id, title: "Quad" });
  const date = new Date(Date.now() + dans);
  const resa = (extra) => Booking.create({
    type: "activite", activity: activite._id, client: client._id, status: "confirmed", adminValidation: { status: "approved" },
    montantTotal: 400, devise: "MAD", reference: `A-${Math.random().toString(36).slice(2, 8)}`,
    clientInfo: { firstName: "Salma", lastName: "Idrissi", email: "salma.client@example.test", phone: "+212600000001" },
    ...extra, activite: { date, participants: 2, ...(extra?.activite || {}) },
  });
  const a = await resa({ activite: { billet: billet() } });
  const b = await resa({ clientInfo: { firstName: "Yanis", lastName: "Berrada", email: "yanis@example.test", phone: "+212600000002" }, activite: { participants: 3 } });
  const enAttente = await resa({ status: "pending" });
  const annulee = await resa({ status: "cancelled", activite: { billet: billet() } });
  const autreDate = await resa({ activite: { date: new Date(date.getTime() + 24 * H), billet: billet() } });
  const autreSeance = await Booking.create({
    type: "activite", activity: autreActivite._id, client: client._id, status: "confirmed", adminValidation: { status: "approved" },
    montantTotal: 100, devise: "MAD", reference: "A-autre", clientInfo: { firstName: "X", lastName: "Y", email: "x@example.test", phone: "+212600000009" }, activite: { date, billet: billet() },
  });
  return { gerant, client, activite, date, a, b, enAttente, annulee, autreDate, autreSeance };
}

describe("Lien de séance — émission par le gérant", () => {
  it("exige une réservation acceptée et le propriétaire de l'activité", async () => {
    const { gerant, client, enAttente, a } = await seance();
    const attente = await appel(emettreLienMission, { user: gerant, params: { id: String(enAttente._id) } });
    expect(attente.statusCode).toBe(409);
    expect(attente.body.code).toBe("STATUT_LIEN");
    const intrus = await appel(emettreLienMission, { user: client, params: { id: String(a._id) } });
    expect(intrus.statusCode).toBe(403);
    const r = await appel(emettreLienMission, { user: gerant, params: { id: String(a._id) }, body: { intervenant: "  Nadia  " } });
    expect(r.statusCode).toBe(200);
    expect(r.body.lien).toMatch(/\/mission\/[A-Za-z0-9_-]{43}$/);
    expect(r.body.message).toContain("Bonjour Nadia");
    expect(r.body.message).toContain("Plongée découverte");
    expect(r.body.telephone).toBeNull();
    const audit = (await Booking.findById(a._id)).auditTrail.map((x) => x.action);
    expect(audit).toContain("lien_seance_emis");
  });

  it("une seule fiche par séance : recréer depuis une autre réservation désactive l'ancien lien", async () => {
    const { gerant, a, b } = await seance();
    const premier = jetonDe((await appel(emettreLienMission, { user: gerant, params: { id: String(a._id) } })).body.lien);
    const second = jetonDe((await appel(emettreLienMission, { user: gerant, params: { id: String(b._id) } })).body.lien);
    expect(second).not.toBe(premier);
    expect(await MissionSeance.countDocuments({})).toBe(1);
    expect((await appel(lireMissionParLien, { params: { jeton: premier } })).statusCode).toBe(404);
    expect((await appel(lireMissionParLien, { params: { jeton: second } })).statusCode).toBe(200);
  });

  it("refuse une séance passée, et le lien d'une séance passée n'ouvre plus rien", async () => {
    const { gerant, a, activite, date } = await seance({ dans: -3 * 24 * H });
    const r = await appel(emettreLienMission, { user: gerant, params: { id: String(a._id) } });
    expect(r.statusCode).toBe(409);
    const jeton = crypto.randomBytes(32).toString("base64url");
    await MissionSeance.create({ activity: activite._id, owner: gerant._id, date, jeton });
    expect((await appel(lireMissionParLien, { params: { jeton } })).statusCode).toBe(404);
  });
});

describe("Lien de séance — vue du guide et billets", () => {
  it("liste les participants acceptés de la séance, sans coordonnées ni montant", async () => {
    const { gerant, a } = await seance();
    const jeton = jetonDe((await appel(emettreLienMission, { user: gerant, params: { id: String(a._id) }, body: { intervenant: "Nadia" } })).body.lien);
    const r = await appel(lireMissionParLien, { params: { jeton } });
    expect(r.statusCode).toBe(200);
    expect(r.body.type).toBe("seance");
    expect(r.body.intervenant).toBe("Nadia");
    expect(r.body.activite).toBe("Plongée découverte");
    expect(r.body.rendezVous).toBe("Port de plaisance, ponton B");
    expect(r.body.dureeMinutes).toBe(90);
    expect(r.body.participants.map((p) => p.client).sort()).toEqual(["Salma I.", "Yanis B."]);
    expect(r.body.totalPersonnes).toBe(5);
    expect(r.body.personnesPresentes).toBe(0);
    const brut = JSON.stringify(r.body);
    for (const interdit of ["+2126", "@example.test", "Idrissi", "400", "MAD"]) expect(brut).not.toContain(interdit);
  });

  it("valide un billet de la séance une seule fois, refuse les autres séances et les réservations annulées", async () => {
    const { gerant, a, annulee, autreDate, autreSeance } = await seance();
    const jeton = jetonDe((await appel(emettreLienMission, { user: gerant, params: { id: String(a._id) }, body: { intervenant: "Nadia" } })).body.lien);
    const scan = (b) => appel(billetSeanceParLien, { params: { jeton }, body: { jeton: b.activite.billet.jeton } });

    for (const ailleurs of [autreDate, autreSeance]) {
      const r = await scan(ailleurs);
      expect(r.statusCode).toBe(403);
      expect(r.body.code).toBe("AUTRE_SEANCE");
    }
    expect((await scan(annulee)).statusCode).toBe(409);
    expect((await appel(billetSeanceParLien, { params: { jeton }, body: { jeton: "pas-un-billet" } })).statusCode).toBe(400);

    const ok = await scan(a);
    expect(ok.statusCode).toBe(200);
    expect(ok.body).toMatchObject({ valide: true, client: "Salma I.", activite: "Plongée découverte", participants: 2 });
    const apres = await Booking.findById(a._id);
    expect(apres.activite.billet.scanneLe).toBeTruthy();
    expect(String(apres.activite.billet.scannePar)).toBe(String(gerant._id));
    const trace = apres.auditTrail.find((x) => x.action === "billet_scanne");
    expect(trace.source).toBe("MISSION");
    expect(trace.metadata).toEqual({ intervenant: "Nadia" });

    const encore = await scan(a);
    expect(encore.statusCode).toBe(409);
    expect(encore.body.code).toBe("DEJA_PRESENTE");
    expect((await Booking.findById(a._id)).activite.billet.refus).toBe(1);

    const vue = await appel(lireMissionParLien, { params: { jeton } });
    const salma = vue.body.participants.find((p) => p.client === "Salma I.");
    expect(salma.present).toBe(true);
    expect(vue.body.personnesPresentes).toBe(2);
  });

  it("un jeton de séance inconnu ou un lien recréé ne valide rien", async () => {
    const { gerant, a, b } = await seance();
    const ancien = jetonDe((await appel(emettreLienMission, { user: gerant, params: { id: String(a._id) } })).body.lien);
    await appel(emettreLienMission, { user: gerant, params: { id: String(b._id) } });
    const r = await appel(billetSeanceParLien, { params: { jeton: ancien }, body: { jeton: a.activite.billet.jeton } });
    expect(r.statusCode).toBe(404);
    expect((await Booking.findById(a._id)).activite.billet.scanneLe).toBeNull();
  });
});
