(function () {
  'use strict';

  /* === Barre du haut : appel et menu du téléphone ===
     Les pages peuvent porter le balisage complet (voir MENU_A_REPORTER.md). Sinon on le
     complète ici : bouton d'appel, attribut popover, noms lus par les lecteurs d'écran. */
  const nav = document.querySelector('.nav');
  const barre = nav && nav.querySelector('.nav-inner');
  const bouton = nav && nav.querySelector('.nav-toggle');
  const liens = nav && nav.querySelector('.nav-links');
  if (barre && bouton && liens) {
    if (!nav.hasAttribute('aria-label')) nav.setAttribute('aria-label', 'Navigation principale');
    if (!liens.id) liens.id = 'menu';
    bouton.type = 'button';
    if (!barre.querySelector('.nav-appel')) {
      const appel = document.createElement('a');
      appel.className = 'nav-appel';
      appel.href = 'tel:+33758631170';
      appel.setAttribute('aria-label', 'Appeler Joran Frogeais au 07 58 63 11 70');
      appel.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg><span>07 58 63 11 70</span>';
      liens.after(appel);
    }

    const parNavigateur = typeof HTMLElement.prototype.showPopover === 'function';
    let fermer;
    if (parNavigateur) {
      // Ouverture, touche Échap, appui à côté et retour du focus : gérés par le navigateur.
      if (!liens.hasAttribute('popover')) { liens.setAttribute('popover', ''); bouton.setAttribute('popovertarget', liens.id); }
      liens.addEventListener('toggle', (e) => liens.classList.toggle('ouvert', e.newState === 'open'));
      fermer = () => { if (liens.matches(':popover-open')) liens.hidePopover(); };
    } else {
      const poser = (ouvert) => { liens.classList.toggle('open', ouvert); bouton.setAttribute('aria-expanded', String(ouvert)); };
      bouton.setAttribute('aria-controls', liens.id);
      poser(false);
      bouton.addEventListener('click', () => poser(!liens.classList.contains('open')));
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && liens.classList.contains('open')) { poser(false); bouton.focus(); } });
      document.addEventListener('click', (e) => { if (!nav.contains(e.target)) poser(false); });
      fermer = () => poser(false);
    }
    liens.addEventListener('click', (e) => { if (e.target.closest('a')) fermer(); });
    // Avant de quitter la page (sinon le retour arrière la montre menu ouvert) et au passage en grand écran.
    window.addEventListener('pagehide', fermer);
    window.matchMedia('(min-width: 1181px)').addEventListener('change', fermer);
  }

  /* === Carte du nom sur le portrait des pages intérieures ===
     Décorative : la photo porte déjà le nom dans son texte de remplacement. */
  document.querySelectorAll('.hero-visual').forEach((cadre) => {
    if (cadre.querySelector('.hero-card')) return;
    const carte = document.createElement('div');
    carte.className = 'hero-card';
    carte.setAttribute('aria-hidden', 'true');
    carte.innerHTML = '<div class="hero-card-nom">Joran Frogeais</div><div class="hero-card-role">Conseiller indépendant Efficity</div>';
    cadre.append(carte);
  });

  /* === Origine de la visite (utm) ===
     Arrivée depuis une annonce ou une campagne : l'origine suit le visiteur de page en page
     dans l'adresse des liens internes, jusqu'au formulaire d'estimation. Ni cookie, ni stockage.
     Le lien n'est complété qu'au moment du geste : la page garde ses adresses propres. */
  const recu = new URLSearchParams(window.location.search);
  const origine = ['utm_source', 'utm_medium', 'utm_campaign']
    .map((k) => [k, (recu.get(k) || '').slice(0, 120)]).filter(([, v]) => v);
  if (origine.length) {
    const porter = (e) => {
      const a = e.target.closest && e.target.closest('a[href]');
      if (!a || a.origin !== window.location.origin || a.getAttribute('href').startsWith('#')) return;
      const u = new URL(a.href);
      if (/\.[a-z0-9]{2,5}$/i.test(u.pathname)) return; // un fichier, pas une page
      origine.forEach(([k, v]) => { if (!u.searchParams.has(k)) u.searchParams.set(k, v); });
      if (u.href !== a.href) a.href = u.pathname + u.search + u.hash;
    };
    ['pointerdown', 'focusin', 'click'].forEach((nom) => document.addEventListener(nom, porter, true));
    // Formulaire qui ouvre une page (début d'estimation de l'accueil) : il remplacerait l'adresse.
    document.addEventListener('submit', (e) => {
      const f = e.target;
      if (f.method !== 'get' || new URL(f.action).origin !== window.location.origin) return;
      origine.forEach(([k, v]) => {
        if (f.elements[k]) return;
        const c = document.createElement('input');
        c.type = 'hidden'; c.name = k; c.value = v;
        f.append(c);
      });
    }, true);
  }

  // === TOC active highlight ===
  const tocLinks = document.querySelectorAll('.toc a[href^="#"]');
  if (tocLinks.length) {
    const sections = Array.from(tocLinks).map(a => document.querySelector(a.getAttribute('href'))).filter(Boolean);
    const activate = () => {
      const y = window.scrollY + 140;
      let current = sections[0];
      sections.forEach(s => { if (s.offsetTop <= y) current = s; });
      tocLinks.forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + current.id));
    };
    window.addEventListener('scroll', activate, { passive: true });
    activate();
  }

  // === Year footer auto ===
  const yearEl = document.querySelector('[data-year]');
  if (yearEl) yearEl.textContent = new Date().getFullYear();
})();
