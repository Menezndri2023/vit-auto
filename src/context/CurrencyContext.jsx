import { createContext, useContext, useState, useCallback, useEffect } from "react";
import { useAuth } from "./AuthContext";
import { getCurrentPosition } from "../utils/geo.js";
import { arrondiConverti } from "../utils/arrondiConverti.js";
import { lireGeo } from "../utils/origineApi.js";

const CurrencyContext = createContext(null);

// ─── Source de vérité : /api/pricing/currencies + /api/pricing/countries ────
// (server/models/ExchangeRate.js + CountryConfig.js, éditables admin) — plus
// aucun taux/pays codé en dur ici. Utilisé uniquement si le fetch échoue au
// tout premier chargement (backend indisponible) pour éviter un écran cassé ;
// remplacé dès que la vraie réponse arrive.
const FALLBACK_CURRENCIES = [
  { code: "MAD", symbol: "DH",   name: "Dirham marocain", rateFromUSD: 9.9174 },
  { code: "XOF", symbol: "FCFA", name: "Franc CFA",       rateFromUSD: 600 },
  { code: "EUR", symbol: "€",    name: "Euro",             rateFromUSD: 0.9147 },
  { code: "USD", symbol: "$",    name: "Dollar US",        rateFromUSD: 1 },
];
const FALLBACK_COUNTRIES = [
  { code: "MA", name: "Maroc",         flag: "🇲🇦", currency: "MAD", locale: "fr-MA" },
  { code: "CI", name: "Côte d'Ivoire", flag: "🇨🇮", currency: "XOF", locale: "fr-CI" },
  { code: "FR", name: "France",        flag: "🇫🇷", currency: "EUR", locale: "fr-FR" },
];

// Valeur spéciale (pas un vrai code pays ISO) pour "toutes les annonces, tous
// pays confondus" — utilisée par le sélecteur de catalogue, jamais stockée
// sur un utilisateur/une annonce.
export const COUNTRY_INTERNATIONAL = "INTL";
// Marché national (miroir de server/constants/paysNational.js).
export const PAYS_NATIONAL = "MA";

const INTL_CODES = ["EUR", "USD", "CAD", "CHF", "GBP"];

// Devises hors Intl (MAD, XOF…) : jamais de décimale isolée (« 188.430,6 DH ») —
// pas de centimes au-delà de 1 000, sinon 0 ou 2 décimales.
export function formaterMontant(montant, locale) {
  const n = Number(montant);
  const grand = Math.abs(n) >= 1000;
  const entier = Number.isInteger(Math.round(n * 100) / 100);
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: grand || entier ? 0 : 2,
    maximumFractionDigits: grand ? 0 : 2,
  }).format(n);
}

// Moyens de paiement en ligne (miroir de server/services/payment/gateway.js).
const METHODES_EN_LIGNE = ["card", "orange_money", "wave", "mtn", "moov"];

// Devise choisie au sélecteur, ou null. Lu une fois au montage.
function lireDeviseChoisie() {
  try {
    if (localStorage.getItem("vit_currency_regle") !== "pays") {
      localStorage.removeItem("vit_currency");
      localStorage.removeItem("vit_currency_manual");
      localStorage.setItem("vit_currency_regle", "pays");
      return null;
    }
    return localStorage.getItem("vit_currency_manual") === "true" ? (localStorage.getItem("vit_currency") || null) : null;
  } catch { return null; }
}

