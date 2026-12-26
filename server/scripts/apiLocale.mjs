/**
 * API LOCALE POUR LA GARDE AVANT PUSH — aucune dépendance à la production.
 *
 * POURQUOI
 * La garde (`.githooks/pre-push`) exerçait le paquet construit contre l'API
 * de PRODUCTION. Deux défauts constatés le 2026-09-12 :
 *   • le limiteur du catalogue (200 requêtes / 5 min / IP) prend deux
 *     vérifications rapprochées pour du trafic abusif → 429 signalés comme
 *     anomalies, push refusé à tort ;
 *   • un push qui AJOUTE des routes serveur voit des 404 tant que Render n'a
 *     pas redéployé — il fallait pousser en deux fois, serveur puis front.
 * Et, plus fondamental : une vérification ne devrait jamais dépendre de l'état
 * d'un service distant, ni se connecter avec le vrai compte administrateur.
 *
 * CE QUE FAIT CE SCRIPT
 *   1. démarre un MongoDB en mémoire (replica set à un membre, comme les tests :
 *      les transactions des réservations l'exigent) ;
 *   2. y sème un jeu de données MINIMAL mais suffisant pour que chaque écran ait
 *      quelque chose à afficher — un administrateur aux identifiants connus,
 *      deux partenaires, des annonces avec de vraies photos publiques du CDN,
 *      des activités, un client avec une pièce d'identité en attente ;
 *   3. lance `node server.js` en processus enfant, tous les services externes
 *      (Redis, Resend, Stripe, Sentry, Twilio, ImageKit…) désactivés ;
 *   4. attend /api/health, écrit « prêt », et vit jusqu'au SIGTERM.
 *
 * Usage :  node server/scripts/apiLocale.mjs        (port 5001 par défaut)
 *          PORT_API=5002 node server/scripts/apiLocale.mjs
 *
 * Identifiants de l'administrateur semé (fixes, connus, SANS valeur en dehors
 * de cette base jetable) : voir ADMIN ci-dessous — la garde les utilise, elle
 * n'a plus besoin du mot de passe de l'administrateur de production.
 */
import { spawn } from "child_process";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { MongoMemoryReplSet } from "mongodb-memory-server";

const __dirname = dirname(fileURLToPath(import.meta.url));
const RACINE_SERVEUR = join(__dirname, "..");
const PORT = Number(process.env.PORT_API || 5001);

export const ADMIN = { email: "admin@vitauto-fixtures.fr", password: "Verification-Locale-2026!" };
// Même mot de passe pour le premier partenaire et le client semés : les
// parcours critiques (scripts/parcoursCritiques.mjs) se connectent avec.
export const MOT_DE_PASSE_SEME = ADMIN.password;

// ── Environnement : rien de réel, tout de vérifiable ──────────────────────
const ENV = {
  ...process.env,
  // "test" : c'est l'environnement de toute la suite serveur — limiteurs de
  // débit désactivés (toutes les requêtes viennent de 127.0.0.1 via le relais),
  // aucun service externe, aucun envoi.
  NODE_ENV: "test",
  PORT: String(PORT),
  JWT_SECRET: "verification-locale-jwt-secret-suffisamment-long-pour-passer-le-controle-de-longueur-64",
  REFRESH_TOKEN_SECRET: "verification-locale-refresh-secret-suffisamment-long-pour-le-controle-64-caracteres",
  FIELD_ENCRYPTION_KEY: "d31b4c3c30b59f3cc420e6d16a5429f3ecf6fdfbbb09e5b1fb95809d5a92e0c6",
  PAYMENTS_ENABLED: "true",
  APP_URL: "https://vit-auto.com",
  CLIENT_URL: "https://vit-auto.com",
  // CORS : le relais du serveur de vérification se présente avec l'origine du
  // site (voir servirAvecCsp.mjs) — la même allowlist qu'en production.
  FRONTEND_URL: "https://vit-auto.com",
};
for (const k of ["SMTP_HOST", "SMTP_USER", "SMTP_PASS", "RESEND_API_KEY", "STRIPE_SECRET_KEY", "REDIS_URL", "SENTRY_DSN",
  "TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "WHATSAPP_TOKEN", "IMAGEKIT_PUBLIC_KEY", "IMAGEKIT_PRIVATE_KEY", "ANTHROPIC_API_KEY",
  "GOOGLE_OAUTH_CLIENT_ID", "FCM_SERVICE_ACCOUNT"]) ENV[k] = "";

