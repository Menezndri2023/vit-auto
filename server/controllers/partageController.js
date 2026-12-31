import mongoose from "mongoose";
import Vehicle from "../models/Vehicle.js";
import ImportExportListing from "../models/ImportExportListing.js";
import User from "../models/User.js";
import logger from "../utils/logger.js";
import { deviseDesPrix } from "../utils/prixAnnonce.js";
import { clauseHorsComptesDeTest } from "../utils/comptesDeTest.js";
import { identiteVerifieeDe } from "../utils/publishingGate.js";

// ══════════════════════════════════════════════════════════════════════════════
// PAGES LISIBLES SANS JAVASCRIPT : annonces et vitrines (2026-11-02, 2026-12-14)
// ══════════════════════════════════════════════════════════════════════════════
// Les robots d'aperçu (WhatsApp, Facebook…) et ceux des moteurs de réponse
// (ChatGPT, Claude, Perplexity…) n'exécutent pas le JavaScript : sur une annonce
// ou une vitrine, ils lisaient l'accueil générique d'index.html. vercel.json leur
// envoie ici — à eux seuls, d'après leur user-agent — /vehicle/:id, /p/:slug,
// /partner/:id et /import-export/listings/:id ; un visiteur humain, et Google
// (qui exécute l'application et y lit les mêmes informations), reçoivent
// l'application.
//
// Le 14/12, ces pages ne portaient que des balises d'aperçu : un moteur de
// réponse n'y trouvait ni le prix, ni les caractéristiques, ni la liste des
// annonces d'une vitrine. Elles portent désormais le contenu affiché par
// l'application et ses données structurées — rien d'autre : aucun chiffre
// décoratif, et les annonces des comptes de test ou des loueurs injoignables
// (décision du 08/12) n'apparaissent pas, comme dans le catalogue.
// Rien d'introuvable ne renvoie d'erreur : la page retombe sur celle du site,
// en noindex.

const SITE = "https://vit-auto.com";
const IMAGE_DEFAUT = `${SITE}/og-vit-auto.jpg`;
const MAX_ANNONCES_VITRINE = 40;
const DEFAUT = {
  titre: "VIT AUTO — Location de voitures au Maroc chez des loueurs vérifiés",
  description: "Louez une voiture à Marrakech, Tanger, Casablanca ou Rabat, au prix fixé par le loueur. Achat, import et chauffeurs aussi disponibles.",
};

