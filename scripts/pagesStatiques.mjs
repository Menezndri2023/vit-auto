#!/usr/bin/env node
// Pages publiques pré-remplies — lancé après `vite build` (npm run build).
//
// Le site est une application React rendue dans le navigateur : sans
// JavaScript, chaque adresse renvoyait le même index.html, avec le titre et la
// description de l'accueil et un écran de chargement pour tout contenu. Google
// exécute le JavaScript ; la plupart des robots des moteurs de réponse (ChatGPT,
// Perplexity, Claude…) et des aperçus de liens, NON. Ils voyaient donc VIT AUTO
// sans le moindre texte.
//
// Ce script écrit, pour chaque page publique et chacune des cinq langues,
// dist/<langue>/<page>/index.html : le même index.html, avec le titre, la
// description, le canonical et les hreflang de la page, et son contenu
// (titres, paragraphes, questions-réponses) en HTML simple dans #root. React
// remplace ce contenu en montant l'application, comme il remplace déjà l'écran
// de chargement. Tout le texte vient des fichiers de traduction : la page
// statique dit exactement ce que dit l'application, dans la même langue.
//
// Vercel sert un fichier existant avant d'appliquer les réécritures
// (vercel.json) ; scripts/servirAvecCsp.mjs fait de même en local.
import fs from "node:fs";
import path from "node:path";
import dict from "../src/i18n/translations.js";
import { LANGUES, LANGUE_DEFAUT } from "../src/i18n/langueUrl.js";

const SITE = "https://vit-auto.com";
const racine = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const DIST = path.resolve(process.argv[2] || path.join(racine, "dist"));

// ── Traductions ─────────────────────────────────────────────────────────────
// Une clé absente casse le build : mieux vaut un échec local qu'une page
// publiée avec un trou ou une clé brute à la place du texte.
const EMO = /\p{Extended_Pictographic}\uFE0F?/gu;
const tr = (cle, l) => {
  const e = dict[cle];
  if (!e) throw new Error(`pagesStatiques : clé de traduction inconnue « ${cle} »`);
  return String(e[l] ?? e[LANGUE_DEFAUT]).replace(EMO, "").replace(/\s*→\s*$/, "").replace(/\s+/g, " ").trim();
};
const echapper = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const chemin = (page, l) => (l === LANGUE_DEFAUT ? page : page === "/" ? `/${l}` : `/${l}${page}`);

// ── Blocs de contenu ────────────────────────────────────────────────────────
// h(…) : titre de section ; p(…) : paragraphe ; liste([[titre, desc], …]) ;
// qr(…) : questions-réponses (servent aussi au JSON-LD FAQPage).
const h = (cle) => ({ h: cle });
const p = (...cles) => ({ p: cles });
const liste = (...paires) => ({ liste: paires });
const qr = (...paires) => ({ qr: paires });
const serie = (prefixe, n, titre = "title", desc = "desc") =>
  Array.from({ length: n }, (_, i) => [`${prefixe}${i + 1}.${titre}`, `${prefixe}${i + 1}.${desc}`]);

// Questions de la FAQ, dans l'ordre du fichier, groupées par catégorie.
const FAQ_CATS = ["booking", "payment", "delivery", "partners", "ie", "security"];
const faqDe = (cat) => Object.keys(dict).filter((k) => new RegExp(`^faq\\.${cat}\\.\\d+\\.q$`).test(k)).map((q) => [q, q.replace(/\.q$/, ".a")]);

