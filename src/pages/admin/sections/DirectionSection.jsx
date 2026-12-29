import SanteCommercialeSection from "./SanteCommercialeSection";
import StatsAvancees from "./StatsAvancees";
import { useCallback, useEffect, useState } from "react";
import { EnTeteSection, fmtDate } from "../shared.jsx";
import css from "./DossiersImportSection.module.css";
import { Compass, Crown } from "lucide-react";

// ═══════════════════════════════════════════════════════════════════════════
// Tableau de bord de direction (prompt maître §13, 2026-10-28)
// ═══════════════════════════════════════════════════════════════════════════
// Volume d'affaires, commissions calculées, commissions encaissées, coûts et
// résultat sont TOUJOURS séparés. Une donnée non mesurée s'affiche
// « indisponible », jamais 0. Montants par devise, jamais additionnés entre
// devises. Comptes de test exclus (calcul serveur).

const indispo = (v, suffixe = "") => (v == null ? "indisponible" : `${v}${suffixe}`);
const montants = (m) => {
  const e = Object.entries(m || {});
  return e.length ? e.map(([dev, v]) => `${Number(v).toLocaleString("fr-FR")} ${dev}`).join(" · ") : "—";
};
const STATUTS = { inscrit: "Inscrit", verifie: "Vérifié", active: "Activé", suspendu: "Suspendu" };
const CRITERES = { profilComplet: "profil", verifie: "documents", offresExploitables: "offre", joignable: "contact" };

function Tuiles({ titre, items }) {
  return (
    <div className={css.panneau}>
      <h3>{titre}</h3>
      <div className={css.grille3}>
        {items.map(([l, v]) => <div key={l} className={css.bloc}><span className={css.muted}>{l}</span><strong>{v}</strong></div>)}
      </div>
    </div>
  );
}

