import { describe, it, expect } from "vitest";
import { generateLOI, generateAgreement, langueDocuments } from "../controllers/partnerOnboardingController.js";
import { createUser } from "./helpers/fixtures.js";

// Bug réel trouvé en audit : applyToProgram ne renseigne jamais `partnerType`
// à la création du dossier (seuls `activity`/`legalEntityType` le sont), et la
// carte "Type de partenaire" dans l'assistant (StepTypeInfo.jsx) n'est PAS
// marquée requise contrairement à "Activité" — un partenaire ayant choisi son
// activité (ex. Chauffeur, Exportateur) sans jamais cliquer une carte "Type de
// partenaire" se retrouvait donc avec le partnerType par défaut du schéma
// ("concessionnaire") figé dans sa LOI/son Accord signés, quelle que soit son
// activité réelle. Ces tests vérifient que le document légal généré reflète
// bien l'activité choisie, pas un défaut jamais choisi par l'utilisateur.
const date = "26 juillet 2026";

describe("generateLOI / generateAgreement — correspondance avec les champs choisis", () => {
  it("un partenaire ayant choisi l'activité 'chauffeur' voit 'Professional Driver' dans sa LOI, pas 'Dealer/Concessionnaire' (partnerType jamais choisi explicitement)", async () => {
    const user = await createUser({ role: "partenaire", firstName: "Awa", lastName: "Koné" });
    const doc = {
      referenceNumber: "VA-FP-2026-TEST1",
      activity: "chauffeur",
      // partnerType volontairement absent (comme un vrai document Mongoose non
      // hydraté ici) — un document réel aurait la valeur par défaut du schéma
      // "concessionnaire", jamais choisie par l'utilisateur.
      partnerType: "concessionnaire",
      legalEntityType: "particulier",
      companyInfo: { legalName: "Awa Koné" },
      commissions: {},
    };
    const loi = await generateLOI(doc, user, date);
    expect(loi).toContain("Professional Driver");
    expect(loi).not.toContain("Dealer / Concessionnaire");
  });

  it("même correspondance dans l'Accord de Partenariat Fondateur", async () => {
    const user = await createUser({ role: "partenaire", firstName: "Ibrahim", lastName: "Traoré" });
    const doc = {
      referenceNumber: "VA-FP-2026-TEST2",
      activity: "exportateur",
      partnerType: "concessionnaire",
      legalEntityType: "entreprise",
      companyInfo: { legalName: "Traoré Export SARL", registrationCountry: "Côte d'Ivoire" },
      commissions: {},
    };
    const agreement = await generateAgreement(doc, user, date);
    expect(agreement).toContain("Importer & Exporter");
    expect(agreement).not.toContain("Partner type: Dealer");
  });

  it("une catégorie spécialisée sans équivalent dans les 4 activités (ex: assurance) garde le partnerType choisi explicitement", async () => {
    const user = await createUser({ role: "partenaire" });
    const doc = {
      referenceNumber: "VA-FP-2026-TEST3",
      activity: null, // pas d'activité — catégorie spécialisée, choisie via la carte "Type de partenaire"
      partnerType: "assurance",
      legalEntityType: "entreprise",
      companyInfo: { legalName: "AssurAuto SARL" },
      commissions: {},
    };
    const loi = await generateLOI(doc, user, date);
    expect(loi).toContain("Insurance Partner");
  });

  it("pour un particulier, le pays affiché retombe sur doc.country quand registrationCountry n'a jamais été collecté", async () => {
    const user = await createUser({ role: "partenaire" });
    const doc = {
      referenceNumber: "VA-FP-2026-TEST4",
      activity: "loueur",
      partnerType: "concessionnaire",
      legalEntityType: "particulier",
      country: "CI", // dénormalisé depuis User.country à la candidature
      companyInfo: { legalName: "Jean Particulier" }, // registrationCountry jamais rempli (champ caché pour un particulier)
      commissions: {},
    };
    const loi = await generateLOI(doc, user, date);
    expect(loi).toContain("Country of Registration: CI");
    expect(loi).not.toContain("Country of Registration: —");
  });
});

