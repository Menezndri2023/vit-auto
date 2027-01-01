import Ico from "../components/Icone/Ico";
import { Link } from "react-router-dom";
import { useDocumentMeta } from "../hooks/useDocumentMeta";
import DocumentJuridiqueTraduit from "../components/DocumentJuridique/DocumentJuridiqueTraduit";
import useTraductionJuridique from "../components/DocumentJuridique/useTraductionJuridique";
import { COMPANY, COMPANY_ADDRESS, COMPANY_LEGAL } from "../constants/company";

const Art = ({ n, title, children }) => (
  <div style={{ marginBottom: 36 }}>
    <h2 style={{
      fontSize: "1rem", fontWeight: 800, color: "#0f1b3f",
      marginBottom: 12, display: "flex", gap: 10, alignItems: "flex-start",
    }}>
      <span style={{
        background: "#ff4d2d", color: "#fff", fontSize: "0.74rem",
        fontWeight: 900, padding: "3px 10px", borderRadius: 999, flexShrink: 0,
        marginTop: 2,
      }}>{n}</span>
      {title}
    </h2>
    <div style={{ color: "#4a5876", fontSize: "0.92rem", lineHeight: 1.8, paddingLeft: 4 }}>
      {children}
    </div>
  </div>
);

const Li = ({ children }) => (
  <li style={{ marginBottom: 6, display: "flex", gap: 8 }}>
    <span style={{ color: "#ff4d2d", flexShrink: 0, marginTop: 2 }}>›</span>
    <span>{children}</span>
  </li>
);

