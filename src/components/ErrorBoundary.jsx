import Ico from "./Icone/Ico";
import { rechargerProprement } from '../utils/rechargementPropre.js';
import React from 'react';
import * as Sentry from '@sentry/react';

// Textes multilingues — pas de hook (class component), on lit localStorage directement
const MSGS = {
  fr: { title: "Une erreur s'est produite", body: "Cette page a rencontré un problème. Essayez de rafraîchir ou revenez à l'accueil.", details: "Détails techniques", retry: "↺ Réessayer", home: "🏠 Accueil", reload: "⟳ Rafraîchir la page" },
  en: { title: "Something went wrong",      body: "This page encountered an error. Try refreshing or go back to the home page.",        details: "Technical details",  retry: "↺ Retry",     home: "🏠 Home",    reload: "⟳ Refresh page"   },
  ar: { title: "حدث خطأ",                  body: "واجهت هذه الصفحة خطأً. حاول التحديث أو العودة إلى الصفحة الرئيسية.",              details: "تفاصيل تقنية",      retry: "↺ إعادة المحاولة", home: "🏠 الرئيسية", reload: "⟳ تحديث الصفحة" },
  es: { title: "Se produjo un error",       body: "Esta página encontró un problema. Intenta actualizar o vuelve a la página de inicio.", details: "Detalles técnicos", retry: "↺ Reintentar", home: "🏠 Inicio",  reload: "⟳ Actualizar página" },
  zh: { title: "发生了错误",                body: "该页面遇到问题。请尝试刷新或返回首页。",                                              details: "技术细节",           retry: "↺ 重试",     home: "🏠 首页",    reload: "⟳ 刷新页面"   },
};

function getLang() {
  try { return localStorage.getItem("vit_lang") || "fr"; } catch { return "fr"; }
}

// Échec de chargement d'un morceau de page (import dynamique) : la signature
// que donnent Chrome, Safari et Firefox quand le fichier JS ou CSS demandé
// n'existe plus. Cela arrive à chaque déploiement : un visiteur qui a chargé
// la page AVANT, puis navigue APRÈS, demande un fichier à empreinte de
// l'ancienne version, que l'hébergeur ne sert plus. Ce n'est pas un bug de
// l'application, c'est la nouvelle version qui attend — il suffit de
// recharger. Pas plus d'une fois par demi-minute : le rechargement est daté
// dans sessionStorage, et si le fichier manque encore juste après, on affiche
// l'écran d'erreur plutôt que de boucler. Un drapeau « déjà rechargé » sans
// date ne suffisait pas — effacé au chargement suivant pour couvrir un second
// déploiement, il l'était aussi quand le fichier manquait DURABLEMENT, et la
// page se rechargeait sans fin.
const ERREUR_DE_CHARGEMENT = /Failed to fetch dynamically imported module|Importing a module script failed|Loading (CSS )?chunk|ChunkLoadError|error loading dynamically imported module/i;
const CLE_RECHARGEMENT = "vit-auto-rechargement-apres-deploiement";
const DELAI_MINIMAL_MS = 30_000;

function rechargerUneFoisSiNouvelleVersion(error) {
  if (!ERREUR_DE_CHARGEMENT.test(String(error?.message || error))) return false;
  try {
    const dernier = Number(sessionStorage.getItem(CLE_RECHARGEMENT) || 0);
    if (Date.now() - dernier < DELAI_MINIMAL_MS) return false;
    sessionStorage.setItem(CLE_RECHARGEMENT, String(Date.now()));
  } catch { return false; }
  window.location.reload();
  return true;
}

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    if (rechargerUneFoisSiNouvelleVersion(error)) return;
    console.error('[ErrorBoundary]', error, info?.componentStack?.slice(0, 200));
    // No-op silencieux si Sentry n'a jamais été initialisé (VITE_SENTRY_DSN absente).
    Sentry.captureException(error, { extra: { componentStack: info?.componentStack } });
  }

  render() {
    if (this.state.hasError) {
      const lang = getLang();
      const m = MSGS[lang] || MSGS.fr;

      return (
        <div style={{
          minHeight: '60vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '3rem 1.5rem',
          textAlign: 'center',
          background: '#f8fafc',
          direction: lang === 'ar' ? 'rtl' : 'ltr',
        }}>
          <div style={{ fontSize: '3rem', marginBottom: '1rem' }}><Ico e="⚠" /></div>
          <h2 style={{ color: '#0f1b3f', fontSize: '1.3rem', margin: '0 0 0.75rem' }}>
            {m.title}
          </h2>
          <p style={{ color: '#64748b', marginBottom: '1.5rem', maxWidth: 400 }}>
            {m.body}
          </p>
          {this.state.error?.message && (
            <details style={{ margin: '0 0 1.5rem', textAlign: 'left', maxWidth: 480, width: '100%' }}>
              <summary style={{ cursor: 'pointer', color: '#94a3b8', fontSize: '0.82rem' }}>
                {m.details}
              </summary>
              <pre style={{
                background: '#f1f5f9', padding: '0.75rem', borderRadius: '8px',
                overflow: 'auto', fontSize: '0.75rem', marginTop: '0.5rem',
                color: '#dc2626', whiteSpace: 'pre-wrap', wordBreak: 'break-word',
              }}>
                {this.state.error.message}
              </pre>
            </details>
          )}
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', justifyContent: 'center' }}>
            <button
              onClick={() => this.setState({ hasError: false, error: null })}
              style={{
                background: '#ff4d2d', color: '#fff', border: 'none',
                padding: '0.75rem 1.5rem', borderRadius: '10px',
                cursor: 'pointer', fontWeight: 700, fontSize: '0.9rem',
              }}
            >
              {m.retry}
            </button>
            <button
              onClick={() => { window.location.href = '/'; }}
              style={{
                background: '#0f1b3f', color: '#fff', border: 'none',
                padding: '0.75rem 1.5rem', borderRadius: '10px',
                cursor: 'pointer', fontWeight: 700, fontSize: '0.9rem',
              }}
            >
              {m.home}
            </button>
            <button
              onClick={() => rechargerProprement()}
              style={{
                background: 'transparent', color: '#64748b',
                border: '1.5px solid #e2e8f0',
                padding: '0.75rem 1.5rem', borderRadius: '10px',
                cursor: 'pointer', fontWeight: 600, fontSize: '0.9rem',
              }}
            >
              {m.reload}
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