export function CurrencyProvider({ children }) {
  const { user } = useAuth();
  // Devise d'affichage — décision de l'exploitant (2026-12-03) : « la devise
  // doit être celle du pays : Maroc dirham, Côte d'Ivoire CFA, France euro ».
  // Elle suit le pays dont le visiteur voit les offres (voir `paysDevise`
  // plus bas) ; le dirham reste le repli (le Maroc d'abord). Seul un choix
  // explicite au sélecteur (CurrencySelector, voir setCurrency) l'emporte,
  // mémorisé sur ce navigateur.
  // Les choix faits sous l'ancienne règle (« MAD pour tous », 02/12) ou par
  // l'ancienne détection automatique sont oubliés une fois : sinon un
  // visiteur de France ayant touché au sélecteur resterait en dirhams.
  const [deviseChoisie, setCurrencyState] = useState(lireDeviseChoisie);
  // Vrai dès que le visiteur a choisi sa devise au sélecteur : son choix
  // l'emporte alors sur la devise figée d'une annonce (voir fmtPinned).
  const choixManuel = !!deviseChoisie;
  const [detectedCountry, setDetectedCountry] = useState(null);
  const [detecting, setDetecting] = useState(true);

  // ── Référentiels devises/pays, chargés une fois au montage ────────────────
  const [currencies, setCurrencies] = useState(FALLBACK_CURRENCIES);
  const [countriesConfig, setCountriesConfig] = useState(FALLBACK_COUNTRIES);

  useEffect(() => {
    (async () => {
      try {
        const [rCur, rCountries] = await Promise.all([
          fetch("/api/pricing/currencies"),
          fetch("/api/pricing/countries"),
        ]);
        if (rCur.ok) {
          const d = await rCur.json();
          if (Array.isArray(d.currencies) && d.currencies.length) setCurrencies(d.currencies);
        }
        if (rCountries.ok) {
          const d = await rCountries.json();
          if (Array.isArray(d.countries) && d.countries.length) setCountriesConfig(d.countries);
        }
      } catch {
        // Backend indisponible au chargement — les tables de repli restent actives.
      }
    })();
  }, []);

  // Taux (unités de `code` pour 1 USD) — table dérivée du fetch, jamais en dur.
  const rateFromUSD = useCallback(
    (code) => currencies.find((c) => c.code === code)?.rateFromUSD ?? 1,
    [currencies]
  );

  const COUNTRY_TO_CURRENCY = Object.fromEntries(countriesConfig.map((c) => [c.code, c.currency]));

  // CURRENCIES (liste pour le sélecteur) — flag/locale hérités du premier pays
  // trouvé utilisant cette devise (info de présentation, pas une règle commerciale).
  const CURRENCIES = currencies.map((c) => {
    const country = countriesConfig.find((co) => co.currency === c.code);
    return { code: c.code, symbol: c.symbol, name: c.name, flag: country?.flag || "🌍", locale: country?.locale || "fr-FR" };
  });

  const COUNTRIES_CONFIG = countriesConfig.map((c) => ({
    code: c.code, name: c.name, flag: c.flag, currency: c.currency,
    symbol: currencies.find((cur) => cur.code === c.currency)?.symbol || c.currency,
    locale: c.locale,
    // Moyens de paiement activés par l'admin pour ce pays (CountryConfig.paymentMethods,
    // voir AdminPanel.jsx) — jusqu'ici récupéré du backend mais jamais exposé au
    // reste du front, qui affichait toujours TOUS les moyens de paiement en dur
    // quel que soit le pays. Un tableau vide = pays pas encore configuré : aucune
    // restriction (voir getPaymentMethodsForCountry ci-dessous), jamais "aucun moyen".
    paymentMethods: Array.isArray(c.paymentMethods) ? c.paymentMethods : [],
    // Moyens en ligne autorisés par la table des prestataires par pays
    // (null = pays non listé, aucune restriction).
    methodesEnLigne: Array.isArray(c.methodesEnLigne) ? c.methodesEnLigne : null,
  }));

  // Liste des moyens de paiement activés pour un pays — repli sur "aucune
  // restriction" (null) si le pays est inconnu ou pas encore configuré, pour
  // ne jamais casser le paiement d'un pays que l'admin n'a pas encore renseigné.
  const getPaymentMethodsForCountry = useCallback((countryCode) => {
    const cfg = COUNTRIES_CONFIG.find((c) => c.code === countryCode);
    return cfg?.paymentMethods?.length ? cfg.paymentMethods : null;
  }, [COUNTRIES_CONFIG]);

  // Ce moyen de paiement peut-il être proposé pour une annonce de ce pays ?
  // Deux réglages de l'administration s'appliquent (2026-12-02) : les moyens
  // du pays (Devises & Pays) et, pour les moyens EN LIGNE, les prestataires
  // autorisés dans ce pays (Paiement). Jusqu'ici le second n'était lu qu'au
  // moment de payer : le client choisissait un moyen que le serveur refusait.
  const methodePermise = useCallback((method, countryCode) => {
    const cfg = COUNTRIES_CONFIG.find((c) => c.code === countryCode);
    if (cfg?.paymentMethods?.length && !cfg.paymentMethods.includes(method)) return false;
    if (METHODES_EN_LIGNE.includes(method) && Array.isArray(cfg?.methodesEnLigne)) return cfg.methodesEnLigne.includes(method);
    return true;
  }, [COUNTRIES_CONFIG]);

  // ── Pays des contenus (catalogues, vitrines, mises en avant) ───────────────
  // Règle de l'exploitant (2026-10-09) : un visiteur ne voit QUE les offres du
  // pays où il se trouve (géolocalisation), sauf s'il en choisit un autre avec
  // le filtre. Trois changements par rapport à l'ancien comportement :
  //  • la position prime sur le pays déclaré au profil (un Ivoirien en voyage
  //    au Maroc voit les offres marocaines) — le profil ne sert que si la
  //    position est introuvable ;
  //  • un choix manuel vaut pour la visite en cours (sessionStorage) : il ne
  //    fige plus le catalogue de ce navigateur pour toujours ;
  //  • rien n'est chargé tant que le pays n'est pas connu (`paysPret`) : plus
  //    d'offres étrangères affichées une seconde avant la détection.
  const lireSession = (cle) => { try { return sessionStorage.getItem(cle); } catch { return null; } };
  const ecrireSession = (cle, v) => { try { sessionStorage.setItem(cle, v); } catch { /* navigation privée */ } };
  const lireLocal = (cle) => { try { return localStorage.getItem(cle); } catch { return null; } };
  const [paysChoisi, setPaysChoisi] = useState(() => lireSession("vit_pays_choisi"));
  // Dernier pays DÉTECTÉ (pas choisi) : affichage immédiat au retour, puis
  // remplacé par la détection du jour.
  const [dernierDetecte] = useState(() => lireLocal("vit_pays_detecte"));
  const [geoTermine, setGeoTermine] = useState(false);
  useEffect(() => {
    // L'ancien choix « pour toujours » n'est plus lu : on le retire.
    try { localStorage.removeItem("vit_catalog_country"); } catch { /* rien */ }
  }, []);

  const setCatalogCountry = useCallback((code) => {
    setPaysChoisi(code);
    ecrireSession("vit_pays_choisi", code);
  }, []);

  // Pays où au moins une offre locale existe (GET /api/vehicles/public-stats,
  // `paysCouverts`). `null` tant qu'inconnu ; `false` si la lecture a échoué
  // (on garde alors le pays détecté, comme avant).
  const [paysCouverts, setPaysCouverts] = useState(null);
  useEffect(() => {
    let actif = true;
    fetch("/api/vehicles/public-stats").then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (actif) setPaysCouverts(Array.isArray(d?.paysCouverts) ? d.paysCouverts : false); })
      .catch(() => { if (actif) setPaysCouverts(false); });
    return () => { actif = false; };
  }, []);

  // Règle de l'exploitant (2026-11-29) : « National (Maroc) avant tout, et
  // affichage international pour les autres pays qui consultent et qui n'ont
  // pas encore de contenu ». Ordre :
  //   choix manuel (la visite) > administrateur = International >
  //   pays détecté (ou profil, ou Maroc si la position reste introuvable) —
  //   remplacé par International, Maroc en tête, quand ce pays n'a encore
  //   aucune offre locale.
  // Pays PROVISOIRE, le temps de la détection (2026-12-06) : le dernier pays
  // détecté n'est repris que s'il a des offres. Sinon, le Maroc. Avant, un
  // « US » mémorisé par erreur (relais Vercel pris pour le visiteur) affichait
  // l'international à chaque rechargement, puis tout se rechargeait en « MA »
  // une demi-seconde plus tard : contenus doublés, images en retard.
  const provisoire = dernierDetecte && Array.isArray(paysCouverts) && paysCouverts.includes(dernierDetecte)
    ? dernierDetecte : PAYS_NATIONAL;
  const paysVisiteur = (user?.role === "admin" ? null : (detectedCountry
    || (geoTermine ? (user?.country || PAYS_NATIONAL) : provisoire))) || null;
  const sansOffreLocale = !paysChoisi && !!paysVisiteur && paysVisiteur !== COUNTRY_INTERNATIONAL
    && Array.isArray(paysCouverts) && !paysCouverts.includes(paysVisiteur);
  const catalogCountry = paysChoisi
    || (user?.role === "admin" ? COUNTRY_INTERNATIONAL : null)
    || (sansOffreLocale ? COUNTRY_INTERNATIONAL : paysVisiteur)
    || null;
  // On attend la liste des pays couverts avant de charger quoi que ce soit :
  // sinon un visiteur sénégalais verrait une seconde un catalogue vide.
  const paysPret = !!catalogCountry && (!!paysChoisi || user?.role === "admin" || paysCouverts !== null);
  // Pays du visiteur montré en international faute d'offre locale (bandeau).
  const repliInternationalDe = sansOffreLocale ? paysVisiteur : null;

  // Pays dont la devise s'affiche : celui des offres montrées ; en sélection
  // internationale, celui du visiteur (un visiteur du Sénégal voit des FCFA) ;
  // un partenaire voit la devise de SON pays (ses tarifs, ses revenus) ;
  // l'administration, le dirham.
  const paysDevise = user?.role === "admin" ? PAYS_NATIONAL
    : user?.role === "partenaire" && user?.country ? String(user.country).toUpperCase()
    : (catalogCountry && catalogCountry !== COUNTRY_INTERNATIONAL ? catalogCountry : paysVisiteur) || PAYS_NATIONAL;
  const deviseLocale = COUNTRY_TO_CURRENCY[paysDevise] || "MAD";
  // Devise de SAISIE d'un montant : celle du pays (un partenaire de France
  // saisit en euros, un client de Côte d'Ivoire en FCFA), jamais un choix
  // d'affichage fait au sélecteur.
  const deviseSaisie = deviseLocale;
  const currencyCode = deviseChoisie || deviseLocale;

  // Auto-détection pays → devise si aucun choix manuel. Priorité au endpoint
  // serveur (geoip-lite, base locale hors ligne, fiable et sans dépendance
  // réseau tierce) — l'ancienne approche 100% côté client (fetch direct vers
  // ipapi.co) échouait silencieusement dès qu'un bloqueur de pub, une politique
  // CORS ou le quota gratuit du service tiers intervenait, et retombait alors
  // TOUJOURS sur le Maroc par défaut, y compris pour des visiteurs d'Afrique
  // de l'Ouest (marché principal). Gardé uniquement en second repli.
  useEffect(() => {
    // Le pays est détecté à CHAQUE chargement (il décide des contenus
    // montrés et la devise) ; seul un choix de devise explicite (deviseChoisie) est
    // préservé — voir applyCountry.
    let cancelled = false;

    const applyCountry = (cc) => {
      if (cancelled || !cc) return false;
      setDetectedCountry(cc);
      try { localStorage.setItem("vit_pays_detecte", cc); } catch { /* rien */ }
      // Le pays décide des contenus montrés, jamais de la devise (MAD par
      // défaut, décision du 2026-12-02 — voir plus haut).
      return true;
    };

    (async () => {
      // lireGeo : API en direct sur le site public (le relais Vercel fausse
      // l'adresse vue par l'API), puis chemin relatif — voir origineApi.js.
      const geo = await lireGeo();
      if (geo && applyCountry(geo.country)) { setDetecting(false); setGeoTermine(true); return; }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const r = await fetch("https://ipapi.co/json/", { signal: controller.signal });
        if (r.ok) {
          const d = await r.json();
          // Si même ce repli ne renvoie rien d'exploitable, la devise reste
          // le dirham (défaut de VIT AUTO depuis le 2026-11-29) et le
          // catalogue passe en sélection internationale.
          if (d.country_code) applyCountry(d.country_code);
        }
      } catch {
        // Géolocalisation totalement indisponible — on reste sur le dirham.
      } finally {
        clearTimeout(timer);
        if (!cancelled) { setDetecting(false); setGeoTermine(true); }
      }
    })();

    return () => { cancelled = true; };
  // Une seule détection par chargement : elle ne dépend plus des devises des
  // pays (relancée jusqu'ici à l'arrivée du référentiel, pour rien).
  }, []);

  // Détection précise optionnelle via géolocalisation navigateur (GPS/Wi-Fi) —
  // complète la détection IP quand elle est disponible (ex : IP faussée par un
  // VPN/proxy mobile) ou lorsqu'un utilisateur veut explicitement affiner sa
  // position (bouton dédié, jamais déclenché automatiquement sans geste
  // utilisateur). Reverse-geocode via Nominatim, déjà utilisé ailleurs sur le
  // site (Booking.jsx, VendorSubmit.jsx) — aucune clé API supplémentaire.
  const detectPreciseCountry = useCallback(() => {
    return new Promise((resolve) => {
      getCurrentPosition(
        async (pos) => {
          try {
            const { latitude, longitude } = pos.coords;
            const r = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${latitude}&lon=${longitude}&format=json`, { headers: { "Accept-Language": "fr" } });
            const d = await r.json();
            const cc = d?.address?.country_code?.toUpperCase();
            if (cc && countriesConfig.some((c) => c.code === cc)) {
              setDetectedCountry(cc);
              try { localStorage.setItem("vit_pays_detecte", cc); } catch { /* rien */ }
              // Position précise : elle vaut pour la visite, comme un choix.
              setCatalogCountry(cc);
              resolve({ ok: true, country: cc });
            } else {
              resolve({ ok: false, message: "Pays non reconnu ou non couvert par VIT AUTO." });
            }
          } catch {
            resolve({ ok: false, message: "Impossible de déterminer le pays depuis votre position." });
          }
        },
        (err) => resolve({ ok: false, message: err.code === 1 ? "Accès à la position refusé." : "Position indisponible." }),
        { enableHighAccuracy: false, timeout: 10000 }
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countriesConfig]);

  const currentCurrency = CURRENCIES.find((c) => c.code === currencyCode)
    || CURRENCIES.find((c) => c.code === "MAD") || CURRENCIES[0];

  const setCurrency = useCallback((code) => {
    // Choisir la devise de son pays = revenir à la règle automatique (la
    // devise suivra ensuite le pays) ; une autre devise est mémorisée.
    const auto = code === deviseLocale;
    setCurrencyState(auto ? null : code);
    try {
      if (auto) {
        localStorage.removeItem("vit_currency");
        localStorage.removeItem("vit_currency_manual");
      } else {
        localStorage.setItem("vit_currency", code);
        localStorage.setItem("vit_currency_manual", "true");
      }
    } catch { /* navigation privée : le choix vaut pour la visite */ }
  }, [deviseLocale]);

  // Symbole d'une devise (« DH », « FCFA », « € »), pour les libellés.
  const symboleDe = useCallback(
    (code) => currencies.find((c) => c.code === code)?.symbol || code,
    [currencies]
  );

  // Formate un montant déjà en USD — formateur canonique pour toute nouvelle
  // donnée (PricingConfig, et progressivement Vehicle/Booking après migration).
  const fmtUSD = useCallback(
    (amountUSD) => {
      if (amountUSD == null || isNaN(amountUSD)) return "—";
      const { code, locale, symbol } = currentCurrency;
      const converted = code === "USD" ? amountUSD : amountUSD * rateFromUSD(code);
      if (INTL_CODES.includes(code)) {
        return new Intl.NumberFormat(locale, { style: "currency", currency: code, maximumFractionDigits: 2 }).format(converted);
      }
      return `${formaterMontant(converted, locale)} ${symbol}`;
    },
    [currentCurrency, rateFromUSD]
  );

  // Convertit XOF → devise active (rétrocompat — XOF reste le pivot historique
  // de Vehicle/Booking tant que la Phase 2 de la refonte n'a pas migré leur
  // stockage vers USD ; passe par USD en interne).
  const convert = useCallback(
    (amountXOF) => {
      if (amountXOF == null || isNaN(amountXOF)) return amountXOF;
      const amountUSD = amountXOF / rateFromUSD("XOF");
      const targetRate = rateFromUSD(currentCurrency.code);
      if (currentCurrency.code === "XOF") return amountXOF;
      return Math.round(amountUSD * targetRate * 100) / 100;
    },
    [currentCurrency, rateFromUSD]
  );

  // `fmt` = alias de `fmtUSD` — depuis la Phase 2 de la refonte (migration
  // Vehicle/Booking/Driver vers un stockage 100% USD, voir
  // server/scripts/migrate-vehicle-booking-to-usd.mjs), les ~90 points d'appel
  // existants de fmt() dans l'app formatent tous des champs désormais en USD
  // (pricePerDay, montantTotal, commissionAmount, tarif...). Garder le nom
  // historique évite de toucher chacun de ces call sites individuellement ;
  // `convert()` ci-dessus reste l'ancien pivot XOF, non utilisé ici, conservé
  // pour compat si un appelant externe en dépend encore.
  const fmt = fmtUSD;

  // Formate un montant déjà exprimé dans une devise arbitraire (annonces
  // Import/Export : le partenaire choisit librement la devise de son annonce,
  // ex. EUR/USD/AED) dans la devise active du visiteur (détectée par IP).
  // Repasse par l'USD, pivot de fmt() depuis la Phase 2. Jusqu'au 2026-11-02 le
  // pivot était encore XOF : chaque prix était multiplié par le taux XOF
  // (≈ 600 — 18 000 € affichés « 120.000.000 DH », voir PriceTag.devise.test.jsx).
  const fmtFromCurrency = useCallback(
    (amount, sourceCode) => {
      if (amount == null || isNaN(amount)) return "—";
      return fmt(amount / (rateFromUSD(sourceCode) || 1));
    },
    [fmt, rateFromUSD]
  );

  // Formate un montant tel quel (aucune conversion) dans une devise donnée —
  // sert de "valeur réelle" pour l'affichage double ci-dessous (ex. le prix
  // d'origine saisi par le partenaire, à côté du prix converti pour le
  // visiteur).
  const formatLiteral = useCallback(
    (amount, code) => {
      if (amount == null || isNaN(amount)) return "—";
      const meta = CURRENCIES.find((c) => c.code === code);
      const locale = meta?.locale || "fr-FR";
      const symbol = meta?.symbol || code;
      if (INTL_CODES.includes(code)) {
        return new Intl.NumberFormat(locale, { style: "currency", currency: code, maximumFractionDigits: 2 }).format(amount);
      }
      return `${formaterMontant(amount, locale)} ${symbol}`;
    },
    [CURRENCIES]
  );

  // Devise FIGÉE par le partenaire/admin pour une annonce précise (voir
  // Vehicle.currency) — ignore volontairement la devise active du visiteur :
  // contrairement à fmtDual/fmtFromCurrencyDual (qui convertissent TOUJOURS
  // vers ce que le visiteur a détecté/choisi), ici le partenaire a exprimé une
  // préférence explicite ("afficher mon annonce en EUR pour tout le monde"),
  // qui doit primer. Le montant stocké reste toujours en USD en interne —
  // seule la conversion d'AFFICHAGE change.
  // Exception (2026-12-02) : un visiteur qui a CHOISI sa devise au sélecteur
  // voit les montants dans cette devise — sinon le sélecteur semblait sans
  // effet sur toutes les annonces figées en dirhams.
  const fmtPinned = useCallback(
    // `arrondi` : montant converti arrondi comme un prix affiché (arrondiConverti :
    // jamais de centimes en dirham) — PriceTag et la réservation l'utilisent
    // pour qu'une même page n'affiche pas « 453 DH » et « 453,28 DH ».
    (amountUSD, pinnedCode, { arrondi = false } = {}) => {
      if (amountUSD == null || isNaN(amountUSD)) return "—";
      const code = choixManuel ? currencyCode : (pinnedCode || "USD");
      if (code === "USD") return formatLiteral(amountUSD, "USD");
      const converted = amountUSD * rateFromUSD(code);
      return formatLiteral(arrondi ? arrondiConverti(converted, code) : converted, code);
    },
    [formatLiteral, rateFromUSD, choixManuel, currencyCode]
  );

  // Affichage double géolocalisé : prix converti dans la devise active du
  // visiteur (détectée par IP/GPS) + prix réel (celui réellement stocké/facturé,
  // toujours en USD pour Vehicle/Booking). `secondary` est null quand les deux
  // devises coïncident (rien à ajouter). Retourne un objet {primary, secondary}
  // pour laisser chaque composant styliser le prix réel en plus petit/discret.
  const fmtDual = useCallback(
    (amountUSD) => {
      if (amountUSD == null || isNaN(amountUSD)) return { primary: "—", secondary: null };
      const primary = fmtUSD(amountUSD);
      if (currentCurrency.code === "USD") return { primary, secondary: null };
      return { primary, secondary: formatLiteral(amountUSD, "USD") };
    },
    [fmtUSD, currentCurrency, formatLiteral]
  );

  // Même principe que fmtDual, mais pour un montant stocké dans une devise
  // arbitraire choisie par le partenaire (annonces Import/Export) plutôt
  // qu'en USD — le "réel" est alors la devise d'origine de l'annonce.
  const fmtFromCurrencyDual = useCallback(
    (amount, sourceCode) => {
      if (amount == null || isNaN(amount)) return { primary: "—", secondary: null };
      const primary = fmtFromCurrency(amount, sourceCode);
      if (currentCurrency.code === sourceCode) return { primary, secondary: null };
      return { primary, secondary: formatLiteral(amount, sourceCode) };
    },
    [fmtFromCurrency, currentCurrency, formatLiteral]
  );

  // Somme de montants de réservations, DEVISE PAR DEVISE (zéro conversion,
  // lot 3b-2) : « 1 200 DH · 50 € », jamais un total mélangé. `montant(b)`
  // donne le montant de chaque élément, `b.devise` sa devise (USD à défaut).
  const fmtParDevise = useCallback(
    (items, montant) => {
      const tot = new Map();
      for (const b of items || []) {
        const d = String(b?.devise || "USD").toUpperCase();
        tot.set(d, (tot.get(d) || 0) + (Number(montant(b)) || 0));
      }
      if (!tot.size) return formatLiteral(0, deviseSaisie || "MAD");
      return [...tot.entries()].sort((a, b) => b[1] - a[1]).map(([d, m]) => formatLiteral(m, d)).join(" · ");
    },
    [formatLiteral, deviseSaisie]
  );

  // Montant d'une RÉSERVATION (lot 3, 2026-12-03) : ses montants sont tenus
  // dans sa devise (booking.devise : DH au Maroc, € en France…), affichés tels
  // quels — c'est le montant de la transaction. Ancienne réservation en USD :
  // convertie pour l'affichage comme avant (fmt).
  const fmtResa = useCallback(
    (booking, montant) => {
      const d = String(booking?.devise || "USD").toUpperCase();
      if (d === "USD") return fmt(montant);
      return formatLiteral(montant == null || montant === "" || isNaN(montant) ? NaN : Number(montant), d);
    },
    [fmt, formatLiteral]
  );

  // Convertit MAD → devise active (pour Plans, commissions)
  const fmtFromMAD = useCallback(
    (amountMAD) => {
      if (amountMAD == null || isNaN(amountMAD)) return "—";
      if (amountMAD === 0) return "Gratuit";
      const { code, symbol, locale } = currentCurrency;
      const converted = amountMAD * (rateFromUSD(code) / rateFromUSD("MAD"));
      if (INTL_CODES.includes(code)) {
        return new Intl.NumberFormat(locale, {
          style: "currency", currency: code, maximumFractionDigits: 0,
        }).format(converted);
      }
      return `${Number(Math.round(converted)).toLocaleString(locale)} ${symbol}`;
    },
    [currentCurrency, rateFromUSD]
  );

  // Valeur brute MAD → XOF pour calculs
  const fromMAD = useCallback(
    (amountMAD) => Math.round(amountMAD * (rateFromUSD("XOF") / rateFromUSD("MAD"))),
    [rateFromUSD]
  );

  return (
    <CurrencyContext.Provider
      value={{
        currencyCode,
        choixManuel,
        deviseLocale,
        deviseSaisie,
        symboleDe,
        currentCurrency,
        currency: currentCurrency,
        setCurrency,
        rateFromUSD,
        convert,
        fmt,
        fmtUSD,
        fmtFromCurrency,
        fmtDual,
        fmtPinned,
        fmtFromCurrencyDual,
        formatLiteral,
        fmtFromMAD,
        fmtResa,
        fmtParDevise,
        fromMAD,
        detecting,
        detectedCountry: detectedCountry || "MA",
        CURRENCIES,
        EXCHANGE_RATES: Object.fromEntries(currencies.map((c) => [c.code, rateFromUSD("XOF") / c.rateFromUSD])),
        EXCHANGE_RATES_FROM_MAD: Object.fromEntries(currencies.map((c) => [c.code, c.rateFromUSD / rateFromUSD("MAD")])),
        countryCode: detectedCountry || "MA",
        COUNTRIES_CONFIG,
        getPaymentMethodsForCountry,
        methodePermise,
        setCountry: (cc) => {
          const cur = COUNTRY_TO_CURRENCY[cc];
          if (cur) setCurrency(cur);
        },
        // Visiteur non localisable (VPN, opérateur absent de geoip, ipapi
        // bloqué) : sélection INTERNATIONALE, jamais le Maroc. Ce repli était le
        // dernier reste du biais que geoController décrit comme corrigé côté
        // serveur — il déclarait marocain un visiteur d'Afrique de l'Ouest dont
        // l'IP ne se résolvait pas. « INTL » est déjà compris comme « aucune
        // restriction » par le catalogue comme par les vitrines.
        // Tant que le pays n'est pas connu (`paysPret` faux), la valeur est
        // « INTL » pour les rares lecteurs qui n'attendent pas — les catalogues
        // et vitrines, eux, attendent paysPret avant de charger.
        catalogCountry: catalogCountry || COUNTRY_INTERNATIONAL,
        paysPret,
        repliInternationalDe,
        PAYS_NATIONAL,
        paysChoisiManuellement: !!paysChoisi,
        setCatalogCountry,
        detectPreciseCountry,
        COUNTRY_INTERNATIONAL,
      }}
    >
      {children}
    </CurrencyContext.Provider>
  );
}

export function useCurrency() {
  const ctx = useContext(CurrencyContext);
  if (!ctx) throw new Error("useCurrency must be inside CurrencyProvider");
  return ctx;
}

export default CurrencyContext;
