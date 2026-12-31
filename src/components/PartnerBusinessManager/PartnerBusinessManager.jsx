import Ico from "../Icone/Ico";
import { useEffect, useState } from "react";
import { api } from "../../utils/apiClient";
import { useToast } from "../../context/ToastContext";
import { useCurrency } from "../../context/CurrencyContext";
import { geocodeAddress } from "../../utils/geo";
import { Baby, Banknote, Building2, Car, Globe, IdCard, MapPin, Navigation, Phone, Plane, Route, Shield, Store, Truck, UserRound, Users } from "lucide-react";
import styles from "./PartnerBusinessManager.module.css";
import ModalitesPaiementPartenaire from "./ModalitesPaiementPartenaire";
import { useI18n } from "../../context/I18nContext";
import { libelleOu, nomPaysLangue } from "../../utils/localeLangue";
import { useOutils } from "../../hooks/useOutils";
import VerrouOutil from "../VerrouOutil/VerrouOutil.jsx";

// Booking Engine — Éligibilité (2026-09) — voir server/services/eligibilityEngine.js.
// Chaînes vides pour les champs numériques (pas 0/null) pour que les <input
// type="number"> restent vides tant que le partenaire n'a rien saisi, plutôt
// que d'afficher un "0" trompeur (0 an minimum de permis, par exemple).
// "" = pas de règle partenaire (tri-état, voir server/models/PartnerBusiness.js)
// — jamais true/false par défaut, pour qu'enregistrer une seule règle (ex.
// l'âge minimum) n'active pas silencieusement les autres exigences.
const EMPTY_RENTAL_POLICY = {
  minimumAge: "", minimumLicenseYears: "",
  identityDocumentRequired: "", drivingLicenseRequired: "",
  internationalLicenseRequired: "", depositRequired: "",
  maxDeliveryRadiusKm: "", deliveryFeeSameCity: "", deliverySameCityRadiusKm: "",
  additionalRequirements: "",
};

// Options supplémentaires que le partenaire peut proposer, refuser, ou tarifer
// à son prix. `offered` vide = aucune règle : l'option reste proposée au tarif
// global de la plateforme, c'est-à-dire le comportement antérieur. Voir
// server/services/rentalOptions.js, seule autorité sur le prix facturé.
//
// Les trois suppléments d'agence (2026-09-16) n'ont pas de tarif plateforme :
// ils n'apparaissent au client que si le partenaire les propose à son prix.
// `unit` : unité par défaut de l'option ; le partenaire peut la changer
// (siège enfant au forfait par location plutôt qu'au jour, par exemple).
const RENTAL_OPTIONS = [
  { id: "driver",           label: "Chauffeur privé",                          icon: <IdCard size={15} aria-hidden="true" />, unit: "day" },
  { id: "babySeat",         label: "Siège bébé",                                icon: <Baby size={15} aria-hidden="true" />,  unit: "day" },
  { id: "insurance",        label: "Assurance complémentaire",                  icon: <Shield size={15} aria-hidden="true" />, unit: "day" },
  { id: "gps",              label: "GPS",                                       icon: <Navigation size={15} aria-hidden="true" />, unit: "day" },
  { id: "additionalDriver", label: "Conducteur additionnel",                    icon: <Users size={15} aria-hidden="true" />, unit: "day",    partnerOnly: true },
  { id: "unlimitedMileage", label: "Kilométrage illimité",                      icon: <Route size={15} aria-hidden="true" />, unit: "day",    partnerOnly: true },
  { id: "airportDelivery",  label: "Remise / restitution en gare ou aéroport",  icon: <Plane size={15} aria-hidden="true" />,  unit: "rental", partnerOnly: true },
];

const UNIT_OPTIONS = [
  { value: "day",    label: "par jour" },
  { value: "rental", label: "par location (forfait)" },
];

const OFFERED_OPTIONS = [
  { value: "",  label: "Tarif plateforme" },
  { value: "1", label: "Je la propose" },
  { value: "0", label: "Je ne la propose pas" },
];

