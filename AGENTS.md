# Open Space

App Windows qui montre les agents Claude, Codex et Antigravity au travail. Un moteur en Rust (`moteur/`) lit leurs journaux et sert une page en JavaScript sans dépendance ni étape de build (`index.html` et les `.js` à la racine). `app/` contient la fenêtre Windows, en C#.

## Où chercher

- `README.md` décrit chaque fonction. Il est long : lis « Où est quoi », puis seulement la section utile.
- `moteur/CONVENTIONS.md` : à lire avant de toucher au moteur.

## Essayer

Tous les agents suivent ces trois niveaux depuis la racine de leur branche. Pour du texte seul, relis le changement. Les durées visées sont indicatives, hors première compilation.

1. **En développement**, lance uniquement le contrôle qui reproduit le problème et couvre la modification et ses dépendances directes. Vise 5 à 15 s. Exemple pour les sons, `node tests/essais.mjs dev sons`. Après correction, ne rejoue que les contrôles affectés.
2. **Avant fusion**, après intégration de `origin/main`, lance `node tests/essais.mjs fusion sons` en remplaçant `sons` par les cibles utiles. La commande ajoute les contrôles essentiels. Vise 30 à 60 s. Réutilise les résultats encore valables des parcours longs. Si un risque exige un contrôle plus long, fais-le et indique pourquoi dans la PR.
3. **Pour publier**, conserve toutes les vérifications de `app/publier.mjs`. Réserve les parcours exhaustifs de tous les boutons, thèmes, pannes et mises à jour à la publication ou aux changements qui les concernent directement. Ne lance aucune publication pour tester une modification.

**Un essai réussi ne se refait pas** tant que le code qu'il couvre n'a pas changé, ni sur le PC, ni parce que GitHub le lance aussi. Une version se vérifie une seule fois, avant l'accord de Charles : `--publier` envoie ensuite le fichier vérifié. Les niveaux 1 et 2 partent tout de suite, même si un build Unreal tourne. Seul `app/publier.mjs` sans preuve valable attend que le PC soit libre.

Une cible correspond à un fichier `tests/<cible>.test.mjs`. Tu peux en donner plusieurs. Les raccourcis `interface`, `apparence` et `notifications` limitent le parcours. `app` compile la fenêtre, `rust` teste le moteur. Pour une seule règle Rust, préfère `cargo test --manifest-path moteur/Cargo.toml --workspace nom_de_la_regle`. Le lanceur compile le moteur local si nécessaire. Voir « Essais » du README.

**Silence obligatoire.** Compile et teste en arrière-plan, sans fenêtre visible, prise de focus, notification ni son, même pour une préécoute. Utilise Edge sans fenêtre et muet via `tests/navigateur.mjs`. Pour l'app native, utilise une copie avec `BUREAU_DISCRET=1`, un `BUREAU_DONNEES` jetable et des journaux isolés. Avec une ancienne version, choisis le son `aucun`. Ne touche pas au volume du PC ni aux réglages de l'app installée. Une démonstration visible nécessite une demande explicite de Charles.

## Pièges

- Un moteur lancé à la main écrit dans les réglages de l'utilisateur. Donne-lui toujours un `BUREAU_DONNEES` jetable.
- Depuis l'app Claude, `%LOCALAPPDATA%\LeBureau` peut être une copie privée : n'en conclus rien sur les vrais réglages.
- `~/.claude`, `~/.codex` et `~/.gemini` se lisent, sans jamais y écrire.
- Fermer l'app installée arrête les agents Codex lancés d'ici.
- Plusieurs agents travaillent souvent ici en même temps, chacun dans `.claude/worktrees/`. Regarde `git status` et les derniers commits avant de modifier : `main` a pu bouger.

## Commiter, fusionner, envoyer

Tout passe par une branche et une PR, même un petit changement. Jamais de `git push` direct sur `main`.

Pour tout changement visible, fais essayer l'app native à Charles, toujours de la même manière :

