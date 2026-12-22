import { baseEmail } from "../shared/base.js";
import { greeting, signature, escapeHtml, btn } from "../shared/components.js";

// Filet de sécurité (Booking Engine, 2026-09) : toute notification interne/push
// (Notification.post("save"), voir server/models/Notification.js) déclenche
// aussi cet email générique, sauf `skipEmail:true` — garantit qu'un événement
// qui ne serait sinon visible qu'en push/in-app atteint toujours le client par
// email tant que le canal push n'est pas pleinement fiable en production.
//
// `boutons` (lot D3, 22/12/2026) : actions directes, ex. Accepter / Refuser une
// réservation — liens signés vers une page de confirmation (jamais d'action au
// chargement), voir services/reponseParEmail.js. Seuls les liens du site sont
// acceptés.
function actions(boutons) {
  const base = (process.env.APP_URL || "https://vit-auto.com").replace(/\/$/, "");
  const surs = (boutons || []).filter((b) => b?.libelle && typeof b.url === "string" && b.url.startsWith(`${base}/`));
  if (!surs.length) return "";
  return `<div>${surs.map((b) => btn(escapeHtml(b.libelle), b.url, b.style === "principal" ? "success" : "dark")).join("")}</div>
    <p style="font-size:12px;color:#64748b;margin:0 0 16px">Chaque bouton ouvre une page où vous confirmez votre réponse.</p>`;
}

export function genericNotificationTemplate({ firstName, titre, message, lien, boutons }, trackingPixel = "") {
  const safeTitre   = escapeHtml(titre || "Nouvelle notification");
  const safeMessage = escapeHtml(message || "");
  const safeLien     = lien ? `${process.env.APP_URL || "https://vit-auto.com"}${lien}` : null;

  const body = `
    ${greeting(firstName)}
    <h2 style="font-size:18px;margin:0 0 12px;color:#0f1b3f">${safeTitre}</h2>
    <p style="font-size:14px;color:#1e293b;line-height:1.7;margin:0 0 20px">${safeMessage.replace(/\n/g, "<br>")}</p>
    ${actions(boutons)}
    ${safeLien ? btn("Voir sur VIT AUTO", safeLien, boutons?.length ? "outline" : "primary") : ""}
    ${signature()}
    ${trackingPixel}
  `;

  return baseEmail({ title: safeTitre, preheader: safeMessage.replace(/\s*\n\s*/g, " "), body });
}
