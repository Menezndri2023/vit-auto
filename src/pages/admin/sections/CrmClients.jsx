import { useCallback, useEffect, useState } from "react";
import { appeler, bouton, champ } from "./campagnesOutils.js";

// Contacts clients (CRM lot 5, 20/12/2026) : segments de clients joignables,
// messages automatiques (bienvenue, pas encore de réservation, inactif) et
// campagnes ponctuelles. Décision de l'exploitant : tous les clients inscrits,
// sauf ceux qui ont décoché les e-mails promotionnels ou se sont désinscrits.
// Rien ne part sans activation confirmée ; texte vérifiable par aperçu et test.

const API = "/api/contacts-clients/admin";
const SEGMENTS = { tous: "Tous les clients", avec_reservation: "Clients ayant réservé", sans_reservation: "Clients sans réservation", inactifs: "Clients inactifs" };
const SERVICES = { location: "Location", essai: "Essai (vente)", chauffeur: "Chauffeur", leasing: "Leasing", activite: "Loisirs", piece: "Pièces" };
const STATUTS = { brouillon: ["Brouillon", "#f1f5f9", "#475569"], active: ["Active", "#ecfdf5", "#047857"], pause: ["En pause", "#fff7ed", "#b45309"], terminee: ["Terminée", "#f8fafc", "#94a3b8"] };
const VIDE = { nom: "", cible: { pays: [], segment: "tous", services: [], inactifJours: 60 }, textes: { sujet: "", corps: "" }, parJour: 50 };
const AIDE = "Variables : {prenom}, {lien} (accueil du site). **mot** pour du gras, « - » en début de ligne pour une liste, une ligne vide entre deux paragraphes. Le lien de désinscription est ajouté automatiquement.";

const Chiffres = ({ s = {} }) => (
  <p style={{ margin: "6px 0 0", fontSize: ".8rem", color: "#334155" }}>
    {s.envoyes || 0} envoyé(s) · {s.remis || 0} remis · {s.ouverts || 0} ouvert(s) · {s.clics || 0} clic(s) · {s.rejetes || 0} rejeté(s)
  </p>
);

function Apercu({ apercu }) {
  if (!apercu) return null;
  return (
    <div style={{ marginTop: 10, border: "1px solid #e2e8f0", borderRadius: 8, padding: 12, background: "#f8fafc" }}>
      <p style={{ margin: "0 0 4px", fontSize: ".8rem", color: "#64748b" }}>
        {apercu.destinataire ? `Aperçu pour ${apercu.prenom} (${apercu.destinataire})` : `Aperçu avec un prénom d'exemple (${apercu.prenom})`}
        {apercu.disponibles !== undefined && ` — ${apercu.disponibles} client(s) concerné(s) aujourd'hui`}
      </p>
      <p style={{ margin: "0 0 8px", fontWeight: 700 }}>Objet : {apercu.sujet}</p>
      <pre style={{ whiteSpace: "pre-wrap", fontFamily: "inherit", fontSize: ".82rem", margin: 0, maxHeight: 300, overflow: "auto" }}>{apercu.texte}</pre>
    </div>
  );
}

function ChampsTexte({ textes, onChange }) {
  return (
    <>
      <p style={{ margin: 0, fontSize: ".78rem", color: "#64748b" }}>{AIDE}</p>
      <label style={{ fontSize: ".82rem", fontWeight: 700 }}>Objet
        <input value={textes.sujet} onChange={(e) => onChange({ ...textes, sujet: e.target.value })} maxLength={200} style={champ} />
      </label>
      <label style={{ fontSize: ".82rem", fontWeight: 700 }}>Texte
        <textarea value={textes.corps} onChange={(e) => onChange({ ...textes, corps: e.target.value })} rows={10} maxLength={6000} style={{ ...champ, fontFamily: "inherit" }} />
      </label>
    </>
  );
}

