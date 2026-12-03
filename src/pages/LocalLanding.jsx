import { useMemo } from "react";
import { Link, useParams } from "react-router-dom";
import VehicleCard from "../components/VehicleCard/VehicleCard";
import { useVehicles } from "../context/VehicleContext";
import { useCurrency } from "../context/CurrencyContext";
import { useDocumentMeta } from "../hooks/useDocumentMeta";
import { slugifyCity } from "../constants/citySlug";
import { useI18n } from "../context/I18nContext";
import { deviseDesPrix, montantEnUSD } from "../utils/prixAnnonce";

// Page d'entrée par VILLE — le seul levier de référencement local qui manquait.
//
// Le catalogue est une URL unique dont les filtres vivent côté client : une
// recherche « location voiture Abidjan » ne pouvait remonter aucune page, faute
// de titre, d'adresse et de contenu correspondant à cette requête. Chaque ville
// réellement desservie a désormais son adresse propre, son titre, ses annonces
// et ses données structurées.
//
// Le contenu est ENTIÈREMENT dérivé des annonces réelles (nombre, prix
// minimum, marques présentes) : aucune phrase de remplissage, aucun chiffre
// décoratif. Une page locale qui promet ce qu'elle n'a pas dessert autant le
// visiteur que le référencement.

// Les libellés sont des CLÉS, plus des gabarits français : la page est servie
// en cinq langues (/en/location-voiture/abidjan…) et déclare son hreflang.
// Le segment d'adresse, lui, reste français dans toutes les langues — le
// traduire casserait les 643 adresses déjà indexées et les liens partagés,
// pour un gain que Google tire de toute façon du CONTENU de la page.
const MODES = {
  location: {
    listingType: "location",
    h1:       "ville.h1Rent",
    titre:    "ville.titleRent",
    compteUn: "ville.countRentOne",
    comptePl: "ville.countRentMany",
    prixCle:  "ville.fromPerDay",
    autre:    { chemin: "achat-voiture", libelle: "ville.otherSale" },
  },
  vente: {
    listingType: "vente",
    h1:       "ville.h1Sale",
    titre:    "ville.titleSale",
    compteUn: "ville.countSaleOne",
    comptePl: "ville.countSaleMany",
    prixCle:  "ville.from",
    autre:    { chemin: "location-voiture", libelle: "ville.otherRent" },
  },
};

