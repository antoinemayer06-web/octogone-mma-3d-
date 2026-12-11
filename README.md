# IRONCAGE FC — Combat MMA 3D dans le navigateur

Jeu de MMA en 3D (combat debout) : vous contre l'ordinateur, dans un octogone, 3 rounds de 2 minutes.
Victoire par KO, TKO (arrêt du combat, membre cassé) ou décision des juges.

## Jouer
- GitHub Pages : https://antoinemayer06-web.github.io/octogone-mma-3d-/
- Vercel (gratuit) : importer ce dépôt sur vercel.com, tout est préréglé (`vercel.json`).

Fonctionne sur ordinateur (clavier) **et sur téléphone/tablette** (commandes tactiles, en mode paysage).
C'est une **PWA** : sur téléphone, « Ajouter à l'écran d'accueil » installe le jeu comme une application, jouable hors connexion.

## Carrière : votre combattant et 5 niveaux
Vous incarnez **un combattant débutant** (« le Rookie », nom modifiable). Il affronte 5 adversaires, un par niveau :

| Niveau | Adversaire | Style | Attaque spéciale |
|---|---|---|---|
| 1 · Débutant | Diego « El Toro » Varela | Bagarreur | Haymaker |
| 2 · Intermédiaire | Malik « Iron Hands » Okoro | Boxeur | Rafale (4 coups) |
| 3 · Confirmé | Kane « Hurricane » Rivers | Muay-thaï (coudes, genoux) | Genou volant |
| 4 · Pro | Leo « Il Martello » Marchetti | Striker complet | Superman punch |
| 5 · Légende | Sven « Le Viking » Lund | Kickboxeur | Coup de pied retourné |

- Battre un adversaire débloque le niveau suivant.
- Chaque combat rapporte des points (victoire : 2 + niveau ; défaite : 1). Un point = une amélioration
  (puissance, vitesse, défense, menton ou cardio). Le corps du Rookie se muscle avec les améliorations (3 stades).
- La carrière est enregistrée dans le navigateur.

## Contrôles (clavier)
| Touche | Action |
|---|---|
| D / → | Avancer vers l'adversaire |
| Q / ← | Reculer |
| Z / ↑ et S / ↓ | Tourner (légèrement) autour de l'adversaire |
| J K U I L O | Les 6 frappes du combattant (liste affichée en bas à gauche) |
| **Maintenir** une frappe | Coup chargé (0,3 s max) : plus on maintient, plus il fait mal (jusqu'à +60 %), mais pendant la charge on encaisse plus fort |
| P | Attaque spéciale, quand la jauge SPÉCIAL (sous l'énergie) est pleine |
| Espace (maintenir) | Garde. Lever la garde juste avant l'impact = **parade** |
| Shift (+ direction) | Esquive sur le côté / en arrière ; juste après : **contre** (+30 %) |
| Échap | Pause |
| Entrée | Passer la pause entre les rounds |

Plus l'énergie est haute, plus on enchaîne vite : cliquer rapidement fait des combinaisons.

## Commandes tactiles
- **Joystick (moitié gauche de l'écran)** : droite = avancer, gauche = reculer, haut/bas = tourner.
- **Boutons à droite** : les 6 frappes du combattant (maintenir = coup chargé), **SPÉCIAL** (s'allume quand la jauge est pleine),
  **GARDE** (maintenir), **ESQUIVE** (avec le joystick = côté / arrière), **II** = pause.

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
- Sons générés avec la Web Audio API.
- Déploiement automatique sur GitHub Pages à chaque push sur `main` (`.github/workflows/deploy.yml`) et sur Vercel si le dépôt y est importé.
- PWA via `vite-plugin-pwa` (manifest + service worker ; chaque combattant est mis en cache au premier chargement).

## Développement (facultatif)
```
npm install
npm run dev      # serveur local
npm run build    # version de production dans dist/
```
Paramètres de test dans l'URL : `?demo=normal` (IA contre IA), `?ai=legend` (niveau de l'IA forcé), `?speed=10` (accéléré), `?roundtime=20` (rounds courts).

Les choix de conception sont notés dans [DECISIONS.md](DECISIONS.md).
