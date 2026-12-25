import express from "express";
import rateLimit from "../utils/limiteDebit.js"; // plafond ×N si relayé par Vercel
import * as b from "../controllers/bookingController.js";
import { authorizeAdmin, requireAdminScope, exigerContactVerifie } from "../middleware/auth.js";
import { exigeOutil } from "../services/planAccess.js";
// `authenticate` provient de middleware/team.js et non de middleware/auth.js :
// il enchaîne l'authentification habituelle avec la délégation d'accès des
// comptes d'équipe (un agent travaille sur les annonces et les réservations de
// son employeur). Cette délégation est montée ICI et sur les réservations
// UNIQUEMENT — jamais sur /api/auth ni /api/users, où elle donnerait à un agent
// la main sur le compte de son employeur.
//
// Sans compte d'équipe — le cas de tous les comptes aujourd'hui — le second
// maillon ressort immédiatement et le comportement est identique à avant.
import { authenticateEtDeleguer as authenticate } from "../middleware/team.js";
import { validateObjectId } from "../middleware/validateObjectId.js";
import { generateReceiptPDF } from "../utils/pdfGenerator.js";
import Booking from "../models/Booking.js";
import { makeRateLimitStore } from "../utils/rateLimitStore.js";

const router = express.Router();
const vid = validateObjectId();

// Créer une réservation déclenche des écritures DB + emails/notifications par
// appel — le apiLimiter générique (300/10min) restait trop permissif pour un
// point d'entrée aussi coûteux, accessible sans authentification.
const createBookingLimiter = rateLimit({
  store: makeRateLimitStore("bookings"),
  windowMs:        10 * 60 * 1000,
  max:             30,
  message:         { message: "Trop de réservations créées. Réessayez plus tard." },
  standardHeaders: true,
  legacyHeaders:   false,
});

// ── Public : réponse du partenaire depuis l'e-mail (lot D3, 22/12/2026) ──
// Le jeton signé fait foi ; plafond serré contre l'essai de jetons.
const reponseEmailLimiter = rateLimit({
  store: makeRateLimitStore("reponse-email"),
  windowMs: 10 * 60 * 1000, max: 30,
  message: { message: "Trop de tentatives. Réessayez plus tard." },
  standardHeaders: true, legacyHeaders: false,
});
router.get("/reponse-email",  reponseEmailLimiter, b.getReponseEmail);
router.post("/reponse-email", reponseEmailLimiter, b.postReponseEmail);

// ── Public : lien de mission du chauffeur salarié (lot « Intervenants », 24/12/2026) ──
// Jeton aléatoire de 256 bits ; plafond assez large pour une position toutes
// les 10 s pendant le trajet, assez serré contre l'essai de jetons.
const missionLimiter = rateLimit({
  store: makeRateLimitStore("lien-mission"),
  windowMs: 10 * 60 * 1000, max: 150,
  message: { message: "Trop de requêtes. Réessayez dans quelques minutes." },
  standardHeaders: true, legacyHeaders: false,
});
router.get("/mission/:jeton",           missionLimiter, b.lireMissionParLien);
router.post("/mission/:jeton/etape",    missionLimiter, b.avancerMissionParLien);
router.post("/mission/:jeton/position", missionLimiter, b.positionMissionParLien);
router.post("/mission/:jeton/remise",   missionLimiter, b.remiseMissionParLien);
router.post("/mission/:jeton/retour",   missionLimiter, b.retourMissionParLien);
router.post("/mission/:jeton/billet",   missionLimiter, b.billetSeanceParLien); // guide : billets de SA séance (lot Loisirs)
router.post("/mission/:jeton/rapport",  missionLimiter, b.rapportEssaiParLien); // commercial : compte rendu d'essai (lot Vendeur)
// Responsable du dossier d'un exportateur (lot import-export) : documents, expédition, transport.
router.post("/mission/:jeton/document",   missionLimiter, b.documentDossierParLien);
router.post("/mission/:jeton/expedition", missionLimiter, b.expeditionDossierParLien);
router.post("/mission/:jeton/transport",  missionLimiter, b.transportDossierParLien);

// ── Public : dates/créneaux déjà occupés ──────────────────
router.get("/vehicle/:vehicleId/occupied-dates", b.getVehicleOccupiedDates);
router.get("/driver/:driverId/occupied-slots",   b.getDriverOccupiedSlots);
router.get("/activity/:activityId/occupied-slots", b.getActivityOccupiedSlots);
router.get("/vehicle/:vehicleId/essai-slots",    b.getEssaiOccupiedSlots);

