# Open Space

App Windows qui montre les agents Claude, Codex et Antigravity au travail. Un moteur en Rust (`moteur/`) lit leurs journaux et sert une page en JavaScript sans dépendance ni étape de build (`index.html` et les `.js` à la racine). `app/` contient la fenêtre Windows, en C#.

## Où chercher

- `README.md` décrit chaque fonction. Il est long : lis « Où est quoi », puis seulement la section utile.
- `moteur/CONVENTIONS.md` : à lire avant de toucher au moteur.

## Essayer

- Moteur : `cargo test --workspace`, dans `moteur/`.
- Page et vrai moteur : `cargo build --release` dans `moteur/`, puis `node --test tests/` à la racine, environ six minutes. Pour un seul fichier : `node --test tests/page.test.mjs`. Sans nouveau build, ces essais visent l'ancien moteur.
- Pour voir la page sans vrais agents : `?demo`.

## Pièges

- Un moteur lancé à la main écrit dans les réglages de l'utilisateur. Donne-lui toujours un `BUREAU_DONNEES` jetable.
- Depuis l'app Claude, `%LOCALAPPDATA%\LeBureau` peut être une copie privée : n'en conclus rien sur les vrais réglages.
- `~/.claude`, `~/.codex` et `~/.gemini` se lisent, sans jamais y écrire.
- Fermer l'app installée arrête les agents Codex lancés d'ici.
- Plusieurs agents travaillent souvent ici en même temps, chacun dans `.claude/worktrees/`. Regarde `git status` et les derniers commits avant de modifier : `main` a pu bouger.

## Commiter, fusionner, envoyer

Tout passe par une branche et une PR, même un petit changement. Jamais de `git push` direct sur `main`.

Charles autorise en permanence ce qui suit : fais-le sans demander, sauf s'il dit le contraire. Publier une version n'en fait pas partie.

1. Avant de modifier un fichier, crée ta branche dans son dossier, depuis `main` : `git worktree add -b ma-tache .claude/worktrees/ma-tache main`. Ne modifie rien dans le dossier principal : il reste sur `main` et sert à fusionner et à publier.
2. Quand le travail est fini, commite seulement tes fichiers.
3. Fais `git fetch origin`, fusionne `origin/main` dans ta branche, puis lance les essais qui couvrent ton changement. Un changement de texte seul n'en demande pas.
4. Envoie ta branche, `git push -u origin ma-tache`, puis crée la PR vers `main` avec `gh pr create`. Elle dit ce qui change pour l'utilisateur et ce que tu as essayé.
5. Fusionne la PR : `gh pr merge ma-tache --merge`. Si `main` a bougé entre-temps, reprends à l'étape 3. Puis, depuis le dossier principal : `git pull --ff-only origin main`.
6. Arrête ce que tu as lancé depuis ton dossier, puis supprime-le avec ta branche : `git worktree remove .claude/worktrees/ma-tache`, `git branch -d ma-tache`, puis `git push origin --delete ma-tache`. Si Git refuse, ne force pas.
7. Dis à Charles, en une ligne, ce qui est envoyé, avec le lien de la PR.

Arrête-toi et explique si un essai échoue, si un conflit demande un choix, ou si des changements non commités du dossier principal bloquent la fusion. Ils sont à un autre agent : ne les commite pas, ne les range pas, ne les efface pas. Jamais de `push --force` sur `main`.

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
