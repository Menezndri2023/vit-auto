import { useState } from "react";

// Champ « valeurs séparées par des virgules » qui garde le texte TAPÉ.
// Bug corrigé (2026-12-02) : ces champs affichaient value={liste.join(", ")}
// et réécrivaient la liste à chaque frappe ; la virgule tapée disparaissait
// aussitôt (« Toyota, » redevenait « Toyota ») et l'on ne pouvait pas saisir
// une deuxième valeur. Le texte reste tel quel pendant la saisie ; la liste
// nettoyée part au parent à chaque frappe.
export default function ChampListe({ valeurs, onChange, ...props }) {
  const [texte, setTexte] = useState(null);
  return (
    <input
      {...props}
      value={texte ?? (valeurs || []).join(", ")}
      onChange={(e) => {
        setTexte(e.target.value);
        onChange(e.target.value.split(",").map((s) => s.trim()).filter(Boolean));
      }}
      onBlur={() => setTexte(null)}
    />
  );
}