// ── Création réservation ────────────────────────────────────────────────
// Booking Engine (2026-09) : passé d'`optionalAuth` (réservation invité
// autorisée) à `authenticate` — le Niveau 1 de vérification (téléphone/email
// vérifié, voir createBooking) est désormais obligatoire pour réserver, donc
// un compte l'est nécessairement aussi. L'inscription reste rapide (OTP déjà
// existant, authController.js) — pas de nouveau parcours d'inscription requis.
router.post("/", createBookingLimiter, authenticate, exigerContactVerifie, b.createBooking);
// ── Panier : plusieurs véhicules réservés en une fois (auth requise, pas de
// panier invité) ──────────────────────────────────────────
router.post("/batch", createBookingLimiter, authenticate, exigerContactVerifie, b.createBookingsBatch);

// ── Client connecté ───────────────────────────────────────
router.get("/mine",                    authenticate, b.getMyBookings);
router.patch("/:id/validate",          vid, authenticate, b.validateTransaction);
router.patch("/:id/cancel",            vid, authenticate, b.cancelBookingByClient);
router.patch("/:id/modify",            vid, authenticate, b.modifyBookingDates);
router.patch("/:id/extend",            vid, authenticate, b.extendBooking);
router.patch("/:id/driver-arrived",    vid, authenticate, b.markDriverArrived);   // client confirme l'arrivée du chauffeur
router.patch("/:id/complete-mission",  vid, authenticate, b.completeMission);      // client clôt la mission chauffeur

// ── Partenaire connecté ───────────────────────────────────
router.get("/partner",                    authenticate, b.getPartnerBookings);
router.get("/partner/stats",              authenticate, b.getPartnerStats);
router.get("/partner/analytics",          authenticate, b.getPartnerAnalytics);
router.get("/partner/export",             authenticate, b.exportPartnerBookings);
router.patch("/:id/status",              vid, authenticate, b.updateBookingStatus);
router.patch("/:id/transaction",         vid, authenticate, b.recordTransaction);
router.patch("/:id/partner-confirm",     vid, authenticate, b.partnerConfirm);
// État des lieux photo au départ et au retour — outil du palier Business.
// Ce qu'il change : `claimCaution` permettait de retenir sur la caution sans
// qu'aucune preuve existe, et l'administration arbitrait parole contre parole.
router.patch("/:id/etat-des-lieux",      vid, authenticate, exigeOutil("etatDesLieux"), b.enregistrerEtatDesLieux);
// Report de séance — outil du palier Business. Le PARTENAIRE propose une
// nouvelle date (verrouillé), le CLIENT accepte ou refuse (jamais verrouillé :
// répondre à une proposition qu'on lui fait ne s'achète pas).
router.patch("/:id/report-seance",       vid, authenticate, exigeOutil("reportSeance"), b.proposerReportSeance);
router.patch("/:id/report-seance/reponse", vid, authenticate, b.repondreReportSeance);
// Mise à disposition longue durée — outil du palier Business. Le contrat et
// sa remise se CONFIGURENT sur le profil chauffeur (verrouillé là, voir
// driverController.normaliserMiseADisposition) ; ici on ne fait que lire
// l'échéancier et constater un règlement, ce qui ne s'achète pas : un
// partenaire redescendu d'abonnement doit pouvoir tenir la comptabilité des
// contrats déjà signés.
router.get("/:id/echeancier",            vid, authenticate, b.consulterEcheancier);
router.patch("/:id/echeance/:numero",    vid, authenticate, b.reglerEcheance);
// Billet à QR code — outil du palier Premium. ÉMETTRE lit le palier du
// PARTENAIRE (le client n'achète rien) ; SCANNER n'est pas verrouillé :
// honorer un billet déjà émis n'est pas un achat, et un partenaire redescendu
// d'abonnement laisserait sinon à la porte des clients munis du QR code qu'il
// leur a lui-même envoyé. Le scan cherche par jeton, donc hors de /:id.
router.post("/billet/scan",              authenticate, b.scannerBillet);
router.get("/:id/billet",                vid, authenticate, b.emettreBillet);
router.patch("/:id/partner-kyc-verify",  vid, authenticate, b.partnerVerifyKyc);
// Booking Engine (2026-09) — alternative proposée par le partenaire, réponse
// du client (voir server/services/bookingActionService.js).
router.post("/:id/alternative",          vid, authenticate, b.proposeBookingAlternative);
router.patch("/:id/alternative-response", vid, authenticate, b.respondBookingAlternative);
// Booking Engine (2026-09) — suivi de livraison.
router.patch("/:id/delivery/on-the-way", vid, authenticate, b.markBookingVehicleOnTheWay);
router.patch("/:id/delivery/delivered",  vid, authenticate, b.markBookingVehicleDelivered);
// Suivi de livraison en direct : étapes, carte, distance, arrivée estimée.
// Intervenants d'une société : confier la mission à un autre chauffeur, lien de mission.
router.get("/:id/intervenants",                vid, authenticate, b.listerIntervenants);
router.patch("/:id/intervenant",               vid, authenticate, b.remplacerIntervenant);
router.post("/:id/lien-mission",               vid, authenticate, b.emettreLienMission);
router.get("/:id/suivi-livraison",            vid, authenticate, b.lireSuiviLivraison);
router.post("/:id/suivi-livraison/position",  vid, authenticate, b.partagerPositionLivraison);
// Contrôle VIT AUTO : réponse du client, code de remise (client), saisie (partenaire).
router.post("/:id/controle/reponse-client",   vid, authenticate, b.repondreControleClient);
router.get("/:id/code-remise",                vid, authenticate, b.lireCodeRemise);
router.post("/:id/code-remise",               vid, authenticate, b.saisirCodeRemise);
router.patch("/:id/caution",             vid, authenticate, b.claimCaution);
router.post("/:id/dispute-response",     vid, authenticate, b.respondToDispute);

