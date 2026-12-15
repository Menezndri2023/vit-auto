import { describe, it, expect } from "vitest";
import { correspond, analyser, normaliser, LANGUES_ASSISTANT } from "./moteur";
import { repondre, repondreIntention, accueil } from "./assistant";
import { INTENTIONS, LIBELLES, STATUTS_RESERVATION, suggestionsPour, pageDepuisChemin } from "./connaissances";

const client = { role: "client", lang: "fr" };
const partenaire = { role: "partenaire", lang: "fr", identite: "VERIFIE", validation: { statut: "valide", manquants: [] }, demandesEnAttente: 0 };

describe("assistant — compréhension", () => {
  it("compare des mots entiers : « book » n'est plus « ok », « hier » n'est plus « hi »", () => {
    expect(correspond("ok", "comment book un véhicule")).toBe(false);
    expect(correspond("hi", "j'ai réservé hier")).toBe(false);
    expect(repondre("comment book une voiture ?", client).intention).toBe("reserver");
    expect(analyser("j'ai réservé hier, rien reçu")).toBeNull();
  });

  it("ignore accents et majuscules, et gère les débuts de mots", () => {
    expect(normaliser("Réservation ÉTÉ")).toBe("reservation ete");
    expect(correspond("reserv*", "Mes réservations")).toBe(true);
    expect(correspond("caution", "La CAUTION est rendue ?")).toBe(true);
  });

  it("une politesse seule reçoit une politesse ; une vraie question passe aux réponses", () => {
    expect(repondre("Bonjour", client).intention).toBe("salutation");
    expect(repondre("merci beaucoup", client).intention).toBe("remerciement");
    expect(repondre("Bonjour, comment fonctionne la caution ?", client).intention).toBe("caution");
  });

  it("choisit l'intention la plus pertinente, pas la première trouvée", () => {
    expect(repondre("je veux annuler ma réservation", client).intention).toBe("annulation");
    expect(repondre("comment fonctionne la caution pour la location", client).intention).toBe("caution");
  });

  it("comprend les autres langues", () => {
    expect(repondre("how do I cancel?", { role: "client", lang: "en" }).intention).toBe("annulation");
    expect(repondre("¿cómo funciona la fianza?", { role: "client", lang: "es" }).intention).toBe("caution");
    expect(repondre("كيف أدفع؟", { role: "client", lang: "ar" }).intention).toBe("paiement");
    expect(repondre("押金怎么退", { role: "client", lang: "zh" }).intention).toBe("caution");
  });

  it("sans réponse sûre : le dit et propose un humain", () => {
    const r = repondre("xyzzy plop", client);
    expect(r.intention).toBeNull();
    expect(r.proposerHumain).toBe(true);
    expect(r.texte).toBe(LIBELLES.incompris.fr);
  });

  it("« parler à un humain » déclenche l'action, pas un texte", () => {
    expect(repondre("je veux parler à un conseiller", client).action).toBe("humain");
  });
});

