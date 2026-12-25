import { describe, it, expect } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderPage, simulerApi } from "../../test/renderPage";
import { CodeRemiseClient, SaisieCodeRemise } from "./ControleService";

// Code de remise étendu aux pièces livrées localement (lot Pièces, 25/12/2026).
const ID = "6b109604e864b2c3ce2a2299";
const piece = (extra = {}) => ({ quantity: 1, saleMode: "direct", international: false, tracking: {}, ...extra });

describe("Code de remise — commandes de pièces", () => {
  it("client : code à donner au livreur pour une commande livrée localement", async () => {
    simulerApi({ routes: { [`/api/bookings/${ID}/code-remise`]: { code: "482913" } } });
    renderPage(<CodeRemiseClient booking={{ id: ID, type: "piece", status: "in_progress", piece: piece() }} token="t" />);
    expect(screen.getByText(/À donner au livreur à la réception/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Afficher mon code" }));
    expect(await screen.findByText("482913")).toBeTruthy();
  });

  it("client : pas de code pour une commande internationale, en import ou suivie par transporteur", () => {
    for (const p of [piece({ international: true }), piece({ saleMode: "import" }), piece({ tracking: { trackingNumber: "CP123" } })]) {
      const { container, unmount } = renderPage(<CodeRemiseClient booking={{ id: ID, type: "piece", status: "in_progress", piece: p }} token="t" />);
      expect(container.textContent).not.toMatch(/Code de remise/);
      unmount();
    }
  });

  it("vendeur : saisie du code à la livraison, absente pour une commande internationale", () => {
    const { unmount } = renderPage(<SaisieCodeRemise bookingId={ID} type="piece" statut="in_progress" token="t" piece={piece()} />);
    expect(screen.getByText(/à la livraison : c'est la preuve que la commande lui a été remise/)).toBeTruthy();
    unmount();
    const { container } = renderPage(<SaisieCodeRemise bookingId={ID} type="piece" statut="in_progress" token="t" piece={piece({ international: true })} />);
    expect(container.textContent).not.toMatch(/Code de remise/);
  });
});
