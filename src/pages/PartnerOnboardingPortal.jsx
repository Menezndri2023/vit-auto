// Offre Partenaire Fondateur — adhésion en ligne en 3 étapes (exploitant, 23/12/2026).
//
// Remplace l'ancien circuit (candidature examinée par l'équipe, lettre
// d'intention puis accord signés par lien) : un partenaire VÉRIFIÉ lit l'offre,
// confirme ses informations, lit l'accord et le signe ; l'offre est active
// aussitôt. L'équipe peut la retirer après coup. La vérification partenaire,
// obligatoire pour tous, reste à part (« Mon dossier ») : l'offre n'en dispense
// jamais.
import { useState, useEffect, useCallback, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Gift, ClipboardList, PenLine, Star, ShieldCheck, Download } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { ACTIVITIES, ACTIVITY_LABELS } from "../constants/partnerTaxonomy";
import { downloadAuthFile } from "../utils/downloadAuthFile";
import { FriseEtapes } from "../components/EtapesPublication/EtapesPublication";
import styles from "./PartnerOnboardingPortal.module.css";
import { useI18n } from "../context/I18nContext";
import { localeDe, libelleOu } from "../utils/localeLangue";
import { libelleMetier } from "../utils/libellesPartenaire";

const API = "/api/partner-onboarding";

const ETAPES = [
  { id: 1, label: "L'offre",          Icone: Gift },
  { id: 2, label: "Vos informations", Icone: ClipboardList },
  { id: 3, label: "Signature",        Icone: PenLine },
];

const STATUTS = [
  { value: "particulier",   label: "Particulier",   desc: "Vous agissez en votre nom" },
  { value: "professionnel", label: "Professionnel", desc: "Activité professionnelle déclarée" },
  { value: "entreprise",    label: "Entreprise",    desc: "Société immatriculée" },
];

const AVANTAGES = [
  "L'Espace Pro offert pendant 12 mois : outils métier, statistiques, mises en avant incluses.",
  "Le badge « Partenaire Fondateur » sur vos annonces et votre page.",
  "La commission réduite de la grille Fondateur, uniquement sur les opérations conclues.",
  "Un classement prioritaire au catalogue et un interlocuteur dédié au lancement.",
];

const dateLongue = (d, loc = "fr-FR") => (d ? new Date(d).toLocaleDateString(loc, { day: "numeric", month: "long", year: "numeric" }) : "");

// Libellés dans la langue de l'interface ; tables françaises en repli.
const etapesLangue = (t) => ETAPES.map((e) => ({ ...e, label: libelleOu(t, `adh.etape.${e.id}`, e.label) }));
const avantagesLangue = (t) => AVANTAGES.map((a, i) => libelleOu(t, `adh.av.${i}`, a));

