import { Link, useSearchParams } from "react-router-dom";
import Ico from "../Icone/Ico";
import { useI18n } from "../../context/I18nContext";

// ── Pages juridiques traduites (30/12/2026, exploitant : « toutes les pages
// traduites, juridiques en dernier avec “la version française fait foi” ») ──
//
// Le texte français des pages juridiques reste dans chaque page, inchangé :
// c'est lui qui fait foi. Hors du français, la page affiche une traduction
// structurée, chargée à la demande (une langue, une page : un visiteur
// francophone ne télécharge rien de plus), précédée d'un bandeau qui rappelle
// que seule la version française fait foi et permet d'y passer.
//
// Contenu d'une traduction (src/i18n/juridique/<page>/<langue>.js) : une
// fonction (société) → { meta, badge, icone, titre, sousTitre, avertissement?,
// intro?, sommaire? (true : liens vers les sections qui ont un id),
// sections: [{ n?, id?, sommaire?, titre, blocs }], liens: [{ to | href, label, icone }],
// cta?: { to, label } }.
// Document à onglets (Accord Fondateur) : onglets: [{ id, label, intro?,
// preambule?, sections }] à la place de sections ; l'onglet actif suit ?tab=
// comme la page française (le premier onglet n'a pas de paramètre).
// Un bloc : une chaîne (paragraphe ; **gras**, *italique*, [texte](lien)),
// { liste: [...] } ou { lignes: [[libellé, valeur], ...] }.
// Chargement : hook useTraductionJuridique (fichier voisin).

const BANDEAU = {
  en: { texte: "This translation is provided for information only. Only the French version is legally binding.", bouton: "Read the French version" },
  ar: { texte: "هذه الترجمة مقدَّمة للعلم فقط. النسخة الفرنسية وحدها هي المعتمدة قانونياً.", bouton: "قراءة النسخة الفرنسية" },
  es: { texte: "Esta traducción se ofrece solo a título informativo. Solo la versión francesa tiene valor jurídico.", bouton: "Leer la versión francesa" },
  zh: { texte: "本译文仅供参考，仅法文版本具有法律效力。", bouton: "阅读法文版本" },
};

const lien = { color: "#ff4d2d", fontWeight: 700, textDecoration: "none" };

// **gras**, *italique*, [texte](lien) — rien d'autre n'est interprété.
function Texte({ t }) {
  const morceaux = [];
  const re = /\*\*(.+?)\*\*|\*(.+?)\*|\[(.+?)\]\((.+?)\)/g;
  let dernier = 0, m, i = 0;
  while ((m = re.exec(t))) {
    if (m.index > dernier) morceaux.push(t.slice(dernier, m.index));
    if (m[1]) morceaux.push(<strong key={i++}>{m[1]}</strong>);
    else if (m[2]) morceaux.push(<em key={i++}>{m[2]}</em>);
    else if (m[4].startsWith("/")) morceaux.push(<Link key={i++} to={m[4]} style={lien}>{m[3]}</Link>);
    else morceaux.push(<a key={i++} href={m[4]} style={lien}>{m[3]}</a>);
    dernier = re.lastIndex;
  }
  if (dernier < t.length) morceaux.push(t.slice(dernier));
  return <>{morceaux}</>;
}

function Bloc({ b }) {
  if (typeof b === "string") return <p style={{ margin: "0 0 10px" }}><Texte t={b} /></p>;
  if (b.liste) {
    return (
      <ul style={{ listStyle: "none", padding: 0, margin: "0 0 10px" }}>
        {b.liste.map((x, i) => (
          <li key={i} style={{ marginBottom: 6, display: "flex", gap: 8 }}>
            <span aria-hidden="true" style={{ color: "#ff4d2d", flexShrink: 0, marginTop: 2 }}>›</span>
            <span><Texte t={x} /></span>
          </li>
        ))}
      </ul>
    );
  }
  if (b.lignes) {
    return (
      <div style={{ marginBottom: 10 }}>
        {b.lignes.map(([libelle, valeur], i) => (
          <div key={i} style={{ display: "flex", gap: 12, padding: "10px 0", borderBottom: "1px solid #f1f5f9", flexWrap: "wrap" }}>
            <span style={{ color: "#94a3b8", fontSize: "0.85rem", minWidth: 180, flexShrink: 0 }}>{libelle}</span>
            <span style={{ color: "#0f1b3f", fontSize: "0.9rem", fontWeight: 600 }}>{valeur}</span>
          </div>
        ))}
      </div>
    );
  }
  return null;
}

function Encadre({ t, marge = 36 }) {
  return (
    <div style={{ background: "rgba(255,77,45,.06)", border: "1px solid rgba(255,77,45,.2)", borderRadius: 14, padding: "18px 22px", marginBottom: marge, color: "#0f1b3f", fontSize: "0.9rem", lineHeight: 1.7 }}>
      <Texte t={t} />
    </div>
  );
}

function Sections({ sections }) {
  return sections.map((s) => (
    <section key={s.titre} id={s.id} style={{ marginBottom: 36, scrollMarginTop: 90 }}>
      <h2 style={{ fontSize: "1rem", fontWeight: 800, color: "#0f1b3f", marginBottom: 14, display: "flex", alignItems: "flex-start", gap: 10, lineHeight: 1.35, ...(s.n ? {} : { borderLeft: "4px solid #ff4d2d", paddingLeft: 14 }) }}>
        {s.n && <span style={{ background: "#ff4d2d", color: "#fff", fontSize: "0.74rem", fontWeight: 900, padding: "3px 10px", borderRadius: 999, flexShrink: 0, marginTop: 2 }}>{s.n}</span>}
        {s.titre}
      </h2>
      <div style={{ color: "#4a5876", fontSize: "0.92rem", lineHeight: 1.8, paddingLeft: 4 }}>
        {s.blocs.map((b, i) => <Bloc key={i} b={b} />)}
      </div>
    </section>
  ));
}

