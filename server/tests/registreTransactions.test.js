import { describe, it, expect } from "vitest";
import Booking from "../models/Booking.js";
import SalesLead from "../models/SalesLead.js";
import IETransaction from "../models/IETransaction.js";
import DemandeLogistique from "../models/DemandeLogistique.js";
import CommissionLedger from "../models/CommissionLedger.js";
import SparePart from "../models/SparePart.js";
import { listerTransactions, syntheseTransactions } from "../services/registreTransactions.js";
import { statistiquesTransactions, exporterTransactions } from "../controllers/statistiquesController.js";
import { getPartnerStats } from "../controllers/bookingController.js";
import { volumesTermines } from "../controllers/usersController.js";
import { calculerDirection } from "../controllers/directionController.js";
import { createUser, createVehicleDoc, createActivityDoc, donnerPalier } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Registre unique des transactions (29/12/2026) : les mêmes vrais chiffres,
// tous services, pour l'administration, la Direction et les partenaires —
// chaque montant dans sa devise, jamais converti ni additionné entre devises.

const ilYA = (j) => new Date(Date.now() - j * 86_400_000);

async function semer() {
  const p = await createUser({ role: "partenaire" });                 // loueur + loisirs + pièces
  const autre = await createUser({ role: "partenaire" });
  const client = await createUser({ role: "client" });
  const testeur = await createUser({ role: "client", isTestAccount: true });
  const v = await createVehicleDoc({ owner: p._id });
  const act = await createActivityDoc({ owner: p._id });
  const piece = await SparePart.create({ owner: p._id, category: "FREINAGE", title: "Plaquettes avant", brand: "Bosch", reference: "0986", price: 38, priceEntered: 380, priceEntryCurrency: "MAD" });
  const vAutre = await createVehicleDoc({ owner: autre._id });
  const maintenant = new Date();
  const base = { client: client._id, createdAt: ilYA(3), updatedAt: maintenant, "adminValidation": { status: "approved" } };

  await Booking.collection.insertMany([
    // Prix final saisi (2 200) retenu plutôt que le total initial (2 400).
    { ...base, type: "location", status: "completed", vehicle: v._id, montantTotal: 2400, devise: "MAD", commissionAmount: 220, transaction: { finalAmount: 2200 } },
    { ...base, type: "activite", status: "completed", activity: act._id, montantTotal: 500, devise: "MAD", commissionAmount: 50 },
    { ...base, type: "piece", status: "completed", part: piece._id, montantTotal: 380, devise: "MAD" },
    { ...base, type: "location", status: "confirmed", vehicle: v._id, montantTotal: 900, devise: "MAD" },
    { ...base, type: "location", status: "cancelled", vehicle: v._id, montantTotal: 700, devise: "MAD" },
    { ...base, type: "location", status: "completed", vehicle: vAutre._id, montantTotal: 150, devise: "EUR" },
    // Compte de test : jamais compté.
    { ...base, client: testeur._id, type: "location", status: "completed", vehicle: v._id, montantTotal: 99999, devise: "MAD" },
    // Terminée il y a 400 jours : hors période de 30 jours.
    { ...base, type: "location", status: "completed", vehicle: v._id, montantTotal: 1000, devise: "MAD", createdAt: ilYA(410), updatedAt: ilYA(400) },
  ]);
  await SalesLead.collection.insertMany([
    { partner: p._id, client: { userId: client._id, firstName: "A", phone: "1" }, status: "SOLD", listingSnapshot: { title: "Dacia Duster" }, sale: { finalPrice: 150000, currency: "MAD", soldAt: ilYA(2) }, commission: { amount: 3000, devise: "MAD" }, createdAt: ilYA(20), updatedAt: maintenant },
    { partner: p._id, client: { userId: testeur._id, firstName: "T", phone: "2" }, status: "SOLD", sale: { finalPrice: 777777, currency: "MAD", soldAt: ilYA(2) }, createdAt: ilYA(5), updatedAt: maintenant },
    { partner: p._id, client: { userId: client._id, firstName: "A", phone: "1" }, status: "LOST", createdAt: ilYA(5), updatedAt: maintenant },
  ]);
  await IETransaction.collection.insertMany([
    // « funds_released » est une transaction finalisée, comme « completed ».
    { partner: autre._id, client: client._id, status: "funds_released", finalOffer: { totalAmount: 12000, currency: "EUR" }, payment: { commission: { amount: 240 } }, createdAt: ilYA(10), updatedAt: maintenant },
    { partner: autre._id, client: client._id, status: "shipped", finalOffer: { totalAmount: 50000, currency: "EUR" }, createdAt: ilYA(10), updatedAt: maintenant },
  ]);
  await DemandeLogistique.collection.insertMany([
    { client: client._id, statut: "cloturee", typeBesoin: "transport_vehicule", devisAccepte: { copie: { montant: 800, devise: "EUR" } }, jalons: { clotureeLe: ilYA(1) }, createdAt: ilYA(8), updatedAt: maintenant },
  ]);
  await CommissionLedger.create([
    { transactionType: "booking", transactionId: "a", type: "platform_fee", partnerId: p._id, grossAmount: 2200, commissionRate: 10, commissionAmount: 220, currency: "MAD", status: "pending" },
    { transactionType: "sale", transactionId: "b", type: "partner_direct", partnerId: p._id, grossAmount: 150000, commissionRate: 2, commissionAmount: 3000, currency: "MAD", status: "confirmed" },
    { transactionType: "import_export", transactionId: "c", type: "platform_fee", partnerId: autre._id, grossAmount: 12000, commissionRate: 2, commissionAmount: 240, currency: "EUR", status: "pending" },
    { transactionType: "booking", transactionId: "d", type: "platform_fee", partnerId: p._id, grossAmount: 500, commissionRate: 10, commissionAmount: 50, currency: "MAD", status: "cancelled" },
  ]);
  return { p, autre, client };
}