export const PAGES = [
  {
    route: "/", titre: "home.metaTitle", desc: "home.metaDesc", h1: ["home.metaTitle"],
    blocs: [
      p("home.metaDesc"),
      h("svc.sectionTitle"),
      liste(["svc.shortRent.title", "svc.shortRent.desc"], ["svc.sale.title", "svc.sale.desc"], ["svc.driver.title", "svc.driver.desc"],
        ["svc.delivery.title", "svc.delivery.desc"], ["svc.ie.title", "svc.ie.desc"], ["svc.leasing.title", "svc.leasing.desc"]),
      h("home.leisureTitle"), p("home.leisureSub"),
      h("pourquoi.diffTitle"), liste(...serie("pourquoi.w", 6)),
      h("part.metaTitle"), p("part.heroDesc"),
    ],
  },
  {
    route: "/partenaires", titre: "part.metaTitle", desc: "part.metaDesc", h1: ["part.h1a", "part.h1b"],
    blocs: [
      // Même ordre que la page (version courte du 2026-12-16).
      p("part.heroDesc"),
      h("part.whyTitle"), liste(...["b1", "b4", "b2"].map((c) => [`part.${c}.title`, `part.${c}.desc`])),
      h("part.howTitle"), liste(...serie("part.s", 4)),
      h("part.commTitle"), p("part.commSub", "part.commDesc", "faq.partners.2.a"),
      h("part.founderTitle"), p("part.founderDesc"),
      liste(...[1, 2, 3, 4, 5].map((n) => [null, `part.f${n}.label`])), p("part.founderWindow"),
    ],
  },
  {
    route: "/plans", titre: "plans.hero.title", desc: "plans.metaDesc", h1: ["plans.hero.title"],
    blocs: [
      p("plans.hero.sub"),
      h("plans.choose.title"), p("plans.choose.sub", "plans.choose.sub2"),
      h("plans.founder.title"), p("plans.founder.sub"),
      h("cmp.titre"), p("cmp.sous"),
      h("plans.comm.title"), p("plans.comm.sub", "faq.partners.2.a"),
      h("plans.how.title"), liste(...[1, 2, 3, 4].map((n) => [`plans.how${n}`, `plans.how${n}d`])),
      h("plans.cta.title"), p("plans.cta.sub"),
    ],
  },
  {
    route: "/pourquoi", titre: "pourquoi.metaTitle", desc: "pourquoi.metaDesc", h1: ["pourquoi.h1"],
    blocs: [
      p("pourquoi.metaDesc"),
      h("pourquoi.servicesTitle"), p("pourquoi.servicesSub"),
      liste(["pourquoi.card.rent.title", "pourquoi.card.rent.desc"], ["pourquoi.card.sale.title", "pourquoi.card.sale.desc"],
        ["pourquoi.card.driver.title", "pourquoi.card.driver.desc"], ["pourquoi.card.ie.title", "pourquoi.card.ie.desc"],
        ["pourquoi.card.leasing.title", "pourquoi.card.leasing.desc"], ["pourquoi.card.delivery.title", "pourquoi.card.delivery.desc"],
        ["pourquoi.card.insurance.title", "pourquoi.card.insurance.desc"]),
      h("pourquoi.diffTitle"), p("pourquoi.diffSub"), liste(...serie("pourquoi.w", 6)),
    ],
  },
  {
    route: "/services", titre: "svc.metaTitle", desc: "svc.metaDesc", h1: ["svc.heroTitle1", "svc.heroTitle2"],
    blocs: [
      p("svc.heroDesc"),
      h("svc.sectionTitle"), p("svc.sectionDesc"),
      liste(...["shortRent", "longRent", "delivery", "sale", "driver", "leasing", "corporate", "contract", "ie", "insurance",
        "transport", "customs", "registration", "inspection"].map((s) => [`svc.${s}.title`, `svc.${s}.desc`])),
      h("svc.howTitle"), p("svc.howDesc"), liste(...[1, 2, 3, 4].map((n) => [null, `svc.step${n}.desc`])),
    ],
  },
  {
    route: "/faq", titre: "faq.metaTitle", desc: "faq.metaDesc", h1: ["faq.metaTitle"], faqPage: true,
    blocs: [p("faq.metaDesc"), ...FAQ_CATS.flatMap((c) => [h(`faq.cat.${c}`), qr(...faqDe(c))])],
  },
  {
    route: "/import-export", titre: "footer.svcIE", desc: "ie.metaDesc", h1: ["ie.h1a", "ie.h1b", "ie.h1c"],
    blocs: [
      p("ie.heroDesc"),
      h("ie.svcTitle"), p("ie.svcSub"),
      liste(["ie.svcVehTitle", "ie.svcVehDesc"], ["ie.svcPartsTitle", "ie.svcPartsDesc"], ["ie.svcLogTitle", "ie.svcLogDesc"]),
      h("ie.stepsTitle"), p("ie.stepsSub"),
      h("ie.partsTitle"), p("ie.partsDesc"),
      h("faq.cat.ie"), qr(...faqDe("ie")),
    ],
  },
  {
    route: "/help", titre: "aide.metaTitle", desc: "aide.metaDesc", h1: ["aide.h1"],
    blocs: [p("aide.sub"), qr(...Array.from({ length: 8 }, (_, i) => [`aide.q${i + 1}`, `aide.a${i + 1}`])), p("aide.contactSub")],
  },
];

// Liens communs : la navigation que suivent les robots, dans la langue de la page.
const NAV = PAGES.map((pg) => [pg.route, pg.titre]);

function corps(page, l) {
  const o = [`<h1>${echapper(page.h1.map((k) => tr(k, l)).join(" "))}</h1>`];
  for (const b of page.blocs) {
    if (b.h) o.push(`<h2>${echapper(tr(b.h, l))}</h2>`);
    if (b.p) for (const k of b.p) o.push(`<p>${echapper(tr(k, l))}</p>`);
    if (b.liste) o.push(`<ul>${b.liste.map(([ti, de]) => `<li>${ti ? `<strong>${echapper(tr(ti, l))}</strong> — ` : ""}${echapper(tr(de, l))}</li>`).join("")}</ul>`);
    if (b.qr) o.push(b.qr.map(([q, a]) => `<h3>${echapper(tr(q, l))}</h3><p>${echapper(tr(a, l))}</p>`).join(""));
  }
  o.push(`<nav><ul>${NAV.map(([r, k]) => `<li><a href="${chemin(r, l)}">${echapper(tr(k, l))}</a></li>`).join("")}</ul></nav>`);
  o.push(`<p>VIT AUTO — VIT GLOBAL TECHNOLOGIES GROUP SARLAU, Casablanca, Maroc. contact@vit-auto.com</p>`);
  // Hauteur bornée : sous l'écran de chargement, le texte ne crée pas de barre
  // de défilement le temps que React monte l'application.
  return `<main class="va-statique" style="max-height:100vh;overflow:hidden">${o.join("")}</main>`;
}

