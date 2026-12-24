// Test des filtres des robots (sans réseau) : node tests/robots.mjs
// Ajouté à la veille du 23/12/2026 : infos de franceinfo hors rubrique, pages de billets et de statistiques,
// titres de revue coupés, même info dans deux rubriques, crédits photo mal nettoyés.
import { parseFeed, buildArticle, dansLaRubrique } from "../scripts/generate-news.mjs";
import { nettoyerAuteur } from "../scripts/fetch-article-images.mjs";

let problemes = 0;
const verifier = (ok, message) => { if (!ok) { problemes++; console.log("✗ " + message); } };

// 1. franceinfo : seulement la rubrique du flux (plus les replays)
const SPORTS = "https://www.francetvinfo.fr/sports.rss";
verifier(!dansLaRubrique("https://www.franceinfo.fr/monde/usa/puces.html", SPORTS), "info Monde gardée dans le flux Sport");
verifier(dansLaRubrique("https://www.franceinfo.fr/sports/ski/slalom.html", SPORTS), "info Sport écartée du flux Sport");
verifier(dansLaRubrique("https://www.franceinfo.fr/replay-jt/sujet.html", SPORTS), "replay écarté");
verifier(dansLaRubrique("https://www.lemonde.fr/afrique/article/can.html", "https://www.lemonde.fr/sport/rss_full.xml"), "Le Monde filtré par erreur");

// 2. Pages commerciales ou automatiques écartées, vraies infos gardées
const flux = (titres) => `<rss><channel><title>Test</title>${titres.map((t, i) => `<item><title>${t}</title><link>https://www.lemonde.fr/sport/${i}.html</link></item>`).join("")}</channel></rss>`;
const gardes = parseFeed(flux([
  "Billets Nice-Le Havre : prix en Ligue 1, infos sur le match, ventes de dernière minute et plus",
  "OGC Nice - Stade de Reims Stats: Football Scores &amp; Results",
  "FC Lorient - OGC Nice Related Videos: Live Football Updates",
  "L'OGC Nice bat Toulouse 3-1 et remonte au classement",
  "La billetterie du Carnaval de Nice ouvre ses portes au public",
]), "https://www.lemonde.fr/sport/rss_full.xml").map((i) => i.titre);
verifier(gardes.length === 2, `pages commerciales : ${gardes.length} infos gardées au lieu de 2 (${gardes.join(" ; ")})`);

// 3. Titre de revue complet et même info jamais dans deux rubriques
const rub = { key: "Sport", emoji: "", journaliste: "x", fr: { nom: "Sport", intro: "i", feeds: [] } };
const d = Date.parse("2026-12-23T10:00:00Z");
const art = buildArticle(rub, [
  { titre: "Les brèves de décembre –", source: "A", url: "https://a/1", date: d },
  { titre: "Une info complète avec un titre assez long pour passer", source: "B", url: "https://b/2", date: d - 1000 },
  { titre: "Info déjà vue ailleurs sous une autre adresse", source: "C", url: "https://c/3", date: d - 2000 },
], "2026-12-23", new Set(["t:info deja vue ailleurs sous une autre adresse"]), "fr");
verifier(art.titre.startsWith("Une info"), `titre de revue coupé choisi : « ${art.titre} »`);
verifier(art.liens.length === 2, "même info reprise dans une deuxième rubrique");

// 4. Crédits photo
for (const [brut, attendu] of [["Avij ( talk · contribs )", "Avij"], ["Petiatil ( talk ) on Wikipedia-en .", "Petiatil"],
  ["YouTube — Purdue Engineering", "YouTube, Purdue Engineering"], ["User:civodule", "civodule"], ["Race&amp;Motion", "Race&Motion"],
  ["Jean-Pierre Dalbéra", "Jean-Pierre Dalbéra"]]) {
  verifier(nettoyerAuteur(brut) === attendu, `crédit « ${brut} » devenu « ${nettoyerAuteur(brut)} »`);
}

console.log(`Robots : ${problemes} problème(s)`);
process.exit(problemes ? 1 : 0);
