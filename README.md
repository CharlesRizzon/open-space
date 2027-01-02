# Open Space

Open Space réunit tes agents Claude, Codex et Antigravity dans un bureau virtuel sous Windows. Tu vois qui travaille, qui attend ta réponse et quelles tâches sont bloquées.

[![Mode Fun avec le thème Geek. Dans le bureau, Menu attend une réponse, Combat a terminé la moitié de ses étapes et Corrections est en panne.](docs/bureau.png)](docs/bureau.png)

| Mode Sérieux | Mode Jeu |
| --- | --- |
| [![Tableau des conversations avec une question à traiter et les quatre étapes de la tâche « Carte des sentiers »](docs/tableau.png)](docs/tableau.png) | [![La clairière du mode Jeu : les équipes Atlas, Boréal, Comète et Delta devant leur champignon, avec deux travaux à achever](docs/jeu.png)](docs/jeu.png) |
| Clique sur une conversation pour voir les étapes de la tâche. | Chaque projet combat son champignon. Valide un travail fini pour gagner des spores et équiper tes équipes. |

*Captures en mode démo avec des projets fictifs. Clique sur une image pour l’agrandir.*

## Fabriquer et installer

Pour la fabriquer, il faut Windows, le SDK .NET 9, Rust (avec les outils C++ de Visual Studio), Node.js pour les scripts et, la première fois, Internet (.NET vient de nuget.org, les bibliothèques Rust de crates.io).

1. `app\construire.cmd` fabrique l'app dans `Open Space\`.
2. `powershell -ExecutionPolicy Bypass -File app\installer.ps1` l'installe dans `%LOCALAPPDATA%\Programs\Open Space` et pose un raccourci sur le Bureau.

`Ouvrir Open Space.cmd` lance la même page dans le navigateur, sans l'app. La première fois, il fabrique le moteur.

## Sur un autre PC

Télécharger `Open-Space.zip` sur la [page des versions](https://github.com/CharlesRizzon/open-space/releases/latest), le décompresser et lancer `Open Space.exe`. L'app n'est pas signée : au premier lancement, Windows peut demander « Informations complémentaires », puis « Exécuter quand même ». Il faut Windows 10 ou 11 en 64 bits, avec WebView2. .NET est dans le dossier.

## Mises à jour

L'app regarde la dernière version publiée sur GitHub 30 secondes après son ouverture, puis toutes les quatre heures. Une nouvelle version est téléchargée en silence et vérifiée avec l'empreinte donnée par GitHub (`moteur/reseau/src/maj.rs`).

« Mettre à jour » vérifie qu’il s’agit toujours de la dernière version, puis regroupe les nouveautés de toutes les versions depuis celle installée, de la plus récente à la plus ancienne. Si une autre version paraît pendant la lecture, le clic sur « Redémarrer et mettre à jour » affiche les notes actualisées avant de demander à nouveau ton accord. Un seul redémarrage suffit. Après l’installation, la fenêtre récapitule les changements. Tout se retrouve dans Réglages, « Aide ».

Si une mise à jour attend à l’ouverture, Open Space vérifie aussi la dernière publication et remplace au besoin le téléchargement en attente. Si GitHub est inaccessible ou si l’opération prend plus de douze secondes, l’app démarre avec la version installée et reprend la recherche en arrière-plan.

- La nouvelle version se pose elle-même (`MiseAJour`, dans `app/Programme.cs`). Si un fichier refuse, si la nouvelle s'arrête trop tôt, se fige, ou si sa page n'a pas répondu dix secondes de suite en 90 secondes, l'ancienne revient entière, seule, et l'app ne réessaie que sur un clic.
- Les réglages et les autres fichiers du dossier ne sont pas touchés. Un nouveau dessin d'icône n'arrive sur le raccourci du Bureau qu'avec `installer.ps1`.
- Rien n'est envoyé, à part la demande à GitHub. Pour tes projets, voir « État de Git ». Une copie d'essai (`BUREAU_DONNEES`) ne se met pas à jour, sauf avec un faux GitHub dans `BUREAU_MAJ`.

### Suivre les versions et préparer la prochaine

Dans l’app Windows, ouvre **Projets** et choisis **Open Space**. La fiche affiche le nombre de PR fusionnées dans `main` depuis la dernière publication GitHub, même quand ce nombre vaut zéro. Une fusion classique compte une fois, quel que soit le nombre de commits de la branche. Les branches distantes sans PR, les PR ouvertes et les commits directs restent visibles à part. Les commits directs font aussi partie de la prochaine version.

Ce suivi apparaît quand l’app connaît le projet « Open Space » et que son dépôt `origin` est `CharlesRizzon/open-space` sur GitHub. Si besoin, ajoute le dossier dans Réglages et connecte GitHub CLI (`gh auth login`). Le suivi interroge GitHub au démarrage, toutes les minutes quand la fenêtre est visible, à son retour à l’écran et à l’ouverture du panneau. **Actualiser** permet de vérifier immédiatement. En cas d’erreur, la fiche le signale et garde le dernier nombre connu jusqu’au prochain relevé réussi. « À vérifier » indique qu’aucun relevé n’a encore réussi. Au-delà de 100 branches, 100 PR ouvertes ou 1 000 commits à comparer, le suivi signale une liste incomplète.

Le détail donne la version installée, la version publiée et ses notes. « À installer » signale une version plus récente que la tienne. La mise à jour automatique de l’app reste indépendante.

- **Publication prévue** enregistre une date facultative sur ce PC. Seule une date dépassée donne un retard. La publication suivante rend cette date caduque.
- **Préparer la version** ouvre « Nouvelle tâche » sur Open Space. Choisis l’IA : la conversation s’ouvre avec la demande déjà écrite, il ne reste qu’à l’envoyer. L’agent vérifie que le travail terminé est commité, poussé et fusionné, complète ce qui manque, écrit les notes et lance les vérifications. Il te montre le numéro et les notes, puis attend ton accord avant de publier. La demande cite les nombres et les numéros de PR vus dans l’app, jamais leurs titres (`demandeVersion`, dans `versions.js`). Sur tes autres projets, la demande est générique : l’agent cherche d’abord comment le projet se publie et te propose une méthode s’il ne trouve rien (`demandeProjet`, dans `historique.js`).

L’app ne pousse, ne récupère et ne fusionne rien elle-même, ici comme dans tes autres projets.

Pour essayer sans GitHub, lance `"Open Space.exe" --demo-versions`. Le profil, les agents et le suivi sont simulés.

### Publier une version

1. Ajouter la version en haut de `NOUVEAUTES.md` : `## 1.1.0 · 3 janvier 2027`, puis ce qui change, écrit pour ceux qui s'en servent. C'est le seul endroit où le numéro s'écrit : l'app et la page GitHub le lisent là.
2. Commiter sur une branche qui contient le dernier `main`. `node app/publier.mjs` y lance les essais, fabrique l'app depuis ce commit, vérifie qu'elle démarre, puis essaie la vraie mise à jour, sans rien envoyer. Compter une dizaine de minutes. Au premier échec, rien ne part. Il faut `gh` connecté.
3. Après l'accord, fusionner la branche dans `main` par une PR, mettre à jour le `main` d'ici, puis lancer `node app/publier.mjs --publier`. Si le contenu est exactement celui de l'étape 2, le fichier déjà vérifié part tout de suite, avec les notes. Si quelque chose a changé, si une autre version est sortie ou après un jour, il vérifie tout de nouveau avant d'envoyer (`app/preuve.mjs`).

L'essai de la mise à jour (`app/passage.mjs`) part de la dernière version publiée. Elle télécharge la nouvelle, la pose sur un clic, et la nouvelle doit s'ouvrir avec les mêmes réglages et les mêmes tâches gardées. Il recommence avec une version en panne, puis avec une version qui se fige : l'ancienne doit revenir. Il provoque ensuite quatre pannes dans la nouvelle, qui doit se débloquer seule sans couper un agent au travail (« Si l'app se bloque »). Les fenêtres d'essai s'ouvrent hors de l'écran, sans toucher à ton app ni à tes réglages, et l'essai échoue si l'une d'elles se voit. Seule une ancienne version d'avant `BUREAU_DISCRET` se montre encore.

Une version publiée pose problème : `gh release edit v1.8.0 --prerelease`. GitHub redonne alors la précédente. Ceux qui n'ont pas encore la mauvaise ne la reçoivent plus, et une app ouverte qui l'avait seulement téléchargée l'oublie à sa prochaine vérification. Ceux qui l'ont déjà la gardent jusqu'à la suivante : publie vite une correction, avec un numéro plus haut.

La 1.0.0 n'accepte une version que si elle contient `moteur/node.exe` et `moteur/serveur.mjs`. `app/moteur.mjs` les y met donc, vides. Les retirer couperait les mises à jour de ceux qui l'ont encore.

Le dépôt doit être public : sinon GitHub répond qu'il n'y a rien, et personne ne reçoit de mise à jour.

## À traiter ou terminé

L'état d'un agent arrêté vient de ce qu'il fait et de ce qu'il déclare. Ses phrases ne servent plus à le deviner, sauf pour un sujet relayé, un essai demandé ou une vérification bloquée. Dans l'ordre :

| Ce que voit Open Space | Liste | Ce qui s'affiche |
|---|---|---|
| Une panne, une carte à boutons, une question à la fin du message | À traiter | « Attend ta réponse » |
| Il déclare `"toi"` | À traiter | « Attend ta réponse », ou « Relayé à… » |
| Un travail en arrière-plan, son équipe ou une conversation qu'il a lancée travaille | En attente | Un café |
| Il déclare `"attente"` | En attente | Un café |
| Il déclare `"relecture"` | Terminé | « À relire » |
| Il déclare `"fini"` | Terminé | « C'est fait », même s'il a changé des fichiers |
| Il ne déclare rien, mais pose une question dans ses deux derniers paragraphes | À traiter | « Attend ta réponse » |
| Il ne déclare rien, et a pu changer des fichiers ou te dit quoi essayer | Terminé | « À relire » |
| Rien de tout ça | Terminé | « C'est fait » |

Jusqu'à la 1.28, une vingtaine de règles devinaient l'état d'après des mots (« j'attends », « tourne encore », « dis-moi »). Elles se trompaient trop souvent et sont retirées. Un agent sans marque qui écrit « J'attends ton accord » est donc dans « Terminé » : donne-lui la consigne plus bas.

Quand Open Space détecte une vérification bloquée chez Claude ou Codex, la tâche rejoint **À traiter**. Le bilan explique le blocage et garde l’historique des refus. Un autre essai avec un résultat sur la même cible peut lever le blocage. Cette détection dépend du journal disponible et des formulations reconnues dans la réponse finale.

Pour une nouvelle tâche de Claude ou de Codex, le moteur compare le dépôt du projet à la branche principale connue localement, sans rien télécharger. Si la branche du projet est en retard, « Nouvelle tâche » le dit sur la ligne « Branche », sans bloquer. Un projet à jour, ou sans dépôt Git à sa racine, n'a pas cette ligne. Avec une autre IA, il ne reste que ce qui se fait sans elle.

- **Le projet est sur sa branche principale** : « Mettre à jour » récupère les commits déjà connus. Jamais de fusion : si un fichier changé ici, même ignoré par Git, change aussi là-bas, rien ne bouge et l'app nomme ce fichier. Refusé aussi pendant qu'Unreal travaille sur le projet.
- **Le projet est sur une autre branche, ou sa branche principale a des commits à envoyer** : il faut fusionner. « Confier à Claude » ou « Confier à Codex » ouvre une conversation avec la demande déjà écrite, à envoyer toi-même.

L'agent part du dossier du projet, sauf si tu choisis dans « Partir d'une autre copie » une des copies Git imbriquées à la révision principale. Une copie qui a changé entre-temps est refusée, jamais remplacée par une autre. Leurs éventuelles modifications locales sont conservées. Pour une copie externe, ajoute son dossier comme projet. Une réponse dans un fil existant reste dans son dossier d’origine.

« À traiter », la pastille et « Rien ne t'attend » suivent la même décision. Une question à la fin du message compte même sans boutons. Sans marque, Open Space retient la dernière question qui demande une réponse dans les deux derniers paragraphes. Il ignore les questions citées entre guillemets, en citation Markdown ou dans du code. Elles ne retardent pas non plus le classement en attendant les boutons de Claude (`interrogation` dans `moteur/socle/src/annonces.rs`).

« J'archive cette session ? » seul laisse la tâche dans « Terminé ». « Tu veux tester ? » y ajoute « À relire ». Si l'agent demande aussi une décision, comme « Tu veux tester ou je publie maintenant ? », sa carte passe dans « À traiter ».

« En attente » regroupe les agents qui attendent la fin d'un travail (voir plus bas) et ceux qui déclarent attendre un tiers ou une autre conversation. Un agent « En attente » garde son poste, avec un café et « En attente » dans sa bulle, ou « En attente d'une relecture » si sa dernière phrase parle d'une relecture. Il ne sonne pas et n'est pas compté dans « À traiter ». S'il ne manque que ton essai ou ton avis, il a fini : il est dans « Terminé », où sa carte garde sa dernière phrase (`aVoir`), et va en zone AFK avec « À relire ». Le statut suit son dernier message : il change dès que l'agent reprend.

