import { useEffect, useState } from "react";
import { Star, Home } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useI18n } from "../../context/I18nContext";
import { dateLangue } from "../../utils/localeLangue";
import styles from "./MiseEnAvant.module.css";

// Bilan chiffré des mises en avant (lot F3b, 02/01/2027) — onglet Statistiques
// de Mon espace, HORS verrou de formule : une mise en avant se commande aussi
// en Gratuit, son bilan appartient à celui qui l'a payée.
// GET /api/subscriptions/boosts/bilans : visites de l'annonce, affichages en
// place sponsorisée, demandes reçues (et sur une durée égale juste avant).
// Rien n'est affiché tant qu'aucune mise en avant n'a été faite.
export default function BilansMisesEnAvant() {
  const { authFetch } = useAuth();
  const { t, lang } = useI18n();
  const [bilans, setBilans] = useState(null);

  useEffect(() => {
    let annule = false;
    authFetch("/api/subscriptions/boosts/bilans")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!annule) setBilans(d?.bilans || []); })
      .catch(() => { if (!annule) setBilans([]); });
    return () => { annule = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- lu une fois à l'affichage
  }, []);

  if (!bilans?.length) return null;

  const libelle = (b) => {
    const m = /^(une|accueil)_(\d+)$/.exec(b.palier || "");
    if (!m) return b.libelle;
    return `${t(m[1] === "une" ? "mea.une" : "mea.accueil")} · ${t("mea.jours", { n: Number(m[2]) })}`;
  };

  return (
    <section className={styles.bilans} data-bilans-mea aria-labelledby="bilans-mea-titre">
      <h3 id="bilans-mea-titre"><Star size={16} aria-hidden="true" /> {t("mea.bilans.titre")}</h3>
      <p className={styles.desc}>{t("mea.bilans.intro")}</p>
      <ul className={styles.bilansListe}>
        {bilans.map((b) => (
          <li key={b.id} className={styles.bilan} data-bilan={b.id}>
            <div className={styles.bilanTete}>
              <strong>{b.titre || t("mea.bilans.annonceSupprimee")}</strong>
              <span className={styles.bilanPalier}>
                {b.niveau === "accueil" ? <Home size={13} aria-hidden="true" /> : <Star size={13} aria-hidden="true" />} {libelle(b)}
              </span>
              <span className={styles.bilanDates}>
                {dateLangue(b.debut, lang)} → {dateLangue(b.fin, lang)}
                {b.enCours && <em className={styles.bilanEnCours}> · {t("mea.bilans.enCours")}</em>}
              </span>
            </div>
            {b.chiffres ? (
              <dl className={styles.bilanChiffres}>
                <div><dt>{t("mea.bilans.vues")}</dt><dd data-vues>{b.chiffres.vues}</dd></div>
                <div><dt>{t("mea.bilans.affichages")}</dt><dd data-affichages>{b.chiffres.affichages}</dd></div>
                <div>
                  <dt>{t("mea.bilans.demandes")}</dt>
                  <dd data-demandes>{b.chiffres.demandes}</dd>
                  <small>{t("mea.bilans.avant", { n: b.chiffres.demandesAvant })}</small>
                </div>
              </dl>
            ) : (
              <p className={styles.note} data-non-mesure>{t("mea.bilans.nonMesure")}</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
