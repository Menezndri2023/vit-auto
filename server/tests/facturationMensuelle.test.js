import { describe, it, expect, afterEach } from "vitest";
import { moisClos, genererFacturesEchues } from "../services/finance/facturationMensuelle.js";
import Booking from "../models/Booking.js";
import Invoice from "../models/Invoice.js";
import { createUser, createVehicleDoc } from "./helpers/fixtures.js";

// Génération automatique des factures du mois écoulé (2026-12-08) : la MÊME
// fonction que le bouton de l'administration, déclenchée au réveil de
// l'instance puis toutes les 6 h. Ce qui compte : rien ne change aux montants,
// et une seconde passe ne refait rien.

const reservationFacturable = (vehicle, { year, month, commissionAmount = 2000 }) => Booking.create({
  type: "location",
  clientInfo: { firstName: "Client", lastName: "Test", email: "client@vitauto-fixtures.fr", passportNumber: "P1234567" },
  vehicle: vehicle._id,
  status: "completed",
  invoiced: false,
  paidAt: new Date(year, month - 1, 15),
  montantTotal: 100000,
  commissionRate: 0.02,
  commissionAmount,
  devise: "MAD",
});

afterEach(() => { delete process.env.FACTURATION_MENSUELLE_AUTO; });

describe("Mois clos à facturer", () => {
  it("le mois écoulé et le précédent, y compris au passage de l'année", () => {
    expect(moisClos(new Date("2026-12-08T10:00:00Z"))).toEqual([{ month: 10, year: 2026 }, { month: 11, year: 2026 }]);
    expect(moisClos(new Date("2027-01-01T03:00:00Z"))).toEqual([{ month: 11, year: 2026 }, { month: 12, year: 2026 }]);
    expect(moisClos(new Date("2027-02-20T03:00:00Z"))).toEqual([{ month: 12, year: 2026 }, { month: 1, year: 2027 }]);
  });
});

describe("Génération automatique", () => {
  it("émet les factures des mois clos, montants inchangés, et ne refait rien au passage suivant", async () => {
    const partner = await createUser({ role: "partenaire" });
    const vehicle = await createVehicleDoc({ owner: partner._id });
    await reservationFacturable(vehicle, { year: 2026, month: 11, commissionAmount: 2000 });
    await reservationFacturable(vehicle, { year: 2026, month: 11, commissionAmount: 3000 });
    await reservationFacturable(vehicle, { year: 2026, month: 10, commissionAmount: 1500 });
    // Mois en cours : pas encore clos, jamais facturé.
    const enCours = await reservationFacturable(vehicle, { year: 2026, month: 12, commissionAmount: 9999 });

    const premier = await genererFacturesEchues(new Date("2026-12-08T10:00:00Z"));
    expect(premier.generated).toBe(2);
    const factures = await Invoice.find({ partner: partner._id }).sort({ month: 1 }).lean();
    expect(factures.map((f) => [f.month, f.year, f.totalCommission, f.devise])).toEqual([[10, 2026, 1500, "MAD"], [11, 2026, 5000, "MAD"]]);
    expect((await Booking.findById(enCours._id).lean()).invoiced).toBe(false);

    const second = await genererFacturesEchues(new Date("2026-12-08T16:00:00Z"));
    expect(second.generated).toBe(0);
    expect(await Invoice.countDocuments({ partner: partner._id })).toBe(2);
  });

  it("se coupe sans redéploiement (FACTURATION_MENSUELLE_AUTO=false)", async () => {
    process.env.FACTURATION_MENSUELLE_AUTO = "false";
    const partner = await createUser({ role: "partenaire" });
    const vehicle = await createVehicleDoc({ owner: partner._id });
    await reservationFacturable(vehicle, { year: 2026, month: 11 });
    const r = await genererFacturesEchues(new Date("2026-12-08T10:00:00Z"));
    expect(r.desactive).toBe(true);
    expect(await Invoice.countDocuments({})).toBe(0);
  });
});
