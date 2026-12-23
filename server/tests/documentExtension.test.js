import { describe, it, expect } from "vitest";
import { nomAvecExtension } from "../config/imagekit.js";

// 23/12/2026 : un registre de commerce PDF était stocké sous un nom nu
// (« verification_…_rccmDoc_uTeuR10lY ») ; l'admin, qui reconnaît un PDF à son
// extension, l'affichait comme une image vide.
describe("Documents déposés : nom avec extension", () => {
  it("ajoute l'extension tirée du type du fichier", () => {
    expect(nomAvecExtension("verification_1_rccmDoc", "data:application/pdf;base64,JVBERi0=")).toBe("verification_1_rccmDoc.pdf");
    expect(nomAvecExtension("doc_1", "data:image/jpeg;base64,/9j/")).toBe("doc_1.jpg");
    expect(nomAvecExtension("doc_1", "data:image/png;base64,iVBO")).toBe("doc_1.png");
  });

  it("garde un nom qui a déjà son extension, et un type inconnu tel quel", () => {
    expect(nomAvecExtension("contrat.pdf", "data:application/pdf;base64,JVBERi0=")).toBe("contrat.pdf");
    expect(nomAvecExtension("doc_1", "data:application/octet-stream;base64,AAAA")).toBe("doc_1");
    expect(nomAvecExtension("doc_1", "https://exemple.test/fichier")).toBe("doc_1");
    expect(nomAvecExtension("doc_1", Buffer.from("x"))).toBe("doc_1");
  });
});