export default function PartnerOnboardingPortal() {
  const { t, lang } = useI18n();
  const loc = localeDe(lang);
  const date = (d) => dateLongue(d, loc);
  const { token, user } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const [etat, setEtat] = useState(null);     // réponse de GET /adhesion
  const [erreur, setErreur] = useState(null);
  const [etape, setEtape] = useState(1);
  const [choix, setChoix] = useState({ activity: "", legalEntityType: "particulier", raisonSociale: "", fonction: "" });
  const [accord, setAccord] = useState({ texte: "", chargement: false, erreur: null });
  const [signataire, setSignataire] = useState("");
  const [accepte, setAccepte] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  // Verrou immédiat : deux appuis rapprochés passaient tous deux le test sur
  // l'état `envoi`, mis à jour seulement au rendu suivant.
  const envoiEnCours = useRef(false);

  const charger = useCallback(async () => {
    if (!token) return;
    setErreur(null);
    try {
      const r = await fetch(`${API}/adhesion`, { headers: { Authorization: `Bearer ${token}` } });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErreur(d.message || t("adh.e.charger")); return; }
      setEtat(d);
      setChoix((c) => ({
        ...c,
        activity: d.dossier?.activity || c.activity || ACTIVITIES[0],
        legalEntityType: d.dossier?.legalEntityType || c.legalEntityType,
        raisonSociale: d.dossier?.raisonSociale || c.raisonSociale,
      }));
    } catch {
      setErreur(t("adh.e.reseau"));
    }
  }, [token, t]);

  useEffect(() => { charger(); }, [charger]);
  useEffect(() => {
    if (user && !signataire) setSignataire([user.firstName, user.lastName].filter(Boolean).join(" "));
  }, [user, signataire]);

  // Étape 3 : le texte exact de l'accord, calculé sur les choix de l'étape 2.
  const chargerAccord = useCallback(async () => {
    setAccord({ texte: "", chargement: true, erreur: null });
    try {
      const r = await fetch(`${API}/adhesion/apercu`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(choix),
      });
      const d = await r.json().catch(() => ({}));
      setAccord(r.ok ? { texte: d.texte, chargement: false, erreur: null } : { texte: "", chargement: false, erreur: d.message || t("adh.e.accord") });
    } catch {
      setAccord({ texte: "", chargement: false, erreur: t("adh.e.reseauCourt") });
    }
  }, [token, choix, t]);

  const allerA = (n) => {
    if (n === 3) {
      if (choix.legalEntityType !== "particulier" && !choix.raisonSociale.trim()) {
        addToast(t("adh.e.raison"), "error");
        return;
      }
      chargerAccord();
    }
    setEtape(n);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const signer = async () => {
    if (envoiEnCours.current) return;
    envoiEnCours.current = true;
    setEnvoi(true);
    try {
      const r = await fetch(`${API}/adhesion`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ...choix, accepte, signataire }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { addToast(d.message || t("adh.e.signature"), "error"); return; }
      // Pas de toast : la célébration (notification en temps réel) et l'écran
      // « Votre offre est active » disent déjà la réussite — trois messages
      // pour une signature (lot 4, 25/12/2026).
      await charger();
    } catch {
      addToast(t("adh.e.reseauSigne"), "error");
    } finally {
      envoiEnCours.current = false;
      setEnvoi(false);
    }
  };

  const telecharger = async () => {
    const res = await downloadAuthFile(`${API}/my/agreement/pdf`, `Accord-${etat?.dossier?.referenceNumber || "Partenaire-Fondateur"}.pdf`, token);
    if (!res.ok) addToast(res.message, "error");
  };

  // ── Visiteur non connecté ───────────────────────────────────────────────
  if (!token) return <Presentation />;

  if (erreur) {
    return (
      <Cadre titre={t("adh.titre")}>
        <p className={styles.alerte}>{erreur}</p>
        <button type="button" className={styles.btnSecondaire} onClick={charger}>{t("adh.reessayer")}</button>
      </Cadre>
    );
  }
  if (!etat) return <Cadre titre={t("adh.titre")}><p className={styles.discret}>{t("adh.chargement")}</p></Cadre>;

  if (user?.role !== "partenaire") {
    return (
      <Cadre titre={t("adh.reserve.titre")}>
        <p>{t("adh.reserve.texte")}</p>
        <Link className={styles.btnPrincipal} to="/partenaires">{t("adh.devenir")}</Link>
      </Cadre>
    );
  }

  // ── Déjà Partenaire Fondateur ───────────────────────────────────────────
  if (etat.fondateur) {
    return (
      <Cadre titre={t("adh.fond.titre")} icone={<Star size={22} aria-hidden="true" />}>
        <p>
          {etat.finOffre
            ? <>{t("adh.fond.activeJusqua")} <strong>{date(etat.finOffre)}</strong></>
            : t("adh.fond.active")}{" "}:{" "}
          {t("adh.fond.contenu")}
        </p>
        {etat.dossier?.signeLe && (
          <p className={styles.discret}>
            {t("adh.fond.signe", { date: date(etat.dossier.signeLe), nom: etat.dossier.signataire })}
            {etat.dossier.referenceNumber ? ` (${t("adh.fond.ref", { ref: etat.dossier.referenceNumber })})` : ""}.
          </p>
        )}
        <div className={styles.actions}>
          <button type="button" className={styles.btnPrincipal} onClick={() => navigate("/vendor/dashboard")}>{t("adh.monEspace")}</button>
          <button type="button" className={styles.btnSecondaire} onClick={telecharger}>
            <Download size={16} aria-hidden="true" /> {t("adh.fond.telecharger")}
          </button>
        </div>
      </Cadre>
    );
  }

  if (etat.retire) {
    return (
      <Cadre titre={t("adh.retire.titre")}>
        <p>{t("adh.retire.texte")}{etat.dossier?.motifRetrait ? ` : ${etat.dossier.motifRetrait}` : "."}</p>
        <p className={styles.discret}>{t("adh.retire.contact")}</p>
        <Link className={styles.btnSecondaire} to="/vendor/dashboard">{t("adh.monEspace")}</Link>
      </Cadre>
    );
  }

  if (!etat.offreOuverte) {
    return (
      <Cadre titre={t("adh.fin.titre")}>
        <p>{t("adh.fin.texte")}</p>
        <div className={styles.actions}>
          <Link className={styles.btnPrincipal} to="/vendor/dashboard">{t("adh.monEspace")}</Link>
          <Link className={styles.btnSecondaire} to="/plans">{t("adh.fin.pro")}</Link>
        </div>
      </Cadre>
    );
  }

  // ── Prérequis : partenaire vérifié ──────────────────────────────────────
  if (!etat.partenaireVerifie) {
    return (
      <Cadre titre={t("adh.titre")} icone={<ShieldCheck size={22} aria-hidden="true" />}>
        <p>
          {t("adh.verif.texte")}
        </p>
        <Link className={styles.btnPrincipal} to="/vendor/dossier">{t("adh.verif.btn")}</Link>
      </Cadre>
    );
  }

  // ── Adhésion en 3 étapes ────────────────────────────────────────────────
  return (
    <Cadre titre={t("adh.adherer")}>
      <FriseEtapes etapes={etapesLangue(t)} etape={etape} />

      {etape === 1 && (
        <section aria-labelledby="etape-offre">
          <h2 id="etape-offre" className={styles.sousTitre}>{t("adh.e1.titre")}</h2>
          <ul className={styles.avantages}>
            {avantagesLangue(t).map((a) => <li key={a}>{a}</li>)}
          </ul>
          <p className={styles.discret}>
            {t("adh.e1.conditions", { date: date(etat.finInscriptions) })}
          </p>
          <div className={styles.actions}>
            <Link className={styles.btnSecondaire} to="/vendor/dashboard">{t("adh.e1.plusTard")}</Link>
            <button type="button" className={styles.btnPrincipal} onClick={() => allerA(2)}>{t("adh.e1.continuer")}</button>
          </div>
        </section>
      )}

      {etape === 2 && (
        <section aria-labelledby="etape-infos">
          <h2 id="etape-infos" className={styles.sousTitre}>{t("adh.etape.2")}</h2>
          <div className={styles.champ}>
            <label htmlFor="adh-activite">{t("adh.e2.metier")}</label>
            <select id="adh-activite" value={choix.activity} onChange={(e) => setChoix({ ...choix, activity: e.target.value })}>
              {ACTIVITIES.map((a) => <option key={a} value={a}>{libelleMetier(t, a, ACTIVITY_LABELS[a] || a)}</option>)}
            </select>
          </div>
          <fieldset className={styles.statuts}>
            <legend>{t("adh.e2.statut")}</legend>
            {STATUTS.map((s) => (
              <label key={s.value} className={`${styles.statut} ${choix.legalEntityType === s.value ? styles.statutActif : ""}`}>
                <input type="radio" name="adh-statut" value={s.value} checked={choix.legalEntityType === s.value}
                  onChange={() => setChoix({ ...choix, legalEntityType: s.value })} />
                <span><strong>{libelleOu(t, `adh.statut.${s.value}`, s.label)}</strong><small>{libelleOu(t, `adh.statut.${s.value}Desc`, s.desc)}</small></span>
              </label>
            ))}
          </fieldset>
          {choix.legalEntityType !== "particulier" && (
            <div className={styles.champ}>
              <label htmlFor="adh-raison">{t("adh.e2.raison")}</label>
              <input id="adh-raison" value={choix.raisonSociale} maxLength={160} autoComplete="organization"
                onChange={(e) => setChoix({ ...choix, raisonSociale: e.target.value })} />
            </div>
          )}
          <div className={styles.champ}>
            <label htmlFor="adh-fonction">{t("adh.e2.fonction")}</label>
            <input id="adh-fonction" value={choix.fonction} maxLength={120} placeholder={t("adh.e2.fonctionEx")}
              onChange={(e) => setChoix({ ...choix, fonction: e.target.value })} />
          </div>
          <div className={styles.actions}>
            <button type="button" className={styles.btnSecondaire} onClick={() => allerA(1)}>{t("adh.precedent")}</button>
            <button type="button" className={styles.btnPrincipal} onClick={() => allerA(3)}>{t("adh.e2.lire")}</button>
          </div>
        </section>
      )}

      {etape === 3 && (
        <section aria-labelledby="etape-signature">
          <h2 id="etape-signature" className={styles.sousTitre}>{t("adh.e3.titre")}</h2>
          {accord.chargement && <p className={styles.discret}>{t("adh.e3.preparation")}</p>}
          {accord.erreur && (
            <p className={styles.alerte}>
              {accord.erreur}{" "}
              <button type="button" className={styles.lien} onClick={chargerAccord}>{t("adh.reessayer")}</button>
            </p>
          )}
          {accord.texte && lang !== "fr" && <p className={styles.discret}>{t("adh.e3.versionFr")}</p>}
          {accord.texte && <pre className={styles.accord} tabIndex={0} aria-label={t("adh.e3.aria")}>{accord.texte}</pre>}
          <div className={styles.champ}>
            <label htmlFor="adh-signataire">{t("adh.e3.signataire")}</label>
            <input id="adh-signataire" value={signataire} maxLength={120} autoComplete="name"
              onChange={(e) => setSignataire(e.target.value)} />
          </div>
          <label className={styles.caseAccord}>
            <input type="checkbox" checked={accepte} onChange={(e) => setAccepte(e.target.checked)} />
            <span>{t("adh.e3.accepte")}</span>
          </label>
          <div className={styles.actions}>
            <button type="button" className={styles.btnSecondaire} onClick={() => allerA(2)}>{t("adh.precedent")}</button>
            <button type="button" className={styles.btnPrincipal} onClick={signer}
              disabled={envoi || !accepte || signataire.trim().length < 3 || !accord.texte}>
              {envoi ? t("adh.e3.envoi") : t("adh.e3.signer")}
            </button>
          </div>
        </section>
      )}
    </Cadre>
  );
}

