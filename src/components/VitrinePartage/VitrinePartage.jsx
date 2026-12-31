import { useEffect, useState } from "react";
import { useAuth } from "../../context/AuthContext.jsx";
import { useI18n } from "../../context/I18nContext";
import styles from "./VitrinePartage.module.css";
import { CANAUX_VITRINE, lienAvecCanal } from "../../utils/lienCanal";
import { Link } from "react-router-dom";
import Ico from "../Icone/Ico";

// ── Le lien que le partenaire donne à ses clients ──────────────────────────
//
// Demande de l'exploitant (2026-09-25) : chaque partenaire dispose d'un lien
// de vitrine qu'il peut partager, ne contenant QUE ses annonces ;
// l'administrateur peut partager ces liens ; ils sont octroyés selon le plan.
//
// La page /partner/<id> existait depuis longtemps — ce qui manquait, c'est
// qu'aucun écran, nulle part, ne DONNAIT le lien. Un partenaire ne pouvait
// l'obtenir qu'en le fabriquant à la main depuis la barre d'adresse.
//
// Ce composant sert les deux cas : le partenaire pour lui-même (sans
// `partenaireId`), l'administrateur pour un partenaire donné.
export default function VitrinePartage({ partenaireId = null, compact = false }) {
  // Le site s'authentifie par JETON, pas par cookie de session. Écrit d'abord
  // avec `credentials: "include"`, ce composant recevait un 401 sur le tableau
  // de bord partenaire — attrapé par le balayage navigateur du hook, qui
  // surveille les requêtes en échec, et par rien d'autre : l'écran se
  // contentait de ne rien afficher.
  const { token } = useAuth();
  const { t } = useI18n();
  const [vitrine, setVitrine] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [copie, setCopie] = useState(null);
  const [canal, setCanal] = useState("");
  // Partage de la vitrine au Pro (découpage des formules, 31/12/2026) : le
  // serveur répond 403 PLAN_REQUIS ; on dit ce que l'outil contient.
  const [verrou, setVerrou] = useState(null);

  useEffect(() => {
    if (!token) return undefined;
    let annule = false;
    const url = partenaireId ? `/api/partenaires/${partenaireId}/vitrine` : "/api/partenaires/ma-vitrine";
    fetch(url, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (r) => {
        if (r.ok) return r.json();
        const corps = await r.json().catch(() => ({}));
        if (corps?.code === "PLAN_REQUIS") return { verrou: corps };
        throw new Error(String(r.status));
      })
      .then((d) => { if (annule) return; if (d?.verrou) setVerrou(d.verrou); else setVitrine(d); })
      .catch(() => { if (!annule) setErreur(t("vtr.indispo")); });
    return () => { annule = true; };
  }, [partenaireId, token, t]);

  // Retour visible et bref. Sans lui, le partenaire appuie deux fois faute de
  // savoir si le premier appui a compté — c'est exactement la plainte remontée
  // sur les autres boutons de l'application.
  const copier = async (valeur, cle) => {
    try {
      await navigator.clipboard.writeText(valeur);
      setCopie(cle);
      setTimeout(() => setCopie((c) => (c === cle ? null : c)), 1800);
    } catch {
      setErreur(t("vtr.copieKo"));
    }
  };

  const partager = async (url, titre) => {
    // Sur mobile, le partage natif ouvre WhatsApp, Messages et le reste : c'est
    // là que ces liens circulent réellement. Le presse-papier reste le repli.
    if (navigator.share) {
      try { await navigator.share({ title: titre, url }); return; } catch { /* annulé par l'utilisateur */ }
    }
    copier(url, "partage");
  };

  if (verrou) {
    return (
      <section className={styles.carte} aria-labelledby="vitrine-partage-titre" data-vitrine-verrou>
        <div className={styles.entete}>
          <h3 className={styles.titre} id="vitrine-partage-titre"><Ico e="🔒" /> {t("vtr.titre")}</h3>
        </div>
        <p className={styles.sous}>{t(verrou.planRequis === "exportateur" ? "vtr.verrouPremium" : "vtr.verrouPro")}</p>
        <Link to="/plans" className={styles.bouton}>{t("vtr.voirPlans")}</Link>
      </section>
    );
  }
  if (erreur && !vitrine) return <div className={styles.carte}><p className={styles.alerte}>{erreur}</p></div>;
  if (!vitrine) return null;

  const { lien, lienCourt, qr, annonces, partenaire, lienCourtOuvert, planRequis, message } = vitrine;
  const aPartager = lienCourt || lien;

  return (
    <section className={styles.carte} aria-labelledby="vitrine-partage-titre">
      <div className={styles.entete}>
        <h3 className={styles.titre} id="vitrine-partage-titre">
          {partenaireId ? t("vtr.titreDe", { nom: partenaire?.nom || t("vtr.cePart") }) : t("vtr.titre")}
        </h3>
      </div>
      {!compact && (
        <p className={styles.sous}>
          {partenaireId ? t("vtr.sousPart") : t("vtr.sous")}
        </p>
      )}

      <p className={styles.compte}>
        {annonces === 0
          ? t("vtr.vide")
          : annonces > 1 ? t("vtr.nb", { n: annonces }) : t("vtr.nb1")}
      </p>

      {/* UN SEUL lien. Cet écran en affichait deux — l'adresse courte ET
          l'adresse longue, chacune avec son bouton « Copier » — au motif que
          la longue fonctionne quel que soit le palier. À l'usage, le partenaire
          ne sait plus lequel donner : deux adresses pour une même page, c'est
          une hésitation à chaque partage, et deux liens qui circulent pour la
          même vitrine. On donne la meilleure disponible : l'adresse courte
          quand le palier l'ouvre, la longue sinon. (Constat de l'exploitant,
          2026-09-25.) */}
      <div className={styles.ligne}>
        <input
          className={styles.champ}
          value={aPartager}
          readOnly
          aria-label={t("vtr.adresse")}
          onFocus={(e) => e.target.select()}
        />
        <button type="button" className={styles.bouton} onClick={() => copier(aPartager, "lien")}>
          {copie === "lien" ? t("vtr.copie") : t("vtr.copier")}
        </button>
        <button type="button" className={`${styles.bouton} ${styles.secondaire}`} onClick={() => partager(aPartager, partenaire?.nom)}>
          {t("vtr.partager")}
        </button>
      </div>

      {/* Un lien par canal (audit commercial 1.3) : même vitrine, mais la
          mesure d'audience sait d'où vient chaque visiteur. */}
      {!compact && (
        <div className={styles.canal}>
          <label className={styles.canalLibelle} htmlFor="vitrine-canal">{t("vtr.canal")}</label>
          <select id="vitrine-canal" className={styles.canalChoix} value={canal} onChange={(e) => setCanal(e.target.value)}>
            <option value="">{t("vtr.canalChoix")}</option>
            {CANAUX_VITRINE.map((c) => <option key={c.id} value={c.id}>{c.libelle}</option>)}
          </select>
          {canal && (
            <div className={styles.ligne}>
              <input
                className={styles.champ}
                value={lienAvecCanal(aPartager, canal, vitrine.slug || partenaire?.id)}
                readOnly
                aria-label={t("vtr.adresseCanal")}
                onFocus={(e) => e.target.select()}
              />
              <button type="button" className={styles.bouton} onClick={() => copier(lienAvecCanal(aPartager, canal, vitrine.slug || partenaire?.id), "canal")}>
                {copie === "canal" ? t("vtr.copie") : t("vtr.copier")}
              </button>
            </div>
          )}
          <p className={styles.canalAide}>{t("vtr.canalAide")}</p>
        </div>
      )}

      {qr && (
        <div className={styles.qrBloc}>
          <img className={styles.qr} src={qr} alt={t("vtr.qrAlt", { nom: partenaire?.nom || "" }).replace(/\s+/g, " ").trim()} width="132" height="132" />
          <p className={styles.qrTexte}>
            {t("vtr.qrTexte")}{" "}
            <a href={qr} download={`vitrine-${partenaire?.nom || "vit-auto"}.png`}>{t("vtr.telecharger")}</a>
          </p>
        </div>
      )}

      {!lienCourtOuvert && (
        <p className={styles.verrou}>
          <strong>{t("vtr.verrouTitre")}</strong> — {message
            || t("vtr.inclus", { plan: planRequis === "exportateur" ? "Premium" : "Pro" })}
          {" "}{t("vtr.public")}
        </p>
      )}

      {erreur && <p className={styles.alerte}>{erreur}</p>}
      {aPartager && <span hidden data-lien-vitrine={aPartager} />}
    </section>
  );
}
