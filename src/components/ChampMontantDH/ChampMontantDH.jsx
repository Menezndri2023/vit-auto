import { useEffect, useRef, useState } from "react";
import { useCurrency } from "../../context/CurrencyContext";
import { usdVersDh, dhVersUsd } from "./conversionDh";

// Saisie d'un montant EN DIRHAMS pour un champ que le serveur stocke en USD
// (décision de l'exploitant, 2026-12-02 : « les formulaires partenaire en DH »).
// Le formulaire parent garde sa valeur en USD — mêmes données envoyées, mêmes
// contrôles serveur, rien d'autre ne change : seule la saisie et l'affichage
// passent en dirhams. Conversion au taux du jour (CurrencyContext).
//
// `valeurUSD` : la valeur du formulaire (nombre ou chaîne, "" = vide).
// `onChangeUSD(v)` : reçoit l'USD (nombre, 6 décimales pour que 350 DH
// reviennent 350 DH) ou "" quand le champ est vidé.
// Les autres props (placeholder, min, id, className, style, required…) passent
// telles quelles à l'<input>.
export default function ChampMontantDH({ valeurUSD, onChangeUSD, ...props }) {
  const { rateFromUSD } = useCurrency();
  const taux = rateFromUSD("MAD");
  const [texte, setTexte] = useState(() => usdVersDh(valeurUSD, taux));
  const dernierEmis = useRef(valeurUSD);
  const saisi = useRef(false);
  const texteRef = useRef(texte);
  const tauxEmis = useRef(taux);
  const onChangeRef = useRef(onChangeUSD);
  useEffect(() => { texteRef.current = texte; onChangeRef.current = onChangeUSD; });

  // Valeur changée de l'extérieur (chargement, réinitialisation du
  // formulaire) : on réaffiche. Taux du jour arrivé après l'affichage (le
  // taux de secours sert d'abord) : on recalcule tant que rien n'a été tapé.
  // Jamais pendant la frappe — la valeur reçue est alors celle qu'on émet.
  useEffect(() => {
    if (valeurUSD !== dernierEmis.current) {
      dernierEmis.current = valeurUSD;
      saisi.current = false;
      setTexte(usdVersDh(valeurUSD, taux));
    } else if (!saisi.current) {
      setTexte(usdVersDh(valeurUSD, taux));
    } else if (tauxEmis.current !== taux) {
      // Tapé avant l'arrivée du taux du jour : le montant en DH fait foi,
      // l'USD est recalculé au bon taux.
      const usd = dhVersUsd(texteRef.current, taux);
      dernierEmis.current = usd;
      tauxEmis.current = taux;
      onChangeRef.current(usd);
    }
  }, [valeurUSD, taux]);

  return (
    <input
      type="number"
      inputMode="decimal"
      min="0"
      step="any"
      {...props}
      value={texte}
      onChange={(e) => {
        const brut = e.target.value;
        saisi.current = true;
        setTexte(brut);
        const usd = dhVersUsd(brut, taux);
        dernierEmis.current = usd;
        tauxEmis.current = taux;
        onChangeUSD(usd);
      }}
    />
  );
}
