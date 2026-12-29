import { describe, it, expect, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, connecter, utilisateurTest, simulerApi, surveillerErreurs, MOTIFS_DE_PLANTAGE } from "../test/renderPage";

import InsuranceRequest from "./InsuranceRequest";

// Demande d'assurance dans la langue de l'interface (28/12/2026). La prime
// est tenue dans sa devise (champ `devise`) : affichée telle quelle, jamais
// lue comme un montant en dollars.
const demandes = [
  { _id: "6aa0000000000000000000b1", type: "location", vehicleInfo: "Dacia Duster", coveragePeriodMonths: 12, status: "approved", premium: 3000, devise: "MAD", isPaid: false },
  { _id: "6aa0000000000000000000b2", type: "auto", vehicleInfo: "Clio", coveragePeriodMonths: 1, status: "en_etude", premium: null, isPaid: false },
];
const ouvrir = (lang) => {
  if (lang) localStorage.setItem("vit_lang", lang);
  const client = utilisateurTest("client");
  connecter(client);
  simulerApi({ user: client, routes: { "/api/insurance/mine": { requests: demandes } } });
  renderPage(<InsuranceRequest />, { route: "/insurance-request" });
};

describe("Demande d'assurance — langues et devise de la prime", () => {
  afterEach(() => localStorage.removeItem("vit_lang"));

  it("en arabe : formulaire, liste et statuts traduits, prime en DH, statut inconnu sans plantage", async () => {
    const erreurs = surveillerErreurs();
    ouvrir("ar");
    expect(await screen.findByText("تأمين الكراء (مركبة مكتراة)", {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText("طلب تأمين")).toBeTruthy();
    expect(screen.getByText("نوع التأمين")).toBeTruthy();
    expect(await screen.findByText("Dacia Duster · 12 شهر", {}, { timeout: 4000 })).toBeTruthy();
    const prime = screen.getByText(/القسط المقترح:/).textContent;
    expect(prime).toMatch(/3[\s  .,]?000/);
    expect(prime).toMatch(/DH|MAD|د\.م/);
    expect(prime).not.toMatch(/\$|USD/);
    expect(screen.getByText("✅ مقبول")).toBeTruthy();
    expect(screen.getByText("en_etude")).toBeTruthy();
    expect(screen.getByText(/يُدفع هذا القسط مباشرة/)).toBeTruthy();
    expect(screen.queryByText(/Prime proposée|Mes demandes|Type d'assurance/)).toBeNull();
    expect(erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e))).toEqual([]);
  });

  it("en français : textes identiques, prime dans sa devise", async () => {
    ouvrir();
    expect(await screen.findByText("Assurance location (véhicule loué)", {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText("Demande d'assurance")).toBeTruthy();
    expect(screen.getByText("Mes demandes")).toBeTruthy();
    expect(await screen.findByText("Dacia Duster · 12 mois", {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText("Clio · 1 mois")).toBeTruthy();
    const prime = screen.getByText(/Prime proposée :/).textContent;
    expect(prime).toMatch(/3[\s  .,]?000/);
    expect(prime).not.toMatch(/\$|USD/);
    expect(screen.getByText("✅ Approuvée")).toBeTruthy();
  });
});
