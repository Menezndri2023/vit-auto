// Compare une base restaurée au manifeste de la sauvegarde : mêmes collections,
// même nombre de documents dans chacune. Code de sortie 1 à la moindre
// différence. N'affiche que des totaux (journaux GitHub publics).
//
// Usage : node comparerRestauration.mjs <manifeste.json> <uri> <base restaurée>
// Le pilote `mongodb` est cherché dans OUTILS_NODE (dossier contenant
// node_modules/mongodb), à défaut dans le dossier courant.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const [manifesteFichier, uri, base] = process.argv.slice(2);
if (!manifesteFichier || !uri || !base) {
  console.error("usage : comparerRestauration.mjs <manifeste.json> <uri> <base>");
  process.exit(2);
}
const require = createRequire(path.join(process.env.OUTILS_NODE || process.cwd(), "noop.js"));
const { MongoClient } = require("mongodb");

const manifeste = JSON.parse(fs.readFileSync(manifesteFichier, "utf8"));
const attendu = manifeste.collections || {};
const client = new MongoClient(uri);
await client.connect();
try {
  const db = client.db(base);
  const ecarts = [];
  let total = 0;
  for (const [nom, n] of Object.entries(attendu)) {
    const trouve = await db.collection(nom).countDocuments();
    total += trouve;
    if (trouve !== n) ecarts.push(`${nom} : ${trouve} au lieu de ${n}`);
  }
  const presentes = (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name);
  for (const nom of presentes) if (!(nom in attendu) && !nom.startsWith("system.")) ecarts.push(`${nom} : collection en trop`);

  if (Object.keys(attendu).length === 0 || total === 0) {
    console.error("✗ restauration vide — rien n'a été vérifié");
    process.exit(1);
  }
  if (ecarts.length) {
    // Écarts détaillés sur la sortie d'erreur seulement en local ; sur GitHub
    // (CI=true), on n'en donne que le nombre.
    console.error(`✗ ${ecarts.length} écart(s) entre la restauration et la sauvegarde`);
    if (!process.env.CI) ecarts.forEach((e) => console.error("  - " + e));
    process.exit(1);
  }
  console.log(`✓ restauration vérifiée : ${Object.keys(attendu).length} collections, tous les effectifs identiques`);
} finally {
  await client.close();
}
