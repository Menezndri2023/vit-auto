// Política de cookies — traducción española (la versión francesa prevalece).
export default () => ({
  meta: { title: "Política de cookies", description: "Las cookies que utiliza VIT AUTO y cómo controlarlas." },
  icone: "🍪",
  badge: "Cookies y rastreadores",
  titre: "Política de cookies",
  sousTitre: "Última actualización: julio de 2026 · VIT AUTO · vit-auto.com",
  avertissement: "**Documento redactado el 2026-07-16, pendiente de validación por un jurista antes de cualquier comunicación oficial.** El contenido siguiente describe fielmente lo que hace realmente el sitio en esa fecha; deberá actualizarse cada vez que se añada un rastreador.",
  sections: [
    { titre: "1. Lo que VIT AUTO no utiliza", blocs: [
      "VIT AUTO **no instala ninguna cookie de medición de audiencia, publicitaria ni de seguimiento de terceros** (ni Google Analytics, ni Meta Pixel, ni TikTok Pixel ni equivalentes), y **no guarda nada en su dispositivo** para medir la audiencia. Por eso no se muestra ningún banner de consentimiento: no se deposita nada que no sea esencial.",
    ] },
    { titre: "2. Lo que VIT AUTO utiliza realmente", blocs: [
      "El sitio utiliza el **almacenamiento local de su navegador** (localStorage), una tecnología parecida a las cookies pero gestionada de otra manera (no se envía automáticamente con cada petición de red). Lo que se guarda en él:",
      { liste: [
        "**Sesión de inicio** — token de autenticación (JWT) y token de renovación, para mantener la sesión abierta",
        "**Preferencia de moneda** — la moneda elegida o detectada para mostrar los precios",
        "**Preferencia de país del catálogo** — el país seleccionado para filtrar los anuncios",
      ] },
      "Estos elementos son **estrictamente necesarios** para el funcionamiento del sitio (mantener la sesión, mostrar los precios correctos); no sirven ni para el seguimiento publicitario ni para la reventa a terceros.",
    ] },
    { titre: "3. Medición de audiencia sin cookies (desde el 06/12/2026)", blocs: [
      "Para saber qué páginas son útiles, VIT AUTO cuenta las visitas con **Vercel Web Analytics**. Esta herramienta **no deposita ninguna cookie ni escribe nada en su dispositivo**: recibe la dirección de la página vista, el país, el tipo de dispositivo y el origen de la visita (enlace de campaña), sin identificarle, sin relación con su cuenta y sin seguirle de un sitio a otro. Las direcciones de las páginas privadas (reserva, pago, enlace de restablecimiento de contraseña) nunca se transmiten.",
    ] },
    { titre: "4. Cookies técnicas de terceros (alojamiento)", blocs: [
      "Nuestros proveedores de alojamiento y de pago pueden depositar sus propias cookies técnicas necesarias para su funcionamiento (p. ej., el antifraude de Stripe durante un pago con tarjeta). Estas cookies las gestionan directamente esos proveedores según su propia política; VIT AUTO no tiene acceso a ellas ni las utiliza.",
    ] },
    { titre: "5. Sus opciones", blocs: [
      { liste: [
        "Puede borrar el contenido del almacenamiento local en cualquier momento desde la configuración de su navegador; esto cerrará su sesión en el sitio",
        "Bloquear el almacenamiento local puede impedir que algunas funciones trabajen correctamente (inicio de sesión, preferencias de moneda)",
      ] },
    ] },
    { titre: "6. Evolución de esta política", blocs: [
      "Si en el futuro VIT AUTO añade una herramienta que deposite una cookie o escriba en su dispositivo (medición de audiencia, rastreador publicitario), esta página se actualizará y se añadirá un banner de consentimiento **antes** de cualquier activación, conforme a la normativa aplicable (ley 09-08, RGPD / directiva ePrivacy para los usuarios europeos).",
    ] },
  ],
  liens: [
    { to: "/privacy", icone: "🔒", label: "Política de privacidad" },
    { to: "/cgu", icone: "📄", label: "Condiciones generales de uso" },
    { href: "mailto:contact@vit-auto.com", icone: "✉️", label: "Contactar" },
  ],
});
