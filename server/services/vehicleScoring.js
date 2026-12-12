import { estImageEncodee, imageLegereOuRien } from "../utils/imagePayload.js";
// ══════════════════════════════════════════════════════════════════════════════
// MOTEUR DE VALIDATION AUTOMATIQUE DES ANNONCES
// Score sur 100 — décision : approved / pending / rejected
// Utilisé par vehicleController.createVehicle (saisie manuelle) et par
// vehicleImportService.processImportBatch (import en masse).
// ══════════════════════════════════════════════════════════════════════════════
// Seuil de complétude à partir duquel une annonce se publie d'elle-même après
// un délai. 80 sur 100 : au-dessous, il manque des éléments que le catalogue
// affiche (photos, prix, ville) et l'annonce dessert le partenaire autant que
// le visiteur.
export const SEUIL_PREAPPROBATION = 80;

// Fenêtre laissée à l'administrateur pour bloquer avant mise en ligne.
//
// 72 h (choix de l'exploitant, 2026-09-24, après un premier réglage à 6 h puis
// 24 h). Six heures ne servaient à rien : une annonce déposée à 20 h paraissait
// à 2 h du matin, avant que personne n'ait rien lu. Trois jours garantissent que
// l'annonce figure dans PLUSIEURS récapitulatifs quotidiens (voir
// utils/dailyOpsDigest.js) avant de paraître — y compris si l'administrateur
// s'absente un week-end. C'est ce qui rend le blocage possible en pratique, et
// ce qui permet de continuer à dire qu'un humain peut arrêter une annonce avant
// sa mise en ligne.
export const DELAI_PUBLICATION_MS = 72 * 60 * 60 * 1000;

