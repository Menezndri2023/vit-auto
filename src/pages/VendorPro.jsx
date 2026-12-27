import Ico from "../components/Icone/Ico";
import { useState, useEffect, useCallback } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { PLAN_SEATS, PLAN_SUPPORT_SLA_HOURS, API_RATE_LIMIT_PER_HOUR, LIBELLE_PLAN } from "../constants/planFeatures";
import { useDocumentMeta } from "../hooks/useDocumentMeta";
import styles from "./VendorPro.module.css";
import { noterOuvertureEspace } from "../utils/mesureEspace";
import { useOutils } from "../hooks/useOutils";
import { outilsAvancesDuPartenaire } from "../constants/espacePartenaire";
import { useI18n } from "../context/I18nContext";
import { libelleOu, dateLangue } from "../utils/localeLangue";

// ═══════════════════════════════════════════════════════════════════════════
// ESPACE PRO — ce que l'abonnement ouvre réellement, en un seul endroit
// ═══════════════════════════════════════════════════════════════════════════
// Les avantages d'un abonnement dispersés dans cinq écrans ne se voient pas :
// le partenaire paie et ne constate rien. Les réunir ici donne au palier une
// adresse — et rend le verrou visible pour qui n'a pas encore souscrit, ce qui
// est la seule façon honnête de vendre un abonnement.

const ONGLETS = [
  { id: "stats",    icone: "📊" },
  { id: "equipe",  icone: "👥" },
  { id: "api",     icone: "🔌" },
  { id: "support", icone: "🎧" },
  // Outils avancés de /partner-pms, réunis ici (lot C, 2026-12-10).
  { id: "outils",  icone: "🧰" },
];

// Écran affiché quand le palier ne couvre pas la fonctionnalité. Il ne se
// contente pas de refuser : il nomme le palier qui l'ouvre et mène à la
// demande. Un verrou sans issue est une impasse, pas une incitation.
function Verrou({ message, titre }) {
  const { t } = useI18n();
  return (
    <div className={styles.verrou}>
      <div className={styles.verrouIcone} aria-hidden="true"><Ico e="🔒" /></div>
      <h3>{titre}</h3>
      <p>{message}</p>
      <Link to="/plans" className={styles.btnPrimaire}>{t("pro.formules")}</Link>
    </div>
  );
}

