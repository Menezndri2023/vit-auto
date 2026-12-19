import { describe, it, expect } from "vitest";
import Booking from "../models/Booking.js";
import SalesLead from "../models/SalesLead.js";
import IETransaction from "../models/IETransaction.js";
import { getAdminStats, volumesTermines } from "../controllers/usersController.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Décision de l'exploitant (19/12/2026) : les revenus du tableau de bord admin
// comptent les commandes TERMINÉES de tous les services, payées ou non sur la
// plateforme (le client règle le partenaire en direct). Par devise, sans
// conversion. Avant : filtre isPaid → 0 DH avec des commandes terminées.

const maintenant = new Date();
const ilYA = (jours) => new Date(Date.now() - jours * 86400000);

async function semer() {
  await Booking.collection.insertMany([
    { type: "location", status: "completed", isPaid: false, montantTotal: 2400, devise: "MAD", updatedAt: maintenant },
    { type: "chauffeur", status: "completed", montantTotal: 600, devise: "MAD", updatedAt: maintenant },
    { type: "activite", status: "completed", montantTotal: 300, devise: "EUR", updatedAt: maintenant },
    { type: "location", status: "confirmed", isPaid: true, montantTotal: 9999, devise: "MAD", updatedAt: maintenant },
    { type: "location", status: "cancelled", montantTotal: 7777, devise: "MAD", updatedAt: maintenant },
  ]);
  await SalesLead.collection.insertMany([
    { status: "SOLD", sale: { finalPrice: 150000, currency: "MAD", soldAt: ilYA(400) } },
    { status: "NEGOTIATION", sale: { finalPrice: 99000, currency: "MAD" } },
  ]);
  await IETransaction.collection.insertMany([
    { status: "completed", finalOffer: { totalAmount: 12000, currency: "EUR" }, updatedAt: maintenant },
    { status: "shipped", finalOffer: { totalAmount: 50000, currency: "EUR" }, updatedAt: maintenant },
  ]);
}

describe("revenus admin = commandes terminées, tous services", () => {
  it("volumesTermines ne garde que les commandes terminées, chacune dans sa devise", async () => {
    await semer();
    const t = await volumesTermines();
    expect(t.map((x) => [x.devise, x.montant]).sort()).toEqual([
      ["EUR", 12000], ["EUR", 300], ["MAD", 150000], ["MAD", 2400], ["MAD", 600],
    ].sort());
  });

  it("getAdminStats : total et mois par devise, jamais additionnés", async () => {
    await semer();
    const { req, res } = mockReqRes({ query: {} });
    await getAdminStats(req, res);
    const parDevise = Object.fromEntries(res.body.revenue.parDevise.map((e) => [e.devise, e]));
    expect(parDevise.MAD).toMatchObject({ total: 153000, thisMonth: 3000, count: 3 });
    expect(parDevise.EUR).toMatchObject({ total: 12300, thisMonth: 12300, count: 2 });
    expect(res.body.revenue.devise).toBe("MAD");
    expect(res.body.revenue.total).toBe(153000);
  });
});
