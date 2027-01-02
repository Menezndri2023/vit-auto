import { useEffect, useState } from "react";
import { Star, Home, Package } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useI18n } from "../../context/I18nContext";
import { useCurrency } from "../../context/CurrencyContext";
import { useToast } from "../../context/ToastContext";
import { achatsNumeriquesPermis } from "../../utils/achatsNumeriques";
import { dateLangue } from "../../utils/localeLangue";
import styles from "./MiseEnAvant.module.css";

// Fenêtre « Mettre en avant » commune à tous les métiers (lot F3a, 01/01/2027).
// Deux niveaux : « À la une » (tête de la catégorie du métier) et « Accueil »
// (page d'accueil, véhicules et loisirs seulement) ; 7, 15 ou 30 jours ; pack
// de 5 « À la une » 7 jours. Une « À la une » 7 jours est d'abord prise sur la
// formule, puis sur le pack : elle est alors marquée « Incluse » / « Pack ».
// Prix et quotas : GET /api/subscriptions/me ; commande : POST /api/subscriptions/boost.
// Places limitées (lot F3b) : GET /api/subscriptions/boost/disponibilite — un
// niveau complet est grisé avec la date de la prochaine place libre.
// Application iOS/Android : aucun achat, seulement l'inclus et le pack.
const CIBLES_ACCUEIL = ["vehicule", "activite"];
const DUREES = [7, 15, 30];

