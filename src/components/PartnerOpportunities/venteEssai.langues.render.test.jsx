import { describe, it, expect, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, connecter, simulerApi, utilisateurTest } from "../../test/renderPage";
import PartnerOpportunities from "./PartnerOpportunities";
import TestDriveRequestModal from "../TestDriveRequest/TestDriveRequestModal";

// Vente par demande d'essai (28/12/2026) : partenaire et client dans la langue choisie.
const lead = {
  _id: "6b109604e864b2c3ce2a2299", reference: "VIT-LEAD-2026-000010", status: "TEST_DRIVE_SCHEDULED", requestType: "test_drive",
  listingSnapshot: { title: "Peugeot 3008 GT", currency: "MAD" },
  client: { firstName: "Salma", lastName: "Idrissi", phone: "+212600000501" }, contactDisclosed: true,
  appointment: { date: "2027-01-10T10:00:00.000Z", time: "10:00", address: "Showroom Agdal" },
  attribution: { windowDays: 90 },
};
const creneaux = { jours: ["lun", "mar"], debut: "09:00", fin: "17:00" };

function opportunites(lang) {
  localStorage.setItem("vit_lang", lang);
  const p = { ...utilisateurTest("partenaire"), entityType: "particulier" };
  connecter(p);
  simulerApi({ user: p, routes: { "/api/sales-leads/partner": { leads: [lead] }, "/api/sales-leads/partner/stats": { stats: null } } });
  renderPage(<PartnerOpportunities />);
}

function formulaire(lang) {
  localStorage.setItem("vit_lang", lang);
  const c = utilisateurTest("client");
  connecter(c);
  simulerApi({ user: c, routes: {} });
  renderPage(<TestDriveRequestModal open vehicle={{ _id: "v1", name: "Peugeot 208", ville: "Casablanca" }} essaiCreneaux={creneaux} />);
}

describe("Vente par demande d'essai — langues", () => {
  afterEach(() => localStorage.removeItem("vit_lang"));

  it("en arabe : opportunités du partenaire (titre, statut, filtres, actions) traduites", async () => {
    opportunites("ar");
    expect(await screen.findByText("Peugeot 3008 GT", {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText("فرصي")).toBeTruthy();
    expect(screen.getAllByText("تم تأكيد التجربة").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /نتيجة الطلب/ })).toBeTruthy();
    expect(screen.queryByText("Mes opportunités")).toBeNull();
    expect(screen.queryByText("Essai confirmé")).toBeNull();
  });

  it("en arabe : formulaire de demande d'essai (jours du vendeur, créneaux, bouton) traduit", async () => {
    formulaire("ar");
    expect(await screen.findByText("طلب تجربة")).toBeTruthy();
    expect(screen.getByTestId("creneaux-vendeur").textContent).toBe("يستقبل البائع أيام الاثنين, الثلاثاء، من 09:00 إلى 17:00.");
    expect(screen.getAllByRole("radio").map((b) => b.textContent)).toEqual(["صباحًا", "بعد الظهر", "آخر"]);
    expect(screen.getByRole("button", { name: "إرسال طلب التجربة" })).toBeTruthy();
    expect(screen.queryByText(/Demander un essai/)).toBeNull();
  });

  it("en français : textes inchangés", async () => {
    opportunites("fr");
    expect(await screen.findByText("Peugeot 3008 GT", {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText("Mes opportunités")).toBeTruthy();
    expect(screen.getAllByText("Essai confirmé").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /Résultat de la demande/ })).toBeTruthy();
    expect(screen.getByText(/RDV :/)).toBeTruthy();
  });
});
