import { describe, it, expect } from "vitest";
import { createBooking } from "../controllers/bookingController.js";
import Booking from "../models/Booking.js";
import Driver from "../models/Driver.js";
import { createUser, createVehicleDoc } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";
import User from "../models/User.js";
import Notification from "../models/Notification.js";
import { MAX_LOYALTY_BALANCE_POINTS, MAX_LOYALTY_DISCOUNT_RATE } from "../constants/loyaltyTiers.js";

const clientInfo = { firstName: "Jean", lastName: "Client", email: "jean.client@example.test", passportNumber: "P1234567" };

// Restructuration réservation (2026-09) : toute location exige désormais une
// pièce d'identité (+ permis si le véhicule ne fournit pas de chauffeur) —
// voir eligibilityEngine.evaluateEligibility. Image factice valide (magic
// bytes PNG réels) pour passer validateImageDataUri sans dépendre d'ImageKit.
const FAKE_DOC_IMAGE = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const bookingDocuments = {
  identity: { type: "cni", frontImage: FAKE_DOC_IMAGE },
  license:  { frontImage: FAKE_DOC_IMAGE },
};

// Booking Engine (2026-09) : POST /api/bookings exige désormais un compte
// authentifié dont le téléphone ou l'email est vérifié (Niveau 1) — voir
// createBooking. Les tests ci-dessous appellent le contrôleur directement
// (sans passer par le middleware authenticate), donc un client vérifié doit
// être fourni explicitement en req.user pour refléter ce qu'un vrai appel
// authentifié fournirait.
const verifiedClient = () => createUser({ role: "client", emailVerified: true });

