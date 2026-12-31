import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Circle, Ban, ArrowLeft, Upload } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import useValidationPartenaire from "../hooks/useValidationPartenaire";
import { useDocumentMeta } from "../hooks/useDocumentMeta";
import { secteursDuPartenaire, SECTEUR_LABELS, ENTITY_TYPE_LABELS } from "../constants/partnerTaxonomy";
import { useI18n } from "../context/I18nContext";
import { libellePiece, libelleMetier } from "../utils/libellesPartenaire";
import { libelleOu } from "../utils/localeLangue";
import styles from "./MonDossier.module.css";

// ═══════════════════════════════════════════════════════════════════════════
// MON DOSSIER — les pièces du partenaire, en un seul endroit (lot D, 2026-12-10)
// ═══════════════════════════════════════════════════════════════════════════
// Le serveur exigeait déjà les bonnes pièces selon le métier et l'entité
// (services/validationPartenaire.js : permis pour un chauffeur indépendant, pièce
// d'identité pour un particulier, pièce du représentant pour une entreprise ;
// registre de commerce FACULTATIF depuis le 21/12/2026 → badge),
// mais le partenaire devait deviner où les déposer parmi quatre pages
// (/kyc, /partner-certification, formulaire chauffeur, programme fondateur).
// Cette page liste EXACTEMENT ce qui est demandé à SON compte, l'état de
// chaque pièce, et mène au bon formulaire pour chacune.
// Représentant d'une entreprise : vérification d'identité (/kyc) depuis le
// 23/12/2026, plus de dépôt de photo ici.
const DEPOT_SUR_PLACE = new Set(["registre"]);

