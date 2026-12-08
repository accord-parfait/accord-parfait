/**
 * L’Accord Parfait — catalogue du site et Espace Mathieu.
 *
 * Ce script vit dans le tableur Google du magasin (Extensions > Apps Script).
 * Il est déployé en « Application web » : exécuter en tant que « Moi », accès « Tout le monde ».
 *
 *  - GET  ?action=catalogue      → instruments « disponible » et « réservé » (+ neufs vendus depuis moins de 30 jours) ;
 *         ?action=infos / vu     → Paramètres du site et avis ; compteur de visites (Mon bilan).
 *  - POST {action, code, …}      → actions de l’Espace Mathieu, protégées par le code à 6 chiffres.
 *  - POST {action: reserver | commande | partition | contact, …} → formulaires publics du site :
 *    une ligne dans l’onglet « Demandes » + un e-mail au magasin. Une réservation passe
 *    l’instrument en « réservé ».
 *
 * E-mails : envoyés au propriétaire du script (le compte Google qui l’a déployé).
 * Après une mise à jour qui ajoute les e-mails : lancer testerEmail() une fois pour autoriser l’envoi.
 *
 * Première installation : lancer la fonction installer() une fois (menu ▶ Exécuter).
 * Le code de l’Espace Mathieu s’affiche alors dans le journal d’exécution.
 * Il est rangé dans les propriétés du script, jamais dans ce fichier ni dans le dépôt GitHub.
 *
 * Pour changer le code : lancer nouveauCode().
 *
 * Rayons (catégories) : onglet « Rayons » du tableur, une ligne par rayon, dans l’ordre d’affichage.
 * Le site et l’Espace le relisent tout seuls. Garde-fous :
 *  - l’« adresse » (en-rayon.html?cat=…) se remplit toute seule et ne change plus, même si on renomme ;
 *  - pour renommer un rayon qui contient déjà des instruments : renommerRayon('Ancien nom', 'Nouveau nom') ;
 *  - un instrument dont le rayon a disparu s’affiche dans « Autres instruments » (rien n’est perdu) ;
 *    verifierRayons() liste ces instruments.
 */

var FEUILLE = 'Catalogue';
// « photos » : photos supplémentaires facultatives (une adresse par ligne), après la photo principale.
// « categorie » (un nom de l’onglet « Rayons ») et « sous_type » remplacent l’ancienne colonne « type ».
// « date_vendu » : remplie quand un instrument passe en « vendu » ; le site le montre encore 30 jours.
// « gaucher » : « oui » pour un instrument gaucher (vide = droitier). Proposé seulement dans les rayons où la colonne « gaucher » de l’onglet Rayons vaut « oui ».
// « quantite » : exemplaires en magasin (vide = 1). « reserves » : combien sont réservés (vide = tous si « réservé », sinon aucun).
// Le statut suit tout seul : « réservé » quand tous sont réservés, « vendu » quand le dernier est vendu (03/12/2026).
var COLONNES = ['id', 'nom', 'marque', 'categorie', 'etat', 'prix', 'statut', 'photo', 'description', 'date_ajout', 'photos', 'sous_type', 'date_vendu', 'gaucher', 'quantite', 'reserves'];
var QUANTITE_MAX = 99;
var PHOTOS_MAX = 15;
var RAYONS = 'Rayons';
var COLONNES_RAYONS = ['nom', 'adresse', 'nom_court', 'titre_sous_types', 'sous_types', 'photo_secours', 'gaucher'];
// Rayons de départ (décidés avec Mathieu le 02/12/2026). Ensuite, c’est l’onglet « Rayons » qui fait foi.
var RAYONS_DEFAUT = [
  ['Guitares électriques', 'electriques', 'Électrique', '', '', 'img/interieur.webp', 'oui'],
  ['Guitares folk', 'folk', 'Folk', 'Type', 'Voyage, Acoustique, Électro-acoustique', 'img/interieur.webp', 'oui'],
  ['Guitares classiques', 'classiques', 'Classique', 'Type', 'Enfant, Classique 4/4, Classique électro-acoustique', 'img/interieur.webp', 'oui'],
  ['Basses', 'basses', 'Basse', '', '', 'img/interieur.webp', 'oui'],
  ['Amplis', 'amplis', 'Ampli', 'Pour', 'Basse, Guitare électrique, Guitare acoustique', 'img/interieur.webp', ''],
  ['Claviers', 'claviers', 'Clavier', '', '', 'img/interieur.webp', ''],
  ['Pédales d’effets', 'pedales', 'Pédale', '', '', 'img/interieur.webp', ''],
  ['Autres instruments', 'autres', 'Autre', '', '', 'img/interieur.webp', ''],
  ['Partitions', 'partitions', 'Partition', '', '', 'img/librairie.webp', '']
];
var RAYON_SECOURS = 'Autres instruments';
var JOURS_VENDU = 30;
var MARQUES = 'Marques sur commande';
var ETATS = ['Neuf', 'Occasion'];
var STATUTS = ['disponible', 'réservé', 'vendu'];
var SITE = 'https://accord-parfait.fr/';  // adresse du site (liens des e-mails)
var ESSAIS_MAX = 8;          // codes faux tolérés…
var BLOCAGE_SECONDES = 900;  // …avant 15 minutes de blocage
var DEMANDES = 'Demandes';
// « id_instrument » : ajouté ensuite (réservations), pour remettre l’instrument en vente depuis l’Espace.
// « garde_jusqu_au » et « fin_reservation » (04/12/2026) : remise en vente automatique des réservations en ligne.
var COLONNES_DEMANDES = ['date', 'type', 'instrument', 'nom', 'contact', 'message', 'traitée', 'id_instrument', 'garde_jusqu_au', 'fin_reservation'];
var DUREES_HEURES = { '24 h': 24, '48 h': 48, '3 jours': 72, '1 semaine': 168 };
var DEMANDES_MAX_HEURE = 30;  // au-delà, on suppose un robot (commandes, partitions, messages)
// Réservations (03/12/2026) : 5 par heure pour tout le site, et une seule en cours par numéro de téléphone
var RESA_MAX_HEURE = 5;
var RESA_JOURS = 7;           // une réservation non traitée de moins de 7 jours compte comme « en cours »
// E-mails : au-delà de 20 demandes dans la journée, un seul e-mail d’alerte, puis plus rien jusqu’au lendemain
// (les demandes restent toutes dans l’onglet « Demandes » et dans l’Espace). Protège la boîte du magasin
// et le quota Google (100 e-mails par jour pour un compte gratuit).
var EMAILS_MAX_JOUR = 20;
// Onglet « Infos du site » : réglages que Mathieu change lui-même (écran « Paramètres » de l’Espace).
// Une ligne par réglage (cle, valeur, aide). Le site les lit avec doGet ?action=infos.
var INFOS = 'Infos du site';
var JOURS_SEMAINE = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
var AMBIANCES = ['noir', 'rouge', 'clair'];
var DUREES = Object.keys(DUREES_HEURES);
var HORAIRES_DEFAUT = '10:00-12:00, 14:00-19:00';
var ANNONCE_MAX = 160;
// Onglet « Avis » : avis Google cités sur l’accueil, gérés par Mathieu (écran « Avis clients » de l’Espace).
// Créé au premier enregistrement ; d’ici là, le site garde les avis écrits dans index.html.
var AVIS = 'Avis';
var AVIS_COLONNES = ['texte', 'nom', 'annee', 'etoiles', 'visible', 'note'];
var AVIS_MAX_TEXTE = 300, AVIS_MAX = 40, AVIS_MIN_VISIBLES = 4;
var INFOS_DEFAUT = [
  ['ambiance', 'noir', 'Couleurs du site : ' + AMBIANCES.join(', ') + '.'],
  ['duree_reservation', '48 h', 'Temps pendant lequel un instrument réservé est gardé : ' + DUREES.join(', ') + '.'],
  ['fermeture_debut', '', 'Fermeture exceptionnelle : premier jour fermé (aaaa-mm-jj). Vide = pas de fermeture prévue.'],
  ['fermeture_fin', '', 'Fermeture exceptionnelle : dernier jour fermé (aaaa-mm-jj).'],
  ['annonce', '', 'Message affiché en haut de toutes les pages (' + ANNONCE_MAX + ' caractères au plus). Vide = pas de message.'],
  ['annonce_fin', '', 'Dernier jour d’affichage du message (aaaa-mm-jj). Vide = affiché jusqu’à ce qu’on l’efface.']
].concat([1, 2, 3, 4, 5, 6, 0].map(function (j) {
  return ['horaires_' + JOURS_SEMAINE[j], j === 0 || j === 1 ? '' : HORAIRES_DEFAUT, 'Ex. « 10:00-12:00, 14:00-19:00 ». Vide = fermé.'];
}));

// ───────────────────────────── Installation ─────────────────────────────

function installer() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var f = ss.getSheetByName(FEUILLE) || ss.insertSheet(FEUILLE, 0);
  enTete_(f, COLONNES);
  f.setFrozenRows(1);
  f.getRange('A:A').setNumberFormat('@');
  f.getRange('J:J').setNumberFormat('@');
  f.getRange('F:F').setNumberFormat('#,##0 "€"');
  feuilleRayons_();
  validations_(f);
  f.setColumnWidth(2, 260); f.setColumnWidth(8, 220); f.setColumnWidth(9, 300);

  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('DOSSIER_PHOTOS')) {
    var dossier = DriveApp.createFolder('L’Accord Parfait — photos du site');
    dossier.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    props.setProperty('DOSSIER_PHOTOS', dossier.getId());
  }
  feuilleMarques_();
  feuilleInfos_();
  if (!props.getProperty('CODE')) nouveauCode();
  else Logger.log('Installation terminée. Le code de l’Espace Mathieu reste inchangé (lancer nouveauCode() pour en créer un autre).');
}

function nouveauCode() {
  var code = String(Math.floor(100000 + Math.random() * 900000));
  PropertiesService.getScriptProperties().setProperty('CODE', code);
  Logger.log('Code de l’Espace Mathieu : ' + code + '  (à noter, puis à transmettre à Mathieu de vive voix)');
}

// ───────────────────────────── Site public ─────────────────────────────

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) || 'catalogue';
  try { verifierEcheances_(); } catch (x) {}
  if (action === 'infos') return infosPubliques_();
  if (action === 'vu') { try { visite_(e.parameter); } catch (x) {} return ContentService.createTextOutput('1'); }
  if (action !== 'catalogue') return json_({ ok: false, erreur: 'Action inconnue' });
  var enCache = cacheLire_('catalogue');
  if (enCache) return texteJson_(enCache);
  var gen = generation_();
  var limite = Utilities.formatDate(new Date(Date.now() - JOURS_VENDU * 864e5), 'Europe/Paris', 'yyyy-MM-dd');
  var items = lire_().filter(function (it) {
    return it.statut === 'disponible' || it.statut === 'réservé' || (it.statut === 'vendu' && it.etat !== 'Occasion' && it.date_vendu && it.date_vendu >= limite);
  }).map(function (it) {
    // Seules les colonnes prévues partent sur Internet : une colonne ajoutée à la main
    // dans le tableur (prix d’achat, fournisseur, note…) reste privée.
    var o = {}; COLONNES.forEach(function (c) { if (it[c] != null) o[c] = it[c]; }); return o;
  });
  var sortie = JSON.stringify({ ok: true, items: items, marques: lireMarques_(), rayons: lireRayons_() });
  cacheEcrire_('catalogue', sortie, gen);
  return texteJson_(sortie);
}