export default function MiseEnAvantModal({ cible, annonce, onClose, onDone }) {
  const { authFetch } = useAuth();
  const { t, lang } = useI18n();
  const { formatLiteral } = useCurrency();
  const { success: toastSuccess, error: toastError } = useToast();
  const [infos, setInfos] = useState(null);
  const [echec, setEchec] = useState(false);
  const [tier, setTier] = useState("une_7");
  const [code, setCode] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [dispo, setDispo] = useState(null);
  const achats = achatsNumeriquesPermis();
  const accueilPossible = CIBLES_ACCUEIL.includes(cible);

  useEffect(() => {
    let annule = false;
    authFetch("/api/subscriptions/me")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => { if (!annule) setInfos(d); })
      .catch(() => { if (!annule) setEchec(true); });
    // Places restantes : indicatif — en cas d'échec, le serveur tranche à la commande.
    if (annonce?.id) {
      authFetch(`/api/subscriptions/boost/disponibilite?cible=${encodeURIComponent(cible)}&annonceId=${encodeURIComponent(annonce.id)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => { if (!annule && d) setDispo(d); })
        .catch(() => {});
    }
    return () => { annule = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- lu une fois à l'ouverture
  }, []);

  const prix = infos?.pricing?.boosts || {};
  const resteUne = infos?.includedBoosts?.restants || 0;
  const resteAccueil = infos?.includedAccueil?.restants || 0;
  const credits = infos?.creditsUne || 0;
  // Ce que coûtera chaque palier pour CE partenaire : inclus, pack, ou prix.
  const gratuitPar = (k) => {
    if (k === "une_7" && resteUne > 0) return "inclus";
    if (k === "accueil_7" && resteAccueil > 0) return "inclus";
    if (k === "une_7" && credits > 0) return "pack";
    return null;
  };
  const complet = (niveau) => dispo?.[niveau] && dispo[niveau].libre === false;
  const disponible = (k) => (achats || !!gratuitPar(k)) && !complet(k.split("_")[0]);
  const texteComplet = (date) => (date ? t("mea.completJusqua", { date: dateLangue(date, lang) }) : t("mea.complet"));

  const commander = async (palier) => {
    setEnvoi(true);
    try {
      const corps = palier === "pack_une_5"
        ? { tier: palier, promoCode: code.trim() || undefined }
        : { cible, annonceId: annonce.id, tier: palier, promoCode: code.trim() || undefined };
      const r = await authFetch("/api/subscriptions/boost", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        toastError(d.code === "EMPLACEMENT_COMPLET" ? texteComplet(d.prochaineDateLibre) : (d.message || "Erreur."));
        return;
      }
      toastSuccess(d.message);
      if (palier === "pack_une_5") {
        setInfos((x) => ({ ...x, creditsUne: d.creditsUne ?? x?.creditsUne }));
        return;
      }
      onDone?.(d);
      onClose();
    } catch {
      toastError("Erreur réseau.");
    } finally {
      setEnvoi(false);
    }
  };

  const montant = (k) => {
    const g = gratuitPar(k);
    if (g === "inclus") return t("mea.incluse");
    if (g === "pack") return t("mea.credit");
    return prix[k]?.montant != null ? formatLiteral(prix[k].montant, prix[k].devise) : "—";
  };

  const ligne = (niveau, Icone, titreCle, descCle) => (
    <fieldset className={styles.niveau} key={niveau}>
      <legend><Icone size={15} aria-hidden="true" /> {t(titreCle)}</legend>
      <p className={styles.desc}>{t(descCle)}</p>
      {complet(niveau)
        ? <p className={styles.complet} data-complet={niveau}>{texteComplet(dispo[niveau].prochaineDateLibre)}</p>
        : dispo?.[niveau]?.places > 0 && (
          <p className={styles.note} data-places={niveau}>{t("mea.placesLibres", { n: dispo[niveau].places - dispo[niveau].occupees, total: dispo[niveau].places })}</p>
        )}
      <div className={styles.durees}>
        {DUREES.map((n) => {
          const k = `${niveau}_${n}`;
          if (!disponible(k)) return null;
          return (
            <label key={k} className={`${styles.duree} ${tier === k ? styles.choisie : ""}`} data-palier={k}>
              <input type="radio" name="palier" checked={tier === k} onChange={() => setTier(k)} />
              <span>{t("mea.jours", { n })}</span>
              <strong>{montant(k)}</strong>
            </label>
          );
        })}
      </div>
    </fieldset>
  );

  return (
    <div className={styles.fond} onClick={onClose}>
      <div className={styles.fenetre} role="dialog" aria-modal="true" aria-label={t("mea.titre")} onClick={(e) => e.stopPropagation()}>
        <h3><Star size={16} aria-hidden="true" /> {t("mea.titre")}{annonce?.titre ? ` — ${annonce.titre}` : ""}</h3>
        {echec ? <p className={styles.desc}>{t("mea.indisponible")}</p> : !infos ? <p className={styles.desc}>{t("mea.chargement")}</p> : (
          <>
            {dispo?.dejaJusquAu && <p className={styles.complet} data-deja>{t("mea.enCours", { date: dateLangue(dispo.dejaJusquAu, lang) })}</p>}
            <ul className={styles.quotas}>
              {resteUne > 0 && <li>{t("mea.resteInclus", { n: resteUne })}</li>}
              {resteAccueil > 0 && accueilPossible && <li>{t("mea.resteAccueil", { n: resteAccueil })}</li>}
              {credits > 0 && <li data-credits>{t("mea.resteCredits", { n: credits })}</li>}
              {!achats && <li>{t("mea.horsApp")}</li>}
            </ul>
            {ligne("une", Star, "mea.une", "mea.uneDesc")}
            {accueilPossible
              ? ligne("accueil", Home, "mea.accueil", "mea.accueilDesc")
              : <p className={styles.note} data-accueil-indispo>{t("mea.accueilIndispo")}</p>}
            {achats && (
              <div className={styles.pack} data-pack>
                <div>
                  <strong><Package size={15} aria-hidden="true" /> {t("mea.pack")}</strong>
                  <p className={styles.desc}>{t("mea.packDesc")}</p>
                </div>
                <button type="button" className={styles.secondaire} disabled={envoi || prix.pack_une_5?.montant == null}
                  onClick={() => commander("pack_une_5")}>
                  {t("mea.acheterPack")}{prix.pack_une_5?.montant != null ? ` · ${formatLiteral(prix.pack_une_5.montant, prix.pack_une_5.devise)}` : ""}
                </button>
              </div>
            )}
            {achats && (
              <>
                <label className={styles.codeLabel} htmlFor="mea-code">{t("mea.codePromo")}</label>
                <input id="mea-code" className={styles.code} value={code} onChange={(e) => setCode(e.target.value)} />
                <p className={styles.note}>{t("mea.facture")}</p>
              </>
            )}
          </>
        )}
        <div className={styles.actions}>
          <button type="button" className={styles.principal} disabled={envoi || !infos || !disponible(tier) || !!dispo?.dejaJusquAu} onClick={() => commander(tier)}>
            {envoi ? "…" : t("mea.confirmer")}
          </button>
          <button type="button" className={styles.secondaire} onClick={onClose}>{t("mea.annuler")}</button>
        </div>
      </div>
    </div>
  );
}

/** Badge « Sponsorisé » des catalogues : la publicité est signalée au client. */
export function BadgeSponsorise({ className = "" }) {
  const { t } = useI18n();
  return <span className={`${styles.badge} ${className}`} data-sponsorise>{t("mea.sponsorise")}</span>;
}