// Grille unique (exploitant, 2026-10-27) : fondateur = standard. La LOI et
// l'Accord sont signés — ils doivent imprimer les taux réellement facturés,
// sans « taux préférentiel » ni « retour au standard » qui n'existent plus.
describe("generateLOI / generateAgreement — grille de commissions", () => {
  const docFondateur = (ref) => ({
    referenceNumber: ref, activity: "loueur", partnerType: "agence_location",
    legalEntityType: "entreprise", companyInfo: { legalName: "Atlas Rent SARL" }, commissions: { chauffeur: 10 },
  });

  it("l'Accord imprime la grille unique, sans colonne fondateur ni retour au standard", async () => {
    const user = await createUser({ role: "partenaire" });
    const agreement = await generateAgreement(docFondateur("VA-FP-2026-GRILLE1"), user, date);
    expect(agreement).toMatch(/Vehicle Rental\s+10%/);
    expect(agreement).toMatch(/Vehicle Sales\s+2%/);
    expect(agreement).toMatch(/Vehicle Sales\s+2%\s+imported or exported vehicles included \(never 2% \+ 3%\)/);
    expect(agreement).toMatch(/Spare Parts\s+5%\s+local or export/);
    expect(agreement).toMatch(/Import-Export\s+3%\s+eligible general transactions only, never added/);
    expect(agreement).not.toMatch(/Spare Parts Export|Export Vehicle Sales/);
    expect(agreement).toMatch(/Professional Driver\s+10%/);
    expect(agreement).toMatch(/Activities & Leisure\s+10%/);
    expect(agreement).toMatch(/Logistics\s+no commission/);
    expect(agreement).toContain("Rates are never cumulated");
    expect(agreement).toContain('"Vehicle Sales" rate of Article 3.1 (2%)');
    expect(agreement).not.toMatch(/Preferential rate|Standard Rate|automatic return to the standard/);
    expect(agreement).not.toContain("not retroactively");
    expect(agreement).not.toMatch(/\d\.\d{5,}%/); // jamais « 7.000000000000001% »
  });

  it("la LOI annonce la grille de l'Espace Pro et signale la grille gratuit", async () => {
    const user = await createUser({ role: "partenaire" });
    const loi = await generateLOI(docFondateur("VA-FP-2026-GRILLE2"), user, date);
    expect(loi).toContain("the Pro space (founders and subscribers) grid");
    expect(loi).toContain("the Free space pays a separate, higher grid)");
    expect(loi).toContain("Free Pro Space");
    expect(loi).not.toMatch(/Premium Subscription|permanent top|mandatory/);
    expect(loi).toMatch(/vehicle sales, imported or exported included, 2%.*spare parts 5%.*import-export transactions 3% \(never added\).*logistics 0%/);
    expect(loi).not.toMatch(/then standard rate/);
  });
});

// Documents en français (décision de l'exploitant, 2026-12-02) : partenaires
// établis au Maroc, en France ou dans un pays francophone ; anglais sinon.
describe("lettre d'intention et accord en français", () => {
  const docMaroc = (ref) => ({
    referenceNumber: ref, activity: "loueur", partnerType: "concessionnaire", country: "MA",
    legalEntityType: "entreprise", companyInfo: { legalName: "Atlas Rent SARL", registrationCountry: "Maroc" }, commissions: { chauffeur: 10 },
  });

  it("la langue suit le pays du partenaire", () => {
    expect(langueDocuments({ country: "MA" })).toBe("fr");
    expect(langueDocuments({ country: "fr" })).toBe("fr");
    expect(langueDocuments({ country: "CI" })).toBe("fr");
    expect(langueDocuments({ country: "CN" })).toBe("en");
    expect(langueDocuments({ country: "AE" })).toBe("en");
    expect(langueDocuments({}, { country: "MA" })).toBe("fr");
    expect(langueDocuments({}, {})).toBe("en");
  });

  it("l'accord français porte la même grille, le métier réel et le droit marocain", async () => {
    const user = await createUser({ role: "partenaire" });
    const a = await generateAgreement(docMaroc("VA-FP-2026-FR1"), user, date, { langue: "fr" });
    expect(a).toContain("ACCORD PARTENAIRE FONDATEUR");
    expect(a).toMatch(/Location de véhicule\s+10%/);
    expect(a).toMatch(/Vente de véhicule\s+2%\s+véhicules importés ou exportés compris \(jamais 2% \+ 3%\)/);
    expect(a).toMatch(/Pièces détachées\s+5%/);
    expect(a).toMatch(/Chauffeur professionnel\s+10%/);
    expect(a).toMatch(/Activités et loisirs\s+10%/);
    expect(a).toContain("Les taux ne se cumulent jamais");
    expect(a).toContain("Espace Pro (formule Pro) OFFERT");
    expect(a).toContain("la grille de l'Espace Gratuit");
    expect(a).not.toMatch(/Abonnement Premium|placement prioritaire permanent|exigée de tout partenaire/);
    expect(a).toContain("Type de partenaire : Agence de location"); // l'activité, pas le défaut « concessionnaire »
    expect(a).toContain("régi par le droit du Royaume du Maroc");
    expect(a).not.toMatch(/\b(ARTICLE \d+ — PURPOSE|hereinafter|Partner type)\b/);
    expect(a).not.toMatch(/\d\.\d{5,}%/);
  });

  it("la lettre d'intention française ne promet plus « 20+ pays » (ni en anglais)", async () => {
    const user = await createUser({ role: "partenaire" });
    const fr = await generateLOI(docMaroc("VA-FP-2026-FR2"), user, date, { langue: "fr" });
    expect(fr).toContain("LETTRE D'INTENTION");
    expect(fr).toContain("celle de l'Espace Pro (fondateurs et abonnés)");
    expect(fr).toContain("Espace Pro offert");
    expect(fr).not.toMatch(/Abonnement Premium|en tête permanent|obligatoire/);
    expect(fr).toContain("dans tout le Maroc");
    expect(fr).not.toMatch(/20\+/);
    const en = await generateLOI(docMaroc("VA-FP-2026-EN2"), user, date);
    expect(en).not.toMatch(/20\+ countries/);
  });
});
