import { describe, it, expect } from "vitest";
import { traiterClotures, repondreClient, codeRemisePourClient, confirmerRemise } from "../services/controle/controleCommercial.js";
import { getMyBookings, getPartnerBookings } from "../controllers/bookingController.js";
import Booking from "../models/Booking.js";
import CommissionLedger from "../models/CommissionLedger.js";
import { createUser, createDriverDoc } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";
import { sansGrilleGratuite } from "./helpers/grilleStandard.js";

// Grille standard : depuis le 26/12/2026, un compte sans offre ni abonnement
// paie la grille gratuit (tests/helpers/grilleStandard.js).
sansGrilleGratuite();

// Pôle chauffeur (audit 2026-11-30, demande de l'exploitant) : le contrôle
// VIT AUTO s'applique à une mission de chauffeur comme à une location —
// clôture forcée, code de remise, coordonnées retenues avant acceptation.
const H = 3600 * 1000;
const clientInfo = { firstName: "Sara", lastName: "B", email: "sara@vitauto-fixtures.fr", phone: "+212600000555", passportNumber: "P7654321" };

async function mission({ finDans = -30 * H, status = "confirmed" } = {}) {
  const partenaire = await createUser({ role: "partenaire" });
  const client = await createUser({ role: "client", emailVerified: true });
  const d = await createDriverDoc({ owner: partenaire._id, phone: "+212699000111" });
  const fin = new Date(Date.now() + finDans);
  const b = await Booking.create({
    type: "chauffeur", driver: d._id, client: client._id, status, adminValidation: { status: "approved" },
    clientInfo, montantTotal: 120, devise: "USD", reference: `C-${Math.random().toString(36).slice(2, 8)}`,
    chauffeur: { date: new Date(fin.getTime() - 8 * H), dateFin: fin, heures: 8, unite: "journee" },
  });
  return { partenaire, client, d, b };
}

describe("Contrôle — pôle chauffeur", () => {
  it("mission terminée, client « oui », chauffeur muet 72 h → clôturée sur le montant réservé, commission inscrite", async () => {
    const { client, b } = await mission();
    expect((await traiterClotures(new Date())).demandes).toBe(1);
    expect((await repondreClient({ bookingId: b._id, user: client, aEuLieu: true })).statut).toBe(200);
    const bilan = await traiterClotures(new Date(Date.now() + 73 * H));
    expect(bilan.cloturesDefaut).toBe(1);
    const apres = await Booking.findById(b._id).lean();
    expect(apres.status).toBe("completed");
    // Grille officielle (2026-10-30) : chauffeurs 10 %.
    expect(apres.commissionAmount).toBeCloseTo(12, 1);
    await new Promise((x) => setTimeout(x, 50));
    expect(await CommissionLedger.countDocuments({ transactionId: String(b._id) })).toBeGreaterThan(0);
  });

  it("mission pas encore finie : aucune demande de clôture", async () => {
    await mission({ finDans: 5 * H });
    expect((await traiterClotures(new Date())).demandes).toBe(0);
  });

  it("code de remise : donné au client, saisi par le chauffeur propriétaire, refusé à un autre", async () => {
    const { partenaire, client, b } = await mission({ finDans: 10 * H });
    const c = await codeRemisePourClient({ bookingId: b._id, user: client });
    expect(c.code).toMatch(/^\d{6}$/);
    const intrus = await createUser({ role: "partenaire" });
    expect((await confirmerRemise({ bookingId: b._id, user: intrus, code: c.code })).statut).toBe(403);
    expect((await confirmerRemise({ bookingId: b._id, user: partenaire, code: c.code })).statut).toBe(200);
  });

  it("demande en attente : le client ne voit pas le numéro du chauffeur, le chauffeur ne voit pas celui du client", async () => {
    const { partenaire, client, b } = await mission({ finDans: 48 * H, status: "pending" });
    let x = mockReqRes({ user: client, query: {} });
    await getMyBookings(x.req, x.res);
    let vue = x.res.body.bookings.find((y) => String(y._id) === String(b._id));
    expect(vue.driver.phone ?? null).toBeNull();
    x = mockReqRes({ user: partenaire, query: {} });
    await getPartnerBookings(x.req, x.res);
    vue = x.res.body.bookings.find((y) => String(y._id) === String(b._id));
    expect(vue.clientInfo.phone).toBeNull();

    await Booking.updateOne({ _id: b._id }, { status: "confirmed" });
    x = mockReqRes({ user: client, query: {} });
    await getMyBookings(x.req, x.res);
    vue = x.res.body.bookings.find((y) => String(y._id) === String(b._id));
    expect(vue.driver.phone).toBe("+212699000111");
  });
});
