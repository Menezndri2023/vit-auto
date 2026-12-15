// Réponses de l'assistant virtuel VIT AUTO
const FAQS = [
  {
    keywords: ["réserver", "réservation", "réserv", "book"],
    answer: "Pour réserver un véhicule, rendez-vous sur le **Catalogue**, choisissez votre véhicule, puis cliquez sur « Réserver ». Vous pouvez choisir la livraison à domicile ou le retrait en agence.",
  },
  {
    keywords: ["prix", "tarif", "coût", "combien", "fcfa"],
    answer: "Les tarifs varient selon le véhicule et la durée : le prix par jour est affiché sur chaque annonce du catalogue. VIT AUTO ne facture aucun frais de service au client.",
  },
  {
    keywords: ["livraison", "domicile", "livr", "déposer"],
    answer: "Quand le partenaire la propose, choisissez « Livraison à domicile » lors de la réservation et indiquez votre adresse ou partagez votre position : les frais sont calculés automatiquement selon la distance. Le retrait en agence reste gratuit.",
  },
  {
    keywords: ["annuler", "annulation", "cancel"],
    answer: "Pour annuler une réservation, contactez directement le partenaire via le bouton 💬 de votre tableau de bord, ou contactez notre service client. Les annulations sont soumises aux conditions générales.",
  },
  {
    keywords: ["paiement", "payer", "orange", "wave", "mtn", "moov", "carte"],
    answer: "Vous payez **directement le partenaire**, par les moyens qu'il accepte (espèces, carte, virement…), indiqués sur l'annonce et dans votre réservation. VIT AUTO n'encaisse pas le paiement à sa place.",
  },
  {
    keywords: ["partenaire", "vendeur", "publier", "annonce", "vendre"],
    answer: "Pour devenir partenaire VIT AUTO et publier vos véhicules, rendez-vous sur la page **Devenir Partenaire** depuis le menu. Après la vérification de votre identité, une annonce complète est mise en ligne dès l'envoi.",
  },
  {
    keywords: ["location", "louer", "durée"],
    answer: "La location est disponible à la journée. Sélectionnez vos dates de début et fin lors de la réservation. La durée minimale est de 1 jour.",
  },
  {
    keywords: ["essai", "tester", "test", "essayer"],
    answer: "Pour demander un essai d'un véhicule à vendre, cliquez sur « Essai » dans la fiche véhicule et choisissez une date et une heure de rendez-vous. La demande est gratuite.",
  },
  {
    keywords: ["leasing", "crédit", "mensualité", "financement"],
    answer: "Le leasing est disponible pour certains véhicules à vendre. Consultez la fiche du véhicule et cliquez sur « Leasing » pour voir les mensualités et l'apport initial requis.",
  },
  {
    keywords: ["chauffeur", "driver", "conducteur"],
    answer: "VIT AUTO propose des chauffeurs privés professionnels : consultez la rubrique **Chauffeurs** du catalogue et réservez directement le chauffeur de votre choix.",
  },
  {
    keywords: ["gps", "navigation", "position", "localisation"],
    answer: "Pour une livraison à domicile, votre position sert à calculer les frais et à guider le partenaire jusqu'à vous. Elle n'est utilisée que pour cette réservation, avec votre accord.",
  },
  {
    keywords: ["assurance", "accident", "garantie"],
    answer: "Vérifiez auprès du partenaire la couverture d'assurance du véhicule loué. Pour une assurance complémentaire, faites une demande depuis la page **Services** : notre équipe vous oriente vers une solution adaptée.",
  },
  {
    keywords: ["contrat", "document", "accord"],
    answer: "Un contrat digital est automatiquement généré lors de la confirmation de votre réservation. Vous pouvez le consulter depuis votre tableau de bord.",
  },
  {
    keywords: ["compte", "profil", "inscription", "créer"],
    answer: "Créez votre compte VIT AUTO depuis la page **Inscription**. Vous aurez accès à votre tableau de bord, vos réservations et pourrez contacter directement les partenaires.",
  },
  {
    keywords: ["contact", "aide", "support", "problème", "question"],
    answer: "Notre service client VIT AUTO est disponible via ce chat. Cliquez sur **Service Client** pour démarrer une conversation avec un de nos agents.",
  },
  {
    keywords: ["statut", "commande", "suivi", "état", "tracking"],
    answer: "Suivez l'état de vos réservations en temps réel depuis votre **Tableau de bord**. Les étapes sont : Reçue → Acceptée → En cours → Prête → En route → Terminée.",
  },
  {
    keywords: ["notification", "alerte", "mail"],
    answer: "VIT AUTO vous notifie à chaque changement de statut de votre réservation (acceptation, préparation, départ, livraison). Activez le son 🔔 dans la cloche de notifications.",
  },
];

const GREETINGS = ["bonjour", "bonsoir", "salut", "hello", "coucou", "hi", "hey"];
const THANKS = ["merci", "thanks", "parfait", "super", "excellent", "top", "d'accord", "ok"];

export function getAssistantResponse(userMessage) {
  const msg = userMessage.toLowerCase().trim();

  if (GREETINGS.some((g) => msg.includes(g))) {
    return "Bonjour ! 👋 Je suis l'assistant virtuel VIT AUTO. Je peux vous aider avec les réservations, paiements, livraisons, et plus encore. Que puis-je faire pour vous ?";
  }

  if (THANKS.some((t) => msg.includes(t))) {
    return "Avec plaisir ! 😊 N'hésitez pas si vous avez d'autres questions. Pour une aide personnalisée, cliquez sur **Service Client**.";
  }

  for (const faq of FAQS) {
    if (faq.keywords.some((kw) => msg.includes(kw))) {
      return faq.answer;
    }
  }

  return "Je n'ai pas bien compris votre question. 🤔 Essayez des mots-clés comme *réservation*, *paiement*, *livraison*, *annulation*, *partenaire* — ou contactez notre **Service Client** pour une aide personnalisée.";
}
