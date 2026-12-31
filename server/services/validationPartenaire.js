// ════════════════════════════════════════════════════════════════════════════
// VALIDATION D'UN PARTENAIRE — source unique (règle de l'exploitant, 2026-10-09)
// ════════════════════════════════════════════════════════════════════════════
// Les documents exigés dépendent de ce que le partenaire EST — TOUT partenaire
// vérifie son identité, selon son entité (exploitant, 2026-12-13) :
//  • un particulier : sa pièce d'identité vérifiée (pièce + selfie) ;
//  • un professionnel : sa pièce d'identité vérifiée (pièce + selfie) ;
//  • une entreprise ou un concessionnaire : l'identité VÉRIFIÉE (pièce +
//    selfie) de son représentant, titulaire du compte (23/12/2026 — une
//    simple photo de pièce déposée au dossier ne suffit plus) ;
//  • un chauffeur INDÉPENDANT (particulier, professionnel), EN PLUS de ce
//    qui précède : son permis — il conduit lui-même le client.
// Vérifications allégées (exploitant, 31/12/2026) : une SOCIÉTÉ (entreprise,
// concessionnaire) ne fait vérifier que l'identité de son gérant — elle
// répond de ses chauffeurs et de ses véhicules ; permis, CV, photos des
// chauffeurs et papiers des véhicules sont facultatifs pour tous (bonus de
// confiance, jamais bloquants). Retour d'une société de transport de Rabat
// qui refusait de confier ces pièces à une plateforme.
// Un compte qui exerce plusieurs métiers cumule les exigences.
//
// Registre de commerce (exploitant, 21/12/2026) : il bloquait 9 partenaires
// sur 13 « à compléter ». Il n'empêche plus de publier, mais il est
// OBLIGATOIRE pour le badge public « Entreprise vérifiée » : fourni ET
// contrôlé (critère « licence commerciale » du dossier de vérification —
// coché automatiquement par services/verificationRegistre.js quand le
// registre officiel confirme, sinon par l'équipe), jamais au simple dépôt,
// comme « Identité vérifiée » (décision du 14/12). (Du 09/10 au
// 13/12, le chauffeur était dispensé d'identité : la dispense corrigeait des
// relances de documents d'entreprise envoyées à tort, elle est levée — le
// chauffeur est seul avec le client, son permis ne prouve pas qui conduit.)
//
// Dès que ces pièces sont réunies ET que l'e-mail ou le téléphone est
// confirmé, le partenaire est validé automatiquement : il publie sans autre
// vérification. L'admin garde la main : une Vérification Partenaire suspendue
// ou rejetée suspend la validation.
//
// Un partenaire DÉJÀ validé n'est jamais rétrogradé parce qu'une exigence
// s'ajoute : il reste validé (il publie), et la pièce nouvelle lui est
// DEMANDÉE — `manquants` reste rempli, la relance quotidienne la lui rappelle
// (3 fois au plus) sur l'application, par e-mail et WhatsApp.
//
// Avant cette règle, six statuts coexistaient (KYC, badge de certification,
// Vérification Partenaire, Certification, Founding Partner, fiche chauffeur)
// et cinq relances quotidiennes demandaient des documents d'entreprise à des
// chauffeurs particuliers déjà en règle.
import User from "../models/User.js";
import Driver from "../models/Driver.js";
import Notification from "../models/Notification.js";
import PartnerVerification from "../models/PartnerVerification.js";
import PartnerCertification from "../models/PartnerCertification.js";
import PartnerOnboarding from "../models/PartnerOnboarding.js";
import logger from "../utils/logger.js";
import { notifyAdmins } from "../utils/notifyAdmins.js";
import { verifierDossierChauffeur } from "./verificationChauffeur.js";
import { cacheClear } from "../utils/catalogCache.js";
import { secteursDuPartenaire } from "../constants/partnerTaxonomy.js";
import { identiteVerifieeDe } from "../utils/publishingGate.js";

