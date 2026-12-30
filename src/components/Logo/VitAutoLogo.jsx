/**
 * Logo VIT AUTO — version 2 (2026-12-02), au plus près du logo officiel :
 * symbole VA (géométrie dans vaGeometrie.js), mot-symbole « VIT AUTO » dont
 * le A est un Λ à contre-forme, devise et arc orange facultatifs.
 *
 * Mêmes propriétés qu'avant :
 * @param {number}  iconSize  taille de référence en px (défaut 48)
 * @param {"color"|"white"} variant  "color" = fond clair, "white" = fond sombre
 * @param {boolean} showText  affiche « VIT AUTO » à côté du symbole
 * @param {boolean} tagline   affiche « Achetez. Louez. Roulez. » (avec showText)
 * @param {boolean} arc       souligne la devise de l'arc orange (avec tagline)
 */
import {
  LAMBDA, LAMBDA_VIEWBOX, MARINE, ORANGE, VA_A_BANDE, VA_A_JAMBE, VA_POINTILLES, VA_RATIO, VA_V, VA_VIEWBOX,
} from "./vaGeometrie";
import { deviseMarque } from "../../constants/deviseMarque";

// Symbole seul (favicon, icônes, écran de démarrage, en-têtes).
export function VitAutoMark({ height = 32, variant = "color", title, style, className }) {
  const a = variant === "white" ? "#ffffff" : MARINE;
  return (
    <svg
      width={Math.round(height * VA_RATIO)}
      height={height}
      viewBox={VA_VIEWBOX}
      xmlns="http://www.w3.org/2000/svg"
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : "true"}
      className={className}
      style={{ display: "block", flexShrink: 0, ...style }}
    >
      <g strokeLinejoin="round" strokeWidth="2.6">
        <path fill={ORANGE} stroke={ORANGE} d={VA_V} />
        <path fill={a} stroke={a} d={VA_A_BANDE} />
        <path fill={a} stroke={a} d={VA_A_JAMBE} />
      </g>
      <g fill={a}>{VA_POINTILLES.map((d) => <path key={d} d={d} />)}</g>
    </svg>
  );
}

// « A » de AUTO : Λ à contre-forme, à la hauteur des capitales, sur la ligne de base.
export function Lambda({ color = ORANGE }) {
  return (
    <svg viewBox={LAMBDA_VIEWBOX} aria-hidden="true"
      style={{ height: "0.72em", width: "auto", verticalAlign: "baseline", marginRight: "0.03em", display: "inline" }}>
      <path fill={color} d={LAMBDA} />
    </svg>
  );
}

const VitAutoLogo = ({
  iconSize = 48,
  variant  = "color",
  showText = false,
  tagline  = false,
  arc      = false,
  style    = {},
}) => {
  const markH = Math.round(iconSize * 0.62);
  const vit = variant === "white" ? "#ffffff" : MARINE;
  const police = "var(--font-base, 'Poppins', sans-serif)";
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: showText ? `${Math.round(iconSize * 0.24)}px` : 0,
        userSelect: "none",
        textDecoration: "none",
        ...style,
      }}
    >
      <VitAutoMark height={markH} variant={variant} title={showText ? undefined : "VIT AUTO"} />
      {showText && (
        <span style={{ display: "flex", flexDirection: "column", lineHeight: 1 }}>
          <span aria-label="VIT AUTO" style={{ fontFamily: police, fontWeight: 800, fontSize: `${Math.round(iconSize * 0.5)}px`, letterSpacing: "-0.01em", whiteSpace: "nowrap", lineHeight: 1 }}>
            <span aria-hidden="true" style={{ color: vit }}>VIT </span>
            <span aria-hidden="true" style={{ color: ORANGE }}><Lambda />UTO</span>
          </span>
          {tagline && (
            <span style={{
              fontFamily: police, fontWeight: 600, fontSize: `${Math.max(10, Math.round(iconSize * 0.21))}px`,
              color: variant === "white" ? "rgba(255,255,255,0.75)" : "#4a5876",
              marginTop: `${Math.round(iconSize * 0.1)}px`, letterSpacing: "0.01em", whiteSpace: "nowrap",
            }}>
              {deviseMarque()}
            </span>
          )}
          {tagline && arc && (
            <svg viewBox="0 0 260 14" aria-hidden="true" preserveAspectRatio="none"
              style={{ display: "block", width: "100%", height: `${Math.max(4, Math.round(iconSize * 0.1))}px`, marginTop: "3px" }}>
              <path d="M4 12 Q130 -6 256 12 Q130 2 4 12 Z" fill={ORANGE} />
            </svg>
          )}
        </span>
      )}
    </span>
  );
};

export default VitAutoLogo;
