import logger from "../utils/logger.js";
import mongoose from "mongoose";
import Contract from "../models/Contract.js";
import { termesEnDeviseLocale, deviseLocaleAnnonce } from "../utils/contratEnDeviseLocale.js";
import Booking from "../models/Booking.js";
import Vehicle from "../models/Vehicle.js";
import Driver from "../models/Driver.js";
import PartnerOnboarding from "../models/PartnerOnboarding.js";
import { validateImageDataUri } from "../utils/imageValidation.js";

import { agitEnAdmin } from "../constants/adminScopes.js";
import { tarifJourDansDevise } from "../utils/prixAnnonce.js";
// ── Créer un contrat depuis une réservation ───────────────────────────────
export const createContract = async (req, res) => {
  try {
    const { bookingId } = req.body;

    if (!mongoose.Types.ObjectId.isValid(bookingId)) {
      return res.status(400).json({ message: "bookingId invalide." });
    }

    const booking = await Booking.findById(bookingId)
      .populate("vehicle", "title marque modele annee couleur kilometrage contactNom contactTel owner")
      .populate("client", "firstName lastName email phone");

    if (!booking) return res.status(404).json({ message: "Réservation introuvable." });

    // Vérifier ownership (partenaire ou admin)
    const vehicleOwner = booking.vehicle?.owner?.toString();
    const isOwner = vehicleOwner === req.user._id.toString();
    if (!agitEnAdmin(req, "bookings") && !isOwner) {
      return res.status(403).json({ message: "Accès refusé." });
    }

    // Contrat déjà créé ?
    const existing = await Contract.findOne({ booking: bookingId });
    if (existing) return res.json({ contract: existing });

    const veh = booking.vehicle;
    const ci  = booking.clientInfo;

    // Montants figés dans la devise du pays de l'annonce, au taux du jour (utils/contratEnDeviseLocale.js).
    const enDH = await termesEnDeviseLocale({
        startDate:      booking.location?.startDate,
        endDate:        booking.location?.endDate,
        days:           booking.location?.days,
        pickupLocation: booking.location?.pickupLocation,
        returnLocation: booking.location?.returnLocation,
        // Tarif de l'annonce dans la devise de la réservation (lot 3b-2), USD pour une ancienne.
        dailyRateXOF:   await tarifJourDansDevise(veh, booking.devise),
        cautionXOF:     booking.cautionAmount || 0,
        serviceFeeXOF:  booking.serviceFeeFCFA ?? 0,
        optionsXOF:     booking.montantOptions ?? 0,
        baseXOF:        booking.montantBase,
        totalXOF:       booking.montantTotal,
        commissionRate: booking.commissionRate,
        commissionXOF:  booking.commissionAmount,
        partnerPayoutXOF: booking.partnerPayout,
        // Leasing
        apportInitial: booking.leasing?.apportInitial ?? 0,
        mensualite:    booking.leasing?.mensualite ?? 0,
        dureeLeasing:  booking.leasing?.duree ?? 0,
        tauxInteret:   booking.leasing?.tauxInteret ?? 0,
        totalLeasing:  booking.leasing?.totalLeasing ?? 0,
      }, { deviseCible: await deviseLocaleAnnonce(veh), deviseSource: "USD" });
    const contract = await Contract.create({
      booking:  booking._id,
      type:     booking.type,
      client: {
        firstName: ci?.firstName,
        lastName:  ci?.lastName,
        email:     ci?.email,
        phone:     ci?.phone,
        idType:    booking.clientVerification?.idType,
        idNumber:  booking.clientVerification?.idNumber,
      },
      vendor: {
        name:  veh?.contactNom || req.user.firstName,
        email: req.user.email,
        phone: veh?.contactTel || req.user.phone,
      },
      vehicle: {
        name:  veh ? [veh.title, veh.marque, veh.modele].filter(Boolean).join(" ") : "",
        brand: veh?.marque,
        year:  veh?.annee,
        color: veh?.couleur,
        mileage: veh?.kilometrage,
      },
      terms: enDH.terms,
      currency: enDH.currency,
      tauxChange: enDH.tauxChange,
      status: "sent",
    });

    // Lier le contrat à la réservation
    await Booking.findByIdAndUpdate(bookingId, { contract: contract._id });

    res.status(201).json({ contract });
  } catch (err) {
    logger.error("createContract:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Vérifie que req.user a le droit de consulter ce contrat ──────────────
// (client de la réservation, propriétaire du véhicule/chauffeur, ou admin)
export const canAccessContract = async (contract, user) => {
  if (!contract?.booking) return false;
  if (user.role === "admin") return true;

  const booking = contract.booking;
  const userId  = user._id.toString();

  if (booking.client?.toString() === userId) return true;

  const vehicleId = booking.vehicle?._id || booking.vehicle;
  const driverId  = booking.driver?._id || booking.driver;
  const [vehicle, driver] = await Promise.all([
    vehicleId ? Vehicle.findById(vehicleId).select("owner") : null,
    driverId  ? Driver.findById(driverId).select("owner")   : null,
  ]);
  if (vehicle?.owner?.toString() === userId) return true;
  if (driver?.owner?.toString() === userId) return true;

  return false;
};

// ── Récupérer un contrat (par bookingId ou contractId) ───────────────────
export const getContract = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).json({ message: "Contrat introuvable." });
    }

    // Chercher par contrat ID ou booking ID
    let contract = await Contract.findById(id).populate("booking");
    if (!contract) {
      contract = await Contract.findOne({ booking: id }).populate("booking");
    }
    if (!contract) return res.status(404).json({ message: "Contrat introuvable." });

    if (!req.user || !(await canAccessContract(contract, req.user))) {
      return res.status(403).json({ message: "Accès refusé." });
    }

    // Le client lit son reçu sans la commission VIT AUTO ni le net du
    // partenaire (audit 2026-11-30) : elles ne regardent que VIT AUTO et le
    // partenaire, et la réservation peuplée les portait aussi.
    const estClientSeul = !agitEnAdmin(req, "bookings") && contract.booking?.client?.toString() === req.user._id.toString();
    if (estClientSeul) {
      const c = contract.toObject();
      for (const k of ["commissionRate", "commissionXOF", "partnerPayoutXOF"]) if (c.terms) delete c.terms[k];
      if (c.booking && typeof c.booking === "object") {
        for (const k of ["commissionAmount", "commissionRate", "partnerPayout", "commissionFigee", "controle"]) delete c.booking[k];
      }
      return res.json({ contract: c });
    }
    res.json({ contract });
  } catch (err) {
    logger.error("getContract:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Signer le contrat (client) ────────────────────────────────────────────
export const signContract = async (req, res) => {
  try {
    const { id } = req.params;
    const { signature, clientEmail } = req.body; // base64 canvas image

    if (!signature) return res.status(400).json({ message: "Signature requise." });
    // Une signature manuscrite (canvas) ne dépasse jamais quelques dizaines de Ko —
    // 2 Mo est déjà large, et bloque tout payload énorme déguisé en "signature".
    const signatureCheck = validateImageDataUri(signature, 2 * 1024 * 1024);
    if (!signatureCheck.ok) {
      return res.status(400).json({ message: `Signature invalide : ${signatureCheck.message}` });
    }
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).json({ message: "Contrat introuvable." });
    }

    const contract = await Contract.findById(id).populate({
      path: "booking",
      select: "client clientInfo",
    });
    if (!contract) return res.status(404).json({ message: "Contrat introuvable." });
    if (contract.isSigned) return res.status(409).json({ message: "Contrat déjà signé." });

    // Vérification sécurité : seul le client concerné peut signer.
    //
    // Faille CRITIQUE corrigée (audit sécurité 2026-09) : tout ce bloc était
    // enfermé dans `if (booking) { … }` SANS `else`. Or `contract.booking` est
    // un populate : il vaut `null` dès que la réservation a disparu — cas
    // réellement atteignable, adminDeleteBooking supprimant la réservation sans
    // son contrat. Sur un contrat orphelin, plus AUCUN contrôle ne s'appliquait
    // et la route étant en `optionalAuth`, un ANONYME pouvait y apposer une
    // signature juridiquement opposable, avec son IP dans les métadonnées.
    // Échec FERMÉ : pas de réservation rattachée ⇒ personne ne signe.
    const booking = contract.booking;
    if (!booking) {
      return res.status(409).json({
        message: "Ce contrat n'est plus rattaché à une réservation — contactez le service client VIT AUTO.",
      });
    }

    const bookingClientId    = booking.client?.toString();
    const bookingClientEmail = booking.clientInfo?.email?.toLowerCase();
    const requestUserId      = req.user?._id?.toString();
    const requestEmail       = (clientEmail || "").toLowerCase();

    const isAuthorizedById    = requestUserId && bookingClientId && requestUserId === bookingClientId;
    const isAuthorizedByEmail = requestEmail && bookingClientEmail && requestEmail === bookingClientEmail;

    if (!isAuthorizedById && !isAuthorizedByEmail) {
      return res.status(403).json({ message: "Vous n'êtes pas autorisé à signer ce contrat." });
    }

    contract.isSigned        = true;
    contract.signedAt        = new Date();
    contract.clientSignature = signature;
    contract.status          = "signed";
    contract.signatureMetadata = {
      ip:        req.ip || req.headers["x-forwarded-for"] || "unknown",
      userAgent: req.headers["user-agent"] || "unknown",
      timestamp: new Date(),
    };
    await contract.save();

    res.json({ contract });
  } catch (err) {
    logger.error("signContract:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// ── Contrats du partenaire connecté ──────────────────────────────────────
export const getPartnerContracts = async (req, res) => {
  try {
    // Un administrateur supervise TOUS les contrats. Le filtre partait des
    // véhicules/chauffeurs lui appartenant — un admin n'en possède aucun, il
    // recevait donc systématiquement une liste vide, alors que canAccessContract
    // l'autorise déjà explicitement sur un contrat pris isolément : il pouvait
    // ouvrir un contrat dont il connaissait l'identifiant, mais n'avait aucun
    // moyen d'en obtenir la liste.
    if (agitEnAdmin(req, "bookings")) {
      const contracts = await Contract.find({})
        .populate("booking", "reference type status montantTotal")
        .sort({ createdAt: -1 })
        .limit(500);
      return res.json({ contracts });
    }

    const [myVehicles, myDrivers] = await Promise.all([
      Vehicle.find({ owner: req.user._id }).limit(0).select("_id"),
      Driver.find({ owner: req.user._id }).limit(0).select("_id"),
    ]);
    const vehicleIds = myVehicles.map((v) => v._id);
    const driverIds  = myDrivers.map((d) => d._id);

    const myBookings = await Booking.find({
      $or: [{ vehicle: { $in: vehicleIds } }, { driver: { $in: driverIds } }],
    }).limit(0).select("_id");

    const bookingIds = myBookings.map((b) => b._id);

    const contracts = await Contract.find({ booking: { $in: bookingIds } })
      .populate("booking", "reference type status montantTotal")
      .sort({ createdAt: -1 });

    // ── LOI / Founding Partner Agreement ──────────────────────────────────
    // "Mes contrats" ne montrait jusqu'ici que les contrats de réservation —
    // le partenaire devait savoir naviguer ailleurs (onboarding) pour
    // retrouver sa LOI/son Agreement signés, absents de ce répertoire
    // unique. Manque réel trouvé en audit.
    const onboarding = await PartnerOnboarding.findOne({ userId: req.user._id })
      .select("loi.sentAt loi.signedAt agreement.sentAt agreement.signedAt")
      .lean();

    const legalDocuments = [];
    if (onboarding?.loi?.sentAt) {
      legalDocuments.push({
        key: "loi",
        label: "Lettre d'intention (LOI)",
        sentAt: onboarding.loi.sentAt,
        signedAt: onboarding.loi.signedAt,
        isSigned: !!onboarding.loi.signedAt,
        pdfUrl: "/api/partner-onboarding/my/loi/pdf",
      });
    }
    if (onboarding?.agreement?.sentAt) {
      legalDocuments.push({
        key: "agreement",
        label: "Accord Founding Partner",
        sentAt: onboarding.agreement.sentAt,
        signedAt: onboarding.agreement.signedAt,
        isSigned: !!onboarding.agreement.signedAt,
        pdfUrl: "/api/partner-onboarding/my/agreement/pdf",
      });
    }

    res.json({ contracts, legalDocuments });
  } catch (err) {
    logger.error("getPartnerContracts:", err);
    res.status(500).json({ message: "Erreur serveur." });
  }
};
