import { useEffect, useRef, useState } from "react";
import { GoogleLogin } from "@react-oauth/google";
import { useI18n } from "../../context/I18nContext";
import { connexionNativeIos, connexionGoogleNative, connexionAppleNative } from "../../utils/connexionNative";
import { navigateurIntegre, lienOuvrirChrome } from "../../utils/navigateurIntegre";
import styles from "./GoogleAuthButton.module.css";

// Se masque tant que VITE_GOOGLE_CLIENT_ID n'est pas configuré — évite un
// bouton cassé avant la création du Client ID sur Google Cloud Console (voir
// server/.env.example GOOGLE_OAUTH_CLIENT_ID pour la contrepartie serveur).
// `onDisabledClick` : le bouton grisé avale le clic (pointer-events: none sur
// la couche interne), l'utilisateur ne comprenait pas pourquoi rien ne se
// passait. Le conteneur, lui, reçoit le clic et peut amener au champ qui
// manque.
//
// Largeur : Google n'accepte qu'un nombre de pixels (400 au plus), jamais
// « 100% » — le bouton restait à ~210 px, étroit et décentré sous les champs
// pleine largeur du formulaire. On mesure le conteneur et on suit ses
// changements (rotation du téléphone).
const LARGEUR_MAX_GOOGLE = 400;

// App iOS (2026-12-15) : le bouton du site est refusé par Google hors https —
// boutons natifs « Continuer avec Google » et « Continuer avec Apple » à la
// place (voir utils/connexionNative.js). `onApple` reçoit
// { identityToken, firstName, lastName }, ou null si annulé.
const LogoGoogle = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);
const LogoApple = () => (
  <svg width="17" height="20" viewBox="0 0 17 20" aria-hidden="true" fill="currentColor">
    <path d="M14.2 10.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.7 1.3 10.2.8 1.2 1.8 2.6 3.1 2.5 1.2 0 1.7-.8 3.2-.8 1.5 0 1.9.8 3.2.8 1.3 0 2.2-1.2 3-2.4.9-1.4 1.3-2.7 1.3-2.8 0 0-2.5-1-2.6-4.2zM11.7 3.1c.7-.8 1.1-1.9 1-3.1-1 0-2.2.7-2.9 1.5-.6.7-1.2 1.9-1 3 1.1.1 2.2-.6 2.9-1.4z" />
  </svg>
);

const BoutonsNatifs = ({ onCredential, onApple, disabled, disabledHint, onDisabledClick }) => {
  const { t } = useI18n();
  const [enCours, setEnCours] = useState(null);
  const lancer = async (fournisseur) => {
    if (disabled) { onDisabledClick?.(); return; }
    if (enCours) return;
    setEnCours(fournisseur);
    try {
      if (fournisseur === "google") onCredential(await connexionGoogleNative());
      else onApple?.(await connexionAppleNative());
    } finally {
      setEnCours(null);
    }
  };
  return (
    <div className={styles.wrap}>
      <div className={`${styles.natifs} ${disabled ? styles.natifsInactifs : ""}`}>
        <button type="button" className={styles.boutonApple} onClick={() => lancer("apple")} disabled={!!enCours} aria-disabled={disabled || undefined}>
          <LogoApple /> {t("auth.continuerApple")}
        </button>
        <button type="button" className={styles.boutonGoogle} onClick={() => lancer("google")} disabled={!!enCours} aria-disabled={disabled || undefined}>
          <LogoGoogle /> {t("auth.continuerGoogle")}
        </button>
      </div>
      {disabled && disabledHint && <p className={styles.hint}>{disabledHint}</p>}
    </div>
  );
};

// Navigateur de Facebook / Instagram (23/12/2026) : Google y refuse la
// connexion — on explique et on propose d'ouvrir la page ailleurs, au lieu
// d'un bouton qui mène à une erreur (voir utils/navigateurIntegre.js).
const AvisNavigateurIntegre = () => {
  const { t } = useI18n();
  const [copie, setCopie] = useState(false);
  const chrome = lienOuvrirChrome();
  const copier = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopie(true);
    } catch { /* presse-papiers refusé : le menu ⋯ reste possible */ }
  };
  return (
    <div className={styles.integre} role="note" data-testid="avis-navigateur-integre">
      <strong>{t("auth.integreTitre")}</strong>
      <p>{t("auth.integreTexte")}</p>
      <div className={styles.integreActions}>
        {chrome && <a href={chrome} className={styles.integreBouton}>{t("auth.integreChrome")}</a>}
        <button type="button" className={styles.integreBouton} onClick={copier}>
          {copie ? t("auth.integreCopie") : t("auth.integreCopier")}
        </button>
      </div>
    </div>
  );
};

const GoogleAuthButton = (props) => {
  if (connexionNativeIos()) return <BoutonsNatifs {...props} />;
  if (navigateurIntegre()) return <AvisNavigateurIntegre />;
  return <BoutonGoogleWeb {...props} />;
};

const BoutonGoogleWeb = ({ onCredential, disabled = false, disabledHint, onDisabledClick }) => {
  const conteneur = useRef(null);
  const [largeur, setLargeur] = useState(0);

  useEffect(() => {
    const el = conteneur.current;
    if (!el) return undefined;
    const mesurer = () => setLargeur(Math.min(LARGEUR_MAX_GOOGLE, Math.floor(el.getBoundingClientRect().width)));
    mesurer();
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(mesurer);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  if (!import.meta.env.VITE_GOOGLE_CLIENT_ID) return null;

  return (
    <div className={styles.wrap} ref={conteneur} onClick={disabled && onDisabledClick ? onDisabledClick : undefined}>
      <div className={disabled ? styles.disabled : styles.inner}>
        {largeur > 0 && (
          <GoogleLogin
            onSuccess={(res) => onCredential(res.credential)}
            onError={() => onCredential(null)}
            width={String(largeur)}
            size="large"
            text="continue_with"
            locale="fr"
          />
        )}
      </div>
      {disabled && disabledHint && <p className={styles.hint}>{disabledHint}</p>}
    </div>
  );
};

export default GoogleAuthButton;
