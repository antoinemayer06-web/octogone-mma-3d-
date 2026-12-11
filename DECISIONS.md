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
- Public : capsules instanciées + flashs ; logo et sponsors inventés (IRONCAGE FC, etc.).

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
