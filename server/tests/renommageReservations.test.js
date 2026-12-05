import { describe, it, expect } from "vitest";
import mongoose from "mongoose";
import Booking from "../models/Booking.js";
import { renommerChampsReservations } from "../utils/renommageReservations.js";

// Lot 5b, étape 3b (exploitant, 2026-12-04, « zéro conversion ») : les
// montants d'une réservation sont dans `devise` ; leurs noms en …USD/…FCFA
// changent, leurs valeurs jamais.
describe("renommage des montants des réservations", () => {
  it("pièce, chauffeur, échéances et frais de service renommés ; second passage sans effet", async () => {
    const piece = new mongoose.Types.ObjectId();
    const chauffeur = new mongoose.Types.ObjectId();
    const sansContrat = new mongoose.Types.ObjectId();
    await Booking.collection.insertMany([
      {
        _id: piece, type: "piece", devise: "MAD", serviceFeeFCFA: 12,
        piece: { quantity: 2, unitPriceUSD: 380, importFeesUSD: 250, depositUSD: 101, delivery: { ville: "Rabat", feeUSD: 40 } },
      },
      {
        _id: chauffeur, type: "chauffeur", devise: "MAD", serviceFeeFCFA: 0,
        chauffeur: { zone: "Aéroport", supplementZoneUSD: 50, contrat: {
          dureeMois: 2, mensualiteUSD: 9000, remisePourcent: 10,
          echeances: [{ numero: 1, montantUSD: 9050, regleeLe: null }, { numero: 2, montantUSD: 9000, regleeLe: null }],
        } },
      },
      { _id: sansContrat, type: "chauffeur", devise: "MAD", chauffeur: { zone: null, contrat: null } },
    ]);

    const r = await renommerChampsReservations(Booking);
    expect(r.echeanciers).toBe(1);
    expect(r.champs).toMatchObject({ "piece.unitPrice": 1, "piece.delivery.fee": 1, "chauffeur.contrat.mensualite": 1, fraisService: 2 });

    const p = await Booking.collection.findOne({ _id: piece });
    expect(p.fraisService).toBe(12);
    expect(p.serviceFeeFCFA).toBeUndefined();
    expect(p.piece).toEqual({ quantity: 2, unitPrice: 380, importFees: 250, deposit: 101, delivery: { ville: "Rabat", fee: 40 } });

    const c = await Booking.collection.findOne({ _id: chauffeur });
    expect(c.chauffeur.supplementZone).toBe(50);
    expect(c.chauffeur.contrat.mensualite).toBe(9000);
    expect(c.chauffeur.contrat.echeances).toEqual([{ numero: 1, regleeLe: null, montant: 9050 }, { numero: 2, regleeLe: null, montant: 9000 }]);

    expect((await Booking.collection.findOne({ _id: sansContrat })).chauffeur).toEqual({ zone: null, contrat: null });

    const second = await renommerChampsReservations(Booking);
    expect(second.echeanciers).toBe(0);
    expect(Object.values(second.champs).every((n) => n === 0)).toBe(true);
  });

  it("le modèle lit les nouveaux noms", async () => {
    const _id = new mongoose.Types.ObjectId();
    await Booking.collection.insertOne({ _id, type: "piece", devise: "MAD", fraisService: 7, piece: { unitPrice: 380, delivery: { fee: 40 } } });
    const b = await Booking.findById(_id).lean();
    expect(b.fraisService).toBe(7);
    expect(b.piece.unitPrice).toBe(380);
    expect(b.piece.delivery.fee).toBe(40);
  });
});
