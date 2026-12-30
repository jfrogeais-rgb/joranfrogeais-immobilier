// GET /api/biens : les biens de Joran, lus sur sa page publique efficity.com, avec cache.
//
// Depuis le 30/12/2026 la page Efficity fait foi (decision de Joran) : un bien ajoute, retire ou change de prix
// la-bas l'est ici au passage suivant. Avant, la liste venait du classeur par n8n et montrait des biens sans annonce.
//
// Ce qu'elle fait, dans l'ordre :
//   1. sert le cache du point de presence s'il a moins de quinze minutes ;
//   2. sinon lit la page Efficity (functions/_efficity.js, qui refuse une lecture incomplete) ;
//   3. si Efficity ne rend rien d'exploitable, sert la derniere bonne liste (sept jours) avec `x-biens: perime` ;
//   4. sans copie, appelle le webhook n8n list-mandats-public et n'en garde que les biens qui ont une annonce ;
//   5. sinon 503 : la page affiche un etat, jamais une liste vide qui se lirait « aucun bien a vendre ».
// L'en-tete `x-biens-efficity` dit pourquoi la lecture directe a echoue.
//
// Variables (Pages > Settings > Variables and Secrets), pour le seul repli n8n :
//   SECRET_BORDURE_N8N   valeur de l'en-tete x-site-secret attendu par le webhook
//   N8N_BASE             optionnel, base des webhooks (defaut : instance de production)

import { PAGE, lireAnnonces } from '../_efficity.js';

const N8N_DEFAUT = 'https://frogeais.app.n8n.cloud/webhook/';
const CHEMIN = 'list-mandats-public';
const FRAIS_S = 900;         // 15 min : la duree de vie de la reponse servie
const PANNE_S = 300;         // 5 min : pendant une panne d'Efficity, on ne la relance pas a chaque visite
const REPLI_S = 604800;      // 7 j : la derniere bonne liste, pour les jours de panne
const ATTENTE_EFFICITY_MS = 10000;
const ATTENTE_N8N_MS = 45000;

const entetes = (extra) => Object.assign({
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'public, max-age=300',
  'access-control-allow-origin': 'same-origin',
}, extra || {});

async function chercher(url, options, attente) {
  const stop = new AbortController();
  const minuteur = setTimeout(() => stop.abort(), attente);
  try {
    const r = await fetch(url, Object.assign({ signal: stop.signal }, options));
    return { statut: r.status, corps: r.ok ? await r.text() : '' };
  } catch (e) { return { statut: 0, corps: '' }; } finally { clearTimeout(minuteur); }
}

const composer = (mandats, vendus, source) => JSON.stringify({
  mandats, vendus, count: mandats.length, vendus_count: vendus.length, source, generated_at: new Date().toISOString(),
});

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(JSON.stringify({ ok: false, erreur: 'methode_refusee' }),
      { status: 405, headers: entetes({ allow: 'GET', 'cache-control': 'no-store' }) });
  }

  const origine = new URL(request.url).origin;
  // v2 : les copies d'avant le 30/12 (liste du classeur) ne doivent plus ressortir.
  const cleFraiche = new Request(origine + '/__biens/v2', { method: 'GET' });
  const cleRepli = new Request(origine + '/__biens/v2-dernier-bon', { method: 'GET' });
  let cache = null;
  try { cache = caches.default; } catch (e) { cache = null; }
  const lire = async (cle) => { try { const r = cache && await cache.match(cle); return r ? await r.text() : ''; } catch (e) { return ''; } };
  const poser = async (cle, corps, ttl) => {
    try { if (cache) await cache.put(cle, new Response(corps, { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'max-age=' + ttl } })); } catch (e) { /* cache en ecriture refusee */ }
  };

  // 1. le cache. C'est le chemin de la quasi-totalite des visites.
  const frais = await lire(cleFraiche);
  if (frais) return new Response(frais, { status: 200, headers: entetes({ 'x-biens': 'cache' }) });

  // 2. la page Efficity.
  const page = await chercher(PAGE, { headers: { accept: 'text/html', 'accept-language': 'fr-FR,fr', 'user-agent': 'Mozilla/5.0 (compatible; joranfrogeaisimmobilier.com)' } }, ATTENTE_EFFICITY_MS);
  let lu = { ok: false, raison: 'http_' + page.statut };
  if (page.corps) { try { lu = lireAnnonces(page.corps); } catch (e) { lu = { ok: false, raison: 'illisible' }; } }
  if (lu.ok) {
    const corps = composer(lu.mandats, lu.vendus, 'efficity');
    await poser(cleFraiche, corps, FRAIS_S);
    await poser(cleRepli, corps, REPLI_S);
    return new Response(corps, { status: 200, headers: entetes({ 'x-biens': 'efficity' }) });
  }

  // 3. la derniere bonne liste.
  const vieux = await lire(cleRepli);
  if (vieux) {
    await poser(cleFraiche, vieux, PANNE_S);
    return new Response(vieux, { status: 200, headers: entetes({ 'x-biens': 'perime', 'x-biens-efficity': lu.raison, 'cache-control': 'public, max-age=60' }) });
  }

  // 4. n8n, sans les biens qui n'ont pas d'annonce. Sans secret on n'appelle pas : le webhook rendrait un 403.
  if (env.SECRET_BORDURE_N8N) {
    const amont = await chercher((env.N8N_BASE || N8N_DEFAUT).replace(/\/+$/, '') + '/' + CHEMIN,
      { headers: { 'x-site-secret': env.SECRET_BORDURE_N8N, accept: 'application/json' } }, ATTENTE_N8N_MS);
    let j = null;
    try { j = JSON.parse(amont.corps); } catch (e) { j = null; }
    const avecAnnonce = j && Array.isArray(j.mandats) ? j.mandats.filter((m) => m && m.efficity_id) : [];
    if (avecAnnonce.length) {
      const corps = composer(avecAnnonce, Array.isArray(j.vendus) ? j.vendus : [], 'n8n');
      await poser(cleFraiche, corps, FRAIS_S);
      return new Response(corps, { status: 200, headers: entetes({ 'x-biens': 'n8n', 'x-biens-efficity': lu.raison }) });
    }
  }

  // 5. rien. On le DIT.
  return new Response(JSON.stringify({ ok: false, erreur: 'biens_indisponibles', detail: 'la source des biens est momentanement injoignable' }),
    { status: 503, headers: entetes({ 'cache-control': 'no-store', 'x-biens': 'vide', 'x-biens-efficity': lu.raison }) });
}