// Suivi commercial (audit du 2026-12-06) : 8 dernières semaines, ville par
// ville — offre de location réelle, complétude, loueurs actifs, demandes.
function SuiviCommercial({ s }) {
  const a = s.annoncesLocation;
  return (
    <>
      <Tuiles titre="Suivi commercial — location (8 dernières semaines)" items={[
        ["Loueurs réels", s.partenaires.reels], ["… connectés sous 7 j", s.partenaires.actifs7j], ["… connectés sous 30 j", s.partenaires.actifs30j],
        ["Annonces de location", a.total], ["… avec caution", `${a.avecCaution} (${indispo(a.partCompletePct, " %")})`], ["… réservation instantanée", a.reservationInstantanee],
        ["Réservations sous 7 j", s.demandes.reservations7j], ["Réservations sous 30 j", s.demandes.reservations30j], ["Demandes d'essai sous 30 j", s.demandes.demandesEssai30j],
      ]} />
      <div className={css.panneau}>
        <h3>Par ville</h3>
        <div className={css.tableWrap}>
          <table className={css.table}>
            <thead><tr><th>Ville</th><th>Annonces</th><th>Disponibles</th><th>Avec caution</th><th>Résa. instantanée</th><th>Loueurs (actifs 7 j)</th><th>Demandes 7 j / 30 j</th></tr></thead>
            <tbody>
              {s.parVille.length === 0 ? <tr><td colSpan={7}>Aucune annonce de location publiée.</td></tr> : s.parVille.map((v) => (
                <tr key={`${v.ville}-${v.pays}`}>
                  <td>{v.ville}{v.pays ? ` (${v.pays})` : ""}</td><td>{v.annonces}</td><td>{v.disponibles}</td><td>{v.avecCaution}</td>
                  <td>{v.reservationInstantanee}</td><td>{v.loueurs} ({v.loueursActifs7j})</td><td>{v.demandes7j} / {v.demandes30j}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className={css.panneau}>
        <h3>Semaine par semaine</h3>
        <div className={css.tableWrap}>
          <table className={css.table}>
            <thead><tr><th>Semaine du</th><th>Inscriptions clients</th><th>Inscriptions partenaires</th><th>Réservations</th><th>Avis publiés</th></tr></thead>
            <tbody>{s.semaines.map((w) => <tr key={w.semaine}><td>{fmtDate(w.semaine)}</td><td>{w.inscriptionsClients}</td><td>{w.inscriptionsPartenaires}</td><td>{w.reservations}</td><td>{w.avis}</td></tr>)}</tbody>
          </table>
        </div>
        <p className={css.muted}>Comptes de test et annonces de démonstration exclus. Visites des campagnes : voir l'entonnoir plus bas.</p>
      </div>
      {/* Origine des nouveaux partenaires (2026-12-16) : posée à l'inscription
          depuis l'adresse (from=partenaires, utm_*), sans cookie. */}
      <div className={css.panneau}>
        <h3>Nouveaux partenaires par origine (8 dernières semaines)</h3>
        <div className={css.tableWrap}>
          <table className={css.table}>
            <thead><tr><th>Origine</th><th>Inscriptions</th></tr></thead>
            <tbody>
              {(s.partenairesParOrigine || []).length === 0
                ? <tr><td colSpan={2}>Aucune inscription de partenaire sur la période.</td></tr>
                : s.partenairesParOrigine.map((o) => <tr key={o.origine}><td>{o.origine}</td><td>{o.inscriptions}</td></tr>)}
            </tbody>
          </table>
        </div>
        <p className={css.muted}>« partenaires » = venu de la page Devenir partenaire, suivi de la source de campagne (utm_source) s'il y en a une ; « direct » = sans origine connue. Comptée depuis le 16/12/2026 : les inscriptions plus anciennes apparaissent en « direct ».</p>
      </div>
      {/* Entonnoir des campagnes (23/12/2026) : compteurs anonymes, sans cookie. */}
      <div className={css.panneau}>
        <h3>Entonnoir des campagnes (8 dernières semaines)</h3>
        <div className={css.tableWrap}>
          <table className={css.table} data-testid="entonnoir-campagnes">
            <thead><tr><th>Campagne</th><th>Source</th><th>Visites</th><th>« S'inscrire »</th><th>Formulaire ouvert</th><th>Partenaires inscrits</th><th>Clients inscrits</th></tr></thead>
            <tbody>
              {(s.campagnes || []).length === 0
                ? <tr><td colSpan={7}>Aucune visite de campagne enregistrée sur la période.</td></tr>
                : s.campagnes.map((c) => (
                  <tr key={`${c.campagne}|${c.source}`}>
                    <td>{c.campagne}</td><td>{c.source || "—"}</td><td>{c.visite}</td><td>{c.clic_inscription}</td><td>{c.formulaire}</td><td>{c.partenaires}</td><td>{c.clients}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        <p className={css.muted}>Une visite, un appui ou un formulaire est compté une fois par onglet, pour les adresses portant une campagne (utm_campaign). Aucun cookie ni identifiant de visiteur. Mesure en place depuis le 23/12/2026.</p>
      </div>
    </>
  );
}

// Usage des espaces partenaire (étape 5, 2026-12-09) : base de décision avant
// de réunir ou de masquer une rubrique. Une rubrique à 0 n'est masquée
// qu'après une période de mesure suffisante ET l'accord de l'exploitant.
const ESPACES = { "mon-espace": "Mon espace", "espace-pro": "Espace Pro", "outils-avances": "Outils avancés" };
const RUBRIQUES = {
  dashboard: "Tableau de bord", commandes: "Commandes", opportunites: "Opportunités", annonces: "Annonces", entreprises: "Entreprises",
  calendrier: "Calendrier", clients: "Clients", documents: "Documents", finances: "Finances", reservations: "Réservations",
  stats: "Statistiques", equipe: "Équipe", api: "Accès API", support: "Assistance",
  home: "Accueil", onboarding: "Partenaire Fondateur", company: "Mon entreprise", showroom: "Showroom", fleet: "Flotte",
  leads: "Leads", quotes: "Devis", analytics: "Analytics", performance: "Score & confiance",
};

function UsageEspaces({ u }) {
  return (
    <div className={css.panneau}>
      <h3>Usage des espaces partenaire ({u.jours} derniers jours)</h3>
      <p className={css.muted}>
        Ouvertures de chaque rubrique par les partenaires réels (admins et comptes de test exclus), partenaires distincts entre parenthèses.
        {u.premiereMesure ? ` Mesure depuis le ${fmtDate(u.premiereMesure)}.` : " Aucune ouverture mesurée pour l'instant."}
      </p>
      <div className={css.tableWrap}>
        <table className={css.table}>
          <thead><tr><th>Espace</th><th>Rubriques (ouvertures, partenaires)</th></tr></thead>
          <tbody>
            {u.espaces.map((e) => (
              <tr key={e.espace}>
                <td><strong>{ESPACES[e.espace] || e.espace}</strong><br /><span className={css.muted}>{e.partenaires} partenaire{e.partenaires > 1 ? "s" : ""}</span></td>
                <td>{e.rubriques.map((r) => `${RUBRIQUES[r.rubrique] || r.rubrique} ${r.ouvertures} (${r.partenaires})`).join(" · ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function DirectionSection({ headers }) {
  const [d, setD] = useState(null);
  const [suivi, setSuivi] = useState(null);
  const [liste, setListe] = useState([]);
  const [filtre, setFiltre] = useState("");
  const [periode, setPeriode] = useState({ depuis: "", jusqua: "" });
  const [erreur, setErreur] = useState("");
  const [usage, setUsage] = useState(null);

  const appel = useCallback(async (url) => {
    const r = await fetch(url, { headers });
    const c = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(c.message || "Erreur.");
    return c;
  }, [headers]);

  const qs = new URLSearchParams(Object.entries(periode).filter(([, v]) => v)).toString();
  useEffect(() => {
    setErreur("");
    appel(`/api/analytics/direction${qs ? `?${qs}` : ""}`).then((r) => { setD(r.direction); setSuivi(r.commercial || null); }).catch((e) => setErreur(e.message));
  }, [appel, qs]);
  useEffect(() => {
    appel(`/api/analytics/activation${filtre ? `?statut=${filtre}` : ""}`).then((r) => setListe(r.partenaires || [])).catch(() => setListe([]));
  }, [appel, filtre]);
  useEffect(() => {
    appel("/api/analytics/espaces-partenaire?jours=90").then(setUsage).catch(() => setUsage(null));
  }, [appel]);

  return (
    <section className={css.section}>
      <EnTeteSection icone={Compass} titre="Direction" sousTitre="Partenaires, offres publiées, demandes et conversion sur la période choisie." />
      <div className={css.filtres}>
        <label>Du <input type="date" value={periode.depuis} onChange={(e) => setPeriode((p) => ({ ...p, depuis: e.target.value }))} /></label>
        <label>au <input type="date" value={periode.jusqua} onChange={(e) => setPeriode((p) => ({ ...p, jusqua: e.target.value }))} /></label>
        <span className={css.muted}>Par défaut : 12 derniers mois. Comptes de test exclus.</span>
      </div>
      {erreur && <p className={css.erreur}>{erreur}</p>}
      {!d ? <p className={css.muted}>Chargement…</p> : (
        <>
          {suivi && <SuiviCommercial s={suivi} />}
          <Tuiles titre="Partenaires" items={[
            ["Inscrits", d.partenaires.inscrits], ["Vérifiés (documents)", d.partenaires.verifies], ["Activés", d.partenaires.actives],
            ["Suspendus", d.partenaires.suspendus], ["Délai moyen de réponse", indispo(d.partenaires.delaiMoyenReponseMin, " min")],
          ]} />
          <Tuiles titre="Offres publiées et disponibles" items={[
            ["Location", d.offresDisponibles.location], ["Vente", d.offresDisponibles.vente], ["Chauffeurs", d.offresDisponibles.chauffeurs],
            ["Activités", d.offresDisponibles.activites], ["Pièces", d.offresDisponibles.pieces], ["Trade", d.offresDisponibles.trade],
          ]} />
          <Tuiles titre="Demandes, réponses et conversion (période)" items={[
            ["Réservations", d.demandes.reservations], ["Demandes d'essai", d.demandes.demandesEssai], ["… dont qualifiées", d.demandes.demandesEssaiQualifiees],
            ["Transactions Trade", d.demandes.transactionsTrade], ["Logistique soumises", d.demandes.logistiqueSoumises], ["… dont qualifiées", d.demandes.logistiqueQualifiees],
            ["Délai réponse réservations", indispo(d.delaisReponseMin.reservations, " min")], ["Délai réponse essais", indispo(d.delaisReponseMin.demandesEssai, " min")],
            ["Réservation → finalisée", indispo(d.conversions.reservationVersFinalisee, " %")], ["Essai → vente", indispo(d.conversions.demandeEssaiVersVente, " %")],
            ["Trade → finalisée", indispo(d.conversions.tradeVersFinalisee, " %")], ["Logistique → conclue", indispo(d.conversions.logistiqueVersConclue, " %")],
          ]} />

          <div className={css.panneau}>
            <h3>Économie — cinq notions séparées</h3>
            <div className={css.tableWrap}>
              <table className={css.table}>
                <tbody>
                  <tr><td><strong>1. Volume d'affaires</strong> — réservations finalisées</td><td>{montants(d.volumeAffaires.reservations)}</td></tr>
                  <tr><td>… ventes conclues (déclarées)</td><td>{montants(d.volumeAffaires.ventes)}</td></tr>
                  <tr><td>… transactions Trade finalisées</td><td>{montants(d.volumeAffaires.trade)}</td></tr>
                  <tr><td>… logistique conclue (valeur déclarée entre les parties)</td><td>{montants(d.volumeAffaires.logistiqueDeclaree)}</td></tr>
                  <tr><td><strong>2. Revenu brut de commission</strong> (calculé, hors annulées)</td><td>{montants(d.commissionsCalculees)}</td></tr>
                  <tr><td><strong>3. Commissions effectivement encaissées</strong> (factures, règlements confirmés)</td><td>{montants(d.commissionsEncaissees)}</td></tr>
                  <tr><td>… abonnements encaissés</td><td>{montants(d.revenusPropresEncaisses?.abonnements)}</td></tr>
                  <tr><td>… mises en avant encaissées</td><td>{montants(d.revenusPropresEncaisses?.misesEnAvant)}</td></tr>
                  <tr><td>… frais d'accompagnement import encaissés</td><td>{montants(d.revenusPropresEncaisses?.accompagnementImport)}</td></tr>
                  <tr><td>… dont logistique</td><td>{montants(d.revenuLogistique)} (mise en relation gratuite)</td></tr>
                  <tr><td><strong>4. Coûts d'exploitation</strong> · coût d'acquisition</td><td>{indispo(d.coutsExploitation)} · {indispo(d.coutAcquisition)}</td></tr>
                  <tr><td><strong>5. Résultat économique estimé</strong></td><td>{indispo(d.resultatEstime)}</td></tr>
                </tbody>
              </table>
            </div>
            {d.nonMesure.map((n) => <p key={n} className={css.muted}>ⓘ {n}</p>)}
            <p className={css.muted}>Commissions par statut : {Object.entries(d.commissionsParStatut).map(([k, v]) => `${k} ${v}`).join(" · ") || "—"}</p>
          </div>

          <Tuiles titre="Annulations, litiges et remboursements" items={[
            ["Réservations annulées", d.annulations.reservations], ["Trade annulées", d.annulations.trade], ["Logistique annulées", d.annulations.logistique],
            ["Litiges logistique", d.annulations.litigesLogistique], ["Remboursements", d.remboursements.nombre], ["Montants remboursés", montants(d.remboursements.montants)],
          ]} />

          <div className={css.panneau}>
            <h3>Activité dans le temps</h3>
            <div className={css.tableWrap}>
              <table className={css.table}>
                <thead><tr><th>Mois</th><th>Nouveaux partenaires</th><th>… activés aujourd'hui</th><th>Réservations créées</th></tr></thead>
                <tbody>{d.activiteParMois.map((m) => <tr key={m.mois}><td>{m.mois}</td><td>{m.nouveauxPartenaires}</td><td>{m.dontActivesAujourdhui}</td><td>{m.reservations}</td></tr>)}</tbody>
              </table>
            </div>
          </div>
          <StatsAvancees headers={headers} qs={qs} />
        </>
      )}

      <div className={css.panneau}>
        <div className={css.panneauEntete}>
          <h3>Suivi de l'activation des partenaires</h3>
          <div className={css.filtres}>
            <select aria-label="Filtrer par statut d'activation" value={filtre} onChange={(e) => setFiltre(e.target.value)}>
              <option value="">Tous</option>
              {Object.entries(STATUTS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </div>
        </div>
        <p className={css.muted}>Activé = profil complet, documents vérifiés pour son métier, au moins une offre approuvée, disponible et chiffrée, contact vérifié. Un compte créé n'est pas activé.</p>
        {liste.length === 0 ? <p className={css.muted}>Aucun partenaire.</p> : (
          <div className={css.tableWrap}>
            <table className={css.table}>
              <thead><tr><th>Partenaire</th><th>Inscrit le</th><th>Statut</th><th>Manque</th><th>Offres</th><th>Demandes reçues / traitées</th><th>Délai moyen</th></tr></thead>
              <tbody>
                {liste.map((p) => (
                  <tr key={p._id}>
                    <td>{p.nom || p.email}{p.fondateur && <Crown size={13} role="img" aria-label="fondateur" style={{ verticalAlign: "-2px", color: "#d97706", marginLeft: 4 }} />}<br /><span className={css.muted}>{p.metiers?.join(", ")} {p.pays || ""}</span></td>
                    <td>{fmtDate(p.inscritLe)}</td>
                    <td>{STATUTS[p.statut]}</td>
                    <td>{p.manquants?.length ? p.manquants.map((m) => CRITERES[m.code]).join(", ") : "—"}</td>
                    <td>{p.offres?.total ?? 0}</td>
                    <td>{p.premieresDemandes?.recues ?? 0} / {p.premieresDemandes?.repondues ?? 0}</td>
                    <td>{indispo(p.premieresDemandes?.delaiMoyenReponseMin, " min")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {Array.isArray(usage?.espaces) && <UsageEspaces u={usage} />}
      <SanteCommercialeSection headers={headers} />
    </section>
  );
}
