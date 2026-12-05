// ── Suppression des anciens champs en dollars (lot 5b, étape 3-0) ───────────
// Exploitant, 2026-12-04 (« zéro conversion ») : les champs qui ne gardaient
// qu'un historique en USD, doublé depuis par un champ dans la devise de la
// transaction, sont retirés. Rien n'est perdu :
//  1. chaque valeur supprimée est d'abord copiée dans la collection
//     `sauvegardechampsusd` (modèle, _id, champs, date) ;
//  2. une valeur USD sans équivalent natif est reprise TELLE QUELLE dans le
//     champ natif avec la devise « USD » (enregistrement clos : il dit ce qui
//     a été facturé — aucune conversion) ;
//  3. le champ USD est ensuite retiré du document.
// Idempotent : un second passage ne trouve plus rien.
import mongoose from "mongoose";

const SAUVEGARDE = "sauvegardechampsusd";

const lire = (doc, chemin) => chemin.split(".").reduce((o, k) => (o == null ? undefined : o[k]), doc);
const present = (v) => v !== undefined;

async function sauvegarder(modele, _id, champs) {
  if (!Object.keys(champs).length) return;
  await mongoose.connection.collection(SAUVEGARDE).updateOne(
    { modele, docId: _id },
    { $set: { modele, docId: _id, sauvegardeLe: new Date() }, $setOnInsert: { champs } },
    { upsert: true },
  );
}

/**
 * Traite une collection : `champs` = [{ usd, natif?, devise?, deviseCible? }]
 *  - usd     : chemin du champ en dollars à retirer ;
 *  - natif   : chemin du montant natif qui reçoit la valeur s'il est vide ;
 *  - devise  : chemin de la devise du montant natif, posé à « USD » à la reprise ;
 *  - positif : ne reprendre que les montants > 0 (abonnements : 0 = essai ou
 *              commande dans une autre devise, déjà renseignée).
 */
async function traiterCollection(Modele, nom, champs) {
  const coll = Modele.collection;
  const filtre = { $or: champs.map((c) => ({ [c.usd]: { $exists: true } })) };
  let n = 0;
  for await (const doc of coll.find(filtre)) {
    const sauves = {};
    const $set = {};
    const $unset = {};
    for (const c of champs) {
      const v = lire(doc, c.usd);
      if (!present(v)) continue;
      sauves[c.usd] = v;
      $unset[c.usd] = "";
      if (c.natif && v != null && Number.isFinite(Number(v)) && (!c.positif || Number(v) > 0) && lire(doc, c.natif) == null) {
        $set[c.natif] = Number(v);
        if (c.devise && !lire(doc, c.devise)) $set[c.devise] = "USD";
      }
    }
    await sauvegarder(nom, doc._id, sauves);
    const op = { $unset };
    if (Object.keys($set).length) op.$set = $set;
    await coll.updateOne({ _id: doc._id }, op);
    n += 1;
  }
  return n;
}

/** Mises en avant (tableau) : priceUSD → montant/devise « USD » si vides. */
async function traiterBoosts(Subscription) {
  const coll = Subscription.collection;
  let n = 0;
  for await (const doc of coll.find({ "boosts.priceUSD": { $exists: true } })) {
    const anciens = (doc.boosts || []).map((b) => ({ _id: b._id, priceUSD: b.priceUSD }));
    await sauvegarder("Subscription.boosts", doc._id, { boosts: anciens });
    const boosts = (doc.boosts || []).map((b) => {
      const { priceUSD, ...reste } = b;
      if (reste.montant == null && Number(priceUSD) > 0) return { ...reste, montant: priceUSD, devise: reste.devise || "USD" };
      return reste;
    });
    await coll.updateOne({ _id: doc._id }, { $set: { boosts } });
    n += 1;
  }
  return n;
}

/** Réglages en dollars devenus inutiles dans PricingConfig. */
const CHAMPS_CONFIG = [
  "boosts", "rentalOptions",
  "serviceFee.minUSD", "serviceFee.maxUSD",
  "importEstimateFee.minUSD", "importEstimateFee.maxUSD",
  "logistique.fraisMiseEnRelationUSD",
  "salesLead.mediumValueUSD", "salesLead.highValueUSD",
  ...["individuel_plus", "business", "exportateur"].map((t) => `subscriptions.${t}.priceUSD`),
  ...["banner", "homepage_feature", "category_promo", "seo"].map((k) => `ads.${k}.priceUSD`),
];
const SERVICES = ["inspection", "assurance", "transport", "transit", "douanes", "immatriculation", "garantie", "financement", "sequestre", "change_devises"];

async function traiterConfig(PricingConfig) {
  const coll = PricingConfig.collection;
  let n = 0;
  for await (const doc of coll.find({})) {
    const chemins = [...CHAMPS_CONFIG, ...SERVICES.map((s) => `services.${s}.fixedFeeUSD`)];
    const sauves = {};
    for (const c of chemins) { const v = lire(doc, c); if (present(v)) sauves[c] = v; }
    if (!Object.keys(sauves).length) continue;
    await sauvegarder("PricingConfig", doc._id, sauves);
    await coll.updateOne({ _id: doc._id }, { $unset: Object.fromEntries(Object.keys(sauves).map((c) => [c, ""])) });
    n += 1;
  }
  return n;
}

export async function supprimerChampsUSD({ SalesLead, ServiceRequest, Subscription, PricingConfig, DemandeLogistique }) {
  const bilan = {};
  bilan.ventes = await traiterCollection(SalesLead, "SalesLead", [
    { usd: "listingSnapshot.priceUSD", natif: "listingSnapshot.price", devise: "listingSnapshot.currency" },
    { usd: "sale.finalPriceUSD", natif: "sale.finalPrice", devise: "sale.currency" },
    { usd: "commission.amountUSD", natif: "commission.amount", devise: "commission.devise" },
  ]);
  bilan.services = await traiterCollection(ServiceRequest, "ServiceRequest", [
    { usd: "quotedAmountUSD", natif: "quotedAmount", devise: "quotedCurrency" },
  ]);
  bilan.abonnements = await traiterCollection(Subscription, "Subscription", [
    { usd: "planDetails.priceUSD", natif: "planDetails.montant", devise: "planDetails.devise", positif: true },
  ]);
  bilan.boosts = await traiterBoosts(Subscription);
  bilan.config = await traiterConfig(PricingConfig);
  // Logistique : rémunération toujours nulle, champ renommé (montantUSD → montant).
  const r = await DemandeLogistique.collection.updateMany(
    { "remuneration.montantUSD": { $exists: true } },
    { $rename: { "remuneration.montantUSD": "remuneration.montant" } },
  );
  bilan.logistique = r.modifiedCount;
  return bilan;
}