describe("assistant — rôles et données réelles", () => {
  it("un client ne reçoit jamais une réponse réservée aux partenaires", () => {
    expect(repondre("où sont mes factures ?", client).intention).not.toBe("factures");
    expect(repondre("où sont mes factures ?", partenaire).intention).toBe("factures");
  });

  it("partenaire non vérifié : la réponse le dit et mène à la vérification", () => {
    const r = repondre("que me manque-t-il pour la vérification ?", { ...partenaire, identite: "EN_ATTENTE" });
    expect(r.intention).toBe("verification");
    expect(r.texte).toMatch(/n'est pas encore vérifiée/);
    expect(r.liens.map((l) => l.to)).toContain("/kyc");
  });

  it("partenaire vérifié à qui il manque des pièces : compte exact et lien vers Mon dossier", () => {
    const r = repondreIntention("verification", { ...partenaire, validation: { statut: "a_completer", manquants: [{ code: "registre" }, { code: "identite_representant" }] } });
    expect(r.texte).toMatch(/Il reste 2 pièce/);
    expect(r.liens.map((l) => l.to)).toEqual(["/vendor/dossier"]);
  });

  it("demandes en attente : le nombre réel et le lien vers les commandes", () => {
    const r = repondreIntention("demandes", { ...partenaire, demandesEnAttente: 3 });
    expect(r.texte).toMatch(/^3 demande/);
    expect(r.liens[0].to).toBe("/vendor/dashboard?tab=commandes");
  });

  it("suivi : statut réel des réservations du client", () => {
    const r = repondreIntention("suivi", { ...client, reservations: [{ status: "pending", titre: "Kia Sportage" }, { status: "completed", titre: "Clio 5" }] });
    expect(r.texte).toContain("Kia Sportage : en attente de réponse du partenaire");
    expect(r.texte).toContain("Clio 5 : terminée");
  });

  it("accueil : signale ce qui bloque, avec le bon lien", () => {
    const a = accueil({ ...partenaire, identite: null, demandesEnAttente: 2, prenom: "Sara" });
    expect(a.texte).toMatch(/^Bonjour Sara/);
    expect(a.texte).toMatch(/identité n'est pas encore vérifiée/);
    expect(a.texte).toMatch(/2 demande/);
    expect(a.liens.map((l) => l.to)).toEqual(["/kyc", "/vendor/dashboard?tab=commandes"]);
    const c = accueil({ ...client, reservations: [{ status: "waiting_client_validation", titre: "Peugeot 2008" }] });
    expect(c.texte).toMatch(/« Peugeot 2008 » est en attente de votre validation/);
  });

  it("suggestions selon la page et le rôle", () => {
    expect(suggestionsPour({ role: "partenaire", page: "kyc" }).map((i) => i.id)[0]).toBe("verification");
    expect(suggestionsPour({ role: "client", page: "reservation" }).map((i) => i.id)).toContain("annulation");
    expect(suggestionsPour({ role: "visiteur", page: "partenaires" }).map((i) => i.id)[0]).toBe("devenir");
    expect(pageDepuisChemin("/vendor/dossier")).toBe("dossier");
    expect(pageDepuisChemin("/vehicle/abc")).toBe("annonce");
    expect(pageDepuisChemin("/booking/abc")).toBe("reservation");
  });
});

describe("assistant — contenus", () => {
  const multilingue = (v) => v && typeof v === "object" && !Array.isArray(v) && "fr" in v;
  const manque = [];
  const verifier = (chemin, v) => {
    if (multilingue(v)) {
      for (const l of LANGUES_ASSISTANT) if (typeof v[l] !== "string" || !v[l].trim()) manque.push(`${chemin} → ${l}`);
    }
  };

  it("chaque texte existe dans les cinq langues", () => {
    for (const [k, v] of Object.entries(LIBELLES)) verifier(`LIBELLES.${k}`, v);
    for (const [k, v] of Object.entries(STATUTS_RESERVATION)) verifier(`STATUT.${k}`, v);
    for (const it of INTENTIONS) {
      verifier(`${it.id}.question`, it.question);
      if (typeof it.reponse === "object") verifier(`${it.id}.reponse`, it.reponse);
      for (const l of it.liens || []) verifier(`${it.id}.lien ${l.to}`, l.libelle);
    }
    expect(manque).toEqual([]);
  });

  it("les réponses dynamiques existent aussi dans les cinq langues", () => {
    for (const lang of LANGUES_ASSISTANT) {
      for (const id of ["suivi", "verification", "demandes"]) {
        const r = repondreIntention(id, { ...partenaire, role: id === "suivi" ? "client" : "partenaire", lang, reservations: [] });
        expect(r.texte, `${id} → ${lang}`).toBeTruthy();
      }
    }
  });

  it("aucune promesse retirée ne réapparaît", () => {
    const tout = JSON.stringify(INTENTIONS.map((i) => i.reponse)) + JSON.stringify(LIBELLES);
    expect(tout).not.toMatch(/sous 24 ?h|validée par notre équipe|séquestre|moins d'1 ?h/i);
  });
});

// Questions réelles relevées au banc d'essai (2026-12-15) : chacune doit
// tomber sur la bonne réponse. Ajouter ici toute question mal classée.
describe("assistant — banc de questions réelles", () => {
  const cas = [
    ["client", "le loueur ne répond pas", "suivi"],
    ["client", "quel âge minimum pour louer", "conditions"],
    ["client", "faut-il un permis depuis combien de temps", "conditions"],
    ["client", "assurance incluse ?", "conditions"],
    ["client", "kilométrage illimité ?", "conditions"],
    ["client", "puis-je modifier les dates", "annulation"],
    ["client", "le partenaire a annulé", "annulation"],
    ["client", "je veux me faire rembourser", "annulation"],
    ["client", "où est mon contrat", "contrat"],
    ["client", "plaquettes de frein pour Golf 7", "pieces"],
    ["client", "est-ce que c'est sûr", "confiance"],
    ["client", "je veux une voiture livrée à l'aéroport", "livraison"],
    ["client", "le véhicule a une panne", "probleme"],
    ["client", "comment importer une voiture de Chine", "import"],
    ["client", "quad à Agadir", "loisirs"],
    ["partenaire", "combien vous prenez", "commissions"],
    ["partenaire", "comment je reçois l'argent des clients", "encaisser"],
    ["partenaire", "combien d'annonces je peux mettre", "abonnement"],
    ["partenaire", "mon selfie a été refusé", "verification"],
    ["partenaire", "pourquoi mon annonce n'est pas publiée", "publier"],
    ["visiteur", "je suis une agence de location", "devenir"],
    ["visiteur", "c'est gratuit ?", "abonnement"],
  ];
  for (const [role, question, attendu] of cas) {
    it(`${role} — « ${question} » → ${attendu}`, () => {
      expect(repondre(question, { role, lang: "fr", identite: "VERIFIE", validation: { manquants: [] } }).intention).toBe(attendu);
    });
  }
});

