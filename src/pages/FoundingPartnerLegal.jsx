import Ico from "../components/Icone/Ico";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { COMPANY, COMPANY_ADDRESS } from "../constants/company";
import { useDocumentMeta } from "../hooks/useDocumentMeta";
import DocumentJuridiqueTraduit from "../components/DocumentJuridique/DocumentJuridiqueTraduit";
import useTraductionJuridique from "../components/DocumentJuridique/useTraductionJuridique";

const Art = ({ n, title, children }) => (
  <div style={{ marginBottom: 32 }}>
    <h3 style={{
      fontSize: "0.95rem", fontWeight: 800, color: "#0f1b3f",
      marginBottom: 10, display: "flex", gap: 10, alignItems: "flex-start",
    }}>
      <span style={{
        background: "#ff4d2d", color: "#fff", fontSize: "0.7rem",
        fontWeight: 900, padding: "3px 9px", borderRadius: 999, flexShrink: 0,
        marginTop: 2, whiteSpace: "nowrap",
      }}>{n}</span>
      {title}
    </h3>
    <div style={{ color: "#4a5876", fontSize: "0.88rem", lineHeight: 1.75, paddingLeft: 4 }}>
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

const TABS = [
  { id: "loi",        label: "Lettre d'intention" },
  { id: "agreement",  label: "Accord Partenaire Fondateur" },
  { id: "policy",     label: "Politique de vérification" },
];

const VALID_TABS = TABS.map((t) => t.id);

export default function FoundingPartnerLegal() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get("tab");
  const [tab, setTab] = useState(VALID_TABS.includes(requestedTab) ? requestedTab : "loi");

  const selectTab = (id) => {
    setTab(id);
    setSearchParams(id === "loi" ? {} : { tab: id }, { replace: true });
  };

  // Hors du français : traduction structurée (mêmes onglets, même ?tab=),
  // la version française fait foi.
  const trad = useTraductionJuridique("fondateur");
  useDocumentMeta(trad.doc ? trad.doc.meta : {
    title: "Partenaire Fondateur — documents juridiques",
    description: "Lettre d'intention, Accord Partenaire Fondateur et politique de vérification du programme Partenaire Fondateur VIT AUTO.",
  });
  if (trad.doc) return <DocumentJuridiqueTraduit doc={trad.doc} />;
  if (trad.chargement) return <div aria-busy="true" style={{ minHeight: "60vh" }} />;

  return (
    <div style={{ maxWidth: 860, margin: "0 auto", padding: "48px 24px 96px" }}>

      {/* Header */}
      <div style={{
        background: "linear-gradient(135deg, #0f1b3f 0%, #1e3a6e 100%)",
        borderRadius: 20, padding: "36px 36px 32px", marginBottom: 32, color: "#fff",
      }}>
        <span style={{
          display: "inline-block", background: "rgba(255,77,45,.18)", color: "#ff8060",
          fontSize: "0.72rem", fontWeight: 800, padding: "4px 14px",
          borderRadius: 999, letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 16,
        }}><Ico e="🌟" /> PROGRAMME PARTENAIRE FONDATEUR — CADRE JURIDIQUE</span>
        <h1 style={{ margin: "0 0 10px", fontSize: "clamp(1.5rem,2.5vw,2rem)", fontWeight: 900 }}>
          Documents juridiques
        </h1>
        <p style={{ margin: 0, color: "rgba(255,255,255,.7)", fontSize: "0.88rem", lineHeight: 1.6, maxWidth: 640 }}>
          Le programme Partenaire Fondateur repose sur un cadre juridique précis. Voici les trois
          documents qui encadrent la relation entre VIT AUTO et ses Partenaires Fondateurs :
          lisez-les avant de vous engager.
        </p>
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", gap: 8, marginBottom: 28, flexWrap: "wrap" }}>
        {TABS.map((t) => (
          <button key={t.id} onClick={() => selectTab(t.id)}
            style={{
              padding: "9px 16px", borderRadius: 10, border: tab === t.id ? "none" : "1.5px solid #e2e8f0",
              background: tab === t.id ? "#0f1b3f" : "#fff",
              color: tab === t.id ? "#fff" : "#374151",
              fontWeight: 700, fontSize: "0.82rem", cursor: "pointer",
            }}>
            {t.label}
          </button>
        ))}
      </div>

      {/* ── Letter of Intent ── */}
      {tab === "loi" && (
        <div>
          <div style={{
            background: "rgba(255,77,45,.06)", border: "1px solid rgba(255,77,45,.2)",
            borderRadius: 14, padding: "16px 20px", marginBottom: 28,
          }}>
            <p style={{ margin: 0, color: "#0f1b3f", fontSize: "0.86rem", lineHeight: 1.7 }}>
              Aperçu de la lettre d'intention type. À votre candidature, VIT AUTO génère une version
              personnalisée à votre entreprise et à votre numéro de dossier, que vous acceptez en
              ligne dans le cadre de votre candidature Partenaire Fondateur.
            </p>
          </div>

          <p style={{ color: "#64748b", fontSize: "0.82rem", marginBottom: 24 }}>
            Entre <strong>{COMPANY.legalName} {COMPANY.legalForm}</strong>, exploitant de la plateforme
            VIT AUTO, au capital de {COMPANY.capital}, RC {COMPANY.rc} (Casablanca), ICE {COMPANY.ice},{" "}
            {COMPANY_ADDRESS}, représentée par {COMPANY.manager}, fondateur et gérant
            (la « Plateforme ») — et l'entreprise candidate (le « Partenaire Fondateur »).
          </p>

          <Art n="1" title="Objet">
            La présente lettre d'intention exprime l'intention commune des parties d'établir une
            relation commerciale durable, centrée sur :
            <ul style={{ listStyle: "none", padding: 0, margin: "10px 0 0" }}>
              <Li>La location et la vente de véhicules, au Maroc et à l'export</Li>
              <Li>La promotion du parc du Partenaire Fondateur sur la plateforme VIT AUTO</Li>
              <Li>La mise en relation avec des clients, concessionnaires, loueurs et gestionnaires de flotte qualifiés, au Maroc et à l'international</Li>
              <Li>Une coopération future dans les services automobiles, la logistique et le commerce en ligne</Li>
            </ul>
          </Art>

          <Art n="2" title="Statut de Partenaire Fondateur">
            Après validation par l'équipe de vérification de VIT AUTO, l'entreprise candidate peut
            recevoir le statut de « Partenaire Fondateur vérifié » et bénéficier :
            <ul style={{ listStyle: "none", padding: 0, margin: "10px 0 0" }}>
              <Li>D'une visibilité prioritaire sur la plateforme</Li>
              <Li>Du badge Partenaire Fondateur sur toutes ses annonces</Li>
              <Li>D'un accès anticipé aux fonctions et services de la plateforme</Li>
              <Li>De conditions commerciales préférentielles pendant la phase de lancement (voir l'Accord Partenaire Fondateur)</Li>
              <Li>D'une ligne directe avec l'équipe partenaires de VIT AUTO</Li>
            </ul>
          </Art>

          <Art n="3" title="Absence de caractère contraignant">
            La présente lettre d'intention n'a pas de caractère contraignant et ne crée aucune
            exclusivité entre les parties. Chacune reste libre de poursuivre les discussions,
            d'étudier les opportunités et de décider de conclure ou non l'Accord Partenaire Fondateur.
          </Art>

          <Art n="4" title="Coopération de bonne foi">
            Les parties s'engagent à coopérer de bonne foi, à partager des informations commerciales
            exactes et à bâtir ensemble un réseau automobile de confiance.
          </Art>

          <Art n="5" title="Acceptation">
            En déposant sa candidature Partenaire Fondateur sur VIT AUTO, le candidat reconnaît avoir
            lu et accepté la présente lettre d'intention.
          </Art>
        </div>
      )}

      {/* ── Founding Partner Agreement ── */}
      {tab === "agreement" && (
        <div>
          <div style={{
            background: "rgba(255,77,45,.06)", border: "1px solid rgba(255,77,45,.2)",
            borderRadius: 14, padding: "16px 20px", marginBottom: 28,
          }}>
            <p style={{ margin: 0, color: "#0f1b3f", fontSize: "0.86rem", lineHeight: 1.7 }}>
              Aperçu de l'Accord Partenaire Fondateur type. La version définitive, qui vous engage,
              est générée après validation de votre candidature et se signe en ligne depuis votre
              espace partenaire.
            </p>
          </div>

          <Art n="1" title="Objet">
            Le présent Accord définit les conditions dans lesquelles une entreprise validée rejoint
            VIT AUTO en qualité de Partenaire Fondateur et bénéficie de conditions préférentielles en
            reconnaissance de son engagement précoce.
          </Art>

          <Art n="2" title="Statut de Partenaire Fondateur">
            Le Partenaire est reconnu Partenaire Fondateur de VIT AUTO, ayant achevé l'intégration
            exigée de tout partenaire VIT AUTO. Ce statut est incessible et enregistré de façon
            permanente dans son profil sous une référence unique. Le badge exclusif « Partenaire
            Fondateur » est affiché sur toutes ses annonces pendant toute la durée du partenariat.
          </Art>

          <Art n="3" title="Conditions commerciales">
            Taux de commission applicables au Partenaire :
            <div style={{ overflowX: "auto", marginTop: 12 }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.84rem" }}>
                <thead>
                  <tr style={{ background: "#f8fafc" }}>
                    <th style={{ textAlign: "left", padding: "8px 10px", borderBottom: "2px solid #e2e8f0" }}>Type d'opération</th>
                    <th style={{ textAlign: "left", padding: "8px 10px", borderBottom: "2px solid #e2e8f0" }}>Taux de commission</th>
                  </tr>
                </thead>
                <tbody>
                  <tr><td style={{ padding: "8px 10px", borderBottom: "1px solid #f1f5f9" }}>Location de véhicule</td><td style={{ padding: "8px 10px", borderBottom: "1px solid #f1f5f9", fontWeight: 700, color: "#059669" }}>10%</td></tr>
                  <tr><td style={{ padding: "8px 10px", borderBottom: "1px solid #f1f5f9" }}>Vente de véhicule — véhicules importés ou exportés compris (jamais 2 % + 3 %)</td><td style={{ padding: "8px 10px", borderBottom: "1px solid #f1f5f9", fontWeight: 700, color: "#059669" }}>2%</td></tr>
                  <tr><td style={{ padding: "8px 10px", borderBottom: "1px solid #f1f5f9" }}>Pièces détachées — locales ou à l'export (prix des pièces seul, hors livraison et frais d'importation)</td><td style={{ padding: "8px 10px", borderBottom: "1px solid #f1f5f9", fontWeight: 700, color: "#059669" }}>5%</td></tr>
                  <tr><td style={{ padding: "8px 10px", borderBottom: "1px solid #f1f5f9" }}>Import-export — opérations générales éligibles uniquement, jamais cumulé avec les taux ci-dessus</td><td style={{ padding: "8px 10px", borderBottom: "1px solid #f1f5f9", fontWeight: 700, color: "#059669" }}>3%</td></tr>
                  <tr><td style={{ padding: "8px 10px", borderBottom: "1px solid #f1f5f9" }}>Chauffeur professionnel</td><td style={{ padding: "8px 10px", borderBottom: "1px solid #f1f5f9", fontWeight: 700, color: "#059669" }}>10%</td></tr>
                  <tr><td style={{ padding: "8px 10px", borderBottom: "1px solid #f1f5f9" }}>Activités et loisirs</td><td style={{ padding: "8px 10px", borderBottom: "1px solid #f1f5f9", fontWeight: 700, color: "#059669" }}>10%</td></tr>
                  <tr><td style={{ padding: "8px 10px", borderBottom: "1px solid #f1f5f9" }}>Logistique et transport (mise en relation gratuite au lancement)</td><td style={{ padding: "8px 10px", borderBottom: "1px solid #f1f5f9", fontWeight: 700, color: "#059669" }}>0%</td></tr>
                  <tr><td style={{ padding: "8px 10px" }}>Outils pro avancés (abonnement)</td><td style={{ padding: "8px 10px", fontWeight: 700, color: "#059669" }}>OFFERTS pendant 12 mois</td></tr>
                </tbody>
              </table>
            </div>
            <p style={{ marginTop: 10 }}>
              Ces taux sont ceux des Partenaires Fondateurs et des abonnés à l'Espace Pro : ils sont réduits par
              rapport à ceux de l'Espace Gratuit (voir les{" "}
              <Link to="/conditions-partenaires" style={{ color: "#ff4d2d", fontWeight: 700 }}>Conditions partenaires</Link>,
              article 5). Chaque opération supporte un seul taux — celui en vigueur à sa création — et les taux ne se
              cumulent jamais. Après 12 mois, le partenaire choisit librement l'abonnement à l'Espace Pro, qui conserve
              ces taux, ou l'Espace Gratuit ; la publication reste gratuite.
            </p>
          </Art>

          <Art n="4" title="Indépendance des parties">
            Le Partenaire Fondateur reste une entreprise indépendante, seule responsable du prix des
            véhicules, des négociations, de l'encaissement, des documents d'export, de l'expédition, du
            service après-vente et du respect des réglementations locales et internationales. VIT AUTO
            agit comme plateforme numérique et ne devient ni propriétaire ni vendeur des véhicules.
          </Art>

          <Art n="5" title="Obligations du Partenaire">
            <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
              <Li>Tenir ses annonces exactes et à jour sur la plateforme</Li>
              <Li>Confirmer ou refuser chaque réservation dans les 2 heures (sans réponse, la demande expire) et répondre aux autres demandes des clients sous 48 heures maximum</Li>
              <Li>Respecter les exigences de qualité et de conformité de VIT AUTO</Li>
              <Li>Maintenir ses documents de vérification à jour et valides</Li>
              <Li>Respecter les lois applicables dans ses pays d'activité</Li>
              <Li>S'abstenir de toute pratique frauduleuse ou trompeuse</Li>
            </ul>
          </Art>

          <Art n="6" title="Intégration du parc">
            Pour simplifier la gestion du parc, VIT AUTO propose l'import par fichier (CSV, Excel,
            Google Sheets) et peut prendre en charge d'autres méthodes de synchronisation compatibles.
            Le Partenaire Fondateur reste responsable de l'exactitude et de la légalité des données
            de parc transmises à VIT AUTO.
          </Art>

          <Art n="7" title="Propriété intellectuelle et confidentialité">
            Le Partenaire concède à VIT AUTO une licence non exclusive d'utilisation des logos, photos et
            médias transmis pour leur affichage sur la plateforme ; chaque partie conserve ses droits sur
            ses propres contenus. Les parties gardent confidentielles les conditions commerciales du
            présent Accord.
          </Art>

          <Art n="8" title="Vérification et conformité">
            VIT AUTO se réserve le droit de vérifier les documents de l'entreprise, licences,
            autorisations d'export et toute autre information utile avant d'accorder ou de maintenir le
            statut de Partenaire Fondateur — voir la politique de vérification ci-dessous.
          </Art>

          <Art n="9" title="Durée, résiliation et différends">
            Le présent Accord est conclu pour 24 mois à compter de sa signature. Chaque partie peut le
            résilier avec un préavis écrit de 30 jours après la période initiale de 12 mois ; VIT AUTO
            peut le résilier sans délai en cas de fraude ou de manquement grave. Les différends sont
            d'abord réglés par une négociation de bonne foi, puis par médiation ou arbitrage selon la
            loi marocaine n° 95-17, à défaut de quoi le Tribunal de commerce de Casablanca est seul
            compétent. Le présent Accord est régi par le droit marocain.
          </Art>
        </div>
      )}

      {/* ── Partner Verification Policy ── */}
      {tab === "policy" && (
        <div>
          <div style={{
            background: "rgba(255,77,45,.06)", border: "1px solid rgba(255,77,45,.2)",
            borderRadius: 14, padding: "16px 20px", marginBottom: 28,
          }}>
            <p style={{ margin: 0, color: "#0f1b3f", fontSize: "0.86rem", lineHeight: 1.7 }}>
              VIT AUTO s'engage à bâtir un réseau automobile de confiance. Cette politique protège
              autant les clients que les partenaires professionnels.
            </p>
          </div>

          <Art n="1" title="Pourquoi vérifier">
            La vérification permet à VIT AUTO de garantir un environnement fiable aux clients,
            concessionnaires, loueurs et professionnels de l'automobile. Chaque entreprise candidate
            au programme Partenaire Fondateur est examinée avant de recevoir le statut de « Partenaire
            Fondateur vérifié ».
          </Art>

          <Art n="2" title="Documents pouvant être demandés">
            <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
              <Li>Registre de commerce (RC) ou équivalent</Li>
              <Li>Adresse et coordonnées de l'entreprise</Li>
              <Li>Licence d'export ou autorisation d'activité automobile (le cas échéant)</Li>
              <Li>Site internet ou profil professionnel de l'entreprise</Li>
              <Li>Pièce d'identité du représentant habilité</Li>
              <Li>Tout document complémentaire demandé par l'équipe de vérification</Li>
            </ul>
          </Art>

          <Art n="3" title="Examen du dossier">
            Le statut de « Partenaire Fondateur vérifié » est accordé après examen favorable par
            l'équipe de vérification de VIT AUTO. VIT AUTO peut demander des informations ou précisions
            complémentaires à tout moment et se réserve le droit de refuser une candidature qui ne
            répond pas à ses exigences.
          </Art>

          <Art n="4" title="Conformité dans la durée">
            Le statut vérifié n'est pas définitif : VIT AUTO peut demander périodiquement des documents
            à jour (licences renouvelées, par exemple) et suspendre le statut vérifié d'un Partenaire si
            les informations fournies se révèlent inexactes, expirées ou trompeuses.
          </Art>
        </div>
      )}

      <div style={{ marginTop: 40, textAlign: "center" }}>
        <Link to="/partner-onboarding" style={{
          display: "inline-flex", alignItems: "center", gap: 8, background: "#ff4d2d", color: "#fff",
          textDecoration: "none", padding: "12px 26px", borderRadius: 12, fontWeight: 800, fontSize: "0.92rem",
        }}>
          Rejoindre le programme Partenaire Fondateur →
        </Link>
      </div>
    </div>
  );
}
