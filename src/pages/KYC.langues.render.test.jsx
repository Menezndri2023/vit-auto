import { describe, it, expect, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, connecter, simulerApi, utilisateurTest } from "../test/renderPage";
import KYC from "./KYC";

// apiClient lit le content-type ; simulerApi n'en fournit pas.
function avecEnTetesJson() {
  const base = globalThis.fetch;
  globalThis.fetch = async (...a) => ({ headers: new Headers({ "content-type": "application/json" }), ...(await base(...a)) });
}

function ouvrir(lang, statut) {
  localStorage.setItem("vit_lang", lang);
  const client = utilisateurTest("client");
  connecter(client);
  simulerApi({ user: client, routes: { "/api/kyc/status": statut } });
  avecEnTetesJson();
  renderPage(<KYC />, { route: "/kyc" });
}

describe("Vérification d'identité — langues", () => {
  afterEach(() => localStorage.removeItem("vit_lang"));

  it("en arabe : en-tête, étapes et coordonnées traduites, plus aucun texte français", async () => {
    ouvrir("ar", { emailVerified: true, hasEmail: true, kycStatus: "EN_ATTENTE" });
    expect(await screen.findByText("بيانات الاتصال")).toBeTruthy();
    expect(screen.getByText("التحقق من الهوية (KYC)")).toBeTruthy();
    expect(screen.getByText("أكمل ملفك للوصول إلى حجوزات VIT AUTO.")).toBeTruthy();
    expect(screen.getByText("صورة ذاتية")).toBeTruthy();
    expect(screen.getByText("البريد الإلكتروني")).toBeTruthy();
    expect(screen.getByRole("button", { name: "متابعة ←" })).toBeTruthy();
    expect(screen.queryByText("Coordonnées de contact")).toBeNull();
    expect(screen.queryByText(/Vérification d'identité KYC/)).toBeNull();
  });

  it("en arabe : le résultat vérifié (statut, texte, bouton) est traduit", async () => {
    ouvrir("ar", { emailVerified: true, hasEmail: true, kycStatus: "VERIFIE", kycScore: 100, kycSubmittedAt: null });
    expect(await screen.findByText("تم التحقق من الهوية")).toBeTruthy();
    expect(screen.getByText("تم التحقق من هويتك. يمكنك الوصول إلى جميع الحجوزات.")).toBeTruthy();
    expect(screen.getByText("النتيجة: 100 / 100")).toBeTruthy();
    expect(screen.getByRole("button", { name: /الوصول إلى الحجوزات/ })).toBeTruthy();
    expect(screen.queryByText(/IDENTITÉ VÉRIFIÉE/)).toBeNull();
  });

  it("en français : textes inchangés", async () => {
    ouvrir("fr", { emailVerified: true, hasEmail: true, kycStatus: "EN_ATTENTE" });
    expect(await screen.findByText("Coordonnées de contact")).toBeTruthy();
    expect(screen.getByText("Vérification d'identité KYC")).toBeTruthy();
    expect(screen.getByText("Complétez votre dossier pour accéder aux réservations VIT AUTO.")).toBeTruthy();
    expect(screen.getByText("Adresse email")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Continuer →" })).toBeTruthy();
  });
});
