// ════════════════════════════════════════════════════════════════════════════
// DOSSIER PARTENAIRE UNIQUE (admin) — programme « système complet », 13/12/2026
// ════════════════════════════════════════════════════════════════════════════
// Ce qu'un administrateur doit savoir d'un partenaire, en UNE lecture : qui il
// est, ce qui lui manque pour être validé, TOUTES ses pièces — quel que soit
// l'endroit où elles ont été déposées au fil des versions du site —, ses
// annonces et son activité.
//
// Avant : une douzaine d'onglets, et des pièces éparpillées dans six
// collections. Cas réel (12/12) : un chauffeur avait déposé son passeport dans
// le dossier de l'Offre, son permis et son CV dans sa fiche chauffeur ; la
// fiche de l'Offre affichait « aucun document ».
//
// LECTURE SEULE : rien n'est écrit (l'évaluation de validation existante,
// evaluerPartenaire, enregistre son résultat — on lit ici la même règle sans
// l'appliquer). Les décisions restent dans les onglets qui les prennent déjà ;
// chaque point renvoie vers l'onglet concerné (`onglet`).
//
// Pièces d'identité : seules les URL des sources que le poste de l'admin
// couvre sont renvoyées ; pour les autres, la pièce est signalée présente,
// sans adresse. Le poste « Lecture seule » ne voit aucune pièce (comme
// ailleurs : KYC et partenaires lui sont fermés). Les URL privées sont
// signées à la sortie de la réponse (utils/signerDocuments.js).
import mongoose from "mongoose";
import User from "../models/User.js";
import Vehicle from "../models/Vehicle.js";
import Driver from "../models/Driver.js";
import Activity from "../models/Activity.js";
import SparePart from "../models/SparePart.js";
import ImportExportListing from "../models/ImportExportListing.js";
import { LIBELLE_PLAN } from "../constants/planFeatures.js";
import IETransaction from "../models/IETransaction.js";
import Booking from "../models/Booking.js";
import Invoice from "../models/Invoice.js";
import Litige from "../models/Litige.js";
import PartnerVerification from "../models/PartnerVerification.js";
import PartnerCertification from "../models/PartnerCertification.js";
import PartnerOnboarding from "../models/PartnerOnboarding.js";
import PartnerBusiness from "../models/PartnerBusiness.js";
import ImporterPartnerProfile from "../models/ImporterPartnerProfile.js";
import { isGeneralAdmin } from "../constants/adminScopes.js";
import { secteursDuPartenaire, SECTEUR_LABELS } from "../constants/partnerTaxonomy.js";
import { documentsExiges, documentsFacultatifs, piecesFournies, DOCUMENTS_PARTENAIRE } from "./validationPartenaire.js";
import { pieceDocument } from "../constants/documentsPartenaire.js";
import { planEffectif } from "./planAccess.js";
import { arrondirLocal } from "../utils/montantLocal.js";
import { decryptField } from "../utils/fieldEncryption.js";

// Au-delà, une ancienne pièce encore en base64 n'est pas renvoyée (réponse
// trop lourde) : l'admin l'ouvre depuis l'onglet de sa source.
const TAILLE_MAX_DATA_URI = 3 * 1024 * 1024;

const LIBELLE_FORMULE = LIBELLE_PLAN; // table unique (constants/planFeatures.js)
const LIBELLE_ENTITE = { particulier: "Particulier", professionnel: "Professionnel", entreprise: "Entreprise", concessionnaire: "Concessionnaire" };

