import { describe, it, expect, vi } from "vitest";
import { dispatch } from "../queue/index.js";
import { demanderPieceAuxVerifies, TITRE_DOSSIER_IDENTITE } from "../services/relanceIdentiteVerifies.js";
import { EMAIL_REVIEW_PARTENAIRE } from "../services/compteReviewApple.js";
import Notification from "../models/Notification.js";
import User from "../models/User.js";
import { createUser } from "./helpers/fixtures.js";

// Exploitant, 14/12/2026 : les partenaires « vérifiés » sans aucune pièce
// gardent leur statut ; la pièce et le selfie leur sont demandés, une fois,
// sur les trois canaux.
describe("Demande de pièce aux partenaires vérifiés sans document", () => {
  it("cible le vérifié sans pièce, jamais celui qui a déposé, ni les comptes de test/revue ; statut conservé", async () => {
    const sansPiece = await createUser({ role: "partenaire", firstName: "Horent", kycStatus: "VERIFIE" });
    const avecPieces = await createUser({ role: "partenaire", kycStatus: "VERIFIE", identity: { type: "cni", number: "X1234", selfie: "s", frontImage: "f", status: "verified" } });
    const kycDepose = await createUser({ role: "partenaire", kycStatus: "VERIFIE", kycSubmittedAt: new Date() });
    const nonVerifie = await createUser({ role: "partenaire", kycStatus: "EN_ATTENTE" });
    const review = await createUser({ role: "partenaire", kycStatus: "VERIFIE", email: EMAIL_REVIEW_PARTENAIRE });
    void avecPieces; void kycDepose; void nonVerifie; void review;

    const wa = vi.spyOn(dispatch, "nouvelleDemandePartenaire").mockResolvedValue();
    expect(await demanderPieceAuxVerifies()).toBe(1);

    const notifs = await Notification.find({ titre: TITRE_DOSSIER_IDENTITE }).lean();
    expect(notifs).toHaveLength(1);
    expect(String(notifs[0].user)).toBe(String(sansPiece._id));
    expect(notifs[0].skipEmail).toBe(false);
    expect(notifs[0].lien).toBe("/vendor/dossier");
    expect(notifs[0].message).toContain("Bonjour Horent,");
    expect(notifs[0].message).toContain("gardent le badge « Identité vérifiée »");
    expect(notifs[0].message).toContain("une photo de votre pièce d'identité et un selfie");
    expect(wa).toHaveBeenCalledTimes(1);
    expect(String(wa.mock.calls[0][0])).toBe(String(sansPiece._id));
    expect(wa.mock.calls[0][1].detail.length).toBeLessThanOrEqual(300);
    wa.mockRestore();

    // Le statut n'est pas touché.
    expect((await User.findById(sansPiece._id).lean()).kycStatus).toBe("VERIFIE");
  });
});