function faqJsonLd(page, l) {
  const paires = page.blocs.flatMap((b) => b.qr || []);
  return {
    "@context": "https://schema.org", "@type": "FAQPage", inLanguage: LANGUES.find((x) => x.code === l).htmlLang,
    mainEntity: paires.map(([q, a]) => ({ "@type": "Question", name: tr(q, l), acceptedAnswer: { "@type": "Answer", text: tr(a, l) } })),
  };
}

// Remplace l'attribut `content`/`href` d'une balise trouvée par son motif ;
// une balise introuvable casse le build (index.html a changé de forme).
function poser(html, motif, valeur, nom) {
  if (!motif.test(html)) throw new Error(`pagesStatiques : balise introuvable dans index.html (${nom})`);
  return html.replace(motif, (m, avant, _ancien, apres) => `${avant}${echapper(valeur)}${apres}`);
}

export function genererPage(gabarit, page, l) {
  const langue = LANGUES.find((x) => x.code === l);
  const url = SITE + (chemin(page.route, l) === "/" ? "" : chemin(page.route, l));
  const titre = `${tr(page.titre, l)} — VIT AUTO`, desc = tr(page.desc, l);
  let html = gabarit;
  html = poser(html, /(<html lang=")([^"]*)(")/, langue.htmlLang, "html lang");
  html = html.replace(/<html lang="([^"]*)"/, `<html lang="$1" dir="${langue.dir}"`);
  html = poser(html, /(<title>)([^<]*)(<\/title>)/, titre, "title");
  html = poser(html, /(<meta name="description" content=")([^"]*)(")/, desc, "description");
  html = poser(html, /(<link rel="canonical" href=")([^"]*)(")/, url, "canonical");
  html = poser(html, /(<meta property="og:url"\s+content=")([^"]*)(")/, url, "og:url");
  html = poser(html, /(<meta property="og:title"\s+content=")([^"]*)(")/, titre, "og:title");
  html = poser(html, /(<meta property="og:description"\s+content=")([^"]*)(")/, desc, "og:description");
  html = poser(html, /(<meta property="og:locale"\s+content=")([^"]*)(")/, langue.htmlLang.replace("-", "_"), "og:locale");
  html = poser(html, /(<meta name="twitter:title"\s+content=")([^"]*)(")/, titre, "twitter:title");
  html = poser(html, /(<meta name="twitter:description"\s+content=")([^"]*)(")/, desc, "twitter:description");
  const alternates = [...LANGUES.map((x) => [x.htmlLang, chemin(page.route, x.code)]), ["x-default", page.route]]
    .map(([hl, c]) => `<link rel="alternate" hreflang="${hl}" href="${SITE}${c === "/" ? "" : c}" />`).join("\n    ");
  const ld = page.faqPage ? `\n    <script type="application/ld+json">${JSON.stringify(faqJsonLd(page, l)).replace(/</g, "\\u003c")}</script>` : "";
  html = html.replace("</head>", `    ${alternates}${ld}\n  </head>`);
  if (!html.includes('<div id="root">')) throw new Error("pagesStatiques : <div id=\"root\"> introuvable");
  return html.replace('<div id="root">', `<div id="root">${corps(page, l)}`);
}

// ── Écriture ────────────────────────────────────────────────────────────────
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const source = path.join(DIST, "index.html");
  if (!fs.existsSync(source)) { console.error(`pagesStatiques : ${source} introuvable — lancer vite build d'abord.`); process.exit(1); }
  const gabarit = fs.readFileSync(source, "utf8");
  if (gabarit.includes('class="va-statique"')) { console.error("pagesStatiques : dist/index.html déjà traité."); process.exit(1); }
  let n = 0;
  // L'accueil français EST dist/index.html : il est écrit en dernier, pour que
  // chaque page soit construite à partir du gabarit d'origine.
  const ordre = PAGES.flatMap((pg) => LANGUES.map((x) => [pg, x.code])).sort(([a, la], [b, lb]) =>
    (a.route === "/" && la === LANGUE_DEFAUT) - (b.route === "/" && lb === LANGUE_DEFAUT));
  for (const [pg, l] of ordre) {
    const c = chemin(pg.route, l);
    const f = c === "/" ? source : path.join(DIST, c, "index.html");
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, genererPage(gabarit, pg, l));
    n++;
  }
  console.log(`pagesStatiques : ${n} pages publiques pré-remplies (${PAGES.length} pages × ${LANGUES.length} langues).`);
}
