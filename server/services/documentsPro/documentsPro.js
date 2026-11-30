// Documents pro (2026-11-30, décision de l'exploitant) : le partenaire émet SON
// contrat de location et SA facture à son client depuis une réservation, les
// envoie dans l'espace du client, qui les consulte, signe et télécharge.
//
// Principes :
//  • document émis AU NOM du partenaire — VIT AUTO fournit l'outil, n'est pas
//    partie, n'encaisse rien (règle « aucun encaissement pour tiers ») ;
//  • tout est figé à l'émission ; une correction = annulation + nouveau numéro ;
//  • numérotation continue par partenaire et par année (compteur atomique) ;
//  • facture refusée tant qu'il manque une mention obligatoire (Maroc : ICE,
//    IF, RC — CGI art. 145) : on n'émet jamais une facture irrégulière ;
//  • aucune commission VIT AUTO n'apparaît sur un document remis au client ;
//  • paliers : contrat standard gratuit (téléchargé par le partenaire),
//    envoi au client + signature + logo = Essentiel, facture = Essentiel,
//    clauses personnalisées = Business.
import Booking from "../../models/Booking.js";
import User from "../../models/User.js";
import DocumentPartenaire from "../../models/DocumentPartenaire.js";
import CompteurDocument from "../../models/CompteurDocument.js";
import CountryConfig from "../../models/CountryConfig.js";
import Notification from "../../models/Notification.js";
import { getRateFromUSD } from "../currencyEngine.js";
import { outilOuvert } from "../planAccess.js";
import { decryptField } from "../../utils/fieldEncryption.js";
import { STATUTS_MASQUES } from "../controle/filtreCoordonnees.js";
import logger from "../../utils/logger.js";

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

const TYPES_RESERVATION = { contrat_location: ["location"], facture: ["location", "chauffeur", "activite"] };
const PREFIXE = { contrat_location: "CL", facture: "FA" };
const ARRONDI = (n) => {
  const x = Math.round(Number(n || 0) * 100) / 100;
  return Math.abs(x - Math.round(x)) < 0.05 ? Math.round(x) : x;
};

const erreur = (statut, message, extra = {}) => ({ statut, message, ...extra });

// ── Propriétaire de la réservation (véhicule, chauffeur ou activité) ─────────
async function chargerReservation(bookingId) {
  return Booking.findById(bookingId)
    .populate("vehicle", "owner title marque modele annee couleur kilometrage priceEntryCurrency")
    .populate("driver", "owner firstName lastName priceEntryCurrency")
    .populate("activity", "owner title priceEntryCurrency")
    .lean();
}
const proprietaireDe = (b) => String(b?.vehicle?.owner || b?.driver?.owner || b?.activity?.owner || "");
const idProprietaire = (user) => String(user?.teamOf || user?._id || "");

export function estProprietaire(b, user) {
  return !!proprietaireDe(b) && proprietaireDe(b) === idProprietaire(user);
}
function estClient(b, user) {
  return !!b?.client && String(b.client) === String(user?._id);
}

// ── Devise du document : celle de l'annonce, sinon celle du pays ─────────────
async function deviseDocument(b, partenaire) {
  const saisie = b.vehicle?.priceEntryCurrency || b.driver?.priceEntryCurrency || b.activity?.priceEntryCurrency;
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
  return `${PREFIXE[type]}-${annee}-${String(c.seq).padStart(4, "0")}`;
}

// Mentions obligatoires d'une facture. Maroc : ICE, IF et RC en plus de la
// dénomination et de l'adresse. Ailleurs : dénomination et adresse.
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
function destinataireDepuis(b) {
  const ci = b.clientInfo || {};
  let passeport = ci.passportNumber || null;
  try { if (passeport) passeport = decryptField(passeport); } catch { /* valeur en clair */ }
  return {
    nom: `${ci.firstName || ""} ${ci.lastName || ""}`.trim(),
    telephone: ci.phone || null, email: ci.email || null,
    pieceType: b.clientVerification?.idType || (passeport ? "passport" : null),
    pieceNumero: b.clientVerification?.idNumber || b.clientKycSnapshot?.idNumber || passeport || null,
    permisNumero: b.clientKycSnapshot?.licenseNumber || null,
  };
}
function designation(b) {
  if (b.vehicle) return [b.vehicle.marque, b.vehicle.modele, b.vehicle.annee].filter(Boolean).join(" ") || b.vehicle.title || "Véhicule";
  if (b.driver) return `Chauffeur ${b.driver.firstName || ""} ${b.driver.lastName || ""}`.trim();
  return b.activity?.title || "Prestation";
}