// Photos PUBLIQUES du CDN de production : le navigateur de la garde les charge
// depuis ImageKit, pas depuis l'API — aucun appel à la production.
const PHOTOS = [
  "https://ik.imagekit.io/vitauto/vit-auto/vehicles/horent/volkswagentouareg_jWzk7LvCY.jpg",
  "https://ik.imagekit.io/vitauto/vit-auto/vehicles/horent/kiacarens_WM0LwPtgt.jpg",
];
const PHOTOS_LOISIRS = [
  "https://ik.imagekit.io/vitauto/vit-auto/activities/nemo_diving_02_3UoNSpc5c.webp",
  "https://ik.imagekit.io/vitauto/vit-auto/activities/nemo_diving_20_qIi7RxaMW.webp",
];

async function semer(uri) {
  process.env.MONGO_URI = uri;
  // Pays des données semées (voir controllers/geoController.js).
  process.env.GEO_PAYS_LOCAL = process.env.GEO_PAYS_LOCAL || "MA";
  Object.assign(process.env, { JWT_SECRET: ENV.JWT_SECRET, REFRESH_TOKEN_SECRET: ENV.REFRESH_TOKEN_SECRET, FIELD_ENCRYPTION_KEY: ENV.FIELD_ENCRYPTION_KEY });
  await mongoose.connect(uri);
  const { createUser, createVehicleDoc, createActivityDoc, makeTestPartnerBusiness, donnerPalier, rendreFondateur } = await import("../tests/helpers/fixtures.js");

  const admin = await createUser({ role: "admin", email: ADMIN.email, password: await bcrypt.hash(ADMIN.password, 10),
    emailVerified: true, firstName: "Admin", lastName: "Vérification", adminScope: ["super_admin"], country: "MA" });

  // Un administrateur par poste restreint (gouvernance du 30/11), pour
  // scripts/parcoursPostes.mjs : poste-<clé>@vitauto-fixtures.fr.
  const { ADMIN_POSTES } = await import("../constants/adminScopes.js");
  for (const [cle, poste] of Object.entries(ADMIN_POSTES)) {
    if (cle === "direction") continue;
    await createUser({ role: "admin", email: `poste-${cle}@vitauto-fixtures.fr`, password: await bcrypt.hash(MOT_DE_PASSE_SEME, 10),
      emailVerified: true, firstName: "Poste", lastName: poste.label, adminScope: poste.scopes, country: "MA" });
  }

  const partenaires = [];
  for (const [i, nom] of ["Atlas Location", "Médina Cars"].entries()) {
    const p = await createUser({ role: "partenaire", email: `partenaire${i + 1}@vitauto-fixtures.fr`, emailVerified: true, phoneVerified: true,
      password: await bcrypt.hash(MOT_DE_PASSE_SEME, 10), phone: `+21260000010${i + 1}`,
      firstName: nom, lastName: "SARL", country: "MA", kycStatus: "VERIFIE", isFounder: true });
    try { await makeTestPartnerBusiness(p._id, { companyName: nom }); } catch { /* signature différente : sans entité */ }
    partenaires.push(p);
  }
  // Prestataire de loisirs dédié (2026-12-11) : la garde publie une activité
  // avec ce compte, qu'aucun autre script ne modifie — les partenaires n°1/n°2
  // se voient déclarer des secteurs (Location, Export…) par parcoursServices
  // et ne couvrent alors plus les loisirs (SECTEUR_REQUIS).
  {
    const p = await createUser({ role: "partenaire", email: "partenaire-loisirs@vitauto-fixtures.fr", emailVerified: true, phoneVerified: true,
      password: await bcrypt.hash(MOT_DE_PASSE_SEME, 10), phone: "+212600000109", partnerActivity: "loisirs",
      firstName: "Agadir Jet", lastName: "SARL", country: "MA", kycStatus: "VERIFIE", isFounder: true,
      // SARL dont les pièces sont réunies (registre + représentant) : validée,
      // elle publie — sans quoi scripts/parcoursOutils.mjs ne peut vérifier
      // les outils Loisirs (refus « vérification partenaire », 2026-12-16).
      validationPartenaire: { statut: "valide" } });
    try { await makeTestPartnerBusiness(p._id, { companyName: "Agadir Jet" }); } catch { /* signature différente : sans entité */ }
  }

  // Chauffeur particulier dédié (2026-12-12) : simulation du pôle Chauffeur
  // (publication de la fiche → validation admin → réservation client), sur un
  // compte qu'aucun autre parcours de la garde ne modifie.
  await createUser({ role: "partenaire", email: "partenaire-chauffeur@vitauto-fixtures.fr", emailVerified: true, phoneVerified: true,
    password: await bcrypt.hash(MOT_DE_PASSE_SEME, 10), phone: "+212600000110", firstName: "Youssef", lastName: "Chauffeur",
    country: "MA", sellerType: "particulier", entityType: "particulier", partnerActivity: "chauffeur", kycStatus: "VERIFIE" });

  // Loueur dédié (2026-12-12) : simulation du pôle Location (fiche complète,
  // livraison au choix du loueur, réservation), compte qu'aucun autre parcours ne modifie.
  await createUser({ role: "partenaire", email: "partenaire-location@vitauto-fixtures.fr", emailVerified: true, phoneVerified: true,
    password: await bcrypt.hash(MOT_DE_PASSE_SEME, 10), phone: "+212600000111", firstName: "Karim", lastName: "Loueur",
    country: "MA", sellerType: "particulier", entityType: "particulier", partnerActivity: "loueur", kycStatus: "VERIFIE", isFounder: true });

  // Vendeur dédié (2026-12-12) : simulation du pôle Vente (fiche complète,
  // créneaux d'essai du vendeur), compte qu'aucun autre parcours ne modifie.
  await createUser({ role: "partenaire", email: "partenaire-vente@vitauto-fixtures.fr", emailVerified: true, phoneVerified: true,
    password: await bcrypt.hash(MOT_DE_PASSE_SEME, 10), phone: "+212600000112", firstName: "Nadia", lastName: "Vendeuse",
    country: "MA", sellerType: "particulier", entityType: "particulier", partnerActivity: "vendeur", kycStatus: "VERIFIE", isFounder: true });

  // Vendeur de pièces dédié (2026-12-13) : simulation du pôle Pièces (fiche
  // complète, annulation avant expédition), compte qu'aucun autre parcours ne modifie.
  await createUser({ role: "partenaire", email: "partenaire-pieces-ma@vitauto-fixtures.fr", emailVerified: true, phoneVerified: true,
    password: await bcrypt.hash(MOT_DE_PASSE_SEME, 10), phone: "+212600000113", firstName: "Hamid", lastName: "Pièces",
    country: "MA", sellerType: "particulier", entityType: "particulier", partnerActivity: "pieces", kycStatus: "VERIFIE", isFounder: true });

  // Exportateur dédié (2026-12-13) : simulation du pôle Import-export (fiche
  // complète, publication directe, achat direct transmis sans validation admin).
  await createUser({ role: "partenaire", email: "partenaire-export@vitauto-fixtures.fr", emailVerified: true, phoneVerified: true,
    password: await bcrypt.hash(MOT_DE_PASSE_SEME, 10), phone: "+971500000114", firstName: "Karim", lastName: "Export",
    country: "AE", sellerType: "particulier", entityType: "particulier", partnerActivity: "exportateur", kycStatus: "VERIFIE", isFounder: true });

  // Scénario de l'incident du 2026-10-05 : partenaire « pièces » particulier,
  // Côte d'Ivoire, identité envoyée et EN EXAMEN — sa publication doit être
  // refusée avec un encadré explicatif (pas une redirection muette), et le
  // refus doit apparaître dans Admin → Santé système (veille de maintenance).
  await createUser({ role: "partenaire", email: "partenaire-pieces@vitauto-fixtures.fr", emailVerified: true, phoneVerified: true,
    password: await bcrypt.hash(MOT_DE_PASSE_SEME, 10), phone: "+2250700000301", firstName: "Pièces", lastName: "En examen",
    country: "CI", sellerType: "particulier", partnerActivity: "pieces", kycStatus: "A_REVOIR_MANUELLEMENT", kycSubmittedAt: new Date() });

  // ── Droits réels sur les outils (2026-09-27) ────────────────────────────
  //
  // ⚠️ `isFounder: true` ci-dessus ne donnait AUCUN droit : `fondateurActif`
  // lit un dossier PartnerOnboarding signé, pas ce champ de User. Tant que
  // l'immunité de lancement couvrait les outils, personne ne s'en apercevait —
  // le balayage navigateur passait par la date, pas par le palier. Le verrou
  // devenu actif, le parcours PMS a été refusé en 403 et la garde a bloqué le
  // push : elle a fait exactement son travail.
  //
  // Les deux partenaires représentent désormais les DEUX chemins d'accès, pour
  // que le balayage exerce l'un et l'autre :
  //  · partenaire1 — abonnement Business réel, le chemin normal (plan → outil) ;
  //  · partenaire2 — Partenaire Fondateur réel, le passe-droit de l'offre signée.
  await donnerPalier(partenaires[0], "business");
  await rendreFondateur(partenaires[1]);

  const modeles = [["Toyota", "Corolla"], ["Dacia", "Duster"], ["Renault", "Clio"], ["Hyundai", "Tucson"],
    ["Kia", "Sportage"], ["Peugeot", "208"], ["Volkswagen", "Touareg"], ["Mercedes", "Classe C"]];
  const vehicules = [];
  for (const [i, [marque, modele]] of modeles.entries()) {
    vehicules.push(await createVehicleDoc({
      owner: partenaires[i % 2]._id, marque, modele, annee: 2020 + (i % 5), title: `${marque} ${modele} ${2020 + (i % 5)}`,
      type: i < 6 ? "location" : "vente", pricePerDay: i < 6 ? 25 + i * 5 : undefined, priceForSale: i >= 6 ? 12000 + i * 1000 : undefined,
      currency: "MAD", ville: i % 2 ? "Casablanca" : "Marrakech", country: "MA",
      images: [PHOTOS[i % 2], PHOTOS[(i + 1) % 2]], thumbnail: PHOTOS[i % 2], carburant: "Essence", transmission: "Automatique",
      featured: i < 3, description: "Véhicule de démonstration pour la vérification locale.",
    }));
  }

  // Financement (2026-12-11) : un véhicule en vente propose leasing (LOA) et
  // crédit, pour que la garde exerce la demande de financement client →
  // décision de l'admin (scripts/parcoursMetiers.mjs).
  {
    const { default: Vehicle } = await import("../models/Vehicle.js");
    const conditions = { disponible: true, apportInitial: 3000, mensualite: 450, duree: 36, tauxInteret: 7 };
    await Vehicle.updateOne({ _id: vehicules[6]._id }, { $set: { leasing: conditions, credit: conditions } });
  }

  // Demandes d'essai (vente par prospect, docs/vente-demande-essai.md) à trois
  // stades, pour que « Mes opportunités » (partenaire) et « Leads vente »
  // (admin) ne soient pas vérifiés à vide. Créées par le service lui-même :
  // historique, jalons et commission sont ceux de la production.
  const lead = await import("../services/salesLeadService.js");
  const enVente = vehicules.filter((v) => v.type === "vente");
  const dans = (j) => new Date(Date.now() + j * 86400000).toISOString().slice(0, 10);
  const demande = async (vehicle, extra = {}) => (await lead.createLead({
    vehicleId: vehicle._id.toString(), source: "SYSTEM",
    body: { firstName: "Awa", lastName: "Koné", phone: `+2126000000${extra.n || 1}`, city: "Casablanca", country: "MA",
      date: dans(3), slot: "morning", message: "Disponible le matin.", consent: true, ...extra },
  })).lead;
  // Prix ≥ 15 000 USD → niveau 2, en qualification chez VIT AUTO : le premier
  // y reste (bandeau « À qualifier »), les deux autres sont validés par l'admin.
  await demande(enVente[0], { n: 1 });
  const l2 = await demande(enVente[1], { n: 2 });
  await lead.adminQualify(l2, { actorId: admin._id, transmit: true });
  await lead.partnerAccept(l2, { actorId: partenaires[1]._id, time: "10:00", address: "Agence Médina Cars, Casablanca" });
  const l3 = await demande(enVente[0], { n: 3, firstName: "Yacine", lastName: "B." });
  await lead.adminQualify(l3, { actorId: admin._id, transmit: true });
  await lead.partnerAccept(l3, { actorId: partenaires[0]._id, time: "15:00", address: "Agence Atlas, Marrakech" });
  await lead.reportOutcome(l3, { actorId: partenaires[0]._id, testDrive: "completed", commercial: "negotiation" });
  await lead.declareSale(l3, { actorId: partenaires[0]._id, finalPrice: 17500, currency: "USD" });

  // Pôle Finance (2026-12-13) : un partenaire et un client dédiés, avec le mois
  // dernier deux locations terminées (DH et euros) et une vente confirmée au
  // registre — de quoi vérifier la facture mensuelle (une par devise, ligne
  // « vente » comprise) sans toucher aux comptes des autres parcours.
  {
    const { default: Booking } = await import("../models/Booking.js");
    const { default: CommissionLedger } = await import("../models/CommissionLedger.js");
    const pf = await createUser({ role: "partenaire", email: "partenaire-finance@vitauto-fixtures.fr", emailVerified: true, phoneVerified: true,
      password: await bcrypt.hash(MOT_DE_PASSE_SEME, 10), phone: "+212600000115", firstName: "Samir", lastName: "Finance",
      country: "MA", sellerType: "particulier", entityType: "particulier", partnerActivity: "loueur", kycStatus: "VERIFIE", isFounder: true });
    const cf = await createUser({ role: "client", email: "client-finance@vitauto-fixtures.fr", emailVerified: true, phoneVerified: true,
      password: await bcrypt.hash(MOT_DE_PASSE_SEME, 10), phone: "+212600000215", firstName: "Leïla", lastName: "Cliente", country: "MA" });
    const vf = await createVehicleDoc({ owner: pf._id, title: "Dacia Duster 2022", marque: "Dacia", modele: "Duster", annee: 2022, pricePerDay: 400, caution: 5000, currency: "MAD", country: "MA" });
    const moisDernier = new Date(); moisDernier.setDate(1); moisDernier.setMonth(moisDernier.getMonth() - 1); moisDernier.setDate(12);
    const infos = { firstName: "Leïla", lastName: "Cliente", email: "client-finance@vitauto-fixtures.fr", passportNumber: "P7654321" };
    const terminee = (devise, montantTotal, commissionAmount) => Booking.create({
      type: "location", status: "completed", client: cf._id, clientInfo: infos, vehicle: vf._id, devise, montantTotal,
      commissionAmount, commissionRate: 0.08, partnerPayout: montantTotal - commissionAmount, invoiced: false, paidAt: moisDernier,
      adminValidation: { status: "approved" },
    });
    await terminee("MAD", 2400, 192);
    await terminee("EUR", 300, 24);
    await CommissionLedger.create({
      transactionId: new mongoose.Types.ObjectId().toString(), transactionType: "sale", partnerId: pf._id,
      grossAmount: 150000, commissionRate: 2, commissionAmount: 3000, currency: "MAD", type: "platform_fee",
      status: "confirmed", confirmedAt: moisDernier, notes: "Vente simulée (pôle Finance)",
    });

    // Pôle Litiges (2026-12-13) : une location à contester depuis l'écran du
    // client (échéance de 72 h), et une réclamation ouverte il y a 4 jours,
    // restée sans réponse — relancée ici par le vrai code de relance.
    const enAttente = (extra = {}) => Booking.create({
      type: "location", status: "waiting_client_validation", client: cf._id, clientInfo: infos, vehicle: vf._id, devise: "MAD",
      montantTotal: 800, commissionAmount: 64, commissionRate: 0.08, partnerPayout: 736, adminValidation: { status: "approved" },
      location: { startDate: new Date(Date.now() - 5 * 864e5), endDate: new Date(Date.now() - 3 * 864e5), days: 2 }, ...extra,
    });
    await enAttente();
    const { default: Litige } = await import("../models/Litige.js");
    const { relancerLitigesEchus } = await import("../services/litigeRelances.js");
    const ilYA4j = new Date(Date.now() - 4 * 864e5);
    const ancienne = await enAttente({ clientValidation: { validatedAt: null, disputedAt: ilYA4j, disputeReason: "Rétroviseur cassé constaté à la prise du véhicule." } });
    await Litige.create({
      reference: "VA-LIT-2026-000901", transaction: { type: "reservation", id: ancienne._id }, ouvertPar: cf._id, partieOuvrante: "acheteur",
      motif: "endommage", description: "Rétroviseur cassé constaté à la prise du véhicule.", ouvertLe: ilYA4j,
      echeanceReponse: new Date(ilYA4j.getTime() + 72 * 3600 * 1000),
    });
    await relancerLitigesEchus();
  }

  // Futur Fondateur (lot 5, 25/12/2026) : partenaire vérifié (identité +
  // validation), pas encore Fondateur — scripts/parcoursMetiers.mjs signe
  // l'offre sur téléphone avec ce compte, qu'aucun autre script ne modifie.
  await createUser({ role: "partenaire", email: "partenaire-futur-fondateur@vitauto-fixtures.fr", emailVerified: true, phoneVerified: true,
    password: await bcrypt.hash(MOT_DE_PASSE_SEME, 10), phone: "+212600000118", firstName: "Salma", lastName: "Fondatrice",
    country: "MA", sellerType: "particulier", entityType: "particulier", partnerActivity: "loueur", kycStatus: "VERIFIE",
    validationPartenaire: { statut: "valide", mode: "auto", valideLe: new Date() } });

  // Identité exigée de tous (2026-12-13) : le cas réel de la production — un
  // chauffeur validé avant la règle, sans vérification d'identité. Il reste
  // validé et actif ; son espace et son dossier affichent la pièce demandée.
  await createUser({ role: "partenaire", email: "partenaire-demande@vitauto-fixtures.fr", emailVerified: true, phoneVerified: true,
    password: await bcrypt.hash(MOT_DE_PASSE_SEME, 10), phone: "+212600000117", firstName: "Omar", lastName: "Demande",
    country: "MA", sellerType: "particulier", entityType: "particulier", partnerActivity: "chauffeur",
    validationPartenaire: { statut: "valide", mode: "auto", valideLe: new Date() } });

  // Dossier partenaire unique (2026-12-13) : un chauffeur particulier dont les
  // pièces sont éparpillées comme dans le cas réel du 12/12 — passeport dans
  // le dossier de l'Offre, permis (ancienne pièce base64) et CV (PDF base64)
  // sur sa fiche chauffeur, aucune vérification d'identité.
  {
    const { default: PartnerOnboarding } = await import("../models/PartnerOnboarding.js");
    const { createDriverDoc: fiche } = await import("../tests/helpers/fixtures.js");
    const pc = await createUser({ role: "partenaire", email: "partenaire-dossier@vitauto-fixtures.fr", emailVerified: true,
      password: await bcrypt.hash(MOT_DE_PASSE_SEME, 10), phone: "+212600000116", firstName: "Isaac", lastName: "Dossier",
      country: "MA", sellerType: "particulier", entityType: "particulier", partnerActivity: "chauffeur", kycStatus: "EN_ATTENTE" });
    await PartnerOnboarding.create({ userId: pc._id, status: "soumis", legalEntityType: "particulier", referenceNumber: "VA-FP-LOCAL-001",
      individualDoc: { type: "passeport", file: PHOTOS[0] } });
    const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    const PDF = "data:application/pdf;base64," + Buffer.from("%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 144]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n").toString("base64");
    await fiche({ owner: pc._id, status: "pending", firstName: "Isaac", lastName: "Dossier", title: "Chauffeur privé — Casablanca",
      zone: "Casablanca", ville: "Casablanca", country: "MA", currency: "MAD", cv: PDF,
      // Photo réelle : celle des fixtures (cdn.example.test) ne se résout pas
      // et le balayage du hook la signale comme requête en échec.
      profilePhoto: PHOTOS[1], images: [PHOTOS[1]],
      licenseDocument: { frontImage: PNG, backImage: PNG } });
  }

  for (let i = 0; i < 4; i++) {
    await createActivityDoc({ owner: partenaires[i % 2]._id, activityType: i % 2 ? "QUAD" : "PLONGEE",
      title: i % 2 ? `Sortie quad ${i + 1}` : `Baptême de plongée ${i + 1}`, price: 40 + i * 10, priceUnit: "per_person",
      images: [PHOTOS_LOISIRS[i % 2]], ville: "Marrakech", country: "MA", description: "Activité de démonstration." });
  }

  // Pièces détachées (secteur « pièces », 2026-09-14) — une en stock (vente
  // directe, forfait de livraison), une importée à la commande (acompte).
  const SparePart = (await import("../models/SparePart.js")).default;
  for (const [i, piece] of [
    { category: "FREINAGE", title: "Plaquettes de frein avant Bosch — Golf 5/6", brand: "Bosch", reference: "0986424797", condition: "neuf",
      compatibility: [{ marque: "Volkswagen", modele: "Golf", anneeDebut: 2004, anneeFin: 2012 }], saleMode: "direct",
      price: 38, currency: "MAD", priceEntered: 380, priceEntryCurrency: "MAD", stock: 12,
      shipping: { mode: "forfait", forfait: 4, freeAbove: 150, deliveryDaysMin: 1, deliveryDaysMax: 3 } },
    { category: "ELECTRIQUE", title: "Alternateur Valeo 150 A — Dacia Duster", brand: "Valeo", reference: "439731", condition: "reconditionne",
      compatibility: [{ marque: "Dacia", modele: "Duster", anneeDebut: 2010, anneeFin: 2018 }], saleMode: "import",
      importInfo: { originCountry: "FR", leadTimeDays: 15, fees: 25, customsIncluded: true, depositPercent: 50 },
      price: 160, currency: "MAD", priceEntered: 1600, priceEntryCurrency: "MAD", stock: null,
      shipping: { mode: "gratuit", deliveryDaysMin: 2, deliveryDaysMax: 5 } },
  ].entries()) {
    await SparePart.create({ ...piece, owner: partenaires[i % 2]._id, country: "MA", ville: i ? "Casablanca" : "Marrakech",
      coordonnees: i ? { lat: 33.5731, lng: -7.5898 } : { lat: 31.6295, lng: -7.9811 },
      images: [PHOTOS[i % 2]], thumbnail: PHOTOS[i % 2], status: "approved", description: "Pièce de démonstration pour la vérification locale." });
  }

  // Chauffeurs professionnels (module chauffeur : mission à la journée,
  // embauche CDD/CDI) — un par partenaire.
  const { createDriverDoc } = await import("../tests/helpers/fixtures.js");
  // CV joint mais embauche NON proposée (24/12/2026) : le parcours critique
  // vérifie le refus, puis coche la case comme le ferait le partenaire.
  const CV_DEMO = "data:application/pdf;base64," + Buffer.from("%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 144]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n").toString("base64");
  for (const [i, [prenom, nom]] of [["Youssef", "Benali"], ["Karim", "El Amrani"]].entries()) {
    await createDriverDoc({ owner: partenaires[i]._id, firstName: prenom, lastName: nom, title: `Chauffeur professionnel — ${prenom}`,
      tarif: 40 + i * 10, tarifDemiJournee: 25 + i * 5, tarifHeure: 6 + i, currency: "MAD", zone: i ? "Casablanca" : "Marrakech", ville: i ? "Casablanca" : "Marrakech", country: "MA",
      experience: `${5 + i * 3} ans`, langues: ["Français", "Arabe", "Anglais"], vehiculePersonnel: !!i, typeVehicule: i ? "Berline" : undefined,
      profilePhoto: PHOTOS[i % 2], images: [PHOTOS[i % 2]], cv: CV_DEMO, proposeEmploi: false, description: "Chauffeur de démonstration pour la vérification locale.",
      licenseDocument: { frontImage: PHOTOS[i % 2] },
      // Fiche complète (2026-12-12).
      experienceAnnees: 5 + i * 3, heuresParJournee: 8,
      horaires: { jours: ["lun", "mar", "mer", "jeu", "ven", "sam"], debut: "08:00", fin: "20:00", nuit: !!i },
      inclus: { carburant: !!i, peage: false, parking: false }, attente: { gratuiteMinutes: 15, prixHeure: null },
      ...(i ? { vehicule: { marque: "Dacia", modele: "Lodgy", annee: 2022, places: 6, bagages: 4, climatisation: true } } : {}) });
  }
  // Second chauffeur de la société n°1 (24/12/2026) : le parcours « intervenant »
  // lui confie une course réservée sur Youssef. Sans tarif journée, pour que le
  // parcours chauffeur continue de réserver Youssef.
  await createDriverDoc({ owner: partenaires[0]._id, firstName: "Hamza", lastName: "Idrissi", title: "Chauffeur — Hamza",
    tarifHeure: 6, currency: "MAD", zone: "Marrakech", ville: "Marrakech", country: "MA", experience: "4 ans", langues: ["Français", "Arabe"],
    profilePhoto: PHOTOS[0], images: [PHOTOS[0]], cv: CV_DEMO, proposeEmploi: false, description: "Second chauffeur de démonstration (intervenant).",
    licenseDocument: { frontImage: PHOTOS[0] }, experienceAnnees: 4, heuresParJournee: 8,
    horaires: { jours: ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"], debut: "00:00", fin: "23:59", nuit: true } });

  // Client marocain (numéro +212) : seule la vente NATIONALE est en demande
  // d'essai (2026-12-03) — la garde demande l'essai d'une vente au Maroc.
  await createUser({ role: "client", email: "client@vitauto-fixtures.fr", emailVerified: true, phoneVerified: true, phone: "+212600000200",
    password: await bcrypt.hash(MOT_DE_PASSE_SEME, 10), firstName: "Client", lastName: "Démo", country: "MA", kycStatus: "VERIFIE",
    identity: { type: "cni", number: "CI-DEMO-1", status: "pending", submittedAt: new Date(), frontImage: PHOTOS[0], selfie: PHOTOS[1] } });

  // Compte jamais vérifié : la garde y fait une vraie analyse OCR du KYC (les
  // autres comptes semés sont VERIFIE et voient leur résultat, pas le formulaire).
  await createUser({ role: "client", email: "kyc@vitauto-fixtures.fr", emailVerified: true, country: "MA",
    password: await bcrypt.hash(MOT_DE_PASSE_SEME, 10), firstName: "Kyc", lastName: "Àvérifier", kycStatus: "EN_ATTENTE" });

  // Configuration tarifaire : document singleton (key "global") que la
  // production possède et que le panneau lit — sans lui, 404 sur l'onglet
  // Configuration métier. Semée depuis la configuration par défaut du dépôt.
  const { default: PricingConfig } = await import("../models/PricingConfig.js");
  const { DEFAULT_PRICING_CONFIG } = await import("../config/defaultPricingConfig.js");
  await PricingConfig.findOneAndUpdate({ key: "global" }, { $setOnInsert: { key: "global", ...DEFAULT_PRICING_CONFIG } }, { upsert: true });

  // Devises et pays actifs, comme en production : sans eux, toute devise
  // d'affichage choisie à la publication était refusée et les prix convertis
  // n'étaient jamais exercés par la garde.
  const { default: ExchangeRate } = await import("../models/ExchangeRate.js");
  const { default: CountryConfig } = await import("../models/CountryConfig.js");
  const { CURRENCIES, COUNTRIES } = await import("../config/defaultCurrencies.js");
  await ExchangeRate.insertMany(CURRENCIES, { ordered: false }).catch(() => {});
  await CountryConfig.insertMany(COUNTRIES, { ordered: false }).catch(() => {});

  // Tarifs des chauffeurs et activités semés déjà dans la devise du pays,
  // comme en production (migration « tarifs-chauffeurs-activites-devise-pays »
  // appliquée le 2026-12-03). Sans cela, la migration tourne après l'écoute du
  // serveur et une garde qui lit l'annonce avant la conversion compare un
  // tarif USD à une réservation en MAD (course constatée le 2026-12-11).
  {
    const { default: Driver } = await import("../models/Driver.js");
    const { default: Activity } = await import("../models/Activity.js");
    const { conversionTarifsVersDevise } = await import("../utils/prixTarifs.js");
    const { deviseDuPays } = await import("../utils/montantLocal.js");
    for (const [Modele, sorte] of [[Driver, "chauffeur"], [Activity, "activite"]]) {
      for (const d of await Modele.find({ prixDevise: { $in: [null, ""] } }).lean()) {
        const set = await conversionTarifsVersDevise(d, sorte, await deviseDuPays(d.country || null));
        if (set) await Modele.updateOne({ _id: d._id }, { $set: set });
      }
    }
  }
  // Annonces de véhicule aussi (migration « prix-annonces-devise-annonce »,
  // 2026-12-03) : semées en USD, elles étaient converties en MAD après
  // l'écoute du serveur, et une réservation créée avant puis prolongée après
  // la conversion changeait de chiffre (faux échec intermittent du
  // 2026-12-22/23 : « après prolongation, montant 2230 ≠ 45 × 5 »).
  {
    const { default: Vehicle } = await import("../models/Vehicle.js");
    const { conversionVersDevise, deviseDeLAnnonce } = await import("../utils/prixAnnonce.js");
    for (const v of await Vehicle.find({ prixDevise: { $in: [null, ""] } }).lean()) {
      const set = await conversionVersDevise(v, await deviseDeLAnnonce(v));
      if (set) await Vehicle.updateOne({ _id: v._id }, { $set: set });
    }
  }

  // Comptes semés : consentements déjà donnés (sinon la fenêtre de
  // consentement, dossier CNDP, bloquerait le balayage navigateur).
  {
    const { VERSION_CONSENTEMENT } = await import("../constants/consentement.js");
    const { default: User } = await import("../models/User.js");
    await User.updateMany({}, { $set: { consentements: { version: VERSION_CONSENTEMENT, cguLe: new Date(), transfertLe: new Date(), ip: "127.0.0.1" } } });
  }
  await mongoose.disconnect();
}

async function attendre(url, essais = 60) {
  for (let i = 0; i < essais; i++) {
    try { const r = await fetch(url); if (r.ok) return true; } catch { /* pas encore prêt */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

const mongod = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
const uri = mongod.getUri();
await semer(uri);

const enfant = spawn(process.execPath, ["server.js"], { cwd: RACINE_SERVEUR, env: { ...ENV, MONGO_URI: uri }, stdio: ["ignore", "pipe", "pipe"] });
enfant.stdout.on("data", (d) => { if (process.env.API_LOCALE_VERBEUX) process.stdout.write(d); });
enfant.stderr.on("data", (d) => { if (process.env.API_LOCALE_VERBEUX || /error|Error/.test(String(d))) process.stderr.write(d); });

const arret = async () => { enfant.kill("SIGTERM"); await mongod.stop().catch(() => {}); process.exit(0); };
process.on("SIGTERM", arret); process.on("SIGINT", arret);
enfant.on("exit", (code) => { console.error(`API locale : le serveur s'est arrêté (code ${code})`); mongod.stop().finally(() => process.exit(1)); });

if (await attendre(`http://localhost:${PORT}/api/health`)) {
  console.log(`API locale prête sur ${PORT} — admin : ${ADMIN.email}`);
  // Ligne lisible par la garde (.githooks/pre-push) : les identifiants de
  // l'administrateur SEMÉ, sans valeur hors de cette base jetable.
  console.log(`VERIF_ADMIN_ID=${ADMIN.email} VERIF_ADMIN_PWD=${ADMIN.password}`);
  console.log(`VERIF_PARTNER_ID=partenaire1@vitauto-fixtures.fr VERIF_CLIENT_ID=client@vitauto-fixtures.fr VERIF_KYC_ID=kyc@vitauto-fixtures.fr VERIF_SEME_PWD=${MOT_DE_PASSE_SEME}`);
} else {
  console.error("API locale : /api/health ne répond pas après 30 s");
  await arret();
}
