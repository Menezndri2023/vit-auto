import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { baseRouteur } from "./i18n/langueUrl";
import { Suspense, useState, useEffect } from "react";
import { lazyAvecReprise as lazy } from "./utils/lazyAvecReprise";
import { Capacitor } from "@capacitor/core";
import { SplashScreen as NativeSplashScreen } from "@capacitor/splash-screen";
import ErrorBoundary from "./components/ErrorBoundary";
import PartnerRoute from "./components/PartnerRoute";
import { RedirectionEspace, RedirectionTicket } from "./components/RedirectionEspace";
import { REDIRECTIONS_ESPACE } from "./constants/espacePartenaire";
import AdminRoute from "./components/AdminRoute";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { ToastProvider } from "./context/ToastContext";
import { NotificationProvider } from "./context/NotificationContext";
import { ChatProvider } from "./context/ChatContext";
import { I18nProvider } from "./context/I18nContext";
import { CurrencyProvider } from "./context/CurrencyContext";
import { FavoritesProvider } from "./context/FavoritesContext";
import { CartProvider } from "./context/CartContext";
import { LocationProvider } from "./context/LocationContext";
import { VehicleProvider } from "./context/VehicleContext";
import Layout from "./components/Layout/Layout";
import ToastContainer from "./components/Toast/Toast";
import Chat from "./components/Chat/Chat";
import SplashScreen from "./components/SplashScreen/SplashScreen";
import UpdateBanner from "./components/UpdateBanner/UpdateBanner";
import { SocketProvider } from "./context/SocketContext";

