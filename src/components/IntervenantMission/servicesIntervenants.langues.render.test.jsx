import { describe, it, expect, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, connecter, simulerApi, utilisateurTest } from "../../test/renderPage";
import IntervenantMission from "./IntervenantMission";
import EspaceDocuments from "../DocumentsPro/EspaceDocuments";
import ServiceRequest from "../../pages/ServiceRequest";

// Demande de service, intervenant de la mission, espace documents (28/12/2026) :
// dans la langue choisie ; noms, numéros et messages du serveur inchangés.
const ID = "6b109604e864b2c3ce2a2299";
const ATTENTE = { timeout: 5000 };
const INTERVENANTS = {
  actuel: { id: "d1", nom: "Youssef Amrani", vehicule: null }, remplacable: true,
  intervenants: [{ id: "d2", nom: "Karim Benali", vehicule: "Dacia Lodgy", disponible: true, raison: null }],
};
const PROFIL = { profil: { raisonSociale: "Atlas Location" }, manque: [], droits: {}, pays: "MA", clausesStandard: ["Clause A"] };
const DOCUMENTS = { documents: [{ _id: "x1", numero: "FA-2026-0001", type: "facture", statut: "envoye", totalTTC: 1500, devise: "MAD", destinataire: { nom: "Sara B." } }] };

function monter(lang, ui, routes, options) {
  localStorage.setItem("vit_lang", lang);
  const p = { ...utilisateurTest("partenaire"), entityType: "entreprise" };
  connecter(p);
  simulerApi({ user: p, routes });
  renderPage(ui, options);
}

describe("Services, intervenants et documents — langues", () => {
  afterEach(() => localStorage.removeItem("vit_lang"));

  it("en arabe : chauffeur de la mission et lien de mission traduits", async () => {
    monter("ar", <IntervenantMission bookingId={ID} statut="confirmed" />, { [`/api/bookings/${ID}/intervenants`]: INTERVENANTS });
    expect(await screen.findByText("سائق المهمة", undefined, ATTENTE)).toBeTruthy();
    expect(screen.getByText("Youssef Amrani")).toBeTruthy();
    expect(screen.getByRole("button", { name: "إسناد المهمة" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "إنشاء رابط المهمة" })).toBeTruthy();
    expect(screen.queryByText(/Chauffeur de la mission/)).toBeNull();
  });

  it("en arabe : espace documents (identité, champs, registre) traduit, numéro inchangé", async () => {
    monter("ar", <EspaceDocuments token="t" />, { "/api/documents-pro/profil": PROFIL, "/api/documents-pro/mes-documents": DOCUMENTS });
    expect(await screen.findByText("هويتك على وثائقك", undefined, ATTENTE)).toBeTruthy();
    expect(screen.getByText("العنوان *")).toBeTruthy();
    expect(screen.getByText("FA-2026-0001")).toBeTruthy();
    expect(screen.getByText("فاتورة")).toBeTruthy();
    expect(screen.getByText("مُرسَل")).toBeTruthy();
    expect(screen.queryByText("Documents émis")).toBeNull();
  });

  it("en arabe : demande de service (titre, champs, exemples) traduite", async () => {
    monter("ar", <ServiceRequest />, { "/api/service-requests/mine": { requests: [] } }, { route: "/services/transport", path: "/services/:category" });
    expect(await screen.findByText("طلباتي", undefined, ATTENTE)).toBeTruthy();
    expect(screen.getByText(/النقل الدولي/)).toBeTruthy();
    expect(screen.getByText("وسيلة النقل المرغوبة")).toBeTruthy();
    expect(screen.getByRole("option", { name: "بحري" })).toBeTruthy();
    expect(screen.getAllByPlaceholderText("الدار البيضاء، المغرب").length).toBe(1);
    expect(screen.getByRole("button", { name: "إرسال طلبي" })).toBeTruthy();
  });

  it("en français : textes inchangés", async () => {
    monter("fr", <ServiceRequest />, { "/api/service-requests/mine": { requests: [{ _id: "r1", category: "douanes", status: "approved", vehicleInfo: "Peugeot 3008", quotedAmount: 2000, quotedCurrency: "MAD" }] } }, { route: "/services/douanes", path: "/services/:category" });
    expect(await screen.findByText("Peugeot 3008", undefined, ATTENTE)).toBeTruthy();
    expect(screen.getByText(/Douanes/, { selector: "h1" })).toBeTruthy();
    expect(screen.getByText("Faites dédouaner votre véhicule à l'import ou à l'export. Notre équipe étudie votre dossier et vous propose un devis adapté.")).toBeTruthy();
    expect(screen.getByText(/^Valeur déclarée du véhicule \(/)).toBeTruthy();
    expect(screen.getByPlaceholderText("Côte d'Ivoire")).toBeTruthy();
    expect(screen.getByText("✅ Approuvée")).toBeTruthy();
    expect(screen.getByText(/^Devis proposé : /)).toBeTruthy();
    expect(screen.getByText(/Ce devis se règle directement auprès du prestataire/)).toBeTruthy();
  });
});
