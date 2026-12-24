/**
 * VIT AUTO — config/email.js
 *
 * Couche de compatibilité : redirige tous les anciens appels vers le
 * Communication Service (services/communication/).
 * Les controllers existants n'ont pas besoin d'être modifiés.
 */
import { sendViaEmail } from "../services/communication/CommunicationService.js";
import { escapeHtml } from "../services/communication/templates/shared/components.js";

export const FROM_ADDRESS = () => process.env.EMAIL_FROM || "VIT AUTO <noreply@vit-auto.com>";

// ── sendEmail — interface inchangée pour compatibilité ────────────────────────
export async function sendEmail({ to, subject, html, text, attachments, template, userId } = {}) {
  return sendViaEmail({ to, subject, html, text, attachments, template, userId });
}

// ── Re-exports templates (rétrocompatibilité) ─────────────────────────────────
export { emailVerificationTemplate } from "../services/communication/templates/email/Verification.js";
export { passwordResetTemplate }     from "../services/communication/templates/email/Verification.js";
export { bookingConfirmationTemplate, newBookingPartnerTemplate, bookingAcceptedTemplate }
  from "../services/communication/templates/email/Booking.js";
export { transactionCompletedTemplate }
  from "../services/communication/templates/email/Reservation.js";
export { kycSubmittedTemplate }      from "../services/communication/templates/email/KYC.js";
export { invoiceTemplate as invoiceAvailableTemplate }
  from "../services/communication/templates/email/Invoice.js";
export { loiReadyTemplate }          from "../services/communication/templates/email/WelcomePartner.js";
export { agreementReadyTemplate }    from "../services/communication/templates/email/WelcomePartner.js";

// identityRejectedTemplate (synchrone — rétrocompatibilité)
export function identityRejectedTemplate(firstName, reason) {
  return `<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;background:#f8fafc;padding:32px">
<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;padding:32px;box-shadow:0 2px 12px rgba(0,0,0,.08)">
  <h2 style="color:#0f1b3f">VIT AUTO — Vérification d'identité</h2>
  <p>Bonjour <strong>${firstName}</strong>,</p>
  <p>Votre dossier d'identité a été <strong style="color:#ef4444">refusé</strong> pour la raison suivante :</p>
  <div style="background:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:12px 16px;margin:16px 0;color:#991b1b">${reason || "Documents insuffisants ou illisibles."}</div>
  <p>Merci de soumettre à nouveau votre dossier depuis votre espace profil.</p>
</div></body></html>`;
}

// Relance Founding Partner — dossier resté incomplet (brouillon jamais soumis,
// ou informations manquantes signalées par l'admin). Voir adminRequestInfo
// (partnerOnboardingController.js) : jusqu'ici cette action n'envoyait qu'une
// notification in-app, jamais d'email — inefficace pour un partenaire inactif
// qui ne consulte pas le site.
export function foundingPartnerInfoRequestedTemplate(firstName, companyName, infoRequested, referenceNumber) {
  const portalUrl = `${process.env.APP_URL || "https://vit-auto.com"}/partner-onboarding`;
  return `<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;background:#f8fafc;padding:32px">
<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;padding:32px;box-shadow:0 2px 12px rgba(0,0,0,.08)">
  <h2 style="color:#0f1b3f">VIT AUTO — Offre Partenaire Fondateur</h2>
  <p>Bonjour <strong>${firstName || ""}</strong>,</p>
  <p>Votre candidature à l'Offre Partenaire Fondateur${companyName ? ` (<strong>${companyName}</strong>)` : ""}${referenceNumber ? ` — réf. ${referenceNumber}` : ""} n'est pas encore complète. Notre équipe a besoin des informations suivantes pour poursuivre l'examen de votre dossier :</p>
  <div style="background:#fff7ed;border:1px solid #fed7aa;border-radius:8px;padding:12px 16px;margin:16px 0;color:#92400e">${infoRequested}</div>
  <p style="text-align:center;margin:24px 0">
    <a href="${portalUrl}" style="background:#0f1b3f;color:#fff;padding:12px 28px;border-radius:10px;text-decoration:none;font-weight:700;display:inline-block">Compléter mon dossier →</a>
  </p>
  <p style="color:#64748b;font-size:.85rem">Plus votre dossier sera complété rapidement, plus vite il pourra être examiné.</p>
</div></body></html>`;
}

