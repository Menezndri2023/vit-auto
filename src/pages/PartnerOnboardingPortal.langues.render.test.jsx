import { describe, it, expect, afterEach } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderPage, connecter, simulerApi, utilisateurTest } from "../test/renderPage";
import PartnerOnboardingPortal from "./PartnerOnboardingPortal";

// Adhésion à l'Offre Partenaire Fondateur (28/12/2026) : dans la langue choisie ;
// le texte de l'accord reste en français (la version française fait foi).
const ATTENTE = { timeout: 5000 };

function ouvrir(lang, adhesion = {}) {
  localStorage.setItem("vit_lang", lang);
  const p = utilisateurTest("partenaire", { kycStatus: "VERIFIE", firstName: "Amine", lastName: "Test" });
  connecter(p);
  simulerApi({ user: p, routes: {
    "/api/partner-onboarding/adhesion/apercu": { texte: "ACCORD DE PARTENARIAT FONDATEUR — texte de test" },
    "/api/partner-onboarding/adhesion": {
      offreOuverte: true, finInscriptions: "2027-06-30T12:00:00Z", partenaireVerifie: true, fondateur: false, retire: false,
      finOffre: null, dossier: { activity: "loueur", legalEntityType: "particulier", raisonSociale: "" }, ...adhesion,
    },
  } });
  renderPage(<PartnerOnboardingPortal />, { route: "/partner-onboarding", path: "/partner-onboarding" });
}

describe("Offre Partenaire Fondateur — langues", () => {
  afterEach(() => localStorage.removeItem("vit_lang"));

  it("en arabe : les 3 étapes traduites, accord en français avec mention", async () => {
    ouvrir("ar");
    expect(await screen.findByText("ما يتضمّنه العرض", undefined, ATTENTE)).toBeTruthy();
    expect(screen.getByText("الانخراط في عرض الشريك المؤسس")).toBeTruthy();
    expect(screen.getByText(/الفضاء الاحترافي مجانًا لمدة 12 شهرًا/)).toBeTruthy();
    expect(screen.queryByText(/Facultative et sans frais/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "متابعة" }));
    expect(screen.getByLabelText("مهنتك الرئيسية")).toBeTruthy();
    expect(screen.getByText("فرد")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "قراءة الاتفاق" }));
    expect(await screen.findByText(/texte de test/, undefined, ATTENTE)).toBeTruthy();
    expect(screen.getByText("الاتفاق محرّر باللغة الفرنسية؛ والنسخة الفرنسية هي المعتمدة.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "التوقيع وتفعيل العرض" })).toBeTruthy();
  });

  it("en arabe : partenaire déjà Fondateur, date au format de la langue", async () => {
    ouvrir("ar", { fondateur: true, finOffre: "2027-12-28T12:00:00Z", dossier: { signeLe: "2026-12-28T12:00:00Z", signataire: "Amine Test" } });
    expect(await screen.findByText("أنت شريك مؤسس", undefined, ATTENTE)).toBeTruthy();
    expect(screen.getByText(/عرضك ساري المفعول إلى غاية/)).toBeTruthy();
    expect(screen.getByText(/من طرف Amine Test/)).toBeTruthy();
    expect(screen.queryByText(/décembre/)).toBeNull();
  });

  it("en français : textes inchangés, sans mention de version", async () => {
    ouvrir("fr", { fondateur: true, finOffre: "2027-12-28T12:00:00Z", dossier: { signeLe: "2026-12-28T12:00:00Z", signataire: "Amine Test", referenceNumber: "PF-1" } });
    expect(await screen.findByText("Vous êtes Partenaire Fondateur", undefined, ATTENTE)).toBeTruthy();
    expect(screen.getByText((_, el) => el?.tagName === "P" && el.textContent.replace(/\s+/g, " ").trim()
      === "Votre offre est active jusqu'au 28 décembre 2027 : badge sur vos annonces, Espace Pro offert et commission de la grille Fondateur.")).toBeTruthy();
    expect(screen.getByText((_, el) => el?.tagName === "P" && el.textContent.replace(/\s+/g, " ").trim()
      === "Accord signé en ligne le 28 décembre 2026 par Amine Test (réf. PF-1).")).toBeTruthy();
    expect(screen.queryByText(/la version française fait foi/)).toBeNull();
  });
});
