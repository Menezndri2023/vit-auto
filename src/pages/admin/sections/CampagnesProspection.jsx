import { useCallback, useEffect, useState } from "react";

// Campagnes e-mail créées dans l'admin (CRM lot 4, 20/12/2026) : une cible
// (métiers, pays, villes du CRM), des textes modifiables, un volume par jour,
// et le suivi de chaque campagne. Une campagne naît en brouillon : rien ne
// part avant son activation, ni sans aperçu pour un lot manuel. Le pied de
// désinscription est ajouté par le serveur à chaque e-mail.

const API = "/api/partner-crm/admin/campagnes";
const champ = { padding: "7px 9px", border: "1.5px solid #e2e8f0", borderRadius: 8, fontSize: ".85rem", minHeight: 44, boxSizing: "border-box", width: "100%" };
const bouton = (fond, texte = "#fff") => ({ padding: "8px 14px", border: fond === "#fff" ? "1.5px solid #0f1b3f" : "none", borderRadius: 8, background: fond, color: texte, fontWeight: 700, fontSize: ".82rem", cursor: "pointer", minHeight: 44 });
const STATUTS = { brouillon: ["Brouillon", "#f1f5f9", "#475569"], active: ["Active", "#ecfdf5", "#047857"], pause: ["En pause", "#fff7ed", "#b45309"], terminee: ["Terminée", "#f8fafc", "#94a3b8"] };
const DELAIS = [3, 5, 7, 10];
const TAILLES = [5, 10, 20, 30, 50];
const VIDE = { nom: "", cible: { secteurs: [], pays: [], villes: [] }, textes: { sujet1: "", corps1: "", sujet2: "", corps2: "" }, delaiRelanceJours: 5, parJour: 20 };
const dateCourte = (d) => new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" });