// ───────────────────────────── Espace Mathieu ─────────────────────────────

function doPost(e) {
  var d;
  try { d = JSON.parse(e.postData.contents); } catch (x) { return json_({ ok: false, erreur: 'Requête illisible' }); }
  if (d.action === 'reserver' || d.action === 'partition' || d.action === 'contact' || d.action === 'commande') return json_(demande_(d));
  var verif = verifierCode_(d.code);
  if (verif) return json_({ ok: false, erreur: verif, code: 'refuse' });

  if (d.action === 'stock' || d.action === 'demandes') try { verifierEcheances_(); } catch (x) {}
  // Lectures : sans verrou (elles ne se gênent pas), et tout ce que l’Espace affiche en une seule réponse.
  // Les écritures passent ensuite, une à la fois, sous le verrou du script.
  try {
    if (d.action === 'connexion') return json_({ ok: true });
    if (d.action === 'stock') { avecVerrouVisites_(bilanDuMois_, 200); return stockEspace_(); }
    if (d.action === 'bilan') return json_(bilan_());
    if (d.action === 'demandes') return json_(listeDemandes_());
    if (d.action === 'reglages' && !d.infos) return json_({ ok: true, infos: lireInfos_() });
    if (d.action === 'avis' && !d.liste) return json_({ ok: true, avis: lireAvis_() });
  } catch (x) {
    return json_({ ok: false, erreur: 'Erreur : ' + x.message });
  }

  var verrou = LockService.getScriptLock();
  try {
    verrou.waitLock(20000);
    switch (d.action) {
      case 'ajouter':   return json_(ajouter_(d));
      case 'modifier':  return json_(modifier_(d));
      case 'supprimer': return json_(supprimer_(d));
      case 'ajouterPhoto': return json_(ajouterPhoto_(d));
      case 'retirerPhoto': return json_(retirerPhoto_(d));
      case 'photoPrincipale': return json_(photoPrincipale_(d));
      case 'traiter': return json_(traiter_(d));
      case 'prolonger': return json_(prolonger_(d));
      case 'supprimerDemandes': return json_(supprimerDemandes_(d));
      case 'reglages': return json_(enregistrerInfos_(d.infos));
      case 'avis':     return json_(enregistrerAvis_(d.liste));
      default:          return json_({ ok: false, erreur: 'Action inconnue' });
    }
  } catch (x) {
    return json_({ ok: false, erreur: 'Erreur : ' + x.message });
  } finally {
    try { verrou.releaseLock(); } catch (x) {}
  }
}

function verifierCode_(code) {
  // Sous verrou : des essais envoyés en même temps ne peuvent pas lire tous le même compteur
  // et dépasser ainsi les 8 essais.
  var verrou = LockService.getScriptLock();
  if (!verrou.tryLock(15000)) return 'Serveur occupé, réessayez dans un instant.';
  try {
    var cache = CacheService.getScriptCache();
    var echecs = Number(cache.get('echecs') || 0);
    if (echecs >= ESSAIS_MAX) return 'Trop d’essais. Réessayez dans 15 minutes.';
    var bon = PropertiesService.getScriptProperties().getProperty('CODE');
    if (!bon || String(code) !== bon) {
      cache.put('echecs', String(echecs + 1), BLOCAGE_SECONDES);
      return 'Code incorrect.';
    }
    cache.remove('echecs');
    return null;
  } finally {
    verrou.releaseLock();
  }
}

function ajouter_(d) {
  var it = nettoyer_(d.item || {});
  if (!it.nom) return { ok: false, erreur: 'Il manque le nom.' };
  if (nomsRayons_().indexOf(it.categorie) === -1) return { ok: false, erreur: 'Choisissez une catégorie.' };
  if (ETATS.indexOf(it.etat) === -1) return { ok: false, erreur: 'Choisissez Neuf ou Occasion.' };
  if (!(it.prix > 0)) return { ok: false, erreur: 'Prix invalide.' };
  it.id = identifiant_(it.nom);
  it.statut = 'disponible';
  it.quantite = it.quantite >= 1 ? it.quantite : 1;
  it.reserves = 0;
  it.date_ajout = auj_();
  it.photo = d.photo ? enregistrerPhoto_(d.photo, it.id) : '';
  feuille_().appendRow(COLONNES.map(function (c) { return it[c] == null ? '' : it[c]; }));
  viderCache_();
  return { ok: true, item: it };
}

function modifier_(d) {
  var f = feuille_(), n = ligneDe_(d.id);
  if (!n) return { ok: false, erreur: 'Instrument introuvable.' };
  var champs = nettoyer_(d.champs || {});
  var permis = ['nom', 'marque', 'categorie', 'sous_type', 'etat', 'prix', 'description', 'gaucher'];
  Object.keys(champs).forEach(function (k) {
    if (permis.indexOf(k) === -1) return;
    if (k === 'categorie' && nomsRayons_().indexOf(champs[k]) === -1) return;
    if (k === 'etat' && ETATS.indexOf(champs[k]) === -1) return;
    if (k === 'prix' && !(champs[k] > 0)) return;
    if (k === 'nom' && !champs[k]) return;
    f.getRange(n, COLONNES.indexOf(k) + 1).setValue(champs[k]);
  });
  // Statut et quantité : un exemplaire vendu, réservé ou remis en vente à la fois
  var stock = null;
  if (champs.quantite >= 1 || STATUTS.indexOf(champs.statut) !== -1)
    stock = mouvement_(f, n, STATUTS.indexOf(champs.statut) !== -1 ? champs.statut : '', champs.quantite >= 1 ? champs.quantite : 0, !!d.reservation);
  var nouvelle = '';
  if (d.photo) {
    var cellule = f.getRange(n, COLONNES.indexOf('photo') + 1), ancienne = String(cellule.getValue());
    nouvelle = enregistrerPhoto_(d.photo, d.id);
    cellule.setValue(nouvelle);
    corbeille_(ancienne); // seulement si c’était une photo de Google Drive
  }
  viderCache_();
  return { ok: true, photo: nouvelle, stock: stock };
}

// Exemplaires en magasin (q) et réservés (r) d’une fiche. Fiches d’avant la quantité : 1 exemplaire.
function stockDe_(it) {
  var q = Math.max(1, Math.min(QUANTITE_MAX, Math.floor(Number(it.quantite)) || 1));
  var r = String(it.reserves == null ? '' : it.reserves).trim() === '' ? (String(it.statut) === 'réservé' ? q : 0)
    : Math.max(0, Math.min(q, Math.floor(Number(it.reserves)) || 0));
  return { q: q, r: r };
}

// Un mouvement sur une fiche, puis le statut est recalculé :
//  - « vendu » : un exemplaire de moins (un disponible ; un réservé si tous le sont, ou si reservation = true) ;
//    le dernier passe la fiche en « vendu » ;
//  - « réservé » : un exemplaire réservé de plus ; « disponible » : une réservation de moins, ou fiche vendue remise en vente ;
//  - quantite : nouvelle quantité en magasin (une fiche vendue revient en vente : nouvel arrivage).
// Avec 1 exemplaire, c’est exactement le fonctionnement d’avant (trois statuts).
function mouvement_(f, n, statut, quantite, reservation, sansClore) {
  var it = fiche_(f.getRange(n, 1, 1, COLONNES.length).getValues()[0]);
  var s = stockDe_(it), avant = String(it.statut), st = avant;
  var vente = false, venteResa = false, annule = false;  // pour l’onglet « Ventes » (bilan)
  if (quantite >= 1) {
    if (st === 'vendu') { st = 'disponible'; s.r = 0; }
    s.q = Math.min(QUANTITE_MAX, quantite); s.r = Math.min(s.r, s.q);
  }
  if (statut === 'vendu' && st !== 'vendu') {
    vente = true;
    if (s.q > 1) { venteResa = s.r > 0 && (reservation || s.r >= s.q); if (venteResa) s.r--; s.q--; }
    else { venteResa = s.r > 0; st = 'vendu'; s.r = 0; }
  } else if (statut === 'réservé') {
    if (st === 'vendu') { st = 'disponible'; s.r = 0; annule = true; }
    if (s.r < s.q) s.r++;
  } else if (statut === 'disponible') {
    if (st === 'vendu') { st = 'disponible'; s.r = 0; annule = true; } else if (s.r > 0) s.r--;
  }
  // Avant d’écrire : à sa création, l’onglet « Ventes » reprend les instruments déjà vendus
  if (vente) noterVente_(it, venteResa);
  if (annule) annulerVente_(it.id);  // « vendu » touché par erreur, puis remis en vente
  // Une réservation de moins à la main (venue chercher, annulée) : la plus ancienne réservation en ligne
  // de cet instrument est close, pour qu’elle n’expire pas plus tard sur la réservation de quelqu’un d’autre.
  var rendue = !annule && (venteResa || (statut === 'disponible' && s.r < stockDe_(it).r));
  if (rendue && !sansClore) try { clore_(it.id, (statut === 'vendu' ? 'Vendu' : 'Remis en vente à la main') + ' le ' + dateCourte_(maintenantParis_())); } catch (x) {}
  if (st !== 'vendu') st = s.r >= s.q ? 'réservé' : 'disponible';
  var auj = auj_();
  var r = { quantite: s.q, reserves: s.r, statut: st, date_vendu: st === 'vendu' ? (avant === 'vendu' && jour_(it.date_vendu) || auj) : '' };
  f.getRange(n, COLONNES.indexOf('date_vendu') + 1).setNumberFormat('@');
  ['quantite', 'reserves', 'statut', 'date_vendu'].forEach(function (k) { f.getRange(n, COLONNES.indexOf(k) + 1).setValue(r[k]); });
  return r;
}

// Une photo supplémentaire devient la photo principale ; l’ancienne principale prend sa place
function photoPrincipale_(d) {
  var f = feuille_(), n = ligneDe_(d.id);
  if (!n) return { ok: false, erreur: 'Instrument introuvable.' };
  var cP = f.getRange(n, COLONNES.indexOf('photo') + 1), cPs = f.getRange(n, COLONNES.indexOf('photos') + 1);
  var liste = listePhotos_(cPs.getValue()), k = liste.indexOf(d.url);
  if (k < 0) return { ok: false, erreur: 'Photo introuvable.' };
  var ancienne = String(cP.getValue());
  if (ancienne) liste[k] = ancienne; else liste.splice(k, 1);
  cP.setValue(d.url);
  cPs.setValue(liste.join('\n'));
  viderCache_();
  return { ok: true, photo: d.url, photos: liste };
}

function supprimer_(d) {
  var f = feuille_(), n = ligneDe_(d.id);
  if (!n) return { ok: false, erreur: 'Instrument introuvable.' };
  var urls = [String(f.getRange(n, COLONNES.indexOf('photo') + 1).getValue())]
    .concat(listePhotos_(f.getRange(n, COLONNES.indexOf('photos') + 1).getValue()));
  urls.forEach(corbeille_);
  f.deleteRow(n);
  viderCache_();
  return { ok: true };
}

// Photos supplémentaires (facultatives) : envoyées une par une pour rester rapide sur mobile
function ajouterPhoto_(d) {
  var f = feuille_(), n = ligneDe_(d.id);
  if (!n || !d.photo) return { ok: false, erreur: 'Instrument introuvable.' };
  var cellule = f.getRange(n, COLONNES.indexOf('photos') + 1);
  var liste = listePhotos_(cellule.getValue());
  if (liste.length >= PHOTOS_MAX) return { ok: false, erreur: PHOTOS_MAX + ' photos supplémentaires au maximum.' };
  var url = enregistrerPhoto_(d.photo, d.id + '-' + (liste.length + 2));
  liste.push(url);
  cellule.setValue(liste.join('\n'));
  viderCache_();
  return { ok: true, url: url, photos: liste };
}