export default function VendorPro() {
  const { t, lang } = useI18n();
  useDocumentMeta({
    title: t("pro.meta"),
    description: t("pro.metaDesc"),
    robots: "noindex, nofollow",
  });

  const { token, user } = useAuth();
  const { statut, fondateurJusquau } = useOutils();
  // `?onglet=support&ticket=<id>` : lien des notifications « Réponse du
  // support » (2026-12-10 — elles pointaient vers /support/<id>, inexistant).
  const [params] = useSearchParams();
  const [onglet, setOnglet] = useState(() => (ONGLETS.some((o) => o.id === params.get("onglet")) ? params.get("onglet") : "stats"));
  // Mesure d'usage des rubriques (étape 5, 2026-12-09).
  useEffect(() => { noterOuvertureEspace(token, "espace-pro", onglet); }, [token, onglet]);
  const [plan, setPlan] = useState(null);
  const [abonnement, setAbonnement] = useState(null);

  const appel = useCallback(async (url, options = {}) => {
    try {
      const res = await fetch(url, {
        ...options,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          ...(options.headers || {}),
        },
      });
      // Le corps peut être vide (204) ou non-JSON : lire aveuglément en JSON
      // ferait échouer un appel qui a pourtant réussi. L'accès à `headers` est
      // gardé — une coupure réseau ou un intermédiaire peut rendre une réponse
      // incomplète, et une exception ici remplacerait tout l'écran par
      // l'ErrorBoundary alors qu'un seul onglet est concerné.
      const type = res.headers?.get?.("content-type") || "";
      const corps = type.includes("json") || !res.headers
        ? await res.json().catch(() => ({}))
        : null;
      return { ok: res.ok, statut: res.status, corps };
    } catch {
      return { ok: false, statut: 0, corps: { message: t("pro.connexionKo") } };
    }
  }, [token, t]);

  useEffect(() => {
    let annule = false;
    appel("/api/subscriptions/me").then(({ ok, corps }) => {
      if (annule || !ok) return;
      setPlan(corps?.subscription?.plan || "free");
      setAbonnement(corps?.subscription || null);
    });
    return () => { annule = true; };
  }, [appel]);

  return (
    <div className={styles.page}>
      <header className={styles.entete}>
        <div>
          <h1>{t("pro.titre")}</h1>
          <p className={styles.sousTitre}>
            {statut === "fondateur"
              ? <>{t("pro.statut")} <strong>{t("pro.fondateur")}</strong> {t("pro.offerts")}{fondateurJusquau ? t("pro.jusquau", { d: dateLangue(fondateurJusquau, lang, {}) }) : null}</>
              : plan
              ? <>
                  {t("pro.formule")} <strong>{libelleOu(t, `pro.plan.${plan}`, LIBELLE_PLAN[plan] || plan)}</strong>
                  {/* Un essai doit se dire : laisser croire à un abonnement payé
                      rendrait son expiration incompréhensible. */}
                  {abonnement?.planDetails?.isTrial && (
                    <> — <strong>{t("pro.essai")}</strong>{t("pro.jusquau", { d: dateLangue(abonnement.planDetails.endDate, lang, {}) })}</>
                  )}
                </>
              : t("pro.chargFormule")}
          </p>
        </div>
        <Link to="/vendor/dashboard" className={styles.btnSecondaire}>{t("pro.retour")}</Link>
      </header>

      <nav className={styles.onglets} role="tablist">
        {ONGLETS.map((o) => (
          <button
            key={o.id}
            role="tab"
            aria-selected={onglet === o.id}
            className={onglet === o.id ? styles.ongletActif : styles.onglet}
            onClick={() => setOnglet(o.id)}
          >
            <span aria-hidden="true"><Ico e={o.icone} /></span> {t(`pro.o.${o.id}`)}
          </button>
        ))}
      </nav>

      <div className={styles.contenu}>
        {onglet === "stats"    && <Statistiques appel={appel} token={token} />}
        {onglet === "equipe"  && <Equipe appel={appel} />}
        {onglet === "api"     && <ClesApi appel={appel} />}
        {onglet === "support" && <Assistance appel={appel} ticketInitial={params.get("ticket")} />}
        {onglet === "outils"  && <OutilsAvances user={user} />}
      </div>
    </div>
  );
}

