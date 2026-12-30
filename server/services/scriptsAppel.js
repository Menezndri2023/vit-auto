import { MESSAGES_METIERS, siteUrl } from "./campagneRecrutement.js";
import { faitsOfficiels, paragraphe } from "./reponsesProspects.js";

// Scripts d'appel du CRM (30/12/2026, exploitant : « des scripts et speech
// complets pour les différentes tâches : premiers contacts, À contacter et les
// relances »).
//
// Trois scripts, composés pour UNE fiche au moment de l'appel :
//   - a_froid          : jamais contacté, aucun message reçu (onglet « À contacter ») ;
//   - premier_contact  : a reçu l'e-mail ou le WhatsApp de la campagne, jamais eu au téléphone ;
//   - relance          : déjà eu un échange (statut au-delà de « Prospect », ou réponse reçue).
//
// Règles : les arguments du métier sont ceux des textes VALIDÉS de la campagne
// (MESSAGES_METIERS) ; tout chiffre (commission, fin de l'offre, prix de
// l'Espace Pro, délais) vient des paragraphes officiels lus au moment de
// l'appel (reponsesProspects.paragraphe) — aucun n'est écrit ici. Jamais de
// promesse de volume de clients.

export const TYPES_SCRIPT = ["a_froid", "premier_contact", "relance"];
export const LIBELLES_SCRIPT = {
  a_froid: "Premier appel (à froid)",
  premier_contact: "Premier contact après le message",
  relance: "Relance",
};

const SANS_REPONSE = /^Appel sans réponse/i;
const fmtJour = (d) => new Date(d).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Casablanca" });
const minuscule = (t) => (t ? t.charAt(0).toLowerCase() + t.slice(1) : t);

// Questions de découverte : savoir à qui on parle avant de présenter.
const DECOUVERTE = {
  "Location de voitures": [
    "Combien de véhicules avez-vous dans votre flotte en ce moment ?",
    "Aujourd'hui, comment vos clients vous trouvent-ils : Google, Instagram, bouche-à-oreille, hôtels ?",
    "Livrez-vous les véhicules, à l'aéroport par exemple ?",
    "Quelle est votre période la plus calme dans l'année ?",
  ],
  "Pièces détachées": [
    "Vendez-vous du neuf, de l'occasion, ou les deux ?",
    "Pour quelles marques surtout ?",
    "Expédiez-vous dans d'autres villes ?",
    "Aujourd'hui, comment les clients vous demandent-ils une pièce : téléphone, WhatsApp, au comptoir ?",
  ],
  "Chauffeur privé": [
    "Travaillez-vous seul ou avec plusieurs chauffeurs ?",
    "Faites-vous surtout des transferts aéroport, des journées ou des circuits ?",
    "Quelles villes ou quelles zones couvrez-vous ?",
    "D'où viennent vos clients aujourd'hui : hôtels, agences, bouche-à-oreille ?",
  ],
  "Loisirs": [
    "Quelles activités proposez-vous : quad, buggy, jet-ski, autre ?",
    "Quels sont vos horaires, et combien de départs par jour ?",
    "Aujourd'hui, comment les clients réservent-ils : riads, agences, WhatsApp ?",
    "Dans quelles langues accueillez-vous les clients ?",
  ],
  "Vente de véhicules": [
    "Combien de véhicules avez-vous en stock en ce moment ?",
    "Plutôt du neuf, de l'occasion, des véhicules importés ?",
    "Aujourd'hui, comment les acheteurs vous contactent-ils ?",
    "Proposez-vous des essais avant l'achat ?",
  ],
};
const DECOUVERTE_DEFAUT = [
  "En quelques mots, quelle est votre activité ?",
  "Aujourd'hui, comment vos clients vous trouvent-ils ?",
  "Qu'est-ce qui vous aiderait le plus à avoir plus de clients ?",
];

