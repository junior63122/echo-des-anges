// Signale les pages du journal aux moteurs de recherche par IndexNow (gratuit, sans compte, sans IA) :
// Bing (et par lui DuckDuckGo, Qwant, Ecosia, la recherche de ChatGPT), Yandex, Seznam, Naver.
// Lancé par « Site - publication » juste après la mise en ligne. Par défaut, seules les pages modifiées depuis
// la veille (lastmod des plans du site) et les articles du plan Google News ; TOUT=1 : toutes les pages.
// La clé est publique par construction : elle est servie à la racine du site (KEY.txt).
import { readFileSync } from "node:fs";

export const KEY = "54bcb5b8abd0318acfee6919bfb611d1";
const SITE = (process.env.SITE_URL || "https://echodesanges.fr").replace(/\/$/, "");
const HOTE = new URL(SITE).hostname;

export function urlsASignaler({ plan, news = "", tout = false, depuis }) {
  const urls = new Set();
  for (const m of plan.matchAll(/<url>\s*<loc>([^<]+)<\/loc>(?:\s*<lastmod>([^<]+)<\/lastmod>)?/g)) {
    if (tout || !m[2] || m[2].slice(0, 10) >= depuis) urls.add(m[1].trim());
  }
  for (const m of news.matchAll(/<loc>([^<]+)<\/loc>/g)) urls.add(m[1].trim());
  return [...urls].filter((u) => u.startsWith(SITE + "/"));
}

async function main() {
  const lire = (f) => { try { return readFileSync(f, "utf8"); } catch { return ""; } };
  const hier = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  const urlList = urlsASignaler({ plan: lire("_site/sitemap.xml") || lire("sitemap.xml"), news: lire("_site/news-sitemap.xml") || lire("news-sitemap.xml"), tout: process.env.TOUT === "1", depuis: hier }).slice(0, 10000);
  if (!urlList.length) return console.log("IndexNow : aucune page nouvelle ou modifiée.");
  // La clé doit être en ligne avant l'envoi, sinon les moteurs refusent (403).
  const cle = await fetch(`${SITE}/${KEY}.txt`, { cache: "no-store" }).then((r) => (r.ok ? r.text() : "")).catch(() => "");
  if (cle.trim() !== KEY) console.warn(`::warning::IndexNow : clé pas encore en ligne sur ${SITE}/${KEY}.txt, envoi tenté quand même`);
  const res = await fetch("https://api.indexnow.org/indexnow", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ host: HOTE, key: KEY, keyLocation: `${SITE}/${KEY}.txt`, urlList }),
    signal: AbortSignal.timeout(30000),
  });
  // 200 et 202 : reçu. 403 : clé introuvable. 422 : adresses hors du site. 429 : trop d'envois.
  const msg = `IndexNow : ${urlList.length} page(s) signalée(s), réponse ${res.status}`;
  if (res.status === 200 || res.status === 202) console.log(msg);
  else { console.warn(`::warning::${msg} ${(await res.text()).slice(0, 200)}`); process.exitCode = 1; }
}

if (process.argv[1]?.endsWith("indexnow.mjs")) main().catch((e) => { console.warn(`::warning::IndexNow : ${e.message}`); process.exitCode = 1; });