// ── Message automatique ─────────────────────────────────────────────────────
function MessageAuto({ a, headers, showToast, onChange }) {
  const [edition, setEdition] = useState(null);
  const [apercu, setApercu] = useState(null);
  const [confirmer, setConfirmer] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState("");
  const agir = async (action) => { setOccupe(true); setErreur(""); try { await action(); } catch (e) { setErreur(e.message); } finally { setOccupe(false); } };
  const textes = edition || a.textes;

  const voir = () => agir(async () => {
    const d = await appeler(`${API}/apercu`, headers, { method: "POST", corps: { cible: { segment: "tous" }, textes } });
    setApercu({ ...d, disponibles: undefined });
  });
  const tester = () => agir(async () => { const r = await appeler(`${API}/test`, headers, { method: "POST", corps: { textes } }); showToast?.(`E-mail de test envoyé à ${r.envoyeA}.`); });
  const regler = (corps, message) => agir(async () => {
    const r = await appeler(`${API}/automatiques/${a.cle}`, headers, { method: "PATCH", corps });
    showToast?.(message); setEdition(null); setConfirmer(false); setApercu(null); onChange(r);
  });

  return (
    <li style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: 12 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <strong>{a.titre}</strong>
        <span style={{ background: a.actif ? "#ecfdf5" : "#f1f5f9", color: a.actif ? "#047857" : "#475569", borderRadius: 999, padding: "2px 10px", fontSize: ".75rem", fontWeight: 700 }}>
          {a.actif ? "Actif" : "Désactivé"}
        </span>
      </div>
      <p style={{ margin: "4px 0 0", fontSize: ".8rem", color: "#475569" }}>{a.quand} · Objet : « {a.textes.sujet} »</p>
      <Chiffres s={a.stats} />
      {confirmer ? (
        <div role="group" aria-label={`Confirmation : ${a.titre}`} style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginTop: 10 }}>
          <span style={{ fontSize: ".85rem", fontWeight: 600 }}>Activer « {a.titre} » : cet e-mail partira seul chaque jour aux clients concernés ?</span>
          <button type="button" disabled={occupe} onClick={() => regler({ actif: true }, `« ${a.titre} » activé.`)} style={bouton("#d97706")}>Confirmer</button>
          <button type="button" onClick={() => setConfirmer(false)} style={bouton("#fff", "#0f1b3f")}>Annuler</button>
        </div>
      ) : !edition && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
          <button type="button" onClick={() => { setEdition(a.textes); setApercu(null); }} style={bouton("#fff", "#0f1b3f")}>Voir et modifier le texte</button>
          {a.actif
            ? <button type="button" disabled={occupe} onClick={() => regler({ actif: false }, `« ${a.titre} » désactivé.`)} style={bouton("#fff", "#0f1b3f")}>Désactiver</button>
            : <button type="button" onClick={() => setConfirmer(true)} style={bouton("#0f1b3f")}>Activer</button>}
        </div>
      )}
      {edition && (
        <div style={{ display: "grid", gap: 10, marginTop: 10 }}>
          <ChampsTexte textes={edition} onChange={(t) => { setEdition(t); setApercu(null); }} />
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button type="button" onClick={voir} disabled={occupe} style={bouton("#fff", "#0f1b3f")}>Aperçu</button>
            <button type="button" onClick={tester} disabled={occupe} style={bouton("#fff", "#0f1b3f")}>M'envoyer un test</button>
            <button type="button" onClick={() => regler({ textes: edition }, "Texte enregistré.")} disabled={occupe} style={bouton("#0f1b3f")}>Enregistrer le texte</button>
            <button type="button" onClick={() => { setEdition(null); setApercu(null); }} style={bouton("#fff", "#0f1b3f")}>Fermer</button>
          </div>
          <Apercu apercu={apercu} />
        </div>
      )}
      {erreur && <p role="alert" style={{ margin: "8px 0 0", color: "#dc2626", fontSize: ".85rem" }}>{erreur}</p>}
    </li>
  );
}

