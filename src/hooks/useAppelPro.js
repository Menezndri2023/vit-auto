import { useCallback } from "react";
import { useAuth } from "../context/AuthContext";
import { useI18n } from "../context/I18nContext";

// Outils Pro de Mon espace (statistiques, équipe, API, assistance) :
// appel authentifié partagé par les outils (corps lu sans faire échouer un
// appel réussi qui répond vide ou non-JSON).
export function useAppelPro() {
  const { token } = useAuth();
  const { t } = useI18n();
  return useCallback(async (url, options = {}) => {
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
}

