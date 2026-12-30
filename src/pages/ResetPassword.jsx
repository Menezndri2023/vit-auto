import Ico from "../components/Icone/Ico";
import { useState } from "react";
import { Eye, EyeOff, LockKeyhole } from "lucide-react";
import { Link, useSearchParams, useNavigate } from "react-router-dom";
import { useI18n } from "../context/I18nContext";
import styles from "./Auth.module.css";

const ResetPassword = () => {
  const { t } = useI18n();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token    = searchParams.get("token");
  // Réinitialisation par SMS (compte sans e-mail) : /reset-password?phone=…
  const phone    = searchParams.get("phone");
  const [otp, setOtp] = useState("");

  const [password,  setPassword]  = useState("");
  const [confirm,   setConfirm]   = useState("");
  const [loading,   setLoading]   = useState(false);
  const [success,   setSuccess]   = useState(false);
  const [errMsg,    setErrMsg]    = useState("");
  const [showPass,  setShowPass]  = useState(false);

  if (!token && !phone) {
    return (
      <div className={styles.page}>
        <div className={styles.card}>
          <div className={styles.statut}>
            <div className={styles.statutIcone}><Ico e="⚠" /></div>
            <h1 className={styles.statutTitre}>{t("cpt.lienInvalide")}</h1>
            <p className={styles.statutTexte}>
              {t("cpt.lienIncomplet")}
            </p>
            <Link to="/forgot-password" className={`${styles.submitBtn} ${styles.btnLien}`}>
              {t("cpt.redemanderLien")}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrMsg("");
    if (password.length < 8) { setErrMsg(t("cpt.mdp8")); return; }
    if (password !== confirm) { setErrMsg(t("cpt.mdpDifferents")); return; }
    if (!token && otp.length !== 6) { setErrMsg(t("cpt.code6")); return; }

    setLoading(true);
    try {
      const res  = await fetch("/api/auth/reset-password", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify(token ? { token, password } : { phone, otp, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || t("cpt.erreur"));
      setSuccess(true);
      setTimeout(() => navigate("/login"), 3000);
    } catch (err) {
      setErrMsg(err.message || t("cpt.erreurReseauCourt"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.page}>
      <div className={styles.card}>
        {success ? (
          <div className={styles.statut}>
            <div className={styles.statutIcone}><Ico e="✅" /></div>
            <h1 className={styles.statutTitre}>{t("cpt.mdpModifie")}</h1>
            <p className={styles.statutTexte}>
              {t("cpt.mdpModifieTexte")}
            </p>
          </div>
        ) : (
          <>
            <div className={styles.logo}>
              <div className={styles.logoIcon}><LockKeyhole size={26} aria-hidden="true" /></div>
              <h1>{t("cpt.nouveauTitre")}</h1>
              <p>{t("cpt.nouveauAide")}</p>
            </div>

            {errMsg && (
              <div className={`${styles.encart} ${styles.encartErreur}`} role="alert">
                <p>{errMsg}</p>
              </div>
            )}

            <form onSubmit={handleSubmit} className={styles.form}>
              {!token && (
                <div className={styles.inputGroup}>
                  <label htmlFor="reset-otp">{t("cpt.codeSmsAu", { tel: phone })}</label>
                  <input id="reset-otp" name="otp" inputMode="numeric" autoComplete="one-time-code"
                    maxLength={6} placeholder="000000" value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    style={{ textAlign: "center", letterSpacing: "8px", fontSize: "1.3rem", fontWeight: 700 }} required />
                </div>
              )}
              <div className={styles.pwField}>
                <label htmlFor="reset-password">{t("cpt.nouveauMdp")}</label>
                <div className={styles.pwWrap}>
                  <input id="reset-password" name="password" autoComplete="new-password"
                    type={showPass ? "text" : "password"} placeholder={t("cpt.min8")}
                    value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus={!!token} />
                  <button type="button" onClick={() => setShowPass((p) => !p)}
                    className={styles.pwToggle}
                    aria-label={showPass ? t("cpt.masquerMdp") : t("cpt.afficherMdp")}>
                    {showPass ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                  </button>
                </div>
              </div>

              <div className={styles.pwField}>
                <label htmlFor="reset-confirm">{t("cpt.confirmerMdp")}</label>
                <div className={styles.pwWrap}>
                  <input id="reset-confirm" name="confirmPassword" autoComplete="new-password"
                    type={showPass ? "text" : "password"} placeholder={t("cpt.retaperMdp")}
                    value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
                  <button type="button" onClick={() => setShowPass((p) => !p)}
                    className={styles.pwToggle}
                    aria-label={showPass ? t("cpt.masquerMdp") : t("cpt.afficherMdp")}>
                    {showPass ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                  </button>
                </div>
                {confirm && (
                  <p className={`${styles.concordance} ${password === confirm ? styles.concordanceOk : styles.concordanceNon}`}>
                    {password === confirm ? t("cpt.mdpIdentiques") : t("cpt.mdpDifferents")}
                  </p>
                )}
              </div>

              <button type="submit" className={styles.submitBtn} disabled={loading}>
                {loading ? t("cpt.reinitEnCours") : t("cpt.enregistrerMdp")}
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

export default ResetPassword;
