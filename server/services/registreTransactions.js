import Booking from "../models/Booking.js";
import SalesLead from "../models/SalesLead.js";
import IETransaction from "../models/IETransaction.js";
import DemandeLogistique from "../models/DemandeLogistique.js";
import CommissionLedger from "../models/CommissionLedger.js";
import Vehicle from "../models/Vehicle.js";
import Driver from "../models/Driver.js";
import Activity from "../models/Activity.js";
import SparePart from "../models/SparePart.js";
import { idsComptesDeTest } from "../utils/comptesDeTest.js";
import { arrondirLocal } from "../utils/montantLocal.js";

// ═══════════════════════════════════════════════════════════════════════════
// REGISTRE UNIQUE DES TRANSACTIONS (29/12/2026)
// ═══════════════════════════════════════════════════════════════════════════
// Une seule définition, pour l'administration, la Direction et les partenaires,
// de ce qu'est une transaction, quand elle est terminée, ce qu'elle vaut et
// dans quelle devise (décision de l'exploitant : « la comptabilité doit être
// irréprochable, sans aucune erreur de devise ni de conversion ») :
//
//   service      source            terminée quand…              montant retenu
//   location,    Booking           status « completed »         prix final saisi
//   chauffeur,                                                   (transaction.finalAmount),
//   loisirs,                                                     sinon montantTotal
//   pièces,
//   leasing, essai
//   vente        SalesLead         status « SOLD »              sale.finalPrice
//   import       IETransaction     « completed » ou             finalOffer.totalAmount
//   -export                        « funds_released »
//   logistique   DemandeLogistique statut « cloturee »          devis accepté (montant
//                                                                déclaré entre les parties)
//
// Chaque montant reste dans SA devise : rien n'est converti, rien n'est
// additionné entre devises. Une ancienne transaction sans devise est en USD
// (montants d'avant le 03/12, jamais réécrits). Les comptes de test sont
// exclus (client OU partenaire). Une transaction compte dans une période
// selon sa date de fin si elle est terminée, sa date de création sinon.

export const STATUTS_REGISTRE = ["en_cours", "terminee", "annulee", "litige"];
export const SERVICES_REGISTRE = ["location", "chauffeur", "loisirs", "pieces", "leasing", "essai", "vente", "import_export", "logistique"];

const SERVICE_RESERVATION = { location: "location", chauffeur: "chauffeur", activite: "loisirs", piece: "pieces", leasing: "leasing", essai: "essai" };
const devise = (d) => String(d || "USD").toUpperCase();
const nombre = (n) => (Number.isFinite(Number(n)) && Number(n) > 0 ? Number(n) : null);
const id = (v) => (v?._id || v ? String(v?._id || v) : null);

const statutReservation = (s) => (s === "completed" ? "terminee" : s === "cancelled" ? "annulee" : s === "disputed" ? "litige" : "en_cours");
const statutVente = (s) => (s === "SOLD" ? "terminee" : ["LOST", "CUSTOMER_NO_SHOW", "CANCELLED"].includes(s) ? "annulee" : "en_cours");
const statutImport = (s) => (["completed", "funds_released"].includes(s) ? "terminee" : s === "cancelled" ? "annulee" : s === "disputed" ? "litige" : "en_cours");
const statutLogistique = (s) => (s === "cloturee" ? "terminee" : s === "annulee" ? "annulee" : s === "litige" ? "litige" : "en_cours");

// Fin d'une réservation : l'entrée « status_completed » du journal si elle
// existe, sinon la saisie de la transaction finale, sinon la dernière mise à jour.
function finReservation(b) {
  const trace = (b.auditTrail || []).filter((a) => a.action === "status_completed").map((a) => new Date(a.timestamp)).sort((x, y) => y - x)[0];
  return trace || (b.transaction?.recordedAt ? new Date(b.transaction.recordedAt) : new Date(b.updatedAt || b.createdAt));
}

