// ── Comptes de test : résolution et exclusion des surfaces publiques ───────
//
// Ces comptes restent PLEINEMENT fonctionnels — ils resservent à d'autres
// tests. Ils ne doivent simplement apparaître nulle part côté visiteur.
//
// Deux sources, réunies ici : le drapeau `User.isTestAccount`, posé
// explicitement (script scripts/marquerComptesDeTest.mjs), et la détection par
// domaine réservé, qui couvre d'office tout compte créé par un futur script de
// test sans qu'on ait à repasser derrière.
//
// La liste se compte en dizaines : une requête suffit, et le résultat est mis
// en cache — ce chemin est traversé par la page d'accueil et le catalogue.
import User from "../models/User.js";
import { REGEX_EMAIL_DE_TEST } from "../constants/testAccounts.js";
import { cacheGet, cacheSet } from "./catalogCache.js";
import { EMAIL_COMPTE_DEMO } from "../services/demo/annoncesDemo.js";

const CLE_CACHE = "comptes-de-test";
const TTL_MS = 5 * 60 * 1000;

export const CLAUSE_COMPTE_DE_TEST = {
  $or: [{ isTestAccount: true }, { email: REGEX_EMAIL_DE_TEST }],
};

// Statistiques de l'administration (29/12/2026) : ni les comptes de test, ni le
// compte de démonstration (demonstration@vit-auto.com). Celui-ci n'est PAS un
// compte de test — ses annonces de démonstration doivent rester visibles du
// public — mais ce n'est pas un partenaire : il était compté parmi les
// partenaires réels et « activés » de la Direction.
export const CLAUSE_HORS_STATISTIQUES = { $nor: [CLAUSE_COMPTE_DE_TEST, { email: EMAIL_COMPTE_DEMO }] };

export async function idsComptesDeTest() {
  const enCache = cacheGet(CLE_CACHE);
  if (enCache) return enCache;
  const ids = (await User.find(CLAUSE_COMPTE_DE_TEST).limit(0).select("_id").lean()).map((u) => u._id);
  cacheSet(CLE_CACHE, ids, TTL_MS);
  return ids;
}

// ── Loueurs injoignables (décision de l'exploitant du 2026-12-08) ─────────
//
// Un partenaire NON vérifié qui ne s'est jamais connecté, ou qui n'a laissé
// aucun numéro, ne peut pas répondre à une demande : ses annonces publiques
// promettaient un service que personne n'assurait. On les MASQUE des surfaces
// publiques — rien n'est supprimé ni modifié en base, l'administrateur les voit
// toujours, et elles reviennent d'elles-mêmes (au plus tard à l'expiration du
// cache) dès que le loueur se connecte ET renseigne son téléphone.
//
// Un partenaire vérifié (identité ou dossier validé) n'est jamais masqué par
// cette règle : sa vérification prouve qu'il a déjà été joint.
//
// Le compte de démonstration de VIT AUTO est exclu : il ne se connecte jamais
// et n'a pas de téléphone par construction, et ses annonces (`demo: true`,
// jamais réservables) ont déjà leur propre règle d'affichage —
// services/demo/annoncesDemo.js. Sans cette exclusion, 55 des 61 annonces
// masquées en production étaient ces démonstrations (mesure du 2026-12-08).
export const CLAUSE_PARTENAIRE_INJOIGNABLE = {
  role: "partenaire",
  isTestAccount: { $ne: true },
  email: { $ne: EMAIL_COMPTE_DEMO },
  kycStatus: { $ne: "VERIFIE" },
  "validationPartenaire.statut": { $ne: "valide" },
  $or: [{ lastLogin: null }, { phone: null }, { phone: "" }],
};

const CLE_CACHE_INJOIGNABLES = "partenaires-injoignables";

export async function idsPartenairesInjoignables() {
  const enCache = cacheGet(CLE_CACHE_INJOIGNABLES);
  if (enCache) return enCache;
  const ids = (await User.find(CLAUSE_PARTENAIRE_INJOIGNABLE).limit(0).select("_id").lean()).map((u) => u._id);
  cacheSet(CLE_CACHE_INJOIGNABLES, ids, TTL_MS);
  return ids;
}

// Clause à ajouter à un filtre PUBLIC portant sur un champ « propriétaire » :
// exclut les comptes de test et les loueurs injoignables. Renvoie `null` quand
// il n'y a personne à exclure — l'appelant évite alors d'ajouter une condition
// inutile à sa requête. Les statistiques internes (Direction, suivi
// commercial) utilisent `idsComptesDeTest` seul : un loueur injoignable reste
// un partenaire à relancer, pas un compte à ignorer.
export async function clauseHorsComptesDeTest(champ = "owner") {
  const [test, injoignables] = await Promise.all([idsComptesDeTest(), idsPartenairesInjoignables()]);
  const ids = [...test, ...injoignables];
  return ids.length ? { [champ]: { $nin: ids } } : null;
}
