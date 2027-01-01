import Ico from "../components/Icone/Ico";
import { useState, useEffect, useRef } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useCurrency } from "../context/CurrencyContext";
import { grilleDuPays, GRILLES_PAYS_REPLI } from "../utils/grillePays";
import { useI18n } from "../context/I18nContext";
import { PAYMENTS_ENABLED_FALLBACK } from "../config/featureFlags";
import { achatsNumeriquesPermis, MESSAGE_ACHAT_HORS_APP } from "../utils/achatsNumeriques";
import { PLAN_INCLUDED_BOOSTS } from "../constants/subscriptionPlans";
import { pluriel } from "../utils/localeLangue";
import { PLAN_SEATS, PLAN_SUPPORT_SLA_HOURS, PLACES_VITRINE_PAR_PLAN, LIBELLE_PLAN, PLAN_SECTEURS, PLAN_QUOTA_ANNONCES, FIN_IMMUNITE_QUOTAS, OUTILS_PAR_SECTEUR, SOCLE_GRATUIT, GRATUIT_PAR_SECTEUR, DUREES_ABONNEMENT, MOIS_FACTURES } from "../constants/planFeatures";
import { ACTIVITIES, SECTEUR_LABELS, secteursDuPartenaire } from "../constants/partnerTaxonomy";
import { libelleTraduit } from "../i18n/libelles";
import styles from "./Plans.module.css";
import ComparatifFormules from "../components/ComparatifFormules/ComparatifFormules.jsx";
import { useDocumentMeta } from "../hooks/useDocumentMeta";
import { useOffrePartenaire, dateFinOffre } from "../hooks/useOffrePartenaire";
import { GRILLES_COMMISSION_REPLI } from "../constants/grillesCommission";

// Repli affiché tant que GET /api/pricing/config n'a pas répondu — mêmes
// valeurs que server/config/defaultPricingConfig.js (source de vérité réelle).
const FALLBACK_PRICING = {
  // Miroir unique, vérifié contre le serveur (constants/grillesCommission.js).
  commissions: GRILLES_COMMISSION_REPLI,
  foundingPartner: {
    durationMonths: 12,
    entreprise:  { location: 0.10, vente: 0.02, import_export: 0.03, chauffeur: 0.10, activite: 0.10, piece: 0.05, piece_import: 0.05 },
    particulier: { location: 0.10, vente: 0.02, import_export: 0.03, chauffeur: 0.10, activite: 0.10, piece: 0.05, piece_import: 0.05 },
  },
  serviceFee: { actif: false, percent: 0.005 },
  subscriptions: {
    individuel_plus: { priceMAD: 99 },
    business:         { priceMAD: 199 },
    exportateur:      { priceMAD: 499 },
  },
  grillesPays: GRILLES_PAYS_REPLI,
};

const HOW_IT_WORKS = [
  { icon: "📋", key: "plans.how1" },
  { icon: "✅", key: "plans.how2" },
  { icon: "🔒", key: "plans.how3" },
  { icon: "💰", key: "plans.how4" },
];

// Métier (onglet) → clé de la grille des commissions.
const CLE_COMMISSION = { loueur: "location", vendeur: "vente", exportateur: "import_export", chauffeur: "chauffeur", loisirs: "activite", pieces: "piece" };

// Avantages affichés avant « Voir les N autres avantages ».
const AVANTAGES_VISIBLES = 8;
// Renouvellement proposé dans les 30 derniers jours de la formule (28/12/2026).
// Bouton « Renouveler » d'une formule payée : à partir de J-7 (rappels J-7 et
// J-3, exploitant 01/01/2027). Offre Partenaire Fondateur : relais du Pro
// commandable dans ses 30 derniers jours.
const JOURS_RENOUVELLEMENT = 7;
const JOURS_RELAIS_FONDATEUR = 30;

const pct = (rate) => rate == null ? "—" : `${Math.round(rate * 1000) / 10} %`;