// Représente le tri-état (aucune règle / oui / non) dans un <select> — un
// simple checkbox ne peut pas représenter "aucune règle" distinctement de "non".
const TRISTATE_OPTIONS = [
  { value: "",  label: "Pas de règle" },
  { value: "1", label: "Oui, exigé" },
  { value: "0", label: "Non, pas exigé" },
];
const toTristateValue = (v) => v === true ? "1" : v === false ? "0" : "";
const fromTristateValue = (v) => v === "1" ? true : v === "0" ? false : null;

const EMPTY_FORM = { companyName: "", country: "", ville: "", adresse: "", contactNom: "", contactTel: "", isConcessionnaire: false, rentalPolicy: EMPTY_RENTAL_POLICY };

const PartnerBusinessManager = () => {
  const { t, lang } = useI18n();
  const { success, error } = useToast();
  const { COUNTRIES_CONFIG, symboleDe } = useCurrency();
  // Le Gratuit garde SA entreprise ; en gérer plusieurs ouvre au Pro
  // (découpage des formules, exploitant 31/12/2026).
  const outils = useOutils();

  const [businesses, setBusinesses] = useState([]);
  const [loading, setLoading]       = useState(true);
  const [showForm, setShowForm]     = useState(false);
  const [editingId, setEditingId]   = useState(null);
  const [form, setForm]             = useState(EMPTY_FORM);
  const [saving, setSaving]         = useState(false);
  const [modalitesId, setModalitesId] = useState(null); // entreprise dont les modalités de paiement sont ouvertes

  const load = async () => {
    try {
      const res = await api.get("/api/partner/businesses");
      setBusinesses(res.businesses || []);
    } catch (e) {
      error(e.message || t("ent.e.chargement"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
  };

  const openEdit = (b) => {
    setEditingId(b._id);
    setForm({
      companyName: b.companyName || "", country: b.country || "", ville: b.ville || "",
      adresse: b.adresse || "", contactNom: b.contactNom || "", contactTel: b.contactTel || "",
      isConcessionnaire: !!b.isConcessionnaire,
      rentalPolicy: {
        minimumAge:           b.rentalPolicy?.minimumAge ?? "",
        minimumLicenseYears:  b.rentalPolicy?.minimumLicenseYears ?? "",
        identityDocumentRequired:     toTristateValue(b.rentalPolicy?.identityDocumentRequired),
        drivingLicenseRequired:       toTristateValue(b.rentalPolicy?.drivingLicenseRequired),
        internationalLicenseRequired: toTristateValue(b.rentalPolicy?.internationalLicenseRequired),
        depositRequired:              toTristateValue(b.rentalPolicy?.depositRequired),
        maxDeliveryRadiusKm:  b.rentalPolicy?.maxDeliveryRadiusKm ?? "",
        deliveryFeeSameCity:      b.rentalPolicy?.deliveryFeeSameCity ?? "",
        deliverySameCityRadiusKm: b.rentalPolicy?.deliverySameCityRadiusKm ?? "",
        additionalRequirements: b.rentalPolicy?.additionalRequirements || "",
        // Devise dans laquelle les prix d'options sont enregistrés (lot 3b-2 :
        // celle du pays de l'entité ; absente = ancien format USD).
        prixDevise: b.rentalPolicy?.prixDevise || "USD",
        rentalOptions: Object.fromEntries(RENTAL_OPTIONS.map((o) => [o.id, {
          offered:     toTristateValue(b.rentalPolicy?.rentalOptions?.[o.id]?.offered),
          pricePerDay: b.rentalPolicy?.rentalOptions?.[o.id]?.pricePerDay ?? "",
          unit:        b.rentalPolicy?.rentalOptions?.[o.id]?.unit || o.unit,
        }])),
      },
    });
    setShowForm(true);
  };

  const setF  = (field, val) => setForm((p) => ({ ...p, [field]: val }));
  const setRP = (field, val) => setForm((p) => ({ ...p, rentalPolicy: { ...p.rentalPolicy, [field]: val } }));

  // Devise des prix d'options (lot 3b-2 — zéro conversion) : celle du pays
  // de l'entité ; des prix déjà enregistrés dans une autre devise restent
  // affichés dans la leur (le serveur les ramène à l'enregistrement).
  const deviseDuPaysForm = COUNTRIES_CONFIG.find((c) => c.code === form.country)?.currency || "MAD";
  const optionsTarifees = Object.values(form.rentalPolicy?.rentalOptions || {}).some((r) => r?.pricePerDay !== "" && r?.pricePerDay != null);
  const deviseOptions = optionsTarifees && form.rentalPolicy?.prixDevise ? form.rentalPolicy.prixDevise : deviseDuPaysForm;

  const handleSave = async () => {
    if (!form.companyName.trim() || !form.country || !form.ville.trim()) {
      error(t("ent.e.requis"));
      return;
    }
    setSaving(true);
    try {
      const coordonnees = form.adresse.trim()
        ? await geocodeAddress(`${form.adresse}, ${form.ville}`)
        : null;
      const rentalPolicy = {
        minimumAge:          form.rentalPolicy.minimumAge          === "" ? null : Number(form.rentalPolicy.minimumAge),
        minimumLicenseYears: form.rentalPolicy.minimumLicenseYears === "" ? null : Number(form.rentalPolicy.minimumLicenseYears),
        maxDeliveryRadiusKm: form.rentalPolicy.maxDeliveryRadiusKm === "" ? null : Number(form.rentalPolicy.maxDeliveryRadiusKm),
        deliveryFeeSameCity:      form.rentalPolicy.deliveryFeeSameCity      === "" ? null : Number(form.rentalPolicy.deliveryFeeSameCity),
        deliverySameCityRadiusKm: form.rentalPolicy.deliverySameCityRadiusKm === "" ? null : Number(form.rentalPolicy.deliverySameCityRadiusKm),
        additionalRequirements: form.rentalPolicy.additionalRequirements.trim() || null,
        identityDocumentRequired:     fromTristateValue(form.rentalPolicy.identityDocumentRequired),
        drivingLicenseRequired:       fromTristateValue(form.rentalPolicy.drivingLicenseRequired),
        internationalLicenseRequired: fromTristateValue(form.rentalPolicy.internationalLicenseRequired),
        depositRequired:              fromTristateValue(form.rentalPolicy.depositRequired),
        // Devise de saisie des prix d'options : le serveur les ramène dans la
        // devise du pays de l'entité (zéro conversion si c'est déjà elle).
        prixDevise: deviseOptions,
        rentalOptions: Object.fromEntries(RENTAL_OPTIONS.map((o) => {
          const saisie = form.rentalPolicy.rentalOptions?.[o.id] || {};
          return [o.id, {
            offered:     fromTristateValue(saisie.offered),
            pricePerDay: saisie.pricePerDay === "" || saisie.pricePerDay == null
              ? null : Number(saisie.pricePerDay),
            unit: saisie.unit || o.unit,
          }];
        })),
      };
      const payload = { ...form, rentalPolicy, coordonnees: coordonnees || undefined };

      if (editingId) {
        await api.patch(`/api/partner/businesses/${editingId}`, payload);
        success(t("ent.ok.maj"));
      } else {
        await api.post("/api/partner/businesses", payload);
        success(t("ent.ok.ajout"));
      }
      setShowForm(false);
      await load();
    } catch (e) {
      error(e.message || t("ent.e.enregistrement"));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (b) => {
    if (!window.confirm(t("ent.confirmer", { nom: b.companyName }))) return;
    try {
      await api.delete(`/api/partner/businesses/${b._id}`);
      success(t("ent.ok.suppr"));
      await load();
    } catch (e) {
      error(e.message || t("ent.e.suppression"));
    }
  };

  const handleSetDefault = async (b) => {
    try {
      await api.patch(`/api/partner/businesses/${b._id}/default`);
      await load();
    } catch (e) {
      error(e.message || t("ent.e.maj"));
    }
  };

  const flagFor = (code) => COUNTRIES_CONFIG.find((c) => c.code === code)?.flag || "";
  const nameFor = (code) => nomPaysLangue(code, lang, COUNTRIES_CONFIG.find((c) => c.code === code)?.name || code);

  if (loading) return <div className={styles.wrap}><p className={styles.hint}>{t("ent.chargement")}</p></div>;

  return (
    <div className={styles.wrap}>
      <div className={styles.header}>
        <div>
          <h2 className={styles.title}><Building2 size={15} aria-hidden="true" /> {t("ent.titre")}</h2>
          <p className={styles.hint}>
            {t("ent.intro")}
          </p>
        </div>
        {!(businesses.length >= 1 && outils.ferme("multiEntreprises")) && (
          <button className={styles.addBtn} onClick={openCreate}>{t("ent.ajouter")}</button>
        )}
      </div>
      {businesses.length >= 1 && (
        <VerrouOutil outils={outils} feature="multiEntreprises" nom={t("vrp.entreprises.nom")} lecture={t("vrp.entreprises.lecture")} />
      )}

      {businesses.length === 0 && !showForm && (
        <div className={styles.empty}>
          <p>{t("ent.aucune")}</p>
          <button className={styles.addBtn} onClick={openCreate}>{t("ent.premiere")}</button>
        </div>
      )}

      <div className={styles.grid}>
        {businesses.map((b) => (
          <div key={b._id} className={styles.card}>
            {b.isDefault && <span className={styles.defaultBadge}>{t("ent.parDefaut")}</span>}
            {b.isConcessionnaire && <span className={styles.defaultBadge} style={{ background: "#eef1f8", color: "#0f1b3f" }}><Store size={15} aria-hidden="true" /> {t("ent.concessionnaire")}</span>}
            <h3 className={styles.cardTitle}>{b.companyName}</h3>
            <p className={styles.cardLine}>{flagFor(b.country)} {nameFor(b.country)}</p>
            <p className={styles.cardLine}><MapPin size={15} aria-hidden="true" /> {b.ville}{b.adresse ? `, ${b.adresse}` : ""}</p>
            {b.contactNom && <p className={styles.cardLine}><UserRound size={15} aria-hidden="true" /> {b.contactNom}</p>}
            {b.contactTel && <p className={styles.cardLine}><Phone size={15} aria-hidden="true" /> {b.contactTel}</p>}
            {b.rentalPolicy?.minimumAge && <p className={styles.cardLine}><Shield size={15} aria-hidden="true" /> {t("ent.ageMin", { n: b.rentalPolicy.minimumAge })}</p>}
            <div className={styles.cardActions}>
              {!b.isDefault && (
                <button className={styles.linkBtn} onClick={() => handleSetDefault(b)}>{t("ent.definirDefaut")}</button>
              )}
              <button className={styles.linkBtn} onClick={() => openEdit(b)}>{t("ent.modifier")}</button>
              <button className={styles.linkBtn} aria-expanded={modalitesId === b._id}
                onClick={() => setModalitesId((id) => (id === b._id ? null : b._id))}>{t("ent.modalites")}</button>
              <button className={styles.linkBtnDanger} onClick={() => handleDelete(b)}>{t("ent.supprimer")}</button>
            </div>
          </div>
        ))}
      </div>

      {modalitesId && businesses.some((b) => b._id === modalitesId) && (
        <ModalitesPaiementPartenaire business={businesses.find((b) => b._id === modalitesId)} onEnregistre={load} />
      )}

      {showForm && (
        <div className={styles.formCard}>
          <h3 className={styles.cardTitle}>{editingId ? t("ent.f.modifier") : t("ent.f.nouvelle")}</h3>
          <div className={styles.formGrid}>
            <div className={styles.field}>
              <label>{t("ent.f.nom")}</label>
              <input value={form.companyName} onChange={(e) => setF("companyName", e.target.value)} placeholder={t("ent.f.nomEx")} />
            </div>
            <div className={styles.field}>
              <label>{t("ent.f.pays")}</label>
              <select value={form.country} onChange={(e) => setF("country", e.target.value)}>
                <option value="">{t("ent.f.choisirPays")}</option>
                {COUNTRIES_CONFIG.map((c) => <option key={c.code} value={c.code}>{c.flag} {nomPaysLangue(c.code, lang, c.name)}</option>)}
              </select>
            </div>
            <div className={styles.field}>
              <label>{t("ent.f.ville")}</label>
              <input value={form.ville} onChange={(e) => setF("ville", e.target.value)} placeholder={t("ent.f.villeEx")} />
            </div>
            <div className={`${styles.field} ${styles.colSpan2}`}>
              <label>{t("ent.f.adresse")}</label>
              <input value={form.adresse} onChange={(e) => setF("adresse", e.target.value)} placeholder={t("ent.f.adresseEx")} />
            </div>
            <div className={styles.field}>
              <label>{t("ent.f.contactNom")}</label>
              <input value={form.contactNom} onChange={(e) => setF("contactNom", e.target.value)} />
            </div>
            <div className={styles.field}>
              <label>{t("ent.f.contactTel")}</label>
              <input value={form.contactTel} onChange={(e) => setF("contactTel", e.target.value)} placeholder="+212 6 00 00 00 00" />
            </div>
            <div className={`${styles.field} ${styles.colSpan2}`}>
              <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                <input type="checkbox" checked={form.isConcessionnaire} onChange={(e) => setF("isConcessionnaire", e.target.checked)} />
                <Store size={15} aria-hidden="true" /> {t("ent.f.estConcession")}
              </label>
            </div>
          </div>

          {/* Booking Engine — Éligibilité (2026-09) : politique de location par
              défaut de cette entité, appliquée en plus des réglages propres à
              chaque véhicule (voir server/services/eligibilityEngine.js).
              Laisser un champ vide = pas de règle partenaire pour ce critère. */}
          <h3 className={styles.cardTitle} style={{ marginTop: 24 }}><Shield size={15} aria-hidden="true" /> {t("ent.f.politique")}</h3>
          <p className={styles.hint}>
            {t("ent.f.politiqueAide")}
          </p>
          <div className={styles.formGrid}>
            <div className={styles.field}>
              <label>{t("ent.f.ageMin")}</label>
              <input type="number" min="18" value={form.rentalPolicy.minimumAge}
                onChange={(e) => setRP("minimumAge", e.target.value)} placeholder={t("ent.f.ageEx")} />
            </div>
            <div className={styles.field}>
              <label>{t("ent.f.anciennete")}</label>
              <input type="number" min="0" value={form.rentalPolicy.minimumLicenseYears}
                onChange={(e) => setRP("minimumLicenseYears", e.target.value)} placeholder={t("ent.f.ancienneteEx")} />
            </div>
            <div className={styles.field}>
              <label>{t("ent.f.rayonMax")}</label>
              <input type="number" min="0" value={form.rentalPolicy.maxDeliveryRadiusKm}
                onChange={(e) => setRP("maxDeliveryRadiusKm", e.target.value)} placeholder={t("ent.f.illimite")} />
            </div>
            <div className={styles.field}>
              <label><Truck size={15} aria-hidden="true" /> {t("ent.f.fraisVille")}</label>
              <input type="number" min="0" value={form.rentalPolicy.deliveryFeeSameCity}
                onChange={(e) => setRP("deliveryFeeSameCity", e.target.value)}
                placeholder={t("ent.f.fraisEx")} />
              <span className={styles.hint} style={{ margin: "4px 0 0" }}>
                {t("ent.f.fraisAide")}
              </span>
            </div>
            <div className={styles.field}>
              <label>{t("ent.f.rayonVille")}</label>
              <input type="number" min="0" value={form.rentalPolicy.deliverySameCityRadiusKm}
                onChange={(e) => setRP("deliverySameCityRadiusKm", e.target.value)} placeholder="15" />
              <span className={styles.hint} style={{ margin: "4px 0 0" }}>
                {t("ent.f.auDela")}
              </span>
            </div>
            <div className={styles.field}>
              <label><IdCard size={15} aria-hidden="true" /> {t("ent.f.identite")}</label>
              <select value={form.rentalPolicy.identityDocumentRequired} onChange={(e) => setRP("identityDocumentRequired", e.target.value)}>
                {TRISTATE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{libelleOu(t, `ent.tri.${o.value || "vide"}`, o.label)}</option>)}
              </select>
            </div>
            <div className={styles.field}>
              <label><Car size={15} aria-hidden="true" /> {t("ent.f.permis")}</label>
              <select value={form.rentalPolicy.drivingLicenseRequired} onChange={(e) => setRP("drivingLicenseRequired", e.target.value)}>
                {TRISTATE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{libelleOu(t, `ent.tri.${o.value || "vide"}`, o.label)}</option>)}
              </select>
            </div>
            <div className={styles.field}>
              <label><Globe size={15} aria-hidden="true" /> {t("ent.f.permisIntl")}</label>
              <select value={form.rentalPolicy.internationalLicenseRequired} onChange={(e) => setRP("internationalLicenseRequired", e.target.value)}>
                {TRISTATE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{libelleOu(t, `ent.tri.${o.value || "vide"}`, o.label)}</option>)}
              </select>
            </div>
            <div className={styles.field}>
              <label><Banknote size={15} aria-hidden="true" /> {t("ent.f.caution")}</label>
              <select value={form.rentalPolicy.depositRequired} onChange={(e) => setRP("depositRequired", e.target.value)}>
                {TRISTATE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{libelleOu(t, `ent.tri.${o.value || "vide"}`, o.label)}</option>)}
              </select>
            </div>
            <div className={`${styles.field} ${styles.colSpan2}`}>
              <label>{t("ent.f.exigences")}</label>
              <input value={form.rentalPolicy.additionalRequirements}
                onChange={(e) => setRP("additionalRequirements", e.target.value)}
                placeholder={t("ent.f.exigencesEx")} />
            </div>

            {/* Options supplémentaires — jusqu'ici imposées par la plateforme,
                identiques pour tout le monde et à son tarif. Un partenaire qui
                ne fournit pas de chauffeur voyait quand même l'option cochable
                par le client : le désaccord se découvrait à la remise des clés. */}
            <div className={`${styles.field} ${styles.colSpan2}`}>
              <label>{t("ent.f.options")}</label>
              <p style={{ margin: "0 0 8px", fontSize: ".78rem", color: "#64748b", lineHeight: 1.5 }}>
                {t("ent.f.optionsAide")}
              </p>
              {RENTAL_OPTIONS.map((o) => {
                const saisie = form.rentalPolicy.rentalOptions?.[o.id] || { offered: "", pricePerDay: "", unit: o.unit };
                const setOpt = (champ, val) => setRP("rentalOptions", {
                  ...form.rentalPolicy.rentalOptions,
                  [o.id]: { ...saisie, [champ]: val },
                });
                return (
                  <div key={o.id} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8, flexWrap: "wrap" }}>
                    <span style={{ minWidth: 190, fontSize: ".85rem" }}><Ico e={o.icon} /> {libelleOu(t, `ent.opt.${o.id}`, o.label)}</span>
                    <select value={saisie.offered} onChange={(e) => setOpt("offered", e.target.value)}>
                      {OFFERED_OPTIONS.map((x) => (
                        <option key={x.value} value={x.value}>
                          {o.partnerOnly && x.value === "" ? t("ent.offre.nonProposee") : libelleOu(t, `ent.offre.${x.value || "vide"}`, x.label)}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number" inputMode="decimal" min="0" step="any"
                      style={{ maxWidth: 140 }}
                      value={saisie.pricePerDay ?? ""}
                      onChange={(e) => setOpt("pricePerDay", e.target.value === "" ? "" : Number(e.target.value))}
                      placeholder={t("ent.prix", { d: symboleDe(deviseOptions) })}
                      aria-label={t("ent.prixOption", { d: symboleDe(deviseOptions) })}
                      disabled={saisie.offered === "0"}
                    />
                    <select value={saisie.unit || o.unit} onChange={(e) => setOpt("unit", e.target.value)} disabled={saisie.offered === "0"}>
                      {UNIT_OPTIONS.map((x) => <option key={x.value} value={x.value}>{libelleOu(t, `ent.unite.${x.value}`, x.label)}</option>)}
                    </select>
                  </div>
                );
              })}
            </div>
          </div>

          <div className={styles.formActions}>
            <button className={styles.cancelBtn} onClick={() => setShowForm(false)} disabled={saving}>{t("ent.annuler")}</button>
            <button className={styles.saveBtn} onClick={handleSave} disabled={saving}>
              {saving ? t("ent.enregistrement") : t("ent.enregistrer")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default PartnerBusinessManager;
