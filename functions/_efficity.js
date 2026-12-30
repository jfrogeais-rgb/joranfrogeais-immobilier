// Lecture de la page publique de Joran sur efficity.com : les biens a vendre et les biens vendus.
//
// Decision de Joran (30/12/2026) : « sur le site affiche que 19 comme efficity mais que si j'en remets sur
// efficity ca bouge aussi sur le site ». La page Efficity fait donc foi, pour la liste comme pour les prix.
//
// Garde : la page annonce elle-meme son total (« 19 biens à vendre par … »). Si le nombre d'annonces lues n'est
// pas exactement celui-la, la lecture est refusee : mieux vaut la derniere bonne liste qu'une liste incomplete.

export const PAGE = 'https://www.efficity.com/jfrogeais/';

const TYPES = {
  'appartement': 'Appartement', 'maison': 'Maison', 'terrain': 'Terrain', 'immeuble': 'Immeuble', 'bureau': 'Bureau',
  'parking': 'Parking', 'local-commercial': 'Local commercial', 'fonds-de-commerce': 'Fonds de commerce', 'prestige': 'Prestige',
};
const ENTITES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', euro: '€' };
const texte = (s) => String(s || '')
  .replace(/<[^>]*>/g, ' ')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&([a-z]+);/gi, (tout, n) => ENTITES[n.toLowerCase()] || tout)
  .replace(/\s+/g, ' ').trim();
const premier = (s, re) => { const m = s.match(re); return m ? m[1] : ''; };
const photo = (bloc) => { const s = premier(bloc, /<img[^>]*\ssrc="([^"]+)"/); return s.startsWith('//') ? 'https:' + s : /^https:\/\//.test(s) ? s : null; };
// « Saint-Gilles (50180) » : hors d'Ille-et-Vilaine, le departement reste affiche, pour ne pas confondre avec la commune voisine de Rennes.
const ville = (lieu) => {
  const m = lieu.match(/^(.*?)\s*\((\d{2})\d{3}\)$/);
  return !m ? lieu : m[2] === '35' ? m[1] : m[1] + ' (' + m[2] + ')';
};
const decouper = (section) => section.split(/<div class="programs-list-item[\s"]/).slice(1);

/** rend { ok, raison, mandats, vendus } a partir du HTML de la page */
export function lireAnnonces(html) {
  const refus = (raison) => ({ ok: false, raison, mandats: [], vendus: [] });
  // Le titre de SA liste : plus haut, la page ecrit aussi « 394 biens à vendre par … » pour tout le reseau local.
  const total = html.match(/<h2[^>]*>\s*(\d+)\s+biens?\s+à\s+vendre\s+par/i);
  if (!total) return refus('titre_absent');
  const debut = total.index;
  const bornes = ['id="soldClassifieds"', 'id="main-rental-classifieds"'].map((x) => html.indexOf(x, debut)).filter((x) => x > 0);
  const section = html.slice(debut, bornes.length ? Math.min(...bornes) : undefined);

  const vus = new Set();
  const mandats = [];
  for (const bloc of decouper(section)) {
    const chemin = premier(bloc, /href="(\/achat-immobilier\/[a-z0-9_-]+_(?:\d+)\/)"/);
    const id = premier(chemin, /_(\d+)\/$/);
    if (!id || vus.has(id)) continue;
    vus.add(id);
    const type = premier(chemin, /^\/achat-immobilier\/([a-z-]+)_/);
    const nom = texte(premier(bloc, /<p class="name[^"]*">([\s\S]*?)<\/p>/));
    mandats.push({
      id,
      type_bien: TYPES[type] || texte(nom.split(' - ')[0]) || 'Bien',
      ville: ville(texte(premier(bloc, /<p class="location[^"]*">([\s\S]*?)<\/p>/))),
      prix: Number(premier(bloc, /data-price="(\d+)/)) || null,
      surface: Number(premier(nom, /(\d+) ?m²/)) || Number(premier(bloc, /data-surface="(\d+)/)) || null,
      statut_label: 'Disponible',
      efficity_url: 'https://www.efficity.com' + chemin,
      efficity_id: id,
      photo: photo(bloc),
    });
  }
  if (!mandats.length || mandats.length !== Number(total[1])) return refus('total_' + total[1] + '_lus_' + mandats.length);

  const vendus = [];
  const iv = html.indexOf('id="soldClassifieds"');
  if (iv > 0) {
    const il = html.indexOf('id="main-rental-classifieds"', iv);
    for (const bloc of decouper(html.slice(iv, il > 0 ? il : undefined))) {
      const p = photo(bloc), statut = texte(premier(bloc, /<span class="label[^"]*">([\s\S]*?)<\/span>/));
      if (!p || !statut) continue;
      vendus.push({
        photo: p,
        ville: texte(premier(bloc, /<p class="location[^"]*">([\s\S]*?)<\/p>/)),
        libelle: texte(premier(bloc, /<p class="name[^"]*">([\s\S]*?)<\/p>/)),
        statut,
        alt: texte(premier(bloc, /\salt="([^"]*)"/)),
      });
    }
  }
  return { ok: true, raison: '', mandats, vendus };
}
