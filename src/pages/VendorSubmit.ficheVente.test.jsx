/* global process */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

// Pôle Vente (exploitant, 2026-12-12) : statut administratif, historique,
// technique, commercial obligatoires ; kilométrage sauf neuf ; créneaux
// d'essai du vendeur ; devise du pays imposée. Vérifié sur la SOURCE.
const source = fs.readFileSync(path.join(process.cwd(), "src", "pages", "VendorSubmit.jsx"), "utf8");
const blocVente = (() => {
  const debut = source.indexOf('{adType === "vente" && (', source.indexOf('t("pub.bonASavoirClient")'));
  return source.slice(debut, source.indexOf("LEASING OPTION", debut));
})();
const corpsValidate = (() => {
  const debut = source.indexOf("const erreursEtape = (s) => {");
  return source.slice(debut, source.indexOf("return e;\n  };", debut));
})();

describe("Fiche vente — zéro conversion", () => {
  it("plus de choix de devise ni d'exemple « 12000000 » pour le prix de vente", () => {
    expect(blocVente).not.toMatch(/CURRENCIES\.map/);
    expect(blocVente).not.toMatch(/12000000/);
    expect(blocVente).toMatch(/exempleTarif\("vente"\)/);
    expect(source).toMatch(/adType === "chauffeur" \|\| adType === "location" \|\| adType === "vente"\) && devisePays/);
  });
});

describe("Fiche vente — champs obligatoires", () => {
  it("statut, historique, puissance, visite technique, commercial et créneaux sont contrôlés", () => {
    for (const cle of ["e.statutAdministratif", "e.historique", "e.puissanceFiscale", "e.visiteTechnique", "e.commercial", "e.essaiCreneaux"]) {
      expect(corpsValidate, cle).toContain(cle);
    }
  });
  it("kilométrage exigé à l'étape 4 sauf pour un véhicule neuf", () => {
    expect(corpsValidate).toMatch(/s === 4 && adType === "vente" && vehicle\.etat !== "Neuf"/);
  });
  it("l'envoi déclare la fiche actuelle et tous ses champs", () => {
    for (const cle of ["ficheVente: 2", "statutAdministratif:", "carteGriseAuNom:", "nombreProprietaires:", "carnetEntretien:", "accidentDeclare:", "puissanceFiscale:", "visiteTechniqueValide:", "prixNegociable:", "repriseAcceptee:", "garantieMois:", "essaiCreneaux:"]) {
      expect(source, cle).toContain(cle);
    }
  });
  it("créneaux par défaut du lundi au samedi, 09:00–18:00 ; un ancien brouillon les reçoit", () => {
    expect(source).toContain('essaiCreneaux: { jours: ["lun", "mar", "mer", "jeu", "ven", "sam"], debut: "09:00", fin: "18:00" }');
    expect(source).toContain("essaiCreneaux: d.vehicle.essaiCreneaux?.jours ? d.vehicle.essaiCreneaux : p.essaiCreneaux");
  });
  it("le récapitulatif reprend la fiche vue par l'acheteur", () => {
    const recap = source.slice(source.indexOf('<h4>{t("pub.ficheVente")}</h4>'), source.indexOf('<h4>{t("pub.profil")}</h4>'));
    for (const c of ["vehicle.statutAdministratif", "vehicle.nombreProprietaires", "vehicle.puissanceFiscale", "vehicle.prixNegociable", "vehicle.essaiCreneaux"]) expect(recap).toContain(c);
  });
});
