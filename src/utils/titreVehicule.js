// Le titre d'une annonce contient presque toujours déjà la marque et le
// modèle : les rajouter derrière donnait « Kia Sportage 2024 Kia Sportage ».
// On n'ajoute que ce que le titre ne dit pas encore.
export function titreVehicule(veh) {
  const titre = String(veh?.title || "").trim();
  const bas = titre.toLowerCase();
  const manquants = [veh?.marque, veh?.modele]
    .map((x) => String(x || "").trim())
    .filter((x) => x && !bas.includes(x.toLowerCase()));
  return [titre, ...manquants].filter(Boolean).join(" ") || "Véhicule";
}
