// ══════════════════════════════════════════════════════════════════════════════
// « MON POSTE » — accueil de l'administrateur selon son poste (lot 2, 2026-12-10)
//
// Demande de l'exploitant : des interfaces d'administration différentes selon
// le rôle, compréhensibles, avec un plein contrôle réservé à l'admin général.
// Chaque administrateur arrive sur SA file de travail : uniquement ce qui
// relève de ses domaines (mêmes domaines que requireAdminScope), avec pour
// chaque file le nombre de dossiers, l'ancienneté du plus vieux et le nombre
// de dossiers en retard sur le délai cible. L'admin général voit en plus la
// charge de chaque poste et qui l'occupe — un poste sans titulaire, c'est lui
// qui le couvre.
//
// Les comptes sont faits côté serveur (countDocuments) : les pastilles du menu
// reposent sur des listes chargées et plafonnées ; ici, le chiffre est exact.
// Lecture seule : aucune écriture, aucune donnée personnelle renvoyée.
// ══════════════════════════════════════════════════════════════════════════════

import Booking from "../models/Booking.js";
import IETransaction from "../models/IETransaction.js";
import Litige from "../models/Litige.js";
import User from "../models/User.js";
import Vehicle from "../models/Vehicle.js";
import Driver from "../models/Driver.js";
import Activity from "../models/Activity.js";
import SparePart from "../models/SparePart.js";
import PartnerVerification from "../models/PartnerVerification.js";
import PartnerCertification from "../models/PartnerCertification.js";
import PartnerOnboarding from "../models/PartnerOnboarding.js";
import PartnerSectorRequest from "../models/PartnerSectorRequest.js";
import Report from "../models/Report.js";
import SupportTicket from "../models/SupportTicket.js";
import ImportExportRequest from "../models/ImportExportRequest.js";
import ImporterPartnerProfile from "../models/ImporterPartnerProfile.js";
import ServiceRequest from "../models/ServiceRequest.js";
import InsuranceRequest from "../models/InsuranceRequest.js";
import Invoice from "../models/Invoice.js";
import DemandeValidation from "../models/DemandeValidation.js";
import SalesLead from "../models/SalesLead.js";
import { ADMIN_POSTES, isGeneralAdmin, posteDe } from "../constants/adminScopes.js";

const H = 60 * 60 * 1000;
const NIVEAUX_CERTIF = [1, 2, 3, 4, 5, 6, 7];

// Une file = une décision qui attend un administrateur.
//   domaine : domaine d'administration qui en a la charge (requireAdminScope)
//   tab     : onglet où la traiter
//   date    : champ qui date l'attente (le plus ancien = le plus pressé)
//   delaiH  : délai cible ; au-delà, le dossier est « en retard »
//   urgent  : un client ou un partenaire attend une réponse pour avancer
export const FILES_ADMIN = [
  { cle: "demandes_reservation", libelle: "Demandes de réservation à valider", domaine: "bookings", tab: "pending_validation",
    modele: Booking, filtre: () => ({ "adminValidation.status": "pending" }), date: "createdAt", delaiH: 2, urgent: true },
  { cle: "litiges", libelle: "Litiges à instruire", domaine: "bookings", tab: "litiges",
    modele: Litige, filtre: () => ({ etat: { $in: ["opened", "evidence_requested", "under_review"] } }), date: "createdAt", delaiH: 24, urgent: true },
  { cle: "essais_vente", libelle: "Demandes d'essai (vente) non traitées", domaine: "bookings", tab: "sales_leads",
    modele: SalesLead, filtre: () => ({ status: "NEW" }), date: "createdAt", delaiH: 24 },

  { cle: "chauffeurs", libelle: "Profils chauffeur à valider", domaine: "catalogue", tab: "chauffeurs",
    modele: Driver, filtre: () => ({ status: "pending", demo: { $ne: true } }), date: "createdAt", delaiH: 24, urgent: true },
  { cle: "annonces", libelle: "Annonces véhicule à valider", domaine: "catalogue", tab: "catalogue",
    modele: Vehicle, filtre: () => ({ status: "pending", demo: { $ne: true } }), date: "createdAt", delaiH: 24 },
  { cle: "activites", libelle: "Activités de loisirs à valider", domaine: "catalogue", tab: "activites",
    modele: Activity, filtre: () => ({ status: "pending" }), date: "createdAt", delaiH: 24 },
  { cle: "pieces", libelle: "Pièces détachées à valider", domaine: "catalogue", tab: "pieces",
    modele: SparePart, filtre: () => ({ status: "pending" }), date: "createdAt", delaiH: 24 },

  { cle: "kyc", libelle: "Identités (KYC) à examiner", domaine: "kyc", tab: "kyc",
    modele: User, filtre: () => ({ kycStatus: { $in: ["EN_ATTENTE", "A_REVOIR_MANUELLEMENT"] }, kycSubmittedAt: { $ne: null } }), date: "kycSubmittedAt", delaiH: 24 },
  { cle: "verif_partenaires", libelle: "Vérifications de partenaires en cours", domaine: "partners", tab: "partner_verif",
    modele: PartnerVerification, filtre: () => ({ status: { $in: ["en_attente", "en_cours"] } }), date: "createdAt", delaiH: 72 },
  { cle: "certifications", libelle: "Certifications partenaire à examiner", domaine: "partners", tab: "certification",
    modele: PartnerCertification, filtre: () => ({ $or: NIVEAUX_CERTIF.map((n) => ({ [`level${n}.status`]: "submitted" })) }), date: "updatedAt", delaiH: 72 },
  { cle: "fondateurs", libelle: "Dossiers Partenaire Fondateur soumis", domaine: "partners", tab: "founding_partners",
    modele: PartnerOnboarding, filtre: () => ({ status: { $in: ["soumis", "en_review"] } }), date: "updatedAt", delaiH: 72 },
  { cle: "secteurs", libelle: "Demandes d'ouverture de secteur", domaine: "partners", tab: "secteurs",
    modele: PartnerSectorRequest, filtre: () => ({ status: "pending" }), date: "createdAt", delaiH: 48 },

  { cle: "signalements", libelle: "Signalements à traiter", domaine: "moderation", tab: "reports",
    modele: Report, filtre: () => ({ status: "en_attente" }), date: "createdAt", delaiH: 48 },
  { cle: "assistance", libelle: "Demandes d'assistance ouvertes", domaine: "support", tab: "assistance",
    modele: SupportTicket, filtre: () => ({ status: { $in: ["open", "in_progress"] } }), date: "createdAt", delaiH: 24, urgent: true },

  { cle: "achats_directs", libelle: "Achats directs import-export à valider", domaine: "import_export", tab: "import_export",
    modele: IETransaction, filtre: () => ({ directPurchase: true, "adminValidation.status": "pending" }), date: "createdAt", delaiH: 4, urgent: true },
  { cle: "demandes_ie", libelle: "Demandes import-export reçues", domaine: "import_export", tab: "import_export",
    modele: ImportExportRequest, filtre: () => ({ status: "pending" }), date: "createdAt", delaiH: 48 },
  { cle: "exportateurs", libelle: "Profils exportateur à valider", domaine: "import_export", tab: "exportateurs",
    modele: ImporterPartnerProfile, filtre: () => ({ status: "pending" }), date: "submittedAt", delaiH: 72 },

  { cle: "services", libelle: "Demandes de service à traiter", domaine: "finance", tab: "service_requests",
    modele: ServiceRequest, filtre: () => ({ status: "pending" }), date: "createdAt", delaiH: 48 },
  { cle: "assurance", libelle: "Demandes d'assurance à traiter", domaine: "finance", tab: "assurance",
    modele: InsuranceRequest, filtre: () => ({ status: "pending" }), date: "createdAt", delaiH: 48 },
  { cle: "factures_echues", libelle: "Factures échues à relancer", domaine: "finance", tab: "factures",
    modele: Invoice, filtre: (now) => ({ $or: [{ status: "overdue" }, { status: { $in: ["pending", "partially_paid"] }, dueDate: { $lt: now } }] }), date: "dueDate", delaiH: 72 },

  // Réservé à la Direction : les actions sensibles en double validation.
  { cle: "double_validation", libelle: "Actions sensibles à approuver", domaine: "super_admin", tab: "validations",
    modele: DemandeValidation, filtre: (now) => ({ statut: "en_attente", expireLe: { $gt: now } }), date: "createdAt", delaiH: 24, urgent: true },
];

