import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const DOMAINES = [
  {nom:'Vieillissement', q:'ageing OR aging OR longevity OR "older adults"', pref:['Nature Aging','Aging Cell','The Lancet Healthy Longevity','GeroScience','npj Aging']},
  {nom:'Histoire et géopolitique', q:'"economic history" OR "international relations" OR geopolitics OR "history of"', pref:['Journal of Global History','International Organization','International Security']},
  {nom:'Finance', q:'"financial stability" OR "monetary policy" OR "asset pricing" OR "household finance"', pref:['Journal of Finance','Review of Financial Studies','Journal of Financial Economics','Journal of Monetary Economics']},
  {nom:'Médecine', q:'"randomised controlled trial" OR "randomized controlled trial" OR "systematic review" clinical', pref:['BMJ','The Lancet','JAMA','Nature Medicine','The BMJ']},
  {nom:'Bien-être', q:'"mental health" OR nutrition OR sleep OR mindfulness OR wellbeing', pref:['BMJ Nutrition, Prevention & Health','Nature Mental Health','The Lancet Psychiatry','BMJ Mental Health']},
  {nom:'IA et monde du travail', q:'"artificial intelligence" AND (labor OR labour OR employment OR workers)', pref:['Nature Human Behaviour','Science','Nature','Journal of Economic Perspectives']},
  {nom:'Sport', q:'exercise OR "physical activity" OR "sports medicine" OR training', pref:['British Journal of Sports Medicine','BMJ Open Sport & Exercise Medicine','Sports Medicine','Medicine & Science in Sports & Exercise']}
];
const ELITE = /Harvard|Oxford|Cambridge|Stanford|Massachusetts Institute|Yale|Princeton|Johns Hopkins|ETH|Imperial College|University College London|Sorbonne|Inserm|CNRS|Karolinska|Bank for International|International Monetary|Pasteur|Collège de France|Sciences Po|Max Planck/i;
const INTERDIT = /elect(ion|oral)|president|parliament|campaign|partisan|trump|biden|republican|democrat(ic)? party|populis/i;

const jour = Math.floor(Date.now() / 864e5);
const iso = ms => new Date(ms).toISOString().slice(0, 10);
const depuis = n => iso(Date.now() - n * 864e5);
const lundi = new Date().getUTCDay() === 1;
const lire = (f, def) => existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : def;

const texte = idx => {
  if (!idx) return '';
  const m = [];
  for (const [mot, pos] of Object.entries(idx)) for (const p of pos) m[p] = mot;
  return m.join(' ');
};
const coupe = (t, n = 700) => {
  t = t.replace(/\s+/g, ' ').trim();
  if (t.length <= n) return t;
  const c = t.slice(0, n), i = c.lastIndexOf('. ');
  return i > 200 ? c.slice(0, i + 1) : c + '…';
};
const insts = w => (w.authorships || []).flatMap(a => (a.institutions || []).map(i => i.display_name)).filter(Boolean);
const lien = w => w.doi || w.id;
const auteurs = w => {
  const l = w.authorships || [];
  const a = l.slice(0, 3).map(x => x.author?.display_name).filter(Boolean).join(', ') + (l.length > 3 ? ' et coll.' : '');
  const i = [...new Set(insts(w))].slice(0, 2).join(', ');
  return [a, i, w.primary_location?.source?.display_name, w.publication_date].filter(Boolean).join(' · ');
};
const score = (w, d) => (d.pref.includes(w.primary_location?.source?.display_name) ? 3 : 0)
  + (insts(w).some(n => ELITE.test(n)) ? 2 : 0) + Math.log10(1 + (w.cited_by_count || 0));

async function chercher(d, jours) {
  const filtre = ['open_access.is_oa:true', 'type:article', 'has_abstract:true',
    'primary_location.source.type:journal', 'from_publication_date:' + depuis(jours)].join(',');
  const url = 'https://api.openalex.org/works?search=' + encodeURIComponent(d.q) + '&filter=' + filtre
    + '&per-page=50&select=id,doi,title,publication_date,cited_by_count,primary_location,authorships,abstract_inverted_index';
  const r = await fetch(url);
  if (!r.ok) throw new Error(d.nom + ' : HTTP ' + r.status);
  const j = await r.json();
  return (j.results || [])
    .filter(w => w.title && !INTERDIT.test(w.title + ' ' + texte(w.abstract_inverted_index)))
    .sort((a, b) => score(b, d) - score(a, d));
}

const semaine = lire('semaine.json', {semaine: '', dossiers: []});
const une = lire('une.json', {date: '', articles: []});
const refaire = lundi || process.env.FORCE === '1' || semaine.dossiers.length === 0;
const listes = {};

for (const d of DOMAINES) {
  try { listes[d.nom] = await chercher(d, 45); }
  catch (e) { console.log('Échec', e.message); listes[d.nom] = []; }
}

if (refaire) {
  const dossiers = [];
  for (const d of DOMAINES) {
    const nb = d.nom === 'Médecine' ? 6 : 5;
    const parSource = {};
    const choix = listes[d.nom].filter(w => {
      const s = w.primary_location?.source?.display_name || '?';
      parSource[s] = (parSource[s] || 0) + 1;
      return parSource[s] <= 2;
    }).slice(0, nb);
    if (!choix.length) { dossiers.push(...semaine.dossiers.filter(x => x.domaine === d.nom)); continue; }
    for (const w of choix) dossiers.push({domaine: d.nom, titre: w.title, auteurs: auteurs(w),
      resume: coupe(texte(w.abstract_inverted_index), 900), langue: 'en',
      liens: [["Lire l'article (accès libre)", lien(w)]]});
  }
  semaine.semaine = iso(Date.now());
  semaine.dossiers = dossiers;
  writeFileSync('semaine.json', JSON.stringify(semaine, null, 2));
}

const pris = new Set(semaine.dossiers.map(x => x.liens?.[0]?.[1]));
const articles = [];
for (const d of DOMAINES) {
  const dispo = listes[d.nom].filter(w => !pris.has(lien(w)));
  if (!dispo.length) { articles.push(...une.articles.filter(x => x.domaine === d.nom)); continue; }
  const w = dispo[jour % Math.min(4, dispo.length)];
  articles.push({domaine: d.nom, titre: w.title, auteurs: auteurs(w),
    resume: coupe(texte(w.abstract_inverted_index), 450), langue: 'en', lien: lien(w)});
}
une.date = iso(Date.now());
une.articles = articles;
writeFileSync('une.json', JSON.stringify(une, null, 2));
console.log('OK', articles.length, 'articles du jour,', semaine.dossiers.length, 'dossiers');
