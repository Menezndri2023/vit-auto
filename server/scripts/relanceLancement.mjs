// ═══════════════════════════════════════════════════════════════════════════
// Lancement commercial (2026-11-30) : message aux EXPORTATEURS et aux
// CHAUFFEURS — ce qui a changé pour eux, et quoi faire sur LEURS annonces pour
// trouver des clients. Chaque chiffre est calculé sur leurs données à eux.
//
// E-mail : envoyé par Resend avec --confirm (simulation par défaut — un
// e-mail ne se rattrape pas).
// WhatsApp : les identifiants Meta ne vivent qu'en production, et un premier
// message d'entreprise exige un modèle approuvé. Le script écrit donc, pour
// chaque partenaire, un lien wa.me avec le texte pré-rempli : l'exploitant
// l'ouvre et envoie depuis son WhatsApp, en un clic.
//
//   node scripts/relanceLancement.mjs                       → simulation
//   node scripts/relanceLancement.mjs --confirm             → envoi des e-mails
//   --app-url=https://vit-auto.com   --wa=chemin/liens.md   (fichier des liens)
// ═══════════════════════════════════════════════════════════════════════════
import mongoose from "mongoose";
import fs from "node:fs";
import dotenv from "dotenv";
import User from "../models/User.js";
import Driver from "../models/Driver.js";
import ImportExportListing from "../models/ImportExportListing.js";
import ImportCostConfig from "../models/ImportCostConfig.js";
import { sendEmail } from "../services/communication/channels/EmailChannel.js";
import { baseEmail, BRAND } from "../services/communication/templates/shared/base.js";
import { btn, heroSection, greeting, signature, infoBox, escapeHtml } from "../services/communication/templates/shared/components.js";

dotenv.config();

const CONFIRME = process.argv.includes("--confirm");
const APP_URL = process.argv.find((a) => a.startsWith("--app-url="))?.slice(10) || process.env.APP_URL || "https://vit-auto.com";
const FICHIER_WA = process.argv.find((a) => a.startsWith("--wa="))?.slice(5) || null;
// Voir notifyExporters.js : un bouton vers localhost est mort chez le destinataire.
if (CONFIRME && /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])/i.test(APP_URL)) {
  console.error(`⛔ APP_URL = ${APP_URL} : relancez avec --app-url=https://vit-auto.com`); process.exit(1);
}
// Le gabarit (pied de page, liens) lit APP_URL : on l'aligne sur l'URL retenue.
process.env.APP_URL = APP_URL;

const ANNEE = new Date().getFullYear();
const li = (titre, texte) => `<li style="margin:0 0 12px"><strong>${titre}</strong><br><span style="color:${BRAND.muted}">${texte}</span></li>`;
const liste = (items) => `<ul style="padding-left:18px;margin:8px 0 16px">${items.join("")}</ul>`;
const fmt = (n) => Number(n).toLocaleString("fr-FR");

// Numéro WhatsApp international, chiffres seuls ; un 06/07 marocain sans
// indicatif reçoit le 212.
function numeroWa(brut, pays) {
  let n = String(brut || "").replace(/\D/g, "");
  if (n.startsWith("00")) n = n.slice(2);
  if (/^0[5-7]\d{8}$/.test(n) && (pays === "MA" || !pays)) n = "212" + n.slice(1);
  return n.length >= 9 ? n : null;
}
const lienWa = (num, texte) => (num ? `https://wa.me/${num}?text=${encodeURIComponent(texte)}` : null);

