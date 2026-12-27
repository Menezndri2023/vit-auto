/* global process */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import ongletsPartenaire from "./ongletsPartenaire";
import { PARTNER_CANCEL_REASONS } from "../constants/bookingCancelReasons";

// Les tables du tableau de bord partenaire gardent leur texte français en
// repli : en français, l'affichage ne doit pas changer.
const SOURCE = fs.readFileSync(path.join(process.cwd(), "src/pages/VendorDashboard.jsx"), "utf8");
const bloc = (debut) => {
  const i = SOURCE.indexOf(debut);
  expect(i, debut).toBeGreaterThan(-1);
  return SOURCE.slice(i, SOURCE.indexOf("};", i));
};
const fr = (cle) => ongletsPartenaire[cle]?.fr;

describe("onglets partenaire — français identique aux tables du tableau de bord", () => {
  it("lignes de facture de commission", () => {
    const paires = [...bloc("const LIBELLE_LIGNE_FACTURE = {").matchAll(/"?([\w-]+)"?: "([^"]+)"/g)];
    expect(paires.length).toBe(8);
    for (const [, code, label] of paires) expect(fr(`op.fin.ligne.${code}`), code).toBe(label);
  });

  it("statuts de « Mes réservations personnelles »", () => {
    const paires = [...bloc("const STATUS_COLORS = {").matchAll(/^\s+("À confirmer"|\w+):\s*\{ label:"([^"]+)"/gm)];
    expect(paires.length).toBe(11);
    for (const [, code, label] of paires) {
      const cle = code === '"À confirmer"' ? "pending" : code;
      expect(fr(`op.res.s.${cle}`), code).toBe(label);
    }
  });

  it("motifs de refus d'une commande", () => {
    for (const [code, label] of PARTNER_CANCEL_REASONS) expect(fr(`op.ref.m.${code}`), code).toBe(label);
  });
});
