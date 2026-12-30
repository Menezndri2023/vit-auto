// Expiration des réservations import-export (exploitant, 23/12/2026).
// La fenêtre « Réserver » promet 72 h : une réservation que le fournisseur
// n'a pas confirmée dans ce délai est annulée automatiquement. L'acheteur et
// l'exportateur sont prévenus par les trois canaux : application (+ push),
// e-mail (filet des notifications de type transaction, Notification.js) et
// WhatsApp (modèles approuvés suivi_demande_client / nouvelle_demande_partenaire).
// Seul le statut « reserved » expire : dès que le fournisseur confirme, la
// transaction suit son cours. Les achats directs ne passent jamais par ce statut.
import IETransaction from "../models/IETransaction.js";
import ImportExportListing from "../models/ImportExportListing.js";
import User from "../models/User.js";
import { notify } from "../controllers/bookingController.js";
import { dispatch, enqueue } from "../queue/index.js";
import { QUEUE_NAMES } from "../queue/definitions.js";
import { avecVerrou } from "../utils/schedulerLock.js";
import { nonBloquant } from "../utils/nonBloquant.js";
import logger from "../utils/logger.js";

import { DELAI_RESERVATION_IE_HEURES } from "../constants/delaisReservation.js";
export { DELAI_RESERVATION_IE_HEURES };
const NOTE_EXPIRATION = `Réservation expirée : le fournisseur ne l'a pas confirmée dans les ${DELAI_RESERVATION_IE_HEURES} heures.`;

export async function expirerReservationsIE(maintenant = new Date()) {
  const echues = await IETransaction.find({
    status: "reserved",
    directPurchase: { $ne: true },
    reservationExpires: { $lte: maintenant },
  }).select("_id").lean();

  let expirees = 0;
  for (const { _id } of echues) {
    // Bascule atomique : une seule instance traite chaque réservation, et une
    // confirmation arrivée entre-temps l'emporte.
    const tx = await IETransaction.findOneAndUpdate(
      { _id, status: "reserved" },
      {
        $set: { status: "cancelled" },
        $push: { statusHistory: { status: "cancelled", changedAt: maintenant, changedBy: null, note: NOTE_EXPIRATION } },
      },
      { returnDocument: "after" },
    );
    if (!tx) continue;
    expirees += 1;

    const listing = await ImportExportListing.findById(tx.listing).select("title").lean().catch(() => null);
    const titre = listing?.title || "le véhicule";
    const reference = String(tx._id).slice(-8).toUpperCase();
    const lien = `/import-export/transaction/${tx._id}`;

    const messageClient = `Votre réservation pour « ${titre} » a expiré : le fournisseur ne l'a pas confirmée dans les ${DELAI_RESERVATION_IE_HEURES} heures. Rien ne vous est dû ; vous pouvez réserver un autre véhicule sur VIT AUTO.`;
    await notify(tx.client, "ie_reservation", "Réservation expirée", messageClient, lien).catch(nonBloquant("expirationReservationsIE"));
    const client = await User.findById(tx.client).select("firstName phone country").lean().catch(() => null);
    if (client?.phone) {
      const { messageSuiviClient } = await import("./salesLeadNotifier.js");
      const m = messageSuiviClient(
        { client: { firstName: client.firstName, country: client.country, userId: tx.client }, reference },
        messageClient, client.phone,
      );
      // Bouton « Voir ma demande » : vers la transaction.
      m.components[1].parameters[0].text = lien.replace(/^\//, "");
      enqueue(QUEUE_NAMES.WHATSAPP, "ie_reservation_expiree_wa", m).catch(nonBloquant("expirationReservationsIE"));
    }

    const messagePartenaire = `La réservation de « ${titre} » (réf. ${reference}) a expiré : vous ne l'avez pas confirmée dans les ${DELAI_RESERVATION_IE_HEURES} heures. L'acheteur a été prévenu.`;
    await notify(tx.partner, "ie_reservation", "Réservation expirée", messagePartenaire, "/importer-dashboard").catch(nonBloquant("expirationReservationsIE"));
    dispatch.nouvelleDemandePartenaire(tx.partner, {
      demande: "un avis d'expiration de réservation",
      detail: messagePartenaire,
      reference,
    }).catch(nonBloquant("expirationReservationsIE"));
  }
  if (expirees) logger.info("[ExpirationReservationsIE] réservations expirées", { expirees });
  return { expirees };
}

// Toutes les 15 min, sous le verrou partagé entre instances.
let _interval = null;
export function startExpirationReservationsIE() {
  if (_interval) return;
  const cycle = () => avecVerrou("expirationReservationsIE", 10 * 60 * 1000, () => expirerReservationsIE()).catch(nonBloquant("expirationReservationsIE"));
  setTimeout(cycle, 3 * 60 * 1000);
  _interval = setInterval(cycle, 15 * 60 * 1000);
}
