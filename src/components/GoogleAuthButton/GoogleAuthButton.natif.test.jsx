import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderPage, simulerApi } from "../../test/renderPage";

// App iOS (2026-12-15) : boutons natifs Apple + Google à la place du bouton du
// site, refusé par Google hors https. Le SDK natif est simulé.
const natif = vi.hoisted(() => ({
  ios: true,
  google: vi.fn(),
  apple: vi.fn(),
}));
vi.mock("../../utils/connexionNative", () => ({
  connexionNativeIos: () => natif.ios,
  connexionGoogleNative: (...a) => natif.google(...a),
  connexionAppleNative: (...a) => natif.apple(...a),
}));

import GoogleAuthButton from "./GoogleAuthButton";
import Login from "../../pages/Login";

beforeEach(() => {
  natif.ios = true;
  natif.google.mockReset();
  natif.apple.mockReset();
  simulerApi({ user: null });
});

describe("Connexion native dans l'app iOS", () => {
  it("affiche Apple puis Google, et transmet les jetons obtenus", async () => {
    const onCredential = vi.fn();
    const onApple = vi.fn();
    natif.google.mockResolvedValueOnce("jeton-google");
    natif.apple.mockResolvedValueOnce({ identityToken: "jeton-apple", firstName: "Salma" });
    renderPage(<GoogleAuthButton onCredential={onCredential} onApple={onApple} />);

    const boutons = screen.getAllByRole("button");
    expect(boutons.map((b) => b.textContent.trim())).toEqual(["Continuer avec Apple", "Continuer avec Google"]);

    fireEvent.click(boutons[1]);
    await waitFor(() => expect(onCredential).toHaveBeenCalledWith("jeton-google"));
    fireEvent.click(boutons[0]);
    await waitFor(() => expect(onApple).toHaveBeenCalledWith({ identityToken: "jeton-apple", firstName: "Salma" }));
  });

  it("bouton inactif (inscription incomplète) : n'ouvre pas le SDK, amène au champ manquant", () => {
    const onDisabledClick = vi.fn();
    renderPage(<GoogleAuthButton onCredential={vi.fn()} onApple={vi.fn()} disabled onDisabledClick={onDisabledClick} />);
    fireEvent.click(screen.getByRole("button", { name: /Apple/ }));
    expect(onDisabledClick).toHaveBeenCalled();
    expect(natif.apple).not.toHaveBeenCalled();
  });

  it("sur la page de connexion, Apple envoie le jeton à /api/auth/oauth/apple", async () => {
    natif.apple.mockResolvedValueOnce({ identityToken: "jeton-apple-0123456789" });
    const appels = [];
    const fetchOrigine = globalThis.fetch;
    globalThis.fetch = vi.fn(async (url, opts) => {
      if (String(url).includes("/api/auth/oauth/apple")) {
        appels.push(JSON.parse(opts.body));
        return new Response(JSON.stringify({ message: "x", code: "OAUTH_NO_ACCOUNT" }), { status: 404 });
      }
      return fetchOrigine(url, opts);
    });
    try {
      renderPage(<Login />, { route: "/login" });
      fireEvent.click(screen.getByRole("button", { name: /Continuer avec Apple/ }));
      await waitFor(() => expect(appels).toHaveLength(1));
      expect(appels[0].identityToken).toBe("jeton-apple-0123456789");
      expect(appels[0].majeur).toBeUndefined(); // connexion : jamais de création de compte
    } finally {
      globalThis.fetch = fetchOrigine;
    }
  });

  it("sur le site (hors app iOS) : pas de boutons natifs", () => {
    natif.ios = false;
    renderPage(<GoogleAuthButton onCredential={vi.fn()} onApple={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /Continuer avec Apple/ })).toBeNull();
  });
});
