import { describe, it, expect, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, connecter, utilisateurTest } from "../test/renderPage";
import VendorSubmit from "./VendorSubmit";

// 26/12/2026 : un chauffeur particulier publie son propre profil — son nom est
// déjà connu du compte, on ne le lui redemande plus. Une société saisit celui
// de son chauffeur : champs vides.
afterEach(() => localStorage.clear());

const monter = (entityType) => {
  const p = utilisateurTest("partenaire", { id: `u-${entityType}`, firstName: "Karim", lastName: "Benali", entityType, partnerActivity: "chauffeur" });
  try { localStorage.setItem("vit-auto-user", JSON.stringify(p)); } catch { /* stockage indisponible */ }
  connecter(p);
  return renderPage(<VendorSubmit />, { route: "/vendor?type=chauffeur", path: "/vendor" });
};

describe("Profil chauffeur — nom prérempli", () => {
  it("chauffeur particulier : prénom et nom repris du compte", async () => {
    const { container } = monter("particulier");
    expect(await screen.findByText(/Profil du chauffeur/, {}, { timeout: 8000 })).toBeTruthy();
    expect(container.querySelector('input[name="firstName"]').value).toBe("Karim");
    expect(container.querySelector('input[name="lastName"]').value).toBe("Benali");
  });

  it("société : nom du chauffeur à saisir", async () => {
    const { container } = monter("entreprise");
    expect(await screen.findByText(/Profil du chauffeur/, {}, { timeout: 8000 })).toBeTruthy();
    expect(container.querySelector('input[name="firstName"]').value).toBe("");
  });
});
