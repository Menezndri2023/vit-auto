import { describe, it, expect, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, connecter, utilisateurTest, simulerApi, surveillerErreurs, MOTIFS_DE_PLANTAGE } from "../test/renderPage";

import EspaceTransit from "./EspaceTransit";

// Espace des prestataires de la zone Transit dans la langue de l'interface (29/12/2026).
const ID = "6aa00000000000000000e001";
const PRESTATAIRE = utilisateurTest("prestataire");
const dossier = {
  _id: ID, reference: "IMP-2026-0007", statut: "en_cours", etape: "embarque", updatedAt: "2026-12-20T00:00:00.000Z",
  vehicule: { titre: "Toyota Hilux", vin: "JT123" }, origine: { pays: "AE", port: "Jebel Ali" }, destination: { pays: "MA", port: "Casablanca" },
  client: { firstName: "Omar", lastName: "Benali" },
  inspection: { inspecteur: PRESTATAIRE._id, statut: "demandee", formule: "premium" },
  expedition: {}, documents: [{ code: "connaissement", libelle: "Connaissement (B/L)", statut: "a_fournir" }],
};
const reponse = { dossier, etapes: ["en_mer", "arrive_port"], documents: ["connaissement"] };

const ouvrir = (route, lang) => {
  if (lang) localStorage.setItem("vit_lang", lang);
  connecter(PRESTATAIRE);
  localStorage.setItem("vit-auto-user", JSON.stringify(PRESTATAIRE));
  simulerApi({ user: PRESTATAIRE, routes: { [`/api/transit/dossiers/${ID}`]: reponse, "/api/transit/dossiers": { dossiers: [dossier] } } });
  renderPage(<EspaceTransit />, { route, path: route === "/transit" ? "/transit" : "/transit/:id" });
};

describe("Zone Transit — langues", () => {
  afterEach(() => { localStorage.removeItem("vit_lang"); localStorage.removeItem("vit-auto-user"); });

  it("liste en arabe : titre, étape, pays et date traduits", async () => {
    const erreurs = surveillerErreurs();
    ouvrir("/transit", "ar");
    expect(await screen.findByText("تم الشحن", {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText("منطقة العبور")).toBeTruthy();
    expect(screen.getByText(/الإمارات العربية المتحدة → المغرب/)).toBeTruthy();
    expect(screen.getByText(/آخر تحديث في/)).toBeTruthy();
    expect(screen.queryByText(/Zone Transit|Embarqué|Mis à jour/)).toBeNull();
    expect(erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e))).toEqual([]);
  });

  it("dossier en arabe : rapport d'inspection, étapes, expédition et documents traduits", async () => {
    ouvrir(`/transit/${ID}`, "ar");
    expect(await screen.findByText("المرحلة الحالية: تم الشحن", {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText(/تقرير الفحص — فحص متميز/)).toBeTruthy();
    expect(screen.getByText("المحرك")).toBeTruthy();
    expect(screen.getAllByRole("option", { name: "لم يُفحص" }).length).toBeGreaterThan(0);
    expect(screen.getByRole("option", { name: "في البحر" })).toBeTruthy();
    expect(screen.getByText("شركة الملاحة")).toBeTruthy();
    expect(screen.getByText("مطلوب تقديمه")).toBeTruthy();
    expect(screen.getByText("إيداع")).toBeTruthy();
    expect(screen.queryByText(/Étape actuelle|Rapport d'inspection|Compagnie maritime|À fournir|Déposer/)).toBeNull();
  });

  it("dossier en français : textes identiques à ceux d'avant la traduction", async () => {
    ouvrir(`/transit/${ID}`);
    expect(await screen.findByText("Étape actuelle : Embarqué", {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText(/Rapport d'inspection — Inspection premium/)).toBeTruthy();
    expect(screen.getByText("Moteur")).toBeTruthy();
    expect(screen.getByText(/Émirats arabes unis \(Jebel Ali\) → Maroc \(Casablanca\)/)).toBeTruthy();
    expect(screen.getByText("VIN : JT123")).toBeTruthy();
    expect(screen.getByRole("option", { name: "En mer" })).toBeTruthy();
    expect(screen.getByText("Compagnie maritime")).toBeTruthy();
    expect(screen.getByText("À fournir")).toBeTruthy();
    expect(screen.getByText("Le client est prévenu à chaque étape enregistrée.")).toBeTruthy();
  });
});
