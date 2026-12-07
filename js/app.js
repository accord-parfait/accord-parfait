(function () {
  'use strict';
  var CFG = window.CONFIG || {};
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var euros = function (n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' €'; };
  var esc = function (t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); };
  var sansAccents = function (s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); };
  var store = {
    get: function (k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };

  // ---------- Menu mobile ----------
  // Sur téléphone : menu plein écran (sous l’en-tête), page figée derrière, fermeture par la croix, un lien ou Échap.
  var burger = $('.burger'), nav = $('.nav');
  var ICONE_MENU = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';
  var ICONE_FERMER = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  function menu(ouvrir) {
    if (ouvrir) {
      var h = $('.site-header');
      // En haut de page, on fait d’abord remonter l’en-tête tout en haut (le bandeau démo passe dessous)
      if (h && h.getBoundingClientRect().top > 0) window.scrollTo(0, window.scrollY + h.getBoundingClientRect().top);
      nav.style.setProperty('--nav-haut', Math.round(h ? h.getBoundingClientRect().bottom : 80) + 'px');
    }
    nav.classList.toggle('ouvert', ouvrir);
    document.body.classList.toggle('menu-ouvert', ouvrir); document.body.classList.toggle('fige', ouvrir);
    burger.setAttribute('aria-expanded', ouvrir ? 'true' : 'false');
    burger.setAttribute('aria-label', ouvrir ? 'Fermer le menu' : 'Menu');
    burger.innerHTML = ouvrir ? ICONE_FERMER : ICONE_MENU;
  }
  if (burger && nav) {
    burger.addEventListener('click', function () { menu(!nav.classList.contains('ouvert')); });
    nav.addEventListener('click', function (e) { if (e.target.closest('a') && nav.classList.contains('ouvert')) menu(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && nav.classList.contains('ouvert')) { menu(false); burger.focus(); } });
    window.addEventListener('resize', function () { if (window.innerWidth > 820 && nav.classList.contains('ouvert')) menu(false); });
  }

  // ---------- Carte Google Maps : chargée seulement au clic (pas de cookie Google sans action) ----------
  var bc = $('#afficher-carte');
  if (bc) bc.addEventListener('click', function () {
    $('#carte').innerHTML = '<iframe title="Plan d’accès : 5 rue Gambetta, Reims" src="https://www.google.com/maps?q=5+rue+Gambetta+51100+Reims&output=embed" referrerpolicy="no-referrer-when-downgrade"></iframe>';
  });

  // Infos pratiques (ouvert / fermé, horaires), annonce, ambiance, durée de réservation : js/infos.js

  // ---------- Formulaires : réservation, partition, contact ----------
  // Envoyés à l’Apps Script (ligne dans l’onglet « Demandes » + e-mail au magasin).
  // Sans adresse d’API (démo) : rien n’est envoyé, on affiche seulement la confirmation.
  var T0 = Date.now();
  // Réservations : un numéro de téléphone cohérent (mêmes règles que le script), et une seule réservation
  // par téléphone ou ordinateur dans l’heure. Le script vérifie aussi le numéro et limite le site à 5 par heure.
  function telValide(t) {
    var s = String(t || '').replace(/[\s.\-()\/]/g, '');
    if (/^00[1-9]/.test(s)) s = '+' + s.slice(2);
    if (/^\+330[1-9]/.test(s)) s = '+33' + s.slice(4);
    if (/^0[1-9]\d{8}$/.test(s)) s = '+33' + s.slice(1);
    if (/^\+33[1-9]\d{8}$/.test(s)) {
      var d = s.slice(4);
      return !(/^(\d)\1+$/.test(d) || '0123456789'.indexOf(d) !== -1 || '9876543210'.indexOf(d) !== -1 || /^(\d\d)\1+$/.test(d));
    }
    return /^\+(?!33)[1-9]\d{7,14}$/.test(s);
  }
  var CLE_RESA = 'ap-derniere-reservation';
  function resaRecente() { try { return Date.now() - Number(localStorage.getItem(CLE_RESA) || 0) < 3600e3; } catch (e) { return false; } }
  $$('form.form[data-action]').forEach(function (f) {
    var err = $('.erreur', f), bouton = $('button[type=submit]', f);
    function erreur(m) { err.hidden = false; err.textContent = m; }
    function confirme() {
      err.hidden = true; f.classList.add('envoye');
      var ok = $('.ok', f); if (ok) { ok.setAttribute('tabindex', '-1'); ok.focus(); }
    }
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var manque = $$('[required]', f).filter(function (el) { return el.type === 'checkbox' ? !el.checked : !el.value.trim(); });
      if (manque.length) {
        erreur(manque[0].type === 'checkbox' ? 'Merci de cocher la case de consentement.' : 'Merci de remplir les champs marqués d’un astérisque.');
        manque[0].focus(); return;
      }
      if (f.dataset.action === 'reserver') {
        var tel = $('[name=tel]', f);
        if (tel && !telValide(tel.value)) { erreur('Ce numéro de téléphone ne semble pas valide : indiquez vos 10 chiffres (06…, 07…, 03…), ou +XX pour un numéro étranger.'); tel.focus(); return; }
        if (resaRecente()) { erreur('Vous avez déjà réservé un instrument il y a moins d’une heure. Pour en réserver un autre, appelez le magasin au 03 26 47 33 68.'); return; }
      }
      if (!CFG.API_URL) { confirme(); return; }
      var champs = {};
      $$('input[name], textarea[name]', f).forEach(function (el) { champs[el.name] = el.type === 'checkbox' ? el.checked : el.value.trim(); });
      var texte = bouton.innerHTML; bouton.disabled = true; bouton.textContent = 'Envoi…';
      fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: f.dataset.action, champs: champs, duree: Date.now() - T0 }) })
        .then(function (r) { return r.json(); })
        .catch(function () { return { ok: false, erreur: 'Envoi impossible (connexion ?). Réessayez, ou appelez le 03 26 47 33 68.' }; })
        .then(function (r) {
          bouton.disabled = false; bouton.innerHTML = texte;
          if (r && r.ok) {
            confirme();
            if (f.dataset.action === 'reserver') try { localStorage.removeItem(CLE_CACHE); localStorage.setItem(CLE_RESA, String(Date.now())); } catch (x) {}
            var jq = r.jusqu && $('.ok [data-config="DUREE_RESERVATION"]', f);  // « vous attend jusqu’au mardi 8 décembre à 19 h »
            if (jq) { jq.removeAttribute('data-config'); jq.textContent = 'jusqu’au ' + r.jusqu + ','; }
          } else if (r && r.deja && $('#f-reserve')) {
            $('#f-form').hidden = true; $('#f-reserve').hidden = false;
          } else erreur((r && r.erreur) || 'Envoi impossible. Appelez le 03 26 47 33 68.');
        });
    });
    var r = $('.recommencer', f);
    if (r) r.addEventListener('click', function () { f.reset(); f.classList.remove('envoye'); });
  });

  // ---------- Catalogue : chargement ----------
  // Ordre : copie en mémoire (affichage immédiat) puis tableur (mise à jour).
  // Sans adresse d’API : catalogue de démonstration.
  var CLE_CACHE = 'ap-catalogue-v2';
  var RAYONS = window.RAYONS || [];
  function rayonParSlug(slug) { return RAYONS.filter(function (r) { return r.slug === slug; })[0] || null; }
  // Partitions : un rayon à part (pas de neuf / occasion, formulaire de commande toujours visible)
  function estPartitions(r) { return !!r && r.slug === 'partitions'; }
  // Le rayon Partitions a sa propre page (librairie, incontournables, commande) : pas de doublon dans En rayon
  function adresseRayon(slug) { return slug === 'partitions' ? 'partitions.html' : 'en-rayon.html?cat=' + slug; }
  function mot(r, n) { return estPartitions(r) ? (n > 1 ? 'partitions' : 'partition') : (n > 1 ? 'instruments' : 'instrument'); }
  function rayonParNom(nom) { return RAYONS.filter(function (r) { return r.nom === nom; })[0] || null; }
  // Disponibles, réservés, et neufs vendus depuis moins de 30 jours (affichés avec la mention « Vendu »).
  // Une occasion vendue disparaît tout de suite : pièce unique, Mathieu ne peut pas en recommander une.
  function normaliser(liste) {
    var limite = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
    return (liste || []).filter(function (it) {
      return it && it.id && it.nom && (it.statut === 'disponible' || it.statut === 'réservé' ||
        (it.statut === 'vendu' && it.etat !== 'Occasion' && String(it.date_vendu || '') >= limite));
    }).map(function (it) {
      window.categoriser(it);
      it.prix = Number(it.prix) || 0;
      it.marque = it.marque || '';
      var sq = window.stockDe(it);
      it.dispo = it.statut === 'disponible' ? Math.max(1, sq.q - sq.r) : 0;
      it.date_ajout = it.date_ajout || '';
      return it;
    });
  }
  function avisPanne() {
    if ($('#avis-panne')) return;
    var m = $('main') || document.body, p = document.createElement('p');
    p.id = 'avis-panne'; p.className = 'demo-note'; p.setAttribute('role', 'status');
    p.innerHTML = 'Le catalogue en ligne ne répond pas pour le moment. Pour savoir ce qui est en rayon, appelez le magasin au <a href="tel:+33326473368">03 26 47 33 68</a>.';
    m.insertBefore(p, m.firstChild);
  }
  function chargerCatalogue(rendre) {
    // Mode démo : on reprend les changements faits dans l’Espace Mathieu de ce navigateur
    if (!CFG.API_URL) { rendre(normaliser(store.get('ap-demo-stock-v' + window.STOCK_DEMO_VERSION) || window.STOCK_DEMO), 'demo'); return; }
    var cache = store.get(CLE_CACHE);
    if (cache && cache.items) { window.appliquerRayons(cache.rayons); rendre(normaliser(cache.items), 'cache', cache.marques); }
    var ctrl = window.AbortController ? new AbortController() : null;
    var t = setTimeout(function () { if (ctrl) ctrl.abort(); }, 10000);
    fetch(CFG.API_URL + '?action=catalogue', ctrl ? { signal: ctrl.signal } : {})
      .then(function (r) { return r.json(); })
      .then(function (d) {
        clearTimeout(t);
        if (!d || !d.ok) throw new Error('réponse');
        store.set(CLE_CACHE, { t: Date.now(), items: d.items, marques: d.marques || {}, rayons: d.rayons || null });
        window.appliquerRayons(d.rayons);
        rendre(normaliser(d.items), 'direct', d.marques || {});
      })
      .catch(function () {
        clearTimeout(t);
        // Tableur injoignable et rien en mémoire : surtout pas le stock de démo (faux prix, faux instruments)
        if (!cache) { avisPanne(); rendre([], 'panne', {}); }
      });
  }

  // Référencement : description de la page, et fiche « produit » lisible par Google (prix, état, disponibilité)
  function decrire(t) { var m = document.querySelector('meta[name=description]'); if (m) m.setAttribute('content', t); }
  // Adresse « officielle » d’une page qui vit de ses paramètres (rayon, fiche) : évite à Google de la voir en double
  function canonique(rel) {
    var l = document.querySelector('link[rel=canonical]');
    if (!l) { l = document.createElement('link'); l.rel = 'canonical'; document.head.appendChild(l); }
    l.href = new URL(rel, location.href).href;
  }
  // Description pour Google quand Mathieu n’en a pas écrit (jamais affichée sur la page)
  var GENRES = { electriques: 'guitare électrique', folk: 'guitare folk', classiques: 'guitare classique', basses: 'basse', amplis: 'ampli', claviers: 'clavier', pedales: 'pédale d’effets' };
  function descriptionAuto(it) {
    var r = rayonParNom(it.categorie), g = r && GENRES[r.slug] || '', st = String(it.sous_type || '').toLowerCase();
    if (g && st) g += (r.slug === 'amplis' ? ' pour ' : ' ') + st.replace(/^classique /, '');
    var fem = /^(guitare|basse|pédale)/.test(g), etat = estPartitions(r) ? '' : it.etat === 'Occasion' ? 'd’occasion' : fem ? 'neuve' : 'neuf';
    var quoi = [g, etat].filter(Boolean).join(' ') + (estGaucher(it) ? ', pour gaucher' : '');
    return it.nom + (quoi ? ', ' + quoi : '') + ', à essayer et à retirer au magasin L’Accord Parfait, 5 rue Gambetta, Reims.';
  }
  function ficheGoogle(it) {
    var el = document.getElementById('ld-produit');
    if (!el) { el = document.createElement('script'); el.type = 'application/ld+json'; el.id = 'ld-produit'; document.head.appendChild(el); }
    var ph = toutesPhotos(it).filter(function (u) { return /^https?:/.test(u) || /^img\//.test(u); }).map(function (u) { return new URL(u, location.href).href; });
    var o = { '@context': 'https://schema.org', '@type': 'Product', name: it.nom, image: ph.slice(0, 5), category: it.categorie || undefined,
      description: it.description || descriptionAuto(it), brand: it.marque ? { '@type': 'Brand', name: it.marque } : undefined };
    if (Number(it.prix)) o.offers = { '@type': 'Offer', price: Number(it.prix), priceCurrency: 'EUR', url: location.href,
      itemCondition: 'https://schema.org/' + (it.etat === 'Occasion' ? 'UsedCondition' : 'NewCondition'),
      availability: 'https://schema.org/' + (it.statut === 'vendu' ? 'SoldOut' : it.statut === 'réservé' ? 'LimitedAvailability' : 'InStoreOnly'),
      seller: { '@type': 'MusicStore', name: 'L’Accord Parfait' },
      // Pas d’envoi : réservation en ligne, retrait et paiement au magasin
      shippingDetails: { '@type': 'OfferShippingDetails', doesNotShip: true, shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'FR' } } };
    el.textContent = JSON.stringify(o);
  }
  function photo(it) { return it.photo || ''; }
  function vignette(u) { return window.vignette(u, 640); }
  // Photo principale + photos supplémentaires facultatives (colonne « photos », une adresse par ligne)
  function toutesPhotos(it) {
    var l = it.photo ? [it.photo] : [];
    return l.concat(String(it.photos || '').split(/\s*\n\s*/).filter(function (u) { return /^(https?:|data:image|img\/)/.test(u); }));
  }
  function badgeEtat(it) { return '<span class="badge ' + (it.etat === 'Occasion' ? 'occasion' : 'neuf') + '">' + esc(it.etat) + '</span>'; }
  function estGaucher(it) { return window.estGaucher(it); }
  // Étiquette « Nouveau » : 15 jours après l’ajout, seulement pour ce qui est arrivé depuis le lancement de l’étiquette
  // (le stock saisi d’un coup début décembre 2026 ne l’a pas).
  var NOUVEAU_DEPUIS = '2026-12-08', NOUVEAU_JOURS = 15;
  function estNouveau(it) {
    var d = String(it.date_ajout || '').slice(0, 10);
    if (!/^\d{4}-\d\d-\d\d$/.test(d) || d < NOUVEAU_DEPUIS || it.statut === 'vendu') return false;
    var age = (Date.now() - new Date(d + 'T00:00:00').getTime()) / 864e5;
    return age >= 0 && age < NOUVEAU_JOURS;
  }
  function badgeGaucher(it) { return estGaucher(it) ? '<span class="badge gaucher">Gaucher</span>' : ''; }
  function badgeRayon(it) { var r = rayonParNom(it.categorie); return '<span class="badge">' + esc(it.sous_type || (r ? r.court : it.categorie)) + '</span>'; }
  function carte(it) {
    var res = it.statut === 'réservé', vendu = it.statut === 'vendu', part = estPartitions(rayonParNom(it.categorie));
    return '<a class="card prod' + (res ? ' reserve' : '') + (vendu ? ' vendu' : '') + '" href="instrument.html?id=' + encodeURIComponent(it.id) + '">' +
      '<div class="vignette">' + (res ? '<span class="ruban">Réservé</span>' : '') + (vendu ? '<span class="ruban ruban-vendu">Vendu</span>' : '') + (!res && !vendu && estNouveau(it) ? '<span class="ruban ruban-nouveau">Nouveau</span>' : '') +
      '<img src="' + esc(vignette(photo(it))) + '" alt="" loading="lazy" width="480" height="360" onerror="this.parentNode.classList.add(\'sans-photo\');this.remove()">' +
      (toutesPhotos(it).length > 1 ? '<span class="nb-photos">' + toutesPhotos(it).length + ' photos</span>' : '') + '</div>' +
      '<div class="body">' + (it.marque ? '<p class="p-marque">' + esc(it.marque) + '</p>' : '') + '<h3>' + esc(it.nom) + '</h3>' +
      (it.dispo > 1 ? '<p class="p-stock">' + it.dispo + ' disponibles</p>' : '') +
      '<div class="p-pied"><span class="prix">' + euros(it.prix) + '</span><span class="p-infos">' +
      [part ? '' : esc(it.etat), esc(it.sous_type || ''), estGaucher(it) ? 'Gaucher' : ''].filter(Boolean).join(' · ') + '</span></div></div></a>';
  }
  // Accueil : le dernier instrument arrivé, en grand
  function une(it) {
    var infos = [it.etat, it.sous_type || (rayonParNom(it.categorie) || {}).court, estGaucher(it) ? 'gaucher' : '', it.statut === 'réservé' ? 'réservé en ce moment' : '', it.dispo > 1 ? it.dispo + ' disponibles' : ''].filter(Boolean).join(' · ');
    return '<a class="une" href="instrument.html?id=' + encodeURIComponent(it.id) + '"><div class="une-photo">' +
      '<img src="' + esc(photo(it)) + '" alt="" onerror="this.parentNode.classList.add(\'sans-photo\');this.remove()"></div>' +
      '<div class="une-txt"><p class="kicker">Dernier arrivé</p>' + (it.marque ? '<p class="p-marque">' + esc(it.marque) + '</p>' : '') +
      '<h3>' + esc(it.nom) + '</h3><p class="une-infos">' + esc(infos) + '</p><span class="prix">' + euros(it.prix) + '</span>' +
      '<span class="btn btn-principal">Voir l’instrument</span></div></a>';
  }
  function squelettes(n) { var s = ''; for (var i = 0; i < n; i++) s += '<div class="card prod squelette" aria-hidden="true"><div class="vignette"></div><div class="body"><span></span><span></span></div></div>'; return s; }
  // Disponibles, puis réservés, puis vendus ; plus récents d’abord.
  function rangStatut(it) { return it.statut === 'vendu' ? 2 : it.statut === 'réservé' ? 1 : 0; }
  function parDate(a, b) {
    return rangStatut(a) - rangStatut(b) || (a.date_ajout < b.date_ajout ? 1 : a.date_ajout > b.date_ajout ? -1 : 0);
  }

  // ---------- Accueil : derniers arrivages ----------
  var arr = $('#arrivages');
  if (arr) {
    arr.innerHTML = squelettes(4);
    chargerCatalogue(function (l) {
      var l2 = l.filter(function (it) { return it.statut !== 'vendu' && !estPartitions(rayonParNom(it.categorie)); }).sort(parDate);
      var zoneUne = $('#arrivage-une');
      if (zoneUne) { zoneUne.innerHTML = l2.length ? une(l2[0]) : ''; l2 = l2.slice(1); }
      arr.innerHTML = l2.slice(0, 4).map(carte).join('');
    });
  }

  // ---------- Accueil : services, photo fixe et textes qui défilent ----------
  // La photo reste à l’écran ; les textes défilent normalement. Quand un texte laisse la place au suivant,
  // la photo suivante glisse par-dessus. Sans animation (réglage « réduire les animations ») ou sans script : simple liste.
  var defile = $('#services-defile');
  if (defile && window.matchMedia && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    defile.classList.add('rd-on');
    var rdPhotos = $$('.rd-photo', defile), rdTextes = $$('.rd-texte', defile), rdActuel = -1, rdAttente = false;
    var rdMesures = function () {
      var h = $('.site-header'), c = $('.callbar');
      defile.style.setProperty('--rd-entete', (h ? h.offsetHeight : 0) + 'px');
      defile.style.setProperty('--rd-pied', (c && getComputedStyle(c).display !== 'none' ? c.offsetHeight : 0) + 'px');
    };
    var rdMaj = function (immediat) {
      rdAttente = false;
      // Ligne de bascule : sur téléphone, un peu sous la photo ; sur ordinateur, au milieu de l’écran
      var photos = $('.rd-photos', defile).getBoundingClientRect(), pied = parseFloat(getComputedStyle(defile).getPropertyValue('--rd-pied')) || 0;
      var ligne = photos.width < window.innerWidth * 0.8 ? window.innerHeight * 0.55 : photos.bottom + (window.innerHeight - pied - photos.bottom) * 0.45;
      var i = 0;
      rdTextes.forEach(function (t, j) { if (t.getBoundingClientRect().top < ligne) i = j; });
      if (i === rdActuel) return;
      // Seule la photo qui entre (ou qui sort, en remontant) glisse ; les autres se placent sans animation.
      // Au chargement, ou après un saut de plusieurs services (défilement rapide), tout se place d’un coup.
      var saut = immediat === true || rdActuel < 0 || Math.abs(i - rdActuel) > 1, anime = saut ? -1 : (i > rdActuel ? i : rdActuel);
      rdPhotos.forEach(function (f, j) {
        var vu = j <= i;
        if (f.classList.contains('vu') === vu) return;
        if (j !== anime) { f.classList.add('net'); f.classList.toggle('vu', vu); f.offsetWidth; f.classList.remove('net'); return; }
        // Photo pas encore téléchargée (première visite) : le glissement attend qu’elle soit prête
        var img = $('img', f);
        if (vu && img && !img.complete) {
          img.loading = 'eager';
          var pret = function () { f.classList.toggle('vu', j <= rdActuel); };
          img.addEventListener('load', pret, { once: true });
          img.addEventListener('error', pret, { once: true });
          return;
        }
        f.classList.toggle('vu', vu);
      });
      rdActuel = i;
      rdTextes.forEach(function (t, j) { t.classList.toggle('actif', j === i); });
    };
    // Calcul direct à chaque défilement (4 mesures seulement) : pas de retard, même en défilement rapide
    var rdDemande = function () { rdMaj(); };
    // Recaler quand la mise en page bouge : polices chargées, photos et catalogue affichés au-dessus, page restaurée
    var rdRecale = function () { rdMesures(); rdActuel = -1; rdMaj(true); };
    rdRecale();
    // Les photos se téléchargent dès que la section approche (un écran avant), pas au dernier moment
    var rdPrecharger = function () { rdPhotos.forEach(function (f) { var img = $('img', f); if (img) img.loading = 'eager'; }); };
    if (window.IntersectionObserver) {
      var rdVue = new IntersectionObserver(function (e) { if (e.some(function (x) { return x.isIntersecting; })) { rdPrecharger(); rdVue.disconnect(); } }, { rootMargin: '100% 0px' });
      rdVue.observe(defile);
    } else rdPrecharger();
    window.addEventListener('scroll', rdDemande, { passive: true });
    window.addEventListener('resize', function () { rdMesures(); rdDemande(); });
    window.addEventListener('load', rdRecale);
    window.addEventListener('pageshow', rdRecale);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(rdRecale);
    if (window.ResizeObserver) new ResizeObserver(function () { rdMesures(); rdDemande(); }).observe(document.body);
  }

  // ---------- Accueil : avis clients, 4 tirés au hasard à chaque visite ----------
  // Les avis viennent de l’onglet « Avis » du tableur (Mathieu les gère dans l’Espace, écran « Avis clients »).
  // En secours (tableur pas encore rempli, hors ligne), ceux écrits dans index.html ; sans JavaScript, les 4 premiers.
  var listeAvis = $('.r-avis-liste'), avisAffiches = '';
  function tirerAvis() {
    var avis = [].slice.call(listeAvis.querySelectorAll('figure'));
    for (var ai = avis.length - 1; ai > 0; ai--) { var aj = Math.floor(Math.random() * (ai + 1)), at = avis[ai]; avis[ai] = avis[aj]; avis[aj] = at; }
    avis.forEach(function (f, i) { f.hidden = i >= 4; listeAvis.appendChild(f); });
  }
  function avisDuTableur() {
    var l = window.InfosSite && window.InfosSite.avis(), sig = JSON.stringify(l);
    if (!l || sig === avisAffiches) return false;
    avisAffiches = sig;
    listeAvis.innerHTML = l.map(function (a) {
      var n = a.etoiles === 4 ? 4 : 5;
      return '<figure><blockquote>' + esc(a.texte) + '</blockquote><figcaption><span class="etoiles" role="img" aria-label="' + n + ' étoiles sur 5">' +
        '★★★★★'.slice(0, n) + (n < 5 ? '☆' : '') + '</span> ' + esc(a.nom) + (a.annee ? ' · ' + esc(a.annee) : '') + '</figcaption></figure>';
    }).join('');
    return true;
  }
  if (listeAvis) {
    avisDuTableur(); tirerAvis();
    document.addEventListener('ap-avis', function () { if (avisDuTableur()) tirerAvis(); });
  }

  // ---------- Partitions : les incontournables (rayon « Partitions » du catalogue) ----------
  var inc = $('#incontournables');
  if (inc) {
    chargerCatalogue(function (l) {
      var p = l.filter(function (it) { return it.statut !== 'vendu' && estPartitions(rayonParNom(it.categorie)); }).sort(parDate);
      $('#bloc-incontournables').hidden = !p.length;
      inc.innerHTML = p.map(carte).join('');
    });
  }

  // ---------- En rayon ----------
  // Deux niveaux sur la même page :
  //   en-rayon.html                 → les rayons en tuiles + recherche (liste : onglet « Rayons » du tableur)
  //   en-rayon.html?cat=basses      → un rayon : onglets Neuf / Occasions, tri, filtres marque / prix / sous-type
  //   en-rayon.html?etat=occasion   → toutes les occasions (même écran, tous rayons)
  // Jamais d’impasse : rayon vide, recherche ou filtres sans résultat → formulaire « Demande de commande » pré-rempli.
  var page = $('#page-rayon');
  if (page && new URLSearchParams(location.search).get('cat') === 'partitions') location.replace('partitions.html');
  else if (page) {
    var TRIS = { recent: 'Nouveautés', asc: 'Prix croissant', desc: 'Prix décroissant' };
    var TRANCHES = [
      { id: 't1', label: 'Moins de 300 €', ok: function (p) { return p < 300; } },
      { id: 't2', label: '300 à 800 €', ok: function (p) { return p >= 300 && p < 800; } },
      { id: 't3', label: '800 à 1 500 €', ok: function (p) { return p >= 800 && p < 1500; } },
      { id: 't4', label: 'Plus de 1 500 €', ok: function (p) { return p >= 1500; } }
    ];
    var STOCK = [], MARQUES_CMD = {}, S, pret = false;

    function lireUrl() {
      var p = new URLSearchParams(location.search), etat = p.get('etat');
      var cat = rayonParSlug(p.get('cat'));
      return {
        cat: cat ? cat.slug : '',
        tout: !cat && (etat === 'neuf' || etat === 'occasion' || p.get('tout') === '1'),
        etat: etat === 'neuf' || etat === 'occasion' ? etat : 'tout',
        marques: (p.get('marques') || '').split(',').filter(Boolean),
        prix: TRANCHES.some(function (t) { return t.id === p.get('prix'); }) ? p.get('prix') : '',
        sous: p.get('sous') || '',
        gaucher: p.get('gaucher') === '1',
        tri: TRIS[p.get('tri')] ? p.get('tri') : 'recent',
        q: p.get('q') || ''
      };
    }
    function ecrireUrl() {
      var p = new URLSearchParams();
      if (S.cat) p.set('cat', S.cat);
      if (S.cat || S.tout) {
        if (S.etat !== 'tout') p.set('etat', S.etat); else if (S.tout) p.set('tout', '1');
        if (S.marques.length) p.set('marques', S.marques.join(','));
        if (S.prix) p.set('prix', S.prix);
        if (S.sous) p.set('sous', S.sous);
        if (S.gaucher) p.set('gaucher', '1');
        if (S.tri !== 'recent') p.set('tri', S.tri);
      } else if (S.q) p.set('q', S.q);
      var qs = p.toString();
      history.replaceState(null, '', location.pathname + (qs ? '?' + qs : ''));
    }
    S = lireUrl();
    window.addEventListener('popstate', function () { S = lireUrl(); rendu(); });

    // ----- Filtres -----
    function enStock(it) { return it.statut !== 'vendu'; }
    function correspond(it, sauf) {
      var r = S.cat ? rayonParSlug(S.cat) : null;
      if (r && it.categorie !== r.nom) return false;
      if (sauf !== 'etat' && S.etat !== 'tout' && sansAccents(it.etat) !== S.etat) return false;
      if (sauf !== 'marque' && S.marques.length && S.marques.indexOf(it.marque) === -1) return false;
      if (sauf !== 'prix' && S.prix && !TRANCHES.filter(function (t) { return t.id === S.prix; })[0].ok(it.prix)) return false;
      if (sauf !== 'sous' && S.sous && it.sous_type !== S.sous) return false;
      if (sauf !== 'gaucher' && S.gaucher && !estGaucher(it)) return false;
      return true;
    }
    function cherche(it, q) {
      var hay = sansAccents(it.nom + ' ' + it.marque + ' ' + it.categorie + ' ' + it.sous_type + (estGaucher(it) ? ' gaucher gauchere' : ''));
      return sansAccents(q).split(/\s+/).filter(Boolean).every(function (m) { return hay.indexOf(m) !== -1; });
    }
    function trier(l) {
      if (S.tri === 'asc') return l.sort(function (a, b) { return rangStatut(a) - rangStatut(b) || a.prix - b.prix; });
      if (S.tri === 'desc') return l.sort(function (a, b) { return rangStatut(a) - rangStatut(b) || b.prix - a.prix; });
      return l.sort(parDate);
    }
    function marquesCommande(r) {
      var l = (MARQUES_CMD[r.nom] || (window.MARQUES_COMMANDE || {})[r.nom] || []).slice();
      if (!l.length) STOCK.forEach(function (it) { if (it.categorie === r.nom && it.marque && l.indexOf(it.marque) === -1) l.push(it.marque); });
      return l.sort(function (a, b) { return sansAccents(a) < sansAccents(b) ? -1 : 1; });
    }

    // ----- Formulaire « Demande de commande » (un seul, déplacé là où il sert) -----
    var blocCmd = $('#bloc-commande');
    function commande(ou, titre, texte, modele, r, effacable) {
      ou.appendChild(blocCmd); blocCmd.hidden = false;
      $('#cmd-effacer').hidden = !effacable;
      var f = $('form', blocCmd);
      if (f.classList.contains('envoye')) return; // déjà envoyé : on laisse la confirmation
      $('#cmd-titre').textContent = titre;
      $('#cmd-texte').textContent = texte;
      var m = r ? marquesCommande(r) : [];
      $('#cmd-marques').hidden = !r;
      $('#cmd-marques').innerHTML = '<strong>Toutes les marques sur commande</strong>' +
        (m.length ? ', par exemple : ' + m.map(esc).join(', ') + '.' : ' : dites-nous ce que vous cherchez.');
      if (blocCmd.dataset.prerempli !== modele) { $('#cmd-modele').value = modele; blocCmd.dataset.prerempli = modele; }
      $('#cmd-categorie').value = r ? r.nom : '';
    }
    function cacherCommande() { blocCmd.hidden = true; }

    // ----- Niveau 1 : les rayons -----
    var champQ = $('#recherche');
    function niveau1() {
      $('#niveau1').hidden = false; $('#niveau2').hidden = true; $('#fil').hidden = true; $('#intro-rayon').hidden = false;
      $('#rv-tete').classList.remove('avec-photo'); $('#rv-fond').hidden = true; $('#rv-compte').hidden = true;
      $('#titre').textContent = 'En rayon';
      document.title = 'En rayon — L’Accord Parfait, Reims';
      canonique('en-rayon.html');
      if (champQ.value !== S.q && document.activeElement !== champQ) champQ.value = S.q;
      if (!pret) return;
      var dispo = STOCK.filter(enStock);
      $('#tuiles').innerHTML = RAYONS.map(function (r) {
        var l = dispo.filter(function (it) { return it.categorie === r.nom; }).sort(parDate);
        var occ = l.filter(function (it) { return it.etat === 'Occasion'; }).length;
        var img = l.filter(function (it) { return it.photo; })[0];
        return '<a class="tuile' + (l.length ? '' : ' tuile-vide') + '" href="' + adresseRayon(r.slug) + '">' +
          '<img src="' + esc(img ? vignette(img.photo) : r.image) + '" alt="" loading="lazy" onerror="this.remove()">' +
          '<span class="tuile-txt"><span class="tuile-nom">' + esc(r.nom) + '</span><span class="tuile-sous">' +
          (l.length ? (estPartitions(r) ? l.length + ' ' + mot(r, l.length) + ' incontournable' + (l.length > 1 ? 's' : '') + ' · et sur commande' : l.length + ' en rayon' + (occ ? ' · dont ' + occ + ' d’occasion' : '')) : 'Sur commande') + '</span></span></a>';
      }).join('');
      var nbOcc = dispo.filter(function (it) { return it.etat === 'Occasion'; }).length;
      $('#nb-occasions').textContent = nbOcc ? nbOcc + (nbOcc > 1 ? ' instruments d’occasion' : ' instrument d’occasion') + ', contrôlés et réglés par Mathieu avant la vente.' : 'Contrôlées et réglées par Mathieu avant la vente.';
      // Recherche : résultats immédiats, à la place des tuiles
      var q = S.q.trim();
      $('#accueil-rayon').hidden = !!q; $('#res-recherche').hidden = !q;
      if (!q) { cacherCommande(); return; }
      var l = trier(STOCK.filter(function (it) { return cherche(it, q); }));
      var n = l.filter(enStock).length;
      $('#compte-recherche').innerHTML = '<strong>' + n + '</strong> ' + (n > 1 ? 'instruments' : 'instrument') + ' en rayon pour « ' + esc(q) + ' »';
      $('#grille-recherche').innerHTML = l.map(carte).join('');
      if (!n) commande($('#res-recherche'), 'Pas en rayon en ce moment, mais Christophe et Mathieu peuvent vous le commander',
        'Dites-leur ce que vous cherchez : ils vous rappellent avec un prix et un délai.', q);
      else cacherCommande();
    }
    var tq;
    champQ.addEventListener('input', function () { clearTimeout(tq); tq = setTimeout(function () { S.q = champQ.value.trim(); ecrireUrl(); niveau1(); }, 150); });
    $('#form-recherche').addEventListener('submit', function (e) { e.preventDefault(); champQ.blur(); });

    // ----- Niveau 2 : un rayon (ou tout le rayon) -----
    function niveau2() {
      var r = S.cat ? rayonParSlug(S.cat) : null;
      $('#niveau1').hidden = true; $('#niveau2').hidden = false; $('#fil').hidden = false; $('#intro-rayon').hidden = true;
      var titre = r ? r.nom : S.etat === 'occasion' ? 'Toutes les occasions' : S.etat === 'neuf' ? 'Tout le neuf' : 'Tout le rayon';
      $('#titre').textContent = titre; $('#fil-ici').textContent = titre;
      document.title = titre + ' — En rayon — L’Accord Parfait, Reims';
      canonique(r ? adresseRayon(r.slug) : 'en-rayon.html' + (S.etat ? '?etat=' + S.etat : ''));
      decrire(titre + ' à L’Accord Parfait, Reims : neuf et occasion, à réserver en ligne et à essayer au magasin. Ce qui n’est pas en rayon, Christophe et Mathieu le commandent.');
      $('#rv-tete').classList.add('avec-photo');
      if (!pret) return;
      var dispo = STOCK.filter(enStock);
      bandeau(r, dispo);
      ongletsEtat(dispo);
      $('#tri').value = S.tri;
      filtresMarques(dispo);
      filtresPrix(dispo);
      sousRayons(r, dispo);
      caseGaucher(r, dispo);
      etiquettes();
      resultats(r, dispo);
      ecrireUrl();
    }
    // Bandeau : photo du dernier instrument ajouté (sinon photo du rayon) et compteur
    function bandeau(r, dispo) {
      var duR = dispo.filter(function (it) { return r ? it.categorie === r.nom : (S.etat === 'tout' || sansAccents(it.etat) === S.etat); }).sort(parDate);
      var avecPhoto = duR.filter(function (it) { return it.photo; })[0], fond = $('#rv-fond');
      fond.src = avecPhoto ? avecPhoto.photo : (r ? r.image : 'img/occasions.webp?v=2'); fond.hidden = false;
      fond.onerror = function () { fond.hidden = true; };
      var nOcc = duR.filter(function (it) { return it.etat === 'Occasion'; }).length;
      $('#rv-compte').hidden = false;
      $('#rv-compte').textContent = duR.length ? duR.length + ' ' + mot(r, duR.length) + ' en rayon' + (nOcc && S.etat !== 'occasion' ? ', dont ' + nOcc + ' d’occasion' : '') + ' · à essayer au 5 rue Gambetta' :
        'Sur commande : Christophe et Mathieu vous trouvent le modèle qu’il vous faut';
    }
    // Onglets Neuf / Occasions / Tout
    function ongletsEtat(dispo) {
      $$('#tabs-etat button').forEach(function (b) {
        var v = b.dataset.v, n = dispo.filter(function (it) { return correspond(it, 'etat') && (v === 'tout' || sansAccents(it.etat) === v); }).length;
        b.setAttribute('aria-pressed', String(v === S.etat));
        $('.n', b).textContent = STOCK.length ? n : '';
      });
    }
    function filtresMarques(dispo) {
      // Marques : seulement celles présentes, avec compteur
      var marques = {};
      dispo.forEach(function (it) { if (correspond(it, 'marque') && it.marque) marques[it.marque] = (marques[it.marque] || 0) + 1; });
      S.marques.forEach(function (m) { if (!marques[m]) marques[m] = 0; });
      var noms = Object.keys(marques).sort(function (a, b) { return sansAccents(a) < sansAccents(b) ? -1 : 1; });
      $('#f-marques').hidden = !noms.length;
      // Beaucoup de marques : on montre les 6 les plus fournies (et celles cochées), le reste sous « + N autres marques »
      var MONTRER = 6, replie = noms.length > MONTRER + 1 && !marquesDepliees;
      var enTete = noms.slice().sort(function (a, b) { return marques[b] - marques[a]; }).slice(0, MONTRER);
      var nCachees = 0;
      $('#liste-marques').innerHTML = noms.map(function (m) {
        var on = S.marques.indexOf(m) !== -1, cachee = replie && !on && enTete.indexOf(m) === -1;
        if (cachee) nCachees++;
        return '<label class="case' + (marques[m] || on ? '' : ' grise') + (cachee ? ' cachee' : '') + '"><input type="checkbox" value="' + esc(m) + '"' + (on ? ' checked' : '') + (marques[m] || on ? '' : ' disabled') + '><span>' + esc(m) + '</span><span class="n">' + marques[m] + '</span></label>';
      }).join('');
      var bm = $('#plus-marques');
      bm.hidden = noms.length <= MONTRER + 1;
      bm.setAttribute('aria-expanded', String(!replie));
      bm.textContent = replie ? '+ ' + nCachees + (nCachees > 1 ? ' autres marques' : ' autre marque') : 'Moins de marques';
    }
    function filtresPrix(dispo) {
      // Prix en tranches
      $('#liste-prix').innerHTML = TRANCHES.map(function (t) {
        var n = dispo.filter(function (it) { return correspond(it, 'prix') && t.ok(it.prix); }).length, on = S.prix === t.id;
        return '<button type="button" data-v="' + t.id + '" aria-pressed="' + on + '"' + (n || on ? '' : ' disabled') + '>' + t.label + ' <span class="n">' + n + '</span></button>';
      }).join('');
      var utiles = TRANCHES.filter(function (t) { return dispo.some(function (it) { return correspond(it, 'prix') && t.ok(it.prix); }); }).length;
      $('#liste-prix').parentNode.hidden = utiles < 2 && !S.prix;
    }
    function sousRayons(r, dispo) {
      // Sous-rayons (folk, classiques, amplis…) : mini-tuiles avec photo en haut du rayon, « Tout » en premier.
      // Un sous-rayon vide reste cliquable : il mène à la demande de commande pré-remplie (jamais d’impasse).
      var opts = r && r.sous ? r.sous : [];
      if (opts.indexOf(S.sous) === -1) S.sous = '';
      $('#sous-tuiles').hidden = !opts.length;
      if (opts.length) {
        var duRayon = dispo.filter(function (it) { return it.categorie === r.nom; }).sort(parDate);
        var miniTuile = function (v, nom, l) {
          var n = l.filter(function (it) { return correspond(it, 'sous'); }).length, img = l.filter(function (it) { return it.photo; })[0];
          return '<button type="button" class="sous-tuile' + (l.length ? '' : ' st-vide') + '" data-v="' + esc(v) + '" aria-pressed="' + (S.sous === v) + '">' +
            '<span class="st-photo"><img src="' + esc(img ? vignette(img.photo) : r.image) + '" alt="" loading="lazy" onerror="this.remove()"></span>' +
            '<span class="st-nom">' + esc(nom) + '</span><span class="st-n">' + (l.length ? n + ' ' + mot(r, n) : 'Sur commande') + '</span></button>';
        };
        $('#sous-tuiles').setAttribute('aria-label', r.sousNom || 'Type');
        $('#sous-tuiles').innerHTML = miniTuile('', 'Tout', duRayon) + opts.map(function (o) {
          return miniTuile(o, o, duRayon.filter(function (it) { return it.sous_type === o; }));
        }).join('');
      }
    }
    function caseGaucher(r, dispo) {
      // Gaucher : une seule case, seulement si le rayon en propose et qu’il y en a en rayon
      var nG = dispo.filter(function (it) { return correspond(it, 'gaucher') && estGaucher(it); }).length;
      $('#f-gaucher').hidden = !(r && r.gaucher && (nG || S.gaucher));
      if (!r || !r.gaucher) S.gaucher = false;
      $('#case-gaucher').checked = S.gaucher; $('#n-gaucher').textContent = nG;
    }
    // Filtres actifs en étiquettes retirables (et compteur du bouton « Filtrer »)
    function etiquettes() {
      var actifs = S.marques.map(function (m) { return { k: 'marque', v: m, label: m }; });
      if (S.prix) actifs.push({ k: 'prix', v: S.prix, label: TRANCHES.filter(function (t) { return t.id === S.prix; })[0].label });
      if (S.sous) actifs.push({ k: 'sous', v: S.sous, label: S.sous });
      if (S.gaucher) actifs.push({ k: 'gaucher', v: '1', label: 'Gaucher' });
      $('#actifs').innerHTML = actifs.map(function (a) {
        return '<button type="button" data-k="' + a.k + '" data-v="' + esc(a.v) + '" aria-label="Retirer le filtre ' + esc(a.label) + '">' + esc(a.label) + ' <span aria-hidden="true">✕</span></button>';
      }).join('');
      $('#effacer').hidden = !actifs.length;
      $('#btn-filtrer').textContent = 'Filtrer' + (actifs.length ? ' (' + actifs.length + ')' : '');
    }
    // Résultats : disponibles et réservés, puis vendus récents. Jamais d’impasse : rayon vide ou filtres
    // sans résultat → formulaire « Demande de commande » pré-rempli.
    function resultats(r, dispo) {
      var l = trier(STOCK.filter(function (it) { return correspond(it); }));
      var n = l.filter(enStock).length;
      $('#compte').textContent = n + ' ' + mot(r, n);
      $('#voir-n').textContent = 'Voir ' + (n > 1 ? 'les ' + n + ' résultats' : n === 1 ? 'le résultat' : 'les résultats');
      $('#catalogue').innerHTML = l.map(carte).join('');
      var rayonVide = r && !dispo.some(function (it) { return it.categorie === r.nom; });
      $('#corps-rayon').classList.toggle('sans-filtres', !!rayonVide); $('#barre-cat').hidden = !!rayonVide;
      if (rayonVide) {
        $('#sous-tuiles').hidden = true;
        commande($('#zone-commande'), r.nom + ' : sur commande',
          'Rien en rayon pour l’instant, mais Christophe et Mathieu peuvent vous commander ce qu’il vous faut. Dites-leur ce que vous cherchez : ils vous rappellent avec un prix et un délai.', '', r);
      } else if (!n) {
        var desc = [S.marques.join(' ou '), S.sous, r ? r.court.toLowerCase() : '', S.gaucher ? 'gaucher' : '', S.etat === 'occasion' ? 'd’occasion' : S.etat === 'neuf' ? 'neuf' : '',
          S.prix ? TRANCHES.filter(function (t) { return t.id === S.prix; })[0].label.toLowerCase() : ''].filter(Boolean).join(', ');
        commande($('#zone-commande'), 'Pas en rayon en ce moment, mais Christophe et Mathieu peuvent vous le commander',
          'Aucun instrument ne correspond à ces filtres. Dites à Christophe et Mathieu ce que vous cherchez : ils vous rappellent avec un prix et un délai.', desc.charAt(0).toUpperCase() + desc.slice(1), r, true);
      } else cacherCommande();
    }

    function rendu() { if (S.cat || S.tout) niveau2(); else niveau1(); }

    $('#tabs-etat').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) { S.etat = b.dataset.v; rendu(); } });
    $('#tri').innerHTML = Object.keys(TRIS).map(function (k) { return '<option value="' + k + '">' + TRIS[k] + '</option>'; }).join('');
    $('#tri').addEventListener('change', function () { S.tri = this.value; rendu(); });
    var marquesDepliees = false;
    $('#plus-marques').addEventListener('click', function () { marquesDepliees = !marquesDepliees; rendu(); if (!marquesDepliees) $('#f-marques').scrollIntoView({ block: 'nearest' }); });
    $('#liste-marques').addEventListener('change', function (e) {
      var m = e.target.value; if (!m) return;
      S.marques = e.target.checked ? S.marques.concat([m]) : S.marques.filter(function (x) { return x !== m; }); rendu();
    });
    $('#liste-prix').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b && !b.disabled) { S.prix = S.prix === b.dataset.v ? '' : b.dataset.v; rendu(); } });
    $('#sous-tuiles').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) { S.sous = b.dataset.v; rendu(); } });
    $('#actifs').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.k === 'marque') S.marques = S.marques.filter(function (x) { return x !== b.dataset.v; });
      else if (b.dataset.k === 'gaucher') S.gaucher = false;
      else S[b.dataset.k] = '';
      rendu();
    });
    function effacer(etatAussi) { S.marques = []; S.prix = ''; S.sous = ''; S.gaucher = false; if (etatAussi) S.etat = 'tout'; rendu(); }
    $('#case-gaucher').addEventListener('change', function () { S.gaucher = this.checked; rendu(); });
    $('#effacer').addEventListener('click', function () { effacer(false); });
    $('#cmd-effacer').addEventListener('click', function () { effacer(true); });
    // Navigation interne sans recharger (garde le catalogue en mémoire)
    page.addEventListener('click', function (e) {
      var a = e.target.closest('a[href^="en-rayon.html"]'); if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      var u = new URL(a.href, location.href);
      history.pushState(null, '', u.pathname + u.search);
      S = lireUrl(); fermerFiltres(); rendu(); window.scrollTo(0, 0);
    });

    // Panneau des filtres en plein écran sur mobile
    var panneau = $('#filtres'), btnF = $('#btn-filtrer');
    function ouvrirFiltres() { panneau.classList.add('ouvert'); document.body.classList.add('fige'); btnF.setAttribute('aria-expanded', 'true'); $('#fermer-filtres').focus(); }
    function fermerFiltres() { if (!panneau.classList.contains('ouvert')) return; panneau.classList.remove('ouvert'); document.body.classList.remove('fige'); btnF.setAttribute('aria-expanded', 'false'); btnF.focus(); }
    btnF.addEventListener('click', ouvrirFiltres);
    $('#fermer-filtres').addEventListener('click', fermerFiltres);
    $('#voir-n').addEventListener('click', function () { fermerFiltres(); $('#compte').scrollIntoView({ block: 'center' }); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') fermerFiltres(); });

    // Retour depuis une fiche : on revient au même endroit de la liste
    var CLE_SCROLL = 'ap-scroll:' + location.search;
    page.addEventListener('click', function (e) {
      if (e.target.closest('a.prod')) try { sessionStorage.setItem('ap-scroll:' + location.search, String(window.scrollY)); } catch (x) {}
    });
    var scrollFait = false;
    $('#catalogue').innerHTML = squelettes(6);
    $('#tuiles').innerHTML = RAYONS.map(function () { return '<div class="tuile squelette-tuile" aria-hidden="true"></div>'; }).join('');
    rendu();
    chargerCatalogue(function (l, source, marques) {
      STOCK = l; MARQUES_CMD = marques || {}; pret = true; rendu();
      $('#source-demo').hidden = source !== 'demo';
      if (!scrollFait) {
        scrollFait = true;
        try { var y = +sessionStorage.getItem(CLE_SCROLL); if (y) { window.scrollTo(0, y); sessionStorage.removeItem(CLE_SCROLL); } } catch (x) {}
      }
    });
  }

  // ---------- Visionneuse plein écran (fiche instrument) ----------
  function visionneuse(photos, depart, nom) {
    var i = depart, v = document.createElement('div');
    v.className = 'visionneuse'; v.setAttribute('role', 'dialog'); v.setAttribute('aria-modal', 'true'); v.setAttribute('aria-label', 'Photos : ' + nom);
    v.innerHTML = '<img alt=""><p class="v-compte"></p>' +
      '<button type="button" class="v-fermer" aria-label="Fermer">×</button>' +
      (photos.length > 1 ? '<button type="button" class="v-prec" aria-label="Photo précédente">‹</button><button type="button" class="v-suiv" aria-label="Photo suivante">›</button>' : '');
    document.body.appendChild(v); document.body.classList.add('fige');
    var im = $('img', v), retour = document.activeElement;
    // Zoom maison (pincer, double-toucher, molette) et déplacement de la photo agrandie : le zoom du
    // navigateur ne laissait pas déplacer la photo (le glissement changeait de photo, vu sur Samsung).
    var s = 1, tx = 0, ty = 0, pts = {}, debut = null, x0 = null, y0 = null, bouge = false, glisse = false, dernierTap = 0, typeDoigt = '';
    function centre() { var r = v.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
    function appliquer(anim) {
      if (s <= 1.01) { s = 1; tx = 0; ty = 0; }
      else {
        var mx = Math.max(0, (im.offsetWidth * s - v.clientWidth) / 2), my = Math.max(0, (im.offsetHeight * s - v.clientHeight) / 2);
        tx = Math.min(mx, Math.max(-mx, tx)); ty = Math.min(my, Math.max(-my, ty));
      }
      im.style.transition = anim ? 'transform .2s ease' : 'none';
      im.style.transform = s === 1 ? '' : 'translate(' + tx + 'px,' + ty + 'px) scale(' + s + ')';
      v.classList.toggle('zoome', s > 1);
    }
    // Zoom autour d’un point de l’écran (le point sous les doigts ne bouge pas)
    function zoomer(ns, px, py, depuis, anim) {
      var c = centre(), d = depuis || { s: s, tx: tx, ty: ty, x: px, y: py };
      var qx = (d.x - c.x - d.tx) / d.s, qy = (d.y - c.y - d.ty) / d.s;
      s = Math.min(4, Math.max(1, ns)); tx = px - c.x - s * qx; ty = py - c.y - s * qy;
      appliquer(anim);
    }
    function aller(n) { s = 1; appliquer(false); i = (n + photos.length) % photos.length; im.src = photos[i]; im.alt = nom + ', photo ' + (i + 1); $('.v-compte', v).textContent = photos.length > 1 ? (i + 1) + ' / ' + photos.length : ''; }
    function fermer() { document.removeEventListener('keydown', clavier); window.removeEventListener('resize', redim); v.remove(); document.body.classList.remove('fige'); if (retour) retour.focus(); }
    function clavier(e) { if (e.key === 'Escape') fermer(); if (e.key === 'ArrowLeft') aller(i - 1); if (e.key === 'ArrowRight') aller(i + 1); }
    document.addEventListener('keydown', clavier);
    v.addEventListener('click', function (e) {
      if (glisse && !e.target.closest('button')) { glisse = false; return; }  // fin d’un déplacement, pas un clic
      if (e.target.closest('.v-fermer') || e.target === v) fermer();
      else if (e.target.closest('.v-prec')) aller(i - 1);
      else if (e.target.closest('.v-suiv')) aller(i + 1);
    });
    function deux() { var k = Object.keys(pts); return k.length === 2 ? [pts[k[0]], pts[k[1]]] : null; }
    function unSeul() { var k = Object.keys(pts)[0], p = pts[k]; debut = { x: p.x, y: p.y, tx: tx, ty: ty }; }
    v.addEventListener('pointerdown', function (e) {
      if (e.target.closest('button')) return;
      typeDoigt = e.pointerType;
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      var p2 = deux();
      if (p2) {  // deux doigts : on pince
        debut = { d: Math.hypot(p2[0].x - p2[1].x, p2[0].y - p2[1].y) || 1, s: s, tx: tx, ty: ty, x: (p2[0].x + p2[1].x) / 2, y: (p2[0].y + p2[1].y) / 2 };
        x0 = null; bouge = true;
      } else if (Object.keys(pts).length === 1) { unSeul(); x0 = e.clientX; y0 = e.clientY; bouge = false; }
    });
    v.addEventListener('pointermove', function (e) {
      if (!pts[e.pointerId]) return;
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      var p2 = deux();
      if (p2 && debut && debut.d) {
        zoomer(debut.s * Math.hypot(p2[0].x - p2[1].x, p2[0].y - p2[1].y) / debut.d, (p2[0].x + p2[1].x) / 2, (p2[0].y + p2[1].y) / 2, debut, false);
      } else if (!p2 && debut && !debut.d) {
        if (Math.abs(e.clientX - debut.x) + Math.abs(e.clientY - debut.y) > 8) bouge = true;
        if (s > 1) { tx = debut.tx + e.clientX - debut.x; ty = debut.ty + e.clientY - debut.y; appliquer(false); }
      }
    });
    function lacher(e) {
      if (!pts[e.pointerId]) return;
      delete pts[e.pointerId];
      var reste = Object.keys(pts).length;
      if (reste === 1) { unSeul(); return; }  // fin du pincement : le doigt restant déplace la photo
      if (reste) return;
      if (bouge) glisse = true;
      if (s === 1 && x0 !== null && Math.abs(e.clientX - x0) > 50 && Math.abs(e.clientX - x0) > Math.abs(e.clientY - y0)) aller(i + (e.clientX < x0 ? 1 : -1));
      else if (!bouge && e.pointerType !== 'mouse' && e.target === im) {  // double-toucher : zoom ×2,5 ou retour
        if (Date.now() - dernierTap < 320) { dernierTap = 0; if (s > 1) { s = 1; appliquer(true); } else zoomer(2.5, e.clientX, e.clientY, null, true); }
        else dernierTap = Date.now();
      }
      x0 = null; debut = null;
    }
    v.addEventListener('pointerup', lacher);
    v.addEventListener('pointercancel', lacher);
    im.addEventListener('dblclick', function (e) { if (typeDoigt !== 'mouse') return; if (s > 1) { s = 1; appliquer(true); } else zoomer(2.5, e.clientX, e.clientY, null, true); });
    v.addEventListener('wheel', function (e) { e.preventDefault(); zoomer(s * (e.deltaY < 0 ? 1.25 : 0.8), e.clientX, e.clientY, null, false); }, { passive: false });
    function redim() { appliquer(false); }
    window.addEventListener('resize', redim);
    aller(i); $('.v-fermer', v).focus();
  }

  // ---------- Fiche instrument ----------
  var fiche = $('#fiche');
  if (fiche) {
    var id = new URLSearchParams(location.search).get('id');
    chargerCatalogue(function (liste) {
      var it = liste.filter(function (x) { return x.id === id; })[0];
      if (!it) {
        fiche.hidden = true; $('#introuvable').hidden = false;
        document.title = 'Instrument plus en rayon — L’Accord Parfait';
        var sim0 = liste.filter(function (x) { return x.statut !== 'vendu'; }).sort(parDate).slice(0, 4);
        $('#similaires').innerHTML = sim0.map(carte).join('');
        $('#sim-titre').textContent = 'Derniers arrivages';
        return;
      }
      fiche.hidden = false; $('#introuvable').hidden = true;
      document.title = it.nom + ' — L’Accord Parfait, Reims';
      canonique('instrument.html?id=' + encodeURIComponent(it.id));
      decrire(it.nom + ' (' + String(it.etat || 'Neuf').toLowerCase() + (Number(it.prix) ? ', ' + euros(it.prix) : '') + ') à L’Accord Parfait, Reims. Réservez en ligne, essayez et payez au magasin.');
      ficheGoogle(it);
      // Photos en grand : on les fait défiler au doigt sur téléphone, empilées sur ordinateur ; un appui ouvre la visionneuse.
      var photos = toutesPhotos(it), bloc = $('#f-photos'), compte = $('#f-compte');
      bloc.innerHTML = photos.length ? photos.map(function (u, i) {
        return '<button type="button" class="f-photo" data-i="' + i + '" aria-label="Agrandir la photo ' + (i + 1) + (photos.length > 1 ? ' sur ' + photos.length : '') + '">' +
          '<img src="' + esc(u) + '" alt="' + (i ? '' : esc(it.nom)) + '"' + (i > 1 ? ' loading="lazy"' : '') + ' onerror="this.parentNode.classList.add(\'sans-photo\');this.remove()"></button>';
      }).join('') : '<div class="f-photo sans-photo"></div>';
      bloc.onclick = function (e) { var b = e.target.closest('.f-photo[data-i]'); if (b) visionneuse(photos, +b.dataset.i, it.nom); };
      compte.hidden = photos.length < 2;
      function majCompte() { compte.textContent = (Math.round(bloc.scrollLeft / (bloc.clientWidth || 1)) + 1) + ' / ' + photos.length; }
      bloc.onscroll = majCompte; majCompte();
      $('#f-marque').textContent = it.marque;
      $('#f-nom').textContent = it.nom;
      $('#f-prix').textContent = euros(it.prix);
      var r = rayonParNom(it.categorie);
      $('#f-badges').innerHTML = (estNouveau(it) ? '<span class="badge nouveau">Nouveau</span>' : '') + badgeEtat(it) + badgeRayon(it) + badgeGaucher(it);
      if (r) { var rt = $('#f-retour'); rt.href = adresseRayon(r.slug); rt.textContent = '← ' + r.nom; }
      $('#f-desc').textContent = it.description || ''; $('#f-savoir').hidden = !it.description;
      var res = it.statut === 'réservé', vendu = it.statut === 'vendu';
      var st = $('#f-statut'); st.className = 'fv-statut ' + (vendu ? 'vendu' : res ? 'reserve' : 'dispo');
      st.textContent = vendu ? 'Vendu' : res ? 'Réservé en ce moment' : (it.dispo > 1 ? it.dispo + ' disponibles' : 'Disponible') + ' au magasin, 5 rue Gambetta';
      $('#f-form').hidden = res || vendu; $('#f-reserve').hidden = !res; $('#f-vendu').hidden = !vendu;
      if (vendu) {
        $('#f-prix').classList.add('barre');
        $('#f-badges').insertAdjacentHTML('afterbegin', '<span class="badge vendu">Vendu</span>');
        $('#cmd-modele').value = it.nom + ', ou un modèle proche';
        $('#cmd-categorie').value = it.categorie;
      }
      $('#f-instrument').value = it.id;
      // Partager (WhatsApp, SMS…) avec la photo : pas pour un instrument vendu
      var zp = $('#f-partage');
      if (zp && window.Partage) {
        zp.hidden = vendu;
        Partage.preparer(photo(it));
        var bp = $('#f-partager');
        bp.onclick = function () {
          Partage.partager({ photo: photo(it), url: new URL('instrument.html?id=' + encodeURIComponent(it.id), location.href).href,
            texte: Partage.resume(it, euros, estPartitions(r)) + ', à essayer à L’Accord Parfait, Reims',
            message: function (m) { var l = $('#f-partage-msg'); l.textContent = m; l.hidden = false; setTimeout(function () { l.hidden = true; }, 4000); } });
        };
      }
      var sim = liste.filter(function (x) { return x.categorie === it.categorie && x.id !== it.id && x.statut !== 'vendu'; }).sort(function (a, b) {
        return Math.abs(a.prix - it.prix) - Math.abs(b.prix - it.prix);
      }).slice(0, 4);
      $('#similaires').innerHTML = sim.map(carte).join('');
      $('#sim-titre').hidden = !sim.length;
    });
  }
})();
