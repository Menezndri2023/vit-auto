import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
/* global process */
import translations from "./translations";
import accueil from "./accueil";
import pagesPubliques from "./pagesPubliques";
import services from "./services";
import pourquoi from "./pourquoi";
import chrome from "./chrome";
import faq from "./faq";
import aide from "./aide";
import catalogue from "./catalogue";
import partenaires from "./partenaires";
import importExport from "./importExport";
import logistique from "./logistique";
import reservationActivite from "./reservationActivite";
import reservationsServices from "./reservationsServices";
import bonASavoir from "./bonASavoir";
import espaceClient from "./espaceClient";
import espacePartenaire from "./espacePartenaire";
import tableauBordPartenaire from "./tableauBordPartenaire";
import gestionCommande from "./gestionCommande";
import ongletsPartenaire from "./ongletsPartenaire";
import messagesTableauBord from "./messagesTableauBord";
import fenetresPartenaire from "./fenetresPartenaire";
import publicationAnnonce from "./publicationAnnonce";
import publicationPieceActivite from "./publicationPieceActivite";
import tableauBordClient from "./tableauBordClient";
import confirmationReservation from "./confirmationReservation";
import incoterms from "./incoterms";
import tableauBordExportateur from "./tableauBordExportateur";
import annonceImportExport from "./annonceImportExport";
import conditionsIncoterm from "./conditionsIncoterm";
import suiviImportExport from "./suiviImportExport";
import verificationIdentite from "./verificationIdentite";
import outilsAvancesPartenaire from "./outilsAvancesPartenaire";
import venteEssai from "./venteEssai";
import entitesPartenaire from "./entitesPartenaire";
import importFlotte from "./importFlotte";
import adhesionFondateur from "./adhesionFondateur";
import servicesIntervenants from "./servicesIntervenants";
import missionIntervenant from "./missionIntervenant";
import demandeAssurance from "./demandeAssurance";
import transactionsImportClient from "./transactionsImportClient";
import embaucheChauffeur from "./embaucheChauffeur";
import litigesConditions from "./litigesConditions";
import adminLeadsVente from "./adminLeadsVente";
import espaceTransit from "./espaceTransit";
import statistiquesTableau from "./statistiquesTableau";
import vitrinePartenaire from "./vitrinePartenaire";
import profilPartenaire from "./profilPartenaire";
import suiviReservationTextes from "./suiviReservationTextes";
import reponseReservation from "./reponseReservation";
import avisInvitation from "./avisInvitation";
import devisPublic from "./devisPublic";
import pagesCompte from "./pagesCompte";
import pagesLien from "./pagesLien";
import recuReservation from "./recuReservation";
import finitionsLangues from "./finitionsLangues";
import fenetresCommunes from "./fenetresCommunes";
import documentsReservation from "./documentsReservation";
import controleService from "./controleService";
import reservationFenetres from "./reservationFenetres";
import sommesDues from "./sommesDues";
import releveCompte from "./releveCompte";
import suiviLivraison from "./suiviLivraison";
import doubleAuthentification from "./doubleAuthentification";
import inviterAvis from "./inviterAvis";
import secteursPartenaire from "./secteursPartenaire";
import maFormule from "./maFormule";
import missionsChauffeur from "./missionsChauffeur";
import calendrierPartenaire from "./calendrierPartenaire";
import decoupageFormules from "./decoupageFormules";
import comparatifFormules from "./comparatifFormules";
import outilsProEspace from "./outilsProEspace";
import { CODES, LANGUES } from "./langueUrl";

// ── Une traduction incomplète est pire qu'une traduction absente ────────────
//
// `t()` se replie silencieusement sur le français quand une langue manque. Un
// visiteur arabe voit alors une page à moitié française sans que rien ne le
// signale — et surtout, la page déclare `hreflang="ar"` aux moteurs pour un
// contenu qui n'existe pas vraiment en arabe. Ce test rend l'oubli bruyant.