// Sources des pièces : libellé lisible, onglet qui la traite, postes admin
// autorisés à voir la pièce elle-même.
const SOURCES = {
  kyc:          { libelle: "Vérification d'identité",       onglet: "kyc",               postes: ["kyc", "users", "partners"] },
  chauffeur:    { libelle: "Fiche chauffeur",               onglet: "chauffeurs",        postes: ["catalogue", "partners", "kyc"] },
  offre:        { libelle: "Dossier de l'Offre Partenaire Fondateur", onglet: "founding_partners", postes: ["partners", "kyc"] },
  verification: { libelle: "Vérification partenaire",       onglet: "partner_verif",     postes: ["partners", "kyc"] },
  certification:{ libelle: "Certification",                 onglet: "certification",     postes: ["partners", "kyc"] },
  importateur:  { libelle: "Profil exportateur",            onglet: "exportateurs",      postes: ["import_export", "partners"] },
};

export const peutVoirSource = (admin, source) =>
  isGeneralAdmin(admin) || (SOURCES[source]?.postes || []).some((p) => (admin?.adminScope || []).includes(p));

const texte = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);

// Les pièces d'identité sont CHIFFRÉES en base (« enc:v1:… »). L'onglet KYC les
// déchiffrait, le dossier partenaire non : il renvoyait la valeur chiffrée,
// que le navigateur ne pouvait afficher (vignettes « ? », 23/12/2026).
// decryptField laisse une valeur en clair intacte ; illisible → pièce omise
// plutôt qu'une vignette cassée.
function piece(source, libelle, valeur, extra = {}) {
  const v = texte(decryptField(texte(valeur)));
  if (!v) return null;
  return { source, libelle, valeur: v, ...extra };
}

// Toutes les pièces du partenaire, une ligne par fichier présent.
function rassemblerPieces({ user, chauffeurs, verif, certif, onboardings, importateur }) {
  const p = [];
  const id = user.identity || {};
  const typeId = { cni: "carte d'identité", passport: "passeport", permis: "permis", carte_sejour: "carte de séjour" }[id.type];
  p.push(
    piece("kyc", `Pièce d'identité — recto${typeId ? ` (${typeId})` : ""}`, id.frontImage),
    piece("kyc", "Pièce d'identité — verso", id.backImage),
    piece("kyc", "Selfie de vérification", id.selfie),
    piece("kyc", "Permis de conduire (lecture automatique)", user.driverLicenseOcr?.frontImage),
  );
  for (const d of chauffeurs) {
    const qui = [d.firstName, d.lastName].filter(Boolean).join(" ");
    const s = qui ? ` — ${qui}` : "";
    p.push(
      piece("chauffeur", `Pièce d'identité — recto${s}`, d.identityDocument?.frontImage),
      piece("chauffeur", `Pièce d'identité — verso${s}`, d.identityDocument?.backImage),
      piece("chauffeur", `Permis de conduire — recto${s}`, d.licenseDocument?.frontImage),
      piece("chauffeur", `Permis de conduire — verso${s}`, d.licenseDocument?.backImage),
      piece("chauffeur", `CV${s}`, d.cv),
      piece("chauffeur", `Carte grise${s}`, d.vehiculeDocuments?.carteGrise),
      piece("chauffeur", `Assurance du véhicule${s}`, d.vehiculeDocuments?.assurance),
      piece("chauffeur", `Visite technique${s}`, d.vehiculeDocuments?.visiteTechnique),
      piece("chauffeur", `Autorisation de transport${s}`, d.autorisationTransport),
    );
  }
  const LEGAL = { businessRegistration: "Registre de commerce", businessLicense: "Licence d'activité", exportLicense: "Licence d'export", taxCertificate: "Attestation fiscale", proofOfAddress: "Justificatif d'adresse" };
  for (const o of onboardings) {
    const ref = o.referenceNumber ? ` (${o.referenceNumber})` : "";
    const typeInd = { cni: "carte d'identité", passeport: "passeport", autre: "pièce d'identité" }[o.individualDoc?.type] || "pièce d'identité";
    p.push(piece("offre", `Pièce du particulier — ${typeInd}${ref}`, o.individualDoc?.file));
    for (const [cle, lib] of Object.entries(LEGAL)) p.push(piece("offre", `${lib}${ref}`, o.legalDocs?.[cle]));
  }
  const VERIF = { rccmDoc: "Registre de commerce", repIdDoc: "Pièce d'identité du représentant", businessLicenseDoc: "Licence d'activité", taxIdDoc: "Identifiant fiscal", bankStatementDoc: "Relevé bancaire", otherDoc: "Autre document" };
  for (const [cle, lib] of Object.entries(VERIF)) p.push(piece("verification", lib, verif?.documents?.[cle]));
  const CERTIF = [
    ["level1", "registrationDoc", "Registre de commerce"], ["level1", "taxDoc", "Document fiscal"], ["level1", "addressProofDoc", "Justificatif d'adresse"],
    ["level2", "idFrontDoc", "Pièce d'identité — recto"], ["level2", "idBackDoc", "Pièce d'identité — verso"], ["level2", "selfieDoc", "Selfie"], ["level2", "profCardDoc", "Carte professionnelle"],
    ["level4", "bankDoc", "Document bancaire"],
    ["level5", "grayCardDoc", "Carte grise"], ["level5", "photoDoc", "Photo du véhicule"], ["level5", "invoiceDoc", "Facture d'achat"],
    ["level6", "sampleDoc", "Document douanier (exemple)"],
  ];
  for (const [niv, cle, lib] of CERTIF) {
    const doc = certif?.[niv]?.[cle];
    p.push(piece("certification", lib, doc?.data, doc?.uploadedAt ? { deposeLe: doc.uploadedAt } : {}));
  }
  const IMP = { rccmImage: "Registre de commerce", taxIdImage: "Identifiant fiscal", licenseImage: "Agrément importateur", otherDoc: "Autre document" };
  for (const [cle, lib] of Object.entries(IMP)) p.push(piece("importateur", lib, importateur?.documents?.[cle]));
  return p.filter(Boolean);
}