// ── Lazy loading des pages ─────────────────────────────────────────────────
const Home                  = lazy(() => import("./pages/Home"));
const Catalogue             = lazy(() => import("./pages/Catalogue"));
const LocalLanding          = lazy(() => import("./pages/LocalLanding"));
const ImportOriginLanding   = lazy(() => import("./pages/ImportOriginLanding"));
const SectorLanding         = lazy(() => import("./pages/SectorLanding"));
const VehicleDetails        = lazy(() => import("./pages/VehicleDetails"));
const Cart                  = lazy(() => import("./pages/Cart"));
const Booking               = lazy(() => import("./pages/Booking"));
const DriverBooking         = lazy(() => import("./pages/DriverBooking"));
const DriverEmployment      = lazy(() => import("./pages/DriverEmployment"));
const ActivityBooking       = lazy(() => import("./pages/ActivityBooking"));
const ActivitySubmit        = lazy(() => import("./pages/ActivitySubmit"));
const PartOrder             = lazy(() => import("./pages/PartOrder"));
const PartSubmit            = lazy(() => import("./pages/PartSubmit"));
const BookingSuccess        = lazy(() => import("./pages/BookingSuccess"));
const SuiviReservation      = lazy(() => import("./pages/SuiviReservation"));
const TestDriveLead         = lazy(() => import("./pages/TestDriveLead"));
const Dashboard             = lazy(() => import("./pages/Dashboard"));
const Profile               = lazy(() => import("./pages/Profile"));
const Login                 = lazy(() => import("./pages/Login"));
const Register              = lazy(() => import("./pages/Register"));
const VendorSubmit          = lazy(() => import("./pages/VendorSubmit"));
const VendorDashboard       = lazy(() => import("./pages/VendorDashboard"));
const VendorPro             = lazy(() => import("./pages/VendorPro"));
const MonDossier            = lazy(() => import("./pages/MonDossier"));
const VendorPublish         = lazy(() => import("./pages/VendorPublish"));
const Plans                 = lazy(() => import("./pages/Plans"));
const AdminPanel            = lazy(() => import("./pages/AdminPanel"));
const DashboardStats        = lazy(() => import("./pages/DashboardStats"));
const Services              = lazy(() => import("./pages/Services"));
const InsuranceRequest      = lazy(() => import("./pages/InsuranceRequest"));
const ServiceRequest        = lazy(() => import("./pages/ServiceRequest"));
const Favorites             = lazy(() => import("./pages/Favorites"));
const MesAlertes            = lazy(() => import("./pages/MesAlertes"));
const DesabonnementAlerte   = lazy(() => import("./pages/DesabonnementAlerte"));
const Help                  = lazy(() => import("./pages/Help"));
const ContractPage          = lazy(() => import("./pages/ContractPage"));
const BilletScan   = lazy(() => import("./pages/BilletScan"));
const MissionIntervenant = lazy(() => import("./pages/MissionIntervenant"));
const Loyalty                = lazy(() => import("./pages/Loyalty"));
const Privacy               = lazy(() => import("./pages/Privacy"));
const FAQ                   = lazy(() => import("./pages/FAQ"));
const CGU                   = lazy(() => import("./pages/CGU"));
const CGV                   = lazy(() => import("./pages/CGV"));
const Cookies                = lazy(() => import("./pages/Cookies"));
const Policies                = lazy(() => import("./pages/Policies"));
const PartnerProfile        = lazy(() => import("./pages/PartnerProfile"));
const NotFound              = lazy(() => import("./pages/NotFound"));
const VerifyEmail           = lazy(() => import("./pages/VerifyEmail"));
const ForgotPassword        = lazy(() => import("./pages/ForgotPassword"));
const ResetPassword         = lazy(() => import("./pages/ResetPassword"));
const Partenaires           = lazy(() => import("./pages/Partenaires"));
const PourquoiVitAuto       = lazy(() => import("./pages/PourquoiVitAuto"));
const MentionsLegales       = lazy(() => import("./pages/MentionsLegales"));
const ConditionsPartenaires = lazy(() => import("./pages/ConditionsPartenaires"));
const ImportExport          = lazy(() => import("./pages/ImportExport"));
const IEListings            = lazy(() => import("./pages/IEListings"));
const IEListingDetail       = lazy(() => import("./pages/IEListingDetail"));
const IETransactionTracking = lazy(() => import("./pages/IETransactionTracking"));
const IEClientDashboard     = lazy(() => import("./pages/IEClientDashboard"));
const MesImportations       = lazy(() => import("./pages/MesImportations"));
const TransitInscription    = lazy(() => import("./pages/TransitInscription"));
const EspaceTransit         = lazy(() => import("./pages/EspaceTransit"));
const Logistique            = lazy(() => import("./pages/Logistique"));
const LogistiquePrestataire = lazy(() => import("./pages/LogistiquePrestataire"));
const LogistiqueVendeur     = lazy(() => import("./pages/LogistiqueVendeur"));
const IEAssignedTransactions = lazy(() => import("./pages/IEAssignedTransactions"));
const ImporterDashboard     = lazy(() => import("./pages/ImporterDashboard"));
const KYC                   = lazy(() => import("./pages/KYC"));
const PartnerPMSDashboard     = lazy(() => import("./pages/PartnerPMSDashboard"));
const PartnerFleetImport      = lazy(() => import("./pages/PartnerFleetImport"));
const PartnerShowroomPublic   = lazy(() => import("./pages/PartnerShowroomPublic"));
const PartnerOnboardingPortal = lazy(() => import("./pages/PartnerOnboardingPortal"));
const AvisInvitation          = lazy(() => import("./pages/AvisInvitation"));
const Desinscription          = lazy(() => import("./pages/Desinscription"));
const ReponseReservation     = lazy(() => import("./pages/ReponseReservation"));
const QuotePublicView         = lazy(() => import("./pages/QuotePublicView"));
const FoundingPartnerLegal    = lazy(() => import("./pages/FoundingPartnerLegal"));
const PaymentSimulate         = lazy(() => import("./pages/PaymentSimulate"));
const PaymentResult           = lazy(() => import("./pages/PaymentResult"));

// ── Écran d'attente d'une page en cours de téléchargement (Suspense) ──────
// Au DÉMARRAGE (rechargement), il reprend l'écran HTML d'index.html à
// l'identique, en plein écran : un seul écran puis la page. Pendant la
// navigation, la variante compacte, dans la page (2026-12-06).
let demarrageEnCours = true;
function ChargementPage() {
  const [plein] = useState(() => demarrageEnCours);
  return <SplashScreen persistent plein={plein} />;
}

