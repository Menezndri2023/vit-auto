// ════════════════════════════════════════════════════════════════════════════
// « À TRAITER » — toutes les demandes qui attendent la réponse d'un partenaire
// (lot D2, 22/12/2026)
// ════════════════════════════════════════════════════════════════════════════
// Avant : les réservations dans « Commandes », les essais dans « Mes
// opportunités », l'import-export sur sa page de suivi, les embauches et la
// logistique ailleurs encore — aucun endroit ne disait « voici ce qui attend
// votre réponse », alors qu'une réservation expire au bout de 2 h.
//
// Lecture seule : chaque réponse passe par la route EXISTANTE de son type
// (mêmes contrôles, mêmes notifications) — rien n'est dupliqué ici.
//  • accepter: "direct"   → un geste (réservation, import-export, embauche) ;
//  • accepter: "ouvrir"   → la réponse demande une saisie (créneau d'essai,
//    décision de financement, devis logistique) : on ouvre le bon écran ;
//  • refuser:  "motif"    → motif demandé, comme partout ailleurs.
import Booking from "../models/Booking.js";
import Vehicle from "../models/Vehicle.js";
import Driver from "../models/Driver.js";
import Activity from "../models/Activity.js";
import SparePart from "../models/SparePart.js";
import SalesLead from "../models/SalesLead.js";
import IETransaction from "../models/IETransaction.js";
import DriverEmployment from "../models/DriverEmployment.js";
import DemandeLogistique from "../models/DemandeLogistique.js";
import Prestataire from "../models/Prestataire.js";
import { DELAI_REPONSE_MS } from "../utils/partnerResponseReminders.js";
import { STATUTS_TERMINAUX } from "../constants/logistique.js";
import logger from "../utils/logger.js";

const LIBELLE_SERVICE = {
  location: "Location", essai: "Essai", chauffeur: "Chauffeur", leasing: "Leasing", activite: "Activité", piece: "Pièce",
};

// Prénom + initiale : assez pour reconnaître la demande, rien de plus.
const nomCourt = (prenom, nom) => [prenom, nom ? `${String(nom).trim()[0]}.` : null].filter(Boolean).join(" ") || "Client";
// Libellés en français conservés (compatibilité) ; `cles` permet au site de
// composer le même texte dans la langue du partenaire (30/12/2026).
const titreDefaut = (titre, defaut, cle) => (titre === defaut ? cle : null);

const jour = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);

async function reservations(userId) {
  const [v, d, a, p] = await Promise.all([
    Vehicle.find({ owner: userId }).select("_id").limit(0).lean(),
    Driver.find({ owner: userId }).select("_id").limit(0).lean(),
    Activity.find({ owner: userId }).select("_id").limit(0).lean(),
    SparePart.find({ owner: userId }).select("_id").limit(0).lean(),
  ]);
  const ids = (l) => l.map((x) => x._id);
  const liste = await Booking.find({
    status: "pending",
    "adminValidation.status": "approved",
    $or: [{ vehicle: { $in: ids(v) } }, { driver: { $in: ids(d) } }, { activity: { $in: ids(a) } }, { part: { $in: ids(p) } }],
  })
    .select("reference type clientInfo.firstName clientInfo.lastName createdAt partnerNotifiedAt startDate endDate location.startDate location.endDate chauffeur.date vehicle driver activity part")
    .populate("vehicle", "title make model").populate("driver", "firstName lastName").populate("activity", "title").populate("part", "title")
    .sort({ partnerNotifiedAt: 1, createdAt: 1 }).limit(50).lean();
  return liste.map((b) => {
    const titre = b.vehicle?.title || [b.vehicle?.make, b.vehicle?.model].filter(Boolean).join(" ")
      || (b.driver ? `${b.driver.firstName || ""} ${b.driver.lastName || ""}`.trim() : null)
      || b.activity?.title || b.part?.title || "Votre annonce";
    const debut = b.location?.startDate || b.startDate || b.chauffeur?.date;
    const fin = b.location?.endDate || b.endDate;
    const notifie = b.partnerNotifiedAt || b.createdAt;
    return {
      type: "reservation",
      id: String(b._id),
      reference: b.reference || null,
      libelle: LIBELLE_SERVICE[b.type] || "Réservation",
      titre,
      detail: debut ? (fin && jour(fin) !== jour(debut) ? `Du ${jour(debut)} au ${jour(fin)}` : `Le ${jour(debut)}`) : null,
      cles: {
        libelle: LIBELLE_SERVICE[b.type] ? `service.${b.type}` : "reservation",
        titre: titreDefaut(titre, "Votre annonce", "annonce"),
        du: debut && fin && jour(fin) !== jour(debut) ? jour(debut) : null,
        au: debut && fin && jour(fin) !== jour(debut) ? jour(fin) : null,
        le: debut && !(fin && jour(fin) !== jour(debut)) ? jour(debut) : null,
      },
      client: nomCourt(b.clientInfo?.firstName, b.clientInfo?.lastName),
      recueLe: notifie,
      expireLe: new Date(new Date(notifie).getTime() + DELAI_REPONSE_MS),
      // Leasing : le vendeur statue d'abord sur le financement (fiche dédiée).
      accepter: b.type === "leasing" ? "ouvrir" : "direct",
      refuser: "motif",
      lien: "/vendor/dashboard?tab=commandes",
    };
  });
}

