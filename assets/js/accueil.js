/* Accueil : début d'estimation à manipuler, et trois biens lus sur /api/biens. */
(function () {
  'use strict';

  /* ----- Début d'estimation : curseur de surface et phrase qui suit les choix ----- */
  var depart = document.getElementById('depart');
  if (depart) {
    var surface = document.getElementById('depart-surface');
    var commune = document.getElementById('depart-commune');
    var phrase = document.getElementById('depart-phrase');
    // Bornes du curseur selon le bien ; le champ accepte tout ce que le formulaire accepte.
    var REGLES = {
      maison: { nom: 'Une maison', min: 30, max: 300, pas: 5, depart: 110 },
      appartement: { nom: 'Un appartement', min: 15, max: 200, pas: 1, depart: 65 },
      terrain: { nom: 'Un terrain', min: 100, max: 3000, pas: 50, depart: 500 },
      local_commercial: { nom: 'Un local commercial', min: 20, max: 500, pas: 5, depart: 100 },
      autre: { nom: 'Un bien', min: 10, max: 500, pas: 5, depart: 100 }
    };
    var touchee = false;

    var curseur = document.createElement('input');
    curseur.type = 'range'; curseur.className = 'curseur';
    curseur.setAttribute('aria-label', 'Régler la surface, en mètres carrés');
    surface.closest('.depart-champs').after(curseur);

    var type = function () { return depart.querySelector('input[name="type"]:checked').value; };
    var remplir = function () {
      var r = REGLES[type()], v = parseInt(surface.value, 10);
      if (v > 0) curseur.value = v;
      curseur.style.setProperty('--p', Math.round((curseur.value - r.min) / (r.max - r.min) * 100) + '%');
    };
    var dire = function () {
      var r = REGLES[type()], v = parseInt(surface.value, 10), lieu = commune.value ? commune.options[commune.selectedIndex].text : '';
      phrase.textContent = r.nom + (v > 0 ? ' de ' + new Intl.NumberFormat('fr-FR').format(v) + ' m²' : '')
        + (lieu ? (/^Le /.test(lieu) ? ' au ' + lieu.slice(3) : ' à ' + lieu) : '') + '.';
    };
    var regler = function () {
      var r = REGLES[type()];
      curseur.min = r.min; curseur.max = r.max; curseur.step = r.pas;
      surface.max = type() === 'terrain' ? 100000 : 2000;
      if (!touchee) surface.value = r.depart;
      remplir(); dire();
    };
    depart.addEventListener('change', function (e) { if (e.target.name === 'type') regler(); else dire(); });
    surface.addEventListener('input', function () { touchee = true; remplir(); dire(); });
    curseur.addEventListener('input', function () { touchee = true; surface.value = curseur.value; remplir(); dire(); });
    // Rien d'inutile dans l'adresse : un choix laissé vide n'est pas envoyé.
    depart.addEventListener('submit', function () {
      [surface, commune].forEach(function (c) { if (!c.value) { c.disabled = true; setTimeout(function () { c.disabled = false; }, 0); } });
    });
    window.addEventListener('pageshow', regler); // retour arrière : le navigateur a remis les choix
    phrase.hidden = false;
    regler();
  }

  /* ----- Mes biens : trois biens d'Ille-et-Vilaine avec photo -----
     La section n'apparaît que si elle est encore sous l'écran : rien ne saute sous les yeux. */
  var section = document.getElementById('mes-biens');
  var grille = document.getElementById('biensAccueil');
  if (section && grille && window.JFBiens) {
    var B = window.JFBiens;
    var habitation = function (b) { return /maison|appart/i.test(b.type_bien || '') ? 0 : 1; };
    B.lire().then(function (data) {
      var choix = data.mandats.filter(function (b) {
        return B.escUrl(b.photo) && b.prix && /[_/-]35\d{3}(?!\d)/.test(b.efficity_url || '');
      }).sort(function (a, b) { return habitation(a) - habitation(b) || b.prix - a.prix; }).slice(0, 3);
      if (choix.length < 2) return;
      grille.innerHTML = choix.map(function (b) { return B.carte(b, { vignette: true, classe: 'reveal' }); }).join('');
      grille.querySelectorAll('img').forEach(function (img, i) {
        // La vignette manque : on prend la photo d'origine, puis plus rien.
        img.addEventListener('error', function () { if (img.src !== choix[i].photo) img.src = choix[i].photo; }, { once: true });
      });
      var suivante = section.nextElementSibling;
      var montrer = function () {
        if (suivante.getBoundingClientRect().top < window.innerHeight) return false;
        window.removeEventListener('scroll', montrer);
        section.hidden = false;
        grille.dispatchEvent(new CustomEvent('jf:ajout', { bubbles: true }));
        return true;
      };
      if (!montrer()) window.addEventListener('scroll', montrer, { passive: true });
    }).catch(function () { /* pas de biens : la section reste masquée */ });
  }
})();