export default function ConditionsPartenaires() {
  // Métadonnées propres à cette page. Sans cet appel, elle hérite du titre
  // générique d'index.html — les 153 URLs du sitemap apparaissaient toutes
  // identiques dans les résultats de recherche (voir hooks/useDocumentMeta.js).
  // Hors du français : traduction structurée, la version française fait foi.
  const trad = useTraductionJuridique("partenaires");
  useDocumentMeta(trad.doc ? trad.doc.meta : {
    title: "Conditions partenaires",
    description: "Engagements, commissions et obligations des partenaires VIT AUTO.",
  });
  if (trad.doc) return <DocumentJuridiqueTraduit doc={trad.doc} />;
  if (trad.chargement) return <div aria-busy="true" style={{ minHeight: "60vh" }} />;

  return (
    <div style={{ maxWidth: 820, margin: "0 auto", padding: "48px 24px 96px" }}>

      {/* En-tête */}
      <div style={{
        background: "linear-gradient(135deg, #0f1b3f 0%, #1e3a6e 100%)",
        borderRadius: 20, padding: "36px 36px 32px", marginBottom: 44, color: "#fff",
      }}>
        <span style={{
          display: "inline-block", background: "rgba(255,77,45,.18)", color: "#ff8060",
          fontSize: "0.72rem", fontWeight: 800, padding: "4px 14px",
          borderRadius: 999, letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 16,
        }}><Ico e="🤝" /> CONDITIONS PARTENAIRES</span>
        <h1 style={{ margin: "0 0 10px", fontSize: "clamp(1.5rem,2.5vw,2rem)", fontWeight: 900 }}>
          Conditions Générales Partenaires
        </h1>
        <p style={{ margin: 0, color: "rgba(255,255,255,.65)", fontSize: "0.85rem" }}>
          En vigueur depuis le 1er Janvier 2026 · mise à jour le 1er janvier 2027 · VIT AUTO · vit-auto.com
        </p>
      </div>

      {/* Intro */}
      <div style={{
        background: "rgba(255,77,45,.06)", border: "1px solid rgba(255,77,45,.2)",
        borderRadius: 14, padding: "18px 22px", marginBottom: 36,
      }}>
        <p style={{ margin: 0, color: "#0f1b3f", fontSize: "0.9rem", lineHeight: 1.7 }}>
          Les présentes Conditions Générales Partenaires (CGP) régissent la relation entre <strong>VIT AUTO</strong> — plateforme éditée par{" "}
          <strong>{COMPANY_LEGAL}</strong>, au capital de {COMPANY.capital}, RC {COMPANY.rc} Casablanca,
          ICE {COMPANY.ice}, siège {COMPANY_ADDRESS} (ci-après « VIT AUTO ») — et
          toute personne physique ou morale souhaitant publier des véhicules ou proposer des services
          via la plateforme <em>vit-auto.com</em>. En créant un compte partenaire, vous acceptez intégralement
          les présentes CGP.
        </p>
      </div>

      <Art n="1" title="Définitions">
        <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
          <Li><strong>Partenaire :</strong> toute agence de location, concessionnaire, particulier ou chauffeur professionnel inscrit sur la plateforme pour proposer des véhicules ou services.</Li>
          <Li><strong>Annonce :</strong> toute publication de véhicule (location, vente) ou de service (chauffeur) effectuée par un partenaire.</Li>
          <Li><strong>Réservation :</strong> toute demande validée par un client et confirmée par le partenaire via la plateforme.</Li>
          <Li><strong>Commission :</strong> pourcentage de la transaction dû par le partenaire à VIT AUTO et facturé par VIT AUTO.</Li>
          <Li><strong>Partenaire Fondateur :</strong> tout partenaire ayant rejoint l'Offre Partenaire Fondateur (LOI + Accord de Partenariat Fondateur). Cette offre est facultative : un partenaire peut publier sans elle.</Li>
          <Li><strong>Formules :</strong> l'Espace Gratuit (sans abonnement), l'Espace Pro sur abonnement (formules Pro et Premium) et l'Offre Partenaire Fondateur (Espace Pro offert 12 mois et commission réduite).</Li>
        </ul>
      </Art>

      <Art n="2" title="Conditions d'éligibilité">
        <p>Pour devenir partenaire VIT AUTO, vous devez :</p>
        <ul style={{ listStyle: "none", padding: 0, margin: "10px 0 0" }}>
          <Li>Être majeur (18 ans ou plus) et disposer de la capacité juridique de contracter</Li>
          <Li>Fournir une pièce d'identité valide (CNI, passeport ou document équivalent)</Li>
          <Li>Fournir un numéro de téléphone valide et vérifiable</Li>
          <Li>Être propriétaire ou avoir le droit légal de louer/vendre les véhicules publiés</Li>
          <Li>Disposer de documents en règle pour chaque véhicule : assurance, carte grise, contrôle technique</Li>
          <Li>Fournir une adresse exacte pour le calcul GPS des frais de livraison</Li>
        </ul>
      </Art>

      <Art n="3" title="Obligations du partenaire">
        <p>En tant que partenaire, vous vous engagez à :</p>
        <ul style={{ listStyle: "none", padding: 0, margin: "10px 0 0" }}>
          <Li>Publier des informations <strong>exactes, complètes et récentes</strong> sur chaque véhicule (photos réelles, état, kilométrage, prix)</Li>
          <Li>Renseigner l'adresse GPS précise du véhicule (indispensable pour le calcul automatique des frais de livraison)</Li>
          <Li>Confirmer ou refuser toute réservation dans les <strong>2 heures</strong> suivant la demande ; sans réponse dans ce délai, la demande expire et le client en est informé</Li>
          <Li>Assurer la disponibilité effective du véhicule aux dates confirmées</Li>
          <Li>Maintenir en règle les documents obligatoires (assurance, contrôle technique, carte grise)</Li>
          <Li>Effectuer la livraison à l'adresse GPS communiquée par le client, si ce service est activé</Li>
          <Li>Traiter les clients avec professionnalisme et respect</Li>
          <Li>Signaler immédiatement à VIT AUTO tout incident survenu lors d'une réservation</Li>
          <Li>Ne pas contourner la plateforme pour réaliser des transactions directes avec des clients issus de VIT AUTO</Li>
        </ul>
      </Art>

      <Art n="4" title="Publications et contenu">
        <p>Chaque annonce publiée doit respecter les règles suivantes :</p>
        <ul style={{ listStyle: "none", padding: 0, margin: "10px 0 0" }}>
          <Li>Photos réelles et récentes du véhicule (minimum 3 photos)</Li>
          <Li>Prix clairement affiché dans la devise du pays (dirham au Maroc, euro en France, franc CFA en Côte d'Ivoire…)</Li>
          <Li>Description honnête de l'état du véhicule (kilométrage, options, défauts éventuels)</Li>
          <Li>Conditions spéciales (âge minimum du conducteur, caution demandée) clairement indiquées</Li>
        </ul>
        <p style={{ marginTop: 12 }}>
          VIT AUTO se réserve le droit de <strong>suspendre ou supprimer</strong> toute annonce ne respectant pas ces critères,
          sans préavis ni indemnité.
        </p>
      </Art>

      <Art n="5" title="Commissions et paiements">
        <p>Les commissions ci-dessous sont celles des Partenaires Fondateurs et des abonnés à l'Espace Pro. Elles s'appliquent aussi à l'Espace Gratuit jusqu'au 30 juin 2027 :</p>
        <ul style={{ listStyle: "none", padding: 0, margin: "10px 0 0" }}>
          <Li><strong>Location :</strong> 10 % du prix de la location et des options fournies par VIT AUTO (hors livraison et options fournies par le partenaire, comme son assurance)</Li>
          <Li><strong>Vente :</strong> 2 % du prix de vente final, dû uniquement lorsqu'une vente issue d'un prospect apporté par VIT AUTO est effectivement conclue (voir ci-dessous « Attribution des prospects »)</Li>
          <Li><strong>Vente d'un véhicule importé ou exporté (Vehicle Trade) :</strong> 2 % du prix du véhicule, comme toute vente de véhicule — jamais 2 % + 3 %</Li>
          <Li><strong>Pièces détachées (Parts Trade) :</strong> 5 % du prix des pièces seul (hors livraison et frais d'importation), en vente locale comme à l'export</Li>
          <Li><strong>Import-export (transactions générales éligibles) :</strong> 3 % ; ce taux ne s'ajoute jamais à ceux de la vente de véhicules, des pièces détachées ou de la logistique</Li>
          <Li><strong>Chauffeur :</strong> 10 % du prix de la course</Li>
          <Li><strong>Activités et loisirs :</strong> 10 % du prix de l'activité</Li>
          <Li><strong>Logistique et transport :</strong> 0 % au lancement — mise en relation gratuite, aucune commission ni frais automatique ; le prix du transport est celui du prestataire</Li>
          <Li><strong>Assurance :</strong> commission négociée directement avec le partenaire assureur (généralement 5–15 %)</Li>
          <Li><strong>Leasing / crédit :</strong> 5 % du montant de l'opération de leasing ou de crédit conclue par le partenaire</Li>
          <Li><strong>Frais de service client :</strong> aucun à ce jour (suspendus depuis le 30 octobre 2026)</Li>
          <Li><strong>Livraison GPS :</strong> forfait de base + tarif au kilomètre, fixés par pays dans sa devise, calculée dynamiquement, à la charge du client</Li>
        </ul>
        <p style={{ marginTop: 12 }}>
          <strong>Espace Gratuit :</strong> location, chauffeur, activités et loisirs
          15 % ; vente de véhicules (importés ou exportés compris) 3 % ; pièces détachées 7 % ; leasing / crédit 7 % ;
          import-export (transactions générales éligibles) 5 % ; logistique 0 %. Cette grille s'applique dès
          l'inscription aux comptes créés à partir du 26 décembre 2026 ; pour les comptes créés avant cette date,
          elle s'applique à partir du 1er juillet 2027, à la fin de l'Offre Partenaire Fondateur, après un préavis notifié 30 jours avant à chaque partenaire
          concerné. Les Partenaires Fondateurs, pendant leur offre, et les abonnés à l'Espace Pro gardent les taux
          ci-dessus. Toute hausse de taux est notifiée au moins 30 jours avant son entrée en vigueur.
        </p>
        <p style={{ marginTop: 12 }}>
          Une même transaction ne porte qu'un seul taux : les commissions ne se cumulent pas. Le taux applicable
          est celui en vigueur à la création de la réservation ou de la transaction.
        </p>
        <p style={{ marginTop: 12 }}>
          Le client règle directement le partenaire : VIT AUTO n'encaisse pas le prix des transactions et ne reverse
          donc aucun solde. Les commissions dues (location, chauffeur, activités, pièces, ventes attribuées) sont
          suivies dans l'espace partenaire et <strong>facturées par VIT AUTO</strong> au partenaire, qui les règle à
          réception de la facture.
        </p>
        <p style={{ marginTop: 12 }}>
          <strong>Vente de véhicules — attribution des prospects.</strong> VIT AUTO n'est pas une place de marché
          d'achat en ligne : la vente est conclue directement entre le partenaire et l'acheteur, aux conditions
          fixées par le partenaire (véhicule, prix, négociation, financement, livraison). VIT AUTO apporte le
          prospect — demande d'essai ou de rappel, identifiée par une référence unique — et assure le suivi du
          parcours jusqu'au résultat. Tout prospect apporté par VIT AUTO reste attribué à VIT AUTO pendant
          <strong> 90 jours</strong> à compter de sa demande : si, durant cette période, ce prospect achète
          auprès du partenaire le véhicule concerné, la vente est réputée provenir de VIT AUTO et la commission
          « Vente » applicable (2 %, ou 3 % dans l'Espace Gratuit) est due sur le prix de vente final. Le partenaire déclare la vente (prix final, date) depuis son
          espace ; VIT AUTO la confirme avant facturation. Aucun abonnement, frais d'inscription ni frais de
          publication n'est exigé pour la mise en vente. Le contournement du parcours (coordonnées obtenues via
          VIT AUTO puis vente non déclarée) constitue un manquement au sens de l'article 3.
        </p>
      </Art>

      <Art n="5 bis" title="Contrôle des services et des commissions">
        <p>
          Le client règle le partenaire directement : la commission de VIT AUTO naît de la trace du service rendu.
          Pour chaque demande reçue par la plateforme :
        </p>
        <ul style={{ listStyle: "none", padding: 0, margin: "10px 0 0" }}>
          <Li><strong>Clôture :</strong> le partenaire enregistre la transaction (montant réel) à la fin du service. 24 h après la fin prévue, VIT AUTO lui demande de clôturer et demande au client si le service a eu lieu. Si le client le confirme et que rien n'est enregistré dans les 72 h, la réservation est clôturée sur le montant réservé et la commission correspondante est due.</Li>
          <Li><strong>Validation :</strong> le client valide ou conteste le montant déclaré ; sans réponse de sa part sous 72 h, le montant est réputé validé.</Li>
          <Li><strong>Code de remise :</strong> le client présente un code à 6 chiffres que le partenaire saisit à la prise en charge ; il date le début du service.</Li>
          <Li><strong>Clients apportés :</strong> un client qui a fait une demande à un partenaire par VIT AUTO lui reste rattaché pendant 12 mois à compter de sa dernière demande. Une transaction conclue avec ce client hors de la plateforme pendant cette période, dès lors qu'elle est établie, donne lieu à la commission applicable au service concerné.</Li>
          <Li><strong>Messagerie :</strong> avant la confirmation d'une réservation, les coordonnées (téléphone, e-mail, liens de messagerie) sont masquées.</Li>
          <Li><strong>Factures impayées :</strong> une facture de commissions en retard de plus de 15 jours retire les annonces du partenaire des sélections mises en avant ; au-delà, VIT AUTO peut, après en avoir informé le partenaire, suspendre les nouvelles réservations jusqu'au règlement (les annonces restent visibles).</Li>
          <Li><strong>Formules et mises en avant :</strong> les formules Pro et Premium (1, 6 ou 12 mois) et les mises en avant payantes sont actives dès la commande, sans paiement préalable ; leur montant figure sur la facture mensuelle de VIT AUTO, avec les commissions du mois. À sa date de fin, une formule payée est reconduite automatiquement pour la même durée, au tarif en vigueur dans le pays du partenaire, et facturée de la même façon, sauf si le partenaire a arrêté le renouvellement dans Mon compte › Ma formule avant cette date, ou si une facture échue reste impayée (la formule s'arrête alors à sa date de fin) ; un essai n'est jamais reconduit. Le partenaire est prévenu 7 jours puis 3 jours avant. Une facture impayée 15 jours après son échéance suspend la formule payée (le compte revient aux droits de l'Espace Gratuit, rien n'est supprimé) ; son règlement la rétablit jusqu'à sa date de fin.</Li>
        </ul>
      </Art>

      <Art n="6" title="Offre Partenaire Fondateur">
        <p>
          L'<strong>Offre Partenaire Fondateur</strong> (Letter of Intent + Accord de Partenariat Fondateur) est
          <strong> facultative</strong> et ouverte à tout partenaire, quel que soit son statut (particulier,
          professionnel, entreprise, exportateur), jusqu'à sa date de fin : le <strong>30 juin 2027</strong>, sauf
          fermeture anticipée ou reconduction annoncée sur la plateforme. Elle donne accès aux avantages suivants :
        </p>
        <ul style={{ listStyle: "none", padding: 0, margin: "10px 0 0" }}>
          <Li>L'Espace Pro offert pendant 12 mois à compter de la signature de l'accord : tous les outils du métier, statistiques, 4 mises en avant par mois</Li>
          <Li>La commission réduite : la grille de l'article 5, maintenue pendant l'offre même après le changement de grille de l'Espace Gratuit</Li>
          <Li>Accompagnement au lancement : aide à la complétion du dossier, vérification des documents et publication des premières offres</Li>
          <Li>Badge "Partenaire Fondateur" affiché sur toutes les annonces</Li>
          <Li>Classement prioritaire dans les résultats de recherche et le catalogue</Li>
        </ul>
        <p style={{ marginTop: 12 }}>
          À l'issue des 12 mois, le partenaire choisit librement : abonnement à l'Espace Pro (il garde alors la grille
          de l'article 5) ou Espace Gratuit. VIT AUTO se réserve le droit d'ajuster cette offre avec un préavis de
          <strong> 30 jours</strong> ; les douze mois des partenaires déjà signataires sont maintenus.
        </p>
      </Art>

      <Art n="7" title="Responsabilités">
        <p>Le partenaire est <strong>seul responsable</strong> :</p>
        <ul style={{ listStyle: "none", padding: 0, margin: "10px 0 0" }}>
          <Li>De l'exactitude des informations publiées sur ses annonces</Li>
          <Li>De l'état du véhicule remis au client</Li>
          <Li>Du bon déroulement de la livraison lorsqu'il propose ce service</Li>
          <Li>Du respect des obligations fiscales et légales liées à son activité</Li>
          <Li>Des litiges nés de la relation directe avec le client</Li>
        </ul>
        <p style={{ marginTop: 12 }}>
          VIT AUTO n'est pas partie au contrat de location ou de vente entre le client et le partenaire.
        </p>
      </Art>

      <Art n="8" title="Suspension et résiliation">
        <p>VIT AUTO peut suspendre ou résilier un compte partenaire en cas de :</p>
        <ul style={{ listStyle: "none", padding: 0, margin: "10px 0 0" }}>
          <Li>Non-respect des présentes Conditions Générales Partenaires</Li>
          <Li>Publication d'informations fausses ou trompeuses</Li>
          <Li>Comportement frauduleux ou nuisible aux clients</Li>
          <Li>Tentative de contournement de la plateforme</Li>
          <Li>Inactivité prolongée de plus de 6 mois sans notification</Li>
        </ul>
        <p style={{ marginTop: 12 }}>
          En cas de résiliation, les commissions dues sur les réservations en cours restent exigibles.
          Le partenaire peut également résilier son compte à tout moment depuis son tableau de bord.
        </p>
      </Art>

      <Art n="9" title="Confidentialité des données">
        <p>
          VIT AUTO traite les données personnelles des partenaires conformément à sa{" "}
          <Link to="/privacy" style={{ color: "#ff4d2d", fontWeight: 700 }}>Politique de confidentialité</Link>{" "}
          et à la loi marocaine 09-08. Les données sont utilisées uniquement pour la gestion du compte
          et l'exécution des services.
        </p>
      </Art>

      <Art n="10" title="Droit applicable et litiges">
        <p>
          Les présentes CGP sont régies par le <strong>droit marocain</strong>.
          Tout litige sera soumis en priorité à une procédure de médiation.
          À défaut de résolution amiable, les tribunaux de <strong>Casablanca</strong> seront compétents.
        </p>
        <p style={{ marginTop: 12 }}>
          Contact :{" "}
          <a href="mailto:contact@vit-auto.com" style={{ color: "#ff4d2d", fontWeight: 700, textDecoration: "none" }}>contact@vit-auto.com</a>
          {" "}·{" "}
          <a href="tel:+212607742672" style={{ color: "#ff4d2d", fontWeight: 700, textDecoration: "none" }}>+212 6 07 74 26 72</a>
        </p>
      </Art>

      {/* Liens légaux */}
      <div style={{
        background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 14,
        padding: "20px 24px", display: "flex", gap: 20, flexWrap: "wrap",
        marginBottom: 28,
      }}>
        <Link to="/cgu" style={{ color: "#ff4d2d", fontWeight: 700, fontSize: "0.9rem", textDecoration: "none" }}>
          <Ico e="📄" /> CGU (Clients)
        </Link>
        <Link to="/privacy" style={{ color: "#ff4d2d", fontWeight: 700, fontSize: "0.9rem", textDecoration: "none" }}>
          <Ico e="🔒" /> Politique de confidentialité
        </Link>
        <Link to="/mentions-legales" style={{ color: "#ff4d2d", fontWeight: 700, fontSize: "0.9rem", textDecoration: "none" }}>
          <Ico e="⚖️" /> Mentions légales
        </Link>
      </div>

      {/* CTA */}
      <div style={{ textAlign: "center" }}>
        <Link to="/register?role=partenaire" style={{
          background: "#ff4d2d", color: "#fff", fontWeight: 800, fontSize: "0.95rem",
          padding: "14px 32px", borderRadius: 12, textDecoration: "none",
          boxShadow: "0 4px 18px rgba(255,77,45,.35)", display: "inline-block",
        }}>
          Devenir partenaire →
        </Link>
      </div>

    </div>
  );
}
