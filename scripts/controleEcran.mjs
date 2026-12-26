// ── Contrôle d'écran commun aux parcours (lot 5, 25/12/2026) ───────────────
//
// Les parcours vérifiaient qu'un parcours ABOUTIT, pas que chaque écran est
// PROPRE. Les défauts du lot 4 sont tous passés par là : frise aux pastilles
// chevauchées, carte de bienvenue sous la barre du bas, sélection du moment
// recouverte par la recherche, « VA-FPA-undefined » dans un accord, trois
// messages pour une signature. Une fonction, appelée à chaque étape clé :
//
//   const anomalies = await controlerEcran(page, "inscription loueur › espace");
//   anomalies.forEach((a) => journal.push(a));
//
// Ce qui est signalé :
//   1. débordement horizontal de la page (ou d'un élément hors d'un conteneur
//      qui défile) ;
//   2. bouton ou lien VISIBLE à l'écran dont le centre est sous un autre
//      élément (elementFromPoint) — hors barres fixes du haut et du bas, qui
//      recouvrent normalement ce qui défile dessous ;
//   3. élément fixe (carte, bandeau, fenêtre) qui chevauche la barre du bas ;
//   4. pastilles d'une frise d'étapes qui se chevauchent ;
//   5. même message (toast, alerte) affiché deux fois en même temps ;
//   6. « undefined », « null », « NaN », « [object Object] » dans le texte.
//
// Lecture seule. Chaque règle a été cassée délibérément pour vérifier qu'elle
// échoue (voir scripts/controleEcran.test.mjs).