export const scoreAnnonce = (data) => {
  const errors   = [];
  const warnings = [];
  let score = 0;

  // ── 1. IDENTITÉ (20 pts) ──────────────────────────────────────────────────
  // Nom du contact
  if ((data.contactNom || "").trim().length >= 3) score += 7;
  else warnings.push("Nom du contact incomplet");

  // Téléphone
  const tel = (data.contactTel || data.telephone || "").replace(/[\s\-().+]/g, "");
  if (tel.length >= 8) score += 8;
  else errors.push("Numéro de téléphone manquant ou invalide");

  // Ville
  if ((data.ville || "").trim().length >= 2) score += 5;
  else errors.push("Ville de publication manquante");

  // Adresse — jamais notée (pas de points associés, une annonce reste
  // publiable sans adresse précise), mais son absence doit rester visible :
  // sans cet avertissement, un import en masse pouvait laisser des centaines
  // de lignes sans aucune adresse sans qu'aucun signal ne le remonte au
  // partenaire (bug réel constaté en production, voir processVehicleImportRow).
  if (!(data.adresse || "").trim()) warnings.push("Adresse non renseignée");

  // ── 2. INFORMATIONS DU VÉHICULE (25 pts) ──────────────────────────────────
  const titleLen = (data.title || "").trim().length;
  if (titleLen >= 10) score += 8;
  else if (titleLen >= 5) { score += 4; warnings.push("Titre trop court (min. 10 caractères recommandés)"); }
  else errors.push("Titre manquant ou trop court (minimum 5 caractères)");

  if ((data.marque || "").trim().length >= 2) score += 6;
  else errors.push("Marque du véhicule manquante");

  if ((data.modele || "").trim().length >= 1) score += 6;
  else errors.push("Modèle du véhicule manquant");

  const year        = Number(data.annee);
  const currentYear = new Date().getFullYear();
  if (year >= 1990 && year <= currentYear + 1) score += 3;
  else warnings.push("Année du véhicule absente ou invalide");

  if (data.etat) score += 2;

  // ── 3. CARACTÉRISTIQUES TECHNIQUES (20 pts) ───────────────────────────────
  if (data.vehicleType)  score += 4; else warnings.push("Catégorie du véhicule non spécifiée");
  if (data.carburant)    score += 4; else warnings.push("Type de carburant non spécifié");
  if (data.transmission) score += 4; else warnings.push("Transmission non précisée");

  const seats = Number(data.nombrePlaces);
  if (seats >= 1 && seats <= 20) score += 4;
  else warnings.push("Nombre de places invalide");

  if ((data.couleur || "").trim().length >= 2) score += 4;

  // ── 4. TARIFICATION (15 pts) ──────────────────────────────────────────────
  // Seul un prix nul ou absent est relevé. AUCUN seuil sur le montant :
  // le prix est la décision du partenaire (exploitant, 2026-12-06 — les
  // avertissements « montant très élevé » et leur exclusion de la vitrine
  // sont retirés, voir constants/plausibilitePrix.js).
  const price = Number(data.pricePerDay || data.priceForSale || 0);
  if (price > 0) {
    score += 12;
  } else {
    errors.push("Prix manquant ou invalide");
  }
  if (Number(data.caution) > 0) score += 3;

  // ── 5. DESCRIPTION (15 pts) ───────────────────────────────────────────────
  const descLen = (data.description || "").trim().length;
  if (descLen >= 100)      score += 15;
  else if (descLen >= 50)  { score += 10; warnings.push("Description courte — décrivez davantage votre véhicule"); }
  else if (descLen >= 10)  { score += 5;  warnings.push("Description trop courte (50 caractères minimum recommandés)"); }
  else warnings.push("Ajoutez une description (50 caractères min. recommandés pour un meilleur score)");

  // ── 6. PHOTOS ─────────────────────────────────────────────────────────────
  const photoCount = (data.images || []).filter(Boolean).length;
  if (photoCount === 0) {
    score -= 10; // Pénalité forte
    errors.push("Aucune photo — au moins 1 photo est requise pour valider l'annonce");
  } else if (photoCount >= 3) {
    score += 5; // Bonus qualité
  }

  // Normaliser le score
  score = Math.max(0, Math.min(100, score));

  // ── DÉCISION AUTOMATIQUE ──────────────────────────────────────────────────
  // Erreurs critiques bloquant la publication immédiate
  const criticalErrors = errors.filter((e) =>
    e.includes("Téléphone") ||
    e.includes("Prix") ||
    e.includes("photo") ||
    e.includes("Marque") ||
    e.includes("Modèle")
  );

  // Rejet automatique uniquement si plusieurs erreurs critiques simultanées
  // (téléphone manquant + prix manquant, etc.) — sinon toujours pending pour examen admin
  const autoRejected = criticalErrors.length >= 3;

  // ── PRÉ-APPROBATION ───────────────────────────────────────────────────────
  // Décision de l'exploitant (2026-09-24) : au-delà de ce seuil de complétude
  // et sans aucune erreur critique, l'annonce n'attend plus qu'un administrateur
  // la découvre. Sa publication est PLANIFIÉE (voir Vehicle.publicationPlanifieeA)
  // et l'administrateur dispose d'une fenêtre pour la bloquer.
  //
  // Le statut reste « pending » : rien ne se publie à la seconde où le
  // partenaire clique. C'est ce qui distingue cette mécanique d'une publication
  // automatique, et ce qui permet de continuer à dire qu'une annonce peut être
  // arrêtée par un humain avant d'être visible — engagement pris envers Apple
  // au titre de la règle 1.2 sur le contenu publié par les utilisateurs.
  const preApprouvee = !autoRejected && score >= SEUIL_PREAPPROBATION && criticalErrors.length === 0;

  return {
    score,
    status:   autoRejected ? "rejected" : "pending",
    preApprouvee,
    errors,
    warnings,
  };
};

// ── Réduit la charge images d'une vue LISTE ──────────────────────────────────
// Les images sont stockées en base64 directement dans le document (jusqu'à 6
// photos, ~1 Mo chacune après compression) — un catalogue de quelques dizaines
// de véhicules pèse alors plusieurs dizaines de Mo de JSON si on renvoie le
// tableau complet pour chacun. La fiche détail (getVehicleById) reste seule à
// recevoir le tableau complet. Une vue liste remplace `images` par un tableau
// à une seule entrée — la vignette dédiée (`thumbnail`, ~480px) quand elle
// existe, sinon la première photo complète pour les véhicules publiés avant
// l'ajout de ce champ. Volontairement injectée EN PLACE de `images[0]` (plutôt
// que d'ajouter un champ séparé à gérer) : tout le code existant qui affiche
// déjà `images[0]`/`image` (AdminPanel, Profile, VendorDashboard, HeroSection...)
// bénéficie du gain sans modification, aucun ne lit `images[1+]` en vue liste.
export const limitVehicleImages = (v) => {
  if (!v) return v;
  const brut = v.thumbnail || (Array.isArray(v.images) ? v.images[0] : null);
  // Une image ENCODÉE dans le document ne part jamais en vue liste : vingt
  // annonces d'une page en feraient plusieurs mégaoctets, et c'est exactement
  // ce qui a fait tomber le catalogue Import/Export. La conversion vers
  // ImageKit à la création est non bloquante — une annonce publiée pendant une
  // indisponibilité du service garde donc son base64, et ce filet est ce qui
  // l'empêche de peser sur tout le catalogue.
  const cover = imageLegereOuRien(brut);
  if (!cover) return { ...v, images: [], thumbnail: null };
  return { ...v, images: [cover], thumbnail: v.thumbnail && !estImageEncodee(v.thumbnail) ? v.thumbnail : null };
};

