# Décisions de conception (V1)

Chaque fois qu'un point était ambigu, l'option la plus simple a été retenue.

## Dépôt / mise en ligne
- La session de développement n'avait pas le droit de créer un dépôt GitHub : le projet a été préparé localement puis poussé dans le dépôt créé par le propriétaire.
- Dépôt **public** : GitHub Pages est gratuit pour les dépôts publics.
- `vite.config.js` utilise `base: './'` (chemins relatifs) : le jeu fonctionne sur `https://<utilisateur>.github.io/<repo>/` quel que soit le nom du dépôt.
- Déploiement via GitHub Actions (`actions/deploy-pages`), Source Pages = « GitHub Actions ».

## Modèle et animation
- Modèle : `Xbot.glb` du dépôt three.js (squelette Mixamo, pose en T avec rotations de repos nulles, ce qui simplifie l'IK).
- Toutes les animations sont procédurales : posture et frappes définies par des cibles de mains/pieds dans le repère du combattant, résolues par une IK analytique à deux os ; rotations du bassin/colonne/tête interpolées. Chaque frappe : anticipation (armé, ~45 % du démarrage), extension accélérée jusqu'à l'impact, maintien pendant la fenêtre active, retour en garde lent.
- Pas de pas animés : un système de « pieds plantés » déclenche un pas dès qu'un pied s'éloigne de sa position idéale.
- Gants : ellipsoïdes attachés aux os des mains (le modèle n'en a pas).
- Couleurs : le matériau colore chaque sommet selon sa hauteur dans la pose de repos (short entre mi-cuisse et taille).
- Garde orthodoxe (gauche devant) pour les deux combattants. Les coups de pied partent de la jambe arrière (droite).

## Contrôles
- Avec la caméra TV latérale (joueur à gauche de l'écran), les touches sont relatives à l'écran : D = avancer vers l'adversaire, Q = reculer, Z/S = tourner autour. Les flèches font la même chose ; W/A sont acceptés pour les claviers QWERTY.
- Chaque touche de frappe vise une zone fixe : J, K, I, O = tête ; U (crochet) = corps ; L = jambes.
- Une frappe pressée pendant la récupération est mise en tampon pour enchaîner les combinaisons.

## Combat
- Collisions : sphère du poing (ou points du tibia/pied) contre sphère de tête et capsules du corps et des jambes de l'adversaire, testées pendant la fenêtre active.
- La « santé » baisse moins vite que les dégâts bruts (facteurs tête 0,3 / corps 0,45 / jambes 0,5) pour que les combats durent plusieurs rounds.
- Blocage : -78 % de dégâts (-40 % pour les low kicks), coûte 75 % du coût en stamina du coup reçu ; si la stamina manque, la garde cède.
- Esquive : ~0,3 s d'invulnérabilité, coûte de la stamina, petit délai de récupération.
- Contre (frapper pendant la frappe adverse) : +30 % de dégâts.
- Sonné : accumulation de « choc » à la tête ; au-delà d'un seuil, le combattant titube ~3 s (pas d'attaque ni d'esquive).
- Knockdown : chance sur gros coup à la tête (selon la santé restante), ou santé du corps/des jambes à 0. Le combattant tombe en ragdoll amorti puis se relève (à genou puis debout). 3 knockdowns = TKO.
- KO : santé de la tête à 0 ou impossibilité de se relever. Ragdoll complet.
- TKO de l'arbitre : trop de coups encaissés sans répondre (compteur qui diminue avec le temps).
- Pas de combat au sol : on ne peut pas frapper un adversaire à terre.
- Le chrono est en pause pendant un knockdown.
- Récupération entre les rounds : +60 stamina, +18 tête, +15 corps, +15 jambes ; les marques restent.

## Juges
- Score de round = coups significatifs + 0,12 × dégâts + 10 × knockdowns + agressivité (temps passé à avancer, coups tentés). 3 juges avec ±12 % de variation. 10-9, 10-8 si domination ou 2 knockdowns d'écart, 10-10 si très serré.
- Coup significatif = coup porté non bloqué.

## Sang et blessures
- Texture de dégâts 1024×512 peinte dans un canvas (atlas tête / torse / jambes) ; coordonnées calculées par projection cylindrique dans la pose de repos.
- Rougeurs à chaque coup, hématomes après ~22 points de dégâts à la tête, coupure d'arcade vers 38, nez vers 62 ; les coupures coulent sur la texture et font tomber des gouttes.
- Gouttes au sol : InstancedMesh, 260 maximum (70 en violence réduite, 0 en Off).
- Violence Off : ni sang, ni coupures (rougeurs et sueur seulement).

## Rendu
- Projecteurs (spots PBR, ombres PCF douces), tone mapping ACES, environnement RoomEnvironment très atténué.
- Post-process : SSAO (qualité haute uniquement), bloom léger, vignettage, désaturation au KO, pulsation rouge quand le joueur est en danger.
- Qualité basse : 2 spots au lieu de 4, une seule ombre, pas de SSAO, foule réduite, résolution réduite.
- Public : capsules instanciées + flashs ; logo et sponsors inventés (IRONCAGE FC à l’origine, MFC depuis la V5, etc.).

## Arbitre
- Troisième personnage (même modèle) qui se tient à distance, s'interpose lors des knockdowns et agite les bras à l'arrêt du combat.

## V2 — mobile, PWA, Vercel, frappes, modèles réalistes
- **Frappes qui ne partaient pas** : une touche pressée pendant une autre action (coup encaissé, esquive, fin d'un coup) était perdue. Ajout d'un *buffer* : la frappe est mémorisée 0,6 s et part dès que possible (enchaînements inclus). Même chose pour l'esquive (0,3 s).
- Un coup lancé un peu trop loin avance automatiquement jusqu'à 40 cm de plus (« aimantation ») ; chaque coup a une distance idéale. Le crochet et l'uppercut restent des coups courts.
- Simulation découpée en pas de 1/60 s maximum : sur un téléphone lent, les coups ne « traversent » plus la cible.
- **Mobile** : joystick flottant à gauche, boutons à droite (Pointer Events, multi-touch). Détection par `(pointer: coarse)` ; forçable avec `?touch`. Plein écran + verrouillage paysage au début du combat quand le navigateur l'autorise ; sinon un écran demande de tourner le téléphone.
- Sur téléphone, la qualité par défaut est « Basse » (modifiable dans le menu).
- **PWA** : `vite-plugin-pwa`, mise à jour automatique, cache de tous les fichiers (y compris les modèles, jusqu'à 40 Mo chacun). Icônes générées (octogone rouge « IC FC »).
- **Vercel** : `vercel.json` (framework Vite, sortie `dist`, `sw.js` jamais mis en cache). Les chemins sont relatifs (`base: './'`), donc le même build marche sur GitHub Pages et Vercel.
- **Modèles réalistes** : n'importe quel personnage au squelette Mixamo (`.fbx` ou `.glb`) déposé dans `public/models` sous le nom `fighter-red`, `fighter-blue` ou `fighter`. Normalisation automatique (orientation, taille 1,80 m, pieds au sol), conservation de ses textures, seul le short est recoloré. L'animation reste procédurale : aucune animation Mixamo n'est nécessaire. Testé avec un avatar ReadyPlayerMe et des personnages Mixamo (GLB et FBX). Aucun modèle réaliste n'est livré par défaut car leurs licences interdisent la redistribution dans un dépôt public.

## V2.1 — personnages réalistes fournis
- Les deux modèles fournis (Sketchfab, 3dUVpro, CC BY 4.0) sont des statues sans squelette. Plutôt que de dépendre d'un logiciel externe, un outil maison `tools/autorig.mjs` crée un squelette Mixamo : repères placés à la main dans `tools/rigs/*.json` (vérifiés sur des vues de face/profil), recentrés automatiquement au milieu de chaque membre, puis poids de peau = distance aux os avec test de visibilité dans le maillage (le bras ne tire pas le torse), lissés sur le maillage.
- Le combattant MMA est sculpté **en garde** (bras pliés) : le calcul IK utilise maintenant le vrai axe de pli du coude quand le membre est plié au repos.
- Leur matériau d'origine (« specular-glossiness » + émissif) n'est plus géré par three.js : on garde seulement la texture couleur en matériau PBR standard (fichiers 2,6 Mo au lieu de 5 à 8 Mo).
- Les gants étant modélisés, le jeu n'ajoute pas ses gants ; le short garde sa couleur d'origine ; la garde est abaissée pour ne pas cacher le visage (réglage `guardDrop`).
- Rouge = MMA Fighter (gants rouges), bleu = le boxeur (gants noirs). Les noms affichés restent les noms fictifs du jeu. Crédits CC BY affichés dans le menu et le README.

## V3 — 5 combattants, niveaux, coups chargés, attaques spéciales
- **Personnages** : les 5 modèles fournis remplacent les anciens (MMA Fighter / boxeur supprimés). Xbot reste l'arbitre.
- **Niveaux** (choix fait : le plus simple et le plus lisible) : Diego = Débutant, Malik = Intermédiaire, Leo = Pro (personnage principal, sélectionné par défaut), Kane = Pro (le 2ᵉ pro), Sven = Légende.
- **Choix des combattants** : écran de sélection après « Combat rapide ». Le niveau de l'adversaire choisi fixe la difficulté de l'IA (débutant → facile, intermédiaire → normal, pro → difficile, légende → très difficile). Le bouton « Difficulté » du menu est supprimé.
- **Squelettes** : les 5 modèles partagent le même maillage (mêmes sommets). Leo est rigué à partir de repères (`tools/rigs/leo.json`) ; les 4 autres reprennent ses poids de peau, et chaque articulation est déplacée selon le déplacement des sommets voisins (mode `--variants`).
- **Frappes propres à chaque combattant** (6 chacun) et nouvelles frappes : crochet au corps, overhand, coude, genou, middle kick. Attaques spéciales : superman punch, haymaker, rafale, genou volant, coup de pied retourné. La jauge SPÉCIAL se remplit en touchant (un peu en encaissant). Une attaque spéciale lancée n'est pas arrêtée par un petit coup.
- **Statistiques** : puissance, vitesse, défense (garde), menton (coups à la tête), cardio (énergie) — les légendes frappent plus fort et encaissent mieux.
- **Coup chargé** : maintenir la touche (0,65 s max) : jusqu'à +85 % de puissance, coûte de l'énergie pendant la charge.
- **Enchaînements rapides** : jusqu'à 2 frappes mémorisées ; le moment où la frappe suivante peut partir dépend de l'énergie et de la vitesse du combattant.
- **Défense réaliste** : parade (garde levée moins de 0,2 s avant l'impact), garde qui laisse passer plus les coups au corps / coudes / pieds, low kick « checké » (fait mal à l'attaquant), contre après esquive ou parade (+30 %), coup qui cueille l'adversaire en train d'armer.
- **Précision** : chaque coup vise une zone ; s'il frôle d'abord une autre zone (ex. uppercut qui monte le long du torse), il continue jusqu'à la zone visée. Le pas d'appui suit l'adversaire juste ce qu'il faut. Le coude et le genou ont été corrigés (le coude ne touchait jamais ; le genou partait sur le côté). Vérifié par un test automatique : chaque frappe de chaque combattant touche à sa distance.
- **Dégâts** : réduits pour des combats plus longs (les combats IA contre IA de même niveau durent en général 1 à 2 rounds) ; knockdown sur gros coup propre, accumulation de coups à la tête ou fatigue du corps / des jambes.
- **Chutes** : en deux temps — les jambes lâchent (animation dans le sens du coup), puis la physique prend la suite avec la même vitesse, muscles qui se relâchent progressivement.
- **Caméra** : à l'intérieur de la cage, proche, cadre toujours les deux combattants en entier ; elle tourne doucement autour d'eux sans changer de côté. Sur téléphone, l'angle s'élargit au lieu de sortir de la cage.
- **Déplacements** : plus lents et plus lourds (inertie), pas de côté beaucoup plus légers ; esquives gauche / droite / arrière conservées.
- **Portraits** de l'écran de sélection : rendus par le jeu lui-même (`public/portraits`).
- **Cache hors ligne** : les combattants sont mis en cache au premier chargement (et non tous au démarrage) pour ne pas télécharger 11 Mo d'un coup sur téléphone.

## V4 — nouveaux personnages, carrière, coups chargés courts, plus d'arbitre
- **Personnages refaits** : les modèles fournis (jugés trop grossiers) sont remplacés par des personnages générés par un outil maison (`tools/humans/build.py`) à partir des données **MakeHuman (CC0)** : anatomie propre, vrai squelette Mixamo et poids de peau, yeux séparés, peau peinte (teint, rougeurs, lèvres, cheveux ras, barbe, sourcils, relief musculaire, occlusion ambiante), short séparé. Choix le plus simple : tout est généré sans logiciel externe ni licence restrictive. Les anciens fichiers source et l'outil `autorig` sont supprimés (ils restent dans l'historique git).
- Les données MakeHuman sont copiées dans `tools/humans/mh` en ne gardant que les morphologies utilisées (taille du dépôt).
- **Os de cassure** : un os au milieu de chaque avant-bras et de chaque tibia permet de plier le membre au milieu (bras / jambe cassé). Le reste du jeu (IK, ragdoll) ignore ces os.
- **Membres cassés** (choix le plus simple) : bloquer des coups de pied abîme le bras qui reçoit le coup ; un low kick checké abîme le tibia (jambe arrière) de celui qui frappe. Quand la solidité tombe à zéro : membre plié, craquement, arrêt du combat « TKO (bras cassé) » ou « TKO (jambe cassée) ». « BRAS TOUCHÉ » s'affiche quand le bras est très abîmé. Il faut en général une dizaine à une vingtaine de coups bloqués : c'est rare.
- **Coup chargé** : charge maximale 0,3 s (au lieu de 0,65 s), jusqu'à +60 % de puissance selon la durée d'appui. Pendant la charge, on encaisse 25 % de plus et un coup reçu interrompt toujours la charge.
- **Arbitre supprimé** (il provoquait des bugs). Les arrêts de combat restent identiques, sans personnage. Xbot ne sert plus que de modèle de secours, chargé seulement si un fichier manque.
- **Coup bloqué** : petit bruit sourd, texte « BLOQUÉ » sur le côté (petit), aucune giclée de sang ni marque, juste une petite bouffée de sueur sur la garde.
- **Menu carrière** : le joueur incarne toujours « le Rookie » (nom modifiable). 5 adversaires = 5 niveaux (Diego 1, Malik 2, Kane 3 « Confirmé », Leo 4 « Pro », Sven 5 « Légende ») débloqués un par un. Un nouveau niveau d'IA « confirmé » a été ajouté entre normal et difficile.
- **Progression** : points par combat (victoire 2 + niveau, défaite 1), 1 point = +0,04 dans une statistique (départ 0,88, maximum 10 améliorations par statistique, soit 1,28). Corps en 3 stades selon le nombre d'améliorations (0–6, 7–15, 16+). Sauvegarde dans le navigateur (`ironcage-career-v1`).
- Tous les personnages gardent la taille de 1,80 m en jeu (les distances de frappe sont réglées pour cette taille).

## V5 — Mayer Fighting Club : réalisme, blessures, replays, son
### Recherche (ce que font les meilleurs jeux)
- **EA UFC 5** (« Real Impact System ») : coupures, bleus et gonflements sur 8 zones avec plusieurs niveaux, gênes en combat
  (vision, respiration, jambes), gêne qui diminue après ~30 s sans être touché et au round suivant, arrêts médicaux, icônes de dégâts dans le HUD.
  Sources : [gameplay](https://www.ea.com/games/ufc/ufc-5/gameplay),
  [icônes de dégâts](https://www.ea.com/games/ufc/ufc-5/tips-and-tricks/stamina-health/damage-icons),
  [présentation du gameplay](https://www.ea.com/games/ufc/ufc-5/news/ufc-5-gameplay),
  [gameplay authentique](https://careers.ea.com/games/ufc/ufc-5/features/authentic-gameplay).
- **Undisputed** (boxe) : jeu de jambes en pas et pivots, combattant « à plat » quand il est fatigué, angles, feintes.
  Sources : [fonctionnalités](https://playundisputed.com/features),
  [Xbox Wire](https://news.xbox.com/en-us/2024/10/08/how-undisputed-enables-you-to-forge-your-own-boxing-path/),
  [aperçu Shacknews](https://www.shacknews.com/article/141262/undisputed-preview-pax-west-2024).
- **Fight Night Champion** : fatigue par répétition (un même coup répété fatigue ces muscles), états « sonné ».
  Sources : [EA — gérer son endurance](https://www.ea.com/news/managing-your-stamina),
  [Engadget](https://www.engadget.com/2011-01-12-fight-night-champion-producer-details-stamina-endurance-upgrade.html),
  [test GameSpot](https://www.gamespot.com/reviews/fight-night-champion-review/1900-6301478/).

### Musique (droits d'auteur)
- Le morceau fourni (Gio Pika, « Буйно голова ») est une chanson commerciale protégée : il n'est **ni copié dans le dépôt ni publié**
  (risque de retrait DMCA du dépôt GitHub). Il a seulement servi de référence d'ambiance (tempo, tonalité, sons graves).
- À la place : **thème MFC original** composé par programme (`tools/music/compose.py` : trap sombre en ré mineur harmonique, 150 BPM,
  36 mesures qui bouclent sans coupure) et option **« Ma musique »** : le joueur choisit un fichier sur son appareil ; il est gardé
  dans le navigateur (IndexedDB) et n'est jamais envoyé ni publié.

### Choix de conception
- **Nom** : Mayer Fighting Club (MFC) partout (titre, logo au sol, icônes, PWA). Les clés de sauvegarde (`ironcage-career-v1`,
  `octogone-mma-settings-v1`) sont gardées pour ne pas perdre les carrières existantes.
- **Classement MFC** : Diego N°4, Malik N°3, Kane N°2, Leo N°1, Sven champion. Battre un adversaire fait monter le joueur à sa place.
- **Tremblement au sol corrigé** : la cause était les contraintes d'articulation de cannon-es (ConeTwistConstraint) dont les axes de
  torsion de référence ne correspondaient pas entre les deux os : les articulations étaient « violées » dès le départ et le solveur
  vibrait. Remplacées par une articulation maison aux axes cohérents, genoux et coudes en charnière, physique à 120 Hz avec
  interpolation, 20 itérations, et un corps qui « s'endort » quand il ne bouge plus. Le corps se pose en ~2 s puis ne bouge plus.
- **Blessures** : peintes dans une texture par combattant qui suit la disposition UV commune des personnages MakeHuman ; 33 sites
  repérés automatiquement sur chaque modèle (yeux, os). Gonflements par déformation des sommets dans le shader (la paupière
  descend jusqu'à fermer l'œil). 5 niveaux de bleus comme dans UFC 5 ; rendements décroissants pour que les gros gonflements
  arrivent surtout en fin de combat. Coupures surtout aux coudes, puis genoux, coups de pied et gros coups de poing.
- **Coup chargé** : jusqu'à **×2** de puissance à pleine charge (au lieu de +60 %) et il traverse mieux la garde ; en contrepartie,
  pendant la charge on encaisse 40 % de plus.
- **Qualité de frappe** : la distance au moment de l'impact compte (bonne distance = pleine puissance, trop près = étouffé, trop loin = effleuré).
- **Fatigue par répétition** (Fight Night Champion) : un coup répété coûte plus d'énergie et fait moins mal ; elle redescend avec le temps.
- **Coup dans le vide** : plus de fatigue et récupération plus longue ; le bras / la jambe et le corps partent trop loin.
- **Feinte** (Undisputed) : garde + frappe = la frappe s'arrête à mi-armé (le plus simple sur clavier et tactile, sans nouveau bouton). *Supprimée en V6 (voir plus bas).*
  L'IA feinte aussi, et réagit aux feintes du joueur.
- **Knockdowns** : la probabilité dépend surtout de l'usure (santé de la tête), de la puissance propre du coup (au carré, plafonnée),
  des contres et de l'état sonné ; un combattant frais ne tombe presque jamais sur un coup moyen. Réglé par des centaines de combats
  IA contre IA : entre combattants de même valeur, environ la moitié va à la décision.
- **Rythme de l'IA** : après chaque combinaison, temps de récupération (plus long si fatiguée) pendant lequel elle tourne, mesure la
  distance et feinte ; combinaisons surtout de 1 ou 2 coups ; aux niveaux élevés elle choisit ses coups selon les blessures adverses.
- **Pivot des pieds et talons** : ajoutés à l'animation procédurale (pied arrière pour le direct, pied avant pour le crochet, pied d'appui
  pour les coups de pied et le genou), avec transfert du poids du corps.
- **Jeu de jambes** : pas glissés (pied du côté du déplacement en premier), correction de trajectoire pour tourner autour de
  l'adversaire à distance constante, vitesse légèrement réduite (1,25 m/s en avançant), poussée à chaque pas, boiterie.
- **Replays** : les 4,2 dernières secondes sont enregistrées en continu (positions + rotations des os, 60 images/s) et rejouées au
  ralenti autour de l'impact ; le HUD est masqué pendant le replay.
- **Médecin** : seulement pour une coupure très profonde (gravité ≥ 0,95) près de l'œil, une fois par coupure ; arrêt possible mais rare.
- **Police du titre** : Anton (licence SIL OFL, incluse) pour un titre identique sur iPhone, Android et ordinateur
  (Impact n'existe pas sur téléphone).

## V6 — jeu plus rapide, aide des commandes retirée, coups et animations corrigés
Demande : « le gameplay est lent », « vire le truc qui montre les commandes », « bugs d'animation dans les corps »,
« des coups qui buguent, qui s'enchaînent trop vite mais ne touchent pas ».

### Causes trouvées (mesurées avant de corriger)
- **Coups qui ne touchent pas** : retaper la touche d'un coup déjà lancé faisait revenir le bras en arrière (la touche tenue
  relançait la « charge » du coup en cours). Test : 8 appuis rapides sur le jab → le 1er jab reculait 6 fois et seuls 3 jabs
  partaient. Après correction : 5 jabs, 5 touchés, aucun retour en arrière. La charge ne vaut plus que pour l'appui qui a lancé le coup.
- **Feinte (V5)** : garde tenue + frappe = feinte. Sur téléphone (bouton GARDE tenu) ou au clavier (Espace tenu), tous les coups
  s'arrêtaient à mi-chemin. **Supprimée** (joueur et IA) : on peut maintenant frapper sans lâcher la garde.
- **Sauts d'animation** (détecteur image par image sur des combats entiers) : début de coup sans transition quand on enchaîne,
  coudes / genoux qui se retournaient (pôle de l'IK presque dans l'axe du bras), pied qui se téléportait au sol quand un coup de
  pied était interrompu, genou arrière qui tremblait au début de chaque pas (talon qui retombait d'un coup), retombée instantanée
  après un superman punch enchaîné, poing qui accélérait trop à la dernière image, crochet qui tournait le buste à l'envers,
  élan du corps qui glissait (jusqu'à 15 cm par image), tête montée sur ressort, visage « en gelée » à l'impact.
  Résultat : de ~120 sauts (jusqu'à 57 cm) à ~13 petits (≤ 16 cm, transitions rapides) pour 2 combattants sur 2 min 15.
- **Lenteur** : ralenti sur chaque gros coup, knockdown de 6 à 10 s (replay + relevé lent), K.O. → écran de fin ≈ 13 s,
  pause de 10 s entre les rounds, IA qui se reposait 2,5 à 5 s après chaque attaque, frappes et déplacements lents, et sous 20 images/s
  tout le jeu passait au ralenti (téléphones).

### Choix
- **Aide des commandes** retirée de l'écran de combat (et de la pause) ; la liste des frappes du combattant est dans Pause → Contrôles
  (choix le plus simple pour garder l'information sans rien afficher en combat).
- **Frappes ~20 % plus rapides** (surtout le retour en garde), énergie basse = au pire 25 % plus lent (avant 38 %).
- **Enchaînements selon le membre** : l'autre main part après 12 % du retour, le même bras après 50 %, après un coup de pied 72 %
  (le pied doit se poser), après une attaque spéciale 60 %. Chaque coup part de la pose actuelle (fondu sur l'armé).
- **Pas d'appui** : quand l'adversaire est un peu loin, le pied avant fait un vrai pas avec le coup (aimantation jusqu'à 42 cm pour
  les poings, 14 cm pour les coups de pied, 50 cm au total) ; un grand pas rend le coup un peu plus lent. Le pied d'appui suit
  le corps sur les coups de pied et genoux.
- **IK** : plan du coude / genou stabilisé (on garde le pli précédent quand le pôle devient ambigu, rotation limitée à 6 cm par image).
- **Déplacements** : 1,7 m/s en avançant, 1,45 m/s en reculant, latéral ×0,72, départs / arrêts plus vifs.
- **Temps** : plus de ralenti sur les coups normaux (seulement les attaques spéciales, court), arrêt sur image à l'impact plus court,
  coup encaissé 0,1 s + dégâts × 0,01, sonné 1,2 s + étourdissement / 60, esquive 0,36 s.
- **Knockdown** : pas de replay pendant le combat (le coup revient en « meilleur coup du round » à la pause) ; relevé après
  1,3 à 2,9 s, en 1,15 s. Mesuré : reprise en 2,9 à 3,7 s (avant 6 à 10 s).
- **K.O.** : ralenti 1,1 s, replay ≈ 3 s, écran de fin ≈ 1,5 s après. Replays raccourcis (vitesse normale puis gros ralenti autour de l'impact).
- **Pause entre les rounds** : 6 s (Entrée ou le bouton pour passer).
- **IA** : repos de 0,75 à 2,8 s selon le niveau (avant 2,3 à 5 s), plus agressive, sans feintes.
- **Téléphones lents** : vraie vitesse jusqu'à 12 images/s (avant 20) ; gonflements envoyés à la carte graphique 8 fois/s au plus.
- **Équilibre** (combats IA contre IA, mêmes stats) : 15 combats → 2 décisions, les autres finis aux rounds 2-3 (plus d'action,
  combats plus courts). Carrière avec le Rookie sans amélioration : bat Diego et Malik, perd contre Kane, Leo et Sven (il faut
  progresser), comme en V5.

## V7 — garde, endurance, catégories de poids, argent, boutique, salle de sport, boss, blessures
Demande : garde plus réactive (même un très bon combattant ne pouvait pas se défendre sous une rafale), endurance cohérente
(on ne doit pas enchaîner aussi vite fatigué), bras mal formés sur certains coups, personnages de meilleure qualité aux physiques
différents, catégories de poids, déplacements plus réalistes, argent gagné en combattant, 3 menus (Compétition, Boutique,
Salle de sport), tatouages / gants / shorts, entraînements payants, un boss ultra musclé presque imbattable, meilleures esquives,
blessures plus réalistes (bras et jambes qui cassent, bleus), plus de dynamisme.

### Combat
- **Garde** : la demande de garde est prise en compte même pendant le retour d'un coup (la main revient directement en garde) ;
  elle monte vite (réflexe) et redescend plus lentement ; plus lourde quand on est épuisé.
- **Sous une rafale** : après un très court sursaut, on peut se couvrir même si l'on encaisse encore (un combattant n'est plus
  « bloqué » dans l'animation de coup reçu) ; un combattant déjà sonné ne cumule pas indéfiniment. L'IA se couvre aussi
  (probabilité selon le niveau, de 25 % à 95 %), puis contre à la fin de la rafale.
- **Endurance** : la fatigue commence sous 70 % d'énergie et grandit en douceur. Fatigué : départ jusqu'à 30 % plus lent, retour
  en garde jusqu'à 65 % plus lent, puissance jusqu'à -35 %, enchaînements plus tardifs ; sous 12 % d'énergie, chaque coup doit
  revenir en garde avant le suivant. Mesuré (jab / direct martelés, énergie fixée) : 180 coups/min à 100 %, 150 à 50 %, 135 à 35 %,
  105 à 20 %, 90 à 10 %.
- **Réserve de fond** : chaque effort entame la réserve du combat ; l'énergie maximale baisse (partie grisée de la barre) et ne
  revient qu'en partie entre les rounds. Se déplacer beaucoup fait aussi moins récupérer.
- **IA et fatigue** : elle souffle plus longtemps entre deux attaques quand elle est fatiguée (× 2,5 au maximum), attaque et contre
  moins souvent (jusqu'à -45 % / -50 %), les meilleures lèvent le pied plus tôt (sous 34 % d'énergie au lieu de 26 %), et un adversaire
  essoufflé n'est « une proie » que si l'on a soi-même plus d'énergie que lui.
- **Esquives** : choisies selon le coup (rotation du buste contre les coups droits, passage sous les crochets, retrait contre les
  coups de pied) ; se baisser devant un uppercut ou un genou est puni (« EN PLEIN DEDANS »). Mouvement explosif puis tenu.
  On peut sortir de la fin d'un coup par une esquive (pas pendant l'armé).
- **Bras** : l'omoplate (clavicule) accompagne le bras (protraction sur un direct, élévation sur un crochet) ; le bras n'est jamais
  tendu à 100 % (coude très légèrement fléchi) ; uppercut qui part du plexus, coude collé, avec la poussée des jambes.

### Catégories de poids
- Choix le plus simple : 3 catégories (légers 70 kg, moyens 84 kg, lourds 110 kg), chacune avec 3 adversaires.
- Une catégorie change : la taille de tout le corps (0,965 / 1 / 1,045 : allonge comprise), la masse (0,85 / 1 / 1,3 : recul sous
  les coups, élan), la vitesse de déplacement (1,06 / 1 / 0,93) et les statistiques (légers : +vitesse, +cardio, -puissance ;
  lourds : +puissance, +menton, -vitesse, -cardio). L'inertie dépend de la masse (un lourd démarre et s'arrête moins vite).
- Le joueur choisit sa catégorie librement (gratuit) ; un modèle de corps par catégorie (`player_leger/moyen/lourd`).
- Les 3 anciens adversaires « rookie » ont été retirés (modèles et portraits supprimés).

### Argent et carrière
- Bourses : Espoir 1 000 €, Prétendant 2 500 €, Champion 6 000 €, boss 15 000 € ; +25 % pour une victoire avant la limite
  (K.O. / TKO / arrêt) ; défaite : 30 % de la bourse ; revanche contre un adversaire déjà battu : 50 % ; match nul : la bourse de
  défaite, sans compter de défaite.
- Niveau de l'IA selon le rang : Espoir = facile, Prétendant = confirmé, Champion = légende, boss = « boss » (réflexes, parades
  et contres au-dessus du niveau légende).
- Ancienne carrière (points) convertie : 1 point non dépensé = 400 €, adversaires battus conservés, ceintures déduites.
- Le boss (Dante Kross « L'Empereur », hors catégorie) est débloqué par la première ceinture. Ses statistiques dépassent celles
  d'un joueur entraîné au maximum (puissance 1,42, vitesse 1,3, défense 1,36, menton 1,42, cardio 1,36) et son IA est au-dessus
  du niveau légende. Test : 4 combats contre un joueur au maximum (lourd, moyen, léger) piloté par l'IA légende → 4 victoires du
  boss (3 décisions unanimes, 1 arrêt médical). Presque imbattable, mais pas impossible pour un joueur adroit.
- Gants clairs (blanc, jaune, néon) : couleur un peu atténuée, sinon ils « brillaient » comme des lampes à cause du bloom.

### Salle de sport
- 5 entraînements (puissance, vitesse, défense, menton, cardio), 10 niveaux chacun, +0,04 par niveau (base 0,88).
  Prix : 250 € + 150 € par niveau déjà atteint (un niveau 10 complet coûte 9 250 € par statistique).
- Le corps du joueur se muscle avec les entraînements : forme « musclé » (morph glTF) ajoutée au modèle du joueur, intensité selon
  les niveaux (la puissance compte le plus). Après une séance, le combattant fait un coup en rapport avec ce qu'il a travaillé.

### Boutique
- Gants (0 à 1 500 €), shorts (0 à 2 000 €), tatouages (400 à 2 000 €). Essai gratuit sur le combattant avant l'achat, caméra qui
  se place sur la zone, achats gardés ; deux tatouages au même endroit ne peuvent pas être portés ensemble (le nouveau remplace l'ancien).
- Tatouages et motifs de short dessinés par le jeu (canvas) puis projetés sur le corps (cylindre autour du bras, plan sur le dos /
  la poitrine) dans la texture de peau : ils suivent les muscles et les déformations.
- **Gants moulés** : au lieu d'une forme posée sur la main, le gant est une « coque » découpée dans la peau de la main du modèle
  (main, premières phalanges, pouce, poignet) et gonflée le long des normales (plus épaisse sur le dessus des doigts) ; elle utilise
  les mêmes os que la peau, donc suit le poing. Scratch net au poignet, liseré et logo MFC dessinés dans la texture.

### Blessures
- Un bras abîmé (coups de pied bloqués) frappe moins fort (jusqu'à -28 %) et laisse passer plus de coups dans la garde (jusqu'à +80 %) ;
  affiché « BRAS » puis « BRAS CASSÉ ». Un tibia abîmé (low kicks checkés) fait moins mal ; avertissement « TIBIA TOUCHÉ ».
- Bras cassé : le combattant reste debout et tient son avant-bras de l'autre main (il ne tombe plus). Jambe cassée : la jambe lâche
  et il s'effondre. La zone cassée devient un gros bleu.

### Personnages
- Physiques différents par catégorie (légers secs, lourds massifs) et un boss très musclé et tatoué (short or impérial).
- Cheveux : coupes dégradées (côtés plus ras que le dessus) au lieu d'un « casque » uniforme ; ligne de cheveux adoucie.
- Les cibles MakeHuman manquantes sont téléchargées automatiquement depuis le dépôt mpfb2 (CC0).

### Tests
- Nouveaux paramètres d'URL : `?enemy=<id>` (adversaire imposé) et `?cls=leger|moyen|lourd` (catégorie du joueur imposée).
