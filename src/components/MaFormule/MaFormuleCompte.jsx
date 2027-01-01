import { useEffect, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { useOutils } from "../../hooks/useOutils";
import { useI18n } from "../../context/I18nContext";
import MaFormule from "./MaFormule.jsx";

// « Ma formule » dans Mon compte (lot 3, exploitant 23/12/2026) : la formule
// est une affaire de compte (ce que l'on a, ce que l'on paie), pas un outil
// de travail — elle quitte l'espace partenaire. Mêmes données que l'ancienne
// carte du tableau de bord : abonnement, mises en avant incluses, taux de CE
// partenaire calculés par le serveur (GET /api/subscriptions/me) et statut
// Fondateur (GET /api/subscriptions/outils).
export default function MaFormuleCompte() {
  const { token, user, authFetch } = useAuth();
  const outils = useOutils();
  const { t } = useI18n();
  const [donnees, setDonnees] = useState(null);
  const [echec, setEchec] = useState(false);
  const [essai, setEssai] = useState(0);

  // Dans l'application, la carte restait sur « Chargement… » (signalé le
  // 31/12/2026) : sans réponse du réseau, ni succès ni échec n'arrivait.
  // authFetch renouvelle le jeton d'accès expiré (1 h) au lieu d'échouer, un
  // délai de 15 s transforme l'attente infinie en message, et « Réessayer »
  // relance sans quitter la page.
  useEffect(() => {
    if (!token) return undefined;
    let annule = false;
    const ctrl = new AbortController();
    const delai = setTimeout(() => ctrl.abort(), 15000);
    setEchec(false);
    authFetch("/api/subscriptions/me", { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => { if (!annule) setDonnees(d); })
      .catch(() => { if (!annule) setEchec(true); })
      .finally(() => clearTimeout(delai));
    return () => { annule = true; clearTimeout(delai); ctrl.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- authFetch change à chaque rendu ; le jeton et « Réessayer » suffisent
  }, [token, essai]);

  if (echec) {
    return (
      <div role="alert">
        <p>{t("mfo.echec")}</p>
        <button type="button" onClick={() => setEssai((n) => n + 1)}>{t("mfo.reessayer")}</button>
      </div>
    );
  }
  if (!donnees) return <p aria-busy="true">{t("mfo.chargement")}</p>;

  const sub = donnees.subscription;
  // Une formule arrivée à sa date de fin n'est plus active, même si rien ne
  // l'a désactivée (c'est la date qui compte, comme côté serveur).
  const abonne = !!(sub?.plan && sub.plan !== "free" && sub?.planDetails?.isActive
    && (!sub.planDetails.endDate || new Date(sub.planDetails.endDate) > new Date()));
  const fondateur = outils.statut === "fondateur";
  return (
    <MaFormule
      statut={abonne ? "abonne" : fondateur ? "offre" : "gratuit"}
      plan={sub?.plan}
      finLe={abonne ? sub?.planDetails?.endDate : fondateur ? outils.fondateurJusquau : null}
      miseEnAvant={donnees.includedBoosts || null}
      commissions={donnees.commissions || null}
      prixPro={donnees.pricing?.plans?.business || null}
      activites={[user?.partnerActivity || user?.activity, ...(user?.partnerActivities || [])].filter(Boolean)}
    />
  );
}
