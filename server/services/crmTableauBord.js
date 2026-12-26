import PartnerCrm, { STATUT_PIPELINE, STATUT_ABANDON } from "../models/PartnerCrm.js";
import CommunicationLog from "../models/CommunicationLog.js";

// Tableau de bord commercial du CRM (lot 1, 20/12/2026) : entonnoir de
// prospection, résultats par métier, par ville et par campagne e-mail.
//
// Une fiche « a atteint » une étape si son statut actuel OU son historique
// l'y a déjà portée : une agence abandonnée après avoir été intéressée compte
// toujours comme une réponse. Les chiffres sont calculés, jamais saisis.

const RANG = Object.fromEntries(STATUT_PIPELINE.map((s, i) => [s, i]));
const R_CONTACTE = RANG.CONTACTE;
const R_INTERESSE = RANG.INTERESSE;
const R_INSCRIT = RANG.INSCRIT;
const R_ACTIF = RANG.ACTIF;
const JOUR = 86400000;

// Étapes affichées dans l'entonnoir (les étapes fines restent dans le pipeline).
export const ETAPES_ENTONNOIR = [
  { cle: "prospects", libelle: "Prospects", rang: 0 },
  { cle: "contactes", libelle: "Contactés", rang: R_CONTACTE },
  { cle: "interesses", libelle: "Ont répondu (intéressés)", rang: R_INTERESSE },
  { cle: "inscrits", libelle: "Inscrits", rang: R_INSCRIT },
  { cle: "actifs", libelle: "Actifs", rang: R_ACTIF },
];

export function rangAtteint(fiche) {
  let max = fiche.statut in RANG ? RANG[fiche.statut] : 0;
  for (const h of fiche.statusHistory || []) if (h.statut in RANG && RANG[h.statut] > max) max = RANG[h.statut];
  // Un e-mail de campagne parti vaut prise de contact, même si le statut a été corrigé à la main.
  if (fiche.campagne?.envoi1At && max < R_CONTACTE) max = R_CONTACTE;
  return max;
}

const pct = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : 0);

function ligneVide(cle) {
  return { cle, total: 0, avecEmail: 0, contactes: 0, interesses: 0, inscrits: 0, abandonnes: 0 };
}

function compter(ligne, f, rang) {
  ligne.total += 1;
  if (f.contactEmail) ligne.avecEmail += 1;
  if (rang >= R_CONTACTE) ligne.contactes += 1;
  if (rang >= R_INTERESSE) ligne.interesses += 1;
  if (rang >= R_INSCRIT) ligne.inscrits += 1;
  if (f.statut === STATUT_ABANDON) ligne.abandonnes += 1;
}

const finir = (l) => ({ ...l, tauxReponse: pct(l.interesses, l.contactes), tauxConversion: pct(l.inscrits, l.contactes) });

