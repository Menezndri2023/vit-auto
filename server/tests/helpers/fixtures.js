import User from "../../models/User.js";
import ImporterPartnerProfile from "../../models/ImporterPartnerProfile.js";
import ImportExportListing from "../../models/ImportExportListing.js";
import IETransaction from "../../models/IETransaction.js";
import Vehicle from "../../models/Vehicle.js";
import Activity from "../../models/Activity.js";
import Driver from "../../models/Driver.js";
import PartnerBusiness from "../../models/PartnerBusiness.js";
import Subscription from "../../models/Subscription.js";
import PartnerOnboarding from "../../models/PartnerOnboarding.js";

let counter = 0;
const uniq = (prefix) => `${prefix}${++counter}`;

export async function createUser(overrides = {}) {
  return User.create({
    firstName: "Test",
    lastName: uniq("User"),
    // Domaine NON réservé, volontairement.
    //
    // `@example.test` serait le choix normal — c'est précisément un domaine que
    // la norme réserve aux tests. Mais la production traite désormais les
    // domaines réservés (RFC 2606/6761) comme des comptes de test et les masque
    // de toutes les surfaces publiques : catalogue, statistiques, vitrines.
    // Un compte de fixture sur `@example.test` devenait donc invisible, et
    // vingt et un tests de vitrine échouaient sans rapport avec leur objet.
    //
    // Les tests qui veulent EXERCER le masquage passent une adresse réservée
    // explicitement (voir tests/comptesDeTest.test.js) — ce qui rend leur
    // intention lisible, au lieu de dépendre d'un défaut du harnais.
    email: `${uniq("user")}@vitauto-fixtures.fr`,
    password: "not-hashed-fixture-password",
    role: "client",
    // Un partenaire de fixture est JOIGNABLE par défaut (connecté, numéro
    // renseigné) : depuis le 2026-12-08, les annonces d'un partenaire non
    // vérifié jamais connecté ou sans téléphone sont masquées du public
    // (utils/comptesDeTest.js). Les tests qui exercent ce masquage passent
    // `lastLogin: null` ou `phone: null` explicitement.
    ...(overrides.role === "partenaire"
      ? { lastLogin: new Date(), phone: `+2126${String(900000 + counter).padStart(8, "0")}` }
      : {}),
    ...overrides,
  });
}

/**
 * Donne un palier d'abonnement RÉEL à un partenaire.
 *
 * ⚠️ Nécessaire depuis le 2026-09-27 : les outils d'abonnement ne bénéficient
 * plus de l'immunité de lancement (voir FIN_IMMUNITE_OUTILS). Avant cette
 * date, tout partenaire passait les gardes `exigeOutil` sans rien souscrire —
 * et `createUser({ isFounder: true })` n'y était pour rien : `fondateurActif`
 * lit un dossier PartnerOnboarding, pas ce champ de User. Les tests qui
 * exerçaient un outil verrouillé passaient donc uniquement grâce à l'immunité.
 *
 * `plan` : "individuel_plus" | "business" | "exportateur".
 */
export async function donnerPalier(user, plan = "business", { mois = 12 } = {}) {
  const id = user?._id || user;
  const debut = new Date();
  const fin = new Date(debut.getTime() + mois * 30.4375 * 24 * 3600 * 1000);
  await Subscription.findOneAndUpdate(
    { vendor: id },
    { $set: { vendor: id, plan, planDetails: { isActive: true, startDate: debut, endDate: fin, priceUSD: 0 } } },
    { upsert: true, returnDocument: "after" },
  );
  return plan;
}

/**
 * Statut Partenaire Fondateur RÉEL — dossier signé, douze mois en cours.
 *
 * `createUser({ isFounder: true })` ne suffit pas : `services/fondateur.js`
 * exige un PartnerOnboarding `isFoundingPartner` avec `commissions.lockedAt`.
 */
