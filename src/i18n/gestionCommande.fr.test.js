/* global process */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import gestionCommande from "./gestionCommande";
import { ETAPES_CHAUFFEUR } from "../constants/parcoursChauffeur";
import { LIBELLE_ECHEANCE } from "../constants/echeancier";

// Les tables du tableau de bord partenaire (statuts, parcours, paiements…)
// gardent leur texte français, qui sert de repli quand une clé manque. Ce test
// relit ces tables dans le source et vérifie que le français du module de
// traductions leur est identique : en français, l'affichage ne change pas.
const SOURCE = fs.readFileSync(path.join(process.cwd(), "src/pages/VendorDashboard.jsx"), "utf8");
const bloc = (debut) => {
  const i = SOURCE.indexOf(debut);
  expect(i, debut).toBeGreaterThan(-1);
  return SOURCE.slice(i, SOURCE.indexOf("\n};", i));
};
const fr = (cle) => gestionCommande[cle]?.fr;

describe("gestion d'une commande — français identique aux tables du tableau de bord", () => {
  it("statuts de réservation", () => {
    const paires = [...bloc("const BS = {").matchAll(/^\s+("À confirmer"|\w+):\s*\{ label: "([^"]+)"/gm)];
    expect(paires.length).toBeGreaterThan(10);
    for (const [, code, label] of paires) {
      const cle = code === '"À confirmer"' ? "pending" : code;
      expect(fr(`gc.bs.${cle}`), code).toBe(label);
    }
  });

  it("vérification d'identité et moyens de paiement", () => {
    const kyc = [...bloc("const KYC_CFG = {").matchAll(/^\s+(\w+):\s*\{ label: "([^"]+)"/gm)];
    expect(kyc.length).toBe(4);
    for (const [, code, label] of kyc) expect(fr(`gc.kyc.${code}`), code).toBe(label);
    const pay = [...bloc("const PAY_LABELS = {").matchAll(/(\w+): "([^"]+)"/g)];
    expect(pay.length).toBe(8);
    for (const [, code, label] of pay) expect(fr(`gc.pay.${code}`), code).toBe(label);
  });

  it("parcours par type de commande : badge, étapes, descriptions, boutons, rendez-vous", () => {
    const wf = bloc("const ORDER_WORKFLOWS = {");
    const debuts = [...wf.matchAll(/^ {2}(\w+): \{$/gm)];
    expect(debuts.map((m) => m[1])).toEqual(["location_agence", "location_domicile", "vente", "chauffeur", "leasing", "piece", "import_export"]);
    let verifies = 0;
    debuts.forEach((m, i) => {
      const sub = m[1];
      const corps = wf.slice(m.index, debuts[i + 1]?.index ?? wf.length);
      const badge = corps.match(/badge: "([^"]+)"/)[1];
      expect(fr(`gc.wf.${sub}.badge`), sub).toBe(badge);
      for (const [, s, reste] of corps.matchAll(/\{ s:"(\w+)",(.*)\},?$/gm)) {
        const l = reste.match(/^\s*l:"([^"]+)"/);
        if (l) { expect(fr(`gc.wf.${sub}.s.${s}`), `${sub}.${s}`).toBe(l[1]); verifies++; }
        const d = reste.match(/desc:"([^"]+)"/);
        if (d) { expect(fr(`gc.wf.${sub}.d.${s}`), `${sub}.d.${s}`).toBe(d[1]); verifies++; }
      }
      for (const [, st, label] of corps.matchAll(/^\s+(\w+): \{ fn:"\w+",\s*label:"([^"]+)"/gm)) {
        expect(fr(`gc.wf.${sub}.b.${st}`), `${sub}.b.${st}`).toBe(label); verifies++;
      }
      for (const [champ, cle] of [["rdvLabel", "rdv"], ["rdvPresentLabel", "rdvP"], ["rdvAbsentLabel", "rdvA"]]) {
        const v = corps.match(new RegExp(`${champ}: "([^"]+)"`));
        if (v) { expect(fr(`gc.wf.${sub}.${cle}`), `${sub}.${cle}`).toBe(v[1]); verifies++; }
      }
    });
    expect(verifies).toBeGreaterThan(80);
  });

  it("mission chauffeur, échéancier et ancienneté déclarée", () => {
    for (const e of ETAPES_CHAUFFEUR) expect(fr(`gc.ch.${e.statut}`), e.statut).toBe(e.chauffeur);
    for (const [code, label] of Object.entries(LIBELLE_ECHEANCE)) expect(fr(`gc.ech.${code}`), code).toBe(label);
    const anc = [...SOURCE.match(/const LIBELLE_ANCIENNETE = \{([^}]+)\}/)[1].matchAll(/"?(\w+)"?: "([^"]+)"/g)];
    expect(anc.length).toBe(3);
    for (const [, code, label] of anc) expect(fr(`gc.anc.${code}`), code).toBe(label);
  });
});