// ── Exportateurs ─────────────────────────────────────────────────────────────
async function messagesExportateurs() {
  const cfgMaroc = await ImportCostConfig.findOne({ country: /^maroc$/i, active: true }).select("maxVehicleAgeYears").lean();
  const ageMaroc = cfgMaroc?.maxVehicleAgeYears ?? 5;
  const groupes = await ImportExportListing.aggregate([
    { $match: { status: "approved" } },
    { $group: { _id: "$partner", total: { $sum: 1 },
      sansIncoterm: { $sum: { $cond: [{ $in: [{ $ifNull: ["$incoterm", null] }, [null, ""]] }, 1, 0] } },
      sansFret: { $sum: { $cond: [{ $gt: [{ $ifNull: ["$estimatedShippingCost", 0] }, 0] }, 0, 1] } },
      pourMaroc: { $sum: { $cond: [{ $in: ["Maroc", { $ifNull: ["$availableIn", []] }] }, 1, 0] } },
      masquesMaroc: { $sum: { $cond: [{ $and: [{ $in: ["Maroc", { $ifNull: ["$availableIn", []] }] }, { $lt: ["$year", ANNEE - ageMaroc] }] }, 1, 0] } },
      descCourte: { $sum: { $cond: [{ $lt: [{ $strLenCP: { $ifNull: ["$description", ""] } }, 80] }, 1, 0] } },
    } },
  ]);
  const out = [];
  for (const g of groupes) {
    const u = await User.findById(g._id).select("firstName lastName email phone country isTestAccount").lean();
    if (!u || u.isTestAccount) continue;
    // Prix en dirhams pour un véhicule chinois : très probablement des dollars.
    const deviseDouteuse = await ImportExportListing.find({ partner: g._id, status: "approved", currency: "MAD", sourceCountry: { $nin: ["Maroc", "MA"] } })
      .select("title price").lean();
    const recentsMaroc = g.pourMaroc - g.masquesMaroc;
    const nom = `${u.firstName || ""} ${u.lastName || ""}`.trim();
    const lien = `${APP_URL}/importer-dashboard`;

    const nouveautes = [
      li("Exchange rates updated every day / Taux de change mis à jour chaque jour",
        "Vos prix en CNY, EUR ou USD sont convertis au taux du marché du jour pour l'acheteur marocain ou ivoirien — fini les écarts de 5 à 10 %."),
      li(`Moroccan buyers only see what they may import / Le Maroc n'importe que des véhicules de ${ageMaroc} ans au plus`,
        `${g.masquesMaroc} de vos ${g.pourMaroc} annonces proposées au Maroc ont plus de ${ageMaroc} ans : elles ne sont plus montrées aux acheteurs marocains (elles restent visibles dans les autres pays). ${recentsMaroc} restent visibles au Maroc.`),
      li("No more impossible orders / Plus de demandes impossibles",
        "Une importation interdite par la réglementation du pays de l'acheteur est refusée avant la réservation : vous ne recevez plus de demandes que vous ne pourriez pas honorer."),
      li("Logistics starts automatically / La logistique démarre seule",
        "Dès que vous confirmez le paiement de l'acheteur, un transitaire est désigné dans son pays et l'inspection vous est demandée."),
    ];
    const actions = [];
    if (g.sansIncoterm) actions.push(li(`Declare the Incoterm (FOB, CIF…) — ${g.sansIncoterm}/${g.total} listings without it`,
      "Sans Incoterm, l'acheteur ne sait pas ce que votre prix comprend et le coût rendu affiché est majoré par prudence : votre annonce paraît plus chère qu'elle ne l'est. FOB ou CIF suffit."));
    if (g.sansFret) actions.push(li(`Add an estimated shipping cost — ${g.sansFret} listings without it`,
      "Un fret estimé (même approximatif) permet d'afficher un prix « livré au port » crédible : c'est le chiffre que l'acheteur compare."));
    if (deviseDouteuse.length) actions.push(li("Check the currency of these listings / Vérifiez la devise",
      `${deviseDouteuse.map((x) => `« ${escapeHtml(String(x.title).slice(0, 40))} » : ${fmt(x.price)} MAD`).join(" ; ")}. Si ces montants sont en dollars, corrigez la devise : en dirhams, ils paraissent dix fois moins chers.`));
    if (recentsMaroc < 40) actions.push(li(`Publish more vehicles under ${ageMaroc} years for Morocco`,
      `Seules ${recentsMaroc} annonces sont importables au Maroc, notre premier marché. Les véhicules de ${ANNEE - ageMaroc} et plus récents sont ceux que les acheteurs marocains peuvent commander.`));
    if (g.descCourte) actions.push(li(`Complete ${g.descCourte} short descriptions`,
      "Kilométrage, état, options, historique : une description de 3 à 5 lignes rassure et réduit les questions avant achat."));
    actions.push(li("Reply within the hour / Répondez dans l'heure",
      "Un acheteur qui écrit à trois vendeurs choisit le premier qui répond. Activez les notifications de l'application VIT AUTO."));

    const sujet = `VIT AUTO — ${g.total} annonces : nouveautés et ${actions.length} actions pour vendre plus`;
    const html = baseEmail({ title: sujet, preheader: "Taux du jour, filtre par âge légal, logistique automatique — et ce qui fera vendre vos annonces.", country: u.country, body: `
      ${heroSection("Nouveautés pour vos annonces", "What's new on VIT AUTO — and how to get more buyers", "🚢")}
      ${greeting(u.firstName || nom || "Partenaire")}
      <p style="margin:0 0 12px">VIT AUTO passe à sa phase de commercialisation, le Maroc en premier. Voici ce qui change pour vos <strong>${g.total} annonces</strong>, et ce qui les fera vendre.</p>
      <h3 style="margin:18px 0 6px;font-size:16px">Ce qui a changé / What changed</h3>${liste(nouveautes)}
      <h3 style="margin:18px 0 6px;font-size:16px">À faire pour trouver des acheteurs / To do</h3>${liste(actions)}
      ${infoBox("Questions ? Reply to this e-mail or write to us on WhatsApp — we answer 7 days a week.", "neutral")}
      ${btn("Open my listings / Ouvrir mes annonces", lien, "dark")}
      ${signature()}` });
    const texteWa = [
      `Bonjour ${u.firstName || ""}, c'est VIT AUTO.`,
      `Nouveautés : taux de change mis à jour chaque jour ; au Maroc, seuls les véhicules de ${ageMaroc} ans max sont montrés (${g.masquesMaroc} de vos annonces ne le sont plus là-bas) ; logistique lancée dès votre confirmation de paiement.`,
      `Pour vendre plus : ${g.sansIncoterm ? `indiquez l'Incoterm (FOB/CIF) sur vos ${g.sansIncoterm} annonces` : ""}${g.sansFret ? `, un fret estimé` : ""}${deviseDouteuse.length ? `, et vérifiez la devise de ${deviseDouteuse.length} annonces affichées en MAD` : ""}.`,
      `Détails envoyés par e-mail. Vos annonces : ${lien}`,
    ].join("\n");
    out.push({ type: "exportateur", nom, email: u.email, sujet, html, wa: lienWa(numeroWa(u.phone, u.country), texteWa), texteWa,
      resume: { annonces: g.total, sansIncoterm: g.sansIncoterm, sansFret: g.sansFret, masquesMaroc: g.masquesMaroc, recentsMaroc, deviseDouteuse: deviseDouteuse.length } });
  }
  return out;
}

