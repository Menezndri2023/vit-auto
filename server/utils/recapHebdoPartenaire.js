/**
 * VIT AUTO — Récapitulatif hebdomadaire des loueurs (audit commercial du
 * 2026-12-06, action 1.4)
 *
 * Les partenaires ne se connectent plus : un loueur qui n'ouvre pas son
 * tableau de bord ne sait pas que ses annonces sont vues, ni ce qui leur
 * manque pour être choisies. Chaque lundi, à tout partenaire qui a au moins
 * une annonce véhicule publiée : vues de la semaine, demandes reçues, demandes
 * encore en attente de sa réponse, et au plus deux conseils concrets
 * (caution, réservation instantanée, description, photos).
 *
 * Complète, sans le remplacer :
 *  - le rapport mensuel détaillé par annonce, réservé aux abonnés Business
 *    (utils/monthlyPartnerReport.js) — ici, des totaux seulement ;
 *  - les relances immédiates d'une réservation sans réponse
 *    (utils/partnerResponseReminders.js).
 *
 * Envoi par une Notification : le hook post("save") de models/Notification.js
 * envoie l'e-mail et respecte déjà la préférence « Rappels par e-mail », les
 * comptes de test, supprimés ou bloqués. Même choix que le rapport mensuel.
 *
 * Les vues sont un compteur cumulé par annonce (Vehicle.vues) : la semaine se
 * mesure par différence avec le total relevé au récapitulatif précédent
 * (User.recapHebdo.vues). Le premier récapitulatif donne le total cumulé.
 */
import logger from "./logger.js";
import { avecVerrou } from "./schedulerLock.js";
import User from "../models/User.js";
import Vehicle from "../models/Vehicle.js";
import Booking from "../models/Booking.js";
import SalesLead from "../models/SalesLead.js";
import Review from "../models/Review.js";
import Notification from "../models/Notification.js";
import { CLAUSE_COMPTE_DE_TEST } from "./comptesDeTest.js";
import { nonBloquant } from "./nonBloquant.js";

const JOUR = 864e5;
const HEURE_ENVOI = 8; // lundi, 8 h (heure du serveur)

/** Lundi 00:00 de la semaine de `d`. */
export function debutDeSemaine(d = new Date()) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

/**
 * Dû le lundi à partir de 8 h, ou plus tard dans la semaine si le serveur était
 * arrêté — mais jamais moins de 6 jours après le précédent. Sans ce délai, un
 * récapitulatif rattrapé un dimanche (premier déploiement, 06/12) était suivi
 * d'un second dès le lendemain matin, sur quelques heures de chiffres.
 */
export function recapDu(envoyeLe, maintenant = new Date()) {
  const lundi = debutDeSemaine(maintenant);
  const ouverture = new Date(lundi.getTime() + HEURE_ENVOI * 3600e3);
  if (maintenant < ouverture) return false;
  if (!envoyeLe) return true;
  const precedent = new Date(envoyeLe);
  return precedent < lundi && maintenant - precedent >= 6 * JOUR;
}

const pluriel = (n, un, plusieurs) => `${n} ${n > 1 ? plusieurs : un}`;

/** Chiffres de la semaine d'un partenaire. `null` s'il n'a aucune annonce publiée. */
export async function bilanSemaine(partenaire, maintenant = new Date()) {
  const annonces = await Vehicle.find({ owner: partenaire._id, status: "approved", demo: { $ne: true } })
    .select("type vues caution instantBook description images").lean();
  if (!annonces.length) return null;
  const ids = annonces.map((a) => a._id);
  const il7 = new Date(maintenant - 7 * JOUR);
  const location = annonces.filter((a) => a.type === "location");

  const [reservations, essais, enAttente, essaisEnAttente, avis] = await Promise.all([
    Booking.countDocuments({ vehicle: { $in: ids }, createdAt: { $gte: il7 } }),
    SalesLead.countDocuments({ partner: partenaire._id, createdAt: { $gte: il7 } }),
    Booking.countDocuments({ vehicle: { $in: ids }, status: "pending" }),
    SalesLead.countDocuments({ partner: partenaire._id, status: "NEW" }),
    // Avis visibles sur l'agence (réservations du site ou clients invités).
    Review.countDocuments({ targetType: "partner", targetId: partenaire._id, visible: true }),
  ]);

  const vuesTotales = annonces.reduce((s, a) => s + (Number(a.vues) || 0), 0);
  const precedent = partenaire.recapHebdo?.vues;
  const premier = precedent == null;
  const vues = premier ? vuesTotales : Math.max(0, vuesTotales - precedent);

  // Conseils : les deux manques les plus fréquents, jamais plus — un message
  // qui liste tout ce qui ne va pas finit par ne plus être ouvert.
  const manques = [
    [location.filter((a) => !(Number(a.caution) > 0)).length, (n) => `indiquez la caution sur ${pluriel(n, "annonce", "annonces")} de location : c'est la première question des locataires (en une fois : Annonces › sélectionner › Conditions de location)`],
    [location.filter((a) => !a.instantBook).length, (n) => `activez la réservation instantanée sur une partie de votre flotte (${pluriel(n, "annonce", "annonces")} sans) : le client réserve sans attendre votre réponse`],
    [annonces.filter((a) => String(a.description || "").trim().length < 100).length, (n) => `complétez la description de ${pluriel(n, "annonce", "annonces")} (kilométrage, livraison, conditions)`],
    [annonces.filter((a) => !(a.images || []).length).length, (n) => `ajoutez des photos à ${pluriel(n, "annonce", "annonces")}`],
  ];
  const conseils = manques.filter(([n]) => n > 0).sort((a, b) => b[0] - a[0]).slice(0, 2).map(([n, f]) => f(n));

  return { annonces: annonces.length, vues, vuesTotales, premier, demandes: reservations + essais, enAttente: enAttente + essaisEnAttente, avis, conseils };
}

