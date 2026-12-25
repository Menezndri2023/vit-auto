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

const dateLongue = (d) => (d ? new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : "");

export default function PartnerOnboardingPortal() {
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
      if (!r.ok) { setErreur(d.message || "Impossible de charger l'offre."); return; }
      setEtat(d);
      setChoix((c) => ({
        ...c,
        activity: d.dossier?.activity || c.activity || ACTIVITIES[0],
        legalEntityType: d.dossier?.legalEntityType || c.legalEntityType,
        raisonSociale: d.dossier?.raisonSociale || c.raisonSociale,
      }));
    } catch {
      setErreur("Erreur réseau. Réessayez dans un instant.");
    }
  }, [token]);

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
      setAccord(r.ok ? { texte: d.texte, chargement: false, erreur: null } : { texte: "", chargement: false, erreur: d.message || "Accord indisponible." });
    } catch {
      setAccord({ texte: "", chargement: false, erreur: "Erreur réseau. Réessayez." });
    }
  }, [token, choix]);

  const allerA = (n) => {
    if (n === 3) {
      if (choix.legalEntityType !== "particulier" && !choix.raisonSociale.trim()) {
        addToast("Indiquez le nom de votre entreprise.", "error");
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
      if (!r.ok) { addToast(d.message || "La signature n'a pas abouti.", "error"); return; }
      // Pas de toast : la célébration (notification en temps réel) et l'écran
      // « Votre offre est active » disent déjà la réussite — trois messages
      // pour une signature (lot 4, 25/12/2026).
      await charger();
    } catch {
      addToast("Erreur réseau : rien n'a été signé, réessayez.", "error");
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
      <Cadre titre="Offre Partenaire Fondateur">
        <p className={styles.alerte}>{erreur}</p>
        <button type="button" className={styles.btnSecondaire} onClick={charger}>Réessayer</button>
      </Cadre>
    );
  }
  if (!etat) return <Cadre titre="Offre Partenaire Fondateur"><p className={styles.discret}>Chargement…</p></Cadre>;

  if (user?.role !== "partenaire") {
    return (
      <Cadre titre="Une offre réservée aux partenaires">
        <p>L'Offre Partenaire Fondateur s'adresse aux loueurs, vendeurs, chauffeurs, exportateurs et autres professionnels qui publient sur VIT AUTO.</p>
        <Link className={styles.btnPrincipal} to="/partenaires">Devenir partenaire</Link>
      </Cadre>
    );
  }

  // ── Déjà Partenaire Fondateur ───────────────────────────────────────────
  if (etat.fondateur) {
    return (
      <Cadre titre="Vous êtes Partenaire Fondateur" icone={<Star size={22} aria-hidden="true" />}>
        <p>
          Votre offre est active{etat.finOffre ? <> jusqu'au <strong>{dateLongue(etat.finOffre)}</strong></> : null} :
          badge sur vos annonces, Espace Pro offert et commission de la grille Fondateur.
        </p>
        {etat.dossier?.signeLe && (
          <p className={styles.discret}>
            Accord signé en ligne le {dateLongue(etat.dossier.signeLe)} par {etat.dossier.signataire}
            {etat.dossier.referenceNumber ? ` (réf. ${etat.dossier.referenceNumber})` : ""}.
          </p>
        )}
        <div className={styles.actions}>
          <button type="button" className={styles.btnPrincipal} onClick={() => navigate("/vendor/dashboard")}>Mon espace partenaire</button>
          <button type="button" className={styles.btnSecondaire} onClick={telecharger}>
            <Download size={16} aria-hidden="true" /> Télécharger mon accord signé
          </button>
        </div>
      </Cadre>
    );
  }

  if (etat.retire) {
    return (
      <Cadre titre="Offre Partenaire Fondateur retirée">
        <p>L'équipe VIT AUTO a retiré votre offre{etat.dossier?.motifRetrait ? ` : ${etat.dossier.motifRetrait}` : "."}</p>
        <p className={styles.discret}>Vos annonces restent en ligne. Pour en parler : contact@vit-auto.com.</p>
        <Link className={styles.btnSecondaire} to="/vendor/dashboard">Mon espace partenaire</Link>
      </Cadre>
    );
  }

  if (!etat.offreOuverte) {
    return (
      <Cadre titre="L'Offre Partenaire Fondateur est terminée">
        <p>Vous pouvez continuer gratuitement ou vous abonner à l'Espace Pro.</p>
        <div className={styles.actions}>
          <Link className={styles.btnPrincipal} to="/vendor/dashboard">Mon espace partenaire</Link>
          <Link className={styles.btnSecondaire} to="/plans">Voir l'Espace Pro</Link>
        </div>
      </Cadre>
    );
  }

  // ── Prérequis : partenaire vérifié ──────────────────────────────────────
  if (!etat.partenaireVerifie) {
    return (
      <Cadre titre="Offre Partenaire Fondateur" icone={<ShieldCheck size={22} aria-hidden="true" />}>
        <p>
          L'offre est réservée aux partenaires vérifiés. Terminez d'abord votre vérification
          (pièce d'identité et selfie, plus les pièces propres à votre métier) : l'adhésion se fait
          ensuite en ligne, en 3 étapes, et l'offre est active dès votre signature.
        </p>
        <Link className={styles.btnPrincipal} to="/vendor/dossier">Terminer ma vérification</Link>
      </Cadre>
    );
  }

  // ── Adhésion en 3 étapes ────────────────────────────────────────────────
  return (
    <Cadre titre="Adhérer à l'Offre Partenaire Fondateur">
      <FriseEtapes etapes={ETAPES} etape={etape} />

      {etape === 1 && (
        <section aria-labelledby="etape-offre">
          <h2 id="etape-offre" className={styles.sousTitre}>Ce que comprend l'offre</h2>
          <ul className={styles.avantages}>
            {AVANTAGES.map((a) => <li key={a}>{a}</li>)}
          </ul>
          <p className={styles.discret}>
            Facultative et sans frais. Adhésion ouverte jusqu'au {dateLongue(etat.finInscriptions)} ;
            les 12 mois courent à partir de votre signature. L'équipe VIT AUTO peut retirer l'offre
            en cas de manquement aux conditions.
          </p>
          <div className={styles.actions}>
            <Link className={styles.btnSecondaire} to="/vendor/dashboard">Plus tard</Link>
            <button type="button" className={styles.btnPrincipal} onClick={() => allerA(2)}>Continuer</button>
          </div>
        </section>
      )}

      {etape === 2 && (
        <section aria-labelledby="etape-infos">
          <h2 id="etape-infos" className={styles.sousTitre}>Vos informations</h2>
          <div className={styles.champ}>
            <label htmlFor="adh-activite">Votre métier principal</label>
            <select id="adh-activite" value={choix.activity} onChange={(e) => setChoix({ ...choix, activity: e.target.value })}>
              {ACTIVITIES.map((a) => <option key={a} value={a}>{ACTIVITY_LABELS[a] || a}</option>)}
            </select>
          </div>
          <fieldset className={styles.statuts}>
            <legend>Vous agissez en tant que</legend>
            {STATUTS.map((s) => (
              <label key={s.value} className={`${styles.statut} ${choix.legalEntityType === s.value ? styles.statutActif : ""}`}>
                <input type="radio" name="adh-statut" value={s.value} checked={choix.legalEntityType === s.value}
                  onChange={() => setChoix({ ...choix, legalEntityType: s.value })} />
                <span><strong>{s.label}</strong><small>{s.desc}</small></span>
              </label>
            ))}
          </fieldset>
          {choix.legalEntityType !== "particulier" && (
            <div className={styles.champ}>
              <label htmlFor="adh-raison">Nom de l'entreprise</label>
              <input id="adh-raison" value={choix.raisonSociale} maxLength={160} autoComplete="organization"
                onChange={(e) => setChoix({ ...choix, raisonSociale: e.target.value })} />
            </div>
          )}
          <div className={styles.champ}>
            <label htmlFor="adh-fonction">Votre fonction (facultatif)</label>
            <input id="adh-fonction" value={choix.fonction} maxLength={120} placeholder="Ex. : gérant"
              onChange={(e) => setChoix({ ...choix, fonction: e.target.value })} />
          </div>
          <div className={styles.actions}>
            <button type="button" className={styles.btnSecondaire} onClick={() => allerA(1)}>Précédent</button>
            <button type="button" className={styles.btnPrincipal} onClick={() => allerA(3)}>Lire l'accord</button>
          </div>
        </section>
      )}

      {etape === 3 && (
        <section aria-labelledby="etape-signature">
          <h2 id="etape-signature" className={styles.sousTitre}>Lisez puis signez l'accord</h2>
          {accord.chargement && <p className={styles.discret}>Préparation de l'accord…</p>}
          {accord.erreur && (
            <p className={styles.alerte}>
              {accord.erreur}{" "}
              <button type="button" className={styles.lien} onClick={chargerAccord}>Réessayer</button>
            </p>
          )}
          {accord.texte && <pre className={styles.accord} tabIndex={0} aria-label="Texte de l'accord Partenaire Fondateur">{accord.texte}</pre>}
          <div className={styles.champ}>
            <label htmlFor="adh-signataire">Signature : votre nom complet</label>
            <input id="adh-signataire" value={signataire} maxLength={120} autoComplete="name"
              onChange={(e) => setSignataire(e.target.value)} />
          </div>
          <label className={styles.caseAccord}>
            <input type="checkbox" checked={accepte} onChange={(e) => setAccepte(e.target.checked)} />
            <span>J'ai lu l'accord Partenaire Fondateur et je l'accepte. Ma signature électronique est horodatée et associée à ce texte.</span>
          </label>
          <div className={styles.actions}>
            <button type="button" className={styles.btnSecondaire} onClick={() => allerA(2)}>Précédent</button>
            <button type="button" className={styles.btnPrincipal} onClick={signer}
              disabled={envoi || !accepte || signataire.trim().length < 3 || !accord.texte}>
              {envoi ? "Signature…" : "Signer et activer l'offre"}
            </button>
          </div>
        </section>
      )}
    </Cadre>
  );
}

function Cadre({ titre, icone = null, children }) {
  return (
    <main className={styles.page}>
      <div className={styles.carte}>
        <p className={styles.surtitre}>VIT AUTO · Offre Partenaire Fondateur</p>
        <h1 className={styles.titre}>{icone}{titre}</h1>
        {children}
      </div>
    </main>
  );
}

// Visiteur : présentation de l'offre et accès à l'inscription.
function Presentation() {
  return (
    <main className={styles.page}>
      <div className={styles.carte}>
        <p className={styles.surtitre}>VIT AUTO · Offre Partenaire Fondateur</p>
        <h1 className={styles.titre}>Devenez Partenaire Fondateur</h1>
        <p>Une offre facultative pour les premiers partenaires de VIT AUTO :</p>
        <ul className={styles.avantages}>
          {AVANTAGES.map((a) => <li key={a}>{a}</li>)}
        </ul>
        <ol className={styles.parcours}>
          <li><strong>Créez votre compte partenaire</strong> et confirmez votre adresse ou votre numéro.</li>
          <li><strong>Faites vérifier votre identité</strong> : obligatoire pour tous les partenaires.</li>
          <li><strong>Adhérez en ligne</strong> : lisez l'accord, signez, l'offre est active aussitôt.</li>
        </ol>
        <div className={styles.actions}>
          <Link className={styles.btnPrincipal} to="/register?role=partenaire&redirect=/partner-onboarding">Devenir partenaire</Link>
          <Link className={styles.btnSecondaire} to="/login?redirect=/partner-onboarding">Se connecter</Link>
        </div>
        <p className={styles.discret}>
          Les conditions complètes figurent dans l'<Link to="/founding-partner-legal?tab=agreement">accord Partenaire Fondateur</Link>.
        </p>
      </div>
    </main>
  );
}
