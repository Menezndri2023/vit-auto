// ── Verrou d'exécution des planificateurs, partagé entre instances ──────────
//
// Les six planificateurs du serveur (rappels de réservation, réponse
// partenaire, demandes d'essai, relances partenaires, comptes incomplets,
// rapports mensuels) tournent en mémoire par setInterval — choix assumé pour
// ne pas charger Redis. Ils supposaient UNE seule instance d'API : à deux
// instances (montée en charge sur Render, ou chevauchement pendant un
// redéploiement), chaque cycle s'exécutait deux fois — rappel envoyé en
// double, ou deux fois le même rapport mensuel.
//
// Ce verrou règle le problème sans Redis : un document par planificateur dans
// `schedulerlocks`, pris par un findOneAndUpdate atomique (upsert) qui ne
// réussit que si le verrou est libre ou expiré. Une instance qui meurt en
// plein cycle ne bloque rien : le verrou expire de lui-même (dureeMs).
import mongoose from "mongoose";
import os from "os";
import logger from "./logger.js";
import { nonBloquant } from "./nonBloquant.js";

const schema = new mongoose.Schema({
  _id:        { type: String },            // nom du planificateur
  holder:     { type: String, default: null },
  acquiredAt: { type: Date, default: null },
  expiresAt:  { type: Date, default: null },
  // Suivi pour l'administration (Santé système, 29/12/2026) : sans ces champs,
  // personne ne voyait si une tâche automatique (relances de litiges,
  // facturation, campagnes…) tournait encore ou échouait à chaque passage.
  dernierSucces: { type: Date, default: null },
  derniereErreur: { type: Date, default: null },
  messageErreur:  { type: String, default: null },
  dureeMs:        { type: Number, default: null },
}, { versionKey: false });

const SchedulerLock = mongoose.models.SchedulerLock || mongoose.model("SchedulerLock", schema);
const HOLDER = `${os.hostname()}#${process.pid}`;

// Exécute `fn` si le verrou `nom` est libre ; sinon renvoie { skipped: true }.
// `dureeMs` : durée maximale d'un cycle (au-delà, une autre instance peut
// reprendre la main même si celle-ci n'a pas libéré).
export async function avecVerrou(nom, dureeMs, fn) {
  const now = new Date();
  try {
    await SchedulerLock.findOneAndUpdate(
      { _id: nom, $or: [{ expiresAt: null }, { expiresAt: { $lte: now } }] },
      { $set: { holder: HOLDER, acquiredAt: now, expiresAt: new Date(now.getTime() + dureeMs) } },
      { upsert: true, returnDocument: "after" },
    );
  } catch (err) {
    // E11000 : le document existe avec un verrou encore valide (le filtre ne
    // l'a pas sélectionné, l'upsert a tenté un insert) — une autre instance
    // tient le cycle.
    if (err?.code === 11000) return { skipped: true };
    logger.error(`[SchedulerLock] ${nom} : prise de verrou impossible`, { error: err.message });
    return { skipped: true, error: err.message };
  }
  try {
    const result = await fn();
    await SchedulerLock.updateOne({ _id: nom }, { $set: { dernierSucces: new Date(), dureeMs: Date.now() - now.getTime() } }).catch(nonBloquant("schedulerLock"));
    return { skipped: false, result };
  } catch (err) {
    await SchedulerLock.updateOne({ _id: nom }, { $set: { derniereErreur: new Date(), messageErreur: String(err?.message || err).slice(0, 300), dureeMs: Date.now() - now.getTime() } })
      .catch(nonBloquant("schedulerLock"));
    throw err;
  } finally {
    // Libération : expiration immédiate (le document reste, prêt pour le
    // prochain cycle). Non bloquant si Mongo est indisponible à cet instant.
    await SchedulerLock.updateOne({ _id: nom, holder: HOLDER }, { $set: { expiresAt: new Date() } }).catch(nonBloquant("schedulerLock"));
  }
}

// ── État des tâches automatiques, pour l'administration ────────────────────
// Les marqueurs d'envoi (« nom:lastSent… ») partagent la collection : ils ne
// sont pas des tâches. Une tâche « en retard » n'a pas démarré depuis 26 h —
// toutes passent au moins une fois par heure, même celles qui n'agissent
// qu'une fois par semaine ou par mois (elles vérifient l'échéance à chaque
// passage).
export const LIBELLES_TACHES = {
  accountHealthCheck:       "Relance des comptes incomplets",
  alertesRecherche:         "Alertes de recherche des clients",
  annoncesDemo:             "Annonces de démonstration",
  bookingReminders:         "Rappels de réservation aux clients",
  campagneRecrutementAuto:  "Campagne de recrutement par e-mail",
  campagneWhatsAppAuto:     "Campagne de recrutement WhatsApp",
  campagnesProspectionAuto: "Campagnes de prospection",
  communicationHealth:      "Contrôle des envois (e-mail, WhatsApp)",
  contactsClientsAuto:      "Messages automatiques aux clients",
  controleCommercial:       "Contrôle anti-contournement",
  dailyOpsDigest:           "Alerte quotidienne « à traiter »",
  disponibiliteVehicules:   "Disponibilité des véhicules",
  expirationReservationsIE: "Expiration des réservations import-export (72 h)",
  facturationMensuelle:     "Facturation mensuelle des commissions",
  gouvernanceAdmin:         "Gouvernance des administrateurs",
  litigeRelances:           "Relances des litiges (72 h)",
  monthlyPartnerReport:     "Rapport mensuel des partenaires",
  partnerReminders:         "Relances des partenaires (annonces, identité)",
  partnerResponseReminders: "Relance des partenaires sans réponse (2 h)",
  preavisGrilleGratuite:    "Préavis de la grille gratuite",
  recapHebdoPartenaire:     "Récapitulatif hebdomadaire des partenaires",
  relancesFactures:         "Relances des factures impayées",
  salesLeadScheduler:       "Suivi des demandes d'essai",
  tauxDeChangeAuto:         "Taux de change automatiques",
  weeklyFunnelReport:       "Rapport hebdomadaire d'activité",
};
const RETARD_MS = 26 * 3600 * 1000;

export async function etatTachesAutomatiques(maintenant = new Date()) {
  const docs = await SchedulerLock.find({ _id: { $not: /:/ } }).lean();
  return docs.map((d) => {
    // Verrou encore valide = passage en cours (il est libéré à la fin).
    const enCours = !!(d.expiresAt && d.expiresAt > maintenant);
    const erreurRecente = !!(d.derniereErreur && (!d.dernierSucces || d.derniereErreur > d.dernierSucces));
    const enRetard = !d.acquiredAt || maintenant - d.acquiredAt > RETARD_MS;
    return {
      nom: d._id,
      libelle: LIBELLES_TACHES[d._id] || d._id,
      dernierPassage: d.acquiredAt || null,
      dernierSucces: d.dernierSucces || null,
      derniereErreur: d.derniereErreur || null,
      messageErreur: erreurRecente ? d.messageErreur || null : null,
      dureeMs: d.dureeMs ?? null,
      etat: erreurRecente ? "erreur" : enRetard ? "en_retard" : enCours ? "en_cours" : "ok",
    };
  }).sort((a, b) => ({ erreur: 0, en_retard: 1, en_cours: 2, ok: 3 }[a.etat] - { erreur: 0, en_retard: 1, en_cours: 2, ok: 3 }[b.etat]) || a.libelle.localeCompare(b.libelle, "fr"));
}

export default SchedulerLock;
