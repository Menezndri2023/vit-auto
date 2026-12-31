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
  const { token, user } = useAuth();
  const outils = useOutils();
  const { t } = useI18n();
  const [donnees, setDonnees] = useState(null);
  const [echec, setEchec] = useState(false);

  useEffect(() => {
    if (!token) return undefined;
    let annule = false;
    fetch("/api/subscriptions/me", { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => { if (!annule) setDonnees(d); })
      .catch(() => { if (!annule) setEchec(true); });
    return () => { annule = true; };
  }, [token]);

  if (echec) return <p role="alert">{t("mfo.echec")}</p>;
  if (!donnees) return <p aria-busy="true">{t("mfo.chargement")}</p>;

  const sub = donnees.subscription;
  const abonne = !!(sub?.plan && sub.plan !== "free" && sub?.planDetails?.isActive);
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
