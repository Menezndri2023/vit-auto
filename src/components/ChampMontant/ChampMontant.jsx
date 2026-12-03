import { useEffect, useRef, useState } from "react";
import { useCurrency } from "../../context/CurrencyContext";
import { usdVersLocal, localVersUsd } from "./conversionMontant";

// Saisie d'un montant DANS LA DEVISE DU PAYS DU PARTENAIRE pour un champ que
// le serveur stocke en USD (décision de l'exploitant, 2026-12-03 : « la devise
// doit être celle du pays : Maroc dirham, Côte d'Ivoire CFA, France euro »).
// Le formulaire parent garde sa valeur en USD — mêmes données envoyées, mêmes
// contrôles serveur : seule la saisie passe dans la devise locale, au taux du
// jour (CurrencyContext). `devise` force une autre devise si besoin.
//
// `valeurUSD` : la valeur du formulaire (nombre ou chaîne, "" = vide).
// `onChangeUSD(v)` : reçoit l'USD (nombre, 6 décimales pour que 350 DH
// reviennent 350 DH) ou "" quand le champ est vidé.
// Les autres props (placeholder, min, id, className, style, required…) passent
// telles quelles à l'<input>.
// « {devise} » dans `placeholder` ou `aria-label` est remplacé par le symbole
// de la devise de saisie (« Apport initial ({devise}) » → « Apport initial (€) »).
export default function ChampMontant({ valeurUSD, onChangeUSD, devise, ...props }) {
  const { rateFromUSD, deviseSaisie, symboleDe } = useCurrency();
  const code = devise || deviseSaisie;
  const taux = rateFromUSD(code);
  for (const cle of ["placeholder", "aria-label"]) {
    if (typeof props[cle] === "string") props[cle] = props[cle].replaceAll("{devise}", symboleDe(code));
  }
  const [texte, setTexte] = useState(() => usdVersLocal(valeurUSD, taux));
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
      setTexte(usdVersLocal(valeurUSD, taux));
    } else if (!saisi.current) {
      setTexte(usdVersLocal(valeurUSD, taux));
    } else if (tauxEmis.current !== taux) {
      // Tapé avant l'arrivée du taux du jour : le montant tapé fait foi,
      // l'USD est recalculé au bon taux.
      const usd = localVersUsd(texteRef.current, taux);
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
        const usd = localVersUsd(brut, taux);
        dernierEmis.current = usd;
        tauxEmis.current = taux;
        onChangeUSD(usd);
      }}
    />
  );
}

// Symbole de la devise de saisie du partenaire, pour les textes de libellé :
// <label>Apport initial (<SymboleDevise />)</label>.
export function SymboleDevise() {
  const { deviseSaisie, symboleDe } = useCurrency();
  return symboleDe(deviseSaisie);
}
