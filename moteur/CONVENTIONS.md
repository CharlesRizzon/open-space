# Le moteur en Rust

Il lit les traces des agents et sert la page. Il vient d'un moteur en JavaScript, retiré après la 1.1.0 (`git show v1.1.0:serveur.mjs`) : d'où `socle::js` et certaines tournures.

- Fonctions en snake_case, noms et commentaires en français.
- `socle::js` rend les règles de JavaScript : `motif!` (regex ECMAScript, compilée une fois), `longueur`/`debut`/`fin` (UTF-16), `net`, `serrer`, `date`, `json`, le trait `Lire` (`v["a"].s()`, `.n()`, `.l()`, `.vrai()`), chemins Windows. `socle::journal` lit les journaux.
- L'état gardé au niveau d'un module devient un `static` protégé par un `Mutex`, jamais tenu pendant un programme lancé ou une requête.
- Un champ `undefined` est absent du JSON ; `null` reste `null`. L'ordre des `Map` compte.
- Aucune panique sur une donnée abîmée : elle est ignorée. Attention aux coupes au milieu d'un caractère.
- Tout programme lancé l'est sans fenêtre (`CREATE_NO_WINDOW`).
- Lecture seule de `~/.claude`, `~/.codex`, `~/.gemini`. Les réglages passent par `BUREAU_DONNEES`.
- La page ne charge que ses propres fichiers (`regles`, dans `http.rs`) : ni adresse extérieure, ni `blob:`, ni attribut `onclick`. Avec `BUREAU_CLE`, la première ligne de l'entrée est la clé de l'app, jamais une variable.

## Compiler et essayer

- `cargo build --release` donne `target/release/moteur.exe`, qui sert la page du premier dossier parent contenant `index.html`.
- `cargo test --workspace` lance les essais unitaires. `node` doit être dans le PATH pour les faux agents.
- `node --test tests/`, à la racine, essaie la page et le vrai moteur : `target/release/moteur.exe`, ou celui de `BUREAU_MOTEUR`. Un essai de `projets` échoue dans un dossier `.claude/worktrees`.

## L'app avec ce moteur

`app\construire.cmd` appelle `app/moteur.mjs`, qui fabrique `moteur.exe` sans dépendance à installer ni chemin de ce PC, et rassemble les licences des bibliothèques.
