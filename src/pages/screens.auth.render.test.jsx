import { describe, it, expect, beforeEach } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderPage, simulerApi, surveillerErreurs, MOTIFS_DE_PLANTAGE } from "../test/renderPage";

import Login from "./Login";
import Register from "./Register";
import ImportExport from "./ImportExport";

// Connexion, inscription et vitrine Import/Export. Ces deux premiers écrans
// dépendent de GoogleOAuthProvider, fourni par renderPage — il vit dans
// main.jsx et non dans App.jsx, ce qui est facile à oublier.

describe("Connexion, inscription et Import/Export — rendu", () => {
  let erreurs;
  beforeEach(() => { erreurs = surveillerErreurs(); simulerApi({ user: null }); });

  const verifier = (nom) => {
    const plantages = erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e));
    expect(plantages, `${nom} a levé une exception :\n${plantages.join("\n---\n")}`).toEqual([]);
    expect(screen.queryByText(/Une erreur s'est produite/i), `${nom} : ErrorBoundary déclenché`).toBeNull();
  };

  it("Connexion", () => { renderPage(<Login />, { route: "/login" }); verifier("Connexion"); });
  it("Inscription", () => { renderPage(<Register />, { route: "/register" }); verifier("Inscription"); });
  it("Import / Export", () => { renderPage(<ImportExport />, { route: "/import-export" }); verifier("Import/Export"); });

  // Exploitant, 2026-10-27 : trois services, et trois seulement, chacun menant
  // à ce qui existe réellement.
  it("Import / Export présente les trois services avec leurs vraies destinations", () => {
    renderPage(<ImportExport />, { route: "/import-export" });
    const section = screen.getByRole("heading", { name: /Trois services, un seul compte/i }).closest("section");
    const titres = [...section.querySelectorAll("h3")].map((h) => h.textContent);
    expect(titres).toEqual(["Vehicle Trade", "Parts Trade", "Logistique"]);
    const liens = [...section.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(liens).toContain("/import-export/listings");
    expect(liens).toContain("/catalogue?mode=Pieces&vente=import");
    expect(liens).toContain("/transit/inscription");
    expect(liens).toContain("/logistique");                  // demande de transport, mise en relation gratuite
    // Jamais présenté comme transporteur ou transitaire.
    expect(section.textContent).toMatch(/ni transporteur ni transitaire/);
  });

  // Le nom des champs n'était porté que par le `placeholder` : il disparaît
  // dès la première frappe, et celui qui relit son formulaire ne sait plus
  // quel champ il regarde. Un intitulé <label> associé reste affiché — et
  // c'est aussi la seule chose qu'un lecteur d'écran annonce.
  it("chaque champ de l'inscription porte un intitulé qui lui est associé", () => {
    renderPage(<Register />, { route: "/register" });
    const sansIntitule = [...document.querySelectorAll("form input, form select")]
      .filter((champ) => champ.type !== "radio" && champ.type !== "hidden")
      .filter((champ) => {
        const intitule = champ.id && document.querySelector(`label[for="${champ.id}"]`);
        return !intitule || !intitule.textContent.trim();
      })
      .map((champ) => champ.name || champ.id || champ.type);
    expect(sansIntitule, "champs sans intitulé associé").toEqual([]);
  });

  it("le choix client / partenaire est visible sans ouvrir de menu", () => {
    renderPage(<Register />, { route: "/register" });
    // C'était un <select> : les deux options n'apparaissaient qu'une fois le
    // menu ouvert, alors que ce choix change la nature du compte.
    const boutons = document.querySelectorAll('form input[name="role"][type="radio"]');
    expect(boutons.length, "deux choix de profil affichés").toBe(2);
    expect(screen.getByText(/Partenaire/)).toBeTruthy();
  });

  // 2026-12-10 : un chauffeur ne fournit que son permis et son CV — le
  // registre de commerce lui était demandé s'il choisissait « entreprise ».
  // 2026-12-21 : le registre devient FACULTATIF (badge « Entreprise vérifiée »).
  it("registre de commerce : plus demandé à l'inscription, annoncé comme facultatif (2026-12-21)", () => {
    renderPage(<Register />, { route: "/register" });
    fireEvent.click(document.querySelector('form input[name="role"][value="partenaire"]'));
    fireEvent.change(document.getElementById("register-entityType"), { target: { name: "entityType", value: "entreprise" } });
    fireEvent.change(document.getElementById("register-activity"), { target: { name: "activity", value: "loueur" } });
    expect(document.getElementById("register-rccm")).toBeNull();
    expect(document.body.textContent).toContain("Le registre de commerce est facultatif");
    expect(document.body.textContent).toContain("Entreprise vérifiée");
    expect(document.body.textContent).not.toContain("sera nécessaire pour publier, en plus");
  });
});