export default function MonDossier() {
  const { t } = useI18n();
  useDocumentMeta({ title: t("dos.meta"), robots: "noindex, nofollow" });
  const { user, token } = useAuth();
  const [version, setVersion] = useState(0);
  const v = useValidationPartenaire(token, version);
  const [envoi, setEnvoi] = useState({ code: null, message: "", erreur: false });

  // Pièces d'entreprise déposables ici (2026-12-10) : elles rejoignent le
  // dossier de vérification que l'équipe consulte. Les autres (identité avec
  // selfie, permis, CV) gardent leur parcours dédié.
  const deposer = async (code, fichier, extra = null) => {
    if (!fichier) return;
    if (fichier.size > 10 * 1024 * 1024) { setEnvoi({ code, message: t("dos.trop"), erreur: true }); return; }
    setEnvoi({ code, message: t("dos.envoi"), erreur: false });
    try {
      const donnee = await new Promise((ok, ko) => { const l = new FileReader(); l.onload = () => ok(l.result); l.onerror = ko; l.readAsDataURL(fichier); });
      // Registre (lot C2, 22/12/2026) : lecture de la photo dans le navigateur
      // (même moteur que la vérification d'identité) — contrôle d'appoint, le
      // contrôle décisif se fait côté serveur auprès du registre officiel.
      let texteLu = null;
      if (extra && fichier.type?.startsWith("image/")) {
        setEnvoi({ code, message: t("dos.lecture"), erreur: false });
        try {
          const ocr = await import("../utils/ocrEngine");
          const r = await ocr.extractDocumentOcr(donnee, "registre", null, ocr.languesOcrPour(user?.country));
          texteLu = (r?.rawOcrText || "").slice(0, 5000) || null;
          ocr.terminateOcrWorker().catch(() => {});
        } catch { /* lecture impossible : le dépôt continue sans elle */ }
        setEnvoi({ code, message: t("dos.envoi"), erreur: false });
      }
      const r = await fetch("/api/partner-verif/me/document", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ code, fichier: donnee, ...(extra ? { ...extra, texteLu } : {}) }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setEnvoi({ code, message: d.message || t("dos.depotKo"), erreur: true }); return; }
      setEnvoi({ code: null, message: extra ? t("dos.registreRecu") : t("dos.pieceRecue"), erreur: false });
      setTimeout(() => setVersion((x) => x + 1), 600);
    } catch {
      setEnvoi({ code, message: t("dos.connexionKo"), erreur: true });
    }
  };

  // Vérification du registre en cours : le verdict arrive en quelques
  // secondes, la page se met à jour seule (6 essais au plus).
  const enCours = v?.registre?.statut === "en_cours";
  const [essais, setEssais] = useState(0);
  useEffect(() => {
    if (!enCours || essais >= 6) return undefined;
    const t = setTimeout(() => { setEssais((n) => n + 1); setVersion((x) => x + 1); }, 3000);
    return () => clearTimeout(t);
  }, [enCours, essais]);

  const metiers = secteursDuPartenaire(user).map((m) => libelleMetier(t, m, SECTEUR_LABELS[m]));
  const codeEntite = user?.entityType || user?.sellerType;
  const entite = ENTITY_TYPE_LABELS[codeEntite] ? libelleOu(t, `entite.${codeEntite}`, ENTITY_TYPE_LABELS[codeEntite]) : null;
  const manquants = new Set((v?.manquants || []).map((m) => m.code));

  return (
    <main className={styles.page}>
      <Link to="/vendor/dashboard" className={styles.retour}><ArrowLeft size={16} aria-hidden="true" /> {t("dos.retour")}</Link>
      <h1>{t("dos.titre")}</h1>
      <p className={styles.intro}>
        {metiers.length ? <>{t("dos.activite")} <strong>{metiers.join(", ")}</strong>{entite ? <> · {entite}</> : null}. </> : null}
        {/* Identité pour tous les partenaires (13/12/2026) : plus de
            dispense « chauffeur » — la liste vient du serveur. */}
        {t("dos.intro")}{" "}
        {/* Politique de vérification : rattachée à la vérification (2026-12-15),
            plus à l'Offre Partenaire Fondateur qui est facultative et temporaire. */}
        <Link to="/founding-partner-legal?tab=policy" target="_blank" rel="noopener noreferrer">{t("dos.politique")}</Link>
      </p>

      {!v && <p className={styles.chargement}>{t("dos.chargement")}</p>}

      {v?.statut === "suspendu" && (
        <p className={styles.alerte} role="alert"><Ban size={16} aria-hidden="true" /> {t("dos.suspendu")} <Link to="/help">{t("dos.assistance")}</Link>.</p>
      )}
      {v?.statut === "valide" && manquants.size === 0 && (
        <p className={styles.ok} role="status"><CheckCircle2 size={16} aria-hidden="true" /> {t("dos.complet")}</p>
      )}
      {v?.statut === "valide" && manquants.size > 0 && (
        <p className={styles.ok} role="status" data-testid="piece-demandee"><CheckCircle2 size={16} aria-hidden="true" /> {t("dos.demandee")}</p>
      )}

      {v && (
        <ul className={styles.liste} aria-label={t("dos.pieces")}>
          {(v.exiges || []).filter((d) => d && typeof d === "object").map((d) => {
            // Validé ou non : une pièce manquante est « à fournir » (pour un
            // partenaire validé, elle est demandée sans bloquer son compte).
            const aFournir = manquants.has(d.code);
            return (
              <li key={d.code} className={aFournir ? styles.aFournir : styles.fournie}>
                {aFournir ? <Circle size={18} aria-hidden="true" /> : <CheckCircle2 size={18} aria-hidden="true" />}
                <span className={styles.libelle}>{libellePiece(t, d)}</span>
                <span className={styles.etat}>{aFournir ? t("dos.aFournir") : t("dos.fournie")}</span>
                {aFournir && DEPOT_SUR_PLACE.has(d.code) && (
                  <label className={styles.action}>
                    <Upload size={16} aria-hidden="true" /> {t("dos.deposerFichier")}
                    <input type="file" accept="image/*,application/pdf" className={styles.fichier}
                      aria-label={t("dos.deposerAria", { l: libellePiece(t, d) })} disabled={envoi.code === d.code && !envoi.erreur}
                      onChange={(e) => deposer(d.code, e.target.files?.[0])} />
                  </label>
                )}
                {aFournir && !DEPOT_SUR_PLACE.has(d.code) && d.lien && <Link to={d.lien} className={styles.action}>{t("dos.deposer")}</Link>}
              </li>
            );
          })}
        </ul>
      )}

      {/* Registre de commerce (21-22/12/2026) : pas exigé pour publier,
          OBLIGATOIRE pour le badge « Entreprise vérifiée ». Le numéro saisi
          est vérifié automatiquement (France : registre officiel), sinon
          contrôlé par l'équipe. */}
      {(v?.facultatifs || []).filter((f) => f && typeof f === "object").length > 0 && (
        <section className={styles.fondateur} aria-label={t("dos.badgeAria")} data-testid="pieces-facultatives">
          <h2>{t("dos.badgeTitre")}</h2>
          <p>{t("dos.badgeTxt")}</p>
          <ul className={styles.liste}>
            {v.facultatifs.filter((f) => f && typeof f === "object").map((f) => {
              const statut = f.code === "registre" ? v.registre?.statut : null;
              const refuse = statut === "refuse" || statut === "nouveau_document";
              const etat = v.entrepriseVerifiee ? t("dos.badgeOk")
                : statut === "en_cours" ? t("dos.verifCours")
                  : statut === "refuse" ? t("dos.refuse")
                    : statut === "nouveau_document" ? t("dos.nouveauDoc")
                      : f.fournie ? t("dos.recuControle") : t("dos.pourBadge");
              const ok = v.entrepriseVerifiee || (f.fournie && !refuse);
              const formulaire = !v.entrepriseVerifiee && DEPOT_SUR_PLACE.has(f.code) && (!f.fournie || refuse) && statut !== "en_cours";
              return (
                <li key={f.code} className={ok ? styles.fournie : styles.aFournir}>
                  {ok ? <CheckCircle2 size={18} aria-hidden="true" /> : <Circle size={18} aria-hidden="true" />}
                  <span className={styles.libelle}>{libellePiece(t, f)}</span>
                  <span className={styles.etat}>{etat}</span>
                  {refuse && v.registre?.motif && <p className={styles.motif} data-testid="motif-registre">{t("dos.motif", { m: v.registre.motif })}</p>}
                  {formulaire && f.code === "registre" && (
                    <FormulaireRegistre pays={String(user?.country || "").toUpperCase()} denominationParDefaut={user?.business?.companyName || ""}
                      libelle={libellePiece(t, f)} occupe={envoi.code === f.code && !envoi.erreur}
                      onEnvoyer={(fichier, extra) => deposer(f.code, fichier, extra)} />
                  )}
                  {formulaire && f.code !== "registre" && (
                    <label className={styles.action}>
                      <Upload size={16} aria-hidden="true" /> {t("dos.deposerFichier")}
                      <input type="file" accept="image/*,application/pdf" className={styles.fichier}
                        aria-label={t("dos.deposerAria", { l: libellePiece(t, f) })} disabled={envoi.code === f.code && !envoi.erreur}
                        onChange={(e) => deposer(f.code, e.target.files?.[0])} />
                    </label>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {envoi.message && <p className={envoi.erreur ? styles.alerte : styles.ok} role="status">{envoi.message}</p>}

      {/* Programme fondateur : seulement pour qui y participe. */}
      {user?.isFounder && (
        <section className={styles.fondateur}>
          <h2>{t("dos.fondTitre")}</h2>
          <p>{t("dos.fondTxt")}</p>
          <Link to="/partner-pms?section=onboarding" className={styles.action}>{t("dos.voirAccord")}</Link>
        </section>
      )}
    </main>
  );
}

// Formulaire du registre (lot C2, 22/12/2026) : les numéros exigés dépendent du
// pays du compte — France : SIREN ; Maroc : RC (+ tribunal) et ICE ; ailleurs :
// numéro d'immatriculation. Le serveur refuse un dépôt sans numéro.
function FormulaireRegistre({ pays, denominationParDefaut, libelle, occupe, onEnvoyer }) {
  const { t } = useI18n();
  const [champs, setChamps] = useState({ siren: "", rc: "", tribunal: "", ice: "", denomination: denominationParDefaut });
  const [fichier, setFichier] = useState(null);
  const maj = (cle) => (e) => setChamps((c) => ({ ...c, [cle]: e.target.value }));
  const france = pays === "FR";
  const maroc = pays === "MA";
  const complet = !!fichier && champs.denomination.trim() && (france ? champs.siren.trim() : champs.rc.trim() && (!maroc || champs.ice.trim()));
  const envoyer = (e) => {
    e.preventDefault();
    if (!complet || occupe) return;
    const numeros = france ? { siren: champs.siren, denomination: champs.denomination }
      : { rc: champs.rc, tribunal: champs.tribunal, ...(maroc ? { ice: champs.ice } : {}), denomination: champs.denomination };
    onEnvoyer(fichier, { numeros });
  };
  return (
    <form className={styles.formRegistre} onSubmit={envoyer} data-testid="formulaire-registre">
      <p className={styles.aide}>
        {france
          ? t("dos.r.fr")
          : t("dos.r.autre")}
      </p>
      <label>{t("dos.r.denom")}
        <input value={champs.denomination} onChange={maj("denomination")} autoComplete="organization" required />
      </label>
      {france ? (
        <label>{t("dos.r.siren")}
          <input value={champs.siren} onChange={maj("siren")} inputMode="numeric" placeholder="123 456 789" required />
        </label>
      ) : (
        <>
          <label>{maroc ? t("dos.r.rcMa") : t("dos.r.rc")}
            <input value={champs.rc} onChange={maj("rc")} required />
          </label>
          <label>{t("dos.r.tribunal")}
            <input value={champs.tribunal} onChange={maj("tribunal")} />
          </label>
          {maroc && (
            <label>{t("dos.r.ice")}
              <input value={champs.ice} onChange={maj("ice")} inputMode="numeric" required />
            </label>
          )}
        </>
      )}
      <label className={styles.action}>
        <Upload size={16} aria-hidden="true" /> {fichier ? fichier.name : t("dos.r.fichier")}
        <input type="file" accept="image/*,application/pdf" className={styles.fichier}
          aria-label={t("dos.deposerAria", { l: libelle })} onChange={(e) => setFichier(e.target.files?.[0] || null)} />
      </label>
      <button type="submit" className={styles.envoyer} disabled={!complet || occupe}>{t("dos.r.envoyer")}</button>
    </form>
  );
}
