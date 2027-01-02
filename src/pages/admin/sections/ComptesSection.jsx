import { Badge, statutReferentielCfg, CountryFlag, Pagination, ROLE_CONFIG, fmtDate, kycAffiche } from "../shared.jsx";
import styles from "../../AdminPanel.module.css";
import { Pencil, Shield, Trash2, Gift, Link2, Star, Building2, FlaskConical } from "lucide-react";
import { useState } from "react";

import { METIERS, metiersDuCompte, correspondFormule } from "./filtreComptes.js";

// Pastilles du résumé de compte (02/01/2027) : distinguer un compte d'un coup
// d'œil — type (client, partenaire société / indépendant, administrateur et
// son poste), formule effective, Offre Fondateur, entreprises, compte de test.
const COULEURS_FORMULE = {
  free: { color: "#475569", bg: "#f1f5f9" },
  business: { color: "#1e3a6e", bg: "#e0e7ff" },
  individuel_plus: { color: "#1e3a6e", bg: "#e0e7ff" },
  exportateur: { color: "#9a3412", bg: "#ffedd5" },
};
const pastille = (color, bg) => ({ display: "inline-flex", alignItems: "center", gap: 3, fontSize: ".68rem", fontWeight: 800, padding: "2px 8px", borderRadius: 999, color, background: bg, whiteSpace: "nowrap" });
const FILTRES_FORMULE = [
  ["all", "Toutes les formules"], ["free", "Gratuit"], ["pro", "Pro"], ["exportateur", "Premium"],
  ["fondateur", "Offre Fondateur en cours"], ["suspendue", "Suspendue pour impayé"],
];

export function PastillesCompte({ resume }) {
  if (!resume) return null;
  const { type, formule, entreprises, compteTest, compteDemo } = resume;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 4 }} data-pastilles-compte>
      {type?.detail && <span style={pastille("#334155", "#e2e8f0")}>{type.detail}</span>}
      {formule && (
        <span style={pastille((COULEURS_FORMULE[formule.code] || COULEURS_FORMULE.free).color, (COULEURS_FORMULE[formule.code] || COULEURS_FORMULE.free).bg)}>
          {formule.libelle}{formule.essai ? " · essai" : ""}
        </span>
      )}
      {formule?.fondateur && <span style={pastille("#92400e", "#fef3c7")}><Star size={11} aria-hidden="true" /> Fondateur</span>}
      {formule?.suspendueImpaye && <span style={pastille("#991b1b", "#fee2e2")}>Suspendue (impayé)</span>}
      {entreprises > 0 && <span style={pastille("#065f46", "#d1fae5")}><Building2 size={11} aria-hidden="true" /> {entreprises} entreprise{entreprises > 1 ? "s" : ""}</span>}
      {compteTest && <span style={pastille("#6b21a8", "#f3e8ff")}><FlaskConical size={11} aria-hidden="true" /> Compte de test</span>}
      {compteDemo && <span style={pastille("#6b21a8", "#f3e8ff")}>Démonstration</span>}
    </div>
  );
}