function retirerPhoto_(d) {
  var f = feuille_(), n = ligneDe_(d.id);
  if (!n) return { ok: false, erreur: 'Instrument introuvable.' };
  var cellule = f.getRange(n, COLONNES.indexOf('photos') + 1);
  var liste = listePhotos_(cellule.getValue());
  var reste = liste.filter(function (u) { return u !== d.url; });
  if (reste.length === liste.length) return { ok: false, erreur: 'Photo introuvable.' };
  corbeille_(d.url);
  cellule.setValue(reste.join('\n'));
  viderCache_();
  return { ok: true, photos: reste };
}

function listePhotos_(v) { return String(v || '').split(/\s*\n\s*/).filter(function (u) { return /^https?:\/\//.test(u); }); }

function corbeille_(url) {
  var m = String(url || '').match(/[?&]id=([\w-]+)/);
  if (m) try { DriveApp.getFileById(m[1]).setTrashed(true); } catch (x) {}
}

// ───────────────────────────── Formulaires du site ─────────────────────────────

// Formulaires publics. Chaque type de demande prépare sa ligne et son e-mail (demandeReservation_, …) ;
// cette fonction fait le reste : anti-spam, limites, verrou, onglet « Demandes », e-mail au magasin.
function demande_(d) {
  var c = d.champs || {};
  // Anti-spam : champ piège invisible rempli, ou formulaire envoyé en moins de 3 secondes → on fait semblant d’accepter
  if (c.site_web || (Number(d.duree) || 0) < 3000) return { ok: true };
  var cache = CacheService.getScriptCache();
  var resa = d.action === 'reserver';
  var cleHeure = resa ? 'reservations-heure' : 'demandes-heure', maxHeure = resa ? RESA_MAX_HEURE : DEMANDES_MAX_HEURE;

  var t = function (k, max) { return texte_(c[k], max); };
  var client = { nom: t('nom', 80), tel: t('tel', 40), contact: t('contact', 120) };
  if (!c.consentement) return { ok: false, erreur: 'Merci de cocher la case de consentement.' };
  if (!client.nom) return { ok: false, erreur: 'Indiquez votre nom.' };
  if (resa) {
    client.telNorm = telephone_(client.tel);
    if (!client.telNorm) return { ok: false, erreur: 'Ce numéro de téléphone ne semble pas valide : indiquez vos 10 chiffres (06…, 07…, 03…), ou +XX pour un numéro étranger.' };
    client.tel = telAffiche_(client.telNorm);
  }

  var verrou = LockService.getScriptLock();
  try {
    verrou.waitLock(20000);
  } catch (x) {
    return { ok: false, erreur: 'Le site est très demandé en ce moment : réessayez dans une minute, ou appelez le magasin au 03 26 47 33 68.' };
  }
  try {
    // Compteur lu et écrit sous verrou : des envois simultanés ne peuvent pas le contourner
    var n = Number(cache.get(cleHeure) || 0);
    if (n >= maxHeure) return { ok: false, erreur: resa ? 'Beaucoup de réservations en ce moment : appelez le magasin au 03 26 47 33 68, il vous le met de côté.' : 'Trop de demandes en ce moment. Appelez le 03 26 47 33 68.' };
    var r = (resa ? demandeReservation_ : d.action === 'commande' ? demandeCommande_ : d.action === 'partition' ? demandePartition_ : demandeMessage_)(t, client, c);
    if (r.erreur) return { ok: false, erreur: r.erreur, deja: r.deja };
    var fd = feuilleDemandes_();
    fd.appendRow([dateDemande_(new Date())].concat(r.ligne).concat([false, r.idInstrument || '']));
    fd.getRange(fd.getLastRow(), 7).insertCheckboxes();
    if (r.garde) { fd.getRange(fd.getLastRow(), 9, 1, 2).setNumberFormat('@').setValues([[r.garde, '']]); noterEcheance_(r.garde); }
    cache.put(cleHeure, String(n + 1), 3600);
    viderCache_();
    // Commande et message : si le client a laissé un e-mail, « Répondre » lui écrit directement
    var repondreA = (d.action === 'commande' || d.action === 'contact') && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(client.contact) ? client.contact : '';
    var mail = { to: destinataire_(), subject: '[Site] ' + r.sujet, name: 'Site L’Accord Parfait',
      body: r.corps + (repondreA ? '\n\n(Répondre à cet e-mail écrit directement au client.)' : '') };
    if (repondreA) mail.replyTo = repondreA;
    var nMails = emailsDuJour_();
    if (nMails === EMAILS_MAX_JOUR) mail = { to: destinataire_(), name: 'Site L’Accord Parfait',
      subject: '[Site] Beaucoup de demandes aujourd’hui',
      body: 'Le site a reçu ' + (nMails + 1) + ' demandes aujourd’hui : c’est inhabituel (peut-être un robot). ' +
        'Pour ne pas remplir votre boîte, les suivantes n’envoient plus d’e-mail jusqu’à demain. ' +
        'Elles sont toutes enregistrées : ouvrez « Mon stock » › Demandes pour les voir.' };
    if (nMails <= EMAILS_MAX_JOUR) try { MailApp.sendEmail(mail); } catch (x) { /* la demande reste dans l’onglet Demandes */ }
    return r.garde ? { ok: true, jusqu: dateLongue_(r.garde) } : { ok: true };
  } catch (x) {
    return { ok: false, erreur: 'Un souci technique a empêché l’envoi : appelez le magasin au 03 26 47 33 68.' };
  } finally {
    try { verrou.releaseLock(); } catch (x) {}
  }
}

// Chaque type de demande renvoie { ligne: [type, instrument, nom, contact, message], sujet, corps } ou { erreur }.
// Sous verrou.
function demandeReservation_(t, client, c) {
  if (resaEnCours_(client.telNorm)) return { erreur: 'Vous avez déjà une réservation en cours avec ce numéro. Pour en faire une autre, appelez le magasin au 03 26 47 33 68.' };
  var n0 = ligneDe_(String(c.id || ''));
  if (!n0) return { erreur: 'Cet instrument n’est plus en rayon.' };
  var f = feuille_(), it = fiche_(f.getRange(n0, 1, 1, COLONNES.length).getValues()[0]);
  var sq = stockDe_(it);
  if (it.statut === 'vendu' || sq.r >= sq.q) return { erreur: 'Désolé, cet instrument vient d’être réservé. Appelez le 03 26 47 33 68 : il sera peut-être de nouveau disponible.', deja: true };
  mouvement_(f, n0, 'réservé', 0, false);
  var garde = echeance_(new Date());
  return {
    ligne: ['réservation', it.nom + ' (' + it.prix + ' €)' + (sq.q > 1 ? ' — 1 exemplaire sur ' + sq.q : ''), client.nom, client.tel, ''],
    idInstrument: it.id, garde: garde,
    sujet: 'Réservation : ' + it.nom + ' — ' + client.nom,
    corps: 'Nouvelle réservation depuis le site.\n\n' +
      'Instrument : ' + it.nom + ' — ' + it.prix + ' €\n' +
      'Client : ' + client.nom + '\nTéléphone : ' + client.tel + '\n\n' +
      (sq.q > 1 ? 'Un exemplaire est mis de côté (' + (sq.r + 1) + ' réservé(s) sur ' + sq.q + ').\n' : 'L’instrument est passé en « réservé » sur le site.\n') +
      'Rappelez le client pour confirmer. Gardé jusqu’au ' + dateLongue_(garde) + ' : s’il ne vient pas, ' +
      (sq.q > 1 ? 'l’exemplaire est' : 'l’instrument est') + ' remis en vente tout seul. ' +
      'Pour le garder plus longtemps : « Mon stock » › Demandes › Prolonger.\n\n' +
      'Fiche : ' + SITE + 'instrument.html?id=' + encodeURIComponent(it.id)
  };
}
function demandeCommande_(t, client) {
  var modele = t('modele', 200), budget = t('budget', 60), rayon = t('categorie', 60), precisions = t('message', 1000);
  if (!modele || !client.contact) return { erreur: 'Indiquez le modèle recherché et un moyen de vous joindre.' };
  return {
    ligne: ['commande', modele + (budget ? ' (budget : ' + budget + ')' : ''), client.nom, client.contact,
      [rayon ? 'Rayon : ' + rayon : '', precisions].filter(String).join('\n')],
    sujet: 'Demande de commande : ' + modele + ' — ' + client.nom,
    corps: 'Nouvelle demande de commande depuis le site.\n\n' +
      'Modèle recherché : ' + modele + '\nBudget : ' + (budget || '—') + '\nRayon : ' + (rayon || '—') + '\n' +
      (precisions ? 'Précisions : ' + precisions + '\n' : '') +
      'Client : ' + client.nom + '\nContact : ' + client.contact + '\n\nRappelez le client avec un prix et un délai.'
  };
}
function demandePartition_(t, client) {
  var titre = t('titre', 200), instr = t('instrument', 80);
  if (!titre || !client.tel) return { erreur: 'Indiquez la partition et votre téléphone.' };
  return {
    ligne: ['partition', '', client.nom, client.tel, titre + (instr ? ' (' + instr + ')' : '')],
    sujet: 'Commande de partition : ' + titre + ' — ' + client.nom,
    corps: 'Nouvelle commande de partition depuis le site.\n\n' +
      'Partition : ' + titre + '\nInstrument : ' + (instr || '—') + '\n' +
      'Client : ' + client.nom + '\nTéléphone : ' + client.tel + '\n\nRappelez le client quand elle arrive au magasin.'
  };
}
function demandeMessage_(t, client) {
  var msg = t('message', 2000);
  if (!client.contact || !msg) return { erreur: 'Indiquez un moyen de vous répondre et votre message.' };
  return {
    ligne: ['message', '', client.nom, client.contact, msg],
    sujet: 'Message du site — ' + client.nom,
    corps: 'Nouveau message depuis le site.\n\nDe : ' + client.nom + '\nContact : ' + client.contact + '\n\n' + msg
  };
}

// Compte les e-mails de la journée (renvoie le nombre avant celui-ci). Appelé sous verrou.
function emailsDuJour_() {
  var props = PropertiesService.getScriptProperties();
  var jour = auj_();
  var v = String(props.getProperty('EMAILS_JOUR') || '').split('|');
  var n = v[0] === jour ? Number(v[1]) || 0 : 0;
  props.setProperty('EMAILS_JOUR', jour + '|' + (n + 1));
  return n;
}

// Espace Mathieu : les 150 dernières demandes, les plus récentes d’abord
function listeDemandes_() {
  var f = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(DEMANDES);
  if (!f || f.getLastRow() < 2) return { ok: true, items: [] };
  var debut = Math.max(2, f.getLastRow() - 149);
  var v = f.getRange(debut, 1, f.getLastRow() - debut + 1, COLONNES_DEMANDES.length).getValues();
  var items = v.map(function (l, i) {
    var it = { ligne: debut + i };
    COLONNES_DEMANDES.forEach(function (c, k) {
      var x = l[k];
      if (c === 'garde_jusqu_au') { it[c] = echTexte_(x); return; }
      it[c === 'traitée' ? 'traitee' : c] = c === 'traitée' ? x === true : dateDemande_(x);
    });
    return it;
  }).filter(function (it) { return it.nom; }).reverse();  // sans nom : demande supprimée (voir supprimerDemandes_)
  return { ok: true, items: items };
}

// Coche ou décoche « traitée » ; la date sert de contrôle (la ligne n’a pas bougé entre-temps)
function traiter_(d) {
  var f = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(DEMANDES), n = Number(d.ligne);
  if (!f || !(n >= 2) || n > f.getLastRow()) return { ok: false, erreur: 'Demande introuvable.' };
  if (dateDemande_(f.getRange(n, 1).getValue()) !== String(d.date)) return { ok: false, erreur: 'La liste a changé : rechargez-la.' };
  var c = f.getRange(n, COLONNES_DEMANDES.indexOf('traitée') + 1);
  c.insertCheckboxes(); c.setValue(!!d.traitee);
  viderCache_();
  return { ok: true };
}

// ───────────── Réservations en ligne : échéance et remise en vente automatique (04/12/2026) ─────────────
// L’échéance est en heure de Paris, « aaaa-mm-jj hh:mm » (se compare comme du texte) : la durée choisie dans
// les Paramètres, puis jusqu’à la fermeture de ce jour-là ; un jour fermé, après la fermeture ou pendant une
// fermeture exceptionnelle : jusqu’à la fermeture du jour d’ouverture suivant (samedi 18 h + 48 h → mardi 19 h).
// Pas de déclencheur : vérifiée à chaque visite du site ou ouverture de l’Espace (propriété PROCHAINE_ECHEANCE).
// Seules les réservations faites sur le site ont une échéance ; celles d’avant le 04/12/2026 n’en ont pas.
function maintenantParis_() { return Utilities.formatDate(new Date(), 'Europe/Paris', 'yyyy-MM-dd HH:mm'); }
function echTexte_(x) {
  if (x instanceof Date) return Utilities.formatDate(x, 'Europe/Paris', 'yyyy-MM-dd HH:mm');
  x = String(x == null ? '' : x).trim();
  return /^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(x) ? x : '';
}
function echeance_(depuis, infos) {
  infos = infos || lireInfos_();
  var h = DUREES_HEURES[infos.duree_reservation] || 48;
  return fermetureSuivante_(Utilities.formatDate(new Date(depuis.getTime() + h * 3600e3), 'Europe/Paris', 'yyyy-MM-dd HH:mm'), infos);
}
function fermetureSuivante_(t, infos) {
  var j = new Date(Date.UTC(+t.slice(0, 4), +t.slice(5, 7) - 1, +t.slice(8, 10))), heure = t.slice(11);
  for (var k = 0; k < 400; k++) {
    var jour = j.toISOString().slice(0, 10), p = infos['horaires_' + JOURS_SEMAINE[j.getUTCDay()]] || '';
    var ferme = !p || (infos.fermeture_debut && jour >= infos.fermeture_debut && jour <= infos.fermeture_fin);
    var fin = p ? p.split(', ').pop().split('-')[1] : '';
    if (!ferme && (k > 0 || heure <= fin)) return jour + ' ' + fin;
    j.setUTCDate(j.getUTCDate() + 1);
  }
  return t;  // aucun jour d’ouverture dans l’année : on garde l’échéance brute
}
// « mardi 8 décembre à 19 h » / « 08/12 à 19 h »
function heureFr_(e) { return +e.slice(11, 13) + ' h' + (e.slice(14, 16) === '00' ? '' : ' ' + e.slice(14, 16)); }
function dateLongue_(e) {
  var j = new Date(Date.UTC(+e.slice(0, 4), +e.slice(5, 7) - 1, +e.slice(8, 10))), d = j.getUTCDate();
  return JOURS_SEMAINE[j.getUTCDay()] + ' ' + (d === 1 ? '1er' : d) + ' ' + MOIS_FR[j.getUTCMonth()] + ' à ' + heureFr_(e);
}
function dateCourte_(e) { return e.slice(8, 10) + '/' + e.slice(5, 7) + ' à ' + heureFr_(e); }
function noterEcheance_(e) {
  var props = PropertiesService.getScriptProperties(), p = props.getProperty('PROCHAINE_ECHEANCE');
  if (!p || e < p) props.setProperty('PROCHAINE_ECHEANCE', e);
}
function verifierEcheances_() {
  var p = PropertiesService.getScriptProperties().getProperty('PROCHAINE_ECHEANCE');
  if (!p || p > maintenantParis_()) return;
  var verrou = LockService.getScriptLock();
  if (!verrou.tryLock(5000)) return;  // quelqu’un écrit : ce sera pour la visite suivante
  try { expirerReservations_(); } finally { try { verrou.releaseLock(); } catch (x) {} }
}
// Sous verrou. Réservations en ligne arrivées à échéance et pas encore closes : un exemplaire réservé de
// moins (l’instrument redevient disponible), la demande passe en « Expirée ». Recalcule la prochaine échéance.
function expirerReservations_() {
  var props = PropertiesService.getScriptProperties();
  var fd = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(DEMANDES);
  if (!fd || fd.getLastRow() < 2 || fd.getLastColumn() < COLONNES_DEMANDES.length) { props.deleteProperty('PROCHAINE_ECHEANCE'); return 0; }
  var maint = maintenantParis_(), n = 0, prochaine = '', f = null;
  var v = fd.getRange(2, 1, fd.getLastRow() - 1, COLONNES_DEMANDES.length).getValues();
  v.forEach(function (l, i) {
    var e = echTexte_(l[8]);
    if (l[1] !== 'réservation' || !e || String(l[9] || '')) return;
    if (e > maint) { if (!prochaine || e < prochaine) prochaine = e; return; }
    f = f || feuille_();
    var ligne = ligneDe_(String(l[7] || '')), texte = 'Expirée le ' + dateCourte_(e);
    if (ligne) {
      var x = f.getRange(ligne, 1, 1, COLONNES.length).getValues()[0], it = {};
      COLONNES.forEach(function (k, c) { it[k] = x[c]; });
      if (String(it.statut) !== 'vendu' && stockDe_(it).r > 0) { mouvement_(f, ligne, 'disponible', 0, false, true); texte += ' : remis en vente'; }
    }
    fd.getRange(i + 2, 10).setNumberFormat('@').setValue(texte);
    n++;
  });
  if (prochaine) props.setProperty('PROCHAINE_ECHEANCE', prochaine); else props.deleteProperty('PROCHAINE_ECHEANCE');
  if (n) viderCache_();
  return n;
}
// La plus ancienne réservation en ligne encore ouverte de cet instrument est close (appelé par mouvement_)
function clore_(id, texte) {
  var fd = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(DEMANDES);
  if (!id || !fd || fd.getLastRow() < 2 || fd.getLastColumn() < COLONNES_DEMANDES.length) return false;
  var v = fd.getRange(2, 1, fd.getLastRow() - 1, COLONNES_DEMANDES.length).getValues();
  for (var i = 0; i < v.length; i++) {
    if (v[i][1] === 'réservation' && String(v[i][7]) === String(id) && echTexte_(v[i][8]) && !String(v[i][9] || '')) {
      fd.getRange(i + 2, 10).setNumberFormat('@').setValue(texte);
      return true;
    }
  }
  return false;
}
// Espace : « Prolonger » ajoute une durée de plus (à partir de l’échéance, ou de maintenant si elle est passée).
// Une réservation déjà expirée est reprise si l’instrument est encore libre.
function prolonger_(d) {
  var fd = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(DEMANDES), n = Number(d.ligne);
  if (!fd || !(n >= 2) || n > fd.getLastRow() || fd.getLastColumn() < COLONNES_DEMANDES.length) return { ok: false, erreur: 'Demande introuvable.' };
  var l = fd.getRange(n, 1, 1, COLONNES_DEMANDES.length).getValues()[0];
  var date = l[0] instanceof Date ? Utilities.formatDate(l[0], 'Europe/Paris', 'dd/MM/yyyy HH:mm') : String(l[0]);
  if (date !== String(d.date)) return { ok: false, erreur: 'La liste a changé : rechargez-la.' };
  var e = echTexte_(l[8]), fin = String(l[9] || ''), stock = null;
  if (l[1] !== 'réservation' || !e) return { ok: false, erreur: 'Cette demande n’a pas de date limite.' };
  if (fin && fin.indexOf('Expirée') !== 0) return { ok: false, erreur: 'Cette réservation est déjà close (' + fin + ').' };
  if (fin) {  // expirée : on remet l’instrument de côté, s’il est encore libre
    var f = feuille_(), ligne = ligneDe_(String(l[7] || ''));
    if (!ligne) return { ok: false, erreur: 'Cet instrument n’est plus dans le stock.' };
    var x = f.getRange(ligne, 1, 1, COLONNES.length).getValues()[0], it = {};
    COLONNES.forEach(function (k, c) { it[k] = x[c]; });
    var sq = stockDe_(it);
    if (String(it.statut) === 'vendu' || sq.r >= sq.q) return { ok: false, erreur: 'Trop tard : l’instrument a été vendu ou réservé entre-temps.' };
    stock = mouvement_(f, ligne, 'réservé', 0, false, true);
  }
  var depuis = e > maintenantParis_() ? Utilities.parseDate(e, 'Europe/Paris', 'yyyy-MM-dd HH:mm') : new Date();
  var nouvelle = echeance_(depuis);
  fd.getRange(n, 9, 1, 2).setNumberFormat('@').setValues([[nouvelle, '']]);
  noterEcheance_(nouvelle);
  viderCache_();
  return { ok: true, garde_jusqu_au: nouvelle, fin_reservation: '', id: String(l[7] || ''), stock: stock };
}

// Espace : « Supprimer » une ou plusieurs demandes (d.items = [{ ligne, date }]). Les coordonnées du client
// (nom, contact, message) sont effacées et la demande disparaît de l’Espace ; la date et le type restent,
// pour que « Mon bilan » garde ses chiffres. Une réservation en ligne encore en cours ne se supprime pas :
// l’instrument resterait réservé pour toujours.
function supprimerDemandes_(d) {
  var fd = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(DEMANDES);
  var items = Array.isArray(d.items) ? d.items.slice(0, 200) : [];
  if (!fd || !items.length) return { ok: false, erreur: 'Demande introuvable.' };
  var largeur = Math.max(8, Math.min(fd.getLastColumn(), COLONNES_DEMANDES.length)), n = 0, refusees = 0;
  var quand = 'Supprimée le ' + Utilities.formatDate(new Date(), 'Europe/Paris', 'dd/MM/yyyy');
  items.forEach(function (x) {
    var ligne = Number(x && x.ligne);
    if (!(ligne >= 2) || ligne > fd.getLastRow()) { refusees++; return; }
    var l = fd.getRange(ligne, 1, 1, largeur).getValues()[0];
    if (dateDemande_(l[0]) !== String(x.date) || !String(l[3] || '')) { refusees++; return; }
    if (l[1] === 'réservation' && echTexte_(l[8]) && !String(l[9] || '')) { refusees++; return; }
    fd.getRange(ligne, 4, 1, 3).setNumberFormat('@').setValues([['', '', quand]]);
    n++;
  });
  viderCache_();
  if (!n) return { ok: false, erreur: 'La liste a changé : rechargez-la.' };
  return { ok: true, n: n, refusees: refusees };
}

// Date d’une demande telle que l’Espace l’affiche et la renvoie (« 04/12/2026 15:30 ») ; sert aussi de contrôle
// (la ligne n’a pas bougé entre l’affichage et l’action). jourDemande_ : la même en « 2026-12-04 » (bilan, purge).
function dateDemande_(x) { return x instanceof Date ? Utilities.formatDate(x, 'Europe/Paris', 'dd/MM/yyyy HH:mm') : String(x == null ? '' : x); }
function jourDemande_(x) { return x instanceof Date ? Utilities.formatDate(x, 'Europe/Paris', 'yyyy-MM-dd') : (String(x).match(/^(\d\d)\/(\d\d)\/(\d{4})/) || []).slice(1).reverse().join('-'); }

function feuilleDemandes_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var f = ss.getSheetByName(DEMANDES);
  if (f && f.getLastColumn() < COLONNES_DEMANDES.length) enTete_(f, COLONNES_DEMANDES);
  if (!f) {
    f = ss.insertSheet(DEMANDES);
    enTete_(f, COLONNES_DEMANDES);
    f.setFrozenRows(1);
    f.getRange('A:G').setNumberFormat('@');
    f.setColumnWidth(3, 260); f.setColumnWidth(6, 400);
  }
  return f;
}

function destinataire_() {
  return Session.getEffectiveUser().getEmail();
}

// À lancer une fois depuis l’éditeur après la mise à jour : autorise l’envoi d’e-mails et vérifie l’adresse.
function testerEmail() {
  MailApp.sendEmail(destinataire_(), '[Site] Test d’envoi', 'Les demandes du site arriveront à cette adresse.');
  Logger.log('E-mail de test envoyé à ' + destinataire_() + '. Il reste ' + MailApp.getRemainingDailyQuota() + ' envois possibles aujourd’hui.');
}

// Téléphone « cohérent » : français (10 chiffres, ou +33) ou étranger en +XX, sans les faux évidents.
// Renvoie une forme unique (+33612345678) pour comparer, ou '' si le numéro est refusé.
function telephone_(t) {
  var s = String(t || '').replace(/[\s.\-()\/]/g, '');
  if (/^00[1-9]/.test(s)) s = '+' + s.slice(2);
  if (/^\+330[1-9]/.test(s)) s = '+33' + s.slice(4);  // « +33 06… » : le 0 en trop
  if (/^0[1-9]\d{8}$/.test(s)) s = '+33' + s.slice(1);
  if (/^\+33[1-9]\d{8}$/.test(s)) return telFaux_(s.slice(4)) ? '' : s;
  if (/^\+(?!33)[1-9]\d{7,14}$/.test(s)) return s;
  return '';
}
// Les 8 derniers chiffres : tous pareils (06 66 66 66 66), une suite (06 12 34 56 78), un motif répété (06 06 06 06 06)
function telFaux_(d) {
  return /^(\d)\1+$/.test(d) || '0123456789'.indexOf(d) !== -1 || '9876543210'.indexOf(d) !== -1 || /^(\d\d)\1+$/.test(d);
}
function telAffiche_(s) { return /^\+33/.test(s) ? ('0' + s.slice(3)).replace(/(\d\d)(?=\d)/g, '$1 ') : s; }
// Une réservation non traitée de moins de RESA_JOURS jours avec ce numéro ?
function resaEnCours_(telNorm) {
  var f = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(DEMANDES);
  if (!f || f.getLastRow() < 2) return false;
  var debut = Math.max(2, f.getLastRow() - 299), limite = Date.now() - RESA_JOURS * 864e5;
  var v = f.getRange(debut, 1, f.getLastRow() - debut + 1, COLONNES_DEMANDES.length).getValues();
  return v.some(function (l) {
    if (l[1] !== 'réservation' || l[6] === true || String(l[9] || '') || telephone_(l[4]) !== telNorm) return false;
    var d = l[0] instanceof Date ? l[0] : null, m = String(l[0]).match(/^(\d\d)\/(\d\d)\/(\d{4})/);
    if (!d && m) d = new Date(+m[3], +m[2] - 1, +m[1]);
    return !d || d.getTime() >= limite;
  });
}

function texte_(v, max) {
  return sur_(String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B-\u001F]/g, '').trim().slice(0, max));
}
// Une cellule qui commence par = + - @ serait lue comme une formule : l’apostrophe force du texte (invisible dans le tableur)
function sur_(v) { v = String(v == null ? '' : v); return /^[=+\-@]/.test(v) ? "'" + v : v; }

