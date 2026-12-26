import { describe, it, expect } from "vitest";
import IETransaction from "../models/IETransaction.js";
import Notification from "../models/Notification.js";
import { emettreLienDossier } from "../controllers/ieTransactionController.js";
import {
  lireMissionParLien, documentDossierParLien, expeditionDossierParLien, transportDossierParLien,
} from "../controllers/bookingController.js";
import { createUser, createListing, createIETransaction } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// ── Lot import-export (25/12/2026) : le responsable du dossier ──────────────
// Chez l'exportateur, un employé sans compte joint les documents, déclare
// l'expédition et met à jour le transport — par les mêmes fonctions que
// l'espace de l'exportateur. Ni contact ni montant de l'acheteur.
const PDF = `data:application/pdf;base64,${Buffer.from("%PDF-1.4\n% dossier d'export\n").toString("base64")}`;

const appel = async (handler, { user = null, params = {}, body = {} } = {}) => {
  const { req, res } = mockReqRes({ user, params, body });
  await handler(req, res);
  return res;
};

// Numéro et e-mail UNIQUES à chaque appel (26/12/2026) : un même test appelle
// vente() trois fois ; avec des valeurs fixes, l'index d'unicité sur le
// téléphone faisait échouer la CI par intermittence (E11000 phone_1), selon
// qu'il était déjà construit ou non au moment de l'appel.
let numeroVente = 0;
async function vente({ status = "preparing" } = {}) {
  numeroVente += 1;
  const exportateur = await createUser({ role: "partenaire", entityType: "entreprise", isFounder: true });
  const acheteur = await createUser({ role: "client", firstName: "Moussa", lastName: "Traoré", email: `moussa.acheteur${numeroVente}@example.test`, phone: `+225070000${String(numeroVente).padStart(2, "0")}` });
  const listing = await createListing({ partner: exportateur._id, vin: "JTMHV05J604123456" });
  const tx = await createIETransaction({
    listing: listing._id, partner: exportateur._id, client: acheteur._id, status,
    destCountry: "CI", destCity: "Abidjan",
    conditionsIncoterm: { regle: "CIF", lieuNomme: "Port d'Abidjan", modeTransport: "maritime", statut: "accepte" },
    payment: { amount: 31250, currency: "EUR" }, finalOffer: { totalAmount: 31250, currency: "EUR" },
  });
  return { exportateur, acheteur, tx };
}
const lienDe = (user, tx, body = {}) => appel(emettreLienDossier, { user, params: { id: String(tx._id) }, body });
const jetonDe = async (user, tx, body) => (await lienDe(user, tx, body)).body.lien.split("/mission/")[1];

