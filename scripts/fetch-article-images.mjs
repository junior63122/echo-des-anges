#!/usr/bin/env node
// Photos libres de droits pour des articles précis, depuis Wikimedia Commons.
// Un article qui porte « imageCommons » (nom exact « File:… » ou liste de requêtes) et pas encore
// d'« image » reçoit la première photo sous licence libre qui convient ; l'auteur et la licence sont
// crédités sous la photo. Les photos écartées après relecture vont dans img/entreprises/exclues.json.
// Usage : node scripts/fetch-article-images.mjs

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIR = join(ROOT, "img", "entreprises");
const DB = join(ROOT, "articles.json");
const UA = "EchoDesAnges/1.0 (https://echodesanges.fr/) Node.js";
const LICENCES_OK = /^(cc0|public domain|pd|cc by(-sa)? \d|cc-by(-sa)?-\d)/i;
// Détection des doublons visuels (même photo publiée sous deux adresses Commons).
let sharp = null;
try { sharp = (await import("sharp")).default; } catch {}
// Auteur affiché dans le crédit : sans les liens de pages Wikipédia (« ( talk · contribs ) », « User: »), sans tiret
// cadratin (règle éditoriale) ni entité HTML restée dans la fiche Commons (veille du 23/12/2026).
export function nettoyerAuteur(t) {
  return String(t || "").replace(/&amp;/g, "&").replace(/\(\s*(?:talk|discussion|contribs?|contributions)(?:\s*[·|]\s*(?:talk|contribs?|contributions))*\s*\)/gi, "")
    .replace(/\s+on\s+[a-z-]*\s*Wikipedia(?:-[a-z]+)?\s*\.?/gi, "").replace(/\bUser:\s*/g, "").replace(/\s*\[\s*\d+\s*\]/g, "")
    .replace(/\s*[—·]\s*/g, ", ").replace(/\s+([.,;:)])/g, "$1").replace(/\(\s+/g, "(").replace(/\s{2,}/g, " ").replace(/^[\s,.;:]+|[\s,;:]+$/g, "").slice(0, 80);
}

export const SEUIL_DOUBLON = 20; // bits différents sur 256
export async function empreinte(buf) {
  if (!sharp) return null;
  try {
    const px = await sharp(buf).greyscale().resize(17, 16, { fit: "fill" }).raw().toBuffer();
    let h = 0n;
    for (let i = 0; i < 256; i++) { const y = i >> 4, x = i & 15; if (px[y * 17 + x] > px[y * 17 + x + 1]) h |= 1n << BigInt(i); }
    return h;
  } catch { return null; }
}
export const distance = (a, b) => { let x = a ^ b, n = 0; while (x) { n += Number(x & 1n); x >>= 1n; } return n; };
const empreintes = [];
const stripHtml = (s) => String(s || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

async function api(params) {
  const url = "https://commons.wikimedia.org/w/api.php?" + new URLSearchParams({ action: "query", format: "json", prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiurlwidth: "1280", ...params });
  const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(12000) });
  const txt = await res.text();
  if (!res.ok || !txt.trim().startsWith("{")) throw new Error(`HTTP ${res.status} ${res.headers.get("content-type")} : ${txt.replace(/\s+/g, " ").slice(0, 200)}`);
  const pages = Object.values(JSON.parse(txt).query?.pages || {});
  return pages.sort((a, b) => (a.index || 0) - (b.index || 0)).map((p) => {
    const ii = p.imageinfo?.[0] || {}; const m = ii.extmetadata || {};
    return { titre: p.title, mime: ii.mime, w: ii.width, h: ii.height, thumb: ii.thumburl, page: ii.descriptionurl,
      licence: stripHtml(m.LicenseShortName?.value), auteur: nettoyerAuteur(stripHtml(m.Artist?.value)), restrictions: stripHtml(m.Restrictions?.value) };
  });
}
// Repli : Openverse (catalogue de photos sous licence Creative Commons, dont Wikimedia et Flickr).
async function openverse(q) {
  const url = "https://api.openverse.org/v1/images/?" + new URLSearchParams({ q, license: "cc0,pdm,by,by-sa", aspect_ratio: "wide", size: "large", page_size: "20", mature: "false" });
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(12000) });
  const txt = await res.text();
  if (!res.ok || !txt.trim().startsWith("{")) throw new Error(`Openverse HTTP ${res.status} : ${txt.replace(/\s+/g, " ").slice(0, 200)}`);
  return (JSON.parse(txt).results || []).filter((x) => x.url && /\.jpe?g($|\?)/i.test(x.url) && (x.width || 0) >= 1200 && (x.width || 0) <= 3200 && x.creator).map((x) => ({
    titre: x.title, mime: "image/jpeg", w: x.width, h: x.height, thumb: x.url, page: x.foreign_landing_url,
    licence: `${x.license === "pdm" ? "Domaine public" : x.license === "cc0" ? "CC0" : `CC ${x.license.toUpperCase()} ${x.license_version || ""}`.trim()}`,
    auteur: nettoyerAuteur(x.creator), source: x.source === "wikimedia" ? "Wikimedia Commons" : x.source === "flickr" ? "Flickr" : x.provider || x.source, restrictions: "",
  }));
}

