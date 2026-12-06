import { describe, it, expect } from "vitest";
import { createBooking } from "../controllers/bookingController.js";
import { affecterPrestataire } from "../controllers/transitController.js";
import Notification, { TYPES_TRANSACTION } from "../models/Notification.js";
import CommunicationLog from "../models/CommunicationLog.js";
import DossierImport from "../models/DossierImport.js";
import Prestataire from "../models/Prestataire.js";
import User from "../models/User.js";
import { createUser, createVehicleDoc } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Exploitant, 2026-12-06 : toute transaction de service (réservation, essai,
// achat, import, transport…) est notifiée au partenaire dans l'application,
// sur WhatsApp et par e-mail.

const IMG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const documents = { identity: { type: "cni", frontImage: IMG }, license: { frontImage: IMG } };
const clientInfo = { firstName: "Awa", lastName: "Cliente", email: "awa.cliente@example.test", passportNumber: "P7654321" };
let n = 0;
const telephone = () => `+2126${String(Date.now() % 1e7).padStart(7, "0")}${n++}`.slice(0, 13);
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

describe("Notifications des transactions au partenaire", () => {
  it("réservation : UNE notification (donc un seul e-mail) et le WhatsApp avec boutons", async () => {
    const owner = await createUser({ role: "partenaire", country: "MA" });
    await User.updateOne({ _id: owner._id }, { phone: telephone() });
    const client = await createUser({ role: "client", emailVerified: true });
    const vehicle = await createVehicleDoc({ owner: owner._id, pricePerDay: 400, prixDevise: "MAD" });
    const { req, res } = mockReqRes({ user: client, body: {
      type: "location", clientInfo, documents, vehicleId: String(vehicle._id),
      location: { days: 2, startDate: "2027-02-10", endDate: "2027-02-12", options: {} },
    } });
    await createBooking(req, res);
    expect(res.statusCode, JSON.stringify(res.body)).toBe(201);
    // Envois asynchrones (file de tâches) : on attend leur arrivée, jusqu'à
    // 10 s sous charge, puis on vérifie qu'il n'y en a qu'une.
    let wa = null;
    for (let i = 0; i < 200 && !wa; i++) { wa = await CommunicationLog.findOne({ channel: "whatsapp", userId: owner._id }).lean(); if (!wa) await attendre(50); }
    expect(wa?.template).toBe("new_booking_partner");
    const notifs = await Notification.find({ user: owner._id }).lean();
    expect(notifs.map((x) => x.type)).toEqual(["booking_admin_approved"]);
  });

  it("transit : le prestataire affecté à un dossier d'import est prévenu (application + WhatsApp), une seule fois", async () => {
    const admin = await createUser({ role: "admin" });
    const user = await createUser({ role: "partenaire" });
    await User.updateOne({ _id: user._id }, { phone: telephone() });
    await Prestataire.create({ user: user._id, raisonSociale: "Transit Atlas", types: ["transitaire"], statut: "actif" });
    const client = await createUser({ role: "client" });
    const dossier = await DossierImport.create({ reference: `VA-IMP-2026-${Date.now() % 1e6}`, client: client._id, source: { type: "accompagnement" }, vehicule: { titre: "Toyota RAV4" }, origine: { pays: "CN" }, destination: { pays: "MA", ville: "Casablanca" } });

    for (let i = 0; i < 2; i++) {
      const { req, res } = mockReqRes({ user: admin, params: { id: String(dossier._id) }, body: { prestataireUserId: String(user._id) } });
      await affecterPrestataire(req, res);
      expect(res.statusCode ?? 200, JSON.stringify(res.body)).toBe(200);
    }
    await attendre(50);
    const notifs = await Notification.find({ user: user._id }).lean();
    expect(notifs).toHaveLength(1);
    expect(notifs[0]).toMatchObject({ type: "ie_transitaire_assigned", lien: `/transit/${dossier._id}` });
    expect(notifs[0].message).toMatch(/Toyota RAV4 — CN → Casablanca/);
    // Envoi WhatsApp lancé sans être attendu (jamais bloquant) : on attend le journal.
    let wa = [];
    for (let i = 0; i < 200 && !wa.length; i++) { await attendre(50); wa = await CommunicationLog.find({ channel: "whatsapp", userId: user._id }).lean(); }
    expect(wa.map((x) => x.template)).toEqual(["nouvelle_demande_partenaire"]);
  });

  it("l'e-mail d'une transaction part même si « Rappels par e-mail » est coupé", () => {
    for (const t of ["new_booking", "booking_admin_approved", "sales_lead", "ie_reservation", "ie_transitaire_assigned", "logistique", "employment_request", "pms_devis_accepte"]) {
      expect(TYPES_TRANSACTION.has(t), t).toBe(true);
    }
    // Un rapport ou un rappel reste soumis à la préférence.
    expect(TYPES_TRANSACTION.has("system")).toBe(false);
  });
});
