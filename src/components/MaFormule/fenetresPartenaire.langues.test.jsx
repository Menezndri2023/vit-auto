import { describe, it, expect, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, simulerApi } from "../../test/renderPage";
import { _reinitialiserCacheOffre } from "../../hooks/useOffrePartenaire";
import MaFormule from "./MaFormule";
import MissionsChauffeur from "../MissionsChauffeur/MissionsChauffeur";
import PartnerSectors from "../PartnerSectors/PartnerSectors";
import PartnerCalendar from "../PartnerCalendar/PartnerCalendar";

// Lot F3 (31/12/2026) : fenêtres de l'espace partenaire dans la langue de la
// page — « Ma formule », « Mes missions », secteurs, calendrier.
const ATTENTE = { timeout: 5000 };
const MAINTENANT = new Date("2026-12-11T10:00:00Z").getTime();

describe("Espace partenaire — lot F3 traduit", () => {
  beforeEach(() => { localStorage.clear(); _reinitialiserCacheOffre(); });

  it("Ma formule en anglais : titre, inclus, taux et rentabilité", async () => {
    localStorage.setItem("vit_lang", "en");
    simulerApi({ routes: { "/api/partner-onboarding/availability": { available: false } } });
    renderPage(
      <MaFormule statut="gratuit" activites={["loueur"]} prixPro={{ montant: 299, devise: "MAD" }}
        commissions={{ actuelle: { location: 0.15 }, avecPro: { location: 0.1 } }} />,
      { route: "/vendor/dashboard", path: "/vendor/dashboard" },
    );
    expect(await screen.findByRole("heading", { name: "My plan" }, ATTENTE)).toBeInTheDocument();
    expect(screen.getByText("No sign-up or listing fees.")).toBeInTheDocument();
    expect(screen.getByText("Support within 72 h")).toBeInTheDocument();
    expect(screen.getAllByText("Rental")).toHaveLength(2); // grille actuelle + avec le Pro
    expect(screen.getByText("The Pro plan (299 DH per month) pays for itself from 5,980 DH of rentals per month.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Upgrade to the Pro Space/ })).toBeInTheDocument();
  });

  it("Mes missions en espagnol : statut, bouton, durée et temps restant", () => {
    localStorage.setItem("vit_lang", "es");
    simulerApi();
    const mission = {
      id: "m1", type: "chauffeur", status: "confirmed", reference: "VIT-CHAUFF-m1",
      firstName: "Amine", lastName: "Kadiri",
      chauffeur: { date: new Date(MAINTENANT + 2 * 3600e3).toISOString(), unite: "journee", quantite: 2, lieuDepart: "Aéroport" },
    };
    renderPage(<MissionsChauffeur orders={[mission]} maintenant={MAINTENANT} />);
    expect(screen.getByRole("heading", { name: "Mis servicios" })).toBeInTheDocument();
    expect(screen.getByText("Servicio aceptado")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Salgo a recoger al cliente/ })).toBeInTheDocument();
    expect(screen.getByText("2 día(s)")).toBeInTheDocument();
    expect(screen.getByText(/dentro de 2 h/)).toBeInTheDocument();
    expect(screen.getByText("· Cliente: Amine K")).toBeInTheDocument();
  });

  it("Mes missions en français : libellés d'origine inchangés", () => {
    simulerApi();
    const mission = { id: "m2", type: "chauffeur", status: "pending", chauffeur: { date: new Date(MAINTENANT + 3 * 86400e3).toISOString(), heures: 4 } };
    renderPage(<MissionsChauffeur orders={[mission]} maintenant={MAINTENANT} />);
    expect(screen.getByText("Nouvelle demande")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Accepter la mission/ })).toBeInTheDocument();
    expect(screen.getByText("4 h")).toBeInTheDocument();
    expect(screen.getByText(/dans 3 j/)).toBeInTheDocument();
  });

  it("Secteurs en anglais : plan, quota et demande en attente", async () => {
    localStorage.setItem("vit_lang", "en");
    simulerApi({ routes: { "/api/partner-sectors/me": {
      plan: "free", maxSecteurs: 1,
      secteurs: [{ secteur: "loueur", label: "Location", actives: 2, quota: 3 }],
      demandes: [{ _id: "d1", secteur: "vendeur", status: "pending", createdAt: "2026-12-20T10:00:00Z" }],
      secteursDisponibles: [],
    } } });
    renderPage(<PartnerSectors />);
    expect(await screen.findByText("Rental", {}, ATTENTE)).toBeInTheDocument();
    expect(screen.getByText(/2 active listing\(s\)/)).toBeInTheDocument();
    expect(screen.getByText(/Pending request: Sales \(submitted on December 20, 2026\)/)).toBeInTheDocument();
    expect(screen.queryByText(/annonce/)).toBeNull();
  });

  it("Calendrier en arabe : bouton du jour et légende", () => {
    localStorage.setItem("vit_lang", "ar");
    simulerApi();
    renderPage(<PartnerCalendar bookings={[]} />);
    expect(screen.getByRole("button", { name: "اليوم" })).toBeInTheDocument();
    expect(screen.getByText("🚗 الكراء")).toBeInTheDocument();
  });
});
