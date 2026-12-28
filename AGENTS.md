# Open Space

App Windows qui montre les agents Claude, Codex et Antigravity au travail. Un moteur en Rust (`moteur/`) lit leurs journaux et sert une page en JavaScript sans dépendance ni étape de build (`index.html` et les `.js` à la racine). `app/` contient la fenêtre Windows, en C#.

## Où chercher

- `README.md` décrit chaque fonction. Il est long : lis « Où est quoi », puis seulement la section utile.
- `moteur/CONVENTIONS.md` : à lire avant de toucher au moteur.

## Essayer

- Moteur : `cargo test --workspace`, dans `moteur/`.
- Page et vrai moteur : `cargo build --release` dans `moteur/`, puis `node --test tests/` à la racine, environ deux minutes. Pour un seul fichier : `node --test tests/page.test.mjs`. Sans nouveau build, ces essais visent l'ancien moteur.
- Pour voir la page sans vrais agents : `?demo`.

## Pièges

- Un moteur lancé à la main écrit dans les réglages de l'utilisateur. Donne-lui toujours un `BUREAU_DONNEES` jetable.
- Depuis l'app Claude, `%LOCALAPPDATA%\LeBureau` peut être une copie privée : n'en conclus rien sur les vrais réglages.
- `~/.claude`, `~/.codex` et `~/.gemini` se lisent, sans jamais y écrire.
- Fermer l'app installée arrête les agents Codex lancés d'ici.
- Plusieurs agents travaillent souvent ici en même temps, chacun dans `.claude/worktrees/`. Regarde `git status` et les derniers commits avant de modifier : `main` a pu bouger.

## Quand tu changes quelque chose

- Noms, commentaires et textes en français. Ce que lit l'utilisateur reste court, sans jargon.
- Mets à jour la section du `README.md` qui décrit ce que tu changes.
- `NOUVEAUTES.md` retient aussi ce qui a été retiré exprès : regarde-le avant de proposer une fonction. Son premier titre donne le numéro de version, donc n'y ajoute une version que pour publier.
- Publier : « Publier une version », dans le `README.md`, et seulement si l'utilisateur le demande.