// ── Routes internes — accès à authReady pour éviter le flash ──────────────
function AppRoutes({ splashDone, onSplashDone }) {
  const { authReady } = useAuth();
  // Fin du démarrage : après le premier rendu de la page (et non de l'écran
  // d'attente), les chargements suivants sont des navigations.
  useEffect(() => {
    if (!authReady) return undefined;
    const t = setTimeout(() => { demarrageEnCours = false; }, 1500);
    return () => clearTimeout(t);
  }, [authReady]);

  // Premier écran de la session : le splash complet reste affiché tant que la
  // session n'est pas validée (au minimum ~1 s, au plus 4 s), et l'app se
  // rend DESSOUS dès que possible — quand il s'efface, la page est déjà là.
  // Ensuite (navigation, rechargement dans la même session) : simple écran
  // d'attente le temps de la validation.
  if (!authReady && splashDone) return <SplashScreen persistent plein />;

  return (
    <>
    {!splashDone && <SplashScreen onDone={onSplashDone} ready={authReady} />}
    {authReady && (
    <Layout>
      {/* Filet de sécurité global : certaines pages listées ci-dessous ont leur
          propre <ErrorBoundary> (comportement de repli spécifique), mais toute
          page qui n'en a pas explicitement ne doit plus faire planter
          l'application entière (écran blanc) — trouvé en audit. */}
      <ErrorBoundary>
        <Suspense fallback={<ChargementPage />}>
        <Routes>
          {/* ── Pages publiques ─────────────────────────────── */}
          <Route path="/"                       element={<Home />} />
          <Route path="/catalogue"              element={<Catalogue />} />
          {/* Pages d'entrée par ville — référencement local. Le catalogue est
              une URL unique dont les filtres vivent côté client : sans ces
              adresses, une recherche « location voiture Abidjan » n'avait
              aucune page à faire remonter. Listées au sitemap uniquement pour
              les villes ayant réellement des annonces. */}
          <Route path="/location-voiture/:ville" element={<LocalLanding mode="location" />} />
          <Route path="/achat-voiture/:ville"    element={<LocalLanding mode="vente" />} />
          {/* Pendant international : une page par pays d'origine à l'import.
              « Importer une voiture depuis la Chine » est une requête à forte
              intention sur laquelle rien ne pouvait remonter — les quinze
              origines n'existaient que comme filtres du catalogue. */}
          <Route path="/import-voiture/:pays"    element={<ImportOriginLanding />} />
          {/* Pages d'entrée des secteurs loisirs (par ville) et pièces (par marque) */}
          <Route path="/activites/:ville"        element={<SectorLanding mode="activites" />} />
          <Route path="/pieces-detachees/:marque" element={<SectorLanding mode="pieces" />} />
          <Route path="/vehicle/:id"            element={<ErrorBoundary><VehicleDetails /></ErrorBoundary>} />
          <Route path="/cart"                   element={<ErrorBoundary><Cart /></ErrorBoundary>} />
          <Route path="/login"                  element={<Login />} />
          <Route path="/register"               element={<Register />} />
          <Route path="/verify-email"           element={<VerifyEmail />} />
          <Route path="/forgot-password"        element={<ForgotPassword />} />
          <Route path="/reset-password"         element={<ResetPassword />} />

          {/* ── Pages d'information ────────────────────────── */}
          <Route path="/services"               element={<Services />} />
          <Route path="/insurance-request"      element={<InsuranceRequest />} />
          <Route path="/services/:category"     element={<ServiceRequest />} />
          <Route path="/help"                   element={<Help />} />
          <Route path="/plans"                  element={<Plans />} />
          <Route path="/partenaires"            element={<Partenaires />} />
          <Route path="/pourquoi"               element={<PourquoiVitAuto />} />
          <Route path="/partner/:id"            element={<PartnerProfile />} />
          {/* Adresse courte imprimée sur les cartes de visite et encodée dans
              les QR codes (2026-09-25). Même page, résolue par le slug. */}
          <Route path="/p/:slug"                element={<PartnerProfile />} />
          <Route path="/import-export"                    element={<ImportExport />} />
          <Route path="/import-export/listings"          element={<IEListings />} />
          <Route path="/import-export/listings/:id"      element={<IEListingDetail />} />
          <Route path="/import-export/transaction/:id"   element={<ErrorBoundary><IETransactionTracking /></ErrorBoundary>} />
          <Route path="/import-export/dashboard"         element={<ErrorBoundary><IEClientDashboard /></ErrorBoundary>} />
          <Route path="/mes-importations"                element={<ErrorBoundary><MesImportations /></ErrorBoundary>} />
          <Route path="/mes-importations/:id"            element={<ErrorBoundary><MesImportations /></ErrorBoundary>} />
          {/* Zone Transit : prestataires logistiques, inscription sur invitation seulement. */}
          <Route path="/transit/inscription"             element={<ErrorBoundary><TransitInscription /></ErrorBoundary>} />
          <Route path="/transit/logistique"              element={<ErrorBoundary><LogistiquePrestataire /></ErrorBoundary>} />
          <Route path="/transit/logistique/:id"          element={<ErrorBoundary><LogistiquePrestataire /></ErrorBoundary>} />
          <Route path="/logistique"                      element={<ErrorBoundary><Logistique /></ErrorBoundary>} />
          <Route path="/logistique/demandes/:id"         element={<ErrorBoundary><Logistique /></ErrorBoundary>} />
          <Route path="/logistique/vendeur"              element={<ErrorBoundary><LogistiqueVendeur /></ErrorBoundary>} />
          <Route path="/logistique/vendeur/:id"          element={<ErrorBoundary><LogistiqueVendeur /></ErrorBoundary>} />
          <Route path="/transit"                         element={<ErrorBoundary><EspaceTransit /></ErrorBoundary>} />
          <Route path="/transit/:id"                     element={<ErrorBoundary><EspaceTransit /></ErrorBoundary>} />
          <Route path="/import-export/assigned"          element={<ErrorBoundary><IEAssignedTransactions /></ErrorBoundary>} />

          {/* ── Pages légales ──────────────────────────────── */}
          <Route path="/privacy"                element={<Privacy />} />
          <Route path="/faq"                    element={<FAQ />} />
          <Route path="/cgu"                    element={<CGU />} />
          <Route path="/cgv"                    element={<CGV />} />
          <Route path="/cookies"                element={<Cookies />} />
          <Route path="/politiques"             element={<Policies />} />
          <Route path="/mentions-legales"       element={<MentionsLegales />} />
          <Route path="/conditions-partenaires" element={<ConditionsPartenaires />} />

          {/* ── Réservation (auth optionnelle, KYC gate interne) ── */}
          <Route path="/booking/success"        element={<BookingSuccess />} />
          {/* Suivi unique d'une réservation, tous services (lot 3b, 22/12/2026) */}
          <Route path="/suivi/:id"              element={<ErrorBoundary><SuiviReservation /></ErrorBoundary>} />
          {/* Suivi d'une demande d'essai (vente) — connecté ou par lien signé ?t= */}
          <Route path="/essai/:reference"       element={<ErrorBoundary><TestDriveLead /></ErrorBoundary>} />
          <Route path="/booking/:id"            element={
            <ErrorBoundary><Booking /></ErrorBoundary>
          } />
          <Route path="/driver-booking/:id"     element={
            <ErrorBoundary><DriverBooking /></ErrorBoundary>
          } />
          <Route path="/driver-employment/:id"  element={
            <ErrorBoundary><DriverEmployment /></ErrorBoundary>
          } />
          <Route path="/activity-booking/:id"   element={
            <ErrorBoundary><ActivityBooking /></ErrorBoundary>
          } />
          {/* Pièces détachées : fiche + commande (livraison) — secteur « pièces » */}
          <Route path="/part/:id"               element={
            <ErrorBoundary><PartOrder /></ErrorBoundary>
          } />
          {/* ── Paiement (redirection fournisseur ou mode sandbox) ─── */}
          <Route path="/payment/simulate/:paymentId" element={<PaymentSimulate />} />
          <Route path="/payment/success"        element={<PaymentResult />} />
          <Route path="/payment/cancel"         element={<PaymentResult />} />

          {/* ── Espace client connecté ─────────────────────── */}
          <Route path="/dashboard"              element={<ErrorBoundary><Dashboard /></ErrorBoundary>} />
          <Route path="/favorites"              element={<ErrorBoundary><Favorites /></ErrorBoundary>} />
          <Route path="/alertes"                element={<ErrorBoundary><MesAlertes /></ErrorBoundary>} />
          <Route path="/alertes/desabonner/:jeton" element={<ErrorBoundary><DesabonnementAlerte /></ErrorBoundary>} />
          <Route path="/profile"                element={<ErrorBoundary><Profile /></ErrorBoundary>} />
          <Route path="/loyalty"                element={<ErrorBoundary><Loyalty /></ErrorBoundary>} />
          <Route path="/kyc"                    element={<ErrorBoundary><KYC /></ErrorBoundary>} />
          <Route path="/contract/:bookingId"    element={<ErrorBoundary><ContractPage /></ErrorBoundary>} />
          {/* Billet de séance : l'adresse encodée dans le QR code. L'appareil
              photo du téléphone la lit et l'ouvre — aucun scanner embarqué. */}
          <Route path="/billet/:jeton"          element={<ErrorBoundary><BilletScan /></ErrorBoundary>} />
          {/* Lien de mission du chauffeur salarié d'une société, sans compte (24/12/2026). */}
          <Route path="/mission/:jeton"         element={<ErrorBoundary><MissionIntervenant /></ErrorBoundary>} />

          {/* ── Espace partenaire (PartnerRoute = auth + rôle partenaire/admin) ── */}
          <Route path="/vendor"           element={<PartnerRoute><ErrorBoundary><VendorSubmit /></ErrorBoundary></PartnerRoute>} />
          <Route path="/vendor/submit-activity" element={<PartnerRoute><ErrorBoundary><ActivitySubmit /></ErrorBoundary></PartnerRoute>} />
          <Route path="/vendor/submit-part" element={<PartnerRoute><ErrorBoundary><PartSubmit /></ErrorBoundary></PartnerRoute>} />
          <Route path="/vendor/dashboard" element={<PartnerRoute><ErrorBoundary><VendorDashboard /></ErrorBoundary></PartnerRoute>} />
          <Route path="/vendor/publish"   element={<PartnerRoute><ErrorBoundary><VendorPublish /></ErrorBoundary></PartnerRoute>} />
          {/* Espace Pro : statistiques, équipe, clés d'API et assistance — chaque
              onglet vérifie le palier côté serveur et affiche son verrou sinon. */}
          <Route path="/vendor/pro"       element={<PartnerRoute><ErrorBoundary><VendorPro /></ErrorBoundary></PartnerRoute>} />
          {/* Mon dossier (lot D, 2026-12-10) : les pièces exigées pour SON métier, un seul endroit. */}
          <Route path="/vendor/dossier"   element={<PartnerRoute><ErrorBoundary><MonDossier /></ErrorBoundary></PartnerRoute>} />
          {/* Ancienne candidature « importateur » : les partenaires de la niche sont des exportateurs (2026-10-07). */}
          <Route path="/importer-apply"   element={<Navigate to="/importer-dashboard" replace />} />
          {/* Adresses lisibles de l'espace partenaire + anciens liens de
              notifications (lot E, 2026-12-10) — voir RedirectionEspace.jsx. */}
          {Object.entries(REDIRECTIONS_ESPACE).map(([de, vers]) => (
            <Route key={de} path={de} element={<RedirectionEspace vers={vers} />} />
          ))}
          <Route path="/support/:id"      element={<RedirectionTicket />} />
          <Route path="/importer-dashboard" element={<PartnerRoute><ErrorBoundary><ImporterDashboard /></ErrorBoundary></PartnerRoute>} />
          {/* Certification en huit niveaux retirée (référentiel unique, 23/12/2026) :
              les anciens liens mènent au dossier, qui dit ce qui manque. */}
          <Route path="/partner-certification" element={<Navigate to="/vendor/dossier" replace />} />
          <Route path="/partner-pms"      element={<PartnerRoute><ErrorBoundary><PartnerPMSDashboard /></ErrorBoundary></PartnerRoute>} />
          <Route path="/partner-fleet-import" element={<PartnerRoute><ErrorBoundary><PartnerFleetImport /></ErrorBoundary></PartnerRoute>} />

          {/* ── Showroom public (accessible sans compte) ─────────── */}
          <Route path="/showroom/:id"     element={<PartnerShowroomPublic />} />

          {/* ── Onboarding Founding Partner (public + auth-aware) ── */}
          <Route path="/partner-onboarding" element={<PartnerOnboardingPortal />} />
          <Route path="/founding-partner-legal" element={<FoundingPartnerLegal />} />

          {/* Anciens liens de signature par e-mail : l'adhésion se fait désormais en ligne (23/12/2026). */}
          <Route path="/sign/:token" element={<Navigate to="/partner-onboarding" replace />} />
          <Route path="/quote/:token" element={<QuotePublicView />} />
          {/* ── Avis d'un client invité par son loueur (2026-12-06) ── */}
          <Route path="/avis/:jeton" element={<AvisInvitation />} />
          <Route path="/desinscription" element={<Desinscription />} />
          <Route path="/reponse-reservation" element={<ReponseReservation />} />

          {/* ── Espace admin ────────────────────────────────── */}
          <Route path="/admin"  element={<AdminRoute><ErrorBoundary><AdminPanel /></ErrorBoundary></AdminRoute>} />
          <Route path="/stats"  element={<PartnerRoute><ErrorBoundary><DashboardStats /></ErrorBoundary></PartnerRoute>} />

          {/* ── 404 ─────────────────────────────────────────── */}
          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
      </ErrorBoundary>
    </Layout>
    )}
    </>
  );
}