// ───────────────────────────── Outils ─────────────────────────────

// Les écritures visent les colonnes du Catalogue par leur position (ordre de COLONNES) : si quelqu’un en a inséré
// ou déplacé une à la main, on refuse d’écrire plutôt que de ranger les prix dans la mauvaise colonne.
// Les colonnes ajoutées APRÈS les colonnes prévues (prix d’achat, note…) ne gênent pas et restent privées.
var feuilleVue_ = null;
function feuille_() {
  if (feuilleVue_) return feuilleVue_;
  var f = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(FEUILLE);
  if (!f) throw new Error('Onglet « ' + FEUILLE + ' » introuvable : lancer installer().');
  if (f.getLastColumn() < COLONNES.length) {
    enTete_(f, COLONNES);
    f.setColumnWidth(COLONNES.length, 220);
  }
  var tete = f.getRange(1, 1, 1, COLONNES.length).getValues()[0].map(function (x) { return String(x).trim().toLowerCase(); });
  var faux = COLONNES.filter(function (c, i) { return tete[i] !== c; });
  if (faux.length) throw new Error('Colonnes du Catalogue déplacées (' + faux.join(', ') + ') : remettre l’ordre ' + COLONNES.join(', ') + '.');
  return (feuilleVue_ = f);
}

// Listes déroulantes du Catalogue. La catégorie suit l’onglet « Rayons » ; le sous-type reste libre (dépend du rayon).
function validations_(f) {
  var liste = function (valeurs) { return SpreadsheetApp.newDataValidation().requireValueInList(valeurs, true).setAllowInvalid(false).build(); };
  var fr = feuilleRayons_();
  f.getRange(2, COLONNES.indexOf('categorie') + 1, 999, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInRange(fr.getRange('A2:A60'), true).setAllowInvalid(false).build());
  f.getRange(2, COLONNES.indexOf('sous_type') + 1, 999, 1).clearDataValidations();
  f.getRange(2, COLONNES.indexOf('etat') + 1, 999, 1).setDataValidation(liste(ETATS));
  f.getRange(2, COLONNES.indexOf('statut') + 1, 999, 1).setDataValidation(liste(STATUTS));
}

