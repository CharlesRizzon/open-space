# Le moteur en Rust

Port fidèle du moteur JavaScript (`../*.mjs`). La page ne change pas : mêmes adresses, mêmes champs JSON, mêmes textes.

- Un module `.mjs` devient un fichier `.rs` du même nom, fonctions en snake_case, noms et commentaires en français, commentaires utiles repris.
- `socle::js` rend les règles de JavaScript : `motif!` (regex ECMAScript, compilée une fois), `longueur`/`debut`/`fin` (UTF-16), `net`, `serrer`, `date`, `json`, le trait `Lire` (`v["a"].s()`, `.n()`, `.l()`, `.vrai()`), chemins Windows. `socle::journal` lit les journaux.
- L'état gardé au niveau d'un module devient un `static` protégé par un `Mutex`, jamais tenu pendant un programme lancé ou une requête.
- Un champ `undefined` est absent du JSON ; `null` reste `null`. L'ordre des `Map` compte.
- Aucune panique sur une donnée abîmée : le JavaScript l'ignorait, le Rust aussi. Attention aux coupes au milieu d'un caractère.
- Tout programme lancé l'est sans fenêtre (`CREATE_NO_WINDOW`).
- Lecture seule de `~/.claude`, `~/.codex`, `~/.gemini`. Les réglages passent par `BUREAU_DONNEES`.

## Compiler et essayer

- `cargo build --release` donne `target/release/moteur.exe`, qui sert la page du premier dossier parent contenant `index.html`.
- `cargo test --workspace` lance les essais unitaires. `node` doit être dans le PATH pour les faux agents.
- Les essais du vrai moteur (`moteur`, `projets`, `antigravity`, `depart` et `repondre` dans `../tests`) visent ce programme si `BUREAU_MOTEUR` donne son chemin, sinon `serveur.mjs`. Un essai de `projets` suppose que le dossier du dépôt n'est pas un worktree.

## L'app avec ce moteur

`app\construire.cmd rust` fabrique une copie dans `Open Space Rust\`, sans Node. `Essayer Open Space Rust.cmd` l'ouvre à côté de la vraie app, avec ses propres réglages. L'app lance `moteur\moteur.exe` s'il est là, sinon `node.exe serveur.mjs`.

Avant de la publier : la 1.0.0 refuse une version sans `moteur/node.exe` et `moteur/serveur.mjs` (`maj.mjs`), et les licences des bibliothèques Rust doivent être jointes.
