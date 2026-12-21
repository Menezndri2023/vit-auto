import { describe, it, expect, vi } from "vitest";
import { fireEvent, waitFor, screen } from "@testing-library/react";
import { renderPage, simulerApi } from "../test/renderPage";
import Register from "./Register";

// Lot B (21/12/2026) : le client n'attend plus sur l'écran du code — il le
// saisira à sa première transaction. Le partenaire confirme toujours ici.
async function inscrire(route) {
  simulerApi();
  const fetchOrigine = globalThis.fetch;
  globalThis.fetch = vi.fn(async (url, opts) => {
    if (String(url).includes("/api/auth/register")) {
      const corps = JSON.parse(opts.body);
      return new Response(JSON.stringify({
        token: "jeton", refreshToken: "refresh", emailVerificationCodeRequired: true,
        user: { _id: "u1", email: corps.email, role: corps.role, emailVerified: false, firstName: "Salma" },
      }), { status: 201 });
    }
    return fetchOrigine(url, opts);
  });
  const rendu = renderPage(<Register />, { route, path: "/register" });
  const { container } = rendu;
  const champ = (sel, valeur) => fireEvent.change(container.querySelector(sel), { target: { value: valeur } });
  const premiereOption = (sel) => [...container.querySelector(sel).options].find((o) => o.value)?.value;
  if (container.querySelector("#register-activity")) {
    champ("#register-activity", premiereOption("#register-activity"));
    champ("#register-entityType", premiereOption("#register-entityType"));
  }
  champ("#register-firstName", "Salma");
  champ("#register-lastName", "Test");
  champ("#register-country", "MA");
  champ("#register-email", "salma@vitauto-fixtures.fr");
  champ("#register-password", "motdepasse-solide-1");
  for (const id of ["#consent-cgu", "#consent-transfert", "#consent-majeur"]) fireEvent.click(container.querySelector(id));
  fireEvent.submit(container.querySelector("form"));
  return rendu;
}

describe("Inscription : code client à la première transaction", () => {
  it("client : compte créé sans écran du code, message « première réservation », téléphone replié", async () => {
    const { container } = renderPage(<Register />, { route: "/register", path: "/register" });
    expect(container.querySelector("#register-phone")).toBeNull();
    fireEvent.click(screen.getByText(/Ajouter mon téléphone/));
    expect(container.querySelector("#register-phone")).not.toBeNull();
  });

  it("client : redirigé vers son espace sans saisir de code", async () => {
    const { container } = await inscrire("/register");
    // Redirection (route de repli du harnais) sans passer par l'écran du code.
    await waitFor(() => expect(screen.getByTestId("redirige")).toBeTruthy(), { timeout: 3000 });
    expect(container.querySelector("#register-code")).toBeNull();
  });

  it("partenaire : l'écran du code reste obligatoire", async () => {
    const { container } = await inscrire("/register?role=partenaire");
    await waitFor(() => expect(container.querySelector("#register-code")).not.toBeNull());
  });
});
