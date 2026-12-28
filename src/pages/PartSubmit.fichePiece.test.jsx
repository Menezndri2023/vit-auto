/* global process */
import { describe, it, expect, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { I18nProvider } from "../context/I18nContext";

// Pôle Pièces (exploitant, 2026-12-13) : compatibilité, garantie, retour/échange
// et état détaillé (occasion, reconditionnée) obligatoires ; exemples de prix
// dans la devise du pays.

// Objets stables, comme les vrais contextes (voir ActivitySubmit.ficheActivite.test.jsx).
const ctx = vi.hoisted(() => ({
  auth: { token: "t", user: { country: "MA", firstName: "Casa" } },
  vehicles: { addPart: () => Promise.resolve({ status: "pending" }) },
  currency: { COUNTRIES_CONFIG: [{ code: "MA", currency: "MAD" }, { code: "FR", currency: "EUR" }], currencyCode: "EUR" },
  toast: { success: () => {}, error: () => {} },
}));
vi.mock("../context/AuthContext", () => ({ useAuth: () => ctx.auth }));
vi.mock("../context/VehicleContext", () => ({ useVehicles: () => ctx.vehicles }));
vi.mock("../context/CurrencyContext", () => ({ useCurrency: () => ctx.currency }));
vi.mock("../context/ToastContext", () => ({ useToast: () => ctx.toast }));
vi.mock("../utils/apiClient", () => ({ api: { get: () => Promise.resolve({ businesses: [] }) } }));

const { default: PartSubmit } = await import("./PartSubmit.jsx");
const source = fs.readFileSync(path.join(process.cwd(), "src", "pages", "PartSubmit.jsx"), "utf8");
const publier = () => fireEvent.click(screen.getByRole("button", { name: "Publier la pièce" }));
const selectEtat = () => [...document.querySelectorAll("select")].find((s) => [...s.options].some((o) => o.value === "occasion"));

// Parcours en 4 étapes (22/12/2026) : la pièce → bon à savoir → prix et
// disponibilité → photos et aperçu.
const suivant = () => fireEvent.click(screen.getByRole("button", { name: "Suivant →" }));
const etapePiece = () => {
  fireEvent.change(screen.getByPlaceholderText("Ex : Plaquettes de frein avant Bosch — Golf 5/6"), { target: { value: "Plaquettes avant" } });
  fireEvent.change(screen.getByPlaceholderText("Ex : 1K0698151"), { target: { value: "1K0698151" } });
  suivant();
};
const etapeBonASavoir = () => {
  fireEvent.change(document.querySelector("#piece-garantie"), { target: { value: "12" } });
  fireEvent.click(screen.getByLabelText("Ni retour ni échange"));
  suivant();
};

describe("Formulaire pièce — parcours en 4 étapes", () => {
  it("étape 1 : la pièce ; référence ou véhicule compatible exigé avant « Suivant »", () => {
    render(<I18nProvider><MemoryRouter><PartSubmit /></MemoryRouter></I18nProvider>);
    expect(screen.getByText("Étape 1 sur 4 — La pièce")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Publier la pièce" })).toBeNull();
    suivant();
    expect(screen.getByText("Titre requis")).toBeTruthy();
    expect(screen.getByText(/la référence \(OEM \/ constructeur\) ou au moins un véhicule compatible/)).toBeTruthy();
    expect(screen.getByText("Étape 1 sur 4 — La pièce")).toBeTruthy();
  });

  it("étape 2 : garantie et retour exigés ; pas d'état testé pour une pièce neuve", () => {
    render(<I18nProvider><MemoryRouter><PartSubmit /></MemoryRouter></I18nProvider>);
    etapePiece();
    expect(screen.getByText("Étape 2 sur 4 — Bon à savoir")).toBeTruthy();
    suivant();
    expect(screen.getByText(/Indiquez la garantie en mois/)).toBeTruthy();
    expect(screen.getByText(/Précisez si vous acceptez le retour/)).toBeTruthy();
    expect(screen.queryByRole("radiogroup", { name: "Pièce testée" })).toBeNull();
  });

  it("occasion : état testé demandé ; retour accepté : délai demandé", () => {
    render(<I18nProvider><MemoryRouter><PartSubmit /></MemoryRouter></I18nProvider>);
    fireEvent.change(selectEtat(), { target: { value: "occasion" } });
    etapePiece();
    expect(screen.getByRole("radiogroup", { name: "Pièce testée" })).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Accepté"));
    expect(document.querySelector("#piece-retour-jours")).toBeTruthy();
    fireEvent.change(document.querySelector("#piece-garantie"), { target: { value: "0" } });
    suivant();
    expect(screen.getByText(/sous combien de jours le retour est accepté/)).toBeTruthy();
    expect(screen.getByText(/précisez si elle a été testée et fonctionne/)).toBeTruthy();
  });

  it("étape 3 : prix en MAD (exemple du pays), prix exigé", () => {
    render(<I18nProvider><MemoryRouter><PartSubmit /></MemoryRouter></I18nProvider>);
    etapePiece();
    etapeBonASavoir();
    expect(screen.getByText("Étape 3 sur 4 — Prix et disponibilité")).toBeTruthy();
    expect(screen.getByText("Tous vos prix sont en MAD, la devise de votre pays.")).toBeTruthy();
    expect(screen.getByPlaceholderText("Ex : 380")).toBeTruthy();
    expect(source).not.toMatch(/placeholder="Ex : 380"/);
    expect(source).not.toMatch(/placeholder="Ex : 15"/);
    suivant();
    expect(screen.getByText("Prix requis")).toBeTruthy();
  });

  it("étape 4 : aperçu ; publier sans photo reste sur l'étape 4", () => {
    render(<I18nProvider><MemoryRouter><PartSubmit /></MemoryRouter></I18nProvider>);
    etapePiece();
    etapeBonASavoir();
    fireEvent.change(document.querySelector("#piece-prix"), { target: { value: "380" } });
    suivant();
    expect(screen.getByText("Étape 4 sur 4 — Photos et aperçu")).toBeTruthy();
    expect(screen.getByText(/380 MAD · sur commande/)).toBeTruthy();
    expect(screen.getByText(/Garantie : 12 mois · ni retour ni échange/)).toBeTruthy();
    publier();
    expect(screen.getByText("Au moins une photo est requise")).toBeTruthy();
  });

  it("l'envoi porte fichePiece: 2 et tous les champs de la fiche", () => {
    const envoi = source.slice(source.indexOf("await addPart({"), source.indexOf("setResult(saved)"));
    for (const cle of ["fichePiece: VERSION_FICHE_PIECE", "garantieMois: Number(garantieMois)", "retourAccepte,", "retourJours: retourAccepte ? Number(retourJours) : null", "etatTeste: condition === \"neuf\" ? null : etatTeste", "etatRemarque:"]) {
      expect(envoi).toContain(cle);
    }
    expect(source).toContain("const VERSION_FICHE_PIECE = 2;");
  });
});

describe("Commande d'une pièce — source", () => {
  const cmd = fs.readFileSync(path.join(process.cwd(), "src", "pages", "PartOrder.jsx"), "utf8");
  it("Bon à savoir et règle d'annulation lus sur la fiche serveur", () => {
    expect(cmd).toContain('data-testid="bon-a-savoir-piece"');
    // Libellé traduit depuis le 27/12/2026 (« Annulation : » → t("fiche.cancellation")),
    // règle commune traduite par son code (utils/bonASavoir.js).
    expect(cmd).toContain('{t("fiche.cancellation")} {libelleAnnulation(t, extras.annulation)}.');
  });
});
