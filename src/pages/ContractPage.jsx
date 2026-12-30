import Ico from "../components/Icone/Ico";
import { useEffect, useRef, useState, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useI18n } from "../context/I18nContext";
import styles from "./ContractPage.module.css";
import { COMPANY, COMPANY_ADDRESS } from "../constants/company";

// Montants dans la devise DU CONTRAT : « MAD » depuis le 2026-12-02 (montants
// figés dans la devise du pays de l'annonce à la création, voir
// server/utils/contratEnDeviseLocale.js),
// « USD » pour les contrats antérieurs — jamais une étiquette écrite en dur.
const SYMBOLES = { MAD: "DH", XOF: "FCFA", XAF: "FCFA", EUR: "€", USD: "$" };
const symbole = (devise) => SYMBOLES[devise] || devise || "USD";
// Dates et nombres au format de la langue de la page (30/12/2026) ; libellés
// dans src/i18n/recuReservation.js. Le texte des conditions reste en français.
const LOCALES = { fr: "fr-FR", en: "en-GB", ar: "ar-MA", es: "es-ES", zh: "zh-CN" };

// Restructuration réservation (2026-09) : ce document n'est plus présenté
// comme un contrat de location définitif entre client et partenaire — c'est
// un REÇU DE RÉSERVATION établi par VIT AUTO entre les trois parties, à
// présenter au partenaire lors de la récupération du véhicule. Le partenaire
// reste libre de délivrer ensuite son propre contrat définitif (optionnel).
const TYPES = ["location", "essai", "chauffeur", "leasing"];