describe("Import-export — le responsable du dossier suit l'export par un lien sans compte", () => {
  it("documents → expédition (inspection exigée) → transport, sans coordonnées ni montant ; l'acheteur est prévenu", async () => {
    const { exportateur, acheteur, tx } = await vente();
    const r = await lienDe(exportateur, tx, { intervenant: "  Yassine " });
    expect(r.statusCode).toBe(200);
    expect(r.body.message).toContain("Bonjour Yassine");
    expect(r.body.message).toContain("Toyota Land Cruiser");
    expect(r.body.message).toContain("Abidjan, CI");
    const jeton = r.body.lien.split("/mission/")[1];

    let vue = (await appel(lireMissionParLien, { params: { jeton } })).body;
    expect(vue).toMatchObject({
      type: "dossier", intervenant: "Yassine", vin: "JTMHV05J604123456", acheteur: "Moussa T.",
      destination: { pays: "CI", ville: "Abidjan" }, incoterm: { regle: "CIF", lieu: "Port d'Abidjan", convenu: true },
      actions: { expedier: true, inspectionRequise: true, suivi: false },
    });
    expect(vue.documents).toHaveLength(6);
    const brut = JSON.stringify(vue);
    expect(brut).not.toContain("22507000099");
    expect(brut).not.toContain("moussa.acheteur");
    expect(brut).not.toContain("31250");

    // Expédition refusée tant que l'inspection manque ; document sans fichier refusé.
    expect((await appel(expeditionDossierParLien, { params: { jeton }, body: { transporteur: "CMA CGM" } })).body.code).toBe("INSPECTION_REQUIRED");
    expect((await appel(documentDossierParLien, { params: { jeton }, body: { document: "inspectionDocs" } })).statusCode).toBe(400);
    expect((await appel(documentDossierParLien, { params: { jeton }, body: { document: "inspectionDocs", fichier: "pas un fichier" } })).statusCode).toBe(400);

    const d = await appel(documentDossierParLien, { params: { jeton }, body: { document: "inspectionDocs", fichier: PDF } });
    expect(d.statusCode).toBe(200);
    let maj = await IETransaction.findById(tx._id).lean();
    expect(maj.documents.inspectionDocs.status).toBe("fourni");
    expect(maj.statusHistory.at(-1).note).toMatch(/Document joint : Documents d'inspection — par Yassine/);

    const e = await appel(expeditionDossierParLien, { params: { jeton }, body: { transporteur: "CMA CGM", suivi: "BL-778", type: "maritime", arriveePrevue: "2027-02-10" } });
    expect(e.statusCode).toBe(200);
    maj = await IETransaction.findById(tx._id).lean();
    expect(maj).toMatchObject({ status: "shipped", shipping: { carrier: "CMA CGM", trackingNumber: "BL-778", shippingType: "maritime" } });
    expect(await Notification.exists({ user: acheteur._id, titre: "Véhicule expédié !" })).toBeTruthy();
    expect((await appel(expeditionDossierParLien, { params: { jeton }, body: { transporteur: "x" } })).body.code).toBe("DEJA_EXPEDIE");

    const t = await appel(transportDossierParLien, { params: { jeton }, body: { etat: "Arrivé au port d'Abidjan" } });
    expect(t.statusCode).toBe(200);
    maj = await IETransaction.findById(tx._id).lean();
    expect(maj).toMatchObject({ status: "in_transit", shipping: { currentStatus: "Arrivé au port d'Abidjan" } });

    vue = (await appel(lireMissionParLien, { params: { jeton } })).body;
    expect(vue.actions).toMatchObject({ expedier: false, suivi: true });

    // Livré : le lien s'éteint.
    await IETransaction.updateOne({ _id: tx._id }, { $set: { status: "delivered" } });
    expect((await appel(lireMissionParLien, { params: { jeton } })).statusCode).toBe(404);
  });

  it("le responsable ne peut jamais « valider » un document ; recréer le lien désactive l'ancien", async () => {
    const { exportateur, tx } = await vente();
    const ancien = await jetonDe(exportateur, tx);
    const nouveau = await jetonDe(exportateur, tx);
    expect((await appel(lireMissionParLien, { params: { jeton: ancien } })).statusCode).toBe(404);
    await appel(documentDossierParLien, { params: { jeton: nouveau }, body: { document: "commercialInvoice", fichier: PDF, status: "valide" } });
    expect((await IETransaction.findById(tx._id).lean()).documents.commercialInvoice.status).toBe("fourni");
  });

  it("réservé à l'exportateur de la vente, après le règlement confirmé, avant la livraison", async () => {
    const { tx } = await vente();
    const autre = await createUser({ role: "partenaire" });
    expect((await lienDe(autre, tx)).statusCode).toBe(403);

    const { exportateur: e2, tx: t2 } = await vente({ status: "payment_pending" });
    expect((await lienDe(e2, t2)).body.code).toBe("STATUT_LIEN");
    const { exportateur: e3, tx: t3 } = await vente({ status: "delivered" });
    const r = await lienDe(e3, t3);
    expect(r.statusCode).toBe(409);
    expect(r.body.message).toMatch(/livré/);
  });
});