describe("registre unique des transactions", () => {
  it("tous services, chacun dans sa devise ; comptes de test exclus ; logistique déclarée à part", async () => {
    await semer();
    const s = syntheseTransactions(await listerTransactions({ depuis: ilYA(30) }));
    // 2 200 (prix final) + 500 + 380 + 150 000 = 153 080 DH ; 150 + 12 000 = 12 150 €.
    expect(s.volumeTermine).toEqual({ MAD: 153080, EUR: 12150 });
    expect(s.montantEnCours).toEqual({ EUR: 50000, MAD: 900 });
    expect(s.logistiqueDeclaree).toEqual({ EUR: 800 });
    expect(s.panierMoyen).toEqual({ MAD: 38270, EUR: 6075 });
    expect(s.parStatut).toEqual({ en_cours: 2, terminee: 7, annulee: 2, litige: 0 });
    expect(s.parService.loisirs).toMatchObject({ terminees: 1, volume: { MAD: 500 } });
    expect(s.parService.pieces).toMatchObject({ terminees: 1, volume: { MAD: 380 } });
    expect(s.parService.vente).toMatchObject({ terminees: 1, annulees: 1, volume: { MAD: 150000 } });
    expect(s.parService.import_export).toMatchObject({ terminees: 1, enCours: 1, volume: { EUR: 12000 } });
  });

  it("les revenus de l'administration et la Direction lisent les mêmes chiffres", async () => {
    await semer();
    const tout = await volumesTermines();
    const somme = (d) => tout.filter((t) => t.devise === d).reduce((a, t) => a + t.montant, 0);
    expect(somme("MAD")).toBe(153080 + 1000);                               // + la location terminée il y a 400 jours
    expect(somme("EUR")).toBe(12150);
    const d = await calculerDirection({ depuis: ilYA(30), jusqua: new Date() });
    expect(d.volumeAffaires.reservations).toEqual({ MAD: 3080, EUR: 150 });
    expect(d.volumeAffaires.ventes).toEqual({ MAD: 150000 });               // la vente du compte de test n'est pas comptée
    expect(d.volumeAffaires.trade).toEqual({ EUR: 12000 });
    expect(d.transactionsFinalisees).toMatchObject({ reservations: 4, ventes: 1, trade: 1 });
  });

  it("un partenaire loisirs et pièces voit ses commandes dans ses statistiques", async () => {
    const { p } = await semer();
    const m = mockReqRes({ user: p });
    await getPartnerStats(m.req, m.res);
    expect(m.res.body.completed).toBe(4);                                   // location, loisirs, pièce, et l'ancienne location
    expect(m.res.body.parDevise.find((x) => x.devise === "MAD").revenue).toBe(2200 + 500 + 380 + 1000);
  });

  it("/stats : la plateforme pour l'administration, ses chiffres pour un partenaire, détail selon la formule", async () => {
    const { p } = await semer();
    const admin = await createUser({ role: "admin" });
    const a = mockReqRes({ user: admin, query: { jours: "30" } });
    await statistiquesTransactions(a.req, a.res);
    expect(a.res.body.portee).toBe("plateforme");
    expect(a.res.body.volumeTermine).toEqual({ MAD: 153080, EUR: 12150 });
    expect(a.res.body.commissions.total).toEqual({ MAD: 3220, EUR: 240 });  // registre, hors annulée
    expect(a.res.body.parMois).toHaveLength(6);

    const libre = mockReqRes({ user: p, query: { jours: "30" } });
    await statistiquesTransactions(libre.req, libre.res);
    expect(libre.res.body.portee).toBe("partenaire");
    expect(libre.res.body.volumeTermine).toEqual({ MAD: 153080 });          // ni l'EUR d'un autre partenaire, ni l'import-export
    expect(libre.res.body.commissions.total).toEqual({ MAD: 3220 });
    expect(libre.res.body.detailVerrouille).toBeTruthy();                   // formule gratuite : totaux oui, détail non
    expect(libre.res.body.parMois).toBeNull();

    await donnerPalier(p, "business");
    const pro = mockReqRes({ user: p, query: { jours: "30" } });
    await statistiquesTransactions(pro.req, pro.res);
    expect(pro.res.body.detailVerrouille).toBeNull();
    expect(pro.res.body.classement).toContainEqual(expect.objectContaining({ service: "vente", libelle: "Dacia Duster", volume: { MAD: 150000 } }));

    const c = mockReqRes({ user: await createUser({ role: "client" }) });
    await statistiquesTransactions(c.req, c.res);
    expect(c.res.statusCode).toBe(403);
  });

  it("export CSV du registre : toutes les transactions, chaque montant dans sa devise, jamais converti", async () => {
    const { p, client } = await semer();
    await client.updateOne({ lastName: "=HYPERLINK(\"x\")" });         // injection de formule neutralisée
    const admin = await createUser({ role: "admin" });
    const a = mockReqRes({ user: admin, query: { jours: "30" } });
    await exporterTransactions(a.req, a.res);
    expect(a.res.statusCode).toBe(200);
    const csv = String(a.res.body).replace(/^\uFEFF/, "");
    const [entete, ...lignes] = csv.split("\n");
    expect(entete).toContain("Montant,Devise,Commission VIT AUTO");
    expect(entete).toContain("E-mail du partenaire");
    // 11 transactions sur 30 jours : 6 réservations, 2 ventes, 2 import-export, 1 logistique.
    expect(lignes).toHaveLength(11);
    expect(csv).not.toContain("99999");
    expect(csv).not.toContain("777777");
    expect(lignes.find((l) => l.includes("Dacia Duster"))).toMatch(/Vente,,Dacia Duster,Terminée,150000,MAD,3000/);
    expect(lignes.find((l) => l.includes("12000"))).toMatch(/Import-export,.*,Terminée,12000,EUR,240/);
    expect(lignes.find((l) => l.includes("Logistique"))).toMatch(/Terminée,800,EUR,/);
    expect(lignes.find((l) => l.includes(",2200,"))).toMatch(/Location,.*Terminée,2200,MAD,220/);
    expect(csv).not.toMatch(/,=HYPERLINK/);

    // Un partenaire n'exporte que ses transactions, sans les e-mails de ses clients.
    const m = mockReqRes({ user: p, query: {} });
    await exporterTransactions(m.req, m.res);
    const sienne = String(m.res.body);
    expect(sienne).not.toContain("E-mail");
    expect(sienne).not.toContain("12000");
    expect(sienne).toContain("Dacia Duster");

    const c = mockReqRes({ user: client, query: {} });
    await exporterTransactions(c.req, c.res);
    expect(c.res.statusCode).toBe(403);
  });
});
