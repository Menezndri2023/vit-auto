import { useEffect, useState } from "react";
import { useI18n } from "../../context/I18nContext";
import { COMPANY, COMPANY_ADDRESS, COMPANY_LEGAL } from "../../constants/company";

// Charge à la demande la traduction d'une page juridique (une langue, une
// page) ; rien en français, où le texte d'origine fait foi. Voir
// DocumentJuridiqueTraduit.jsx pour le format.
const CHARGEURS = import.meta.glob("../../i18n/juridique/*/*.js");
const SOCIETE = { COMPANY, COMPANY_ADDRESS, COMPANY_LEGAL };

/** Traduction d'une page juridique dans la langue courante ; null en français. */
export default function useTraductionJuridique(page) {
  const { lang } = useI18n();
  const chargeur = lang !== "fr" ? CHARGEURS[`../../i18n/juridique/${page}/${lang}.js`] : null;
  const [etat, setEtat] = useState({ cle: null, doc: null });
  const cle = chargeur ? `${page}/${lang}` : null;
  useEffect(() => {
    if (!chargeur) return undefined;
    let actif = true;
    chargeur()
      .then((m) => actif && setEtat({ cle, doc: m.default(SOCIETE) }))
      // Échec de chargement (réseau) : la version française s'affiche.
      .catch(() => actif && setEtat({ cle, doc: false }));
    return () => { actif = false; };
  }, [chargeur, cle]);
  if (!chargeur) return { doc: null, chargement: false };
  if (etat.cle !== cle) return { doc: null, chargement: true };
  return { doc: etat.doc || null, chargement: false };
}
