import { useState, useEffect, useRef } from "react";
import { VitAutoMark } from "../components/Logo/VitAutoLogo";
import { Eye, EyeOff, Mail, Smartphone } from "lucide-react";
import { Link, useNavigate, useSearchParams, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useCurrency } from "../context/CurrencyContext";
import { useI18n } from "../context/I18nContext";
import GoogleAuthButton from "../components/GoogleAuthButton/GoogleAuthButton";
import { connexionNativeIos } from "../utils/connexionNative";
import { lireOrigine, signalerEtapeCampagne } from "../utils/origineInscription";
import { WORLD_COUNTRIES } from "../data/worldCountries";
import { ACTIVITIES, ACTIVITY_LABELS, ENTITY_TYPES, ENTITY_TYPE_LABELS, requiresBusinessDocs } from "../constants/partnerTaxonomy";
import { resolveRequirements } from "../utils/partnerRequirements";
import { libelleTraduit } from "../i18n/libelles";
import EtapesInscription from "../components/EtapesInscription/EtapesInscription";
import styles from "./Auth.module.css";
import { useDocumentMeta } from "../hooks/useDocumentMeta";

const Register = () => {
  // `t` d'abord : useDocumentMeta le lit, et lire une const déclarée plus bas
  // plante toute la page (règle vit/lecture-avant-declaration).
  const { t } = useI18n();

  // Métadonnées propres à cette page. Sans cet appel, elle hérite du titre
  // générique d'index.html — les 153 URLs du sitemap apparaissaient toutes
  // identiques dans les résultats de recherche (voir hooks/useDocumentMeta.js).
  useDocumentMeta({
    title: t("reg.title"),
    description: t("reg.metaDesc"),
    traduite: true,
  });

  const { register, oauthGoogle, oauthApple, verifyEmailCode, resendEmailCode, verifyPhoneCode, resendPhoneCode, user, isAuthenticated } = useAuth();
  const { success, error } = useToast();
  const { countryCode } = useCurrency();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    password: "",
    country: "",
    // Un métier dans le lien (?activite=chauffeur) suffit à désigner un partenaire.
    role: (searchParams.get("role") === "partenaire" || ACTIVITIES.includes(searchParams.get("activite"))) ? "partenaire" : "client",
    // Métier présélectionné depuis le lien (23/12/2026) : la page Partenaires
    // ouverte depuis la publicité « loisirs » envoie activite=loisirs. Le
    // visiteur peut toujours le changer.
    activity: ACTIVITIES.includes(searchParams.get("activite")) ? searchParams.get("activite") : "loueur",
    entityType: "particulier",
  });

  // Pré-remplit avec le pays détecté par IP (CurrencyContext) dès qu'il est
  // connu — l'utilisateur reste libre de le changer avant de soumettre.
  useEffect(() => {
    if (countryCode) setForm((prev) => (prev.country ? prev : { ...prev, country: countryCode }));
  }, [countryCode]);

  // Entonnoir des campagnes (23/12/2026) : formulaire ouvert, une fois par onglet.
  useEffect(() => { signalerEtapeCampagne("formulaire", window.location.search); }, []);

  // Le bouton Google exige le pays et les accords. Grisé, il avalait le clic
  // sans rien dire ; il amène désormais au champ qui manque.
  const champPaysRef = useRef(null);
  // Consentements exprès (dossier CNDP, 2026-10-10) : exigés par le serveur,
  // pour l'inscription classique comme pour Google.
  const [consentCgu, setConsentCgu] = useState(false);
  const [consentTransfert, setConsentTransfert] = useState(false);
  // « J'ai 18 ans ou plus » (2026-12-14) : remplace la date de naissance.
  // L'âge réel est lu sur la pièce d'identité à la vérification. Case à part,
  // hors des consentements CNDP (dont la version ne change pas).
  const [majeur, setMajeur] = useState(false);
  const consentOk = consentCgu && consentTransfert && majeur;
  const consentRef = useRef(null);
  // Inscription Google : les accords et le pays, que Google ne transmet pas,
  // s'ouvrent SOUS le bouton au premier clic (2026-11-02, date de naissance
  // retirée le 2026-12-14).
  const [googleOuvert, setGoogleOuvert] = useState(false);
  const googlePaysRef = useRef(null);
  const allerAuChampManquant = () => {
    if (!googleOuvert) setGoogleOuvert(true);
    // Le panneau Google vient d'être monté : on attend son rendu avant de défiler.
    requestAnimationFrame(() => {
      const cible = (!consentOk ? consentRef : googlePaysRef).current;
      if (!cible) return;
      cible.scrollIntoView({ behavior: "smooth", block: "center" });
      cible.focus({ preventScroll: true });
    });
  };

  const [submitting,   setSubmitting]   = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  // Affiche un CTA direct vers /login au lieu d'un simple message d'erreur
  // quand le compte existe déjà (email OU téléphone actif) — un compte
  // SUPPRIMÉ par un admin n'entre jamais dans ce cas (l'e-mail/le téléphone
  // redevient libre, voir authController.deleteUser : suppression réelle,
  // pas un simple drapeau) : cette étape ne peut se déclencher qu'à cause
  // d'un compte réellement encore actif.
  const [duplicateAccount, setDuplicateAccount] = useState(false);

  // Étape de confirmation e-mail par code — bloquante : tant que le code n'est
  // pas validé, l'inscription n'est pas considérée comme terminée (voir
  // authController.verifyEmailCode côté serveur). Google OAuth ne passe jamais
  // par cette étape (email déjà vérifié par Google — voir handleGoogleCredential).
  const [step,          setStep]          = useState("form"); // "form" | "code" | "sms"
  // Inscription par téléphone (sans e-mail) : proposée seulement quand le
  // serveur a les SMS allumés (GET /api/auth/canaux). L'e-mail reste prioritaire.
  const [smsDispo,      setSmsDispo]      = useState(false);
  useEffect(() => {
    let actif = true;
    fetch("/api/auth/canaux").then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (actif && d) setSmsDispo(!!d.sms); })
      .catch(() => {});
    return () => { actif = false; };
  }, []);
  const [telOuvert,     setTelOuvert]     = useState(false);
  const [emailCode,     setEmailCode]     = useState("");
  const [codeSubmitting, setCodeSubmitting] = useState(false);
  const [resending,     setResending]     = useState(false);

  // Ferme la brèche "rechargement de page pendant l'étape code" : sans ce
  // garde, un rafraîchissement juste après l'inscription (session déjà
  // active — voir register() dans AuthContext, le JWT est délivré tout de
  // suite) réinitialisait ce composant sur l'étape "form" et laissait
  // l'utilisateur reprendre sa navigation ailleurs sans jamais confirmer.
  // Lot B (21/12/2026) : seuls les PARTENAIRES confirment à l'inscription ; le
  // client saisit son code à sa première transaction (ConfirmerContact).
  useEffect(() => {
    if (!isAuthenticated || !user || user.role !== "partenaire") return;
    if (user.email && user.emailVerified === false) setStep("code");
    else if (!user.email && user.phone && user.phoneVerified === false) setStep("sms");
  }, [isAuthenticated, user]);

  const pendingEmailDisplay = form.email.trim() || user?.email || "";
  const pendingPhoneDisplay = user?.phone || form.phone.trim() || "";

  // Destination post-inscription : ?redirect= explicite prime toujours, puis
  // location.state.from (posé par PartnerRoute/AdminRoute lors d'une redirection
  // /login → "S'inscrire" — voir Login.jsx, sans ce relais la destination
  // d'origine était perdue et l'utilisateur atterrissait systématiquement sur
  // /dashboard après inscription, bug réel trouvé en audit) ; sinon, la
  // redirection dépend du couple activité/type de compte choisi (voir
  // src/utils/partnerRequirements.js) : un particulier loueur/vendeur/exportateur
  // n'a besoin que du KYC identité, un chauffeur passe par ses documents propres
  // (CV/permis), un professionnel/entreprise/concessionnaire est ensuite dirigé
  // vers son dossier de l'Offre Partenaire Fondateur — plus de wizard imposé à tout le monde.
  const redirectParam = searchParams.get("redirect");
  const stateFrom = location.state?.from;
  const fromPage  = typeof stateFrom === "string" ? stateFrom : stateFrom?.pathname;
  // Partenaire : choisi dans le formulaire, ou session déjà ouverte (rechargement
  // pendant l'étape du code — le formulaire est alors revenu à ses valeurs par défaut).
  const estPartenaire = form.role === "partenaire" || user?.role === "partenaire";
  const getDest = () => {
    if (redirectParam) return decodeURIComponent(redirectParam);
    if (fromPage) return fromPage;
    if (!estPartenaire) return "/dashboard";
    return resolveRequirements({ activity: form.activity, entityType: form.entityType }).postRegistrationRedirect;
  };
  // Inscription partenaire en 3 étapes (23/12/2026) : compte → contact →
  // IDENTITÉ. Après le code, le partenaire passe à la vérification d'identité,
  // puis reprend sa destination (son espace, ou la page qui l'a amené).
  const destApresContact = () => {
    const dest = getDest();
    if (!estPartenaire || dest.startsWith("/kyc")) return dest;
    return `/kyc?parcours=inscription&returnTo=${encodeURIComponent(dest)}`;
  };

  useEffect(() => {
    if (searchParams.get("role") === "partenaire") {
      setForm((prev) => ({ ...prev, role: "partenaire" }));
    }
  }, [searchParams]);

  const handleChange = (e) => setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));

  const onSubmit = async (e) => {
    e.preventDefault();
    if (!form.password || !form.firstName || !form.lastName || !form.country) {
      error(t("reg.fillRequired")); return;
    }
    if (!form.email.trim() && !(smsDispo && form.phone.trim())) {
      error(smsDispo ? t("reg.emailOrPhone") : t("reg.fillRequired")); return;
    }
    if (form.password.length < 8) {
      error(t("reg.pwdTooShort")); return;
    }
    if (!consentOk) {
      error(t("consent.required")); consentRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }); return;
    }
    setSubmitting(true);
    setDuplicateAccount(false);
    try {
      const result = await register({
        firstName:  form.firstName,
        lastName:   form.lastName,
        password:   form.password,
        role:       form.role,
        email:      form.email.trim() || undefined,
        phone:      form.phone.trim() || undefined,
        country:    form.country,
        majeur:     true,
        activity:   form.role === "partenaire" ? form.activity : undefined,
        entityType: form.role === "partenaire" ? form.entityType : undefined,
        referralCode: searchParams.get("ref") || undefined,
        consentements: { cgu: consentCgu, transfert: consentTransfert },
        // D’où vient l’inscription (from=partenaires, utm_*) — lu dans l’adresse, jamais stocké ici.
        origine:    lireOrigine(searchParams),
      });

      // Le compte existe déjà (session active) mais l'inscription n'est pas
      // terminée tant que le code reçu par email n'est pas confirmé — on ne
      // redirige jamais directement vers l'app depuis ce formulaire.
      // Client (lot B, 21/12/2026) : pas d'attente sur l'écran du code. Le
      // code est parti quand même ; il lui sera demandé à sa première
      // réservation, sur place (components/ConfirmerContact).
      const codeEnAttente = result?.phoneVerificationCodeRequired || result?.emailVerificationCodeRequired;
      if (codeEnAttente && form.role !== "partenaire") {
        success(t("reg.clientCreated", { dest: form.email.trim() || form.phone.trim() }), 6000);
        setTimeout(() => navigate(getDest()), 1000);
      } else if (result?.phoneVerificationCodeRequired) {
        success(t("reg.smsSentToast", { phone: form.phone.trim() }));
        setStep("sms");
      } else if (result?.emailVerificationCodeRequired) {
        success(t("reg.codeSentToast", { email: form.email.trim() }));
        setStep("code");
      } else {
        // Compte auto-vérifié (mode développement sans SMTP configuré).
        success(t("reg.success"));
        setTimeout(() => navigate(destApresContact()), 1000);
      }
    } catch (err) {
      error(err.message || t("reg.cannotCreate"));
      if (err.code === "EMAIL_ALREADY_USED" || err.code === "PHONE_ALREADY_USED") {
        setDuplicateAccount(true);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const onVerifyCode = async (e) => {
    e.preventDefault();
    if (emailCode.trim().length !== 6) { error(t("reg.code6Chars")); return; }
    setCodeSubmitting(true);
    try {
      if (step === "sms") {
        await verifyPhoneCode(emailCode.trim());
        success(t("reg.phoneOk"));
        setTimeout(() => navigate(destApresContact()), 1000);
        return;
      }
      await verifyEmailCode(emailCode.trim());
      success(t("reg.emailOk"));
      setTimeout(() => navigate(destApresContact()), 1000);
    } catch (err) {
      error(err.message || "Code incorrect.");
    } finally {
      setCodeSubmitting(false);
    }
  };

  const onResendCode = async () => {
    setResending(true);
    try {
      if (step === "sms") {
        await resendPhoneCode(pendingPhoneDisplay);
        success(`Nouveau code envoyé au ${pendingPhoneDisplay}.`);
        return;
      }
      await resendEmailCode();
      success(`Nouveau code envoyé à ${pendingEmailDisplay}.`);
    } catch (err) {
      error(err.message || t("reg.noNewCode"));
    } finally {
      setResending(false);
    }
  };

  // Google ne fournit ni le pays ni la déclaration de majorité : le bouton
  // attend le pays (pré-rempli par géo-IP) et les cases cochées, comme
  // l'inscription classique (voir oauthGoogleSchema/oauthGoogle côté serveur).
  const googleDisabled = !form.country || !consentOk;

  const handleGoogleCredential = (credential) => {
    if (!credential) { error(t("login.googleCancel")); return; }
    return inscriptionFournisseur((inscription) => oauthGoogle({ credential, ...inscription }));
  };

  // « Se connecter avec Apple » (app iOS) — mêmes exigences que Google : pays,
  // majorité déclarée, cases cochées.
  const handleApple = (jeton) => {
    if (!jeton) { error(t("login.appleCancel")); return; }
    return inscriptionFournisseur((inscription) => oauthApple({ ...jeton, ...inscription }));
  };

  const inscriptionFournisseur = async (appel) => {
    setSubmitting(true);
    try {
      const result = await appel({
        majeur:     true,
        country:    form.country,
        role:       form.role,
        activity:   form.role === "partenaire" ? form.activity : undefined,
        entityType: form.role === "partenaire" ? form.entityType : undefined,
        consentements: { cgu: consentCgu, transfert: consentTransfert },
        origine:    lireOrigine(searchParams),
      });
      if (result?.requiresTwoFactor) {
        error(t("login.google2fa"));
        return;
      }
      success(t("reg.success"));
      // Google / Apple : l'adresse est déjà confirmée, on passe à l'identité.
      setTimeout(() => navigate(destApresContact()), 1000);
    } catch (err) {
      error(err.message || t("reg.googleFail"));
    } finally {
      setSubmitting(false);
    }
  };

  if (step === "code" || step === "sms") {
    const parSms = step === "sms";
    return (
      <div className={styles.page}>
        <div className={styles.card}>
          {estPartenaire && <EtapesInscription etape={2} />}
          <div className={styles.logo}>
            <div className={styles.logoIcon}>{parSms ? <Smartphone size={26} aria-hidden="true" /> : <Mail size={26} aria-hidden="true" />}</div>
            <h1>{parSms ? t("reg.confirmPhone") : t("reg.confirmEmail")}</h1>
            <p>{t("reg.codeSentTo")} <strong>{parSms ? pendingPhoneDisplay : pendingEmailDisplay}</strong> {t("reg.codeValid")}</p>
          </div>

          <form className={styles.form} onSubmit={onVerifyCode}>
            <div className={styles.field}>
              <label htmlFor="register-code">{t("reg.code6")}</label>
              <input
                id="register-code"
                name="emailCode"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={emailCode}
                onChange={(e) => setEmailCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="000000"
                style={{ textAlign: "center", letterSpacing: "8px", fontSize: "1.3rem", fontWeight: 700 }}
                autoFocus
                required
              />
            </div>

            <button type="submit" className={styles.submitBtn} disabled={codeSubmitting || emailCode.length !== 6}>
              {codeSubmitting ? t("reg.verifying") : parSms ? t("reg.confirmMyPhone") : t("reg.confirmMyEmail")}
            </button>

            <div className={styles.footerLink}>
              <button type="button" onClick={onResendCode} disabled={resending}>
                {resending ? "Envoi…" : t("reg.resendCode")}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  const forceMotDePasse = (() => {
    const mdp = form.password;
    const score = (mdp.length >= 8 ? 1 : 0) + (/[A-Z]/.test(mdp) ? 1 : 0) + (/\d/.test(mdp) ? 1 : 0);
    return {
      score,
      texte:   ["Faible", "Faible", "Moyen", "Fort"][score],
      couleur: ["#ef4444", "#ef4444", "#f59e0b", "#10b981"][score],
    };
  })();

  const blocConsentements = (
    <fieldset className={styles.consentements} ref={consentRef} tabIndex={-1}>
      <legend>{t("consent.title")}</legend>
      <p>{t("consent.intro")}</p>
      <label className={styles.consentement} htmlFor="consent-cgu">
        <input id="consent-cgu" name="consent-cgu" type="checkbox" checked={consentCgu} onChange={(e) => setConsentCgu(e.target.checked)} />
        <span>{t("consent.cgu")}</span>
      </label>
      <label className={styles.consentement} htmlFor="consent-transfert">
        <input id="consent-transfert" name="consent-transfert" type="checkbox" checked={consentTransfert} onChange={(e) => setConsentTransfert(e.target.checked)} />
        <span>{t("consent.transfert")}</span>
      </label>
      <label className={styles.consentement} htmlFor="consent-majeur">
        <input id="consent-majeur" name="consent-majeur" type="checkbox" checked={majeur} onChange={(e) => setMajeur(e.target.checked)} />
        <span><strong>{t("reg.majeur")}</strong></span>
      </label>
      <Link to="/privacy" target="_blank" rel="noopener" className={styles.consentLien}>{t("consent.links")}</Link>
    </fieldset>
  );

  return (
    <div className={styles.page}>
      <div className={`${styles.card} ${styles.cardLarge}`}>
        <div className={styles.logo}>
          <div className={`${styles.logoIcon} ${styles.logoMarque}`}><VitAutoMark height={21} variant="white" title="VIT AUTO" /></div>
          <h1>VIT AUTO</h1>
          <p>{t("reg.subtitle")}</p>
        </div>
        {form.role === "partenaire" && <EtapesInscription etape={1} />}

        {/* Raccourci Google en tête : c'est le chemin le plus court vers un
            compte. Il était jusqu'ici coincé au MILIEU du formulaire, entre
            les champs partenaire et les mots de passe — donc découvert après
            avoir rempli la moitié de ce qu'il permet justement d'éviter. */}
        {/* Google ne transmet ni la date de naissance ni le pays : plutôt
            qu'un bouton grisé renvoyant vers des champs deux écrans plus bas
            (téléphone), les deux champs manquants s'affichent JUSTE sous le
            bouton, liés aux mêmes valeurs que le formulaire complet. */}

        <div className={styles.googleBloc}>
          <GoogleAuthButton
            onCredential={handleGoogleCredential}
            onApple={handleApple}
            disabled={googleDisabled}
            onDisabledClick={allerAuChampManquant}
          />
          {googleOuvert && googleDisabled && (
            <div className={styles.googleChamps}>
              {blocConsentements}
              <p className={styles.googleNote}>{t(connexionNativeIos() ? "reg.socialNeeds" : "reg.googleNeeds")}</p>
              <div className={styles.row}>
                {!form.country && (
                  <div className={styles.field}>
                    <label htmlFor="google-country">{t("auth.country")}</label>
                    <select ref={googlePaysRef} id="google-country" name="country" value={form.country} onChange={handleChange} autoComplete="country">
                      <option value="" disabled>{t("reg.pickCountry")}</option>
                      {WORLD_COUNTRIES.map((c) => (
                        <option key={c.code} value={c.code}>{c.flag} {c.name}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
              <p className={styles.hint}>{t(connexionNativeIos() ? "reg.socialProfile" : "reg.googleProfile")}</p>
            </div>
          )}
        </div>
        <div className={styles.divider}>{t("reg.orForm")}</div>

        <form className={styles.form} onSubmit={onSubmit} autoComplete="on">
          {/* « Vous êtes » EN PREMIER (refonte 2026-12-01) : ce choix décide des
              champs à remplir (activité, statut, registre de commerce) — il
              arrivait au milieu du formulaire, après l'identité. */}
          <fieldset className={styles.groupe}>
            <legend className={styles.legende}>{t("reg.youAre")}</legend>

            {/* C'était un menu déroulant : le choix le plus structurant de
                l'inscription — il change la nature du compte et fait
                apparaître trois champs — était caché derrière un contrôle
                qu'il fallait ouvrir pour voir les deux options. */}
            <div className={styles.choix} role="radiogroup" aria-label={t("reg.accountType")}>
              {[
                { valeur: "client",     titre: t("reg.roleClient"),  desc: t("reg.roleClientDesc") },
                { valeur: "partenaire", titre: t("reg.rolePartner"), desc: t("reg.publishAds") },
              ].map((option) => (
                <label
                  key={option.valeur}
                  className={`${styles.choixOption} ${form.role === option.valeur ? styles.choixActif : ""}`}
                >
                  <input
                    type="radio"
                    name="role"
                    value={option.valeur}
                    checked={form.role === option.valeur}
                    onChange={handleChange}
                  />
                  <span className={styles.choixTitre}>{option.titre}</span>
                  <span className={styles.choixDesc}>{option.desc}</span>
                </label>
              ))}
            </div>

            {form.role === "partenaire" && (
              <>
                <div className={styles.row}>
                  <div className={styles.field}>
                    <label htmlFor="register-activity">{t("reg.yourBusiness")}</label>
                    <select id="register-activity" name="activity" value={form.activity} onChange={handleChange} autoComplete="off">
                      {ACTIVITIES.map((a) => (
                        <option key={a} value={a}>{libelleTraduit(t, "metier", a, ACTIVITY_LABELS)}</option>
                      ))}
                    </select>
                  </div>
                  <div className={styles.field}>
                    <label htmlFor="register-entityType">{t("reg.entityType")}</label>
                    <select id="register-entityType" name="entityType" value={form.entityType} onChange={handleChange} autoComplete="off">
                      {ENTITY_TYPES.map((type) => (
                        <option key={type} value={type}>{libelleTraduit(t, "entite", type, ENTITY_TYPE_LABELS)}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <p className={styles.hint}>
                  {form.activity === "chauffeur"
                    ? t("reg.noteDriver")
                    : requiresBusinessDocs(form.entityType)
                      ? t("reg.noteCompany")
                      : t("reg.notePerson")}
                </p>
              </>
            )}
          </fieldset>

          <fieldset className={styles.groupe}>
            <legend className={styles.legende}>{t("reg.yourIdentity")}</legend>

            <div className={styles.row}>
              <div className={styles.field}>
                <label htmlFor="register-firstName">{t("auth.firstName")} <span className={styles.requis}>*</span></label>
                <input
                  id="register-firstName"
                  name="firstName"
                  autoComplete="given-name"
                  value={form.firstName}
                  onChange={handleChange}
                  placeholder="Yasmine"
                  required
                />
              </div>
              <div className={styles.field}>
                <label htmlFor="register-lastName">{t("auth.lastName")} <span className={styles.requis}>*</span></label>
                <input
                  id="register-lastName"
                  name="lastName"
                  autoComplete="family-name"
                  value={form.lastName}
                  onChange={handleChange}
                  placeholder={t("reg.lastNamePh")}
                  required
                />
              </div>
            </div>

            <div className={styles.row}>
              <div className={styles.field}>
                <label htmlFor="register-country">{t("auth.country")} <span className={styles.requis}>*</span></label>
                <select
                  id="register-country"
                  ref={champPaysRef}
                  name="country"
                  value={form.country}
                  onChange={handleChange}
                  autoComplete="country"
                  required
                >
                  <option value="" disabled>{t("reg.pickCountry")}</option>
                  {WORLD_COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code}>{c.flag} {c.name}</option>
                  ))}
                </select>
                <p className={styles.hint}>{t("reg.birthHint")}</p>
              </div>
            </div>
          </fieldset>

          <fieldset className={styles.groupe}>
            <legend className={styles.legende}>{t("reg.yourContact")}</legend>

            <div className={styles.field}>
              <label htmlFor="register-email">{t("auth.email")} {smsDispo
                ? <span style={{ color: "#94a3b8", fontWeight: 600 }}>{t("reg.emailRecommended")}</span>
                : <span className={styles.requis}>*</span>}</label>
              <input
                id="register-email"
                type="email"
                name="email"
                autoComplete="email"
                value={form.email}
                onChange={handleChange}
                placeholder={t("login.emailPh")}
                required={!smsDispo}
              />
              <p className={styles.hint}>{smsDispo ? t("reg.smsHint") : t("reg.codeHint")}</p>
            </div>

            {/* Téléphone facultatif replié (lot B) : un champ de moins à l'écran.
                Toujours visible quand il peut remplacer l'e-mail (SMS). */}
            {!(telOuvert || smsDispo || form.phone) ? (
              <button type="button" className={styles.lienAjout} onClick={() => setTelOuvert(true)}>
                {t("reg.addPhone")}
              </button>
            ) : (
            <div className={styles.field}>
              <label htmlFor="register-phone">{t("auth.phone")} <span style={{ color: "#94a3b8", fontWeight: 600 }}>{smsDispo && !form.email.trim() ? t("reg.phoneRequiredNoEmail") : t("reg.optional")}</span></label>
              <input
                id="register-phone"
                type="tel"
                name="phone"
                autoComplete="tel"
                value={form.phone}
                onChange={handleChange}
                placeholder={t("reg.phonePlaceholder")}
                autoFocus={telOuvert && !form.phone}
              />
            </div>
            )}
          </fieldset>

          <fieldset className={styles.groupe}>
            <legend className={styles.legende}>{t("reg.security")}</legend>

            {/* Les deux mots de passe étaient côte à côte : sur téléphone comme
                sur ordinateur, chaque champ tombait sous 200 px alors qu'il
                faut y lire une saisie masquée. Ils sont désormais empilés. */}
            <div className={styles.pwField}>
              <label htmlFor="register-password">{t("auth.password")} <span className={styles.requis}>*</span></label>
              <div className={styles.pwWrap}>
                <input
                  id="register-password"
                  type={showPassword ? "text" : "password"}
                  name="password"
                  autoComplete="new-password"
                  value={form.password}
                  onChange={handleChange}
                  placeholder={t("reg.pwdMin")}
                  required
                  minLength="8"
                />
                <button type="button" onClick={() => setShowPassword((p) => !p)}
                  className={styles.pwToggle}
                  aria-label={showPassword ? t("login.hidePwd") : t("login.showPwd")}>
                  {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                </button>
              </div>
              {form.password && (
                <div className={styles.force}>
                  <div className={styles.forceRail}>
                    <div className={styles.forceBarre}
                      style={{ width: `${forceMotDePasse.score * 33.3 + 1}%`, background: forceMotDePasse.couleur }} />
                  </div>
                  <span className={styles.forceTexte} style={{ color: forceMotDePasse.couleur }}>
                    {forceMotDePasse.texte}
                  </span>
                </div>
              )}
              <p className={styles.hint}>{t("reg.pwdRule")}</p>
            </div>

          </fieldset>

          {duplicateAccount && (
            <div className={`${styles.encart} ${styles.encartInfo}`}>
              <p>{t("reg.exists")}</p>
              <Link
                className={styles.encartLien}
                to={redirectParam ? `/login?redirect=${encodeURIComponent(redirectParam)}` : "/login"}
              >
                Se connecter →
              </Link>
            </div>
          )}

          {!googleOuvert && blocConsentements}

          <button type="submit" className={styles.submitBtn} disabled={submitting}>
            {submitting ? t("reg.creating") : t("reg.createBtn")}
          </button>

          <div className={styles.footerLink}>
            <span>{t("auth.haveAccount")}</span>
            <Link to="/login">{t("auth.loginBtn")}</Link>
          </div>
        </form>
      </div>
    </div>
  );
};

export default Register;
