// ════════════════════════════════════════════════════════════════════════════
// VÉRIFICATION AUTOMATIQUE DU REGISTRE DE COMMERCE (lot C2, 22/12/2026)
// ════════════════════════════════════════════════════════════════════════════
// Décision de l'exploitant (21/12/2026) : le registre est OBLIGATOIRE pour le
// badge « Entreprise vérifiée » ; il est vérifié automatiquement, sans attendre
// l'admin, qui garde la main (il voit tout, valide, refuse, retire).
//
// Ce que la machine prouve — et ce qu'elle ne prouve pas :
//  • Le contrôle DÉCISIF n'est pas la lecture de l'image (une image se
//    retouche) : c'est le registre OFFICIEL. En France, l'API publique
//    « Recherche d'entreprises » (recherche-entreprises.api.gouv.fr, gratuite,
//    sans clé) dit si le SIREN existe, s'il est actif, sous quelle dénomination
//    et qui le dirige. Le badge automatique exige que ce dirigeant soit la
//    personne dont l'identité a été vérifiée (pièce + selfie) : impossible de
//    s'attribuer l'entreprise d'un autre avec un document trafiqué.
//  • Au Maroc, aucun registre officiel ouvert (ice.gov.ma est manuel,
//    DirectInfo/OMPIC payant) : la machine prépare le contrôle (format, ICE à
//    15 chiffres, doublons, lecture, retouche) et l'admin décide.
//  • Pas d'OCR sur le serveur : l'API tourne sur l'offre gratuite de Render
//    (512 Mo, déjà tombée par manque de mémoire). La lecture du document se
//    fait dans le navigateur (le même moteur que la vérification d'identité),
//    et ne sert que de contrôle d'appoint.
//
// Badge automatique = TOUS les contrôles au vert ET registre officiel qui
// confirme. Sinon : file de l'admin, avec les contrôles vert/rouge.
// Un badge retiré (ou un registre refusé) par l'équipe n'est plus jamais
// réattribué automatiquement à ce compte.
import PartnerVerification from "../models/PartnerVerification.js";
import User from "../models/User.js";
import logger from "../utils/logger.js";
import { notifyAdmins } from "../utils/notifyAdmins.js";

export const API_RECHERCHE_ENTREPRISES = "https://recherche-entreprises.api.gouv.fr/search";

// ── Numéros ──────────────────────────────────────────────────────────────────
const chiffres = (s) => String(s ?? "").replace(/\D/g, "");

// Clé de Luhn du SIREN (La Poste, 356 000 000, fait exception).
export function sirenValide(siren) {
  if (!/^\d{9}$/.test(siren || "")) return false;
  if (siren === "356000000") return true;
  let somme = 0;
  for (let i = 0; i < 9; i++) {
    let n = Number(siren[8 - i]);
    if (i % 2 === 1) { n *= 2; if (n > 9) n -= 9; }
    somme += n;
  }
  return somme % 10 === 0;
}

// ICE marocain : 15 chiffres dont 2 de contrôle — le nombre entier est
// divisible par 97 (règle de la bibliothèque de référence python-stdnum,
// vérifiée sur son exemple officiel 001561191000066). Prouve un numéro bien
// formé, pas l'existence de l'entreprise (décision de l'équipe au Maroc).
export function iceValide(ice) {
  return /^\d{15}$/.test(ice || "") && BigInt(ice) % 97n === 0n;
}

// Ce que le partenaire a saisi, nettoyé. Un SIRET (14 chiffres) donne son SIREN.
export function normaliserNumeros({ siren, rc, ice, tribunal, denomination } = {}) {
  let s = chiffres(siren);
  if (s.length === 14) s = s.slice(0, 9);
  const nettoyer = (v, max) => {
    const t = String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
    return t || null;
  };
  return {
    siren: s || null,
    rc: nettoyer(rc, 40),
    ice: chiffres(ice) || null,
    tribunal: nettoyer(tribunal, 80),
    denomination: nettoyer(denomination, 160),
  };
}

