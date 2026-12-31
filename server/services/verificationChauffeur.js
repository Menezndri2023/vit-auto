// ══════════════════════════════════════════════════════════════════════════════
// VÉRIFICATION AUTOMATIQUE D'UN DOSSIER CHAUFFEUR — aide à la décision admin
//
// Décision de l'exploitant (2026-12-10) : une fiche chauffeur n'est plus
// publiée d'elle-même quand le dossier est complet ; elle attend la validation
// d'un administrateur. Ce contrôle prépare cette décision : il ne publie rien
// et ne refuse rien. Il dit ce qui est présent, ce qui manque, ce qui est
// incohérent, avec un score sur 100 et un niveau :
//   • « pret »       — rien ne s'oppose à la validation ;
//   • « a_verifier » — dossier recevable, un point mérite un regard ;
//   • « incomplet »  — une pièce indispensable manque ou le permis est expiré.
// Calculé à la lecture (liste admin), jamais stocké : toujours à jour, sans
// migration.
// ══════════════════════════════════════════════════════════════════════════════

import { cvRequis, estSociete } from "../constants/documentsPartenaire.js";

const present = (v) => typeof v === "string" && v.trim().length > 0;

// Comparaison de noms sans accents, casse ni ponctuation.
export const normaliserNom = (s) => String(s || "")
  .normalize("NFD").replace(/[̀-ͯ]/g, "")
  .toLowerCase().replace(/[^a-z]+/g, " ").trim();

const nomComplet = (p) => normaliserNom(`${p?.firstName || ""} ${p?.lastName || ""}`);

// Mêmes mots, dans n'importe quel ordre (« Bassono Isaac » = « Isaac Bassono »).
const memesNoms = (a, b) => {
  const x = a.split(" ").filter(Boolean).sort().join(" ");
  const y = b.split(" ").filter(Boolean).sort().join(" ");
  return x.length > 0 && x === y;
};

const telNormalise = (t) => String(t || "").replace(/\D+/g, "").slice(-9);

// Date d'expiration du permis connue (OCR du KYC, ou saisie du compte).
function expirationPermis(owner, driver = null) {
  // Date saisie sur la fiche (2026-12-12) en priorité : c'est celle du permis
  // joint à CE profil.
  if (driver?.permisExpiration) {
    const date = new Date(driver.permisExpiration);
    if (!Number.isNaN(date.getTime())) return { date, expire: date.getTime() < Date.now() };
  }
  const ocr = owner?.driverLicenseOcr;
  if (ocr?.isExpired) return { date: ocr.expiryDate || null, expire: true };
  const d = ocr?.expiryDate || owner?.licenseExpiry || null;
  if (!d) return null;
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return null;
  return { date, expire: date.getTime() < Date.now() };
}

/**
 * @param driver  fiche chauffeur (lean, owner peuplé si possible)
 * @param owner   compte partenaire propriétaire (peut être driver.owner)
 * @param autres  autres fiches chauffeur (pour repérer les doublons)
 */