// Libellés et pages de dépôt : constants/documentsPartenaire.js (source unique).
export { DOCUMENTS_PARTENAIRE } from "../constants/documentsPartenaire.js";
import { DOCUMENTS_PARTENAIRE, cvRequis, pieceDocument, estSociete } from "../constants/documentsPartenaire.js";

const DOCS_ENTITE = {
  particulier:     ["identite"],
  professionnel:   ["identite"],
  entreprise:      ["identite_representant"],
  concessionnaire: ["identite_representant"],
};

// Pièces facultatives, proposées sans jamais bloquer (21/12/2026).
const ENTITES_A_REGISTRE = new Set(["professionnel", "entreprise", "concessionnaire"]);
export function documentsFacultatifs(user) {
  const entite = user?.entityType || user?.sellerType || null;
  return ENTITES_A_REGISTRE.has(entite) ? ["registre"] : [];
}

// Documents exigés d'un partenaire, selon ses métiers et son entité.
// Chauffeur indépendant : le permis. Société : rien de plus que l'identité du
// gérant. Le CV n'est plus jamais exigé (31/12/2026) — un second argument
// éventuel (les fiches chauffeur, ancien appel) est ignoré.
export function documentsExiges(user) {
  const secteurs = secteursDuPartenaire(user);
  const entite = user?.entityType || user?.sellerType || null;
  const exiges = new Set(["contact"]);
  for (const d of DOCS_ENTITE[entite] || ["identite"]) exiges.add(d);
  if (secteurs.includes("chauffeur") && !estSociete(user)) exiges.add("permis");
  return [...exiges];
}

const present = (v) => typeof v === "string" ? v.trim().length > 0 : !!v;

// Quelles pièces le partenaire a-t-il réellement fournies ? Lit chacun des
// endroits où un document a pu être déposé au fil des versions du site.
// Exportée pour le dossier partenaire de l'admin (lecture seule, même règle).
export async function piecesFournies(user) {
  const id = user._id;
  const [chauffeurs, verif, certif, onboardings] = await Promise.all([
    Driver.find({ owner: id, status: { $ne: "archived" } }).select("cv proposeEmploi tarifMois miseADisposition.active licenseDocument.frontImage status firstName lastName").lean(),
    PartnerVerification.findOne({ userId: id }).select("status documents criteria.businessLicense.verified registre.verification.statut registre.verification.motif").lean(),
    PartnerCertification.findOne({ userId: id }).select("level1.registrationDoc.data level2.idFrontDoc.data level2.selfieDoc.data").lean(),
    PartnerOnboarding.find({ userId: id }).select("legalDocs individualDoc").lean(),
  ]);
  const identiteVerifiee = identiteVerifieeDe(user);
  const legal = (cle) => onboardings.some((o) => present(o.legalDocs?.[cle]));
  // Nouveau registre demandé par l'équipe (lot C2) : l'ancien ne compte plus,
  // où qu'il ait été déposé.
  const registreRedemande = verif?.registre?.verification?.statut === "nouveau_document";
  return {
    verif,
    chauffeurs,
    fournies: {
      contact: !!(user.emailVerified || user.phoneVerified),
      permis: chauffeurs.some((d) => present(d.licenseDocument?.frontImage)) || present(user.driverLicenseOcr?.frontImage),
      // Chaque fiche proposée au mois ou à l'embauche a son CV.
      cv: chauffeurs.filter(cvRequis).every((d) => present(d.cv)),
      identite: identiteVerifiee,
      registre: !registreRedemande && (present(certif?.level1?.registrationDoc?.data) || present(verif?.documents?.rccmDoc)
        || legal("businessRegistration") || legal("businessLicense")),
      // Représentant d'une entreprise (exploitant, 23/12/2026) : identité
      // VÉRIFIÉE (pièce + selfie), comme tout partenaire. Une photo de pièce
      // déposée au dossier (repIdDoc, ancienne certification) ne suffit plus :
      // un loueur entreprise publiait le 23/12 avec un KYC jamais commencé.
      identite_representant: identiteVerifiee,
    },
  };
}