// ── Outils avancés (ex-« /partner-pms » seul) ───────────────────────────────
// Liens vers chaque rubrique, filtrés selon le métier du partenaire.
function OutilsAvances({ user }) {
  const { t } = useI18n();
  return (
    <ul className={styles.outilsAvances} aria-label={t("pro.o.outils")}>
      {outilsAvancesDuPartenaire(user).map((o) => (
        <li key={o.section}>
          <Link to={`/partner-pms?section=${o.section}`} className={styles.carteOutil}>
            <strong>{libelleOu(t, `oa.${o.section}.l`, o.libelle)}</strong>
            <span>{libelleOu(t, `oa.${o.section}.d`, o.description)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

// ── Statistiques + export ──────────────────────────────────────────────────
function Statistiques({ appel, token }) {
  const { t } = useI18n();
  const [etat, setEtat] = useState({ chargement: true });
  const [export_, setExport] = useState({ occupe: false, erreur: "" });

  useEffect(() => {
    let annule = false;
    appel("/api/subscriptions/insights").then(({ ok, corps }) => {
      if (!annule) setEtat({ chargement: false, ok, ...corps });
    });
    return () => { annule = true; };
  }, [appel]);

  const telecharger = async () => {
    setExport({ occupe: true, erreur: "" });
    try {
      const res = await fetch("/api/subscriptions/insights/export", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const corps = await res.json().catch(() => ({}));
        setExport({ occupe: false, erreur: corps.message || t("pro.exportKo") });
        return;
      }
      // Passage par un blob : le fichier est servi sur une route authentifiée,
      // un simple <a href> n'y joindrait pas le jeton et recevrait un 401.
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `vit-auto-statistiques-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setExport({ occupe: false, erreur: "" });
    } catch {
      setExport({ occupe: false, erreur: t("pro.telechKo") });
    }
  };

  if (etat.chargement) return <p className={styles.attente}>{t("pro.chargement")}</p>;
  if (!etat.ok) return <Verrou titre={t("pro.statsTitre")} message={etat.message} />;

  const { resume, annonces = [] } = etat;
  if (!annonces.length) return <p className={styles.attente}>{t("pro.statsVide")}</p>;

  return (
    <>
      <div className={styles.barreAction}>
        <button className={styles.btnPrimaire} onClick={telecharger} disabled={export_.occupe}>
          {export_.occupe ? t("pro.preparation") : <><Ico e="⬇" /> {t("pro.exportCsv")}</>}
        </button>
        {export_.erreur && <span className={styles.erreur}>{export_.erreur}</span>}
      </div>

      {resume && (
        <div className={styles.cartes}>
          <Carte valeur={resume.annonces}     libelle={t("pro.c.annonces")} />
          <Carte valeur={resume.vuesTotales}  libelle={t("pro.c.vues")} />
          <Carte valeur={resume.reservations} libelle={t("pro.c.resa")} />
          <Carte valeur={resume.favoris}      libelle={t("pro.c.favoris")} />
          <Carte valeur={resume.aCorriger}    libelle={t("pro.c.corriger")} accent={resume.aCorriger > 0} />
        </div>
      )}

      <div className={styles.tableauEnveloppe}>
        <table className={styles.tableau}>
          <thead>
            <tr>
              <th>{t("pro.th.annonce")}</th><th>{t("pro.th.ville")}</th><th>{t("pro.th.vues")}</th><th>{t("pro.th.favoris")}</th>
              <th>{t("pro.c.resa")}</th><th>{t("pro.th.conversion")}</th><th>{t("pro.th.mediane")}</th>
            </tr>
          </thead>
          <tbody>
            {annonces.map((a) => (
              <tr key={a.id}>
                <td>
                  {a.titre}
                  {a.conseils?.length > 0 && (
                    <ul className={styles.conseils}>
                      {a.conseils.map((c, i) => <li key={i}>{c}</li>)}
                    </ul>
                  )}
                </td>
                <td>{a.ville || "—"}</td>
                <td>{a.vues}</td>
                <td>{a.favoris}</td>
                <td>{a.reservations}</td>
                <td>{a.tauxConversion == null ? "—" : `${a.tauxConversion} %`}</td>
                <td>{a.ecartMediane == null ? "—" : `${a.ecartMediane > 0 ? "+" : ""}${a.ecartMediane} %`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

const Carte = ({ valeur, libelle, accent }) => (
  <div className={accent ? styles.carteAccent : styles.carte}>
    <strong>{valeur ?? 0}</strong>
    <span>{libelle}</span>
  </div>
);

// ── Équipe ─────────────────────────────────────────────────────────────────
function Equipe({ appel }) {
  const { t } = useI18n();
  const [etat, setEtat] = useState({ chargement: true });
  const [form, setForm] = useState({ firstName: "", lastName: "", email: "", phone: "", teamRole: "gestionnaire" });
  const [nouveau, setNouveau] = useState(null);
  const [erreur, setErreur] = useState("");
  const [occupe, setOccupe] = useState(false);

  const charger = useCallback(async () => {
    const { ok, corps } = await appel("/api/team/members");
    setEtat({ chargement: false, ok, ...corps });
  }, [appel]);

  useEffect(() => { charger(); }, [charger]);

  const creer = async (e) => {
    e.preventDefault();
    setOccupe(true); setErreur(""); setNouveau(null);
    const { ok, corps } = await appel("/api/team/members", { method: "POST", body: JSON.stringify(form) });
    setOccupe(false);
    if (!ok) return setErreur(corps?.message || t("pro.creationKo"));
    setNouveau(corps);
    setForm({ firstName: "", lastName: "", email: "", phone: "", teamRole: "gestionnaire" });
    charger();
  };

  const retirer = async (id) => {
    if (!window.confirm(t("pro.retirerConf"))) return;
    await appel(`/api/team/members/${id}`, { method: "DELETE" });
    charger();
  };

  if (etat.chargement) return <p className={styles.attente}>{t("pro.chargement")}</p>;
  if (!etat.ok) {
    return (
      <Verrou
        titre={t("pro.equipeTitre")}
        message={`${etat.message} ${t("pro.equipeTxt", { b: PLAN_SEATS.business, e: PLAN_SEATS.exportateur })}`}
      />
    );
  }

  const { membres = [], sieges } = etat;
  return (
    <>
      <p className={styles.info}>
        {t("pro.sieges", { u: sieges.utilises, t: sieges.total })}
      </p>

      {membres.length > 0 && (
        <div className={styles.tableauEnveloppe}>
          <table className={styles.tableau}>
            <thead><tr><th>{t("pro.th.nom")}</th><th>{t("pro.th.contact")}</th><th>{t("pro.th.role")}</th><th>{t("pro.th.etat")}</th><th></th></tr></thead>
            <tbody>
              {membres.map((m) => (
                <tr key={m._id}>
                  <td>{m.firstName} {m.lastName}</td>
                  <td>{m.email || m.phone || "—"}</td>
                  <td>{m.teamRole === "lecture" ? t("pro.r.lecture") : t("pro.r.gestion")}</td>
                  <td>{m.isActive ? t("pro.actif") : t("pro.desactive")}</td>
                  <td><button className={styles.btnDanger} onClick={() => retirer(m._id)}>{t("pro.retirer")}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {nouveau && (
        <div className={styles.succes}>
          <p><strong>{t("pro.accesCree", { nom: `${nouveau.membre.firstName} ${nouveau.membre.lastName}` })}</strong></p>
          <p>{t("pro.mdpProv")} <code className={styles.code}>{nouveau.motDePasseProvisoire}</code></p>
          <p className={styles.avis}>{nouveau.avis}</p>
        </div>
      )}

      {sieges.restants > 0 ? (
        <form className={styles.formulaire} onSubmit={creer}>
          <h3>{t("pro.ajouter")}</h3>
          <div className={styles.champs}>
            <input required placeholder={t("pro.prenom")} value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
            <input required placeholder={t("pro.nom")}    value={form.lastName}  onChange={(e) => setForm({ ...form, lastName:  e.target.value })} />
            <input type="email" placeholder={t("pro.email")} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <input placeholder={t("pro.tel")}          value={form.phone}  onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            <select value={form.teamRole} onChange={(e) => setForm({ ...form, teamRole: e.target.value })}>
              <option value="gestionnaire">{t("pro.r.gestionOpt")}</option>
              <option value="lecture">{t("pro.r.lectureOpt")}</option>
            </select>
          </div>
          {erreur && <p className={styles.erreur}>{erreur}</p>}
          <button className={styles.btnPrimaire} disabled={occupe}>{occupe ? t("pro.creation") : t("pro.creerAcces")}</button>
        </form>
      ) : (
        <p className={styles.info}>{t("pro.siegesPleins")}</p>
      )}
    </>
  );
}

// ── Clés d'API ─────────────────────────────────────────────────────────────
function ClesApi({ appel }) {
  const { t, lang } = useI18n();
  const [etat, setEtat] = useState({ chargement: true });
  const [label, setLabel] = useState("");
  const [ecriture, setEcriture] = useState(false);
  const [nouvelle, setNouvelle] = useState(null);
  const [erreur, setErreur] = useState("");

  const charger = useCallback(async () => {
    const { ok, corps } = await appel("/api/api-keys");
    setEtat({ chargement: false, ok, ...corps });
  }, [appel]);

  useEffect(() => { charger(); }, [charger]);

  const creer = async (e) => {
    e.preventDefault();
    setErreur(""); setNouvelle(null);
    const scopes = ["vehicles:read", "bookings:read", ...(ecriture ? ["vehicles:write"] : [])];
    const { ok, corps } = await appel("/api/api-keys", { method: "POST", body: JSON.stringify({ label, scopes }) });
    if (!ok) return setErreur(corps?.message || t("pro.creationKo"));
    setNouvelle(corps);
    setLabel("");
    charger();
  };

  const revoquer = async (id) => {
    if (!window.confirm(t("pro.revoquerConf"))) return;
    await appel(`/api/api-keys/${id}`, { method: "DELETE" });
    charger();
  };

  if (etat.chargement) return <p className={styles.attente}>{t("pro.chargement")}</p>;
  if (!etat.ok) {
    return (
      <Verrou
        titre={t("pro.o.api")}
        message={`${etat.message} ${t("pro.apiTxt")}`}
      />
    );
  }

  const { cles = [] } = etat;
  return (
    <>
      <p className={styles.info}>
        {t("pro.base")} <code className={styles.code}>{etat.baseUrl}</code> {t("pro.auth")}{" "}
        <code className={styles.code}>X-API-Key</code>{t("pro.limite", { n: API_RATE_LIMIT_PER_HOUR })}
      </p>

      {nouvelle && (
        <div className={styles.succes}>
          <p><strong>{t("pro.cleCreee", { l: nouvelle.cle.label })}</strong></p>
          <p><code className={styles.code}>{nouvelle.secret}</code></p>
          <p className={styles.avis}>{nouvelle.avis}</p>
        </div>
      )}

      {cles.length > 0 && (
        <div className={styles.tableauEnveloppe}>
          <table className={styles.tableau}>
            <thead><tr><th>{t("pro.th.nom")}</th><th>{t("pro.th.cle")}</th><th>{t("pro.th.portees")}</th><th>{t("pro.th.dernier")}</th><th>{t("pro.th.appels")}</th><th></th></tr></thead>
            <tbody>
              {cles.map((k) => (
                <tr key={k._id} className={k.revokedAt ? styles.ligneEteinte : undefined}>
                  <td>{k.label}</td>
                  <td><code className={styles.code}>{k.prefixe}</code></td>
                  <td>{k.scopes.join(", ")}</td>
                  <td>{k.lastUsedAt ? dateLangue(k.lastUsedAt, lang, {}) : t("pro.jamais")}</td>
                  <td>{k.usageCount}</td>
                  <td>
                    {k.revokedAt
                      ? <span className={styles.eteint}>{t("pro.revoquee")}</span>
                      : <button className={styles.btnDanger} onClick={() => revoquer(k._id)}>{t("pro.revoquer")}</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <form className={styles.formulaire} onSubmit={creer}>
        <h3>{t("pro.creerCle")}</h3>
        <div className={styles.champs}>
          <input required placeholder={t("pro.nomCle")} value={label} onChange={(e) => setLabel(e.target.value)} />
        </div>
        <label className={styles.caseACocher}>
          <input type="checkbox" checked={ecriture} onChange={(e) => setEcriture(e.target.checked)} />
          {t("pro.ecriture")}
        </label>
        {erreur && <p className={styles.erreur}>{erreur}</p>}
        <button className={styles.btnPrimaire}>{t("pro.creerLaCle")}</button>
      </form>

      <details className={styles.doc}>
        <summary>{t("pro.commentUtil")}</summary>
        <pre className={styles.pre}>{`curl -H "X-API-Key: VOTRE_CLE" https://vit-auto.com/api/v1/me
curl -H "X-API-Key: VOTRE_CLE" "https://vit-auto.com/api/v1/vehicles?limit=50"
curl -H "X-API-Key: VOTRE_CLE" "https://vit-auto.com/api/v1/bookings?status=confirmed"

curl -X PATCH -H "X-API-Key: VOTRE_CLE" -H "Content-Type: application/json" \\
     -d '{"available": false}' \\
     https://vit-auto.com/api/v1/vehicles/ID/availability`}</pre>
      </details>
    </>
  );
}

// ── Assistance ─────────────────────────────────────────────────────────────
function Assistance({ appel, ticketInitial = null }) {
  const { t, lang } = useI18n();
  const [etat, setEtat] = useState({ chargement: true });
  const [form, setForm] = useState({ subject: "", category: "other", content: "" });
  const [erreur, setErreur] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [ouvert, setOuvert] = useState(ticketInitial);

  const charger = useCallback(async () => {
    const { ok, corps } = await appel("/api/support/tickets");
    setEtat({ chargement: false, ok, ...corps });
  }, [appel]);

  useEffect(() => { charger(); }, [charger]);

  const envoyer = async (e) => {
    e.preventDefault();
    setOccupe(true); setErreur("");
    const { ok, corps } = await appel("/api/support/tickets", { method: "POST", body: JSON.stringify(form) });
    setOccupe(false);
    if (!ok) return setErreur(corps?.message || t("pro.envoiKo"));
    setForm({ subject: "", category: "other", content: "" });
    charger();
  };

  if (etat.chargement) return <p className={styles.attente}>{t("pro.chargement")}</p>;

  const { tickets = [], delaiReponseHeures, prioritaire } = etat;
  return (
    <>
      <p className={prioritaire ? styles.infoAccent : styles.info}>
        {prioritaire
          ? t("pro.prioritaire", { h: delaiReponseHeures })
          : t("pro.delai", { h: delaiReponseHeures, b: PLAN_SUPPORT_SLA_HOURS.business, e: PLAN_SUPPORT_SLA_HOURS.exportateur })}
      </p>

      {tickets.length > 0 && (
        <div className={styles.tableauEnveloppe}>
          <table className={styles.tableau}>
            <thead><tr><th>{t("pro.th.objet")}</th><th>{t("pro.th.etat")}</th><th>{t("pro.th.ouverte")}</th><th></th></tr></thead>
            <tbody>
              {tickets.map((tk) => (
                <tr key={tk._id}>
                  <td>{tk.subject}</td>
                  <td>{tk.premierRetourFait ? t("pro.repRecue") : t("pro.enAttente")}</td>
                  <td>{dateLangue(tk.createdAt, lang, {})}</td>
                  <td><button className={styles.btnSecondaire} onClick={() => setOuvert(ouvert === tk._id ? null : tk._id)}>
                    {ouvert === tk._id ? t("pro.masquer") : t("pro.voir")}
                  </button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {ouvert && (
        <div className={styles.fil}>
          {tickets.find((tk) => tk._id === ouvert)?.messages.map((m, i) => (
            <div key={i} className={m.isAdmin ? styles.messageAdmin : styles.messageAuteur}>
              <strong>{m.auteur}</strong>
              <p>{m.content}</p>
            </div>
          ))}
        </div>
      )}

      <form className={styles.formulaire} onSubmit={envoyer}>
        <h3>{t("pro.nouvelle")}</h3>
        <div className={styles.champs}>
          <input required placeholder={t("pro.objet")} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
          <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
            {["other", "billing", "kyc", "vehicle", "booking", "partner", "technical"].map((c) => (
              <option key={c} value={c}>{t(`pro.cat.${c}`)}</option>
            ))}
          </select>
        </div>
        <textarea required rows={5} placeholder={t("pro.decrivez")} value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} />
        {erreur && <p className={styles.erreur}>{erreur}</p>}
        <button className={styles.btnPrimaire} disabled={occupe}>{occupe ? t("pro.envoi") : t("pro.envoyer")}</button>
      </form>
    </>
  );
}
