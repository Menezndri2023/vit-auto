/* global process */
import { describe, it, expect, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { controleHoraireActivite, heureLocale, libelleHoraires } from "../utils/horairesActivite.js";

// Pôle Loisirs (exploitant, 2026-12-12) : fiche obligatoire (âge, inclus,
// rendez-vous, niveau), horaires du partenaire, devise du pays imposée.

// Objets stables, comme les vrais contextes (voir TestDriveRequestModal.creneaux.test.jsx).
const ctx = vi.hoisted(() => ({
  auth: { token: "t", user: { country: "MA", firstName: "Agadir" } },
  vehicles: { addActivity: () => Promise.resolve({ status: "pending" }) },
  currency: { COUNTRIES_CONFIG: [{ code: "MA", currency: "MAD" }, { code: "FR", currency: "EUR" }], currencyCode: "EUR" },
  toast: { success: () => {}, error: () => {} },
}));
vi.mock("../context/AuthContext", () => ({ useAuth: () => ctx.auth }));
vi.mock("../context/VehicleContext", () => ({ useVehicles: () => ctx.vehicles }));
vi.mock("../context/CurrencyContext", () => ({ useCurrency: () => ctx.currency }));
vi.mock("../context/ToastContext", () => ({ useToast: () => ctx.toast }));
vi.mock("../utils/apiClient", () => ({ api: { get: () => Promise.resolve({ businesses: [] }) } }));

const { default: ActivitySubmit } = await import("./ActivitySubmit.jsx");
const source = fs.readFileSync(path.join(process.cwd(), "src", "pages", "ActivitySubmit.jsx"), "utf8");

describe("Formulaire activité — devise du pays imposée", () => {
  it("la devise est celle du pays du partenaire (MAD), sans sélecteur ni exemple fixe", () => {
    render(<MemoryRouter><ActivitySubmit /></MemoryRouter>);
    expect(screen.getByText("Tous vos prix sont en MAD, la devise de votre pays.")).toBeTruthy();
    expect(document.querySelector("#act-prix").getAttribute("placeholder")).toBe("Ex : 400");
    expect(source).not.toMatch(/CURRENCIES\.map/);
    expect(source).not.toMatch(/placeholder="Ex : 40"/);
  });
});

describe("Formulaire activité — fiche obligatoire", () => {
  it("publier sans la fiche affiche chaque manque ; horaires par défaut tous les jours 09:00–18:00", () => {
    render(<MemoryRouter><ActivitySubmit /></MemoryRouter>);
    expect(document.querySelector("#act-h-debut").value).toBe("09:00");
    expect(document.querySelector("#act-h-fin").value).toBe("18:00");
    expect(screen.getAllByRole("checkbox", { checked: true }).length).toBeGreaterThanOrEqual(7);
    fireEvent.click(screen.getByRole("button", { name: "Publier l'activité" }));
    expect(screen.getByText(/Indiquez l'âge minimum/)).toBeTruthy();
    expect(screen.getByText(/Précisez pour chaque élément s'il est inclus ou non/)).toBeTruthy();
    expect(screen.getByText(/Indiquez le point de rendez-vous/)).toBeTruthy();
    expect(screen.getByText(/Précisez si les débutants sont acceptés/)).toBeTruthy();
  });

  it("chaque élément inclus se choisit Inclus / Non inclus ; une plage inversée est refusée", () => {
    render(<MemoryRouter><ActivitySubmit /></MemoryRouter>);
    for (const nom of ["Équipement", "Encadrement / moniteur", "Assurance", "Transport"]) {
      expect(screen.getByRole("radiogroup", { name: nom })).toBeTruthy();
    }
    fireEvent.change(document.querySelector("#act-h-debut"), { target: { value: "19:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Publier l'activité" }));
    expect(screen.getByText("L'heure de fin doit suivre l'heure de début.")).toBeTruthy();
  });

  it("l'envoi porte ficheActivite: 2 et tous les champs de la fiche", () => {
    const envoi = source.slice(source.indexOf("await addActivity({"), source.indexOf("setResult(saved)"));
    for (const cle of ["ficheActivite: 2", "ageMin: Number(ageMin)", "inclus,", "pointRendezVous: pointRendezVous.trim()", "debutantAccepte,", "restrictions: restrictions.trim()", "horaires,"]) {
      expect(envoi).toContain(cle);
    }
  });
});

describe("Horaires du partenaire — contrôle côté client (miroir du serveur)", () => {
  const h = { jours: ["lun", "mar"], debut: "09:00", fin: "18:00" };
  it("heure locale du pays, pas du navigateur", () => {
    // Maroc : UTC+1 jusqu'à tzdata 2026a, UTC+0 depuis — on vérifie que le
    // fuseau Africa/Casablanca est lu, sans figer le décalage.
    const casablanca = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Casablanca", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date("2027-01-12T09:30:00.000Z"));
    expect(heureLocale("2027-01-12T09:30:00.000Z", "MA")).toEqual({ jour: "mar", hhmm: casablanca });
    expect(heureLocale("2027-01-12T09:30:00.000Z", "FR")).toEqual({ jour: "mar", hhmm: "10:30" });
    expect(heureLocale("2027-01-12T09:30:00.000Z", "CI")).toEqual({ jour: "mar", hhmm: "09:30" });
  });
  it("jour fermé, avant l'ouverture, fin après la fermeture ; fin pile à la fermeture acceptée", () => {
    expect(controleHoraireActivite(h, { debut: "2027-01-13T10:00:00Z", pays: "CI" })).toMatch(/mercredi/);
    expect(controleHoraireActivite(h, { debut: "2027-01-12T08:00:00Z", pays: "CI" })).toMatch(/de 09:00 à 18:00/);
    expect(controleHoraireActivite(h, { debut: "2027-01-12T17:30:00Z", dureeMinutes: 60, pays: "CI" })).toMatch(/fermeture/);
    expect(controleHoraireActivite(h, { debut: "2027-01-12T16:00:00Z", dureeMinutes: 120, pays: "CI" })).toBeNull();
    expect(controleHoraireActivite(null, { debut: "2027-01-13T03:00:00Z", pays: "CI" })).toBeNull();
  });
  it("libellé des horaires", () => {
    expect(libelleHoraires({ jours: ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"], debut: "09:00", fin: "18:00" })).toBe("tous les jours, de 09:00 à 18:00");
    expect(libelleHoraires(h)).toBe("lundi, mardi, de 09:00 à 18:00");
  });
});

describe("Réservation d'une activité — source", () => {
  const resa = fs.readFileSync(path.join(process.cwd(), "src", "pages", "ActivityBooking.jsx"), "utf8");
  it("bouton bloqué hors horaires ou âge non confirmé ; confirmation d'âge envoyée", () => {
    expect(resa).toMatch(/!!horsHoraires \|\| \(ageMin > 0 && !ageConfirme\)/);
    expect(resa).toContain("ageConfirme: ageMin > 0 ? ageConfirme : undefined");
    expect(resa).toContain('data-testid="bon-a-savoir-activite"');
  });
});