// Avantages du métier, dits à l'oral : « gain » + « suite » des textes validés.
const avantagesOraux = (m) => m.avantages.map(([gain, suite]) => `${gain}${suite}`.replace(/\s+/g, " ").trim());

/** Script conseillé pour la fiche, d'après ce qui s'est déjà passé. */
export function typeConseille(fiche) {
  const c = fiche.campagne || {};
  const aRepondu = !!(c.emailReponseAt || c.whatsappReponseAt);
  if ((fiche.statut && fiche.statut !== "LEAD") || aRepondu) return "relance";
  if (c.envoi1At || c.whatsappAt) return "premier_contact";
  return "a_froid";
}

// Ce qu'il faut avoir en tête avant de composer le numéro.
function contexte(fiche) {
  const c = fiche.campagne || {};
  const lignes = [];
  if (fiche.avisGoogle) lignes.push(`${fiche.avisGoogle} avis Google${fiche.noteGoogle ? ` (note ${String(fiche.noteGoogle).replace(".", ",")})` : ""} : c'est un argument, il est bien noté.`);
  if (c.envoi1At) lignes.push(`E-mail de présentation envoyé le ${fmtJour(c.envoi1At)}${c.envoi2At ? `, relance e-mail le ${fmtJour(c.envoi2At)}` : ""}.`);
  if (c.whatsappAt) lignes.push(`Message WhatsApp de présentation envoyé le ${fmtJour(c.whatsappAt)}.`);
  if (c.emailReponseAt) lignes.push(`Le prospect a répondu par e-mail le ${fmtJour(c.emailReponseAt)} : relisez sa réponse avant d'appeler.`);
  if (c.whatsappReponseAt) lignes.push(`Le prospect a écrit sur WhatsApp le ${fmtJour(c.whatsappReponseAt)} : ouvrez la conversation avant d'appeler.`);
  const echanges = fiche.echanges || [];
  const manques = echanges.filter((e) => SANS_REPONSE.test(e.resume || "")).length;
  if (manques) lignes.push(`${manques} appel${manques > 1 ? "s" : ""} sans réponse déjà noté${manques > 1 ? "s" : ""}${manques >= 3 ? " : essayez un autre moment de la journée, ou laissez un message vocal puis écrivez sur WhatsApp." : "."}`);
  const dernier = [...echanges].reverse().find((e) => !SANS_REPONSE.test(e.resume || "") && e.sens !== "sortant");
  if (dernier) lignes.push(`Dernier échange (${fmtJour(dernier.date)}) : ${String(dernier.resume).slice(0, 300)}`);
  if (!lignes.length) lignes.push("Aucun contact jusqu'ici : le prospect ne connaît pas VIT AUTO.");
  return lignes;
}

