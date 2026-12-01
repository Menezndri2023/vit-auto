/**
 * Logo VIT AUTO — version modernisée (2026-12-01), dessinée d'après le logo
 * officiel fourni par l'exploitant : V orange, A marine creusé d'une route en
 * perspective (pointillés centraux) et de sa contre-forme. Mêmes couleurs que
 * le logo officiel, échantillonnées sur ses fichiers : orange #ff4d2d, marine
 * #0f1b3f (= --c-primary et --c-brand de src/index.css).
 *
 * Mêmes propriétés qu'avant, pour que chaque usage passe au nouveau logo sans
 * modification :
 * @param {number}  iconSize  taille de référence en px (défaut 48) ; le symbole
 *                            fait 0,8 × iconSize de haut
 * @param {"color"|"white"} variant  "color" = fond clair, "white" = fond sombre
 * @param {boolean} showText  affiche « VIT AUTO » à côté du symbole
 * @param {boolean} tagline   affiche « Achetez. Louez. Roulez. » (avec showText)
 */
export const ORANGE = "#ff4d2d";
export const MARINE = "#0f1b3f";

// Symbole seul, réutilisable (favicon, icônes d'application, écran de démarrage).
export function VitAutoMark({ height = 32, variant = "color", title, style }) {
  const a = variant === "white" ? "#ffffff" : MARINE;
  return (
    <svg
      width={Math.round(height * 1.55)}
      height={height}
      viewBox="0 0 124 80"
      xmlns="http://www.w3.org/2000/svg"
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : "true"}
      style={{ display: "block", flexShrink: 0, ...style }}
    >
      <g strokeLinejoin="round" strokeWidth="2.4">
        <path fill={ORANGE} stroke={ORANGE} d="M3.2 3.2 H25.4 L45 41.5 L66 3.2 H88.4 L51.6 76.8 H38.2 Z" />
        <path
          fill={a} stroke={a} fillRule="evenodd"
          d="M97 3.2 L121 76.8 H62.2 Z M97 6.5 L70 76.8 H86 L97.5 6.5 Z M100.2 53 L93.4 76.8 H107.4 Z"
        />
      </g>
      <g fill={a}>
        <path d="M95.02 13 H95.92 L94.55 18 H93.65 Z" />
        <path d="M91.71 24 H93.21 L91.29 31 H89.79 Z" />
        <path d="M87.30 39 H89.40 L86.94 48 H84.84 Z" />
        <path d="M82.30 56 H85.10 L81.81 68 H79.01 Z" />
      </g>
    </svg>
  );
}

const VitAutoLogo = ({
  iconSize = 48,
  variant  = "color",
  showText = false,
  tagline  = false,
  style    = {},
}) => {
  const markH = Math.round(iconSize * 0.8);
  const vit = variant === "white" ? "#ffffff" : MARINE;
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
          <span
            style={{
              fontFamily: "var(--font-base, 'Poppins', sans-serif)",
              fontWeight: 800,
              fontSize: `${Math.round(iconSize * 0.5)}px`,
              letterSpacing: "-0.02em",
              whiteSpace: "nowrap",
              lineHeight: 1,
            }}
          >
            <span style={{ color: vit }}>VIT</span> <span style={{ color: ORANGE }}>AUTO</span>
          </span>
          {tagline && (
            <span
              style={{
                fontFamily: "var(--font-base, 'Poppins', sans-serif)",
                fontWeight: 600,
                fontSize: `${Math.max(10, Math.round(iconSize * 0.21))}px`,
                color: variant === "white" ? "rgba(255,255,255,0.72)" : "#4a5876",
                marginTop: `${Math.round(iconSize * 0.1)}px`,
                letterSpacing: "0.01em",
                whiteSpace: "nowrap",
              }}
            >
              Achetez. Louez. Roulez.
            </span>
          )}
        </span>
      )}
    </span>
  );
};

export default VitAutoLogo;