export default function Plans() {
  // `t` d'abord : useDocumentMeta le lit, et lire une const déclarée plus bas
  // plante toute la page (règle vit/lecture-avant-declaration).
  const { t, lang } = useI18n();

  // Métadonnées propres à cette page. Sans cet appel, elle hérite du titre
  // générique d'index.html — les 153 URLs du sitemap apparaissaient toutes
  // identiques dans les résultats de recherche (voir hooks/useDocumentMeta.js).
  useDocumentMeta({
    title: t("plans.hero.title"),
    description: t("plans.metaDesc"),
    traduite: true,
  });

  const { isAuthenticated, token, user } = useAuth();
  // Secteur dont on montre les outils : celui du partenaire connecté, sinon
  // Location — le visiteur change d'onglet. Même prix et même palier pour
  // tous les métiers ; seul le contenu affiché varie.
  const [secteur, setSecteur] = useState(() => secteursDuPartenaire(user)[0] || "loueur");
  const [secteurChoisi, setSecteurChoisi] = useState(false);
  // Refonte 17/12 : chaque carte montre ses premiers avantages, le reste se
  // déplie (la carte Pro alignait ~25 lignes sur mobile). Le surplus reste
  // dans la page, masqué en CSS : lu par les robots et les lecteurs d'écran.
  const [listesOuvertes, setListesOuvertes] = useState({});
  // Durée (exploitant, 01/01/2027) : 1, 6 ou 12 mois — 6 mois au prix de 5,
  // 12 au prix de 10 (« 2 mois offerts » depuis le 17/12/2026).
  const [duree, setDuree] = useState(1);
  // La session se résout après le premier rendu : on suit le secteur du
  // compte dès qu'il arrive, sauf si le visiteur a déjà cliqué un onglet.
  const secteurDuCompte = secteursDuPartenaire(user)[0] || null;
  useEffect(() => {
    if (secteurDuCompte && !secteurChoisi) setSecteur(secteurDuCompte);
  }, [secteurDuCompte, secteurChoisi]);
  const { fmtFromMAD, formatLiteral, symboleDe, countryCode, COUNTRIES_CONFIG } = useCurrency();
  const navigate = useNavigate();
  const [activating,  setActivating]  = useState(null);
  // Retour de la commande (28/12/2026) : une erreur (code promo invalide,
  // tarification indisponible…) s'affichait en vert comme une réussite, et le
  // bandeau, en haut de la grille, restait hors de l'écran sur mobile.
  const [retour,      setRetour]      = useState(null); // { texte, erreur }
  const retourRef = useRef(null);
  useEffect(() => {
    if (retour) retourRef.current?.scrollIntoView?.({ behavior: "smooth", block: "center" });
  }, [retour]);
  const [pricing,     setPricing]     = useState(FALLBACK_PRICING);
  // Grille fixe du pays (2026-12-03, « zéro conversion ») : celui du compte,
  // sinon celui du visiteur. Le prix s'affiche dans la devise de cette grille.
  const paysGrille = String(user?.country || countryCode || "MA").toUpperCase();
  const grille = grilleDuPays(pricing.grillesPays, paysGrille, COUNTRIES_CONFIG?.find((c) => c.code === paysGrille)?.currency);
  const prixGrille = (palier) => grille?.abonnements?.[palier] ?? null;
  const [promoCode,   setPromoCode]   = useState("");

  // Ouverture des paiements : décidée par le SERVEUR (PAYMENTS_ENABLED), lue
  // dans la config publique. Repli fermé tant que la réponse n'est pas là.
  const paymentsOpen = pricing?.paymentsEnabled ?? PAYMENTS_ENABLED_FALLBACK;

  // Un plan payant demandé alors que le paiement en ligne n'est pas ouvert :
  // la demande part au support, qui l'active. « free » n'est pas concerné.
  const estDemandeSupport = (plan) => !paymentsOpen && plan.id !== "free";

  // Formule réelle du partenaire connecté (2026-12-12) : « free », « business »,
  // « exportateur » ou « offre » (Offre Partenaire Fondateur en cours). Lue sur
  // /api/subscriptions/outils, en lecture seule (contrairement à /me, qui crée
  // un abonnement) ; null pour un visiteur, un client ou un administrateur.
  const [formuleActuelle, setFormuleActuelle] = useState(null);
  // Fin de l'abonnement PAYÉ en cours : renouvellement proposé dans les
  // 7 derniers jours (exploitant, 01/01/2027), ajouté à cette date.
  const [finAbonnement, setFinAbonnement] = useState(null);
  // Fondateur : fin de l'offre, et relais du Pro déjà commandé (fin de la
  // formule payée au-delà de l'offre).
  const [finOffreFondateur, setFinOffreFondateur] = useState(null);
  const [relaisCommande, setRelaisCommande] = useState(null);
  const [renouvellementAuto, setRenouvellementAuto] = useState(false);
  // Relu après une commande : la formule est active tout de suite (01/01/2027).
  const [versionFormule, setVersionFormule] = useState(0);
  useEffect(() => {
    if (!token || user?.role !== "partenaire") { setFormuleActuelle(null); setFinAbonnement(null); setFinOffreFondateur(null); setRelaisCommande(null); return; }
    let actif = true;
    fetch("/api/subscriptions/outils", { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!actif || !d) return;
        // Abonnement payé en cours : il prime sur l'offre, sauf un Pro payé
        // par un Fondateur — l'Espace Pro lui est déjà offert, rien à renouveler.
        const ab = d.abonnement?.plan;
        if (ab === "exportateur" || (ab === "business" && d.statut !== "fondateur")) {
          setFormuleActuelle(d.abonnement.plan);
          setFinAbonnement(d.abonnement.jusquau || null);
          setRenouvellementAuto(!!d.abonnement.renouvellementAuto);
        } else if (d.statut === "fondateur") {
          setFormuleActuelle("offre");
          setFinOffreFondateur(d.fondateurJusquau || null);
          const relais = ab === "business" && d.fondateurJusquau && new Date(d.abonnement.jusquau) > new Date(d.fondateurJusquau);
          setRelaisCommande(relais ? d.abonnement.jusquau : null);
        }
        // Ancien Essentiel (individuel_plus) : plus vendu, rien à marquer.
        else if (d.statut === "plan") setFormuleActuelle(["free", "business", "exportateur"].includes(d.plan ?? "free") ? (d.plan ?? "free") : null);
      })
      .catch(() => {});
    return () => { actif = false; };
  }, [token, user?.role, versionFormule]);

  useEffect(() => {
    fetch("/api/pricing/config")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) setPricing(d); })
      .catch(() => {}); // repli déjà en place
  }, []);

  const immuniteEnCours = new Date() < FIN_IMMUNITE_QUOTAS;
  // La date suit la langue affichée : « 1 janvier 2027 » dans une phrase
  // anglaise trahirait que seule la moitié de la page est traduite.
  const finImmunite = FIN_IMMUNITE_QUOTAS.toLocaleDateString(lang === "zh" ? "zh-Hans" : lang, { day: "numeric", month: "long", year: "numeric" });
  const texteSecteurs = (plan) => {
    const n = PLAN_SECTEURS[plan];
    if (n === null) return t("plans.f.allSectors");
    return t(n > 1 ? "plans.f.nSectors" : "plans.f.oneSector", { n });
  };
  // Le quota ne s'applique qu'après l'immunité de lancement ; d'ici là, on le
  // dit tel quel — annoncer une limite qui ne s'applique pas encore ferait
  // fuir sans raison.
  const texteQuota = (plan) => {
    const q = PLAN_QUOTA_ANNONCES[plan];
    if (q === null) return t("plans.f.unlimitedAds");
    return immuniteEnCours
      ? t("plans.f.quotaUntil", { date: finImmunite, n: q })
      : t("plans.f.quota", { n: q });
  };
  const outils = (plan) => (OUTILS_PAR_SECTEUR[secteur]?.[plan] || []).map((o) => ({ ok: true, text: t(o.key) }));

  // Construit la liste des offres à partir de la tarification live — chaque
  // catégorie du cahier des charges (Particulier/Professionnel/Exportateur/
  // Entreprise) correspond à un palier Subscription.plan (voir server/models/Subscription.js).
  const PLANS = [
    {
      id: "free", planTier: null, name: LIBELLE_PLAN.free, price: 0, period: null,
      badge: null, color: "#64748b", icon: "🚀",
      desc: t("plans.desc.free"),
      // ⚠️ Ce palier listait trois manques (« classement prioritaire »,
      // « statistiques avancées », « badge Pro ») et taisait ce qu'il donne.
      // Le badge Pro n'est affiché nulle part dans le produit, et les
      // statistiques d'une annonce — ses vues — sont ouvertes à tous : deux
      // manques inventés. Le socle réel est désormais énuméré, plus le
      // gratuit PROPRE au métier affiché dans l'onglet.
      features: [
        { ok: true,  text: texteSecteurs("free") },
        { ok: true,  text: texteQuota("free") },
        ...SOCLE_GRATUIT.map((x) => ({ ok: true, text: t(x.key) })),
        ...(GRATUIT_PAR_SECTEUR[secteur] || []).map((x) => ({ ok: true, text: t(x.key) })),
        { ok: false, text: t("plans.f.topRank") },
        { ok: false, text: t("plans.f.perfStats") },
      ],
      cta: t("plans.currentPlan"), ctaDisabled: true, popular: false,
    },
    // Formules du 2026-12-11 : l'Espace Pro (`business`) comprend TOUS les
    // outils métier ; le Premium (`exportateur`) ajoute API, export des
    // statistiques, rapport mensuel et support 4 h. L'ancien Essentiel n'est
    // plus vendu.
    {
      id: "business", planTier: "business", name: LIBELLE_PLAN.business,
      price: prixGrille("business"), period: t("plans.perMonth"),
      badge: t("plans.badge.recommended"), color: "#f59e0b", icon: "🏆",
      desc: t("plans.desc.business"),
      features: [
        { ok: true,  text: t("plans.f.allOf", { plan: LIBELLE_PLAN.free }) },
        { ok: true,  text: texteSecteurs("business") },
        { ok: true,  text: texteQuota("business") },
        ...outils("business"),
        { ok: true,  text: t("plans.f.boosts", { n: PLAN_INCLUDED_BOOSTS.business }) },
        { ok: true,  text: t("plans.f.topRank") },
        { ok: true,  text: t("plans.f.perfStats") },
        { ok: true,  text: t("plans.f.shortLink", { lien: "vit-auto.com/p/<nom>" }) },
        // Découpage des formules (exploitant 31/12/2026) : outils passés au Pro.
        { ok: true,  text: t("plans.f.maFlotte") },
        { ok: true,  text: t("plans.f.fichierClients") },
        { ok: true,  text: t("plans.f.multiEntreprises") },
        { ok: true,  text: t("plans.f.userSeats", { n: PLAN_SEATS.business }) },
        { ok: true,  text: t("plans.f.support", { n: PLAN_SUPPORT_SLA_HOURS.business }) },
        { ok: true,  text: t(PLACES_VITRINE_PAR_PLAN.business > 1 ? "plans.f.seats" : "plans.f.seat", { n: PLACES_VITRINE_PAR_PLAN.business }) },
        { ok: false, text: t("plans.f.noStatsExport") },
        { ok: false, text: t("plans.f.apiAccess") },
      ],
      cta: t("plans.choosePlan", { plan: LIBELLE_PLAN.business }), ctaDisabled: false, popular: true,
    },
    {
      id: "exportateur", planTier: "exportateur", name: LIBELLE_PLAN.exportateur,
      price: prixGrille("exportateur"), period: t("plans.perMonth"),
      badge: t("plans.badge.volume"), color: "#0ea5e9", icon: "🌍",
      desc: t("plans.desc.exportateur"),
      features: [
        { ok: true,  text: t("plans.f.allOf", { plan: LIBELLE_PLAN.business }) },
        { ok: true,  text: texteSecteurs("exportateur") },
        { ok: true,  text: texteQuota("exportateur") },
        ...outils("exportateur"),
        { ok: true,  text: t("plans.f.boosts", { n: PLAN_INCLUDED_BOOSTS.exportateur }) },
        // Lot F3a (01/01/2027) : 2 « Accueil » incluses en Premium (server/constants/miseEnAvant.js).
        { ok: true,  text: t("plans.f.boostsAccueil", { n: 2 }) },
        { ok: true,  text: t("plans.f.topRankPlus") },
        { ok: true,  text: t("plans.f.statsExport") },
        { ok: true,  text: t("plans.f.monthlyReport") },
        { ok: true,  text: t("plans.f.apiSync") },
        { ok: true,  text: t("plans.f.userSeatsPlain", { n: PLAN_SEATS.exportateur }) },
        { ok: true,  text: t(PLACES_VITRINE_PAR_PLAN.exportateur > 1 ? "plans.f.seats" : "plans.f.seat", { n: PLACES_VITRINE_PAR_PLAN.exportateur }) },
        { ok: true,  text: t("plans.f.supportPrio", { n: PLAN_SUPPORT_SLA_HOURS.exportateur }) },
      ],
      cta: t("plans.choosePlan", { plan: LIBELLE_PLAN.exportateur }), ctaDisabled: false, popular: false,
    },
    // Carte « Entreprise — sur devis » retirée (exploitant, 2026-12-16).
  ].map((plan) => {
    // Bouton selon la personne (2026-12-12) : la carte Gratuit disait « Plan
    // actuel » à tout le monde, visiteur compris.
    const RANG = { free: 0, business: 1, exportateur: 2 };
    if (!(plan.id in RANG)) return plan;
    if (!formuleActuelle) {
      if (plan.id !== "free") {
        // Formules payantes réservées aux partenaires (28/12/2026) : un client
        // connecté est orienté vers la page Partenaires, un administrateur
        // n'a rien à commander.
        if (isAuthenticated && user?.role === "admin") return { ...plan, ctaDisabled: true };
        if (isAuthenticated && user?.role !== "partenaire") return { ...plan, cta: t("plans.becomePartner"), cible: "/partenaires" };
        return plan;
      }
      // Visiteur → inscription partenaire ; client connecté → page Partenaires ;
      // partenaire dont la formule se charge encore, ou administrateur → inerte.
      if (!isAuthenticated) return { ...plan, cta: t("plans.startFree"), ctaDisabled: false, cible: "/register?role=partenaire" };
      if (!["partenaire", "admin"].includes(user?.role)) return { ...plan, cta: t("plans.startFree"), ctaDisabled: false, cible: "/partenaires" };
      return { ...plan, cta: t("plans.free"), ctaDisabled: true };
    }
    const rangActuel = formuleActuelle === "offre" ? RANG.business : RANG[formuleActuelle];
    if (RANG[plan.id] > rangActuel) return plan;
    // Renouvellement de la formule en cours, dans ses 30 derniers jours.
    if (plan.id === formuleActuelle && finAbonnement) {
      const fin = new Date(finAbonnement);
      if (fin - new Date() <= JOURS_RENOUVELLEMENT * 86400000) {
        const date = fin.toLocaleDateString(lang === "zh" ? "zh-Hans" : lang, { day: "numeric", month: "long", year: "numeric" });
        // Reconduction automatique active : rien à commander (un second clic
        // ajouterait une période de plus) — elle se gère dans Ma formule.
        if (renouvellementAuto) return { ...plan, cta: t("plans.autoRenew", { date }), ctaDisabled: true, noteRenouvellement: t("plans.autoRenewNote") };
        return { ...plan, cta: t("plans.renew"), ctaDisabled: false, noteRenouvellement: t("plans.renewNote", { date }) };
      }
    }
    // Fondateur : dans les 30 derniers jours de l'offre, le Pro se commande
    // pour prendre le relais à la fin de l'offre (01/01/2027).
    if (plan.id === "business" && formuleActuelle === "offre" && finOffreFondateur) {
      const finOffre = new Date(finOffreFondateur);
      const date = finOffre.toLocaleDateString(lang === "zh" ? "zh-Hans" : lang, { day: "numeric", month: "long", year: "numeric" });
      if (relaisCommande) {
        const jusqua = new Date(relaisCommande).toLocaleDateString(lang === "zh" ? "zh-Hans" : lang, { day: "numeric", month: "long", year: "numeric" });
        return { ...plan, cta: t("plans.relayOrdered"), ctaDisabled: true, noteRenouvellement: t("plans.relayOrderedNote", { date, jusqua }) };
      }
      if (finOffre - new Date() <= JOURS_RELAIS_FONDATEUR * 86400000) {
        return { ...plan, cta: t("plans.takeOver"), ctaDisabled: false, noteRenouvellement: t("plans.takeOverNote", { date }) };
      }
    }
    const cta = RANG[plan.id] < rangActuel ? t("plans.includedInPro")
      : formuleActuelle === "offre" ? t("plans.offeredByOffer")
      : t("plans.yourPlan");
    return { ...plan, cta, ctaDisabled: true };
  });

  const handleActivate = async (plan) => {
    if (plan.cible) { navigate(plan.cible); return; }
    if (!isAuthenticated) { navigate("/login?returnTo=/plans"); return; }
    if (plan.id === "free") { navigate("/help"); return; }
    setActivating(plan.id);
    try {
      const res = await fetch("/api/subscriptions/activate-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        // Facture mensuelle (01/01/2027) : la formule s'active à la commande et
        // son montant figure sur la facture du mois — plus de virement préalable.
        body: JSON.stringify({ planTier: plan.planTier, promoCode: promoCode.trim() || undefined, dureeMois: duree }),
      });
      const data = await res.json().catch(() => null);
      // Le serveur distingue « demande enregistrée, paiement à confirmer » de
      // « demande envoyée au support » : son message est plus précis que le
      // libellé générique, et dit au partenaire ce qui va réellement se passer.
      setRetour(res.ok
        ? { texte: data?.message || t("plans.success"), erreur: false }
        : { texte: data?.message || t("plans.error"), erreur: true });
      if (res.ok) setVersionFormule((v) => v + 1);
    } catch {
      setRetour({ texte: t("plans.error"), erreur: true });
    } finally {
      setActivating(null);
    }
  };

  const std  = pricing.commissions?.standard  || FALLBACK_PRICING.commissions.standard;
  const fp   = pricing.foundingPartner        || FALLBACK_PRICING.foundingPartner;
  // Grille de l'Espace Gratuit (2026-12-11), en vigueur dès l'inscription
  // depuis le 23/12/2026 (préavis pour les comptes existants, prévenus à part).
  const grat = { ...FALLBACK_PRICING.commissions.gratuit, ...(pricing.commissions?.gratuit || {}) };
  const sf   = pricing.serviceFee             || FALLBACK_PRICING.serviceFee;
  // Minimum et plafond des frais de service : grille du pays, dans sa devise (lot 5b-1).
  const grilleFrais = grille?.fraisService?.min != null ? grille : grilleDuPays(pricing.grillesPays, "MA");

  const COMMISSIONS = [
    { label: t("plans.comm.rental"),  color: "#1e3a6e", standard: std.location,      founder: fp.entreprise?.location, gratuit: grat.location },
    { label: t("plans.comm.sale"),    color: "#10b981", standard: std.vente,         founder: fp.entreprise?.vente, gratuit: grat.vente },
    { label: t("plans.comm.driver"),  color: "#f59e0b", standard: std.chauffeur,     founder: fp.entreprise?.chauffeur, gratuit: grat.chauffeur },
    { label: t("plans.comm.ie"),      color: "#0ea5e9", standard: std.import_export, founder: fp.entreprise?.import_export, gratuit: grat.import_export },
    { label: t("plans.comm.leisure"), color: "#ec4899", standard: std.activite ?? FALLBACK_PRICING.commissions.standard.activite, founder: fp.entreprise?.activite ?? FALLBACK_PRICING.foundingPartner.entreprise.activite, gratuit: grat.activite },
    { label: t("plans.comm.parts"),   color: "#64748b", standard: std.piece ?? FALLBACK_PRICING.commissions.standard.piece, founder: fp.entreprise?.piece ?? FALLBACK_PRICING.foundingPartner.entreprise.piece, gratuit: grat.piece },
    { label: t("plans.comm.leasing"), color: "#33508f", standard: std.leasing,       founder: null, gratuit: grat.leasing },
  ];

  // Grille unique depuis le 2026-10-27 : la colonne « Fondateur » ne s'affiche
  // que si l'admin fixe un jour un taux fondateur DIFFÉRENT du standard — deux
  // colonnes identiques laisseraient croire à une remise inexistante.
  const offre = useOffrePartenaire();
  const afficherFondateur = COMMISSIONS.some((r) => r.founder != null && r.founder !== r.standard);

  return (
    <div className={styles.page}>

      {/* ════ HERO ════ */}
      <section className={styles.hero}>
        <div className={styles.heroBubble1} />
        <div className={styles.heroBubble2} />
        <div className={styles.heroInner}>
          <span className={styles.heroTag}>{t("plans.hero.tag")}</span>
          <h1 className={styles.heroTitle}>{t("plans.hero.title")}</h1>
          <p className={styles.heroSub}>{t("plans.hero.sub")}</p>
          <div className={styles.heroPills}>
            <span>{t("plans.hero.pill1")}</span>
            <span>{t("plans.hero.pill2")}</span>
            <span>{t("plans.hero.pill3")}</span>
          </div>
        </div>
      </section>

      {/* ════ PLANS GRID ════ */}
      <section className={styles.plansSection}>
        <div className={styles.sectionHeader}>
          <h2>{t("plans.choose.title")}</h2>
          <p>{t("plans.choose.sub2")}</p>
        </div>

        {retour && (
          <div ref={retourRef} className={retour.erreur ? styles.errorBanner : styles.successBanner} role={retour.erreur ? "alert" : "status"}>
            {retour.texte}
          </div>
        )}

        <div role="tablist" aria-label={t("plans.sectorTabs")} style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 8, marginBottom: "1rem" }}>
          {ACTIVITIES.map((a) => (
            <button
              key={a}
              type="button"
              role="tab"
              aria-selected={secteur === a}
              onClick={() => { setSecteur(a); setSecteurChoisi(true); }}
              style={{
                padding: "8px 14px", borderRadius: 999, fontSize: ".82rem", fontWeight: 600, cursor: "pointer",
                border: `1.5px solid ${secteur === a ? "#0f1b3f" : "#e2e8f0"}`,
                background: secteur === a ? "#0f1b3f" : "#fff", color: secteur === a ? "#fff" : "#334155",
              }}
            >
              {libelleTraduit(t, "sect", a, SECTEUR_LABELS)}
            </button>
          ))}
        </div>

        {!achatsNumeriquesPermis() && (
          <p role="note" style={{ textAlign: "center", color: "#475569", fontSize: ".85rem", margin: "0 0 1.25rem" }}>{MESSAGE_ACHAT_HORS_APP}</p>
        )}
        <div role="radiogroup" aria-label={t("plans.billing")} className={styles.periodicite}>
          {DUREES_ABONNEMENT.map((val) => {
            const offerts = val - MOIS_FACTURES[val];
            return (
              <button key={val} type="button" role="radio" aria-checked={duree === val}
                className={`${styles.periodiciteBtn} ${duree === val ? styles.periodiciteActif : ""}`}
                onClick={() => setDuree(val)}>
                {t(val === 1 ? "plans.monthly" : val === 12 ? "plans.yearly" : "plans.sixMonths")}
                {offerts > 0 && <span className={styles.periodiciteBadge}>{pluriel(t, "plans.moisOfferts", offerts)}</span>}
              </button>
            );
          })}
        </div>
        <p className={styles.noteFacturation} role="note">{t("plans.noteFacturation")}</p>

        <div style={{ display: achatsNumeriquesPermis() ? "flex" : "none", justifyContent: "center", marginBottom: "1.25rem" }}>
          <input
            value={promoCode}
            onChange={(e) => setPromoCode(e.target.value)}
            placeholder={t("plans.promoPh")}
            style={{ maxWidth: 240, width: "100%", padding: "8px 14px", border: "1.5px solid #e2e8f0", borderRadius: 10, fontSize: ".85rem", textAlign: "center" }}
          />
        </div>

        <div className={styles.plansGrid}>
          {PLANS.map((plan) => (
            <div
              key={plan.id}
              className={`${styles.planCard} ${plan.popular ? styles.planPopular : ""}`}
            >
              {plan.badge && (
                <div
                  className={styles.planBadge}
                  style={{ background: plan.popular ? "#f59e0b" : plan.color }}
                >
                  {plan.badge}
                </div>
              )}

              {/* Header */}
              <div className={styles.planHeader} style={{ borderColor: plan.color + "33" }}>
                <span className={styles.planIcon}><Ico e={plan.icon} /></span>
                <h3 className={styles.planName}>{plan.name}</h3>
                <p className={styles.planDesc}>{plan.desc}</p>

                <div className={styles.planPriceWrap}>
                  {plan.price === null ? (
                    <span className={styles.planFree} style={{ color: "#0f1b3f" }}>{t("plans.quote")}</span>
                  ) : plan.price === 0 ? (
                    <span className={styles.planFree}>{t("plans.free")}</span>
                  ) : (
                    <div className={styles.planPrice}>
                      {/* Prix fixe de la grille du pays (99 DH, 19 €, 12 000 FCFA) :
                          affiché tel quel, jamais converti. */}
                      <span className={styles.planAmount}>{formatLiteral(plan.price * MOIS_FACTURES[duree], grille?.devise || "MAD")}</span>
                      <span className={styles.planPeriod}>/{t(duree === 1 ? "plans.perMonth" : duree === 12 ? "plans.perYear" : "plans.perSixMonths")}</span>
                    </div>
                  )}
                </div>
                {plan.price > 0 && duree > 1 && (
                  <p className={styles.planEquiv}>
                    {t("plans.yearlyEquiv", { montant: formatLiteral(Math.round(plan.price * MOIS_FACTURES[duree] / duree), grille?.devise || "MAD") })}
                  </p>
                )}
                {plan.price > 0 && (() => {
                  // Ligne de rentabilité (exploitant, 2026-12-17) : calcul
                  // exact, sans hypothèse de panier — prix mensuel ÷ écart
                  // entre la commission de l'Espace Gratuit (dès sa date
                  // d'effet) et celle des abonnés, pour le métier affiché.
                  const cle = CLE_COMMISSION[secteur];
                  const ecart = cle ? (grat[cle] ?? 0) - (std[cle] ?? 0) : 0;
                  if (!(ecart > 0)) return null;
                  const mensuel = plan.price * MOIS_FACTURES[duree] / duree;
                  // Arrondi au centime AVANT la dizaine supérieure : 0,15 − 0,10
                  // vaut 0,0499999… en flottant, et 3 980 devenait 3 990.
                  const seuil = Math.ceil(Math.round((mensuel / ecart) * 100) / 100 / 10) * 10;
                  return (
                    <p className={styles.planRentable} data-testid={`rentable-${plan.id}`}>
                      {t("plans.breakEven", { montant: formatLiteral(seuil, grille?.devise || "MAD") })}
                    </p>
                  );
                })()}
                {plan.price > 0 && (
                  <p style={{ margin: "4px 0 0", fontSize: ".72rem", color: "#94a3b8" }}>
                    {t("plans.currency")} {symboleDe ? symboleDe(grille?.devise || "MAD") : (grille?.devise || "MAD")}
                  </p>
                )}
              </div>

              {/* Features */}
              <ul className={styles.features}>
                {/* Trois états, et non deux : un avantage ANNONCÉ mais pas
                    encore construit ne doit pas porter la même coche qu'un
                    avantage réel — c'est le client qui paierait la différence.
                    `soon` le distingue explicitement. */}
                {plan.features.map((f, i) => (
                  <li key={i} className={`${f.ok ? styles.featureOk : styles.featureNo}${i >= AVANTAGES_VISIBLES && !listesOuvertes[plan.id] ? ` ${styles.featureRepliee}` : ""}`}>
                    <span className={styles.featureIcon} style={{ color: f.ok ? plan.color : f.soon ? "#f59e0b" : "#cbd5e1" }}>
                      {f.ok ? "✓" : f.soon ? "🔜" : "✗"}
                    </span>
                    {f.text}
                  </li>
                ))}
              </ul>
              {plan.features.length > AVANTAGES_VISIBLES && (
                <button
                  type="button"
                  className={styles.featuresToggle}
                  aria-expanded={!!listesOuvertes[plan.id]}
                  onClick={() => setListesOuvertes((o) => ({ ...o, [plan.id]: !o[plan.id] }))}
                >
                  {listesOuvertes[plan.id]
                    ? t("plans.fewerFeatures")
                    : t("plans.moreFeatures", { n: plan.features.length - AVANTAGES_VISIBLES })}
                </button>
              )}
              {plan.features.some((f) => f.soon) && (
                <p style={{ fontSize: ".7rem", color: "#94a3b8", marginTop: -4, marginBottom: 10, lineHeight: 1.4 }}>
                  {t("plans.soonNote")}
                </p>
              )}

              {/* CTA */}
              {(() => {
                // `demandeSupport` n'est plus un blocage : le bouton reste
                // CLIQUABLE et enregistre une demande que l'administration
                // confirme. Seul son libellé change, pour que le partenaire
                // sache qu'il ne paie pas en ligne à cet instant.
                // Une carte qui oriente ailleurs (client → Partenaires) ne commande
                // rien ; un renouvellement garde son libellé.
                const demandeSupport = estDemandeSupport(plan) && !plan.cible;
                const isDisabled = plan.ctaDisabled;
                // Application iOS/Android : aucun bouton d'achat d'un plan payant.
                if (!achatsNumeriquesPermis() && plan.planTier && !isDisabled) return null;
                return (
                  <button
                    className={`${styles.planCta} ${isDisabled ? styles.planCtaDisabled : ""} ${plan.popular ? styles.planCtaPopular : ""}`}
                    style={plan.popular ? {} : { borderColor: plan.color, color: isDisabled ? "#94a3b8" : plan.color }}
                    disabled={isDisabled || activating === plan.id}
                    onClick={() => !isDisabled && handleActivate(plan)}
                    title={demandeSupport ? t("pay.disabledNotice") : undefined}
                  >
                    {activating === plan.id ? t("plans.activating")
                      : demandeSupport && !isDisabled && !plan.noteRenouvellement ? t("pay.disabledCta")
                      : plan.cta}
                  </button>
                );
              })()}
              {/* La notice est écrite, pas seulement en info-bulle : sur mobile
                  un `title=` ne s'affiche jamais, et c'est là que le client
                  doit apprendre qu'il peut passer par le support. */}
              {plan.noteRenouvellement && (
                <p style={{ fontSize: ".72rem", color: "#475569", marginTop: 8, lineHeight: 1.4 }}>{plan.noteRenouvellement}</p>
              )}
              {estDemandeSupport(plan) && !plan.ctaDisabled && !plan.cible && (
                <p style={{ fontSize: ".72rem", color: "#b45309", marginTop: 8, lineHeight: 1.4 }}>
                  {t("pay.disabledNotice")}
                </p>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* ════ OFFRE PARTENAIRE FONDATEUR — 4ᵉ, après les formules (exploitant
          31/12/2026 : Gratuit → Pro → Premium → Offre Fondateur). Masquée
          quand elle est fermée (date de fin ou interrupteur). ════ */}
      {offre.ouverte && (
        <section className={styles.fondateurSection} aria-labelledby="offre-fondateur-titre" data-offre-fondateur>
          <div className={styles.fondateurCarte}>
            <div className={styles.fondateurTexte}>
              <span className={styles.fondateurPastille}><Ico e="👑" /> {t("plans.limited", { date: dateFinOffre(offre.finInscriptions, lang) })}</span>
              <p className={styles.fondateurSurtitre}>{t("plans.founderSection.title")}</p>
              <h2 id="offre-fondateur-titre" className={styles.fondateurTitre}>{t("plans.founder.title")}</h2>
              <p className={styles.fondateurSous}>
                {t("plans.founder.sub")} {afficherFondateur ? t("plans.founderTail", { n: fp.durationMonths }) : t("plans.founderTailTools", { n: fp.durationMonths })}
              </p>
            </div>
            <Link to="/partenaires#offre-fondateur" className={styles.fondateurCta}>{t("plans.founder.cta")}</Link>
          </div>
        </section>
      )}

      {/* ════ COMPARATIF — mêmes constantes que les verrous ════ */}
      <ComparatifFormules fondateur={offre.ouverte ? { mois: fp.durationMonths } : null} secteur={secteur} />

      {/* ════ COMMISSION TABLE ════ */}
      <section className={styles.commSection}>
        <div className={styles.commInner}>
          <div className={styles.sectionHeader}>
            <h2>{t("plans.comm.title")}</h2>
            <p>{t("plans.comm.sub")}</p>
          </div>

          <div className={styles.commTable} style={{ "--comm-cols": afficherFondateur ? 3 : 2 }}>
            {/* Header */}
            <div className={styles.commRow + " " + styles.commHead}>
              <div className={styles.commCell}>{t("plans.comm.service")}</div>
              {/* La colonne « Abonné » a disparu : les taux d'abonnement sont
                  désormais identiques au standard — ces taux SONT déjà les taux
                  réduits, l'abonnement ne retranche plus rien par-dessus.
                  Afficher deux colonnes au contenu identique laissait croire à
                  un avantage inexistant. */}
              {afficherFondateur && <div className={`${styles.commCell} ${styles.commCellActive}`}>{t("plans.comm.founder")}</div>}
              <div className={styles.commCell}>{t(afficherFondateur ? "plans.comm.standard" : "plans.comm.single")}</div>
              <div className={styles.commCell}>{t("plans.comm.gratuit")}</div>
            </div>
            {/* Rows */}
            {COMMISSIONS.map((row) => (
              <div key={row.label} className={styles.commRow}>
                <div className={styles.commCell}>
                  <span style={{ color: row.color, fontWeight: 700 }}>{row.label}</span>
                </div>
                {afficherFondateur && (
                  <div className={`${styles.commCell} ${styles.commCellActive}`}>
                    <span className={styles.commRate} style={{ color: "#f59e0b" }}>
                      {row.founder != null ? `${pct(row.founder)} (${t("plans.comm.months", { n: fp.durationMonths })})` : "—"}
                    </span>
                  </div>
                )}
                <div className={styles.commCell}>
                  <span className={styles.commRate}>{pct(row.standard)}</span>
                </div>
                <div className={styles.commCell}>
                  <span className={styles.commRate} style={{ color: "#b45309" }}>{row.gratuit != null ? pct(row.gratuit) : "—"}</span>
                </div>
              </div>
            ))}
            {/* Frais de service client : SUSPENDUS depuis le 2026-10-30
                (server/config/defaultPricingConfig.js, actif: false). La ligne
                ne s'affiche que s'ils sont réactivés. */}
            {sf.actif === true && <div className={styles.commRow}>
              <div className={styles.commCell}>
                <span style={{ color: "#1e3a6e", fontWeight: 700 }}>{t("plans.comm.clientFee")}</span>
              </div>
              <div className={`${styles.commCell} ${styles.commCellActive}`} style={{ gridColumn: `span ${afficherFondateur ? 3 : 2}`, fontSize: "0.82rem", color: "#64748b" }}>
                {t("plans.comm.feeFormula", { min: formatLiteral(grilleFrais?.fraisService?.min ?? 0, grilleFrais?.devise || "MAD"), pct: sf.percent * 100, max: formatLiteral(grilleFrais?.fraisService?.max ?? 0, grilleFrais?.devise || "MAD") })}
              </div>
            </div>}
          </div>

          {/* Exemples calcul */}
          <div className={styles.commExamples}>
            <div className={styles.commExample}>
              <span style={{ color: "#1e3a6e" }}><Ico e="📊" /></span>
              <span>{t("plans.ex.rental", { loue: fmtFromMAD(500), comm: fmtFromMAD(500 * std.location), taux: pct(std.location) })}</span>
            </div>
            <div className={styles.commExample}>
              <span style={{ color: "#10b981" }}><Ico e="📊" /></span>
              <span>{t("plans.ex.sale", { prix: fmtFromMAD(100000), comm: fmtFromMAD(100000 * std.vente), taux: pct(std.vente) })}</span>
            </div>
            {afficherFondateur && (
              <div className={styles.commExample}>
                <span style={{ color: "#f59e0b" }}><Ico e="👑" /></span>
                <span>{t("plans.ex.founder", { loue: fmtFromMAD(500), comm: fmtFromMAD(500 * (fp.entreprise?.location ?? std.location)), taux: pct(fp.entreprise?.location) })}</span>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ════ COMMENT ÇA MARCHE ════ */}
      <section className={styles.howSection}>
        <div className={styles.sectionHeader}>
          <h2>{t("plans.how.title")}</h2>
        </div>
        <div className={styles.howGrid}>
          {HOW_IT_WORKS.map((step, i) => (
            <div key={step.key} className={styles.howCard}>
              <div className={styles.howNum}>{String(i + 1).padStart(2, "0")}</div>
              <span className={styles.howIcon}><Ico e={step.icon} /></span>
              <h3>{t(step.key)}</h3>
              <p>{t(`${step.key}d`)}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ════ CTA FINAL ════ */}
      <section className={styles.finalCta}>
        <div className={styles.finalInner}>
          <div className={styles.finalDecoBubble} />
          <span className={styles.finalTag}>{t("plans.cta.tag")}</span>
          <h2>{t("plans.cta.title")}</h2>
          <p>{t("plans.cta.sub")}</p>
          <div className={styles.finalBtns}>
            <button className={styles.btnPrimary} onClick={() => navigate("/vendor")}>
              {t("plans.cta.publish")}
            </button>
            <Link to="/faq" className={styles.btnSecondary}>
              {t("plans.cta.faq")}
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
