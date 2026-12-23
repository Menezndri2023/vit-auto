// Entonnoir des campagnes de recrutement (23/12/2026) — voir models/MesureCampagne.js.
import MesureCampagne, { ETAPES_CAMPAGNE } from "../models/MesureCampagne.js";
import User from "../models/User.js";
import { idsComptesDeTest } from "../utils/comptesDeTest.js";
import logger from "../utils/logger.js";

const nettoyer = (v) => {
  if (typeof v !== "string") return "";
  return v.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
};
const jourUTC = (d) => d.toISOString().slice(0, 10);

/**
 * Ajoute 1 à l'étape d'une campagne. Sans campagne ou avec une étape inconnue,
 * rien n'est compté : le compteur ne se remplit pas de clés arbitraires.
 * Ne lève jamais.
 */
export async function compterEtapeCampagne({ etape, utm_campaign, utm_source } = {}, maintenant = new Date()) {
  try {
    const campagne = nettoyer(utm_campaign);
    if (!campagne || !ETAPES_CAMPAGNE.includes(etape)) return false;
    await MesureCampagne.updateOne(
      { jour: jourUTC(maintenant), campagne, source: nettoyer(utm_source), etape },
      { $inc: { n: 1 } },
      { upsert: true },
    );
    return true;
  } catch (err) {
    logger.warn("compterEtapeCampagne:", err.message);
    return false;
  }
}

/**
 * Entonnoir par campagne depuis `depuis` : visites, appuis sur « S'inscrire »,
 * formulaires ouverts, puis comptes créés (partenaires et clients) portant
 * cette campagne. Comptes de test exclus. Trié par visites décroissantes.
 */
export async function entonnoirCampagnes({ depuis }) {
  const [lignes, test] = await Promise.all([
    MesureCampagne.find({ jour: { $gte: jourUTC(depuis) } }).lean(),
    idsComptesDeTest(),
  ]);
  const comptes = await User.find({
    ...(test.length ? { _id: { $nin: test } } : {}),
    createdAt: { $gte: depuis },
    "origineInscription.utmCampaign": { $ne: null },
  }).select("role origineInscription").lean();

  const parCampagne = new Map();
  const ligne = (campagne, source) => {
    const cle = `${campagne}|${source}`;
    if (!parCampagne.has(cle)) parCampagne.set(cle, { campagne, source, visite: 0, clic_inscription: 0, formulaire: 0, partenaires: 0, clients: 0 });
    return parCampagne.get(cle);
  };
  for (const l of lignes) ligne(l.campagne, l.source || "")[l.etape] += l.n;
  for (const u of comptes) {
    const o = u.origineInscription;
    const l = ligne(o.utmCampaign, o.utmSource || "");
    l[u.role === "partenaire" ? "partenaires" : "clients"] += 1;
  }
  return [...parCampagne.values()].sort((a, b) => b.visite - a.visite || a.campagne.localeCompare(b.campagne));
}