function Cadre({ titre, icone = null, children }) {
  const { t } = useI18n();
  return (
    <main className={styles.page}>
      <div className={styles.carte}>
        <p className={styles.surtitre}>{t("adh.surtitre")}</p>
        <h1 className={styles.titre}>{icone}{titre}</h1>
        {children}
      </div>
    </main>
  );
}

// Visiteur : présentation de l'offre et accès à l'inscription.
function Presentation() {
  const { t } = useI18n();
  return (
    <main className={styles.page}>
      <div className={styles.carte}>
        <p className={styles.surtitre}>{t("adh.surtitre")}</p>
        <h1 className={styles.titre}>{t("adh.pres.titre")}</h1>
        <p>{t("adh.pres.intro")}</p>
        <ul className={styles.avantages}>
          {avantagesLangue(t).map((a) => <li key={a}>{a}</li>)}
        </ul>
        <ol className={styles.parcours}>
          <li><strong>{t("adh.pres.p1a")}</strong> {t("adh.pres.p1b")}</li>
          <li><strong>{t("adh.pres.p2a")}</strong> : {t("adh.pres.p2b")}</li>
          <li><strong>{t("adh.pres.p3a")}</strong> : {t("adh.pres.p3b")}</li>
        </ol>
        <div className={styles.actions}>
          <Link className={styles.btnPrincipal} to="/register?role=partenaire&redirect=/partner-onboarding">{t("adh.devenir")}</Link>
          <Link className={styles.btnSecondaire} to="/login?redirect=/partner-onboarding">{t("adh.pres.connexion")}</Link>
        </div>
        <p className={styles.discret}>
          {t("adh.pres.conditions")}<Link to="/founding-partner-legal?tab=agreement">{t("adh.pres.accord")}</Link>.
        </p>
      </div>
    </main>
  );
}
