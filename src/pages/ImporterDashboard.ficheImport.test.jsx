/* global process */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { controlerFicheIE } from "../utils/ficheImportExport.js";

// Pôle Import-export (exploitant, 2026-12-13) : Incoterm + lieu nommé,
// kilométrage sauf neuf, délai + mode de transport, documents d'export + VIN
// obligatoires ; publication directe ; un seul formulaire d'annonce.
const lire = (f) => fs.readFileSync(path.join(process.cwd(), "src", "pages", f), "utf8");
const tableau = lire("ImporterDashboard.jsx");
const publier = lire("VendorPublish.jsx");
const detail = lire("IEListingDetail.jsx");

const complete = {
  condition: "occasion", mileage: 42000, incoterm: "CIF", portsArrivee: "Casablanca",
  shippingType: "maritime", estimatedDelay: "30-45 jours",
  exportDocumentsAvailable: ["facture"], vin: "ZVW30-1234567",
};

describe("Fiche import-export — miroir front", () => {
  it("fiche vide : mêmes manques et même ordre que le serveur", () => {
    expect(controlerFicheIE({}).map((e) => e.field))
      .toEqual(["incoterm", "mileage", "estimatedDelay", "shippingType", "exportDocumentsAvailable", "vin"]);
  });
  it("fiche complète acceptée ; CIF sans port d'arrivée refusé ; neuf sans km accepté", () => {
    expect(controlerFicheIE(complete)).toEqual([]);
    expect(controlerFicheIE({ ...complete, portsArrivee: " " }).map((e) => e.field)).toEqual(["portsArrivee"]);
    expect(controlerFicheIE({ ...complete, condition: "neuf", mileage: 0 })).toEqual([]);
  });
});

describe("Formulaire d'annonce import-export", () => {
  it("champs obligatoires repérables et drapeau de fiche envoyé", () => {
    for (const id of ["ie-incoterm", "ie-port-depart", "ie-ports-arrivee", "ie-mileage", "ie-delai", "ie-transport", "ie-documents", "ie-vin"]) {
      expect(tableau, id).toContain(`id="${id}"`);
    }
    expect(tableau).toContain("ficheIE: VERSION_FICHE_IE");
    expect(tableau).toContain("controlerFicheIE({ ...f, exportDocumentsAvailable: documents })");
  });
  it("VendorPublish réutilise le formulaire complet au lieu d'un double", () => {
    expect(publier).toContain('import { ListingForm } from "./ImporterDashboard"');
    expect(publier).not.toContain("function IEListingForm");
    expect(publier).not.toContain("soumise pour validation");
    expect(tableau).not.toContain("soumise pour validation");
  });
  it("la page de l'annonce affiche le bon à savoir renvoyé par le serveur", () => {
    expect(detail).toContain('data-testid="bon-a-savoir-import"');
    expect(detail).toContain("setBonASavoir(Array.isArray(d.bonASavoir) ? d.bonASavoir : [])");
  });
});