async function proprietaires(bookings) {
  const ids = { vehicle: new Set(), driver: new Set(), activity: new Set(), part: new Set() };
  for (const b of bookings) for (const k of Object.keys(ids)) if (b[k]) ids[k].add(id(b[k]));
  const lire = async (Modele, set) => (set.size ? Modele.find({ _id: { $in: [...set] } }).select("owner").lean() : []);
  const [v, d, a, p] = await Promise.all([lire(Vehicle, ids.vehicle), lire(Driver, ids.driver), lire(Activity, ids.activity), lire(SparePart, ids.part)]);
  const carte = new Map();
  for (const x of [...v, ...d, ...a, ...p]) carte.set(String(x._id), x.owner ? String(x.owner) : null);
  return carte;
}

async function idsAnnoncesDe(partenaire) {
  const [v, d, a, p] = await Promise.all([Vehicle, Driver, Activity, SparePart].map((M) => M.find({ owner: partenaire }).limit(0).distinct("_id")));
  return { vehicle: v, driver: d, activity: a, part: p };
}

/**
 * Transactions de tous les services, normalisées.
 * @param {object} o
 * @param {string|ObjectId} [o.partenaire] — limite aux transactions de ce partenaire
 * @param {Date} [o.depuis] @param {Date} [o.jusqua]
 * @param {boolean} [o.avecLogistique] — demandes logistiques (admin seulement : leurs prestataires ne sont pas des partenaires)
 */
export async function listerTransactions({ partenaire = null, depuis = null, jusqua = null, avecLogistique = !partenaire } = {}) {
  const test = new Set((await idsComptesDeTest()).map(String));
  // Une transaction terminée dans la période a été mise à jour depuis le début
  // de la période : ce filtre large ne perd rien, le tri fin se fait plus bas.
  const fenetre = depuis ? { $or: [{ createdAt: { $gte: depuis } }, { updatedAt: { $gte: depuis } }] } : {};

  let filtreResa = { ...fenetre };
  if (partenaire) {
    const a = await idsAnnoncesDe(partenaire);
    filtreResa = { ...fenetre, $and: [{ $or: [{ vehicle: { $in: a.vehicle } }, { driver: { $in: a.driver } }, { activity: { $in: a.activity } }, { part: { $in: a.part } }] }] };
  }
  const filtrePartenaire = partenaire ? { partner: partenaire } : {};

  const [reservations, ventes, imports, logistique] = await Promise.all([
    Booking.find(filtreResa)
      .select("type status reference montantTotal devise commissionAmount transaction.finalAmount transaction.recordedAt createdAt updatedAt vehicle driver activity part client auditTrail.action auditTrail.timestamp")
      .populate("vehicle", "title marque modele").populate("driver", "firstName lastName").populate("activity", "title").populate("part", "title")
      .lean(),
    SalesLead.find({ ...fenetre, ...filtrePartenaire })
      .select("status reference partner client.userId listingSnapshot.title sale commission createdAt updatedAt").lean(),
    IETransaction.find({ ...fenetre, ...filtrePartenaire })
      .select("status partner client listing finalOffer payment.commission createdAt updatedAt").populate("listing", "title make model").lean(),
    avecLogistique
      ? DemandeLogistique.find({ ...fenetre, statut: { $ne: "brouillon" } }).select("reference statut client devisAccepte typeBesoin createdAt updatedAt jalons").lean()
      : [],
  ]);

  const proprio = partenaire ? null : await proprietaires(reservations);
  const lignes = [];

  for (const b of reservations) {
    const statut = statutReservation(b.status);
    const p = partenaire ? String(partenaire) : (proprio.get(id(b.vehicle)) || proprio.get(id(b.driver)) || proprio.get(id(b.activity)) || proprio.get(id(b.part)) || null);
    const libelle = b.vehicle ? [b.vehicle.title, b.vehicle.marque, b.vehicle.modele].filter(Boolean).join(" ")
      : b.driver ? `${b.driver.firstName || ""} ${b.driver.lastName || ""}`.trim()
        : b.activity?.title || b.part?.title || null;
    lignes.push({
      source: "reservation", service: SERVICE_RESERVATION[b.type] || b.type, id: String(b._id), reference: b.reference || null,
      statut, devise: devise(b.devise),
      montant: statut === "terminee" ? nombre(b.transaction?.finalAmount) ?? nombre(b.montantTotal) : nombre(b.montantTotal),
      commission: statut === "terminee" ? nombre(b.commissionAmount) : null,
      client: id(b.client), partenaire: p, libelle, cle: id(b.vehicle) || id(b.driver) || id(b.activity) || id(b.part),
      creeLe: new Date(b.createdAt), termineLe: statut === "terminee" ? finReservation(b) : null,
    });
  }
  for (const l of ventes) {
    const statut = statutVente(l.status);
    lignes.push({
      source: "vente", service: "vente", id: String(l._id), reference: l.reference || null, statut,
      devise: devise(l.sale?.currency), montant: statut === "terminee" ? nombre(l.sale?.finalPrice) : null,
      commission: statut === "terminee" ? nombre(l.commission?.amount) : null,
      client: id(l.client?.userId), partenaire: id(l.partner), libelle: l.listingSnapshot?.title || null, cle: l.listingSnapshot?.title || null,
      creeLe: new Date(l.createdAt), termineLe: statut === "terminee" ? new Date(l.sale?.soldAt || l.updatedAt) : null,
    });
  }
  for (const t of imports) {
    const statut = statutImport(t.status);
    lignes.push({
      source: "import_export", service: "import_export", id: String(t._id), reference: null, statut,
      devise: devise(t.finalOffer?.currency), montant: nombre(t.finalOffer?.totalAmount),
      commission: statut === "terminee" ? nombre(t.payment?.commission?.amount) : null,
      client: id(t.client), partenaire: id(t.partner),
      libelle: t.listing ? (t.listing.title || [t.listing.make, t.listing.model].filter(Boolean).join(" ")) : null, cle: id(t.listing),
      creeLe: new Date(t.createdAt), termineLe: statut === "terminee" ? new Date(t.updatedAt) : null,
    });
  }
  for (const d of logistique) {
    const statut = statutLogistique(d.statut);
    const copie = d.devisAccepte?.copie || null;
    lignes.push({
      source: "logistique", service: "logistique", id: String(d._id), reference: d.reference || null, statut,
      devise: copie?.devise ? devise(copie.devise) : null, montant: copie ? nombre(copie.montant) : null,
      commission: null, client: id(d.client), partenaire: null, libelle: d.typeBesoin || null, cle: d.typeBesoin || null,
      creeLe: new Date(d.createdAt), termineLe: statut === "terminee" ? new Date(d.jalons?.clotureeLe || d.updatedAt) : null,
    });
  }

  const dateRef = (l) => (l.statut === "terminee" ? l.termineLe : l.creeLe);
  // Pour un partenaire, seuls les CLIENTS de test sont écartés : un compte de
  // démonstration continue de voir ses propres chiffres.
  return lignes.filter((l) => !test.has(l.client) && (partenaire || !test.has(l.partenaire))
    && (!depuis || dateRef(l) >= depuis) && (!jusqua || dateRef(l) <= jusqua));
}

