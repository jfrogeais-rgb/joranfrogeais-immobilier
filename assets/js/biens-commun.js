/* Règles communes à la page « Mes biens » et à l'accueil : lecture de /api/biens et carte d'un bien.
   Chargé sans defer, avant le script qui s'en sert. */
window.JFBiens = (function () {
  'use strict';
  // La vitrine passe par une fonction Pages de même origine : elle met la réponse en
  // cache une heure et porte le secret vers n8n (audit du 19/09, point 3.5).
  const API_URL = '/api/biens';
  const PROFIL = 'https://www.efficity.com/jfrogeais';

  // Les champs viennent du relevé d'efficity.com : un guillemet dans un libellé
  // suffirait à sortir de l'attribut. On échappe avant toute insertion.
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
  // Une URL ne doit pas pouvoir devenir javascript: ou data:
  const escUrl = (v) => {
    const u = String(v == null ? '' : v).trim();
    return /^https?:\/\//i.test(u) ? esc(u) : '';
  };
  const formatPrice = (p) => p ? esc(new Intl.NumberFormat('fr-FR').format(p)) + ' €' : 'Prix sur demande';
  const getStatus = (s) => {
    const t = (s || '').toLowerCase();
    if (t.includes('offre') || t.includes('attente')) return { label: 'Sous offre', cls: 'under-offer' };
    return { label: 'Disponible', cls: '' };
  };
  const placeholder = '<div class="placeholder"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 12l9-9 9 9"/><path d="M5 10v10h14V10"/><path d="M9 20v-6h6v6"/></svg></div>';

  // options.vignette : photo de 800 px environ, au lieu de 1 100 (accueil)
  const carte = (b, options) => {
    const o = options || {};
    const st = getStatus(b.statut_label);
    let photo = escUrl(b.photo);
    const lien = escUrl(b.efficity_url) || PROFIL;
    // Sans annonce rapprochée, le lien mène à la page Efficity de Joran : le libellé le dit.
    const versProfil = lien.replace(/\/$/, '') === PROFIL;
    if (o.vignette) photo = photo.replace('/photos/s/', '/photos/xs/');
    return `<a href="${lien}" target="_blank" rel="noopener" class="bien-card${o.classe ? ' ' + o.classe : ''}">
      <div class="bien-photo">
        ${photo ? `<img src="${photo}" alt="${esc(b.type_bien)} ${esc(b.ville)}" loading="lazy" decoding="async">` : placeholder}
        <span class="bien-status ${st.cls}">${esc(st.label)}</span>
      </div>
      <div class="bien-body">
        <div class="bien-price">${formatPrice(b.prix)}</div>
        <div class="bien-title">${esc(b.type_bien) || 'Bien'}${b.ville ? ' · ' + esc(b.ville) : ''}</div>
        <div class="bien-meta">
          ${b.surface ? `<span class="bien-meta-item"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="2"/></svg>${esc(b.surface)} m²</span>` : ''}
          <span class="bien-meta-item bien-lien">${versProfil ? 'Voir ma page Efficity' : 'Voir la fiche'}</span>
        </div>
      </div>
    </a>`;
  };

  // Vitrine locale : les biens d'Ille-et-Vilaine avec photo, puis les autres avec photo, puis ceux sans photo.
  // Le code postal est dans l'adresse de l'annonce. À rang égal, l'ordre reçu ne change pas.
  const rang = (b) => !escUrl(b.photo) ? 2 : /_35\d{3}_/.test(b.efficity_url || '') ? 0 : 1;
  const ranger = (liste) => liste.slice().sort((a, b) => rang(a) - rang(b));

  const lire = () => fetch(API_URL).then(r => r.json()).then(data => {
    if (!data || !Array.isArray(data.mandats)) throw new Error(data && data.erreur ? data.erreur : 'reponse inattendue');
    return data;
  });

  return { PROFIL, esc, escUrl, formatPrice, getStatus, carte, lire, ranger };
})();
