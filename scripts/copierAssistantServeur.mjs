// Copie la base de l'assistant du site (moteur + connaissances, fichiers purs
// sans dépendance) dans le serveur, qui est déployé seul (Docker, contexte
// server/) : le robot WhatsApp y puise ses réponses gratuites (25/12/2026).
// À relancer après toute modification de la base :  npm run assistant:copier
// Le test server/tests/assistantSiteMiroir.test.js échoue si on l'oublie.
import { copyFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
for (const f of ["moteur.js", "connaissances.js"]) {
  copyFileSync(path.join(racine, "src/components/Chat/assistant", f), path.join(racine, "server/services/assistantSite", f));
  console.log(`copié : ${f}`);
}
