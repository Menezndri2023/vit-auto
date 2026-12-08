import { beforeAll, afterAll, afterEach } from "vitest";
// Même plafond global qu'en production (premier import, avant tout modèle).
import "../utils/plafondRequetes.js";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { cacheClear } from "../utils/catalogCache.js";

// Positionné avant toute connexion/appel — FIELD_ENCRYPTION_KEY est lue de
// façon paresseuse par server/utils/fieldEncryption.js (KYC), pas besoin
// qu'elle soit valide en prod, juste présente et au bon format ici.
process.env.FIELD_ENCRYPTION_KEY ||= "d31b4c3c30b59f3cc420e6d16a5429f3ecf6fdfbbb09e5b1fb95809d5a92e0c6";
process.env.JWT_SECRET ||= "test-jwt-secret";
process.env.REFRESH_TOKEN_SECRET ||= "test-refresh-token-secret";
process.env.NODE_ENV ||= "test";
// Paiements OUVERTS par défaut dans les tests : la quasi-totalité de la suite
// exerce le parcours d'achat complet (abonnements, mises en avant), qui n'a de
// sens qu'ouvert. En production le défaut est l'inverse — fermé — et c'est
// tests/paymentsDisabled.test.js qui couvre explicitement cet état, en posant
// la variable à "false" puis en rechargeant le module.
process.env.PAYMENTS_ENABLED ||= "true";
// Même logique pour le séquestre Import/Export, FERMÉ en production depuis le
// 2026-10-30 : les tests de l'ancien flux restent exécutables ; l'état fermé
// est couvert par tests/sequestreSuspendu.test.js (etatSequestre.actif = false).
process.env.IE_ESCROW_ENABLED ||= "true";
// Encaissement pour compte de tiers, FERMÉ en production depuis le 2026-10-31 :
// les tests du parcours de paiement en ligne restent exécutables ; l'état
// fermé est couvert par tests/encaissementTiers.test.js.
process.env.ENCAISSEMENT_TIERS_AUTORISE ||= "true";
// Outils d'abonnement rouverts à tous jusqu'au 31/03/2027 (décision du
// 2026-12-08) : la suite continue d'exercer l'état VERROUILLÉ qui reprendra
// ensuite. La date de production est vérifiée par tests/planOutils.test.js.
process.env.FIN_IMMUNITE_OUTILS ||= "2026-09-27T00:00:00Z";

// Un test qui importe server.js (voir tests/http.*.test.js) déclenche
// dotenv.config(), qui charge server/.env — dotenv ne réécrit jamais une
// variable déjà définie, donc les variables ci-dessus restent protégées, mais
// tout le reste (clés Stripe/Resend/Redis/Sentry réelles) serait chargé tel
// quel si présent dans le .env local du développeur. On bloque explicitement
// ces variables à vide pour qu'aucun test n'appelle jamais un vrai service
// externe, même par accident.
for (const key of ["SMTP_HOST", "SMTP_USER", "SMTP_PASS", "RESEND_API_KEY", "STRIPE_SECRET_KEY", "REDIS_URL", "SENTRY_DSN", "TWILIO_ACCOUNT_SID", "WHATSAPP_TOKEN", "IMAGEKIT_PUBLIC_KEY", "ANTHROPIC_API_KEY"]) {
  process.env[key] = "";
}

let mongod;

// Replica set à un seul membre (pas un simple MongoMemoryServer standalone) :
// bookingController.createBooking utilise mongoose.startSession()/withTransaction()
// pour empêcher un double-booking en cas de requêtes concurrentes — les
// transactions MongoDB exigent un replica set, une instance standalone les
// rejette ("Transaction numbers are only allowed on a replica set member").
beforeAll(async () => {
  mongod = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  process.env.MONGO_URI = mongod.getUri();
  await mongoose.connect(process.env.MONGO_URI);
}, 60000);

// Isolation entre tests — base vidée après chaque test plutôt qu'après chaque
// fichier, pour qu'un test ne dépende jamais de l'état laissé par un autre.
afterEach(async () => {
  await mongoose.connection.dropDatabase();
  // Le cache catalogue vit en MÉMOIRE du processus : il survivait au vidage de
  // la base, et un test suivant recevait des identifiants pointant vers des
  // documents détruits — donc une liste vide, sans rapport avec le code testé.
  // Deux fichiers le contournaient déjà par un `beforeEach(cacheClear)` de leur
  // côté ; le faire ici couvre tous les tests, y compris ceux à écrire. Un
  // cache qui survit à ses données est périmé par construction.
  cacheClear();
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});
