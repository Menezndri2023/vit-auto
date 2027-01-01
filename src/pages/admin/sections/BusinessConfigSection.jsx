import { useState } from "react";
import { Badge, BoutonActualiser } from "../shared.jsx";
import styles from "../../AdminPanel.module.css";
import PaiementConfigSection from "./PaiementConfigSection.jsx";
import VirementConfigSection from "./VirementConfigSection.jsx";
import OffrePartenaireInterrupteur from "./OffrePartenaireInterrupteur.jsx";
import { Banknote, Car, Globe, Pencil, Receipt, Rocket, Settings, Star, Ticket, Trash2, Wrench, ArrowLeftRight, Crown, Megaphone } from "lucide-react";

// Onglet « Configuration métier » (Finance) — extrait d'AdminPanel.jsx le 2026-11-02, à l'identique :
// l'état et les actions restent dans le panneau, passés ici en propriétés.
export default function BusinessConfigSection({
  adsConfigForm, bizConfig, bizConfigLoading, bizSaving, bizSubTab, grillesForm, setGrillesForm,
  commissionsForm, countryConfigs, deleteCountryConfigFn, deleteDiscountCampaignFn, deleteExchangeRateFn, discountCampaigns,
  exchangeRates, foundingForm, fournisseurForm, importFeeForm, loadBusinessConfig,
  savePricingSection, serviceFeeForm, servicesForm, setAdsConfigForm, setBizSubTab, setCommissionsForm, setCountryForm, setDiscountForm, setFoundingForm, setFournisseurForm, setImportFeeForm,
  setRateForm, setServiceFeeForm, setServicesForm, syncExchangeRatesFn,
}) {
  return (
    <div className={styles.tabContent}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "1.25rem", flexWrap: "wrap", gap: 12 }}>
        <div>
          <h2 className={styles.uiTitreSection}><Settings size={16} aria-hidden="true" /> Configuration métier</h2>
          <p className={styles.uiSousTitre}>Commissions, abonnements, mises en avant, devises, pays, services et publicités — modifiables sans redéploiement. Abonnements et mises en avant : une grille fixe par pays, dans sa devise (un pays sans grille reprend celle d'un pays de même devise, sinon celle du Maroc). Aucun montant n'est converti.</p>
        </div>
        <BoutonActualiser onClick={loadBusinessConfig} />
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: "1.25rem", flexWrap: "wrap" }}>
        {[
          ["commissions", "Commissions"],
          ["subs_boosts", "Abonnements & Boosts"],
          ["currencies", "Devises & Pays"],
          ["services_ads", "Services & Publicités"],
          ["discounts", "Codes promo"],
          ["paiement", "Paiement : prestataires par pays, acomptes, annulations"],
          ["virement", "Virement et relances"],
        ].map(([key, label]) => (
          <button key={key} onClick={() => setBizSubTab(key)}
            style={{
              padding: "8px 16px", borderRadius: 9, cursor: "pointer", fontWeight: 700, fontSize: ".82rem",
              border: bizSubTab === key ? "1.5px solid #1e3a6e" : "1.5px solid #e2e8f0",
              background: bizSubTab === key ? "#eef1f8" : "#fff",
              color: bizSubTab === key ? "#0f1b3f" : "#475569",
            }}>{label}</button>
        ))}
      </div>

      {bizConfigLoading ? (
        <div className={styles.loadingBox} style={{ minHeight: 120 }}><div className={styles.spinner} /></div>
      ) : !bizConfig ? (
        <p style={{ textAlign: "center", color: "#94a3b8", padding: "30px 0" }}>Configuration non initialisée — exécutez le script server/scripts/migrate-currency-config.mjs.</p>
      ) : (
        <>
          {bizSubTab === "commissions" && commissionsForm && foundingForm && serviceFeeForm && (
            <>
              <div className={styles.chartCard}>
                <h3 className={styles.chartTitle}><Banknote size={16} aria-hidden="true" /> Commissions par statut du partenaire</h3>
                <p style={{ margin: "0 0 6px", fontSize: ".8rem", color: "#64748b" }}>
                  Fondateurs (Offre Partenaire Fondateur en cours) et abonnés paient la grille standard. Les partenaires gratuits paient la grille « Gratuit » : dès l'inscription pour les comptes créés depuis le {new Date(commissionsForm.gratuitDepuis || "2026-12-26").toLocaleDateString("fr-FR", { timeZone: "UTC" })}, à partir du {new Date(commissionsForm.gratuitAnciensDepuis || "2027-07-01").toLocaleDateString("fr-FR", { timeZone: "UTC" })} pour les comptes plus anciens (fin de l'Offre Partenaire Fondateur, préavis envoyé 30 jours avant) ; avant, la grille standard.
                </p>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 16, marginTop: 10 }}>
                  {["standard", "premium", "gratuit"].map((tier) => (
                    <div key={tier}>
                      <div style={{ fontWeight: 800, fontSize: ".82rem", color: tier === "gratuit" ? "#b45309" : tier === "standard" ? "#64748b" : "#1e3a6e", marginBottom: 8, textTransform: "uppercase" }}>
                        {tier === "standard" ? "Standard (fondateurs)" : tier === "premium" ? "Abonnés Pro / Premium" : "Gratuit"}
                      </div>
                      {[["vente", "Vente"], ["location", "Location"], ["chauffeur", "Chauffeur"], ["activite", "Loisirs"], ["piece", "Pièces"], ["import_export", "Import/Export"], ["leasing", "Leasing / crédit"]].map(([key, label]) => (
                        <div key={key} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 8 }}>
                          <label style={{ fontSize: ".82rem", color: "#334155" }}>{label}</label>
                          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                            <input type="number" step="0.1" min="0" max="100" style={{ width: 70, padding: "6px 8px", border: "1.5px solid #e2e8f0", borderRadius: 7, fontSize: ".82rem", textAlign: "right" }}
                              value={Math.round((commissionsForm[tier]?.[key] ?? 0) * 1000) / 10}
                              onChange={(e) => setCommissionsForm((p) => ({ ...p, [tier]: { ...(p[tier] || {}), [key]: Number(e.target.value) / 100 } }))} />
                            <span style={{ fontSize: ".8rem", color: "#94a3b8" }}>%</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
                <button className={styles.btnApprove} style={{ marginTop: 8 }} disabled={bizSaving === "commissions"}
                  onClick={() => savePricingSection("commissions", commissionsForm)}>
                  {bizSaving === "commissions" ? "…" : "Programmer la modification"}
                </button>
                <p style={{ fontSize: ".76rem", color: "#64748b", margin: "6px 0 0" }}>
                  Préavis : la nouvelle grille est notifiée aux partenaires et s'applique dans 30 jours, aux transactions créées à partir de cette date. Les transactions existantes gardent leur taux.
                </p>
              </div>

              <OffrePartenaireInterrupteur />

              <div className={styles.chartCard}>
                <h3 className={styles.chartTitle}><Crown size={16} aria-hidden="true" /> Partenaire Fondateur</h3>
                <div style={{ marginBottom: 12 }}>
                  <label className={styles.uiLibelle}>Durée de l'offre (mois)</label>
                  <input type="number" min="1" style={{ width: 100, padding: "6px 8px", border: "1.5px solid #e2e8f0", borderRadius: 7, fontSize: ".85rem" }}
                    value={foundingForm.durationMonths}
                    onChange={(e) => setFoundingForm((p) => ({ ...p, durationMonths: Number(e.target.value) }))} />
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                  {["entreprise", "particulier"].map((profile) => (
                    <div key={profile}>
                      <div style={{ fontWeight: 800, fontSize: ".82rem", color: "#b45309", marginBottom: 8, textTransform: "uppercase" }}>{profile}</div>
                      {["location", "vente", "import_export"].map((key) => (
                        (profile === "particulier" && key === "import_export") ? null : (
                          <div key={key} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 8 }}>
                            <label style={{ fontSize: ".82rem", color: "#334155" }}>{key === "import_export" ? "Import/Export" : key === "location" ? "Location" : "Vente"}</label>
                            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                              <input type="number" step="0.1" min="0" max="100" style={{ width: 70, padding: "6px 8px", border: "1.5px solid #e2e8f0", borderRadius: 7, fontSize: ".82rem", textAlign: "right" }}
                                value={Math.round((foundingForm[profile][key] ?? 0) * 1000) / 10}
                                onChange={(e) => setFoundingForm((p) => ({ ...p, [profile]: { ...p[profile], [key]: Number(e.target.value) / 100 } }))} />
                              <span style={{ fontSize: ".8rem", color: "#94a3b8" }}>%</span>
                            </div>
                          </div>
                        )
                      ))}
                    </div>
                  ))}
                </div>
                <button className={styles.btnApprove} style={{ marginTop: 8 }} disabled={bizSaving === "foundingPartner"}
                  onClick={() => savePricingSection("foundingPartner", foundingForm)}>
                  {bizSaving === "foundingPartner" ? "…" : "Programmer la modification (préavis 30 j)"}
                </button>
              </div>

              <div className={styles.chartCard}>
                <h3 className={styles.chartTitle}><Receipt size={16} aria-hidden="true" /> Frais de service client — suspendus</h3>
                <p style={{ margin: "0 0 10px", fontSize: ".8rem", color: "#64748b" }}>Suspendus depuis le 30/10/2026 (nature, payeur et montant à valider) : aucun frais n'est appliqué, quel que soit le barème ci-dessous, conservé pour mémoire. Minimum et plafond : par pays, dans la devise locale (grille ci-dessous).</p>
                <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 12, maxWidth: 160 }}>
                  <div>
                    <label className={styles.uiLibelle}>Pourcentage (%)</label>
                    <input type="number" min="0" max="100" step="0.01" style={{ width: "100%", boxSizing: "border-box", padding: "8px 10px", border: "1.5px solid #e2e8f0", borderRadius: 7, fontSize: ".85rem" }}
                      value={Math.round(serviceFeeForm.percent * 1000) / 10}
                      onChange={(e) => setServiceFeeForm((p) => ({ ...p, percent: Number(e.target.value) / 100 }))} />
                  </div>
                </div>
                <button className={styles.btnApprove} style={{ marginTop: 12 }} disabled={bizSaving === "serviceFee"}
                  onClick={() => savePricingSection("serviceFee", serviceFeeForm)}>
                  {bizSaving === "serviceFee" ? "…" : "Enregistrer les frais de service"}
                </button>
              </div>
              {grillesForm && (
                <FraisParPays grilles={grillesForm} setGrilles={setGrillesForm} section="fraisService"
                  titre="Frais de service — minimum et plafond par pays"
                  enregistrement={bizSaving === "grillesPays"}
                  enregistrer={() => savePricingSection("grillesPays", grillesForm)} />
              )}

              {importFeeForm && (
                <div className={styles.chartCard}>
                  <h3 className={styles.chartTitle}><Globe size={16} aria-hidden="true" /> Frais de l'estimateur d'import — suspendus</h3>
                  <p style={{ margin: "0 0 10px", fontSize: ".8rem", color: "#64748b" }}>Suspendus depuis le 30/10/2026 : ils s'ajoutaient au total de l'acheteur en plus de la commission exportateur. Aucun frais n'est appliqué ; barème conservé pour mémoire. Minimum et plafond : par pays, dans la devise locale (grille ci-dessous).</p>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 12, maxWidth: 160 }}>
                    <div>
                      <label className={styles.uiLibelle}>Pourcentage (%)</label>
                      <input type="number" min="0" max="100" step="0.01" style={{ width: "100%", boxSizing: "border-box", padding: "8px 10px", border: "1.5px solid #e2e8f0", borderRadius: 7, fontSize: ".85rem" }}
                        value={Math.round(importFeeForm.percent * 1000) / 10}
                        onChange={(e) => setImportFeeForm((p) => ({ ...p, percent: Number(e.target.value) / 100 }))} />
                    </div>
                  </div>
                  <button className={styles.btnApprove} style={{ marginTop: 12 }} disabled={bizSaving === "importEstimateFee"}
                    onClick={() => savePricingSection("importEstimateFee", importFeeForm)}>
                    {bizSaving === "importEstimateFee" ? "…" : "Enregistrer les frais d'estimation import"}
                  </button>
                </div>
              )}
              {grillesForm && (
                <FraisParPays grilles={grillesForm} setGrilles={setGrillesForm} section="fraisEstimationImport"
                  titre="Frais d'estimation import — minimum et plafond par pays"
                  enregistrement={bizSaving === "grillesPays"}
                  enregistrer={() => savePricingSection("grillesPays", grillesForm)} />
              )}
            </>
          )}

          {bizSubTab === "subs_boosts" && grillesForm && (
            <>
              <GrillesPaysEditeur grilles={grillesForm} setGrilles={setGrillesForm}
                enregistrement={bizSaving === "grillesPays"}
                enregistrer={() => savePricingSection("grillesPays", grillesForm)} />

              <OptionsFideliteParPays grilles={grillesForm} setGrilles={setGrillesForm}
                enregistrement={bizSaving === "grillesPays"}
                enregistrer={() => savePricingSection("grillesPays", grillesForm)} />
              <AccompagnementImportParPays grilles={grillesForm} setGrilles={setGrillesForm}
                enregistrement={bizSaving === "grillesPays"}
                enregistrer={() => savePricingSection("grillesPays", grillesForm)} />

              {fournisseurForm && (
                <div className={styles.chartCard}>
                  <h3 className={styles.chartTitle}><Receipt size={16} aria-hidden="true" /> Fournisseur des options — assiette de la commission</h3>
                  <p style={{ fontSize: ".78rem", color: "#64748b", margin: "4px 0 0" }}>
                    Seules les options <strong>fournies par VIT AUTO</strong> entrent dans la base de la commission
                    (location, chauffeur, loisirs) ; une option fournie par le partenaire — son assurance, son GPS —
                    en est exclue, comme la livraison. Ne basculer sur « VIT AUTO » que si VIT AUTO fournit
                    réellement le service. S'applique aux réservations créées après l'enregistrement.
                  </p>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 14, maxWidth: 760, marginTop: 10 }}>
                    {[["gps", "GPS"], ["babySeat", "Siège bébé"], ["insurance", "Assurance"], ["driver", "Chauffeur"], ["additionalDriver", "Conducteur additionnel"], ["unlimitedMileage", "Km illimité"], ["airportDelivery", "Remise gare/aéroport"]].map(([key, label]) => (
                      <div key={key}>
                        <label htmlFor={`fournisseur-${key}`} style={{ fontSize: ".78rem", fontWeight: 600, color: "#475569", display: "block", marginBottom: 4 }}>{label}</label>
                        <select id={`fournisseur-${key}`} style={{ width: "100%", boxSizing: "border-box", padding: "8px 10px", border: "1.5px solid #e2e8f0", borderRadius: 7, fontSize: ".85rem", minHeight: 44 }}
                          value={fournisseurForm[key] === "vitauto" ? "vitauto" : "partenaire"}
                          onChange={(e) => setFournisseurForm((p) => ({ ...p, [key]: e.target.value }))}>
                          <option value="partenaire">Partenaire (hors commission)</option>
                          <option value="vitauto">VIT AUTO (soumis à commission)</option>
                        </select>
                      </div>
                    ))}
                  </div>
                  <button className={styles.btnApprove} style={{ marginTop: 12 }} disabled={bizSaving === "rentalOptionsFournisseur"}
                    onClick={() => savePricingSection("rentalOptionsFournisseur", fournisseurForm)}>
                    {bizSaving === "rentalOptionsFournisseur" ? "…" : "Enregistrer les fournisseurs"}
                  </button>
                </div>
              )}
            </>
          )}

          {bizSubTab === "currencies" && (
            <>
              <div className={styles.chartCard}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                  <h3 className={styles.chartTitle} style={{ margin: 0 }}><ArrowLeftRight size={16} aria-hidden="true" /> Devises</h3>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {syncExchangeRatesFn && (
                      <button className={styles.btnGhost} style={{ fontSize: ".8rem" }} onClick={syncExchangeRatesFn}>Mettre à jour maintenant</button>
                    )}
                    <button className={styles.btnApprove} style={{ fontSize: ".8rem" }}
                      onClick={() => setRateForm({ code: "", name: "", symbol: "", rateFromUSD: "", active: true, autoUpdate: true })}>+ Nouvelle devise</button>
                  </div>
                </div>
                <p style={{ margin: "0 0 12px", fontSize: ".8rem", color: "#64748b" }}>
                  Les taux suivis se mettent à jour seuls chaque jour depuis les taux de marché (ExchangeRate-API). Une variation de plus de 40 % n'est jamais appliquée sans vous : elle vous est signalée.
                </p>
                {exchangeRates.length === 0 ? (
                  <p style={{ textAlign: "center", color: "#94a3b8", padding: "20px 0" }}>Aucune devise configurée.</p>
                ) : (
                  <div className={styles.tableWrap}>
                    <table className={styles.table}>
                      <thead><tr><th>Code</th><th>Nom</th><th>Symbole</th><th>Taux depuis 1 USD</th><th>Mise à jour</th><th>Statut</th><th>Actions</th></tr></thead>
                      <tbody>
                        {exchangeRates.map((r) => (
                          <tr key={r._id} className={styles.tr}>
                            <td style={{ fontWeight: 700 }}>{r.code}</td>
                            <td>{r.name}</td>
                            <td>{r.symbol}</td>
                            <td>{r.rateFromUSD}</td>
                            <td style={{ fontSize: ".75rem", color: "#64748b" }}>
                              {r.code === "USD" ? "pivot" : (
                                <>
                                  {r.autoUpdate === false ? "Figé (manuel)" : (r.source && r.source !== "manuel" ? "Automatique" : "Automatique — en attente")}
                                  {r.updatedAt ? ` · ${new Date(r.updatedAt).toLocaleDateString("fr-FR")}` : ""}
                                </>
                              )}
                            </td>
                            <td><Badge label={r.active ? "Actif" : "Inactif"} color={r.active ? "#10b981" : "#94a3b8"} bg={r.active ? "#ecfdf5" : "#f1f5f9"} /></td>
                            <td>
                              <div className={styles.actionBtns}>
                                <button className={styles.btnGhost} style={{ fontSize: ".75rem" }} onClick={() => setRateForm(r)} aria-label="Modifier"><Pencil size={16} aria-hidden="true" /></button>
                                <button className={styles.btnDeleteSm} style={{ fontSize: ".75rem" }} onClick={() => deleteExchangeRateFn(r._id)} aria-label="Supprimer"><Trash2 size={16} aria-hidden="true" /></button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className={styles.chartCard}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                  <h3 className={styles.chartTitle} style={{ margin: 0 }}><Globe size={16} aria-hidden="true" /> Pays</h3>
                  <button className={styles.btnApprove} style={{ fontSize: ".8rem" }}
                    onClick={() => setCountryForm({ code: "", name: "", flag: "", defaultCurrency: "", locale: "fr-FR", phone: "", languages: ["fr"], paymentMethods: [], deliveryRatePerKm: 200, deliveryBaseRate: 1000, deliveryMaxKm: 100, taxPercent: 0, active: true })}>+ Nouveau pays</button>
                </div>
                {countryConfigs.length === 0 ? (
                  <p style={{ textAlign: "center", color: "#94a3b8", padding: "20px 0" }}>Aucun pays configuré.</p>
                ) : (
                  <div className={styles.tableWrap}>
                    <table className={styles.table}>
                      <thead><tr><th>Pays</th><th>Code</th><th>Devise</th><th>Livraison (base/km)</th><th>Taxe</th><th>Statut</th><th>Actions</th></tr></thead>
                      <tbody>
                        {countryConfigs.map((c) => (
                          <tr key={c._id} className={styles.tr}>
                            <td style={{ fontWeight: 700 }}>{c.flag} {c.name}</td>
                            <td>{c.code}</td>
                            <td>{c.defaultCurrency}</td>
                            <td>{c.deliveryBaseRate}/{c.deliveryRatePerKm}</td>
                            <td>{c.taxPercent}%</td>
                            <td><Badge label={c.active ? "Actif" : "Inactif"} color={c.active ? "#10b981" : "#94a3b8"} bg={c.active ? "#ecfdf5" : "#f1f5f9"} /></td>
                            <td>
                              <div className={styles.actionBtns}>
                                <button className={styles.btnGhost} style={{ fontSize: ".75rem" }} onClick={() => setCountryForm(c)} aria-label="Modifier"><Pencil size={16} aria-hidden="true" /></button>
                                <button className={styles.btnDeleteSm} style={{ fontSize: ".75rem" }} onClick={() => deleteCountryConfigFn(c._id)} aria-label="Supprimer"><Trash2 size={16} aria-hidden="true" /></button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}

          {bizSubTab === "services_ads" && servicesForm && adsConfigForm && (
            <>
              <div className={styles.chartCard}>
                <h3 className={styles.chartTitle}><Wrench size={16} aria-hidden="true" /> Plateforme de services</h3>
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead><tr><th>Service</th><th>Activé</th><th>Commission (%)</th></tr></thead>
                    <tbody>
                      {[
                        ["inspection", "Inspection"], ["assurance", "Assurance"], ["transport", "Transport"], ["transit", "Transit"],
                        ["douanes", "Douanes"], ["immatriculation", "Immatriculation"], ["garantie", "Garantie"],
                        ["financement", "Financement"], ["sequestre", "Séquestre"], ["change_devises", "Change de devises"],
                      ].map(([key, label]) => (
                        <tr key={key} className={styles.tr}>
                          <td style={{ fontWeight: 700 }}>{label}</td>
                          <td>
                            <input type="checkbox" checked={!!servicesForm[key]?.enabled}
                              onChange={(e) => setServicesForm((p) => ({ ...p, [key]: { ...p[key], enabled: e.target.checked } }))} />
                          </td>
                          <td>
                            <input type="number" min="0" max="100" step="0.1" style={{ width: 80, padding: "6px 8px", border: "1.5px solid #e2e8f0", borderRadius: 7, fontSize: ".82rem" }}
                              value={Math.round((servicesForm[key]?.commissionRate ?? 0) * 1000) / 10}
                              onChange={(e) => setServicesForm((p) => ({ ...p, [key]: { ...p[key], commissionRate: Number(e.target.value) / 100 } }))} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <button className={styles.btnApprove} style={{ marginTop: 12 }} disabled={bizSaving === "services"}
                  onClick={() => savePricingSection("services", servicesForm)}>
                  {bizSaving === "services" ? "…" : "Enregistrer les services"}
                </button>
              </div>

              {grillesForm && (
                <PublicitesParPays grilles={grillesForm} setGrilles={setGrillesForm}
                  enregistrement={bizSaving === "grillesPays"}
                  enregistrer={() => savePricingSection("grillesPays", grillesForm)} />
              )}

              <div className={styles.chartCard}>
                <h3 className={styles.chartTitle}><Megaphone size={16} aria-hidden="true" /> Publicités</h3>
                {/* Référentiel financier v1.0, §3.3 : aucun parcours d'achat
                    publicitaire n'existe encore. Ces tarifs servent de grille
                    interne (devis manuels) et ne sont montrés à personne. */}
                <p style={{ margin: "0 0 10px", fontSize: ".8rem", color: "#64748b" }}>
                  Durée de chaque emplacement. Les prix sont fixés par pays, dans la devise locale, dans la grille ci-dessus.
                </p>
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead><tr><th>Emplacement</th><th>Durée (jours)</th></tr></thead>
                    <tbody>
                      {[
                        ["banner", "Bannière"], ["homepage_feature", "Mise en avant page d'accueil"],
                        ["category_promo", "Promotion catégorie"], ["seo", "SEO"],
                      ].map(([key, label]) => (
                        <tr key={key} className={styles.tr}>
                          <td style={{ fontWeight: 700 }}>{label}</td>
                          <td>
                            <input type="number" min="1" style={{ width: 80, padding: "6px 8px", border: "1.5px solid #e2e8f0", borderRadius: 7, fontSize: ".82rem" }}
                              value={adsConfigForm[key]?.durationDays ?? 7}
                              onChange={(e) => setAdsConfigForm((p) => ({ ...p, [key]: { ...p[key], durationDays: Number(e.target.value) } }))} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <button className={styles.btnApprove} style={{ marginTop: 12 }} disabled={bizSaving === "ads"}
                  onClick={() => savePricingSection("ads", adsConfigForm)}>
                  {bizSaving === "ads" ? "…" : "Enregistrer les durées"}
                </button>
              </div>
            </>
          )}

          {bizSubTab === "virement" && (
            <VirementConfigSection bizConfig={bizConfig} bizSaving={bizSaving} savePricingSection={savePricingSection} />
          )}
          {bizSubTab === "paiement" && (
            <PaiementConfigSection bizConfig={bizConfig} bizSaving={bizSaving} savePricingSection={savePricingSection} />
          )}

          {bizSubTab === "discounts" && (
            <div className={styles.chartCard}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                <h3 className={styles.chartTitle} style={{ margin: 0 }}><Ticket size={16} aria-hidden="true" /> Campagnes de réduction</h3>
                <button className={styles.btnApprove} style={{ fontSize: ".8rem" }}
                  onClick={() => setDiscountForm({ code: "", label: "", discountPercent: 10, appliesTo: ["subscriptions", "boosts"], startDate: "", endDate: "", maxRedemptions: "", active: true })}>+ Nouvelle campagne</button>
              </div>
              <p style={{ margin: "0 0 10px", fontSize: ".8rem", color: "#64748b" }}>Codes promo appliqués par le partenaire à l'activation d'un abonnement ou d'un boost (champ "Code promo" optionnel).</p>
              {discountCampaigns.length === 0 ? (
                <p style={{ textAlign: "center", color: "#94a3b8", padding: "20px 0" }}>Aucune campagne configurée.</p>
              ) : (
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead><tr><th>Code</th><th>Réduction</th><th>Applicable à</th><th>Période</th><th>Utilisations</th><th>Statut</th><th>Actions</th></tr></thead>
                    <tbody>
                      {discountCampaigns.map((c) => (
                        <tr key={c._id} className={styles.tr}>
                          <td style={{ fontWeight: 700 }}>{c.code}{c.label ? ` — ${c.label}` : ""}</td>
                          <td>{c.discountPercent}%</td>
                          <td>{(c.appliesTo || []).join(", ")}</td>
                          <td style={{ fontSize: ".78rem" }}>
                            {c.startDate ? new Date(c.startDate).toLocaleDateString("fr-FR") : "—"} → {c.endDate ? new Date(c.endDate).toLocaleDateString("fr-FR") : "—"}
                          </td>
                          <td>{c.redemptionCount}{c.maxRedemptions != null ? ` / ${c.maxRedemptions}` : ""}</td>
                          <td><Badge label={c.active ? "Active" : "Inactive"} color={c.active ? "#10b981" : "#94a3b8"} bg={c.active ? "#ecfdf5" : "#f1f5f9"} /></td>
                          <td>
                            <div className={styles.actionBtns}>
                              <button className={styles.btnGhost} style={{ fontSize: ".75rem" }}
                                onClick={() => setDiscountForm({ ...c, startDate: c.startDate ? c.startDate.slice(0, 10) : "", endDate: c.endDate ? c.endDate.slice(0, 10) : "", maxRedemptions: c.maxRedemptions ?? "" })}><Pencil size={16} aria-hidden="true" /></button>
                              <button className={styles.btnDeleteSm} style={{ fontSize: ".75rem" }} onClick={() => deleteDiscountCampaignFn(c._id)} aria-label="Supprimer"><Trash2 size={16} aria-hidden="true" /></button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ── Grilles fixes par pays (exploitant, 2026-12-03 : « zéro conversion ») ──
// Chaque pays a ses prix d'abonnement et de mise en avant, dans sa devise :
// rien n'est converti. Un pays sans grille prend celle d'un pays de même
// devise, sinon celle du Maroc (obligatoire).
const PALIERS_ABONNEMENT = [["business", "Pro"], ["exportateur", "Premium"], ["individuel_plus", "Pro (ex-Essentiel, plus vendu)"]];
// Mises en avant du 01/01/2027 (lot F3a) — les anciens paliers (24 h, 7 j,
// 30 j, internationale) ne sont plus commandables ; leurs prix restent en base.
const PALIERS_BOOST = [
  ["une_7", "À la une 7 j"], ["une_15", "À la une 15 j"], ["une_30", "À la une 30 j"],
  ["accueil_7", "Accueil 7 j"], ["accueil_15", "Accueil 15 j"], ["accueil_30", "Accueil 30 j"],
  ["pack_une_5", "Pack 5 À la une"],
];
const champ = { width: "100%", boxSizing: "border-box", padding: "7px 8px", border: "1.5px solid #e2e8f0", borderRadius: 7, fontSize: ".85rem" };

// Options de location et fidélité par pays (lot 3b-2, 2026-12-03 — « zéro
// conversion ») : mêmes grilles que les abonnements (PricingConfig.grillesPays),
// dans la devise du pays. Options : tarif plateforme quand le partenaire n'a
// pas fixé le sien ; les trois suppléments d'agence restent à 0 (proposés
// seulement par les partenaires qui les tarifent). Fidélité : 100 points
// valent `uniteParPoint` unités de la devise (1 point par unité dépensée).
const OPTIONS_GRILLE = [["gps", "GPS"], ["babySeat", "Siège bébé"], ["insurance", "Assurance"], ["driver", "Chauffeur"], ["additionalDriver", "Conducteur add."], ["unlimitedMileage", "Km illimité"], ["airportDelivery", "Remise gare/aéroport"]];
function OptionsFideliteParPays({ grilles, setGrilles, enregistrer, enregistrement }) {
  const pays = Object.keys(grilles).sort((a, b) => (a === "MA" ? -1 : b === "MA" ? 1 : a.localeCompare(b)));
  const montant = (v) => (v === "" ? null : Number(v));
  const modifier = (code, groupe, cle, v) => setGrilles((g) => ({ ...g, [code]: { ...g[code], [groupe]: { ...(g[code]?.[groupe] || {}), [cle]: montant(v) } } }));
  return (
    <div className={styles.chartCard}>
      <h3 className={styles.chartTitle}><Car size={16} aria-hidden="true" /> Options de location et fidélité — grille par pays</h3>
      <p style={{ margin: "4px 0 0", fontSize: ".8rem", color: "#64748b", maxWidth: 760 }}>
        Prix par jour (forfait pour la remise gare/aéroport), dans la devise du pays, appliqués tels quels quand le partenaire n'a pas fixé le sien.
        Les suppléments d'agence restent à 0 : un montant ici les rendrait payants chez tous les loueurs.
        Fidélité : valeur de 100 points dans la devise (le client gagne 1 point par unité dépensée).
      </p>
      <div style={{ overflowX: "auto", marginTop: 12 }}>
        <table style={{ borderCollapse: "collapse", fontSize: ".82rem", minWidth: 900 }}>
          <thead>
            <tr>
              <th style={{ textAlign: "left", padding: "6px 8px" }}>Pays</th>
              {OPTIONS_GRILLE.map(([k, l]) => <th key={k} style={{ textAlign: "left", padding: "6px 8px" }}>{l}</th>)}
              <th style={{ textAlign: "left", padding: "6px 8px" }}>100 points =</th>
            </tr>
          </thead>
          <tbody>
            {pays.map((code) => {
              const g = grilles[code] || {};
              return (
                <tr key={code} style={{ borderTop: "1px solid #e2e8f0" }}>
                  <td style={{ padding: "6px 8px", fontWeight: 700 }}>{code} · {g.devise || "?"}</td>
                  {OPTIONS_GRILLE.map(([k, l]) => (
                    <td key={k} style={{ padding: "6px 8px", width: 96 }}>
                      <input aria-label={`${l} ${code}`} type="number" min="0" step="any" style={champ}
                        value={g.options?.[k] ?? ""} onChange={(e) => modifier(code, "options", k, e.target.value)} />
                    </td>
                  ))}
                  <td style={{ padding: "6px 8px", width: 96 }}>
                    <input aria-label={`Valeur de 100 points ${code}`} type="number" min="0" step="any" style={champ}
                      value={g.fidelite?.uniteParPoint ?? ""} onChange={(e) => modifier(code, "fidelite", "uniteParPoint", e.target.value)} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <button className={styles.btnApprove} style={{ marginTop: 12 }} disabled={enregistrement} onClick={enregistrer}>
        {enregistrement ? "…" : "Enregistrer les grilles"}
      </button>
    </div>
  );
}

// Accompagnement import par pays (lot 4c-2, exploitant 2026-12-04) : prix
// VIT AUTO des packs et des inspections dans la devise du pays de
// destination. Vide = pays qui reprend la grille d'un pays de même devise
// (Sénégal, Bénin, Togo → Côte d'Ivoire), sinon celle du Maroc. Executive
// reste sur devis.
const IMPORT_ASSIST_GRILLE = [["Silver", "Pack Silver"], ["Gold", "Pack Gold"], ["Platinum", "Pack Platinum"], ["standard", "Inspection standard"], ["premium", "Inspection premium"], ["expertise", "Expertise complète"], ["creditMin", "Crédit auto min."], ["creditMax", "Crédit auto max."]];
const PUBLICITES_GRILLE = [["banner", "Bannière"], ["homepage_feature", "Mise en avant accueil"], ["category_promo", "Promotion catégorie"], ["seo", "SEO"]];
function AccompagnementImportParPays(props) {
  return (
    <GrilleSectionParPays {...props} section="importAssist" colonnes={IMPORT_ASSIST_GRILLE}
      titre="Accompagnement import — grille par pays"
      texte="Prix des packs, des inspections et de l'accompagnement crédit auto (fourchette par dossier) dans la devise du pays de destination du client. Une ligne vide reprend la grille d'un pays de même devise, sinon celle du Maroc. Le pack Executive reste sur devis." />
  );
}
function PublicitesParPays(props) {
  return (
    <GrilleSectionParPays {...props} section="publicites" colonnes={PUBLICITES_GRILLE}
      titre="Publicités — grille par pays"
      texte="Grille interne seulement (devis manuels) : aucune offre publicitaire n'est achetable en ligne tant que le parcours de commande n'est pas construit. Prix dans la devise du pays de l'annonceur ; la durée se règle plus bas." />
  );
}
const BORNES_GRILLE = [["min", "Minimum"], ["max", "Plafond"]];
function FraisParPays({ titre, ...props }) {
  return (
    <GrilleSectionParPays {...props} colonnes={BORNES_GRILLE} titre={titre}
      texte="Dans la devise du pays de la transaction ; le pourcentage reste celui réglé ci-dessus. Une ligne vide reprend la grille de départ du pays." />
  );
}
function GrilleSectionParPays({ grilles, setGrilles, enregistrer, enregistrement, section, colonnes, titre, texte }) {
  const pays = Object.keys(grilles).sort((a, b) => (a === "MA" ? -1 : b === "MA" ? 1 : a.localeCompare(b)));
  const montant = (v) => (v === "" ? null : Number(v));
  const modifier = (code, cle, v) => setGrilles((g) => ({ ...g, [code]: { ...g[code], [section]: { ...(g[code]?.[section] || {}), [cle]: montant(v) } } }));
  return (
    <div className={styles.chartCard}>
      <h3 className={styles.chartTitle}><Globe size={16} aria-hidden="true" /> {titre}</h3>
      <p style={{ margin: "4px 0 0", fontSize: ".8rem", color: "#64748b", maxWidth: 760 }}>
        {texte}
      </p>
      <div style={{ overflowX: "auto", marginTop: 12 }}>
        <table style={{ borderCollapse: "collapse", fontSize: ".82rem", minWidth: 760 }}>
          <thead>
            <tr>
              <th style={{ textAlign: "left", padding: "6px 8px" }}>Pays</th>
              {colonnes.map(([k, l]) => <th key={k} style={{ textAlign: "left", padding: "6px 8px" }}>{l}</th>)}
            </tr>
          </thead>
          <tbody>
            {pays.map((code) => {
              const g = grilles[code] || {};
              return (
                <tr key={code} style={{ borderTop: "1px solid #e2e8f0" }}>
                  <td style={{ padding: "6px 8px", fontWeight: 700 }}>{code} · {g.devise || "?"}</td>
                  {colonnes.map(([k, l]) => (
                    <td key={k} style={{ padding: "6px 8px", width: 110 }}>
                      <input aria-label={`${l} ${code}`} type="number" min="0" step="any" style={champ}
                        value={g[section]?.[k] ?? ""} onChange={(e) => modifier(code, k, e.target.value)} />
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <button className={styles.btnApprove} style={{ marginTop: 12 }} disabled={enregistrement} onClick={enregistrer}>
        {enregistrement ? "…" : "Enregistrer les grilles"}
      </button>
    </div>
  );
}

function GrillesPaysEditeur({ grilles, setGrilles, enregistrer, enregistrement }) {
  const [nouveauPays, setNouveauPays] = useState("");
  const [nouvelleDevise, setNouvelleDevise] = useState("");
  const pays = Object.keys(grilles).sort((a, b) => (a === "MA" ? -1 : b === "MA" ? 1 : a.localeCompare(b)));
  const montant = (v) => (v === "" ? null : Number(v));
  const modifier = (code, groupe, cle, v) => setGrilles((g) => ({ ...g, [code]: { ...g[code], [groupe]: { ...(g[code]?.[groupe] || {}), [cle]: montant(v) } } }));
  const ajouter = () => {
    const code = nouveauPays.trim().toUpperCase();
    const devise = nouvelleDevise.trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(code) || !/^[A-Z]{3}$/.test(devise) || grilles[code]) return;
    setGrilles((g) => ({ ...g, [code]: { devise, abonnements: {}, boosts: {}, options: {}, fidelite: {}, importAssist: {}, publicites: {}, fraisService: {}, fraisEstimationImport: {} } }));
    setNouveauPays(""); setNouvelleDevise("");
  };
  const retirer = (code) => setGrilles((g) => { const n = { ...g }; delete n[code]; return n; });
  return (
    <div className={styles.chartCard}>
      <h3 className={styles.chartTitle}><Star size={16} aria-hidden="true" /> Abonnements et mises en avant — grille par pays</h3>
      <p style={{ margin: "4px 0 0", fontSize: ".8rem", color: "#64748b", maxWidth: 760 }}>
        Chaque pays a ses prix, dans sa devise : ils sont affichés, commandés et réglés tels quels, sans conversion.
        Un pays sans grille prend celle d'un pays de même devise (Sénégal → Côte d'Ivoire), sinon celle du Maroc.
        Une case vide rend le palier indisponible dans ce pays.
      </p>
      <div style={{ overflowX: "auto", marginTop: 12 }}>
        <table style={{ borderCollapse: "collapse", fontSize: ".82rem", minWidth: 900 }}>
          <thead>
            <tr>
              <th style={{ textAlign: "left", padding: "6px 8px" }}>Pays</th>
              <th style={{ textAlign: "left", padding: "6px 8px" }}>Devise</th>
              {PALIERS_ABONNEMENT.map(([k, l]) => <th key={k} style={{ textAlign: "left", padding: "6px 8px" }}>{l} / mois</th>)}
              {PALIERS_BOOST.map(([k, l]) => <th key={k} style={{ textAlign: "left", padding: "6px 8px" }}>{l}</th>)}
              <th />
            </tr>
          </thead>
          <tbody>
            {pays.map((code) => {
              const g = grilles[code] || {};
              return (
                <tr key={code} style={{ borderTop: "1px solid #e2e8f0" }}>
                  <td style={{ padding: "6px 8px", fontWeight: 700 }}>{code}</td>
                  <td style={{ padding: "6px 8px", width: 80 }}>
                    <input aria-label={`Devise ${code}`} style={champ} value={g.devise || ""} maxLength={3}
                      onChange={(e) => setGrilles((x) => ({ ...x, [code]: { ...x[code], devise: e.target.value.toUpperCase() } }))} />
                  </td>
                  {PALIERS_ABONNEMENT.map(([k, l]) => (
                    <td key={k} style={{ padding: "6px 8px", width: 100 }}>
                      <input aria-label={`${l} ${code}`} type="number" min="0" step="any" style={champ}
                        value={g.abonnements?.[k] ?? ""} onChange={(e) => modifier(code, "abonnements", k, e.target.value)} />
                    </td>
                  ))}
                  {PALIERS_BOOST.map(([k, l]) => (
                    <td key={k} style={{ padding: "6px 8px", width: 100 }}>
                      <input aria-label={`${l} ${code}`} type="number" min="0" step="any" style={champ}
                        value={g.boosts?.[k] ?? ""} onChange={(e) => modifier(code, "boosts", k, e.target.value)} />
                    </td>
                  ))}
                  <td style={{ padding: "6px 8px" }}>
                    {code !== "MA" && (
                      <button type="button" className={styles.btnReject} onClick={() => retirer(code)} aria-label={`Retirer la grille ${code}`}>Retirer</button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "flex-end", marginTop: 12, flexWrap: "wrap" }}>
        <div>
          <label className={styles.uiLibelle}>Code pays (ex. SN)</label>
          <input style={{ ...champ, width: 90 }} maxLength={2} value={nouveauPays} onChange={(e) => setNouveauPays(e.target.value)} />
        </div>
        <div>
          <label className={styles.uiLibelle}>Devise (ex. XOF)</label>
          <input style={{ ...champ, width: 90 }} maxLength={3} value={nouvelleDevise} onChange={(e) => setNouvelleDevise(e.target.value)} />
        </div>
        <button type="button" className={styles.btnApprove} onClick={ajouter}>Ajouter un pays</button>
      </div>
      <button className={styles.btnApprove} style={{ marginTop: 12 }} disabled={enregistrement} onClick={enregistrer}>
        {enregistrement ? "…" : "Enregistrer les grilles"}
      </button>
    </div>
  );
}