const MODULES = { accueil, pagesPubliques, services, pourquoi, chrome, faq, aide, catalogue, partenaires, importExport, logistique, reservationActivite, reservationsServices, bonASavoir, espaceClient, espacePartenaire, tableauBordPartenaire, gestionCommande, ongletsPartenaire, messagesTableauBord, fenetresPartenaire, publicationAnnonce, publicationPieceActivite, tableauBordClient, confirmationReservation, incoterms, tableauBordExportateur, annonceImportExport, conditionsIncoterm, suiviImportExport, verificationIdentite, outilsAvancesPartenaire, venteEssai, entitesPartenaire, importFlotte, adhesionFondateur, servicesIntervenants, missionIntervenant, demandeAssurance, transactionsImportClient, embaucheChauffeur, litigesConditions, adminLeadsVente, espaceTransit, statistiquesTableau, vitrinePartenaire, profilPartenaire, suiviReservationTextes, reponseReservation, avisInvitation, devisPublic, pagesCompte, pagesLien, recuReservation, finitionsLangues, fenetresCommunes, documentsReservation, controleService, reservationFenetres, sommesDues, suiviLivraison, doubleAuthentification, inviterAvis, secteursPartenaire, maFormule, missionsChauffeur, calendrierPartenaire, decoupageFormules, comparatifFormules, outilsProEspace, releveCompte };

describe("complétude des traductions", () => {
  it("chaque clé porte les cinq langues, non vides", () => {
    const manquants = [];
    for (const [cle, valeurs] of Object.entries(translations)) {
      for (const code of CODES) {
        const v = valeurs?.[code];
        if (typeof v !== "string" || v.trim() === "") manquants.push(`${cle} → ${code}`);
      }
    }
    expect(manquants, `Traductions manquantes :\n${manquants.join("\n")}`).toEqual([]);
  });

  it("aucune clé n'est définie deux fois entre les modules", () => {
    // Le spread de translations.js écraserait la première définition sans
    // rien dire : on corrigerait une chaîne sans jamais voir l'effet.
    const base = // L'environnement de test est « jsdom » : import.meta.url y est une URL
    // http, pas un fichier. On repart de la racine du dépôt.
    readFileSync(resolve(process.cwd(), "src/i18n/translations.js"), "utf8");
    const clesBase = new Set(
      [...base.matchAll(/^\s{2}"([^"]+)":\s*\{/gm)].map((m) => m[1]),
    );
    const doublons = [];
    // Entre deux modules aussi : le dernier chargé écrase l'autre, et la page
    // de l'autre module affiche alors un texte qui n'est pas le sien.
    const vues = new Map();
    for (const [nom, mod] of Object.entries(MODULES)) {
      for (const cle of Object.keys(mod)) {
        if (clesBase.has(cle)) doublons.push(`${cle} (translations.js ↔ ${nom}.js)`);
        if (vues.has(cle)) doublons.push(`${cle} (${vues.get(cle)}.js ↔ ${nom}.js)`);
        else vues.set(cle, nom);
      }
    }
    expect(doublons, `Clés en double :\n${doublons.join("\n")}`).toEqual([]);
  });

  it("aucune traduction non française ne laisse passer du texte français", () => {
    // Filet grossier mais efficace : une valeur `en`/`es`/`zh` identique au
    // français est presque toujours un copier-coller oublié. Les exceptions
    // légitimes (sigles, noms propres, « FAQ », « Contact »…) sont courtes.
    const suspects = [];
    for (const [cle, valeurs] of Object.entries(translations)) {
      for (const code of ["en", "es", "zh"]) {
        if (valeurs[code] === valeurs.fr && valeurs.fr.length > 24) {
          suspects.push(`${cle} → ${code} : « ${valeurs.fr.slice(0, 40)}… »`);
        }
      }
    }
    expect(suspects, `Traductions identiques au français :\n${suspects.join("\n")}`).toEqual([]);
  });

  it("les cinq langues déclarées ont toutes un code, un libellé et une direction", () => {
    for (const l of LANGUES) {
      expect(l.code, `code manquant`).toBeTruthy();
      expect(l.label, `libellé manquant pour ${l.code}`).toBeTruthy();
      expect(["ltr", "rtl"]).toContain(l.dir);
      expect(l.htmlLang, `htmlLang manquant pour ${l.code}`).toBeTruthy();
    }
  });
});