async function appeler(url, headers, { method = "GET", corps } = {}) {
  const r = await fetch(url, {
    method,
    headers: corps ? { ...headers, "Content-Type": "application/json" } : headers,
    ...(corps ? { body: JSON.stringify(corps) } : {}),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.message || `Erreur ${r.status}`);
  return d;
}

const resumeCible = (c = {}) => [
  c.secteurs?.length ? c.secteurs.join(", ") : null,
  c.pays?.length ? c.pays.join(", ") : null,
  c.villes?.length ? c.villes.join(", ") : null,
].filter(Boolean).join(" · ") || "—";

function Chiffres({ stats }) {
  const s = stats || {};
  return (
    <p style={{ margin: "6px 0 0", fontSize: ".8rem", color: "#334155" }}>
      {s.envoyes1 || 0} présentation(s) · {s.envoyes2 || 0} relance(s) · {s.remis || 0} remis · {s.ouverts || 0} ouvert(s) · {s.rejetes || 0} rejeté(s)
      {" · "}<strong>{s.reponses || 0} réponse(s)</strong> · {s.desinscrits || 0} désinscrit(s)
    </p>
  );
}

function Cases({ titre, options, choisis, onChange }) {
  const basculer = (v) => onChange(choisis.includes(v) ? choisis.filter((x) => x !== v) : [...choisis, v]);
  // Une valeur choisie sans prospect disponible (métier repris d'un modèle,
  // ville déjà toute contactée) reste affichée : sinon impossible à décocher.
  const absents = choisis.filter((v) => !options.some((o) => o.valeur === v)).map((v) => ({ valeur: v, n: 0 }));
  options = [...absents, ...options];
  return (
    <fieldset style={{ border: "1px solid #e2e8f0", borderRadius: 8, padding: "6px 10px", margin: 0, minWidth: 0 }}>
      <legend style={{ fontSize: ".8rem", fontWeight: 700, color: "#0f1b3f" }}>{titre}{choisis.length ? ` (${choisis.length})` : " (tous)"}</legend>
      <div style={{ maxHeight: 170, overflowY: "auto" }}>
        {!options.length && <p style={{ margin: 0, fontSize: ".78rem", color: "#94a3b8" }}>Aucune valeur.</p>}
        {options.map((o) => (
          <label key={o.valeur} style={{ display: "flex", gap: 8, alignItems: "center", minHeight: 36, fontSize: ".82rem" }}>
            <input type="checkbox" checked={choisis.includes(o.valeur)} onChange={() => basculer(o.valeur)} />
            {o.valeur} <span style={{ color: "#94a3b8" }}>({o.n})</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Apercu({ apercu }) {
  if (!apercu) return null;
  return (
    <div style={{ marginTop: 10, border: "1px solid #e2e8f0", borderRadius: 8, padding: 12, background: "#f8fafc" }}>
      <p style={{ margin: "0 0 4px", fontSize: ".8rem", color: "#64748b" }}>
        {apercu.destinataire ? `Aperçu pour ${apercu.entreprise} (${apercu.destinataire})` : `Aperçu avec une entreprise d'exemple (${apercu.entreprise})`}
        {" — "}{apercu.disponibles} prospect(s) concerné(s) aujourd'hui
      </p>
      <p style={{ margin: "0 0 8px", fontWeight: 700 }}>Objet : {apercu.sujet}</p>
      <pre style={{ whiteSpace: "pre-wrap", fontFamily: "inherit", fontSize: ".82rem", margin: 0, maxHeight: 320, overflow: "auto" }}>{apercu.texte}</pre>
    </div>
  );
}

function Editeur({ initial, options, headers, parJourChoix, onEnregistre, onFermer, showToast }) {
  const [f, setF] = useState(initial);
  const [etape, setEtape] = useState(1);
  const [apercu, setApercu] = useState(null);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState("");
  const cible = (k, v) => { setF((x) => ({ ...x, cible: { ...x.cible, [k]: v } })); setApercu(null); };
  const texte = (k, v) => { setF((x) => ({ ...x, textes: { ...x.textes, [k]: v } })); setApercu(null); };

  const agir = async (action) => {
    setOccupe(true); setErreur("");
    try { await action(); } catch (e) { setErreur(e.message); } finally { setOccupe(false); }
  };
  const partirDe = (secteur) => secteur && agir(async () => {
    const t = await appeler(`${API}/modele?secteur=${encodeURIComponent(secteur)}`, headers);
    setF((x) => ({ ...x, textes: t, cible: x.cible.secteurs.length ? x.cible : { ...x.cible, secteurs: [secteur] } }));
    setApercu(null);
  });
  const voir = (e) => agir(async () => { setEtape(e); setApercu(await appeler(`${API}/apercu`, headers, { method: "POST", corps: { cible: f.cible, textes: f.textes, etape: e } })); });
  const tester = () => agir(async () => {
    const r = await appeler(`${API}/test`, headers, { method: "POST", corps: { cible: f.cible, textes: f.textes, etape } });
    showToast?.(`E-mail de test envoyé à ${r.envoyeA}.`);
  });
  const enregistrer = () => agir(async () => {
    const corps = { nom: f.nom, cible: f.cible, textes: f.textes, delaiRelanceJours: f.delaiRelanceJours, parJour: f.parJour };
    const d = f._id
      ? await appeler(`${API}/${f._id}`, headers, { method: "PATCH", corps })
      : await appeler(API, headers, { method: "POST", corps });
    showToast?.(f._id ? "Campagne enregistrée." : "Campagne créée en brouillon : activez-la quand l'aperçu vous convient.");
    onEnregistre(d);
  });
  const relance = Boolean(f.textes.sujet2.trim() || f.textes.corps2.trim());

  return (
    <form aria-label={f._id ? "Modifier la campagne" : "Nouvelle campagne"} onSubmit={(e) => { e.preventDefault(); enregistrer(); }}
      style={{ border: "1.5px solid #0f1b3f", borderRadius: 12, padding: 14, margin: "12px 0", display: "grid", gap: 12 }}>
      <label style={{ fontSize: ".82rem", fontWeight: 700 }}>Nom de la campagne
        <input value={f.nom} onChange={(e) => setF({ ...f, nom: e.target.value })} maxLength={80} placeholder="Ex. : Garages de Tanger" style={champ} />
      </label>

      <div>
        <p style={{ margin: "0 0 6px", fontSize: ".82rem", fontWeight: 700 }}>Cible : prospects encore jamais contactés, avec e-mail</p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 8 }}>
          <Cases titre="Métiers" options={options?.secteurs || []} choisis={f.cible.secteurs} onChange={(v) => cible("secteurs", v)} />
          <Cases titre="Pays" options={options?.pays || []} choisis={f.cible.pays} onChange={(v) => cible("pays", v)} />
          <Cases titre="Villes" options={options?.villes || []} choisis={f.cible.villes} onChange={(v) => cible("villes", v)} />
        </div>
      </div>

      <label style={{ fontSize: ".82rem", fontWeight: 700 }}>Partir d'un texte déjà validé
        <select aria-label="Partir d'un texte déjà validé" value="" onChange={(e) => partirDe(e.target.value)} style={champ}>
          <option value="">Choisir un métier…</option>
          {(options?.modeles || []).map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
      </label>
      <p style={{ margin: 0, fontSize: ".78rem", color: "#64748b" }}>
        Variables : {"{entreprise}"}, {"{ville}"}, {"{lien}"} (page d'inscription). **mot** pour du gras, une ligne commençant par « - » pour une liste,
        une ligne vide entre deux paragraphes. Le lien de désinscription est ajouté automatiquement en bas de chaque e-mail.
      </p>

      <label style={{ fontSize: ".82rem", fontWeight: 700 }}>Objet de la présentation
        <input value={f.textes.sujet1} onChange={(e) => texte("sujet1", e.target.value)} maxLength={200} style={champ} />
      </label>
      <label style={{ fontSize: ".82rem", fontWeight: 700 }}>Texte de la présentation
        <textarea value={f.textes.corps1} onChange={(e) => texte("corps1", e.target.value)} rows={12} maxLength={6000} style={{ ...champ, fontFamily: "inherit" }} />
      </label>
      <label style={{ fontSize: ".82rem", fontWeight: 700 }}>Objet de la relance (laisser vide : pas de relance)
        <input value={f.textes.sujet2} onChange={(e) => texte("sujet2", e.target.value)} maxLength={200} style={champ} />
      </label>
      <label style={{ fontSize: ".82rem", fontWeight: 700 }}>Texte de la relance
        <textarea value={f.textes.corps2} onChange={(e) => texte("corps2", e.target.value)} rows={8} maxLength={6000} style={{ ...champ, fontFamily: "inherit" }} />
      </label>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
        <label style={{ fontSize: ".82rem", fontWeight: 700 }}>Relance après
          <select value={f.delaiRelanceJours} disabled={!relance} onChange={(e) => setF({ ...f, delaiRelanceJours: Number(e.target.value) })} style={champ}>
            {DELAIS.map((n) => <option key={n} value={n}>{n} jours</option>)}
          </select>
        </label>
        <label style={{ fontSize: ".82rem", fontWeight: 700 }}>Envoi automatique
          <select value={f.parJour} onChange={(e) => setF({ ...f, parJour: Number(e.target.value) })} style={champ}>
            {(parJourChoix || [10, 20, 30, 40, 50]).map((n) => <option key={n} value={n}>{n} e-mails par jour</option>)}
          </select>
        </label>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <button type="button" onClick={() => voir(1)} disabled={occupe} style={bouton("#fff", "#0f1b3f")}>Aperçu de la présentation</button>
        {relance && <button type="button" onClick={() => voir(2)} disabled={occupe} style={bouton("#fff", "#0f1b3f")}>Aperçu de la relance</button>}
        <button type="button" onClick={tester} disabled={occupe} style={bouton("#fff", "#0f1b3f")}>M'envoyer un test</button>
        <button type="submit" disabled={occupe} style={bouton("#0f1b3f")}>{f._id ? "Enregistrer" : "Créer en brouillon"}</button>
        <button type="button" onClick={onFermer} disabled={occupe} style={bouton("#fff", "#0f1b3f")}>Annuler</button>
      </div>
      {erreur && <p role="alert" style={{ margin: 0, color: "#dc2626", fontSize: ".85rem" }}>{erreur}</p>}
      <Apercu apercu={apercu} />
    </form>
  );
}

function EnvoiManuel({ campagne, headers, onEnvoye, onFermer, showToast }) {
  const [etape, setEtape] = useState(1);
  const [taille, setTaille] = useState(20);
  const [apercu, setApercu] = useState(null);
  const [confirmer, setConfirmer] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [rapport, setRapport] = useState(null);
  const [erreur, setErreur] = useState("");
  const disponibles = etape === 1 ? campagne.pretsEnvoi1 : campagne.relancesDues;
  const nb = Math.min(taille, disponibles);

  const voir = async () => {
    setOccupe(true); setErreur(""); setConfirmer(false); setRapport(null);
    try { setApercu(await appeler(`${API}/apercu`, headers, { method: "POST", corps: { cible: campagne.cible, textes: campagne.textes, etape } })); }
    catch (e) { setErreur(e.message); } finally { setOccupe(false); }
  };
  const envoyer = async () => {
    setOccupe(true); setErreur("");
    try {
      const d = await appeler(`${API}/${campagne._id}/envoyer`, headers, { method: "POST", corps: { etape, taille: nb } });
      setRapport(d); setConfirmer(false); setApercu(null);
      showToast?.(`${d.envoyes} e-mail(s) envoyé(s).`);
      onEnvoye();
    } catch (e) { setErreur(e.message); } finally { setOccupe(false); }
  };

  return (
    <div role="group" aria-label={`Envoi manuel : ${campagne.nom}`} style={{ marginTop: 10, borderTop: "1px dashed #cbd5e1", paddingTop: 10 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <select aria-label="Message à envoyer" value={etape} onChange={(e) => { setEtape(Number(e.target.value)); setApercu(null); setConfirmer(false); }} style={{ ...champ, width: "auto" }}>
          <option value={1}>Présentation ({campagne.pretsEnvoi1} prêt(s))</option>
          {campagne.avecRelance && <option value={2}>Relance ({campagne.relancesDues} due(s))</option>}
        </select>
        <select aria-label="Taille du lot" value={taille} onChange={(e) => { setTaille(Number(e.target.value)); setConfirmer(false); }} style={{ ...champ, width: "auto" }}>
          {TAILLES.map((t) => <option key={t} value={t}>{t} par lot</option>)}
        </select>
        <button type="button" onClick={voir} disabled={!disponibles || occupe} style={bouton("#fff", "#0f1b3f")}>Voir l'aperçu</button>
        <button type="button" onClick={onFermer} style={bouton("#fff", "#0f1b3f")}>Fermer</button>
      </div>
      {!disponibles && <p style={{ margin: "8px 0 0", fontSize: ".8rem", color: "#64748b" }}>{etape === 1 ? "Aucun prospect en attente de présentation." : "Aucune relance due pour l'instant."}</p>}
      <Apercu apercu={apercu} />
      {apercu && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10, alignItems: "center" }}>
          {!confirmer ? (
            <button type="button" onClick={() => setConfirmer(true)} style={bouton("#0f1b3f")}>Envoyer {nb} e-mail(s)</button>
          ) : (
            <>
              <span style={{ fontSize: ".85rem", fontWeight: 600 }}>Confirmer l'envoi à {nb} prospect(s) ?</span>
              <button type="button" onClick={envoyer} disabled={occupe} style={bouton("#d97706")}>{occupe ? "Envoi en cours…" : "Confirmer l'envoi"}</button>
              <button type="button" onClick={() => setConfirmer(false)} disabled={occupe} style={bouton("#fff", "#0f1b3f")}>Annuler</button>
            </>
          )}
        </div>
      )}
      {rapport && (
        <p style={{ margin: "8px 0 0", fontSize: ".85rem" }}>
          <strong>{rapport.envoyes} e-mail(s) envoyé(s).</strong>
          {rapport.echecs?.length > 0 && ` ${rapport.echecs.length} non envoyé(s) : ${rapport.echecs.map((e) => `${e.entreprise} (${e.raison})`).join(", ")}.`}
        </p>
      )}
      {erreur && <p role="alert" style={{ margin: "8px 0 0", color: "#dc2626", fontSize: ".85rem" }}>{erreur}</p>}
    </div>
  );
}

export default function CampagnesProspection({ headers, showToast, onEnvoye }) {
  const [donnees, setDonnees] = useState(null);
  const [options, setOptions] = useState(null);
  const [erreur, setErreur] = useState("");
  const [edition, setEdition] = useState(null); // VIDE (création) ou campagne
  const [envoi, setEnvoi] = useState(null);     // _id de la campagne en envoi manuel
  const [aConfirmer, setAConfirmer] = useState(null); // { id, statut }

  const charger = useCallback(async () => {
    setErreur("");
    try { setDonnees(await appeler(API, headers)); }
    catch (e) { setErreur(`Impossible de lire les campagnes (${e.message}).`); }
  }, [headers]);
  useEffect(() => { charger(); }, [charger]);

  const ouvrirEditeur = async (initial) => {
    setEdition(initial); setEnvoi(null);
    if (!options) {
      try { setOptions(await appeler(`${API}/options`, headers)); }
      catch (e) { setErreur(`Impossible de lire les cibles (${e.message}).`); }
    }
  };

  const changerStatut = async (id, statut) => {
    setErreur("");
    try {
      await appeler(`${API}/${id}/statut`, headers, { method: "PATCH", corps: { statut } });
      showToast?.({ active: "Campagne activée.", pause: "Campagne en pause.", terminee: "Campagne terminée." }[statut]);
      setAConfirmer(null);
      charger();
    } catch (e) { setErreur(e.message); setAConfirmer(null); }
  };

  const MESSAGES_CONFIRMATION = {
    active: (c) => `Activer « ${c.nom} » : jusqu'à ${c.parJour} e-mails par jour, du lundi au samedi à partir de 10 h ?`,
    terminee: (c) => `Terminer « ${c.nom} » ? Plus aucun e-mail ne partira, relances comprises. C'est définitif.`,
  };

  return (
    <section aria-label="Campagnes e-mail" style={{ background: "#fff", border: "1.5px solid #e2e8f0", borderRadius: 12, padding: 16, marginBottom: 16 }}>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 10, alignItems: "center" }}>
        <div>
          <h3 style={{ margin: 0, fontSize: "1rem", color: "#0f1b3f" }}>Campagnes e-mail</h3>
          {donnees && (
            <p style={{ margin: "4px 0 0", fontSize: ".8rem", color: "#64748b" }}>
              Envoi automatique total : <strong>{donnees.volumeQuotidien}</strong> / {donnees.plafondJour} e-mails par jour (plafond pour protéger la réputation d'envoi du site).
            </p>
          )}
        </div>
        {!edition && <button type="button" onClick={() => ouvrirEditeur(VIDE)} style={bouton("#0f1b3f")}>+ Nouvelle campagne</button>}
      </div>

      {erreur && <p role="alert" style={{ margin: "10px 0 0", color: "#dc2626", fontSize: ".85rem" }}>{erreur}</p>}
      {!donnees && !erreur && <p style={{ fontSize: ".85rem", color: "#64748b" }}>Chargement…</p>}

      {edition && (
        <Editeur key={edition._id || "nouvelle"} initial={{ ...VIDE, ...edition, textes: { ...VIDE.textes, ...edition.textes }, cible: { ...VIDE.cible, ...edition.cible } }}
          options={options} headers={headers} parJourChoix={donnees?.parJourChoix} showToast={showToast}
          onEnregistre={() => { setEdition(null); charger(); }} onFermer={() => setEdition(null)} />
      )}

      {donnees && (
        <ul aria-label="Liste des campagnes" style={{ listStyle: "none", padding: 0, margin: "12px 0 0", display: "grid", gap: 10 }}>
          <li style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: 12 }}>
            <strong>{donnees.recrutement.nom}</strong>{" "}
            <span style={{ fontSize: ".78rem", color: donnees.recrutement.actif ? "#047857" : "#b45309" }}>
              {donnees.recrutement.actif ? `envoi automatique actif, ${donnees.recrutement.parJour} par jour` : "envoi automatique en pause"}
            </span>
            <p style={{ margin: "4px 0 0", fontSize: ".78rem", color: "#64748b" }}>Réglages et lots manuels dans le panneau « Campagne e-mail de recrutement » ci-dessus.</p>
            <Chiffres stats={donnees.recrutement.stats} />
          </li>
          {donnees.campagnes.map((c) => {
            const [libelle, fond, couleur] = STATUTS[c.statut] || STATUTS.brouillon;
            return (
              <li key={c._id} style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: 12 }}>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                  <strong>{c.nom}</strong>
                  <span style={{ background: fond, color: couleur, borderRadius: 999, padding: "2px 10px", fontSize: ".75rem", fontWeight: 700 }}>{libelle}</span>
                </div>
                <p style={{ margin: "4px 0 0", fontSize: ".8rem", color: "#475569" }}>
                  Cible : {resumeCible(c.cible)} · {c.parJour} par jour · {c.avecRelance ? `relance à J+${c.delaiRelanceJours}` : "sans relance"}
                </p>
                {c.statut !== "terminee" && (
                  <p style={{ margin: "4px 0 0", fontSize: ".8rem" }}>
                    <strong>{c.pretsEnvoi1}</strong> prêt(s) pour la présentation{c.avecRelance && <> · <strong>{c.relancesDues}</strong> relance(s) due(s)</>}
                  </p>
                )}
                {c.motifPause && <p style={{ margin: "4px 0 0", fontSize: ".8rem", color: "#b45309" }}>{c.motifPause}</p>}
                {c.dernierPassage && (
                  <p style={{ margin: "4px 0 0", fontSize: ".78rem", color: "#64748b" }}>
                    Dernier passage le {dateCourte(c.dernierPassage.date)} : {c.dernierPassage.presentations} présentation(s), {c.dernierPassage.relances} relance(s)
                    {c.dernierPassage.echecs ? `, ${c.dernierPassage.echecs} non envoyé(s)` : ""}.
                  </p>
                )}
                <Chiffres stats={c.stats} />

                {aConfirmer?.id === c._id ? (
                  <div role="group" aria-label="Confirmation" style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginTop: 10 }}>
                    <span style={{ fontSize: ".85rem", fontWeight: 600 }}>{MESSAGES_CONFIRMATION[aConfirmer.statut](c)}</span>
                    <button type="button" onClick={() => changerStatut(c._id, aConfirmer.statut)} style={bouton("#d97706")}>Confirmer</button>
                    <button type="button" onClick={() => setAConfirmer(null)} style={bouton("#fff", "#0f1b3f")}>Annuler</button>
                  </div>
                ) : c.statut !== "terminee" && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
                    <button type="button" onClick={() => ouvrirEditeur(c)} style={bouton("#fff", "#0f1b3f")}>Modifier</button>
                    {c.statut !== "active" && <button type="button" onClick={() => setAConfirmer({ id: c._id, statut: "active" })} style={bouton("#0f1b3f")}>Activer</button>}
                    {c.statut === "active" && <button type="button" onClick={() => changerStatut(c._id, "pause")} style={bouton("#fff", "#0f1b3f")}>Mettre en pause</button>}
                    {c.statut !== "brouillon" && <button type="button" onClick={() => { setEnvoi(envoi === c._id ? null : c._id); setEdition(null); }} style={bouton("#fff", "#0f1b3f")}>Envoyer un lot</button>}
                    {c.statut !== "brouillon" && <button type="button" onClick={() => setAConfirmer({ id: c._id, statut: "terminee" })} style={bouton("#fff", "#b91c1c")}>Terminer</button>}
                  </div>
                )}
                {envoi === c._id && (
                  <EnvoiManuel campagne={c} headers={headers} showToast={showToast} onFermer={() => setEnvoi(null)}
                    onEnvoye={() => { charger(); onEnvoye?.(); }} />
                )}
              </li>
            );
          })}
          {!donnees.campagnes.length && (
            <li style={{ fontSize: ".85rem", color: "#64748b" }}>Aucune autre campagne pour l'instant : « + Nouvelle campagne » pour cibler un métier, un pays ou des villes avec vos propres textes.</li>
          )}
        </ul>
      )}
    </section>
  );
}