function objections(fiche, faits, lien) {
  const officiel = (s) => paragraphe(s, faits, lien);
  const liste = [
    { question: "« Je n'ai pas le temps. »", reponse: "Je comprends, je serai bref : deux minutes suffisent pour savoir si cela vous intéresse. Sinon, quel moment vous arrange pour que je vous rappelle ? (Notez le créneau et programmez le rappel.)" },
    { question: "« Combien ça coûte ? »", reponse: officiel("commission") },
    { question: "« Comment suis-je payé ? »", reponse: officiel("paiement") },
    { question: "« Combien de clients allez-vous m'apporter ? »", reponse: "Je ne vais pas vous promettre un chiffre : la plateforme se lance au Maroc. Ce que je peux vous dire : les premiers inscrits de votre ville sont les premiers visibles, et la commission n'est due que sur ce que la plateforme vous apporte réellement." },
    { question: "« J'ai déjà assez de clients » / « Je suis déjà sur d'autres sites. »", reponse: "Tant mieux, c'est que vous travaillez bien. VIT AUTO vient en plus : vous gardez vos clients actuels et vos autres canaux. Seuls les clients venus par VIT AUTO passent par la plateforme." },
    { question: "« Je ne connais pas VIT AUTO, c'est sérieux ? »", reponse: "C'est normal de poser la question. VIT AUTO est édité par une société marocaine, VGTG SARLAU. Vous pouvez regarder le site vit-auto.com pendant qu'on parle. Chaque partenaire fait vérifier son identité, et vous gardez la main sur vos prix, vos conditions et l'acceptation de chaque demande." },
    { question: "« Et après les 12 mois ? »", reponse: officiel("apres12mois") },
    { question: "« Et si un client annule ou pose problème ? »", reponse: officiel("annulation") },
    { question: "« En combien de temps dois-je répondre à une demande ? »", reponse: officiel("delai") },
    { question: "« Envoyez-moi plutôt un e-mail. »", reponse: "Avec plaisir. Quelle est la bonne adresse ? Je vous envoie le lien et un résumé tout de suite, et je vous rappelle dans deux jours pour répondre à vos questions. D'accord ? (Ajoutez l'adresse à la fiche.)" },
    { question: "« Je dois en parler à mon associé / au gérant. »", reponse: "Bien sûr. Quand pourrez-vous en parler ? Je vous envoie le lien et le résumé sur WhatsApp pour que vous puissiez le lui montrer, et je vous rappelle après. Pouvez-vous me donner son nom ?" },
    { question: "« Ne m'appelez plus. »", reponse: "Bien sûr, je note que vous ne souhaitez plus être contacté. Je vous souhaite une bonne journée. (Compte rendu : statut « Abandonné », motif « Ne souhaite plus être contacté ». Ne jamais rappeler.)" },
  ];
  if (["Chauffeur privé", "Location de voitures"].includes(fiche.secteur)) {
    liste.splice(7, 0, { question: "« Nous sommes une société, avec plusieurs chauffeurs ou véhicules. »", reponse: officiel("societe") });
  }
  return liste.filter((o) => o.reponse);
}

/**
 * Script complet d'un appel pour une fiche.
 * `appelant` : prénom de la personne qui appelle (compte administrateur).
 */
