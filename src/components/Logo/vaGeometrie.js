// ═══════════════════════════════════════════════════════════════════════════
// Géométrie du symbole VIT AUTO — version 2 (2026-12-02)
// ═══════════════════════════════════════════════════════════════════════════
// Proportions MESURÉES sur le logo officiel fourni par l'exploitant (V orange
// large, A marine fait d'une bande inclinée parallèle au bras du V, route
// incurvée qui le traverse jusqu'à l'horizon, jambe droite et contre-forme).
// La version 1 (2026-12-01) avait simplifié la route en fente droite.
//
// Repère : viewBox 0 0 236 100. Une seule source pour le logo du site
// (VitAutoLogo.jsx), l'écran de démarrage (SplashScreen.jsx), l'écran de
// chargement immédiat (index.html), le favicon et les icônes d'application —
// toute retouche se fait ICI, puis `npm run icones` régénère les images.
export const VA_VIEWBOX = "0 0 236 100";
export const VA_RATIO = 2.36;

export const VA_V = "M1.5 1.5 H50.9 L84 50.4 L120.4 1.5 H158.4 L83.3 98.5 H60.9 Z";
export const VA_A_BANDE = "M164.4 1.5 H172.5 L186.2 23 Q156 52 137 98.5 H89.8 Z";
export const VA_A_JAMBE = "M189.6 27 L235 98.5 H194.4 L175.9 68.3 L164.4 98.5 H158.6 Q170 58 189.6 27 Z";

// Pointillés de la route, en perspective, centrés sur la courbe.
export const VA_POINTILLES = [
  "M182.5 31.1 L183.6 31.1 L180.4 35.6 L179.1 35.6 Z",
  "M174.3 42.2 L176.0 42.2 L171.8 49.0 L169.8 49.0 Z",
  "M165.4 56.2 L167.8 56.2 L162.9 65.9 L160.1 65.9 Z",
  "M156.2 73.6 L159.4 73.6 L154.1 86.6 L150.4 86.6 Z",
];
// Axe de la route (pour l'animation des pointillés qui défilent).
export const VA_AXE_ROUTE = "M187.9 25 Q163 55 147.8 98.5";

// « A » de AUTO en Λ avec sa contre-forme triangulaire, comme le logo officiel.
export const LAMBDA_VIEWBOX = "0 0 80 100";
export const LAMBDA = "M26 0 H54 L80 100 H56 L40 40 L24 100 H0 Z M40 60 L49 86 H31 Z";

export const ORANGE = "#ff4d2d";
export const MARINE = "#0f1b3f";
