import Ico from "../components/Icone/Ico";
import { useState, useEffect, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { COUNTRIES_ALL, CAR_MAKES, getCountryFlag } from "../data/autocomplete";
import PriceTag from "../components/PriceTag/PriceTag";
import styles from "./IEListings.module.css";
import ieModalStyles from "./ImportExport.module.css";
import { useDocumentMeta } from "../hooks/useDocumentMeta";
import { optimizedImageUrl } from "../utils/imageOptim";
import { useI18n } from "../context/I18nContext";
import { BadgeSponsorise } from "../components/MiseEnAvant/MiseEnAvantModal";

const BADGE_CFG = {
  silver:   { label: "Silver",   icon: "🥈" },
  gold:     { label: "Gold",     icon: "🥇" },
  platinum: { label: "Platinum", icon: "💎" },
  none:     { label: "",         icon: "" },
};

// Les libellés de carburant sont traduits à l'affichage (clés fuel.*) ; la
// VALEUR stockée reste le code (essence, diesel…), jamais le libellé.
const FUEL_CODES = ["essence", "diesel", "hybride", "hybride_rechargeable", "electrique", "gpl", "autre"];

// ── Modal de demande rapide ────────────────────────────────────────────────
function QuickRequestModal({ listing, onClose }) {
  const { t } = useI18n();
  const { token } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    firstName: "", lastName: "", email: "", phone: "",
    serviceType: "import", pack: "Silver",
    sourceCountry: listing?.sourceCountry || "",
    destCountry: "", vehicleType: listing?.bodyType || "",
    vehicleMake: listing?.make || "", vehicleModel: listing?.model || "",
    budget: listing?.price || "",
    message: `Je suis intéressé(e) par l'annonce : ${listing?.title || ""}`,
  });
  const [sending, setSending] = useState(false);
  const [done, setDone]       = useState(false);
  const [error, setError]     = useState(null);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e) => {
    e.preventDefault();
    if (!form.firstName || !form.lastName || !form.email) return;
    // Tout service exige un compte (règle de l'exploitant, 2026-09-14).
    if (!token) { navigate("/login", { state: { from: { pathname: window.location.pathname + window.location.search } } }); return; }
    setSending(true); setError(null);
    try {
      const res = await fetch("/api/import-export/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ...form, budget: form.budget ? Number(form.budget) : undefined }),
      });
      if (!res.ok) { const d = await res.json(); throw new Error(d.message); }
      setDone(true);
    } catch (err) { setError(err.message); }
    finally { setSending(false); }
  };

  return (
    <div className={ieModalStyles.modalOverlay} onClick={onClose}>
      <div className={ieModalStyles.modalBox} onClick={(e) => e.stopPropagation()}>
        <button className={ieModalStyles.modalClose} onClick={onClose}>✕</button>
        {done ? (
          <div className={ieModalStyles.modalSuccess}>
            <div className={ieModalStyles.modalSuccessIcon}><Ico e="✅" /></div>
            <h3>{t("ie.sent")}</h3>
            <p>{t("ie.sentDesc")} <strong>{form.email}</strong>.</p>
            <button className={ieModalStyles.primaryBtn} onClick={onClose}>{t("ie.close")}</button>
          </div>
        ) : (
          <>
            <div className={ieModalStyles.modalHeader}>
              <span className={ieModalStyles.modalBadge}>{t("iel.contactBadge")}</span>
              <h2>{listing?.title}</h2>
              <p>{t("ie.formIntroShort")}</p>
            </div>
            <form onSubmit={submit} className={ieModalStyles.requestForm} autoComplete="on">
              <datalist id="qr-countries">{COUNTRIES_ALL.map((c) => <option key={c} value={c} />)}</datalist>
              <div className={ieModalStyles.formRow}>
                <label><span>{t("ie.firstName")}</span><input autoComplete="given-name" value={form.firstName} onChange={(e) => set("firstName", e.target.value)} placeholder="Jean" required /></label>
                <label><span>{t("ie.lastName")}</span><input autoComplete="family-name" value={form.lastName} onChange={(e) => set("lastName", e.target.value)} placeholder="Dupont" required /></label>
              </div>
              <div className={ieModalStyles.formRow}>
                <label><span>{t("ie.email")}</span><input type="email" autoComplete="email" value={form.email} onChange={(e) => set("email", e.target.value)} placeholder="vous@exemple.com" required /></label>
                <label><span>{t("ie.phone")}</span><input type="tel" autoComplete="tel" value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="+212 6 00 00 00 00" /></label>
              </div>
              <div className={ieModalStyles.formRow}>
                <label className={ieModalStyles.formFull}>
                  <span>{t("iel.destCountry")}</span>
                  <input list="qr-countries" value={form.destCountry} onChange={(e) => set("destCountry", e.target.value)} placeholder={t("ie.countryPh")} />
                </label>
              </div>
              <label className={ieModalStyles.formFull}>
                <span>{t("iel.message")}</span>
                <textarea rows={3} value={form.message} onChange={(e) => set("message", e.target.value)} />
              </label>
              {error && <p className={ieModalStyles.formError}><Ico e="❌" /> {error}</p>}
              <button type="submit" className={ieModalStyles.primaryBtn} disabled={sending}>
                {sending ? t("iel.sending") : t("iel.submit")}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

// ── Carte annonce ──────────────────────────────────────────────────────────
function ListingCard({ l }) {
  const { t } = useI18n();
  const badge = BADGE_CFG[l.importerProfile?.badgeLevel || "none"];
  return (
    <div className={styles.card}>
      <Link to={`/import-export/listings/${l._id}`} className={styles.cardImgLink}>
        <div className={styles.cardImg}>
          {l.mainPhoto
            ? <img src={optimizedImageUrl(l.mainPhoto, { width: 640 })} alt={l.title} loading="lazy" decoding="async" />
            : <div className={styles.cardImgFallback}><Ico e="🚗" /></div>
          }
          <div className={styles.cardOrigin}>{getCountryFlag(l.sourceCountry)} {l.sourceCountry}</div>
          <div className={styles.cardTypeBadge}><Ico e="🌍" /> {t("iel.typeBadge")}</div>
          {l.incoterm && (
            <div className={styles.cardIncoterm}><Ico e="📦" /> {l.incoterm}</div>
          )}
          {badge.icon && (
            <div className={styles.cardBadge}><Ico e={badge.icon} /> {badge.label}</div>
          )}
          {(l.photosCount ?? l.photos?.length ?? 0) > 1 && (
            <div className={styles.cardPhotoCount}><Ico e="📷" /> {l.photosCount ?? l.photos.length}</div>
          )}
          {l.inspectionReport && (
            <div className={styles.cardInspected}>{t("iel.inspected")}</div>
          )}
        </div>
      </Link>
      {l.sponsorise && <div style={{ padding: "8px 12px 0" }}><BadgeSponsorise /></div>}

      <div className={styles.cardBody}>
        <Link to={`/import-export/listings/${l._id}`} className={styles.cardTitleLink}>
          <p className={styles.cardTitle}>{l.title}</p>
        </Link>
        <span className={styles.cardMeta}>
          {l.make} {l.model} {l.year} · {FUEL_CODES.includes(l.fuelType) ? t(`fuel.${l.fuelType}`) : l.fuelType} · {l.condition === "neuf" ? t("iel.condNew") : l.condition === "occasion" ? t("iel.condUsed") : t("iel.refurbished")}
        </span>

        {l.availableIn?.length > 0 && (
          <div className={styles.cardTags}>
            {l.availableIn.slice(0, 4).map((c) => (
              <span key={c} className={styles.cardTag}>{getCountryFlag(c)} {c}</span>
            ))}
            {l.availableIn.length > 4 && (
              <span className={styles.cardTagMore}>+{l.availableIn.length - 4}</span>
            )}
          </div>
        )}

        {l.importerProfile?.companyName && (
          <div className={styles.cardCompany}><Ico e="🏢" /> {l.importerProfile.companyName}</div>
        )}

        {l.estimatedDelay && (
          <div className={styles.cardDelay}><Ico e="⏱️" /> {l.estimatedDelay}</div>
        )}

        <div className={styles.cardFooter}>
          <div>
            <span className={styles.cardPrice}><PriceTag amount={l.price} sourceCurrency={l.currency} compact /></span>
            {l.negotiable && <span className={styles.cardNeg}>{t("iel.negotiable")}</span>}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span className={styles.cardViews}><Ico e="👁" /> {l.views || 0}</span>
            <Link to={`/import-export/listings/${l._id}`} className={styles.cardCta}>
              {t("catalogue.viewMore")}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

// ═════════════════════════════════════════════════════════════════════════
// PAGE PRINCIPALE
// ═════════════════════════════════════════════════════════════════════════
export default function IEListings() {
  const { t } = useI18n();
  // Métadonnées propres à cette page. Sans cet appel, elle hérite du titre
  // générique d'index.html — les 153 URLs du sitemap apparaissaient toutes
  // identiques dans les résultats de recherche (voir hooks/useDocumentMeta.js).
  useDocumentMeta({
    title:       t("footer.svcIEListings"),
    description: t("iel.metaDesc"),
    traduite:    true,
  });

  const [listings,     setListings]     = useState([]);
  const [loading,      setLoading]      = useState(true);
  const [total,        setTotal]        = useState(0);
  const [page,         setPage]         = useState(1);
  const [contactModal, setContactModal] = useState(null);

  const [searchMake,    setSearchMake]    = useState("");
  const [filterCountry, setFilterCountry] = useState("");
  const [sortOrder,     setSortOrder]     = useState("newest");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ status: "approved", limit: 12, page });
      if (filterCountry) params.set("sourceCountry", filterCountry);
      // Les annonces d'exportation sont INTERNATIONALES (règle de l'exploitant,
      // 2026-09-17) : jamais restreintes au pays du visiteur — un acheteur
      // voit toute l'offre, quel que soit son pays.
      const res = await fetch(`/api/import-export/listings?${params}`);
      if (res.ok) {
        const d = await res.json();
        let list = d.listings || [];
        if (searchMake.trim()) {
          const q = searchMake.toLowerCase();
          list = list.filter((l) =>
            l.make?.toLowerCase().includes(q) ||
            l.model?.toLowerCase().includes(q) ||
            l.title?.toLowerCase().includes(q) ||
            l.bodyType?.toLowerCase().includes(q)
          );
        }
        if (sortOrder === "price_asc")  list.sort((a, b) => a.price - b.price);
        if (sortOrder === "price_desc") list.sort((a, b) => b.price - a.price);
        setListings(list);
        setTotal(d.total || list.length);
      }
    } catch { /* ignoré volontairement */ }
    setLoading(false);
  }, [page, filterCountry, searchMake, sortOrder]);

  useEffect(() => { load(); }, [load]);

  return (
    <div>

      {/* ── Hero ── */}
      <section className={styles.hero}>
        <div className={styles.heroGlow} />
        <span className={styles.heroBadge}><Ico e="🌍" /> {t("iel.heroBadge")}</span>
        <h1 className={styles.heroTitle}>{t("iel.h1")}</h1>
        <p className={styles.heroSub}>
          {t("iel.sub")}
        </p>
        <Link to="/register?role=partenaire" className={styles.heroCta}>
          {t("iel.becomeExporter")}
        </Link>
      </section>

      {/* ── Filtres ── */}
      <div className={styles.filterBar}>
        <datalist id="fl-makes">{CAR_MAKES.map((m) => <option key={m} value={m} />)}</datalist>
        <datalist id="fl-countries">{COUNTRIES_ALL.map((c) => <option key={c} value={c} />)}</datalist>

        <div className={styles.filterInputs}>
          <div className={styles.filterSearch}>
            <span className={styles.filterSearchIcon}><Ico e="🔍" /></span>
            <input
              list="fl-makes"
              className={styles.filterInput}
              value={searchMake}
              onChange={(e) => { setSearchMake(e.target.value); setPage(1); }}
              placeholder={t("iel.searchPh")}
            />
            {searchMake && (
              <button className={styles.filterClear} onClick={() => setSearchMake("")}>✕</button>
            )}
          </div>

          <div className={styles.filterCountry}>
            <input
              list="fl-countries"
              className={styles.filterCountryInput}
              value={filterCountry}
              onChange={(e) => { setFilterCountry(e.target.value); setPage(1); }}
              placeholder={t("iel.sourcePh")}
            />
            {filterCountry && (
              <button className={styles.filterClear} style={{ right: 10, top: "50%", transform: "translateY(-50%)", position: "absolute" }} onClick={() => setFilterCountry("")}>✕</button>
            )}
          </div>
        </div>

        <select
          className={styles.filterSort}
          value={sortOrder}
          onChange={(e) => { setSortOrder(e.target.value); setPage(1); }}
        >
          <option value="newest">{t("iel.newest")}</option>
          <option value="price_asc">{t("iel.priceAsc")}</option>
          <option value="price_desc">{t("iel.priceDesc")}</option>
        </select>
      </div>

      {/* ── Corps ── */}
      <div className={styles.body}>

        <div className={styles.topBar}>
          <p className={styles.count}>
            {loading ? t("common.loading") : t(listings.length === 1 ? "iel.countOne" : "iel.countMany", { n: listings.length })}
            {filterCountry && ` · ${t("iel.fromCountry", { pays: filterCountry })}`}
            {searchMake && ` · "${searchMake}"`}
          </p>
          <Link to="/import-export" className={styles.backLink}>{t("iel.backToIE")}</Link>
        </div>

        {loading ? (
          <div className={styles.grid}>
            {[...Array(6)].map((_, i) => <div key={i} className={styles.skeleton} />)}
          </div>
        ) : listings.length === 0 ? (
          <div className={styles.empty}>
            <div className={styles.emptyIcon}><Ico e="🌍" /></div>
            <h3>{t(searchMake || filterCountry ? "iel.noResult" : "iel.noListing")}</h3>
            <p>
              {searchMake || filterCountry
                ? t("iel.noResultSub")
                : t("iel.noListingSub")}
            </p>
            <div className={styles.emptyActions}>
              {(searchMake || filterCountry) && (
                <button className={styles.emptyBtnPrimary} onClick={() => { setSearchMake(""); setFilterCountry(""); }}>
                  {t("iel.clearFilters")}
                </button>
              )}
              <button className={styles.emptyBtnSecondary} onClick={() => setContactModal({ title: t("ie.customReq") })}>
                {t("iel.customRequest")}
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* « Sélection export » (lot F3a) : annonces mises en avant de la
                page, regroupées en tête — tri par défaut seulement. */}
            {sortOrder === "newest" && listings.some((l) => l.sponsorise) ? (
              <>
                <section aria-label={t("mea.selectionExport")} data-recommandes>
                  <h2 style={{ fontSize: "1.05rem", margin: "0 0 .75rem" }}>{t("mea.selectionExport")}</h2>
                  <div className={styles.grid}>
                    {listings.filter((l) => l.sponsorise).map((l) => <ListingCard key={l._id} l={l} onContact={setContactModal} />)}
                  </div>
                </section>
                <div className={styles.grid} style={{ marginTop: "1.5rem" }}>
                  {listings.filter((l) => !l.sponsorise).map((l) => <ListingCard key={l._id} l={l} onContact={setContactModal} />)}
                </div>
              </>
            ) : (
              <div className={styles.grid}>
                {listings.map((l) => (
                  <ListingCard key={l._id} l={l} onContact={setContactModal} />
                ))}
              </div>
            )}

            {total > 12 && (
              <div className={styles.pagination}>
                {page > 1 && (
                  <button className={styles.pageBtn} onClick={() => setPage((p) => p - 1)}>{t("iel.previous")}</button>
                )}
                <span className={styles.pageInfo}>{t("iel.pageOf", { page, n: Math.ceil(total / 12) })}</span>
                {page < Math.ceil(total / 12) && (
                  <button className={styles.pageBtn} onClick={() => setPage((p) => p + 1)}>{t("iel.next")}</button>
                )}
              </div>
            )}
          </>
        )}

        {/* CTA Partenaire */}
        <div className={styles.partnerCta}>
          <div className={styles.partnerCtaText}>
            <h3>{t("iel.importerQ")}</h3>
            <p>{t("iel.importerDesc")}</p>
          </div>
          <div className={styles.partnerCtaActions}>
            <Link to="/register?role=partenaire" className={styles.partnerCtaBtnPrimary}>{t("iel.becomePartner")}</Link>
            <Link to="/import-export" className={styles.partnerCtaBtnGhost}>{t("pourquoi.card.insurance.cta")}</Link>
          </div>
        </div>
      </div>

      {contactModal && (
        <QuickRequestModal listing={contactModal} onClose={() => setContactModal(null)} />
      )}
    </div>
  );
}