// ── Campagne client : éditeur ───────────────────────────────────────────────
function EditeurCampagne({ initial, pays, parJourChoix, headers, showToast, onEnregistre, onFermer }) {
  const [f, setF] = useState(initial);
  const [apercu, setApercu] = useState(null);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState("");
  const agir = async (action) => { setOccupe(true); setErreur(""); try { await action(); } catch (e) { setErreur(e.message); } finally { setOccupe(false); } };
  const cible = (k, v) => { setF((x) => ({ ...x, cible: { ...x.cible, [k]: v } })); setApercu(null); };
  const basculer = (k, v) => cible(k, f.cible[k].includes(v) ? f.cible[k].filter((x) => x !== v) : [...f.cible[k], v]);

  const enregistrer = () => agir(async () => {
    const corps = { nom: f.nom, cible: f.cible, textes: f.textes, parJour: f.parJour };
    const d = f._id ? await appeler(`${API}/campagnes/${f._id}`, headers, { method: "PATCH", corps }) : await appeler(`${API}/campagnes`, headers, { method: "POST", corps });
    showToast?.(f._id ? "Campagne enregistrée." : "Campagne créée en brouillon : activez-la quand l'aperçu vous convient.");
    onEnregistre(d);
  });

  return (
    <form aria-label={f._id ? "Modifier la campagne clients" : "Nouvelle campagne clients"} onSubmit={(e) => { e.preventDefault(); enregistrer(); }}
      style={{ border: "1.5px solid #0f1b3f", borderRadius: 12, padding: 14, margin: "12px 0", display: "grid", gap: 10 }}>
      <label style={{ fontSize: ".82rem", fontWeight: 700 }}>Nom de la campagne
        <input value={f.nom} onChange={(e) => setF({ ...f, nom: e.target.value })} maxLength={80} placeholder="Ex. : Location d'été Maroc" style={champ} />
      </label>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
        <label style={{ fontSize: ".82rem", fontWeight: 700, flex: "1 1 220px" }}>Clients visés
          <select value={f.cible.segment} onChange={(e) => cible("segment", e.target.value)} style={champ}>
            {Object.entries(SEGMENTS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        {f.cible.segment === "inactifs" && (
          <label style={{ fontSize: ".82rem", fontWeight: 700, flex: "1 1 160px" }}>Sans connexion depuis
            <select value={f.cible.inactifJours} onChange={(e) => cible("inactifJours", Number(e.target.value))} style={champ}>
              {[30, 60, 90, 180].map((n) => <option key={n} value={n}>{n} jours</option>)}
            </select>
          </label>
        )}
        <label style={{ fontSize: ".82rem", fontWeight: 700, flex: "1 1 160px" }}>Envoi automatique
          <select value={f.parJour} onChange={(e) => setF({ ...f, parJour: Number(e.target.value) })} style={champ}>
            {parJourChoix.map((n) => <option key={n} value={n}>{n} e-mails par jour</option>)}
          </select>
        </label>
      </div>
      {f.cible.segment === "avec_reservation" && (
        <fieldset style={{ border: "1px solid #e2e8f0", borderRadius: 8, padding: "6px 10px", margin: 0 }}>
          <legend style={{ fontSize: ".8rem", fontWeight: 700 }}>Service réservé {f.cible.services.length ? "" : "(tous)"}</legend>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0 14px" }}>
            {Object.entries(SERVICES).map(([v, l]) => (
              <label key={v} style={{ display: "flex", gap: 6, alignItems: "center", minHeight: 36, fontSize: ".82rem" }}>
                <input type="checkbox" checked={f.cible.services.includes(v)} onChange={() => basculer("services", v)} />{l}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <fieldset style={{ border: "1px solid #e2e8f0", borderRadius: 8, padding: "6px 10px", margin: 0 }}>
        <legend style={{ fontSize: ".8rem", fontWeight: 700 }}>Pays {f.cible.pays.length ? `(${f.cible.pays.length})` : "(tous)"}</legend>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0 14px" }}>
          {!pays.length && <span style={{ fontSize: ".78rem", color: "#94a3b8" }}>Aucun pays renseigné.</span>}
          {pays.map((p) => (
            <label key={p.valeur} style={{ display: "flex", gap: 6, alignItems: "center", minHeight: 36, fontSize: ".82rem" }}>
              <input type="checkbox" checked={f.cible.pays.includes(p.valeur)} onChange={() => basculer("pays", p.valeur)} />{p.valeur} <span style={{ color: "#94a3b8" }}>({p.n})</span>
            </label>
          ))}
        </div>
      </fieldset>
      <ChampsTexte textes={f.textes} onChange={(t) => { setF({ ...f, textes: t }); setApercu(null); }} />
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <button type="button" disabled={occupe} onClick={() => agir(async () => setApercu(await appeler(`${API}/apercu`, headers, { method: "POST", corps: { cible: f.cible, textes: f.textes } })))} style={bouton("#fff", "#0f1b3f")}>Aperçu</button>
        <button type="button" disabled={occupe} onClick={() => agir(async () => { const r = await appeler(`${API}/test`, headers, { method: "POST", corps: { textes: f.textes } }); showToast?.(`E-mail de test envoyé à ${r.envoyeA}.`); })} style={bouton("#fff", "#0f1b3f")}>M'envoyer un test</button>
        <button type="submit" disabled={occupe} style={bouton("#0f1b3f")}>{f._id ? "Enregistrer" : "Créer en brouillon"}</button>
        <button type="button" onClick={onFermer} style={bouton("#fff", "#0f1b3f")}>Annuler</button>
      </div>
      {erreur && <p role="alert" style={{ margin: 0, color: "#dc2626", fontSize: ".85rem" }}>{erreur}</p>}
      <Apercu apercu={apercu} />
    </form>
  );
}

// ── Écran ───────────────────────────────────────────────────────────────────
export default function CrmClients({ headers, showToast }) {
  const [vue, setVue] = useState(null);
  const [erreur, setErreur] = useState("");
  const [edition, setEdition] = useState(null);
  const [aConfirmer, setAConfirmer] = useState(null); // { id, statut }
  const [lot, setLot] = useState(null);               // { id, apercu, confirmer, taille }

  const charger = useCallback(async () => {
    setErreur("");
    try { setVue(await appeler(API, headers)); }
    catch (e) { setErreur(`Impossible de lire les contacts clients (${e.message}).`); }
  }, [headers]);
  useEffect(() => { charger(); }, [charger]);

  const action = async (fn) => { setErreur(""); try { await fn(); } catch (e) { setErreur(e.message); } };
  const statut = (c, s) => action(async () => {
    await appeler(`${API}/campagnes/${c._id}/statut`, headers, { method: "PATCH", corps: { statut: s } });
    showToast?.({ active: "Campagne activée.", pause: "Campagne en pause.", terminee: "Campagne terminée." }[s]);
    setAConfirmer(null); charger();
  });
  const voirLot = (c) => action(async () => {
    const apercu = await appeler(`${API}/apercu`, headers, { method: "POST", corps: { cible: c.cible, textes: c.textes } });
    setLot({ id: c._id, apercu, confirmer: false });
  });
  const envoyerLot = (c, n) => action(async () => {
    const r = await appeler(`${API}/campagnes/${c._id}/envoyer`, headers, { method: "POST", corps: { taille: n } });
    showToast?.(`${r.envoyes} e-mail(s) envoyé(s).`);
    setLot(null); charger();
  });
  const s = vue?.segments;

  return (
    <section aria-label="Contacts clients" style={{ display: "grid", gap: 14 }}>
      {erreur && <p role="alert" style={{ margin: 0, color: "#dc2626", fontSize: ".85rem" }}>{erreur}</p>}
      {!vue && !erreur && <p style={{ fontSize: ".85rem", color: "#64748b" }}>Chargement…</p>}
      {s && (
        <div style={{ background: "#fff", border: "1.5px solid #e2e8f0", borderRadius: 12, padding: 16 }}>
          <h3 style={{ margin: "0 0 4px", fontSize: "1rem", color: "#0f1b3f" }}>Clients joignables par e-mail</h3>
          <p style={{ margin: "0 0 10px", fontSize: ".8rem", color: "#64748b" }}>
            Clients inscrits, hors e-mails promotionnels décochés, désinscrits, adresses en rebond et clients déjà contactés ces {vue.pressionJours} derniers jours
            (au plus un e-mail commercial par client et par semaine).
          </p>
          <ul aria-label="Segments de clients" style={{ display: "flex", flexWrap: "wrap", gap: 8, listStyle: "none", padding: 0, margin: 0 }}>
            {[["Joignables", s.joignables], ["Ont réservé", s.avecReservation], ["Sans réservation", s.sansReservation], ["Inactifs 60 j", s.inactifs60], ["Désinscrits", s.desinscrits]].map(([l, n]) => (
              <li key={l} style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: "8px 12px", minWidth: 110 }}>
                <div style={{ fontSize: "1.2rem", fontWeight: 800, color: "#0f1b3f" }}>{n}</div>
                <div style={{ fontSize: ".75rem", color: "#64748b" }}>{l}</div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {vue && (
        <div style={{ background: "#fff", border: "1.5px solid #e2e8f0", borderRadius: 12, padding: 16 }}>
          <h3 style={{ margin: "0 0 4px", fontSize: "1rem", color: "#0f1b3f" }}>Messages automatiques</h3>
          <p style={{ margin: "0 0 10px", fontSize: ".8rem", color: "#64748b" }}>
            Partent seuls chaque jour (du lundi au samedi, à partir de 10 h) une fois activés, une seule fois par client. La demande d'avis après une réservation est déjà incluse dans l'e-mail de fin de réservation.
          </p>
          <ul aria-label="Messages automatiques" style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 10 }}>
            {vue.automatiques.map((a) => (
              <MessageAuto key={a.cle} a={a} headers={headers} showToast={showToast}
                onChange={(r) => setVue((v) => ({ ...v, automatiques: v.automatiques.map((x) => (x.cle === r.cle ? { ...x, ...r } : x)) }))} />
            ))}
          </ul>
        </div>
      )}

      {vue && (
        <div style={{ background: "#fff", border: "1.5px solid #e2e8f0", borderRadius: 12, padding: 16 }}>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 10, alignItems: "center" }}>
            <h3 style={{ margin: 0, fontSize: "1rem", color: "#0f1b3f" }}>Campagnes clients</h3>
            {!edition && <button type="button" onClick={() => setEdition(VIDE)} style={bouton("#0f1b3f")}>+ Nouvelle campagne clients</button>}
          </div>
          {edition && (
            <EditeurCampagne key={edition._id || "nouvelle"} initial={{ ...VIDE, ...edition, cible: { ...VIDE.cible, ...edition.cible }, textes: { ...VIDE.textes, ...edition.textes } }}
              pays={s?.pays || []} parJourChoix={vue.parJourChoix} headers={headers} showToast={showToast}
              onEnregistre={() => { setEdition(null); charger(); }} onFermer={() => setEdition(null)} />
          )}
          <ul aria-label="Liste des campagnes clients" style={{ listStyle: "none", padding: 0, margin: "12px 0 0", display: "grid", gap: 10 }}>
            {!vue.campagnes.length && <li style={{ fontSize: ".85rem", color: "#64748b" }}>Aucune campagne clients pour l'instant.</li>}
            {vue.campagnes.map((c) => {
              const [libelle, fond, couleur] = STATUTS[c.statut] || STATUTS.brouillon;
              const ouvert = lot?.id === c._id;
              const nb = Math.min(lot?.taille || 50, c.disponibles);
              return (
                <li key={c._id} style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: 12 }}>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                    <strong>{c.nom}</strong>
                    <span style={{ background: fond, color: couleur, borderRadius: 999, padding: "2px 10px", fontSize: ".75rem", fontWeight: 700 }}>{libelle}</span>
                  </div>
                  <p style={{ margin: "4px 0 0", fontSize: ".8rem", color: "#475569" }}>
                    {SEGMENTS[c.cible.segment]}{c.cible.segment === "inactifs" ? ` (${c.cible.inactifJours} j)` : ""}
                    {c.cible.services?.length ? ` · ${c.cible.services.map((x) => SERVICES[x]).join(", ")}` : ""}
                    {" · "}{c.cible.pays?.length ? c.cible.pays.join(", ") : "tous pays"} · {c.parJour} par jour
                    {c.statut !== "terminee" && <> · <strong>{c.disponibles}</strong> client(s) restant(s)</>}
                  </p>
                  {c.motifPause && <p style={{ margin: "4px 0 0", fontSize: ".8rem", color: "#b45309" }}>{c.motifPause}</p>}
                  <Chiffres s={c.stats} />
                  {aConfirmer?.id === c._id ? (
                    <div role="group" aria-label="Confirmation" style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginTop: 10 }}>
                      <span style={{ fontSize: ".85rem", fontWeight: 600 }}>
                        {aConfirmer.statut === "active"
                          ? `Activer « ${c.nom} » : jusqu'à ${c.parJour} e-mails par jour, du lundi au samedi à partir de 10 h ?`
                          : `Terminer « ${c.nom} » ? Plus aucun e-mail ne partira. C'est définitif.`}
                      </span>
                      <button type="button" onClick={() => statut(c, aConfirmer.statut)} style={bouton("#d97706")}>Confirmer</button>
                      <button type="button" onClick={() => setAConfirmer(null)} style={bouton("#fff", "#0f1b3f")}>Annuler</button>
                    </div>
                  ) : c.statut !== "terminee" && (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
                      <button type="button" onClick={() => setEdition(c)} style={bouton("#fff", "#0f1b3f")}>Modifier</button>
                      {c.statut !== "active" && <button type="button" onClick={() => setAConfirmer({ id: c._id, statut: "active" })} style={bouton("#0f1b3f")}>Activer</button>}
                      {c.statut === "active" && <button type="button" onClick={() => statut(c, "pause")} style={bouton("#fff", "#0f1b3f")}>Mettre en pause</button>}
                      {c.statut !== "brouillon" && <button type="button" onClick={() => (ouvert ? setLot(null) : voirLot(c))} disabled={!c.disponibles} style={bouton("#fff", "#0f1b3f")}>Envoyer un lot</button>}
                      {c.statut !== "brouillon" && <button type="button" onClick={() => setAConfirmer({ id: c._id, statut: "terminee" })} style={bouton("#fff", "#b91c1c")}>Terminer</button>}
                    </div>
                  )}
                  {ouvert && (
                    <div role="group" aria-label={`Envoi manuel : ${c.nom}`} style={{ marginTop: 10 }}>
                      <Apercu apercu={lot.apercu} />
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10, alignItems: "center" }}>
                        <select aria-label="Taille du lot" value={lot.taille || 50} onChange={(e) => setLot({ ...lot, taille: Number(e.target.value), confirmer: false })} style={{ ...champ, width: "auto" }}>
                          {[10, 20, 50, 100, 200].map((t) => <option key={t} value={t}>{t} par lot</option>)}
                        </select>
                        {!lot.confirmer
                          ? <button type="button" onClick={() => setLot({ ...lot, confirmer: true })} style={bouton("#0f1b3f")}>Envoyer {nb} e-mail(s)</button>
                          : <>
                            <span style={{ fontSize: ".85rem", fontWeight: 600 }}>Confirmer l'envoi à {nb} client(s) ?</span>
                            <button type="button" onClick={() => envoyerLot(c, nb)} style={bouton("#d97706")}>Confirmer l'envoi</button>
                            <button type="button" onClick={() => setLot({ ...lot, confirmer: false })} style={bouton("#fff", "#0f1b3f")}>Annuler</button>
                          </>}
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