// ───────────────────────────── Rayons ─────────────────────────────

function feuilleRayons_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), f = ss.getSheetByName(RAYONS);
  if (f) return f;
  f = ss.insertSheet(RAYONS);
  enTete_(f, COLONNES_RAYONS);
  f.getRange(2, 1, RAYONS_DEFAUT.length, COLONNES_RAYONS.length).setValues(RAYONS_DEFAUT);
  f.setFrozenRows(1);
  f.setColumnWidth(1, 200); f.setColumnWidth(2, 110); f.setColumnWidth(3, 110); f.setColumnWidth(4, 130); f.setColumnWidth(5, 420); f.setColumnWidth(6, 180);
  f.getRange('A1').setNote('Une ligne par rayon, dans l’ordre d’affichage sur le site.\n' +
    'nom : affiché sur le site. Pour renommer un rayon qui contient des instruments, lancer renommerRayon() (sinon ils passent dans « Autres instruments »).\n' +
    'adresse : se remplit toute seule, ne pas la changer (liens partagés, Google).\n' +
    'nom_court : étiquette sur les fiches et boutons de l’Espace.\n' +
    'sous_types : séparés par des virgules ; obligatoires à la saisie s’il y en a. titre_sous_types : titre du filtre (« Type », « Pour »…).\n' +
    'photo_secours : image de la tuile quand le rayon est vide (sinon : photo du dernier instrument ajouté).\n' +
    'gaucher : « oui » pour proposer la case « Gaucher » (saisie, étiquette et filtre) dans ce rayon.');
  return f;
}
var rayonsLus_ = null;
function lireRayons_() {
  if (rayonsLus_) return rayonsLus_;
  var f = feuilleRayons_(), vus = {}, l = [];
  var n = f.getLastRow();
  if (n >= 2) f.getRange(2, 1, n - 1, COLONNES_RAYONS.length).getValues().forEach(function (v, i) {
    var nom = String(v[0] || '').trim();
    if (!nom) return;
    var slug = String(v[1] || '').trim();
    if (!slug) { slug = adresse_(nom, vus); f.getRange(i + 2, 2).setValue(slug); } // fixée une fois pour toutes
    if (vus[slug]) return;
    vus[slug] = true;
    l.push({ nom: nom, slug: slug, court: String(v[2] || '').trim() || nom, sousNom: String(v[3] || '').trim() || 'Type',
      sous: String(v[4] || '').split(/\s*[,;\n]\s*/).map(function (x) { return x.trim(); }).filter(String),
      image: String(v[5] || '').trim() || 'img/interieur.webp', gaucher: oui_(v[6]) });
  });
  if (!l.length) l = RAYONS_DEFAUT.map(function (v) { // onglet vidé par erreur : on garde les rayons de départ
    return { nom: v[0], slug: v[1], court: v[2], sousNom: v[3] || 'Type', sous: v[4] ? v[4].split(/\s*,\s*/) : [], image: v[5], gaucher: v[6] === 'oui' };
  });
  rayonsLus_ = l;
  return l;
}
function oui_(v) { return /^(oui|x|1|vrai|true)$/i.test(String(v == null ? '' : v).trim()); }
function nomsRayons_() { return lireRayons_().map(function (r) { return r.nom; }); }
function sousTypes_(cat) { var r = lireRayons_().filter(function (x) { return x.nom === cat; })[0]; return r ? r.sous : []; }
function adresse_(nom, pris) {
  var b = String(nom).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'rayon', s = b, i = 2;
  while (pris[s]) s = b + '-' + i++;
  return s;
}

// À lancer depuis l’éditeur : renomme un rayon partout (onglet Rayons, instruments, marques). L’adresse de la page ne change pas.
function renommerRayon(ancien, nouveau) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), n = 0;
  [[feuilleRayons_(), 1], [ss.getSheetByName(MARQUES), 1], [feuille_(), COLONNES.indexOf('categorie') + 1]].forEach(function (x) {
    var f = x[0]; if (!f || f.getLastRow() < 2) return;
    var r = f.getRange(2, x[1], f.getLastRow() - 1, 1), v = r.getValues();
    v.forEach(function (l) { if (String(l[0]).trim() === ancien) { l[0] = nouveau; n++; } });
    r.setValues(v);
  });
  rayonsLus_ = null; viderCache_();
  Logger.log(n + ' cellules renommées : « ' + ancien + ' » → « ' + nouveau + ' ».');
}

// À lancer depuis l’éditeur : instruments dont le rayon n’existe plus, ou sans sous-type alors que leur rayon en demande un.
function verifierRayons() {
  var noms = nomsRayons_(), pb = [];
  lire_().forEach(function (it) {
    if (noms.indexOf(it.categorie) === -1) pb.push(it.nom + ' : rayon « ' + it.categorie + ' » inconnu (affiché dans « ' + RAYON_SECOURS + ' »)');
    else if (sousTypes_(it.categorie).length && sousTypes_(it.categorie).indexOf(it.sous_type) === -1) pb.push(it.nom + ' : sous-type « ' + it.sous_type + ' » à choisir parmi ' + sousTypes_(it.categorie).join(', '));
  });
  Logger.log(pb.length ? pb.join('\n') : 'Tout est rangé.');
}

