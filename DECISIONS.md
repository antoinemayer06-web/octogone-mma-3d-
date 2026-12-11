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