// ── Whitelist des champs légitimes d'une annonce véhicule ────────────────────
// Reproduit exactement le destructuring historique de vehicleController.createVehicle
// (anti mass-assignment : owner/status/stats ne viennent jamais d'ici).
export const buildVehicleWhitelist = (data) => {
  const {
    title, marque, modele, annee, couleur, kilometrage, etat,
    type: vType, vehicleType, carburant, transmission,
    nombrePlaces, nombrePortes, climatisation, withDriver,
    pricePerDay, priceForSale, caution, pricePerMonth, pricePerWeek, leasing, credit,
    ageMin, permisRequis, assuranceOptionnelle, dureeMinLocation, instantBook,
    conditionsLocation, conditionsVente,
    fuelPolicy, cancellationPolicy, insuranceIncluded,
    contactNom, contactTel, ville, adresse, coordonnees,
    images, thumbnail, description, rentalDurationType,
    currency, pricePerDayEntered, priceForSaleEntered, cautionEntered, pricePerMonthEntered, pricePerWeekEntered, priceEntryCurrency,
    kmIllimite, kmParJour, permisAnneesMin, livraisonActive, livraisonRayonVilleKm, livraisonRayonMaxKm,
  } = data;

  return {
    title, marque, modele, annee, couleur, kilometrage, etat,
    type: vType, vehicleType, carburant, transmission,
    nombrePlaces, nombrePortes, climatisation, withDriver,
    // pricePerMonth / pricePerWeek ne sont pas repris ici : ils sont normalisés
    // plus bas avec `?? null`. Les lister aussi en abrégé laissait une clé morte,
    // écrasée par le second littéral (no-dupe-keys).
    pricePerDay, priceForSale, caution, leasing, credit,
    ageMin, permisRequis, assuranceOptionnelle,
    dureeMinLocation: Number.isFinite(Number(dureeMinLocation)) && Number(dureeMinLocation) >= 1 ? Number(dureeMinLocation) : 1,
    instantBook: !!instantBook,
    conditionsLocation, conditionsVente,
    fuelPolicy: fuelPolicy || null, cancellationPolicy: cancellationPolicy || null, insuranceIncluded: !!insuranceIncluded,
    contactNom, contactTel, ville, adresse, coordonnees,
    images: images || [], thumbnail: thumbnail || null, description, rentalDurationType,
    // Devise d'AFFICHAGE choisie par le partenaire pour cette annonce — validée
    // (currency active réelle ou null) par l'appelant (createVehicle), pas ici :
    // cette fonction reste synchrone et partagée avec l'import en masse.
    currency: currency || null,
    // Montant exact saisi par le partenaire (voir Vehicle.js) — évite la perte
    // de précision de l'aller-retour de conversion via l'USD stocké. `null` si
    // absent (import en masse, ou saisie directement en USD sans conversion).
    pricePerDayEntered:  pricePerDayEntered  ?? null,
    priceForSaleEntered: priceForSaleEntered ?? null,
    cautionEntered:      cautionEntered      ?? null,
    pricePerMonth:        pricePerMonth        ?? null,
    pricePerMonthEntered: pricePerMonthEntered ?? null,
    pricePerWeek:         pricePerWeek         ?? null,
    pricePerWeekEntered:  pricePerWeekEntered  ?? null,
    priceEntryCurrency:  priceEntryCurrency  || null,
    // Fiche location complète (2026-12-12) : valeurs brutes, normalisées et
    // contrôlées par createVehicle (utils/ficheLocation.js). Les montants
    // (prixKmSup, franchise, livraison) passent par normaliserSaisiePrix.
    ...(kmIllimite !== undefined ? { kmIllimite } : {}),
    ...(kmParJour !== undefined ? { kmParJour } : {}),
    ...(permisAnneesMin !== undefined ? { permisAnneesMin } : {}),
    ...(livraisonActive !== undefined ? { livraisonActive } : {}),
    ...(livraisonRayonVilleKm !== undefined ? { livraisonRayonVilleKm } : {}),
    ...(livraisonRayonMaxKm !== undefined ? { livraisonRayonMaxKm } : {}),
  };
};
