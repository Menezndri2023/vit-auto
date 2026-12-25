import { describe, it, expect } from "vitest";
import Booking from "../models/Booking.js";
import SparePart from "../models/SparePart.js";
import Notification from "../models/Notification.js";
import {
  emettreLienMission, lireMissionParLien, avancerMissionParLien, positionMissionParLien,
  remiseMissionParLien, lireCodeRemise,
} from "../controllers/bookingController.js";
import { createUser } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// ── Lot Pièces (25/12/2026) : le préparateur / livreur d'une commande ───────
// Commande livrée localement : lien sans compte (étapes, GPS, remise contre le
// code du client). Commande internationale ou en import : pas de lien.
const clientInfo = { firstName: "Salma", lastName: "Idrissi", email: "salma.client@example.test", phone: "+212600000001" };

const appel = async (handler, { user = null, params = {}, body = {} } = {}) => {
  const { req, res } = mockReqRes({ user, params, body });
  await handler(req, res);
  return res;
};

async function commande({ status = "confirmed", international = false, saleMode = "direct" } = {}) {
  const vendeur = await createUser({ role: "partenaire", entityType: "entreprise", partnerActivity: "pieces" });
  const client = await createUser({ role: "client", emailVerified: true });
  const part = await SparePart.create({ owner: vendeur._id, category: "FREINAGE", title: "Plaquettes avant", brand: "Bosch", reference: "0986", price: 380, currency: "MAD", country: "MA", status: "approved" });
  const b = await Booking.create({
    type: "piece", part: part._id, client: client._id, status, adminValidation: { status: "approved" },
    clientInfo, montantTotal: 790, devise: "MAD", reference: `P-${Math.random().toString(36).slice(2, 8)}`,
    piece: { quantity: 2, unitPrice: 380, saleMode, international,
      delivery: { address: "12 rue Ibn Sina", ville: "Rabat", country: "MA", lat: 34.0, lng: -6.83, instructions: "Sonner deux fois", fee: 30 } },
  });
  return { vendeur, client, part, b };
}
const lienDe = (user, b, body = {}) => appel(emettreLienMission, { user, params: { id: String(b._id) }, body });
const jetonDe = async (user, b, body) => (await lienDe(user, b, body)).body.lien.split("/mission/")[1];

describe("Pièces — le livreur suit la commande par un lien sans compte", () => {
  it("prépare → part livrer (GPS) → remet contre le code du client, sans coordonnées ni montant", async () => {
    const { vendeur, client, b } = await commande();
    const r = await lienDe(vendeur, b, { intervenant: "  Karim " });
    expect(r.statusCode).toBe(200);
    expect(r.body.message).toContain("Bonjour Karim");
    expect(r.body.message).toContain("Plaquettes avant");
    const jeton = r.body.lien.split("/mission/")[1];

    let vue = (await appel(lireMissionParLien, { params: { jeton } })).body;
    expect(vue).toMatchObject({
      type: "piece", intervenant: "Karim", piece: "Plaquettes avant", marque: "Bosch", referencePiece: "0986", quantite: 2,
      client: "Salma I.", adresse: "12 rue Ibn Sina, Rabat", instructions: "Sonner deux fois",
      action: { statut: "preparing", libelle: "Je prépare la commande" }, remiseAttendue: false,
    });
    expect(JSON.stringify(vue)).not.toContain("+212600000001");
    expect(JSON.stringify(vue)).not.toContain("salma.client");
    expect(JSON.stringify(vue)).not.toContain("790");

    // Remise impossible avant le départ ; étape sautée refusée.
    expect((await appel(remiseMissionParLien, { params: { jeton }, body: { code: "000000" } })).body.code).toBe("ETAPE_INVALIDE");
    expect((await appel(avancerMissionParLien, { params: { jeton }, body: { statut: "in_progress" } })).body.code).toBe("ETAPE_INVALIDE");

    expect((await appel(avancerMissionParLien, { params: { jeton }, body: { statut: "preparing" } })).statusCode).toBe(200);
    expect((await appel(avancerMissionParLien, { params: { jeton }, body: { statut: "in_progress" } })).statusCode).toBe(200);
    expect((await appel(positionMissionParLien, { params: { jeton }, body: { lat: 34.01, lng: -6.84 } })).statusCode).toBe(200);
    vue = (await appel(lireMissionParLien, { params: { jeton } })).body;
    expect(vue).toMatchObject({ enRoute: true, remiseAttendue: true, action: null });
    const notif = await Notification.findOne({ user: client._id, titre: "🚚 Commande en route" }).lean();
    expect(notif?.message).toContain(b.reference);

    const code = (await appel(lireCodeRemise, { user: client, params: { id: String(b._id) } })).body.code;
    expect(code).toMatch(/^\d{6}$/);
    const faux = code === "123456" ? "654321" : "123456";
    expect((await appel(remiseMissionParLien, { params: { jeton }, body: { code: faux } })).body.code).toBe("CODE_REMISE");
    expect((await appel(remiseMissionParLien, { params: { jeton }, body: { code } })).statusCode).toBe(200);

    const apres = await Booking.findById(b._id).lean();
    expect(apres.status).toBe("waiting_client_validation");
    expect(apres.controle.remiseConfirmeeLe).toBeTruthy();
    expect(apres.piece.tracking.deliveredAt).toBeTruthy();
    expect(apres.suiviLivraison?.position?.lat ?? null).toBeNull();
    expect(apres.auditTrail.some((a) => a.action === "remise_code_confirme" && a.source === "MISSION")).toBe(true);
    vue = (await appel(lireMissionParLien, { params: { jeton } })).body;
    expect(vue).toMatchObject({ remise: true, remiseAttendue: false, action: null });
    expect(vue.etapes.at(-1).faite).toBe(true);
  });

  it("commande internationale ou en import : pas de lien, ni de code de remise", async () => {
    for (const opts of [{ international: true }, { saleMode: "import" }]) {
      const { vendeur, client, b } = await commande(opts);
      expect((await lienDe(vendeur, b)).body.code).toBe("TRANSPORTEUR");
      expect((await appel(lireCodeRemise, { user: client, params: { id: String(b._id) } })).statusCode).toBe(409);
    }
  });

  it("pas de lien avant acceptation ni après la remise ; seul le vendeur l'émet", async () => {
    const { vendeur, b } = await commande({ status: "pending" });
    expect((await lienDe(vendeur, b)).body.code).toBe("STATUT_LIEN");
    await Booking.updateOne({ _id: b._id }, { $set: { status: "waiting_client_validation" } });
    expect((await lienDe(vendeur, b)).body.code).toBe("STATUT_LIEN");
    await Booking.updateOne({ _id: b._id }, { $set: { status: "confirmed" } });
    const intrus = await createUser({ role: "partenaire" });
    expect((await lienDe(intrus, b)).statusCode).toBe(403);
    // Recréer le lien désactive le précédent.
    const ancien = await jetonDe(vendeur, b);
    const nouveau = await jetonDe(vendeur, b);
    expect(nouveau).not.toBe(ancien);
    expect((await appel(lireMissionParLien, { params: { jeton: ancien } })).statusCode).toBe(404);
    expect((await appel(lireMissionParLien, { params: { jeton: nouveau } })).body.type).toBe("piece");
  });
});
