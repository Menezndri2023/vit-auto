import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";
import { dictionnaire } from "../i18n/dictionnaire";
import { composerLigne, lignesBonASavoir, libelleAnnulation, libelleDelaiReponse } from "./bonASavoir";
import { details } from "../../server/utils/bonASavoir.js";
import { lignesConditionsLocation } from "../../server/utils/ficheLocation.js";
import { lignesFicheVente } from "../../server/utils/ficheVente.js";
import { lignesFicheActivite } from "../../server/utils/ficheActivite.js";
import { lignesFichePiece } from "../../server/utils/fichePiece.js";
import { lignesBonASavoirIE, ANNULATION_IMPORT } from "../../server/utils/ficheImportExport.js";
import { lignesModalites } from "../../server/utils/lignesModalites.js";

// Les lignes « Bon à savoir » étaient rédigées en français par le serveur et
// s'affichaient telles quelles dans une page arabe (relevé du 27/12/2026).
// Le serveur envoie désormais un code par ligne ; le site le traduit.

const tDe = (code) => {
  const d = dictionnaire(code);
  return (cle, p) => {
    const s = d[cle];
    if (s === undefined) return cle;
    return p ? s.replace(/\{(\w+)\}/g, (m, n) => (p[n] !== undefined ? p[n] : m)) : s;
  };
};