// Onglet « Marques sur commande » : une ligne par catégorie, les marques séparées par des virgules.
// Vide = le site propose les marques déjà vues en rayon dans cette catégorie.
function feuilleMarques_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), f = ss.getSheetByName(MARQUES);
  if (!f) {
    f = ss.insertSheet(MARQUES);
    enTete_(f, ['categorie', 'marques']);
    f.setColumnWidth(1, 200); f.setColumnWidth(2, 520); f.setFrozenRows(1);
  }
  var deja = f.getLastRow() >= 2 ? f.getRange(2, 1, f.getLastRow() - 1, 1).getValues().map(function (l) { return String(l[0]).trim(); }) : [];
  var manque = nomsRayons_().filter(function (c) { return deja.indexOf(c) === -1; });
  if (manque.length) f.getRange(f.getLastRow() + 1, 1, manque.length, 1).setValues(manque.map(function (c) { return [c]; }));
  return f;
}
function lireMarques_() {
  var f = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(MARQUES), r = {};
  if (!f || f.getLastRow() < 2) return r;
  f.getRange(2, 1, f.getLastRow() - 1, 2).getValues().forEach(function (l) {
    var m = String(l[1] || '').split(/\s*[,;\n]\s*/).filter(String);
    if (l[0] && m.length) r[String(l[0]).trim()] = m;
  });
  return r;
}

function lire_() {
  var v = feuille_().getDataRange().getValues();
  var tete = v.shift();
  return v.filter(function (l) { return l[0] && l[1]; }).map(function (l) {
    var it = {};
    tete.forEach(function (c, i) {
      var x = l[i];
      if (x instanceof Date) x = Utilities.formatDate(x, 'Europe/Paris', 'yyyy-MM-dd');
      it[c] = c === 'prix' ? Number(x) || 0 : String(x == null ? '' : x).trim();
    });
    return it;
  });
}

// Une ligne du Catalogue (valeurs brutes, dans l’ordre de COLONNES) → objet { id, nom, … }
function fiche_(v) { var it = {}; COLONNES.forEach(function (k, i) { it[k] = v[i]; }); return it; }

function ligneDe_(id) {
  if (!id) return 0;
  var ids = feuille_().getRange('A:A').getValues();
  for (var i = 1; i < ids.length; i++) if (String(ids[i][0]) === String(id)) return i + 1;
  return 0;
}

function nettoyer_(o) {
  var r = {};
  if (o.categorie && o.sous_type && sousTypes_(o.categorie).indexOf(o.sous_type) === -1) o.sous_type = '';
  ['nom', 'marque', 'categorie', 'sous_type', 'etat', 'statut', 'description'].forEach(function (k) {
    if (o[k] != null) r[k] = String(o[k]).replace(/[\u0000-\u0008\u000B-\u001F]/g, '').trim().slice(0, k === 'description' ? 1500 : 120);
  });
  ['nom', 'marque', 'description'].forEach(function (k) { if (r[k]) r[k] = sur_(r[k]); });
  if (o.gaucher != null) r.gaucher = oui_(o.gaucher) ? 'oui' : '';
  if (o.prix != null) r.prix = Math.round(Number(String(o.prix).replace(/[^\d.,]/g, '').replace(',', '.')));
  if (o.quantite != null) { var q = Math.floor(Number(o.quantite)); if (q >= 1) r.quantite = Math.min(QUANTITE_MAX, q); }
  return r;
}

function identifiant_(nom) {
  var base = String(nom).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'instrument';
  return base + '-' + Math.random().toString(36).slice(2, 6);
}

function enregistrerPhoto_(base64, id) {
  var donnees = String(base64).replace(/^data:image\/\w+;base64,/, '');
  if (donnees.length > 4000000) throw new Error('Photo trop lourde.');
  var blob = Utilities.newBlob(Utilities.base64Decode(donnees), 'image/jpeg', id + '.jpg');
  var dossier = DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('DOSSIER_PHOTOS'));
  var fichier = dossier.createFile(blob);
  fichier.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return 'https://drive.google.com/thumbnail?sz=w1600&id=' + fichier.getId();
}

// ───────────────────────────── Infos du site (Paramètres) ─────────────────────────────

function feuilleInfos_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), f = ss.getSheetByName(INFOS);
  if (!f) {
    f = ss.insertSheet(INFOS);
    enTete_(f, ['cle', 'valeur', 'aide']);
    f.setFrozenRows(1); f.setColumnWidth(1, 170); f.setColumnWidth(2, 300); f.setColumnWidth(3, 520);
    f.getRange('B:B').setNumberFormat('@');
    f.getRange('A1').setNote('Réglages modifiés par Mathieu dans l’Espace (écran « Paramètres »). Ne pas changer la colonne « cle ».');
  }
  // Réglages ajoutés plus tard : une ligne de plus, avec la valeur par défaut
  var deja = f.getLastRow() >= 2 ? f.getRange(2, 1, f.getLastRow() - 1, 1).getValues().map(function (l) { return String(l[0]).trim(); }) : [];
  var manque = INFOS_DEFAUT.filter(function (l) { return deja.indexOf(l[0]) === -1; });
  if (manque.length) f.getRange(f.getLastRow() + 1, 1, manque.length, 3).setValues(manque);
  return f;
}

// « 10:00-12:00, 14:00-19:00 » → même texte, remis au propre ; '' = fermé ; null = illisible
function plages_(t) {
  t = String(t == null ? '' : t).trim();
  if (!t || /^ferm/i.test(t)) return '';
  var l = t.split(/\s*[,;]\s*/), fin = -1, sortie = [];
  for (var i = 0; i < l.length; i++) {
    var m = l[i].match(/^(\d{1,2})[:h](\d{2})?\s*[-–à]+\s*(\d{1,2})[:h](\d{2})?$/i);
    if (!m) return null;
    var a = +m[1] * 60 + +(m[2] || 0), b = +m[3] * 60 + +(m[4] || 0);
    if (a >= b || a <= fin || b > 24 * 60 || +(m[2] || 0) > 59 || +(m[4] || 0) > 59) return null;
    fin = b;
    sortie.push(hhmm_(a) + '-' + hhmm_(b));
  }
  return sortie.length > 3 ? null : sortie.join(', ');
}
function hhmm_(m) { return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + m % 60).slice(-2); }
function jour_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, 'Europe/Paris', 'yyyy-MM-dd');
  v = String(v == null ? '' : v).trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
}

// Lecture : chaque valeur est vérifiée (le tableur a pu être modifié à la main) ; sinon, valeur par défaut.
// L’onglet n’est créé qu’au premier enregistrement depuis l’Espace : d’ici là, valeurs par défaut.
function lireInfos_() {
  var brut = {}, f = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(INFOS);
  if (f && f.getLastRow() >= 2) f.getRange(2, 1, f.getLastRow() - 1, 2).getValues().forEach(function (l) { brut[String(l[0]).trim()] = l[1]; });
  var o = {};
  INFOS_DEFAUT.forEach(function (l) {
    var k = l[0], v = k in brut ? brut[k] : l[1];
    if (k === 'ambiance') o[k] = AMBIANCES.indexOf(String(v).trim()) !== -1 ? String(v).trim() : l[1];
    else if (k === 'duree_reservation') o[k] = DUREES.indexOf(String(v).trim()) !== -1 ? String(v).trim() : l[1];
    else if (/_debut$|_fin$/.test(k)) o[k] = jour_(v);
    else if (k === 'annonce') o[k] = String(v == null ? '' : v).replace(/[\u0000-\u001F]/g, ' ').trim().slice(0, ANNONCE_MAX);
    else if (k.indexOf('horaires_') === 0) { var p = plages_(v); o[k] = p === null ? l[1] : p; }
  });
  if (!o.fermeture_debut || !o.fermeture_fin || o.fermeture_fin < o.fermeture_debut) { o.fermeture_debut = ''; o.fermeture_fin = ''; }
  return o;
}

function infosPubliques_() {
  var cache = CacheService.getScriptCache(), enCache = cache.get('infos'), gen = generation_();
  if (enCache) return ContentService.createTextOutput(enCache).setMimeType(ContentService.MimeType.JSON);
  var o = { ok: true, infos: lireInfos_() }, avis = avisPublics_();
  if (avis) o.avis = avis;
  var sortie = JSON.stringify(o);
  if (generation_() === gen) cache.put('infos', sortie, 120);
  return ContentService.createTextOutput(sortie).setMimeType(ContentService.MimeType.JSON);
}

// Enregistrement depuis l’Espace : tout est vérifié avant d’écrire ; à la moindre erreur, rien n’est changé.
function enregistrerInfos_(nouv) {
  if (!nouv || typeof nouv !== 'object') return { ok: false, erreur: 'Réglages illisibles.' };
  var o = lireInfos_(), k;
  for (k in nouv) {
    if (!(k in o)) continue;
    var v = nouv[k];
    if (k === 'ambiance') { if (AMBIANCES.indexOf(v) === -1) return { ok: false, erreur: 'Ambiance inconnue.' }; o[k] = v; }
    else if (k === 'duree_reservation') { if (DUREES.indexOf(v) === -1) return { ok: false, erreur: 'Durée de réservation inconnue.' }; o[k] = v; }
    else if (/_debut$|_fin$/.test(k)) { if (v && !jour_(v)) return { ok: false, erreur: 'Date illisible.' }; o[k] = jour_(v); }
    else if (k === 'annonce') { o[k] = String(v == null ? '' : v).replace(/[\u0000-\u001F]+/g, ' ').trim().slice(0, ANNONCE_MAX); }
    else if (k.indexOf('horaires_') === 0) {
      var p = plages_(v);
      if (p === null) return { ok: false, erreur: 'Horaires du ' + k.slice(9) + ' : une heure de fin est avant l’heure de début.' };
      o[k] = p;
    }
  }
  if (!!o.fermeture_debut !== !!o.fermeture_fin) return { ok: false, erreur: 'Fermeture : indiquez le premier et le dernier jour.' };
  if (o.fermeture_fin && o.fermeture_fin < o.fermeture_debut) return { ok: false, erreur: 'Fermeture : le dernier jour est avant le premier.' };
  var f = feuilleInfos_(), cles = f.getRange(2, 1, f.getLastRow() - 1, 2).getValues();
  // Colonne « valeur » en texte brut : pas de formule possible, dates gardées telles quelles
  f.getRange(2, 2, cles.length, 1).setNumberFormat('@').setValues(cles.map(function (l) {
    var c = String(l[0]).trim(), v = c in o ? String(o[c]) : l[1];
    return [sur_(v)];
  }));
  viderCache_();
  return { ok: true, infos: lireInfos_() };
}

// ───────────────────────────── Avis clients (accueil du site) ─────────────────────────────
// Mêmes règles que js/avis.js (aperçu dans l’Espace) : le script a le dernier mot.

