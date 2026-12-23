import { describe, it, expect, vi, beforeEach } from "vitest";

// Import-export (exploitant, 23/12/2026) : la promesse « réservé 72 h » est
// appliquée. Une réservation non confirmée par le fournisseur dans les 72 h
// expire ; acheteur et exportateur prévenus (application + e-mail + WhatsApp).
const envois = [];
const avisPartenaire = [];
vi.mock("../queue/index.js", async (importOriginal) => {
  const orig = await importOriginal();
  return {
    ...orig,
    enqueue: vi.fn(async (file, nom, data) => { envois.push({ file, nom, data }); }),
    dispatch: { ...orig.dispatch, nouvelleDemandePartenaire: vi.fn(async (id, d) => { avisPartenaire.push({ id: String(id), ...d }); }), pushNotification: vi.fn(async () => {}) },
  };
});

const { expirerReservationsIE, DELAI_RESERVATION_IE_HEURES } = await import("../services/expirationReservationsIE.js");
const { default: IETransaction } = await import("../models/IETransaction.js");
const { default: Notification } = await import("../models/Notification.js");
const { createUser, createListing, createIETransaction } = await import("./helpers/fixtures.js");

const H = 3600 * 1000;
const ilYA = (h) => new Date(Date.now() - h * H);

let n = 0;
async function reservation({ status = "reserved", expireIlYA = 1, directPurchase = false } = {}) {
  n += 1;
  const partner = await createUser({ role: "partenaire", phone: `+2126000001${String(n).padStart(2, "0")}` });
  const client = await createUser({ role: "client", phone: `+2126000002${String(n).padStart(2, "0")}`, firstName: "Salma" });
  const listing = await createListing({ partner: partner._id, title: "Hilux 2021 Dubaï" });
  return createIETransaction({ listing: listing._id, partner: partner._id, client: client._id, status, directPurchase, reservationExpires: ilYA(expireIlYA) });
}

describe("Expiration des réservations import-export", () => {
  beforeEach(() => { envois.length = 0; avisPartenaire.length = 0; });

  it("délai : 72 h, comme annoncé à l'acheteur", () => {
    expect(DELAI_RESERVATION_IE_HEURES).toBe(72);
  });

  it("réservation échue : annulée, motif tracé, acheteur et exportateur prévenus sur les 3 canaux", async () => {
    const tx = await reservation();
    const r = await expirerReservationsIE();
    expect(r.expirees).toBe(1);
    const apres = await IETransaction.findById(tx._id).lean();
    expect(apres.status).toBe("cancelled");
    expect(apres.statusHistory.at(-1).note).toMatch(/pas confirmée dans les 72 heures/);

    const nClient = await Notification.findOne({ user: tx.client }).lean();
    expect(nClient).toMatchObject({ type: "ie_reservation", titre: "Réservation expirée", lien: `/import-export/transaction/${tx._id}` });
    expect(nClient.message).toContain("« Hilux 2021 Dubaï »");
    const nPart = await Notification.findOne({ user: tx.partner }).lean();
    expect(nPart.message).toMatch(/vous ne l'avez pas confirmée dans les 72 heures/);

    const wa = envois.find((e) => e.nom === "ie_reservation_expiree_wa");
    expect(wa.data.template).toBe("suivi_demande_client");
    expect(wa.data.to).toMatch(/^\+2126000002\d\d$/);
    expect(wa.data.components[1].parameters[0].text).toBe(`import-export/transaction/${tx._id}`);
    expect(avisPartenaire).toEqual([expect.objectContaining({ id: String(tx.partner), demande: "un avis d'expiration de réservation" })]);
    // Le filet e-mail des notifications « transaction » part pour les deux.
    await new Promise((r2) => setTimeout(r2, 200));
    expect(envois.filter((e) => e.nom === "generic_notification_email").length).toBe(2);
  });

  it("idempotent : un second passage ne renvoie rien", async () => {
    await reservation();
    await expirerReservationsIE();
    const avant = await Notification.countDocuments();
    expect((await expirerReservationsIE()).expirees).toBe(0);
    expect(await Notification.countDocuments()).toBe(avant);
  });

  it("jamais : avant l'échéance, après confirmation, ni pour un achat direct", async () => {
    const pasEncore = await reservation({ expireIlYA: -5 });
    const confirmee = await reservation({ status: "confirmed" });
    const direct = await reservation({ directPurchase: true });
    expect((await expirerReservationsIE()).expirees).toBe(0);
    for (const t of [pasEncore, confirmee, direct]) {
      expect((await IETransaction.findById(t._id).lean()).status).not.toBe("cancelled");
    }
  });
});
