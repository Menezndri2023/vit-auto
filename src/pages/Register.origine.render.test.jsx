import { describe, it, expect, vi } from "vitest";
import { fireEvent, waitFor } from "@testing-library/react";
import { renderPage, simulerApi } from "../test/renderPage";
import Register from "./Register";

// Origine de l'inscription (2026-12-16) : l'adresse venue de /partenaires
// (from=partenaires, utm_*) part avec la création du compte, une seule fois.
async function soumettre(route) {
  simulerApi();
  const corps = [];
  const fetchOrigine = globalThis.fetch;
  globalThis.fetch = vi.fn(async (url, opts) => {
    if (String(url).includes("/api/auth/register")) {
      corps.push(JSON.parse(opts.body));
      return new Response(JSON.stringify({ message: "arrêt du test" }), { status: 400 });
    }
    return fetchOrigine(url, opts);
  });
  try {
    const { container } = renderPage(<Register />, { route, path: "/register" });
    const champ = (sel, valeur) => fireEvent.change(container.querySelector(sel), { target: { value: valeur } });
    const premiereOption = (sel) => [...container.querySelector(sel).options].find((o) => o.value)?.value;
    if (container.querySelector("#register-activity")) {
      champ("#register-activity", premiereOption("#register-activity"));
      champ("#register-entityType", premiereOption("#register-entityType"));
    }
    champ("#register-firstName", "Salma");
    champ("#register-lastName", "Test");
    champ("#register-country", "MA");
    champ("#register-email", "salma@exemple.test");
    champ("#register-password", "motdepasse-solide-1");
    for (const id of ["#consent-cgu", "#consent-transfert", "#consent-majeur"]) fireEvent.click(container.querySelector(id));
    fireEvent.submit(container.querySelector("form"));
    await waitFor(() => expect(corps).toHaveLength(1));
    return corps[0];
  } finally {
    globalThis.fetch = fetchOrigine;
  }
}

describe("Inscription : origine transmise au serveur", () => {
  it("venue de /partenaires avec une campagne : from et utm_* nettoyés", async () => {
    const corps = await soumettre("/register?role=partenaire&from=partenaires&utm_source=Facebook&utm_campaign=lancement");
    expect(corps.role).toBe("partenaire");
    expect(corps.origine).toEqual({ from: "partenaires", utm_source: "facebook", utm_campaign: "lancement" });
  });

  it("sans origine dans l'adresse : aucun champ origine envoyé", async () => {
    const corps = await soumettre("/register");
    expect(corps.origine).toBeUndefined();
  });
});