// ── Chauffeurs ───────────────────────────────────────────────────────────────
async function messagesChauffeurs() {
  const profils = await Driver.find({ status: "approved", demo: { $ne: true } }).lean();
  const parProprio = new Map();
  for (const d of profils) {
    const k = String(d.owner);
    if (!parProprio.has(k)) parProprio.set(k, []);
    parProprio.get(k).push(d);
  }
  const out = [];
  for (const [ownerId, ds] of parProprio) {
    const u = await User.findById(ownerId).select("firstName lastName email phone country isTestAccount").lean();
    if (!u || u.isTestAccount) continue;
    const constats = ds.map((d) => {
      const tarifs = [["jour", d.tarif], ["demi-journée", d.tarifDemiJournee], ["heure", d.tarifHeure], ["mois", d.tarifMois]].filter(([, v]) => Number(v) > 0);
      const nomProfil = `${d.firstName} ${d.lastName}`;
      const points = [];
      if (!tarifs.length && !d.forfaitTransfert?.actif) points.push("<strong>aucun prix</strong> : aucun client ne peut réserver ce profil. Ajoutez au moins un tarif ou un transfert à prix fixe.");
      else if (u.country === "MA" && (!d.priceEntryCurrency || d.priceEntryCurrency === "USD")) {
        points.push(`vos prix (${tarifs.map(([k, v]) => `${fmt(v)} $/${k}`).join(", ")}) sont saisis en dollars : saisissez-les en dirhams, la devise de vos clients — le montant affiché sera exactement le vôtre.`);
      }
      if (u.country === "MA" && /c[oô]te d.?iv/i.test(d.zone || "")) points.push(`la zone indique « ${escapeHtml(d.zone)} » alors que le profil est au Maroc : corrigez-la (ex. « Casablanca et environs »).`);
      if (!d.forfaitTransfert?.actif) points.push("ajoutez un <strong>transfert aéroport à prix fixe</strong> (ex. Aéroport Mohammed V ↔ Casablanca) : c'est la demande n° 1 des voyageurs.");
      return { nomProfil, points };
    });
    const nouveautes = [
      li("Transfert à prix fixe", "Aéroport, gare, hôtel : vous fixez un prix par trajet, le client réserve un aller simple ou un aller-retour sans calculer d'heures."),
      li("Zones de déplacement visibles", "Vos suppléments par zone (ex. Marrakech, Rabat) sont maintenant proposés au client au moment de réserver et ajoutés au total."),
      li("Badge « Répond vite »", "Votre délai de réponse médian s'affiche sur votre profil dès 3 demandes traitées. Moins d'une heure = badge vert, mis en avant."),
      li("Suivi GPS de votre trajet", "Mission « en route » : partagez votre position d'un bouton ; le client voit la carte et votre heure d'arrivée. Elle s'efface à votre arrivée."),
      li("Avis clients automatiques", "Après chaque mission terminée, le client est invité à noter votre service : les avis font monter votre profil."),
    ];
    const sujet = "VIT AUTO — Nouveautés chauffeurs : transfert à prix fixe, badge « Répond vite », suivi GPS";
    const lien = `${APP_URL}/vendor/dashboard`;
    const html = baseEmail({ title: sujet, preheader: "Ce qui change pour votre profil chauffeur, et ce qu'il faut compléter.", country: u.country, body: `
      ${heroSection("Nouveautés pour les chauffeurs", "Plus de réservations, moins d'allers-retours", "🧑‍✈️")}
      ${greeting(u.firstName || "Chauffeur")}
      <p style="margin:0 0 12px">VIT AUTO lance sa commercialisation au Maroc. Voici ce qui change pour vous :</p>
      ${liste(nouveautes)}
      <h3 style="margin:18px 0 6px;font-size:16px">Vos profils : à compléter</h3>
      ${liste(constats.map((c) => li(escapeHtml(c.nomProfil), c.points.join("<br>") || "Rien à corriger — pensez au transfert à prix fixe.")))}
      ${infoBox("Conseil : répondez à chaque demande dans l'heure, ajoutez une photo nette et vos langues parlées. Un profil complet reçoit nettement plus de demandes.", "info")}
      ${btn("Mettre à jour mon profil", lien, "dark")}
      ${signature()}` });
    const sansPrix = constats.filter((c) => c.points.some((p) => p.includes("aucun prix"))).length;
    const texteWa = [
      `Bonjour ${u.firstName || ""}, c'est VIT AUTO.`,
      "Nouveau pour les chauffeurs : transfert à prix fixe (aéroport ↔ ville), zones visibles par le client, badge « Répond vite », suivi GPS de votre trajet, avis clients automatiques.",
      sansPrix ? `⚠️ ${sansPrix} de vos profils n'a aucun prix : personne ne peut le réserver.` : "",
      "Pensez à saisir vos prix en dirhams et à ajouter un transfert aéroport.",
      `Votre espace : ${lien}`,
    ].filter(Boolean).join("\n");
    out.push({ type: "chauffeur", nom: `${u.firstName || ""} ${u.lastName || ""}`.trim(), email: u.email, sujet, html, wa: lienWa(numeroWa(u.phone, u.country), texteWa), texteWa,
      resume: { profils: ds.length, constats: constats.map((c) => `${c.nomProfil} : ${c.points.length} point(s)`) } });
  }
  return out;
}

