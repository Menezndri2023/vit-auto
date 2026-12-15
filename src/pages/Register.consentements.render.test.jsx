import { describe, it, expect } from "vitest";
import { renderPage, simulerApi } from "../test/renderPage";
import Register from "./Register";

// Inscription (2026-11-02) : les accords se lisent juste avant « Créer mon
// compte », et les champs propres à Google ne s'affichent qu'après un clic sur
// le bouton Google — jamais en double d'emblée. Depuis le 2026-12-14 : une case
// « J'ai 18 ans ou plus » remplace la date de naissance, plus de confirmation
// du mot de passe ni de numéro de registre à l'inscription.
describe("Inscription : accords et parcours Google", () => {
  it("les accords précèdent immédiatement le bouton de création ; aucun champ Google avant le clic", () => {
    simulerApi();
    const { container } = renderPage(<Register />, { route: "/register" });
    const formulaire = container.querySelector("form");
    const enfants = [...formulaire.children];
    const iBouton = enfants.findIndex((e) => e.matches("button[type=submit]"));
    expect(enfants[iBouton - 1]?.tagName).toBe("FIELDSET");
    expect(enfants[iBouton - 1].querySelectorAll("input[type=checkbox]")).toHaveLength(3);
    // Trois cases (CGU, transfert, majorité), aucune en double à l'ouverture.
    expect(container.querySelectorAll("input[type=checkbox]")).toHaveLength(3);
    expect(container.querySelector("#consent-majeur")).not.toBeNull();
    expect(container.textContent).toContain("J'ai 18 ans ou plus.");
    // Ni date de naissance, ni confirmation, ni registre de commerce.
    expect(container.querySelectorAll("input[type=date]")).toHaveLength(0);
    expect(container.querySelector("#register-confirmPassword")).toBeNull();
    expect(container.querySelector("input[name=rccm]")).toBeNull();
  });
});
