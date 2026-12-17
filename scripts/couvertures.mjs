#!/usr/bin/env node
// Couvertures graphiques pour les articles sans photo juste.
// Quand le robot des photos a épuisé ses recherches sans trouver de photo libre qui corresponde
// au sujet (« imageEchec »), l'article reçoit une couverture aux couleurs du journal : emblème,
// rubrique et titre. Elle est propre à chaque article (jamais partagée) et indiquée comme
// « Illustration », pas comme une photo. La version anglaise a sa propre couverture.
// Usage : node scripts/couvertures.mjs   (nécessite sharp)
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const req = createRequire(process.env.SHARP_DIR ? join(process.env.SHARP_DIR, "x.js") : import.meta.url);
const sharp = req("sharp");
const DB = join(ROOT, "articles.json");
const DIR = join(ROOT, "img", "couvertures");
const RUBRIQUES = {
  Business: ["Économie", "Business"], Finance: ["Finance", "Finance"], "Événementiel": ["Événementiel", "Events"],
  Culture: ["Culture", "Culture"], Sorties: ["Sorties", "Going out"], Tech: ["Tech", "Tech"],
  International: ["International", "World"], "Nice & Côte d'Azur": ["Nice & Côte d'Azur", "French Riviera"], Sport: ["Sport", "Sport"],
};
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// Découpe du titre en lignes d'environ n signes, sans couper les mots.
function lignes(texte, n) {
  const out = []; let cur = "";
  // La ponctuation double (: ; ? !) et le « » restent collés au mot voisin.
  for (const mot of texte.replace(/\s+/g, " ").trim().replace(/ ([:;?!»])/g, "\u00a0$1").replace(/« /g, "«\u00a0").split(" ")) {
    if ((cur + " " + mot).trim().length > n && cur) { out.push(cur); cur = mot; } else cur = (cur + " " + mot).trim();
  }
  if (cur) out.push(cur);
  return out;
}
function svg(a, en) {
  const rub = (RUBRIQUES[a.section] || [a.section, a.section])[en ? 1 : 0].toUpperCase();
  // Taille du titre adaptée à sa longueur : 3 à 6 lignes au plus, dans la zone visible
  // même quand la vignette est recadrée en 3:2 (x de 100 à 1180).
  let taille = 66, l = lignes(a.titre, 24);
  if (l.length > 4) { taille = 54; l = lignes(a.titre, 30); }
  if (l.length > 5) { taille = 46; l = lignes(a.titre, 35); l = l.slice(0, 6); }
  const hauteur = l.length * taille * 1.18;
  const y0 = 360 - hauteur / 2 + taille * 0.85 + 20;
  const vagues = [0, 1, 2].map((i) => `<path d="M${-40 + i * 70} ${760 - i * 40} C ${300 + i * 60} ${700 - i * 60}, ${640 + i * 40} ${560 - i * 70}, ${1320} ${330 - i * 80}" stroke="#2b8fd6" stroke-opacity="${0.16 - i * 0.04}" stroke-width="${46 - i * 12}" fill="none" stroke-linecap="round"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#13263c"/><stop offset="1" stop-color="#0c1a2b"/></linearGradient></defs>
  <rect width="1280" height="720" fill="url(#g)"/>${vagues}
  <path transform="translate(144 84) scale(1.6)" fill="#f6f1e7" d="M14.93 11.7Q14.55 11.89 14.17 12.2Q12.53 13.48 12.51 14.71Q12.45 16.28 14.97 18.46Q16.01 19.38 16.65 19.98Q16.79 20.1 16.91 20.08Q17.03 20.06 17.13 19.94Q17.61 19.34 18.41 18.4Q19.53 17.08 20.59 17.22Q21.65 17.36 22.69 18.14Q24.49 19.56 25.47 18.94Q25.99 18.6 26.30 18.89Q26.61 19.18 26.25 19.72Q25.75 20.4 25.24 21.08Q24.73 21.75 24.05 22.34Q22.65 23.56 20.99 22.11Q19.19 20.66 18.23 20.86Q18.05 20.9 17.99 21.08Q17.93 21.25 18.07 21.4Q20.31 23.86 20.49 25.7Q20.69 28.25 13.89 31.98Q13.41 32.24 13.18 31.94Q12.95 31.64 13.35 31.28Q15.67 29.56 15.73 28.34Q15.79 27.52 14.98 26.4Q14.17 25.28 12.13 23.42Q7.99 19.66 8.03 17.18Q8.03 14.89 11.47 12.75Q11.59 12.7 12.45 12.19Q13.31 11.68 13.69 11.39Q13.87 11.23 13.83 11.04Q13.25 8.3 10.39 8.3Q7.53 8.3 5.97 11.86Q4.41 15.41 5.12 21.17Q5.83 26.92 9.83 30.59Q13.83 34.26 18.97 34.26Q21.81 34.26 24.93 32.74Q25.43 32.52 25.64 32.84Q25.85 33.16 25.41 33.54Q20.63 37.32 14.49 37.32Q8.35 37.32 4.35 32.49Q0.35 27.66 0.05 23.04Q-0.36 16.36 2.59 11.71Q5.55 7.07 10.07 7.07Q11.91 7.07 13.02 8.01Q14.13 8.94 14.55 10.23Q14.61 10.41 14.75 10.44Q14.85 10.48 14.97 10.46L15.05 10.41Q16.81 9.12 18.31 7.55Q18.97 7.05 19.82 7.51Q20.67 7.96 21.39 8.32Q22.05 8.7 23.05 9.21Q24.05 9.73 25.05 9.28Q25.51 8.98 25.75 9.23Q25.99 9.48 25.69 9.82Q24.67 10.82 23.79 11.61Q22.91 12.39 22.07 13.16Q21.87 13.32 21.60 13.31Q21.33 13.3 20.89 13.05Q17.43 11.37 16.11 11.37Q15.53 11.39 14.93 11.7ZM15.51 7.60H14.77L16.37 2.84Q17.01 0.96 17.53 0.51Q18.13 0.0 18.95 0.0Q20.85 0.0 20.85 1.44Q20.85 2.44 19.33 3.91Z"/>
  <text x="230" y="140" font-family="DejaVu Sans, Liberation Sans, sans-serif" font-weight="700" font-size="26" letter-spacing="3" fill="#5fb0ea">${esc(rub)}</text>
  <rect x="140" y="${y0 - taille - 18}" width="72" height="5" fill="#2b8fd6"/>
  ${l.map((t, i) => `<text x="140" y="${y0 + i * taille * 1.18}" font-family="DejaVu Serif, Liberation Serif, serif" font-weight="700" font-size="${taille}" fill="#ffffff">${esc(t)}</text>`).join("\n  ")}
  <text x="140" y="652" font-family="DejaVu Serif, Liberation Serif, serif" font-style="italic" font-weight="700" font-size="30" fill="#ffffff">L'Écho <tspan fill="#5fb0ea" font-size="22">des</tspan> Anges</text>
</svg>`;
}

const articles = JSON.parse(readFileSync(DB, "utf8"));
const parId = new Map(articles.map((a) => [a.id, a]));
const jumeau = (a) => parId.get(a.id.replace(/^((?:archive-)?\d{4}-\d\d-\d\d)-en-/, "$1-"));
mkdirSync(DIR, { recursive: true });
let n = 0;
for (const a of articles) {
  if (a.image || a.photo === false) continue;
  const en = a.lang === "en";
  const ref = en ? jumeau(a) : a;
  // Seulement quand la recherche de photo est épuisée pour l'article (ou sa version française).
  if (!ref || !ref.imageEchec || (ref !== a && ref.image && !ref.image.couverture)) continue;
  const src = `img/couvertures/${a.id.slice(0, 90)}.jpg`;
  if (!existsSync(join(ROOT, src))) await sharp(Buffer.from(svg(a, en))).jpeg({ quality: 86, mozjpeg: true }).toFile(join(ROOT, src));
  a.image = { src, credit: "L'Écho des Anges", couverture: true, paysage: true, legende: { fr: "", en: "" } };
  n++;
}
writeFileSync(DB, JSON.stringify(articles, null, 2) + "\n");
console.log(`${n} couverture(s) créée(s).`);
