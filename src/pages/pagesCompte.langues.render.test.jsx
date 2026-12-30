import { describe, it, expect, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, simulerApi } from "../test/renderPage";
import ForgotPassword from "./ForgotPassword";
import ResetPassword from "./ResetPassword";
import VerifyEmail from "./VerifyEmail";
import Desinscription from "./Desinscription";
import DesabonnementAlerte from "./DesabonnementAlerte";
import cpt from "../i18n/pagesCompte";

// Pages de compte ouvertes depuis un e-mail ou un SMS (30/12/2026) : traduites
// dans la langue choisie, texte français inchangé.
const choisirLangue = (code) => { try { localStorage.setItem("vit_lang", code); } catch { /* stockage indisponible */ } };
afterEach(() => { try { localStorage.removeItem("vit_lang"); } catch { /* idem */ } });

describe("Pages de compte — en arabe", () => {
  it("mot de passe oublié", async () => {
    choisirLangue("ar");
    simulerApi({ routes: { "/api/auth/canaux": { sms: false } } });
    renderPage(<ForgotPassword />, { route: "/forgot-password" });
    expect(await screen.findByText(cpt["cpt.oubliTitre"].ar)).toBeTruthy();
    expect(screen.getByText(cpt["cpt.envoyerLien"].ar)).toBeTruthy();
    expect(screen.queryByText("Mot de passe oublié")).toBeNull();
  });

  it("nouveau mot de passe, lien incomplet puis formulaire", async () => {
    choisirLangue("ar");
    simulerApi({ routes: {} });
    const { unmount } = renderPage(<ResetPassword />, { route: "/reset-password" });
    expect(await screen.findByText(cpt["cpt.lienIncomplet"].ar)).toBeTruthy();
    unmount();
    renderPage(<ResetPassword />, { route: "/reset-password?phone=%2B212600000000", path: "/reset-password" });
    expect(await screen.findByText(cpt["cpt.codeSmsAu"].ar.replace("{tel}", "+212600000000"))).toBeTruthy();
    expect(screen.getByText(cpt["cpt.enregistrerMdp"].ar)).toBeTruthy();
    expect(screen.queryByText("Nouveau mot de passe")).toBeNull();
  });

  it("vérification de l'adresse e-mail sans jeton", async () => {
    choisirLangue("ar");
    simulerApi({ routes: {} });
    renderPage(<VerifyEmail />, { route: "/verify-email" });
    expect(await screen.findByText(cpt["cpt.lienManquant"].ar)).toBeTruthy();
    expect(screen.getByText(cpt["cpt.retourAccueil"].ar)).toBeTruthy();
  });

  it("désinscription des e-mails", async () => {
    choisirLangue("ar");
    simulerApi({ routes: {} });
    renderPage(<Desinscription />, { route: "/desinscription?id=a1&t=b2", path: "/desinscription" });
    expect(await screen.findByText(cpt["cpt.desinsTitre"].ar)).toBeTruthy();
    expect(screen.getByText(cpt["cpt.desinsConfirmer"].ar)).toBeTruthy();
  });

  it("désabonnement d'une alerte de recherche", async () => {
    choisirLangue("ar");
    simulerApi({ routes: { "/api/alertes/desabonner/j1": { ok: true } } });
    renderPage(<DesabonnementAlerte />, { route: "/alertes/desabonner/j1", path: "/alertes/desabonner/:jeton" });
    expect(await screen.findByText(cpt["cpt.alerteTitre"].ar)).toBeTruthy();
    expect(screen.getByText(cpt["cpt.gererAlertes"].ar)).toBeTruthy();
  });
});

describe("Pages de compte — le français ne change pas", () => {
  it("mot de passe oublié", async () => {
    simulerApi({ routes: { "/api/auth/canaux": { sms: false } } });
    renderPage(<ForgotPassword />, { route: "/forgot-password" });
    expect(await screen.findByText("Mot de passe oublié")).toBeTruthy();
    expect(screen.getByText("Envoyer le lien")).toBeTruthy();
    expect(screen.getByText("← Retour à la connexion")).toBeTruthy();
  });
});
