import Ico from "../components/Icone/Ico";
import { useEffect, useState, useRef } from "react";
import { useSearchParams, useNavigate, Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { resolveRequirements } from "../utils/partnerRequirements";
import { useI18n } from "../context/I18nContext";
import styles from "./Auth.module.css";

const VerifyEmail = () => {
  const { t } = useI18n();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { setSession } = useAuth();
  const [status, setStatus] = useState("loading"); // loading | success | error | missing
  const [message, setMessage] = useState("");
  const [dest, setDest] = useState("/dashboard");
  const ranOnce = useRef(false);

  useEffect(() => {
    if (ranOnce.current) return;
    ranOnce.current = true;

    const token = searchParams.get("token");
    if (!token) {
      setStatus("missing");
      return;
    }

    fetch(`/api/auth/verify-email/${token}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          setStatus("success");
          // Connexion automatique : l'utilisateur arrive directement sur son espace,
          // vérifié, sans avoir à ressaisir ses identifiants.
          if (data.user && data.token) {
            setSession(data.user, data.token);
          }
          // La destination dépend du couple activité/type de compte choisi à
          // l'inscription (voir Register.jsx et src/utils/partnerRequirements.js) —
          // un particulier loueur/vendeur/exportateur n'a besoin que du KYC
          // identité, pas du wizard Founding Partner complet.
          const target = data.user?.role === "partenaire"
            ? resolveRequirements({ activity: data.user.activity, entityType: data.user.entityType }).postRegistrationRedirect
            : "/dashboard";
          setDest(target);
          setTimeout(() => navigate(target), 1800);
        } else {
          setStatus("error");
          setMessage(data.message || t("cpt.verifLienExpire"));
        }
      })
      .catch(() => {
        setStatus("error");
        setMessage(t("cpt.verifServeur"));
      });
  // `t` lu au moment de l'erreur : l'effet ne doit tourner qu'une fois (ranOnce).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, navigate, setSession]);

  return (
    <div className={styles.page}>
      <div className={styles.card}>
        {/* Quatre états pour un même écran : ils partagent désormais la même
            structure (icône, titre, explication, action) au lieu de quatre
            empilements de styles en ligne légèrement différents. */}
        {status === "loading" && (
          <div className={styles.statut}>
            <div className={styles.statutIcone}><Ico e="⏳" /></div>
            <h1 className={styles.statutTitre}>{t("cpt.verifEnCours")}</h1>
            <p className={styles.statutTexte}>{t("cpt.verifInstant")}</p>
          </div>
        )}

        {status === "success" && (
          <div className={styles.statut}>
            <div className={styles.statutIcone}><Ico e="✅" /></div>
            <h1 className={styles.statutTitre}>{t("cpt.verifReussie")}</h1>
            <p className={styles.statutTexte}>
              {dest.startsWith("/kyc")
                ? t("cpt.verifVersKyc")
                : t("cpt.verifVersEspace")}
            </p>
            <Link to={dest} className={`${styles.submitBtn} ${styles.btnLien}`}>
              {dest.startsWith("/kyc")
                ? t("cpt.continuerKyc")
                : t("cpt.accederEspace")}
            </Link>
          </div>
        )}

        {status === "error" && (
          <div className={styles.statut}>
            <div className={styles.statutIcone}><Ico e="❌" /></div>
            <h1 className={styles.statutTitre}>{t("cpt.lienInvalide")}</h1>
            <p className={styles.statutTexte}>{message}</p>
            <p className={styles.statutTexte}>
              {t("cpt.verifExpireAide")}
            </p>
            <Link to="/login" className={`${styles.submitBtn} ${styles.btnLien}`}>
              {t("cpt.retourConnexion")}
            </Link>
          </div>
        )}

        {status === "missing" && (
          <div className={styles.statut}>
            <div className={styles.statutIcone}><Ico e="⚠" /></div>
            <h1 className={styles.statutTitre}>{t("cpt.lienManquant")}</h1>
            <p className={styles.statutTexte}>
              {t("cpt.verifIncomplet")}
            </p>
            <Link to="/" className={`${styles.submitBtn} ${styles.btnLien}`}>
              {t("cpt.retourAccueil")}
            </Link>
          </div>
        )}
      </div>
    </div>
  );
};

export default VerifyEmail;
