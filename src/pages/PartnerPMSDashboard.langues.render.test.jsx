import { describe, it, expect, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, connecter, simulerApi, utilisateurTest } from "../test/renderPage";
import PartnerPMSDashboard from "./PartnerPMSDashboard";
import { _reinitialiserCacheOffre } from "../hooks/useOffrePartenaire";

const ATTENTE = { timeout: 5000 };
const APERCU = {
  leadsStats: { total: 3, nouveau: 2, gagne: 1, conversionRate: 33 },
  quotesStats: { envoye: 1, accepte: 0 },
  vehicles: { total: 4, available: 2 },
  showroom: { isPublished: false },
  leadsByCountry: {}, monthlyLeads: [],
};

function ouvrir(lang, route = "/partner-pms") {
  localStorage.setItem("vit_lang", lang);
  _reinitialiserCacheOffre();
  const p = utilisateurTest("partenaire", { kycStatus: "VERIFIE", firstName: "Sara" });
  connecter(p);
  try { localStorage.setItem("vit-auto-user", JSON.stringify(p)); } catch { /* indisponible */ }
  simulerApi({ user: p, routes: {
    "/api/pms/overview": APERCU,
    "/api/pms/leads": { leads: [{ _id: "l1", status: "nouveau", urgency: "urgent", buyer: { name: "Karim" }, vehicle: { make: "Dacia" }, createdAt: "2026-12-20T10:00:00Z" }], total: 1 },
    "/api/partner-onboarding/my/all": { onboardings: [] },
    "/api/partner/businesses": { businesses: [] },
  } });
  renderPage(<PartnerPMSDashboard />, { route, path: "/partner-pms" });
}

describe("Outils avancés partenaire — langues", () => {
  afterEach(() => localStorage.removeItem("vit_lang"));

  it("en arabe : menu, accueil et indicateurs traduits, plus de texte français", async () => {
    ouvrir("ar");
    expect(await screen.findByText("مرحبًا، Sara", undefined, ATTENTE)).toBeTruthy();
    expect(screen.getByText("الأدوات المتقدمة")).toBeTruthy();
    expect(screen.getAllByText("صالة العرض").length).toBeGreaterThan(0);
    expect(screen.getByText("إجمالي العملاء المحتملين")).toBeTruthy();
    expect(screen.getByText("2 جديد")).toBeTruthy();
    expect(screen.getByText("صالة العرض الخاصة بك لم تُنشر بعد")).toBeTruthy();
    expect(screen.queryByText("Mon Showroom")).toBeNull();
    expect(screen.queryByText(/Bienvenue/)).toBeNull();
  });

  it("en arabe : liste des leads (statut, urgence, filtres) traduite", async () => {
    ouvrir("ar", "/partner-pms?section=leads");
    expect(await screen.findByText("Karim", undefined, ATTENTE)).toBeTruthy();
    expect(screen.getByText("إدارة العملاء المحتملين")).toBeTruthy();
    expect(screen.getByText("عاجل!")).toBeTruthy();
    expect(screen.getByRole("button", { name: "الكل" })).toBeTruthy();
    expect(screen.queryByText("Gestion des Leads")).toBeNull();
  });

  it("en français : textes inchangés", async () => {
    ouvrir("fr");
    expect(await screen.findByText("Bienvenue, Sara", undefined, ATTENTE)).toBeTruthy();
    expect(screen.getByText("Outils avancés")).toBeTruthy();
    expect(screen.getAllByText("Mon Showroom").length).toBeGreaterThan(0);
    expect(screen.getByText("Leads totaux")).toBeTruthy();
    expect(screen.getByText("2 nouveaux")).toBeTruthy();
    expect(screen.getByText("Votre showroom n'est pas encore publié")).toBeTruthy();
  });
});