- Lance `node app/essayer.mjs mon-sujet` depuis ta branche. Le script fabrique une copie qui tourne à côté de l'app installée, avec ses propres réglages et sans notifications. Ne l'ouvre pas toi-même : contrôle-la hors écran, comme dit dans « Essayer ».
- Donne-lui la commande affichée, puis 3 ou 4 gestes à essayer et ce qu'il doit savoir. Rappelle que la copie montre ses vrais agents : « Ouvrir » et « Arrêter » agissent pour de vrai.
- Après une correction, relance le script et redonne la commande.

Sauf demande explicite contraire, attends l’accord de Charles après son essai avant tout commit ou push. Respecte la portée de son accord pour la PR et la fusion. Une publication exige toujours une demande distincte.

1. Avant de modifier un fichier, crée ta branche dans son dossier, depuis `main` : `git worktree add -b ma-tache .claude/worktrees/ma-tache main`. Ne modifie rien dans le dossier principal : il reste sur `main` et sert à fusionner et à publier.
2. Après validation, commite seulement tes fichiers.
3. Fais `git fetch origin`, fusionne `origin/main` dans ta branche, puis applique le niveau « Avant fusion » ci-dessus. Un changement de texte seul n'en demande pas.
4. Envoie ta branche, `git push -u origin ma-tache`, puis crée la PR vers `main` avec `gh pr create`. Elle dit ce qui change pour l'utilisateur et ce que tu as essayé.
5. Fusionne la PR : `gh pr merge ma-tache --merge`. Si `main` a bougé entre-temps, reprends à l'étape 3. Puis, depuis le dossier principal : `git pull --ff-only origin main`.
6. Arrête ce que tu as lancé depuis ton dossier, puis supprime-le avec ta branche : `git worktree remove .claude/worktrees/ma-tache`, `git branch -d ma-tache`, puis `git push origin --delete ma-tache`. Si Git refuse, ne force pas.
7. Dis à Charles, en une ligne, ce qui est envoyé, avec le lien de la PR.

Si un essai échoue, suspends la fusion, cherche la cause, corrige ce qui relève de ta tâche et rejoue les contrôles affectés. Signale tout échec restant, conflit demandant un choix ou changement non commité du dossier principal qui bloque la fusion. Préserve les changements des autres agents sans les commiter, les ranger ni les effacer. Jamais de `push --force` sur `main`.

## Ne rien casser chez l'utilisateur

Une mise à jour s'installe toute seule chez tout le monde. Elle n'a pas le droit de faire bugger une fonction ni de la rendre inaccessible.

- Ne retire, ne cache et ne déplace aucune fonction sans l'accord explicite de Charles. Note le retrait dans `NOUVEAUTES.md`.
- Une nouvelle fonction arrive avec un essai qui échoue si elle casse. Une nouvelle vue, fenêtre, rubrique ou un nouveau thème s'ajoute à `tests/navigateur.test.mjs`. `tests/boutons.test.mjs` trouve seul les nouveaux boutons. Une correction arrive avec l'essai du bug.
- Les réglages et tâches écrits par les versions d'avant se lisent toujours. Un nouveau champ a une valeur par défaut.
- N'affaiblis et ne retire pas un essai pour faire passer un changement. S'il gêne, dis-le à Charles.
- On ne publie que par `app/publier.mjs`, sans contourner un échec. Une mauvaise version se retire tout de suite : voir « Publier une version ».

## Quand tu changes quelque chose

- Noms, commentaires et textes en français. Ce que lit l'utilisateur reste court, sans jargon.
- Mets à jour la section du `README.md` qui décrit ce que tu changes.
- `NOUVEAUTES.md` retient aussi ce qui a été retiré exprès : regarde-le avant de proposer une fonction. Son premier titre donne le numéro de version, donc n'y ajoute une version que pour publier.
- Publier : seulement quand Charles le demande (« publie »). Suis « Publier une version », dans le `README.md`. Les notes regroupent tout ce qui a changé depuis la dernière version. Des corrections seules : 1.4.5 devient 1.4.6. Au moins une nouveauté : 1.5.0. Une seule publication à la fois, tous agents confondus : si `app/publier.mjs` tourne déjà, attends qu'il ait fini.