async function main() {
  await mongoose.connect(process.env.MONGO_URI || process.env.MONGODB_URI);
  console.log(CONFIRME ? "\n⚡ ENVOI RÉEL DES E-MAILS" : "\n🔍 SIMULATION — aucun e-mail envoyé (ajouter --confirm)");
  const messages = [...await messagesExportateurs(), ...await messagesChauffeurs()];
  const wa = [];
  for (const m of messages) {
    console.log(`\n── [${m.type}] ${m.nom} <${m.email || "sans e-mail"}>\n   objet : ${m.sujet}\n   ${JSON.stringify(m.resume)}`);
    wa.push(`## ${m.type} — ${m.nom}\n\n${m.wa ? `[Ouvrir WhatsApp avec le message](${m.wa})` : "Numéro inutilisable"}\n\n\`\`\`\n${m.texteWa}\n\`\`\`\n`);
    if (CONFIRME && m.email) {
      const r = await sendEmail({ to: m.email, subject: m.sujet, html: m.html, text: m.texteWa });
      console.log(r?.success === false ? `   ❌ échec : ${r.error}` : "   ✅ e-mail envoyé");
    }
  }
  if (FICHIER_WA) { fs.writeFileSync(FICHIER_WA, `# Messages WhatsApp à envoyer\n\n${wa.join("\n")}`); console.log(`\nLiens WhatsApp : ${FICHIER_WA}`); }
  await mongoose.disconnect();
}

main().catch((e) => { console.error("Échec :", e.message); process.exit(1); });
