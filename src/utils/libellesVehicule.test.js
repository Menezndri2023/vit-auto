import { describe, it, expect } from "vitest";
import { CLE_BOITE, CLE_CARBURANT, CLE_ETAT, libelleVehicule } from "./libellesVehicule";
import { dictionnaire } from "../i18n/dictionnaire";

// La fiche véhicule affichait « Essence », « Automatique », « Bon état » en
// français dans une page arabe (relevé du 26/12/2026).
const tDe = (code) => { const d = dictionnaire(code); return (cle) => d[cle] ?? cle; };

describe("libellés techniques d'un véhicule", () => {
  it("arabe : carburant, boîte et état traduits", () => {
    const t = tDe("ar");
    expect(libelleVehicule(t, CLE_CARBURANT, "Essence")).toBe("بنزين");
    expect(libelleVehicule(t, CLE_BOITE, "Automatique")).toMatch(/أوتوماتيك|آلي/);
    expect(libelleVehicule(t, CLE_ETAT, "Bon état")).toBe("حالة جيدة");
  });

  it("valeur inconnue ou absente : rendue telle quelle", () => {
    const t = tDe("ar");
    expect(libelleVehicule(t, CLE_ETAT, "Restauré")).toBe("Restauré");
    expect(libelleVehicule(t, CLE_CARBURANT, undefined)).toBeUndefined();
  });

  it("français : inchangé", () => {
    expect(libelleVehicule(tDe("fr"), CLE_ETAT, "Bon état")).toBe("Bon état");
  });
});