export async function controlerEcran(page, etiquette) {
  const r = await page.evaluate(() => {
    // Largeur de l'ÉCRAN, pas de la fenêtre de mise en page : sur téléphone,
    // un élément trop large élargit innerWidth (700 px pour un écran de 390 —
    // la page s'affiche dézoomée) et le débordement devenait invisible.
    const W = Math.min(window.innerWidth, window.screen?.width || window.innerWidth), H = window.innerHeight;
    const out = [];
    const visible = (el) => {
      if (!el.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true })) return false;
      if (el.closest("details:not([open])")) return false;
      const b = el.getBoundingClientRect();
      return b.width > 0 && b.height > 0;
    };
    // Conteneur qui défile ou découpe VOLONTAIREMENT (carrousel, barre
    // d'onglets) : body et html exclus — un « overflow-x: hidden » posé sur la
    // page masque le débordement au lieu de l'empêcher (le contenu est coupé
    // à droite, le défaut signalé au lot 4).
    const defileX = (el) => {
      for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (/(auto|scroll|hidden|clip)/.test(s.overflowX)) return true;
      }
      return false;
    };
    const nom = (el) => `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}.${String(el.className || "").split(" ")[0].slice(0, 30)} « ${(el.innerText || el.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ").slice(0, 40)} »`;

    // Barre du bas (mobile) : élément fixe collé en bas, pleine largeur.
    const fixes = [...document.querySelectorAll("body *")].filter((el) => {
      const s = getComputedStyle(el);
      return (s.position === "fixed" || s.position === "sticky") && visible(el);
    });
    const barreBas = fixes.find((el) => { const b = el.getBoundingClientRect(); return b.bottom >= H - 2 && b.width >= W - 2 && b.height < 120; });
    const barreHaut = fixes.find((el) => { const b = el.getBoundingClientRect(); return b.top <= 2 && b.width >= W - 2 && b.height < 120; });
    const hautBas = barreBas ? barreBas.getBoundingClientRect().top : H;
    const basHaut = barreHaut ? barreHaut.getBoundingClientRect().bottom : 0;

    // 1. Débordement horizontal : un élément qui commence dans l'écran et
    // dépasse à droite (les tiroirs entièrement hors écran ne comptent pas).
    // Un élément fixe (barre du bas) ne fait que suivre la fenêtre élargie :
    // symptôme, jamais coupable. Un TEXTE qui dépasse de sa boîte (nowrap)
    // n'a pas de rectangle à lui : on le repère par le scrollWidth de son
    // parent (phrase de repli international du catalogue, 25/12). Le plus
    // profond des candidats est retenu, c'est lui qu'il faut corriger.
    const sousFixe = (el) => { for (let p = el; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).position === "fixed") return true; return false; };
    const coupable = [...document.querySelectorAll("body *")].filter((el) => {
      if (!visible(el)) return false;
      const b = el.getBoundingClientRect();
      if (b.left >= W) return false;
      const deborde = b.right > W + 1
        || (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0 && getComputedStyle(el).overflowX === "visible" && b.left + el.scrollWidth > W + 1);
      return deborde && !defileX(el) && !sousFixe(el);
    }).pop();
    if (coupable) out.push(`page plus large que l'écran (contenu coupé à droite) : ${nom(coupable)} jusqu'à ${Math.round(coupable.getBoundingClientRect().right)} px pour ${W}`);
    else if (document.documentElement.scrollWidth > W + 1 || window.innerWidth > W + 1) out.push(`page plus large que l'écran (${document.documentElement.scrollWidth} px pour ${W})`);

    // 2. Cibles recouvertes (seulement celles entièrement dans la zone utile).
    for (const el of document.querySelectorAll("a[href], button, input:not([type=hidden]), select, textarea, [role=button], [role=tab]")) {
      if (!visible(el) || el.disabled) continue;
      if (barreBas?.contains(el) || barreHaut?.contains(el)) continue;
      // Lien sur plusieurs lignes : le centre de son cadre global peut tomber
      // sur le mot voisin — on vise le centre de son PREMIER morceau de ligne.
      const morceaux = el.getClientRects();
      const b = morceaux.length > 1 ? morceaux[0] : el.getBoundingClientRect();
      if (b.top < basHaut || b.bottom > hautBas || b.left < 0 || b.right > W) continue;
      const x = b.left + b.width / 2, y = b.top + b.height / 2;
      const dessus = document.elementFromPoint(x, y);
      if (!dessus || el.contains(dessus) || dessus.contains(el) || el.closest("label")?.contains(dessus)) continue;
      // Fenêtre flottante voulue (guide de bienvenue, boîte de dialogue) : elle
      // recouvre ce qui est dessous tant qu'elle est ouverte, c'est son rôle.
      if (dessus.closest("[role=dialog], [aria-modal=true]")) continue;
      // Message éphémère (toast) : quelques secondes, fermable par ×, il passe
      // au-dessus de tout par conception — pas un recouvrement permanent.
      if (dessus.closest("[class*=toast], [class*=Toast]")) continue;
      const lbl = el.id ? document.querySelector(`label[for="${el.id}"]`) : null;
      if (lbl?.contains(dessus)) continue;
      out.push(`${nom(el)} recouvert par ${nom(dessus)}`);
      if (out.length > 12) break;
    }

    // 3. Élément fixe qui passe sous la barre du bas.
    if (barreBas) {
      for (const el of fixes) {
        if (el === barreBas || barreBas.contains(el) || el.contains(barreBas)) continue;
        const b = el.getBoundingClientRect();
        if (b.height < 8 || b.bottom <= hautBas + 1 || b.top >= H) continue;
        // Petits boutons ronds (discussion, retour en haut) tolérés s'ils sont au-dessus.
        out.push(`${nom(el)} passe sous la barre du bas (bas ${Math.round(b.bottom)}, barre à ${Math.round(hautBas)})`);
      }
    }

    // 4. Frise d'étapes : pastilles qui se chevauchent.
    for (const frise of document.querySelectorAll("[class*=stepper]")) {
      const dots = [...frise.querySelectorAll("[class*=stepDot]")].filter(visible).map((d) => d.getBoundingClientRect());
      for (let i = 1; i < dots.length; i++) {
        if (dots[i].left < dots[i - 1].right - 1) { out.push(`frise d'étapes : pastilles ${i} et ${i + 1} se chevauchent`); break; }
      }
    }

    // 5. Même message affiché deux fois.
    const msgs = [...document.querySelectorAll("[role=alert], [role=status], [class*=toast], [class*=Toast]")]
      .filter(visible).map((e) => (e.innerText || "").trim().replace(/\s+/g, " ")).filter((t) => t.length > 3);
    const vus = new Set();
    for (const m of msgs) { if (vus.has(m)) out.push(`message affiché deux fois : « ${m.slice(0, 60)} »`); vus.add(m); }

    // 6. Valeurs techniques dans le texte affiché (hors champs de saisie).
    const texte = document.body.innerText;
    const m = texte.match(/[^\n]{0,30}\b(undefined|NaN|\[object Object\])\b[^\n]{0,20}|[^\n]{0,30}(?<![\w-])null(?![\w-])[^\n]{0,20}/);
    if (m) out.push(`valeur technique affichée : « ${m[0].trim().slice(0, 70)} »`);

    return out;
  });
  return r.map((a) => `[${etiquette}] ${a}`);
}

// Double appui sur un bouton qui envoie une requête : deux appuis rapprochés
// ne doivent produire qu'UN envoi correspondant à `motif` (URL, méthode non GET).
export async function doubleAppui(page, locator, motif) {
  const envois = [];
  const ecoute = (req) => { if (req.method() !== "GET" && motif.test(req.url())) envois.push(req.url()); };
  page.on("request", ecoute);
  await locator.evaluate((e) => e.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(300);
  const b = await locator.boundingBox();
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  await page.waitForTimeout(1500);
  page.off("request", ecoute);
  return envois.length;
}
