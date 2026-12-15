// Assistant VIT AUTO — réponse et accueil à partir du contexte (2026-12-15).
// Fonctions pures : tout ce qui vient du compte (rôle, page, identité,
// dossier, réservations, demandes) arrive dans `ctx`, voir useContexteAssistant.
import { analyser, meilleureIntention, texte } from "./moteur";
import { INTENTIONS, LIBELLES, LIENS, STATUTS_RESERVATION } from "./connaissances";

const L = (fr, en, ar, es, zh) => ({ fr, en, ar, es, zh });

function resoudre(intention, ctx) {
  const lang = ctx.lang || "fr";
  if (typeof intention.reponse === "function") {
    const r = intention.reponse(ctx);
    return { texte: r.texte, liens: r.liens || [] };
  }
  return { texte: texte(intention.reponse, lang), liens: intention.liens || [] };
}

export function repondre(message, ctx = {}) {
  const lang = ctx.lang || "fr";
  const politesse = analyser(message);
  if (politesse === "salutation") return { texte: texte(LIBELLES.salutation, lang), liens: [], intention: "salutation" };
  if (politesse === "remerciement") return { texte: texte(LIBELLES.remerciement, lang), liens: [], intention: "remerciement" };

  const it = meilleureIntention(message, INTENTIONS, ctx);
  if (!it) return { texte: texte(LIBELLES.incompris, lang), liens: [], proposerHumain: true, intention: null };
  if (it.action === "humain") return { texte: "", liens: [], action: "humain", intention: it.id };
  return { ...resoudre(it, ctx), proposerHumain: !!it.proposerHumain, intention: it.id };
}

// Réponse à un bouton de suggestion : l'intention est connue, pas d'analyse.
export function repondreIntention(id, ctx = {}) {
  const it = INTENTIONS.find((i) => i.id === id);
  if (!it) return repondre("", ctx);
  if (it.action === "humain") return { texte: "", liens: [], action: "humain", intention: it.id };
  return { ...resoudre(it, ctx), proposerHumain: !!it.proposerHumain, intention: it.id };
}

// Message d'ouverture : salutation + ce qui bloque ou attend, avec le lien utile.
export function accueil(ctx = {}) {
  const lang = ctx.lang || "fr";
  const prenom = ctx.prenom ? ` ${ctx.prenom}` : "";
  const lignes = [texte(L(
    "Bonjour{p} ! Je suis l'assistant VIT AUTO. Choisissez une question ci-dessous ou écrivez la vôtre.",
    "Hello{p}! I'm the VIT AUTO assistant. Pick a question below or type your own.",
    "مرحباً{p}! أنا مساعد VIT AUTO. اختر سؤالاً أدناه أو اكتب سؤالك.",
    "¡Hola{p}! Soy el asistente de VIT AUTO. Elige una pregunta abajo o escribe la tuya.",
    "您好{p}！我是 VIT AUTO 助手。请选择下方问题或直接输入。"), lang, { p: prenom })];
  const liens = [];

  if (ctx.role === "partenaire") {
    const manquants = (ctx.validation?.manquants || []).length;
    if (ctx.identite !== "VERIFIE") {
      lignes.push(texte(L(
        "⚠ Votre identité n'est pas encore vérifiée : vous ne pouvez pas publier tant qu'elle ne l'est pas.",
        "⚠ Your identity is not verified yet: you can't publish until it is.",
        "⚠ لم يتم التحقق من هويتك بعد: لا يمكنك النشر قبل ذلك.",
        "⚠ Tu identidad aún no está verificada: no puedes publicar hasta que lo esté.",
        "⚠ 您的身份尚未验证：验证完成前无法发布。"), lang));
      liens.push(LIENS.kyc);
    } else if (manquants) {
      lignes.push(texte(L(
        "⚠ {n} pièce(s) restent demandées pour votre activité.",
        "⚠ {n} document(s) are still requested for your activity.",
        "⚠ لا يزال {n} مستند(ات) مطلوباً لنشاطك.",
        "⚠ Aún se piden {n} documento(s) para tu actividad.",
        "⚠ 您的业务还需提交 {n} 份文件。"), lang, { n: manquants }));
      liens.push(LIENS.dossier);
    }
    if (ctx.demandesEnAttente) {
      lignes.push(texte(L(
        "📩 {n} demande(s) attendent votre réponse.",
        "📩 {n} request(s) are waiting for your reply.",
        "📩 {n} طلب(ات) في انتظار ردك.",
        "📩 {n} solicitud(es) esperan tu respuesta.",
        "📩 {n} 个请求等待您回复。"), lang, { n: ctx.demandesEnAttente }));
      liens.push(LIENS.commandes);
    }
  }

  if (ctx.role === "client") {
    const aValider = (ctx.reservations || []).find((b) => b.status === "waiting_client_validation");
    const enAttente = (ctx.reservations || []).find((b) => b.status === "pending");
    const r = aValider || enAttente;
    if (r) {
      lignes.push(texte(L(
        "📌 Votre réservation « {t} » est {s}.",
        "📌 Your booking “{t}” is {s}.",
        "📌 حجزك «{t}»: {s}.",
        "📌 Tu reserva «{t}» está {s}.",
        "📌 您的预订「{t}」：{s}。"), lang, { t: r.titre || "—", s: texte(STATUTS_RESERVATION[r.status], lang) }));
      liens.push(LIENS.tableau);
    }
  }

  return { texte: lignes.join("\n"), liens };
}