// Évalue un partenaire, enregistre le résultat sur son compte et en tire les
// conséquences (fiches chauffeur publiées, message de bienvenue). Ne lève jamais : renvoie null en cas d'échec.
export async function evaluerPartenaire(userOuId) {
  try {
    const user = userOuId?._id && userOuId.role
      ? userOuId
      : await User.findById(userOuId?._id || userOuId).select("role isFounder entityType sellerType partnerActivity partnerActivities kycStatus identity.status emailVerified phoneVerified driverLicenseOcr.frontImage validationPartenaire firstName").lean();
    if (!user || user.role !== "partenaire") return null;

    const facultatifs = documentsFacultatifs(user);
    const { verif, fournies, chauffeurs } = await piecesFournies(user);
    const exiges = documentsExiges(user, chauffeurs);
    const manquants = exiges.filter((d) => !fournies[d]);
    // Badge « Entreprise vérifiée » : registre fourni ET contrôlé par l'équipe.
    const entrepriseVerifiee = facultatifs.includes("registre") && fournies.registre
      && verif?.criteria?.businessLicense?.verified === true && verif?.status !== "suspendu" && verif?.status !== "rejete";
    const avant = user.validationPartenaire?.statut;
    let statut;
    let mode = null;
    if (["suspendu", "rejete"].includes(verif?.status)) statut = "suspendu";
    // Offre Partenaire Fondateur ≠ vérification (exploitant, 14/12/2026) : un Fondateur
    // fournit les mêmes pièces que tout partenaire — l'offre est temporaire,
    // la vérification obligatoire pour tous. Plus de validation d'office.
    else if (!manquants.length) { statut = "valide"; mode = user.isFounder ? "fondateur" : "auto"; }
    // Déjà validé : jamais rétrogradé parce qu'une exigence s'ajoute — la
    // pièce lui est demandée (manquants), il continue de publier.
    else if (avant === "valide") statut = "valide";
    else statut = "a_completer";

    const maj = {
      "validationPartenaire.statut": statut,
      "validationPartenaire.exiges": exiges,
      // Rempli même pour un partenaire validé : ce sont alors des pièces
      // DEMANDÉES, affichées et relancées sans bloquer la publication.
      "validationPartenaire.manquants": manquants,
      "validationPartenaire.evalueLe": new Date(),
      "validationPartenaire.entrepriseVerifiee": !!entrepriseVerifiee,
    };
    if (statut === "valide" && avant !== "valide") {
      maj["validationPartenaire.valideLe"] = new Date();
      maj["validationPartenaire.mode"] = mode;
    }
    await User.updateOne({ _id: user._id }, { $set: maj });

    // Fiches chauffeur : publication DIRECTE dès que le compte est validé
    // (exploitant, 2026-12-16, remplace la validation admin du 10/12).
    const publiees = statut === "valide" ? await publierFichesChauffeur(user) : [];
    if (statut === "valide" && avant !== "valide" && mode === "auto") {
      await Notification.create({
        user: user._id, type: "system", titre: "✅ Compte partenaire validé",
        message: publiees.length
          ? "Vos documents sont complets : votre compte est validé et votre profil chauffeur est en ligne."
          : "Vos documents sont complets : votre compte partenaire est validé. Vous pouvez publier vos offres.",
        lien: "/vendor/dashboard",
      }).catch(() => {});
    }
    return {
      statut, exiges, manquants,
      // Entité : les relances et la vue disent « permis de vos chauffeurs »
      // à une société (pieceDocument).
      entite: user.entityType || user.sellerType || null,
      facultatifs: facultatifs.map((code) => ({ code, fournie: !!fournies[code] })),
      entrepriseVerifiee: !!entrepriseVerifiee,
      // Où en est la vérification du registre (lot C2) : affiché au partenaire.
      registre: verif?.registre?.verification?.statut
        ? { statut: verif.registre.verification.statut, motif: verif.registre.verification.motif || null }
        : null,
    };
  } catch (err) {
    logger.warn("[validationPartenaire] évaluation non aboutie :", err.message);
    return null;
  }
}

