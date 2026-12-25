import { describe, it, expect, vi, beforeEach } from "vitest";
import { Webhook } from "svix";

// Réponses aux prospects des campagnes de recrutement (23/12/2026) : deux modes
// (validation en un clic / automatique pour les questions courantes), réponses
// faites UNIQUEMENT d'informations officielles, STOP = désinscription sans
// réponse, refus et questions inhabituelles jamais automatiques.
const envois = vi.hoisted(() => ({ appels: [], reponse: null }));
vi.mock("../services/communication/CommunicationService.js", () => ({
  sendViaEmail: vi.fn(async (args) => {
    envois.appels.push(args);
    return envois.reponse ? envois.reponse(args) : { sent: true, messageId: `msg-${envois.appels.length}` };
  }),
}));

const S = await import("../services/reponsesProspects.js");
const { default: PartnerCrm } = await import("../models/PartnerCrm.js");
const { default: ReponseProspect } = await import("../models/ReponseProspect.js");
const { default: EmailOptOut } = await import("../models/EmailOptOut.js");
const { destinataires } = await import("../services/campagneRecrutement.js");
const { resendWebhook } = await import("../controllers/commWebhookController.js");

const recus = new Map();
S._definirLecteur(async (id) => {
  if (!recus.has(id)) throw new Error("inconnu");
  return recus.get(id);
});
let n = 0;
const recu = (from, text, extra = {}) => {
  const id = `recu-${++n}`;
  recus.set(id, { id, from, to: ["contact@vit-auto.com"], subject: "Re: Vos clients sur VIT AUTO", text, html: null, headers: {}, message_id: `<m${n}@exemple.ma>`, created_at: new Date().toISOString(), ...extra });
  return id;
};
const fiche = (email, extra = {}) => PartnerCrm.create({
  entreprise: "Transferts Atlas", ville: "Casablanca", secteur: "Chauffeur privé", pays: "MA",
  contactEmail: email, statut: "CONTACTE", campagne: { envoi1At: new Date(Date.now() - 6 * 86400000) }, ...extra,
});

// Les cinq questions reçues le 22/12/2026 (reformulées).
const CINQ_QUESTIONS = `Bonjour,
Merci pour votre message. Avant de m'inscrire j'ai quelques questions :
1. Quelle est votre commission sur chaque course ?
2. Comment se passe le paiement, le client me paie directement ?
3. Que se passe-t-il en cas d'annulation ou de litige avec un client ?
4. Quels sont les avantages de l'offre fondateur en termes de visibilité ?
5. Et après les 12 mois, que se passe-t-il ?
Cordialement

Le lun. 22 déc. 2026 à 10:00, VIT AUTO <contact@vit-auto.com> a écrit :
> Bonjour, les clients de Casablanca cherchent des chauffeurs... STOP`;

beforeEach(() => { envois.appels.length = 0; envois.reponse = null; });

describe("Réponses prospects — analyse", () => {
  it("reconnaît les cinq questions courantes et ignore l'historique cité (qui contient « STOP »)", () => {
    const texte = S.sansCitation(CINQ_QUESTIONS);
    expect(texte).not.toMatch(/a écrit|STOP/);
    const a = S.analyserMessage({ texte, de: "a@b.ma" });
    expect(a).toMatchObject({ stop: false, refus: false, repondeur: false, nonCouvertes: [], motif: "" });
    expect(a.sujets).toEqual(expect.arrayContaining(["commission", "paiement", "annulation", "fondateur", "apres12mois"]));
  });

  it("STOP, refus, demande d'appel, question inhabituelle, répondeur ; « non-stop » n'est pas un STOP", () => {
    expect(S.analyserMessage({ texte: "Merci de ne plus me contacter." }).stop).toBe(true);
    expect(S.analyserMessage({ texte: "STOP" }).stop).toBe(true);
    expect(S.analyserMessage({ texte: "Je suis disponible non-stop, quelle est la commission ?" }).stop).toBe(false);
    expect(S.analyserMessage({ texte: "Non merci, pas intéressé." })).toMatchObject({ refus: true, motif: expect.stringMatching(/Refus/) });
    expect(S.analyserMessage({ texte: "Appelez-moi demain svp, quelle commission ?" }).motif).toMatch(/appel/);
    expect(S.analyserMessage({ texte: "Quelle est la commission ? Acceptez-vous les véhicules utilitaires ?" }).nonCouvertes).toEqual(["Acceptez-vous les véhicules utilitaires ?"]);
    expect(S.estRepondeur({ sujet: "Réponse automatique : absent jusqu'au 5 janvier" })).toBe(true);
    expect(S.estRepondeur({ sujet: "Re: x", entetes: { "Auto-Submitted": "auto-replied" } })).toBe(true);
    expect(S.estRepondeur({ de: "mailer-daemon@exemple.ma", sujet: "x" })).toBe(true);
  });
});

