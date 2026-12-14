import { describe, it, expect, vi, beforeEach } from "vitest";
import { act } from "react";
import { waitFor } from "@testing-library/react";
import { renderPage, connecter, utilisateurTest } from "../test/renderPage";
import AdminPanel from "./AdminPanel";

// AdminPanel.render.test.jsx vérifie que le panneau s'ouvre — mais toujours
// sur le MÊME onglet, celui par défaut. Or le panneau en compte 44, chacun
// avec ses propres états, ses propres appels et ses propres hooks : un
// plantage propre à un onglet ne se voyait nulle part, ni au lint, ni au
// build, ni dans la suite serveur (aucun d'eux n'exécute un composant React).
//
// Ce fichier ouvre CHAQUE onglet atteignable depuis le menu et vérifie qu'il
// se rend sans lever d'exception. Un seul montage : le harnais se fige
// au-delà de cinq par fichier, et de toute façon changer d'onglet ne remonte
// pas le composant — c'est justement ce qu'on veut éprouver.

describe("Panneau d'administration — tous les onglets", () => {
  let erreursConsole;

  beforeEach(() => {
    erreursConsole = [];
    vi.spyOn(console, "error").mockImplementation((...args) => {
      erreursConsole.push(args.map(String).join(" "));
    });
  });

  const PLANTAGE = /before initialization|is not a function|Cannot read propert|is not defined|Rendered (more|fewer) hooks|Objects are not valid as a React child/;

  // ── Pourquoi ce test a son propre budget de temps ───────────────────────
  // Il ouvre les ~40 onglets du panneau d'administration, un par un, dans le
  // plus gros composant du projet. Mesuré seul le 2026-09-25 : **16,8 s**, soit
  // plus de la moitié du budget global de 30 s. Il tenait donc uniquement tant
  // que rien d'autre ne tournait en parallèle — et il s'est mis à échouer
  // systématiquement dès que trois fichiers de test ont été ajoutés ailleurs.
  //
  // Le budget est porté à 90 s POUR CE TEST. Aucune assertion n'est touchée :
  // ce qui était faux, c'est la mesure du temps qu'il lui faut, pas ce qu'il
  // vérifie. Le relancer jusqu'à ce qu'il passe aurait masqué une fragilité
  // qui aurait fini par bloquer un push sans rapport avec sa cause.
  it("chaque onglet du menu s'ouvre sans lever d'exception", { timeout: 90000 }, async () => {
    connecter(utilisateurTest("admin", { adminScope: [] }));
    const { container } = renderPage(<AdminPanel />, { route: "/admin" });

    // L'authentification se résout de façon ASYNCHRONE : au premier rendu
    // `isAuthenticated` est encore faux et le panneau retourne `null`. Sans
    // cette attente, on inspecterait un écran vide — et tout passerait.
    await waitFor(() => {
      expect(container.querySelectorAll("button").length).toBeGreaterThan(10);
    }, { timeout: 5000 });

    // Menu à 29 entrées (14/12/2026) : chaque entrée porte data-onglet ;
    // une entrée qui regroupe plusieurs écrans affiche des sous-onglets
    // (data-sous-onglet). Chaque écran est ouvert : entrée, puis chacun de
    // ses sous-onglets.
    const entrees = [...container.querySelectorAll("button[data-onglet]")];
    expect(entrees.length, "entrées du menu").toBeGreaterThanOrEqual(25);

    const casses = [];
    const ecrans = new Set();
    const essayer = (bouton, nom) => {
      const avant = erreursConsole.length;
      act(() => { bouton.click(); });
      const nouvelles = erreursConsole.slice(avant).filter((e) => PLANTAGE.test(e));
      const repli = /Une erreur s'est produite/i.test(container.textContent || "");
      if (nouvelles.length || repli) casses.push(`${nom} → ${repli ? "ErrorBoundary" : nouvelles[0].slice(0, 160)}`);
    };
    for (const id of entrees.map((b) => b.dataset.onglet)) {
      const entree = container.querySelector(`button[data-onglet="${id}"]`);
      const nom = (entree.textContent || "").trim().slice(0, 40);
      essayer(entree, nom);
      const sous = [...container.querySelectorAll("button[data-sous-onglet]")].map((b) => b.dataset.sousOnglet);
      if (!sous.length) { ecrans.add(id); continue; }
      for (const k of sous) {
        const b = container.querySelector(`button[data-sous-onglet="${k}"]`);
        if (!b) { casses.push(`${nom} › ${k} → sous-onglet introuvable`); continue; }
        essayer(b, `${nom} › ${(b.textContent || "").trim().slice(0, 30)}`);
        if (b.getAttribute("aria-current") !== "page" && !container.querySelector(`button[data-sous-onglet="${k}"][aria-current="page"]`)) casses.push(`${nom} › ${k} → pas marqué actif`);
        ecrans.add(k);
      }
    }

    // Le compte est affirmé, pas seulement l'absence d'échec : sans lui, un
    // sélecteur devenu caduc ferait passer le test en ne cliquant sur rien.
    expect(ecrans.size, "écrans réellement parcourus").toBeGreaterThanOrEqual(45);
    expect(casses, `écrans en échec (${casses.length}/${ecrans.size}) :\n${casses.join("\n")}`).toEqual([]);
  });
});
