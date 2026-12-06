import Vehicle from "../models/Vehicle.js";
import logger from "../utils/logger.js";
import { clauseHorsComptesDeTest } from "../utils/comptesDeTest.js";
import { deviseDesPrix } from "../utils/prixAnnonce.js";
import { slugifyVille } from "./sitemapController.js";

// ══════════════════════════════════════════════════════════════════════════════
// PAGES VILLE LISIBLES SANS JAVASCRIPT (audit commercial du 2026-12-06, 1.1)
// ══════════════════════════════════════════════════════════════════════════════
// /location-voiture/:ville est une page React : Google l'exécute, mais les
// robots des moteurs de réponse (ChatGPT, Claude, Perplexity…) et des aperçus
// de liens n'exécutent pas le JavaScript. Ils recevaient l'accueil générique.
// vercel.json leur envoie ici — à eux seuls, d'après leur user-agent — la même
// adresse ; un visiteur humain reçoit toujours l'application.
//
// Tout le contenu vient des annonces publiées (prix fixés par chaque loueur,
// dans leur devise, cautions, marques), comme LocalLanding : aucun chiffre
// décoratif. Les réponses de la FAQ sont calculées sur ces annonces.
// Une ville avec moins de deux annonces reste en noindex, comme dans
// l'application et le sitemap.

const SITE = "https://vit-auto.com";
const MAX_ANNONCES = 40;
const MIN_ANNONCES_INDEXABLES = 2;

const echapper = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function prix(montant, devise) {
  if (montant == null || !Number.isFinite(Number(montant))) return null;
  try {
    return new Intl.NumberFormat("fr-FR", { style: "currency", currency: devise || "USD", maximumFractionDigits: 0 }).format(montant);
  } catch { return `${Math.round(montant)} ${devise || ""}`.trim(); }
}

const mediane = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};