// Texte collé depuis Google : sur une ligne, sans émojis, apostrophes typographiques.
function texteAvis_(t) {
  return String(t == null ? '' : t)
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}\u{20E3}]/gu, '')
    .replace(/[\u0000-\u001F\u007F]+/g, ' ').replace(/'/g, '’').replace(/\s+/g, ' ').trim();
}
// « laurent wael » ou « Salvador BADILLO » → « Laurent W. », « Salvador B. » ; « Sona » reste « Sona ».
function nomAvis_(n) {
  var m = String(n == null ? '' : n).replace(/[\u0000-\u001F\u007F]+/g, ' ').replace(/\s+/g, ' ').trim().split(' ').filter(String);
  if (!m.length) return '';
  var p = m[0];
  if (p === p.toUpperCase() || p === p.toLowerCase()) p = p.toLowerCase().replace(/(^|[-’'])(\S)/g, function (x, a, b) { return a + b.toUpperCase(); });
  return (m.length > 1 ? p + ' ' + m[1].charAt(0).toUpperCase() + '.' : p).slice(0, 40);
}

// Liste complète (masqués compris), ou null tant que l’onglet n’existe pas.
function lireAvis_() {
  var f = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(AVIS);
  if (!f) return null;
  if (f.getLastRow() < 2) return [];
  var an = new Date().getFullYear();
  return f.getRange(2, 1, f.getLastRow() - 1, AVIS_COLONNES.length).getValues().map(function (l) {
    var a = { texte: texteAvis_(l[0]).slice(0, AVIS_MAX_TEXTE), nom: nomAvis_(l[1]), annee: Number(l[2]) || '', etoiles: Number(l[3]) === 4 ? 4 : 5,
      visible: !/^(non|false|0)$/i.test(String(l[4]).trim()), note: String(l[5] || '').trim().slice(0, 150) };
    if (!(a.annee >= 2000 && a.annee <= an)) a.annee = '';
    return a;
  }).filter(function (a) { return a.texte && a.nom; });
}

// Pour le site : les avis affichés, seulement s’il y en a assez (sinon, ceux d’index.html).
function avisPublics_() {
  var l = lireAvis_();
  if (!l) return null;
  l = l.filter(function (a) { return a.visible; }).map(function (a) { return { texte: a.texte, nom: a.nom, annee: a.annee, etoiles: a.etoiles }; });
  return l.length >= AVIS_MIN_VISIBLES ? l : null;
}

// Enregistrement depuis l’Espace : la liste entière remplace l’onglet ; à la moindre erreur, rien n’est changé.
function enregistrerAvis_(liste) {
  if (!Array.isArray(liste)) return { ok: false, erreur: 'Liste d’avis illisible.' };
  if (liste.length > AVIS_MAX) return { ok: false, erreur: AVIS_MAX + ' avis au maximum.' };
  var an = new Date().getFullYear(), lignes = [], visibles = 0;
  for (var i = 0; i < liste.length; i++) {
    var a = liste[i] || {}, texte = texteAvis_(a.texte), nom = nomAvis_(a.nom), annee = Number(a.annee), etoiles = Number(a.etoiles);
    if (!texte) return { ok: false, erreur: 'Un avis n’a pas de texte.' };
    if (texte.length > AVIS_MAX_TEXTE) return { ok: false, erreur: 'Avis trop long (' + AVIS_MAX_TEXTE + ' caractères au plus) : raccourcissez-le.' };
    if (!nom) return { ok: false, erreur: 'Un avis n’a pas de nom.' };
    if (!(annee >= 2000 && annee <= an)) return { ok: false, erreur: 'Année de l’avis de ' + nom + ' illisible.' };
    if (etoiles !== 4 && etoiles !== 5) return { ok: false, erreur: 'Seuls les avis à 4 ou 5 étoiles sont cités.' };
    if (a.visible !== false) visibles++;
    lignes.push([texte, nom, annee, etoiles, a.visible === false ? 'non' : 'oui', texteAvis_(a.note).slice(0, 150)].map(sur_));
  }
  if (visibles < AVIS_MIN_VISIBLES) return { ok: false, erreur: 'Gardez au moins ' + AVIS_MIN_VISIBLES + ' avis affichés sur le site.' };
  var ss = SpreadsheetApp.getActiveSpreadsheet(), f = ss.getSheetByName(AVIS);
  if (!f) {
    f = ss.insertSheet(AVIS);
    enTete_(f, AVIS_COLONNES);
    f.setFrozenRows(1); f.setColumnWidth(1, 520); f.setColumnWidth(2, 140); f.setColumnWidth(6, 320);
    f.getRange('A1').setNote('Avis Google cités sur l’accueil du site, gérés par Mathieu dans l’Espace (écran « Avis clients »).');
  }
  if (f.getLastRow() >= 2) f.getRange(2, 1, f.getLastRow() - 1, AVIS_COLONNES.length).clearContent();
  if (lignes.length) f.getRange(2, 1, lignes.length, AVIS_COLONNES.length).setNumberFormat('@').setValues(lignes);
  viderCache_();
  return { ok: true, avis: lireAvis_() };
}

// ───────────────────────────── Bilan : ventes, visites, e-mail du mois ─────────────────────────────
// Onglet « Ventes » : une ligne par exemplaire vendu (écrite quand Mathieu touche « Vendu » dans l’Espace).
// Onglet « Visites » : une ligne par jour (nombre de visiteurs, pages vues, provenance, pages).
// Le jour en cours est compté dans les propriétés du script, puis rangé dans l’onglet le lendemain.
// Aucune donnée personnelle : pas d’adresse IP, pas de cookie, seulement des nombres.
var VENTES = 'Ventes';
var COLONNES_VENTES = ['date', 'id', 'nom', 'marque', 'categorie', 'etat', 'prix', 'reservation', 'jours_en_rayon'];
var VISITES = 'Visites';
var COLONNES_VISITES = ['date', 'visiteurs', 'pages_vues', 'sources', 'pages'];
var SOURCES = ['google', 'moteurs', 'fiche', 'facebook', 'instagram', 'qr', 'nfc', 'direct', 'autre'];  // qr / nfc : présentoir du comptoir (page /avis)
var VENTES_DEPUIS = '2026-12-04';  // les 13 « vendu » saisis les 1er et 2/12/2026 sont des ventes d’avant le site : hors bilan
var PAGES_MAX = 80;       // pages différentes suivies par jour (au-delà : « autres ») : la propriété VISITES_JOUR tient en 9 Ko
var BILAN_JOURS = 400;    // historique envoyé à l’écran Bilan
var MOIS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

function enTete_(f, colonnes) { f.getRange(1, 1, 1, colonnes.length).setValues([colonnes]).setFontWeight('bold').setBackground('#1C1A19').setFontColor('#E8B84A'); }
function auj_() { return Utilities.formatDate(new Date(), 'Europe/Paris', 'yyyy-MM-dd'); }
function joursEntre_(a, b) {
  a = jour_(a); b = jour_(b);
  if (!a || !b) return '';
  var n = Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8))) / 864e5);
  return n >= 0 ? n : '';
}


function feuilleVentes_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), f = ss.getSheetByName(VENTES);
  if (f) return f;
  f = ss.insertSheet(VENTES);
  enTete_(f, COLONNES_VENTES); f.setFrozenRows(1); f.getRange('A:A').setNumberFormat('@');
  f.getRange('B:F').setNumberFormat('@');
  // Ventes passées : les instruments marqués « vendu » depuis VENTES_DEPUIS (un exemplaire chacun ; réservation inconnue)
  var l = lire_().filter(function (it) { return it.statut === 'vendu' && jour_(it.date_vendu) >= VENTES_DEPUIS; }).map(function (it) {
    return [jour_(it.date_vendu), sur_(it.id), sur_(it.nom), sur_(it.marque), sur_(it.categorie), sur_(it.etat), Number(it.prix) || 0, '', joursEntre_(it.date_ajout, it.date_vendu)];
  }).sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; });
  if (l.length) f.getRange(2, 1, l.length, COLONNES_VENTES.length).setValues(l);
  return f;
}
function noterVente_(it, resa) {
  var a = auj_();
  feuilleVentes_().appendRow([a, sur_(it.id), sur_(it.nom), sur_(it.marque), sur_(it.categorie), sur_(it.etat), Number(it.prix) || 0, resa ? 'oui' : '', joursEntre_(it.date_ajout, a)]);
}
function annulerVente_(id) {
  var f = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(VENTES);
  if (!f || f.getLastRow() < 2) return;
  var n = f.getLastRow(), debut = Math.max(2, n - 199), v = f.getRange(debut, 2, n - debut + 1, 1).getValues();
  for (var i = v.length - 1; i >= 0; i--) if (String(v[i][0]) === String(id)) { f.deleteRow(debut + i); return; }
}

// Verrou à part (celui du document) : compter une visite ne retarde jamais l’Espace ni les réservations
function avecVerrouVisites_(fn, attente) {
  var v = LockService.getDocumentLock();
  if (!v || !v.tryLock(attente)) return;
  try { fn(); } catch (x) {} finally { v.releaseLock(); }
}
function visite_(p) {
  p = p || {};
  var page = String(p.p || '').replace(/[^\w:\-]/g, '').slice(0, 60) || 'autre';
  var nouvelle = p.n === '1', src = SOURCES.indexOf(p.s) !== -1 ? p.s : 'autre';
  avecVerrouVisites_(function () {
    var props = PropertiesService.getScriptProperties(), a = auj_(), j = null;
    try { j = JSON.parse(props.getProperty('VISITES_JOUR') || 'null'); } catch (x) {}
    if (j && j.d !== a) { rangerVisites_(j); j = null; }
    if (!j) j = { d: a, v: 0, p: 0, s: {}, pg: {} };
    j.p++;
    if (nouvelle) { j.v++; j.s[src] = (j.s[src] || 0) + 1; }
    var cle = j.pg[page] || (Object.keys(j.pg).length < PAGES_MAX && JSON.stringify(j).length < 7500) ? page : 'autres';
    j.pg[cle] = (j.pg[cle] || 0) + 1;
    props.setProperty('VISITES_JOUR', JSON.stringify(j));
    bilanDuMois_();
  }, 3000);
}
function rangerVisites_(j) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), f = ss.getSheetByName(VISITES);
  if (!f) { f = ss.insertSheet(VISITES); enTete_(f, COLONNES_VISITES); f.setFrozenRows(1); f.getRange('A:A').setNumberFormat('@'); f.getRange('D:E').setNumberFormat('@'); }
  f.appendRow([j.d, j.v || 0, j.p || 0, JSON.stringify(j.s || {}), JSON.stringify(j.pg || {})]);
  var trop = f.getLastRow() - 1 - 396;  // 13 mois au plus (annoncé dans la politique de confidentialité)
  if (trop > 0) f.deleteRows(2, trop);
}