export default function ContractPage() {
  const { bookingId } = useParams();
  const { token, user } = useAuth();
  const navigate = useNavigate();
  const { t: tr, lang } = useI18n();
  const locale = LOCALES[lang] || "fr-FR";
  const fmtDate = (d) => d ? new Date(d).toLocaleDateString(locale, { day: "2-digit", month: "long", year: "numeric" }) : "—";
  const fmtMontant = (n, devise) => n != null && n !== 0
    ? `${Number(n).toLocaleString(locale, { maximumFractionDigits: 2 })} ${symbole(devise || "USD")}`
    : null;

  const [contract, setContract] = useState(null);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState(null);
  const [signing, setSigning]   = useState(false);
  const [signed, setSigned]     = useState(false);
  const [hasDrawn, setHasDrawn] = useState(false);

  const canvasRef   = useRef(null);
  const isDrawing   = useRef(false);
  const lastPos     = useRef({ x: 0, y: 0 });

  // ── Chargement du contrat (authentification requise) ───────────────────
  useEffect(() => {
    if (!bookingId) return;
    if (!token) {
      navigate("/login", { state: { from: { pathname: `/contract/${bookingId}` }, reason: "auth" }, replace: true });
      return;
    }
    fetch(`/api/contracts/${bookingId}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (r) => {
        if (r.status === 401 || r.status === 403) {
          return { deniedMessage: tr("rcu.refuse") };
        }
        return r.json();
      })
      .then((d) => {
        if (d.contract) { setContract(d.contract); if (d.contract.isSigned) setSigned(true); }
        else setError(d.deniedMessage || tr("rcu.introuvable"));
      })
      .catch(() => setError(tr("rcu.echecChargement")))
      .finally(() => setLoading(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- tr change avec la langue, qui ne change pas sans recharger
  }, [bookingId, token, navigate]);

  // ── Canvas signature ───────────────────────────────────────────────────
  const getPos = (e, canvas) => {
    const rect = canvas.getBoundingClientRect();
    const src  = e.touches ? e.touches[0] : e;
    return { x: src.clientX - rect.left, y: src.clientY - rect.top };
  };

  const startDraw = useCallback((e) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    isDrawing.current = true;
    lastPos.current = getPos(e, canvas);
  }, []);

  const draw = useCallback((e) => {
    e.preventDefault();
    if (!isDrawing.current || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const pos = getPos(e, canvas);
    ctx.beginPath();
    ctx.moveTo(lastPos.current.x, lastPos.current.y);
    ctx.lineTo(pos.x, pos.y);
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke();
    lastPos.current = pos;
    setHasDrawn(true);
  }, []);

  const stopDraw = useCallback(() => { isDrawing.current = false; }, []);

  const clearSignature = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
  };

  // ── Soumettre la signature ─────────────────────────────────────────────
  const handleSign = async () => {
    if (!hasDrawn) return;
    const canvas = canvasRef.current;
    const signature = canvas.toDataURL("image/png");
    setSigning(true);
    try {
      const headers = { "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(`/api/contracts/${contract._id}/sign`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          signature,
          clientEmail: user?.email || contract?.client?.email || null,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setContract(data.contract);
        setSigned(true);
      } else {
        alert(data.message || tr("rcu.erreurSignature"));
      }
    } catch {
      alert(tr("rcu.erreurReseau"));
    } finally {
      setSigning(false);
    }
  };

  // ── Impression ─────────────────────────────────────────────────────────
  const handlePrint = () => window.print();

  if (loading) return (
    <div className={styles.page}>
      <div className={styles.loadingBox}>
        <div className={styles.spinner} />
        <p>{tr("rcu.chargement")}</p>
      </div>
    </div>
  );

  if (error) return (
    <div className={styles.page}>
      <div className={styles.errorBox}>
        <span><Ico e="📄" /></span>
        <p>{error}</p>
        <button className={styles.btnBack} onClick={() => navigate("/dashboard")}>
          ← {tr("rcu.tableauBord")}
        </button>
      </div>
    </div>
  );

  const t = contract?.terms || {};
  const isLeasing = contract?.type === "leasing";
  const fmt = (n) => fmtMontant(n, contract?.currency);
  const tc = contract?.tauxChange;

  return (
    <div className={styles.page}>
      <div className={styles.contractWrapper} id="contract-print">

        {/* ── En-tête ── */}
        <div className={styles.contractHeader}>
          <div className={styles.contractLogo}>
            <span className={styles.contractLogoIcon}><Ico e="🚗" /></span>
            <div>
              <h1 className={styles.contractBrand}>VIT AUTO</h1>
              <p className={styles.contractSubBrand}>{tr("rcu.sousMarque")}</p>
            </div>
          </div>
          <div className={styles.contractMeta}>
            <div className={styles.contractNumber}>{tr("rcu.numero", { n: contract.contractNumber })}</div>
            <div className={styles.contractType}>{tr("rcu.titre")} — {TYPES.includes(contract.type) ? tr(`rcu.type.${contract.type}`) : contract.type}</div>
            <div className={styles.contractDate}>{tr("rcu.emisLe", { date: fmtDate(contract.createdAt) })}</div>
            {contract.isSigned && (
              <div className={styles.contractSigned}><Ico e="✅" /> {tr("rcu.signeLe", { date: fmtDate(contract.signedAt) })}</div>
            )}
          </div>
        </div>

        {/* ── Avis : reçu tripartite, pas un contrat définitif ── */}
        <div className={styles.section} style={{ background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 10, padding: "12px 16px", marginBottom: 16 }}>
          <p style={{ margin: 0, fontSize: "0.85rem", color: "#1e3a8a" }}>
            <Ico e="📋" /> {tr("rcu.avisAvant")} <strong>{tr("rcu.avisFort")}</strong>{tr("rcu.avisApres")}
          </p>
        </div>

        {/* ── Parties ── */}
        <div className={styles.partiesGrid}>
          <div className={styles.partyBlock}>
            <h3 className={styles.partyTitle}><Ico e="👤" /> {tr("rcu.client")}</h3>
            <div className={styles.partyInfo}>
              <span>{contract.client?.firstName} {contract.client?.lastName}</span>
              {contract.client?.email && <span><Ico e="✉" /> {contract.client.email}</span>}
              {contract.client?.phone && <span><Ico e="📞" /> {contract.client.phone}</span>}
              {contract.client?.idType && (
                <span className={styles.idChip}>
                  {contract.client.idType.toUpperCase()} : {contract.client.idNumber}
                </span>
              )}
            </div>
          </div>
          <div className={styles.partyBlock}>
            <h3 className={styles.partyTitle}><Ico e="🚗" /> {tr("rcu.plateforme")}</h3>
            <div className={styles.partyInfo}>
              <span>VIT AUTO</span>
              <span><Ico e="✉" /> contact@vit-auto.com</span>
              <span>{tr("rcu.plateformeRole")}</span>
            </div>
          </div>
          <div className={styles.partyBlock}>
            <h3 className={styles.partyTitle}><Ico e="🏢" /> {tr("rcu.partenaire")}</h3>
            <div className={styles.partyInfo}>
              <span>{contract.vendor?.name}</span>
              {contract.vendor?.email && <span><Ico e="✉" /> {contract.vendor.email}</span>}
              {contract.vendor?.phone && <span><Ico e="📞" /> {contract.vendor.phone}</span>}
            </div>
          </div>
        </div>

        {/* ── Véhicule ── */}
        <section className={styles.section}>
          <h3 className={styles.sectionTitle}><Ico e="🚗" /> {tr("rcu.vehicule")}</h3>
          <div className={styles.vehicleGrid}>
            {contract.vehicle?.name  && <div className={styles.vehicleField}><span>{tr("rcu.designation")}</span><strong>{contract.vehicle.name}</strong></div>}
            {contract.vehicle?.brand && <div className={styles.vehicleField}><span>{tr("rcu.marque")}</span><strong>{contract.vehicle.brand}</strong></div>}
            {contract.vehicle?.year  && <div className={styles.vehicleField}><span>{tr("rcu.annee")}</span><strong>{contract.vehicle.year}</strong></div>}
            {contract.vehicle?.color && <div className={styles.vehicleField}><span>{tr("rcu.couleur")}</span><strong>{contract.vehicle.color}</strong></div>}
            {contract.vehicle?.mileage && <div className={styles.vehicleField}><span>{tr("rcu.kilometrage")}</span><strong>{Number(contract.vehicle.mileage).toLocaleString(locale)} km</strong></div>}
          </div>
        </section>

        {/* ── Conditions financières ── */}
        <section className={styles.section}>
          <h3 className={styles.sectionTitle}><Ico e="💰" /> {tr("rcu.finances")}</h3>
          {!isLeasing ? (
            <div className={styles.finGrid}>
              {t.startDate && <div className={styles.finRow}><span>{tr("rcu.debut")}</span><strong>{fmtDate(t.startDate)}</strong></div>}
              {t.endDate   && <div className={styles.finRow}><span>{tr("rcu.fin")}</span><strong>{fmtDate(t.endDate)}</strong></div>}
              {t.days      && <div className={styles.finRow}><span>{tr("rcu.duree")}</span><strong>{tr(t.days > 1 ? "rcu.jours" : "rcu.jour", { n: t.days })}</strong></div>}
              {t.pickupLocation  && <div className={styles.finRow}><span>{tr("rcu.retrait")}</span><strong>{t.pickupLocation}</strong></div>}
              {t.returnLocation  && <div className={styles.finRow}><span>{tr("rcu.retour")}</span><strong>{t.returnLocation}</strong></div>}
              {fmt(t.dailyRate) && <div className={styles.finRow}><span>{tr("rcu.tarifJour")}</span><strong>{fmt(t.dailyRate)}</strong></div>}
              {fmt(t.options)   && <div className={styles.finRow}><span>{tr("rcu.options")}</span><strong>{fmt(t.options)}</strong></div>}
              {Number(t.fraisService) > 0 && <div className={styles.finRow}><span>{tr("rcu.frais")}</span><strong>{fmt(t.fraisService)}</strong></div>}
              {fmt(t.total)     && <div className={`${styles.finRow} ${styles.finTotal}`}><span>{tr("rcu.total")}</span><strong>{fmt(t.total)}</strong></div>}
              {/* La caution est APRÈS le total, et le dit : elle n'en fait pas
                  partie (voir bookingController.createBooking — montantTotal =
                  base + options + livraison − fidélité). Placée au-dessus, elle
                  se lisait comme un poste du total : le client additionnait les
                  lignes et ne retombait pas sur le TOTAL, sur un document
                  contractuel. Le PDF du même contrat la range d'ailleurs dans
                  « Conditions de la prestation », hors du récapitulatif. */}
              {fmt(t.caution)   && (
                <div className={styles.finRow} style={{ color: "#b45309", marginTop: 8 }}>
                  <span>{tr("rcu.caution")}</span>
                  <strong>{fmt(t.caution)}</strong>
                </div>
              )}
            </div>
          ) : (
            <div className={styles.finGrid}>
              {fmt(t.apportInitial)  && <div className={styles.finRow}><span>{tr("rcu.apport")}</span><strong>{fmt(t.apportInitial)}</strong></div>}
              {fmt(t.mensualite)     && <div className={styles.finRow}><span>{tr("rcu.mensualite")}</span><strong>{tr("rcu.parMois", { montant: fmt(t.mensualite) })}</strong></div>}
              {t.dureeLeasing        && <div className={styles.finRow}><span>{tr("rcu.duree")}</span><strong>{tr("rcu.mois", { n: t.dureeLeasing })}</strong></div>}
              {t.tauxInteret         && <div className={styles.finRow}><span>{tr("rcu.taux")}</span><strong>{tr("rcu.parAn", { taux: t.tauxInteret })}</strong></div>}
              {Number(t.fraisService) > 0 && <div className={styles.finRow}><span>{tr("rcu.frais")}</span><strong>{fmt(t.fraisService)}</strong></div>}
              {fmt(t.totalLeasing)   && <div className={`${styles.finRow} ${styles.finTotal}`}><span>{tr("rcu.totalLeasing")}</span><strong>{fmt(t.totalLeasing)}</strong></div>}
            </div>
          )}
          {tc?.taux && (
            <p style={{ fontSize: ".78rem", color: "#64748b", margin: "10px 0 0" }}>
              {tr("rcu.tauxNote", {
                devise: SYMBOLES[tc.vers] ? tr(`rcu.devise.${tc.vers}`) : tc.vers,
                date: fmtDate(contract.createdAt),
                taux: Number(tc.taux).toLocaleString(locale, { maximumFractionDigits: 4 }),
                symbole: symbole(tc.vers),
              })}{tc.source ? ` — ${tc.source}` : ""}.
            </p>
          )}
        </section>

        {/* ── Conditions générales ── */}
        <section className={styles.section}>
          <h3 className={styles.sectionTitle}><Ico e="📜" /> {tr("rcu.conditions")}</h3>
          {lang !== "fr" && (
            <p role="note" style={{ fontSize: ".85rem", color: "#1e3a8a", margin: "0 0 10px" }}>{tr("rcu.foi")}</p>
          )}
          <div className={styles.conditionsBox} lang="fr" dir="ltr">
            {(contract.conditions || "").split("\n").filter(Boolean).map((line, i) => (
              <p key={i} className={styles.conditionLine}>{line}</p>
            ))}
          </div>
        </section>

        {/* ── Zone de signature ── */}
        <section className={styles.section}>
          <h3 className={styles.sectionTitle}><Ico e="✍️" /> {tr("rcu.signature")}</h3>

          {signed ? (
            <div className={styles.signedBlock}>
              <div className={styles.signedIcon}><Ico e="✅" /></div>
              <p className={styles.signedText}>{tr("rcu.signeElec", { date: fmtDate(contract.signedAt) })}</p>
              {contract.clientSignature && (
                <img src={contract.clientSignature} alt="Signature" className={styles.signatureImg} />
              )}
              <p className={styles.signatureLegal}>
                {tr("rcu.signatureValidee")}
              </p>
            </div>
          ) : (
            <div className={styles.signatureBlock}>
              <p className={styles.signatureInfo}>
                {tr("rcu.signatureInfo")}
              </p>
              <div className={styles.canvasWrapper}>
                <canvas
                  ref={canvasRef}
                  width={600}
                  height={150}
                  className={styles.signatureCanvas}
                  aria-label={tr("rcu.zoneSignatureNom")}
                  onMouseDown={startDraw}
                  onMouseMove={draw}
                  onMouseUp={stopDraw}
                  onMouseLeave={stopDraw}
                  onTouchStart={startDraw}
                  onTouchMove={draw}
                  onTouchEnd={stopDraw}
                />
                <span className={styles.canvasHint}>{tr("rcu.zoneSignature")}</span>
              </div>
              <div className={styles.signatureActions}>
                <button className={styles.btnClear} onClick={clearSignature} disabled={!hasDrawn}>
                  ↺ {tr("rcu.effacer")}
                </button>
                <button
                  className={styles.btnSign}
                  onClick={handleSign}
                  disabled={!hasDrawn || signing}
                >
                  {signing ? tr("rcu.signatureEnCours") : tr("rcu.signer")}
                </button>
              </div>
            </div>
          )}
        </section>

        {/* ── Pied de page légal ── */}
        <div className={styles.contractFooter}>
          <p>{tr("rcu.piedSociete", { nom: COMPANY.name, societe: `${COMPANY.legalName} ${COMPANY.legalForm}`, capital: COMPANY.capital, rc: COMPANY.rc, ice: COMPANY.ice, adresse: COMPANY_ADDRESS })}</p>
          <p>{tr("rcu.piedRecu", { n: contract.contractNumber, date: fmtDate(contract.createdAt) })}</p>
        </div>
      </div>

      {/* ── Actions hors impression ── */}
      <div className={styles.pageActions}>
        <button className={styles.btnBack} onClick={() => navigate(-1)}>← {tr("rcu.retourBtn")}</button>
        <button className={styles.btnPrint} onClick={handlePrint}><Ico e="🖨️" /> {tr("rcu.imprimer")}</button>
      </div>
    </div>
  );
}
