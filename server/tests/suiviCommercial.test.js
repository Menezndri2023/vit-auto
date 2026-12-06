import { describe, it, expect } from "vitest";
import mongoose from "mongoose";
import Booking from "../models/Booking.js";
import Review from "../models/Review.js";
import User from "../models/User.js";
import { calculerSuiviCommercial, cleVille, debutSemaine, SEMAINES } from "../services/suiviCommercial.js";
import { createUser, createVehicleDoc } from "./helpers/fixtures.js";

// Suivi commercial (audit du 2026-12-06) : ville par ville et semaine par
// semaine, hors démonstrations et comptes de test.
const JOUR = 864e5;
const MAINTENANT = new Date("2026-12-06T12:00:00Z"); // un samedi
const ilYa = (j) => new Date(MAINTENANT - j * JOUR);

// Documents bruts : seuls les champs lus par le suivi comptent ici.
const reservation = (vehicle, client, createdAt) =>
  Booking.collection.insertOne({ vehicle, client, type: "location", status: "pending", createdAt });

describe("suivi commercial", () => {
  it("regroupe les villes sans tenir compte des majuscules ni des accents", () => {
    expect(cleVille(" Khémisset ")).toBe(cleVille("KHEMISSET"));
    expect(cleVille("Tanger")).toBe("tanger");
  });

  it("semaines du lundi au dimanche", () => {
    expect(debutSemaine(MAINTENANT).toISOString().slice(0, 10)).toBe("2026-11-30");
  });

  it("ville par ville : offre, complétude, loueurs actifs et demandes", async () => {
    const actif = await createUser({ role: "partenaire", country: "MA" });
    await User.updateOne({ _id: actif._id }, { lastLogin: ilYa(2) });
    const inactif = await createUser({ role: "partenaire", country: "MA" });
    await User.updateOne({ _id: inactif._id }, { lastLogin: ilYa(40) });
    const client = await createUser({ role: "client" });

    const v1 = await createVehicleDoc({ owner: actif._id, country: "MA", ville: "Marrakech", status: "approved", type: "location", caution: 5000, instantBook: true });
    await createVehicleDoc({ owner: inactif._id, country: "MA", ville: "marrakech", status: "approved", type: "location", caution: 0 });
    await createVehicleDoc({ owner: actif._id, country: "MA", ville: "Tanger", status: "approved", type: "location", caution: 0 });
    // Exclues : démonstration, en attente, vente.
    await createVehicleDoc({ owner: actif._id, country: "MA", ville: "Tanger", status: "approved", type: "location", demo: true });
    await createVehicleDoc({ owner: actif._id, country: "MA", ville: "Tanger", status: "pending", type: "location" });

    await reservation(v1._id, client._id, ilYa(3));
    await reservation(v1._id, client._id, ilYa(20));

    const s = await calculerSuiviCommercial({ maintenant: MAINTENANT });
    const marrakech = s.parVille.find((v) => cleVille(v.ville) === "marrakech");
    expect(marrakech).toMatchObject({ annonces: 2, avecCaution: 1, reservationInstantanee: 1, loueurs: 2, loueursActifs7j: 1, demandes7j: 1, demandes30j: 2 });
    expect(s.parVille.find((v) => cleVille(v.ville) === "tanger")).toMatchObject({ annonces: 1 });
    expect(s.annoncesLocation).toMatchObject({ total: 3, avecCaution: 1, sansCaution: 2, reservationInstantanee: 1 });
    expect(s.partenaires).toMatchObject({ reels: 2, actifs7j: 1, actifs30j: 1 });
    expect(s.demandes).toMatchObject({ reservations7j: 1, reservations30j: 2 });
  });

  it("semaine par semaine : inscriptions, réservations et avis", async () => {
    const p = await createUser({ role: "partenaire", country: "MA" });
    const v = await createVehicleDoc({ owner: p._id, country: "MA", ville: "Rabat", status: "approved", type: "location" });
    const client = await createUser({ role: "client" });
    await User.updateOne({ _id: client._id }, { createdAt: ilYa(1) });
    await reservation(v._id, client._id, ilYa(1));
    await reservation(v._id, client._id, ilYa(8));
    await Review.collection.insertOne({ visible: true, note: 5, targetId: new mongoose.Types.ObjectId(), createdAt: ilYa(1) });

    const s = await calculerSuiviCommercial({ maintenant: MAINTENANT });
    expect(s.semaines).toHaveLength(SEMAINES);
    const derniere = s.semaines.at(-1);
    expect(derniere).toMatchObject({ semaine: "2026-11-30", inscriptionsClients: 1, reservations: 1, avis: 1 });
    expect(s.semaines.at(-2).reservations).toBe(1);
  });
});
