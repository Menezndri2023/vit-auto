import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ApercuPiece } from "./shared.jsx";

// 23/12/2026 : un registre de commerce PDF enregistré sans extension était
// affiché comme une image — l'image cassée était masquée et l'admin croyait la
// pièce absente. L'aperçu qui échoue laisse place à « Ouvrir le document ».
const URL_PDF_SANS_EXTENSION = "https://ik.imagekit.io/vitauto/vit-auto/docs/verification_1_rccmDoc_uTeuR10lY?ik-t=1&ik-s=abc";

describe("Aperçu d'une pièce justificative (admin)", () => {
  it("affiche l'image tant qu'elle se charge", () => {
    render(<ApercuPiece url="https://ik.imagekit.io/vitauto/vit-auto/docs/piece.jpg" libelle="Pièce d'identité rep." />);
    expect(screen.getByRole("img", { name: "Pièce d'identité rep." })).toBeTruthy();
    expect(screen.queryByTestId("apercu-piece-document")).toBeNull();
  });

  it("si l'aperçu échoue (PDF sans extension), propose d'ouvrir le document au lieu de le masquer", () => {
    render(<ApercuPiece url={URL_PDF_SANS_EXTENSION} libelle="RCCM" />);
    fireEvent.error(screen.getByRole("img", { name: "RCCM" }));
    const lien = screen.getByTestId("apercu-piece-document");
    expect(lien.textContent).toContain("Ouvrir le document");
    expect(lien.getAttribute("href")).toBe(URL_PDF_SANS_EXTENSION);
    expect(lien.getAttribute("target")).toBe("_blank");
    expect(screen.queryByRole("img", { name: "RCCM" })).toBeNull();
  });

  it("dans un lien (dossier partenaire, KYC) : pas de lien imbriqué après l'échec", () => {
    const { container } = render(<ApercuPiece url={URL_PDF_SANS_EXTENSION} libelle="Registre de commerce" lienImage />);
    expect(screen.getByRole("link", { name: "Ouvrir : Registre de commerce" })).toBeTruthy();
    fireEvent.error(screen.getByRole("img", { name: "Registre de commerce" }));
    expect(container.querySelectorAll("a")).toHaveLength(1);
    expect(container.querySelector("a a")).toBeNull();
  });
});