const echapper = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const resumer = (s, n = 160) => { const t = String(s || "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t; };
const jsonLd = (ld) => `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>`;

// Une URL d'image utilisable par un robot : absolue, https, jamais du base64.
// ImageKit recadre au format des aperçus (1200×630) sans agrandir une petite photo.
function imagePartage(url) {
  if (!url || typeof url !== "string" || !/^https:\/\//.test(url)) return IMAGE_DEFAUT;
  if (/ik\.imagekit\.io/.test(url) && !/[?&]tr=/.test(url)) return `${url}${url.includes("?") ? "&" : "?"}tr=w-1200,h-630,c-at_max`;
  return url;
}
const imageUtilisable = (url) => typeof url === "string" && /^https:\/\//.test(url);

function prix(montant, devise) {
  if (montant == null || !Number.isFinite(Number(montant))) return null;
  try {
    return new Intl.NumberFormat("fr-FR", { style: "currency", currency: devise || "USD", maximumFractionDigits: 0 }).format(montant);
  } catch { return `${Math.round(montant)} ${devise || "USD"}`; }
}

function page(res, { titre, description, image, chemin, robots, ld, corps }) {
  const url = SITE + chemin;
  const t = echapper(titre), d = echapper(description), i = echapper(image || IMAGE_DEFAUT), u = echapper(url);
  res.set({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=600" });
  res.status(200).send(`<!doctype html>
<html lang="fr"><head><meta charset="utf-8">
<title>${t}</title>
<meta name="description" content="${d}">
${robots ? `<meta name="robots" content="${echapper(robots)}">\n` : ""}<link rel="canonical" href="${u}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="VIT AUTO">
<meta property="og:locale" content="fr_FR">
<meta property="og:title" content="${t}">
<meta property="og:description" content="${d}">
<meta property="og:image" content="${i}">
<meta property="og:url" content="${u}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${t}">
<meta name="twitter:description" content="${d}">
<meta name="twitter:image" content="${i}">
${ld ? jsonLd(ld) + "\n" : ""}</head><body><main>
${corps || `<a href="${u}">${t}</a>`}
<p>VIT AUTO — VIT GLOBAL TECHNOLOGIES GROUP SARLAU, Casablanca, Maroc. contact@vit-auto.com</p>
</main></body></html>`);
}

const pageDefaut = (res, chemin) => page(res, { ...DEFAUT, chemin, robots: "noindex, follow" });
const idValide = (id) => mongoose.Types.ObjectId.isValid(String(id || ""));
const nomDe = (u) => u?.business?.companyName || [u?.firstName, u?.lastName].filter(Boolean).join(" ") || "Partenaire";
const cheminVitrine = (u) => (u?.vitrineSlug ? `/p/${u.vitrineSlug}` : `/partner/${u?._id}`);

// Montant et devise tels que le partenaire les a saisis (zéro conversion).
function prixAnnonce(v) {
  const vente = v.type === "vente";
  const saisi = vente ? v.priceForSaleEntered : v.pricePerDayEntered;
  const montant = saisi ?? (vente ? v.priceForSale : v.pricePerDay);
  const devise = saisi != null && v.priceEntryCurrency ? v.priceEntryCurrency : deviseDesPrix(v);
  return { vente, montant: Number(montant) > 0 ? Number(montant) : null, devise };
}
const titreAnnonce = (v) => v.title || [v.marque, v.modele, v.annee].filter(Boolean).join(" ") || "Véhicule";

const CHAMPS_ANNONCE = "title marque modele annee type vehicleType carburant transmission nombrePlaces kilometrage etat caution ageMin permisRequis withDriver instantBook pricePerDay priceForSale pricePerDayEntered priceForSaleEntered priceEntryCurrency prixDevise ville description images owner";

// ── Annonce ──────────────────────────────────────────────────────────────────
export const apercuVehicule = async (req, res) => {
  const chemin = `/vehicle/${encodeURIComponent(req.params.id || "")}`;
  try {
    if (!idValide(req.params.id)) return pageDefaut(res, chemin);
    const horsTest = await clauseHorsComptesDeTest("owner");
    const v = await Vehicle.findOne({ _id: req.params.id, status: "approved", demo: { $ne: true }, ...(horsTest || {}) })
      .select(CHAMPS_ANNONCE)
      .populate("owner", "firstName lastName business.companyName vitrineSlug kycStatus identity.status")
      .lean();
    if (!v) return pageDefaut(res, chemin);

    const { vente, montant, devise } = prixAnnonce(v);
    const p = prix(montant, devise);
    const titre = titreAnnonce(v);
    const accroche = [p && (vente ? p : `${p} / jour`), v.ville].filter(Boolean).join(" · ");
    const partenaire = v.owner?._id ? v.owner : null;
    const caracteristiques = [
      v.vehicleType, v.annee && `année ${v.annee}`, v.carburant, v.transmission && `boîte ${v.transmission.toLowerCase()}`,
      v.nombrePlaces && `${v.nombrePlaces} places`, Number(v.kilometrage) > 0 && `${Number(v.kilometrage).toLocaleString("fr-FR")} km`,
      vente && v.etat,
    ].filter(Boolean);
    const conditions = vente ? [] : [
      Number(v.caution) > 0 && `Caution : ${prix(v.caution, deviseDesPrix(v))}, réglée au loueur, hors du prix de la location`,
      v.ageMin && `Âge minimum du conducteur : ${v.ageMin} ans`,
      v.permisRequis !== false && "Permis de conduire requis",
      v.withDriver && "Option chauffeur disponible",
      v.instantBook && "Réservation instantanée",
    ].filter(Boolean);
    const photos = (v.images || []).filter(imageUtilisable).slice(0, 6);
    const url = SITE + chemin;

    const offre = montant != null ? {
      "@type": "Offer", price: montant, priceCurrency: devise, url,
      availability: "https://schema.org/InStock",
      ...(vente ? {} : { priceSpecification: { "@type": "UnitPriceSpecification", price: montant, priceCurrency: devise, unitCode: "DAY", referenceQuantity: { "@type": "QuantitativeValue", value: 1, unitCode: "DAY" } } }),
      ...(partenaire ? { seller: { "@type": "Organization", name: nomDe(partenaire), url: SITE + cheminVitrine(partenaire) } } : {}),
      ...(v.ville ? { areaServed: { "@type": "City", name: v.ville } } : {}),
    } : null;
    const ld = [
      {
        "@context": "https://schema.org", "@type": "Car", name: titre, url,
        ...(v.marque ? { brand: { "@type": "Brand", name: v.marque } } : {}),
        ...(v.modele ? { model: v.modele } : {}),
        ...(v.annee ? { vehicleModelDate: String(v.annee) } : {}),
        ...(v.carburant ? { fuelType: v.carburant } : {}),
        ...(v.transmission ? { vehicleTransmission: v.transmission } : {}),
        ...(v.nombrePlaces ? { seatingCapacity: v.nombrePlaces } : {}),
        ...(Number(v.kilometrage) > 0 ? { mileageFromOdometer: { "@type": "QuantitativeValue", value: Number(v.kilometrage), unitCode: "KMT" } } : {}),
        ...(photos.length ? { image: photos } : {}),
        ...(v.description ? { description: resumer(v.description, 500) } : {}),
        ...(offre ? { offers: offre } : {}),
      },
      {
        "@context": "https://schema.org", "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "VIT AUTO", item: `${SITE}/` },
          { "@type": "ListItem", position: 2, name: vente ? "Achat" : "Location", item: `${SITE}/catalogue?mode=${vente ? "Acheter" : "Louer"}` },
          { "@type": "ListItem", position: 3, name: titre, item: url },
        ],
      },
    ];
    const corps = `<nav><a href="${SITE}/">VIT AUTO</a> › <a href="${SITE}/catalogue?mode=${vente ? "Acheter" : "Louer"}">${vente ? "Achat" : "Location"}</a> › ${echapper(titre)}</nav>
<h1>${echapper(titre)} — ${vente ? "à vendre" : "à louer"}${v.ville ? ` à ${echapper(v.ville)}` : ""}</h1>
${accroche ? `<p><strong>${echapper(accroche)}</strong>${vente ? "" : " — prix fixé par le loueur"}</p>` : ""}
${caracteristiques.length ? `<h2>Caractéristiques</h2><ul>${caracteristiques.map((c) => `<li>${echapper(c)}</li>`).join("")}</ul>` : ""}
${conditions.length ? `<h2>Conditions</h2><ul>${conditions.map((c) => `<li>${echapper(c)}</li>`).join("")}</ul>` : ""}
${v.description ? `<h2>Description</h2><p>${echapper(resumer(v.description, 1500))}</p>` : ""}
${partenaire ? `<p>Proposé par <a href="${SITE}${echapper(cheminVitrine(partenaire))}">${echapper(nomDe(partenaire))}</a>${identiteVerifieeDe(partenaire) ? ", identité vérifiée par VIT AUTO" : ""}.</p>` : ""}
${photos.map((src) => `<img src="${echapper(src)}" alt="${echapper(titre)}" loading="lazy">`).join("\n")}
<p>${vente ? "Demandez un essai ou contactez le vendeur" : "Réservez en ligne"} sur <a href="${echapper(url)}">VIT AUTO</a> : le client règle directement le partenaire, VIT AUTO n'encaisse pas le prix.</p>`;

    page(res, {
      titre: `${titre} — ${vente ? "à vendre" : "à louer"} sur VIT AUTO`,
      description: resumer([accroche, v.description].filter(Boolean).join(" — ")) || DEFAUT.description,
      image: imagePartage(v.images?.[0]),
      chemin, ld, corps,
    });
  } catch (err) {
    logger.error("apercuVehicule:", err);
    pageDefaut(res, chemin);
  }
};

// ── Annonce import-export ────────────────────────────────────────────────────
export const apercuAnnonceIE = async (req, res) => {
  const chemin = `/import-export/listings/${encodeURIComponent(req.params.id || "")}`;
  try {
    const l = idValide(req.params.id) && await ImportExportListing.findOne({ _id: req.params.id, status: "approved" })
      .select("title price currency sourceCountry description photos").lean();
    if (!l) return pageDefaut(res, chemin);
    const accroche = [prix(l.price, l.currency), l.sourceCountry && `depuis ${l.sourceCountry}`].filter(Boolean).join(" · ");
    page(res, {
      titre: `${l.title} — à importer sur VIT AUTO`,
      description: resumer([accroche, l.description].filter(Boolean).join(" — ")) || DEFAUT.description,
      image: imagePartage(l.photos?.[0]),
      chemin,
      corps: `<h1>${echapper(l.title)} — à importer au Maroc</h1>
${accroche ? `<p><strong>${echapper(accroche)}</strong></p>` : ""}
${l.description ? `<p>${echapper(resumer(l.description, 1500))}</p>` : ""}
<p><a href="${SITE}${echapper(chemin)}">Voir l'annonce sur VIT AUTO</a></p>`,
    });
  } catch (err) {
    logger.error("apercuAnnonceIE:", err);
    pageDefaut(res, chemin);
  }
};

// ── Vitrine partenaire ───────────────────────────────────────────────────────
const CHAMPS_PARTENAIRE = "firstName lastName vitrineSlug kycStatus identity.status country defaultLocation.city business.companyName business.logo business.description rating";

async function pageVitrine(res, filtre, cheminDemande) {
  // `$and`, pas un étalement : la clause des comptes de test porte sur `_id`,
  // comme le filtre de /partner/:id. Étalée après lui, elle l'ÉCRASAIT, et
  // findOne rendait le premier compte venu : tout lien /partner/:id partagé
  // sur WhatsApp s'affichait « Admin VIT AUTO » (signalé par l'exploitant
  // le 31/12/2026, sur le lien d'un partenaire).
  const horsTest = await clauseHorsComptesDeTest("_id");
  const partenaire = await User.findOne({ $and: [filtre, { isActive: true, role: { $in: ["partenaire", "admin"] } }, ...(horsTest ? [horsTest] : [])] })
    .select(CHAMPS_PARTENAIRE).lean();
  if (!partenaire) return pageDefaut(res, cheminDemande);

  const nom = nomDe(partenaire);
  // Le canonique est l'adresse courte quand elle existe, comme dans l'application.
  const chemin = cheminVitrine(partenaire);
  const filtreAnnonces = { owner: partenaire._id, status: "approved", available: { $ne: false }, demo: { $ne: true } };
  const [nombre, annonces] = await Promise.all([
    Vehicle.countDocuments(filtreAnnonces),
    Vehicle.find(filtreAnnonces).select(CHAMPS_ANNONCE).sort({ updatedAt: -1 }).limit(MAX_ANNONCES_VITRINE).lean(),
  ]);
  const ville = partenaire.defaultLocation?.city || annonces.find((a) => a.ville)?.ville || null;
  const locations = annonces.filter((a) => a.type !== "vente").length;
  const ventes = annonces.length - locations;
  const premierePhoto = annonces.map((a) => (a.images || []).find(imageUtilisable)).find(Boolean);
  const offre = [locations && "location", ventes && "vente"].filter(Boolean).join(" et ");

  const description = partenaire.business?.description
    ? resumer(partenaire.business.description)
    : nombre > 0
      ? `${nom}${ville ? ` à ${ville}` : ""} : ${nombre} véhicule${nombre > 1 ? "s" : ""} en ${offre || "location ou vente"} sur VIT AUTO. Réservez ou contactez ${nom} directement.`
      : `Les annonces de ${nom} sur VIT AUTO.`;

  const lignes = annonces.map((a) => {
    const { vente, montant, devise } = prixAnnonce(a);
    const p = prix(montant, devise);
    const details = [vente ? "à vendre" : "à louer", p && (vente ? p : `${p} / jour`), a.ville, a.transmission, a.carburant].filter(Boolean).join(" · ");
    return `<li><a href="${SITE}/vehicle/${a._id}">${echapper(titreAnnonce(a))}</a> — ${echapper(details)}</li>`;
  }).join("");

  const url = SITE + chemin;
  const ld = {
    "@context": "https://schema.org",
    "@type": locations >= ventes ? "AutoRental" : "AutoDealer",
    name: nom, url, description,
    ...(imageUtilisable(partenaire.business?.logo) ? { logo: partenaire.business.logo, image: partenaire.business.logo } : premierePhoto ? { image: premierePhoto } : {}),
    ...(ville ? { address: { "@type": "PostalAddress", addressLocality: ville, ...(partenaire.country ? { addressCountry: partenaire.country } : {}) } } : {}),
    ...(partenaire.rating?.count ? { aggregateRating: { "@type": "AggregateRating", ratingValue: partenaire.rating.average, reviewCount: partenaire.rating.count } } : {}),
    ...(annonces.length ? {
      makesOffer: annonces.slice(0, 20).map((a) => {
        const { montant, devise } = prixAnnonce(a);
        return { "@type": "Offer", itemOffered: { "@type": "Car", name: titreAnnonce(a) }, url: `${SITE}/vehicle/${a._id}`, ...(montant != null ? { price: montant, priceCurrency: devise } : {}) };
      }),
    } : {}),
  };

  page(res, {
    titre: `${nom}${ville ? ` — ${ville}` : ""} — sur VIT AUTO`,
    description,
    image: imagePartage(premierePhoto || partenaire.business?.logo),
    chemin,
    // Une vitrine sans annonce est une page mince : partageable, pas indexée.
    robots: nombre > 0 ? undefined : "noindex, follow",
    ld,
    corps: `<nav><a href="${SITE}/">VIT AUTO</a> › Partenaires › ${echapper(nom)}</nav>
<h1>${echapper(nom)}${ville ? ` — ${echapper(ville)}` : ""}</h1>
<p>${echapper(description)}</p>
${nombre > 0 ? `<h2>${nombre} véhicule${nombre > 1 ? "s" : ""} proposé${nombre > 1 ? "s" : ""}</h2><ul>${lignes}</ul>` : ""}
${nombre > annonces.length ? `<p><a href="${echapper(url)}">Voir les ${nombre} annonces de ${echapper(nom)}</a></p>` : ""}
<p>${identiteVerifieeDe(partenaire) ? "Identité vérifiée par VIT AUTO. " : ""}Le client règle directement le partenaire : VIT AUTO n'encaisse pas le prix.</p>`,
  });
}

export const apercuVitrine = async (req, res) => {
  const slug = String(req.params.slug || "").trim().toLowerCase();
  const chemin = `/p/${encodeURIComponent(slug)}`;
  try {
    if (!slug) return pageDefaut(res, chemin);
    await pageVitrine(res, { vitrineSlug: slug }, chemin);
  } catch (err) {
    logger.error("apercuVitrine:", err);
    pageDefaut(res, chemin);
  }
};

// Vitrine sans adresse courte (palier gratuit) : /partner/:id reste publique.
export const apercuPartenaire = async (req, res) => {
  const chemin = `/partner/${encodeURIComponent(req.params.id || "")}`;
  try {
    if (!idValide(req.params.id)) return pageDefaut(res, chemin);
    await pageVitrine(res, { _id: req.params.id }, chemin);
  } catch (err) {
    logger.error("apercuPartenaire:", err);
    pageDefaut(res, chemin);
  }
};