// Lignes proposées depuis la réservation, dans la devise du document (TTC).
function lignesParDefaut(b, conv) {
  const lignes = [];
  const base = conv(b.montantBase ?? b.montantTotal);
  if (b.type === "location") {
    const jours = Number(b.location?.days) || 1;
    lignes.push({ libelle: `Location ${designation(b)} — ${jours} jour(s)`, quantite: jours, prixUnitaire: ARRONDI(base / jours) });
  } else if (b.type === "chauffeur") {
    const h = Number(b.chauffeur?.heures) || 0;
    lignes.push({ libelle: `Mission de chauffeur${h ? ` — ${h} h` : ""}`, quantite: 1, prixUnitaire: base });
  } else {
    lignes.push({ libelle: designation(b), quantite: 1, prixUnitaire: base });
  }
  const options = conv(b.montantOptions || 0);
  if (options > 0) lignes.push({ libelle: "Options et suppléments", quantite: 1, prixUnitaire: options });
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

async function notifierClient(doc, b) {
  if (!b.client) return;
  const libelle = doc.type === "facture" ? "votre facture" : "votre contrat de location";
  await Notification.create({
    user: b.client, type: "document_pro",
    titre: doc.type === "facture" ? "Facture disponible" : "Contrat de location à signer",
    message: `${doc.emetteur?.raisonSociale || doc.emetteur?.nom || "Votre partenaire"} vous a envoyé ${libelle} (${doc.numero}) pour la réservation ${b.reference || ""}.`,
    lien: `/dashboard?reservation=${b._id}`,
  }).catch((e) => logger.warn("documentsPro: notification", { error: e.message }));
}

// ── Émission ─────────────────────────────────────────────────────────────────
export async function emettre({ type, bookingId, user, corps = {} }) {
  if (!PREFIXE[type]) return erreur(400, "Type de document inconnu.");
  const b = await chargerReservation(bookingId);
  if (!b) return erreur(404, "Réservation introuvable.");
  if (!estProprietaire(b, user)) return erreur(403, "Seul le partenaire de cette réservation émet ses documents.");
  if (!TYPES_RESERVATION[type].includes(b.type)) return erreur(409, type === "facture" ? "Facture disponible pour la location, le chauffeur et les loisirs." : "Contrat disponible pour la location de véhicule.");
  if (STATUTS_MASQUES.includes(b.status)) return erreur(409, "Le document s'émet une fois la demande acceptée.");

  const deja = await DocumentPartenaire.findOne({ booking: b._id, type, statut: { $ne: "annule" } }).lean();
  if (deja) return erreur(409, `Un document est déjà émis (${deja.numero}). Annulez-le pour en émettre un nouveau.`, { document: deja });

  const partenaire = await User.findById(idProprietaire(user)).select("firstName lastName email phone country documentsPro").lean();
  const profil = partenaire?.documentsPro || {};
  const verdictEnvoi = await outilOuvert(user, "documentsClient");
  const envoyer = type === "facture" ? true : corps.envoyer !== false && verdictEnvoi.ouvert;

  if (type === "facture") {
    const facture = await outilOuvert(user, "factureClient");
    if (!facture.ouvert) return erreur(403, "La facture client est incluse à partir du palier Essentiel.", { code: "PLAN_REQUIS", feature: "factureClient" });
    const manque = mentionsManquantes(profil, partenaire?.country);
    if (manque.length) return erreur(422, `Complétez vos mentions légales avant d'émettre une facture : ${manque.join(", ")}.`, { code: "MENTIONS_MANQUANTES", manque });
  }
  if (type === "contrat_location" && corps.envoyer === true && !verdictEnvoi.ouvert) {
    return erreur(403, "L'envoi du contrat au client et sa signature en ligne sont inclus à partir du palier Essentiel. Le contrat standard reste téléchargeable.", { code: "PLAN_REQUIS", feature: "documentsClient" });
  }

  const devise = await deviseDocument(b, partenaire);
  const c = await convertisseur(b.devise || "USD", devise);
  if (!c) return erreur(409, `Taux de change ${b.devise} → ${devise} indisponible : renseignez-le dans Configuration métier › Devises.`);

  let lignesTTC = lignesParDefaut(b, c.conv);
  if (corps.lignes !== undefined) {
    const v = lignesValidees(corps.lignes);
    if (!v) return erreur(400, "Lignes invalides : un libellé, une quantité positive et un prix pour chacune (30 au plus).");
    lignesTTC = v;
  }
  const t = totaux(lignesTTC, profil);

  let clauses = [...CLAUSES_STANDARD];
  if (type === "contrat_location" && String(profil.clausesContrat || "").trim()) {
    const clausesPerso = await outilOuvert(user, "clausesContrat");
    if (clausesPerso.ouvert) clauses = [...clauses, ...String(profil.clausesContrat).split(/\n+/).map((x) => x.trim()).filter(Boolean)];
  }

  const objet = {
    designation: designation(b),
    immatriculation: String(corps.immatriculation || "").trim().slice(0, 20) || null,
    couleur: b.vehicle?.couleur || null,
    kilometrageDepart: Number.isFinite(Number(corps.kilometrageDepart)) && corps.kilometrageDepart !== "" ? Number(corps.kilometrageDepart) : null,
    carburantDepart: String(corps.carburantDepart || "").trim().slice(0, 30) || null,
    debut: b.location?.startDate || b.chauffeur?.date || b.activite?.date || null,
    fin: b.location?.endDate || b.chauffeur?.dateFin || b.activite?.dateFin || null,
    jours: b.location?.days || null,
    lieuDepart: b.location?.pickupLocation || b.location?.pickupPosition?.address || null,
    lieuRetour: b.location?.returnLocation || null,
  };

  const doc = await DocumentPartenaire.create({
    type, booking: b._id, partenaire: idProprietaire(user), client: b.client || null,
    numero: await prochainNumero(idProprietaire(user), type),
    emetteur: emetteurDepuis(partenaire, verdictEnvoi.ouvert),
    destinataire: destinataireDepuis(b),
    objet, ...t, devise, tauxChange: c.taux,
    caution: type === "contrat_location" ? c.conv(b.cautionAmount || 0) : 0,
    clauses: type === "contrat_location" ? clauses : [],
    mentions: type === "facture" ? (profil.mentionsFacture || null) : null,
    statut: envoyer ? "envoye" : "brouillon",
  });
  if (envoyer) await notifierClient(doc, b);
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

export async function documentsDeReservation(bookingId, user) {
  const b = await Booking.findById(bookingId).populate("vehicle", "owner").populate("driver", "owner").populate("activity", "owner").lean();
  if (!b) return erreur(404, "Réservation introuvable.");
  const partenaire = estProprietaire(b, user);
  if (user?.role !== "admin" && !partenaire && !estClient(b, user)) return erreur(403, "Accès refusé.");
  const filtre = { booking: b._id };
  if (!partenaire && user?.role !== "admin") filtre.statut = { $nin: ["brouillon"] };
  const documents = await DocumentPartenaire.find(filtre).sort({ createdAt: -1 }).lean();
  const droits = partenaire ? {
    documentsClient: (await outilOuvert(user, "documentsClient")).ouvert,
    factureClient: (await outilOuvert(user, "factureClient")).ouvert,
    clausesContrat: (await outilOuvert(user, "clausesContrat")).ouvert,
  } : null;
  return { statut: 200, documents, droits, typeReservation: b.type, statutReservation: b.status };
}

// ── Envoi d'un brouillon, signature, annulation ──────────────────────────────
export async function envoyerBrouillon(documentId, user) {
  const doc = await DocumentPartenaire.findById(documentId);
  if (!doc) return erreur(404, "Document introuvable.");
  if (String(doc.partenaire) !== idProprietaire(user)) return erreur(403, "Accès refusé.");
  if (doc.statut !== "brouillon") return erreur(409, "Ce document est déjà envoyé.");
  if (!(await outilOuvert(user, "documentsClient")).ouvert) return erreur(403, "L'envoi au client est inclus à partir du palier Essentiel.", { code: "PLAN_REQUIS", feature: "documentsClient" });
  doc.statut = "envoye"; doc.envoyeLe = new Date();
  await doc.save();
  await notifierClient(doc, await Booking.findById(doc.booking).select("client reference").lean());
  return { statut: 200, document: doc.toObject() };
}

export async function signer({ documentId, user, image, ip, userAgent }) {
  const doc = await DocumentPartenaire.findById(documentId);
  if (!doc) return erreur(404, "Document introuvable.");
  if (!doc.client || String(doc.client) !== String(user?._id)) return erreur(403, "Seul le client signe son contrat.");
  if (doc.type !== "contrat_location") return erreur(409, "Seul un contrat se signe.");
  if (!["envoye", "consulte"].includes(doc.statut)) return erreur(409, doc.statut === "signe" ? "Contrat déjà signé." : "Ce contrat n'est pas à signer.");
  if (typeof image !== "string" || !/^data:image\/(png|jpeg);base64,/.test(image) || image.length > 400000) return erreur(400, "Signature invalide.");
  doc.statut = "signe"; doc.signeLe = new Date();
  doc.signature = { image, ip: String(ip || "").slice(0, 64), userAgent: String(userAgent || "").slice(0, 300) };
  if (!doc.consulteLe) doc.consulteLe = doc.signeLe;
  await doc.save();
  await Notification.create({ user: doc.partenaire, type: "document_pro", titre: "Contrat signé",
    message: `Le client a signé le contrat ${doc.numero}.`, lien: "/vendor" }).catch(() => null);
  return { statut: 200, document: { ...doc.toObject(), signature: { ip: doc.signature.ip, userAgent: doc.signature.userAgent } } };
}

export async function annuler({ documentId, user, motif }) {
  const doc = await DocumentPartenaire.findById(documentId);
  if (!doc) return erreur(404, "Document introuvable.");
  if (String(doc.partenaire) !== idProprietaire(user) && user?.role !== "admin") return erreur(403, "Accès refusé.");
  if (doc.statut === "annule") return erreur(409, "Déjà annulé.");
  if (doc.type === "contrat_location" && doc.statut === "signe" && user?.role !== "admin") return erreur(409, "Un contrat signé ne s'annule pas : émettez un avenant ou contactez le support.");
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
  const droits = {
    documentsClient: (await outilOuvert(user, "documentsClient")).ouvert,
    factureClient: (await outilOuvert(user, "factureClient")).ouvert,
    clausesContrat: (await outilOuvert(user, "clausesContrat")).ouvert,
  };
  return { statut: 200, profil: u?.documentsPro || {}, pays: u?.country || "MA", manque: mentionsManquantes(u?.documentsPro, u?.country), droits, clausesStandard: CLAUSES_STANDARD };
}

export async function majProfil(user, corps = {}, { televerserLogo } = {}) {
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
  const u = await User.findByIdAndUpdate(user._id, { $set: maj }, { new: true, runValidators: true }).select("documentsPro country").lean();
  return { statut: 200, profil: u.documentsPro, manque: mentionsManquantes(u.documentsPro, u.country) };
}

export async function mesDocuments(user, { limite = 100 } = {}) {
  const documents = await DocumentPartenaire.find({ partenaire: idProprietaire(user) })
    .sort({ createdAt: -1 }).limit(Math.min(Number(limite) || 100, 200)).lean();
  return { statut: 200, documents };
}
