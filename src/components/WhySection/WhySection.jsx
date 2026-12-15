import React from "react";
import { ShieldCheck, BadgeCheck, Wallet, Headset } from "lucide-react";
import styles from "./WhySection.module.css";
import { useI18n } from "../../context/I18nContext";

// Les libellés vivent dans i18n/accueil.js, en cinq langues — sans quoi /en/,
// /ar/… afficheraient une section française et la page mentirait à son propre
// `hreflang`.
// Un seul bloc de garanties (refonte de l'accueil, 2026-12-15) : « Pourquoi »
// (6 cartes) et « Sécurité & confiance » (4 cartes + sigles TLS/BCrypt/JWT/ISO
// sans valeur pour un client) faisaient deux sections qui se répétaient. Il
// reste les quatre engagements réellement tenus, puis « Comment ça marche ».
const GARANTIES = [
  { cle: "why.f6",   Icone: BadgeCheck },
  { cle: "why.f3",   Icone: Wallet },
  { cle: "trust.t2", Icone: ShieldCheck },
  { cle: "trust.t4", Icone: Headset },
];

const STEPS = [
  { num: "01", cle: "s1" },
  { num: "02", cle: "s2" },
  { num: "03", cle: "s3" },
  { num: "04", cle: "s4" },
];

const WhySection = () => {
  const { t } = useI18n();
  return (
    <section className={styles.section}>
      {/* ── Header ── */}
      <div className={styles.header}>
        <span className={styles.tag}>{t("why.tag")}</span>
        <h2 className={styles.title}>
          {t("why.title1")}<br />
          <span className={styles.accent}>{t("why.title2")}</span>
        </h2>
        <p className={styles.sub}>{t("why.sub")}</p>
      </div>

      {/* ── Feature cards ── */}
      <div className={styles.grid}>
        {GARANTIES.map((f) => { const { cle, Icone } = f; return (
          <article key={cle} className={styles.card}>
            <div className={styles.iconWrap}>
              <Icone size={22} strokeWidth={2} aria-hidden="true" />
            </div>
            <h3 className={styles.cardTitle}>{t(`${cle}.title`)}</h3>
            <p className={styles.cardDesc}>{t(`${cle}.desc`)}</p>
            <div className={styles.cardAccent} />
          </article>
        ); })}
      </div>

      {/* ── Comment ça marche ── */}
      <div className={styles.steps}>
        <h3 className={styles.stepsTitle}>{t("why.stepsTitle")}</h3>
        <div className={styles.stepsGrid}>
          {STEPS.map((s, i) => (
            <div key={s.num} className={styles.step}>
              <div className={styles.stepNum}>{s.num}</div>
              {i < STEPS.length - 1 && <div className={styles.stepLine} />}
              <strong className={styles.stepLabel}>{t(`why.${s.cle}.label`)}</strong>
              <p className={styles.stepDesc}>{t(`why.${s.cle}.desc`)}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default WhySection;
