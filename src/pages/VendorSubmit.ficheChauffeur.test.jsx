/* global process */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

// Pôle Chauffeur (exploitant, 2026-12-12) : fiche complète, devise du pays,
// ce que comprend le prix obligatoire. Vérifié sur la SOURCE, comme
// VendorSubmit.validate.test.jsx (monter l'assistant entier testerait autre chose).
const source = fs.readFileSync(path.join(process.cwd(), "src", "pages", "VendorSubmit.jsx"), "utf8");
const corpsValidate = (() => {
  const debut = source.indexOf("const validate = () => {");
  return source.slice(debut, source.indexOf("return Object.keys(e).length === 0;", debut));
})();
const corpsEnvoiChauffeur = (() => {
  const debut = source.indexOf('fetch("/api/drivers"');
  return source.slice(debut, source.indexOf("if (res.ok)", debut));
})();

describe("Fiche chauffeur — zéro conversion", () => {
  it("plus aucun choix de devise d'affichage pour le chauffeur", () => {
    expect(source).not.toMatch(/value=\{driver\.currency\}/);
  });
  it("la devise de saisie du chauffeur est ramenée à celle du pays", () => {
    expect(source).toMatch(/\(adType === "chauffeur" \|\| adType === "location" \|\| adType === "vente"\) && devisePays && priceCurrency !== devisePays/);
  });
  it("aucun exemple de prix codé en dur dans la tarification chauffeur", () => {
    const debut = source.indexOf("Tarification du service");
    const bloc = source.slice(debut, source.indexOf("Mise à disposition longue durée", debut));
    expect(debut).toBeGreaterThan(-1);
    expect(bloc).not.toMatch(/placeholder="Ex : \d+"/);
  });
});

describe("Fiche chauffeur — contrôles avant publication", () => {
  it("exige carburant, péages et parking : inclus ou en plus", () => {
    expect(corpsValidate).toMatch(/e\.inclus = /);
  });
  it("exige au moins un jour de disponibilité et une journée de 1 à 24 h", () => {
    expect(corpsValidate).toMatch(/e\.horaires = /);
    expect(corpsValidate).toMatch(/e\.heuresParJournee = /);
  });
  it("avec véhicule : description et papiers exigés", () => {
    expect(corpsValidate).toMatch(/e\.vehicule = /);
    expect(corpsValidate).toMatch(/e\.vehDocs = /);
  });
  it("8 h par défaut dans une journée", () => {
    expect(source).toMatch(/heuresParJournee: 8,/);
  });
});

describe("Fiche chauffeur — envoi au serveur", () => {
  it("envoie les champs de la fiche complète", () => {
    for (const champ of ["heuresParJournee", "tarifHeureSupEntered", "experienceAnnees", "permisExpiration", "vehiculeDocuments", "attente"]) {
      expect(corpsEnvoiChauffeur, champ).toContain(champ);
    }
  });
  it("n'envoie plus l'ancienne devise d'affichage d'un brouillon", () => {
    expect(corpsEnvoiChauffeur).toMatch(/currency: undefined/);
  });
});

describe("Récapitulatif chauffeur complet (simulation du 2026-12-12)", () => {
  const recap = source.slice(source.indexOf("<h4>Profil</h4>"), source.indexOf("<h4>Description</h4>"));
  it("décrit le véhicule saisi (marque, modèle, places, valises) au lieu de « type non précisé »", () => {
    expect(recap).not.toMatch(/type non précisé/);
    for (const c of ["driver.vehicule.marque", "driver.vehicule.places", "driver.vehicule.bagages"]) expect(recap).toContain(c);
  });
  it("reprend options, heure supplémentaire, attente et transfert", () => {
    for (const c of ["driver.options", "driver.tarifHeureSup", "driver.attente.gratuiteMinutes", "transfert.actif"]) expect(recap).toContain(c);
  });
});

describe("Cases à cocher atteignables au clavier", () => {
  const css = (f) => fs.readFileSync(path.join(process.cwd(), "src", "pages", f), "utf8");
  it("aucune case du formulaire de publication ni de la réservation n'est en display:none", () => {
    expect(css("VendorSubmit.module.css")).not.toMatch(/\.checkItem input\s*\{\s*display:\s*none/);
    expect(css("VendorSubmit.module.css")).not.toMatch(/\.switchInput\s*\{\s*display:\s*none/);
    expect(css("Booking.module.css")).not.toMatch(/\.optionCheckbox\s*\{\s*display:\s*none/);
    expect(css("Booking.module.css")).not.toMatch(/\.payCard input\[type="radio"\]\s*\{\s*display:\s*none/);
  });
  it("le focus clavier est visible", () => {
    expect(css("VendorSubmit.module.css")).toMatch(/\.checkItem:focus-within/);
    expect(css("VendorSubmit.module.css")).toMatch(/\.switchInput:focus-visible \+ \.switchSlider/);
  });
});
