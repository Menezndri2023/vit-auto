import { describe, it, expect } from "vitest";
import User from "../models/User.js";
import Booking from "../models/Booking.js";
import Notification from "../models/Notification.js";
import { recapDu, bilanSemaine, composerRecap, envoyerRecapsHebdo } from "../utils/recapHebdoPartenaire.js";
import { createUser, createVehicleDoc } from "./helpers/fixtures.js";

// Récapitulatif hebdomadaire des loueurs (audit commercial du 2026-12-06, 1.4).
const LUNDI_9H = new Date(2026, 11, 7, 9, 0);   // lundi 7 décembre 2026, 9 h
const LUNDI_7H = new Date(2026, 11, 7, 7, 0);
const MERCREDI = new Date(2026, 11, 9, 12, 0);
const JOUR = 864e5;

const reservation = (vehicle, client, createdAt, status = "pending") =>
  Booking.collection.insertOne({ vehicle, client, type: "location", status, createdAt });

describe("récapitulatif hebdomadaire des loueurs", () => {
  it("part le lundi dès 8 h, une seule fois par semaine, ou plus tard si le serveur était arrêté", () => {
    expect(recapDu(null, LUNDI_7H)).toBe(false);
    expect(recapDu(null, LUNDI_9H)).toBe(true);
    expect(recapDu(LUNDI_9H, MERCREDI)).toBe(false);
    expect(recapDu(new Date(2026, 11, 1), MERCREDI)).toBe(true);
    // Rattrapé le dimanche 6/12 : pas de second récapitulatif le lundi 7/12,
    // le suivant part le lundi 14/12.
    const DIMANCHE = new Date(2026, 11, 6, 16, 36);
    expect(recapDu(DIMANCHE, LUNDI_9H)).toBe(false);
    expect(recapDu(DIMANCHE, new Date(2026, 11, 10, 12, 0))).toBe(false);
    expect(recapDu(DIMANCHE, new Date(2026, 11, 14, 9, 0))).toBe(true);
    // Envoi normal du lundi 9 h : le lundi suivant 8 h est bien à plus de 6 jours.
    expect(recapDu(LUNDI_9H, new Date(2026, 11, 14, 8, 0))).toBe(true);
  });

  it("vues de la semaine par différence, demandes, demandes en attente et deux conseils au plus", async () => {
    const p = await createUser({ role: "partenaire", country: "MA" });
    await User.updateOne({ _id: p._id }, { recapHebdo: { envoyeLe: new Date(2026, 10, 30, 9), vues: 100 } });
    const client = await createUser({ role: "client" });
    const v1 = await createVehicleDoc({ owner: p._id, status: "approved", type: "location", vues: 90, caution: 0, instantBook: false, description: "court" });
    await createVehicleDoc({ owner: p._id, status: "approved", type: "location", vues: 40, caution: 3000, instantBook: false, description: "court" });
    await createVehicleDoc({ owner: p._id, status: "pending", type: "location", vues: 500 }); // non publiée : ignorée
    await reservation(v1._id, client._id, new Date(LUNDI_9H - 2 * JOUR));
    await reservation(v1._id, client._id, new Date(LUNDI_9H - 20 * JOUR), "confirmed");

    const b = await bilanSemaine(await User.findById(p._id).lean(), LUNDI_9H);
    expect(b).toMatchObject({ annonces: 2, vues: 30, vuesTotales: 130, premier: false, demandes: 1, enAttente: 1 });
    expect(b.conseils).toHaveLength(2);
    expect(b.conseils[0]).toMatch(/réservation instantanée|description/);

    const texte = composerRecap(b);
    expect(texte).toMatch(/Cette semaine, vos 2 annonces ont été vues 30 fois\./);
    expect(texte).toMatch(/1 demande reçue sur les 7 derniers jours\./);
    expect(texte).toMatch(/1 demande attend encore votre réponse/);
    // Aucun avis sur l'agence : le récapitulatif renvoie vers l'outil d'invitation.
    expect(b.avis).toBe(0);
    expect(texte).toMatch(/faites noter vos clients récents \(Clients › Faire noter mes clients\)/);
    expect(composerRecap({ ...b, avis: 3 })).not.toMatch(/faites noter/);
  });

  it("envoie une notification (donc l'e-mail) aux seuls loueurs publiés, puis plus avant la semaine suivante", async () => {
    const publie = await createUser({ role: "partenaire", country: "MA" });
    await createVehicleDoc({ owner: publie._id, status: "approved", type: "location", vues: 12 });
    const sansAnnonce = await createUser({ role: "partenaire", country: "MA" });
    const test = await createUser({ role: "partenaire", country: "MA" });
    await User.updateOne({ _id: test._id }, { isTestAccount: true });
    await createVehicleDoc({ owner: test._id, status: "approved", type: "location" });

    expect(await envoyerRecapsHebdo(LUNDI_9H)).toBe(1);
    const n = await Notification.findOne({ user: publie._id }).lean();
    expect(n.titre).toBe("📊 Votre semaine sur VIT AUTO");
    expect(n.message).toMatch(/^Votre annonce a été vue 12 fois depuis sa mise en ligne\./);
    expect(await Notification.countDocuments({ user: { $in: [sansAnnonce._id, test._id] } })).toBe(0);
    expect((await User.findById(publie._id).lean()).recapHebdo).toMatchObject({ vues: 12 });

    expect(await envoyerRecapsHebdo(MERCREDI)).toBe(0);
  });
});
