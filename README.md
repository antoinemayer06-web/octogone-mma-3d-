# IRONCAGE FC — Combat MMA 3D dans le navigateur

Jeu de MMA en 3D (combat debout) : vous contre l'ordinateur, dans un octogone, 3 rounds de 2 minutes.
Victoire par KO, TKO (arrêt de l'arbitre) ou décision des juges.

## Jouer
Ouvrez simplement le lien GitHub Pages du dépôt dans Chrome (aucune installation) :
`https://<utilisateur>.github.io/<nom-du-dépôt>/`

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
- Déploiement automatique sur GitHub Pages à chaque push sur `main` (`.github/workflows/deploy.yml`).

## Développement (facultatif)
```
npm install
npm run dev      # serveur local
npm run build    # version de production dans dist/
```
Paramètres de test dans l'URL : `?demo=normal` (IA contre IA), `?speed=10` (accéléré), `?roundtime=20` (rounds courts).

Les choix de conception sont notés dans [DECISIONS.md](DECISIONS.md).