### Un sujet relayé à une autre conversation

Une demande n'a qu'une carte, chez l'agent qui en a besoin. Quand un agent écrit qu'une autre conversation attend ton accord (`RELAYE`, dans `moteur/socle/src/annonces.rs`), Open Space regarde où en est celle-ci (`moteur/src/relayes.rs`), même s'il s'est déclaré `"toi"` :

- **Elle travaille ou te demande quelque chose** : lui est « En attente », sans son ni pastille. Sa bulle dit « Relayé à… », avec une petite boule de papier. Dans la liste, un clic sur « Relayé à… » mène à l'autre conversation.
- **Elle a fini depuis** : lui aussi est dans « Terminé ».
- **Elle est introuvable, ou les deux se renvoient la demande** : son statut ne change pas. Mieux vaut te déranger que manquer une demande.

S'il te demande aussi quelque chose pour son propre travail, il reste dans « À traiter ». L'autre conversation est reconnue à son lien dans le message, sinon à son nom s'il est le seul. « La nouvelle conversation est lancée : … » (`CONFIE`) affiche aussi « Relayé à… » si l'agent s'est déclaré `"attente"`, mais il reste « En attente » après la fin de l'autre : il peut avoir une suite à faire.

### Le statut déclaré par l'agent

Un agent dit lui-même où il en est, sur la dernière ligne de son message : `[statut]: # "fini"`, `"attente"`, `"relecture"` ou `"toi"` (`moteur/socle/src/statut.rs`). En Markdown, cette ligne ne s'affiche pas si une ligne vide la précède. Open Space la retire de la fiche, du bilan et de la recherche. Les références que Codex ajoute après cette ligne ne masquent ni la marque ni la question. La carte montre la dernière phrase ou la question à traiter.

Une carte à boutons, une panne et une question à la fin du message passent avant elle : mieux vaut te déranger que manquer une question. Un travail encore en cours aussi, sauf s'il a déclaré `"toi"`.

`"fini"` et `"relecture"` l'envoient en zone AFK et dans « Terminé » : dans les deux cas, son travail est fini. `"relecture"` affiche « À relire » au-dessus de lui, et « Ouvrir » le laisse en place. `"attente"` le garde à son poste, dans « En attente ». `"toi"` le met dans « À traiter », sauf si la demande est chez une autre conversation (voir au-dessus).

Sans la consigne, un agent n'écrit pas la marque. Codex lancé d'ici la reçoit tout seul, sauf si `developer_instructions` est dans ses réglages. Ailleurs, ajoute-la toi-même dans `~/.claude/CLAUDE.md` ou `~/.codex/AGENTS.md`, car Open Space n'y écrit jamais :

> Open Space montre ton statut à l'utilisateur. Quand ton message final ne se termine pas par une question, termine-le par une ligne vide, puis une marque seule sur la dernière ligne, sans la commenter ni la mettre dans un bloc de code. Par exemple : [statut]: # "fini". Quatre valeurs : "fini", tu n'attends plus rien ; "attente", tu attends un travail en cours, une autre session ou un tiers ; "relecture", il ne manque que l'essai ou la relecture de l'utilisateur ; "toi", tu es bloqué sans une réponse ou un geste de l'utilisateur. Si c'est une autre session qui attend l'utilisateur, mets "attente", pas "toi" : elle le lui demande elle-même. Si ton message se termine par une question, ne mets pas de marque.

**Un agent mal classé ?** Regarde d'abord s'il a mis sa marque. Sinon, c'est la consigne qu'il lui manque, pas une règle de plus. Le banc `moteur/socle/tests/phrases.txt` garde un exemple de chaque cas, relu par `cargo test --manifest-path moteur/Cargo.toml -p socle`.

### Les cartes reconnues

Dans `moteur/socle/src/cartes.rs` :

- **Claude** : les questions à choix, un plan à valider, et la boîte à boutons sous une réponse. L'app dessine cette boîte trois à quatre secondes après la réponse et la garde dans son fichier de session (`answerBox`, lu par `moteur/src/boites.rs`) : après une réponse qui finit par une question, Open Space l'attend donc 12 secondes avant d'annoncer la question. Une boîte qui propose seulement d'archiver ne compte pas : la tâche est dans « Terminé ».
- **Codex** : ses questions à choix, même quand il continue à travailler en attendant ta réponse. Et les autorisations que son app te demande, par exemple pour contrôler une fenêtre : la conversation n'en dit rien et se tait, alors Open Space les lit dans le journal de l'app (`moteur/src/demandes.rs`). Elles se donnent là-bas, avec « Ouvrir ».

