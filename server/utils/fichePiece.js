// Fiche pièce complète (exploitant, 2026-12-13) : compatibilité, garantie,
// retour/échange et état détaillé (occasion, reconditionnée) OBLIGATOIRES et
// affichés à l'acheteur. Même principe que utils/ficheActivite.js.
//
// `exiger` : le formulaire actuel envoie `fichePiece: 2` et doit tout
// renseigner. L'application mobile installée (ancien format) et l'import CSV
// continuent de publier : leurs valeurs sont seulement contrôlées si présentes.
// `existant` : la pièce déjà enregistrée (modification) — une valeur absente de
// la requête est lue sur elle, pour ne pas exiger de tout renvoyer.

import { ligne, textes } from "./bonASavoir.js";

export const VERSION_FICHE_PIECE = 2;

const vide = (v) => v === undefined || v === null || v === "";
const booleen = (v) => (v === true || v === "true" ? true : v === false || v === "false" ? false : null);
const texte = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/**
 * @returns {{ champs: object, erreurs: string[] }}
 */
export function normaliserFichePiece(body = {}, { exiger = false, existant = null } = {}) {
  const champs = {};
  const erreurs = [];
  const present = (k) => body[k] !== undefined;
  const valeur = (k) => (k in champs ? champs[k] : existant?.[k]);

  // ── Garantie (mois, 0 = sans garantie) ──
  if (present("garantieMois")) {
    if (vide(body.garantieMois)) champs.garantieMois = null;
    else {
      const n = Math.round(Number(body.garantieMois));
      if (!Number.isFinite(n) || n < 0 || n > 120) erreurs.push("Garantie : entre 0 (sans garantie) et 120 mois.");
      else champs.garantieMois = n;
    }
  }
  if (exiger && valeur("garantieMois") == null) erreurs.push("Indiquez la garantie en mois (0 si sans garantie).");

  // ── Retour / échange ──
  if (present("retourAccepte")) champs.retourAccepte = booleen(body.retourAccepte);
  if (present("retourJours")) {
    if (vide(body.retourJours)) champs.retourJours = null;
    else {
      const n = Math.round(Number(body.retourJours));
      if (!Number.isFinite(n) || n < 1 || n > 90) erreurs.push("Délai de retour : entre 1 et 90 jours après réception.");
      else champs.retourJours = n;
    }
  }
  if (champs.retourAccepte === false) champs.retourJours = null;
  if (exiger) {
    if (valeur("retourAccepte") == null) erreurs.push("Précisez si vous acceptez le retour ou l'échange.");
    else if (valeur("retourAccepte") === true && valeur("retourJours") == null) erreurs.push("Indiquez sous combien de jours le retour est accepté.");
  }

  // ── État détaillé (occasion, reconditionnée) ──
  if (present("etatTeste")) champs.etatTeste = booleen(body.etatTeste);
  if (present("etatRemarque")) champs.etatRemarque = texte(body.etatRemarque, 200) || null;
  const condition = body.condition ?? existant?.condition ?? "neuf";
  if (condition === "neuf") { champs.etatTeste = null; champs.etatRemarque = null; }
  else if (exiger && valeur("etatTeste") == null) erreurs.push("Pièce d'occasion ou reconditionnée : précisez si elle a été testée et fonctionne.");

  // ── Compatibilité : référence OU au moins un véhicule ──
  if (exiger) {
    const ref = present("reference") ? texte(body.reference, 80) : (existant?.reference || "");
    const liste = present("compatibility") ? (Array.isArray(body.compatibility) ? body.compatibility : []) : (existant?.compatibility || []);
    const libre = present("compatibilityText") ? texte(body.compatibilityText, 500) : (existant?.compatibilityText || "");
    const vehicule = liste.some((c) => c && String(c.marque || "").trim()) || libre.length >= 3;
    if (!ref && !vehicule) erreurs.push("Indiquez la référence (OEM / constructeur) ou au moins un véhicule compatible.");
  }

  return { champs, erreurs };
}

/** Lignes « Bon à savoir » de la fiche pièce (texte français + code traduisible). */
export function lignesFichePiece(p) {
  if (!p) return [];
  const l = [];
  if (p.garantieMois === 0) l.push(ligne("piece.sansGarantie", null, "Sans garantie"));
  else if (p.garantieMois > 0) l.push(ligne("piece.garantie", { n: p.garantieMois }, `Garantie : ${p.garantieMois} mois`));
  if (p.retourAccepte === true) l.push(ligne("piece.retour", { n: p.retourJours }, `Retour ou échange accepté sous ${p.retourJours} jours après réception`));
  else if (p.retourAccepte === false) l.push(ligne("piece.sansRetour", null, "Ni retour ni échange"));
  if (p.condition && p.condition !== "neuf") {
    if (p.etatTeste === true) l.push(ligne("piece.teste", null, "Pièce testée, fonctionnelle"));
    else if (p.etatTeste === false) l.push(ligne("piece.nonTeste", null, "Pièce non testée"));
    if (p.etatRemarque) l.push(ligne("piece.etat", { texte: p.etatRemarque }, `État : ${p.etatRemarque}`));
  }
  return l;
}

/** Lignes « Bon à savoir » de la fiche pièce, mêmes libellés partout. */
export const resumeFichePiece = (p) => textes(lignesFichePiece(p));
