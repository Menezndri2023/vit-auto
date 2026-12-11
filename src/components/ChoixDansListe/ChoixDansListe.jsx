import { useState } from "react";

// Liste déroulante avec repli « Autre… » (lot D, 2026-12-11) : la valeur est
// choisie dans une liste (orthographe unique, rapprochable avec la recherche
// du client) ; une valeur absente reste possible en texte libre.
const AUTRE = "__autre__";

export default function ChoixDansListe({ id, value, onChange, options, vide = "Choisir…", placeholderAutre = "Précisez", maxLength = 60, name, ariaLabel, style }) {
  const connue = !value || options.includes(value);
  const [autre, setAutre] = useState(!connue);
  const enTexte = autre || !connue;
  return (
    <>
      <select id={id} name={name} aria-label={ariaLabel} style={style} value={enTexte ? AUTRE : (value || "")}
        onChange={(e) => {
          if (e.target.value === AUTRE) { setAutre(true); onChange(""); }
          else { setAutre(false); onChange(e.target.value); }
        }}>
        <option value="">{vide}</option>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
        <option value={AUTRE}>Autre…</option>
      </select>
      {enTexte && (
        <input value={value || ""} onChange={(e) => onChange(e.target.value)} placeholder={placeholderAutre}
          maxLength={maxLength} aria-label={`${ariaLabel || "Valeur"} (autre)`} style={{ ...(style || {}), marginTop: 6 }} />
      )}
    </>
  );
}