// Tout ce que l’écran Bilan affiche (le stock et les demandes récentes, l’Espace les a déjà)
function donneesBilan_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var limite = Utilities.formatDate(new Date(Date.now() - BILAN_JOURS * 864e5), 'Europe/Paris', 'yyyy-MM-dd');
  var r = { ventes: [], visites: [], demandes: [] };
  var fv = ss.getSheetByName(VENTES);
  if (fv && fv.getLastRow() >= 2) fv.getRange(2, 1, fv.getLastRow() - 1, COLONNES_VENTES.length).getValues().forEach(function (l) {
    var d = jour_(l[0]); if (!d || d < limite) return;
    r.ventes.push({ d: d, id: String(l[1]), nom: String(l[2]), marque: String(l[3]), cat: String(l[4]), etat: String(l[5]), prix: Number(l[6]) || 0, resa: l[7] === 'oui', jours: l[8] === '' ? null : Number(l[8]) });
  });
  var pages = [];
  var fi = ss.getSheetByName(VISITES);
  if (fi && fi.getLastRow() >= 2) fi.getRange(2, 1, fi.getLastRow() - 1, COLONNES_VISITES.length).getValues().forEach(function (l) {
    var d = jour_(l[0]); if (!d || d < limite) return;
    var src = {}, pg = {};
    try { src = JSON.parse(l[3] || '{}'); } catch (x) {}
    try { pg = JSON.parse(l[4] || '{}'); } catch (x) {}
    r.visites.push({ d: d, v: Number(l[1]) || 0, p: Number(l[2]) || 0, s: src });
    pages.push({ d: d, pg: pg });
  });
  var j = null;
  try { j = JSON.parse(PropertiesService.getScriptProperties().getProperty('VISITES_JOUR') || 'null'); } catch (x) {}
  if (j && j.d) { r.visites.push({ d: j.d, v: j.v || 0, p: j.p || 0, s: j.s || {} }); pages.push({ d: j.d, pg: j.pg || {} }); }
  // Pages les plus vues, déjà additionnées pour chaque période de l’écran (7 jours, 30 jours, 12 mois)
  var a = auj_();
  r.pages = {}; r.presentoirSite = {};
  [7, 30, 365].forEach(function (n) {
    var debut = Utilities.formatDate(new Date(Date.now() - (n - 1) * 864e5), 'Europe/Paris', 'yyyy-MM-dd'), t = {};
    pages.forEach(function (x) { if (x.d >= debut && x.d <= a) Object.keys(x.pg).forEach(function (k) { t[k] = (t[k] || 0) + Number(x.pg[k]); }); });
    r.pages[n] = Object.keys(t).map(function (k) { return [k, t[k]]; }).sort(function (x, y) { return y[1] - x[1]; }).slice(0, 30);
    r.presentoirSite[n] = t['presentoir-site'] || 0;   // clients du présentoir passés sur le site (lien « Voir le site du magasin » de /avis)
  });
  var fd = ss.getSheetByName(DEMANDES);
  if (fd && fd.getLastRow() >= 2) fd.getRange(2, 1, fd.getLastRow() - 1, 2).getValues().forEach(function (l) {
    var d = jourDemande_(l[0]);
    if (d && d >= limite) r.demandes.push({ d: d, t: String(l[1]) });
  });
  return r;
}
function bilan_() {
  var r = donneesBilan_();
  r.ok = true;
  r.aujourdhui = auj_();
  return r;
}

// E-mail du 1er du mois : envoyé une seule fois, à la première visite du site ou ouverture de l’Espace du mois
function bilanDuMois_() {
  var props = PropertiesService.getScriptProperties();
  var mois = auj_().slice(0, 7), fait = props.getProperty('BILAN_MOIS');
  if (fait === mois) return;
  props.setProperty('BILAN_MOIS', mois);
  try { purgerDemandes_(); } catch (x) {}
  if (!fait) return;  // première fois : on commence à compter, premier bilan le mois suivant
  var cle = moisAvant_(mois), m = +cle.slice(5, 7) - 1;
  try {
    MailApp.sendEmail({ to: destinataire_(), name: 'Site L’Accord Parfait',
      subject: '[Site] Bilan de ' + MOIS_FR[m] + ' ' + cle.slice(0, 4), body: texteBilan_(cle) });
  } catch (x) {}
}
// Une fois par mois (avec le bilan) : efface les demandes de plus de 12 mois, comme annoncé dans la politique
// de confidentialité. Les demandes sont rangées par date (ajoutées en bas) : on retire les premières lignes.
function purgerDemandes_() {
  var f = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(DEMANDES);
  if (!f || f.getLastRow() < 2) return 0;
  var limite = Utilities.formatDate(new Date(Date.now() - 365 * 864e5), 'Europe/Paris', 'yyyy-MM-dd'), n = 0;
  var dates = f.getRange(2, 1, f.getLastRow() - 1, 1).getValues();
  for (var i = 0; i < dates.length; i++) {
    var d = jourDemande_(dates[i][0]);
    if (!d || d >= limite) break;  // date illisible : on s’arrête, par prudence
    n++;
  }
  if (!n) return 0;
  var verrou = LockService.getScriptLock();
  if (!verrou.tryLock(10000)) return 0;  // quelqu’un écrit : la purge attendra le mois suivant
  try { f.deleteRows(2, n); viderCache_(); } finally { verrou.releaseLock(); }
  return n;
}
function moisAvant_(c) { var a = +c.slice(0, 4), m = +c.slice(5, 7) - 1; return m ? a + '-' + ('0' + m).slice(-2) : (a - 1) + '-12'; }
function pluriel_(n, un, plusieurs) { return n + ' ' + (n > 1 ? plusieurs : un); }
function texteBilan_(cle) {
  var b = donneesBilan_();
  var an = +cle.slice(0, 4), m = +cle.slice(5, 7) - 1;
  var avant = moisAvant_(cle);
  var nom = MOIS_FR[m] + ' ' + an, nomAvant = MOIS_FR[(m + 11) % 12];
  var dans = function (x, c) { return x.d.slice(0, 7) === c; };
  var nb = function (n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); };
  var eur = function (n) { return nb(n) + ' €'; };
  var l = ['Bonjour Mathieu,', '', 'Voici le bilan du site pour ' + nom + '.', ''];

  var vis = b.visites.filter(function (x) { return dans(x, cle); }), visAv = b.visites.filter(function (x) { return dans(x, avant); });
  var nv = vis.reduce(function (t, x) { return t + x.v; }, 0), nvAv = visAv.reduce(function (t, x) { return t + x.v; }, 0);
  l.push('LE SITE');
  if (!vis.length) l.push('- Visites : pas encore comptées ce mois-là.');
  else {
    l.push('- ' + nb(nv) + ' visiteurs' + (visAv.length && nvAv ? ' (' + nomAvant + ' : ' + nb(nvAv) + ', ' + (nv >= nvAv ? '+' : '−') + Math.abs(Math.round((nv - nvAv) / nvAv * 100)) + ' %)' : ''));
    var src = {}; vis.forEach(function (x) { Object.keys(x.s || {}).forEach(function (k) { src[k] = (src[k] || 0) + Number(x.s[k]); }); });
    var noms = { google: 'Google', moteurs: 'autres moteurs', fiche: 'fiche Google du magasin', facebook: 'Facebook', instagram: 'Instagram', qr: 'QR code du présentoir', nfc: 'puce NFC du présentoir', direct: 'adresse tapée ou favori', autre: 'autres sites' };
    var tot = Object.keys(src).reduce(function (t, k) { return t + src[k]; }, 0);
    var scans = (src.qr || 0) + (src.nfc || 0);
    if (scans) l.push('- Présentoir du comptoir : ' + pluriel_(scans, 'scan', 'scans') + ' (QR code ' + (src.qr || 0) + ', puce NFC ' + (src.nfc || 0) + ')');
    if (tot) l.push('- D’où ils viennent : ' + Object.keys(src).sort(function (x, y) { return src[y] - src[x]; }).slice(0, 3).map(function (k) { return (noms[k] || k) + ' ' + Math.round(src[k] / tot * 100) + ' %'; }).join(', '));
  }
  var dem = b.demandes.filter(function (x) { return dans(x, cle); });
  var compte = function (t) { return dem.filter(function (x) { return x.t === t; }).length; };
  l.push('', 'LES DEMANDES');
  l.push('- ' + pluriel_(compte('réservation'), 'réservation en ligne', 'réservations en ligne'));
  l.push('- ' + pluriel_(compte('commande'), 'demande de commande', 'demandes de commande') + ', ' + pluriel_(compte('partition'), 'partition', 'partitions') + ', ' + pluriel_(compte('message'), 'message', 'messages'));

  var ve = b.ventes.filter(function (x) { return dans(x, cle); });
  l.push('', 'LES VENTES D’INSTRUMENTS (marqués « vendu » dans Mon stock)');
  if (!ve.length) l.push('- Aucune ce mois-là.');
  else {
    var ca = ve.reduce(function (t, x) { return t + x.prix; }, 0), resa = ve.filter(function (x) { return x.resa; }).length;
    l.push('- ' + pluriel_(ve.length, 'vente', 'ventes') + ' pour ' + eur(ca) + (resa ? ', dont ' + resa + ' après une réservation en ligne' : ''));
    var j = ve.filter(function (x) { return x.jours != null; });
    if (j.length) l.push('- Temps moyen en rayon : ' + Math.round(j.reduce(function (t, x) { return t + x.jours; }, 0) / j.length) + ' jours');
    var cats = {}; ve.forEach(function (x) { cats[x.cat] = (cats[x.cat] || 0) + 1; });
    var top = Object.keys(cats).sort(function (x, y) { return cats[y] - cats[x]; })[0];
    if (top) l.push('- Rayon le plus vendu : ' + top + ' (' + cats[top] + ')');
  }
  var stock = lire_().filter(function (it) { return it.statut !== 'vendu'; });
  var pieces = 0, valeur = 0;
  stock.forEach(function (it) { var q = stockDe_(it).q; pieces += q; valeur += q * (Number(it.prix) || 0); });
  l.push('', 'EN RAYON AUJOURD’HUI', '- ' + nb(pieces) + ' pièces pour ' + eur(valeur));
  l.push('', 'Le détail jour par jour, avec les courbes : Mon stock › Mon bilan.');
  return l.join('\n');
}

// ───────────────────────────── Mémoire (CacheService) ─────────────────────────────
// Le catalogue du site et l’écran de l’Espace sont gardés 6 heures : relire le tableur prend 1 à 3 secondes.
// Tout changement fait par le site ou l’Espace vide la mémoire (viderCache_), et une modification faite
// à la main dans le tableur aussi (onEdit) : le site n’est donc jamais en retard.
var CACHE_DUREE = 6 * 3600;
var CACHE_MORCEAU = 40000;  // CacheService : 100 Ko au plus par valeur (un caractère accentué compte double)

function cacheLire_(cle) {
  var c = CacheService.getScriptCache(), n = Number(c.get(cle + '#n'));
  if (!n) return null;
  var cles = []; for (var i = 0; i < n; i++) cles.push(cle + '#' + i);
  var m = c.getAll(cles), s = '';
  for (i = 0; i < n; i++) { if (m[cles[i]] == null) return null; s += m[cles[i]]; }
  return s;
}
// gen : la « génération » lue AVANT de relire le tableur. Si viderCache_ est passé entre-temps (quelqu’un a écrit
// pendant la lecture), la copie est peut-être déjà périmée : on ne la garde pas.
function generation_() { return CacheService.getScriptCache().get('generation') || '0'; }
function cacheEcrire_(cle, s, gen) {
  if (generation_() !== gen) return;
  var o = {}, n = Math.ceil(s.length / CACHE_MORCEAU);
  for (var i = 0; i < n; i++) o[cle + '#' + i] = s.substr(i * CACHE_MORCEAU, CACHE_MORCEAU);
  o[cle + '#n'] = String(n);
  try { CacheService.getScriptCache().putAll(o, CACHE_DUREE); } catch (x) { /* trop gros : on relira le tableur */ }
}
function texteJson_(s) { return ContentService.createTextOutput(s).setMimeType(ContentService.MimeType.JSON); }

// Écran de l’Espace : stock complet, demandes des clients et paramètres, en une seule réponse
function stockEspace_() {
  var enCache = cacheLire_('espace');
  if (enCache) return texteJson_(enCache);
  var gen = generation_();
  var sortie = JSON.stringify({ ok: true, items: lire_(), rayons: lireRayons_(), demandes: listeDemandes_().items, infos: lireInfos_() });
  cacheEcrire_('espace', sortie, gen);
  return texteJson_(sortie);
}

function viderCache_() {
  var c = CacheService.getScriptCache();
  c.put('generation', String(Date.now()), CACHE_DUREE);
  c.removeAll(['catalogue#n', 'espace#n', 'infos']);
}

// Modification à la main dans le tableur (déclencheur simple, rien à installer)
function onEdit() { viderCache_(); }

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
