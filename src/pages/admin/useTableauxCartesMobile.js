import { useEffect } from "react";

// ══════════════════════════════════════════════════════════════════════════════
// Tableaux de l'administration en cartes sur téléphone (02/01/2027)
//
// Demande de l'exploitant : « améliore l'affichage de l'admin sur mobile dans
// l'application ». Les écrans d'administration affichent des dizaines de
// tableaux de 6 à 9 colonnes : sur un téléphone, on devait les faire défiler de
// côté, colonne par colonne. Plutôt que de réécrire chaque écran, ce crochet
// recopie sur chaque cellule le titre de sa colonne (data-label) ; sous 600 px,
// la feuille de style (AdminPanel.module.css, « cartes mobiles ») empile alors
// chaque ligne en carte « Titre : valeur ». Au-dessus de 600 px, rien ne change.
//
// Les tableaux apparaissent et se remplissent après chargement : un
// MutationObserver relance l'étiquetage, regroupé sur une image d'animation.
// Une cellule qui porte déjà son data-label n'est jamais réécrite.
// ══════════════════════════════════════════════════════════════════════════════

export function etiqueterTableau(table) {
  const titres = [];
  const entete = table.tHead?.rows?.[table.tHead.rows.length - 1];
  if (!entete) return false;
  for (const th of entete.cells) {
    const texte = (th.textContent || "").replace(/\s+/g, " ").trim();
    for (let k = 0; k < (th.colSpan || 1); k++) titres.push(texte);
  }
  if (!titres.some(Boolean)) return false;
  for (const corps of table.tBodies) {
    for (const tr of corps.rows) {
      let col = 0;
      for (const td of tr.cells) {
        const titre = titres[col];
        if (td.colSpan <= 1 && titre && !td.hasAttribute("data-label")) td.setAttribute("data-label", titre);
        col += td.colSpan || 1;
      }
    }
  }
  if (!table.hasAttribute("data-cartes-mobile")) table.setAttribute("data-cartes-mobile", "");
  return true;
}

export function etiqueterTableaux(racine) {
  if (!racine) return 0;
  let n = 0;
  for (const table of racine.querySelectorAll("table")) if (etiqueterTableau(table)) n += 1;
  return n;
}

export default function useTableauxCartesMobile(ref) {
  useEffect(() => {
    const racine = ref.current;
    if (!racine || typeof MutationObserver === "undefined") return undefined;
    let image = null;
    const planifier = () => {
      if (image != null) return;
      const raf = typeof requestAnimationFrame === "function" ? requestAnimationFrame : (f) => setTimeout(f, 16);
      image = raf(() => { image = null; etiqueterTableaux(racine); });
    };
    etiqueterTableaux(racine);
    const observateur = new MutationObserver(planifier);
    observateur.observe(racine, { childList: true, subtree: true });
    return () => observateur.disconnect();
  }, [ref]);
}