// ── Détail commande ───────────────────────────────────────
router.get("/:id/detail",             vid, authenticate, b.getBookingDetail);

// ── Admin ─────────────────────────────────────────────────
// Gate admin obligatoire (audit 2026-08) — routes statiques AVANT "/" pour ne
// jamais être avalées par un futur "/:id".
router.get("/admin/pending-validation",   authenticate, authorizeAdmin, requireAdminScope("bookings"), b.getPendingValidationBookings);
router.patch("/:id/admin-validate",       vid, authenticate, authorizeAdmin, requireAdminScope("bookings"), b.adminValidateBooking);
router.get("/",                           authenticate, authorizeAdmin, requireAdminScope("bookings"), b.getAllBookings);
router.get("/admin/export",               authenticate, authorizeAdmin, requireAdminScope("bookings"), b.exportBookings);
router.get("/admin/stats-full",           authenticate, authorizeAdmin, requireAdminScope("bookings"), b.getAdminBookingStats);
router.get("/admin/financing",            authenticate, authorizeAdmin, requireAdminScope("finance"), b.getFinancingRequests);
router.patch("/:id/financing-decision",   vid, authenticate, authorizeAdmin, requireAdminScope("finance"), b.setFinancingDecision);
// Le vendeur statue sur la demande de financement (2026-12-13) — contrôle
// propriétaire/admin dans le contrôleur.
router.patch("/:id/financing-response",   vid, authenticate, b.setFinancingDecision);
router.patch("/:id/admin-status",         vid, authenticate, authorizeAdmin, requireAdminScope("bookings"), b.updateBookingStatus);
router.patch("/:id/admin-force-complete", vid, authenticate, authorizeAdmin, requireAdminScope("bookings"), b.adminForceComplete);
router.patch("/:id/resolve-dispute",      vid, authenticate, authorizeAdmin, requireAdminScope("bookings"), b.resolveDispute);
router.delete("/:id/admin-delete",        vid, authenticate, authorizeAdmin, requireAdminScope("bookings"), b.adminDeleteBooking);

// ── PDF reçu de réservation ───────────────────────────────
router.get("/:id/receipt",             vid, authenticate, async (req, res) => {
  try {
    // `owner` DOIT être sélectionné : sans lui, vOwner valait toujours undefined
    // et le partenaire — pourtant la partie à qui le reçu tripartite est destiné
    // — recevait systématiquement 403 sur son propre dossier. Les réservations
    // chauffeur et activité n'étaient pas couvertes du tout.
    const booking = await Booking.findById(req.params.id)
      .populate("vehicle",  "title marque modele owner")
      .populate("driver",   "owner")
      .populate("activity", "owner title")
      .populate("part",     "owner title")
      .populate("client",   "firstName lastName email");
    if (!booking) return res.status(404).json({ message: "Réservation introuvable." });
    const uid      = req.user._id.toString();
    const clientId = booking.client?._id?.toString() || booking.client?.toString();
    const isClient = clientId && clientId === uid;
    const isOwner  = [booking.vehicle?.owner, booking.driver?.owner, booking.activity?.owner, booking.part?.owner]
      .some((o) => o && (o._id?.toString() || o.toString()) === uid);
    if (!isClient && !isOwner && req.user.role !== "admin") {
      return res.status(403).json({ message: "Accès refusé." });
    }
    generateReceiptPDF(booking, res);
  } catch { res.status(500).json({ message: "Erreur génération PDF." }); }
});

export default router;
