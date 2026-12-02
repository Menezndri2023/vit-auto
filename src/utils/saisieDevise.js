// Devise de saisie des formulaires de MODIFICATION (annonce, saison, activité,
// pièce) — admin comme partenaire.
//
// Bug réel corrigé (2026-12-02, signalé par l'exploitant : « le changement de
// devise dans l'administration ne fonctionne pas ») : changer la devise d'un
// montant DÉJÀ ENREGISTRÉ réinterprétait le nombre au lieu de le convertir.
// Une berline à 19 000 USD passée en MAD devenait 19 000 MAD, soit 1 915 USD :
// prix divisé par dix, enregistré sans un mot. Désormais le montant affiché
// est converti (19 000 USD → 188 431 MAD) et le prix réel ne bouge pas.
//
// Sans devise de saisie connue (annonces anciennes), le formulaire s'ouvre
// dans la devise de l'annonce, sinon celle de son pays, sinon le dirham
// (« le Maroc d'abord ») — plus jamais en dollars par défaut.

const arrondi = (n) => Math.round(n * 100) / 100;

// Convertit un montant saisi (chaîne ou nombre) d'une devise à l'autre via le
// pivot USD. Une saisie vide ou invalide est rendue telle quelle.
export function convertirSaisie(saisie, de, vers, rateFromUSD) {
  if (saisie === "" || saisie == null || isNaN(Number(saisie)) || !de || !vers || de === vers) return saisie;
  const tauxDe = de === "USD" ? 1 : rateFromUSD(de);
  const tauxVers = vers === "USD" ? 1 : rateFromUSD(vers);
  if (!tauxDe || !tauxVers) return saisie;
  return String(arrondi((Number(saisie) / tauxDe) * tauxVers));
}

// Devise dans laquelle ouvrir un formulaire de modification.
export function deviseDeSaisie({ deviseSaisie, deviseAnnonce, pays, COUNTRIES_CONFIG } = {}) {
  return deviseSaisie
    || deviseAnnonce
    || (COUNTRIES_CONFIG || []).find((c) => c.code === pays)?.currency
    || "MAD";
}

// Montant à afficher à l'ouverture : le montant exact saisi s'il existe (dans
// sa devise d'origine, l'USD si elle n'a pas été notée), sinon le prix stocké
// en USD — converti dans la devise d'ouverture.
export function montantDeSaisie({ saisi, usd, deviseSaisie, devise, rateFromUSD }) {
  if (saisi != null && saisi !== "") return convertirSaisie(String(saisi), deviseSaisie || "USD", devise, rateFromUSD);
  if (usd == null || usd === "" || Number(usd) === 0) return usd ? String(usd) : "";
  return convertirSaisie(String(usd), "USD", devise, rateFromUSD);
}