// ── Composant racine ────────────────────────────────────────────────────────
function App() {
  // Bug réel corrigé (audit design) : l'écran de démarrage (3,5s, non
  // interruptible) s'affichait à CHAQUE chargement de page, pas seulement à
  // la première visite — aucun sessionStorage/localStorage ne le désactivait
  // ensuite. Un visiteur qui recharge, arrive via un lien direct (WhatsApp,
  // pub, résultat de recherche) ou revient sur un onglet se retapait la
  // même animation à chaque fois. Affiché une seule fois par session de
  // navigation désormais (sessionStorage, effacé à la fermeture de l'onglet).
  const [splashDone, setSplashDone] = useState(() => {
    try { return sessionStorage.getItem("vit_splash_shown") === "1"; } catch { return false; }
  });
  const handleSplashDone = () => {
    try { sessionStorage.setItem("vit_splash_shown", "1"); } catch { /* ignore */ }
    setSplashDone(true);
  };

  // Le splash natif est fermé dès que ce composant JS a pris le relais. Il se
  // ferme aussi TOUT SEUL au bout de 4 s (launchAutoHide, capacitor.config.json)
  // — avant, il ne se fermait jamais si la page distante ne se chargeait pas
  // (site injoignable depuis l'opérateur, 2026-09-19) : l'app semblait ne pas
  // s'ouvrir. La page d'erreur embarquée (server.errorPath) prend alors le relais.
  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      NativeSplashScreen.hide();
    }
  }, []);

  return (
    <>
      {/* La langue est un préfixe de chemin (/en/catalogue). Donnée ici comme
          base du routeur, elle est ajoutée par React Router à TOUS les liens
          internes : aucun <Link> de l'application n'a eu à changer, et un
          visiteur en anglais reste en anglais en naviguant. Voir
          i18n/langueUrl.js. */}
      <BrowserRouter basename={baseRouteur(window.location.pathname)}>
        <ToastProvider>
          <AuthProvider>
            <SocketProvider>
              <NotificationProvider>
                <ChatProvider>
                  <I18nProvider>
                    <CurrencyProvider>
                      <LocationProvider>
                        <VehicleProvider>
                          <FavoritesProvider>
                            <CartProvider>
                              <AppRoutes splashDone={splashDone} onSplashDone={handleSplashDone} />
                              <ToastContainer />
                              <UpdateBanner />
                              <Chat />
                            </CartProvider>
                          </FavoritesProvider>
                        </VehicleProvider>
                      </LocationProvider>
                    </CurrencyProvider>
                  </I18nProvider>
                </ChatProvider>
              </NotificationProvider>
            </SocketProvider>
          </AuthProvider>
        </ToastProvider>
      </BrowserRouter>
    </>
  );
}

export default App;
