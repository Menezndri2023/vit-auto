// Documents pro (2026-11-30, décision de l'exploitant) : le partenaire émet SES
// documents à son client — contrat de location, état des lieux, facture,
// avoir, devis, bon de livraison, ordre de mission, décharge, bon de commande,
// reçu d'acompte, proforma, mandat d'importation, liste de colisage — depuis
// une réservation, une demande d'achat ou un dossier d'import. Le client les
// consulte, signe ceux qui se signent, et les télécharge.
//
// Principes :
//  • document émis AU NOM du partenaire — VIT AUTO fournit l'outil, n'est pas
//    partie, n'encaisse rien (règle « aucun encaissement pour tiers ») ;
//  • tout est figé à l'émission ; une correction = annulation + nouveau numéro
//    (ou avoir, pour une facture) ;
//  • numérotation continue par partenaire, par type et par année ;
//  • document financier refusé tant qu'il manque une mention obligatoire
//    (Maroc : ICE, IF, RC — CGI art. 145) ;
//  • aucune commission VIT AUTO n'apparaît sur un document remis au client ;
//  • règles de chaque type : catalogue.js.
import Booking from "../../models/Booking.js";
import SalesLead from "../../models/SalesLead.js";
import IETransaction from "../../models/IETransaction.js";
import User from "../../models/User.js";
import DocumentPartenaire from "../../models/DocumentPartenaire.js";
import CompteurDocument from "../../models/CompteurDocument.js";
import CountryConfig from "../../models/CountryConfig.js";
import Notification from "../../models/Notification.js";
import { getRateFromUSD } from "../currencyEngine.js";
import { outilOuvert } from "../planAccess.js";
import { FEATURE_MIN_PLAN } from "../../constants/planFeatures.js";
import { decryptField } from "../../utils/fieldEncryption.js";
import { STATUTS_MASQUES } from "../controle/filtreCoordonnees.js";
import logger from "../../utils/logger.js";
import { CATALOGUE, TEXTES, raisonIndisponible } from "./catalogue.js";
import { montant as formatMontant } from "../../utils/pdfDocumentsPro.js";

export { CATALOGUE };

export const CLAUSES_STANDARD = [
  "Le locataire reconnaît avoir reçu le véhicule en bon état de marche, avec ses documents et équipements, dans l'état décrit au départ.",
  "Le véhicule est restitué à la date, à l'heure et au lieu convenus, avec le même niveau de carburant qu'au départ ; toute différence est facturée au tarif du loueur.",
  "Le locataire conduit personnellement le véhicule ou le confie à un conducteur déclaré et titulaire d'un permis valide. La sous-location est interdite.",
  "Le locataire respecte le code de la route ; les contraventions commises pendant la location sont à sa charge.",
  "Tout dommage, vol ou accident est déclaré au loueur sans délai. La caution peut être retenue à hauteur des dommages constatés et justifiés.",
  "La sortie du territoire national est interdite sauf accord écrit du loueur.",
  "En cas de retard de restitution non convenu, chaque journée entamée est due au tarif journalier.",
  "Les parties s'efforcent de régler à l'amiable tout différend avant tout recours judiciaire.",
];