async function essais(userId) {
  const liste = await SalesLead.find({ partner: userId, status: "SENT_TO_PARTNER" })
    .select("reference client.firstName client.lastName listingSnapshot.title requestType requested.date milestones.sentToPartnerAt createdAt")
    .sort({ createdAt: 1 }).limit(50).lean();
  return liste.map((l) => ({
    type: "essai",
    id: String(l._id),
    reference: l.reference || null,
    libelle: l.requestType === "callback" ? "Rappel demandé" : "Demande d'essai",
    titre: l.listingSnapshot?.title || "Votre véhicule",
    detail: l.requested?.date ? `Souhaité le ${jour(l.requested.date)}` : null,
    cles: {
      libelle: l.requestType === "callback" ? "rappel" : "essai",
      titre: l.listingSnapshot?.title ? null : "vehicule",
      souhaite: l.requested?.date ? jour(l.requested.date) : null,
    },
    client: nomCourt(l.client?.firstName, l.client?.lastName),
    recueLe: l.milestones?.sentToPartnerAt || l.createdAt,
    expireLe: null,
    accepter: "ouvrir", // créneau et lieu de rendez-vous à saisir
    refuser: "ouvrir",
    lien: "/vendor/dashboard?tab=opportunites",
  }));
}

async function importExport(userId) {
  const liste = await IETransaction.find({
    partner: userId, status: "reserved",
    // Achat direct pas encore validé : invisible du partenaire (règle existante).
    $or: [{ directPurchase: { $ne: true } }, { "adminValidation.status": "approved" }],
  })
    .select("listing client createdAt").populate("listing", "title").populate("client", "firstName lastName")
    .sort({ createdAt: 1 }).limit(50).lean();
  return liste.map((t) => ({
    type: "import_export",
    id: String(t._id),
    reference: null,
    libelle: "Réservation import-export",
    titre: t.listing?.title || "Votre annonce",
    cles: { libelle: "ie", titre: t.listing?.title ? null : "annonce" },
    detail: null,
    client: nomCourt(t.client?.firstName, t.client?.lastName),
    recueLe: t.createdAt,
    expireLe: null,
    accepter: "direct",
    refuser: "motif",
    lien: `/import-export/transaction/${t._id}`,
  }));
}

async function embauches(userId) {
  const mesChauffeurs = await Driver.find({ owner: userId }).select("_id").limit(0).lean();
  if (!mesChauffeurs.length) return [];
  const liste = await DriverEmployment.find({
    driver: { $in: mesChauffeurs.map((d) => d._id) }, status: "pending", "adminReview.status": "forwarded",
  })
    .populate("driver", "firstName lastName").populate("employer", "firstName lastName")
    .sort({ createdAt: 1 }).limit(50).lean();
  return liste.map((e) => ({
    type: "embauche",
    id: String(e._id),
    reference: null,
    libelle: "Proposition d'embauche",
    cles: { libelle: "embauche", titre: e.driver ? null : "profil" },
    titre: e.driver ? `${e.driver.firstName || ""} ${e.driver.lastName || ""}`.trim() : "Votre profil chauffeur",
    detail: null,
    client: nomCourt(e.employer?.firstName, e.employer?.lastName),
    recueLe: e.createdAt,
    expireLe: null,
    accepter: "direct",
    refuser: "motif",
    lien: "/vendor/dashboard?tab=dashboard",
  }));
}

async function logistique(userId) {
  const prest = await Prestataire.findOne({ user: userId, statut: "actif" }).select("_id").lean();
  if (!prest) return [];
  const liste = await DemandeLogistique.find({
    sollicitations: { $elemMatch: { prestataire: prest._id, reponse: "en_attente" } },
    statut: { $nin: STATUTS_TERMINAUX },
  }).select("reference typeBesoin depart arrivee dateSouhaitee sollicitations createdAt").sort({ createdAt: 1 }).limit(50).lean();
  return liste.map((d) => {
    const s = (d.sollicitations || []).find((x) => String(x.prestataire) === String(prest._id));
    return {
      type: "logistique",
      id: String(d._id),
      reference: d.reference || null,
      libelle: "Demande logistique",
      cles: { libelle: "logistique", souhaite: d.dateSouhaitee ? jour(d.dateSouhaitee) : null },
      titre: `${d.depart?.ville || "?"} → ${d.arrivee?.ville || "?"}`,
      detail: d.dateSouhaitee ? `Souhaité le ${jour(d.dateSouhaitee)}` : null,
      client: null,
      recueLe: s?.solliciteLe || d.createdAt,
      expireLe: null,
      accepter: "ouvrir", // intérêt puis devis, sur l'espace prestataire
      refuser: "ouvrir",
      lien: `/transit/logistique/${d._id}`,
    };
  });
}

// Toutes les demandes en attente, les plus pressées d'abord (échéance, puis ancienneté).
export async function demandesATraiter(userId) {
  const sources = [reservations, essais, importExport, embauches, logistique];
  const resultats = await Promise.all(sources.map((f) => f(userId).catch((err) => {
    logger.warn(`[demandesATraiter] ${f.name} non lue :`, err.message);
    return [];
  })));
  return resultats.flat().sort((a, b) => {
    if (a.expireLe && b.expireLe) return new Date(a.expireLe) - new Date(b.expireLe);
    if (a.expireLe) return -1;
    if (b.expireLe) return 1;
    return new Date(a.recueLe) - new Date(b.recueLe);
  });
}
