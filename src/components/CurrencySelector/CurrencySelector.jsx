import { useState, useRef } from "react";
import { useCurrency } from "../../context/CurrencyContext";
import { useFermetureExterieure } from "../../hooks/useFermetureExterieure";
import { useI18n } from "../../context/I18nContext";
// Même apparence que le sélecteur de langue, posé juste à côté.
import styles from "../LanguageSelector/LanguageSelector.module.css";
import { ordonnerDevises } from "./ordonnerDevises";
import { nomDeviseLangue } from "../../utils/localeLangue";
import local from "./CurrencySelector.module.css";

// Sélecteur de devise d'affichage (décision de l'exploitant, 2026-12-02).
// Le dirham est la devise par défaut de tous les visiteurs ; ce menu permet
// d'en choisir une autre, mémorisée sur ce navigateur (CurrencyContext,
// setCurrency). Les prix restent ceux fixés par le partenaire : seule
// l'expression change, au taux du jour.
// `clair` : variante pour les barres blanches (administration).
const CLAIR = { background: "#f1f5f9", color: "#0f1b3f", borderColor: "#e2e8f0", height: 34 };

export default function CurrencySelector({ clair = false }) {
  const { currencyCode, setCurrency, CURRENCIES } = useCurrency();
  const { t, lang } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useFermetureExterieure(ref, open, () => setOpen(false));

  const devises = ordonnerDevises(CURRENCIES || []);
  const courante = devises.find((c) => c.code === currencyCode);
  const libelle = t("nav.currency");

  return (
    <div className={styles.selector} ref={ref}>
      <button
        type="button"
        className={`${styles.trigger} ${open ? styles.triggerOpen : ""}`}
        onClick={() => setOpen((o) => !o)}
        aria-label={`${libelle} : ${currencyCode}`}
        aria-expanded={open}
        aria-haspopup="listbox"
        title={libelle}
        style={clair ? CLAIR : undefined}
      >
        {courante?.symbol && courante.symbol !== currencyCode
          ? <span className={local.devise}>{courante.symbol}<span className={local.codeBureau}> {currencyCode}</span></span>
          : <span className={local.devise}>{currencyCode}</span>}
        <span className={styles.chevron} aria-hidden="true">{open ? "▲" : "▼"}</span>
      </button>

      {open && (
        <div className={styles.dropdown} role="listbox" aria-label={libelle} style={{ maxHeight: "min(60vh, 420px)", overflowY: "auto", minWidth: 220 }}>
          {devises.map((c) => (
            <button
              key={c.code}
              type="button"
              role="option"
              aria-selected={c.code === currencyCode}
              className={`${styles.item} ${c.code === currencyCode ? styles.itemActive : ""}`}
              onClick={() => { setCurrency(c.code); setOpen(false); }}
            >
              <span className={styles.code} style={{ minWidth: 34 }}>{c.code}</span>
              <span className={styles.itemLabel}>{nomDeviseLangue(c.code, lang, c.name)}</span>
              {c.code === currencyCode && <span className={styles.check} aria-hidden="true">✓</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
