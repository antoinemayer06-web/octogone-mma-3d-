# Mayer Fighting Club (MFC) — Combat MMA 3D dans le navigateur

Jeu de MMA en 3D (combat debout) : vous contre l'ordinateur, dans un octogone, 3 rounds de 2 minutes.
Le but : **monter au classement MFC**, du N°4 jusqu'à la ceinture de champion.
Victoire par KO, TKO (arrêt de l'arbitre, du médecin, membre cassé) ou décision des juges.

## Jouer
- GitHub Pages : https://antoinemayer06-web.github.io/octogone-mma-3d-/
- Vercel (gratuit) : importer ce dépôt sur vercel.com, tout est préréglé (`vercel.json`).

Fonctionne sur ordinateur (clavier) **et sur téléphone/tablette** (commandes tactiles, en mode paysage).
C'est une **PWA** : sur téléphone, « Ajouter à l'écran d'accueil » installe le jeu comme une application, jouable hors connexion.

## Carrière : votre combattant et 5 niveaux
Vous incarnez **un combattant débutant** (« le Rookie », nom modifiable). Il affronte 5 adversaires, un par niveau :

| Niveau | Classement MFC | Adversaire | Style | Attaque spéciale |
|---|---|---|---|---|
| 1 · Débutant | N°4 | Diego « El Toro » Varela | Bagarreur | Haymaker |
| 2 · Intermédiaire | N°3 | Malik « Iron Hands » Okoro | Boxeur | Rafale (4 coups) |
| 3 · Confirmé | N°2 | Kane « Hurricane » Rivers | Muay-thaï (coudes, genoux) | Genou volant |
| 4 · Pro | N°1 | Leo « Il Martello » Marchetti | Striker complet | Superman punch |
| 5 · Légende | Champion | Sven « Le Viking » Lund | Kickboxeur | Coup de pied retourné |

- Battre un adversaire débloque le niveau suivant et vous fait monter au classement (battre Sven = champion MFC).
- Chaque combat rapporte des points (victoire : 2 + niveau ; défaite : 1). Un point = une amélioration
  (puissance, vitesse, défense, menton ou cardio). Le corps du Rookie se muscle avec les améliorations (3 stades).
- La carrière est enregistrée dans le navigateur.

## Contrôles (clavier)
| Touche | Action |
|---|---|
| D / → | Avancer vers l'adversaire |
| Q / ← | Reculer |
| Z / ↑ et S / ↓ | Tourner (légèrement) autour de l'adversaire |
| J K U I L O | Les 6 frappes du combattant (liste dans **Pause → Contrôles**) |
| **Maintenir** une frappe | Coup chargé (0,3 s max) : plus on maintient, plus il fait mal (jusqu'à ×2, et il traverse mieux la garde), mais pendant la charge on encaisse beaucoup plus fort |
| P | Attaque spéciale, quand la jauge SPÉCIAL (sous l'énergie) est pleine |
| Espace (maintenir) | Garde. Lever la garde juste avant l'impact = **parade**. On peut frapper sans lâcher la garde |
| Shift (+ direction) | Esquive sur le côté / en arrière ; juste après : **contre** (+30 %) |
| Échap | Pause |
| Entrée | Passer la pause entre les rounds |

Enchaîner en rythme fait des combinaisons : une main après l'autre part tout de suite (une-deux), le même bras doit
d'abord revenir à moitié, et après un coup de pied le pied doit se reposer. Fatigué, on enchaîne moins vite.
Un coup porté **à la bonne distance** fait plus mal ; trop près il est étouffé, trop loin il effleure.
**Répéter toujours le même coup** fatigue ces muscles : il coûte plus d'énergie et fait moins mal.
Un **coup dans le vide** fatigue et laisse plus longtemps à découvert.

## Commandes tactiles
- **Joystick (moitié gauche de l'écran)** : droite = avancer, gauche = reculer, haut/bas = tourner.
- **Boutons à droite** : les 6 frappes du combattant (maintenir = coup chargé), **SPÉCIAL** (s'allume quand la jauge est pleine),
  **GARDE** (maintenir), **ESQUIVE** (avec le joystick = côté / arrière), **II** = pause.

## Réalisme (V5)
- **Blessures visibles** sur 33 zones du corps (arcades, paupières, pommettes, nez, lèvres, menton, mâchoire, tempes, front,
  oreilles, côtes, foie, plexus, cuisses, mollets, tibias, bras) : bleus qui changent de couleur avec le temps (rouge → violet → bleu),
  **gonflements** (l'œil finit par se fermer), **coupures** qui saignent et coulent vers le bas, saignement de nez, gants tachés de sang.
- Les blessures **gênent** : œil gonflé = on voit mal les coups de ce côté (« PAS VU VENIR ») et on vise moins bien ; nez cassé = on
  récupère moins bien son souffle ; côtes / foie touchés = moins d'énergie ; jambe abîmée = on boite et on se déplace moins vite.
  La gêne est forte juste après les coups, puis s'atténue (et au round suivant). Entre les rounds, le soigneur nettoie le sang et dégonfle un peu.
- **Coup au foie** : la douleur arrive avec un temps de retard, puis le combattant s'effondre. **Médecin** : une coupure profonde près
  de l'œil arrête le combat pour un examen, qui peut finir en « TKO (arrêt médical) ».
- **Replays** au ralenti avec caméra rapprochée (≈ 3 s) : au K.O. et le **meilleur coup du round** pendant la pause
  (touche ou toucher l'écran pour passer).
- **Frappes** : vrai pivot des pieds (le pied arrière tourne sur l'avant-pied pour le direct, le pied avant pour le crochet, le pied d'appui
  pour les coups de pied), talon levé, transfert du poids du corps, coup dans le vide qui emporte le corps. **Réactions** selon le côté :
  un crochet tourne la tête, un direct la renvoie en arrière, un uppercut la relève, un coup au foie plie le corps, un low kick fait fléchir la jambe.
- **Jeu de jambes** : pas glissés (le pied du côté où l'on va part en premier, l'autre suit, les pieds ne se croisent jamais), on tourne
  autour de l'adversaire **à distance constante**, poussée à chaque pas, départs rapides et arrêts nets ; sur l'avant-pied quand on est frais,
  à plat quand on est fatigué ; boiterie quand une jambe est abîmée.
- **Chutes** : la physique des corps au sol est stable (plus de tremblement).
- **IA** : elle souffle brièvement entre deux attaques puis revient, varie ses coups et, aux niveaux élevés,
  vise vos points faibles (œil gonflé, jambe abîmée, corps fatigué).

## Rythme et animations (V6)
- **Jeu plus rapide** : frappes plus vives (surtout le retour en garde), déplacements plus rapides, coups encaissés et « sonné »
  plus courts, plus de ralenti sur les coups normaux, knockdown → reprise en ~3 s, K.O. → écran de fin en ~4 s (+ replay), pause
  entre les rounds de 6 s, IA plus active. Le jeu garde sa vraie vitesse jusqu'à 12 images/s (téléphones lents).
- **Plus d'aide des commandes à l'écran** pendant le combat (la liste est dans Pause → Contrôles).
- **Coups qui « buguaient »** : retaper une touche pendant un coup faisait revenir le bras en arrière (charge) ; garder la garde
  transformait chaque coup en feinte (supprimée). Les coups enchaînés partent de la position actuelle (fondu), avec un vrai pas
  en avant quand l'adversaire est un peu loin (plus de glissade), et touchent.
- **Animations corrigées** : coudes et genoux qui se retournaient d'un coup (IK stabilisée), pied qui se téléportait au sol après un
  coup de pied (il redescend maintenant), genou arrière qui tremblait à chaque pas, retombée des sauts, tête qui « faisait ressort »,
  visage en gelée à l'impact, crochet qui tournait le buste dans le mauvais sens.

## Son et musique
Menu **Son et musique** (aussi dans la pause) : volume général, musique, coups et effets, public.
- **Thème MFC** : musique originale composée par programme pour le jeu (`tools/music/compose.py`), en boucle.
- **Ma musique** : choisir un fichier audio de son téléphone ou de son ordinateur ; il reste sur l'appareil (jamais envoyé) et le jeu le joue en boucle.
- La musique est forte dans les menus et les replays, discrète pendant le combat.

## Membres cassés
- Bloquer des coups de pied avec le bras abîme le bras : à force, **bras cassé** (arrêt du combat).
- Un low kick « checké » (bloqué avec le tibia) abîme le tibia de celui qui frappe : à force, **jambe cassée**.

## Crédits des personnages
- Tous les personnages sont générés par programme (`tools/humans/build.py`) à partir des données libres
  **MakeHuman** (licence CC0 : corps, morphologies, squelette, poids de peau). Peau, cheveux ras, barbe, yeux et short sont peints par l'outil.
- Recettes des personnages (morphologie, teint, cheveux, short…) : `tools/humans/fighters.json`.

Régénérer les personnages (Python 3 + numpy + Pillow, Node pour l'occlusion ambiante) :
```
python3 tools/humans/build.py            # tous
python3 tools/humans/build.py leo sven   # quelques-uns
```

## Menu
- **Violence** : Off / Réduite / Complète (sang, coupures, gouttes au sol)
- **Qualité** : Basse / Haute (ombres, SSAO, foule, résolution). En qualité haute, le jeu coupe automatiquement le SSAO si le PC n'arrive pas à suivre.

## Technique
- Three.js + Vite + cannon-es (ragdolls), JavaScript.
- Personnages animés **entièrement en procédural** (os + IK à deux os, os de cassure au milieu de l'avant-bras et du tibia) : aucune animation pré-enregistrée. Chutes en deux temps (les jambes lâchent, puis ragdoll physique).
- Sons générés avec la Web Audio API (coups en plusieurs couches selon le type de frappe, public, cloche) ; musique originale en MP3.
- Blessures peintes dans la texture de peau (même disposition UV pour tous les personnages MakeHuman) + gonflements déformés dans le shader.
- Titre en police **Anton** (licence libre SIL OFL, `public/fonts/OFL-Anton.txt`).
- Déploiement automatique sur GitHub Pages à chaque push sur `main` (`.github/workflows/deploy.yml`) et sur Vercel si le dépôt y est importé.
- PWA via `vite-plugin-pwa` (manifest + service worker ; chaque combattant est mis en cache au premier chargement).

## Développement (facultatif)
```
npm install
npm run dev      # serveur local
npm run build    # version de production dans dist/
```
Paramètres de test dans l'URL : `?demo=normal` (IA contre IA), `?ai=legend` (niveau de l'IA forcé), `?speed=10` (accéléré), `?roundtime=20` (rounds courts), `?noreplay` (sans replays).

Régénérer la musique (Python 3 + numpy + scipy + ffmpeg) : `python3 tools/music/compose.py`.

Les choix de conception sont notés dans [DECISIONS.md](DECISIONS.md).