export async function tableauBord({ metier = "", ville = "", maintenant = new Date() } = {}) {
  const filtre = {};
  if (metier) filtre.secteur = metier;
  if (ville) filtre.ville = new RegExp(`^${ville.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i");

  const fiches = await PartnerCrm.find(filtre)
    .select("secteur ville statut statusHistory.statut contactEmail campagne nextFollowUpDate echanges.date")
    // .limit(0) (26/12/2026) : l'entonnoir compte TOUTES les fiches ; le
    // plafond global de 2 000 faussait les totaux une fois le CRM plus grand.
    .limit(0)
    .lean();

  const entonnoir = Object.fromEntries(ETAPES_ENTONNOIR.map((e) => [e.cle, 0]));
  const parMetier = new Map();
  const parVille = new Map();
  const finJour = new Date(maintenant); finJour.setUTCHours(23, 59, 59, 999);
  const il7j = new Date(maintenant.getTime() - 7 * JOUR);
  const il30j = new Date(maintenant.getTime() - 30 * JOUR);
  const activite = { aRelancerAujourdhui: 0, echanges7j: 0, echanges30j: 0, sansEmailNiContact: 0 };
  let abandonnes = 0;

  for (const f of fiches) {
    const rang = rangAtteint(f);
    for (const e of ETAPES_ENTONNOIR) if (rang >= e.rang) entonnoir[e.cle] += 1;
    if (f.statut === STATUT_ABANDON) abandonnes += 1;

    const m = f.secteur || "Non renseigné";
    if (!parMetier.has(m)) parMetier.set(m, ligneVide(m));
    compter(parMetier.get(m), f, rang);
    const v = (f.ville || "Non renseignée").trim();
    const cleVille = v.toLowerCase();
    if (!parVille.has(cleVille)) parVille.set(cleVille, ligneVide(v));
    compter(parVille.get(cleVille), f, rang);

    if (f.statut !== STATUT_ABANDON && f.nextFollowUpDate && new Date(f.nextFollowUpDate) <= finJour) activite.aRelancerAujourdhui += 1;
    for (const ech of f.echanges || []) {
      const d = new Date(ech.date);
      if (d >= il30j) activite.echanges30j += 1;
      if (d >= il7j) activite.echanges7j += 1;
    }
    if (!f.contactEmail && rang < R_CONTACTE) activite.sansEmailNiContact += 1;
  }

  const etapes = ETAPES_ENTONNOIR.map((e, i) => ({
    ...e,
    nombre: entonnoir[e.cle],
    // Passage depuis l'étape précédente.
    taux: i === 0 ? 100 : pct(entonnoir[e.cle], entonnoir[ETAPES_ENTONNOIR[i - 1].cle]),
  }));

  const trier = (a, b) => b.total - a.total || a.cle.localeCompare(b.cle, "fr");
  return {
    filtre: { metier, ville },
    entonnoir: etapes,
    abandonnes,
    tauxReponse: pct(entonnoir.interesses, entonnoir.contactes),
    tauxConversion: pct(entonnoir.inscrits, entonnoir.contactes),
    parMetier: [...parMetier.values()].map(finir).sort(trier),
    parVille: [...parVille.values()].map(finir).sort(trier).slice(0, 15),
    villesTotal: parVille.size,
    activite,
    campagne: await bilanCampagne({ fiches, metier, ville }),
  };
}

// Bilan de la campagne e-mail de recrutement : envois rattachés aux fiches du
// filtre (par l'identifiant CRM porté par chaque envoi).
async function bilanCampagne({ fiches, metier, ville }) {
  const match = { channel: "email", template: /^crm_(recrutement|prospection)_[12]$/ };
  if (metier || ville) match["context.crmId"] = { $in: fiches.map((f) => String(f._id)) };
  const [g] = await CommunicationLog.aggregate([
    { $match: match },
    { $group: {
      _id: null,
      envoyes: { $sum: 1 },
      presentations: { $sum: { $cond: [{ $in: ["$template", ["crm_recrutement_1", "crm_prospection_1"]] }, 1, 0] } },
      relances: { $sum: { $cond: [{ $in: ["$template", ["crm_recrutement_2", "crm_prospection_2"]] }, 1, 0] } },
      remis: { $sum: { $cond: [{ $or: [{ $eq: ["$status", "delivered"] }, { $ne: [{ $ifNull: ["$openedAt", null] }, null] }] }, 1, 0] } },
      ouverts: { $sum: { $cond: [{ $ne: [{ $ifNull: ["$openedAt", null] }, null] }, 1, 0] } },
      rejetes: { $sum: { $cond: [{ $in: ["$status", ["bounced", "complained", "failed"]] }, 1, 0] } },
    } },
  ]);
  const b = g ? { ...g } : { envoyes: 0, presentations: 0, relances: 0, remis: 0, ouverts: 0, rejetes: 0 };
  delete b._id;
  b.desinscrits = fiches.filter((f) => f.campagne?.desinscritAt).length;
  b.tauxOuverture = pct(b.ouverts, b.remis);
  return b;
}
