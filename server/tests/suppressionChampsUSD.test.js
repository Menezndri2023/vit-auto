import { describe, it, expect } from "vitest";
import mongoose from "mongoose";
import SalesLead from "../models/SalesLead.js";
import ServiceRequest from "../models/ServiceRequest.js";
import Subscription from "../models/Subscription.js";
import PricingConfig from "../models/PricingConfig.js";
import DemandeLogistique from "../models/DemandeLogistique.js";
import { supprimerChampsUSD } from "../utils/suppressionChampsUSD.js";
import { ventesParDevise } from "../utils/ventesParDevise.js";

// Lot 5b, étape 3-0 (exploitant, 2026-12-04) : les anciens champs en dollars
// sont retirés ; chaque valeur est sauvegardée, et un historique sans
// équivalent natif est repris TEL QUEL avec la devise « USD » (aucune conversion).
const modeles = { SalesLead, ServiceRequest, Subscription, PricingConfig, DemandeLogistique };
const sauvegarde = () => mongoose.connection.collection("sauvegardechampsusd");
const id = () => new mongoose.Types.ObjectId();

describe("suppression des champs USD", () => {
  it("vente ancienne : prix, vente et commission repris en USD, champs retirés, valeurs sauvegardées", async () => {
    const _id = id();
    await SalesLead.collection.insertOne({
      _id, listingSnapshot: { title: "X", priceUSD: 20000 },
      sale: { finalPriceUSD: 19000 }, commission: { rate: 0.02, amountUSD: 380 },
    });
    await supprimerChampsUSD(modeles);
    const l = await SalesLead.collection.findOne({ _id });
    expect(l.listingSnapshot).toMatchObject({ price: 20000, currency: "USD" });
    expect(l.sale).toMatchObject({ finalPrice: 19000, currency: "USD" });
    expect(l.commission).toMatchObject({ amount: 380, devise: "USD" });
    expect(l.listingSnapshot.priceUSD).toBeUndefined();
    expect(l.sale.finalPriceUSD).toBeUndefined();
    expect(l.commission.amountUSD).toBeUndefined();
    const s = await sauvegarde().findOne({ modele: "SalesLead", docId: _id });
    expect(s.champs).toEqual({ "listingSnapshot.priceUSD": 20000, "sale.finalPriceUSD": 19000, "commission.amountUSD": 380 });
    // Statistiques : la vente compte dans la colonne USD, pas en DH.
    expect(ventesParDevise([l])).toEqual([{ devise: "USD", ventes: 1, revenue: 19000, commission: 380 }]);
  });

  it("vente déjà dans sa devise : le montant natif n'est jamais écrasé", async () => {
    const _id = id();
    await SalesLead.collection.insertOne({ _id, sale: { finalPrice: 190000, currency: "MAD", finalPriceUSD: null }, commission: { amount: 3800, devise: "MAD", amountUSD: null } });
    await supprimerChampsUSD(modeles);
    const l = await SalesLead.collection.findOne({ _id });
    expect(l.sale).toEqual({ finalPrice: 190000, currency: "MAD" });
    expect(l.commission).toEqual({ amount: 3800, devise: "MAD" });
  });

  it("devis de service, abonnement et mises en avant anciens repris en USD ; essai à 0 laissé vide", async () => {
    const sr = id(); const sub = id(); const essai = id();
    await ServiceRequest.collection.insertOne({ _id: sr, quotedAmountUSD: 150 });
    await Subscription.collection.insertOne({ _id: sub, planDetails: { priceUSD: 19.99 }, boosts: [{ _id: id(), tier: "7d", priceUSD: 5 }, { _id: id(), tier: "24h", priceUSD: 0, montant: 20, devise: "MAD" }] });
    await Subscription.collection.insertOne({ _id: essai, planDetails: { priceUSD: 0, isTrial: true } });
    await supprimerChampsUSD(modeles);
    expect(await ServiceRequest.collection.findOne({ _id: sr })).toMatchObject({ quotedAmount: 150, quotedCurrency: "USD" });
    const s = await Subscription.collection.findOne({ _id: sub });
    expect(s.planDetails).toEqual({ montant: 19.99, devise: "USD" });
    expect(s.boosts.map((b) => [b.montant, b.devise, b.priceUSD])).toEqual([[5, "USD", undefined], [20, "MAD", undefined]]);
    expect((await Subscription.collection.findOne({ _id: essai })).planDetails).toEqual({ isTrial: true });
  });

  it("réglages en dollars retirés de la configuration, le reste intact", async () => {
    await PricingConfig.collection.insertOne({
      key: "global", boosts: { "24h": 2 }, rentalOptions: { gps: 16.67 },
      serviceFee: { actif: false, minUSD: 1, percent: 0.005, maxUSD: 25 },
      services: { inspection: { enabled: true, commissionRate: 0.1, fixedFeeUSD: 0 } },
      subscriptions: { business: { priceUSD: 19.99, priceMAD: 199 } },
      ads: { banner: { priceUSD: 10, durationDays: 7 } },
      salesLead: { attributionDays: 90, mediumValueUSD: 15000, highValueUSD: 40000 },
    });
    await supprimerChampsUSD(modeles);
    const c = await PricingConfig.collection.findOne({ key: "global" });
    expect(c.boosts).toBeUndefined();
    expect(c.rentalOptions).toBeUndefined();
    expect(c.serviceFee).toEqual({ actif: false, percent: 0.005 });
    expect(c.services.inspection).toEqual({ enabled: true, commissionRate: 0.1 });
    expect(c.subscriptions.business).toEqual({ priceMAD: 199 });
    expect(c.ads.banner).toEqual({ durationDays: 7 });
    expect(c.salesLead).toEqual({ attributionDays: 90 });
    expect((await sauvegarde().findOne({ modele: "PricingConfig" })).champs).toMatchObject({ boosts: { "24h": 2 }, "serviceFee.minUSD": 1 });
  });

  it("logistique : rémunération renommée, toujours nulle ; second passage sans effet", async () => {
    const _id = id();
    await DemandeLogistique.collection.insertOne({ _id, remuneration: { modele: "FREE_REFERRAL", montantUSD: 0 } });
    await supprimerChampsUSD(modeles);
    expect((await DemandeLogistique.collection.findOne({ _id })).remuneration).toEqual({ modele: "FREE_REFERRAL", montant: 0 });
    expect(await supprimerChampsUSD(modeles)).toEqual({ ventes: 0, services: 0, abonnements: 0, boosts: 0, config: 0, logistique: 0 });
  });
});