// Domaines dont le compte a la charge (l'admin général : tous).
export function domainesDe(user) {
  if (isGeneralAdmin(user)) return null; // null = tous
  return (user?.adminScope || []).filter((d) => d !== "lecture_seule");
}

async function mesurerFile(f, now) {
  const filtre = f.filtre(now);
  const limite = new Date(now.getTime() - f.delaiH * H);
  const [n, enRetard, plusAncien] = await Promise.all([
    f.modele.countDocuments(filtre),
    f.modele.countDocuments({ $and: [filtre, { [f.date]: { $lt: limite } }] }),
    f.modele.findOne(filtre).sort({ [f.date]: 1 }).select(f.date).lean(),
  ]);
  return {
    cle: f.cle, libelle: f.libelle, domaine: f.domaine, tab: f.tab, delaiH: f.delaiH, urgent: !!f.urgent,
    n, enRetard, plusAncien: plusAncien?.[f.date] || null,
  };
}

/**
 * Accueil « Mon poste » du compte connecté.
 * @returns {{ poste, files, charge? }}
 */
export async function monPoste(user, now = new Date()) {
  const general = isGeneralAdmin(user);
  const cle = posteDe(general ? [] : user?.adminScope || []);
  const poste = cle === "personnalise"
    ? { cle, label: "Poste personnalisé", desc: "Domaines attribués un à un par la Direction." }
    : { cle, label: ADMIN_POSTES[cle].label, desc: ADMIN_POSTES[cle].desc };
  poste.domaines = general ? ["tous"] : (user?.adminScope || []);

  const mesDomaines = domainesDe(user);
  const miennes = FILES_ADMIN.filter((f) => mesDomaines === null || mesDomaines.includes(f.domaine));
  const files = await Promise.all(miennes.map((f) => mesurerFile(f, now)));
  // Le plus pressé d'abord : retards, puis urgences, puis volume.
  files.sort((a, b) => (b.enRetard > 0) - (a.enRetard > 0) || (b.urgent && b.n > 0) - (a.urgent && a.n > 0) || b.n - a.n);

  if (!general) return { poste, files };

  // ── Charge par poste (Direction seulement) ────────────────────────────────
  const admins = await User.find({ role: "admin", isActive: { $ne: false } })
    .select("firstName lastName adminScope").lean();
  const charge = Object.entries(ADMIN_POSTES)
    .filter(([k]) => !["direction", "lecture_seule"].includes(k))
    .map(([k, p]) => {
      const sesFiles = files.filter((f) => p.scopes.includes(f.domaine));
      const titulaires = admins.filter((a) => !isGeneralAdmin(a) && posteDe(a.adminScope) === k)
        .map((a) => `${a.firstName || ""} ${a.lastName || ""}`.trim() || "Administrateur");
      return {
        cle: k, label: p.label,
        n: sesFiles.reduce((s, f) => s + f.n, 0),
        enRetard: sesFiles.reduce((s, f) => s + f.enRetard, 0),
        titulaires,
      };
    });
  return { poste, files, charge };
}
