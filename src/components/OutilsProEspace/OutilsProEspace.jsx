import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { useI18n } from "../../context/I18nContext";
import { useOutils } from "../../hooks/useOutils";
import { useAppelPro } from "../../hooks/useAppelPro";
import VerrouPanneau from "../VerrouOutil/VerrouPanneau.jsx";
import BilansMisesEnAvant from "../MiseEnAvant/BilansMisesEnAvant.jsx";
import { LeadsSection, QuotesSection, ShowroomSection, PerformanceSection, TendancesProspects } from "../../pages/PartnerPMSDashboard.jsx";
import { Statistiques, Equipe, ClesApi, Assistance } from "../../pages/VendorPro.jsx";
import { outilsProDuPartenaire } from "../../constants/espacePartenaire";
import styles from "./OutilsProEspace.module.css";

// ═══════════════════════════════════════════════════════════════════════════
// GROUPE « OUTILS PRO » DE MON ESPACE (exploitant, 01/01/2027)
// ═══════════════════════════════════════════════════════════════════════════
// Un seul espace partenaire : les rubriques des anciennes pages « Ma flotte »
// (/partner-pms) et « Outils Pro » (/vendor/pro) s'ouvrent ici, comme onglets
// de Mon espace (liste : OUTILS_PRO dans constants/espacePartenaire.js).
// Verrous inchangés : ce qui venait de « Ma flotte » reste au Pro
// (`maFlotte`, VerrouPanneau), chaque outil de l'ancienne page Outils Pro
// garde le refus du serveur, qui nomme la formule qui l'ouvre.

// La tendance des prospects (ex-« Résumé ») est dans l'onglet Statistiques :
// une seule vue des statistiques (01/01/2027).
const VUES_PROSPECTS = ["prospects", "devis"];

// Verrou de l'ancienne page « Ma flotte » : même panneau, même contenu.
// `discret` : rien à la place (un autre verrou de la même formule est déjà
// affiché dans l'onglet ; deux panneaux identiques se répéteraient).
function SousVerrouFlotte({ children, discret = false }) {
  const { t } = useI18n();
  const outils = useOutils();
  if (!outils.ferme("maFlotte")) return children;
  if (discret) return null;
  return (
    <VerrouPanneau planRequis={outils.planRequis("maFlotte")} titre={t("vrp.flotte.titre")} texte={t("vrp.flotte.texte")}
      contenu={[t("vrp.flotte.c1"), t("vrp.flotte.c2"), t("vrp.flotte.c3"), t("vrp.flotte.c4"), t("vrp.flotte.c5")]} />
  );
}

function Prospects({ token, showToast }) {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const vueDemandee = params.get("vue");
  const [vue, setVue] = useState(VUES_PROSPECTS.includes(vueDemandee) ? vueDemandee : "prospects");
  const leadInitial = params.get("lead");

  // Entités (PartnerBusiness) : un partenaire qui exploite plusieurs sociétés
  // cloisonne ses prospects et devis ; le choix n'apparaît qu'à partir de 2.
  const [businesses, setBusinesses] = useState([]);
  const [businessId, setBusinessId] = useState("");
  useEffect(() => {
    if (!token) return;
    fetch("/api/partner/businesses", { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : { businesses: [] }))
      .then((d) => setBusinesses(d.businesses || []))
      .catch(() => {});
  }, [token]);

  const choisir = (v) => {
    setVue(v);
    const p = new URLSearchParams(params);
    p.set("vue", v);
    p.delete("lead");
    setParams(p, { replace: true });
  };

  return (
    <>
      <div className={styles.vues} role="group" aria-label={t("opx.vues")}>
        {VUES_PROSPECTS.map((v) => (
          <button key={v} type="button" className={vue === v ? styles.vueActive : styles.vue}
            aria-pressed={vue === v} onClick={() => choisir(v)}>
            {t(`opx.v.${v}`)}
          </button>
        ))}
        {businesses.length > 1 && (
          <select className={styles.entites} value={businessId} onChange={(e) => setBusinessId(e.target.value)} aria-label={t("pms.m.filtrer")}>
            <option value="">{t("pms.m.toutes")}</option>
            {businesses.map((b) => <option key={b._id} value={b._id}>{b.companyName}</option>)}
          </select>
        )}
      </div>
      {vue === "prospects" && <LeadsSection token={token} showToast={showToast} businessId={businessId} businesses={businesses} leadInitial={leadInitial} />}
      {vue === "devis" && <QuotesSection token={token} showToast={showToast} businessId={businessId} businesses={businesses} />}
    </>
  );
}

export default function OutilsProEspace({ onglet }) {
  const { user, token } = useAuth();
  const { addToast } = useToast();
  const [params] = useSearchParams();
  const appel = useAppelPro();
  const showToast = (msg, type = "info") => addToast?.(msg, type);

  return (
    <div className={styles.outils} data-outil-pro={onglet}>
      {onglet === "prospects" && <SousVerrouFlotte><Prospects token={token} showToast={showToast} /></SousVerrouFlotte>}
      {onglet === "vitrine" && <SousVerrouFlotte><ShowroomSection token={token} showToast={showToast} /></SousVerrouFlotte>}
      {onglet === "statistiques" && (
        <>
          <Statistiques appel={appel} token={token} />
          {/* Bilan des mises en avant (lot F3b) : hors verrou — une mise en
              avant se commande aussi en Gratuit. Rien si aucune n'a été faite. */}
          <BilansMisesEnAvant />
          {/* Une seule vue des statistiques (01/01/2027) : annonces, puis
              prospects (métiers qui en ont), puis score de confiance. */}
          {outilsProDuPartenaire(user).includes("prospects") && <SousVerrouFlotte discret><TendancesProspects token={token} /></SousVerrouFlotte>}
          <SousVerrouFlotte discret><PerformanceSection token={token} user={user} /></SousVerrouFlotte>
        </>
      )}
      {onglet === "equipe" && <Equipe appel={appel} />}
      {onglet === "api" && <ClesApi appel={appel} />}
      {onglet === "assistance" && <Assistance appel={appel} ticketInitial={params.get("ticket")} />}
    </div>
  );
}
