import { describe, it, expect } from "vitest";
import { encryptField } from "../utils/fieldEncryption.js";
import { decryptClientInfo, dechiffrerInstantaneKyc } from "../controllers/bookingController.js";

// 23/12/2026 : la pièce d'identité du client, recopiée CHIFFRÉE dans la
// réservation, s'affichait cassée chez le loueur et le contrat imprimait
// « enc:v1:… » comme numéro de pièce.
describe("Réservation : pièce d'identité du client lisible par le loueur", () => {
  it("déchiffre images et numéro de l'instantané KYC, laisse le reste intact", () => {
    const snap = {
      idType: "passport", idNumber: encryptField("AB123456"),
      frontImage: encryptField("https://cdn.example.test/recto.jpg"), selfie: encryptField("https://cdn.example.test/selfie.jpg"),
      licenseFrontImage: "https://cdn.example.test/permis.jpg", kycStatus: "VERIFIE",
    };
    expect(dechiffrerInstantaneKyc(snap)).toEqual({
      idType: "passport", idNumber: "AB123456",
      frontImage: "https://cdn.example.test/recto.jpg", selfie: "https://cdn.example.test/selfie.jpg",
      licenseFrontImage: "https://cdn.example.test/permis.jpg", kycStatus: "VERIFIE",
    });
  });

  it("toute réponse passée par decryptClientInfo : plus aucune valeur « enc:v1: »", () => {
    const b = decryptClientInfo({
      clientInfo: { passportNumber: encryptField("P999") },
      clientVerification: { idType: "passport", idNumber: encryptField("AB123456"), isVerified: true },
      clientKycSnapshot: { idNumber: encryptField("AB123456"), backImage: encryptField("https://cdn.example.test/verso.jpg") },
    });
    expect(JSON.stringify(b)).not.toContain("enc:v1:");
    expect(b.clientVerification.idNumber).toBe("AB123456");
    expect(b.clientKycSnapshot.backImage).toBe("https://cdn.example.test/verso.jpg");
  });
});
