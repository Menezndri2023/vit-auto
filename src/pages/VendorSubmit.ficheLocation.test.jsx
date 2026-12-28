/* global process */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

// Pôle Location (exploitant, 2026-12-12) : kilométrage, carburant, assurance,
// âge + années de permis obligatoires ; livraison au choix du loueur ; devise
// du pays imposée. Vérifié sur la SOURCE (comme VendorSubmit.ficheChauffeur).
const lire = (f) => fs.readFileSync(path.join(process.cwd(), "src", "pages", f), "utf8");
const source = lire("VendorSubmit.jsx");
const blocLocation = (() => {
  const debut = source.indexOf('{adType === "location" && <>', source.indexOf('t("pub.bonASavoirClient")'));
  return source.slice(debut, source.indexOf('{adType === "vente" && (', debut));
})();
const corpsValidate = (() => {
  const debut = source.indexOf("const erreursEtape = (s) => {");
  return source.slice(debut, source.indexOf("return e;\n  };", debut));
})();

describe("Fiche location — zéro conversion", () => {
  it("plus de choix de devise de saisie ni d'exemple FCFA dans la tarification location", () => {
    expect(blocLocation).not.toMatch(/handlePriceCurrencyChange/);
    expect(blocLocation).not.toMatch(/placeholder="Ex : \d{4,}"/);
    expect(blocLocation).toMatch(/exempleTarif\("jour"\)/);
  });
  it("la devise d'affichage n'est plus proposée pour la location", () => {
    expect(source).toMatch(/adType === "location" \|\| adType === "vente" \? \(\s*<p[^>]*>\s*\{t\("pub\.devisePays", \{ d: priceCurrency \}\)\}/);
  });
});

describe("Fiche location — champs obligatoires", () => {
  it("kilométrage, carburant, assurance, âge, permis et livraison sont contrôlés avant d'avancer", () => {
    for (const cle of ["e.kilometrage", "e.fuelPolicy", "e.insuranceIncluded", "e.ageMin", "e.permisAnneesMin", "e.livraison"]) {
      expect(corpsValidate, cle).toContain(cle);
    }
  });
  it("l'envoi déclare la fiche actuelle et ses montants tapés", () => {
    for (const cle of ["ficheLocation: 2", "prixKmSupEntered", "franchiseEntered", "livraisonForfaitEntered", "livraisonPrixKmEntered", "permisAnneesMin"]) {
      expect(source, cle).toContain(cle);
    }
  });
  it("le récapitulatif reprend les conditions vues par le client", () => {
    const recap = source.slice(source.indexOf('<h4>{t("pub.conditionsCourt")}</h4>'), source.indexOf('<h4>{t("pub.profil")}</h4>'));
    for (const c of ["vehicle.kmIllimite", "vehicle.fuelPolicy", "vehicle.insuranceIncluded", "vehicle.permisAnneesMin", "vehicle.livraisonActive"]) expect(recap).toContain(c);
  });
});

describe("Réservation — livraison au choix du loueur", () => {
  const booking = lire("Booking.jsx");
  it("plus aucun barème de repli codé en dur (3 + 0,5/km, 3000)", () => {
    expect(booking).not.toMatch(/geoFee \?\? 3000/);
    expect(booking).not.toMatch(/DELIVERY_BASE\s*=/);
  });
  it("la livraison disparaît quand le loueur ne livre pas, et le choix est accessible au clavier", () => {
    expect(booking).toMatch(/livraisonPossible && \(/);
    expect(booking).toMatch(/role="radio" aria-checked=\{pickupMethod === "livraison"\}/);
  });
});
