import logger from "../../../utils/logger.js";

// Délai maximal sur les appels sortants. Sans lui, un fournisseur qui ne
// répond pas laissait la requête HTTP appelante suspendue jusqu'au timeout
// par défaut de Node (~5 min) : le client voyait une page qui tourne au
// moment de payer et pouvait relancer le paiement.
const OUTBOUND_TIMEOUT_MS = 15_000;


// ── WhatsApp Business API (Meta) ──────────────────────────────────────────────
// Docs: https://developers.facebook.com/docs/whatsapp/cloud-api
// Nécessite: WHATSAPP_TOKEN, WHATSAPP_PHONE_ID (WHATSAPP_GRAPH_VERSION facultatif)
//
// Version de la Graph API : figée en dur sur v18.0 (2023) jusqu'au 2026-10-07 —
// Meta retire chaque version environ deux ans après sa sortie. Réglable par
// WHATSAPP_GRAPH_VERSION (celle affichée dans le tableau de bord de l'app Meta).
const graphVersion = () => (process.env.WHATSAPP_GRAPH_VERSION || "v23.0").trim();

// Indicatif de chaque pays, et si le « 0 » initial d'un numéro national est un
// préfixe à retirer (Maroc 06… → 212 6…) ou une partie du numéro (Côte
// d'Ivoire depuis 2021 : 07… → 225 07…).
const INDICATIFS = {
  MA: ["212", true], FR: ["33", true], BE: ["32", true], CH: ["41", true],
  GB: ["44", true], DE: ["49", true], NL: ["31", true], DZ: ["213", true],
  CD: ["243", true], CI: ["225", false], SN: ["221", false], CM: ["237", false],
  BJ: ["229", false], TG: ["228", false], BF: ["226", false], ML: ["223", false],
  GN: ["224", false], NE: ["227", false], TN: ["216", false], GA: ["241", false],
  ES: ["34", false], IT: ["39", false], PT: ["351", false], US: ["1", false], CA: ["1", false],
};

// Meta attend l'indicatif pays et des chiffres seulement (« 2250701020304 »).
// On retire espaces, tirets, points, parenthèses, « + » et le préfixe « 00 ».
//
// Un numéro saisi au format NATIONAL (« 0612345678 », sans « + » ni « 00 »)
// n'atteignait jamais personne : Meta le lisait comme un numéro international
// commençant par 0. Quand le pays du destinataire est connu, on lui ajoute son
// indicatif (constat du 2026-12-08 : trois partenaires dans ce cas). Seul un
// numéro commençant par 0 est complété — un numéro sans 0 initial peut déjà
// porter un indicatif, on ne devine pas.
export function numeroWhatsApp(brut, pays) {
  const texte = String(brut || "").trim();
  const chiffres = texte.replace(/\D/g, "");
  if (chiffres.startsWith("00")) return chiffres.slice(2);
  const indicatif = INDICATIFS[String(pays || "").toUpperCase()];
  if (indicatif && !texte.startsWith("+") && chiffres.startsWith("0") && chiffres.length >= 8) {
    const [code, zeroPrefixe] = indicatif;
    return code + (zeroPrefixe ? chiffres.slice(1) : chiffres);
  }
  return chiffres;
}

// Vrai quand le numéro est national : il faut alors le pays pour l'envoyer.
export const numeroSansIndicatif = (brut) => {
  const texte = String(brut || "").trim();
  return Boolean(texte) && !texte.startsWith("+") && texte.replace(/\D/g, "").startsWith("0") && !texte.replace(/\D/g, "").startsWith("00");
};

// `phoneId` : numéro expéditeur. Par défaut le numéro principal (notifications
// de transactions) ; la prospection passe le numéro qui lui est réservé
// (WHATSAPP_PROSPECTION_PHONE_ID, 20/12/2026) pour ne jamais exposer le principal.
export async function sendWhatsApp({ to, template, components = [], language = "fr", text, pays, phoneId: expediteur }) {
  const token   = process.env.WHATSAPP_TOKEN;
  const phoneId = expediteur || process.env.WHATSAPP_PHONE_ID;

  if (!token || !phoneId) {
    logger.warn("[WhatsAppChannel] Credentials absents — message ignoré", { to });
    return { sent: false, provider: "whatsapp_api", reason: "not_configured" };
  }

  try {
    const { default: fetch } = await import("node-fetch").catch(() => ({ default: globalThis.fetch }));

    let body;
    if (template) {
      body = {
        messaging_product: "whatsapp",
        to:   numeroWhatsApp(to, pays),
        type: "template",
        template: {
          name: template,
          language: { code: language === "fr" ? "fr" : "en_US" },
          ...(components.length ? { components } : {}),
        },
      };
    } else if (text) {
      body = {
        messaging_product: "whatsapp",
        to:   numeroWhatsApp(to, pays),
        type: "text",
        text: { body: text, preview_url: false },
      };
    } else {
      throw new Error("WhatsApp: template ou text requis");
    }

    const res = await fetch(`https://graph.facebook.com/${graphVersion()}/${phoneId}/messages`, {
      method:  "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body:    JSON.stringify(body),
    
    signal: AbortSignal.timeout(OUTBOUND_TIMEOUT_MS),
  });

    const json = await res.json();
    if (!res.ok) throw Object.assign(new Error(json.error?.message || "WhatsApp API error"), { code: json.error?.code ?? null });

    logger.info("[WhatsAppChannel] Envoyé", { to, template: template || "text" });
    return { sent: true, provider: "whatsapp_api", messageId: json.messages?.[0]?.id };
  } catch (err) {
    logger.error("[WhatsAppChannel] Erreur", { error: err.message, to });
    return { sent: false, provider: "whatsapp_api", error: err.message, code: err.code ?? null };
  }
}

export function isAvailable() {
  return !!(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID);
}
