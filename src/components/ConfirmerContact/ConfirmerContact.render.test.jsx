import { describe, it, expect, vi } from "vitest";
import { act, fireEvent, waitFor, screen } from "@testing-library/react";
import { renderPage, connecter } from "../../test/renderPage";
import ConfirmerContact from "./ConfirmerContact";
import { EVENEMENT_CONTACT_A_CONFIRMER, signalerContactNonVerifie } from "../../utils/fetchSession";

// Lot B (21/12/2026) : bandeau + fenêtre de code, ouverte sur place quand le
// serveur refuse une transaction faute d'adresse confirmée.
describe("ConfirmerContact", () => {
  it("refus serveur → fenêtre ouverte ; bon code → confirmée, tout disparaît", async () => {
    const { fetchSimule } = connecter({ _id: "u1", email: "salma@vitauto-fixtures.fr", role: "client", emailVerified: false });
    renderPage(<ConfirmerContact />);
    await waitFor(() => expect(screen.getByTestId("bandeau-confirmer-contact")).toBeTruthy());
    expect(screen.queryByTestId("fenetre-confirmer-contact")).toBeNull();

    // La réponse du serveur est rendue intacte et la fenêtre s'ouvre.
    const refus = new Response(JSON.stringify({ code: "VERIFICATION_LEVEL_1_REQUIRED" }), { status: 403 });
    const rendue = await act(() => signalerContactNonVerifie(refus));
    expect(rendue).toBe(refus);
    expect((await rendue.json()).code).toBe("VERIFICATION_LEVEL_1_REQUIRED");
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByText(/pour envoyer votre demande/)).toBeTruthy();

    fetchSimule.mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input?.url || "";
      if (url.includes("/api/auth/verify-email-code")) {
        return { ok: true, status: 200, json: async () => ({ user: { _id: "u1", email: "salma@vitauto-fixtures.fr", role: "client", emailVerified: true } }) };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    });
    fireEvent.change(screen.getByLabelText(/6 chiffres/), { target: { value: "12a3456" } });
    expect(screen.getByLabelText(/6 chiffres/).value).toBe("123456");
    fireEvent.submit(screen.getByLabelText(/6 chiffres/).closest("form"));
    await waitFor(() => expect(screen.queryByTestId("fenetre-confirmer-contact")).toBeNull());
    expect(screen.queryByTestId("bandeau-confirmer-contact")).toBeNull();
  });

  it("autre refus 403 : aucune fenêtre", async () => {
    const ecoute = vi.fn();
    window.addEventListener(EVENEMENT_CONTACT_A_CONFIRMER, ecoute);
    await signalerContactNonVerifie(new Response(JSON.stringify({ code: "VERIFICATION_LEVEL_2_REQUIRED" }), { status: 403 }));
    await signalerContactNonVerifie(new Response("pas du json", { status: 403 }));
    await signalerContactNonVerifie(new Response(JSON.stringify({ code: "VERIFICATION_LEVEL_1_REQUIRED" }), { status: 400 }));
    expect(ecoute).not.toHaveBeenCalled();
    window.removeEventListener(EVENEMENT_CONTACT_A_CONFIRMER, ecoute);
  });
});