export function composerRecap(b) {
  const lignes = [];
  const sujet = b.annonces > 1 ? `vos ${b.annonces} annonces ont été vues` : "votre annonce a été vue";
  const fois = `${b.vues} fois`;
  lignes.push(b.premier
    ? `${sujet.charAt(0).toUpperCase()}${sujet.slice(1)} ${fois} depuis ${b.annonces > 1 ? "leur" : "sa"} mise en ligne.`
    : `Cette semaine, ${sujet} ${fois}.`);
  lignes.push(b.demandes
    ? `${pluriel(b.demandes, "demande reçue", "demandes reçues")} sur les 7 derniers jours.`
    : "Aucune demande reçue sur les 7 derniers jours.");
  if (b.enAttente) {
    lignes.push(`⚠️ ${pluriel(b.enAttente, "demande attend", "demandes attendent")} encore votre réponse : un client sans réponse réserve ailleurs.`);
  }
  if (b.conseils.length) {
    lignes.push(`Pour recevoir plus de demandes : ${b.conseils.join(" ; ")}.`);
  }
  // Aucun avis : un loueur sans avis inspire moins confiance (2026-12-06).
  if (b.avis === 0) {
    lignes.push("Aucun avis client sur votre page pour l'instant : faites noter vos clients récents (Clients › Faire noter mes clients).");
  }
  return lignes.join(" ");
}

export async function envoyerRecapsHebdo(maintenant = new Date()) {
  let envoyes = 0;
  try {
    const partenaires = await User.find({
      role: "partenaire", isActive: { $ne: false }, deletedAt: null,
      $nor: [CLAUSE_COMPTE_DE_TEST],
    }).select("firstName recapHebdo").limit(2000).lean();

    for (const p of partenaires) {
      if (!recapDu(p.recapHebdo?.envoyeLe, maintenant)) continue;
      try {
        const b = await bilanSemaine(p, maintenant);
        if (!b) continue;
        await Notification.create({
          user: p._id,
          type: "system",
          titre: b.enAttente ? `📬 Votre semaine sur VIT AUTO — ${pluriel(b.enAttente, "demande en attente", "demandes en attente")}` : "📊 Votre semaine sur VIT AUTO",
          message: composerRecap(b),
          lien: b.enAttente ? "/vendor/dashboard?tab=commandes" : "/vendor/dashboard",
        });
        // Marqué APRÈS l'envoi : un échec est retenté au passage suivant.
        await User.updateOne({ _id: p._id }, { $set: { recapHebdo: { envoyeLe: maintenant, vues: b.vuesTotales } } });
        envoyes += 1;
      } catch (err) {
        logger.warn(`recapHebdo : partenaire ${p._id} (non bloquant) : ${err.message}`);
      }
    }
  } catch (err) {
    logger.error("envoyerRecapsHebdo (non bloquant) :", err.message);
  }
  if (envoyes) logger.info(`Récapitulatifs hebdomadaires partenaires envoyés : ${envoyes}`);
  return envoyes;
}

// Passage toutes les heures, sous verrou partagé entre instances : le
// récapitulatif part le lundi dès 8 h, une seule fois par semaine.
let _interval = null;
export function startRecapHebdoScheduler() {
  if (_interval) return;
  const cycle = () => avecVerrou("recapHebdoPartenaire", 30 * 60 * 1000, () => envoyerRecapsHebdo()).catch(nonBloquant("recapHebdoPartenaire"));
  setTimeout(cycle, 20 * 60 * 1000);
  _interval = setInterval(cycle, 60 * 60 * 1000);
  _interval.unref?.();
}
