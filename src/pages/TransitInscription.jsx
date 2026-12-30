import Ico from "../components/Icone/Ico";
import { useEffect, useState } from "react";
import { Ship } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useI18n } from "../context/I18nContext";
import styles from "./Auth.module.css";

// Inscription d'un prestataire de la zone Transit (2026-10-07) — uniquement
// avec le lien d'invitation envoyé par VIT AUTO. Sans jeton valide, la page
// ne propose aucun formulaire : l'inscription n'est pas ouverte au public.
export default function TransitInscription() {
  const { t } = useI18n();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const jeton = params.get("jeton") || "";
  const [invitation, setInvitation] = useState(null);
  const [etat, setEtat] = useState(jeton ? "chargement" : "invalide");
  const [form, setForm] = useState({ firstName: "", lastName: "", telephone: "", password: "", confirmation: "" });
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => {
    if (!jeton) return;
    fetch(`/api/transit/invitation/${encodeURIComponent(jeton)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => { setInvitation(d); setEtat("pret"); })
      .catch(() => setEtat("invalide"));
  }, [jeton]);

  const maj = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const envoyer = async (e) => {
    e.preventDefault();
    setErreur("");
    if (form.password.length < 8) { setErreur(t("cpt.mdp8")); return; }
    if (form.password !== form.confirmation) { setErreur(t("cpt.mdpDifferents")); return; }
    setEnvoi(true);
    try {
      const r = await fetch("/api/transit/inscription", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jeton, firstName: form.firstName, lastName: form.lastName, telephone: form.telephone, password: form.password }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || t("pln.inscriptionImpossible"));
      setEtat("fait");
      setTimeout(() => navigate("/login", { state: { from: { pathname: "/transit" } } }), 1500);
    } catch (err) { setErreur(err.message); } finally { setEnvoi(false); }
  };

  return (
    <div className={styles.page}>
      <div className={styles.card}>
        <div className={styles.logo}>
          <div className={styles.logoIcon}><Ship size={26} aria-hidden="true" /></div>
          <h1>{t("pln.transitTitre")}</h1>
          <p>{t("pln.transitSousTitre")}</p>
        </div>

        {etat === "chargement" && <p>{t("pln.transitVerif")}</p>}

        {etat === "invalide" && (
          <div className={`${styles.encart} ${styles.encartErreur}`} role="alert">
            <p>{t("pln.transitInvalide")}</p>
            <p><Link to="/login">{t("pln.dejaCompte")}</Link></p>
          </div>
        )}

        {etat === "fait" && <p><Ico e="✅" /> {t("pln.compteCree")}</p>}

        {etat === "pret" && (
          <form className={styles.form} onSubmit={envoyer}>
            <p>{t("pln.invitationPour", { societe: invitation.raisonSociale, email: invitation.email })}</p>
            {erreur && <div className={`${styles.encart} ${styles.encartErreur}`} role="alert"><p>{erreur}</p></div>}
            <div className={styles.field}>
              <label htmlFor="transit-prenom">{t("pln.prenom")}</label>
              <input id="transit-prenom" name="firstName" autoComplete="given-name" value={form.firstName} onChange={maj} required />
            </div>
            <div className={styles.field}>
              <label htmlFor="transit-nom">{t("pln.nom")}</label>
              <input id="transit-nom" name="lastName" autoComplete="family-name" value={form.lastName} onChange={maj} required />
            </div>
            <div className={styles.field}>
              <label htmlFor="transit-tel">{t("pln.telephone")}</label>
              <input id="transit-tel" name="telephone" type="tel" autoComplete="tel" value={form.telephone} onChange={maj} placeholder="+212 6 00 00 00 00" />
            </div>
            <div className={styles.field}>
              <label htmlFor="transit-mdp">{t("pln.motDePasse")}</label>
              <input id="transit-mdp" name="password" type="password" autoComplete="new-password" value={form.password} onChange={maj} required minLength={8} />
            </div>
            <div className={styles.field}>
              <label htmlFor="transit-mdp2">{t("cpt.confirmerMdp")}</label>
              <input id="transit-mdp2" name="confirmation" type="password" autoComplete="new-password" value={form.confirmation} onChange={maj} required />
            </div>
            <button type="submit" className={styles.submitBtn} disabled={envoi}>{envoi ? t("pln.creation") : t("pln.creerAcces")}</button>
          </form>
        )}
      </div>
    </div>
  );
}