const convient = (x, exact) => x.mime === "image/jpeg" && x.thumb && x.w >= (exact ? 800 : 1200) && (exact || x.w > x.h * 1.15)
  && LICENCES_OK.test(x.licence) && !/trademark|personality/i.test(x.restrictions) && x.auteur;

// Pertinence : le titre de la photo doit contenir au moins un mot significatif de la recherche
// (évite les résultats sans rapport, comme une rose pour un tournoi de tennis).
const VIDES = new Set(["night", "view", "photo", "image", "the", "and", "les", "des", "une", "dans", "with", "from", "pour", "france", "french", "riviera", "cote", "azur", "city", "ville", "centre", "center", "old", "new", "vue"]);
const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ");
const pertinent = (titre, q) => {
  const t = ` ${norm(titre)} `;
  const mots = norm(q).split(" ").filter((m) => m.length >= 4 && !VIDES.has(m));
  // Plusieurs mots significatifs : il en faut au moins deux dans le titre de la photo (un seul mot commun donne trop de hors-sujet).
  const trouves = mots.filter((m) => t.includes(` ${m}`)).length;
  return !mots.length || trouves >= Math.min(2, mots.length);
};

async function main() {
  mkdirSync(DIR, { recursive: true });
  const exclues = existsSync(join(DIR, "exclues.json")) ? JSON.parse(readFileSync(join(DIR, "exclues.json"), "utf8")) : [];
  const articles = JSON.parse(readFileSync(DB, "utf8"));
  const prises = new Set(articles.map((a) => a.image?.page).filter(Boolean));
  // Empreinte visuelle de chaque photo déjà publiée (16 x 16 niveaux de gris), pour refuser les doublons.
  for (const x of articles) {
    if (x.lang === "en" || !x.image?.src || x.image.couverture || !existsSync(join(ROOT, x.image.src))) continue;
    const e = await empreinte(readFileSync(join(ROOT, x.image.src)));
    if (e !== null) empreintes.push(e);
  }
  if (!sharp) console.warn("sharp absent : pas de contrôle visuel des doublons (seulement par adresse).");
  let n = 0;
  // Nouveaux articles sans recherche de photo : requêtes tirées du titre (noms propres, lieux), du plus précis au plus général.
  const LIEUX = ["Sophia Antipolis", "Saint-Tropez", "Saint-Laurent-du-Var", "Villefranche-sur-Mer", "Cagnes-sur-Mer", "Juan-les-Pins", "Monte-Carlo", "Antibes", "Cannes", "Nice", "Monaco", "Menton", "Grasse", "Fréjus", "Toulon", "Marseille", "Mougins", "Vence", "Hyères", "Isola 2000"];
  const autoRequetes = (a) => {
    const t = `${a.titre} ${a.chapo || ""}`;
    const propres = [...a.titre.matchAll(/(?:^|[\s«(])(\p{Lu}[\p{L}'’-]+(?:\s+(?:de|des|du|la|le|d’|d')?\s*\p{Lu}[\p{L}'’-]+){1,3})/gu)].map((m) => m[1].trim());
    const lieux = LIEUX.filter((l) => t.includes(l));
    const q = [...propres.map((p) => (lieux[0] && !p.includes(lieux[0]) ? `${p} ${lieux[0]}` : p)), ...propres, ...lieux.map((l) => `${l} ${a.section === "Sport" ? "stade" : a.section === "Culture" ? "musée" : "vue"}`), ...lieux];
    return [...new Set(q)].filter((x) => x.length > 3).slice(0, 5);
  };
  // Budget de temps par passe : le travail est enregistré au fur et à mesure, la passe suivante reprend la suite.
  const DEBUT = Date.now(), BUDGET = (+process.env.PHOTOS_MINUTES || 40) * 60e3;
  const enregistrer = () => writeFileSync(DB, JSON.stringify(articles, null, 2) + "\n");
  for (const a of articles) {
    if (Date.now() - DEBUT > BUDGET) { console.log("Budget de temps atteint : la suite à la prochaine passe."); break; }
    if (!a.image && !a.imageCommons && a.lang !== "en" && a.photo !== false && a.type !== "revue") { const q = autoRequetes(a); if (q.length) a.imageCommons = q; }
    if (a.image || !a.imageCommons || a.lang === "en") continue;
    // Recherche déjà tentée sans succès avec les mêmes requêtes : on ne la refait pas à chaque passe.
    if (a.imageEchec && a.imageEchec === JSON.stringify(a.imageCommons)) continue;
    const demandes = [].concat(a.imageCommons);
    // Une même photo peut avoir plusieurs adresses sur Commons : on compare aussi l'image elle-même
    // avec celles déjà publiées, et on passe au candidat suivant si c'est un doublon.
    const refusees = new Set();
    let choix = null, contenu = null, echecTelechargement = false;
    for (let essai = 0; essai < 4 && !contenu; essai++) {
      choix = null;
      const libre = (x) => !exclues.includes(x.page) && !prises.has(x.page) && !refusees.has(x.page);
      for (const q of demandes) {
        try {
          const res = q.startsWith("File:") ? await api({ titles: q }) : await api({ generator: "search", gsrnamespace: "6", gsrsearch: `${q} filetype:bitmap`, gsrlimit: "20" });
          choix = res.find((x) => convient(x, q.startsWith("File:")) && (q.startsWith("File:") || pertinent(x.titre, q)) && libre(x));
        } catch (e) { console.warn(`  ${a.id} ✗ Commons « ${q} » : ${e.message}`); }
        if (!choix && !q.startsWith("File:")) {
          try { choix = (await openverse(q)).find((x) => pertinent(x.titre, q) && libre(x)); }
          catch (e) { console.warn(`  ${a.id} ✗ Openverse « ${q} » : ${e.message}`); }
        }
        if (choix) break;
      }
      if (!choix) break;
      const r = await fetch(choix.thumb, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) { console.warn(`  ${a.id} ✗ téléchargement HTTP ${r.status}`); echecTelechargement = true; break; }
      const buf = Buffer.from(await r.arrayBuffer());
      const e = await empreinte(buf);
      if (e !== null && empreintes.some((x) => distance(x, e) <= SEUIL_DOUBLON)) {
        console.warn(`  ${a.id} ✗ « ${choix.titre} » : photo déjà utilisée par un autre article, candidat suivant`);
        refusees.add(choix.page);
        continue;
      }
      if (e !== null) empreintes.push(e);
      contenu = buf;
    }
    if (echecTelechargement) continue;
    if (!contenu) { console.warn(`- ${a.id} : aucune photo libre trouvée`); a.imageEchec = JSON.stringify(a.imageCommons); continue; }
    const fichier = `img/entreprises/${a.id.slice(0, 80)}.jpg`; // identifiant complet, date comprise : aucun fichier partagé
    writeFileSync(join(ROOT, fichier), contenu);
    const image = { src: fichier, credit: `${choix.auteur} / ${choix.source || "Wikimedia Commons"} (${choix.licence})`, page: choix.page, paysage: choix.w > choix.h, legende: a.imageLegende || { fr: "", en: "" } };
    // La traduction anglaise partage la même photo.
    for (const x of articles) if (x === a || (x.lang === "en" && x.id.replace(/^((?:archive-)?\d{4}-\d\d-\d\d)-en-/, "$1-") === a.id)) x.image = image;
    prises.add(choix.page);
    delete a.imageEchec;
    n++;
    console.log(`+ ${a.id} ← ${choix.titre} (${choix.licence}, ${choix.auteur})`);
    if (n % 10 === 0) enregistrer();
  }
  enregistrer();
  console.log(`${n} photo(s) ajoutée(s).`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main();
