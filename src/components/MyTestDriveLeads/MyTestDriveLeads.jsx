import Ico from "../Icone/Ico";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { SALE_LEAD_COLORS, fmtLeadDate } from "../../constants/salesLeads";
import { useI18n } from "../../context/I18nContext";
import { localeDe } from "../../utils/localeLangue";
import { statutLead } from "../../utils/salesLeadsLangue";
import styles from "./MyTestDriveLeads.module.css";

// Bloc « Mes demandes d'essai » de l'espace client (docs/vente-demande-essai.md
// §5) — liste courte, chaque ligne mène à la page de suivi /essai/:reference.
const NEEDS_ACTION = ["ALTERNATIVE_PROPOSED"];

export default function MyTestDriveLeads() {
  const { t, lang } = useI18n();
  const loc = localeDe(lang);
  const { isAuthenticated, authFetch, authReady } = useAuth();
  const [leads, setLeads] = useState(null);

  useEffect(() => {
    if (!authReady || !isAuthenticated) return;
    let cancelled = false;
    authFetch("/api/sales-leads/mine")
      .then((r) => (r.ok ? r.json() : { leads: [] }))
      .then((d) => { if (!cancelled) setLeads(d.leads || []); })
      .catch(() => { if (!cancelled) setLeads([]); });
    return () => { cancelled = true; };
  }, [authReady, isAuthenticated, authFetch]);

  if (!leads || leads.length === 0) return null;

  return (
    <section className={styles.block}>
      <h2 className={styles.title}><Ico e="🔑" /> {t("ve.cl.mesDemandes")}</h2>
      <ul className={styles.list}>
        {leads.map((l) => {
          const [bg, fg] = SALE_LEAD_COLORS[l.status] || ["#e5e7eb", "#374151"];
          const when = l.appointment?.date ? `${fmtLeadDate(l.appointment.date, false, loc)}${l.appointment.time ? t("ve.op.aHeure", { h: l.appointment.time }) : ""}` : l.requested?.date ? t("ve.cl.souhaiteLe", { d: fmtLeadDate(l.requested.date, false, loc) }) : "";
          return (
            <li key={l._id}>
              <Link to={`/essai/${l.reference}`} className={styles.row}>
                {l.listingSnapshot?.image && <img src={l.listingSnapshot.image} alt="" className={styles.thumb} />}
                <div className={styles.body}>
                  <strong className={styles.name}>{l.listingSnapshot?.title || t("ve.op.vehicule")}</strong>
                  <span className={styles.meta}>{l.reference}{when ? ` · ${when}` : ""}</span>
                </div>
                <span className={styles.badge} style={{ background: bg, color: fg }}>
                  {NEEDS_ACTION.includes(l.status) ? t("ve.cl.aRepondre") : statutLead(t, l.status)}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
