import Ico from "../Icone/Ico";
import { useState } from "react";
import { useToast } from "../../context/ToastContext";
import { useI18n } from "../../context/I18nContext";
import ConfirmDialog from "../ConfirmDialog/ConfirmDialog";
import styles from "./TwoFactorSetup.module.css";

// Active/désactive la 2FA (TOTP + codes de secours) — le backend existe déjà
// en entier (server/controllers/authController.js setup2FA/enable2FA/disable2FA),
// ce composant n'ajoute que l'interface, jusque-là entièrement absente.
export default function TwoFactorSetup({ token, enabled, onEnabled, onDisabled }) {
  const { success: toastSuccess, error: toastError } = useToast();
  const { t } = useI18n();

  const [step, setStep] = useState("idle"); // idle | settingUp | backupCodes
  const [secret, setSecret] = useState("");
  const [qrCode, setQrCode] = useState("");
  const [code, setCode] = useState("");
  const [backupCodes, setBackupCodes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [showDisableConfirm, setShowDisableConfirm] = useState(false);
  const [disabling, setDisabling] = useState(false);

  const authHeaders = { "Content-Type": "application/json", Authorization: `Bearer ${token}` };

  const startSetup = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/auth/2fa/setup", { method: "POST", headers: authHeaders });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || t("tfa.erreur"));
      setSecret(data.secret);
      setQrCode(data.qrCode);
      setStep("settingUp");
    } catch (err) {
      toastError(err.message || t("tfa.erreurActivation"));
    } finally {
      setLoading(false);
    }
  };

  const confirmEnable = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch("/api/auth/2fa/enable", { method: "POST", headers: authHeaders, body: JSON.stringify({ token: code }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || t("tfa.codeInvalide"));
      setBackupCodes(data.backupCodes || []);
      setStep("backupCodes");
      onEnabled?.();
    } catch (err) {
      toastError(err.message || t("tfa.erreurActivation"));
    } finally {
      setLoading(false);
    }
  };

  const finishBackupCodes = () => {
    setStep("idle");
    setCode("");
    setSecret("");
    setQrCode("");
    toastSuccess(t("tfa.active"));
  };

  const copyBackupCodes = async () => {
    try {
      await navigator.clipboard.writeText(backupCodes.join("\n"));
      toastSuccess(t("tfa.copies"));
    } catch {
      toastError(t("tfa.copieImpossible"));
    }
  };

  const confirmDisable = async (password) => {
    setDisabling(true);
    try {
      const res = await fetch("/api/auth/2fa/disable", { method: "POST", headers: authHeaders, body: JSON.stringify({ password }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || t("tfa.erreur"));
      setShowDisableConfirm(false);
      toastSuccess(t("tfa.desactive"));
      onDisabled?.();
    } catch (err) {
      toastError(err.message || t("tfa.erreurDesactivation"));
    } finally {
      setDisabling(false);
    }
  };

  if (step === "backupCodes") {
    return (
      <div className={styles.card}>
        <p className={styles.warning}>
          <Ico e="⚠" /> {t("tfa.sauvegardez")}
        </p>
        <div className={styles.codesGrid}>
          {backupCodes.map((c) => (
            <code key={c} className={styles.codeChip}>{c}</code>
          ))}
        </div>
        <div className={styles.actions}>
          <button type="button" className={styles.secondaryBtn} onClick={copyBackupCodes}><Ico e="📋" /> {t("tfa.copier")}</button>
          <button type="button" className={styles.primaryBtn} onClick={finishBackupCodes}>{t("tfa.jaiSauvegarde")}</button>
        </div>
      </div>
    );
  }

  if (step === "settingUp") {
    return (
      <form className={styles.card} onSubmit={confirmEnable}>
        <p className={styles.desc}>{t("tfa.scannez")}</p>
        {qrCode && <img src={qrCode} alt={t("tfa.qrAlt")} className={styles.qr} />}
        <p className={styles.secretRow}>
          {t("tfa.manuel")} <code className={styles.secretCode}>{secret}</code>
        </p>
        <div className={styles.field}>
          <label htmlFor="twoFaConfirmCode">{t("tfa.code6")}</label>
          <input
            id="twoFaConfirmCode"
            type="text"
            inputMode="numeric"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            placeholder="000000"
            autoFocus
            required
          />
        </div>
        <div className={styles.actions}>
          <button type="button" className={styles.secondaryBtn} onClick={() => setStep("idle")} disabled={loading}>{t("tfa.annuler")}</button>
          <button type="submit" className={styles.primaryBtn} disabled={loading || code.length !== 6}>
            {loading ? t("tfa.verification") : t("tfa.activer2fa")}
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className={styles.row}>
      <div>
        <p className={styles.rowTitle}>{t("tfa.titre")}</p>
        <p className={styles.rowDesc}>
          {enabled
            ? t("tfa.descActive")
            : t("tfa.descInactive")}
        </p>
      </div>
      {enabled ? (
        <button type="button" className={styles.dangerBtn} onClick={() => setShowDisableConfirm(true)}>{t("tfa.desactiver")}</button>
      ) : (
        <button type="button" className={styles.secondaryBtn} onClick={startSetup} disabled={loading}>
          {loading ? "…" : t("tfa.activer")}
        </button>
      )}

      <ConfirmDialog
        open={showDisableConfirm}
        title={t("tfa.confirmTitre")}
        description={t("tfa.confirmDesc")}
        confirmLabel={t("tfa.desactiver")}
        danger
        requirePassword
        loading={disabling}
        onConfirm={confirmDisable}
        onCancel={() => setShowDisableConfirm(false)}
      />
    </div>
  );
}
