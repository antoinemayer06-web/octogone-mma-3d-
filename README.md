# IRONCAGE FC — Combat MMA 3D dans le navigateur

Jeu de MMA en 3D (combat debout) : vous contre l'ordinateur, dans un octogone, 3 rounds de 2 minutes.
Victoire par KO, TKO (arrêt de l'arbitre) ou décision des juges.

## Jouer
- GitHub Pages : https://antoinemayer06-web.github.io/octogone-mma-3d-/
- Vercel (gratuit) : importer ce dépôt sur vercel.com, tout est préréglé (`vercel.json`).

Fonctionne sur ordinateur (clavier) **et sur téléphone/tablette** (commandes tactiles, en mode paysage).
C'est une **PWA** : sur téléphone, « Ajouter à l'écran d'accueil » installe le jeu comme une application, jouable hors connexion.

## Commandes tactiles
- **Joystick (moitié gauche de l'écran)** : droite = avancer, gauche = reculer, haut/bas = tourner autour de l'adversaire.
- **Boutons à droite** : JAB, CROSS, UPPER, CROCHET, LOW, HIGH, **GARDE** (maintenir), **ESQUIVE** (avec le joystick = pas de côté / en arrière), **II** = pause.

## Personnages réalistes (vos propres modèles 3D)
Déposez dans `public/models/` un personnage **Mixamo** (squelette Mixamo standard), au format `.fbx` ou `.glb` :
- `fighter-red.fbx` → votre combattant, `fighter-blue.fbx` → l'adversaire, `fighter.fbx` → les deux.

Le jeu le met automatiquement à la bonne taille, l'anime, lui met des gants et peint dessus le sang et les marques. Sans fichier, le mannequin par défaut est utilisé. Détails : `public/models/LISEZMOI.txt`.

## Contrôles
| Touche | Action |
|---|---|
| D / → | Avancer vers l'adversaire |
| Q / ← | Reculer |
| Z / ↑ et S / ↓ | Tourner autour de l'adversaire |
| J | Jab (tête) |
| K | Cross (tête) |
| U | Crochet au corps |
| I | Uppercut (tête) |
| L | Low kick (jambes) |
| O | High kick (tête) |
| Espace (maintenir) | Bloquer |
| Shift | Esquiver (avec une direction : pas de côté / en arrière) |
| Échap | Pause |
| Entrée | Passer la pause entre les rounds |

## Menu
- **Difficulté** : Facile / Normal / Difficile
- **Violence** : Off / Réduite / Complète (sang, coupures, gouttes au sol)
- **Qualité** : Basse / Haute (ombres, SSAO, foule, résolution). En qualité haute, le jeu coupe automatiquement le SSAO si le PC n'arrive pas à suivre.

## Technique
- Three.js + Vite + cannon-es (ragdolls), JavaScript.
- Modèle : `Xbot.glb` (dépôt officiel three.js, personnage Mixamo libre de droits), animé **entièrement en procédural** (os + IK à deux os) : aucune animation pré-enregistrée n'est utilisée.
- Sons générés avec la Web Audio API.
- Déploiement automatique sur GitHub Pages à chaque push sur `main` (`.github/workflows/deploy.yml`) et sur Vercel si le dépôt y est importé.
- PWA via `vite-plugin-pwa` (manifest + service worker, tout est mis en cache pour jouer hors ligne).

## Développement (facultatif)
```
npm install
npm run dev      # serveur local
npm run build    # version de production dans dist/
```
Paramètres de test dans l'URL : `?demo=normal` (IA contre IA), `?speed=10` (accéléré), `?roundtime=20` (rounds courts).

Les choix de conception sont notés dans [DECISIONS.md](DECISIONS.md).
