import { useEffect, useRef, useState } from "react";
import { Mail, Smartphone, X } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { useI18n } from "../../context/I18nContext";
import { EVENEMENT_CONTACT_A_CONFIRMER } from "../../utils/fetchSession";
import styles from "./ConfirmerContact.module.css";

// ── Code demandé à la première transaction (lot B, 21/12/2026) ──────────────
// Le client s'inscrit sans attendre son code (décision de l'exploitant). Il le
// saisit ici, sans quitter sa page :
//  - un bandeau discret le propose dans l'application tant que l'adresse
//    n'est pas confirmée ;
//  - une fenêtre s'ouvre d'elle-même quand le serveur refuse une transaction
//    pour cette raison (événement émis par utils/fetchSession.js). La page en
//    dessous ne bouge pas : la saisie du client est conservée.
// Les partenaires confirment toujours à l'inscription (Register.jsx).

/** L'adresse (ou le numéro, inscription par SMS) reste à confirmer ? */
function contactAConfirmer(user) {
  if (!user) return false;
  if (user.email) return user.emailVerified === false;
  return !!user.phone && user.phoneVerified === false;
}

export default function ConfirmerContact() {
  const { user, isAuthenticated, verifyEmailCode, resendEmailCode, verifyPhoneCode, resendPhoneCode } = useAuth();
  const { success, error } = useToast();
  const { t } = useI18n();
  const [ouverte, setOuverte] = useState(false);
  const [depuisTransaction, setDepuisTransaction] = useState(false);
  const [bandeauMasque, setBandeauMasque] = useState(false);
  const [code, setCode] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [renvoi, setRenvoi] = useState(false);
  const champRef = useRef(null);

  const aConfirmer = isAuthenticated && contactAConfirmer(user);
  const parSms = !user?.email;
  const dest = parSms ? user?.phone : user?.email;

  useEffect(() => {
    const ouvrir = () => { setDepuisTransaction(true); setOuverte(true); };
    window.addEventListener(EVENEMENT_CONTACT_A_CONFIRMER, ouvrir);
    return () => window.removeEventListener(EVENEMENT_CONTACT_A_CONFIRMER, ouvrir);
  }, []);

  useEffect(() => {
    if (!ouverte) return undefined;
    champRef.current?.focus();
    const echap = (e) => { if (e.key === "Escape") setOuverte(false); };
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [ouverte]);

  // Confirmée ailleurs (autre onglet, page d'inscription) : plus rien à proposer.
  useEffect(() => { if (!aConfirmer) setOuverte(false); }, [aConfirmer]);

  if (!aConfirmer) return null;

  const valider = async (e) => {
    e.preventDefault();
    const saisi = code.trim();
    if (!/^\d{6}$/.test(saisi)) { error(t("reg.code6Chars")); return; }
    setEnvoi(true);
    try {
      if (parSms) await verifyPhoneCode(saisi);
      else await verifyEmailCode(saisi);
      success(t(depuisTransaction ? "confirm.done" : "confirm.doneBanner"), 5000);
      setOuverte(false);
      setCode("");
    } catch (err) {
      error(err.message || t("reg.code6Chars"));
    } finally {
      setEnvoi(false);
    }
  };

  const renvoyer = async () => {
    setRenvoi(true);
    try {
      if (parSms) await resendPhoneCode(user.phone);
      else await resendEmailCode();
      success(t("confirm.resent", { dest }));
    } catch (err) {
      error(err.message || t("reg.noNewCode"));
    } finally {
      setRenvoi(false);
    }
  };

  const Icone = parSms ? Smartphone : Mail;

  return (
    <>
      {!bandeauMasque && (
        <div className={styles.bandeau} data-testid="bandeau-confirmer-contact">
          <span className={styles.bandeauTexte}>
            <Icone size={16} aria-hidden="true" />
            <strong>{t("confirm.bannerTitle")}</strong>
            <span>{t("confirm.bannerText", { dest })}</span>
          </span>
          <span className={styles.bandeauActions}>
            <button type="button" className={styles.bandeauBtn}
              onClick={() => { setDepuisTransaction(false); setOuverte(true); }}>
              {t("confirm.bannerBtn")}
            </button>
            <button type="button" className={styles.fermer} aria-label={t("confirm.close")}
              onClick={() => setBandeauMasque(true)}>
              <X size={16} aria-hidden="true" />
            </button>
          </span>
        </div>
      )}

      {ouverte && (
        <div className={styles.fond} onClick={(e) => { if (e.target === e.currentTarget) setOuverte(false); }}>
          <div className={styles.fenetre} role="dialog" aria-modal="true" aria-labelledby="confirmer-contact-titre"
            data-testid="fenetre-confirmer-contact">
            <button type="button" className={styles.fermerFenetre} aria-label={t("confirm.close")}
              onClick={() => setOuverte(false)}>
              <X size={18} aria-hidden="true" />
            </button>
            <div className={styles.icone}><Icone size={24} aria-hidden="true" /></div>
            <h2 id="confirmer-contact-titre" className={styles.titre}>
              {t(depuisTransaction ? "confirm.modalTitle" : "confirm.modalTitleBanner")}
            </h2>
            <p className={styles.texte}>{t("confirm.modalText", { dest })}</p>
            <form onSubmit={valider} className={styles.formulaire}>
              <label htmlFor="confirmer-contact-code" className={styles.label}>{t("reg.code6")}</label>
              <input
                id="confirmer-contact-code"
                ref={champRef}
                className={styles.champ}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="123456"
              />
              <button type="submit" className={styles.valider} disabled={envoi}>
                {envoi ? t("confirm.checking") : t("confirm.submit")}
              </button>
            </form>
            <p className={styles.aide}>{t("confirm.noCode")}</p>
            <button type="button" className={styles.renvoyer} onClick={renvoyer} disabled={renvoi}>
              {t("confirm.resend")}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
