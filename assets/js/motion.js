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
        // L'espace insécable reste dans le mot : « Google ? » ne se coupe pas.
        noeud.nodeValue.split(/([ \t\r\n]+)/).forEach(function (part) {
          if (!part) return;
          if (/^[ \t\r\n]+$/.test(part)) { frag.appendChild(document.createTextNode(part)); return; }
          var masque = document.createElement('span'), interieur = document.createElement('span');
          masque.className = 'mot'; masque.setAttribute('aria-hidden', 'true');
          interieur.className = 'mot__int'; interieur.textContent = part;
          interieur.style.transitionDelay = Math.min(n++ * 35, 600) + 'ms';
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

  /* ----- Ce qui se révèle ----- */
  var cibles = [];
  // Titres hors écran au chargement seulement : ceux qu'on voit déjà ne bougent pas.
  tous('main h1.h-display, main h1.h-section, main h2.h-section').forEach(function (h) {
    if (h.closest('form') || aLEcran(h)) return;
    if (decouper(h)) cibles.push(h);
  });
  // Blocs des pages communes qui n'ont pas de classe pour cela : cadres marine et lignes de liste.
  tous('main .section-dark > .section-inner').forEach(function (el) { if (!el.hasAttribute('data-reveal')) el.setAttribute('data-reveal', 'cadre'); });
  tous('main .faq-item, main .secteur-liste li, main .montfort-communes li, main .liens-guides li, main .article-card, main .testimonial, main .callout').forEach(function (el) { el.classList.add('reveal'); });
  tous('main .photo-commune').forEach(function (el) { el.setAttribute('data-reveal', 'image'); });
  // Une ligne qui apparaît seule suffit : la liste qui la contient ne s'anime pas en plus.
  tous('.reveal, [data-reveal]').forEach(function (el) { cibles.push(el); });

  // Images de contenu des autres pages : dévoilées dans leur cadre.
  tous('main img').forEach(function (img) {
    if (img.closest('nav, form, .hero-visual, .profile-photo, .side-panel, .header, [data-reveal="image"]')) return;
    var cadre = img.parentNode.nodeName === 'PICTURE' ? img.parentNode.parentNode : img.parentNode;
    var r = img.getBoundingClientRect(), rc = cadre.getBoundingClientRect();
    if (r.width < 160 || r.height < 120 || cadre.classList.contains('reveal')) return;
    if (Math.abs(rc.width - r.width) < 6 && Math.abs(rc.height - r.height) < 6) cadre.setAttribute('data-reveal', 'image');
    else { img.classList.add('reveal'); cadre = img; }
    cibles.push(cadre);
  });

  // Une fois l'élément posé, on retire son retard : sinon il ralentirait aussi le survol.
  function reveler(el) {
    if (el.classList.contains('is-in')) return;
    el.classList.add('is-in');
    setTimeout(function () { el.style.transitionDelay = ''; }, 1500);
  }
  function aUneImage(el) { return el.getAttribute('data-reveal') === 'image' ? el.querySelector('img') : null; }
  // Une photo ne se dévoile qu'une fois chargée (1,5 s d'attente au plus) : jamais un cadre vide.
  function quandPrete(el) {
    var img = aUneImage(el);
    if (!img || img.complete) { reveler(el); return; }
    var suite = function () { reveler(el); };
    img.addEventListener('load', suite, { once: true });
    img.addEventListener('error', suite, { once: true });
    setTimeout(suite, 1500);
  }

  var aRepondu = false, aObserver = [];
  // Ce qui entre à l'écran au même instant part en cascade, 70 ms d'écart, dans l'ordre du document.
  var obs = new IntersectionObserver(function (entrees) {
    aRepondu = true;
    var lot = entrees.filter(function (e) { return e.isIntersecting; }).map(function (e) { return e.target; });
    lot.sort(function (a, b) { return a.compareDocumentPosition(b) & 4 ? -1 : 1; });
    lot.forEach(function (el, i) {
      if (!el.classList.contains('titre-decoupe') && !aUneImage(el)) el.style.transitionDelay = Math.min(i * 70, 420) + 'ms';
      obs.unobserve(el); quandPrete(el);
    });
  }, { rootMargin: '0px 0px -9% 0px', threshold: 0.1 });
  // Masquée par clip-path, une photo « lazy » ne se charge pas à l'approche : on la demande 700 px avant.
  var approche = new IntersectionObserver(function (entrees) {
    entrees.forEach(function (e) {
      if (!e.isIntersecting) return;
      e.target.querySelector('img').loading = 'eager'; approche.unobserve(e.target);
    });
  }, { rootMargin: '700px 0px 700px 0px' });

  function suivre(els) {
    var attente = [];
    els.forEach(function (el) { if (aLEcran(el)) reveler(el); else attente.push(el); });
    aObserver = aObserver.concat(attente);
    return attente;
  }
  function observer(els) { els.forEach(function (el) { obs.observe(el); if (aUneImage(el)) approche.observe(el); }); }

  var premiers = suivre(cibles);
  doc.classList.add('motion');
  // Safari iOS n'applique :active (appui) que si la page écoute le toucher.
  document.addEventListener('touchstart', function () {}, { passive: true });
  observer(premiers);

  /* Contenu arrivé après coup (biens lus sur /api/biens) : même traitement. */
  document.addEventListener('jf:ajout', function (e) {
    var neufs = tous('.reveal, [data-reveal]', e.target).filter(function (el) { return cibles.indexOf(el) < 0; });
    cibles = cibles.concat(neufs);
    observer(suivre(neufs));
    if (centre) tous(AU_CENTRE, e.target).forEach(function (el) { centre.observe(el); });
    majListes(); auDefilement();
  });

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

  /* ----- FAQ : la réponse remonte vers sa question avant de se fermer ----- */
  tous('details.faq-item').forEach(function (d) {
    var question = d.querySelector('summary');
    if (!question) return;
    question.addEventListener('click', function (e) {
      if (!d.open || d.classList.contains('motion-ferme')) return;
      e.preventDefault();
      d.classList.add('motion-ferme');
      setTimeout(function () { d.open = false; d.classList.remove('motion-ferme'); }, 200);
    });
  });

  /* ----- Lumière du verre : position du curseur donnée à la surface survolée et à celle qui la contient ----- */
  var SURFACES = '.lumiere, .step, .trust-card, .article-card, .bien-card, .faq-item, .contact-quick-card, .testimonial, .cta-inner, .section-dark > .section-inner';
  var AU_CENTRE = '.lumiere:not(.cadre-marine), .step, .trust-card, .article-card, .bien-card, .contact-quick-card, .testimonial, .zoom';
  var centre = null;
  if (ordinateur) {
    var souris = null;
    document.addEventListener('pointermove', function (e) {
      if (souris) { souris = e; return; }
      souris = e;
      requestAnimationFrame(function () {
        var ev = souris, el = ev.target && ev.target.closest ? ev.target.closest(SURFACES) : null;
        souris = null;
        while (el) {
          var r = el.getBoundingClientRect();
          el.style.setProperty('--mx', (ev.clientX - r.left).toFixed(0) + 'px');
          el.style.setProperty('--my', (ev.clientY - r.top).toFixed(0) + 'px');
          el = el.parentElement ? el.parentElement.closest(SURFACES) : null;
        }
      });
    }, { passive: true });
  } else {
    // Au doigt : la carte qui traverse le milieu de l'écran prend la lumière à la place du survol.
    centre = new IntersectionObserver(function (entrees) {
      entrees.forEach(function (e) { e.target.classList.toggle('au-centre', e.isIntersecting); });
    }, { rootMargin: '-42% 0px -42% 0px' });
    tous(AU_CENTRE).forEach(function (el) { centre.observe(el); });
  }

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
      if (!cible || a.classList.contains('lien-evitement')) return; // le lien d'évitement garde son saut et son focus
      e.preventDefault();
      var marge = parseFloat(getComputedStyle(cible).scrollMarginTop) || 0;
      var nav = document.querySelector('.nav');
      if (!marge && nav) marge = nav.offsetHeight + 24;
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

  /* ----- Fond par section et parallaxe : ordinateur, tablette et téléphone -----
     data-vitesse="haut" : la carte du nom part plus vite que la photo.
     data-vitesse="16"   : décalage maximal, en pixels.
     data-parallaxe      : la photo glisse dans son cadre. */
  tous('.hero-visual .hero-card').forEach(function (el) { if (!el.hasAttribute('data-vitesse')) el.setAttribute('data-vitesse', 'haut'); });
  var sections = [], vitesses = [], medias = [];
  function themeDe(el) {
    if (el.hasAttribute('data-theme')) return el.getAttribute('data-theme');
    return el.classList.contains('section-warm') ? 'sable' : 'papier';
  }
  function majListes() {
    sections = tous('main > .section:not([hidden]), main > .cta:not([hidden])');
    vitesses = tous('[data-vitesse]');
    medias = tous('[data-parallaxe] > .parallaxe-media');
  }
  majListes();
  var themeCourant = '';
  function majTheme() {
    var milieu = vh() * 0.55, choisi = null, i, r;
    for (i = 0; i < sections.length; i++) {
      r = sections[i].getBoundingClientRect();
      if (r.top <= milieu && r.bottom > milieu) { choisi = sections[i]; break; }
    }
    if (!choisi) return; // ouverture marine ou pied de page : on garde la couleur en cours
    var t = themeDe(choisi);
    if (t !== themeCourant) { themeCourant = t; doc.setAttribute('data-fond', t); }
  }
  function majParallaxe() {
    var h = vh(), force = window.innerWidth >= 900 ? 1 : 0.6; // écran étroit : mêmes décalages, plus courts
    medias.forEach(function (m) {
      var r = m.parentNode.getBoundingClientRect();
      if (r.bottom < 0 || r.top > h) return;
      var p = Math.max(-1, Math.min(1, (r.top + r.height / 2 - h / 2) / (h / 2 + r.height / 2)));
      m.style.transform = 'translate3d(0,' + (p * 6).toFixed(2) + '%,0)';
    });
    vitesses.forEach(function (el) {
      var v = el.getAttribute('data-vitesse'), r = el.parentNode.getBoundingClientRect();
      if (r.bottom < -80 || r.top > h + 80) return;
      var ecart = r.top + r.height / 2 - h / 2; // du milieu du bloc au milieu de l'écran
      var d = v === 'haut' ? Math.max(-70, Math.min(0, ecart * 0.13)) * force
        : Math.max(-1, Math.min(1, ecart / (h / 2 + r.height / 2))) * Number(v) * force;
      el.style.translate = '0 ' + d.toFixed(1) + 'px';
    });
  }
  var prevu = false;
  function image() { prevu = false; if (!tunnel) majTheme(); majParallaxe(); }
  function auDefilement() { if (!prevu) { prevu = true; requestAnimationFrame(image); } }
  if (sections.length && !tunnel) {
    // Le premier fond se pose sans transition : la page ne change pas de couleur en s'ouvrant.
    doc.setAttribute('data-fond', themeDe(sections[0]));
    themeCourant = themeDe(sections[0]);
    document.body.style.transition = 'none';
    doc.classList.add('glisse');
    majTheme();
    requestAnimationFrame(function () { requestAnimationFrame(function () { document.body.style.transition = ''; }); });
  }
  window.addEventListener('scroll', auDefilement, { passive: true });
  window.addEventListener('resize', auDefilement, { passive: true });
  image();
})();