const ARRONDI = (n) => {
  const x = Math.round(Number(n || 0) * 100) / 100;
  return Math.abs(x - Math.round(x)) < 0.05 ? Math.round(x) : x;
};
const texte = (v, max = 200) => String(v ?? "").trim().slice(0, max) || null;
const nombre = (v) => (v === "" || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
const dateFr = (d) => (d ? new Date(d).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" }) : null);
const dateHeureFr = (d) => (d ? new Date(d).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : null);
const km = (n) => (n == null ? null : `${Number(n).toLocaleString("fr-FR")} km`);

const erreur = (statut, message, extra = {}) => ({ statut, message, ...extra });
const idProprietaire = (user) => String(user?.teamOf || user?._id || "");
export const estProprietaire = (src, user) => !!src?.partenaireId && src.partenaireId === idProprietaire(user);

// ── Sources : réservation, demande d'achat, dossier d'import ────────────────
// Ramenées à une forme commune : métier, statut, partenaire, client, devise,
// destinataire, et l'objet brut pour les rubriques propres à chaque type.
const CHAMP_SOURCE = { booking: "booking", lead: "salesLead", ie: "ieTransaction" };

async function chargerSource(kind, id) {
  if (!id || !/^[a-f\d]{24}$/i.test(String(id))) return null;
  if (kind === "booking") {
    const b = await Booking.findById(id)
      .populate("vehicle", "owner title marque modele annee couleur kilometrage priceEntryCurrency")
      .populate("driver", "owner firstName lastName priceEntryCurrency")
      .populate("activity", "owner title type priceEntryCurrency")
      .populate("part", "owner title brand reference condition priceEntryCurrency")
      .lean();
    if (!b) return null;
    return {
      kind, id: b._id, raw: b, metier: b.type, statut: b.status, reference: b.reference || null,
      partenaireId: String(b.vehicle?.owner || b.driver?.owner || b.activity?.owner || b.part?.owner || ""),
      clientId: b.client ? String(b.client) : null,
      etatDesLieux: b.etatDesLieux || null,
      lien: `/dashboard?reservation=${b._id}`,
    };
  }
  if (kind === "lead") {
    const l = await SalesLead.findById(id).populate("vehicle", "owner title marque modele annee couleur kilometrage priceEntryCurrency priceForSale priceForSaleEntered prixDevise").lean();
    if (!l) return null;
    return {
      kind, id: l._id, raw: l, metier: "vente", statut: l.status, reference: l.reference || null,
      partenaireId: String(l.partner || ""), clientId: l.client?.userId ? String(l.client.userId) : null,
      lien: l.reference ? `/essai/${l.reference}` : "/dashboard",
    };
  }
  if (kind === "ie") {
    const t = await IETransaction.findById(id)
      .populate("listing", "title make model year mileage fuelType vin price currency incoterm")
      .populate("client", "firstName lastName email phone country")
      .lean();
    if (!t) return null;
    return {
      kind, id: t._id, raw: t, metier: "import", statut: t.status, reference: t.reference || null,
      partenaireId: String(t.partner || ""), clientId: t.client?._id ? String(t.client._id) : (t.client ? String(t.client) : null),
      lien: `/import-export/transaction/${t._id}`,
    };
  }
  return null;
}

function designationVehicule(v) {
  if (!v) return null;
  return [v.marque || v.make, v.modele || v.model, v.annee || v.year].filter(Boolean).join(" ") || v.title || null;
}
function designation(src) {
  const b = src.raw;
  if (src.kind === "lead") return designationVehicule(b.vehicle) || [b.listingSnapshot?.marque, b.listingSnapshot?.modele, b.listingSnapshot?.annee].filter(Boolean).join(" ") || b.listingSnapshot?.title || "Véhicule";
  if (src.kind === "ie") return designationVehicule(b.listing) || "Véhicule";
  if (b.vehicle) return designationVehicule(b.vehicle) || "Véhicule";
  if (b.driver) return `Chauffeur ${b.driver.firstName || ""} ${b.driver.lastName || ""}`.trim();
  if (b.part) return [b.part.title, b.part.reference && `réf. ${b.part.reference}`].filter(Boolean).join(" — ");
  return b.activity?.title || "Prestation";
}

function destinataireDe(src) {
  const b = src.raw;
  if (src.kind === "lead") {
    const c = b.client || {};
    return { nom: `${c.firstName || ""} ${c.lastName || ""}`.trim(), telephone: c.phone || null, email: c.email || null, ville: c.city || null };
  }
  if (src.kind === "ie") {
    const c = b.client || {};
    return { nom: `${c.firstName || ""} ${c.lastName || ""}`.trim(), telephone: c.phone || null, email: c.email || null };
  }
  const ci = b.clientInfo || {};
  let passeport = ci.passportNumber || null;
  try { if (passeport) passeport = decryptField(passeport); } catch { /* valeur en clair */ }
  const d = {
    nom: `${ci.firstName || ""} ${ci.lastName || ""}`.trim(),
    telephone: ci.phone || null, email: ci.email || null,
    pieceType: b.clientVerification?.idType || (passeport ? "passport" : null),
    pieceNumero: b.clientVerification?.idNumber || b.clientKycSnapshot?.idNumber || passeport || null,
    permisNumero: b.clientKycSnapshot?.licenseNumber || null,
    adresse: b.piece?.delivery?.address || null, ville: b.piece?.delivery?.ville || null,
  };
  // Demande encore en attente (devis de pièce) : les coordonnées restent
  // retenues, comme partout ailleurs (contrôle anti-contournement).
  if (STATUTS_MASQUES.includes(b.status)) { d.telephone = null; d.email = null; d.pieceNumero = null; d.permisNumero = null; d.adresse = null; }
  return d;
}

// Devise du document : celle de la saisie du partenaire, à défaut celle de son pays.
async function deviseDe(src, partenaire) {
  const b = src.raw;
  let saisie = null;
  if (src.kind === "booking") saisie = b.piece?.currency || b.vehicle?.priceEntryCurrency || b.driver?.priceEntryCurrency || b.activity?.priceEntryCurrency || b.part?.priceEntryCurrency;
  if (src.kind === "lead") saisie = b.sale?.currency || b.vehicle?.priceEntryCurrency || (b.listingSnapshot?.currency !== "USD" ? b.listingSnapshot?.currency : null);
  if (src.kind === "ie") saisie = (b.finalOffer?.totalAmount ? b.finalOffer.currency : null) || b.costEstimate?.currency || b.listing?.currency;
  if (saisie) return saisie;
  const pays = partenaire?.country ? await CountryConfig.findOne({ code: partenaire.country }).lean() : null;
  return pays?.currency || "MAD";
}
async function convertisseur(source, cible) {
  if (!source || source === cible) return { conv: (x) => ARRONDI(x), taux: null };
  const [tSource, tCible] = await Promise.all([getRateFromUSD(source), getRateFromUSD(cible)]);
  if (!tSource || !tCible) return null;
  const taux = tCible / tSource;
  return { conv: (x) => ARRONDI(Number(x || 0) * taux), taux: Math.round(taux * 1e6) / 1e6 };
}

async function prochainNumero(partenaireId, type) {
  const annee = new Date().getFullYear();
  const c = await CompteurDocument.findOneAndUpdate(
    { _id: `${partenaireId}:${type}:${annee}` }, { $inc: { seq: 1 } }, { upsert: true, new: true });
  return `${CATALOGUE[type].prefixe}-${annee}-${String(c.seq).padStart(4, "0")}`;
}

// Mentions obligatoires d'un document financier. Maroc : ICE, IF et RC en plus
// de la dénomination et de l'adresse. Ailleurs : dénomination et adresse.
export function mentionsManquantes(profil = {}, pays) {
  const requis = [["raisonSociale", "raison sociale ou nom commercial"], ["adresse", "adresse"]];
  if ((pays || "MA") === "MA") requis.push(["ice", "ICE"], ["identifiantFiscal", "identifiant fiscal (IF)"], ["rc", "registre du commerce (RC)"]);
  return requis.filter(([k]) => !String(profil?.[k] || "").trim()).map(([, l]) => l);
}

function emetteurDepuis(partenaire, personnalise) {
  const p = partenaire.documentsPro || {};
  return {
    nom: `${partenaire.firstName || ""} ${partenaire.lastName || ""}`.trim(),
    raisonSociale: p.raisonSociale || null, formeJuridique: p.formeJuridique || null,
    adresse: p.adresse || null, ville: p.ville || null,
    telephone: p.telephone || partenaire.phone || null, email: p.email || partenaire.email || null,
    ice: p.ice || null, identifiantFiscal: p.identifiantFiscal || null, rc: p.rc || null, patente: p.patente || null,
    logo: personnalise ? (p.logo || null) : null,
  };
}

// ── Lignes de prix proposées depuis la source (TTC, devise du document) ──────
function lignesParDefaut(src, conv, corps) {
  const b = src.raw;
  const lignes = [];
  if (src.kind === "booking") {
    if (b.type === "piece") {
      const q = Number(b.piece?.quantity) || 1;
      const pu = b.piece?.unitPriceEntered != null && b.piece?.currency ? ARRONDI(b.piece.unitPriceEntered) : conv(b.piece?.unitPriceUSD);
      lignes.push({ libelle: designation(src), quantite: q, prixUnitaire: pu });
      if (Number(b.piece?.importFeesUSD) > 0) lignes.push({ libelle: "Frais d'importation", quantite: 1, prixUnitaire: conv(b.piece.importFeesUSD) });
      if (Number(b.piece?.delivery?.feeUSD) > 0) lignes.push({ libelle: "Livraison", quantite: 1, prixUnitaire: conv(b.piece.delivery.feeUSD) });
      return lignes;
    }
    const base = conv(b.montantBase ?? b.montantTotal);
    if (b.type === "location") {
      const jours = Number(b.location?.days) || 1;
      lignes.push({ libelle: `Location ${designation(src)} — ${jours} jour(s)`, quantite: jours, prixUnitaire: ARRONDI(base / jours) });
    } else if (b.type === "chauffeur") {
      const h = Number(b.chauffeur?.heures) || 0;
      lignes.push({ libelle: `Mission de chauffeur${h ? ` — ${h} h` : ""}`, quantite: 1, prixUnitaire: base });
    } else if (b.type === "activite") {
      const p = Number(b.activite?.participants) || 1;
      lignes.push({ libelle: `${designation(src)}${p > 1 ? ` — ${p} participants` : ""}`, quantite: 1, prixUnitaire: base });
    } else {
      lignes.push({ libelle: designation(src), quantite: 1, prixUnitaire: base });
    }
    const options = conv(b.montantOptions || 0);
    if (options > 0) lignes.push({ libelle: "Options et suppléments", quantite: 1, prixUnitaire: options });
    return lignes;
  }
  if (src.kind === "lead") {
    const prix = nombre(corps.prix) ?? nombre(b.sale?.finalPrice);
    if (prix != null) lignes.push({ libelle: `Véhicule ${designation(src)}`, quantite: 1, prixUnitaire: ARRONDI(prix) });
    return lignes;
  }
  // Dossier d'import : offre finale du vendeur, sinon estimation — jamais la
  // commission VIT AUTO.
  const o = b.finalOffer || {};
  if (o.totalAmount) {
    if (o.vehiclePrice) lignes.push({ libelle: `Véhicule ${designation(src)}`, quantite: 1, prixUnitaire: ARRONDI(o.vehiclePrice) });
    if (o.exportFees) lignes.push({ libelle: "Frais d'export", quantite: 1, prixUnitaire: ARRONDI(o.exportFees) });
    if (o.shippingCost) lignes.push({ libelle: "Transport", quantite: 1, prixUnitaire: ARRONDI(o.shippingCost) });
    if (o.insurance) lignes.push({ libelle: "Assurance transport", quantite: 1, prixUnitaire: ARRONDI(o.insurance) });
    return lignes;
  }
  const e = b.costEstimate?.breakdown || {};
  const LIBELLES = { vehiclePrice: `Véhicule ${designation(src)}`, inlandTransport: "Transport terrestre", seaFreight: "Fret maritime", insurance: "Assurance", portFees: "Frais portuaires", customs: "Droits et taxes (estimation)", delivery: "Livraison" };
  for (const [k, lib] of Object.entries(LIBELLES)) if (Number(e[k]) > 0) lignes.push({ libelle: lib, quantite: 1, prixUnitaire: ARRONDI(e[k]) });
  if (!lignes.length && b.listing?.price) lignes.push({ libelle: `Véhicule ${designation(src)}`, quantite: 1, prixUnitaire: ARRONDI(b.listing.price) });
  return lignes;
}

// Lignes saisies par le partenaire : bornées, jamais négatives.
function lignesValidees(brutes) {
  if (!Array.isArray(brutes) || !brutes.length || brutes.length > 30) return null;
  const out = [];
  for (const l of brutes) {
    const q = Number(l?.quantite), pu = Number(l?.prixUnitaire);
    const libelle = String(l?.libelle || "").trim().slice(0, 200);
    if (!libelle || !Number.isFinite(q) || q <= 0 || !Number.isFinite(pu) || pu < 0) return null;
    out.push({ libelle, quantite: q, prixUnitaire: ARRONDI(pu) });
  }
  return out;
}

// Montants TTC → HT/TVA selon le profil (prix affichés au client = TTC).
function totaux(lignesTTC, profil) {
  const taux = profil?.tvaAssujetti ? Number(profil.tauxTva ?? 20) : 0;
  const facteur = 1 + taux / 100;
  const lignes = lignesTTC.map((l) => {
    const puHT = Math.round((l.prixUnitaire / facteur) * 100) / 100;
    return { libelle: l.libelle, quantite: l.quantite, prixUnitaire: puHT, montant: Math.round(puHT * l.quantite * 100) / 100 };
  });
  const totalTTC = ARRONDI(lignesTTC.reduce((s, l) => s + l.prixUnitaire * l.quantite, 0));
  const totalHT = Math.round((totalTTC / facteur) * 100) / 100;
  return { lignes, totalHT, tauxTva: taux, montantTva: Math.round((totalTTC - totalHT) * 100) / 100, totalTTC };
}

// ── Rubriques figées propres à chaque type ───────────────────────────────────
function rubriques(type, src, corps, ctx) {
  const b = src.raw;
  const d = [];
  const add = (libelle, valeur, rubrique = "Objet") => { if (valeur != null && valeur !== "") d.push({ rubrique, libelle, valeur: String(valeur) }); };
  if (type === "etat_des_lieux") {
    const dep = b.etatDesLieux?.depart || {}, ret = b.etatDesLieux?.retour || {};
    const phase = corps.phase;
    add("Véhicule", designation(src), "Véhicule");
    if (ctx.contrat) add("Contrat de location", ctx.contrat.numero, "Véhicule");
    if (ctx.contrat?.objet?.immatriculation) add("Immatriculation", ctx.contrat.objet.immatriculation, "Véhicule");
    add("Relevé fait le", dateHeureFr(dep.faitLe), "Départ");
    add("Kilométrage", km(dep.kilometrage), "Départ");
    add("Carburant", dep.carburant != null ? `${dep.carburant} %` : null, "Départ");
    add("Observations", dep.notes, "Départ");
    add("Photos horodatées", `${(dep.photos || []).length}`, "Départ");
    if (phase === "retour") {
      add("Relevé fait le", dateHeureFr(ret.faitLe), "Retour");
      add("Kilométrage", km(ret.kilometrage), "Retour");
      add("Carburant", ret.carburant != null ? `${ret.carburant} %` : null, "Retour");
      add("Observations", ret.notes, "Retour");
      add("Photos horodatées", `${(ret.photos || []).length}`, "Retour");
      if (dep.kilometrage != null && ret.kilometrage != null) add("Distance parcourue", km(ret.kilometrage - dep.kilometrage), "Comparaison");
      if (dep.carburant != null && ret.carburant != null) add("Écart de carburant", `${ret.carburant - dep.carburant > 0 ? "+" : ""}${ret.carburant - dep.carburant} points`, "Comparaison");
    }
    return d;
  }
  if (type === "devis") {
    const j = Math.min(Math.max(Number(corps.validiteJours) || 15, 1), 90);
    add("Pièce", designation(src));
    add("Marque", b.part?.brand); add("État", b.part?.condition);
    add("Mode de vente", b.piece?.saleMode === "import" ? "Importée à la commande" : "En stock");
    if (b.piece?.delivery?.daysMin) add("Délai de livraison", `${b.piece.delivery.daysMin}${b.piece.delivery.daysMax ? ` à ${b.piece.delivery.daysMax}` : ""} jours`);
    add("Valable jusqu'au", dateFr(new Date(Date.now() + j * 86400000)));
    return d;
  }
  if (type === "bon_livraison") {
    add("Pièce", designation(src)); add("Quantité", b.piece?.quantity || 1);
    add("Nombre de colis", nombre(corps.colis) ?? 1);
    add("Adresse de livraison", [b.piece?.delivery?.address, b.piece?.delivery?.ville, b.piece?.delivery?.country].filter(Boolean).join(", "));
    add("Transporteur ou livreur", texte(corps.transporteur, 80));
    add("Commande", src.reference);
    return d;
  }
  if (type === "ordre_mission") {
    const c = b.chauffeur || {};
    add("Chauffeur", designation(src).replace(/^Chauffeur /, ""), "Mission");
    add("Début", dateHeureFr(c.date), "Mission"); add("Fin prévue", dateHeureFr(c.dateFin), "Mission");
    add("Durée", c.heures ? `${c.heures} h` : null, "Mission");
    add("Lieu de prise en charge", c.lieuDepart, "Mission"); add("Destination", c.destination, "Mission");
    add("Zone tarifaire", c.zone, "Mission");
    add("Véhicule", texte(corps.vehiculeMission, 80), "Mission"); add("Immatriculation", texte(corps.immatriculation, 20), "Mission");
    add("Consignes du client", c.notes, "Mission");
    add("Réservation", src.reference, "Mission");
    return d;
  }
  if (type === "decharge") {
    const a = b.activite || {};
    add("Activité", designation(src)); add("Date", dateHeureFr(a.date));
    add("Participants", a.participants || 1);
    const noms = texte(corps.participantsNoms, 1000);
    if (noms) add("Noms des participants", noms.split(/\n+/).map((x) => x.trim()).filter(Boolean).join(", "));
    if (a.weatherAcknowledged) add("Météo", "Le participant a accepté que la sortie dépende de la météo.");
    add("Réservation", src.reference);
    return d;
  }
  if (type === "bon_commande" || type === "recu_acompte") {
    add("Véhicule", designation(src));
    add("Couleur", b.vehicle?.couleur);
    if (type === "bon_commande") {
      add("Numéro de châssis (VIN)", texte(corps.vin, 30)); add("Immatriculation", texte(corps.immatriculation, 20));
      add("Kilométrage", km(nombre(corps.kilometrage) ?? b.vehicle?.kilometrage));
      const prix = nombre(corps.prix), acompte = nombre(corps.acompte);
      add("Prix convenu", ctx.montant(prix), "Prix");
      if (acompte) { add("Acompte prévu", ctx.montant(acompte), "Prix"); add("Solde à la livraison", ctx.montant(Math.max(prix - acompte, 0)), "Prix"); }
      add("Livraison prévue", dateFr(corps.livraisonPrevue), "Prix");
      add("Garantie", texte(corps.garantie, 200), "Prix");
    } else {
      add("Montant reçu", ctx.montant(nombre(corps.montant)), "Règlement");
      add("Moyen de règlement", texte(corps.moyen, 30), "Règlement");
      add("Reçu le", dateFr(corps.recuLe || new Date()), "Règlement");
      if (ctx.bonCommande) add("Bon de commande", ctx.bonCommande.numero, "Règlement");
    }
    add("Demande", src.reference);
    return d;
  }
  // Import
  const l = b.listing || {};
  add("Véhicule", designation(src), "Véhicule");
  add("Numéro de châssis (VIN)", l.vin, "Véhicule"); add("Kilométrage", km(l.mileage), "Véhicule");
  add("Incoterm", b.incoterm || l.incoterm, "Expédition");
  add("Destination", [b.destCity, b.destCountry].filter(Boolean).join(", "), "Expédition");
  add("Délai estimé", b.finalOffer?.estimatedDelay, "Expédition");
  if (type === "proforma") add("Valable jusqu'au", dateFr(new Date(Date.now() + Math.min(Math.max(Number(corps.validiteJours) || 15, 1), 90) * 86400000)), "Expédition");
  if (type === "mandat_import" && b.finalOffer?.totalAmount) add("Montant de l'offre acceptée", ctx.montant(b.finalOffer.totalAmount), "Expédition");
  if (type === "liste_colisage") {
    add("Poids total", nombre(corps.poidsKg) != null ? `${nombre(corps.poidsKg)} kg` : null, "Colis");
    add("Dimensions", texte(corps.dimensions, 60), "Colis");
    add("Contenu et accessoires", texte(corps.contenu, 600), "Colis");
    add("Conteneur ou plomb", texte(corps.conteneur, 40), "Colis");
  }
  add("Dossier", src.reference, "Expédition");
  return d;
}

async function notifierClient(doc, src) {
  if (!doc.client) return;
  const t = CATALOGUE[doc.type];
  await Notification.create({
    user: doc.client, type: "document_pro",
    titre: t.signable ? `${t.libelle} à signer` : `${t.libelle} disponible`,
    message: `${doc.emetteur?.raisonSociale || doc.emetteur?.nom || "Votre partenaire"} vous a envoyé : ${t.libelle.toLowerCase()} ${doc.numero}${src?.reference ? ` (${src.reference})` : ""}.`,
    lien: src?.lien || "/dashboard",
  }).catch((e) => logger.warn("documentsPro: notification", { error: e.message }));
}

// ── Émission ─────────────────────────────────────────────────────────────────
// `source` = { kind: "booking" | "lead" | "ie", id }. `bookingId` reste accepté
// (lot 1).
export async function emettre({ type, bookingId, source, user, corps = {} }) {
  const t = CATALOGUE[type];
  if (!t) return erreur(400, "Type de document inconnu.");
  if (type === "avoir") return emettreAvoir({ user, corps });
  const kind = source?.kind || "booking";
  const src = await chargerSource(kind, source?.id || bookingId);
  if (!src) return erreur(404, kind === "booking" ? "Réservation introuvable." : "Dossier introuvable.");
  if (!src.partenaireId || src.partenaireId !== idProprietaire(user)) return erreur(403, "Seul le partenaire de ce dossier émet ses documents.");
  const indispo = raisonIndisponible(type, src);
  if (indispo === "non applicable") {
    return erreur(409, type === "facture" ? "Facture disponible pour la location, le chauffeur, les loisirs, les pièces et la vente." : `${t.libelle} : non disponible pour ce type de dossier.`);
  }
  if (indispo) return erreur(409, indispo);
  if (t.parPhase && !["depart", "retour"].includes(corps.phase)) return erreur(400, "Moment invalide : départ ou retour.");
  if (type === "etat_des_lieux" && corps.phase === "retour" && !src.etatDesLieux?.retour?.faitLe) return erreur(409, "Enregistrez d'abord l'état des lieux de retour.");

  const filtreSource = { [CHAMP_SOURCE[kind]]: src.id };
  if (!t.multiple) {
    const deja = await DocumentPartenaire.findOne({ ...filtreSource, type, statut: { $ne: "annule" }, ...(t.parPhase ? { "objet.phase": corps.phase } : {}) }).lean();
    if (deja) return erreur(409, `Un document est déjà émis (${deja.numero}). Annulez-le pour en émettre un nouveau.`, { document: deja });
  }

  const partenaire = await User.findById(idProprietaire(user)).select("firstName lastName email phone country documentsPro").lean();
  const profil = partenaire?.documentsPro || {};
  const verdictEnvoi = await outilOuvert(user, "documentsClient");

  if (t.feature) {
    const v = await outilOuvert(user, t.feature);
    if (!v.ouvert) {
      const palier = v.planRequis === "business" ? "Business" : v.planRequis === "exportateur" ? "Premium" : "Essentiel";
      return erreur(403, `${t.libelle} : inclus à partir du palier ${palier}.`, { code: "PLAN_REQUIS", feature: t.feature });
    }
  }
  if (t.financier) {
    const manque = mentionsManquantes(profil, partenaire?.country);
    if (manque.length) return erreur(422, `Complétez vos mentions légales avant d'émettre ce document : ${manque.join(", ")}.`, { code: "MENTIONS_MANQUANTES", manque });
  }
  if (!t.financier && corps.envoyer === true && !verdictEnvoi.ouvert) {
    return erreur(403, "L'envoi au client et la signature en ligne sont inclus à partir du palier Essentiel. Le document reste téléchargeable.", { code: "PLAN_REQUIS", feature: "documentsClient" });
  }
  // Champs obligatoires du type.
  for (const c of t.champs || []) {
    if (c.requis && (corps[c.nom] == null || String(corps[c.nom]).trim() === "")) return erreur(400, `Champ obligatoire : ${c.libelle.toLowerCase()}.`);
    if (c.type === "number" && corps[c.nom] != null && corps[c.nom] !== "" && (!Number.isFinite(Number(corps[c.nom])) || Number(corps[c.nom]) < 0)) return erreur(400, `${c.libelle} : nombre positif attendu.`);
  }

  const devise = await deviseDe(src, partenaire);
  const deviseSource = src.kind === "booking" ? (src.raw.devise || "USD") : devise;
  const c = await convertisseur(deviseSource, devise);
  if (!c) return erreur(409, `Taux de change ${deviseSource} → ${devise} indisponible : renseignez-le dans Configuration métier › Devises.`);

  // Lignes de prix : documents chiffrés seulement.
  const CHIFFRES = ["contrat_location", "facture", "devis", "proforma", "bon_commande", "recu_acompte"];
  let t2 = { lignes: [], totalHT: 0, tauxTva: 0, montantTva: 0, totalTTC: 0 };
  if (CHIFFRES.includes(type)) {
    let lignesTTC;
    if (type === "recu_acompte") lignesTTC = [{ libelle: `Acompte sur ${designation(src)}`, quantite: 1, prixUnitaire: ARRONDI(nombre(corps.montant)) }];
    else if (type === "bon_commande") lignesTTC = [{ libelle: `Véhicule ${designation(src)}`, quantite: 1, prixUnitaire: ARRONDI(nombre(corps.prix)) }];
    else lignesTTC = lignesParDefaut(src, c.conv, corps);
    if (corps.lignes !== undefined && !["recu_acompte", "bon_commande"].includes(type)) {
      const v = lignesValidees(corps.lignes);
      if (!v) return erreur(400, "Lignes invalides : un libellé, une quantité positive et un prix pour chacune (30 au plus).");
      lignesTTC = v;
    }
    if (!lignesTTC.length) return erreur(400, type === "facture" ? "Indiquez le prix de vente (ou déclarez la vente) avant d'émettre la facture." : "Aucun montant à reprendre : saisissez les lignes.");
    // Un reçu d'acompte n'est pas une facture : pas de TVA détaillée.
    t2 = totaux(lignesTTC, type === "recu_acompte" ? null : profil);
  }

  const ctx = { montant: (n) => (n == null ? null : formatMontant(n, devise)) };
  if (type === "etat_des_lieux") ctx.contrat = await DocumentPartenaire.findOne({ booking: src.id, type: "contrat_location", statut: { $ne: "annule" } }).lean();
  if (type === "recu_acompte") ctx.bonCommande = await DocumentPartenaire.findOne({ salesLead: src.id, type: "bon_commande", statut: { $ne: "annule" } }).lean();

  // Clauses : contrat (standard + clauses du partenaire, ou son propre
  // contrat annexé), textes standard des autres types.
  let clauses = TEXTES[type] ? [...TEXTES[type]] : [];
  let modeleUrl = null;
  if (type === "contrat_location") {
    clauses = [...CLAUSES_STANDARD];
    if (profil.contratModele?.url && corps.modele !== "standard" && (await outilOuvert(user, "contratTeleverse")).ouvert) {
      modeleUrl = profil.contratModele.url;
      clauses = [`Les conditions générales du loueur, annexées au présent contrat (${profil.contratModele.pages || "plusieurs"} page(s)), font partie intégrante du contrat. Le locataire déclare en avoir pris connaissance.`];
    } else if (String(profil.clausesContrat || "").trim() && (await outilOuvert(user, "clausesContrat")).ouvert) {
      clauses = [...clauses, ...String(profil.clausesContrat).split(/\n+/).map((x) => x.trim()).filter(Boolean)];
    }
  }

  const b = src.raw;
  const dep = src.etatDesLieux?.depart;
  const objet = {
    designation: designation(src),
    immatriculation: texte(corps.immatriculation, 20),
    couleur: b.vehicle?.couleur || null,
    kilometrageDepart: nombre(corps.kilometrageDepart) ?? (type === "contrat_location" ? dep?.kilometrage ?? null : null),
    carburantDepart: texte(corps.carburantDepart, 30) || (type === "contrat_location" && dep?.carburant != null ? `${dep.carburant} %` : null),
    debut: b.location?.startDate || b.chauffeur?.date || b.activite?.date || null,
    fin: b.location?.endDate || b.chauffeur?.dateFin || b.activite?.dateFin || null,
    jours: b.location?.days || null,
    lieuDepart: b.location?.pickupLocation || b.location?.pickupPosition?.address || null,
    lieuRetour: b.location?.returnLocation || null,
    phase: t.parPhase ? corps.phase : null,
    details: type === "contrat_location" || type === "facture" ? [] : rubriques(type, src, corps, ctx),
    photos: type === "etat_des_lieux" ? [...(b.etatDesLieux?.depart?.photos || []), ...(corps.phase === "retour" ? b.etatDesLieux?.retour?.photos || [] : [])].slice(0, 12) : [],
  };
  if (type === "facture" && src.kind === "lead" && corps.vin) objet.details = [{ rubrique: "Objet", libelle: "Numéro de châssis (VIN)", valeur: texte(corps.vin, 30) }];

  const envoyer = !!src.clientId && (t.financier || (corps.envoyer !== false && verdictEnvoi.ouvert));
  const doc = await DocumentPartenaire.create({
    type, [CHAMP_SOURCE[kind]]: src.id, metier: src.metier, referenceSource: src.reference,
    partenaire: idProprietaire(user), client: src.clientId || null,
    numero: await prochainNumero(idProprietaire(user), type),
    emetteur: emetteurDepuis(partenaire, verdictEnvoi.ouvert),
    destinataire: destinataireDe(src),
    objet, ...t2, devise, tauxChange: CHIFFRES.includes(type) ? c.taux : null,
    caution: type === "contrat_location" ? c.conv(b.cautionAmount || 0) : 0,
    clauses, modeleUrl,
    mentions: t.financier ? (profil.mentionsFacture || null) : null,
    statut: envoyer || (t.financier && !src.clientId) ? "envoye" : "brouillon",
  });
  if (envoyer) await notifierClient(doc, src);
  return { statut: 201, document: doc.toObject() };
}

// Avoir : corrige une facture émise sans l'effacer. Plafonné au montant de la
// facture, avoirs déjà émis déduits ; même TVA, même client, même dossier.
async function emettreAvoir({ user, corps }) {
  const facture = await DocumentPartenaire.findById(corps.factureId).lean();
  if (!facture || facture.type !== "facture") return erreur(404, "Facture d'origine introuvable.");
  if (String(facture.partenaire) !== idProprietaire(user)) return erreur(403, "Accès refusé.");
  if (facture.statut === "annule") return erreur(409, "Cette facture est annulée : aucun avoir n'est nécessaire.");
  const v = await outilOuvert(user, "factureClient");
  if (!v.ouvert) return erreur(403, "Avoir : inclus à partir du palier Essentiel.", { code: "PLAN_REQUIS", feature: "factureClient" });
  const montant = ARRONDI(nombre(corps.montant));
  const motif = texte(corps.motif, 200);
  if (!(montant > 0)) return erreur(400, "Montant de l'avoir invalide.");
  if (!motif || motif.length < 3) return erreur(400, "Indiquez le motif de l'avoir.");
  const deja = await DocumentPartenaire.find({ factureOrigine: facture._id, type: "avoir", statut: { $ne: "annule" } }).select("totalTTC").lean();
  const reste = ARRONDI(facture.totalTTC - deja.reduce((s, a) => s + a.totalTTC, 0));
  if (montant > reste + 0.001) return erreur(409, `L'avoir dépasse le restant de la facture (${reste} ${facture.devise}).`);
  const t2 = totaux([{ libelle: `Avoir sur facture ${facture.numero} — ${motif}`, quantite: 1, prixUnitaire: montant }],
    { tvaAssujetti: facture.tauxTva > 0, tauxTva: facture.tauxTva });
  const doc = await DocumentPartenaire.create({
    type: "avoir", booking: facture.booking, salesLead: facture.salesLead, ieTransaction: facture.ieTransaction,
    metier: facture.metier, referenceSource: facture.referenceSource, factureOrigine: facture._id,
    partenaire: facture.partenaire, client: facture.client,
    numero: await prochainNumero(idProprietaire(user), "avoir"),
    emetteur: facture.emetteur, destinataire: facture.destinataire,
    objet: { designation: facture.objet?.designation, details: [{ rubrique: "Objet", libelle: "Facture d'origine", valeur: `${facture.numero} du ${dateFr(facture.envoyeLe || facture.createdAt)}` }, { rubrique: "Objet", libelle: "Motif", valeur: motif }] },
    ...t2, devise: facture.devise, mentions: facture.mentions, statut: "envoye",
  });
  if (doc.client) {
    const lien = facture.booking ? `/dashboard?reservation=${facture.booking}` : facture.ieTransaction ? `/import-export/transaction/${facture.ieTransaction}` : "/dashboard";
    await notifierClient(doc, { lien, reference: facture.referenceSource });
  }
  return { statut: 201, document: doc.toObject() };
}

// ── Lecture ──────────────────────────────────────────────────────────────────
export async function lireAvecDroits(documentId, user) {
  const doc = await DocumentPartenaire.findById(documentId).select("+signature.image").lean();
  if (!doc) return erreur(404, "Document introuvable.");
  const admin = user?.role === "admin";
  const partenaire = String(doc.partenaire) === idProprietaire(user);
  const client = !!doc.client && String(doc.client) === String(user?._id);
  if (!admin && !partenaire && !(client && !["brouillon"].includes(doc.statut))) return erreur(403, "Accès refusé.");
  if (client && !partenaire && !doc.consulteLe && doc.statut === "envoye") {
    await DocumentPartenaire.updateOne({ _id: doc._id, consulteLe: null }, { consulteLe: new Date(), statut: "consulte" });
    doc.consulteLe = new Date(); doc.statut = "consulte";
  }
  return { statut: 200, document: doc, role: admin ? "admin" : partenaire ? "partenaire" : "client" };
}

const NOM_PALIER = { individuel_plus: "Essentiel", business: "Business", exportateur: "Premium" };
const FEATURES_DOCUMENTS = ["documentsClient", "factureClient", "clausesContrat", "etatDesLieux", "contratTeleverse", "exportComptable"];
async function droitsDe(user) {
  const droits = {};
  for (const f of FEATURES_DOCUMENTS) droits[f] = (await outilOuvert(user, f)).ouvert;
  return droits;
}

/** Documents d'une source, droits du partenaire et types possibles. */
export async function documentsDeSource(kind, id, user) {
  const src = await chargerSource(kind, id);
  if (!src) return erreur(404, kind === "booking" ? "Réservation introuvable." : "Dossier introuvable.");
  const partenaire = !!src.partenaireId && src.partenaireId === idProprietaire(user);
  const client = !!src.clientId && src.clientId === String(user?._id);
  if (user?.role !== "admin" && !partenaire && !client) return erreur(403, "Accès refusé.");
  const filtre = { [CHAMP_SOURCE[kind]]: src.id };
  if (!partenaire && user?.role !== "admin") filtre.statut = { $nin: ["brouillon"] };
  const documents = (await DocumentPartenaire.find(filtre).sort({ createdAt: -1 }).lean())
    .map((d) => ({ ...d, signable: !!CATALOGUE[d.type]?.signable, libelle: CATALOGUE[d.type]?.libelle || d.type }));
  let droits = null, possibles = [];
  if (partenaire) {
    droits = await droitsDe(user);
    const actifs = documents.filter((d) => d.statut !== "annule");
    possibles = Object.entries(CATALOGUE)
      .filter(([, t]) => t.metiers.includes(src.metier) && !t.depuisFacture)
      .map(([type, t]) => {
        const raison = raisonIndisponible(type, src);
        const phasesFaites = t.parPhase ? actifs.filter((d) => d.type === type).map((d) => d.objet?.phase) : [];
        const dejaEmis = !t.multiple && (t.parPhase ? phasesFaites.length >= 2 : actifs.some((d) => d.type === type));
        return {
          type, libelle: t.libelle, signable: !!t.signable, financier: !!t.financier,
          ouvert: t.feature ? !!droits[t.feature] : true, feature: t.feature || null,
          palier: t.feature ? NOM_PALIER[FEATURE_MIN_PLAN[t.feature]] || null : null,
          raison, dejaEmis, phasesFaites,
          champs: t.champs || [],
        };
      })
      .filter((p) => !p.dejaEmis);
  }
  return { statut: 200, documents, droits, possibles, metier: src.metier, statutSource: src.statut, aCompteClient: !!src.clientId };
}

export async function documentsDeReservation(bookingId, user) {
  const r = await documentsDeSource("booking", bookingId, user);
  if (r.statut >= 400) return r;
  return { ...r, typeReservation: r.metier, statutReservation: r.statutSource };
}

// ── Envoi d'un brouillon, signature, annulation ──────────────────────────────
async function sourceDuDocument(doc) {
  if (doc.booking) return { lien: `/dashboard?reservation=${doc.booking}`, reference: doc.referenceSource };
  if (doc.salesLead) return { lien: doc.referenceSource ? `/essai/${doc.referenceSource}` : "/dashboard", reference: doc.referenceSource };
  if (doc.ieTransaction) return { lien: `/import-export/transaction/${doc.ieTransaction}`, reference: doc.referenceSource };
  return { lien: "/dashboard" };
}

export async function envoyerBrouillon(documentId, user) {
  const doc = await DocumentPartenaire.findById(documentId);
  if (!doc) return erreur(404, "Document introuvable.");
  if (String(doc.partenaire) !== idProprietaire(user)) return erreur(403, "Accès refusé.");
  if (doc.statut !== "brouillon") return erreur(409, "Ce document est déjà envoyé.");
  if (!doc.client) return erreur(409, "Ce client n'a pas de compte VIT AUTO : téléchargez le document et remettez-le-lui.");
  if (!(await outilOuvert(user, "documentsClient")).ouvert) return erreur(403, "L'envoi au client est inclus à partir du palier Essentiel.", { code: "PLAN_REQUIS", feature: "documentsClient" });
  doc.statut = "envoye"; doc.envoyeLe = new Date();
  await doc.save();
  await notifierClient(doc, await sourceDuDocument(doc));
  return { statut: 200, document: doc.toObject() };
}

export async function signer({ documentId, user, image, ip, userAgent }) {
  const doc = await DocumentPartenaire.findById(documentId);
  if (!doc) return erreur(404, "Document introuvable.");
  if (!doc.client || String(doc.client) !== String(user?._id)) return erreur(403, "Seul le client signe ce document.");
  if (!CATALOGUE[doc.type]?.signable) return erreur(409, "Ce document ne se signe pas.");
  if (!["envoye", "consulte"].includes(doc.statut)) return erreur(409, doc.statut === "signe" ? "Document déjà signé." : "Ce document n'est pas à signer.");
  if (typeof image !== "string" || !/^data:image\/(png|jpeg);base64,/.test(image) || image.length > 400000) return erreur(400, "Signature invalide.");
  doc.statut = "signe"; doc.signeLe = new Date();
  doc.signature = { image, ip: String(ip || "").slice(0, 64), userAgent: String(userAgent || "").slice(0, 300) };
  if (!doc.consulteLe) doc.consulteLe = doc.signeLe;
  await doc.save();
  await Notification.create({ user: doc.partenaire, type: "document_pro", titre: `${CATALOGUE[doc.type].libelle} signé`,
    message: `Le client a signé : ${CATALOGUE[doc.type].libelle.toLowerCase()} ${doc.numero}.`, lien: "/vendor" }).catch(() => null);
  return { statut: 200, document: { ...doc.toObject(), signature: { ip: doc.signature.ip, userAgent: doc.signature.userAgent } } };
}

export async function annuler({ documentId, user, motif }) {
  const doc = await DocumentPartenaire.findById(documentId);
  if (!doc) return erreur(404, "Document introuvable.");
  if (String(doc.partenaire) !== idProprietaire(user) && user?.role !== "admin") return erreur(403, "Accès refusé.");
  if (doc.statut === "annule") return erreur(409, "Déjà annulé.");
  if (CATALOGUE[doc.type]?.signable && doc.statut === "signe" && user?.role !== "admin") return erreur(409, "Un document signé ne s'annule pas : émettez-en un nouveau d'un commun accord, ou contactez le support.");
  if (doc.type === "facture" && await DocumentPartenaire.exists({ factureOrigine: doc._id, statut: { $ne: "annule" } })) {
    return erreur(409, "Cette facture porte déjà un avoir : corrigez-la par un nouvel avoir.");
  }
  const m = String(motif || "").trim();
  if (m.length < 3) return erreur(400, "Indiquez le motif de l'annulation.");
  doc.statut = "annule"; doc.annuleLe = new Date(); doc.motifAnnulation = m.slice(0, 300);
  await doc.save();
  return { statut: 200, document: doc.toObject() };
}

// ── Profil documents du partenaire ───────────────────────────────────────────
const CHAMPS_PROFIL = ["raisonSociale", "formeJuridique", "adresse", "ville", "telephone", "email", "ice", "identifiantFiscal", "rc", "patente", "tvaAssujetti", "tauxTva", "clausesContrat", "mentionsFacture"];

export async function lireProfil(user) {
  const u = await User.findById(idProprietaire(user)).select("documentsPro country firstName lastName").lean();
  return { statut: 200, profil: u?.documentsPro || {}, pays: u?.country || "MA", manque: mentionsManquantes(u?.documentsPro, u?.country), droits: await droitsDe(user), clausesStandard: CLAUSES_STANDARD };
}

export async function majProfil(user, corps = {}, { televerserLogo, televerserModele } = {}) {
  if (user?.teamOf) return erreur(403, "Seul le titulaire du compte modifie l'identité légale.");
  const maj = {};
  for (const k of CHAMPS_PROFIL) {
    if (!(k in corps)) continue;
    if (k === "tvaAssujetti") maj[`documentsPro.${k}`] = corps[k] === true;
    else if (k === "tauxTva") {
      const t = Number(corps[k]);
      if (!Number.isFinite(t) || t < 0 || t > 30) return erreur(400, "Taux de TVA invalide (0 à 30 %).");
      maj[`documentsPro.${k}`] = t;
    } else maj[`documentsPro.${k}`] = corps[k] == null ? null : String(corps[k]).trim() || null;
  }
  if (maj["documentsPro.clausesContrat"] && !(await outilOuvert(user, "clausesContrat")).ouvert) {
    return erreur(403, "Les clauses personnalisées sont incluses à partir du palier Business.", { code: "PLAN_REQUIS", feature: "clausesContrat" });
  }
  if (corps.logo !== undefined) {
    if (corps.logo === null || corps.logo === "") maj["documentsPro.logo"] = null;
    else {
      if (!(await outilOuvert(user, "documentsClient")).ouvert) return erreur(403, "Votre logo sur vos documents est inclus à partir du palier Essentiel.", { code: "PLAN_REQUIS", feature: "documentsClient" });
      const url = await televerserLogo?.(corps.logo);
      if (!url) return erreur(400, "Logo invalide ou téléversement impossible (PNG ou JPEG, 1 Mo au plus).");
      maj["documentsPro.logo"] = url;
    }
  }
  if (corps.contratModele !== undefined) {
    if (corps.contratModele === null || corps.contratModele === "") {
      maj["documentsPro.contratModele"] = { url: null, nom: null, pages: null, televerseLe: null };
    } else {
      if (!(await outilOuvert(user, "contratTeleverse")).ouvert) return erreur(403, "Votre propre contrat est inclus à partir du palier Business.", { code: "PLAN_REQUIS", feature: "contratTeleverse" });
      const r = await televerserModele?.(corps.contratModele);
      if (!r?.url) return erreur(400, r?.message || "Contrat invalide : un PDF de 3 Mo au plus, non protégé par mot de passe.");
      maj["documentsPro.contratModele"] = { url: r.url, nom: texte(corps.contratModeleNom, 120) || "contrat.pdf", pages: r.pages, televerseLe: new Date() };
    }
  }
  const u = await User.findByIdAndUpdate(user._id, { $set: maj }, { new: true, runValidators: true }).select("documentsPro country").lean();
  return { statut: 200, profil: u.documentsPro, manque: mentionsManquantes(u.documentsPro, u.country) };
}

export async function mesDocuments(user, { limite = 100 } = {}) {
  const documents = await DocumentPartenaire.find({ partenaire: idProprietaire(user) })
    .sort({ createdAt: -1 }).limit(Math.min(Number(limite) || 100, 500)).lean();
  return { statut: 200, documents };
}

// ── Export comptable (Business) ──────────────────────────────────────────────
// Factures, avoirs (en négatif) et reçus d'acompte d'une période, au format
// CSV lu par Excel (séparateur « ; », BOM UTF-8). Les documents annulés
// restent dans l'export, marqués : un trou de numérotation doit s'expliquer.
const csv = (v) => {
  const s = String(v ?? "");
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export async function exportComptable(user, { du, au } = {}) {
  if (!(await outilOuvert(user, "exportComptable")).ouvert) return erreur(403, "L'export comptable est inclus à partir du palier Business.", { code: "PLAN_REQUIS", feature: "exportComptable" });
  const debut = du ? new Date(`${du}T00:00:00Z`) : new Date(Date.UTC(new Date().getUTCFullYear(), 0, 1));
  const fin = au ? new Date(`${au}T23:59:59.999Z`) : new Date();
  if (Number.isNaN(debut.getTime()) || Number.isNaN(fin.getTime()) || fin < debut) return erreur(400, "Période invalide.");
  const docs = await DocumentPartenaire.find({
    partenaire: idProprietaire(user), type: { $in: ["facture", "avoir", "recu_acompte"] },
    createdAt: { $gte: debut, $lte: fin },
  }).sort({ type: 1, numero: 1 }).lean();
  const LIB = { facture: "Facture", avoir: "Avoir", recu_acompte: "Reçu d'acompte" };
  const signe = (d, n) => (d.type === "avoir" ? -n : n);
  const nb = (n) => String(Math.round(Number(n || 0) * 100) / 100).replace(".", ",");
  const lignes = [["Date", "Type", "Numéro", "Client", "Objet", "Référence dossier", "Total HT", "TVA", "Taux TVA", "Total TTC", "Devise", "Statut", "Facture d'origine"].join(";")];
  const origines = new Map((await DocumentPartenaire.find({ _id: { $in: docs.filter((d) => d.factureOrigine).map((d) => d.factureOrigine) } }).select("numero").lean()).map((d) => [String(d._id), d.numero]));
  for (const d of docs) {
    lignes.push([
      dateFr(d.envoyeLe || d.createdAt), LIB[d.type], d.numero, d.destinataire?.nom, d.objet?.designation, d.referenceSource,
      nb(signe(d, d.totalHT)), nb(signe(d, d.montantTva)), nb(d.tauxTva), nb(signe(d, d.totalTTC)), d.devise,
      d.statut === "annule" ? `Annulé (${d.motifAnnulation || ""})` : "Émis", d.factureOrigine ? origines.get(String(d.factureOrigine)) : "",
    ].map(csv).join(";"));
  }
  return { statut: 200, csv: `\ufeff${lignes.join("\r\n")}\r\n`, nombre: docs.length };
}