export function verifierDossierChauffeur(driver, owner = driver?.owner, autres = []) {
  const controles = [];
  const ajouter = (code, libelle, poids, ok, detail = null, bloquant = false) =>
    controles.push({ code, libelle, poids, ok, detail, bloquant });

  // Vérifications allégées (exploitant, 31/12/2026) : pour une SOCIÉTÉ, le
  // permis du chauffeur est facultatif (elle répond de ses chauffeurs) ; pour
  // un chauffeur indépendant, il reste indispensable. Le CV, la photo et les
  // papiers du véhicule ne bloquent plus personne : ils comptent dans le
  // score, comme bonus de confiance.
  const societe = estSociete(owner);
  const permisPresent = present(driver?.licenseDocument?.frontImage);
  // ── Pièces (65 pts) ─────────────────────────────────────────────────────
  ajouter("permis_recto", societe ? "Permis de conduire (recto) — facultatif pour une société" : "Permis de conduire (recto)", 25, permisPresent,
    permisPresent ? null : (societe ? "Non exigé : la société répond de ses chauffeurs" : "Pièce indispensable"), !societe);
  ajouter("permis_verso", "Permis de conduire (verso)", 10, present(driver?.licenseDocument?.backImage),
    present(driver?.licenseDocument?.backImage) ? null : "Catégories et dates souvent au verso");
  // CV : jamais bloquant (31/12/2026) ; conseillé pour un chauffeur proposé
  // au mois ou à l'embauche (cvRequis), l'employeur aime le consulter.
  const cvConseille = cvRequis(driver);
  if (present(driver?.cv) || cvConseille) {
    ajouter("cv", "CV", 15, present(driver?.cv), present(driver?.cv) ? null : "Conseillé (chauffeur proposé au mois ou à l'embauche), non exigé");
  } else {
    ajouter("cv", "CV (facultatif : ni tarif au mois, ni embauche proposés)", 15, true, "Non exigé pour ce profil");
  }
  ajouter("identite", "Pièce d'identité", 10, present(driver?.identityDocument?.frontImage));
  ajouter("photo", "Photo de profil", 5, present(driver?.profilePhoto) || present(driver?.images?.[0]));

  // ── Validité du permis (10 pts) ─────────────────────────────────────────
  // Société : seule la date saisie sur la fiche compte (le permis du gérant,
  // lu au KYC, n'est pas celui du chauffeur) et un permis expiré alerte sans
  // bloquer — la société en répond.
  const exp = societe ? (driver?.permisExpiration ? expirationPermis(null, driver) : null) : expirationPermis(owner, driver);
  if (!exp) ajouter("permis_valide", "Permis en cours de validité", 10, null, societe && !permisPresent ? "Non exigé pour une société" : "Date d'expiration non lue — à contrôler sur la photo");
  else if (exp.expire) ajouter("permis_valide", "Permis en cours de validité", 10, false, `Expiré${exp.date ? ` le ${new Date(exp.date).toLocaleDateString("fr-FR")}` : ""}`, !societe);
  else ajouter("permis_valide", "Permis en cours de validité", 10, true, `Valide jusqu'au ${exp.date.toLocaleDateString("fr-FR")}`);

  // ── Cohérence du compte (15 pts) ────────────────────────────────────────
  const contact = !!(owner?.emailVerified || owner?.phoneVerified);
  ajouter("contact", "Contact du partenaire confirmé", 5, owner ? contact : null,
    owner && !contact ? "Ni e-mail ni téléphone confirmé" : null);
  const kyc = owner?.kycStatus === "VERIFIE" || owner?.identity?.status === "verified";
  ajouter("kyc", "Identité du partenaire vérifiée (KYC)", 5, owner ? kyc : null, owner && !kyc ? "KYC non vérifié" : null);
  const entreprise = ["entreprise", "professionnel"].includes(owner?.entityType);
  const concordant = owner ? memesNoms(nomComplet(driver), nomComplet(owner)) : null;
  if (!owner) ajouter("nom", "Nom du chauffeur = titulaire du compte", 5, null);
  else if (concordant) ajouter("nom", "Nom du chauffeur = titulaire du compte", 5, true);
  else if (entreprise) ajouter("nom", "Nom du chauffeur = titulaire du compte", 5, true, "Chauffeur salarié d'une entreprise : nom différent normal");
  else ajouter("nom", "Nom du chauffeur = titulaire du compte", 5, false, "Le nom de la fiche diffère de celui du compte particulier");

  // ── Fiche (10 pts) ──────────────────────────────────────────────────────
  const manques = [];
  if (!(Number(driver?.tarif) > 0 || Number(driver?.tarifHeure) > 0 || Number(driver?.tarifDemiJournee) > 0 || Number(driver?.tarifMois) > 0)) manques.push("tarif");
  if (!present(driver?.zone) && !present(driver?.ville)) manques.push("zone");
  if (!present(driver?.experience) && !(driver?.experienceAnnees >= 0 && driver?.experienceAnnees !== null)) manques.push("expérience");
  if (String(driver?.description || "").trim().length < 30) manques.push("description (30 caractères min.)");
  ajouter("fiche", "Fiche renseignée (tarif, zone, expérience, description)", 10, manques.length === 0,
    manques.length ? `Manque : ${manques.join(", ")}` : null);

  // ── Fiche complète du 12/12 (alertes, sans points) ─────────────────────
  // Une fiche d'avant n'a pas ces champs : l'admin voit ce qu'il faut demander.
  if (driver?.vehiculePersonnel) {
    const v = driver.vehicule || {}, pieces = driver.vehiculeDocuments || {};
    const manque = [!present(pieces.carteGrise) && "carte grise", !present(pieces.assurance) && "assurance",
      !(v.marque && v.modele && v.places) && "description du véhicule (marque, modèle, places)"].filter(Boolean);
    ajouter("vehicule", "Véhicule du chauffeur : pièces et description", 0, manque.length === 0, manque.length ? `Manque : ${manque.join(", ")}` : null);
  }
  const inclus = driver?.inclus || {};
  const inclusOk = [inclus.carburant, inclus.peage, inclus.parking].every((x) => x === true || x === false);
  ajouter("inclus", "Ce que comprend le prix (carburant, péage, parking)", 0, inclusOk, inclusOk ? null : "Non précisé : le client ne sait pas ce qu'il paie");
  if (["entreprise", "professionnel"].includes(owner?.entityType)) {
    ajouter("autorisation", "Autorisation / agrément de transport", 0, present(driver?.autorisationTransport) ? true : null,
      present(driver?.autorisationTransport) ? null : "Non fournie — à demander selon le pays");
  }

  // ── Doublons (alerte, sans points) ──────────────────────────────────────
  const ownerId = String(owner?._id || driver?.owner?._id || driver?.owner || "");
  const nom = nomComplet(driver);
  const tel = telNormalise(driver?.phone);
  const doublons = autres.filter((a) => String(a._id) !== String(driver?._id)
    && !a.demo
    && String(a.owner?._id || a.owner || "") !== ownerId
    && ((nom && memesNoms(nomComplet(a), nom)) || (tel.length >= 8 && telNormalise(a.phone) === tel)));
  ajouter("doublon", "Aucun autre compte avec ce chauffeur", 0, doublons.length === 0,
    doublons.length ? `${doublons.length} fiche(s) d'un autre partenaire au même nom ou téléphone` : null);

  const score = controles.reduce((s, c) => s + (c.ok === true ? c.poids : 0), 0);
  const bloquant = controles.some((c) => c.bloquant && c.ok === false);
  // KYC et photo : utiles, pas exigés d'un chauffeur (règle du 09/10, permis + CV).
  const alerte = controles.some((c) => c.ok === false && !["kyc", "photo"].includes(c.code));
  const niveau = bloquant ? "incomplet" : (!alerte && score >= 85 ? "pret" : "a_verifier");
  return { score, niveau, controles };
}
