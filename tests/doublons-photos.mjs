#!/usr/bin/env node
// Une photo ne sert qu'à un seul article : compare l'image elle-même (empreinte visuelle),
// pas seulement le nom du fichier ou l'adresse Commons. Usage : node tests/doublons-photos.mjs
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { empreinte, distance, SEUIL_DOUBLON } from "../scripts/fetch-article-images.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const articles = JSON.parse(readFileSync(join(ROOT, "articles.json"), "utf8"));
const vues = [];
let problemes = 0;
for (const a of articles) {
  if (a.lang === "en" || !a.image?.src || a.image.couverture) continue;
  const f = join(ROOT, a.image.src);
  if (!existsSync(f)) { console.log(`✗ ${a.id} : fichier ${a.image.src} absent`); problemes++; continue; }
  const e = await empreinte(readFileSync(f));
  if (e === null) { console.log("✗ sharp absent : contrôle impossible"); process.exit(1); }
  const meme = vues.find((v) => distance(v.e, e) <= SEUIL_DOUBLON);
  if (meme) { console.log(`✗ même photo : ${meme.id} et ${a.id}`); problemes++; }
  else vues.push({ id: a.id, e });
}
console.log(`${vues.length} photos comparées. ${problemes} problème(s)`);
process.exit(problemes ? 1 : 0);
