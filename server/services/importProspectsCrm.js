// ══════════════════════════════════════════════════════════════════════════════
// IMPORT DE PROSPECTS DANS LE CRM PARTENAIRES (2026-12-19)
//
// Campagne de recrutement : l'exploitant importe depuis l'admin un fichier
// d'agences (extrait des fiches publiques Google Maps) au lieu de les saisir une
// à une. Aucune donnée de production n'est écrite hors de l'application.
//
// Deux temps : `simulation: true` rend le rapport sans rien écrire (créées,
// doublons, déjà partenaires, lignes invalides) ; l'import réel refait les
// mêmes contrôles. Jamais de fusion ni d'écrasement : une agence déjà présente
// (même référence externe, e-mail, téléphone sur 8 chiffres ou nom) est
// laissée telle quelle et signalée.
// ══════════════════════════════════════════════════════════════════════════════
import PartnerCrm, { dernierNumeroCrm } from "../models/PartnerCrm.js";
import User from "../models/User.js";

export const MAX_LIGNES_IMPORT = 2000;

const texte = (v, max = 300) => {
  const s = String(v ?? "").trim();
  return s ? s.slice(0, max) : null;
};
const huitChiffres = (tel) => String(tel || "").replace(/\D/g, "").slice(-8);
const nomCle = (n) => String(n || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const nombre = (v) => {
  const n = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
const urlOuNull = (v) => {
  const s = texte(v, 500);
  return s && /^https?:\/\//i.test(s) ? s : null;
};
const emailOuNull = (v) => {
  const s = texte(v, 200)?.toLowerCase();
  return s && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : null;
};
// Téléphone au format international ; numéro local marocain « 06… » → +212.
export function telephoneInternational(v, indicatif = "212") {
  const d = String(v ?? "").replace(/\D/g, "");
  if (d.length < 8) return null;
  if (String(v).trim().startsWith("+")) return `+${d}`;
  if (d.startsWith("00")) return `+${d.slice(2)}`;
  if (d.startsWith(indicatif)) return `+${d}`;
  if (d.startsWith("0")) return `+${indicatif}${d.slice(1)}`;
  return `+${d}`;
}

const SECTEURS = {
  loueur: "Location de voitures", vendeur: "Vente de véhicules", chauffeur: "Chauffeur privé",
  loisirs: "Loisirs", pieces: "Pièces détachées", exportateur: "Import-export",
};

// Une ligne de fichier (colonnes du fichier de prospection) → fiche CRM.
export function ligneVersFiche(l, { pays = "MA", source = null } = {}) {
  const entreprise = texte(l.entreprise ?? l.nom ?? l.title, 200);
  if (!entreprise) return { erreur: "Nom de l'entreprise manquant." };
  const contactEmail = emailOuNull(l.email ?? l.contactEmail);
  const contactTel = telephoneInternational(l.telephone ?? l.contactTel ?? l.phone);
  const mobile = /^\+212[67]/.test(contactTel || "") || String(l.whatsapp_probable).toLowerCase() === "oui";
  const reseau = String(l.reseau_international).toLowerCase() === "oui";
  const avis = nombre(l.avis);
  const metier = texte(l.metier, 40)?.toLowerCase();
  const autres = texte(l.autres_emails, 500);
  return {
    fiche: {
      entreprise,
      pays: texte(l.pays, 2)?.toUpperCase() || pays,
      ville: texte(l.ville, 100),
      adresse: texte(l.adresse, 300),
      secteur: SECTEURS[metier] || texte(l.secteur ?? l.metier, 100),
      contactNom: texte(l.contactNom ?? l.contact, 120),
      contactTel,
      contactEmail,
      website: urlOuNull(l.site ?? l.website),
      refExterne: texte(l.place_id, 200) ? `google:${texte(l.place_id, 200)}` : texte(l.refExterne, 200),
      liens: { facebook: urlOuNull(l.facebook), instagram: urlOuNull(l.instagram), ficheGoogle: urlOuNull(l.fiche_google) },
      noteGoogle: nombre(l.note),
      avisGoogle: avis,
      canalConseille: contactEmail ? "email" : mobile ? "whatsapp" : contactTel ? "phone" : "",
      // Agences locales joignables et actives d'abord ; réseaux internationaux
      // (décision rarement locale) en dernier.
      priority: reseau ? "low" : (contactEmail || mobile) && (avis || 0) >= 20 ? "high" : "medium",
      internalNotes: [reseau && "Réseau international.", autres && `Autres e-mails : ${autres}`].filter(Boolean).join(" "),
      source: texte(l.source, 120) || source,
    },
  };
}

/**
 * @param {object[]} lignes  lignes du fichier, déjà découpées en objets
 * @param {{ pays?, source?, simulation?, adminId? }} options
 */
export async function importerProspects(lignes, { pays = "MA", source = null, simulation = true, adminId = null } = {}) {
  if (!Array.isArray(lignes) || !lignes.length) throw Object.assign(new Error("Fichier vide."), { status: 400 });
  if (lignes.length > MAX_LIGNES_IMPORT) throw Object.assign(new Error(`Au plus ${MAX_LIGNES_IMPORT} lignes par import.`), { status: 400 });

  const [crm, comptes] = await Promise.all([
    // .limit(0) (26/12/2026) : la détection des doublons doit voir TOUT le
    // CRM. Coupée à 2 000 fiches par le plafond global, elle laissait
    // réimporter les prospects au-delà (le CRM en compte plus).
    PartnerCrm.find({}).select("entreprise contactEmail contactTel refExterne").limit(0).lean(),
    User.find({ role: "partenaire" }).select("email phone").limit(0).lean(),
  ]);
  const vus = { ref: new Set(), email: new Set(), tel: new Set(), nom: new Set() };
  const partenaires = { email: new Set(), tel: new Set() };
  for (const c of crm) {
    if (c.refExterne) vus.ref.add(c.refExterne);
    if (c.contactEmail) vus.email.add(c.contactEmail);
    if (huitChiffres(c.contactTel).length === 8) vus.tel.add(huitChiffres(c.contactTel));
    vus.nom.add(nomCle(c.entreprise));
  }
  for (const u of comptes) {
    if (u.email) partenaires.email.add(String(u.email).toLowerCase());
    if (huitChiffres(u.phone).length === 8) partenaires.tel.add(huitChiffres(u.phone));
  }

  const rapport = { simulation: !!simulation, total: lignes.length, aCreer: 0, crees: 0, doublons: [], dejaPartenaires: [], invalides: [], parCanal: { email: 0, whatsapp: 0, phone: 0, aucun: 0 } };
  const aCreer = [];
  lignes.forEach((ligne, i) => {
    const n = i + 2; // numéro de ligne dans le fichier (en-tête = 1)
    const { fiche, erreur } = ligneVersFiche(ligne, { pays, source });
    if (erreur) { rapport.invalides.push({ ligne: n, raison: erreur }); return; }
    const tel = huitChiffres(fiche.contactTel);
    if ((fiche.contactEmail && partenaires.email.has(fiche.contactEmail)) || (tel.length === 8 && partenaires.tel.has(tel))) {
      rapport.dejaPartenaires.push({ ligne: n, entreprise: fiche.entreprise }); return;
    }
    const raison = (fiche.refExterne && vus.ref.has(fiche.refExterne) && "même fiche Google")
      || (fiche.contactEmail && vus.email.has(fiche.contactEmail) && "même e-mail")
      || (tel.length === 8 && vus.tel.has(tel) && "même téléphone")
      || (vus.nom.has(nomCle(fiche.entreprise)) && "même nom");
    if (raison) { rapport.doublons.push({ ligne: n, entreprise: fiche.entreprise, raison }); return; }
    if (fiche.refExterne) vus.ref.add(fiche.refExterne);
    if (fiche.contactEmail) vus.email.add(fiche.contactEmail);
    if (tel.length === 8) vus.tel.add(tel);
    vus.nom.add(nomCle(fiche.entreprise));
    rapport.parCanal[fiche.canalConseille || "aucun"] += 1;
    aCreer.push(fiche);
  });
  rapport.aCreer = aCreer.length;
  if (simulation || !aCreer.length) return rapport;

  // Références VA-CRM-AAAA-NNN attribuées d'un bloc (insertMany ne passe pas
  // par le pre("save") du modèle).
  const annee = new Date().getFullYear();
  const prefixe = `VA-CRM-${annee}-`;
  let seq = await dernierNumeroCrm(prefixe);
  const maintenant = new Date();
  const docs = aCreer.map((f) => ({
    ...f,
    referenceNumber: `${prefixe}${String(++seq).padStart(3, "0")}`,
    statut: "LEAD",
    statusHistory: [{ statut: "LEAD", changedAt: maintenant, changedBy: adminId }],
    createdBy: adminId,
    createdAt: maintenant,
    updatedAt: maintenant,
  }));
  const res = await PartnerCrm.insertMany(docs, { ordered: false });
  rapport.crees = res.length;
  return rapport;
}
