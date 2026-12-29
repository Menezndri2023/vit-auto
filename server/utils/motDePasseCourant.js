// ── Mots de passe trop courants (durcissement du 2026-12-29) ─────────────────
// Les attaques par force brute commencent TOUJOURS par les mêmes listes :
// « 12345678 », « password », « azerty123 »… Un mot de passe de 8 caractères
// pris dans ces listes tombe en quelques essais, quel que soit le hachage.
// Refusé à la création, au changement et à la réinitialisation ; un mot de
// passe existant n'est jamais bloqué à la connexion.

const COURANTS = new Set([
  "12345678", "123456789", "1234567890", "0123456789", "87654321", "11111111", "00000000",
  "12341234", "11223344", "123123123", "12121212", "1q2w3e4r", "1q2w3e4r5t", "q1w2e3r4",
  "password", "password1", "password12", "password123", "passw0rd", "p@ssw0rd", "p@ssword",
  "motdepasse", "motdepasse1", "motdepasse123", "mot2passe", "azerty", "azertyui", "azertyuiop",
  "azerty12", "azerty123", "azerty1234", "qwerty12", "qwerty123", "qwertyui", "qwertyuiop",
  "abcd1234", "abc12345", "abcdefgh", "aaaaaaaa", "iloveyou", "jetaime1", "jetaime123",
  "soleil123", "bonjour1", "bonjour123", "doudou123", "loulou123", "chocolat", "football",
  "marseille", "marrakech", "casablanca", "maroc123", "morocco1", "maroc2024", "maroc2025",
  "maroc2026", "admin123", "admin1234", "administrateur", "welcome1", "welcome123",
  "sunshine", "princess", "baseball", "superman", "letmein1", "trustno1", "dragon12",
  "monkey12", "master12", "starwars", "whatever", "freedom1", "computer", "internet",
  "vitauto", "vitauto1", "vitauto123", "vit-auto", "vitauto2026", "voiture1", "voiture123",
]);

/** true si le mot de passe figure parmi les plus courants ou n'est qu'une répétition. */
export function motDePasseTropCourant(motDePasse) {
  const m = String(motDePasse || "").trim().toLowerCase();
  if (!m) return false;
  if (COURANTS.has(m)) return true;
  if (/^(.)\1+$/.test(m)) return true;                       // « aaaaaaaa », « 99999999 »
  if (/^(?:0123456789|1234567890|9876543210)/.test(m) && m.length <= 12) return true;
  return false;
}

export const MESSAGE_MOT_DE_PASSE_COURANT =
  "Ce mot de passe est trop courant : les pirates l'essaient en premier. Choisissez-en un autre (une phrase ou un mélange de mots et de chiffres).";