export async function rendreFondateur(user, { signeLe = new Date() } = {}) {
  const id = user?._id || user;
  await PartnerOnboarding.findOneAndUpdate(
    { userId: id },
    { $set: { userId: id, isFoundingPartner: true, "commissions.lockedAt": signeLe } },
    { upsert: true, returnDocument: "after" },
  );
}

export async function createImporterProfile(userId, overrides = {}) {
  return ImporterPartnerProfile.create({
    userId,
    companyName: uniq("Company"),
    status: "verified",
    badgeLevel: "gold",
    ...overrides,
  });
}

export async function createListing(overrides = {}) {
  let { partner, importerProfile, ...rest } = overrides;
  if (!partner) partner = (await createUser({ isFounder: true }))._id;
  if (!importerProfile) importerProfile = (await createImporterProfile(partner))._id;

  return ImportExportListing.create({
    partner,
    importerProfile,
    title: "Toyota Land Cruiser V8 Import",
    make: "Toyota",
    model: "Land Cruiser",
    year: 2022,
    sourceCountry: "Émirats Arabes Unis",
    availableIn: ["Côte d'Ivoire"],
    price: 25000,
    currency: "EUR",
    status: "approved",
    ...rest,
  });
}

export async function createIETransaction(overrides = {}) {
  let { listing, client, partner, ...rest } = overrides;
  if (!listing) {
    const l = await createListing();
    listing = l._id;
    partner = partner || l.partner;
  }
  if (!client) client = (await createUser())._id;
  if (!partner) partner = (await createUser({ isFounder: true }))._id;

  return IETransaction.create({
    listing,
    client,
    partner,
    ...rest,
  });
}

// Le Founding Partner Program est désormais par entité (voir
// PartnerOnboarding.businessId) — tout test créant un PartnerOnboarding "à la
// main" doit rattacher une PartnerBusiness réelle pour que le contrôleur
// (resolveBusinessIdForRead/resolveOrCreateBusinessId) la retrouve.
export async function makeTestPartnerBusiness(ownerId, overrides = {}) {
  return PartnerBusiness.create({
    owner: ownerId,
    companyName: uniq("Entreprise"),
    country: "CI",
    ville: "Abidjan",
    isDefault: true,
    ...overrides,
  });
}

// Nom distinct du controller `createVehicle` (vehicleController.js) pour
// éviter toute collision quand les deux sont importés dans le même fichier.
export async function createVehicleDoc(overrides = {}) {
  let { owner, ...rest } = overrides;
  if (!owner) owner = (await createUser({ role: "partenaire" }))._id;

  return Vehicle.create({
    title: "Toyota Corolla 2020",
    type: "location",
    marque: "Toyota",
    modele: "Corolla",
    annee: 2020,
    pricePerDay: 15000,
    caution: 50000,
    available: true,
    status: "approved",
    owner,
    ...rest,
  });
}

// Même principe que createVehicleDoc.
export async function createDriverDoc(overrides = {}) {
  let { owner, ...rest } = overrides;
  if (!owner) owner = (await createUser({ role: "partenaire" }))._id;

  return Driver.create({
    firstName: "Chauffeur", lastName: "Test", title: "Chauffeur pro",
    tarifHeure: 3000, disponibilite: "Temps plein", zone: "Abidjan", experience: "5 ans",
    profilePhoto: "https://cdn.example.test/driver-profile.jpg",
    cv: "https://cdn.example.test/driver-cv.pdf",
    status: "approved",
    owner,
    ...rest,
  });
}

// Section OTHERS (activités culturelles/loisir — Quad, Surf, Montgolfière,
// Jetski, Jet privé, Bateau...) — même principe que createVehicleDoc.
export async function createActivityDoc(overrides = {}) {
  let { owner, ...rest } = overrides;
  if (!owner) owner = (await createUser({ role: "partenaire" }))._id;

  return Activity.create({
    activityType: "QUAD",
    title: "Sortie Quad 2h",
    price: 50,
    priceUnit: "per_person",
    durationMinutes: 120,
    capacity: 4,
    images: ["https://example.test/quad.jpg"],
    status: "approved",
    available: true,
    owner,
    ...rest,
  });
}
