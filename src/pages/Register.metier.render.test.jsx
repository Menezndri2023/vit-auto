import { describe, it, expect, afterEach, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, simulerApi } from "../test/renderPage";
import Register from "./Register";

// 23/12/2026 : le métier vient du lien de la page Partenaires (publicité
// d'arrivée), et le bouton Google est remplacé par une explication dans le
// navigateur de Facebook / Instagram, où Google refuse la connexion.
const FB_ANDROID = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/490.0.0.38.109;]";

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("Inscription partenaire depuis une publicité", () => {
  it("activite=loisirs : le métier « loisirs » est présélectionné", async () => {
    simulerApi();
    const { container } = renderPage(<Register />, { route: "/register?role=partenaire&activite=loisirs", path: "/register" });
    expect(container.querySelector("#register-activity").value).toBe("loisirs");
  });

  it("métier inconnu dans l'adresse : valeur par défaut", async () => {
    simulerApi();
    const { container } = renderPage(<Register />, { route: "/register?role=partenaire&activite=pirate", path: "/register" });
    expect(container.querySelector("#register-activity").value).toBe("loueur");
  });

  it("activite=chauffeur sans role : le métier suffit à présélectionner « Partenaire »", async () => {
    simulerApi();
    const { container } = renderPage(<Register />, { route: "/register?activite=chauffeur", path: "/register" });
    expect(container.querySelector("#register-activity").value).toBe("chauffeur");
  });

  it("métier inconnu sans role : on reste en « Client »", async () => {
    simulerApi();
    const { container } = renderPage(<Register />, { route: "/register?activite=pirate", path: "/register" });
    expect(container.querySelector("#register-activity")).toBeNull();
  });

  it("navigateur de Facebook : explication au lieu du bouton Google", async () => {
    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "client-test");
    vi.stubGlobal("navigator", { ...navigator, userAgent: FB_ANDROID });
    simulerApi();
    renderPage(<Register />, { route: "/register?role=partenaire", path: "/register" });
    expect(await screen.findByTestId("avis-navigateur-integre")).toBeTruthy();
    expect(screen.getByText(/Connexion Google indisponible ici/)).toBeTruthy();
  });
});
