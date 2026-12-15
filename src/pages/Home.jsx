import PaysContenus   from "../components/PaysContenus/PaysContenus";
import HeroSection    from "../components/HeroSection/HeroSection";
import VehicleList    from "../components/VehicleList/VehicleList";
import SpotlightRow   from "../components/SpotlightRow/SpotlightRow";
import WhySection     from "../components/WhySection/WhySection";
import VendorCallout  from "../components/VendorCallout/VendorCallout";
import Testimonials   from "../components/Testimonials/Testimonials";
import AdBanner       from "../components/AdBanner/AdBanner";
import { useI18n }     from "../context/I18nContext";
import { useDocumentMeta } from "../hooks/useDocumentMeta";

/**
 * Ordre (refonte 2026-12-15, ≈ 5 écrans mobiles au lieu de 9,6) :
 * 1. Hero : recherche, univers (onglets) et villes où l'offre est réelle,
 *    puis le bandeau du pays affiché
 * 2. Véhicules en vedette
 * 3. Activités et loisirs, puis partenaires — moteur de mise en avant
 *    (server/services/spotlightEngine.js), invisibles tant que le contenu
 *    manque
 * 4. Garanties + « Comment ça marche » (un seul bloc, WhySection)
 * 5. Bannière publicitaire admin (invisible si aucune campagne active)
 * 6. Bannière loueurs / partenaires (VendorCallout)
 * 7. Avis clients réels et modérés (invisibles tant qu'il n'y en a pas assez)
 *
 * Gardé : le bandeau de pays (PaysContenus), seul sélecteur de pays de
 * l'accueil et garde-fou « jamais une page muette » pour un pays sans offre.
 * Retirés : « Sécurité & confiance » fusionné dans les garanties, et le bloc
 * final « marché mondial » (RouteCTA) qui répétait le hero.
 *
 * Les données structurées schema.org de cette page vivent dans index.html, en
 * statique : c'est la seule version que les robots lisent sans exécuter le
 * JavaScript, et deux blocs concurrents se contrediraient.
 */
const Home = () => {
  const { t } = useI18n();
  // `traduite` : toute la page — héros, sections, pied de page — passe par
  // t() dans les cinq langues. C'est ce qui autorise le hreflang ; voir
  // hooks/useDocumentMeta.js.
  useDocumentMeta({
    title:       t("home.metaTitle"),
    description: t("home.metaDesc"),
    traduite:    true,
  });
  return (
  <>
    <HeroSection />
    <PaysContenus />
    <VehicleList />
    {/* `minimum={2}` et non le défaut de 3 : le moteur plafonne chaque
        partenaire à deux entrées, or les loisirs ne comptent aujourd'hui qu'un
        seul partenaire. Au seuil de 3, la rubrique serait restée invisible
        quel que soit le nombre d'activités publiées. */}
    <SpotlightRow
      emplacement="loisirs"
      minimum={2}
      titre={t("home.leisureTitle")}
      sousTitre={t("home.leisureSub")}
      lienTout="/catalogue?mode=Autres"
      libelleTout={t("home.leisureAll")}
    />
    <SpotlightRow
      emplacement="partenaires"
      titre={t("home.partnersTitle")}
      sousTitre={t("home.partnersSub")}
    />
    <WhySection />
    <AdBanner position="featured_section" />
    <VendorCallout />
    <Testimonials />
  </>
  );
};

export default Home;