// Une pièce telle que l'admin la reçoit : adresse seulement si son poste
// couvre la source, et jamais une ancienne pièce base64 trop lourde.
function pourAdmin(pc, admin) {
  const src = SOURCES[pc.source];
  const base = { source: pc.source, sourceLibelle: src.libelle, onglet: src.onglet, libelle: pc.libelle, ...(pc.deposeLe ? { deposeLe: pc.deposeLe } : {}) };
  if (!peutVoirSource(admin, pc.source)) return { ...base, visible: false, raison: "Pièce réservée aux postes qui traitent cette source." };
  const estData = pc.valeur.startsWith("data:");
  if (estData && pc.valeur.length > TAILLE_MAX_DATA_URI) return { ...base, visible: false, raison: "Ancienne pièce volumineuse : à ouvrir depuis l'onglet de sa source." };
  const estPdf = estData ? pc.valeur.startsWith("data:application/pdf") : /\.pdf(\?|$)/i.test(pc.valeur);
  return { ...base, visible: true, url: pc.valeur, format: estPdf ? "pdf" : "image" };
}

const compterParStatut = (docs) => docs.reduce((acc, d) => ({ ...acc, [d.status || "inconnu"]: (acc[d.status || "inconnu"] || 0) + 1 }), {});

// Le dossier complet. `admin` = l'utilisateur qui consulte (filtrage des pièces).
export async function construireDossierPartenaire(userId, admin, maintenant = new Date()) {
  if (!mongoose.Types.ObjectId.isValid(userId)) return null;
  const user = await User.findById(userId)
    .select("firstName lastName email phone country city ville role isActive createdAt emailVerified phoneVerified entityType sellerType partnerActivity partnerActivities activity kycStatus identity driverLicenseOcr.frontImage isFounder validationPartenaire")
    .lean();
  if (!user) return null;

  const [chauffeurs, verif, certif, onboardings, importateur, entreprises, vehicules, activites, pieces, annoncesIE, plan] = await Promise.all([
    Driver.find({ owner: user._id }).select("firstName lastName status retenuParAdmin publieAutoLe cv identityDocument licenseDocument vehiculeDocuments autorisationTransport createdAt").lean(),
    PartnerVerification.findOne({ userId: user._id }).select("status documents").lean(),
    PartnerCertification.findOne({ userId: user._id }).lean(),
    PartnerOnboarding.find({ userId: user._id }).select("status referenceNumber isFoundingPartner legalEntityType individualDoc legalDocs commissions.lockedAt agreement.signedAt retrait.motif").lean(),
    ImporterPartnerProfile.findOne({ userId: user._id }).select("status badgeLevel documents").lean(),
    PartnerBusiness.find({ owner: user._id }).select("companyName country ville isDefault").sort({ createdAt: 1 }).lean(),
    Vehicle.find({ owner: user._id }).select("_id status").lean(),
    Activity.find({ owner: user._id }).select("_id status").lean(),
    SparePart.find({ owner: user._id }).select("_id status").lean(),
    ImportExportListing.find({ partner: user._id }).select("_id status").lean(),
    planEffectif(user._id, maintenant).catch(() => "free"),
  ]);

  // ── Validation : la règle de validationPartenaire.js, lue sans l'appliquer ─
  const { fournies, verif: verifRegistre, chauffeurs: fichesChauffeur = [] } = user.role === "partenaire" ? await piecesFournies(user) : { fournies: {} };
  const exiges = user.role === "partenaire" ? documentsExiges(user, fichesChauffeur) : [];
  const pieceExigee = exiges.map((code) => ({ code, libelle: pieceDocument(code, user)?.libelle || code, fournie: !!fournies[code] }));
  // Registre FACULTATIF (21/12/2026) : à contrôler par l'équipe pour ouvrir le
  // badge « Entreprise vérifiée » (critère « licence commerciale » du dossier).
  const pieceFacultative = (user.role === "partenaire" ? documentsFacultatifs(user) : [])
    .map((code) => ({ code, libelle: DOCUMENTS_PARTENAIRE[code]?.libelle || code, fournie: !!fournies[code] }));

  const etapes = [];
  const kycLib = { VERIFIE: "Vérifiée", EN_ATTENTE: "En attente", REFUSE: "Refusée", A_REVOIR_MANUELLEMENT: "À revoir par l'équipe" }[user.kycStatus];
  const identiteDeposee = !!texte(user.identity?.frontImage);
  // Exigée de tout partenaire depuis le 13/12/2026 (selon l'entité). Un
  // partenaire déjà validé à qui elle manque reste validé : elle lui est
  // « demandée » (relancée), il n'est pas bloqué.
  const identiteRequise = exiges.includes("identite") || exiges.includes("identite_representant");
  const dejaValide = user.validationPartenaire?.statut === "valide";
  etapes.push({
    code: "identite", libelle: "Vérification d'identité", onglet: "kyc",
    etat: user.kycStatus === "VERIFIE" ? "ok" : identiteDeposee ? "a_traiter" : !identiteRequise ? "non_requis" : dejaValide ? "demande" : "manquant",
    detail: identiteDeposee || user.kycStatus === "VERIFIE"
      ? (kycLib || "Pièce déposée, à examiner")
      : !identiteRequise ? "Non exigée pour ce profil"
      : dejaValide ? "Demandée au partenaire (compte validé, il reste actif)" : "Aucune pièce déposée",
  });
  if (verif) {
    const lib = { en_cours: "En cours", en_attente: "En attente d'examen", verifie: "Vérifiée", suspendu: "Suspendue", rejete: "Rejetée" }[verif.status] || verif.status;
    etapes.push({
      code: "verification", libelle: "Vérification partenaire", onglet: "partner_verif",
      etat: verif.status === "verifie" ? "ok" : ["suspendu", "rejete"].includes(verif.status) ? "bloque" : "a_traiter",
      // Référentiel unique (23/12/2026) : plus de score de confiance affiché.
      detail: lib,
    });
  }
  for (const d of chauffeurs.filter((x) => x.status !== "archived")) {
    const qui = [d.firstName, d.lastName].filter(Boolean).join(" ") || "Profil chauffeur";
    etapes.push({
      code: `chauffeur_${d._id}`, libelle: `Profil chauffeur — ${qui}`, onglet: "chauffeurs",
      etat: d.status === "approved" ? "ok" : d.status === "rejected" ? "bloque" : "a_traiter",
      // Publication directe (2026-12-16) : une fiche en attente l'est parce que
      // le dossier est incomplet, qu'un manque bloquant a été relevé, ou qu'un
      // administrateur l'a retenue.
      detail: d.status === "pending"
        ? (d.retenuParAdmin ? "Remis en attente par un administrateur" : "En attente : publié dès que le dossier est complet (ou manque bloquant à lever)")
        : d.status === "approved" ? (d.publieAutoLe ? "Publié automatiquement" : "Publié")
        : d.status === "rejected" ? "Retiré ou refusé" : d.status,
    });
  }
  for (const o of onboardings) {
    // Adhésion en ligne (23/12/2026) : signée = active, sinon pas encore adhéré.
    // Rien n'attend l'équipe : elle peut seulement retirer une offre active.
    const actif = !!(o.isFoundingPartner && o.commissions?.lockedAt);
    etapes.push({
      code: `offre_${o._id}`, libelle: `Offre Partenaire Fondateur${o.referenceNumber ? ` (${o.referenceNumber})` : ""}`, onglet: "founding_partners",
      etat: actif ? "ok" : o.status === "retire" ? "bloque" : "en_cours",
      detail: actif ? `Active, accord signé en ligne${o.agreement?.signedAt ? ` le ${new Date(o.agreement.signedAt).toLocaleDateString("fr-FR")}` : ""}`
        : o.status === "retire" ? `Retirée par l'équipe${o.retrait?.motif ? ` : ${o.retrait.motif}` : ""}`
        : "Pas encore adhéré (facultatif)",
      onboardingId: o._id,
    });
  }
  if (importateur && importateur.status !== "not_submitted") {
    etapes.push({
      code: "importateur", libelle: "Profil exportateur", onglet: "exportateurs",
      etat: importateur.status === "verified" ? "ok" : ["rejected", "suspended"].includes(importateur.status) ? "bloque" : "a_traiter",
      detail: { pending: "À examiner", verified: "Vérifié", rejected: "Refusé", suspended: "Suspendu" }[importateur.status] || importateur.status,
    });
  }

  // ── Pièces ─────────────────────────────────────────────────────────────────
  const toutes = rassemblerPieces({ user, chauffeurs, verif, certif, onboardings, importateur });
  const piecesAdmin = toutes.map((pc) => pourAdmin(pc, admin));

  // ── Activité ───────────────────────────────────────────────────────────────
  const ids = (l) => l.map((x) => x._id);
  const scopeResa = { $or: [
    { vehicle: { $in: ids(vehicules) } }, { driver: { $in: ids(chauffeurs) } },
    { activity: { $in: ids(activites) } }, { part: { $in: ids(pieces) } },
  ] };
  const [resas, txIE, factures] = await Promise.all([
    Booking.find(scopeResa).select("_id status").lean(),
    IETransaction.find({ partner: user._id }).select("_id status").lean(),
    Invoice.find({ partner: user._id, status: { $in: ["pending", "partially_paid", "overdue"] } }).select("devise totalCommission montantRegle status").lean(),
  ]);
  const litigesOuverts = await Litige.countDocuments({ ouvert: true, "transaction.id": { $in: [...ids(resas), ...ids(txIE)] } });
  const st = compterParStatut(resas);
  const somme = (liste) => liste.reduce((t, s) => t + (st[s] || 0), 0);
  // Factures impayées : un total PAR devise, jamais additionnées entre elles.
  const impayees = {};
  for (const f of factures) {
    const d = f.devise || "USD";
    impayees[d] = impayees[d] || { devise: d, nombre: 0, reste: 0 };
    impayees[d].nombre += 1;
    impayees[d].reste += Math.max((f.totalCommission || 0) - (f.montantRegle || 0), 0);
  }

  const secteurs = secteursDuPartenaire(user);
  const entite = user.entityType || user.sellerType || null;
  const vp = user.validationPartenaire || {};
  const manquantes = pieceExigee.filter((x) => !x.fournie);
  return {
    profil: {
      id: user._id,
      nom: [user.firstName, user.lastName].filter(Boolean).join(" "),
      email: user.email || null,
      telephone: user.phone || null,
      pays: user.country || null,
      ville: user.ville || user.city || null,
      role: user.role,
      actif: user.isActive !== false,
      inscritLe: user.createdAt,
      contactConfirme: !!(user.emailVerified || user.phoneVerified),
      entite, entiteLibelle: LIBELLE_ENTITE[entite] || null,
      metiers: secteurs.map((s) => ({ code: s, libelle: SECTEUR_LABELS[s] || s })),
      formule: { code: plan, libelle: LIBELLE_FORMULE[plan] || plan },
      offrePartenaire: !!user.isFounder,
      entreprises: entreprises.map((b) => ({ id: b._id, nom: b.companyName, pays: b.country, ville: b.ville, parDefaut: !!b.isDefault })),
    },
    validation: {
      // Statut enregistré par la dernière évaluation, et ce qui manque
      // AUJOURD'HUI selon la même règle (peut différer si une pièce vient
      // d'arriver et que l'évaluation n'a pas encore tourné).
      statut: vp.statut || null,
      statutLibelle: { valide: "Validé", a_completer: "À compléter", suspendu: "Suspendu" }[vp.statut] || "Pas encore évalué",
      mode: vp.mode || null,
      valideLe: vp.valideLe || null,
      piecesExigees: pieceExigee,
      piecesFacultatives: pieceFacultative,
      entrepriseVerifiee: vp.entrepriseVerifiee === true,
      // Vérification du registre (lot C2) : statut et motif, détail dans « Vérification partenaire ».
      registre: verifRegistre?.registre?.verification?.statut
        ? { statut: verifRegistre.registre.verification.statut, motif: verifRegistre.registre.verification.motif || null }
        : null,
      manquantes,
    },
    etapes,
    pieces: piecesAdmin,
    annonces: [
      { type: "vehicules", libelle: "Véhicules", onglet: "catalogue", total: vehicules.length, parStatut: compterParStatut(vehicules) },
      { type: "chauffeurs", libelle: "Profils chauffeur", onglet: "chauffeurs", total: chauffeurs.length, parStatut: compterParStatut(chauffeurs) },
      { type: "activites", libelle: "Activités et loisirs", onglet: "activites", total: activites.length, parStatut: compterParStatut(activites) },
      { type: "pieces", libelle: "Pièces détachées", onglet: "pieces", total: pieces.length, parStatut: compterParStatut(pieces) },
      { type: "import_export", libelle: "Annonces import-export", onglet: "import_export", total: annoncesIE.length, parStatut: compterParStatut(annoncesIE) },
    ].filter((a) => a.total > 0),
    activite: {
      reservations: {
        total: resas.length,
        aTraiter: somme(["pending"]),
        enCours: somme(["confirmed", "preparing", "ready", "in_progress", "client_arrived", "waiting_client_validation"]),
        terminees: somme(["completed"]),
        annulees: somme(["cancelled"]),
        contestees: somme(["disputed"]),
      },
      transactionsImportExport: txIE.length,
      litigesOuverts,
      facturesImpayees: Object.values(impayees).map((x) => ({ ...x, reste: arrondirLocal(x.reste, x.devise) })),
    },
  };
}
