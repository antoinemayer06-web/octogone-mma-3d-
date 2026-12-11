# IRONCAGE FC — Combat MMA 3D dans le navigateur

Jeu de MMA en 3D (combat debout) : vous contre l'ordinateur, dans un octogone, 3 rounds de 2 minutes.
Victoire par KO, TKO (arrêt de l'arbitre) ou décision des juges.

## Jouer
- GitHub Pages : https://antoinemayer06-web.github.io/octogone-mma-3d-/
- Vercel (gratuit) : importer ce dépôt sur vercel.com, tout est préréglé (`vercel.json`).

Fonctionne sur ordinateur (clavier) **et sur téléphone/tablette** (commandes tactiles, en mode paysage).
C'est une **PWA** : sur téléphone, « Ajouter à l'écran d'accueil » installe le jeu comme une application, jouable hors connexion.

## Les combattants
| Combattant | Niveau | Style | Attaque spéciale (touche P) |
|---|---|---|---|
| Diego « El Toro » Varela | Débutant | Bagarreur | Haymaker |
| Malik « Iron Hands » Okoro | Intermédiaire | Boxeur | Rafale (4 coups) |
| **Leo « Il Martello » Marchetti** (personnage principal) | Pro | Striker complet | Superman punch |
| Kane « Hurricane » Rivers | Pro | Muay-thaï (coudes, genoux) | Genou volant |
| Sven « Le Viking » Lund | Légende | Kickboxeur | Coup de pied retourné |

« Combat rapide » → on choisit **son combattant** et **l'adversaire**. Le niveau de l'adversaire fixe la difficulté de l'IA
(débutant = facile … légende = très difficile). Chaque combattant a ses 6 frappes, ses statistiques
(puissance, vitesse, défense, menton, cardio) et son attaque spéciale.

## Contrôles (clavier)
| Touche | Action |
|---|---|
| D / → | Avancer vers l'adversaire |
| Q / ← | Reculer |
| Z / ↑ et S / ↓ | Tourner (légèrement) autour de l'adversaire |
| J K U I L O | Les 6 frappes du combattant (liste affichée en bas à gauche) |
| **Maintenir** une frappe | Coup chargé : jusqu'à +85 % de puissance, coûte de l'énergie |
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

## Crédits des personnages
- Les 5 combattants : modèles 3D fournis par l'auteur du jeu ; squelette et poids de peau ajoutés automatiquement (`tools/autorig.mjs`).
- Arbitre : `Xbot.glb` (dépôt three.js).

Régénérer les squelettes (après modification de `tools/rigs/leo.json`) :
```
node tools/autorig.mjs tools/sources/leo.glb public/models/fighters/leo.glb tools/rigs/leo.json x --variants tools/sources/kane.glb:public/models/fighters/kane.glb,tools/sources/sven.glb:public/models/fighters/sven.glb,tools/sources/malik.glb:public/models/fighters/malik.glb,tools/sources/diego.glb:public/models/fighters/diego.glb
```

## Menu
- **Violence** : Off / Réduite / Complète (sang, coupures, gouttes au sol)
- **Qualité** : Basse / Haute (ombres, SSAO, foule, résolution). En qualité haute, le jeu coupe automatiquement le SSAO si le PC n'arrive pas à suivre.

## Technique
- Three.js + Vite + cannon-es (ragdolls), JavaScript.
- Personnages animés **entièrement en procédural** (os + IK à deux os) : aucune animation pré-enregistrée. Chutes en deux temps (les jambes lâchent, puis ragdoll physique).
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
