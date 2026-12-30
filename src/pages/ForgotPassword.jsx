import { useState, useEffect } from "react";
import { KeyRound } from "lucide-react";
import { Link } from "react-router-dom";
import { useI18n } from "../context/I18nContext";
import styles from "./Auth.module.css";

const ForgotPassword = () => {
  const { t } = useI18n();
  const [email,    setEmail]    = useState("");
  const [loading,  setLoading]  = useState(false);
  const [sent,     setSent]     = useState(false);
  const [errMsg,   setErrMsg]   = useState("");
  // Le téléphone n'est proposé que si le serveur a les SMS allumés.
  const [smsDispo, setSmsDispo] = useState(false);
  useEffect(() => {
    fetch("/api/auth/canaux").then((r) => (r.ok ? r.json() : null))
      .then((d) => setSmsDispo(!!d?.sms)).catch(() => {});
  }, []);
  const parTelephone = smsDispo && !!email.trim() && !email.includes("@");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrMsg("");
    if (!email.trim()) { setErrMsg(smsDispo ? t("cpt.saisirEmailOuTel") : t("cpt.saisirEmail")); return; }

    setLoading(true);
    try {
      const res  = await fetch("/api/auth/forgot-password", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ identifier: email.trim() }),
      });
      await res.json();
      setSent(true);
    } catch {
      setErrMsg(t("cpt.erreurReseau"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.page}>
      <div className={styles.card}>
        {sent ? (
          <div className={styles.statut}>
            <div className={styles.statutIcone}>{parTelephone ? "📱" : "📧"}</div>
            <h1 className={styles.statutTitre}>{parTelephone ? t("cpt.codeEnvoye") : t("cpt.emailEnvoye")}</h1>
            <p className={styles.statutTexte}>
              {/* Adresse en gras au milieu de la phrase traduite : la phrase est
                  découpée à l'emplacement de {contact}. */}
              {(() => {
                const [avant, apres = ""] = t(parTelephone ? "cpt.codeEnvoyeTexte" : "cpt.emailEnvoyeTexte", { contact: "\u0001" }).split("\u0001");
                return <>{avant}<strong>{email}</strong>{apres}</>;
              })()}
            </p>
            {parTelephone ? (
              <Link to={`/reset-password?phone=${encodeURIComponent(email.trim())}`} className={`${styles.submitBtn} ${styles.btnLien}`}>
                {t("cpt.saisirCode")}
              </Link>
            ) : (
              <Link to="/login" className={`${styles.submitBtn} ${styles.btnLien}`}>
                {t("cpt.retourConnexion")}
              </Link>
            )}
          </div>
        ) : (
          <>
            <div className={styles.logo}>
              <div className={styles.logoIcon}><KeyRound size={26} aria-hidden="true" /></div>
              <h1>{t("cpt.oubliTitre")}</h1>
              <p>{smsDispo ? t("cpt.oubliAideSms") : t("cpt.oubliAide")}</p>
            </div>

            {errMsg && (
              <div className={`${styles.encart} ${styles.encartErreur}`} role="alert">
                <p>{errMsg}</p>
              </div>
            )}

            <form onSubmit={handleSubmit} className={styles.form}>
              <div className={styles.inputGroup}>
                {/* `htmlFor` + `id` : sans eux l'intitulé n'est lié à rien —
                    le clic dessus ne place pas le curseur, et un lecteur
                    d'écran annonce un champ sans nom. */}
                <label htmlFor="forgot-email">{smsDispo ? t("cpt.champEmailOuTel") : t("cpt.champEmail")}</label>
                <input id="forgot-email" name="email" type={smsDispo ? "text" : "email"} autoComplete={smsDispo ? "username" : "email"}
                  placeholder={smsDispo ? t("cpt.exempleEmailOuTel") : t("cpt.exempleEmail")} value={email}
                  onChange={(e) => setEmail(e.target.value)} required autoFocus />
              </div>

              <button type="submit" className={styles.submitBtn} disabled={loading}>
                {loading ? t("cpt.envoiEnCours") : parTelephone ? t("cpt.recevoirCode") : t("cpt.envoyerLien")}
              </button>
            </form>

            <div className={styles.footerLink}>
              <Link to="/login">{t("cpt.retourConnexionFleche")}</Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default ForgotPassword;