const ajouter = (acc, d, m) => { if (d && m != null) acc[d] = (acc[d] || 0) + m; };
const arrondir = (acc) => Object.fromEntries(Object.entries(acc).sort((a, b) => b[1] - a[1]).map(([d, m]) => [d, arrondirLocal(m, d)]));

/**
 * Synthèse comptable d'une liste de transactions : volumes par devise (jamais
 * additionnées entre elles), par service, par statut, par mois, classement.
 */
export function syntheseTransactions(lignes, { mois = 6, maintenant = new Date() } = {}) {
  const terminees = lignes.filter((l) => l.statut === "terminee");
  // Logistique : montant DÉCLARÉ entre le client et son prestataire, montré à
  // part, jamais ajouté au volume d'affaires (même règle que la Direction).
  const comptables = terminees.filter((l) => l.service !== "logistique");
  const logistiqueDeclaree = {};
  for (const l of terminees.filter((x) => x.service === "logistique")) ajouter(logistiqueDeclaree, l.devise, l.montant);
  const parStatut = Object.fromEntries(STATUTS_REGISTRE.map((s) => [s, lignes.filter((l) => l.statut === s).length]));

  const volume = {}, enCours = {}, commissions = {}, comptes = {};
  for (const l of comptables) { ajouter(volume, l.devise, l.montant); ajouter(commissions, l.devise, l.commission); if (l.devise && l.montant != null) comptes[l.devise] = (comptes[l.devise] || 0) + 1; }
  for (const l of lignes.filter((x) => x.statut === "en_cours" && x.service !== "logistique")) ajouter(enCours, l.devise, l.montant);
  const panierMoyen = Object.fromEntries(Object.entries(volume).map(([d, m]) => [d, arrondirLocal(m / comptes[d], d)]));

  const parService = {};
  for (const l of lignes) {
    const s = (parService[l.service] ||= { total: 0, terminees: 0, enCours: 0, annulees: 0, litiges: 0, volume: {} });
    s.total += 1;
    if (l.statut === "terminee") { s.terminees += 1; ajouter(s.volume, l.devise, l.montant); }
    if (l.statut === "en_cours") s.enCours += 1;
    if (l.statut === "annulee") s.annulees += 1;
    if (l.statut === "litige") s.litiges += 1;
  }
  for (const s of Object.values(parService)) s.volume = arrondir(s.volume);

  const cles = [];
  for (let i = mois - 1; i >= 0; i--) { const d = new Date(maintenant.getFullYear(), maintenant.getMonth() - i, 1); cles.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`); }
  const parMois = Object.fromEntries(cles.map((k) => [k, { mois: k, terminees: 0, volume: {} }]));
  for (const l of comptables) {
    const k = `${l.termineLe.getFullYear()}-${String(l.termineLe.getMonth() + 1).padStart(2, "0")}`;
    if (!parMois[k]) continue;
    parMois[k].terminees += 1; ajouter(parMois[k].volume, l.devise, l.montant);
  }

  const parCle = new Map();
  for (const l of comptables) {
    if (!l.cle) continue;
    const e = parCle.get(l.service + l.cle) || { service: l.service, libelle: l.libelle || l.cle, terminees: 0, volume: {} };
    e.terminees += 1; ajouter(e.volume, l.devise, l.montant);
    parCle.set(l.service + l.cle, e);
  }
  const classement = [...parCle.values()].sort((a, b) => b.terminees - a.terminees).slice(0, 5).map((e) => ({ ...e, volume: arrondir(e.volume) }));

  return {
    transactions: lignes.length,
    parStatut,
    tauxConversion: lignes.length ? Math.round((terminees.length / lignes.length) * 100) : 0,
    tauxAnnulation: lignes.length ? Math.round((parStatut.annulee / lignes.length) * 100) : 0,
    volumeTermine: arrondir(volume),
    montantEnCours: arrondir(enCours),
    panierMoyen,
    commissionsTransactions: arrondir(commissions),
    logistiqueDeclaree: arrondir(logistiqueDeclaree),
    parService,
    parMois: cles.map((k) => ({ ...parMois[k], volume: arrondir(parMois[k].volume) })),
    classement,
  };
}

/**
 * Commissions VIT AUTO du registre des commissions (source de la facturation),
 * par devise et par état, hors annulées et hors comptes de test.
 */
export async function commissionsRegistre({ partenaire = null, depuis = null, jusqua = null } = {}) {
  const test = await idsComptesDeTest();
  const filtre = { status: { $ne: "cancelled" } };
  if (partenaire) filtre.partnerId = partenaire;
  else if (test.length) filtre.partnerId = { $nin: test };
  if (depuis || jusqua) filtre.createdAt = { ...(depuis ? { $gte: depuis } : {}), ...(jusqua ? { $lte: jusqua } : {}) };
  const ecritures = await CommissionLedger.find(filtre).select("currency commissionAmount status").lean();
  const total = {}, parEtat = {};
  for (const e of ecritures) {
    const d = devise(e.currency);
    ajouter(total, d, Number(e.commissionAmount) || 0);
    ajouter((parEtat[e.status] ||= {}), d, Number(e.commissionAmount) || 0);
  }
  return { ecritures: ecritures.length, total: arrondir(total), parEtat: Object.fromEntries(Object.entries(parEtat).map(([s, acc]) => [s, arrondir(acc)])) };
}
