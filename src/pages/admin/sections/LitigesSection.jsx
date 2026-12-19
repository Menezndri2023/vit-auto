import { useCallback, useEffect, useMemo, useState } from "react";
import { ReclamationsIESection } from "./ReclamationsIESection.jsx";
import { StatCard, BoutonActualiser, Pastilles } from "../shared.jsx";
import styles from "../../AdminPanel.module.css";
import { Banknote, CheckCircle2, Scale } from "lucide-react";
import { useCurrency } from "../../../context/CurrencyContext";

// Onglet « Litiges » — liste UNIQUE (19/12/2026) : tous les litiges ouverts
// (modèle Litige : réservations, logistique, import-export), compteurs et
// tendance calculés sur cette même liste. L'ancien tableau des réservations
// « disputed » faisait doublon et ses compteurs ignoraient l'import-export.

const ETATS_OUVERTS = ["opened", "evidence_requested", "under_review"];
const ceMois = (d) => {
  if (!d) return false;
  const x = new Date(d); const n = new Date();
  return x.getMonth() === n.getMonth() && x.getFullYear() === n.getFullYear();
};

export default function LitigesSection({ bookings = [], headers, loadAll, setDisputeModal, setDisputeNote, setDisputeResol }) {
  const { fmtParDevise } = useCurrency();
  const [tous, setTous] = useState(null);
  const [erreur, setErreur] = useState("");
  const [filtre, setFiltre] = useState("ouverts");

  const charger = useCallback(async () => {
    try {
      const r = await fetch("/api/litiges?ouverts=0", { headers });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || "Chargement impossible.");
      setErreur("");
      setTous(d.litiges || []);
    } catch (e) { setErreur(e.message); }
  }, [headers]);
  useEffect(() => { charger(); }, [charger]);

  const bookingsParId = useMemo(() => new Map(bookings.map((b) => [String(b._id), b])), [bookings]);
  const ouverts = useMemo(() => (tous || []).filter((l) => ETATS_OUVERTS.includes(l.etat)), [tous]);
  const affiches = filtre === "ouverts" ? (tous ? ouverts : null) : tous;
  const resolusCeMois = (tous || []).filter((l) => !ETATS_OUVERTS.includes(l.etat) && ceMois(l.issue?.le || l.clotureLe)).length;
  const reservationsEnJeu = ouverts
    .filter((l) => l.transaction?.type === "reservation")
    .map((l) => bookingsParId.get(String(l.transaction.id)))
    .filter(Boolean);

  const trancher = (booking) => { setDisputeModal({ booking }); setDisputeNote(""); setDisputeResol("completed"); };

  // Tendance : litiges OUVERTS par semaine (date d'ouverture), 8 semaines.
  const semaines = Array.from({ length: 8 }, (_, i) => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - start.getDay() - (7 - i) * 7);
    const end = new Date(start); end.setDate(end.getDate() + 7);
    return { start, end, count: (tous || []).filter((l) => { const d = new Date(l.ouvertLe); return d >= start && d < end; }).length };
  });
  const maxCount = Math.max(...semaines.map((w) => w.count), 1);

  return (
    <div className={styles.tabContent}>
      <div className={styles.uiEnteteSection}>
        <div>
          <h2 className={styles.uiTitreSection}><Scale size={16} aria-hidden="true" /> Gestion des litiges</h2>
          <p className={styles.uiSousTitre}>Réservations, logistique et import-export. Un litige ne change pas le statut de la transaction et ne bloque aucun fonds.</p>
        </div>
        <BoutonActualiser onClick={() => { charger(); loadAll?.(); }} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px,1fr))", gap: 12, marginBottom: "1.5rem" }}>
        {[
          { icon: <Scale size={16} aria-hidden="true" />, label: "Litiges ouverts", value: ouverts.length, color: "#dc2626" },
          { icon: <CheckCircle2 size={16} aria-hidden="true" />, label: "Résolus ce mois", value: resolusCeMois, color: "#10b981" },
          { icon: <Banknote size={16} aria-hidden="true" />, label: "Montant en jeu (réservations)", value: fmtParDevise(reservationsEnJeu, (b) => b.montantTotal || 0), color: "#f59e0b" },
        ].map((k) => <StatCard key={k.label} icon={k.icon} label={k.label} value={k.value} color={k.color} />)}
      </div>

      {semaines.some((w) => w.count > 0) && (
        <div className={styles.chartCard} style={{ marginBottom: "1.5rem" }}>
          <div style={{ fontSize: ".82rem", fontWeight: 700, color: "#64748b", marginBottom: 10 }}>Litiges ouverts par semaine (8 dernières semaines)</div>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 8, height: 80 }}>
            {semaines.map((w, i) => (
              <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
                <span style={{ fontSize: ".68rem", color: "#64748b", fontWeight: 700 }}>{w.count || ""}</span>
                <div style={{ width: "100%", height: Math.max(3, Math.round((w.count / maxCount) * 50)), background: w.count > 0 ? "linear-gradient(180deg,#f87171,#dc2626)" : "#e2e8f0", borderRadius: "4px 4px 0 0" }} />
                <span style={{ fontSize: ".62rem", color: "#94a3b8" }}>{w.start.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" })}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <Pastilles
        valeur={filtre}
        onChange={setFiltre}
        label="Filtrer les litiges"
        options={[
          { valeur: "ouverts", libelle: "En cours", nombre: ouverts.length },
          { valeur: "tous", libelle: "Tous", nombre: (tous || []).length },
        ]}
      />
      <ReclamationsIESection litiges={affiches} erreur={erreur} bookingsParId={bookingsParId} onTrancher={trancher} />
    </div>
  );
}
