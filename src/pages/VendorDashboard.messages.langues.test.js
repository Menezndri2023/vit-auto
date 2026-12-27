// Messages des actions du tableau de bord partenaire : plus aucun texte
// français en dur dans les notifications, confirmations et invites — tout
// passe par le module « messagesTableauBord » (28/12/2026).
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import messages from "../i18n/messagesTableauBord.js";

const source = fs.readFileSync(path.join(process.cwd(), "src/pages/VendorDashboard.jsx"), "utf8");

describe("Tableau de bord partenaire — messages d'action traduits", () => {
  it("aucune notification, confirmation ou invite en texte brut", () => {
    const enDur = source.match(/\b(toastSuccess|toastError|confirm|prompt)\(\s*["'`]/g) || [];
    expect(enDur).toEqual([]);
  });

  it("chaque clé tbm.* utilisée existe dans le module", () => {
    const cles = [...new Set([...source.matchAll(/t\("(tbm\.[A-Za-z0-9]+)"/g)].map((m) => m[1]))];
    expect(cles.length).toBeGreaterThan(80);
    expect(cles.filter((c) => !messages[c])).toEqual([]);
  });

  it("le français reste identique à l'ancien texte", () => {
    expect(messages["tbm.cmdAcceptee"].fr).toBe("Commande acceptée.");
    expect(messages["tbm.txEnrAttente"].fr).toBe("Transaction enregistrée — {p}. Attente validation client.");
    expect(messages["tbm.cmdAcceptee"].ar).not.toBe(messages["tbm.cmdAcceptee"].fr);
  });
});
