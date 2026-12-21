import Ico from "../components/Icone/Ico";
import { useParams, useNavigate } from "react-router-dom";
import { useDocumentMeta } from "../hooks/useDocumentMeta";
import { useEffect, useState } from "react";
import { useVehicles } from "../context/VehicleContext";
import VehicleCard from "../components/VehicleCard/VehicleCard";
import { DriverCard, ActivityCard, PartCard } from "./Catalogue";
import ReportButton from "../components/ReportButton/ReportButton";
import AvisRessource from "../components/AvisRessource/AvisRessource";
import { getCustomerServiceContact } from "../utils/customerServiceContact";
import styles from "./PartnerProfile.module.css";

const CERT_BADGE = {
  premium:   { icon: "⭐", label: "Partenaire Premium",   bg: "linear-gradient(135deg,#1e3a6e,#33508f)", color: "#fff" },
  fondateur: { icon: "🏆", label: "Partenaire Fondateur", bg: "linear-gradient(135deg,#d97706,#f59e0b)", color: "#fff" },
  verifie:   { icon: "🟢", label: "Partenaire Vérifié",   bg: "linear-gradient(135deg,#059669,#10b981)", color: "#fff" },
};

export default function PartnerProfile() {
  // Deux adresses mènent ici : /partner/<id>, qui a toujours existé, et
  // /p/<nom>, l'adresse courte qu'un partenaire imprime sur sa carte de visite
  // (2026-09-25). La seconde doit d'abord être traduite en identifiant — tout
  // le reste de la page en dépend.
  const { id: idParam, slug } = useParams();
  const navigate = useNavigate();
  const { vehicles, drivers, activities, parts } = useVehicles();
  const [partner, setPartner] = useState(null);
  const [profilCharge, setProfilCharge] = useState(false);
  const [certBadge, setCertBadge] = useState(null);

  const [idDuSlug, setIdDuSlug] = useState(null);
  const [slugIntrouvable, setSlugIntrouvable] = useState(false);
  const id = idParam || idDuSlug;

  useEffect(() => {
    if (idParam || !slug) return undefined;
    let annule = false;
    fetch(`/api/partenaires/p/${encodeURIComponent(slug)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (annule) return;
        if (d?.id) setIdDuSlug(d.id); else setSlugIntrouvable(true);
      })
      .catch(() => { if (!annule) setSlugIntrouvable(true); });
    return () => { annule = true; };
  }, [idParam, slug]);

  useEffect(() => {
    if (!id) return;
    // Profil partenaire + certification en parallèle
    Promise.all([
      fetch(`/api/users/${id}/public`).then((r) => r.ok ? r.json() : null).catch(() => null),
      fetch(`/api/certification/public/${id}`).then((r) => r.ok ? r.json() : null).catch(() => null),
    ]).then(([partnerData, certData]) => {
      setPartner(partnerData);
      if (certData?.certificationBadge && certData.certificationBadge !== "none") {
        setCertBadge({ ...CERT_BADGE[certData.certificationBadge], score: certData.certificationScore, statement: certData.publicStatement });
      }
    }).finally(() => setProfilCharge(true));
  }, [id]);

  // « Chargement » se DÉDUIT, il ne se pose pas : tant que le slug n'est pas
  // résolu, on ne conclut pas à l'absence de partenaire, sinon l'adresse
  // courte affiche « introuvable » le temps d'un aller-retour réseau — sur la
  // page même que le partenaire vient de faire imprimer.
  const loading = !!(idParam || slug) && !slugIntrouvable && !profilCharge;

  // ── La flotte vient du SERVEUR, pas du catalogue déjà chargé ─────────────
  // Filtrer `useVehicles()` paraissait économique, mais ce contexte est paginé
  // à 100 annonces ET filtré sur le pays du visiteur. Mesuré en production le
  // 2026-09-24 sur le partenaire le plus fourni (270 annonces) : 12 % de sa
  // flotte visible depuis le Maroc, 1 % sans pays détecté, et ZÉRO depuis la
  // Côte d'Ivoire. Un partenaire qui partageait son lien à un client à
  // l'étranger l'envoyait sur une page vide.
  //
  // `country=INTL` est délibéré : on regarde CE partenaire, on ne parcourt pas
  // le catalogue de son propre pays. Le filtre pays n'a aucun sens ici.
  const [flotte, setFlotte] = useState(null);
  useEffect(() => {
    if (!id) return undefined;
    let annule = false;
    fetch(`/api/vehicles?owner=${encodeURIComponent(id)}&country=INTL&limit=100`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!annule) setFlotte(d?.vehicles || []); })
      .catch(() => { if (!annule) setFlotte([]); });
    return () => { annule = true; };
  }, [id]);

  const ownerOf = (x) => String(x.ownerId || x.owner?._id || x.owner?.id || x.owner);
  // Repli sur le contexte tant que la requête n'a pas répondu : la page reste
  // utile pendant le chargement plutôt que d'afficher « aucun véhicule ».
  const partnerVehicles = (flotte ?? vehicles.filter((v) => ownerOf(v) === String(id)))
    .filter((v) => v.available !== false);
  // Un partenaire loisirs ou chauffeur n'a AUCUN véhicule : sa page publique
  // affichait « Aucun véhicule disponible » alors qu'il a des annonces
  // (2026-09-14, NEMO Diving). Chauffeurs, activités et pièces restent servis
  // par le contexte : leurs volumes se comptent en dizaines, pas en centaines.
  const partnerDrivers    = (drivers || []).filter((d) => ownerOf(d) === String(id));
  const partnerActivities = (activities || []).filter((a) => ownerOf(a) === String(id));
  // Pièces détachées : secteur distinct des loisirs, section à part.
  const partnerParts = (parts || []).filter((p) => ownerOf(p) === String(id));
  const totalListings = partnerVehicles.length + partnerDrivers.length + partnerActivities.length + partnerParts.length;

  const displayName = partner?.business?.companyName
    || (partner ? `${partner.firstName || ""} ${partner.lastName || ""}`.trim() : null)
    || "Partenaire";

  const partnerType = {
    agency:     "Agence de location",
    dealer:     "Concessionnaire",
    individual: "Particulier",
    fleet:      "Gestionnaire de flotte",
    leasing_co: "Société de leasing",
  }[partner?.partnerType] || {
    loueur:      "Location de véhicules",
    vendeur:     "Vente de véhicules",
    exportateur: "Import / export de véhicules",
    chauffeur:   "Chauffeur professionnel",
    loisirs:     "Activités & loisirs",
    pieces:      "Pièces détachées",
  }[partner?.partnerActivity] || "Partenaire";

  const logo = partner?.business?.logo || partner?.profilePhoto || null;

  // ── Ce que voit un moteur, et ce que montre un partage WhatsApp ─────────
  // Cette page n'appelait pas useDocumentMeta : elle gardait donc le titre, la
  // description ET l'adresse canonique de la page d'accueil. Deux conséquences
  // mesurées le 2026-09-25 :
  //
  //  - un partenaire qui partage son lien (fonction livrée la veille) affiche
  //    l'aperçu générique de VIT AUTO au lieu de son nom et de sa flotte ;
  //  - la balise canonique désignait l'accueil, ce qui revient à dire à un
  //    moteur « cette page est un doublon de la page d'accueil ».
  //
  // Le canonique pointe sur l'adresse COURTE quand elle existe : c'est celle
  // que le partenaire imprime et partage, et deux adresses pour une même page
  // se disputeraient le référencement.
  const villeDuPartenaire = partner?.defaultLocation?.city;
  useDocumentMeta(partner ? {
    title: `${displayName}${villeDuPartenaire ? ` — ${villeDuPartenaire}` : ""}`,
    description: partner?.business?.description
      || `${displayName} sur VIT AUTO : ${totalListings > 0 ? `${totalListings} annonce${totalListings > 1 ? "s" : ""} à réserver` : "profil partenaire"}${villeDuPartenaire ? ` à ${villeDuPartenaire}` : ""}. Réservation en ligne, paiement direct au partenaire.`,
    image: logo || undefined,
    url: `https://vit-auto.com${slug ? `/p/${slug}` : `/partner/${id}`}`,
    structuredData: {
      "@context": "https://schema.org",
      "@type": "LocalBusiness",
      name: displayName,
      ...(partner?.business?.description ? { description: partner.business.description } : {}),
      ...(logo ? { image: logo } : {}),
      ...(villeDuPartenaire ? { address: { "@type": "PostalAddress", addressLocality: villeDuPartenaire, ...(partner?.country ? { addressCountry: partner.country } : {}) } } : {}),
      ...(partner?.rating?.count ? {
        aggregateRating: { "@type": "AggregateRating", ratingValue: partner.rating.average, reviewCount: partner.rating.count },
      } : {}),
      url: `https://vit-auto.com${slug ? `/p/${slug}` : `/partner/${id}`}`,
    },
    // Une vitrine sans aucune annonce est une page mince : l'annoncer aux
    // moteurs dessert le site entier. Elle reste évidemment partageable.
    robots: totalListings === 0 ? "noindex, follow" : undefined,
  } : {});

  if (loading) {
    return (
      <div className={styles.page}>
        <div className={styles.loading}>Chargement du profil…</div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <button className={styles.backBtn} onClick={() => navigate(-1)}>← Retour</button>

      {/* ── En-tête partenaire ── */}
      <div className={styles.header}>
        <div className={styles.avatar}>
          {logo ? (
            <img src={logo} alt={displayName} />
          ) : (
            <span className={styles.avatarIcon}><Ico e="🤝" /></span>
          )}
          {partner?.isFounder && (
            <span className={styles.founderBadge}><Ico e="🏆" /> Fondateur</span>
          )}
        </div>

        <div className={styles.info}>
          <div className={styles.nameRow}>
            <h1>{displayName}</h1>
            {/* ── Badge de certification VIT AUTO ── */}
            {certBadge && (
              <span
                className={styles.certificationBadge}
                style={{ background: certBadge.bg, color: certBadge.color }}
                title={`Certifié par VIT AUTO — Score ${certBadge.score}/100`}
              >
                <Ico e={certBadge.icon} /> {certBadge.label}
              </span>
            )}
            {/* Badge « Entreprise vérifiée » (21/12/2026) : registre de
                commerce contrôlé par l'équipe VIT AUTO. */}
            {partner?.entrepriseVerifiee && (
              <span className={styles.certificationBadge} style={{ background: "#eef1f8", color: "#1e3a6e" }}
                title="Registre de commerce contrôlé par VIT AUTO">
                <Ico e="🏢" /> Entreprise vérifiée
              </span>
            )}
          </div>
          <p className={styles.type}>{partnerType}</p>
          {partner?.rating?.count > 0 && (
            <p className={styles.location} title={`${partner.rating.average}/5 sur ${partner.rating.count} avis (agence, véhicules et chauffeurs confondus)`}>
              <span style={{ color: "#f59e0b", letterSpacing: 1 }}>
                {"★".repeat(Math.round(partner.rating.average))}{"☆".repeat(5 - Math.round(partner.rating.average))}
              </span>
              <span style={{ marginLeft: 6, fontWeight: 700 }}>{partner.rating.average.toFixed(1)}</span>
              <span style={{ marginLeft: 4, color: "#94a3b8" }}>({partner.rating.count} avis)</span>
            </p>
          )}
          {partner?.defaultLocation?.city && (
            <p className={styles.location}><Ico e="📍" /> {partner.defaultLocation.city}</p>
          )}
          {partner?.business?.companyName && partner?.firstName && (
            <p className={styles.contact}><Ico e="👤" /> {partner.firstName} {partner.lastName}</p>
          )}
          {partner?.business?.description && (
            <p className={styles.description}>{partner.business.description}</p>
          )}
          {/* Aucun contact direct partenaire n'est plus jamais exposé (audit
              2026-08) — l'appel passe uniquement par le service client VIT AUTO
              dédié au pays du partenaire. */}
          {partner && (
            <a href={`tel:${getCustomerServiceContact(partner.country).tel}`} className={styles.phoneLink}>
              <Ico e="📞" /> Appeler le service client VIT AUTO
            </a>
          )}
          <div style={{ marginTop: 10 }}>
            <ReportButton targetType="user" targetId={id} compact />
          </div>

          {/* ── Explication badge VIT AUTO ── */}
          {certBadge && (
            <div className={styles.certExplainer}>
              <div className={styles.certExplainerInner}>
                <span className={styles.certExplainerIcon}><Ico e="🛡" /></span>
                <div>
                  <p className={styles.certExplainerTitle}>Vérifié par VIT AUTO</p>
                  <p className={styles.certExplainerSub}>
                    Ce partenaire a été soumis à un processus de certification rigoureux :
                    vérification de l'entreprise, identité du représentant, activité commerciale,
                    compte bancaire professionnel et documents d'export.
                  </p>
                  {certBadge.statement && (
                    <p className={styles.certStatement}>"{certBadge.statement}"</p>
                  )}
                </div>
              </div>
              <div className={styles.certScore}>
                <svg width="48" height="48" viewBox="0 0 48 48">
                  <circle cx="24" cy="24" r="19" fill="none" stroke="#e2e8f0" strokeWidth="4" />
                  <circle
                    cx="24" cy="24" r="19"
                    fill="none"
                    stroke="#f59e0b"
                    strokeWidth="4"
                    strokeLinecap="round"
                    strokeDasharray={`${2 * Math.PI * 19}`}
                    strokeDashoffset={`${2 * Math.PI * 19 * (1 - (certBadge.score || 0) / 100)}`}
                    transform="rotate(-90 24 24)"
                  />
                  <text x="24" y="28" textAnchor="middle" fontSize="10" fontWeight="800" fill="#0f172a">
                    {certBadge.score}%
                  </text>
                </svg>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── Avis sur l'agence (réservations du site et clients invités) ── */}
      {id && partner && <AvisRessource targetType="partner" targetId={id} />}

      {/* ── Catalogue du partenaire ── */}
      <div className={styles.catalogueSection}>
        <h2>
          Catalogue de {displayName}
          <span className={styles.count}>{totalListings} annonce{totalListings !== 1 ? "s" : ""}</span>
        </h2>

        {totalListings === 0 ? (
          <div className={styles.empty}>
            <span><Ico e="🗂️" /></span>
            <p>Aucune annonce disponible pour ce partenaire.</p>
            <button onClick={() => navigate("/catalogue")}>Voir le catalogue général</button>
          </div>
        ) : (
          <>
            {partnerVehicles.length > 0 && (
              <div className={styles.grid}>
                {partnerVehicles.map((car) => (
                  <VehicleCard key={car._id || car.id} car={car} />
                ))}
              </div>
            )}
            {partnerActivities.length > 0 && (
              <>
                <h3 className={styles.subTitle}><Ico e="🎈" /> Activités & loisirs ({partnerActivities.length})</h3>
                <div className={styles.grid}>
                  {partnerActivities.map((a) => <ActivityCard key={a._id} a={a} />)}
                </div>
              </>
            )}
            {partnerParts.length > 0 && (
              <>
                <h3 className={styles.subTitle}><Ico e="🔩" /> Pièces détachées ({partnerParts.length})</h3>
                <div className={styles.grid}>
                  {partnerParts.map((p) => <PartCard key={p._id} p={p} />)}
                </div>
              </>
            )}
            {partnerDrivers.length > 0 && (
              <>
                <h3 className={styles.subTitle}><Ico e="🧑‍✈️" /> Chauffeurs ({partnerDrivers.length})</h3>
                <div className={styles.grid}>
                  {partnerDrivers.map((d) => <DriverCard key={d._id} d={d} />)}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
