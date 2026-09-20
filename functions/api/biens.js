// GET /api/biens → webhook n8n list-mandats-public (06_MANDATS_PUBLIC_LIST), avec cache.
//
// Le defaut que cette fonction ferme (audit de securite du 19/09, point 3.5) :
// `biens.html` appelait le webhook n8n EN DIRECT, adresse ecrite en clair dans un depot
// public, sans authentification, sans limite de debit et sans cache. Un appel coute
// 34,8 s et UNE execution n8n. Vingt appels simultanes suffisaient a vider le solde
// mensuel en moins de trois heures — et pendant ce temps Sophie, le reconciliateur et
// les relais de l'app attendaient leur creneau d'execution.
//
// Ce qu'elle fait :
//   1. sert le cache du point de presence si la reponse a moins d'une heure ;
//   2. sinon appelle le webhook AVEC le secret de bordure, que seul le serveur connait ;
//   3. garde deux copies : celle d'une heure, et une « derniere bonne » de sept jours ;
//   4. si l'amont echoue, sert la derniere bonne reponse avec `x-biens: perime`.
//      Une page de biens un peu vieille vaut mieux qu'une page vide.
//
// Le contenu change au mieux une fois par jour : une heure de cache est large.
//
// Variables (Pages > Settings > Variables and Secrets) :
//   SECRET_BORDURE_N8N   valeur de l'en-tete x-site-secret attendu par le webhook
//   N8N_BASE             optionnel, base des webhooks (defaut : instance de production)

const N8N_DEFAUT = 'https://frogeais.app.n8n.cloud/webhook/';
const CHEMIN = 'list-mandats-public';
const FRAIS_S = 3600;        // 1 h : la duree de vie de la reponse servie
const REPLI_S = 604800;      // 7 j : la derniere bonne reponse, pour les jours de panne
const ATTENTE_MS = 45000;    // l'amont met 34,8 s mesurees : on lui laisse de la marge

const entetes = (extra) => Object.assign({
  'content-type': 'application/json; charset=utf-8',
  // Le navigateur garde 10 min : deux visites rapprochees ne reveillent meme pas
  // cette fonction. Le cache d'une heure, lui, est celui du point de presence.
  'cache-control': 'public, max-age=600',
  'access-control-allow-origin': 'same-origin',
}, extra || {});

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(JSON.stringify({ ok: false, erreur: 'methode_refusee' }),
      { status: 405, headers: entetes({ allow: 'GET', 'cache-control': 'no-store' }) });
  }

  const origine = new URL(request.url).origin;
  const cleFraiche = new Request(origine + '/__biens/v1', { method: 'GET' });
  const cleRepli = new Request(origine + '/__biens/dernier-bon', { method: 'GET' });

  let cache = null;
  try { cache = caches.default; } catch (e) { cache = null; }

  // 1. le cache d'une heure. C'est le chemin de la quasi-totalite des visites.
  if (cache) {
    try {
      const frais = await cache.match(cleFraiche);
      if (frais) {
        const corps = await frais.text();
        return new Response(corps, { status: 200, headers: entetes({ 'x-biens': 'cache' }) });
      }
    } catch (e) { /* cache illisible : on appelle l'amont */ }
  }

  // 2. l'amont, avec le secret. Sans secret configure on n'appelle pas a nu : le
  //    webhook est ferme, un appel sans en-tete ne rendrait qu'un 403.
  let amont = null, brut = null;
  if (env.SECRET_BORDURE_N8N) {
    const stop = new AbortController();
    const minuteur = setTimeout(() => stop.abort(), ATTENTE_MS);
    try {
      amont = await fetch((env.N8N_BASE || N8N_DEFAUT).replace(/\/+$/, '') + '/' + CHEMIN, {
        method: 'GET',
        headers: { 'x-site-secret': env.SECRET_BORDURE_N8N, accept: 'application/json' },
        signal: stop.signal,
      });
      if (amont.ok) brut = await amont.text();
    } catch (e) { amont = null; }
    clearTimeout(minuteur);
  }

  // La reponse doit etre du JSON exploitable : un 200 qui rend une page d'erreur HTML
  // remplirait le cache de sept jours avec du vide.
  let valide = false;
  if (brut) {
    try { const j = JSON.parse(brut); valide = !!(j && Array.isArray(j.mandats)); } catch (e) { valide = false; }
  }

  if (valide) {
    if (cache) {
      const poser = (cle, ttl) => cache.put(cle, new Response(brut, {
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'max-age=' + ttl },
      }));
      try { await poser(cleFraiche, FRAIS_S); } catch (e) { /* cache en ecriture refusee */ }
      try { await poser(cleRepli, REPLI_S); } catch (e) { /* idem */ }
    }
    return new Response(brut, { status: 200, headers: entetes({ 'x-biens': 'amont' }) });
  }

  // 3. l'amont n'a rien rendu d'exploitable : la derniere bonne reponse, datee.
  if (cache) {
    try {
      const vieux = await cache.match(cleRepli);
      if (vieux) {
        const corps = await vieux.text();
        return new Response(corps, {
          status: 200,
          headers: entetes({
            'x-biens': 'perime',
            'x-biens-amont': amont ? String(amont.status) : 'injoignable',
            'cache-control': 'public, max-age=60',
          }),
        });
      }
    } catch (e) { /* pas de repli */ }
  }

  // 4. rien en cache et rien en amont. On le DIT : la page affiche un etat, elle
  //    n'affiche pas une liste vide qui se lirait « aucun bien a vendre ».
  return new Response(JSON.stringify({
    ok: false,
    erreur: 'biens_indisponibles',
    detail: env.SECRET_BORDURE_N8N
      ? 'la source des biens est momentanement injoignable'
      : 'SECRET_BORDURE_N8N absent de cet environnement Pages',
  }), { status: 503, headers: entetes({ 'cache-control': 'no-store', 'x-biens': 'vide' }) });
}
