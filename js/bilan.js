// Écran « Mon bilan » de l’Espace Mathieu : valeur du rayon (en direct, depuis le stock),
// visiteurs du site, réservations, ventes, rayons qui marchent, fiches les plus regardées, records.
// Les données viennent de l’action « bilan » du script (onglets Ventes, Visites, Demandes).
// Courbes dessinées à la main en SVG : aucune bibliothèque, aucun service extérieur.
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); };
  var nb = function (n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); };
  var euros = function (n) { return nb(n) + ' €'; };
  var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  var MOIS_C = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  var JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  var SOURCES = { google: 'Google', moteurs: 'Autres moteurs', fiche: 'Fiche Google du magasin', facebook: 'Facebook', instagram: 'Instagram', qr: 'QR code du présentoir', nfc: 'Puce NFC du présentoir', direct: 'Adresse tapée, favori', autre: 'Autres sites' };
  var PERIODES = [[7, '7 jours'], [30, '30 jours'], [365, '12 mois']];

  var ctx = null, D = null, periode = 30, chargement = false;
  try { periode = Number(localStorage.getItem('ap-bilan-periode')) || 30; } catch (e) {}

  // ───────────── Dates (chaînes « 2026-12-03 », comparables entre elles) ─────────────
  var pad = function (n) { return ('0' + n).slice(-2); };
  var iso = function (d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  var date = function (s) { return new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)); };
  var plus = function (d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; };
  var jourLong = function (s) { var d = date(s); return JOURS[d.getDay()] + ' ' + d.getDate() + ' ' + MOIS[d.getMonth()]; };
  var jourCourt = function (s) { var d = date(s); return d.getDate() + ' ' + MOIS_C[d.getMonth()]; };
  function aujourdhui() { return D && D.aujourdhui ? D.aujourdhui : iso(new Date()); }
  // Cases d’une période : jours (7 et 30 jours) ou mois (12 mois). « recul » = la période d’avant.
  function cases(n, recul) {
    var a = date(aujourdhui()), l = [], i;
    if (n === 365) {
      for (i = 11; i >= 0; i--) {
        var m = new Date(a.getFullYear(), a.getMonth() - i - (recul ? 12 : 0), 1);
        var f = new Date(m.getFullYear(), m.getMonth() + 1, 0);
        l.push({ debut: iso(m), fin: iso(f), titre: MOIS[m.getMonth()] + ' ' + m.getFullYear() + (i === 0 && !recul ? ' (en cours)' : ''), court: MOIS_C[m.getMonth()] });
      }
    } else {
      for (i = n - 1; i >= 0; i--) { var j = iso(plus(a, -i - (recul ? n : 0))); l.push({ debut: j, fin: j, titre: jourLong(j), court: jourCourt(j) }); }
    }
    return l;
  }
  var dansCase = function (d, c) { return d >= c.debut && d <= c.fin; };
  var somme = function (l, f) { return l.reduce(function (t, x) { return t + f(x); }, 0); };
  function entre(l, debut, fin) { return l.filter(function (x) { return x.d >= debut && x.d <= fin; }); }

  // ───────────── Valeur du rayon (en direct, depuis le stock de l’Espace) ─────────────
  function valeurRayon() {
    var parRayon = {}, ordre = (window.RAYONS || []).map(function (r) { return r.nom; });
    var t = { pieces: 0, valeur: 0, neuf: [0, 0], occ: [0, 0], resa: [0, 0] };
    ctx.stock().forEach(function (it) {
      if (it.statut === 'vendu') return;
      var s = ctx.stockDe(it), prix = Number(it.prix) || 0, cat = it.categorie || 'Autres instruments';
      var r = parRayon[cat] || (parRayon[cat] = { nom: cat, pieces: 0, valeur: 0 });
      r.pieces += s.q; r.valeur += s.q * prix; t.pieces += s.q; t.valeur += s.q * prix;
      var e = it.etat === 'Occasion' ? t.occ : t.neuf; e[0] += s.q; e[1] += s.q * prix;
      if (s.r) { t.resa[0] += s.r; t.resa[1] += s.r * prix; }
    });
    var l = Object.keys(parRayon).map(function (k) { return parRayon[k]; }).sort(function (a, b) {
      var i = ordre.indexOf(a.nom), j = ordre.indexOf(b.nom); return (i < 0 ? 99 : i) - (j < 0 ? 99 : j);
    });
    var max = Math.max.apply(null, l.map(function (r) { return r.valeur; }).concat([1]));
    return '<section class="card b-valeur" aria-labelledby="b-t-valeur">' +
      '<h2 id="b-t-valeur">En rayon en ce moment</h2>' +
      '<p class="b-gros"><span class="b-euros">' + euros(t.valeur) + '</span><span class="b-sous">' + nb(t.pieces) + ' pièce' + (t.pieces > 1 ? 's' : '') + ' au prix de vente</span></p>' +
      '<table class="b-table"><thead><tr><th scope="col">Rayon</th><th scope="col">Pièces</th><th scope="col">Valeur</th></tr></thead><tbody>' +
      l.map(function (r) {
        return '<tr><th scope="row">' + esc(r.nom) + '<span class="b-jauge" style="width:' + Math.max(2, r.valeur / max * 100).toFixed(1) + '%"></span></th><td>' + r.pieces + '</td><td>' + euros(r.valeur) + '</td></tr>';
      }).join('') +
      '</tbody></table>' +
      '<p class="b-details"><span>Neuf : ' + t.neuf[0] + ' · ' + euros(t.neuf[1]) + '</span><span>Occasion : ' + t.occ[0] + ' · ' + euros(t.occ[1]) + '</span>' +
      (t.resa[0] ? '<span>Dont réservés : ' + t.resa[0] + ' · ' + euros(t.resa[1]) + '</span>' : '') + '</p>' +
      '</section>';
  }

  // ───────────── Chiffres de la période ─────────────
  function calculer(n) {
    var c = cases(n), p = cases(n, true), debut = c[0].debut, fin = c[c.length - 1].fin, debutP = p[0].debut, finP = p[p.length - 1].fin;
    var vis = entre(D.visites, debut, fin), visP = entre(D.visites, debutP, finP);
    var ven = entre(D.ventes, debut, fin), venP = entre(D.ventes, debutP, finP);
    var dem = entre(D.demandes, debut, fin), demP = entre(D.demandes, debutP, finP);
    var resa = function (l) { return l.filter(function (x) { return x.t === 'réservation'; }).length; };
    // Comparaison seulement si on comptait déjà au début de la période d’avant
    var premiereVisite = D.visites.length ? D.visites[0].d : null;
    return {
      c: c, debut: debut, fin: fin,
      visiteurs: somme(vis, function (x) { return x.v; }), visiteursP: premiereVisite && premiereVisite <= debutP ? somme(visP, function (x) { return x.v; }) : null,
      pages: somme(vis, function (x) { return x.p; }),
      resa: resa(dem), resaP: D.premiereDemande && D.premiereDemande <= debutP ? resa(demP) : null,
      resaVenues: ven.filter(function (x) { return x.resa; }).length,
      ventes: ven, ca: somme(ven, function (x) { return x.prix; }), caP: D.premiereVente && D.premiereVente <= debutP ? somme(venP, function (x) { return x.prix; }) : null,
      demandes: dem, vis: vis,
      serieVisites: c.map(function (k) { return somme(vis.filter(function (x) { return dansCase(x.d, k); }), function (x) { return x.v; }); }),
      serieVentes: c.map(function (k) { var l = ven.filter(function (x) { return dansCase(x.d, k); }); return { n: l.length, ca: somme(l, function (x) { return x.prix; }) }; })
    };
  }
  function evolution(v, avant) {
    if (avant == null) return '';
    if (!avant) return v ? '<span class="b-evo b-hausse">nouveau</span>' : '';
    var pc = Math.round((v - avant) / avant * 100);
    if (!pc) return '<span class="b-evo">= stable</span>';
    return '<span class="b-evo ' + (pc > 0 ? 'b-hausse' : 'b-baisse') + '">' + (pc > 0 ? '↑ +' : '↓ −') + Math.abs(pc) + ' %</span>';
  }
  function chiffres(k) {
    var avant = periode === 365 ? 'les 12 mois d’avant' : 'les ' + periode + ' jours d’avant';
    return '<div class="b-kpis">' +
      '<div class="b-kpi"><span class="b-kpi-n">' + nb(k.visiteurs) + '</span><span class="b-kpi-t">visiteur' + (k.visiteurs > 1 ? 's' : '') + ' du site</span>' + evolution(k.visiteurs, k.visiteursP) + '</div>' +
      '<div class="b-kpi"><span class="b-kpi-n">' + k.resa + '</span><span class="b-kpi-t">réservation' + (k.resa > 1 ? 's' : '') + ' en ligne' + (k.resaVenues ? ', ' + k.resaVenues + ' venue' + (k.resaVenues > 1 ? 's' : '') + ' chercher' : '') + '</span>' + evolution(k.resa, k.resaP) + '</div>' +
      '<div class="b-kpi b-kpi-large"><span class="b-kpi-n">' + euros(k.ca) + '</span><span class="b-kpi-t">' + k.ventes.length + ' instrument' + (k.ventes.length > 1 ? 's' : '') + ' vendu' + (k.ventes.length > 1 ? 's' : '') + '</span>' + evolution(k.ca, k.caP) + '</div>' +
      '</div>' + (k.visiteursP != null || k.resaP != null || k.caP != null ? '<p class="b-note">Flèches : comparaison avec ' + avant + '.</p>' : '<p class="b-note"></p>');
  }

  // ───────────── Courbes (SVG étiré + repères en HTML, pour rester net sur tous les écrans) ─────────────
  var W = 300, H = 120;
  function courbe(id, valeurs, cs, texte) {
    var max = Math.max.apply(null, valeurs.concat([1])), n = valeurs.length;
    var x = function (i) { return n < 2 ? W / 2 : i / (n - 1) * W; }, y = function (v) { return H - 6 - v / max * (H - 14); };
    var pts = valeurs.map(function (v, i) { return x(i).toFixed(1) + ',' + y(v).toFixed(1); });
    return '<div class="b-graph" id="' + id + '">' +
      '<span class="b-max">' + nb(max) + '</span>' +
      '<div class="b-zone"><svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">' +
      '<line x1="0" y1="' + (H - 6) + '" x2="' + W + '" y2="' + (H - 6) + '" class="b-axe"/>' +
      '<polygon class="b-aire" points="0,' + (H - 6) + ' ' + pts.join(' ') + ' ' + W + ',' + (H - 6) + '"/>' +
      '<polyline class="b-ligne" points="' + pts.join(' ') + '"/>' +
      '<line class="b-curseur" x1="0" x2="0" y1="0" y2="' + H + '" hidden/></svg>' +
      '<span class="b-point" hidden></span></div>' +
      axe(cs) + '<p class="b-lecture" aria-live="polite">' + texte(n - 1) + '</p></div>';
  }
  function barres(id, valeurs, cs, texte) {
    var max = Math.max.apply(null, valeurs.concat([1])), n = valeurs.length, l = W / n;
    return '<div class="b-graph b-graph-barres" id="' + id + '">' +
      '<span class="b-max">' + euros(max) + '</span>' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">' +
      '<line x1="0" y1="' + (H - 6) + '" x2="' + W + '" y2="' + (H - 6) + '" class="b-axe"/>' +
      valeurs.map(function (v, i) {
        var h = v ? Math.max(3, v / max * (H - 14)) : 0;
        return '<rect data-i="' + i + '" x="' + (i * l + l * .15).toFixed(1) + '" width="' + (l * .7).toFixed(1) + '" y="' + (H - 6 - h).toFixed(1) + '" height="' + h.toFixed(1) + '"/>';
      }).join('') + '</svg>' +
      axe(cs) + '<p class="b-lecture" aria-live="polite">' + texte(n - 1) + '</p></div>';
  }
  function axe(cs) {
    var n = cs.length, ix = n <= 7 ? cs.map(function (c, i) { return i; }) : [0, Math.round((n - 1) / 2), n - 1];
    if (n === 12) ix = [0, 3, 6, 9, 11];
    return '<div class="b-axe-x">' + ix.map(function (i) {
      return '<span style="left:' + (n < 2 ? 50 : i / (n - 1) * 100).toFixed(1) + '%">' + esc(cs[i].court) + '</span>';
    }).join('') + '</div>';
  }
  // Toucher ou survoler une courbe : lecture de la valeur du jour (ou du mois)
  function interactif(id, valeurs, texte, type) {
    var g = $('#' + id); if (!g) return;
    var n = valeurs.length, svg = $('svg', g), lecture = $('.b-lecture', g), point = $('.b-point', g), curseur = $('.b-curseur', g);
    var max = Math.max.apply(null, valeurs.concat([1]));
    function montrer(i) {
      lecture.textContent = texte(i);
      if (type === 'barres') { Array.prototype.forEach.call(svg.querySelectorAll('rect'), function (r) { r.classList.toggle('b-actif', +r.dataset.i === i); }); return; }
      var px = n < 2 ? 50 : i / (n - 1) * 100, py = (H - 6 - valeurs[i] / max * (H - 14)) / H * 100;
      point.hidden = false; point.style.left = px + '%'; point.style.top = py + '%';
      curseur.hidden = false; curseur.setAttribute('x1', px / 100 * W); curseur.setAttribute('x2', px / 100 * W);
    }
    function depuis(e) {
      var r = svg.getBoundingClientRect(), t = e.touches ? e.touches[0] : e;
      var f = Math.min(1, Math.max(0, (t.clientX - r.left) / r.width));
      montrer(type === 'barres' ? Math.min(n - 1, Math.floor(f * n)) : Math.round(f * (n - 1)));
    }
    svg.addEventListener('pointerdown', depuis);
    svg.addEventListener('pointermove', depuis);
    svg.addEventListener('touchmove', function (e) { depuis(e); }, { passive: true });
    montrer(n - 1);
  }

  // ───────────── Blocs ─────────────
  function blocVisites(k) {
    if (!D.visites.length) return '<section class="card b-bloc"><h2>Visiteurs du site</h2><p class="b-vide">Les visites sont comptées à partir de la mise en ligne du compteur. Revenez dans quelques jours : la courbe se dessinera toute seule.</p></section>';
    return '<section class="card b-bloc"><h2>Visiteurs du site</h2>' +
      courbe('g-visites', k.serieVisites, k.c, function (i) { return phraseVisites(k, i); }) + '</section>';
  }
  function phraseVisites(k, i) { var v = k.serieVisites[i]; return cap(k.c[i].titre) + ' : ' + nb(v) + ' visiteur' + (v > 1 ? 's' : ''); }
  function blocVentes(k) {
    return '<section class="card b-bloc"><h2>Ventes d’instruments</h2>' +
      barres('g-ventes', k.serieVentes.map(function (x) { return x.ca; }), k.c, function (i) { return phraseVentes(k, i); }) +
      (D.ventes.length ? '' : '<p class="b-vide">Les ventes s’inscrivent ici dès que vous touchez « Vendu » sur un instrument.</p>') + '</section>';
  }
  function phraseVentes(k, i) { var x = k.serieVentes[i]; return cap(k.c[i].titre) + ' : ' + (x.n ? x.n + ' vente' + (x.n > 1 ? 's' : '') + ' · ' + euros(x.ca) : 'pas de vente'); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  function blocPodium(k) {
    var t = {};
    k.ventes.forEach(function (v) { var r = t[v.cat] || (t[v.cat] = { nom: v.cat, n: 0, ca: 0 }); r.n++; r.ca += v.prix; });
    var l = Object.keys(t).map(function (c) { return t[c]; }).sort(function (a, b) { return b.n - a.n || b.ca - a.ca; }).slice(0, 3);
    if (!l.length) return '';
    var ordre = l.length === 3 ? [1, 0, 2] : l.length === 2 ? [1, 0] : [0];
    return '<section class="card b-bloc"><h2>Le podium des rayons</h2><p class="b-note">Les rayons qui ont le plus vendu sur la période.</p><div class="b-podium">' +
      ordre.map(function (i) {
        var r = l[i];
        return '<div class="b-marche b-m' + (i + 1) + '"><span class="b-podium-nom">' + esc(r.nom) + '</span><span class="b-podium-n">' + r.n + ' vente' + (r.n > 1 ? 's' : '') + '<br>' + euros(r.ca) + '</span><span class="b-socle">' + (i + 1) + '</span></div>';
      }).join('') + '</div></section>';
  }
  function blocFiches() {
    var l = (D.pages && D.pages[periode] || []).filter(function (p) { return p[0].indexOf('fiche:') === 0; });
    var stock = {}; ctx.stock().forEach(function (it) { stock[it.id] = it; });
    l = l.map(function (p) { return { it: stock[p[0].slice(6)], n: p[1] }; }).filter(function (x) { return x.it; }).slice(0, 5);
    if (!l.length) return '';
    return '<section class="card b-bloc"><h2>Les fiches les plus regardées</h2><ol class="b-fiches">' + l.map(function (x, i) {
      var ph = window.vignette(x.it.photo, 200);
      return '<li><span class="b-rang">' + (i + 1) + '</span>' + (ph ? '<img src="' + esc(ph) + '" alt="" loading="lazy" width="48" height="48">' : '<span class="b-sans-photo"></span>') +
        '<span class="b-fiche-nom">' + esc(x.it.nom) + (x.it.statut === 'vendu' ? ' <em>(vendu)</em>' : '') + '</span><span class="b-fiche-n">' + nb(x.n) + ' fois</span></li>';
    }).join('') + '</ol></section>';
  }
  function blocSources(k) {
    var t = {};
    k.vis.forEach(function (x) { Object.keys(x.s || {}).forEach(function (s) { t[s] = (t[s] || 0) + Number(x.s[s]); }); });
    var tot = somme(Object.keys(t), function (s) { return t[s]; });
    if (!tot) return '';
    return '<section class="card b-bloc"><h2>D’où viennent les visiteurs</h2><ul class="b-sources">' +
      Object.keys(t).sort(function (a, b) { return t[b] - t[a]; }).map(function (s) {
        var pc = Math.round(t[s] / tot * 100);
        return '<li><span class="b-src-nom">' + esc(SOURCES[s] || s) + '</span><span class="b-src-pc">' + pc +' %</span><span class="b-src-barre"><span style="width:' + Math.max(2, pc) + '%"></span></span></li>';
      }).join('') + '</ul>' + presentoir(t) + '</section>';
  }
  // Présentoir du comptoir (page /avis) : scans par QR code et par puce NFC, et combien sont passés sur le site au lieu d’aller sur Google
  function presentoir(t) {
    var qr = t.qr || 0, nfc = t.nfc || 0, site = D.presentoirSite && D.presentoirSite[periode] || 0;
    if (!qr && !nfc) return '';
    return '<p class="b-note">Présentoir du comptoir : <strong>' + nb(qr + nfc) + ' scan' + (qr + nfc > 1 ? 's' : '') + '</strong> (QR code ' + nb(qr) + ', puce NFC ' + nb(nfc) + ')' +
      (site ? ', dont ' + nb(site) + ' passé' + (site > 1 ? 's' : '') + ' sur le site' : '') + '. Les autres sont partis vers la page d’avis Google (sans garantie qu’ils l’aient écrit).</p>';
  }
  function blocDemandes(k) {
    var l = (ctx.demandes() || []).filter(function (d) {
      if (d.type !== 'commande' && d.type !== 'partition') return false;
      var m = String(d.date || '').match(/^(\d\d)\/(\d\d)\/(\d{4})/); if (!m) return false;
      var j = m[3] + '-' + m[2] + '-' + m[1]; return j >= k.debut && j <= k.fin;
    }).slice(0, 6);
    if (!l.length) return '';
    return '<section class="card b-bloc"><h2>Ce que les clients vous demandent</h2><p class="b-note">Instruments et partitions demandés sur le site : de quoi garnir le rayon.</p><ul class="b-demandes">' +
      l.map(function (d) {
        var quoi = d.type === 'commande' ? d.instrument : d.message;
        return '<li><span class="b-badge">' + (d.type === 'commande' ? 'Instrument' : 'Partition') + '</span>' + esc(String(quoi || '').slice(0, 120)) + '</li>';
      }).join('') + '</ul></section>';
  }
  function blocRecords(k) {
    var r = [];
    if (D.visites.length) {
      var m = D.visites.reduce(function (a, b) { return b.v > a.v ? b : a; });
      if (m.v) r.push(['Meilleur jour de visites', nb(m.v) + ' visiteurs', cap(jourLong(m.d))]);
    }
    var vj = D.ventes.filter(function (v) { return v.jours != null; });
    if (vj.length) {
      var f = vj.reduce(function (a, b) { return b.jours < a.jours ? b : a; });
      r.push(['Vente la plus rapide', f.jours ? 'partie en ' + f.jours + ' jour' + (f.jours > 1 ? 's' : '') : 'partie le jour même', f.nom]);
    }
    if (D.ventes.length) {
      var g = D.ventes.reduce(function (a, b) { return b.prix > a.prix ? b : a; });
      r.push(['Plus belle vente', euros(g.prix), g.nom]);
    }
    var kj = k.ventes.filter(function (v) { return v.jours != null; });
    if (kj.length) r.push(['Temps moyen en rayon', Math.round(somme(kj, function (v) { return v.jours; }) / kj.length) + ' jours', 'avant d’être vendu, sur la période']);
    if (!r.length) return '';
    return '<section class="card b-bloc"><h2>Les records</h2><div class="b-records">' + r.map(function (x) {
      return '<div class="b-record"><span class="b-rec-t">' + esc(x[0]) + '</span><span class="b-rec-v">' + esc(x[1]) + '</span><span class="b-rec-d">' + esc(x[2]) + '</span></div>';
    }).join('') + '</div></section>';
  }

  // ───────────── Écran ─────────────
  function afficher() {
    var zone = $('#bilan-contenu');
    var h = valeurRayon();
    h += '<div class="tabs b-periodes" role="group" aria-label="Période">' + PERIODES.map(function (p) {
      return '<button type="button" data-p="' + p[0] + '" aria-pressed="' + (p[0] === periode) + '">' + p[1] + '</button>';
    }).join('') + '</div>';
    if (!D) { zone.innerHTML = h + '<p class="chargement">' + (chargement ? 'Calcul du bilan…' : 'Bilan indisponible pour le moment. Vérifiez le réseau et rouvrez l’écran.') + '</p>'; return; }
    var k = calculer(periode);
    h += chiffres(k) + blocVisites(k) + blocVentes(k) + blocPodium(k) + blocFiches() + blocSources(k) + blocDemandes(k) + blocRecords(k);
    h += '<p class="b-note b-pied">' + (ctx.demo ? 'Mode démo : chiffres d’exemple. ' : '') +
      (D.visites.length ? 'Visites comptées depuis le ' + jourCourt(D.visites[0].d) + ' ' + D.visites[0].d.slice(0, 4) + '. ' : '') +
      'Vos propres visites ne sont pas comptées sur ce téléphone. Les ventes sont celles marquées « Vendu » ici. Un récapitulatif arrive par e-mail le 1<sup>er</sup> de chaque mois.</p>';
    zone.innerHTML = h;
    interactif('g-visites', k.serieVisites, function (i) { return phraseVisites(k, i); });
    interactif('g-ventes', k.serieVentes.map(function (x) { return x.ca; }), function (i) { return phraseVentes(k, i); }, 'barres');
  }
  function preparer(r) {
    D = r;
    D.visites = (D.visites || []).sort(function (a, b) { return a.d < b.d ? -1 : 1; });
    D.ventes = (D.ventes || []).sort(function (a, b) { return a.d < b.d ? -1 : 1; });
    D.demandes = (D.demandes || []).sort(function (a, b) { return a.d < b.d ? -1 : 1; });
    D.premiereVente = D.ventes.length ? D.ventes[0].d : null;
    D.premiereDemande = D.demandes.length ? D.demandes[0].d : null;
  }
  function ouvrir(c) {
    ctx = c;
    afficher();  // valeur du rayon tout de suite (le stock est déjà là), le reste ensuite
    if (chargement) return;
    chargement = true; afficher();
    ctx.api('bilan').then(function (r) {
      chargement = false;
      if (r && r.ok) preparer(r);
      if (!$('#v-bilan').hidden) afficher();
    });
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.b-periodes button'); if (!b) return;
    periode = +b.dataset.p;
    try { localStorage.setItem('ap-bilan-periode', String(periode)); } catch (x) {}
    afficher();
  });

  // ───────────── Mode démo : un an de chiffres d’exemple, toujours les mêmes ─────────────
  function demo(stock) {
    var graine = 7, hasard = function () { graine = (graine * 16807) % 2147483647; return (graine - 1) / 2147483646; };
    var a = new Date(), r = { ok: true, aujourdhui: iso(a), visites: [], ventes: [], demandes: [], pages: {} };
    var vendables = stock.filter(function (it) { return it.prix > 0; });
    for (var i = 399; i >= 0; i--) {
      var d = plus(a, -i), j = iso(d), dow = d.getDay(), croissance = 1 + (399 - i) / 400;
      var v = Math.round((dow === 0 || dow === 1 ? 18 : dow === 6 ? 55 : 35) * croissance * (0.7 + hasard() * 0.6));
      r.visites.push({ d: j, v: v, p: Math.round(v * 3.4), s: { google: Math.round(v * .48), fiche: Math.round(v * .22), direct: Math.round(v * .17), facebook: Math.round(v * .08), qr: Math.round(v * .03), nfc: Math.round(v * .02), autre: Math.round(v * .05) } });
      if (dow > 1 && hasard() < 0.22 && vendables.length) {
        var it = vendables[Math.floor(hasard() * vendables.length)];
        r.ventes.push({ d: j, id: it.id, nom: it.nom, marque: it.marque, cat: it.categorie, etat: it.etat, prix: it.prix, resa: hasard() < 0.3, jours: Math.floor(hasard() * 60) });
      }
      if (hasard() < 0.15) r.demandes.push({ d: j, t: 'réservation' });
      if (hasard() < 0.06) r.demandes.push({ d: j, t: 'commande' });
    }
    [7, 30, 365].forEach(function (n) {
      r.presentoirSite = r.presentoirSite || {}; r.presentoirSite[n] = Math.round(n / 7);
      r.pages[n] = stock.slice(0, 8).map(function (it, k) { return ['fiche:' + it.id, Math.round((80 - k * 9) * n / 30 + 3)]; });
    });
    return r;
  }

  window.Bilan = { ouvrir: ouvrir, demo: demo };
})();
