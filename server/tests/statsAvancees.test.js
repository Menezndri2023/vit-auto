import { describe, it, expect, vi } from "vitest";
import { EventEmitter } from "node:events";
import { calculerStatsAvancees, mediane } from "../services/statsAvancees.js";
import { journaliserModeration } from "../middleware/auditLog.js";
import Booking from "../models/Booking.js";
import Driver from "../models/Driver.js";
import AuditLog from "../models/AuditLog.js";
import { createUser, createDriverDoc, createVehicleDoc } from "./helpers/fixtures.js";

// Lot 4 (2026-12-10) : statistiques avancées de la Direction.

const IL = (h) => new Date(Date.now() - h * 3600e3);
const resa = (extra) => Booking.create({ clientInfo: { firstName: "A", lastName: "B", email: "a@client.test" }, ...extra });

describe("Statistiques avancées — Direction", () => {
  it("conversion par pays × secteur : demandes, acceptées, finalisées, annulées, délai médian de réponse", async () => {
    const client = await createUser({ role: "client", email: "vrai.client@exemple.ma" });
    const chauffeurMA = await createDriverDoc({ country: "MA" });
    const voitureFR = await createVehicleDoc({ country: "FR" });
    await resa({ type: "chauffeur", driver: chauffeurMA._id, client: client._id, status: "completed", partnerNotifiedAt: IL(10), partnerRespondedAt: IL(9.5) });
    await resa({ type: "chauffeur", driver: chauffeurMA._id, client: client._id, status: "confirmed", partnerNotifiedAt: IL(5), partnerRespondedAt: IL(4.5) });
    await resa({ type: "chauffeur", driver: chauffeurMA._id, client: client._id, status: "cancelled" });
    await resa({ type: "chauffeur", driver: chauffeurMA._id, client: client._id, status: "pending" });
    await resa({ type: "location", vehicle: voitureFR._id, client: client._id, status: "completed" });

    const { conversion } = await calculerStatsAvancees();
    const ma = conversion.find((l) => l.pays === "MA" && l.secteur === "chauffeur");
    expect(ma).toMatchObject({ demandes: 4, acceptees: 2, finalisees: 1, annulees: 1, tauxAcceptation: 50, tauxFinalisation: 25, delaiReponseMedianMin: 30 });
    expect(conversion.find((l) => l.pays === "FR" && l.secteur === "location")).toMatchObject({ demandes: 1, finalisees: 1 });
  });

  it("décision de modération journalisée par la route, puis délai de validation chauffeur mesuré", async () => {
    const admin = await createUser({ role: "admin", firstName: "Nadia", lastName: "Ops" });
    const fiche = await createDriverDoc({ status: "pending" });
    await Driver.collection.updateOne({ _id: fiche._id }, { $set: { createdAt: IL(6) } });

    const res = new EventEmitter(); res.statusCode = 200;
    const next = vi.fn();
    journaliserModeration("Driver")({ user: admin, body: { status: "approved" }, params: { id: String(fiche._id) }, headers: {}, method: "PATCH" }, res, next);
    expect(next).toHaveBeenCalled();
    res.emit("finish");
    await vi.waitFor(async () => { if (!(await AuditLog.exists({ action: "moderation.decision", resourceId: String(fiche._id) }))) throw new Error("pas encore"); }, { timeout: 5000 });

    // Une réponse en erreur, ou un simple changement hors décision, n'est pas une décision.
    const res2 = new EventEmitter(); res2.statusCode = 400;
    journaliserModeration("Driver")({ user: admin, body: { status: "approved" }, params: { id: "x" }, headers: {} }, res2, () => {});
    res2.emit("finish");

    const { delaisAdmin, admins } = await calculerStatsAvancees();
    const ch = delaisAdmin.find((d) => d.cle === "chauffeurs");
    expect(ch.n).toBe(1);
    expect(ch.medianeH).toBeGreaterThanOrEqual(5.9);
    expect(ch.medianeH).toBeLessThanOrEqual(6.1);
    expect(delaisAdmin.find((d) => d.cle === "annonces")).toMatchObject({ n: 0, medianeH: null });
    expect(admins.find((a) => a.admin === "Nadia Ops")).toMatchObject({ actions: 1, principales: [{ action: "moderation.decision", n: 1 }] });
  });

  it("médiane : paire et impaire ; vide = indisponible (null), jamais 0", () => {
    expect(mediane([3, 1, 2])).toBe(2);
    expect(mediane([4, 1, 3, 2])).toBe(2.5);
    expect(mediane([])).toBeNull();
  });
});
