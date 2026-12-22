/* global process */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { EQUIPEMENTS_VENTE, RE_VIN, normaliserVin } from "../constants/ficheVente";
import { EQUIPEMENTS_VENTE as EQUIPEMENTS_SERVEUR, RE_VIN as RE_VIN_SERVEUR } from "../../server/utils/ficheVente.js";

// Modification d'une annonce vente (22/12/2026) : numéro de châssis, 1re mise
// en circulation et équipements se corrigent après publication, comme à la
// publication (mêmes constantes que VendorSubmit et le serveur).
const source = fs.readFileSync(path.join(process.cwd(), "src", "pages", "VendorDashboard.jsx"), "utf8");

describe("Fiche vente — modification d'annonce", () => {
  it("le formulaire reprend et renvoie les trois champs, seulement pour une vente", () => {
    expect(source).toContain('vin:                v.vin || ""');
    expect(source).toContain('miseEnCirculation:  v.miseEnCirculation || ""');
    const vente = source.slice(source.indexOf('if (editForm.type === "vente") {\n        patch.priceForSale'), source.indexOf("patch.leasing = {"));
    for (const cle of ["patch.vin = normaliserVin(editForm.vin);", "patch.miseEnCirculation =", "patch.equipements = editForm.equipements;"]) expect(vente).toContain(cle);
    expect(source).toContain('id="edit-vin"');
    expect(source).toContain('id="edit-mec" type="month"');
  });

  it("VIN : normalisé puis contrôlé comme sur le serveur", () => {
    expect(normaliserVin(" vf1-rfb0 06 5 1 234 567 ")).toBe("VF1RFB00651234567");
    expect(RE_VIN.test(normaliserVin("VF1RFB00651234567"))).toBe(true);
    expect(RE_VIN.test("VF1RFB0065123456O")).toBe(false); // lettre O interdite
    expect(RE_VIN.test("VF1RFB0065123456")).toBe(false); // 16 caractères
  });

  it("mêmes équipements (clés et libellés) et même contrôle du VIN que le serveur", () => {
    expect(EQUIPEMENTS_VENTE).toEqual(Object.entries(EQUIPEMENTS_SERVEUR));
    expect(RE_VIN.source).toBe(RE_VIN_SERVEUR.source);
  });
});
