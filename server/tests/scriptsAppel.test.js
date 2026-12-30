import { describe, it, expect } from "vitest";

// Scripts d'appel du CRM (30/12/2026) : à froid, premier contact après le
// message, relance — arguments du métier validés, chiffres officiels du moment.
const { composerScript, typeConseille } = await import("../services/scriptsAppel.js");
const { adminScript } = await import("../controllers/partnerCrmController.js");
const { DEFAULT_PRICING_CONFIG } = await import("../config/defaultPricingConfig.js");
const { default: PartnerCrm } = await import("../models/PartnerCrm.js");
const { mockReqRes } = await import("./helpers/mockReqRes.js");

const MAINTENANT = new Date("2026-12-30T10:00:00Z");
const pct = (x) => `${Math.round(Number(x) * 1000) / 10} %`.replace(".", ",");
const tout = (s) => JSON.stringify(s);

describe("Scripts d'appel du CRM", () => {
  it("script conseillé selon ce qui s'est déjà passé", () => {
    expect(typeConseille({ statut: "LEAD" })).toBe("a_froid");
    expect(typeConseille({ statut: "LEAD", campagne: { envoi1At: MAINTENANT } })).toBe("premier_contact");
    expect(typeConseille({ statut: "LEAD", campagne: { whatsappAt: MAINTENANT } })).toBe("premier_contact");
    expect(typeConseille({ statut: "LEAD", campagne: { envoi1At: MAINTENANT, emailReponseAt: MAINTENANT } })).toBe("relance");
    expect(typeConseille({ statut: "INTERESSE" })).toBe("relance");
  });

  it("à froid, loueur : arguments du métier, commission et offre officielles, ni séquestre ni promesse de volume", async () => {
    const s = await composerScript(
      { entreprise: "Atlas Cars", ville: "Marrakech", secteur: "Location de voitures", statut: "LEAD", contactNom: "M. Idrissi", avisGoogle: 320, noteGoogle: 4.7 },
      { appelant: "Sara", maintenant: MAINTENANT },
    );
    expect(s.type).toBe("a_froid");
    expect(s.typeConseille).toBe("a_froid");
    expect(s.types.map((t) => t.type)).toEqual(["a_froid", "premier_contact", "relance"]);
    expect(s.etapes[0].repliques[0]).toBe("Bonjour, je suis bien avec M. Idrissi ?");
    expect(s.etapes[0].repliques[1]).toContain("Je m'appelle Sara");
    expect(s.etapes[0].repliques[1]).toContain("Atlas Cars fait partie des agences de location les mieux notées de Marrakech");
    expect(s.contexte[0]).toContain("320 avis Google (note 4,7)");
    // Commission : le taux officiel de la grille, pas un chiffre écrit dans le script.
    const commission = s.objections.find((o) => o.question.includes("Combien ça coûte"));
    expect(commission.reponse).toContain(pct(DEFAULT_PRICING_CONFIG.commissions.standard.location));
    expect(commission.reponse).toContain(pct(DEFAULT_PRICING_CONFIG.commissions.gratuit.location));
    // Offre Fondateur avec sa date de fin.
    expect(tout(s.etapes)).toMatch(/Offre Partenaire Fondateur \(ouverte jusqu'au \d+ \w+ 2027\)/);
    expect(s.objections.some((o) => o.question.includes("société"))).toBe(true);
    expect(s.whatsapp).toContain("utm_source=telephone");
    expect(s.whatsapp).toContain("Atlas Cars");
    expect(s.repondeur).toContain("ici Sara de VIT AUTO");
    expect(tout(s)).not.toMatch(/s[ée]questre|escrow/i);
    expect(tout(s)).not.toMatch(/\[votre prénom\]/);
  });

  it("premier contact et relance : contexte de la fiche, appels manqués, dernier échange", async () => {
    const fiche = {
      entreprise: "Fès Pièces", ville: "Fès", secteur: "Pièces détachées", statut: "INTERESSE",
      campagne: { envoi1At: new Date("2026-12-20T10:00:00Z") },
      echanges: [
        { date: new Date("2026-12-22T10:00:00Z"), canal: "phone", resume: "Appel sans réponse." },
        { date: new Date("2026-12-24T10:00:00Z"), canal: "phone", resume: "Joint le gérant, intéressé, veut voir avec son frère." },
      ],
    };
    const relance = await composerScript(fiche, { maintenant: MAINTENANT });
    expect(relance.type).toBe("relance");
    expect(relance.contexte.join(" ")).toContain("E-mail de présentation envoyé le");
    expect(relance.contexte.join(" ")).toContain("1 appel sans réponse déjà noté");
    expect(relance.contexte.join(" ")).toContain("veut voir avec son frère");
    expect(relance.etapes[1].repliques.join(" ")).toContain("Vous m'aviez dit que cela vous intéressait");
    expect(relance.etapes[0].repliques[1]).toContain("[votre prénom]"); // appelant inconnu : à compléter
    // Pas de question « société » pour un vendeur de pièces.
    expect(relance.objections.some((o) => o.question.includes("société"))).toBe(false);

    const premier = await composerScript(fiche, { type: "premier_contact", maintenant: MAINTENANT });
    expect(premier.type).toBe("premier_contact");
    expect(premier.typeConseille).toBe("relance");
    expect(premier.etapes[0].repliques[1]).toContain("Je vous ai envoyé un message il y a quelques jours au sujet de Fès Pièces");
    expect(premier.etapes[1].repliques.join(" ")).toContain("votre catalogue de pièces visible par les automobilistes et les garages de Fès");

    // Type inconnu : le script conseillé.
    expect((await composerScript(fiche, { type: "n_importe_quoi", maintenant: MAINTENANT })).type).toBe("relance");
  });

  it("route : prénom de l'appelant, type demandé, fiche introuvable", async () => {
    const f = await PartnerCrm.create({ entreprise: "Agadir Quad", pays: "MA", ville: "Agadir", secteur: "Loisirs", contactTel: "+212661000000" });
    const { req, res } = mockReqRes({ params: { id: String(f._id) }, query: { type: "relance" }, user: { firstName: "Yassine" } });
    await adminScript(req, res);
    expect(res.statusCode).toBe(200);
    const corps = res.body;
    expect(corps.type).toBe("relance");
    expect(corps.typeConseille).toBe("a_froid");
    expect(corps.etapes[0].repliques[1]).toContain("Je m'appelle Yassine");

    const absent = mockReqRes({ params: { id: "64b000000000000000000000" }, query: {}, user: { firstName: "Y" } });
    await adminScript(absent.req, absent.res);
    expect(absent.res.statusCode).toBe(404);
  });
});