export default function DocumentJuridiqueTraduit({ doc }) {
  const { lang, setLang } = useI18n();
  const bandeau = BANDEAU[lang] || BANDEAU.en;
  const [params, setParams] = useSearchParams();
  const onglets = doc.onglets || null;
  const demande = params.get("tab");
  const onglet = onglets ? (onglets.find((o) => o.id === demande) || onglets[0]) : null;
  const choisirOnglet = (id) => setParams(id === onglets[0].id ? {} : { tab: id }, { replace: true });
  const sections = onglet ? onglet.sections : doc.sections;
  return (
    <div style={{ maxWidth: 820, margin: "0 auto", padding: "48px 24px 96px" }}>
      <div style={{ background: "linear-gradient(135deg, #0f1b3f 0%, #1e3a6e 100%)", borderRadius: 20, padding: "36px 36px 32px", marginBottom: 24, color: "#fff" }}>
        <span style={{ display: "inline-block", background: "rgba(255,77,45,.18)", color: "#ff8060", fontSize: "0.72rem", fontWeight: 800, padding: "4px 14px", borderRadius: 999, letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 16 }}>
          {doc.icone && <Ico e={doc.icone} />} {doc.badge}
        </span>
        <h1 style={{ margin: "0 0 10px", fontSize: "clamp(1.5rem,2.5vw,2rem)", fontWeight: 900 }}>{doc.titre}</h1>
        {doc.sousTitre && <p style={{ margin: 0, color: "rgba(255,255,255,.65)", fontSize: "0.85rem" }}>{doc.sousTitre}</p>}
      </div>

      <div role="note" style={{ background: "#eff6ff", border: "1.5px solid #bfdbfe", borderRadius: 12, padding: "14px 18px", marginBottom: 24, fontSize: "0.88rem", color: "#1e3a8a", display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", justifyContent: "space-between" }}>
        <span>{bandeau.texte}</span>
        <button type="button" lang="fr" onClick={() => setLang("fr")} style={{ minHeight: 44, padding: "8px 14px", borderRadius: 10, border: "1.5px solid #1e3a8a", background: "#fff", color: "#1e3a8a", fontWeight: 700, cursor: "pointer" }}>
          {bandeau.bouton}
        </button>
      </div>

      {doc.avertissement && (
        <div style={{ background: "#fffbeb", border: "1.5px solid #fde68a", borderRadius: 12, padding: "14px 18px", marginBottom: 40, fontSize: "0.85rem", color: "#92400e" }}>
          <Texte t={doc.avertissement} />
        </div>
      )}

      {doc.intro && <Encadre t={doc.intro} />}

      {onglets && (
        <div role="tablist" style={{ display: "flex", gap: 8, marginBottom: 28, flexWrap: "wrap" }}>
          {onglets.map((o) => (
            <button key={o.id} type="button" role="tab" aria-selected={o.id === onglet.id} onClick={() => choisirOnglet(o.id)}
              style={{ minHeight: 44, padding: "9px 16px", borderRadius: 10, border: o.id === onglet.id ? "none" : "1.5px solid #e2e8f0", background: o.id === onglet.id ? "#0f1b3f" : "#fff", color: o.id === onglet.id ? "#fff" : "#374151", fontWeight: 700, fontSize: "0.82rem", cursor: "pointer" }}>
              {o.label}
            </button>
          ))}
        </div>
      )}
      {onglet?.intro && <Encadre t={onglet.intro} marge={28} />}
      {onglet?.preambule && <p style={{ color: "#64748b", fontSize: "0.82rem", marginBottom: 24, lineHeight: 1.7 }}><Texte t={onglet.preambule} /></p>}

      {doc.sommaire && (
        <nav style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 14, padding: "18px 22px", marginBottom: 40, display: "flex", flexWrap: "wrap", gap: "8px 20px" }}>
          {sections.filter((s) => s.id).map((s) => (
            <a key={s.id} href={`#${s.id}`} style={{ ...lien, fontSize: "0.85rem" }}>{s.sommaire || s.titre}</a>
          ))}
        </nav>
      )}

      <Sections sections={sections} />

      {doc.liens?.length > 0 && (
        <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 14, padding: "20px 24px", display: "flex", gap: 20, flexWrap: "wrap" }}>
          {doc.liens.map((l) => (l.to
            ? <Link key={l.label} to={l.to} style={{ ...lien, fontSize: "0.9rem" }}>{l.icone && <Ico e={l.icone} />} {l.label}</Link>
            : <a key={l.label} href={l.href} style={{ ...lien, fontSize: "0.9rem" }}>{l.icone && <Ico e={l.icone} />} {l.label}</a>))}
        </div>
      )}

      {doc.cta && (
        <div style={{ textAlign: "center", marginTop: 28 }}>
          <Link to={doc.cta.to} style={{ background: "#ff4d2d", color: "#fff", fontWeight: 800, fontSize: "0.95rem", padding: "14px 32px", borderRadius: 12, textDecoration: "none", boxShadow: "0 4px 18px rgba(255,77,45,.35)", display: "inline-block" }}>
            {doc.cta.label}
          </Link>
        </div>
      )}
    </div>
  );
}
