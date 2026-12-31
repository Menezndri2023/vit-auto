import Ico from "../components/Icone/Ico";
import React from "react";
import { Link } from "react-router-dom";
import { useDocumentMeta } from "../hooks/useDocumentMeta";
import DocumentJuridiqueTraduit from "../components/DocumentJuridique/DocumentJuridiqueTraduit";
import useTraductionJuridique from "../components/DocumentJuridique/useTraductionJuridique";

const Section = ({ id, title, children }) => (
  <div id={id} style={{ marginBottom: 44, scrollMarginTop: 90 }}>
    <h2 style={{
      fontSize: "1rem", fontWeight: 800, color: "#0f1b3f",
      marginBottom: 14, display: "flex", alignItems: "center", gap: 10,
      borderLeft: "4px solid #ff4d2d", paddingLeft: 14, lineHeight: 1.35,
    }}>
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

const TOC_ITEMS = [
  ["fraude", "🕵️ Lutte contre la fraude"],
  ["kyc", "🛡️ Politique KYC"],
  ["aml-sanctions", "💰 AML & Sanctions internationales"],
  ["moderation", "📝 Modération des contenus"],
  ["propriete", "©️ Propriété intellectuelle"],
  ["signalement", "🚩 Signalement"],
  ["litiges", "⚖️ Gestion des litiges"],
  ["mineurs", "🔞 Protection des mineurs"],
  ["accessibilite", "♿ Accessibilité"],
  ["illicite", "⛔ Contenus illicites"],
];

export default function Policies() {
  // Métadonnées propres à cette page. Sans cet appel, elle hérite du titre
  // générique d'index.html — les 153 URLs du sitemap apparaissaient toutes
  // identiques dans les résultats de recherche (voir hooks/useDocumentMeta.js).
  // Hors du français : traduction structurée, la version française fait foi.
  const trad = useTraductionJuridique("confiance");
  useDocumentMeta(trad.doc ? trad.doc.meta : {
    title: "Confiance et conformité",
    description: "Modération des annonces, vérification des identités, gestion des litiges et conformité chez VIT AUTO.",
  });
  if (trad.doc) return <DocumentJuridiqueTraduit doc={trad.doc} />;
  if (trad.chargement) return <div aria-busy="true" style={{ minHeight: "60vh" }} />;

  return (
    <div style={{ maxWidth: 820, margin: "0 auto", padding: "48px 24px 96px" }}>

      {/* En-tête */}
      <div style={{
        background: "linear-gradient(135deg, #0f1b3f 0%, #1e3a6e 100%)",
        borderRadius: 20, padding: "36px 36px 32px", marginBottom: 24, color: "#fff",
      }}>
        <span style={{
          display: "inline-block", background: "rgba(255,77,45,.18)", color: "#ff8060",
          fontSize: "0.72rem", fontWeight: 800, padding: "4px 14px",
          borderRadius: 999, letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 16,
        }}><Ico e="🛡" /> CONFIANCE & CONFORMITÉ</span>
        <h1 style={{ margin: "0 0 10px", fontSize: "clamp(1.5rem,2.5vw,2rem)", fontWeight: 900 }}>
          Politiques de confiance et conformité
        </h1>
        <p style={{ margin: 0, color: "rgba(255,255,255,.65)", fontSize: "0.85rem" }}>
          Juillet 2026, mise à jour le 30 décembre 2026 · VIT AUTO
        </p>
      </div>


      {/* Sommaire */}
      <div style={{
        background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 14,
        padding: "18px 22px", marginBottom: 40, display: "flex", flexWrap: "wrap", gap: "8px 20px",
      }}>
        {TOC_ITEMS.map(([id, label]) => (
          <a key={id} href={`#${id}`} style={{ color: "#ff4d2d", fontWeight: 700, fontSize: "0.85rem", textDecoration: "none" }}>
            {label}
          </a>
        ))}
      </div>

      <Section id="fraude" title="🕵️ Lutte contre la fraude">
        <p>VIT AUTO applique plusieurs mesures concrètes contre la fraude :</p>
        <ul style={{ listStyle: "none", padding: 0, margin: "10px 0 0" }}>
          <Li>Vérification d'identité obligatoire pour tous les partenaires (pièce d'identité et selfie), examinée par l'équipe VIT AUTO</Li>
          <Li>Détection de document déjà utilisé sur un autre compte (empreinte du document et du numéro extrait)</Li>
          <Li>Verrouillage temporaire du compte après plusieurs tentatives de connexion échouées</Li>
          <Li>Aucun paiement par carte sur VIT AUTO aujourd'hui : le client règle le partenaire directement. À l'ouverture du paiement en ligne, il sera traité par un prestataire certifié — jamais de numéro de carte stocké par VIT AUTO</Li>
          <Li>Import/Export : règlement direct entre acheteur et exportateur — VIT AUTO ne détient pas les fonds et enregistre seulement les règlements déclarés</Li>
          <Li>Journal d'audit des actions administratives sensibles</Li>
        </ul>
        <p style={{ marginTop: 10 }}>
          <Ico e="⚠" /> Il n'existe pas aujourd'hui de moteur de scoring de fraude automatisé (machine learning) ni de
          vérification en temps réel contre des bases de données externes de fraude connue — la détection
          repose sur les règles ci-dessus et la vigilance humaine (modération, support).
        </p>
      </Section>

      <Section id="kyc" title="🛡️ Politique KYC (Know Your Customer)">
        <p>Tout partenaire (particulier, professionnel ou entreprise) fournit, avant de publier :</p>
        <ul style={{ listStyle: "none", padding: 0, margin: "10px 0 0" }}>
          <Li>Une pièce d'identité valide (CNI, passeport, ou équivalent selon le pays)</Li>
          <Li>Un selfie, examiné par l'équipe VIT AUTO avec la pièce d'identité — aucune analyse automatique du visage n'est effectuée</Li>
        </ul>
        <p style={{ marginTop: 10 }}>
          Chaque partenaire fournit en plus les pièces exigées pour son activité (par exemple le permis d'un
          chauffeur indépendant ; pour une entreprise, l'identité de son représentant légal, l'entreprise
          répondant de ses chauffeurs et de ses véhicules). Le registre de
          commerce est facultatif : une fois contrôlé, il donne le badge « Entreprise vérifiée ». L'équipe
          VIT AUTO peut suspendre un compte à tout moment après examen.
        </p>
        <p style={{ marginTop: 10 }}>
          <Ico e="🔒" /> Les documents d'identité (photos et numéro) sont chiffrés au repos depuis le 2026-07-16.
        </p>
      </Section>

      <Section id="aml-sanctions" title="💰 AML (lutte anti-blanchiment) & Sanctions internationales">
        <p>
          <Ico e="⚠" /> <strong>Non applicable dans leur forme complète à ce jour</strong> — VIT AUTO est une plateforme
          de mise en relation, pas un établissement de paiement ni un service financier réglementé. Ces
          politiques deviendront pertinentes si des services financiers propres (financement, portefeuille
          électronique, etc.) sont un jour proposés directement par VIT AUTO.
        </p>
        <p style={{ marginTop: 10 }}>
          Il n'existe aujourd'hui <strong>aucun filtrage automatique</strong> contre les listes de sanctions
          internationales (OFAC, ONU, UE) ni de déclaration de soupçon type cellule de renseignement
          financier. Avant toute expansion vers des marchés ou services financiers soumis à ces obligations,
          un audit de conformité par un cabinet spécialisé est nécessaire — ce n'est pas quelque chose
          qu'une politique interne seule peut couvrir.
        </p>
      </Section>

      <Section id="moderation" title="📝 Modération des contenus">
        <p>Chaque annonce est contrôlée à sa soumission, puis reste sous la surveillance de l'équipe de modération :</p>
        <ul style={{ listStyle: "none", padding: 0, margin: "10px 0 0" }}>
          <Li>Score de complétude/qualité automatique à la soumission</Li>
          <Li>Annonce complète d'un partenaire dont le dossier est vérifié : publiée directement ; l'équipe en est prévenue et peut la retirer à tout moment</Li>
          <Li>Annonce incomplète : revue par un administrateur avant toute apparition publique</Li>
          <Li>Motif obligatoire en cas de rejet, communiqué au partenaire</Li>
          <Li>Avis clients modérables a posteriori (masquage réversible)</Li>
        </ul>
        <p style={{ marginTop: 10 }}>
          <Ico e="⚠" /> Aucune modération automatique du contenu visuel (détection d'images inappropriées) n'est en
          place à ce jour — la revue humaine est la seule protection contre ce type de contenu.
        </p>
      </Section>

      <Section id="propriete" title="©️ Propriété intellectuelle">
        <p>
          L'ensemble des éléments de la plateforme (marque, logo, interface, code source, algorithmes,
          textes) est la propriété exclusive de VIT AUTO ou de ses concédants, protégé par le droit
          applicable. Toute reproduction, extraction ou réutilisation non autorisée est interdite.
        </p>
        <p style={{ marginTop: 10 }}>
          Un partenaire ou client publiant du contenu (photos, descriptions) garantit détenir les droits
          nécessaires sur ce contenu et en accorde à VIT AUTO une licence d'utilisation limitée à
          l'exploitation de la plateforme (affichage, promotion des annonces).
        </p>
        <p style={{ marginTop: 10 }}>
          En cas d'atteinte alléguée à un droit de propriété intellectuelle, contactez{" "}
          <a href="mailto:contact@vit-auto.com" style={{ color: "#ff4d2d", fontWeight: 700 }}>contact@vit-auto.com</a>{" "}
          avec les éléments justificatifs — la demande sera traitée manuellement par notre équipe.
        </p>
      </Section>

      <Section id="signalement" title="🚩 Signalement">
        <p>
          Un bouton <strong>« Signaler ce contenu »</strong> figure sur les annonces (véhicules, pièces détachées,
          activités, import-export), les profils des partenaires et des chauffeurs, les avis et la messagerie. Une fois
          connecté, vous choisissez un motif (fraude, contenu inapproprié, annonce fausse, contenu illicite, harcèlement,
          autre) et pouvez ajouter des précisions. Chaque signalement est examiné par l'équipe de modération, qui peut
          le classer sans suite ou prendre des mesures (retrait du contenu, suspension du compte).
        </p>
        <p style={{ marginTop: 10 }}>
          Vous pouvez aussi contacter le support via la bulle de chat du site ou{" "}
          <a href="mailto:contact@vit-auto.com" style={{ color: "#ff4d2d", fontWeight: 700 }}>contact@vit-auto.com</a>,
          en précisant le lien ou la référence de l'annonce ou de la commande concernée.
        </p>
      </Section>

      <Section id="litiges" title="⚖️ Gestion des litiges">
        <p>
          Pour une réservation classique, un litige est instruit par un administrateur après déclarations
          des deux parties. Pour une transaction Import/Export, un litige peut être ouvert directement
          depuis le suivi de la transaction, à tout moment après réservation.
        </p>
        <p style={{ marginTop: 10 }}>
          La décision (remboursement total/partiel, versement au partenaire, ou solution intermédiaire) est
          prise par un administrateur après examen. <Ico e="⚠" /> Aucun remboursement n'est exécuté automatiquement
          par la plateforme — voir les{" "}
          <Link to="/cgv" style={{ color: "#ff4d2d", fontWeight: 700 }}>CGV</Link> article 9.
        </p>
      </Section>

      <Section id="mineurs" title="🔞 Protection des mineurs">
        <p>
          L'utilisation de VIT AUTO est réservée aux personnes âgées d'au moins 18 ans (
          <Link to="/cgu" style={{ color: "#ff4d2d", fontWeight: 700 }}>CGU</Link> article 3). À
          l'inscription, chacun déclare avoir 18 ans ou plus en cochant une case obligatoire.{" "}
          <Ico e="⚠" /> <strong>Il s'agit d'une déclaration, pas d'une vérification</strong> : l'âge réel
          n'est connu qu'au moment de la vérification d'identité (date lue sur la pièce), qui sert
          notamment à contrôler l'âge minimum demandé par un loueur. Un compte ouvert par une personne
          mineure peut être suspendu dès qu'il nous est signalé.
        </p>
      </Section>

      <Section id="accessibilite" title="♿ Accessibilité">
        <p>
          VIT AUTO n'a pas fait l'objet d'un audit d'accessibilité formel (WCAG ou équivalent) à ce jour.
          Aucune conformité à un niveau d'accessibilité spécifique n'est donc affirmée. L'amélioration de
          l'accessibilité (contraste, navigation clavier, lecteurs d'écran) est une piste d'amélioration
          identifiée, pas un état déjà atteint.
        </p>
      </Section>

      <Section id="illicite" title="⛔ Lutte contre les contenus illicites">
        <p>
          Toute annonce, message ou avis à caractère illicite (contrefaçon, véhicule volé ou non
          immatriculé légalement, contenu discriminatoire, incitation à la haine, etc.) est interdit et
          entraîne le retrait de l'annonce/compte concerné après constat par l'équipe de modération.
        </p>
        <p style={{ marginTop: 10 }}>
          Un contenu manifestement illicite signalé sera retiré dans les meilleurs délais après vérification
          humaine — il n'existe pas de système de retrait automatique instantané à ce jour (voir §Signalement).
        </p>
      </Section>

      {/* Liens légaux */}
      <div style={{
        background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 14,
        padding: "20px 24px", display: "flex", gap: 20, flexWrap: "wrap",
      }}>
        <Link to="/cgu" style={{ color: "#ff4d2d", fontWeight: 700, fontSize: "0.9rem", textDecoration: "none" }}>
          <Ico e="📄" /> CGU
        </Link>
        <Link to="/cgv" style={{ color: "#ff4d2d", fontWeight: 700, fontSize: "0.9rem", textDecoration: "none" }}>
          <Ico e="🧾" /> CGV
        </Link>
        <Link to="/privacy" style={{ color: "#ff4d2d", fontWeight: 700, fontSize: "0.9rem", textDecoration: "none" }}>
          <Ico e="🔒" /> Confidentialité
        </Link>
        <Link to="/cookies" style={{ color: "#ff4d2d", fontWeight: 700, fontSize: "0.9rem", textDecoration: "none" }}>
          <Ico e="🍪" /> Cookies
        </Link>
        <a href="mailto:contact@vit-auto.com" style={{ color: "#ff4d2d", fontWeight: 700, fontSize: "0.9rem", textDecoration: "none" }}>
          <Ico e="✉️" /> Nous contacter
        </a>
      </div>
    </div>
  );
}