Un agent traité (« Fait », « Retirer », « Valider », ou « Ouvrir » s'il a terminé et qu'il n'y a rien à tester) quitte le bureau tout de suite, sauf si ses sous-conversations travaillent encore ou si un relais est commencé. « Annuler » le fait revenir.

« Ouvrir » laisse en place celui qui attend quelque chose (ta réponse, ton essai, une autre conversation). Il laisse aussi celui dont le travail est à tester, pour que tu le retrouves après ton essai : depuis ta dernière demande, il a changé des fichiers, une de ses commandes a pu en changer, ou il te dit quoi essayer, sauf s'il a déclaré `"fini"` (`a_tester`, dans `moteur/src/fiches.rs`, et `part_ouvert`, dans `moteur/src/gestes.rs`). Ceux-là affichent « À relire », avec un œil, au-dessus d'eux en zone AFK, dans la liste et dans leur fiche (`aRelire`, dans `bilan.js`). « C'est fait » veut donc dire qu'il n'y a rien à regarder. Ensuite, « Retirer » ou « Valider après essai » le fait partir. En mode Jeu, « Ouvrir » ne fait partir que celui dont tu as validé le travail, pour ne pas perdre ses spores, et « Coup final » le laisse en place. Une conversation ouverte directement dans Claude ou Codex ne se voit pas d'ici : l'agent reste.

Quand tu archives ou supprimes une conversation dans Claude ou Codex, Open Space la retire du bureau et des tâches dès qu’il peut confirmer son état. Un relais commencé ou un brouillon reste accessible. Si tu désarchives la conversation, sa carte non traitée peut revenir pendant les sept jours qui suivent la réponse. Open Space ne marque pas la tâche « Fait » et ne change rien dans Claude ou Codex.

La zone AFK s'agrandit pour accueillir tous les agents qui ont fini, et seulement eux. Ceux qui attendent une commande, leur équipe, une relecture ou quelqu'un d'autre gardent leur poste. Chaque conversation principale garde son personnage sans limite de durée ni de nombre, même si tu fermes la conversation, sans l'archiver, ou redémarres Open Space. Le choisir ou lire son suivi le laisse en place. Après 15 minutes, des « Zzz » flottent au-dessus de lui, sauf dans Office, plus sobre (`ronfle`, dans `signaux.js`). Une sous-conversation ou une tâche finie mise dans « Plus tard » part 5 minutes après sa fin.

Un agent arrêté qui attend quelque chose de toi reste à son poste, en jaune, même si sa conversation est fermée, jusqu'à ta réponse ou ton geste (`aLeurPoste`, dans `bureau.js`). « Plus tard » le fait partir tout de suite, et il revient à l'heure du rappel. Un agent dont l'équipe travaille encore reste aussi à son poste, et boit un café en l'attendant.

Un agent que tu arrêtes toi-même, chez Claude, Codex ou Antigravity, quitte son poste au relevé suivant. Il va en zone AFK avec « Arrêté », est rangé dans « En pause », et part 15 minutes après. Rien ne sonne. Ses sous-agents arrêtés avec lui partent aussi. Une commande que Claude avait laissée en arrière-plan continue de tourner, mais ne le retient plus : à sa fin, Claude reprend la main tout seul, et l'agent retourne à son poste.

Dans la pièce, chaque blocage a sa pose (`signaux.js`) : la main levée pour une question, une feuille à cocher pour un accord, un plan déroulé pour un plan à valider. Après 10 minutes, l'agent s'impatiente et sa bulle dit depuis quand. Après 30 minutes, il s'endort en tenant toujours sa demande. En rouge, une panne ou un arrêt : il est affalé sur son bureau, avec des croix à la place des yeux, ou le visage éteint si sa conversation s'est coupée. Antigravity ne dit pas s'il attend un accord ou une réponse : il lève la main. Pour tout voir : `?demo=signaux`.

« Plus tard » demande quand la remettre dans « À traiter » : dans 1 h, ce soir (18 h, proposé jusqu'à 17 h), demain (9 h), ou sans rappel.

Un agent qui attend la fin d'un travail n'a pas terminé : il reste à son bureau avec un café et « En attente » dans sa bulle, rangé dans « En attente », sans notification, et reprend tout seul à la fin (`moteur/socle/src/attente.rs`). Cela vaut pour une commande laissée en arrière-plan, une surveillance ou un réveil programmé par Claude, et pour une attente au premier plan, chez Claude comme chez Codex : là, il ne quitte « En cours » qu'après une minute, pour ne pas changer de liste à chaque commande (`patiente_depuis`, dans `moteur/src/agents.rs`). Un agent qui attend son équipe y passe tout de suite, que ce soient ses sous-agents ou les conversations qu'il a lancées. S'il travaille en même temps qu'elle, il reste dans « En cours » (`attend_equipe`, dans `moteur/src/journaux.rs`). Comme les autres listes, « En attente » n'apparaît que si quelqu'un y est.

- S'il te montre une carte ou te demande quelque chose en attendant, cela passe avant : il est dans « À traiter ». De même quand ses sous-agents travaillent encore.
- Un sous-agent de workflow a fini dès qu'il a rendu son résultat (`rendu`, dans `moteur/src/journaux.rs`).
- Un serveur laissé allumé (`npm run dev`, une API sur un port) ne compte pas : il ne finit jamais. S'il est lancé par un script au nom neutre, l'agent paraît attendre, six heures au plus.

## Bilan de fin de tâche

Dès la fin, la ligne résume les contrôles repérés. Sur une carte, il tient en quelques mots : tests, fichiers changés, essai à faire. Clique sur la tâche pour lire le bilan entier dans sa fiche. Tu y retrouves la compilation, les tests, les fichiers changés et ce que l’agent te laisse à essayer. Clique sur les fichiers pour les voir, puis sur l’un d’eux pour lire les changements.

- **Travail rendu** indique que l’agent a fini. **Valider après essai** enregistre ton propre avis pour cette réponse seulement. L’agent part aussitôt, sauf en mode Jeu. « Annuler », affiché 8 secondes, le ramène, et sa fiche permet alors d’annuler la validation. Ni une lecture, ni un classement, ni la réussite des tests ne valent validation. Une attente de relecture reste visible. Une panne, un blocage ou une question à traiter restent prioritaires.
- Pour demander une correction, « Ouvrir » mène à la conversation dans son app. La reprise se marque, avec ou sans motif, dans « Projets », sous-onglet « Conversations », par semaine. Le motif reste dans Open Space. Une reprise déjà marquée se modifie ou se retire aussi dans le bilan.
- Les contrôles en échec, inconnus ou à relancer passent en tête. Si le journal montre du code modifié sans trace de tests, la fiche le signale même si la compilation a réussi. Le journal peut être incomplet.

- Quand le journal le permet, le bilan indique combien de tests ont réussi, échoué, été ignorés ou annulés. Il reconnaît les récapitulatifs courants de Node, Cargo, Jest, Vitest, Playwright et pytest, même affichés par un script du projet, dans une boucle ou en arrière-plan. Une sortie que Claude a rangée dans un fichier est relue tant que ce fichier existe. Une commande réussie sans décompte ne dit pas combien de tests ont tourné. Zéro test exécuté ne vaut pas réussite.
- Seuls les derniers résultats comptent. Un échec disparaît dès que les mêmes tests passent ensuite, même avec un autre filtre, dans la suite complète, ou dans le dossier principal après une copie de travail. Un échec dans la suite complète s’efface aussi quand la sortie nomme les fichiers en échec et qu’ils passent tous ensuite. Sans cette preuve, il reste affiché (`moteur/fiche/src/bilan/finaux.rs`).
- Si le même outil a vérifié plusieurs cibles, **Voir les résultats** montre les derniers essais retenus, avec les échecs en tête. Les comptes restent séparés car les essais peuvent se recouper. Le détail reprend les noms des fichiers reconnus, sans les chemins complets ni la commande. « Voir la sortie » reste disponible pour les relances lancées ici.
- « Réussi » demande une preuve dans le journal : le bilan écrit par l'outil de test, ou un code de sortie que rien ne masque. Sinon, la fiche dit ce qui manque : sortie filtrée, boucle incomplète, script sans bilan. Un essai plus vieux que le dernier changement le dit.
- « Fais le commit » ou « Réinstalle » ne change rien : la fiche montre alors le dernier message qui a changé des fichiers, et les essais faits depuis.
- Une commande peut changer un fichier sans que le journal le dise : la liste le signale.
- Un nouvel outil de test s'ajoute dans `OUTILS`, dans `moteur/fiche/src/bilan.rs`.

### Voir les changements

Une fenêtre montre les lignes ajoutées et retirées, fichier par fichier. Les flèches passent d'un fichier à l'autre.

- Tout vient du journal de l'agent et de ses sous-agents, pas de Git : on ne voit que ses changements à lui, même si un autre travaille dans le même dossier.
- Un fichier retouché plusieurs fois ne montre que le résultat, comparé au début du dernier message qui a changé des fichiers.
- Le journal ne dit pas tout. Une commande peut changer un fichier sans laisser le détail : la fenêtre le dit, avec le nombre de lignes s'il est connu. Les retouches d'Antigravity et des sous-agents de Claude n'ont pas toujours de numéro de ligne.
- 1500 lignes par fichier et 100 fichiers au plus (`moteur/fiche/src/changements.rs`, `moteur/fiche/src/bilan.rs`).

Un clic sur une ligne y écrit une remarque : Entrée la garde, Maj + Entrée va à la ligne, Échap abandonne. « Copier » réunit les remarques en un message. « Ouvrir » affiche la conversation sans modifier le presse-papiers. Elles restent si tu fermes la fenêtre, jusqu'à la fermeture de l'app ou un nouveau message à l'agent.

### Relancer un essai

« Relancer » apparaît sur un test ou un contrôle échoué, au résultat inconnu, ou plus vieux que le dernier changement. Le nouveau résultat remplace l'ancien, avec sa sortie. Avec « Lancer avec Codex », c'est le seul endroit où Open Space lance quelque chose dans un projet, et seulement sur ton clic.

- La commande est celle que l'agent a lancée, lue dans son journal, sans ce qui l'entourait (`cd`, `git push`, `| tail`). La page n'envoie qu'une clé.
- Pas de bouton au moindre doute : variable, boucle, script maison, mode veille, option qui réécrit des fichiers. Ni pour les builds et Unreal, trop lourds.
- Un script `npm run test` ou `lint` fait ce que le projet y a mis : il peut écrire des fichiers.
- Un seul essai à la fois, dix minutes au plus, avec `CI=1`. Fermer l'app l'arrête. Les résultats ne survivent pas à la fermeture.

Les règles sont en haut de `moteur/fiche/src/relance.rs`.

## La tâche d'un agent

Clique sur un personnage ou sur sa ligne : sa fiche s’ouvre à droite. Elle réunit tout ce qu’Open Space sait de lui : son état, ce qu’il fait ou ce qu’il te demande, ses étapes, ta demande de départ, son bilan, ses photos et vidéos, la longueur de la conversation et les conversations liées. Ses boutons restent visibles. Elle montre aussi ta dernière précision distincte trouvée dans la fin du journal, en écartant les simples acquiescements et les commandes de réglage reconnues. Le fil complet reste dans l’app de l’agent.

En mode Sérieux, tire le bord gauche de la fiche pour régler sa largeur. Elle garde cette largeur quand tu changes de tâche ou de liste, jusqu’à la fermeture de l’app. Un double-clic sur le bord rétablit la largeur du thème. Au clavier, sélectionne la poignée avec Tab, ajuste avec les flèches gauche et droite et rétablis la largeur avec Entrée.

À la fin, le bilan apparaît dans la même fiche.

Quand la lecture prend du temps, des silhouettes réservent la place des cartes, de la demande, du bilan et des photos ou vidéos. Les étapes déjà connues s’affichent dès l’ouverture. Les relevés suivants laissent les informations visibles pendant la lecture. Les silhouettes restent fixes si les animations de Windows sont désactivées.

- **En Fun et en Jeu, elle prend la place de la liste.** « Toutes les tâches », Échap ou un clic dans le vide ramènent à la liste. Les flèches passent à l’agent précédent ou suivant, dans l’ordre de la liste. Le bouton à leur droite élargit la fiche (`situerFil`, dans `lire.js`). Si la liste était cachée, la fiche s’ouvre quand même.
- **En mode Sérieux, elle est à droite du tableau.** Un second clic sur la ligne, la croix ou Échap la ferme. Ses boutons sont en haut.
- **Elle montre toujours l’agent choisi**, dans les trois modes (`detailler`, dans `serieux.js`). Si tu as commencé à y écrire, elle reste sur le même agent (`retenirLecture`).
- **La liste, elle, résume.** Une carte dit en une ligne ce que montre le bilan, combien il y a de photos, si la conversation est longue et combien d’autres y sont liées. Une ligne en cours montre son IA, sa durée et son avancement.
- **Ce qu’il fait, c’est maintenant.** S’il mène plusieurs gestes à la fois, l’app montre le dernier lancé qui tourne encore. Un geste terminé reste affiché trois secondes, puis « Réfléchit » (`en_ce_moment`, dans `moteur/src/journaux.rs`). Sa liste d’étapes et ses autres outils de rangement ne comptent pas. Codex ne dit pas toujours quelle commande il lance : « Lance des commandes » reste alors général.
- **S’il attend quelque chose de toi**, son dernier message ou ses questions apparaissent en premier. S’il a fini, son bilan passe avant les étapes. « Ouvrir » mène à la conversation dans son app.
- **Dans « Projets », elle se cache.** Elle revient au bureau comme tu l’as laissée, avec ton texte commencé.
- **Quand l'agent quitte la pièce**, sa fiche se ferme, sauf si tu es en train de remplir une carte de choix ou de consulter un message retiré de la file.
- La demande est lue au début du journal, dans ses 8 premiers Mo ; le reste à la fin, seulement quand il a grandi (`moteur/src/fil.rs`). La page n'en montre que l'utile (`fil.js`).
- Codex compresse ses conversations au bout d’une semaine environ (`.jsonl.zst`). Open Space les lit aussi, en mémoire, sans rien écrire : seulement leurs 8 premiers et 8 derniers Mo (`ouvrir`, dans `moteur/socle/src/journal.rs`). La recherche et les images qu’elles citent (`avancer`, dans `moteur/fiche/src/medias.rs`) demandent de les lire en entier, une seule fois.

## Répondre aux agents

Dans la liste, la fiche de l’agent, les bilans et « Projets », utilise **Ouvrir** pour écrire ta réponse dans Codex ou Claude. Pour Antigravity, le bouton ouvre l’application. Open Space ne prépare ni ne copie de réponse. Les choix proposés dans l’application d’origine restent consultables ici.

Un agent lancé dans Open Space peut avoir besoin de toi pendant son exécution.

- **Accords**. « Accepter » et « Refuser » s’appliquent à la demande affichée. Une demande trop longue se lit en entier dans la fiche avant de décider.
- **Cartes de choix**. Quand Codex attend tes choix dans Open Space, utilise « Choisir ». Tu peux sélectionner une option ou préciser ta réponse sur la carte.
- **Anciennes réponses**. Un message déjà mis en file peut encore partir. « Retirer de la file » annule l’envoi et laisse le texte visible dans la fiche. Un brouillon en échec reste lisible.
- **Limites** : la conversation garde son mode, « plan », lecture seule et « sans limites » compris. Si Codex est en approbation automatique dans son app, son relecteur (`approvalsReviewer`) donne aussi ses accords ici ; sinon, ils passent par toi. En automatique et en accès complet, il garde ses serveurs MCP, ses extensions et le pilotage du navigateur et du PC, comme dans son app. Dans les autres modes, ils sont coupés, car ils agissent hors de son bac à sable : pour eux, passe par « Ouvrir ». Si un outil MCP attend ton accord, sa carte le demande. Un formulaire à remplir ou un lien à ouvrir est refusé d'ici.
- **Fermer Open Space arrête les agents lancés ici.** L’application te prévient avant de se fermer.

## État de Git

Dans **Projets** et **Réglages → Projets**, chaque dépôt a deux indications séparées. Un projet sans Git ne montre aucune de ces indications.

- **Git** compare les commits de la branche ouverte à ceux de la branche distante qu’elle suit. Survole le résultat pour voir les deux noms. Un dossier à jour peut encore avoir des fichiers modifiés. Sans branche suivie ou sans réponse vérifiable du serveur, l’app le précise. Avant Git 2.41, elle indique « À vérifier ».
- **Publiée** donne la dernière version publiée sur GitHub, ou étiquetée sur un autre serveur Git, et la compare au code du dossier. « Incluse dans le dossier » signifie que le dossier contient cette révision et des commits supplémentaires. On peut donc être à jour avec Git et avoir des PR à publier. Seule l’app Open Space connaît aussi sa propre version installée.

Dans l’app Windows, tant que l’une de ces vues est visible, le moteur vérifie les publications environ toutes les minutes, un dépôt à la fois. Il utilise GitHub CLI pour les adresses GitHub.com reconnues sur `origin` et compare la publication à la branche par défaut du dépôt. Les fusions GitHub classiques comptent une fois. Les autres commits, y compris les fusions par écrasement ou rebasage, sont indiqués séparément. Si la comparaison échoue, le nombre est omis. En cas de panne, la dernière publication connue porte la mention « à vérifier ». Le suivi des autres projets est en lecture seule.

Sur les autres serveurs (Forgejo, Gitea, GitLab…), l’app lit les étiquettes avec tes accès Git, sans mot de passe à saisir ni rien télécharger. Elle retient la plus haute de la forme `v1.2` ou `1.2.3`, même posée par quelqu’un d’autre. Les préversions sont ignorées. Les changements affichés sont ceux de la branche par défaut depuis cette étiquette. Un changement tout juste envoyé attend la prochaine récupération, cinq minutes au plus. Une fusion classique de Forgejo ou de Gitea compte comme une PR, le reste comme des commits. Les PR encore ouvertes et « Préparer la version » restent réservées à GitHub. Si aucune version n’est lisible sur le serveur, l’app indique le tag local le plus proche, « Non vérifiée » (`moteur/src/publications.rs`).

Dans **Projets**, chaque dépôt dit aussi ce qui reste à faire. Tout est en lecture seule : pour envoyer ou fusionner, demande-le à un agent. Pour récupérer, « Nouvelle tâche » propose « Mettre à jour ».

- **À envoyer** : ce qu'aucun dépôt distant n'a, sur la branche ouverte et dans les copies de travail des agents.
- **À récupérer** : une PR fusionnée sur GitHub n'arrive pas toute seule dans ton dossier.
- **À commiter** : les fichiers modifiés ou nouveaux du dossier principal. Ceux des copies de travail n'y sont pas : un agent est souvent dessus.

Fenêtre affichée, Open Space demande à chaque dépôt distant ce qu'il a de nouveau toutes les cinq minutes (`git fetch`, avec tes accès Git, sans jamais demander de mot de passe). S'il ne répond pas, l'état passe à « À vérifier », et il réessaie un quart d'heure plus tard. Un commit ou un envoi fait ici est vu en quelques secondes, un fichier modifié en une minute environ (`moteur/archives/src/git.rs`).

## La semaine d'un projet

« Projets » a trois sous-onglets, pour un projet comme pour « Tous les projets » : « Versions », « Conversations » et « Mémoire ». Celui que tu choisis reste ouvert quand tu changes de projet. Un projet sans dépôt Git n’a pas « Versions ».

Dans « Conversations », « Par semaine » ne montre que la semaine choisie, du lundi au dimanche. Les flèches changent de semaine, « Tout l’historique » revient à la vue complète.

- **Tous les projets** : l'activité de chacun, du plus sollicité au moins sollicité, avec ses demandes, ses conversations, tes commits, tes reprises et ses pannes. La barre compare le nombre de demandes. Clique sur un projet pour ouvrir sa semaine.
- **Un projet** : ses commits et ses reprises, puis ses conversations de la semaine.
- **Copier** donne un court résumé, dix lignes au plus : les conversations où tu as le plus écrit et les derniers commits, pour tous les projets ou pour celui choisi (`texte`, dans `semaine.js`). Le bouton attend la fin de la lecture des journaux. D'ici là, les chiffres sont provisoires et se complètent tout seuls.
- **Reprises.** Une tâche correspond à une conversation du projet active cette semaine-là. Marque une reprise dans la liste. Le bilan la rattache à la semaine du rendu examiné. Une même conversation compte au plus une fois dans cette semaine, même après plusieurs corrections. Un simple échange supplémentaire ne compte jamais.
- Le graphique répartit les reprises marquées, y compris celles sans motif. Un motif précis en tête donne un conseil pour la prochaine tâche. « Voir les reprises » filtre les conversations. Ces annotations locales restent après redémarrage et ne sont pas incluses dans « Copier ».
- Les conversations viennent de l'index de recherche, sans les sous-agents. Les commits sont ceux de ton adresse Git, sur toutes les branches locales.
- Une conversation lancée dans le dossier temporaire de Windows (`AppData\Local\Temp`), souvent un essai fait par un autre agent, n'est pas comptée dans « Projets » (`jetable`, dans `moteur/src/lieux.rs`). Un dossier ajouté comme projet compte toujours. Un projet dont le dossier a disparu n'apparaît pas.

## Mémoire

Dans « Projets », le sous-onglet « Mémoire » montre ce que Claude et Codex relisent d'une conversation à l'autre : leurs consignes, leurs mémoires et les documents du projet. L'arbre réunit les fiches du projet choisi. Clique sur une fiche pour la lire à droite, puis « Ouvrir le fichier » pour la modifier dans ton logiciel. Dans « Tous les projets », la liste réunit toutes les mémoires, avec « Commun à tous », « Hors projet » et celles des projets dont le dossier a disparu.

- En tête de chaque projet, le poids approximatif, en tokens, de ce que Claude et Codex lisent à chaque démarrage.
- « Hors index » signale une fiche que rien ne relie à l'index `MEMORY.md` : l'agent risque de ne pas la retrouver. « Lien mort » signale une fiche citée par l'index, mais absente.
- La recherche lit le titre, la description et le texte des fiches, sans tenir compte des accents : celles du projet choisi, ou toutes dans « Tous les projets ».
- « Dossier introuvable » signale un projet dont aucun dossier connu n'existe plus. « Ancien emplacement » signale la mémoire d'un dossier disparu, quand le projet existe encore ailleurs.
- Lecture seule : Open Space ne modifie aucune mémoire (`moteur/archives/src/memoire.rs`).

## Notifications

Dans « Réglages » → « Notifications », clique sur un son pour l’écouter et le choisir. Les neuf sons graves se trouvent après Hibou. Ton choix actuel reste enregistré tant que tu ne le changes pas.

- Une question, un accord, une panne ou une fin : deux à trois secondes après l'arrêt de l'agent, le temps de voir s'il repart tout seul.
- Les questions et les fins de tâche gardent le son choisi, même si d’autres agents travaillent ou qu’Open Space est au premier plan. Les fins qui suivent une alerte dans les 15 secondes se regroupent dans une seule notification.
- Un agent qui s’arrête pour attendre autre chose que toi, comme une autre conversation, ne prévient pas : il est dans « En attente ». S’il attend ta relecture ou ton essai, la notification s’affiche sans son.
- Si Claude finit par « Tu veux tester ? », jusqu'à 15 secondes : son app peut encore dessiner des boutons, et ce serait alors une question.
- Un rappel, un seul, après 30 minutes sans réponse. Pendant une absence, il attend ton retour.
- Une tâche mise dans « Plus tard » : à l'heure choisie.

« S'est arrêté avant d'avoir fini » : la conversation s'est fermée en plein travail (app fermée, plantage, PC redémarré). L'app le voit au bout de 20 secondes, ou à sa prochaine ouverture. « Aucun signe depuis 30 minutes » ne concerne que Codex et Antigravity : chez Claude, un tel silence est presque toujours une commande longue. Un agent que tu arrêtes toi-même n'est pas annoncé, ni un agent qui archive sa propre conversation : l'app la ferme alors avant la fin de son tour.

Un clic ouvre la conversation si la notification est la seule, ou vient de s'afficher. Sinon il ouvre Open Space, car Windows ne dit pas laquelle a été cliquée.

Le nom et le robot en tête de chaque notification viennent d'une fiche que l'app écrit dans Windows à chaque démarrage (`Identite`, dans `app/Programme.cs`).

Les délais sont en haut de la partie « Annonces » de `moteur/socle/src/annonces.rs`. Le moteur regarde les agents chaque seconde tant que l'un d'eux travaille, sinon toutes les 5 secondes (`presse`, dans `moteur/src/releve.rs`).

## Essais

Depuis la racine, choisis les essais qui couvrent le changement. Pour du texte seul, une relecture suffit.

| Moment | Exemple | Ce qui tourne |
|---|---|---|
| Développement | `node tests/essais.mjs dev sons` | Seulement les essais des sons, sans démarrer le moteur. Viser 5 à 15 secondes. |
| Avant fusion | `node tests/essais.mjs fusion notifications` | La cible et les contrôles essentiels de la page, des sons, du lanceur de tests, des accès au moteur, des réglages, de la recherche et de la fiche d'un agent. Viser 30 à 60 secondes. |
| Publication | `app/publier.mjs` | Tous les essais, y compris les boutons, les thèmes, les mises à jour et les pannes. Suivre « Publier une version ». |

Remplace la cible par un ou plusieurs noms de fichiers sans `tests/` ni `.test.mjs`, par exemple `dev page ressources`. Les raccourcis `interface` (réglages, recherche, fiche), `jeu` (la clairière et l’Atelier) et `notifications` (fin et question) ne lancent que les scénarios correspondants. `app` compile la fenêtre Windows, `rust` exécute les tests Rust. `fusion` sans cible lance les essentiels seuls.

**Faire essayer un changement.** Depuis le dossier de la branche, `node app/essayer.mjs mon-sujet` fabrique une copie de l'app dans `Open Space\` et affiche la commande qui l'ouvre. Elle tourne à côté de l'app installée, montre les vrais agents et les versions des projets, sauf le suivi réservé à Open Space, et garde ses réglages dans `Open Space\essai-reglages`. Ferme-la avant de relancer le script. Elle disparaît avec le dossier de la branche.

Le lanceur compile le moteur de la branche quand un essai en a besoin. La première compilation peut allonger ces durées. Le moteur lit de faux journaux dans un dossier jetable. Pour tester la suite complète à la main, lance `cargo test --workspace` et `cargo build --release` dans `moteur/`, puis `node --test tests/` à la racine.

Quatre essais ouvrent la vraie page dans Edge, sans fenêtre ni son. Une erreur dans la page, une page figée, un fichier absent ou un bouton recouvert les fait échouer.

- `tests/navigateur.test.mjs` : chaque thème s'affiche, en grand et dans la plus petite fenêtre, même avec des textes très longs ou vides. Chaque vue, rubrique et fenêtre principale s'ouvre à la souris. Dans Iris et Nacre, le menu « Plus tard » est vérifié à 16 h 59 et à 17 h pour couvrir le retrait de « Ce soir ».
- `tests/boutons.test.mjs` clique sur tous les boutons, en Fun, en Sérieux et en Jeu, puis sur ceux que chaque clic fait apparaître. Un bouton de `index.html` que rien n'atteint le fait échouer. Environ trois minutes.
- `tests/arrivees.test.mjs` vérifie que la saisie ne fait venir personne et que Claude et Codex apparaissent après l'envoi.
- `tests/poids.test.mjs` vérifie que la pièce rend la mémoire de ses anciennes images.
- `tests/vrai.test.mjs` montre de fausses conversations lues par le vrai moteur, dans chaque thème, avec leurs changements, leurs images, la mémoire, la recherche et la semaine d'un projet.

À chaque PR, GitHub lance seulement les règles du moteur et les essais courts (`.github/workflows/essais.yml`), et rien pour du texte seul. Une PR qui touche à la publication fabrique aussi l'app et essaie sa mise à jour. Le parcours complet se lance à la main, sans rien publier (`.github/workflows/fabrication.yml`).

## Se déplacer dans la pièce

En modes Fun et Jeu, fais glisser le décor pour le déplacer et utilise la molette pour zoomer là où pointe la souris. Les boutons en bas à gauche et les touches `+` et `-` zooment aussi. Un double-clic dans le vide ou `0` ramène la vue d'ensemble. `F11` met l'app en plein écran, dans tous les modes.

## Ouvrir une conversation

Dans la pièce, un clic sur un personnage ouvre sa fiche à droite, même si la liste est cachée (`actions.js`). Un double-clic ouvre aussi sa conversation dans son app, et la fiche reste, même si l'agent avait fini et quitte la liste. Un clic à côté ou « Toutes les tâches » ramène à la liste. Un sous-agent mène à la conversation de son chef.

Dans la liste, l'agent choisi a la même carte qu'une demande « À traiter », même en cours ou en pause (`enCarte`, dans `bureau.js`). Le mode Sérieux garde sa ligne, avec le panneau de droite. Sur les autres agents en cours ou en pause, « Ouvrir » apparaît au survol, sans rien ranger. Il manque pour les sessions sans lien, comme celles du terminal.

## Nouvelle conversation

Dans Claude et Codex, tu peux écrire ou effacer ton premier message sans faire venir d'agent. Il apparaît au bureau et dans la liste quand Open Space détecte le début de la conversation après l'envoi.

## Avancement

La barre verte au-dessus d'un agent donne la part des étapes finies dans sa liste, lue dans son journal (`update_plan` de l'app Claude, `TaskCreate` de Claude dans un terminal, `update_steps` d'Antigravity). C'est un compte d'étapes, pas une durée. Elle n'apparaît que si l'agent tient une liste, jamais pour les sous-agents. Un nouveau message la cache jusqu'à ce que l'agent reprenne sa liste. Dans l'app Claude, clore son tour (`wrap_up`) coche la dernière étape, comme là-bas, sauf s'il en reste d'autres à faire (`clore`, dans `moteur/src/journaux.rs`). Quand l'app s'ouvre, elle retrouve la liste même loin dans le journal, jusqu'à 256 Mo de la fin (`remonter`, dans `moteur/src/journaux.rs`) : quelques captures d'écran suffisent à la repousser de plusieurs mégaoctets.

Codex lancé d'ici reçoit l'outil de liste et la consigne de s'en servir dès trois étapes (`ETAPES`, dans `moteur/machine/src/repondre.rs`). Si `developer_instructions` est dans les réglages de Codex, la consigne n'est pas envoyée, pour ne pas la remplacer. Celle du statut suit la même règle (voir « Le statut déclaré par l'agent »).

**Codex dans son app** : son outil `update_plan` est coupé par défaut. Pour l'avoir, ajoute `[tools.update_plan]` puis `enabled = true` dans `~/.codex/config.toml`, et la consigne `EN_CLAIR` du même fichier dans `~/.codex/AGENTS.md`. Son journal ne garde que le script qui appelle l'outil : une liste calculée par ce script ne s'affiche pas.

La liste des tâches ne montre pas les étapes. La fenêtre de l'agent les donne toutes : faites, en cours, restantes. Un agent arrêté sur une question ou une panne garde les siennes s'il lui en reste.

## Projets

**Tous les projets** réunit le suivi des dépôts et les conversations de tous les projets, du dernier échange au plus ancien. Sélectionne un projet en haut ou clique sur sa ligne dans le suivi. Sans Git, la fiche ne montre que les conversations. Pour une seule semaine, voir « La semaine d'un projet ».

Les projets qui ont le plus d’agents au travail viennent en tête, puis ceux du dernier échange le plus récent. À date égale, le nombre de conversations les départage. Les dix premiers sont visibles, ainsi que le projet sélectionné. **Autres** déplie le reste. Le filtre cherche dans toute la liste. L’accueil, les réglages et « Nouvelle tâche » suivent le même ordre. Le bilan par semaine garde le classement par demandes de la semaine choisie.

Les conversations archivées ou supprimées dans Claude et Codex quittent la liste courante et ne comptent plus dans le classement à la prochaine actualisation de l’index (environ une minute). Une conversation désarchivée y revient. La recherche et les bilans par semaine conservent les échanges archivés. Un journal Claude sans lien connu avec l’application peut venir du terminal et reste visible. Les dossiers connus sans échange restent disponibles pour démarrer une tâche.

- **Versions** distingue la branche du dossier et la dernière publication. Pour un dépôt GitHub reconnu, le tableau montre les branches sans PR, les PR ouvertes et les changements fusionnés ou envoyés directement depuis la dernière publication. Le compteur « PR à publier » ne compte que les fusions reconnues. Les données se mettent à jour automatiquement. Si la liste est partielle, le tableau le signale. Sur un autre serveur Git, il montre les changements depuis la dernière étiquette de version. « Préparer la version » apparaît si ton compte GitHub peut écrire dans le dépôt. Le suivi de l’installation est réservé au dépôt d’Open Space. Clique sur la dernière version pour lire ses notes.

- **Conversations** reprend l’index local de Claude, Codex et Antigravity, au-delà des sept jours du bilan. La liste donne le titre, le logiciel et la date du dernier échange, par pages de huit, du plus récent au plus ancien. Les flèches changent de page. Clique sur une conversation pour l’ouvrir dans son logiciel quand un lien existe. Antigravity ouvre son application. Une conversation sans lien reste lisible dans la liste. Pendant l’indexation, les résultats se complètent automatiquement.
- **Détail** ouvre l’activité Git du dépôt sélectionné. Dans **Commits**, les 15 dernières révisions indiquent le titre, l’auteur, la date du commit, son identifiant court et sa présence sur la branche distante suivie. Un commit peut exister ailleurs sur une autre branche. **À récupérer** montre jusqu’à 10 commits distants absents du dossier. Les dates sont celles des commits. Git ne fournit pas ici la date de leur envoi.
- **Fichiers** liste jusqu’à 50 fichiers non commités du dossier ouvert, dont les nouveaux, ceux préparés pour le commit et les conflits. Le détail Git se relit toutes les 30 secondes tant que le projet est déplié à l’écran. Il ne modifie aucun fichier et n’envoie rien. Si le projet réunit plusieurs dépôts, une rangée de boutons permet de passer de l’un à l’autre. Chaque bouton indique ce qui reste à envoyer ou à récupérer.

Si tu supprimes le dossier d’un projet, il disparaît du sélecteur, du tableau des versions et des conversations de cet onglet à la prochaine actualisation. Ses conversations restent enregistrées. Si tu rétablis le dossier, elles réapparaissent. Supprimer un sous-dossier ou une copie de travail ne retire pas le projet.

Pour suivre les agents ou lancer une nouvelle tâche, utilise le panneau du bureau.

## CPU et GPU

Au-dessus de la bulle de l'agent : la part du processeur (bleu) et de la carte graphique (vert) que prennent les programmes qu'il a lancés. Rien ne s'affiche sous 2 %. Une flamme marque le plus gourmand des agents, à partir de 10 %. Clique sur l'agent pour voir quel programme pèse le plus. En haut à gauche : le PC entier ; au survol, qui le charge le plus, agent ou autre programme.

- **Le feu.** Un agent qui prend beaucoup de CPU ou de GPU met le feu à son poste : des flammèches sortent de son PC à 25 %, le PC brûle à 50 %, tout le bureau à 80 %. Il gagne ou perd un cran à la fois, et s'éteint quand la charge retombe. Les seuils sont dans `FEUX` (`bureau.js`), les flammes dans `feu` (`dessin.js`). Pour voir les trois : `?demo=feu`.
- 100 % de CPU veut dire tous les cœurs : un seul cœur à fond, sur 32, fait 3 %. Le GPU compte comme le Gestionnaire des tâches.
- Un programme revient à la conversation qui l'a lancé, même s'il lui survit : un éditeur Unreal ouvert par un agent compte pour lui. Claude, Codex et Antigravity notent leur numéro de conversation dans l'environnement de leurs commandes ; `mesure.rs` ne lit que ce numéro.
- Les sous-agents de Claude comptent avec leur chef : ils partagent le même programme.
- Une fois l'agent parti du bureau, ses programmes comptent à part, sous leur propre nom.
- Un relevé toutes les trois secondes, lissé. La mesure s'arrête quand la fenêtre est cachée.

Les seuils sont en haut de `moteur/machine/src/conso.rs`.

### Ce que consomme Open Space

Le moteur fait un relevé par seconde quand un agent travaille, toutes les cinq secondes sinon. Il ne refait un calcul que si sa source a changé :

- la base de Codex, sous-agents compris, n'est relue que si Codex y a écrit (`suivre_codex`, dans `moteur/src/moteur.rs`) ;
- un journal n'est lu que s'il a grandi, et un message déjà analysé ne l'est plus (`extrait`, dans `annonces.rs`) ;
- la liste des programmes du PC et les conversations archivées sont vérifiées toutes les trois secondes.

La pièce ne repeint que ce qui bouge, dix fois par seconde au repos. Fenêtre réduite, elle s'arrête et rend sa mémoire. Une image remplacée, après un zoom, un changement de taille ou de lumière, rend la sienne aussitôt (`jeter`, dans `dessin.js`) : une image gardée dans une `Map` se retire avec `vider`, jamais avec `clear`.

## Sous-conversations

Une conversation lancée par une autre est rangée sous elle : une seule carte, un seul « à traiter », et un trait dans le bureau. Le lien vient du début des journaux (`derived-from` chez Claude, `source_thread_id` chez Codex). La fin d'une sous-conversation n'est pas annoncée, sa conversation principale s'en charge.

Tous ceux qui travaillent ou attendent leur équipe se voient dans la liste. Chacun est dans la liste de son propre état : une principale qui attend son équipe est « En attente », ses sous-conversations au travail sont « En cours ». Dans une même liste, celles d'un groupe sont nommées sous une seule carte, avec ce qu'elles font. Le nombre à côté de « En cours » et « En attente » les compte toutes, pas seulement les cartes (`nombreDe`, dans `bureau.js`), et la place dans la fiche suit ce nombre. Si l'une te demande quelque chose, sa carte va dans « À traiter ». La principale a toujours sa ligne, dans la liste de son propre état. Celles qui ont fini restent dans la fiche, sous « Conversations liées » (`groupes`, dans `bureau.js`).

## Conversations sans dossier

Ouverte sans choisir de dossier, une conversation démarre « Hors projet ». Elle rejoint un projet quand ses commandes et ses fichiers en citent les chemins : au moins cinq gestes, deux tiers de ceux qui citent un projet, et un dixième de tous. Sinon elle prend le projet de la conversation qui l'a lancée. Une question générale, ou qui touche à plusieurs projets, reste « Hors projet ». Un sous-agent suit toujours son chef.

« Chercher » garde le dossier de départ, et « Passer le relais » ouvre la nouvelle conversation dans ce dossier. Les seuils sont en haut de `moteur/fiche/src/lieu.rs`.

## Changer de conversation

L'app pousse à repartir d'une conversation neuve, sans afficher de chiffre. Rien n'apparaît tant que la conversation est courte. Ensuite, une pastille sur la bulle, sans texte, et une ligne dans la liste :

- orange, « Ça commence à faire beaucoup » : à la moitié de la limite, ou après un résumé automatique ;
- rouge, « Change de conversation » : à 70 % de la limite, ou après deux résumés.

La limite est celle du résumé automatique : 367 000 tokens pour Claude, celle que Codex annonce pour Codex. Antigravity n'en donne pas : ses conversations n'ont pas de conseil. Les seuils sont dans `contexte` (`moteur/src/agents.rs`), et recopiés dans `demo` (`bureau.js`).

Une tâche finie n'affiche rien de tout cela : il n'y a rien à renouveler. Si tu relances la conversation, le conseil revient.

Quand l’agent et ses sous-agents se sont arrêtés et qu’une réponse est attendue, **Passer le relais** apparaît dans la fiche de l’agent, à droite. Sur sa carte, « Longue » te le signale.

- Pour Claude, un clic suffit : une nouvelle conversation s’ouvre dans le même dossier, avec le texte déjà dans la zone de saisie. Relis-le et envoie-le. Il donne le journal de l’ancienne conversation et son dernier message ; le nouvel agent y retrouve la suite, puis te dit où on en est avant de modifier quoi que ce soit. L’ancien agent n’a rien à faire. Claude peut demander de confirmer le dossier.
- Si Codex peut préparer le résumé directement, sa fiche s’ouvre avec la demande de résumé préremplie. Tu peux la modifier avant de cliquer sur « Demander le résumé ». Fermer la fenêtre sans envoyer ne démarre pas le relais.
- Si Codex ne peut pas préparer le résumé directement, c’est comme pour Claude.

Dès qu’il reconnaît le résumé de Codex, Open Space ouvre une nouvelle conversation dans le même dossier avec le résumé prêt à relire et à envoyer. « Annuler » arrête la reprise automatique, sans interrompre le travail de l’agent. Si tu as relancé Open Space entre-temps, clique sur « Reprendre avec le résumé » quand il est prêt.

Le résumé est reconnu à sa première phrase, « Relais d'une conversation précédente » (`resume_de`, dans `moteur/machine/src/travail.rs`). La demande est dans `DEMANDE` (`bureau.js`) : les deux vont ensemble. Le texte sans résumé est dans `passation`, à côté de `resume_de`.

Ces liens n'envoient rien. Liens utilisés : `claude://code/new?q=…&folder=…`, `codex://threads/new?prompt=…&path=…` et `antigravity://open?prompt=…&project=…`.

## Nouvelle tâche et file d'attente

Ouvre « Nouvelle tâche » en bas à droite, même quand la barre est cachée, ou avec `Ctrl + Alt + N` depuis une autre app. Choisis le projet et l’IA, puis ouvre la conversation ou garde la tâche pour plus tard.

Le champ **Idée** est visible dès l’ouverture. Clique directement sur **Dicter** ou écris ton idée. Entrée passe à la ligne. Le projet consulté ou celui de l’agent sélectionné est présélectionné, sinon le dernier projet utilisé. Au-delà de six projets, tu peux chercher un nom. Tu peux changer de projet après avoir dicté. Fermer la fenêtre conserve le brouillon d’une nouvelle idée tant que l’app reste ouverte.

**Dicter** ouvre la saisie vocale de Windows au curseur. Il faut Internet et un micro. Windows transmet la voix à Microsoft pour la transcription. Open Space reçoit uniquement le texte et n’installe aucun modèle. Attends « Écoute », parle, puis dis « Arrêter la dictée » ou coupe le micro dans la barre Windows avant de relire et garder l’idée. Si la barre ne s’ouvre pas, clique dans le champ et appuie sur `Win + H`. La langue dépend du clavier sélectionné dans Windows.

- **Garder pour plus tard** (`Ctrl + Entrée`) apparaît dès que tu écris ou dictes du texte. Il ajoute l’idée à « À lancer » et ferme la fenêtre. Si le champ est vide, tu peux toujours ouvrir une conversation.
- **Garder et continuer** (`Ctrl + Maj + Entrée`) garde le projet et l’IA sélectionnés pour noter la suivante.
- **Idées en attente** affiche à droite les notes du projet choisi, les plus récentes en premier, avec leur date et leur IA. Dans une petite fenêtre, la liste passe sous le formulaire. Clique sur une idée pour la relire, la modifier ou changer d’IA, puis sur « Enregistrer ». Garde ton brouillon avant d’ouvrir une autre idée.
- Survole une idée ou utilise la touche Tab pour faire apparaître sa **corbeille**. Un clic la supprime aussi de « À lancer ». Tu as huit secondes pour annuler la dernière suppression.

Enregistrer ne démarre aucun agent. Si aucune IA activée ne connaît encore le projet, tu peux quand même écrire et garder une idée. « Reprendre l’idée » permet de choisir l’IA une fois le dossier ouvert dans son app.

« À lancer », après « En cours », regroupe tous les projets. Clique sur une ligne pour la déplier ou sur le texte d’une carte prête pour la modifier. La première idée de chaque projet passe à « Projet libre » quand plus aucun agent n’y travaille. La notification de fin la rappelle. C’est toi qui décides quand la lancer.

**Sans projet** reste sélectionné à la prochaine ouverture, même si un agent du projet précédent est encore sélectionné. Une tâche gardée sans projet reste sans dossier quand tu l'ouvres depuis « À lancer ». Tu peux ensuite choisir un projet en cliquant sur sa pastille.

Dans l'app Windows, Open Space choisit « Partir de zéro » dans le menu du dossier de la nouvelle session Claude et vérifie le résultat. Si la fenêtre ou le menu n’est pas reconnu, un message indique le choix à faire.

Dans l'app Windows, une nouvelle tâche vide sans projet utilise la commande de conversation indépendante de Codex (`Ctrl + Alt + O`). Le lien ordinaire peut reprendre le dernier dossier. Si Open Space ne reconnaît pas la fenêtre de Codex au premier plan, il t'indique le raccourci à utiliser. Depuis un navigateur, fais ce raccourci toi-même dans Codex.

### Reprendre une idée

« Ouvrir dans… » prépare la conversation avec le texte à envoyer. Dans Gemini, colle-le avec `Ctrl + V`. Dans « À lancer », si « Lancer avec Codex » est proposé, ce bouton démarre directement l’agent et affiche sa fiche (« La tâche d’un agent »). Les anciennes tâches gardent leur texte. Une ancienne « tâche lourde » attend toujours qu’Unreal ait fini, quel que soit le projet. Elle passe alors à « PC libre » dans la file.

- **Autorisations** : il part avec le mode choisi dans son app, relu à chaque départ (`moteur/src/modes.rs`). En automatique, rien ne t'est demandé d'habitude ; en accès complet, il n'a pas de limites ici non plus. C'est le mode de son app, sinon celui de `config.toml`. Sans choix, il modifie le dossier du projet et demande ton accord pour le reste. Ses serveurs MCP et ses extensions ne restent qu'en automatique et en accès complet.
- **Pendant qu'il travaille** : « Arrêter » remplace « Ouvrir ». Ce qu'il a déjà modifié reste.
- **Fermer Open Space l'arrête**, mise à jour comprise : l'app le dit avant, et tu peux annuler. Sa conversation reste, et peut reprendre.
- **À la fin** : « Ouvrir » reprend la conversation dans son app, par `codex://threads/…`. S'il n'a pas pu démarrer, la carte dit pourquoi, avec ton texte.
- **Il faut** l'app Codex, installée et connectée. Sinon le bouton n'apparaît pas.

« Avec » tient compte de tes choix dans « Réglages », « Tes IA ». Par défaut, ce sont les IA trouvées sur ce PC. Si une seule convient, le bouton « Ouvrir dans… » la nomme directement. Une tâche déjà gardée pour une IA écartée la garde. Les agents au bureau ne sont pas filtrés. Le choix est dans `taches.json` (`ia`).

Pour un projet, Claude est proposé si une conversation Claude a déjà utilisé ce dossier ou un de ses sous-dossiers. Pour Codex, Open Space vérifie les dossiers enregistrés dans l’app. Avec les anciennes versions de Codex sans liste de projets, il se fie aux conversations. La vérification se répète avant de garder ou d’ouvrir la tâche. Si aucune IA activée ne convient, ouvre d’abord le dossier dans ton logiciel puis rouvre « Nouvelle tâche ». « Sans projet » garde toutes les IA activées.

Les pastilles reprennent le classement de « Projets ». Au-delà de dix, **Autres** montre la suite. La liste reste stable pendant la saisie. Elle vient des traces de Claude, de Codex et d'Antigravity et des dossiers enregistrés dans Codex. Les copies de travail de Git n'y sont pas.

La liste est relue à chaque ouverture de « Nouvelle tâche ». Un projet créé pendant une conversation y apparaît donc tout de suite :

- **Claude a déplacé la conversation dans le nouveau dossier** : elle suit le projet, dans « Projets » aussi. Son journal commence encore par l'ancien dossier, c'est le nom du dossier de Claude qui départage (`lieu_de`, dans `moteur/archives/src/memoire.rs`).
- **La conversation, ouverte sans dossier, y travaille par ses commandes** : dès qu'elle rejoint le projet au bureau (« Conversations sans dossier »), il est proposé. Il le reste ensuite, tant que son dossier existe (`trouves`, dans `taches.json`, cent au plus).
- **Tu l'as ajouté dans Codex** : il est disponible dès sa création. Son premier échange le fera remonter. Un projet créé par Codex mais pas encore ajouté chez lui est visible, sans être proposé avec Codex.

« + Ajouter un projet » ouvre le sélecteur de dossier de Windows, dans l'app seulement. Tout ce que contient le dossier choisi est alors à ce projet, même hors des dossiers de rangement connus (`de_rangement`, dans `moteur/src/lieux.rs`). `Documents`, un disque entier ou le dossier de l'utilisateur sont refusés. La croix retire un projet ajouté, sans toucher au dossier. Ils sont gardés dans `taches.json` (`ajoutes`).

## Antigravity et Gemini

Les deux boutons n'apparaissent dans « Nouvelle tâche » que si l'app est sur le PC, et gardée dans « Tes IA ».

- **Antigravity** : ses agents sont au bureau comme les autres, avec leurs questions, leurs pannes (quota épuisé compris), leur fiche et la recherche. Open Space lit `~/.gemini/antigravity`, sans jamais y écrire.
- Antigravity n'a pas de lien vers une conversation : « Ouvrir Antigravity » amène l'app devant, à toi de choisir la conversation. Un projet qu'il ne connaît pas encore se choisit aussi chez lui.
- Son quota n'est pas affiché : il ne le note pas sur le disque.
- **Gemini** : l'app ne reçoit pas de texte d'une autre. La demande est copiée et Gemini s'ouvre : `Ctrl + V` la colle. Ses conversations sont chez Google, elles n'apparaissent donc pas au bureau.

## Premier lancement

Une fenêtre d'accueil installe le bureau en quatre étapes (`accueil.js`) :

1. le thème, avec un aperçu de chacun ;
2. les notifications et leur son ;
3. les IA avec lesquelles tu travailles, les projets trouvés sur ce PC, et « + Ajouter un projet » ;
4. les premiers gestes, et « Créer une première tâche » si l'une de ces apps a déjà servi.

Dans Fun, Iris et Nacre, le bandeau suit le motif et la vitesse des réglages. La barre de progression indique où tu en es. Sur une petite fenêtre, fais défiler le contenu entre le titre et les boutons.

Chaque choix s'applique et s'enregistre tout de suite. Un clic à côté ne ferme pas la fenêtre ; la croix ou Échap passe le reste. Elle revient à chaque ouverture tant qu'on ne l'a pas fermée. Pour retrouver les quatre étapes, ouvre « Réglages » → « Aide » → « Revoir l’accueil ». Pour l'essayer sans rien enregistrer : `?demo&accueil`.

Les aperçus sont dans `apercus/`. Quand un thème change, `node app/apercus.mjs` les refait. Ajoute un nom de thème pour ne refaire que le sien.

## Pendant ton absence

Après dix minutes sans clavier ni souris, une ligne apparaît au retour : combien de pannes, de questions et de tâches finies. Un clic sur un nombre mène à la première. Les cartes concernées portent « Nouveau » jusqu'à « C'est lu ». Les nombres baissent à mesure que tu les traites. Une tâche « En attente » n'est pas comptée comme finie. Si tu pars de nouveau sans avoir fermé la ligne, elle ne parle que de ta dernière absence. Elle garde les deux si tu es resté moins de 30 minutes entre elles (`PASSAGE`, dans `moteur/machine/src/travail.rs`). Dans l'app seulement, pas dans le navigateur.

## Gardien

Un seul gardien passe dans la pièce, pour deux raisons :

- Codex contrôle une action risquée : il ouvre pour cela une session à part, que l'app reconnaît.
- Claude vient de se voir refuser une action, par le mode auto ou par sa sécurité intégrée. Le gardien va droit à son bureau, avec « Action refusée ». Les contrôles réussis de Claude ne laissent pas de trace : on ne voit que les refus.

Il repart 3 minutes après le dernier contrôle ou refus (`RONDE`, dans `moteur/src/agents.rs`). Si Claude change le texte de ses refus, c'est `refuse`, dans `moteur/src/journaux.rs`, qu'il faut corriger.

## Boules de papier

Quand un agent parle à un collègue, il lui lance une boule de papier : il la froisse, vise, et elle rebondit sur la tête de l'autre avant de rouler par terre. Pour voir : `?demo=papier`.

- Une boule part pour chaque message entre deux conversations ou dans une équipe, lu dans les journaux de Claude et de Codex (`moteur/src/paroles.rs`), et quand un sous-agent arrive prendre sa mission. Le contenu du message n'est jamais envoyé à la page.
- Les deux doivent être dans la pièce et arrêtés de marcher. Après 30 secondes, le message est trop vieux : rien ne part.
- Antigravity ne lance que les missions : ses autres messages ne se voient pas.
- Rien si Windows demande moins d'animations, ni en mode Sérieux.

## Horloge

Chaque pièce a une horloge au mur, avec l'heure et la date du PC. Elle est en néon dans tous les thèmes Fun, aux couleurs de chacun. Dans la grande salle, elle est posée sur le mur et grandit avec la pièce, pour que les bulles ne la cachent pas. Sa place est dans `placeHorloge` (`bureau.js`), son dessin dans `horloge` et `CADRANS` (`dessin.js`), avec les réglages `horloge` de chaque thème.

Dans Geek, la pièce vit un peu : les néons ont de brefs faux contacts, la guirlande de la chambre alterne, des fenêtres de la ville s'allument et s'éteignent, les serveurs clignotent, et le chat regarde autour de lui, remue la queue, s'endort et bâille (`decorVivant` et `vieChat`, dans `bureau.js`). Rien de tout cela ne bouge, feu compris, si Windows demande de réduire les animations.

Dans tous les thèmes du mode Fun, il fait jour ou nuit comme dehors : le ciel et le paysage aux fenêtres, la lumière dans la pièce et le fond autour suivent le soleil, à l'heure du PC. `lumiere` (`dessin.js`) calcule sa hauteur pour la date, vue du milieu de la France : la nuit tombe vers 17 h 30 en décembre et vers 22 h 15 en juin. `selon` donne une couleur de nuit, d'aube ou de crépuscule, et de jour. La pièce n'est redessinée que lorsque la lumière change d'un cran (`suivreSoleil`, dans `bureau.js`). Pour voir une heure précise : `?demo&heure=21.5`.

Dans les neuf thèmes animés, Open Space réutilise la largeur des textes et la place des bulles d’une image à l’autre. Si une bulle change de taille ou de position, les suivantes se replacent dans l’ordre de priorité. Pour essayer avec 26 agents, ouvre `?demo=charge` et redimensionne la fenêtre.

## Gros logiciels

Au-dessus du CPU et du GPU, la bulle nomme les gros logiciels que l'agent fait tourner, et ce qu'ils font : « Unreal : build », « Blender : rendu ». Deux au plus, le dernier lancé d'abord, puis « +1 ». Un logiciel ouvert reste affiché même s'il ne consomme rien.

- La liste est dans `moteur/machine/src/logiciels.rs` : Unreal, Blender, Unity, Godot, Houdini, Maya, Substance, Photoshop, etc. Une ligne suffit pour en ajouter un.
- Sans logiciel de cette liste, le programme de l'agent qui pèse le plus s'affiche sous son propre nom, à partir de 10 % de CPU ou de GPU.
- L'activité vient de la ligne de commande, lue sur le PC à l'ouverture du logiciel.
- Un Unreal qu'aucun agent présent n'a lancé reste signalé en haut à gauche, en orange.

Quand Unreal se ferme, la file des tâches se met à jour sans notification Windows.

## Photos et vidéos

Les photos et vidéos qu'un agent a créées, modifiées ou regardées apparaissent en vignettes dans sa fiche. Sa carte dit combien il y en a. Un clic les ouvre en grand. Flèches pour passer de l'une à l'autre, molette pour zoomer là où pointe la souris, clic gauche maintenu pour déplacer la photo, simple clic pour passer de la taille réelle à la photo entière. Au clavier : `+`, `-` et `0`. « Ouvrir le dossier » montre le fichier dans l'Explorateur.

Pour coller une photo dans Discord ou ailleurs : le bouton de copie, au survol de sa vignette, ou « Copier » et `Ctrl + C` quand elle est ouverte en grand.

- Les chemins viennent du journal : outils et messages de l'agent, et de ses sous-agents. Un fichier vu seulement dans le résultat d'une commande ne compte que s'il a été créé ou modifié pendant la conversation.
- Un fichier supprimé ou déplacé n'apparaît plus. Une image collée dans la conversation, sans fichier, n'apparaît pas.
- Les captures du navigateur de l'agent viennent après les vrais fichiers. 60 au plus, les plus récentes.
- Une photo est copiée entière, en PNG. D'un GIF animé, seule la première image est copiée. Une vidéo ne se copie pas : « Ouvrir le dossier » donne son fichier.
- PSD, TIFF, HEIC, TGA, EXR et AVI n'ont pas d'aperçu : seulement leur nom et leur dossier.
- Le journal n'est lu que quand les vignettes sont affichées. La page ne peut demander que les fichiers qu'on lui a montrés.

Les formats et les limites sont en haut de `moteur/fiche/src/medias.rs`.

## Quotas

En haut à gauche, sous la charge du PC. Une ligne par quota : la barre donne ce qu'il reste, puis le pourcentage et l'heure de remise à zéro. Le trait marque ce qu'il resterait avec un usage régulier : une barre plus courte que le trait veut dire que ça part trop vite. Sous 50 %, si le rythme moyen ne tient pas jusqu'à la remise à zéro, une ligne dit quand le quota sera épuisé.

- La barre est orange sous 35 % si le rythme ne tient pas, rouge sous 15 %. Si le rythme tient, elle reste normale, puis orange sous 15 %.
- Codex note son quota à chaque réponse. Il n'est relu que là.
- Claude n'en garde pas de relevé à jour sur le disque. Toutes les dix minutes, fenêtre affichée, Open Space lance le programme `claude` et lui demande `get_usage`, ce que montre `/usage`. Aucun message n'est envoyé : cela ne consomme rien et ne crée pas de conversation. Il faut Claude Code installé et connecté ; sinon ses lignes n'apparaissent pas. Un relevé de plus d'une heure est grisé.

Les seuils sont en haut de `moteur/machine/src/quota.rs`.

## Barre du haut

La barre de titre de Windows est remplacée par celle de l'app : deux blocs (« Open Space », l'app elle-même, puis « Projets »), puis « Chercher » et « Réglages ». On la saisit pour déplacer la fenêtre, un double clic l'agrandit. Les blocs sont les mêmes dans tous les modes, le bloc ouvert est teinté. Au clavier : les flèches passent de l'un à l'autre, Échap ramène à « Open Space ». Un nouveau bloc s'ajoute dans `#onglets` et déclare dans `VUES_ONGLETS` ce qu'il fait à l'arrivée et au départ (`onglets.js`). En mode Sérieux, sur le bureau, « Chercher » est un champ à droite du titre. Elle est dessinée par la page (`#barre` dans `index.html`) ; `Programme.cs` retire le cadre du haut, garde une bande de 4 px pour redimensionner et dessine les trois boutons. Un nouveau thème doit donner à `--barre` la couleur de fond de `Habiller`, et `--haut` (36 px dans l'app) va avec `Page`.

## Si l'app se bloque

Elle se débloque seule (`app/Secours.cs`). La fenêtre demande deux fois par seconde à la page si elle va bien.

- **Page figée** : sans réponse pendant 20 secondes, 8 dans la première minute, elle est rechargée. Si ça recommence, l'app passe sur un thème sobre, Light le plus souvent, cherche une mise à jour et dit pourquoi.
- **App fermée pendant le blocage** : après deux ouvertures ratées, la suivante part directement sur le thème sobre.
- **Page plantée** : elle revient, avec le même thème.
- **Moteur arrêté ou bloqué**. L’app relance un moteur arrêté. Avant même de lancer un agent, le moteur prévient la fenêtre. S’il cesse de répondre pendant le travail, elle lui laisse deux minutes de plus pour reprendre avant de le relancer, car une relance arrêterait les agents. Dès que le dernier agent a fini, le délai habituel s’applique à nouveau.
- **Juste après une mise à jour** : l'ancienne version revient.
- **Une mise à jour est déjà prête** : l’app vérifie la dernière publication avant de l’installer, elle corrige peut-être la panne.

Les réglages et les tâches ne changent pas, sauf le thème.

Chaque panne laisse une ligne dans `%LOCALAPPDATA%\LeBureau\pannes.txt` (`app/Pannes.cs`) : l'heure, la raison donnée par Windows, la mémoire libre du PC et celle qu'occupait chaque partie de l'app dans la minute d'avant. Rien sur les conversations, et rien ne part du PC. Après un plantage, c'est le fichier à regarder ou à demander.

## Chercher

« Chercher », ou `Ctrl + K`, cherche dans toutes les conversations de Claude, de Codex et d'Antigravity. L'index, `recherche.sqlite`, reste sur le PC avec les réglages. Il ne garde que les messages, pas les outils, et oublie les conversations supprimées. On peut l'effacer : il se refait tout seul.

Dans Fun, Iris et Nacre, chaque résultat reprend le robot et la couleur du projet. Les mots trouvés sont surlignés. Une flèche indique une conversation que tu peux ouvrir, un cadenas une conversation qu’Open Space ne peut pas ouvrir. Les flèches ↑ et ↓ parcourent les résultats ouvrables. Entrée ouvre la sélection ou, depuis le champ de recherche, le premier résultat ouvrable. Échap ferme la fenêtre.

## Réglages

« Réglages », en haut à droite de la fenêtre, ou `Ctrl + ,`. Cinq rubriques : « Apparence » (mode, thème et, dans Geek, Station, Usine, Labo et Planque, le chat), « Notifications » (et leur son), « Tes IA » (celles que propose « Nouvelle tâche »), « Projets » (leur dossier, en ajouter, retirer ceux ajoutés à la main) et « Aide » (l'accueil, la version et les raccourcis clavier). Chaque choix s'applique et s'enregistre tout de suite. Un nouveau raccourci s'ajoute aussi dans `#g-touches`, dans `index.html`.

Dans Fun, Iris et Nacre, les flèches du clavier permettent de passer d’une rubrique à l’autre depuis le menu. Si la fenêtre est assez grande, le menu rappelle le bandeau et sa vitesse. Quand la vignette du bandeau choisi sort de l’écran, l’animation continue dans le menu. « Tes IA » reprend les robots de « Nouvelle tâche ».

## Nouveautés

Dans « Réglages » → « Aide » → « Nouveautés », Fun, Iris et Nacre affichent un sommaire quand plusieurs versions sont disponibles. Clique sur un numéro pour rejoindre ses notes. Dans le sommaire, les flèches changent de version, Début et Fin rejoignent la première et la dernière. Le repère suit aussi le défilement du texte.

Si une mise à jour est prête, la fenêtre présente tous les changements depuis la version installée, y compris ceux des versions intermédiaires. Le même récapitulatif s’affiche après le redémarrage.

## Thèmes

Il y a trois modes : « Fun », « Sérieux » et « Jeu », décrit plus bas. « Sérieux » et « Jeu » ont chacun un thème « Light » et un thème « Dark ». « Sérieux » propose aussi les paires « Iris » et « Nacre », « Brume » et « Brume Dark », décrites juste après. Le mode « Fun » a neuf thèmes, qui changent le décor, les meubles, les tenues et les couleurs : « Geek » (salle d'arcade), « Office » (bureaux sobres), « Taverne », « Station » (en orbite), « Jardin japonais », « Île », « Usine », « Labo » (laboratoire de recherche) et « Planque » (l'arrière-boutique d'un dealer de weed). Le plan et les places des agents sont les mêmes. Dans Geek et Office, les agents travaillent sur PC. Dans les sept autres, ils ont un métier : leur établi montre ce qu'ils font. Tous partagent le style de Geek : des robots à visage-écran, une pièce sombre à toute heure, des arêtes et une enseigne en néon. Mode « Sérieux » : la pièce et les personnages disparaissent. « Light » et « Dark » sont le même logiciel sobre, en clair ou en sombre, en trois panneaux : les listes à gauche, les conversations au milieu, l'agent choisi à droite. Ce qui t'attend est en cartes, en haut : le message, puis « Ouvrir ». Le reste tient sur une ligne : l'état, le nom, le projet, l'activité, l'avancement (une case par étape), la charge du PC et la durée ; ses boutons viennent au survol. Une seule couleur d'interface, celle de la visière du logo : les autres disent l'état d'un agent ou son projet. Les titres et les chiffres sont en Bahnschrift, livrée avec Windows. Un clic ouvre le panneau de droite, décrit dans « La tâche d'un agent ». Échap le ferme. Mêmes gestes, et rien n'est dessiné en arrière-plan. « Projets » a la même vue dans les trois modes, avec le titre, les marges et les cadres du tableau de « Sérieux ». Chaque thème y met ses couleurs, et chaque projet garde celle qu'il a au bureau (`avancement.css`). Chaque mode se souvient de son thème. Le choix est gardé dans `taches.json`, et la barre de titre de l'app suit. Pour essayer sans rien enregistrer : `?demo&theme=taverne`, ou un autre nom de `THEMES`.

En **Fun**, les cartes, la fiche et les résultats de recherche reprennent le visage du robot dans la pièce. Survole une carte pour le voir réagir. Une onde signale un changement de statut. Dans la fiche, la jauge suit les étapes. « Toutes les tâches » ramène à la liste. Les fenêtres et Projets reprennent les couleurs du thème et le bandeau choisi dans les réglages. La pièce reste dégagée.

**Iris** (sombre) et **Nacre** (clair) partagent la même vue. Choisis-les dans « Réglages » → « Apparence » → « Sérieux » ou à l’accueil. Sur le bureau, clique sur le nom de la palette à côté de la recherche pour basculer de l’une à l’autre. La demande la plus ancienne passe en grand. Les autres demandes et les tâches terminées sont à droite ou juste dessous si la fenêtre est étroite. Sans demande, le tableau reprend la largeur disponible. Les projets à gauche ouvrent leur fiche dans « Projets ».

Survole « Nouvelle tâche » ou sélectionne le bouton au clavier pour voir le « + » s’éclairer. Dans Projets, un trait suit la rubrique active. Les étapes des versions s’allument dans l’ordre, les conversations apparaissent progressivement et les fiches de mémoire se dévoilent depuis la droite. Ces effets sont disponibles dans Fun, Iris et Nacre. Ils se désactivent avec les animations de Windows.

Dans « Nouvelle tâche », le paysage reprend ton choix de bandeau. Choisis le projet et l’IA, puis ouvre la conversation dans son application ou garde la tâche pour plus tard. Dans la fiche d’un agent, le robot reprend le visage de la carte. La jauge accompagne les changements d’étape sans repartir de zéro à chaque actualisation.

Dans la vue d’ensemble, chaque carte montre l’état de l’agent. Le robot change d’expression et une onde accompagne les changements de statut. Le mouvement des petites barres signale une activité, seule la jauge chiffrée indique les étapes réellement terminées. Ouvre la liste « En cours » pour retrouver le tableau compact. Les effets suivent le réglage des animations de Windows.

Dans « Réglages » → « Apparence » → « Bandeau », choisis Aurore, Lac, Voile ou Opaline. L’aperçu sélectionné s’anime à la vitesse choisie. Par défaut, Aurore fait un tour en 48 secondes (« Très lent »). « Lent » dure 24 secondes. Les fenêtres, Projets et le tableau d’Iris et Nacre partagent ces deux réglages. Ils sont conservés au redémarrage et au passage entre Fun, Iris et Nacre. Si les animations sont désactivées dans Windows, le bandeau reste fixe.

Pour une carte de choix à une seule question d’un agent lancé ici, tu peux choisir une option, ajouter une précision puis cliquer sur la flèche d’envoi. La fiche de la conversation reprend le même brouillon. Une série de questions se traite dans la fiche avec « Choisir ». Pour une conversation externe, « Ouvrir » permet de répondre dans son application. Pour essayer les choix sans envoi réel, utilise `?demo=charge&choix&theme=iris`.

**Brume** (`brume.js`, `brume.css`) montre les mêmes listes et les mêmes gestes que Light et Dark, rangés en trois blocs :

- **À toi de jouer** : ce qui attend une réponse. La demande la plus ancienne est en grand. Une carte garde ses boutons : « Ouvrir », « Plus tard », « Accepter »…
- **Ce qui avance sans toi**, par projet. En bas, les quotas, le processeur et la carte graphique.
- **À vérifier** : les tâches finies que tu n'as pas validées, avec leurs tests et leurs fichiers. « Valider » marche sans ouvrir la fiche. En dessous, « À lancer », « En attente », « Plus tard » et « En pause » s'affichent au centre d'un clic.

**Brume Dark** (`brume-sombre`) est Brume sur fond sombre : même disposition, mêmes gestes. Seules les couleurs changent, à la fin de `brume.css`. Une nouvelle couleur de Brume passe donc par une variable, avec sa valeur sombre. `--voile` règle la force des blancs transparents.

Une demande choisie prend tout l'écran, sa question devant le reste du message. Dès qu'elle est traitée, la suivante arrive (`avancerBrume`). Au clavier : `Entrée` montre la première demande, puis l'ouvre dans son app ; `P` la remet à plus tard, `T` la marque faite, `←` et `→` passent à une autre, `Échap` revient aux blocs. Un autre agent s'ouvre dans un volet à droite. Sous 940 pixels de large, les blocs s'empilent. `rangerBrume` reprend les listes dessinées par `bureau.js` : une nouvelle liste s'y range d'elle-même au centre, si on l'ajoute à `MILIEU`.

Un thème Fun est un « habit » : une entrée de `HABITS`, avec ses dessins, ses couleurs et ses tenues. Ce qu'il ne définit pas vient de Geek (`dessin.js`). Taverne, Station, Jardin, Île, Usine, Labo et Planque partagent la charpente de `habits.js` (pièce, bureaux, canapé, lit, cuisine), et n'apportent que leurs matières et leurs détails. `animer`, appelé dans `decor`, ajoute au décor un élément qui bouge. `neons.js` leur donne le style de Geek : dans `DA`, chaque univers a sa gamme de couleurs, ses deux néons, ses coiffes et son enseigne. Toutes les matières passent dans cette gamme au moment du dessin (`ton`, dans `dessin.js`), sauf les néons, les écrans et les flammes. `neons.css` met la page aux mêmes couleurs. Le mode Jeu n'est pas concerné. Le début de `habits.js` dit ce qu'il faut toucher pour en ajouter un. Le jaune reste réservé aux agents qui t'attendent. Un nouveau meuble dans `dessin.js` doit avoir son équivalent dans chaque thème.

Dans Taverne, Station, Jardin, Île, Usine, Labo et Planque, l'activité de l'agent choisit son établi. Pour du code : le bois à fendre, une coupole à monter, un bonsaï, un château de sable, un mécanisme, une molécule, un plant. Pour une commande : la forge, un moteur de fusée, un tambour, des noix de coco, une presse, un ballon sur le feu, des sachets à sceller. Lire, chercher sur Internet, réfléchir et diriger d'autres agents ont aussi le leur. Souvent, l'ouvrage grandit avec l'avancement. Le liseré au pied de l'établi est à la couleur du projet. `gens.js` dessine les visages et assemble l'établi (`etabli`) et les bras (`manie`) ; chaque thème donne ses dessins dans `POSTES` et, sauf Station, `GESTES`.

## Mode Jeu

Le mode Jeu montre une clairière : en plein jour avec le thème « Light », la nuit avec « Dark », quelle que soit l'heure. Comme en mode Fun, tu vois les agents de tous tes projets en même temps, y compris les sous-agents. Chaque projet a son enseigne et combat son champignon géant.

- **La taille du champignon** suit le nombre d'étapes des tâches en cours du projet : petit, costaud dès 4, gros dès 8, roi avec sa couronne dès 12. Un agent sans liste d'étapes compte pour une.
- **Sa vie** est ce qu'il reste à faire. Chaque étape finie lui en enlève. Tant qu'un agent y travaille, il lui reste au moins un point de vie.
- **La couleur du sort** dit ce que fait l'agent : feu pour écrire du code, foudre pour une commande, givre pour lire, runes pour réfléchir, sève pour chercher en ligne, lame pour tester.
- **La forme du sort** dit sa classe. Le mage tire un projectile, le guerrier lance des lames, le savant fait surgir l'élément sous sa cible. Les agents se partagent les trois classes à parts égales.
- **Le camp** accueille autour du feu les agents en pause.

Tout ce que montre et permet la pièce du mode Fun marche aussi ici : c'est le même moteur, dans `bureau.js`. Le mode Jeu est un habit comme les autres (dans `jeu.js` : `HABITS.jeu` pour Dark, `HABITS['jeu-clair']` pour Light), avec sa propre disposition et ses propres dessins. Light reprend tout de Dark : `JOUR` y remplace chaque couleur de la nuit, et les couleurs de la page sont au début de `jeu.css`. Une nouvelle couleur sombre du décor ou d'un meuble s'ajoute donc aussi à `JOUR`. Une nouveauté de la pièce y arrive donc toute seule. Les étiquettes ne couvrent jamais l'enseigne d'une équipe quand une autre place existe.

### Le coup final et les spores

Quand tout est fini, le champignon est K.-O. et la carte dorée « À achever » apparaît dans la liste. Essaie le résultat, puis clique sur « Coup final ». C'est la même validation que « Valider après essai » dans les autres modes : le champignon disparaît et tu gagnes des spores. Un travail rendu depuis plus d'une heure n'a plus de champignon, mais il se valide toujours depuis la liste.

La fiche estime l'ampleur du travail. Un résultat rapporte 20 spores, 40 à partir de trois étapes distinctes terminées ou de trois fichiers modifiés, 60 si les contrôles repérés sont tous réussis et à jour, avec au moins six étapes, six fichiers ou trois de chaque. Le temps passé et les relances ne rapportent rien de plus. Les questions, les blocages, les essais, les sous-agents et le simple retrait d'une tâche non plus. Un résultat compte une seule fois, même validé dans un autre mode. Annuler une validation retire ses spores, sans reprendre l'équipement déjà acheté.

### L'Atelier

Ouvre-le avec le bouton « Atelier », à gauche de « Nouvelle quête », ou en cliquant sur l'établi près du feu. Choisis une équipe, puis améliore son arme, sa coiffe et sa tenue, sur trois niveaux. Toute l'équipe porte ce que tu choisis, et tu peux remettre une pièce déjà acquise. « Mage », « Guerrier » et « Savant » changent seulement l'aperçu : il joue le sort choisi en bas, avec l'équipement porté. L'arme agrandit les sorts, la coiffe et la tenue changent l'allure. Chaque pièce achetée ajoute 1 à la force de l'équipe, même si tu ne la portes pas. Rien de tout cela ne change le travail des agents.

Les dix-huit sorts sont dans `sorts.js` : `CLASSES` donne leurs noms, `SORTS_CLASSE` leur dessin.

| | Niveau 2 | Niveau 3 |
| --- | --- | --- |
| Arme | 80 | 180 |
| Coiffe | 100 | 220 |
| Tenue | 140 | 320 |

### Les maîtres

Un champignon géant flotte au-dessus de la clairière. Chaque coup final, dans n'importe quel projet, lui enlève les spores du résultat multipliées par la force de l'équipe, de 1 à 7. C'est à cela que sert l'équipement : une équipe complète frappe sept fois plus fort. Clique sur lui, ou ouvre l'onglet « Maître » de l'Atelier, pour voir sa vie et la force de chaque équipe.

| Maître | Points de vie | Butin en spores |
| --- | --- | --- |
| Truffe ancestrale | 300 | 60 |
| Bolet de braise | 900 | 120 |
| Morille des glaces | 2 400 | 240 |
| Reine amanite | 6 000 | 500 |

Ils reviennent ensuite, trois fois plus solides et avec un butin doublé. Rien ne presse : un maître ne se soigne pas et ne punit personne. La force est retenue au moment de la validation, donc un achat ne change pas les coups déjà donnés. Les validations d'avant comptent avec une force de 1. Annuler une validation rend sa vie au maître et reprend le butin qu'elle avait donné.

La liste est dans `MAITRES` (`maitres.js`). Leur vie se recalcule à partir des dégâts (`degats` dans `exploits`, `moteur/src/suivi.rs`).

### L'Arbre-cœur et les saisons

Au fond de la clairière pousse un arbre, le même pour tous les projets. Il grandit avec toutes les spores gagnées depuis le début, butin des maîtres compris, même dépensées à l'Atelier. Les validations d'avant comptent. Clique dessus, ou ouvre l'onglet « Clairière » de l'Atelier, pour voir la prochaine étape et choisir le décor.

| Spores gagnées | Ce qui arrive |
| --- | --- |
| 200 | Le jeune arbre, et l'automne |
| 500 | Des lampions |
| 1 000 | Le refuge, et l'hiver |
| 1 800 | Un hamac |
| 3 000 | L'Arbre-cœur, et les cerisiers |
| 4 500 | Une balançoire |
| 6 000 | Une guirlande |
| 8 000 | Le grand ancien, et Les Profondeurs |

Une saison change le sol, les arbres et ce qui vole dans l'air, en Light comme en Dark. La forêt d'origine reste toujours disponible. Annuler une validation peut faire redescendre l'arbre d'une étape, mais le décor choisi reste en place.

Les étapes (`PALIERS`) et les décors (`SAISONS`) sont dans `clairiere.js`. La taille de l'arbre se recalcule, seul le décor choisi est enregistré (`jeu.saison`, absent pour la forêt). Une nouvelle saison s'ajoute aussi dans `SAISONS` de `moteur/src/suivi.rs`.

### Ce qui est enregistré

Les spores sont communes à tous les projets et se recalculent à partir des validations (`exploits`). L'équipement est enregistré par projet, dans `taches.json` (clé `jeu.atelier`, geste `jeu`, `lire_jeu` dans `moteur/src/suivi.rs`). Les pierres et les villages de l'ancienne Vallée y restent gardés, sans être affichés.

Pour l'essayer sans rien enregistrer, ouvre `?demo=clairiere&theme=jeu`, ou `theme=jeu-clair`. Dans la fenêtre Windows, après fabrication, lance `"Open Space.exe" --demo-jeu`. Ajoute `--essai-jetable` pour partir d'un profil neuf.

## Où est quoi

Les fichiers en `.rs` sont ceux du moteur, dans `moteur/`. Les autres sont ceux de la page.

- `moteur/src/` : lit les sessions de Claude, de Codex et d'Antigravity, mesure leur contexte, garde les réglages et sert la page.
- `moteur/socle/src/` : `js.rs` et `journal.rs`, les outils communs.
- `moteur/socle/src/antigravity.rs` : lit les conversations d'Antigravity et les traduit dans la forme de celles de Claude.
- `moteur/machine/src/travail.rs`, `lanceur.js` : nouvelle tâche, file d'attente, absence, suivi d'Unreal.
- `moteur/machine/src/depart.rs` : le programme de Codex, les agents lancés d'ici et leur arrêt.
- `moteur/machine/src/repondre.rs`, `repondre.js` : démarrer Codex, gérer ses accords, ses choix et les demandes de résumé.
- `moteur/src/fil.rs`, `fil.js`, `fil.css` : la fiche d'un agent, à droite : sa tâche et ses étapes.
- `accueil.js`, `apercus/` : l'accueil du premier lancement, et les images des thèmes.
- `moteur/machine/src/quota.rs` : les quotas de Claude et de Codex.
- `moteur/machine/src/logiciels.rs` : les gros logiciels reconnus, et leur activité.
- `moteur/fiche/src/medias.rs`, `medias.js` : les photos et vidéos des agents.
- `moteur/fiche/src/bilan.rs`, `bilan.js` : le bilan de fin de tâche, dans la fiche, et son résumé sur la carte.
- `moteur/fiche/src/changements.rs`, `changements.js` : les changements ligne à ligne, et les remarques.
- `moteur/fiche/src/relance.rs` : relancer un essai.
- `moteur/fiche/src/lire.rs`, `lire.js` : le dernier message entier d'un agent, et la barre et les boutons de sa fiche.
- `moteur/archives/src/git.rs`, `moteur/src/publications.rs`, `veille.js` : l'état de Git et les publications par projet.
- `moteur/src/versions.rs`, `livraison.rs`, `versions.js` et `versions.css` suivent les PR et préparent la demande de la prochaine version.
- `onglets.js` : les blocs du haut.
- `avancement.js`, `historique.js`, `avancement.css` : « Projets », son historique et l'allure des étapes. Le moteur garde encore sept jours de tâches finies (`retenir_faites`, dans `moteur/src/suivi.rs`), mais la page ne les affiche plus.
- `moteur/archives/src/semaine.rs`, `semaine.js` : l'activité d'une semaine, dans « Projets ».
- `moteur/fiche/src/lieu.rs` : le projet d'une conversation ouverte sans dossier.
- `moteur/machine/src/conso.rs`, `mesure.rs` : la part de CPU et de GPU de chaque agent.
- `moteur/socle/src/attente.rs` : le travail qu'un agent attend après avoir rendu la main.
- `moteur/socle/src/annonces.rs` : ce que dit un message, et quand le notifier.
- `moteur/socle/src/cartes.rs`, `moteur/src/boites.rs` : les cartes à boutons de Claude et de Codex ; `moteur/socle/src/questions.rs` : leurs choix.
- `moteur/socle/src/statut.rs` : le statut que l'agent déclare lui-même ; `moteur/socle/tests/phrases.txt` : le banc des phrases.
- `moteur/archives/src/recherche.rs`, `recherche.js` : l'index des conversations et la recherche.
- `moteur/archives/src/memoire.rs`, `memoire.js` : le sous-onglet « Mémoire » de « Projets ». Lecture seule.
- `index.html`, `bureau.js`, `dessin.js` : la page et ses dessins.
- `chats.js` : les chats de Geek, Station, Usine, Labo et Planque, au choix dans les réglages. Le roux dort toujours ; les autres prennent les poses de `vieChat`. En ajouter un : une robe dans `CHATS`, et son nom dans `CHATS` de `moteur/src/suivi.rs`.
- `papier.js`, `moteur/src/paroles.rs` : les boules de papier, et qui parle à qui.
- `moteur/src/relayes.rs` : le statut d'un agent dont le sujet est chez une autre conversation.
- `office.js` : les dessins du thème Office.
- `habits.js`, `habits.css` : la charpente commune des sept thèmes suivants, et leurs couleurs de page.
- `neons.js`, `neons.css` : le style de Geek dans les huit autres thèmes Fun.
- `gens.js` : ce qui sert à dessiner les visages et les établis.
- `taverne.js`, `station.js`, `jardin.js`, `ile.js`, `usine.js`, `labo.js`, `planque.js` : les dessins de chacun.
- `jeu.js` : la clairière du mode Jeu, ses champignons et ses héros. `sorts.js` : leurs sorts. `maitres.js` : les maîtres et la force des équipes. `atelier.js` : les spores, l’Atelier et les panneaux de ce mode. `clairiere.js` : l'Arbre-cœur et les saisons. `jeu.css` : leur style.
- `signaux.js` : les poses, les visages et les écrans de ceux qui t'attendent ou sont en panne, dans tous les thèmes.
- `actions.js` : le clic et le double-clic sur un agent de la pièce.
- `reglages.js`, `reglages.css` : la fenêtre des réglages.
- `serieux.js`, `serieux.css` : le mode Sérieux, les couleurs de Light et de Dark, et ce qui garde la fiche sur l'agent choisi dans les trois modes.
- `iris.js`, `iris.css`, `bandeaux.js` : fenêtres et animations communes à Fun, Iris et Nacre. Sur le tableau, la demande en avant, les raccourcis des projets et la réponse aux cartes simples.
- `brume.js`, `brume.css` : les thèmes Brume et Brume Dark du mode Sérieux, en trois blocs, et une demande à la fois en plein écran.
- `moteur/reseau/src/maj.rs`, `maj.js`, `maj.css` : la mise à jour et la fenêtre « Nouveautés ».
- `NOUVEAUTES.md` : le numéro de version et les notes.
- `moteur/CONVENTIONS.md` : comment écrire, compiler et essayer le moteur.
- `app/Secours.cs` : débloque l'app toute seule. `app/Pannes.cs` en garde la trace.
- `app/moteur.mjs` : fabrique le moteur pour l'app, et rassemble ses licences.
- `app/essayer.mjs` : fabrique une copie de l'app depuis une branche, à essayer à côté de l'app installée.
- `app/publier.mjs` : fabrique et publie une version. `app/preuve.mjs` retient celle qui vient d'être vérifiée.
- `sons/` : les sons de notification, fabriqués par calcul pour l'app. `sons/fabriquer.mjs` refait les six sons modernes (Bulle, Verre, Pulse, Néon, Orbite, Déclic) et les neuf graves (Velours, Noyer, Sonar, Bronze, Satin, Cèdre, Radar, Cuivre, Ambre).
- `tests/` : les essais.
- `app/Programme.cs` : la fenêtre Windows et les notifications.
- `app/icone.html`, `app/icone.mjs` : le dessin de l'icône. `node app/icone.mjs` refait `icone.ico`.
- `app/apercus.mjs` : refait les aperçus des thèmes.

Dans l'app, le moteur ne répond qu'à sa fenêtre : elle seule a la clé, tirée au hasard à chaque ouverture. Lancé à la main sur le port 4848, il répond à tout programme de ce PC.

Les réglages restent dans `%LOCALAPPDATA%\LeBureau`, l'ancien nom de l'app. La variable `BUREAU_DONNEES` en donne un autre, pour essayer sans y toucher, même à côté de l'app ouverte. Avec `BUREAU_DISCRET=1` en plus, la fenêtre de cette copie s'ouvre hors de l'écran, sans prendre la main, même quand une autre fenêtre se ferme, sans notification ni son, préécoute comprise. L'essai de mise à jour choisit « Aucun » pour que l'ancienne version reste aussi silencieuse. `BUREAU_ANTIGRAVITY` donne un autre dossier d'Antigravity, pour les essais.

## Licence

Open Space est sous [licence MIT](LICENSE). L'app fabriquée contient aussi .NET, WebView2 et des bibliothèques Rust, chacun sous sa licence : les textes sont dans son dossier `licences`. Ceux de WebView2 sont dans `app/lib/`, les autres sont copiés pendant la fabrication.