// Publie les fiches chauffeur en attente d'un partenaire VALIDÉ (exploitant,
// 2026-12-16) : plus de validation admin avant publication. Ne publie pas :
//  • une fiche retenue par un administrateur (remise en attente ou retirée) ;
//  • une fiche dont le contrôle automatique relève un manque BLOQUANT
//    (permis, CV, permis expiré) — elle reste en attente et l'admin la voit.
// Les administrateurs sont prévenus de chaque publication, avec le verdict du
// contrôle automatique, pour suspendre après coup si besoin.
// Renvoie les fiches publiées ; ne lève jamais.
export async function publierFichesChauffeur(userOuId) {
  try {
    const ownerId = userOuId?._id || userOuId;
    const [owner, fiches] = await Promise.all([
      User.findById(ownerId).select("firstName lastName entityType sellerType emailVerified phoneVerified kycStatus identity.status driverLicenseOcr licenseExpiry").lean(),
      Driver.find({ owner: ownerId, status: "pending", retenuParAdmin: { $ne: true } }).lean(),
    ]);
    if (!owner || !fiches.length) return [];
    const publiees = [];
    for (const d of fiches) {
      const verdict = verifierDossierChauffeur(d, owner);
      if (verdict.niveau === "incomplet") continue;
      const maj = await Driver.updateOne(
        { _id: d._id, status: "pending", retenuParAdmin: { $ne: true } },
        { $set: { status: "approved", publieAutoLe: new Date(), rejectionReason: null } },
      );
      if (!maj.modifiedCount) continue;
      publiees.push(d);
      const NIVEAUX = { pret: "prêt", a_verifier: "à vérifier" };
      notifyAdmins(
        "new_driver",
        "🧑‍✈️ Nouveau profil chauffeur publié",
        `${d.firstName || ""} ${d.lastName || ""} (partenaire ${owner.firstName || ""} ${owner.lastName || ""}) est en ligne — contrôle automatique : ${verdict.score}/100, ${NIVEAUX[verdict.niveau]}. Vous pouvez le remettre en attente ou le retirer.`,
        "/admin?tab=chauffeurs",
      ).catch((err) => logger.error("notifyAdmins publierFichesChauffeur (non bloquant) :", err.message));
    }
    // Le catalogue public est mis en cache : la fiche doit y paraître tout de suite.
    if (publiees.length) cacheClear();
    return publiees;
  } catch (err) {
    logger.warn("[validationPartenaire] publication des fiches chauffeur non aboutie :", err.message);
    return [];
  }
}

// Version « lancer et oublier » pour les contrôleurs : ne retarde jamais la
// réponse à l'utilisateur.
export const reevaluerPartenaire = (userOuId) => { evaluerPartenaire(userOuId).catch(() => {}); };

// Ce que le tableau de bord du partenaire affiche.
// `user` (entité) : libellés adaptés — une société lit « permis de vos
// chauffeurs », pas « permis de conduire » (24/12/2026, pieceDocument).
export const vueValidation = (resultat, user = null) => resultat && ({
  statut: resultat.statut,
  exiges: resultat.exiges.map((code) => pieceDocument(code, user) || { code }),
  manquants: resultat.manquants.map((code) => pieceDocument(code, user) || { code }),
  facultatifs: (resultat.facultatifs || []).map((f) => ({ ...f, ...DOCUMENTS_PARTENAIRE[f.code] })),
  entrepriseVerifiee: !!resultat.entrepriseVerifiee,
  registre: resultat.registre || null,
});