// Pièces exigées au dépôt, selon le pays du compte. Renvoie un message
// d'erreur ou null.
export function numerosManquants(pays, n) {
  if (!n.denomination) return "Indiquez la dénomination de votre entreprise, telle qu'elle figure sur le registre.";
  if (pays === "FR") {
    if (!n.siren) return "Indiquez votre numéro SIREN (ou SIRET).";
    if (n.siren.length !== 9) return "Le SIREN compte 9 chiffres (le SIRET 14).";
    return null;
  }
  if (!n.rc && !n.siren) return pays === "MA" ? "Indiquez votre numéro de registre de commerce (RC)." : "Indiquez votre numéro d'immatriculation au registre de commerce.";
  if (pays === "MA" && !n.ice) return "Indiquez votre identifiant commun de l'entreprise (ICE, 15 chiffres).";
  return null;
}

// ── Noms ─────────────────────────────────────────────────────────────────────
const FORMES = new Set(["SARL", "SARLAU", "SAS", "SASU", "EURL", "SA", "SNC", "SCI", "EI", "EIRL", "STE", "STÉ", "SOCIETE", "STE.", "ETS", "ETABLISSEMENTS", "SCS", "SCA", "AU", "LTD", "LLC", "GIE"]);
export function jetons(s, { sansFormes = false } = {}) {
  const t = String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ").trim();
  if (!t) return [];
  return t.split(" ").filter((m) => m.length > 1 && !(sansFormes && FORMES.has(m)));
}

// Deux dénominations désignent-elles la même entreprise ? Inclusion des mots
// significatifs (formes juridiques ôtées) ou recouvrement d'au moins 60 %.
export function memeDenomination(a, b) {
  const A = new Set(jetons(a, { sansFormes: true }));
  const B = new Set(jetons(b, { sansFormes: true }));
  if (!A.size || !B.size) return false;
  const communs = [...A].filter((m) => B.has(m)).length;
  if (communs === A.size || communs === B.size) return true;
  return communs / new Set([...A, ...B]).size >= 0.6;
}

// La personne vérifiée figure-t-elle parmi les dirigeants ? Nom ET premier
// prénom ; date de naissance (année-mois) comparée quand les deux sont connues.
export function memePersonne(personne, dirigeant) {
  const noms = new Set(jetons(dirigeant.nom));
  const prenoms = new Set(jetons(dirigeant.prenoms));
  const nomOk = jetons(personne.nom).some((m) => noms.has(m));
  const prenom = jetons(personne.prenom)[0];
  const prenomOk = !!prenom && prenoms.has(prenom);
  if (!nomOk || !prenomOk) return { ok: false };
  if (personne.naissance && dirigeant.naissance) {
    const d = new Date(personne.naissance);
    if (!Number.isNaN(d.getTime())) {
      const am = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
      if (am !== dirigeant.naissance) return { ok: false, naissanceDifferente: true };
      return { ok: true, naissance: true };
    }
  }
  return { ok: true, naissance: false };
}

// ── Document ─────────────────────────────────────────────────────────────────
// Logiciels de retouche ou de modification de PDF : un registre officiel n'en
// sort pas. Leur présence n'accuse personne — elle renvoie vers l'admin.
const LOGICIELS_RETOUCHE = /photoshop|illustrator|gimp|canva|inkscape|ilovepdf|smallpdf|sejda|pdfescape|pdf-?xchange|pdffiller|foxit\s*phantom|nitro|affinity|paint/i;

// Métadonnées d'un PDF (data URI). Ne lève jamais : null si illisible ou image.
export async function analyserPdf(dataUri) {
  try {
    const m = /^data:application\/pdf;base64,(.+)$/s.exec(String(dataUri || ""));
    if (!m) return null;
    const { PDFDocument } = await import("pdf-lib");
    const pdf = await PDFDocument.load(Buffer.from(m[1], "base64"), { ignoreEncryption: true, updateMetadata: false });
    const date = (f) => { try { return f()?.toISOString?.() || null; } catch { return null; } };
    return {
      producteur: (pdf.getProducer() || "").slice(0, 120) || null,
      createur: (pdf.getCreator() || "").slice(0, 120) || null,
      creeLe: date(() => pdf.getCreationDate()),
      modifieLe: date(() => pdf.getModificationDate()),
      pages: pdf.getPageCount(),
    };
  } catch {
    return null;
  }
}