// Relance générique "documents manquants" — Vérification Partenaire et
// Certification (7 niveaux) n'avaient aucun moyen d'alerter un partenaire dont
// le dossier reste incomplet : voir utils/partnerReminders.js (relance
// automatique périodique + déclenchement manuel admin).
// `compteActif` (13/12/2026) : partenaire déjà validé à qui une pièce est
// désormais demandée (identité pour tous) — son compte n'est pas en attente.
export function partnerDocumentsMissingTemplate(firstName, companyName, missingDocs, portalPath, compteActif = false, badgeEntreprise = false, premiereAnnonce = null, offreFondateur = null) {
  const portalUrl = `${process.env.APP_URL || "https://vit-auto.com"}${portalPath || "/profile"}`;
  // Invitation à l'Offre Partenaire Fondateur (24/12/2026) : l'adhésion se
  // signe en ligne, active aussitôt — plus de candidature ni de LOI. Ton
  // d'invitation, jamais « documents manquants ».
  if (offreFondateur) {
    const etapes = offreFondateur.verifie
      ? `<li>Votre compte est vérifié : il ne vous reste qu'à <strong>adhérer en ligne</strong>.</li>
    <li>Choisissez votre métier et votre statut, lisez l'accord, signez.</li>
    <li>L'offre est <strong>active dès votre signature</strong>.</li>`
      : `<li><strong>Faites vérifier votre identité</strong> (pièce + selfie, quelques minutes) : obligatoire pour tous les partenaires.</li>
    <li>Puis <strong>adhérez en ligne</strong> : métier, statut, lecture de l'accord, signature.</li>
    <li>L'offre est <strong>active dès votre signature</strong>.</li>`;
    return `<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;background:#f8fafc;padding:32px">
<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;padding:32px;box-shadow:0 2px 12px rgba(0,0,0,.08)">
  <h2 style="color:#0f1b3f">VIT AUTO — Offre Partenaire Fondateur</h2>
  <p>Bonjour <strong>${escapeHtml(firstName || "")}</strong>,</p>
  <p>Vous aviez commencé votre demande d'Offre Partenaire Fondateur. Bonne nouvelle : <strong>elle se fait désormais entièrement en ligne, en 3 étapes</strong>, sans attendre de validation de notre équipe.</p>
  <ul style="background:#eef1f8;border:1px solid #c7d2e8;border-radius:8px;padding:12px 28px;margin:16px 0;color:#1e3a6e">
    ${etapes}
  </ul>
  <p>L'offre comprend <strong>l'Espace Pro offert pendant 12 mois</strong> (outils de gestion, statistiques, mises en avant), le badge « Partenaire Fondateur », une commission réduite et un classement prioritaire. Elle est facultative et sans frais.</p>
  <p style="text-align:center;margin:24px 0">
    <a href="${portalUrl}" style="background:#0f1b3f;color:#fff;padding:12px 28px;border-radius:10px;text-decoration:none;font-weight:700;display:inline-block">${offreFondateur.verifie ? "Adhérer en ligne" : "Commencer"} →</a>
  </p>
  <p style="color:#64748b;font-size:.85rem">Besoin d'aide ? Répondez simplement à cet e-mail ou écrivez à contact@vit-auto.com. Vous ne recevrez pas d'autre rappel à ce sujet.</p>
</div></body></html>`;
  }
  // Relance unique « première annonce » (lot C, 21/12/2026) : compte validé,
  // rien encore publié — invitation, avec le bouton du métier.
  if (premiereAnnonce) {
    return `<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;background:#f8fafc;padding:32px">
<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;padding:32px;box-shadow:0 2px 12px rgba(0,0,0,.08)">
  <h2 style="color:#0f1b3f">VIT AUTO — Votre compte est prêt</h2>
  <p>Bonjour <strong>${escapeHtml(firstName || "")}</strong>,</p>
  <p>Votre compte partenaire est <strong>validé</strong>. Il ne vous reste plus qu'à publier ${escapeHtml(premiereAnnonce.libelle || "votre première annonce")} pour être visible des clients de votre ville.</p>
  <ul style="background:#eef1f8;border:1px solid #c7d2e8;border-radius:8px;padding:12px 28px;margin:16px 0;color:#1e3a6e">
    <li>La publication est gratuite et prend quelques minutes.</li>
    <li>Vous fixez vos prix et vos conditions.</li>
    <li>Les demandes des clients arrivent dans votre espace, par notification et par e-mail.</li>
  </ul>
  <p style="text-align:center;margin:24px 0">
    <a href="${portalUrl}" style="background:#0f1b3f;color:#fff;padding:12px 28px;border-radius:10px;text-decoration:none;font-weight:700;display:inline-block">${escapeHtml(premiereAnnonce.bouton || "Publier ma première annonce")} →</a>
  </p>
  <p style="color:#64748b;font-size:.85rem">Besoin d'aide pour mettre vos offres en ligne ? Répondez simplement à cet e-mail ou écrivez à contact@vit-auto.com. Vous ne recevrez pas d'autre rappel à ce sujet.</p>
</div></body></html>`;
  }
  const list = (missingDocs || []).map((d) => `<li>${d}</li>`).join("");
  // Relance unique du badge « Entreprise vérifiée » (21/12/2026) : pièce
  // obligatoire pour le badge, le compte est validé — ton d'invitation.
  if (badgeEntreprise) {
    return `<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;background:#f8fafc;padding:32px">
<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;padding:32px;box-shadow:0 2px 12px rgba(0,0,0,.08)">
  <h2 style="color:#0f1b3f">VIT AUTO — Obtenez le badge « Entreprise vérifiée »</h2>
  <p>Bonjour <strong>${firstName || ""}</strong>,</p>
  <p>Votre compte partenaire est validé et vos offres sont en ligne. Pour rassurer davantage vos clients, vous pouvez afficher le badge <strong>« Entreprise vérifiée »</strong> sur vos annonces et votre page partenaire.</p>
  <p>Il suffit de déposer dans votre dossier :</p>
  <ul style="background:#eef1f8;border:1px solid #c7d2e8;border-radius:8px;padding:12px 28px;margin:16px 0;color:#1e3a6e">${list}</ul>
  <p>Notre équipe le contrôle, puis le badge s'affiche automatiquement. Le registre de commerce est indispensable pour obtenir ce badge.</p>
  <p style="text-align:center;margin:24px 0">
    <a href="${portalUrl}" style="background:#0f1b3f;color:#fff;padding:12px 28px;border-radius:10px;text-decoration:none;font-weight:700;display:inline-block">Déposer mon registre →</a>
  </p>
  <p style="color:#64748b;font-size:.85rem">Vous ne recevrez pas d'autre rappel à ce sujet.</p>
</div></body></html>`;
  }
  const intro = compteActif
    ? `<p>VIT AUTO demande désormais à tous ses partenaires de vérifier leur identité. <strong>Votre compte reste actif et vos offres restent en ligne</strong> ; merci de compléter votre dossier${companyName ? ` (<strong>${companyName}</strong>)` : ""} avec :</p>`
    : `<p>Votre dossier partenaire${companyName ? ` (<strong>${companyName}</strong>)` : ""} est toujours en attente de vérification, mais il manque au moins un document pour que notre équipe puisse le traiter :</p>`;
  return `<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;background:#f8fafc;padding:32px">
<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;padding:32px;box-shadow:0 2px 12px rgba(0,0,0,.08)">
  <h2 style="color:#0f1b3f">VIT AUTO — ${compteActif ? "Pièce demandée pour votre dossier" : "Dossier partenaire incomplet"}</h2>
  <p>Bonjour <strong>${firstName || ""}</strong>,</p>
  ${intro}
  <ul style="background:#fff7ed;border:1px solid #fed7aa;border-radius:8px;padding:12px 28px;margin:16px 0;color:#92400e">${list}</ul>
  <p style="text-align:center;margin:24px 0">
    <a href="${portalUrl}" style="background:#0f1b3f;color:#fff;padding:12px 28px;border-radius:10px;text-decoration:none;font-weight:700;display:inline-block">Compléter mon dossier →</a>
  </p>
  <p style="color:#64748b;font-size:.85rem">Un dossier complet est examiné en priorité par notre équipe.</p>
</div></body></html>`;
}