describe("Réponses prospects — brouillon officiel", () => {
  it("chiffres lus dans la configuration : chauffeur 10 %, gratuit 15 %, Pro 199 DH, 2 h, 72 h", async () => {
    const f = await fiche("chauffeur1@exemple.ma");
    const a = S.analyserMessage({ texte: S.sansCitation(CINQ_QUESTIONS) });
    const b = S.composerReponse({ fiche: f, analyse: { ...a, sujets: [...a.sujets, "delai"] }, faits: await S.faitsOfficiels(f.secteur), sujetRecu: "Re: Vos clients" });
    expect(b.sujet).toBe("Re: Vos clients");
    expect(b.corps).toContain("Commission : 10 % sur chaque course");
    expect(b.corps).toContain("15 % sans offre ni abonnement (formule gratuite)");
    expect(b.corps).toContain("vos clients vous règlent directement");
    expect(b.corps).toContain("72 heures pour répondre");
    expect(b.corps).toContain("2 heures pour l'accepter");
    expect(b.corps).toMatch(/ouverte jusqu'au 30 juin 2027/);
    expect(b.corps).toContain("valeur 199 DH par mois");
    expect(b.corps).toContain("passer à la formule gratuite (commission 15 %)");
    expect(b.corps).not.toMatch(/juillet 2027/);
    expect(b.corps).toMatch(/\/partenaires\?utm_source=email/);
    expect(b.corps).not.toMatch(/séquestre/i);
  });
});

describe("Réponses prospects — réception", () => {
  it("mode validation (défaut) : brouillon prêt, rien n'est envoyé ; fiche « Intéressé », relance bloquée", async () => {
    const f = await fiche("valid@exemple.ma");
    const r = await S.recevoirEmail(recu("Transferts Atlas <valid@exemple.ma>", CINQ_QUESTIONS));
    expect(r).toMatchObject({ traite: true, statut: "a_valider" });
    expect(envois.appels).toHaveLength(0);
    const doc = await ReponseProspect.findById(r.id).lean();
    expect(doc.brouillon.corps).toContain("10 %");
    const apres = await PartnerCrm.findById(f._id).lean();
    expect(apres.statut).toBe("INTERESSE");
    expect(apres.campagne.emailReponseAt).toBeTruthy();
    expect(apres.echanges.at(-1)).toMatchObject({ canal: "email", sens: "entrant" });
    // Même rejoué, l'événement n'est traité qu'une fois.
    expect(await S.recevoirEmail(doc.emailId)).toMatchObject({ deja: true });
  });

  it("un clic envoie dans le fil (In-Reply-To) ; un second clic est refusé", async () => {
    await fiche("clic@exemple.ma");
    const { id } = await S.recevoirEmail(recu("clic@exemple.ma", CINQ_QUESTIONS));
    await S.envoyerReponse(id, { sujet: "Re: Vos clients", corps: "Bonjour,\n\nCorps modifié." }, null);
    expect(envois.appels).toHaveLength(1);
    expect(envois.appels[0]).toMatchObject({ to: "clic@exemple.ma", subject: "Re: Vos clients", text: "Bonjour,\n\nCorps modifié.", template: "crm_reponse_prospect" });
    expect(envois.appels[0].headers["In-Reply-To"]).toMatch(/^<m\d+@exemple\.ma>$/);
    expect((await ReponseProspect.findById(id).lean()).statut).toBe("envoyee");
    await expect(S.envoyerReponse(id, {}, null)).rejects.toMatchObject({ status: 409 });
    expect(envois.appels).toHaveLength(1);
  });

  it("envoi refusé par le fournisseur : le message reste à valider", async () => {
    await fiche("refuse@exemple.ma");
    const { id } = await S.recevoirEmail(recu("refuse@exemple.ma", CINQ_QUESTIONS));
    envois.reponse = () => ({ sent: false, error: "domaine non vérifié" });
    await expect(S.envoyerReponse(id, {}, null)).rejects.toMatchObject({ status: 502 });
    const doc = await ReponseProspect.findById(id).lean();
    expect(doc.statut).toBe("a_valider");
    expect(doc.envoi.at).toBeNull();
  });

  it("mode automatique : questions courantes envoyées seules, une fois par 24 h ; question inhabituelle et refus restent pour l'équipe", async () => {
    await S.changerModeReponses("automatique");
    try {
      await fiche("auto@exemple.ma");
      expect(await S.recevoirEmail(recu("auto@exemple.ma", "Quelle est votre commission ?"))).toMatchObject({ statut: "envoyee_auto" });
      expect(envois.appels.at(-1).template).toBe("crm_reponse_prospect_auto");
      // Deuxième message du même prospect dans les 24 h : pas de nouvel envoi automatique.
      expect(await S.recevoirEmail(recu("auto@exemple.ma", "Et le paiement ?"))).toMatchObject({ statut: "a_valider" });
      await fiche("inhab@exemple.ma");
      expect(await S.recevoirEmail(recu("inhab@exemple.ma", "Prenez-vous les minibus de 17 places ?"))).toMatchObject({ statut: "a_traiter" });
      await fiche("non@exemple.ma");
      expect(await S.recevoirEmail(recu("non@exemple.ma", "Non merci, pas intéressé."))).toMatchObject({ statut: "a_traiter" });
      expect(envois.appels).toHaveLength(1);
    } finally {
      await S.changerModeReponses("validation");
    }
  });

  it("STOP : désinscrit (liste d'opposition, abandon), aucune réponse possible, plus de relance", async () => {
    await S.changerModeReponses("automatique");
    try {
      const f = await fiche("stop@exemple.ma");
      const r = await S.recevoirEmail(recu("stop@exemple.ma", "Merci de ne plus m'envoyer de messages. Stop."));
      expect(r.statut).toBe("desinscrit");
      expect(envois.appels).toHaveLength(0);
      const apres = await PartnerCrm.findById(f._id).lean();
      expect(apres.statut).toBe("ABANDONNE");
      expect(apres.campagne.desinscritAt).toBeTruthy();
      expect(await EmailOptOut.exists({ email: "stop@exemple.ma" })).toBeTruthy();
      await expect(S.envoyerReponse(r.id, { sujet: "x", corps: "y" }, "000000000000000000000001")).rejects.toMatchObject({ status: 409 });
    } finally {
      await S.changerModeReponses("validation");
    }
  });

  it("refus : relance de la campagne bloquée (même sans désinscription)", async () => {
    const f = await fiche("relance@exemple.ma", { campagne: { envoi1At: new Date(Date.now() - 30 * 86400000) } });
    const avant = (await destinataires(2)).map((x) => String(x._id));
    expect(avant).toContain(String(f._id));
    await S.recevoirEmail(recu("relance@exemple.ma", "Non merci, pas intéressé."));
    expect((await destinataires(2)).map((x) => String(x._id))).not.toContain(String(f._id));
  });

  it("répondeur ignoré ; expéditeur inconnu rangé à part ; nos propres adresses jamais traitées", async () => {
    await fiche("absent@exemple.ma");
    expect(await S.recevoirEmail(recu("absent@exemple.ma", "Je suis absent.", { subject: "Réponse automatique : absent" }))).toMatchObject({ statut: "ignoree" });
    expect(await S.recevoirEmail(recu("inconnu@exemple.ma", "Quelle est votre commission ?"))).toMatchObject({ statut: "hors_prospect" });
    expect(await S.recevoirEmail(recu("contact@vit-auto.com", "copie"))).toMatchObject({ traite: false, interne: true });
    expect(envois.appels).toHaveLength(0);
  });

  it("liste admin : compteurs par onglet et mode courant", async () => {
    await fiche("liste@exemple.ma");
    await S.recevoirEmail(recu("liste@exemple.ma", "Quelle est votre commission ?"));
    await S.recevoirEmail(recu("absent2@exemple.ma", "Absent.", { subject: "Out of office" }));
    const l = await S.listeReponses("a_faire");
    expect(l.mode).toBe("validation");
    expect(l.compteurs).toEqual({ a_faire: 1, envoyees: 0, autres: 1 });
    expect(l.reponses.every((r) => ["a_valider", "a_traiter"].includes(r.statut))).toBe(true);
    await expect(S.changerModeReponses("n'importe")).rejects.toMatchObject({ status: 400 });
  });
});

describe("Réponses prospects — corrections du 25/12/2026", () => {
  const SIGNATURE = "Bonjour, quelle est votre commission ? Et après les 12 mois ?\n\nCordialement\nMobil       : +212 661 000 000     (mobile & whatsapp)\nTel/Fax     : +212 522 00 00 00";
  const SOCIETE = "Nous avons bien effectué notre inscription. Pourquoi nous demander un CV et un permis de conduire ? Nous sommes une société de transport touristique avec une flotte de véhicules et de chauffeurs professionnels. Vous pouvez également nous contacter par téléphone au numéro suivant : 0522000000. Existe-t-il une procédure spécifique destinée aux entreprises de transport disposant de leur propre flotte ?";

  it("coordonnées de signature et « vous pouvez nous contacter » ne sont pas des demandes d'appel ; « appelez-moi » en reste une", () => {
    expect(S.analyserMessage({ texte: SIGNATURE })).toMatchObject({ contactHumain: false, motif: "" });
    expect(S.analyserMessage({ texte: "Intéressé, appelez-moi au 0661000000" }).contactHumain).toBe(true);
    const a = S.analyserMessage({ texte: SOCIETE });
    expect(a).toMatchObject({ contactHumain: false, nonCouvertes: [], motif: "" });
    expect(a.sujets).toContain("societe");
  });

  it("brouillon « société avec flotte » : identité du seul gérant, permis sur la fiche de chaque chauffeur, CV seulement à l'embauche", async () => {
    const f = await fiche("flotte@exemple.ma");
    const b = S.composerReponse({ fiche: f, analyse: S.analyserMessage({ texte: SOCIETE }), faits: await S.faitsOfficiels(f.secteur), sujetRecu: "Re: x" });
    expect(b.corps).toContain("Seul le gérant fait vérifier son identité");
    expect(b.corps).toContain("son CV n'est demandé que s'il est proposé au mois ou à l'embauche");
  });

  it("« Déjà répondu par e-mail » : sort de la file, fiche en relance ; réexamen des anciens « à traiter » en brouillon prêt", async () => {
    const f1 = await fiche("manuel@exemple.ma");
    const { id } = await S.recevoirEmail(recu("manuel@exemple.ma", "Appelez-moi demain svp."));
    await S.marquerRepondue(id, null);
    const r = await ReponseProspect.findById(id).lean();
    expect(r).toMatchObject({ statut: "envoyee", envoi: { horsVitAuto: true } });
    const fiche1 = await PartnerCrm.findById(f1._id).lean();
    expect(fiche1.prochaineAction).toBe("Relancer si pas de réponse (appel)");
    expect(fiche1.echanges.at(-1).resume).toMatch(/hors VIT AUTO/);
    await expect(S.marquerRepondue(id, null)).rejects.toMatchObject({ status: 409 });
    expect(envois.appels).toHaveLength(0);

    // Ancien classement (signature prise pour une demande d'appel) : relu.
    await fiche("ancien@exemple.ma");
    const { id: id2 } = await S.recevoirEmail(recu("ancien@exemple.ma", SIGNATURE));
    await ReponseProspect.updateOne({ _id: id2 }, { $set: { statut: "a_traiter", "analyse.motif": "Demande un appel ou un rendez-vous : à traiter par l'équipe." } });
    expect(await S.reexaminerATraiter()).toMatchObject({ prets: 1 });
    const r2 = await ReponseProspect.findById(id2).lean();
    expect(r2.statut).toBe("a_valider");
    expect(r2.brouillon.corps).toMatch(/Commission/);
    expect(envois.appels).toHaveLength(0);
  });
});

describe("Réponses prospects — webhook Resend", () => {
  it("email.received signé : accusé immédiat, e-mail rangé dans la file ; signature fausse refusée", async () => {
    const SECRET = `whsec_${Buffer.from("secret-de-test-reponses-prospect").toString("base64")}`;
    process.env.RESEND_WEBHOOK_SECRET = SECRET;
    await fiche("webhook@exemple.ma");
    const emailId = recu("webhook@exemple.ma", "Quelle est votre commission ?");
    const appel = (signe = true) => {
      const corps = JSON.stringify({ type: "email.received", data: { email_id: emailId } });
      const date = new Date();
      const req = { body: Buffer.from(corps), headers: { "svix-id": "msg_r", "svix-timestamp": String(Math.floor(date.getTime() / 1000)), "svix-signature": signe ? new Webhook(SECRET).sign("msg_r", date, corps) : "v1,faux" } };
      const res = { statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
      return resendWebhook(req, res).then(() => res);
    };
    expect((await appel(false)).statusCode).toBe(400);
    const res = await appel();
    expect(res.body).toEqual({ received: true });
    await vi.waitFor(async () => expect(await ReponseProspect.findOne({ emailId }).lean()).toMatchObject({ statut: "a_valider", de: "webhook@exemple.ma" }));
  });
});

describe("Réponses prospects — contenu illisible (clé Resend d'envoi seulement)", () => {
  it("rangé avec l'expéditeur et l'objet du webhook, relance bloquée ; relu et complété au Replay", async () => {
    const f = await fiche("illisible@exemple.ma");
    const emailId = recu("illisible@exemple.ma", "Quelle est votre commission ?");
    const contenu = recus.get(emailId);
    recus.delete(emailId); // la lecture échoue, comme avec une clé « Sending access »
    const r = await S.recevoirEmail(emailId, new Date(), { from: "Atlas <illisible@exemple.ma>", subject: "Re: Vos clients" });
    expect(r).toMatchObject({ statut: "a_traiter", contenuManquant: true });
    const doc = await ReponseProspect.findOne({ emailId }).lean();
    expect(doc).toMatchObject({ de: "illisible@exemple.ma", sujet: "Re: Vos clients", contenuManquant: true, analyse: { motif: S.MOTIF_CONTENU_MANQUANT } });
    expect((await PartnerCrm.findById(f._id).lean()).campagne.emailReponseAt).toBeTruthy();
    expect(envois.appels).toHaveLength(0);
    // Clé corrigée puis Replay : la fiche est relue et remplacée par la vraie.
    recus.set(emailId, contenu);
    expect(await S.recevoirEmail(emailId)).toMatchObject({ statut: "a_valider" });
    const docs = await ReponseProspect.find({ emailId }).lean();
    expect(docs).toHaveLength(1);
    expect(docs[0]).toMatchObject({ contenuManquant: false, texte: "Quelle est votre commission ?" });
    expect(docs[0].brouillon.corps).toContain("10 %");
  });
});