// Onglet « Comptes » — extrait d'AdminPanel.jsx le 2026-11-02, à l'identique :
// l'état et les actions restent dans le panneau, passés ici en propriétés.
export default function ComptesSection({
  COUNTRIES_CONFIG, changeRole, deleteUser, filteredUsers, loadMoreUsers, openLoyalty,
  openTrustOverview, paginate, setConfirm, setUserCountry, setUserPage, setUserRole,
  setUserSearch, setVitrineModal, toggleBlock, totalPages, updatePhone, user,
  userCountry, userCountryOptions, userPage, userRole, userSearch, users,
  usersTotal,
}) {
  const [filtreFormule, setFiltreFormule] = useState("all");
  const liste = filtreFormule === "all" ? filteredUsers : filteredUsers.filter((u) => correspondFormule(u, filtreFormule));
  return (
    <div className={styles.tabContent}>
      <div className={styles.filterBar}>
        <input className={styles.searchInput} placeholder="Rechercher un utilisateur..."
          value={userSearch} onChange={(e) => { setUserSearch(e.target.value); setUserPage(1); }} />
        <select className={styles.filterSelect} value={userRole}
          onChange={(e) => { setUserRole(e.target.value); setUserPage(1); }}>
          <option value="all">Tous les rôles</option>
          <option value="client">Clients</option>
          <option value="partenaire">Partenaires</option>
          <option value="admin">Admins</option>
          {/* Un métier n'est pas un rôle de compte : un chauffeur, un loueur…
              sont des comptes « partenaire » dont l'activité est déclarée
              (partnerActivity / partnerActivities). L'ancien choix
              « Chauffeurs » filtrait role === "chauffeur", qui n'existe pas :
              toujours 0 résultat (19/12/2026). */}
          <optgroup label="Partenaires par métier">
            {METIERS.map(([k, l]) => <option key={k} value={`metier:${k}`}>{l}</option>)}
          </optgroup>
        </select>
        <select className={styles.filterSelect} value={userCountry}
          onChange={(e) => { setUserCountry(e.target.value); setUserPage(1); }}>
          <option value="all">Tous les pays</option>
          {userCountryOptions.map((code) => {
            const cfg = COUNTRIES_CONFIG.find((c) => c.code === code);
            return <option key={code} value={code}>{cfg ? `${cfg.flag} ${cfg.name}` : code}</option>;
          })}
        </select>
        <select className={styles.filterSelect} value={filtreFormule} aria-label="Filtrer par formule"
          onChange={(e) => { setFiltreFormule(e.target.value); setUserPage(1); }}>
          {FILTRES_FORMULE.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <span className={styles.filterCount}>{liste.length} résultat{liste.length !== 1 ? "s" : ""}</span>
      </div>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr><th>Utilisateur</th><th>Email</th><th>Rôle · métier</th><th>Compte</th><th>KYC</th><th>Certif.</th><th>Inscrit le</th><th>Actions</th></tr>
          </thead>
          <tbody>
            {paginate(liste, userPage).map((u) => {
              const rc = ROLE_CONFIG[u.role] || ROLE_CONFIG.client;
              const isSelf = String(u._id) === String(user?.id ?? user?._id);
              const kyc    = kycAffiche(u);
              const certif = statutReferentielCfg(u);
              return (
                <tr key={u._id} className={`${styles.tr} ${!u.isActive ? styles.trBlocked : ""}`}>
                  <td>
                    <div className={styles.userCell}>
                      <div className={styles.avatar}>
                        {u.profilePhoto ? <img src={u.profilePhoto} alt="" loading="lazy" decoding="async" /> : <span>{(u.firstName?.[0] || "?").toUpperCase()}</span>}
                      </div>
                      <div>
                        <button type="button" className={styles.lienNomCompte} onClick={() => openTrustOverview(u)} title="Ouvrir la fiche du compte">
                          <strong>{u.firstName} {u.lastName}<CountryFlag code={u.country} countriesConfig={COUNTRIES_CONFIG} /></strong>
                        </button>
                        {isSelf && <span className={styles.selfTag}>Vous</span>}
                        {/* Registre de Commerce — saisi à l'inscription
                            par les entités professionnelles. Affiché ici
                            parce que c'est la seule pièce qui rattache un
                            compte à une société réelle ; sans elle sous
                            les yeux, l'admin valide un partenaire dont il
                            ne peut pas vérifier l'existence légale. */}
                        {u.business?.rccm && (
                          <div style={{ fontSize: ".72rem", color: "#475569" }}>
                            RC : <strong>{u.business.rccm}</strong>
                          </div>
                        )}
                        <div style={{ fontSize:".72rem", color: u.phone ? "#94a3b8" : "#cbd5e1", display: "flex", alignItems: "center", gap: 4 }}>
                          {u.phone || "— aucun numéro —"}
                          <button type="button" onClick={() => updatePhone(u._id, u.phone)} title="Modifier le téléphone"
                            style={{ border: "none", background: "none", cursor: "pointer", padding: 0, fontSize: ".78rem", lineHeight: 1 }}>
                            <Pencil size={16} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className={styles.tdEmail}>{u.email}<PastillesCompte resume={u.resume} /></td>
                  <td>
                    <select className={styles.roleSelect} value={u.role} disabled={isSelf}
                      onChange={(e) => {
                        // Valeur lue TOUT DE SUITE (bug corrigé 2026-12-01) : lue dans
                        // `action`, au clic sur « Confirmer », elle valait déjà de
                        // nouveau l'ancien rôle — la liste, contrôlée par u.role,
                        // revient à sa valeur au rendu suivant. Le serveur recevait
                        // donc « client », répondait « réussi », et rien ne changeait.
                        const nouveauRole = e.target.value;
                        setConfirm({ message: `Changer le rôle de ${u.firstName} en « ${nouveauRole} » ?`, action: () => changeRole(u._id, nouveauRole) });
                      }}
                      style={{ color: rc.color, background: rc.bg, borderColor: rc.color + "60" }}>
                      <option value="client">Client</option>
                      <option value="partenaire">Partenaire</option>
                      <option value="admin">Admin</option>
                      {/* « Chauffeur » retiré : ce n'est pas un rôle de COMPTE
                          (usersController.updateUserRole n'accepte que client/
                          partenaire/admin). Un chauffeur est une fiche publiée
                          par un partenaire — le choisir ici renvoyait toujours
                          400, sans message exploitable. */}
                    </select>
                    {u.role === "partenaire" && (
                      <div style={{ fontSize: ".72rem", color: "#475569", marginTop: 4 }}>
                        {(u.resume?.metiers?.length ? u.resume.metiers : metiersDuCompte(u)).join(" · ") || <span style={{ color: "#b45309" }}>Métier non déclaré</span>}
                      </div>
                    )}
                  </td>
                  <td>{u.isActive ? <Badge label="Actif" color="#10b981" bg="#ecfdf5" /> : <Badge label="Bloqué" color="#ef4444" bg="#fef2f2" />}</td>
                  <td><Badge label={kyc.label} color={kyc.color} bg={kyc.bg} /></td>
                  <td>{certif ? <Badge label={certif.label} color={certif.color} bg={certif.bg} /> : <span style={{ color:"#cbd5e1", fontSize:".75rem" }}>—</span>}</td>
                  <td className={styles.tdDate}>{fmtDate(u.createdAt)}</td>
                  <td>
                    <div className={styles.actionBtns}>
                      {!isSelf && (
                        <button className={u.isActive ? styles.btnBlock : styles.btnUnblock}
                          onClick={() => setConfirm({ message: `${u.isActive ? "Bloquer" : "Débloquer"} le compte de ${u.firstName} ${u.lastName} ?`, action: () => toggleBlock(u._id) })}
                          title={u.isActive ? "Bloquer" : "Débloquer"}>
                          {u.isActive ? "Bloquer" : "Débloquer"}
                        </button>
                      )}
                      {!isSelf && (
                        <button className={styles.btnDeleteSm}
                          onClick={() => setConfirm({ message: `Supprimer définitivement ${u.firstName} ${u.lastName} ? Cette action est irréversible.`, danger: true, action: () => deleteUser(u._id) })}
                          title="Supprimer"><Trash2 size={16} aria-hidden="true" /></button>
                      )}
                      <button className={styles.btnGhost} style={{ fontSize: ".72rem" }}
                        onClick={() => openTrustOverview(u)}
                        title="Fiche du compte : type, formule, entités, pièces, annonces, activité, finances" aria-label={`Ouvrir la fiche de ${u.firstName || ""} ${u.lastName || ""}`.trim()}><Shield size={16} aria-hidden="true" /> Fiche</button>
                      {/* L'administrateur partage lui aussi les liens
                          de vitrine des partenaires (consigne du
                          2026-09-25). Le lien court suit le palier DU
                          PARTENAIRE, pas les droits de l'admin. */}
                      {u.role === "partenaire" && (
                        <button className={styles.btnGhost} style={{ fontSize: ".72rem" }}
                          onClick={() => setVitrineModal(u)}
                          title="Lien de vitrine à partager"><Link2 size={16} aria-hidden="true" /> Vitrine</button>
                      )}
                      {u.role === "client" && (
                        <button className={styles.btnGhost} style={{ fontSize: ".72rem" }}
                          onClick={() => openLoyalty(u)}
                          title="Points de fidélité et historique"><Gift size={16} aria-hidden="true" /> Fidélité</button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Pagination page={userPage} total={totalPages(liste)} onChange={setUserPage} />
      {/* Bug réel corrigé (audit) : plafond de 200 comptes chargés,
          invisible pour l'admin — voir loadMoreUsers. */}
      {users.length < usersTotal && (
        <div style={{ textAlign: "center", marginTop: 10 }}>
          <p style={{ fontSize: ".8rem", color: "#94a3b8", marginBottom: 6 }}>{users.length} chargés sur {usersTotal} au total</p>
          <button onClick={loadMoreUsers}
            style={{ padding: "6px 16px", borderRadius: 10, border: "1.5px solid #1e3a6e", background: "#fff", color: "#1e3a6e", fontWeight: 700, fontSize: ".8rem", cursor: "pointer" }}>
            Charger plus
          </button>
        </div>
      )}
    </div>
  );
}