// Relance "profil incomplet" — tous les comptes (client/partenaire/chauffeur),
// pas seulement les dossiers de vérification partenaire ci-dessus. Voir
// utils/accountHealthCheck.js (analyse périodique + cooldown 14 jours).
export function accountIncompleteTemplate(firstName, missingItems, portalPath) {
  const portalUrl = `${process.env.APP_URL || "https://vit-auto.com"}${portalPath || "/profile"}`;
  const list = (missingItems || []).map((d) => `<li>${d}</li>`).join("");
  return `<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;background:#f8fafc;padding:32px">
<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;padding:32px;box-shadow:0 2px 12px rgba(0,0,0,.08)">
  <h2 style="color:#0f1b3f">VIT AUTO — Complétez votre profil</h2>
  <p>Bonjour <strong>${firstName || ""}</strong>,</p>
  <p>Quelques informations restent à compléter sur votre compte VIT AUTO :</p>
  <ul style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:12px 28px;margin:16px 0;color:#1e40af">${list}</ul>
  <p style="text-align:center;margin:24px 0">
    <a href="${portalUrl}" style="background:#0f1b3f;color:#fff;padding:12px 28px;border-radius:10px;text-decoration:none;font-weight:700;display:inline-block">Compléter mon profil →</a>
  </p>
  <p style="color:#64748b;font-size:.85rem">Un profil complet facilite vos réservations et rassure vos interlocuteurs.</p>
</div></body></html>`;
}
