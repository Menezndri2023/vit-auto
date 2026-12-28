import { describe, it, expect, afterEach } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderPage, simulerApi, connecter, utilisateurTest } from "../test/renderPage";
import VendorSubmit from "./VendorSubmit";

// Publication d'annonce traduite (sous-lot D1, 28/12/2026) : étapes, résumés,
// choix du type et messages de contrôle suivent la langue choisie ; en
// français, les textes restent mot pour mot ceux d'avant.
const IDENTITE = { typePubliant: "particulier", prenom: "Salma", nom: "Bennani", telephone: "+212600000000", ville: "Casablanca", adresse: "Maarif" };

function monter(lang, extraBrouillon = {}, userExtra = { partnerActivity: "loueur" }) {
  localStorage.setItem("vit_lang", lang);
  const p = utilisateurTest("partenaire", { id: "u-langues", kycStatus: "VERIFIE", ...userExtra });
  localStorage.setItem("vit_vendor_draft_v1_u-langues", JSON.stringify({ formatSaisie: 2, identity: IDENTITE, ...extraBrouillon }));
  connecter(p);
  simulerApi({ user: p });
  renderPage(<VendorSubmit />, { route: "/vendor/submit", path: "/vendor/submit" });
}

afterEach(() => localStorage.clear());

describe("Publication d'annonce — langues", () => {
  it("en arabe : étape, résumé, type et bouton traduits", async () => {
    monter("ar");
    expect(await screen.findByText("الخطوة 1 من 4 — المركبة")).toBeTruthy();
    const span = (re) => screen.findByText((_, el) => el?.tagName === "SPAN" && re.test(el.textContent || ""));
    expect(await span(/^نُشر بواسطة/)).toHaveTextContent("نُشر بواسطة Salma Bennani");
    expect(await span(/^الإعلان:/)).toHaveTextContent("كراء مركبة");
    expect(screen.queryByText(/Étape|Publié par|Location de véhicule/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "تعديل" }));
    expect(await screen.findByText(/هويتك/)).toBeTruthy();
    expect(screen.getByText("العنوان الدقيق *")).toBeTruthy();
  });

  it("en arabe : choix du type et message de contrôle de la fiche chauffeur", async () => {
    monter("ar", {}, {});
    expect(await screen.findByText("ما الخدمة التي تريد تقديمها؟")).toBeTruthy();
    expect(screen.getByText("خدمة سائق")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /خدمة سائق/ }));
    expect(await screen.findByText("الخطوة 1 من 4 — السائق")).toBeTruthy();
    expect(screen.getByText("الاسم الشخصي للسائق *")).toBeTruthy();
  });

  it("en arabe : formulaire « Bon à savoir », navigation et contrôle", async () => {
    monter("ar", { adType: "location", formatEtapes: 2, step: 2, vehicle: { title: "Dacia Duster", marque: "Dacia", modele: "Duster" } });
    expect(await screen.findByText("الخطوة 2 من 4 — معلومات مفيدة")).toBeTruthy();
    expect(screen.getByText("انشر إعلانًا")).toBeTruthy();
    expect(screen.getByText("معلومات مفيدة للعميل")).toBeTruthy();
    expect(screen.getByText("عدد الكيلومترات *")).toBeTruthy();
    expect(screen.getByText("غير محدود")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /التالي/ }));
    expect(await screen.findByText("حدد الكيلومترات: غير محدودة أو محدودة")).toBeTruthy();
    expect(screen.getByRole("button", { name: /السابق/ })).toBeTruthy();
  });

  it("en français : textes inchangés", async () => {
    monter("fr");
    expect(await screen.findByText(/Étape 1 sur 4 — Le véhicule/)).toBeTruthy();
    const span = (re) => screen.findByText((_, el) => el?.tagName === "SPAN" && re.test(el.textContent || ""));
    expect(await span(/^Publié par/)).toHaveTextContent("Publié par Salma Bennani · +212600000000 · Casablanca");
    expect(await span(/^Annonce :/)).toHaveTextContent("Location de véhicule");
    fireEvent.click(screen.getByRole("button", { name: "Modifier" }));
    expect(await screen.findByText(/Votre identité/)).toBeTruthy();
    expect(screen.getByText("Adresse exacte *")).toBeTruthy();
  });
});
