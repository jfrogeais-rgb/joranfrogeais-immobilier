/* Mouvement du site, en JavaScript natif. Aucune dépendance chargée depuis Internet :
   Lenis (défilement doux) est servi par le site lui-même, assets/js/vendor/.
   Principe : rien n'est caché par le CSS seul. La classe html.motion, qui active les
   états de départ des animations, n'est posée qu'ici, et seulement si le visiteur n'a
   pas demandé moins d'animations et si le navigateur sait observer le défilement.
   Ce qui est déjà à l'écran au chargement est marqué visible avant la pose de la classe. */
(function () {
  'use strict';
  var doc = document.documentElement;
  var mm = window.matchMedia ? function (q) { return window.matchMedia(q).matches; } : function () { return true; };
  if (mm('(prefers-reduced-motion: reduce)') || !('IntersectionObserver' in window) || !window.requestAnimationFrame) return;

  var ordinateur = mm('(pointer: fine)') && mm('(hover: hover)');
  var tunnel = !!document.getElementById('estimForm');
  var ici = document.currentScript && document.currentScript.src;
  var DELAI_FILET = 2500;

  function tous(sel, racine) { return Array.prototype.slice.call((racine || document).querySelectorAll(sel)); }
  function vh() { return window.innerHeight || doc.clientHeight; }
  function aLEcran(el) { var r = el.getBoundingClientRect(); return r.top < vh() && r.bottom > 0; }

  /* ----- Titres : découpe en mots, texte et mise en page inchangés ----- */
  function decouper(h) {
    if (h.querySelector('a, button, input, img, svg, [aria-hidden]')) return false;
    var texte = h.textContent.replace(/\s+/g, ' ').trim();
    if (!texte) return false;
    var avant = h.getBoundingClientRect(), html = h.innerHTML, n = 0;
    (function parcourir(parent) {
      Array.prototype.slice.call(parent.childNodes).forEach(function (noeud) {
        if (noeud.nodeType === 1) { if (noeud.nodeName !== 'BR') parcourir(noeud); return; }
        if (noeud.nodeType !== 3) return;
        var frag = document.createDocumentFragment();
        noeud.nodeValue.split(/(\s+)/).forEach(function (part) {
          if (!part) return;
          if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); return; }
          var masque = document.createElement('span'), interieur = document.createElement('span');
          masque.className = 'mot'; masque.setAttribute('aria-hidden', 'true');
          interieur.className = 'mot__int'; interieur.textContent = part;
          interieur.style.transitionDelay = Math.min(n++ * 30, 600) + 'ms'; // règle 3 : 30 ms d'un mot à l'autre
          masque.appendChild(interieur); frag.appendChild(masque);
        });
        parent.replaceChild(frag, noeud);
      });
    })(h);
    var apres = h.getBoundingClientRect();
    // Garde anti-décalage : si la découpe change la taille du titre, on annule.
    if (Math.abs(apres.height - avant.height) > 1 || Math.abs(apres.width - avant.width) > 1) { h.innerHTML = html; return false; }
    if (!h.hasAttribute('aria-label')) h.setAttribute('aria-label', texte);
    h.classList.add('titre-decoupe');
    return true;
  }

  var cibles = [];
  // Titres hors écran au chargement seulement : ceux qu'on voit déjà ne bougent pas.
  tous('h1.h-display, h1.h-section, h2.h-section').forEach(function (h) {
    if (h.closest('nav, footer, form') || aLEcran(h)) return;
    if (decouper(h)) cibles.push(h);
  });
  tous('.reveal, [data-reveal]').forEach(function (el) { cibles.push(el); });

  /* ----- Images de contenu : elles montent sous leur cadre ----- */
  tous('main img, section img, article img').forEach(function (img) {
    if (img.closest('nav, footer, .nav-logo, form') || img.closest('.hero-visual')) return;
    var cadre = img.parentNode, r = img.getBoundingClientRect(), rc = cadre.getBoundingClientRect();
    if (r.width < 160 || r.height < 120) return;
    if (cadre.children.length === 1 && Math.abs(rc.width - r.width) < 3 && Math.abs(rc.height - r.height) < 3) cadre.classList.add('motion-cadre');
    img.classList.add('motion-img');
    cibles.push(img);
  });

  function reveler(el) { el.classList.add('is-in'); }
  var aObserver = [];
  cibles.forEach(function (el) { if (aLEcran(el)) reveler(el); else aObserver.push(el); });

  var aRepondu = false;
  // Règle 3 : ce qui entre à l'écran au même instant part en cascade, 30 ms d'écart.
  var obs = new IntersectionObserver(function (entrees) {
    aRepondu = true;
    var lot = entrees.filter(function (e) { return e.isIntersecting; }).map(function (e) { return e.target; });
    lot.sort(function (a, b) { return a.compareDocumentPosition(b) & 4 ? -1 : 1; });
    lot.forEach(function (el, i) {
      if (!el.classList.contains('titre-decoupe')) el.style.transitionDelay = Math.min(i * 30, 240) + 'ms';
      reveler(el); obs.unobserve(el);
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });

  doc.classList.add('motion');
  // Safari iOS n'applique :active (appui, règle 4) que si la page écoute le toucher.
  document.addEventListener('touchstart', function () {}, { passive: true });
  aObserver.forEach(function (el) { obs.observe(el); });

  function toutReveler() { cibles.forEach(reveler); }
  // Filet de sécurité : à 2,5 s, ce qui est à l'écran ou au-dessus est révélé ;
  // tout est révélé si l'observateur n'a jamais répondu.
  setTimeout(function () {
    if (!aRepondu) { toutReveler(); return; }
    cibles.forEach(function (el) { if (el.getBoundingClientRect().top < vh()) reveler(el); });
  }, DELAI_FILET);
  window.addEventListener('error', toutReveler);
  window.addEventListener('beforeprint', toutReveler);
  // Saut de défilement (touche Fin, ancre, retour arrière) : ce qui a été dépassé sans
  // croiser l'écran n'est pas signalé par l'observateur. On le révèle.
  var verifPrevue = false;
  function revelerDepasses() {
    verifPrevue = false;
    aObserver = aObserver.filter(function (el) {
      if (el.classList.contains('is-in')) return false;
      if (el.getBoundingClientRect().bottom < 0) { reveler(el); obs.unobserve(el); return false; }
      return true;
    });
  }
  window.addEventListener('scroll', function () {
    if (!verifPrevue && aObserver.length) { verifPrevue = true; setTimeout(revelerDepasses, 200); }
  }, { passive: true });
  if (location.hash) setTimeout(revelerDepasses, 0);

  /* ----- Menu mobile : il retourne vers son bouton (règles 11 et 13) ----- */
  var menu = document.querySelector('.nav-links'), bouton = document.querySelector('.nav-toggle');
  if (menu && bouton && 'MutationObserver' in window) {
    var minuteur = 0;
    new MutationObserver(function (m) {
      var etaitOuvert = m.some(function (x) { return /(^|\s)open(\s|$)/.test(x.oldValue || ''); });
      var ouvert = menu.classList.contains('open');
      // Toucher à la classe seulement si elle change : sinon l'observateur se relance sans fin.
      if (ouvert) { if (menu.classList.contains('motion-ferme')) menu.classList.remove('motion-ferme'); clearTimeout(minuteur); return; }
      if (!etaitOuvert || getComputedStyle(bouton).display === 'none') return;
      menu.classList.add('motion-ferme');
      clearTimeout(minuteur);
      minuteur = setTimeout(function () { menu.classList.remove('motion-ferme'); }, 180);
    }).observe(menu, { attributes: true, attributeFilter: ['class'], attributeOldValue: true });
  }

  /* ----- FAQ : la réponse remonte vers sa question avant de se fermer ----- */
  tous('details.faq-item').forEach(function (d) {
    var question = d.querySelector('summary');
    if (!question) return;
    question.addEventListener('click', function (e) {
      if (!d.open || d.classList.contains('motion-ferme')) return;
      e.preventDefault();
      d.classList.add('motion-ferme');
      setTimeout(function () { d.open = false; d.classList.remove('motion-ferme'); }, 160);
    });
  });

  /* ----- Défilement doux (ordinateur seulement, jamais au doigt, pas dans le tunnel) ----- */
  var lenis = null;
  function demarrerLenis() {
    if (typeof window.Lenis !== 'function') return;
    try {
      lenis = new window.Lenis({ lerp: 0.1, smoothWheel: true, syncTouch: false, autoRaf: true, allowNestedScroll: true, stopInertiaOnNavigate: true });
    } catch (e) { lenis = null; return; }
    if (typeof lenis.on === 'function') lenis.on('scroll', auDefilement);
    // Ancres de la page : défilement doux, en tenant compte de la barre de navigation.
    document.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var a = e.target.closest && e.target.closest('a[href^="#"]');
      if (!a || a.getAttribute('href').length < 2) return;
      var cible = document.getElementById(decodeURIComponent(a.getAttribute('href').slice(1)));
      if (!cible) return;
      e.preventDefault();
      var marge = parseFloat(getComputedStyle(cible).scrollMarginTop) || 0;
      var nav = document.querySelector('.nav');
      if (!marge && nav) marge = nav.offsetHeight + 16;
      lenis.scrollTo(cible, { offset: -marge });
      if (history.pushState) history.pushState(null, '', a.getAttribute('href'));
    });
  }
  if (ordinateur && !tunnel && ici) {
    var s = document.createElement('script');
    s.src = ici.replace(/motion\.js([?#].*)?$/, 'vendor/lenis-1.3.31.min.js');
    s.onload = demarrerLenis;
    document.head.appendChild(s);
  }

  /* ----- Parallaxe légère du portrait d'accueil (ordinateur, écran large) ----- */
  var parallaxes = (ordinateur && window.innerWidth >= 961) ? tous('.hero-visual > img') : [];
  parallaxes = parallaxes.filter(function (img) { return getComputedStyle(img.parentNode).overflow === 'hidden'; });
  parallaxes.forEach(function (img) { img.classList.add('motion-parallaxe'); });
  var prevu = false;
  function image() {
    prevu = false;
    var h = vh();
    parallaxes.forEach(function (img) {
      var r = img.parentNode.getBoundingClientRect();
      if (r.bottom < 0 || r.top > h) return;
      var p = (r.top + r.height / 2 - h / 2) / (h / 2 + r.height / 2);
      p = Math.max(-1, Math.min(1, p));
      img.style.transform = 'translate3d(0,' + (p * 2.5).toFixed(2) + '%,0) scale(1.06)';
    });
  }
  function auDefilement() { if (parallaxes.length && !prevu) { prevu = true; requestAnimationFrame(image); } }
  if (parallaxes.length) {
    window.addEventListener('scroll', auDefilement, { passive: true });
    window.addEventListener('resize', auDefilement, { passive: true });
    image();
  }
})();