export async function composerScript(fiche, { type, appelant = "", maintenant = new Date() } = {}) {
  const conseille = typeConseille(fiche);
  const choisi = TYPES_SCRIPT.includes(type) ? type : conseille;
  const m = MESSAGES_METIERS[fiche.secteur] || null;
  const faits = await faitsOfficiels(fiche.secteur, maintenant);
  const lien = `${siteUrl()}/partenaires?${new URLSearchParams({ utm_source: "telephone", utm_medium: "prospection", utm_campaign: "appel", utm_content: choisi })}`;
  const moi = appelant ? appelant : "[votre prénom]";
  const ent = fiche.entreprise || "votre entreprise";
  const ville = fiche.ville || "votre ville";
  const interlocuteur = fiche.contactNom
    ? `Bonjour, je suis bien avec ${fiche.contactNom} ?`
    : `Bonjour, je suis bien chez ${ent} ? Je souhaiterais parler au responsable, s'il vous plaît.`;
  const presentation = `Je m'appelle ${moi}, je vous appelle de VIT AUTO.`;
  const plateforme = m ? m.plateforme : "VIT AUTO est une plateforme marocaine de mise en relation automobile : location, vente, pièces, chauffeurs et loisirs.";
  const offre = paragraphe("fondateur", faits, lien);
  const bref = m ? m.bref(ent, ville).replace(/^En bref : /, "") : "une page gratuite à votre nom et des demandes reçues directement";
  const qui = m ? m.qui(ent, ville) : `${ent} est bien connu à ${ville}`;
  const etapes = [];

  if (choisi === "a_froid") {
    etapes.push(
      { titre: "1. Ouverture (10 secondes)", repliques: [interlocuteur, `${presentation} Je vous appelle parce que ${qui}. Vous avez deux minutes ?`], conseil: "Souriez en parlant, cela s'entend. Si la personne n'est pas disponible : « Quand puis-je vous rappeler ? » — notez le créneau et reportez la tâche." },
      { titre: "2. Découverte : faire parler le prospect", repliques: DECOUVERTE[fiche.secteur] || DECOUVERTE_DEFAUT, conseil: "Posez deux ou trois questions, pas toutes. Écoutez et notez : ses réponses donnent l'argument à mettre en avant." },
      { titre: "3. Présentation de VIT AUTO", repliques: [plateforme, "Concrètement, pour vous :", ...avantagesOraux(m || { avantages: [] })], conseil: "Reliez chaque avantage à ce qu'il vient de dire (« Vous m'avez dit que vos clients viennent surtout d'Instagram : votre vitrine a un lien à partager… »)." },
    );
  } else if (choisi === "premier_contact") {
    etapes.push(
      { titre: "1. Ouverture : rappeler le message reçu", repliques: [interlocuteur, `${presentation} Je vous ai envoyé un message il y a quelques jours au sujet de ${ent} sur VIT AUTO. Avez-vous eu l'occasion de le voir ?`], conseil: "S'il ne l'a pas vu, pas de problème : « Je vous résume en une minute. » Ne lui reprochez jamais de ne pas avoir répondu." },
      { titre: "2. Résumé en une minute", repliques: [plateforme, `En bref : ${bref}.`], conseil: "S'il a déjà lu le message, passez directement à la découverte." },
      { titre: "3. Découverte", repliques: DECOUVERTE[fiche.secteur] || DECOUVERTE_DEFAUT, conseil: "Deux ou trois questions suffisent. Ses réponses vous disent quel avantage mettre en avant." },
      { titre: "4. Les avantages qui comptent pour lui", repliques: avantagesOraux(m || { avantages: [] }), conseil: "Choisissez les deux avantages qui répondent à ce qu'il vient de dire, pas toute la liste." },
    );
  } else {
    const dernier = [...(fiche.echanges || [])].reverse().find((e) => !SANS_REPONSE.test(e.resume || "") && e.sens !== "sortant");
    const rappel = dernier ? `Nous nous étions parlé ${fmtJour(dernier.date)}.` : "Nous avions échangé récemment au sujet de VIT AUTO.";
    const parStatut = {
      INSCRIT: { obj: "Aider à mettre en ligne la première annonce.", q: ["Avez-vous pu vous connecter à votre espace ?", "Qu'est-ce qui vous manque pour publier votre première annonce ? Je peux le faire avec vous maintenant."] },
      NEGOCIATION: { obj: "Lever le dernier frein et conclure l'inscription.", q: ["La dernière fois, il vous restait une question. Est-ce qu'elle est toujours d'actualité ?", "Qu'est-ce qui vous ferait dire oui aujourd'hui ?"] },
      QUALIFIE: { obj: "Faire l'inscription ensemble, pendant l'appel.", q: ["Vous étiez intéressé : on peut faire l'inscription ensemble maintenant, cela prend une dizaine de minutes. Vous avez votre pièce d'identité sous la main ?"] },
      INTERESSE: { obj: "Faire l'inscription ensemble, pendant l'appel.", q: ["Vous m'aviez dit que cela vous intéressait. Avez-vous pu regarder le lien ?", "Voulez-vous qu'on fasse l'inscription ensemble maintenant ? Cela prend une dizaine de minutes."] },
    }[fiche.statut] || { obj: "Savoir où il en est et obtenir une décision.", q: ["Avez-vous pu regarder le message et le lien que je vous ai envoyés ?", "Qu'en avez-vous pensé ? Avez-vous des questions ?"] };
    etapes.push(
      { titre: "1. Ouverture : reprendre où on s'était arrêté", repliques: [interlocuteur, `${presentation} ${rappel} Je vous rappelle comme convenu.`], conseil: `Objectif de cet appel : ${minuscule(parStatut.obj)} Relisez le dernier échange avant d'appeler.` },
      { titre: "2. Où en est-il ?", repliques: parStatut.q, conseil: "Laissez-le parler. S'il hésite, demandez « Qu'est-ce qui vous fait hésiter ? » puis répondez avec la liste des objections ci-dessous." },
      { titre: "3. Rappeler l'essentiel", repliques: [`En bref : ${bref}.`], conseil: "Une phrase, pas plus : il connaît déjà VIT AUTO." },
    );
  }

  const n = etapes.length + 1;
  etapes.push(
    { titre: `${n}. L'offre Partenaire Fondateur`, repliques: [offre, "L'inscription est gratuite et sans frais fixes."], conseil: "Dites la date de fin : c'est une vraie raison de s'inscrire maintenant plutôt que plus tard." },
    { titre: `${n + 1}. Conclure : obtenir un engagement`, repliques: [
      "Est-ce que je vous envoie le lien sur WhatsApp, et on fait l'inscription ensemble pendant qu'on est au téléphone ? Cela prend une dizaine de minutes.",
      paragraphe("inscription", faits, "le lien que je vous envoie"),
      "Si ce n'est pas le bon moment : « Quel jour et à quelle heure puis-je vous rappeler pour le faire ensemble ? »",
    ], conseil: "Ne raccrochez jamais sans une suite précise : une inscription, ou un rendez-vous de rappel daté." },
    { titre: `${n + 2}. Fin de l'appel`, repliques: [`Merci pour votre temps. Je vous envoie tout de suite le lien sur WhatsApp. ${fiche.contactNom ? `Bonne journée, ${fiche.contactNom} !` : "Bonne journée !"}`], conseil: "Envoyez le message WhatsApp ci-dessous dans la minute, puis remplissez le compte rendu (bouton « Fait »)." },
  );

  const nom = fiche.contactNom ? ` ${fiche.contactNom}` : "";
  const finOffre = faits.offreOuverte && faits.finOffre
    ? ` L'offre Partenaire Fondateur (Espace Pro offert 12 mois et commission réduite) est ouverte jusqu'au ${new Date(faits.finOffre).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}.`
    : "";
  return {
    type: choisi,
    typeConseille: conseille,
    libelle: LIBELLES_SCRIPT[choisi],
    types: TYPES_SCRIPT.map((t) => ({ type: t, libelle: LIBELLES_SCRIPT[t] })),
    entreprise: ent,
    contexte: contexte(fiche),
    etapes,
    objections: objections(fiche, faits, lien),
    repondeur: `Bonjour${nom}, ici ${moi} de VIT AUTO, la plateforme marocaine de mise en relation automobile. Je vous appelle au sujet de ${ent} : ${bref}. Je vous envoie le lien sur WhatsApp et je vous rappelle dans deux jours. Bonne journée !`,
    whatsapp: `Bonjour${nom}, c'est ${moi} de VIT AUTO, suite à mon appel. Voici le lien pour inscrire ${ent} sur VIT AUTO (gratuit, une dizaine de minutes) : ${lien}${finOffre} Je reste disponible ici si vous avez une question ou si vous voulez qu'on le fasse ensemble.`,
    compteRendu: [
      "Inscrit pendant l'appel → statut « Inscrit » ; prochaine action « Aider à publier la 1re annonce » dans 2 jours.",
      "Intéressé, inscription plus tard → statut « Intéressé » ; prochaine action « Rappeler pour l'inscription » à la date convenue.",
      "Veut réfléchir ou en parler → statut « Contacté » ; prochaine action « Rappeler » dans 3 jours.",
      "Pas joint → bouton « Pas de réponse » (rappel automatique dans 2 jours) ; laissez le message vocal et envoyez le WhatsApp.",
      "Refus ou « ne plus appeler » → statut « Abandonné » avec le motif. Ne jamais rappeler.",
    ],
  };
}