describe("bookingController.createBooking", () => {
  it("refuse une réservation sans informations client", async () => {
    const { req, res } = mockReqRes({ body: { type: "location" } });
    await createBooking(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it("refuse une réservation d'un client non vérifié (Niveau 1)", async () => {
    const unverified = await createUser({ role: "client" }); // emailVerified/phoneVerified false par défaut
    const vehicle = await createVehicleDoc();
    const { req, res } = mockReqRes({
      user: unverified,
      body: { type: "location", clientInfo, documents: bookingDocuments, vehicleId: vehicle._id.toString(), location: { days: 2, startDate: "2027-09-01", endDate: "2027-09-03" } },
    });
    await createBooking(req, res);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.body.code).toBe("VERIFICATION_LEVEL_1_REQUIRED");
  });

  it("refuse un nombre de jours de location invalide (<=0)", async () => {
    const client = await verifiedClient();
    const vehicle = await createVehicleDoc();
    const { req, res } = mockReqRes({
      user: client,
      body: { type: "location", clientInfo, documents: bookingDocuments, vehicleId: vehicle._id.toString(), location: { days: 0 } },
    });
    await createBooking(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it("refuse une location sous la durée minimale fixée par le partenaire (dureeMinLocation)", async () => {
    const client = await verifiedClient();
    const vehicle = await createVehicleDoc({ dureeMinLocation: 3 });
    const { req, res } = mockReqRes({
      user: client,
      body: {
        type: "location", clientInfo, documents: bookingDocuments, vehicleId: vehicle._id.toString(),
        location: { days: 2, startDate: "2027-03-10", endDate: "2027-03-12" },
      },
    });
    await createBooking(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it("accepte une location qui atteint exactement la durée minimale", async () => {
    const client = await verifiedClient();
    const vehicle = await createVehicleDoc({ dureeMinLocation: 3, pricePerDay: 1000 });
    const { req, res } = mockReqRes({
      user: client,
      body: {
        type: "location", clientInfo, documents: bookingDocuments, vehicleId: vehicle._id.toString(),
        location: { days: 3, startDate: "2027-03-15", endDate: "2027-03-18" },
      },
    });
    await createBooking(req, res);
    expect(res.status).not.toHaveBeenCalledWith(400);
  });

  it("refuse une réservation sur un véhicule exigeant une identité vérifiée (Niveau 2) si le client n'est pas VERIFIE et ne fournit aucun document", async () => {
    const client = await verifiedClient(); // Niveau 1 OK, mais kycStatus par défaut EN_ATTENTE
    const vehicle = await createVehicleDoc({ requiredVerificationLevel: "IDENTITY_VERIFIED", pricePerDay: 1000 });
    const { req, res } = mockReqRes({
      user: client,
      body: {
        type: "location", clientInfo, vehicleId: vehicle._id.toString(),
        location: { days: 2, startDate: "2027-09-05", endDate: "2027-09-07" },
      },
    });
    await createBooking(req, res);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.body.code).toBe("VERIFICATION_LEVEL_2_REQUIRED");
  });

  it("accepte une réservation sur un véhicule exigeant une identité vérifiée si le client a kycStatus VERIFIE", async () => {
    const client = await createUser({ role: "client", emailVerified: true, kycStatus: "VERIFIE" });
    const vehicle = await createVehicleDoc({ requiredVerificationLevel: "IDENTITY_VERIFIED", pricePerDay: 1000 });
    const { req, res } = mockReqRes({
      user: client,
      body: {
        type: "location", clientInfo, documents: bookingDocuments, vehicleId: vehicle._id.toString(),
        location: { days: 2, startDate: "2027-09-08", endDate: "2027-09-10" },
      },
    });
    await createBooking(req, res);
    expect(res.status).not.toHaveBeenCalledWith(403);
  });

  it("accepte une réservation sur un véhicule exigeant une identité vérifiée si le client, jamais passé par le KYC, joint sa pièce d'identité à la réservation (restructuration 2026-09)", async () => {
    const client = await verifiedClient(); // kycStatus EN_ATTENTE — jamais fait le parcours /kyc
    const vehicle = await createVehicleDoc({ requiredVerificationLevel: "IDENTITY_VERIFIED", pricePerDay: 1000 });
    const { req, res } = mockReqRes({
      user: client,
      body: {
        type: "location", clientInfo, documents: bookingDocuments, vehicleId: vehicle._id.toString(),
        location: { days: 2, startDate: "2027-09-12", endDate: "2027-09-14" },
      },
    });
    await createBooking(req, res);
    expect(res.status).not.toHaveBeenCalledWith(403);
    // Le document fourni est bien attaché à LA RÉSERVATION (pas au profil User) —
    // transmis au partenaire, conservé pour l'admin en cas de litige (select:false).
    const saved = await Booking.findById(res.body.booking._id).select("+clientKycSnapshot.frontImage +clientKycSnapshot.licenseFrontImage");
    expect(saved.clientKycSnapshot.frontImage).toBeTruthy();
    expect(saved.clientKycSnapshot.licenseFrontImage).toBeTruthy();
  });

  it("refuse une location sans chauffeur si le permis n'est fourni ni vérifié, même identité fournie", async () => {
    const client = await verifiedClient();
    const vehicle = await createVehicleDoc({ pricePerDay: 1000 }); // withDriver false par défaut
    const { req, res } = mockReqRes({
      user: client,
      body: {
        type: "location", clientInfo, documents: { identity: bookingDocuments.identity }, vehicleId: vehicle._id.toString(),
        location: { days: 2, startDate: "2027-09-16", endDate: "2027-09-18" },
      },
    });
    await createBooking(req, res);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.body.code).toBe("LICENSE_NOT_VERIFIED");
  });

  it("n'exige aucun permis pour une location avec chauffeur (Vehicle.withDriver)", async () => {
    const client = await verifiedClient();
    const vehicle = await createVehicleDoc({ pricePerDay: 1000, withDriver: true });
    const { req, res } = mockReqRes({
      user: client,
      body: {
        type: "location", clientInfo, documents: { identity: bookingDocuments.identity }, vehicleId: vehicle._id.toString(),
        location: { days: 2, startDate: "2027-09-20", endDate: "2027-09-22" },
      },
    });
    await createBooking(req, res);
    expect(res.status).not.toHaveBeenCalledWith(403);
  });

  it("réservation instantanée (partenaire certifié) : transmise directement et confirmée d'emblée (fastTrack, 2026-09-14)", async () => {
    const client = await verifiedClient();
    const certifiedOwner = await createUser({ role: "partenaire", validationPartenaire: { statut: "valide" } });
    const vehicle = await createVehicleDoc({ owner: certifiedOwner._id, instantBook: true, pricePerDay: 1000 });
    const { req, res } = mockReqRes({
      user: client,
      body: {
        type: "location", clientInfo, documents: bookingDocuments, vehicleId: vehicle._id.toString(),
        location: { days: 2, startDate: "2027-04-10", endDate: "2027-04-12" },
      },
    });
    await createBooking(req, res);
    expect(res.status).not.toHaveBeenCalledWith(400);
    // Transmission directe : plus de file admin — fastTrack passe la
    // réservation en "confirmed" à la création (voir adminValidateBooking).
    expect(res.body.booking.adminValidation.status).toBe("approved");
    expect(res.body.booking.adminValidation.fastTrack).toBe(true);
    const stored = await Booking.findById(res.body.booking._id);
    expect(stored.status).toBe("confirmed");
    expect(res.body.booking.status).toBe("confirmed");
  });

  it("ignore instantBook si le propriétaire n'est plus certifié (jamais confiance dans le seul booléen)", async () => {
    const client = await verifiedClient();
    const uncertifiedOwner = await createUser({ role: "partenaire", validationPartenaire: { statut: "a_completer" } });
    const vehicle = await createVehicleDoc({ owner: uncertifiedOwner._id, instantBook: true, pricePerDay: 1000 });
    const { req, res } = mockReqRes({
      user: client,
      body: {
        type: "location", clientInfo, documents: bookingDocuments, vehicleId: vehicle._id.toString(),
        location: { days: 2, startDate: "2027-04-15", endDate: "2027-04-17" },
      },
    });
    await createBooking(req, res);
    expect(res.body.booking.status).toBe("pending");
  });

  // Règle produit (2026-09-09) : le SOLDE d'un client est plafonné à
  // MAX_LOYALTY_BALANCE_POINTS, et il se dépense en pourcentage du montant de
  // base — le reliquat reste acquis pour les réservations suivantes.

  it("applique une remise fidélité et débite les points du client (100 points = 1 USD)", async () => {
    const client = await createUser({ loyaltyPoints: 500, emailVerified: true });
    const vehicle = await createVehicleDoc({ pricePerDay: 1000 }); // base = 2000 sur 2 jours
    const { req, res } = mockReqRes({
      user: client,
      body: {
        type: "location", clientInfo, documents: bookingDocuments, vehicleId: vehicle._id.toString(),
        location: { days: 2, startDate: "2027-05-01", endDate: "2027-05-03" },
        pointsToRedeem: 300,
      },
    });
    await createBooking(req, res);
    expect(res.status).not.toHaveBeenCalledWith(400);
    expect(res.body.booking.loyaltyPointsRedeemed).toBe(300);
    expect(res.body.booking.loyaltyDiscount).toBe(3);
    expect(res.body.booking.montantTotal).toBe(2000 - 3);
    const updated = await User.findById(client._id);
    expect(updated.loyaltyPoints, "le reliquat reste acquis").toBe(200);
  });

  it("ne laisse pas une réservation être payée en points au-delà du pourcentage autorisé", async () => {
    // Solde au maximum (10 000 pts = 100 USD) sur une petite location : seule
    // une part part, le reste sert aux réservations suivantes. C'est ce plafond
    // qui empêche la commission et le reversement partenaire de fondre.
    const client = await createUser({ loyaltyPoints: MAX_LOYALTY_BALANCE_POINTS, emailVerified: true });
    const vehicle = await createVehicleDoc({ pricePerDay: 100 }); // base = 100 sur 1 jour
    const { req, res } = mockReqRes({
      user: client,
      body: {
        type: "location", clientInfo, documents: bookingDocuments, vehicleId: vehicle._id.toString(),
        location: { days: 1, startDate: "2027-05-05", endDate: "2027-05-06" },
        pointsToRedeem: MAX_LOYALTY_BALANCE_POINTS,
      },
    });
    await createBooking(req, res);
    const plafondUSD = 100 * MAX_LOYALTY_DISCOUNT_RATE;
    expect(res.body.booking.loyaltyDiscount).toBe(plafondUSD);
    expect(res.body.booking.loyaltyPointsRedeemed).toBe(plafondUSD * 100);
    const updated = await User.findById(client._id);
    expect(updated.loyaltyPoints).toBe(MAX_LOYALTY_BALANCE_POINTS - plafondUSD * 100);
  });

  it("ignore une demande de remise fidélité si le client n'a pas assez de points (pas de blocage de la réservation)", async () => {
    const client = await createUser({ loyaltyPoints: 10, emailVerified: true });
    const vehicle = await createVehicleDoc({ pricePerDay: 1000 });
    const { req, res } = mockReqRes({
      user: client,
      body: {
        type: "location", clientInfo, documents: bookingDocuments, vehicleId: vehicle._id.toString(),
        location: { days: 1, startDate: "2027-05-08", endDate: "2027-05-09" },
        pointsToRedeem: 5000,
      },
    });
    await createBooking(req, res);
    expect(res.status).not.toHaveBeenCalledWith(400);
    expect(res.body.booking.loyaltyPointsRedeemed).toBe(0);
    expect(res.body.booking.montantTotal).toBe(1000);
    const updated = await User.findById(client._id);
    expect(updated.loyaltyPoints).toBe(10);
  });

  it("sans demande d'utilisation, le solde reste intact", async () => {
    // La case est cochée par défaut côté interface, mais l'absence de
    // pointsToRedeem doit rester strictement neutre côté serveur.
    const client = await createUser({ loyaltyPoints: 800, emailVerified: true });
    const vehicle = await createVehicleDoc({ pricePerDay: 1000 });
    const { req, res } = mockReqRes({
      user: client,
      body: {
        type: "location", clientInfo, documents: bookingDocuments, vehicleId: vehicle._id.toString(),
        location: { days: 1, startDate: "2027-05-14", endDate: "2027-05-15" },
      },
    });
    await createBooking(req, res);
    expect(res.body.booking.loyaltyPointsRedeemed).toBe(0);
    const updated = await User.findById(client._id);
    expect(updated.loyaltyPoints).toBe(800);
  });

  it("crée une réservation location et calcule prix/caution côté serveur (jamais depuis le client)", async () => {
    const client = await verifiedClient();
    const vehicle = await createVehicleDoc({ pricePerDay: 15000, caution: 50000 });
    const { req, res } = mockReqRes({
      user: client,
      body: {
        type: "location",
        clientInfo,
        documents: bookingDocuments,
        vehicleId: vehicle._id.toString(),
        // Le client tente d'envoyer un prix et une caution truqués — doivent être ignorés.
        location: { days: 3, startDate: "2027-01-10", endDate: "2027-01-13", pricePerDay: 1, options: {} },
      },
    });
    await createBooking(req, res);

    expect(res.status).not.toHaveBeenCalledWith(400);
    expect(res.status).not.toHaveBeenCalledWith(409);
    expect(res.body.booking.montantBase).toBe(15000 * 3);
    expect(res.body.booking.cautionAmount).toBe(50000);
  });

  it("ignore toute méthode de paiement en ligne pour une location — espèces forcées (2026-09)", async () => {
    const client = await verifiedClient();
    const vehicle = await createVehicleDoc({ pricePerDay: 10000, caution: 20000 });
    const { req, res } = mockReqRes({
      user: client,
      body: {
        type: "location",
        clientInfo,
        documents: bookingDocuments,
        vehicleId: vehicle._id.toString(),
        location: { days: 2, startDate: "2027-04-10", endDate: "2027-04-12" },
        // Le client tente de payer par carte — doit être ignoré côté serveur.
        payment: { method: "card", cardLast4: "4242", cardHolder: "Jean Client" },
      },
    });
    await createBooking(req, res);

    expect(res.status).not.toHaveBeenCalledWith(400);
    expect(res.body.booking.payment).toBeFalsy();

    const Payment = (await import("../models/Payment.js")).default;
    const anyPayment = await Payment.findOne({ booking: res.body.booking._id });
    expect(anyPayment).toBeNull();
  });

  it("refuse une réservation sur un véhicule déjà réservé sur les mêmes dates (transaction anti-double-booking)", async () => {
    const client = await verifiedClient();
    const vehicle = await createVehicleDoc();
    const first = mockReqRes({
      user: client,
      body: {
        type: "location", clientInfo, documents: bookingDocuments, vehicleId: vehicle._id.toString(),
        location: { days: 2, startDate: "2027-02-01", endDate: "2027-02-03" },
      },
    });
    await createBooking(first.req, first.res);
    expect(first.res.status).not.toHaveBeenCalledWith(409);

    // Chevauchement partiel avec la réservation existante (01-03 fev)
    const second = mockReqRes({
      user: client,
      body: {
        type: "location", clientInfo, documents: bookingDocuments, vehicleId: vehicle._id.toString(),
        location: { days: 2, startDate: "2027-02-02", endDate: "2027-02-04" },
      },
    });
    await createBooking(second.req, second.res);
    expect(second.res.status).toHaveBeenCalledWith(409);

    const count = await Booking.countDocuments({ vehicle: vehicle._id });
    expect(count).toBe(1);
  });

  it("autorise deux réservations sur le même véhicule si les dates ne se chevauchent pas", async () => {
    const client = await verifiedClient();
    const vehicle = await createVehicleDoc();
    const first = mockReqRes({
      user: client,
      body: {
        type: "location", clientInfo, documents: bookingDocuments, vehicleId: vehicle._id.toString(),
        location: { days: 2, startDate: "2027-03-01", endDate: "2027-03-03" },
      },
    });
    await createBooking(first.req, first.res);

    const second = mockReqRes({
      user: client,
      body: {
        type: "location", clientInfo, documents: bookingDocuments, vehicleId: vehicle._id.toString(),
        location: { days: 2, startDate: "2027-03-03", endDate: "2027-03-05" },
      },
    });
    await createBooking(second.req, second.res);
    expect(second.res.status).not.toHaveBeenCalledWith(409);

    const count = await Booking.countDocuments({ vehicle: vehicle._id });
    expect(count).toBe(2);
  });

  it("refuse un essai déjà prévu sur le même véhicule au même créneau", async () => {
    const client = await verifiedClient();
    const vehicle = await createVehicleDoc({ type: "vente" });
    const preferredDate = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();

    const first = mockReqRes({ user: client, body: { type: "essai", clientInfo, documents: bookingDocuments, vehicleId: vehicle._id.toString(), essai: { preferredDate } } });
    await createBooking(first.req, first.res);
    expect(first.res.status).not.toHaveBeenCalledWith(409);

    const second = mockReqRes({ user: client, body: { type: "essai", clientInfo, documents: bookingDocuments, vehicleId: vehicle._id.toString(), essai: { preferredDate } } });
    await createBooking(second.req, second.res);
    expect(second.res.status).toHaveBeenCalledWith(409);
  });

  it("refuse un chauffeur déjà réservé sur le même créneau et facture au tarif horaire (pas journée)", async () => {
    const client = await verifiedClient();
    const owner = await createUser({ role: "partenaire" });
    const driver = await Driver.create({
      owner: owner._id, status: "approved",
      firstName: "Chauffeur", lastName: "Test", title: "Chauffeur pro Abidjan",
      tarif: 30000, tarifHeure: 5000,
      disponibilite: "Temps plein", zone: "Abidjan", experience: "5 ans",
    });
    const date = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();

    const first = mockReqRes({ user: client, body: { type: "chauffeur", clientInfo, documents: bookingDocuments, driverId: driver._id.toString(), chauffeur: { date, heures: 4 } } });
    await createBooking(first.req, first.res);
    expect(first.res.status).not.toHaveBeenCalledWith(409);
    expect(first.res.body.booking.montantBase).toBe(5000 * 4);

    const second = mockReqRes({ user: client, body: { type: "chauffeur", clientInfo, documents: bookingDocuments, driverId: driver._id.toString(), chauffeur: { date, heures: 2 } } });
    await createBooking(second.req, second.res);
    expect(second.res.status).toHaveBeenCalledWith(409);
  });

  it("facture à l'unité choisie — journée, demi-journée — et refuse une unité sans tarif (2026-09-14)", async () => {
    const client = await verifiedClient();
    const owner = await createUser({ role: "partenaire" });
    // Chauffeur SANS tarif horaire : réservable à la journée et à la demi-journée.
    const driver = await Driver.create({
      owner: owner._id, status: "approved", firstName: "Youssef", lastName: "Benali", title: "Chauffeur à la journée",
      tarif: 40, tarifDemiJournee: 25,
      disponibilite: "Temps plein", zone: "Marrakech", experience: "6 ans",
    });
    const date = new Date(Date.now() + 10 * 24 * 3600 * 1000).toISOString();

    let m = mockReqRes({ user: client, body: { type: "chauffeur", clientInfo, documents: bookingDocuments, driverId: driver._id.toString(), chauffeur: { date, unite: "journee", quantite: 2 } } });
    await createBooking(m.req, m.res);
    expect(m.res.statusCode).toBe(201);
    expect(m.res.body.booking.montantBase).toBe(80);
    expect(m.res.body.booking.chauffeur.heures).toBe(48);           // 2 jours bloqués
    expect(m.res.body.booking.chauffeur.unite).toBe("journee");

    // Demi-journée, créneau distinct (après les 2 jours).
    const date2 = new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString();
    m = mockReqRes({ user: client, body: { type: "chauffeur", clientInfo, documents: bookingDocuments, driverId: driver._id.toString(), chauffeur: { date: date2, unite: "demi_journee", quantite: 1 } } });
    await createBooking(m.req, m.res);
    expect(m.res.statusCode).toBe(201);
    expect(m.res.body.booking.montantBase).toBe(25);
    expect(m.res.body.booking.chauffeur.heures).toBe(4);

    // À l'heure : pas de tarif horaire → 400, jamais « tarif journée × heures ».
    const date3 = new Date(Date.now() + 20 * 24 * 3600 * 1000).toISOString();
    m = mockReqRes({ user: client, body: { type: "chauffeur", clientInfo, documents: bookingDocuments, driverId: driver._id.toString(), chauffeur: { date: date3, unite: "heure", quantite: 3 } } });
    await createBooking(m.req, m.res);
    expect(m.res.statusCode).toBe(400);
    expect(m.res.body.code).toBe("DRIVER_RATE_UNAVAILABLE");
  });

  it("chauffeur : la demande est transmise DIRECTEMENT au partenaire, sans validation admin (2026-09-14)", async () => {
    const client = await verifiedClient();
    const owner = await createUser({ role: "partenaire" });
    const driver = await Driver.create({
      owner: owner._id, status: "approved", firstName: "Karim", lastName: "Direct", title: "Chauffeur transmis",
      tarifHeure: 10, disponibilite: "Temps plein", zone: "Casablanca", experience: "4 ans",
    });
    const date = new Date(Date.now() + 9 * 24 * 3600 * 1000).toISOString();
    const m = mockReqRes({ user: client, body: { type: "chauffeur", clientInfo, documents: bookingDocuments, driverId: driver._id.toString(), chauffeur: { date, unite: "heure", quantite: 2 } } });
    await createBooking(m.req, m.res);
    expect(m.res.statusCode).toBe(201);
    expect(m.res.body.booking.adminValidation.status).toBe("approved");

    const stored = await Booking.findById(m.res.body.booking._id);
    expect(stored.adminValidation.status).toBe("approved");
    expect(stored.adminValidation.validatedByType).toBe("SYSTEM");
    expect(stored.adminValidation.validatedBy).toBeNull();
    expect(stored.partnerNotifiedAt).toBeTruthy();        // le délai de réponse partenaire court
    expect(stored.status).toBe("pending");                // reste au partenaire d'accepter
    // Le partenaire est prévenu ; aucune file « à valider » côté admin.
    const partnerNotifs = await Notification.find({ user: owner._id }).lean();
    expect(partnerNotifs.some((n) => n.type === "booking_admin_approved")).toBe(true);
    const adminUsers = await User.find({ role: "admin" }).select("_id").lean();
    const adminNotifs = adminUsers.length ? await Notification.find({ user: { $in: adminUsers.map((a) => a._id) }, type: "booking_pending_review" }).lean() : [];
    expect(adminNotifs.length).toBe(0);
  });

  it("location : transmise directement elle aussi — aucun service n'attend une validation admin (2026-09-14)", async () => {
    const client = await verifiedClient();
    const vehicle = await createVehicleDoc({ pricePerDay: 1000, withDriver: true });
    const { req, res } = mockReqRes({ user: client, body: { type: "location", vehicleId: vehicle._id.toString(), clientInfo, documents: { identity: bookingDocuments.identity }, location: { days: 2, startDate: "2027-10-02", endDate: "2027-10-04" } } });
    await createBooking(req, res);
    expect(res.statusCode).toBe(201);
    const stored = await Booking.findById(res.body.booking._id);
    expect(stored.adminValidation.status).toBe("approved");
    expect(stored.adminValidation.validatedByType).toBe("SYSTEM");
    expect(stored.partnerNotifiedAt).toBeTruthy();
    expect(stored.status).toBe("pending"); // au partenaire de confirmer
  });

  // Règle de l'exploitant (2026-09-15, commit eabb2d6) : le client d'une
  // mission chauffeur ne conduit pas — AUCUNE pièce ne lui est demandée, ni
  // identité ni permis. Ce test affirmait encore l'ancienne règle (identité
  // exigée) et échouait depuis, invisible tant que la suite complète n'avait
  // pas été relancée (2026-09-18).
  it("n'exige AUCUNE pièce pour réserver un chauffeur professionnel — le client ne conduit pas (règle 2026-09-15)", async () => {
    const client = await verifiedClient();
    const owner = await createUser({ role: "partenaire" });
    const driver = await Driver.create({
      owner: owner._id, status: "approved", firstName: "Chauffeur", lastName: "Test", title: "Chauffeur pro Abidjan",
      tarif: 30000, tarifHeure: 5000, disponibilite: "Temps plein", zone: "Abidjan", experience: "5 ans",
    });
    const date = new Date(Date.now() + 8 * 24 * 3600 * 1000).toISOString();

    const withoutDocs = mockReqRes({ user: client, body: { type: "chauffeur", clientInfo, driverId: driver._id.toString(), chauffeur: { date, heures: 3 } } });
    await createBooking(withoutDocs.req, withoutDocs.res);
    expect(withoutDocs.res.status, JSON.stringify(withoutDocs.res.body)).toHaveBeenCalledWith(201);

    // Une pièce fournie spontanément ne gêne pas non plus.
    const identityOnly = mockReqRes({
      user: client,
      body: { type: "chauffeur", clientInfo, documents: { identity: bookingDocuments.identity }, driverId: driver._id.toString(), chauffeur: { date: new Date(Date.now() + 9 * 24 * 3600 * 1000).toISOString(), heures: 3 } },
    });
    await createBooking(identityOnly.req, identityOnly.res);
    expect(identityOnly.res.status).not.toHaveBeenCalledWith(403);
  });

  // Alimente l'animation de félicitations "1ère réservation" côté front
  // (voir BookingSuccess.jsx) — signalé directement dans la réponse plutôt
  // que par notification, l'utilisateur étant déjà sur l'écran concerné.
  describe("isFirstBooking", () => {
    it("vrai pour la toute première réservation d'un client connecté", async () => {
      const client = await createUser({ role: "client", emailVerified: true });
      const vehicle = await createVehicleDoc();
      const { req, res } = mockReqRes({
        user: client,
        body: { type: "location", clientInfo, documents: bookingDocuments, vehicleId: vehicle._id.toString(), location: { days: 2, startDate: "2027-04-01", endDate: "2027-04-03" } },
      });
      await createBooking(req, res);
      expect(res.body.isFirstBooking).toBe(true);
    });

    it("faux à partir de la 2e réservation du même client", async () => {
      const client = await createUser({ role: "client", emailVerified: true });
      const vehicle = await createVehicleDoc();

      const first = mockReqRes({
        user: client,
        body: { type: "location", clientInfo, documents: bookingDocuments, vehicleId: vehicle._id.toString(), location: { days: 2, startDate: "2027-05-01", endDate: "2027-05-03" } },
      });
      await createBooking(first.req, first.res);
      expect(first.res.body.isFirstBooking).toBe(true);

      const second = mockReqRes({
        user: client,
        body: { type: "location", clientInfo, documents: bookingDocuments, vehicleId: vehicle._id.toString(), location: { days: 2, startDate: "2027-05-10", endDate: "2027-05-12" } },
      });
      await createBooking(second.req, second.res);
      expect(second.res.body.isFirstBooking).toBe(false);
    });

    // Booking Engine (2026-09) : la réservation invité (sans compte) n'existe
    // plus — POST /api/bookings exige désormais authenticate + Niveau 1 (voir
    // routes/bookings.js). Ce test couvrait auparavant "isFirstBooking=false
    // pour un invité" ; il couvre maintenant le refus lui-même.
    it("refuse une réservation sans req.user (jamais atteint en production, route authenticate)", async () => {
      const vehicle = await createVehicleDoc();
      const { req, res } = mockReqRes({
        body: { type: "location", clientInfo, documents: bookingDocuments, vehicleId: vehicle._id.toString(), location: { days: 2, startDate: "2027-06-01", endDate: "2027-06-03" } },
      });
      await createBooking(req, res);
      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.body.code).toBe("VERIFICATION_LEVEL_1_REQUIRED");
    });
  });
});