// Fiches couvrant toutes les branches (et leurs variantes).
const CAS = {
  location: [
    [{ kmIllimite: true, fuelPolicy: "plein_plein", insuranceIncluded: true, franchise: 3000, ageMin: 21, permisAnneesMin: 1, livraisonActive: true, livraisonForfait: 0 }, "DH"],
    [{ kmIllimite: false, kmParJour: 250, prixKmSup: 2.5, fuelPolicy: "meme_niveau", insuranceIncluded: false, ageMin: 25, permisAnneesMin: 3,
      livraisonActive: true, livraisonForfait: 150, livraisonRayonVilleKm: 20, livraisonPrixKm: 4, livraisonRayonMaxKm: 80 }, "DH"],
    [{ kmIllimite: false, kmParJour: 300, fuelPolicy: "prepaye", insuranceIncluded: true, ageMin: 23, livraisonActive: false }, "€"],
  ],
  vente: [
    { statutAdministratif: "dedouane", carteGriseAuNom: true, nombreProprietaires: 1, carnetEntretien: true, accidentDeclare: false,
      puissanceFiscale: 8, miseEnCirculation: "2019-04", vin: "VF1RFB00X12345678", equipements: ["gps", "camera_recul", "inconnu"],
      visiteTechniqueValide: true, visiteTechniqueDate: "2027-03-15T00:00:00.000Z", prixNegociable: true, repriseAcceptee: true, garantieMois: 6,
      essaiCreneaux: { jours: ["lun", "mer", "sam"], debut: "09:00", fin: "18:00" } },
    { statutAdministratif: "ww", carteGriseAuNom: false, nombreProprietaires: 3, carnetEntretien: false, accidentDeclare: true,
      visiteTechniqueValide: true, prixNegociable: false, garantieMois: 0 },
    { statutAdministratif: "a_dedouaner", visiteTechniqueValide: false },
  ],
  activite: [
    { ageMin: 0, inclus: { equipement: true, encadrement: true, assurance: false, transport: false }, debutantAccepte: true,
      restrictions: "Poids max 110 kg", pointRendezVous: "Parking de la plage", langues: ["fr", "ar", "zgh", "xx"],
      horaires: { jours: ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"], debut: "08:00", fin: "19:00" } },
    { ageMin: 16, inclus: { assurance: true }, debutantAccepte: false, langues: ["en", "es", "de", "it"],
      horaires: { jours: ["sam", "dim"], debut: "10:00", fin: "17:30" } },
  ],
  piece: [
    { garantieMois: 12, retourAccepte: true, retourJours: 14, condition: "occasion", etatTeste: true, etatRemarque: "Rayure légère" },
    { garantieMois: 0, retourAccepte: false, condition: "reconditionne", etatTeste: false },
    { condition: "neuf", etatTeste: true },
  ],
  ie: [
    { incoterm: "CIF", portsArrivee: ["Casablanca", "Tanger Med"], condition: "occasion", mileage: 45000, shippingType: "maritime",
      estimatedDelay: "4 à 6 semaines", exportDocumentsAvailable: ["facture", "connaissement"], vin: "JTDBR32E720123456" },
    { incoterm: "FOB", portDepart: "Shanghai", condition: "neuf", shippingType: "multiple" },
    { incoterm: "EXW", estimatedDelay: "10 jours" },
    { incoterm: "DAP", portsArrivee: [], shippingType: "aerien" },
  ],
};

const toutesLesLignes = () => [
  ...CAS.location.flatMap(([v, s]) => lignesConditionsLocation(v, s)),
  ...CAS.vente.flatMap(lignesFicheVente),
  ...CAS.activite.flatMap(lignesFicheActivite),
  ...CAS.piece.flatMap(lignesFichePiece),
  ...CAS.ie.flatMap(lignesBonASavoirIE),
];

describe("« Bon à savoir » : codes du serveur traduits par le site", () => {
  it("en français, chaque ligne recomposée depuis son code est IDENTIQUE au texte du serveur", () => {
    const t = tDe("fr");
    const lignes = toutesLesLignes();
    expect(lignes.length).toBeGreaterThan(60);
    for (const [i, d] of details(lignes).entries()) {
      expect(composerLigne(t, "fr", d), d.c).toBe(lignes[i].fr);
    }
  });

  it("chaque code envoyé par le serveur existe dans les cinq langues", () => {
    for (const code of ["en", "ar", "es", "zh"]) {
      const t = tDe(code);
      for (const d of details(toutesLesLignes())) expect(composerLigne(t, code, d), `${code} ${d.c}`).not.toBeNull();
    }
  });

  it("en arabe : plus de français dans les lignes (hors textes saisis par le partenaire)", () => {
    const t = tDe("ar");
    const lignes = lignesConditionsLocation(CAS.location[1][0], "DH");
    const ar = lignesBonASavoir(t, "ar", lignes.map((l) => l.fr), details(lignes));
    expect(ar).toContain("250 كم مشمولة يوميًا، ثم 2,5 DH / كم");
    expect(ar).toContain("الوقود: نفس المستوى عند الإرجاع كما عند الاستلام");
    expect(ar).toContain("السائق: 25 سنة على الأقل، رخصة منذ 3 سنوات");
    const act = lignesFicheActivite(CAS.activite[1]);
    const arAct = lignesBonASavoir(t, "ar", act.map((l) => l.fr), details(act));
    expect(arAct).toContain("المواعيد: السبت، الأحد، من 10:00 إلى 17:30");
    expect(arAct.join(" ")).not.toMatch(/Horaires|Inclus|anglais|Expérience/);
    const ie = lignesBonASavoirIE(CAS.ie[0]);
    const arIe = lignesBonASavoir(t, "ar", ie.map((l) => l.fr), details(ie));
    expect(arIe[0]).toMatch(/^السعر CIF Casablanca, Tanger Med: /);
    expect(arIe.join(" ")).not.toMatch(/Prix|Livraison|Kilométrage|vendeur/);
  });

  it("code inconnu ou ancien serveur (sans codes) : texte du serveur tel quel", () => {
    const t = tDe("ar");
    expect(lignesBonASavoir(t, "ar", ["Ligne A", "Ligne B"], [{ c: "nouveau.code" }, { c: "piece.teste" }])).toEqual(["Ligne A", "القطعة مُختبَرة وتعمل"]);
    expect(lignesBonASavoir(t, "ar", ["Ligne A"], undefined)).toEqual(["Ligne A"]);
    expect(lignesBonASavoir(t, "ar", ["Ligne A", "B"], [{ c: "piece.teste" }])).toEqual(["Ligne A", "B"]);
  });
});

describe("conditions d'annulation et délai de réponse", () => {
  it("conditions communes : libellé français identique à celui du serveur, traduites en arabe", () => {
    const fr = tDe("fr");
    const ar = tDe("ar");
    const src = readFileSync(resolve(process.cwd(), "server/services/payment/modalites.js"), "utf8");
    const communes = [...src.matchAll(/code: CODE_POLITIQUE_COMMUNE_(\w+),\s*libelle: "([^"]+)"/g)];
    expect(communes.length).toBe(4);
    for (const [, nom, libelle] of communes) {
      const pol = { code: `commune_${nom.toLowerCase()}`, libelle };
      expect(libelleAnnulation(fr, pol)).toBe(libelle);
      expect(libelleAnnulation(ar, pol)).not.toBe(libelle);
    }
    expect(libelleAnnulation(fr, ANNULATION_IMPORT)).toBe(ANNULATION_IMPORT.libelle);
    expect(libelleAnnulation(ar, { code: "perso_123", libelle: "Règle du loueur" })).toBe("Règle du loueur");
  });

  it("délai : mêmes seuils que le serveur, traduits", () => {
    const fr = tDe("fr");
    const src = readFileSync(resolve(process.cwd(), "server/services/delaiReponse.js"), "utf8");
    for (const [min, attendu] of [[10, "en moins de 15 min"], [45, "en moins d'une heure"], [190, "en 3 h environ"], [3000, "sous quelques jours"]]) {
      expect(libelleDelaiReponse(fr, { medianeMinutes: min })).toBe(attendu);
      expect(src).toContain(attendu.replace("3", "${Math.round(minutes / 60)}"));
    }
    expect(libelleDelaiReponse(tDe("ar"), { medianeMinutes: 45 })).toBe("في أقل من ساعة");
    expect(libelleDelaiReponse(tDe("ar"), { libelle: "ancien" })).toBe("ancien");
  });
});

// Modalités de paiement (aperçu de la page de réservation) : même principe.
const MODALITES = [
  [null],
  [{ mode: "integral", politiqueAnnulation: { code: "commune_location", libelle: "gratuite jusqu'à 48 h avant le début de la location, 50 % remboursés entre 48 h et 24 h avant, aucun remboursement à moins de 24 h ou si le véhicule n'est pas retiré" } }],
  [{ mode: "acompte", acomptePct: 30, echeanceSolde: "avant_debut", joursAvantDebut: 3, conditionsParticulieres: "Pièce d'identité au retrait" }],
  [{ mode: "acompte", acomptePct: 20, acompteMontant: 400, echeanceSolde: "avant_debut", joursAvantDebut: 0 }, { devise: "MAD" }],
  [{ mode: "acompte", acomptePct: 50, echeanceSolde: "au_debut", politiqueAnnulation: { code: "flexible_admin", libelle: "Règle de l'admin" } }],
  [{ mode: "acompte", acomptePct: 10, echeanceSolde: "a_la_fin" }],
  [{ mode: "acompte", acomptePct: 10, echeanceSolde: "inconnu" }],
];

describe("modalités de paiement : codes du serveur traduits par le site", () => {
  const lignes = () => MODALITES.flatMap(([m, o]) => lignesModalites(m, o));

  it("en français, chaque ligne recomposée est IDENTIQUE au texte du serveur ; codes présents dans les 5 langues", () => {
    const ls = lignes();
    for (const [i, d] of details(ls).entries()) expect(composerLigne(tDe("fr"), "fr", d), d.c).toBe(ls[i].fr);
    for (const code of ["en", "ar", "es", "zh"]) {
      for (const d of details(ls)) expect(composerLigne(tDe(code), code, d), `${code} ${d.c}`).not.toBeNull();
    }
  });

  it("en arabe : acompte, solde et annulation commune traduits ; textes de l'admin ou du partenaire conservés", () => {
    const t = tDe("ar");
    const rendu = (m, o) => { const ls = lignesModalites(m, o); return lignesBonASavoir(t, "ar", ls.map((l) => l.fr), details(ls)); };
    expect(rendu(MODALITES[1][0])).toEqual(["الدفع الكامل.", `الإلغاء: ${t("ann.commune_location")}.`]);
    expect(rendu(...MODALITES[3])[0]).toBe("عربون بنسبة 20 % (400 MAD) عند الحجز؛ والباقي قبل البداية.");
    expect(rendu(MODALITES[2][0])).toEqual(["عربون بنسبة 30 % عند الحجز؛ والباقي في أجل أقصاه 3 يوم (أيام) قبل البداية.", "شروط خاصة: Pièce d'identité au retrait"]);
    expect(rendu(MODALITES[4][0])[1]).toBe("الإلغاء: Règle de l'admin.");
  });
});
