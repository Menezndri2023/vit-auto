/* global process */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { resumeOffreFinancement, MENTION_RESERVE } from "../utils/ficheLeasing.js";
import gestionCommande from "../i18n/gestionCommande.js";

// Pôle Leasing / Crédit (exploitant, 2026-12-13) : organisme, frais de dossier,
// option d'achat, kilométrage obligatoires ; situation déclarée du client ;
// le vendeur statue. Vérifié sur la SOURCE (formulaires) et sur l'utilitaire.
const lire = (f) => fs.readFileSync(path.join(process.cwd(), "src", "pages", f), "utf8");
const vendeur = lire("VendorSubmit.jsx");
const blocLeasing = vendeur.slice(vendeur.indexOf("LEASING OPTION"), vendeur.indexOf("CRÉDIT CLASSIQUE OPTION"));
const blocCredit = vendeur.slice(vendeur.indexOf("CRÉDIT CLASSIQUE OPTION"), vendeur.indexOf("CRÉDIT CLASSIQUE OPTION") + 9000);

describe("Formulaire vendeur — offre de financement", () => {
  it("exemples dans la devise du pays, plus aucun « Ex : 20000 » fixe", () => {
    expect(blocLeasing).not.toMatch(/placeholder="Ex : 20000"|placeholder="Ex : 3500"/);
    expect(blocCredit).not.toMatch(/placeholder="Ex : 20000"|placeholder="Ex : 3500"/);
    expect(blocLeasing).toContain('exempleTarif("apport")');
  });
  it("leasing : organisme, frais de dossier, option d'achat, km et km supplémentaire ; crédit : organisme et frais", () => {
    for (const id of ["leasing-organisme", "leasing-fraisDossier", "leasing-optionAchat", "leasing-kmAnnuel", "leasing-prixKmSup"]) expect(blocLeasing, id).toContain(`id="${id}"`);
    for (const id of ["credit-organisme", "credit-fraisDossier"]) expect(blocCredit, id).toContain(`id="${id}"`);
    expect(vendeur).toContain("ficheLeasing: 2");
    expect(vendeur).toContain('e.leasing = "Leasing : nommez l\'organisme financeur');
  });
});

describe("Demande du client et décision du vendeur", () => {
  const resa = lire("Booking.jsx");
  const tableau = lire("VendorDashboard.jsx");
  it("situation déclarée exigée et envoyée, sans document", () => {
    // Parcours en 3 étapes (22/12/2026) : l'offre acceptée à l'étape 1, la
    // situation déclarée à l'étape 2 (« Vos informations »).
    expect(resa).toContain("(isLeasing && !leasingAccepted)");
    expect(resa).toContain("(isLeasing && !situationComplete)");
    expect(resa).toContain("demandeFinancement: 2");
    expect(resa).toContain('id="fin-revenus"');
  });
  it("le vendeur accepte ou refuse le financement depuis son tableau de bord", () => {
    expect(tableau).toContain("/financing-response");
    // Libellé traduit (27/12/2026) : le source appelle la clé, le français vit dans le module.
    expect(tableau).toContain('t("gc.m.accepterFin")');
    expect(gestionCommande["gc.m.accepterFin"].fr).toBe("Accepter le financement");
  });
});

describe("Bon à savoir de l'offre (miroir du serveur)", () => {
  it("mêmes libellés que le serveur, mention de réserve en dernier", () => {
    const l = resumeOffreFinancement({ organisme: "Banque", fraisDossier: 0, optionAchat: 30000, kmAnnuel: 15000, prixKmSup: 2 }, "leasing", (x) => `${x} DH`);
    expect(l[0]).toBe("Organisme financeur : Banque");
    expect(l[1]).toBe("Sans frais de dossier");
    expect(l.at(-1)).toBe(MENTION_RESERVE);
    expect(resumeOffreFinancement({ optionAchat: 1 }, "credit")).toEqual([]);
  });
});