/** Données de la page : annonces de location publiées dans la ville `slug`. */
export async function donneesVilleLocation(slug) {
  const horsTest = await clauseHorsComptesDeTest("owner");
  const filtre = { status: "approved", type: "location", available: { $ne: false }, demo: { $ne: true }, ...(horsTest || {}) };
  // Les graphies d'une même ville (« Tanger », « tanger ») partagent un slug.
  const villes = (await Vehicle.distinct("ville", filtre)).filter((v) => slugifyVille(v) === slug);
  if (!villes.length) return { nomVille: null, annonces: [] };

  const brutes = await Vehicle.find({ ...filtre, ville: { $in: villes } })
    .select("title marque modele annee pricePerDay pricePerDayEntered priceEntryCurrency prixDevise caution carburant transmission kilometrage instantBook owner")
    .populate("owner", "business.companyName")
    .sort({ pricePerDay: 1 })
    .lean();

  const annonces = brutes.map((v) => {
    const devise = v.pricePerDayEntered != null && v.priceEntryCurrency ? v.priceEntryCurrency : deviseDesPrix(v);
    const montant = v.pricePerDayEntered ?? v.pricePerDay;
    return {
      id: String(v._id),
      titre: v.title || [v.marque, v.modele, v.annee].filter(Boolean).join(" "),
      marque: v.marque || null,
      prixJour: Number(montant) > 0 ? Number(montant) : null,
      devise,
      caution: Number(v.caution) > 0 ? Number(v.caution) : null,
      deviseCaution: deviseDesPrix(v),
      carburant: v.carburant || null,
      transmission: v.transmission || null,
      instantBook: !!v.instantBook,
      loueur: v.owner?.business?.companyName || null,
      ownerId: v.owner?._id ? String(v.owner._id) : null,
    };
  });

  // Les montants ne se comparent que dans une même devise : celle de la
  // majorité des annonces de la ville (le dirham au Maroc).
  const parDevise = new Map();
  for (const a of annonces) if (a.prixJour) parDevise.set(a.devise, (parDevise.get(a.devise) || 0) + 1);
  const devise = [...parDevise.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  const tarifs = annonces.filter((a) => a.prixJour && a.devise === devise).map((a) => a.prixJour);
  const cautions = annonces.filter((a) => a.caution && a.deviseCaution === devise).map((a) => a.caution);
  const compteMarques = new Map();
  for (const a of annonces) if (a.marque) compteMarques.set(a.marque, (compteMarques.get(a.marque) || 0) + 1);

  return {
    nomVille: villes.sort((a, b) => brutes.filter((v) => v.ville === b).length - brutes.filter((v) => v.ville === a).length)[0],
    annonces,
    devise,
    prixMin: tarifs.length ? Math.min(...tarifs) : null,
    prixMedian: mediane(tarifs),
    avecCaution: annonces.filter((a) => a.caution).length,
    cautionMin: cautions.length ? Math.min(...cautions) : null,
    cautionMax: cautions.length ? Math.max(...cautions) : null,
    automatiques: annonces.filter((a) => /auto/i.test(a.transmission || "")).length,
    reservationInstantanee: annonces.filter((a) => a.instantBook).length,
    loueurs: new Set(annonces.map((a) => a.ownerId).filter(Boolean)).size,
    marques: [...compteMarques.entries()].sort((a, b) => b[1] - a[1]).map(([m]) => m).slice(0, 10),
  };
}

/** Questions-réponses de la ville, calculées sur ses annonces. */
export function faqVille(d) {
  const v = d.nomVille;
  const n = d.annonces.length;
  const qr = [];
  if (d.prixMin != null) {
    qr.push([`Combien coûte une location de voiture à ${v} ?`,
      `Sur VIT AUTO, les ${n} voitures proposées à ${v} se louent à partir de ${prix(d.prixMin, d.devise)} par jour`
      + (d.prixMedian != null && d.prixMedian !== d.prixMin ? ` ; la moitié des annonces sont à ${prix(d.prixMedian, d.devise)} ou moins` : "")
      + `. Chaque loueur fixe librement son prix.`]);
  }
  qr.push([`Faut-il verser une caution pour louer à ${v} ?`,
    d.avecCaution
      ? `${d.avecCaution} annonce${d.avecCaution > 1 ? "s" : ""} sur ${n} indiquent une caution`
        + (d.cautionMin != null ? (d.cautionMin === d.cautionMax ? ` de ${prix(d.cautionMin, d.devise)}` : `, de ${prix(d.cautionMin, d.devise)} à ${prix(d.cautionMax, d.devise)}`) : "")
        + `. Pour les autres, le montant se confirme avec le loueur avant la réservation. La caution est réglée au loueur, en dehors du prix de la location.`
      : `Aucune annonce de ${v} n'indique encore de montant : il se confirme avec le loueur avant la réservation. La caution est réglée au loueur, en dehors du prix de la location.`]);
  qr.push([`Comment réserver une voiture à ${v} ?`,
    `Choisissez une voiture, indiquez vos dates et envoyez votre demande. Le loueur confirme, puis vous le réglez directement : VIT AUTO met en relation et n'encaisse pas le prix de la location.`
    + (d.reservationInstantanee ? (d.reservationInstantanee > 1 ? ` ${d.reservationInstantanee} annonces acceptent la réservation instantanée.` : " 1 annonce accepte la réservation instantanée.") : "")]);
  if (d.marques.length) {
    qr.push([`Quelles voitures peut-on louer à ${v} ?`,
      `Marques disponibles : ${d.marques.join(", ")}.` + (d.automatiques ? ` ${d.automatiques} voiture${d.automatiques > 1 ? "s" : ""} à boîte automatique.` : "")]);
  }
  return qr;
}

function html({ slug, d, autresVilles }) {
  const chemin = `/location-voiture/${slug}`;
  const url = SITE + chemin;
  const v = d.nomVille;
  const n = d.annonces.length;
  const titre = `Location de voiture à ${v} — VIT AUTO`;
  const description = `${n} voiture${n > 1 ? "s" : ""} à louer à ${v} chez ${d.loueurs} loueur${d.loueurs > 1 ? "s" : ""} vérifié${d.loueurs > 1 ? "s" : ""}`
    + (d.prixMin != null ? `, à partir de ${prix(d.prixMin, d.devise)} par jour` : "")
    + `. Prix fixé par le loueur, contact et paiement directs.`;
  const faq = faqVille(d);
  const ld = [
    {
      "@context": "https://schema.org", "@type": "Service", name: `Location de voiture à ${v}`, serviceType: "Car Rental",
      provider: { "@type": "AutoDealer", name: "VIT AUTO", url: SITE }, areaServed: { "@type": "City", name: v }, url,
      ...(d.prixMin != null ? { offers: { "@type": "AggregateOffer", priceCurrency: d.devise, lowPrice: d.prixMin, offerCount: n } } : {}),
    },
    {
      "@context": "https://schema.org", "@type": "FAQPage", inLanguage: "fr",
      mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
    },
  ];
  const lignes = d.annonces.slice(0, MAX_ANNONCES).map((a) => {
    const details = [
      a.prixJour != null && `${prix(a.prixJour, a.devise)} / jour`,
      a.transmission, a.carburant,
      a.caution != null && `caution ${prix(a.caution, a.deviseCaution)}`,
      a.instantBook && "réservation instantanée",
      a.loueur && `loueur : ${a.loueur}`,
    ].filter(Boolean).join(" · ");
    return `<li><a href="${SITE}/vehicle/${echapper(a.id)}">${echapper(a.titre)}</a> — ${echapper(details)}</li>`;
  }).join("");
  const robots = n >= MIN_ANNONCES_INDEXABLES ? "index, follow" : "noindex, follow";
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8">
<title>${echapper(titre)}</title>
<meta name="description" content="${echapper(description)}">
<meta name="robots" content="${robots}">
<link rel="canonical" href="${echapper(url)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="VIT AUTO">
<meta property="og:locale" content="fr_FR">
<meta property="og:title" content="${echapper(titre)}">
<meta property="og:description" content="${echapper(description)}">
<meta property="og:image" content="${SITE}/og-vit-auto.jpg">
<meta property="og:url" content="${echapper(url)}">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>
</head><body><main>
<nav><a href="${SITE}/">VIT AUTO</a> › <a href="${SITE}/catalogue?mode=Louer">Location</a> › ${echapper(v)}</nav>
<h1>Location de voiture à ${echapper(v)}</h1>
<p>${echapper(description)}</p>
${d.marques.length ? `<p>Marques disponibles à ${echapper(v)} : ${echapper(d.marques.join(", "))}.</p>` : ""}
<h2>Voitures à louer à ${echapper(v)}</h2>
<ul>${lignes}</ul>
${n > MAX_ANNONCES ? `<p><a href="${SITE}/catalogue?location=${encodeURIComponent(v)}">Voir les ${n} voitures à ${echapper(v)}</a></p>` : ""}
<h2>Questions fréquentes</h2>
${faq.map(([q, a]) => `<h3>${echapper(q)}</h3><p>${echapper(a)}</p>`).join("")}
${autresVilles.length ? `<h2>Autres villes</h2><ul>${autresVilles.map((c) => `<li><a href="${SITE}/location-voiture/${echapper(c.slug)}">Location de voiture à ${echapper(c.nom)}</a> (${c.n})</li>`).join("")}</ul>` : ""}
<p><a href="${SITE}/partenaires">Vous êtes loueur ? Publiez votre flotte sur VIT AUTO</a></p>
<p>VIT AUTO — VIT GLOBAL TECHNOLOGIES GROUP SARLAU, Casablanca, Maroc. contact@vit-auto.com</p>
</main></body></html>`;
}

async function autresVillesDe(slug) {
  const horsTest = await clauseHorsComptesDeTest("owner");
  const lignes = await Vehicle.aggregate([
    { $match: { status: "approved", type: "location", available: { $ne: false }, demo: { $ne: true }, ...(horsTest || {}) } },
    { $group: { _id: "$ville", n: { $sum: 1 } } },
  ]);
  const parSlug = new Map();
  for (const l of lignes) {
    const s = slugifyVille(l._id);
    if (!s || s === slug) continue;
    const e = parSlug.get(s) || { slug: s, nom: l._id, n: 0, max: 0 };
    e.n += l.n;
    if (l.n > e.max) { e.max = l.n; e.nom = l._id; }
    parSlug.set(s, e);
  }
  return [...parSlug.values()].filter((c) => c.n >= MIN_ANNONCES_INDEXABLES).sort((a, b) => b.n - a.n).slice(0, 12);
}

export const pageVilleLocation = async (req, res) => {
  const slug = slugifyVille(req.params.ville);
  try {
    const d = await donneesVilleLocation(slug);
    res.set({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=1800" });
    if (!d.nomVille) {
      // Ville inconnue : page minimale en noindex, jamais une erreur pour un robot.
      return res.status(200).send(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Location de voiture — VIT AUTO</title><meta name="robots" content="noindex, follow"><link rel="canonical" href="${SITE}/catalogue?mode=Louer"></head><body><a href="${SITE}/catalogue?mode=Louer">Voir les voitures à louer sur VIT AUTO</a></body></html>`);
    }
    res.status(200).send(html({ slug, d, autresVilles: await autresVillesDe(slug) }));
  } catch (err) {
    logger.error("pageVilleLocation:", err);
    res.status(503).set("Retry-After", "120").send("Service momentanément indisponible");
  }
};
