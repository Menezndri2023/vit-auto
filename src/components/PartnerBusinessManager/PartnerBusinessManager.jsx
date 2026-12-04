import Ico from "../Icone/Ico";
import { useEffect, useState } from "react";
import { api } from "../../utils/apiClient";
import { useToast } from "../../context/ToastContext";
import { useCurrency } from "../../context/CurrencyContext";
import { geocodeAddress } from "../../utils/geo";
import { Baby, Banknote, Building2, Car, Globe, IdCard, MapPin, Navigation, Phone, Plane, Route, Shield, Store, Truck, UserRound, Users } from "lucide-react";
import styles from "./PartnerBusinessManager.module.css";
import ModalitesPaiementPartenaire from "./ModalitesPaiementPartenaire";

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
  const { success, error } = useToast();
  const { COUNTRIES_CONFIG, symboleDe } = useCurrency();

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
      error(e.message || "Erreur de chargement des entreprises.");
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
      error("Nom de l'entreprise, pays et ville sont requis.");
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
        success("Entreprise mise à jour.");
      } else {
        await api.post("/api/partner/businesses", payload);
        success("Entreprise ajoutée.");
      }
      setShowForm(false);
      await load();
    } catch (e) {
      error(e.message || "Erreur lors de l'enregistrement.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (b) => {
    if (!window.confirm(`Supprimer "${b.companyName}" ? Les annonces déjà publiées sous cette entreprise resteront en ligne.`)) return;
    try {
      await api.delete(`/api/partner/businesses/${b._id}`);
      success("Entreprise supprimée.");
      await load();
    } catch (e) {
      error(e.message || "Erreur lors de la suppression.");
    }
  };

  const handleSetDefault = async (b) => {
    try {
      await api.patch(`/api/partner/businesses/${b._id}/default`);
      await load();
    } catch (e) {
      error(e.message || "Erreur lors de la mise à jour.");
    }
  };

  const flagFor = (code) => COUNTRIES_CONFIG.find((c) => c.code === code)?.flag || "";
  const nameFor = (code) => COUNTRIES_CONFIG.find((c) => c.code === code)?.name || code;

  if (loading) return <div className={styles.wrap}><p className={styles.hint}>Chargement…</p></div>;

  return (
    <div className={styles.wrap}>
      <div className={styles.header}>
        <div>
          <h2 className={styles.title}><Building2 size={15} aria-hidden="true" /> Mes entreprises</h2>
          <p className={styles.hint}>
            Gérez plusieurs entreprises domiciliées à des endroits différents — choisissez celle concernée
            lorsque vous publiez un véhicule, pour que son pays/ville/adresse soient corrects automatiquement.
          </p>
        </div>
        <button className={styles.addBtn} onClick={openCreate}>+ Ajouter une entreprise</button>
      </div>

      {businesses.length === 0 && !showForm && (
        <div className={styles.empty}>
          <p>Aucune entreprise enregistrée pour l'instant.</p>
          <button className={styles.addBtn} onClick={openCreate}>+ Ajouter ma première entreprise</button>
        </div>
      )}

      <div className={styles.grid}>
        {businesses.map((b) => (
          <div key={b._id} className={styles.card}>
            {b.isDefault && <span className={styles.defaultBadge}>Par défaut</span>}
            {b.isConcessionnaire && <span className={styles.defaultBadge} style={{ background: "#eef1f8", color: "#0f1b3f" }}><Store size={15} aria-hidden="true" /> Concessionnaire</span>}
            <h3 className={styles.cardTitle}>{b.companyName}</h3>
            <p className={styles.cardLine}>{flagFor(b.country)} {nameFor(b.country)}</p>
            <p className={styles.cardLine}><MapPin size={15} aria-hidden="true" /> {b.ville}{b.adresse ? `, ${b.adresse}` : ""}</p>
            {b.contactNom && <p className={styles.cardLine}><UserRound size={15} aria-hidden="true" /> {b.contactNom}</p>}
            {b.contactTel && <p className={styles.cardLine}><Phone size={15} aria-hidden="true" /> {b.contactTel}</p>}
            {b.rentalPolicy?.minimumAge && <p className={styles.cardLine}><Shield size={15} aria-hidden="true" /> Âge min. {b.rentalPolicy.minimumAge} ans</p>}
            <div className={styles.cardActions}>
              {!b.isDefault && (
                <button className={styles.linkBtn} onClick={() => handleSetDefault(b)}>Définir par défaut</button>
              )}
              <button className={styles.linkBtn} onClick={() => openEdit(b)}>Modifier</button>
              <button className={styles.linkBtn} aria-expanded={modalitesId === b._id}
                onClick={() => setModalitesId((id) => (id === b._id ? null : b._id))}>Modalités de paiement</button>
              <button className={styles.linkBtnDanger} onClick={() => handleDelete(b)}>Supprimer</button>
            </div>
          </div>
        ))}
      </div>

      {modalitesId && businesses.some((b) => b._id === modalitesId) && (
        <ModalitesPaiementPartenaire business={businesses.find((b) => b._id === modalitesId)} onEnregistre={load} />
      )}

      {showForm && (
        <div className={styles.formCard}>
          <h3 className={styles.cardTitle}>{editingId ? "Modifier l'entreprise" : "Nouvelle entreprise"}</h3>
          <div className={styles.formGrid}>
            <div className={styles.field}>
              <label>Nom de l'entreprise *</label>
              <input value={form.companyName} onChange={(e) => setF("companyName", e.target.value)} placeholder="Ex : Transport Elite SARL" />
            </div>
            <div className={styles.field}>
              <label>Pays *</label>
              <select value={form.country} onChange={(e) => setF("country", e.target.value)}>
                <option value="">Choisir un pays</option>
                {COUNTRIES_CONFIG.map((c) => <option key={c.code} value={c.code}>{c.flag} {c.name}</option>)}
              </select>
            </div>
            <div className={styles.field}>
              <label>Ville *</label>
              <input value={form.ville} onChange={(e) => setF("ville", e.target.value)} placeholder="Ex : Casablanca, Rabat, Tanger..." />
            </div>
            <div className={`${styles.field} ${styles.colSpan2}`}>
              <label>Adresse</label>
              <input value={form.adresse} onChange={(e) => setF("adresse", e.target.value)} placeholder="Ex : 12 boulevard d'Anfa, Casablanca" />
            </div>
            <div className={styles.field}>
              <label>Contact — nom</label>
              <input value={form.contactNom} onChange={(e) => setF("contactNom", e.target.value)} />
            </div>
            <div className={styles.field}>
              <label>Contact — téléphone</label>
              <input value={form.contactTel} onChange={(e) => setF("contactTel", e.target.value)} placeholder="+212 6 00 00 00 00" />
            </div>
            <div className={`${styles.field} ${styles.colSpan2}`}>
              <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                <input type="checkbox" checked={form.isConcessionnaire} onChange={(e) => setF("isConcessionnaire", e.target.checked)} />
                <Store size={15} aria-hidden="true" /> Cette entité est un concessionnaire (affiché comme badge sur ses annonces)
              </label>
            </div>
          </div>

          {/* Booking Engine — Éligibilité (2026-09) : politique de location par
              défaut de cette entité, appliquée en plus des réglages propres à
              chaque véhicule (voir server/services/eligibilityEngine.js).
              Laisser un champ vide = pas de règle partenaire pour ce critère. */}
          <h3 className={styles.cardTitle} style={{ marginTop: 24 }}><Shield size={15} aria-hidden="true" /> Politique de location</h3>
          <p className={styles.hint}>
            Ces règles s'appliquent par défaut à toutes les réservations sur les véhicules de cette entité,
            en plus des réglages propres à chaque annonce. Laissez un champ vide pour ne poser aucune exigence.
          </p>
          <div className={styles.formGrid}>
            <div className={styles.field}>
              <label>Âge minimum du client</label>
              <input type="number" min="18" value={form.rentalPolicy.minimumAge}
                onChange={(e) => setRP("minimumAge", e.target.value)} placeholder="Ex : 23" />
            </div>
            <div className={styles.field}>
              <label>Ancienneté minimale du permis (années)</label>
              <input type="number" min="0" value={form.rentalPolicy.minimumLicenseYears}
                onChange={(e) => setRP("minimumLicenseYears", e.target.value)} placeholder="Ex : 2" />
            </div>
            <div className={styles.field}>
              <label>Rayon de livraison maximum (km)</label>
              <input type="number" min="0" value={form.rentalPolicy.maxDeliveryRadiusKm}
                onChange={(e) => setRP("maxDeliveryRadiusKm", e.target.value)} placeholder="Illimité" />
            </div>
            <div className={styles.field}>
              <label><Truck size={15} aria-hidden="true" /> Frais de livraison — même ville</label>
              <input type="number" min="0" value={form.rentalPolicy.deliveryFeeSameCity}
                onChange={(e) => setRP("deliveryFeeSameCity", e.target.value)}
                placeholder="Suggestion : 100 à 150 (votre devise locale)" />
              <span className={styles.hint} style={{ margin: "4px 0 0" }}>
                Tarif fixe si la livraison reste dans le rayon ci-dessous. Vide = tarif standard VIT AUTO au kilomètre.
              </span>
            </div>
            <div className={styles.field}>
              <label>Rayon "même ville" (km)</label>
              <input type="number" min="0" value={form.rentalPolicy.deliverySameCityRadiusKm}
                onChange={(e) => setRP("deliverySameCityRadiusKm", e.target.value)} placeholder="15" />
              <span className={styles.hint} style={{ margin: "4px 0 0" }}>
                Au-delà, le tarif au kilomètre standard s'applique.
              </span>
            </div>
            <div className={styles.field}>
              <label><IdCard size={15} aria-hidden="true" /> Pièce d'identité vérifiée</label>
              <select value={form.rentalPolicy.identityDocumentRequired} onChange={(e) => setRP("identityDocumentRequired", e.target.value)}>
                {TRISTATE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
            <div className={styles.field}>
              <label><Car size={15} aria-hidden="true" /> Permis de conduire vérifié</label>
              <select value={form.rentalPolicy.drivingLicenseRequired} onChange={(e) => setRP("drivingLicenseRequired", e.target.value)}>
                {TRISTATE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
            <div className={styles.field}>
              <label><Globe size={15} aria-hidden="true" /> Permis international (clients étrangers)</label>
              <select value={form.rentalPolicy.internationalLicenseRequired} onChange={(e) => setRP("internationalLicenseRequired", e.target.value)}>
                {TRISTATE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
            <div className={styles.field}>
              <label><Banknote size={15} aria-hidden="true" /> Caution exigée par défaut</label>
              <select value={form.rentalPolicy.depositRequired} onChange={(e) => setRP("depositRequired", e.target.value)}>
                {TRISTATE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
            <div className={`${styles.field} ${styles.colSpan2}`}>
              <label>Exigences complémentaires (affichées au client)</label>
              <input value={form.rentalPolicy.additionalRequirements}
                onChange={(e) => setRP("additionalRequirements", e.target.value)}
                placeholder="Ex : carte bancaire au nom du conducteur requise" />
            </div>

            {/* Options supplémentaires — jusqu'ici imposées par la plateforme,
                identiques pour tout le monde et à son tarif. Un partenaire qui
                ne fournit pas de chauffeur voyait quand même l'option cochable
                par le client : le désaccord se découvrait à la remise des clés. */}
            <div className={`${styles.field} ${styles.colSpan2}`}>
              <label>Options supplémentaires proposées</label>
              <p style={{ margin: "0 0 8px", fontSize: ".78rem", color: "#64748b", lineHeight: 1.5 }}>
                Laissez « Tarif plateforme » si vous n'avez pas de règle particulière.
                Un prix vide applique le tarif de la plateforme. Toutes ces options restent au choix du client.
                Les suppléments d'agence (conducteur additionnel, kilométrage illimité, remise en gare ou aéroport)
                n'ont pas de tarif plateforme : ils ne sont proposés que si vous les tarifez.
              </p>
              {RENTAL_OPTIONS.map((o) => {
                const saisie = form.rentalPolicy.rentalOptions?.[o.id] || { offered: "", pricePerDay: "", unit: o.unit };
                const setOpt = (champ, val) => setRP("rentalOptions", {
                  ...form.rentalPolicy.rentalOptions,
                  [o.id]: { ...saisie, [champ]: val },
                });
                return (
                  <div key={o.id} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8, flexWrap: "wrap" }}>
                    <span style={{ minWidth: 190, fontSize: ".85rem" }}><Ico e={o.icon} /> {o.label}</span>
                    <select value={saisie.offered} onChange={(e) => setOpt("offered", e.target.value)}>
                      {OFFERED_OPTIONS.map((x) => (
                        <option key={x.value} value={x.value}>
                          {o.partnerOnly && x.value === "" ? "Non proposée" : x.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number" inputMode="decimal" min="0" step="any"
                      style={{ maxWidth: 140 }}
                      value={saisie.pricePerDay ?? ""}
                      onChange={(e) => setOpt("pricePerDay", e.target.value === "" ? "" : Number(e.target.value))}
                      placeholder={`Prix (${symboleDe(deviseOptions)})`}
                      aria-label={`Prix de l'option (${symboleDe(deviseOptions)})`}
                      disabled={saisie.offered === "0"}
                    />
                    <select value={saisie.unit || o.unit} onChange={(e) => setOpt("unit", e.target.value)} disabled={saisie.offered === "0"}>
                      {UNIT_OPTIONS.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
                    </select>
                  </div>
                );
              })}
            </div>
          </div>

          <div className={styles.formActions}>
            <button className={styles.cancelBtn} onClick={() => setShowForm(false)} disabled={saving}>Annuler</button>
            <button className={styles.saveBtn} onClick={handleSave} disabled={saving}>
              {saving ? "Enregistrement..." : "Enregistrer"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default PartnerBusinessManager;