// ── Registre officiel (France) ───────────────────────────────────────────────
// Ne lève jamais. { trouve:false } si inconnu ; { erreur } si injoignable.
export async function consulterRegistreFR(siren, fetchImpl = globalThis.fetch) {
  try {
    const url = `${API_RECHERCHE_ENTREPRISES}?q=${encodeURIComponent(siren)}&page=1&per_page=1`;
    const r = await fetchImpl(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return { erreur: `registre officiel indisponible (HTTP ${r.status})` };
    const d = await r.json();
    const e = (d?.results || []).find((x) => x?.siren === siren);
    if (!e) return { trouve: false };
    return {
      trouve: true,
      actif: e.etat_administratif === "A",
      denomination: e.nom_raison_sociale || e.nom_complet || null,
      nomComplet: e.nom_complet || null,
      sigle: e.sigle || null,
      entrepreneurIndividuel: e.complements?.est_entrepreneur_individuel === true,
      dateCreation: e.date_creation || null,
      dateFermeture: e.date_fermeture || null,
      commune: e.siege?.libelle_commune || null,
      dirigeants: (e.dirigeants || [])
        .filter((x) => x?.type_dirigeant === "personne physique")
        .slice(0, 20)
        .map((x) => ({ nom: x.nom || "", prenoms: x.prenoms || "", qualite: x.qualite || "", naissance: x.date_de_naissance || null })),
    };
  } catch (err) {
    return { erreur: `registre officiel injoignable (${err.name === "TimeoutError" ? "délai dépassé" : err.message})` };
  }
}

// ── Contrôles ────────────────────────────────────────────────────────────────
const controle = (code, libelle, ok, detail = "") => ({ code, libelle, ok, detail });

export async function verifierRegistre(userId, { fetchImpl } = {}) {
  try {
    const doc = await PartnerVerification.findOne({ userId });
    const reg = doc?.registre;
    if (!doc || !reg || (!reg.siren && !reg.rc && !reg.ice)) return null;
    const user = await User.findById(userId)
      .select("firstName lastName country kycStatus identity.status kycOcrData.firstName kycOcrData.lastName kycOcrData.birthDate business.companyName")
      .lean();
    if (!user) return null;

    const pays = String(user.country || "").toUpperCase();
    const france = !!reg.siren;
    const controles = [];

    // 1. Identité de la personne qui dépose.
    const identiteOk = user.kycStatus === "VERIFIE" || user.identity?.status === "verified";
    controles.push(controle("identite", "Identité du déposant vérifiée (pièce + selfie)", identiteOk,
      identiteOk ? "" : "L'identité du partenaire n'est pas encore vérifiée."));

    // 2. Format des numéros.
    if (france) {
      const ok = sirenValide(reg.siren);
      controles.push(controle("format", "Numéro SIREN valide", ok, ok ? `SIREN ${reg.siren}` : `« ${reg.siren} » n'est pas un SIREN valide (clé de contrôle).`));
    } else {
      const iceOk = reg.ice ? iceValide(reg.ice) : (pays === "MA" ? false : null);
      const rcOk = !!reg.rc && /\d/.test(reg.rc);
      const ok = rcOk && iceOk !== false;
      controles.push(controle("format", pays === "MA" ? "RC et ICE au bon format" : "Numéro d'immatriculation au bon format", ok,
        [reg.rc ? `RC ${reg.rc}${reg.tribunal ? ` (${reg.tribunal})` : ""}` : "RC absent", reg.ice ? `ICE ${reg.ice}${iceOk ? "" : /^\d{15}$/.test(reg.ice) ? " — clé de contrôle incorrecte (numéro mal recopié ou inventé)" : " — l'ICE compte 15 chiffres"}` : null].filter(Boolean).join(" · ")));
    }

    // 3. Doublon : le même numéro sur un autre compte.
    const ou = [];
    if (reg.siren) ou.push({ "registre.siren": reg.siren });
    if (reg.ice) ou.push({ "registre.ice": reg.ice });
    if (reg.rc && !reg.siren && !reg.ice) ou.push({ "registre.rc": reg.rc, country: doc.country });
    const autre = ou.length ? await PartnerVerification.findOne({ userId: { $ne: userId }, $or: ou }).select("userId companyName").lean() : null;
    controles.push(controle("doublon", "Numéro utilisé par aucun autre compte", !autre,
      autre ? `Déjà déclaré par un autre compte (dossier « ${autre.companyName} »).` : ""));

    // 4. Le numéro se lit-il sur le document ? (lecture dans le navigateur)
    const lu = chiffres(reg.texteLu);
    const numero = reg.siren || reg.ice || chiffres(reg.rc);
    if (lu.length >= 6 && numero) {
      const ok = lu.includes(numero);
      controles.push(controle("lecture", "Numéro lu sur le document", ok, ok ? "" : "Le numéro saisi n'a pas été retrouvé dans la lecture du document."));
    } else {
      controles.push(controle("lecture", "Numéro lu sur le document", null, reg.pdf ? "PDF : lecture non effectuée (à regarder)." : "Lecture indisponible (image illisible ou trop floue)."));
    }

    // 5. Traces de retouche (PDF).
    if (reg.pdf) {
      const logiciel = [reg.pdf.producteur, reg.pdf.createur].filter(Boolean).join(" / ");
      const retouche = LOGICIELS_RETOUCHE.test(logiciel);
      const modifie = reg.pdf.creeLe && reg.pdf.modifieLe && (new Date(reg.pdf.modifieLe) - new Date(reg.pdf.creeLe)) > 60_000;
      controles.push(controle("retouche", "Aucune trace de retouche du PDF", retouche ? false : (modifie ? null : true),
        retouche ? `Produit avec un logiciel de retouche : ${logiciel}.` : modifie ? `Modifié après sa création (${logiciel || "logiciel inconnu"}) — à regarder.` : (logiciel ? `Logiciel : ${logiciel}` : "")));
    }

    // 6. Registre officiel (France seulement).
    let officiel = null;
    const declaree = reg.denomination || doc.companyName || user.business?.companyName || "";
    if (france && sirenValide(reg.siren)) {
      officiel = await consulterRegistreFR(reg.siren, fetchImpl);
      if (officiel.erreur) {
        controles.push(controle("officiel", "Entreprise confirmée par le registre officiel (INSEE / RNE)", null, `${officiel.erreur} — relancer la vérification plus tard.`));
      } else if (!officiel.trouve) {
        controles.push(controle("officiel", "Entreprise confirmée par le registre officiel (INSEE / RNE)", false, "SIREN inconnu du registre officiel."));
      } else {
        controles.push(controle("officiel", "Entreprise confirmée par le registre officiel (INSEE / RNE)", officiel.actif,
          officiel.actif ? `${officiel.denomination}${officiel.commune ? ` — ${officiel.commune}` : ""}` : `Entreprise fermée${officiel.dateFermeture ? ` le ${officiel.dateFermeture}` : ""}.`));
        const denomOk = [officiel.denomination, officiel.nomComplet, officiel.sigle].some((n) => n && memeDenomination(declaree, n));
        controles.push(controle("denomination", "Dénomination déclarée = registre officiel", denomOk,
          denomOk ? "" : `Déclarée : « ${declaree} » ; registre : « ${officiel.denomination} ».`));
        const personne = {
          nom: user.kycOcrData?.lastName || user.lastName,
          prenom: user.kycOcrData?.firstName || user.firstName,
          naissance: user.kycOcrData?.birthDate || null,
        };
        let rep = { ok: false };
        for (const d of officiel.dirigeants) { rep = memePersonne(personne, d); if (rep.ok || rep.naissanceDifferente) break; }
        // Entrepreneur individuel : le nom de l'entreprise EST celui de la personne.
        if (!rep.ok && !rep.naissanceDifferente && officiel.entrepreneurIndividuel) {
          const nomE = new Set(jetons(officiel.nomComplet));
          rep = { ok: jetons(personne.nom).some((m) => nomE.has(m)) && nomE.has(jetons(personne.prenom)[0]) };
        }
        controles.push(controle("representant", "Le déposant est dirigeant de l'entreprise (identité vérifiée)", rep.ok,
          rep.ok ? `${personne.prenom || ""} ${personne.nom || ""}`.trim() + (rep.naissance ? " — date de naissance concordante" : "")
            : rep.naissanceDifferente ? "Même nom qu'un dirigeant, mais date de naissance différente."
              : `${`${personne.prenom || ""} ${personne.nom || ""}`.trim()} ne figure pas parmi les dirigeants inscrits.`));
      }
    }

    // ── Décision ──
    const v = reg.verification || {};
    const parCode = Object.fromEntries(controles.map((c) => [c.code, c.ok]));
    const exiges = ["identite", "format", "doublon", "officiel", "denomination", "representant"];
    const toutVert = france && exiges.every((c) => parCode[c] === true) && parCode.lecture !== false && parCode.retouche !== false;
    if (v.revoqueParAdmin) controles.push(controle("decision_admin", "Aucune décision contraire de l'équipe", false, "Badge déjà retiré ou registre refusé par l'équipe : décision manuelle."));
    const auto = toutVert && !v.revoqueParAdmin;

    doc.registre.verification = {
      statut: auto ? "auto_valide" : "a_controler",
      controles,
      officiel: officiel && !officiel.erreur ? officiel : null,
      le: new Date(),
      motif: null,
      revoqueParAdmin: !!v.revoqueParAdmin,
    };
    if (auto) {
      doc.criteria.businessLicense = {
        verified: true, verifiedAt: new Date(), verifiedBy: null,
        note: `Vérifié automatiquement : registre officiel, SIREN ${reg.siren}, dirigeant = identité vérifiée.`,
        docUrl: doc.documents?.rccmDoc || null,
      };
    }
    doc.auditLog.push({
      action: auto ? "REGISTRE_AUTO_VALIDE" : "REGISTRE_A_CONTROLER", criterion: "businessLicense",
      note: controles.map((c) => `${c.ok === true ? "✓" : c.ok === false ? "✗" : "?"} ${c.libelle}`).join(" ; ").slice(0, 900),
      timestamp: new Date(),
    });
    await doc.save(); // le hook post-save réévalue le partenaire (badge)

    const nom = `${user.firstName || ""} ${user.lastName || ""}`.trim() || "Un partenaire";
    if (auto) {
      const { notifierDossier } = await import("../controllers/partnerVerificationController.js");
      await notifierDossier(userId, "Votre registre de commerce est vérifié : le badge « Entreprise vérifiée » s'affiche sur vos annonces.", "/vendor/dossier");
      // Dans l'admin seulement : l'équipe peut retirer le badge après coup.
      await notifyAdmins("kyc_submitted", "Badge « Entreprise vérifiée » attribué automatiquement",
        `${nom} (${officiel.denomination}, SIREN ${reg.siren}) : registre officiel et dirigeant concordants. Vous pouvez le retirer.`, "/admin?tab=partner_verif").catch(() => {});
    } else {
      const rouges = controles.filter((c) => c.ok === false).map((c) => c.libelle);
      await notifyAdmins("kyc_submitted", "Registre de commerce à contrôler",
        `${nom} a déposé son registre${rouges.length ? ` — à vérifier : ${rouges.join(" ; ")}` : france ? "" : " (pas de registre officiel consultable : décision de l'équipe)"}.`, "/admin?tab=partner_verif").catch(() => {});
    }
    return doc.registre.verification;
  } catch (err) {
    logger.warn("[verificationRegistre] vérification non aboutie :", err.message);
    return null;
  }
}

// Version « lancer et oublier » : ne retarde jamais la réponse au partenaire.
export const lancerVerificationRegistre = (userId) => {
  setImmediate(() => { verifierRegistre(userId).catch(() => {}); });
};