export default function LocalLanding({ mode = "location" }) {
  const { ville: slug } = useParams();
  const { vehicles } = useVehicles();
  const { fmtUSD, rateFromUSD } = useCurrency();
  const { t } = useI18n();
  const cfg = MODES[mode] || MODES.location;

  // Annonces publiées dans cette ville, pour ce mode.
  const { annonces, nomVille, autresVilles } = useMemo(() => {
    const dispo = (vehicles || []).filter((v) => v.ville && v.listingType === cfg.listingType);
    const correspond = dispo.filter((v) => slugifyCity(v.ville) === slug);
    // Le nom affiché vient de la donnée, pas du slug : « abidjan » redevient
    // « Abidjan » tel que le partenaire l'a saisi, jamais une capitalisation
    // devinée qui écorcherait « Bouaké » ou « Saint-Louis ».
    const nom = correspond[0]?.ville
      || String(slug || "").replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

    const compte = new Map();
    for (const v of dispo) {
      const s = slugifyCity(v.ville);
      if (s === slug) continue;
      compte.set(s, { slug: s, nom: v.ville, n: (compte.get(s)?.n || 0) + 1 });
    }
    return {
      annonces: correspond,
      nomVille: nom,
      autresVilles: [...compte.values()].sort((a, b) => b.n - a.n).slice(0, 12),
    };
  }, [vehicles, slug, cfg.listingType]);

  // Prix dans la devise de chaque annonce (2026-12-03) : comparés au pivot
  // USD ; l'offre schema.org garde le prix réel et sa devise.
  const moinsChere = useMemo(() => {
    let min = null;
    for (const v of annonces) {
      const p = cfg.listingType === "vente" ? v.priceForSale : v.pricePerDay;
      if (!(typeof p === "number" && p > 0)) continue;
      const usd = montantEnUSD(v, p, rateFromUSD);
      if (!min || usd < min.usd) min = { usd, prix: p, devise: deviseDesPrix(v) };
    }
    return min;
  }, [annonces, cfg.listingType, rateFromUSD]);
  const prixMin = moinsChere?.usd ?? null;

  const marques = useMemo(
    () => [...new Set(annonces.map((v) => v.marque).filter(Boolean))].slice(0, 8),
    [annonces]
  );

  const url = `https://vit-auto.com/${mode === "vente" ? "achat-voiture" : "location-voiture"}/${slug}`;
  // Composée de morceaux traduits, jamais concaténée en français : « 3
  // véhicules à louer à Abidjan, à partir de … » n'a pas le même ordre de mots
  // en arabe ou en chinois.
  const description = annonces.length
    ? t(annonces.length > 1 ? cfg.comptePl : cfg.compteUn, { n: annonces.length, ville: nomVille })
      + (prixMin ? t(cfg.prixCle, { prix: fmtUSD(prixMin) }) : "")
      + t("ville.descTail")
    : t("ville.empty", { ville: nomVille });

  useDocumentMeta({
    title: t(cfg.titre, { ville: nomVille }),
    description,
    url,
    // Une ville sans annonce est une page mince : la laisser indexable
    // fabriquerait des dizaines d'adresses sans contenu, ce que les moteurs
    // sanctionnent — et ce que l'utilisateur déteste trouver.
    robots: annonces.length ? undefined : "noindex, follow",
    // Contenu entièrement traduit (y compris le pied de page) : la page peut
    // déclarer ses cinq versions aux moteurs.
    traduite: true,
    structuredData: annonces.length
      ? {
          "@context": "https://schema.org",
          "@type": "Service",
          name: t(cfg.h1, { ville: nomVille }),
          serviceType: cfg.listingType === "vente" ? "Car Sales" : "Car Rental",
          provider: { "@type": "AutoDealer", name: "VIT AUTO", url: "https://vit-auto.com" },
          areaServed: { "@type": "City", name: nomVille },
          url,
          ...(prixMin
            ? { offers: { "@type": "Offer", priceCurrency: moinsChere.devise, price: moinsChere.prix, availability: "https://schema.org/InStock" } }
            : {}),
        }
      : null,
  });

  return (
    <div style={{ maxWidth: 1180, margin: "0 auto", padding: "2rem 1.25rem 3rem" }}>
      <nav style={{ fontSize: ".8rem", color: "#64748b", marginBottom: 12 }}>
        <Link to="/" style={{ color: "#64748b" }}>{t("nav.home")}</Link>
        {" › "}
        <Link to="/catalogue" style={{ color: "#64748b" }}>{t("nav.catalogue")}</Link>
        {" › "}<span style={{ color: "#0f1b3f", fontWeight: 700 }}>{nomVille}</span>
      </nav>

      <h1 style={{ fontSize: "1.7rem", color: "#0f1b3f", margin: "0 0 8px" }}>{t(cfg.h1, { ville: nomVille })}</h1>
      <p style={{ color: "#475569", fontSize: ".95rem", maxWidth: 760, lineHeight: 1.55 }}>{description}</p>

      {marques.length > 0 && (
        <p style={{ color: "#64748b", fontSize: ".85rem", marginTop: 4 }}>
          {t("ville.brands", { ville: nomVille, marques: marques.join(", ") })}
        </p>
      )}

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", margin: "16px 0 24px" }}>
        <Link to={`/catalogue?location=${encodeURIComponent(nomVille)}`}
          style={{ padding: "9px 16px", borderRadius: 10, background: "#0f1b3f", color: "#fff", fontWeight: 700, fontSize: ".85rem", textDecoration: "none" }}>
          {t("ville.seeAll", { ville: nomVille })}
        </Link>
        <Link to={`/${cfg.autre.chemin}/${slug}`}
          style={{ padding: "9px 16px", borderRadius: 10, border: "1.5px solid #dbe2ef", color: "#1a3a6e", fontWeight: 700, fontSize: ".85rem", textDecoration: "none" }}>
          {t(cfg.autre.libelle, { ville: nomVille })}
        </Link>
      </div>

      {annonces.length === 0 ? (
        <p style={{ color: "#64748b" }}>
          {t("ville.noListing", { ville: nomVille })}{" "}
          <Link to="/catalogue" style={{ color: "#0f1b3f", fontWeight: 700 }}>{t("ville.browseAll")}</Link>.
        </p>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 18 }}>
          {annonces.map((v) => <VehicleCard key={v.id || v._id} car={v} />)}
        </div>
      )}

      {autresVilles.length > 0 && (
        <section style={{ marginTop: 36, paddingTop: 20, borderTop: "1.5px solid #e2e8f0" }}>
          <h2 style={{ fontSize: "1rem", color: "#0f1b3f", marginBottom: 10 }}>{t("ville.otherCities")}</h2>
          {/* Maillage interne : sans ces liens, chaque page locale serait une
              impasse que les moteurs n'atteindraient que par le sitemap. */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {autresVilles.map((c) => (
              <Link key={c.slug} to={`/${mode === "vente" ? "achat-voiture" : "location-voiture"}/${c.slug}`}
                style={{ padding: ".35rem .75rem", borderRadius: 999, background: "#fff", border: "1px solid #dbe2ef", color: "#1a3a6e", fontSize: ".8rem", fontWeight: 600, textDecoration: "none" }}>
                {c.nom} ({c.n})
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
