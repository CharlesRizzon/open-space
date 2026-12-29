# Open Space

Open Space réunit tes agents Claude, Codex et Antigravity dans un bureau virtuel sous Windows. Tu vois qui travaille, qui attend ta réponse et quelles tâches sont bloquées.

[![Mode Fun avec le thème Geek. Dans le bureau, Menu attend une réponse, Combat a terminé la moitié de ses étapes et Corrections est en panne.](docs/bureau.png)](docs/bureau.png)

| Mode Sérieux | Mode Jeu |
| --- | --- |
| [![Tableau des conversations avec les cinq étapes de la tâche « Documenter les métiers »](docs/tableau.png)](docs/tableau.png) | [![La Vallée avec les agents de Valbois et Clairière, trois quêtes à tester et sept en cours](docs/village.png)](docs/village.png) |
| Clique sur une conversation pour voir les étapes de la tâche. | Suis tous tes projets dans la Vallée et valide les quêtes pour faire grandir tes villages. |

*Captures en mode démo avec des projets fictifs. Clique sur une image pour l’agrandir.*

## Fabriquer et installer

Pour la fabriquer, il faut Windows, le SDK .NET 9, Rust (avec les outils C++ de Visual Studio), Node.js pour les scripts et, la première fois, Internet (.NET vient de nuget.org, les bibliothèques Rust de crates.io).

1. `app\construire.cmd` fabrique l'app dans `Open Space\`.
2. `powershell -ExecutionPolicy Bypass -File app\installer.ps1` l'installe dans `%LOCALAPPDATA%\Programs\Open Space` et pose un raccourci sur le Bureau.

`Ouvrir Open Space.cmd` lance la même page dans le navigateur, sans l'app. La première fois, il fabrique le moteur.

## Sur un autre PC

Télécharger `Open-Space.zip` sur la [page des versions](https://github.com/CharlesRizzon/open-space/releases/latest), le décompresser et lancer `Open Space.exe`. L'app n'est pas signée : au premier lancement, Windows peut demander « Informations complémentaires », puis « Exécuter quand même ». Il faut Windows 10 ou 11 en 64 bits, avec WebView2. .NET est dans le dossier.

## Mises à jour

L'app regarde la dernière version publiée sur GitHub 30 secondes après son ouverture, puis toutes les quatre heures. Une nouvelle version est téléchargée en silence et vérifiée avec l'empreinte donnée par GitHub (`moteur/reseau/src/maj.rs`). « Mettre à jour » apparaît alors dans la barre du haut : il montre les nouveautés et redémarre l'app. Sinon, la version se pose à la prochaine ouverture. Ensuite, une fenêtre dit ce qui a changé. Tout se retrouve dans Réglages, « Aide ».

- La nouvelle version se pose elle-même (`MiseAJour`, dans `app/Programme.cs`). Si un fichier refuse, si la nouvelle s'arrête trop tôt, se fige, ou si sa page n'a pas répondu dix secondes de suite en 90 secondes, l'ancienne revient entière, seule, et l'app ne réessaie que sur un clic.
- Les réglages et les autres fichiers du dossier ne sont pas touchés. Un nouveau dessin d'icône n'arrive sur le raccourci du Bureau qu'avec `installer.ps1`.
- Rien n'est envoyé, à part la demande à GitHub. Pour tes projets, voir « État de Git ». Une copie d'essai (`BUREAU_DONNEES`) ne se met pas à jour, sauf avec un faux GitHub dans `BUREAU_MAJ`.

### Suivre les versions et préparer la prochaine

Dans l’app Windows, le bouton **Versions** affiche le nombre de PR fusionnées dans `main` depuis la dernière publication GitHub, même quand ce nombre vaut zéro. Une fusion classique compte une fois, quel que soit le nombre de commits de la branche. Clique pour voir le détail dans **Projets**. Les branches distantes sans PR, les PR ouvertes et les commits directs restent visibles à part. Les commits directs font aussi partie de la prochaine version.

Le bouton apparaît quand l’app connaît le projet « Open Space » et que son dépôt `origin` est `CharlesRizzon/open-space` sur GitHub. Si besoin, ajoute le dossier dans Réglages et connecte GitHub CLI (`gh auth login`). Le suivi interroge GitHub au démarrage, toutes les minutes quand la fenêtre est visible, à son retour à l’écran et à l’ouverture du panneau. **Actualiser** permet de vérifier immédiatement. En cas d’erreur, le dernier nombre connu reste affiché avec un « ! » jusqu’au prochain relevé réussi. Un « ? » indique qu’aucun relevé n’a encore réussi. Au-delà de 100 branches, 100 PR ouvertes ou 1 000 commits à comparer, le suivi signale une liste incomplète.

Le détail donne la version installée, la version publiée et ses notes. La flèche ↓ signale une version à installer. La mise à jour automatique de l’app reste indépendante.

- **Publication prévue** enregistre une date facultative sur ce PC. Seule une date dépassée donne un retard. La publication suivante rend cette date caduque.
- **Fusionner** propose les PR prêtes, individuellement ou par groupe de 20 au plus. Relis les numéros et les branches avant de confirmer. L’app vérifie à nouveau les droits, la révision, les contrôles et les conflits avant chaque fusion sur GitHub. Une PR de texte seul peut être prête sans essai GitHub. Un refus arrête le groupe et laisse les fusions déjà faites en place. Le dossier principal ne change pas de branche.
- **Préparer la version** reprend les titres déjà dans main. Choisis une nouveauté ou des corrections seules, relis les notes et valide la création. L’app vérifie à nouveau main et la dernière publication, récupère main si nécessaire et crée la branche locale `version-X.Y.Z` dans `.claude/worktrees/version-X.Y.Z` avec son fichier `NOUVEAUTES.md`. Une préparation existante est conservée. Aucun commit ni envoi automatique. Pour publier, continue à l’étape 2 ci-dessous.

Pour essayer sans GitHub, lance `"Open Space.exe" --demo-versions`. Le profil et les agents sont isolés, les fusions et la création de fichiers sont simulées.

### Publier une version

1. Ajouter la version en haut de `NOUVEAUTES.md` : `## 1.1.0 · 3 janvier 2027`, puis ce qui change, écrit pour ceux qui s'en servent. C'est le seul endroit où le numéro s'écrit : l'app et la page GitHub le lisent là.
2. Commiter sur une branche, puis la fusionner dans `main` par une PR. Mettre à jour le `main` d'ici.
3. `node app/publier.mjs` lance les essais, fabrique l'app depuis ce commit, vérifie qu'elle démarre, puis essaie la vraie mise à jour, sans rien envoyer. Compter cinq à dix minutes. Au premier échec, rien ne part. Avec `--publier`, il l'envoie ensuite sur GitHub, avec les notes. Il faut `gh` connecté.

L'essai de la mise à jour (`app/passage.mjs`) part de la dernière version publiée. Elle télécharge la nouvelle, la pose sur un clic, et la nouvelle doit s'ouvrir avec les mêmes réglages et les mêmes tâches gardées. Il recommence avec une version en panne, puis avec une version qui se fige : l'ancienne doit revenir. Il provoque ensuite quatre pannes dans la nouvelle, qui doit se débloquer seule sans couper un agent au travail (« Si l'app se bloque »). Les fenêtres d'essai s'ouvrent hors de l'écran, sans toucher à ton app ni à tes réglages, et l'essai échoue si l'une d'elles se voit. Seule une ancienne version d'avant `BUREAU_DISCRET` se montre encore.

Une version publiée pose problème : `gh release edit v1.8.0 --prerelease`. GitHub redonne alors la précédente. Ceux qui n'ont pas encore la mauvaise ne la reçoivent plus, et une app ouverte qui l'avait seulement téléchargée l'oublie à sa prochaine vérification. Ceux qui l'ont déjà la gardent jusqu'à la suivante : publie vite une correction, avec un numéro plus haut.

La 1.0.0 n'accepte une version que si elle contient `moteur/node.exe` et `moteur/serveur.mjs`. `app/moteur.mjs` les y met donc, vides. Les retirer couperait les mises à jour de ceux qui l'ont encore.

Le dépôt doit être public : sinon GitHub répond qu'il n'y a rien, et personne ne reçoit de mise à jour.

## À traiter ou terminé

Un simple rappel comme « La phase 2 reste en attente de ton feu vert » laisse la tâche dans **Terminé**. Si l’agent demande aussi « Je lance la phase 2 ? » ou écrit « J’attends ton accord pour démarrer », la demande reste dans **À traiter**.

Quand Open Space détecte une vérification bloquée chez Claude ou Codex, la tâche rejoint **À traiter**. Le bilan explique le blocage et garde l’historique des refus. Un autre essai avec un résultat sur la même cible peut lever le blocage. Cette détection dépend du journal disponible et des formulations reconnues dans la réponse finale.

Pour une nouvelle tâche de Claude ou de Codex, le moteur compare le dépôt du projet à la branche principale connue localement, sans rien télécharger. Si la branche du projet est en retard, « Nouvelle tâche » le dit, sans bloquer, et propose de la mettre à jour. Sinon, l'agent part de là, sauf si tu choisis une des copies Git imbriquées à la révision principale. Une copie qui a changé entre-temps est refusée, jamais remplacée par une autre. Leurs éventuelles modifications locales sont conservées. Pour une copie externe, ajoute son dossier comme projet. Une réponse dans un fil existant reste dans son dossier d’origine.

« À traiter », la pastille et « Rien ne t'attend » tiennent compte des questions, des cartes à boutons, des accords, des pannes et des vérifications bloquées. Les autres tâches restent dans « Terminé » ou « En attente » jusqu'à ce que tu les traites ou que l'agent reprenne. Un message qui finit par une question compte, même sans boutons, chez tous les agents (`question_finale`, dans `moteur/socle/src/annonces.rs`). Une phrase de ses deux derniers paragraphes qui te demande quelque chose compte aussi, même sans point d'interrogation (`demande`, au même endroit) : « J'attends ton retour avant d'aller plus loin », « Dis-moi quand c'est fait ». Une question posée plus haut, ou citée entre guillemets, ne compte pas. Un accord déjà donné, une aide facultative (« s'il manque, dis-le-moi ») et une demande qu'une autre conversation te fait elle-même non plus.

« En attente » est entre les deux : l'agent s'est arrêté et n'attend rien de toi, mais la fin de son message dit qu'il attend un travail, une relecture ou une autre conversation (`ATTENTE`, dans `moteur/socle/src/annonces.rs`), ou qu'un autre agent ait fini sa tâche (`AUTRE`, au même endroit : « mieux vaut attendre que l'autre agent ait commité »). Un conseil pour toi, comme « avant de fermer l'app, attends qu'ils aient fini », n'en est pas une : il a fini. S'il attend une relecture ou ton essai (`RELECTURE`, au même endroit), même demandé par une question comme « Tu veux tester ? », il va en zone AFK, où sa bulle dit « À relire ». S'il attend autre chose, il reste à son poste avec un café. Il ne sonne pas et n'est pas compté dans « À traiter ». Le statut suit son dernier message : il change dès que l'agent reprend, et « Ouvrir » ne le retire pas.

Les cartes reconnues (`moteur/socle/src/cartes.rs`) :

- **Claude** : les questions à choix, un plan à valider, et la boîte à boutons sous une réponse. L'app dessine cette boîte trois à quatre secondes après la réponse et la garde dans son fichier de session (`answerBox`, lu par `moteur/src/boites.rs`) : après une réponse qui finit par une question, Open Space l'attend donc 12 secondes avant d'annoncer la question. Une boîte qui propose seulement d'archiver compte aussi.
- **Codex** : ses questions à choix, même quand il continue à travailler en attendant ta réponse. Et les autorisations que son app te demande, par exemple pour contrôler une fenêtre : la conversation n'en dit rien et se tait, alors Open Space les lit dans le journal de l'app (`moteur/src/demandes.rs`). Elles se donnent là-bas, avec « Ouvrir ».

Un agent traité (« Fait », « Retirer », ou « Ouvrir » s'il a terminé) quitte le bureau tout de suite, sauf si ses sous-conversations travaillent encore ou si un relais est commencé. « Annuler » le fait revenir.

La zone AFK s'agrandit pour accueillir tous les agents qui ont fini ou qui attendent une relecture. Ceux qui attendent autre chose gardent leur poste. Chaque conversation principale garde son personnage sans limite de durée ni de nombre, même si tu fermes la conversation ou redémarres Open Space. Un simple clic pour lire la tâche le laisse en place. Une sous-conversation ou une tâche finie mise dans « Plus tard » part 5 minutes après sa fin.

Un agent arrêté qui attend quelque chose reste à son poste, en jaune, même si sa conversation est fermée, jusqu'à ta réponse ou ton geste (`aLeurPoste`, dans `bureau.js`). « Plus tard » le fait partir tout de suite, et il revient à l'heure du rappel. Un agent dont l'équipe travaille encore reste aussi à son poste, et boit un café en l'attendant. De même pour celui que tu as arrêté sans qu'il ait rien dit : il part 15 minutes après.

Dans la pièce, chaque blocage a sa pose (`signaux.js`) : la main levée pour une question, une feuille à cocher pour un accord, un plan déroulé pour un plan à valider. Après 10 minutes, l'agent s'impatiente et sa bulle dit depuis quand. Après 30 minutes, il s'endort en tenant toujours sa demande. En rouge, une panne ou un arrêt : il est affalé sur son bureau, avec des croix à la place des yeux, ou le visage éteint si sa conversation s'est coupée. Antigravity ne dit pas s'il attend un accord ou une réponse : il lève la main. Pour tout voir : `?demo=signaux`.

« Plus tard » demande quand la remettre dans « À traiter » : dans 1 h, ce soir (18 h), demain (9 h), ou sans rappel.

Un agent qui attend la fin d'un travail n'a pas terminé : il reste à son bureau avec un café, compté « En cours », sans notification, et reprend tout seul à la fin (`moteur/socle/src/attente.rs`). Cela vaut pour une commande laissée en arrière-plan, une surveillance ou un réveil programmé par Claude, et pour une attente au premier plan, chez Claude comme chez Codex.

- S'il te montre une carte ou te demande quelque chose en attendant, cela passe avant : il est dans « À traiter ». De même quand ses sous-agents travaillent encore.
- Un sous-agent de workflow a fini dès qu'il a rendu son résultat (`rendu`, dans `moteur/src/journaux.rs`).
- Un serveur laissé allumé (`npm run dev`, une API sur un port) ne compte pas : il ne finit jamais. S'il est lancé par un script au nom neutre, l'agent paraît attendre, six heures au plus.

## Bilan de fin de tâche

Dès la fin, la ligne résume les contrôles repérés. Clique sur la tâche ou ouvre la fenêtre de l’agent pour lire le bilan. Tu y retrouves ton critère, la compilation, les tests, les fichiers changés et ce que l’agent te laisse à essayer. Clique sur les fichiers pour les voir, puis sur l’un d’eux pour lire les changements.

- **Travail rendu** indique que l’agent a fini. **Valider après essai** enregistre ton propre avis pour cette réponse seulement. Tu peux l’annuler. Ni une lecture, ni un classement, ni la réussite des tests ne valent validation. Une attente de relecture reste visible. Une panne, un blocage ou une question à traiter restent prioritaires.
- **Demander une correction** te laisse marquer la reprise, avec ou sans motif, puis ouvrir la conversation dans son app pour y écrire. Le motif reste dans Open Space. Tu peux le modifier ou retirer la reprise ici ou dans « Semaine ».
- Les contrôles en échec, inconnus ou à relancer passent en tête. Si le journal montre du code modifié sans trace de tests, la fiche le signale même si la compilation a réussi. Le journal peut être incomplet.

- « Réussi » demande une preuve dans le journal : le bilan écrit par l'outil de test, ou un code de sortie que rien ne masque. Sinon, « résultat inconnu ». Un essai plus vieux que le dernier changement le dit.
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

Clique sur le personnage, sur son nom dans « Projets » ou sur « Voir la mission » dans le bilan. En mode Sérieux, « Suivre » se trouve dans le détail d’une conversation en cours. La fenêtre garde ta demande de départ et les étapes. Elle montre aussi ta dernière précision distincte trouvée dans la fin du journal, en écartant les simples acquiescements et les commandes de réglage reconnues. Le fil complet reste dans l’app de l’agent.

**Épingler un critère de réussite** garde ce que tu veux vérifier pour cette conversation. Tu peux le modifier ou le retirer. Il reste sur ce PC, dans les données d’Open Space, sans être envoyé à l’agent. À la fin, le bilan apparaît dans la même fenêtre.

- **S’il attend quelque chose de toi**, son dernier message ou ses questions apparaissent sous les étapes. « Ouvrir » mène à la conversation dans son app.
- **Sa place.** Elle s’ouvre collée à gauche de la liste. Déplace-la par son titre, agrandis-la par le coin en bas à droite. Sa nouvelle place est gardée, même après un redémarrage, et suit le bord de l’app le plus proche. Ramène-la près de la liste pour qu’elle s’y recolle (`placeParDefaut` et `garderPlace`, dans `lire.js` ; `fenetre`, dans `taches.json`).
- **Un clic dans le vide la ferme**, et désélectionne l’agent. Elle reste si tu as commencé à y écrire (`fermerFil`, dans `fil.js`).
- **Ses photos et vidéos** sont en bas de la fenêtre, comme sur sa carte.
- Le bureau reste utilisable derrière. Il n'y en a qu'une : un clic sur un autre personnage y montre la sienne. Tu peux rouvrir une fiche immédiatement après en avoir fermé une.
- **Quand l'agent quitte la pièce**, sa fenêtre se ferme (`suivreSortie`, dans `fil.js`), sauf si tu es en train de remplir une carte de choix ou de consulter un message retiré de la file.
- La demande est lue au début du journal, dans ses 8 premiers Mo ; le reste à la fin, seulement quand il a grandi (`moteur/src/fil.rs`). La page n'en montre que l'utile (`fil.js`).
- Codex compresse ses conversations au bout d’une semaine environ (`.jsonl.zst`). Open Space les lit aussi, en mémoire, sans rien écrire : seulement leurs 8 premiers et 8 derniers Mo (`ouvrir`, dans `moteur/socle/src/journal.rs`). La recherche et les images qu’elles citent (`avancer`, dans `moteur/fiche/src/medias.rs`) demandent de les lire en entier, une seule fois.

## Répondre aux agents

Dans la liste, la fenêtre de l’agent, les bilans et « Projets », utilise **Ouvrir** pour écrire ta réponse dans Codex ou Claude. Pour Antigravity, le bouton ouvre l’application. Open Space ne prépare ni ne copie de réponse. Les choix proposés dans l’application d’origine restent consultables ici.

Un agent lancé dans Open Space peut avoir besoin de toi pendant son exécution.

- **Accords**. « Accepter » et « Refuser » s’appliquent à la demande affichée. Une demande trop longue se lit en entier dans la fenêtre avant de décider.
- **Cartes de choix**. Quand Codex attend tes choix dans Open Space, utilise « Choisir ». Tu peux sélectionner une option ou préciser ta réponse sur la carte.
- **Anciennes réponses**. Un message déjà mis en file peut encore partir. « Retirer de la file » annule l’envoi et laisse le texte visible dans la fenêtre. Un brouillon en échec reste lisible.
- **Limites** : la conversation garde son mode, « plan », lecture seule et « sans limites » compris. Si Codex est en approbation automatique dans son app, son relecteur (`approvalsReviewer`) donne aussi ses accords ici ; sinon, ils passent par toi. En automatique et en accès complet, il garde ses serveurs MCP, ses extensions et le pilotage du navigateur et du PC, comme dans son app. Dans les autres modes, ils sont coupés, car ils agissent hors de son bac à sable : pour eux, passe par « Ouvrir ». Si un outil MCP attend ton accord, sa carte le demande. Un formulaire à remplir ou un lien à ouvrir est refusé d'ici.
- **Fermer Open Space arrête les agents lancés ici.** L’application te prévient avant de se fermer.

## État de Git

Dans **Projets** et **Réglages → Projets**, chaque dépôt a deux indications séparées. Un projet sans Git ne montre aucune de ces indications.

- **Git** compare les commits de la branche ouverte à ceux de la branche distante qu’elle suit. Survole le résultat pour voir les deux noms. Un dossier à jour peut encore avoir des fichiers modifiés. Sans branche suivie ou sans réponse vérifiable du serveur, l’app le précise. Avant Git 2.41, elle indique « À vérifier ».
- **Publiée** donne la dernière version publiée sur GitHub et la compare au code du dossier. « Incluse dans le dossier » signifie que le dossier contient cette révision et des commits supplémentaires. On peut donc être à jour avec Git et avoir des PR à publier. Seule l’app Open Space connaît aussi sa propre version installée.

Dans l’app Windows, tant que l’une de ces vues est visible, le moteur vérifie les publications environ toutes les minutes, un dépôt à la fois. Il utilise GitHub CLI pour les adresses GitHub.com reconnues sur `origin` et compare la publication à la branche par défaut du dépôt. Les fusions GitHub classiques comptent une fois. Les autres commits, y compris les fusions par écrasement ou rebasage, sont indiqués séparément. Si la comparaison échoue, le nombre est omis. En cas de panne, la dernière publication connue porte la mention « à vérifier ». Sur les autres hébergeurs, l’app indique le tag de version local le plus proche quand elle en trouve un, sans en déduire une publication. Le suivi des autres projets est en lecture seule.

En haut à gauche, par projet : les commits à envoyer, ceux à récupérer et les fichiers à commiter. Un projet où tout est en ordre n'y est pas, un projet sans dépôt distant non plus. Au survol, le détail par dépôt et par branche.

- **À envoyer** : ce qu'aucun dépôt distant n'a, sur la branche ouverte et dans les copies de travail des agents.
- **À récupérer** : une PR fusionnée sur GitHub n'arrive pas toute seule dans ton dossier. « Mettre à jour » avance la branche ouverte, ici ou dans « Nouvelle tâche ». Jamais de fusion ni d'écrasement : si un fichier modifié ici change aussi là-bas, ou si la branche a ses propres commits, rien ne bouge et la raison s'affiche. Pendant qu'Unreal travaille sur le projet, il faut attendre.
- **À commiter** : les fichiers modifiés ou nouveaux du dossier principal. Ceux des copies de travail n'y sont pas : un agent est souvent dessus.

Fenêtre affichée, Open Space demande à chaque dépôt distant ce qu'il a de nouveau toutes les cinq minutes (`git fetch`, avec tes accès Git, sans jamais demander de mot de passe). S'il ne répond pas, le survol le dit, et il réessaie un quart d'heure plus tard. Un commit ou un envoi fait ici est vu en quelques secondes, un fichier modifié en une minute environ (`moteur/archives/src/git.rs`).

## Journal de la semaine

L'onglet « Semaine » : les totaux, le temps des agents jour par jour du lundi au dimanche, puis chaque projet avec ses demandes, ses pannes, ses conversations et tes commits. Au survol d'un jour, le détail par projet. Un clic sur un projet montre ses conversations et ses commits. Les flèches changent de semaine. « Copier » donne le même journal en texte.

Pendant la lecture des journaux, les chiffres sont provisoires. La vue se met à jour automatiquement, même pour quelques conversations. « Copier » devient disponible une fois la lecture terminée.

- **Reprises** apparaît dans le détail de chaque projet. Une tâche correspond à une conversation du projet active cette semaine-là. Marque une reprise dans la liste ou au moment de demander une correction. Le bilan la rattache à la semaine du rendu examiné. Une même conversation compte au plus une fois dans cette semaine, même après plusieurs corrections. Un simple échange supplémentaire ne compte jamais.
- Le graphique répartit les reprises marquées, y compris celles sans motif. Un motif précis en tête donne un conseil pour la prochaine tâche. « Voir les reprises » filtre les conversations. Ces annotations locales restent après redémarrage et ne sont pas incluses dans « Copier ».
- Les conversations viennent de l'index de recherche, sans les sous-agents. Le temps va de ton message à la dernière réponse, et s'additionne quand plusieurs agents travaillent ensemble. Un silence de plus d'une heure compte pour une heure. Il est rangé au jour de la réponse.
- Les commits sont ceux de ton adresse Git, sur toutes les branches locales.

## Notifications

- Une question, un accord, une panne ou une fin : deux à trois secondes après l'arrêt de l'agent, le temps de voir s'il repart tout seul.
- Une fin sonne si plus personne ne travaille. Sinon, elle arrive sans son. Celles qui suivent dans les 15 secondes se groupent, pour ne pas se recouvrir.
- Si Claude finit par « Tu veux tester ? », jusqu'à 15 secondes : son app peut encore dessiner des boutons, et ce serait alors une question.
- Un rappel, un seul, après 30 minutes sans réponse. Pendant une absence, il attend ton retour.
- Une tâche mise dans « Plus tard » : à l'heure choisie.

« S'est arrêté avant d'avoir fini » : la conversation s'est fermée en plein travail (app fermée, plantage, PC redémarré). L'app le voit au bout de 20 secondes, ou à sa prochaine ouverture. « Aucun signe depuis 30 minutes » ne concerne que Codex et Antigravity : chez Claude, un tel silence est presque toujours une commande longue. Un agent que tu arrêtes toi-même n'est pas annoncé.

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

Remplace la cible par un ou plusieurs noms de fichiers sans `tests/` ni `.test.mjs`, par exemple `dev page ressources`. Les raccourcis `interface` (réglages, recherche, fiche), `jeu` (interactions dans la Vallée) et `notifications` (fin et question) ne lancent que les scénarios correspondants. `app` compile la fenêtre Windows, `rust` exécute les tests Rust. `fusion` sans cible lance les essentiels seuls.

Le lanceur compile le moteur de la branche quand un essai en a besoin. La première compilation peut allonger ces durées. Le moteur lit de faux journaux dans un dossier jetable. Pour tester la suite complète à la main, lance `cargo test --workspace` et `cargo build --release` dans `moteur/`, puis `node --test tests/` à la racine.

Quatre essais ouvrent la vraie page dans Edge, sans fenêtre ni son. Une erreur dans la page, une page figée, un fichier absent ou un bouton recouvert les fait échouer.

- `tests/navigateur.test.mjs` : chaque thème s'affiche, en grand et dans la plus petite fenêtre, même avec des textes très longs ou vides. Chaque vue, rubrique et fenêtre principale s'ouvre à la souris.
- `tests/boutons.test.mjs` clique sur tous les boutons, en Fun, en Sérieux, en Jeu et dans la Vallée, puis sur ceux que chaque clic fait apparaître. Un bouton de `index.html` que rien n'atteint le fait échouer. Environ trois minutes.
- `tests/arrivees.test.mjs` vérifie que la saisie ne fait venir personne et que Claude et Codex apparaissent après l'envoi.
- `tests/vrai.test.mjs` montre de fausses conversations lues par le vrai moteur, dans chaque thème, avec leurs changements, leurs images, la mémoire, la recherche et la semaine.

À chaque PR, GitHub lance seulement les règles du moteur et les essais courts (`.github/workflows/essais.yml`), et rien pour du texte seul. Le parcours complet, avec la fabrication de l'app et l'essai de sa mise à jour, se lance à la main ou quand une PR touche à la publication, sans rien publier (`.github/workflows/fabrication.yml`).
## Ouvrir une conversation

Dans la pièce, un double-clic sur un personnage ouvre sa conversation. Un clic montre sa tâche, le met en haut de la liste, avec ses boutons, et ouvre la barre si elle est cachée (`actions.js`). Un clic à côté le remet à sa place et ferme sa fenêtre. Un sous-agent mène à la conversation de son chef.

Dans la liste, l'agent choisi a la même carte qu'une demande « À traiter », même en cours ou en pause (`enCarte`, dans `bureau.js`). Le mode Sérieux garde sa ligne, avec le détail à droite. Sur les autres agents en cours ou en pause, « Ouvrir » apparaît au survol. « Ouvrir » ne range rien. Il manque pour les sessions sans lien, comme celles du terminal.

## Nouvelle conversation

Dans Claude et Codex, tu peux écrire ou effacer ton premier message sans faire venir d'agent. Il apparaît au bureau et dans la liste quand Open Space détecte le début de la conversation après l'envoi.

## Avancement

La barre verte au-dessus d'un agent donne la part des étapes finies dans sa liste, lue dans son journal (`update_plan` de l'app Claude, `TaskCreate` de Claude dans un terminal, `update_steps` d'Antigravity). C'est un compte d'étapes, pas une durée. Elle n'apparaît que si l'agent tient une liste, jamais pour les sous-agents. Un nouveau message la cache jusqu'à ce que l'agent reprenne sa liste.

Codex lancé d'ici reçoit l'outil de liste et la consigne de s'en servir dès trois étapes (`ETAPES`, dans `moteur/machine/src/repondre.rs`). Si `developer_instructions` est dans les réglages de Codex, la consigne n'est pas envoyée, pour ne pas la remplacer.

**Codex dans son app** : son outil `update_plan` est coupé par défaut. Pour l'avoir, ajoute `[tools.update_plan]` puis `enabled = true` dans `~/.codex/config.toml`, et la consigne `EN_CLAIR` du même fichier dans `~/.codex/AGENTS.md`. Son journal ne garde que le script qui appelle l'outil : une liste calculée par ce script ne s'affiche pas.

La liste des tâches ne montre pas les étapes. La fenêtre de l'agent les donne toutes : faites, en cours, restantes. En mode Sérieux, elles sont aussi dans le détail, à droite. Un agent arrêté sur une question ou une panne garde les siennes s'il lui en reste.

## Projets

**Tous les projets** réunit le suivi des dépôts et les conversations de tous les projets, du dernier échange au plus ancien. Sélectionne un projet en haut ou clique sur sa ligne dans le suivi. Quand les projets sont nombreux, tu peux les filtrer par nom. Sans Git, la fiche ne montre que les conversations.

- **Versions** distingue la branche du dossier et la dernière publication. Pour un dépôt GitHub reconnu, le tableau montre les branches sans PR, les PR ouvertes et les changements fusionnés ou envoyés directement depuis la dernière publication. Le compteur « PR à publier » ne compte que les fusions reconnues. Les données se mettent à jour automatiquement. Si la liste est partielle, le tableau le signale. Les commandes de fusion, de préparation et le suivi de l’installation sont réservés au dépôt d’Open Space. Clique sur la dernière version pour lire ses notes.

- **Conversations** reprend l’index local de Claude, Codex et Antigravity, au-delà des sept jours du bilan. La liste donne le titre, le logiciel et la date du dernier échange, par pages de huit, du plus récent au plus ancien. Les flèches changent de page. Clique sur une conversation pour l’ouvrir dans son logiciel quand un lien existe. Antigravity ouvre son application. Une conversation sans lien reste lisible dans la liste. Pendant l’indexation, les résultats se complètent automatiquement.
- **Détail** ouvre l’activité Git du dépôt sélectionné. Dans **Commits**, les 15 dernières révisions indiquent le titre, l’auteur, la date du commit, son identifiant court et sa présence sur la branche distante suivie. Un commit peut exister ailleurs sur une autre branche. **À récupérer** montre jusqu’à 10 commits distants absents du dossier. Les dates sont celles des commits. Git ne fournit pas ici la date de leur envoi.
- **Fichiers** liste jusqu’à 50 fichiers non commités du dossier ouvert, dont les nouveaux, ceux préparés pour le commit et les conflits. Le détail Git se relit toutes les 30 secondes tant que le projet est déplié à l’écran. Il ne modifie aucun fichier et n’envoie rien. S’il y a plusieurs dépôts, utilise le sélecteur pour passer de l’un à l’autre.

Le bouton **Tâches** ouvre le suivi des agents et donne accès à **Nouvelle tâche**. Chaque projet occupe une ligne, avec un trait par tâche finie, en cours, à toi, en panne ou en attente. La ligne rappelle la dernière tâche finie, ce qu’il reste à essayer et les changements à envoyer, à récupérer ou à commiter. « À toi » marque les projets où un agent attend quelque chose, toujours en haut. Clique pour répondre ou suivre le travail. Les tâches en attente et finies ne donnent que leur nombre, un clic les montre.

- Un trait en cours se remplit avec les étapes de l'agent. Il reste uni si l'agent n'en tient pas.
- Les tâches finies restent sept jours, même retirées de « Terminé ». Une question close par « Fait » compte comme finie. Elles partent si l'agent reprend. Au-delà de trois, elles ne font qu'un trait, avec leur nombre.
- **Réduire** en bas de liste replie les projets inactifs au-delà des six premières lignes. Le filtre parcourt toujours la liste entière.
- « À essayer » reprend le bilan de la plus récente des cinq dernières tâches finies qui laisse quelque chose. Au survol, son nom. Open Space ne sait pas si tu l'as essayé depuis.
- Un essai lancé dans le dossier temporaire de Windows (`AppData\Local\Temp`), souvent par un autre agent, n'y est pas, sauf s'il t'attend. « Semaine » ne le compte jamais (`jetable`, dans `moteur/src/lieux.rs`). Un dossier ajouté comme projet compte toujours.

## CPU et GPU

Au-dessus de la bulle de l'agent : la part du processeur (bleu) et de la carte graphique (vert) que prennent les programmes qu'il a lancés. Rien ne s'affiche sous 2 %. Une flamme marque le plus gourmand des agents, à partir de 10 %. Clique sur l'agent pour voir quel programme pèse le plus. En haut à gauche : le PC entier ; au survol, qui le charge le plus, agent ou autre programme.

- **Le feu.** Un agent qui prend beaucoup de CPU ou de GPU met le feu à son poste : des flammèches sortent de son PC à 25 %, le PC brûle à 50 %, tout le bureau à 80 %. Il gagne ou perd un cran à la fois, et s'éteint quand la charge retombe. Les seuils sont dans `FEUX` (`bureau.js`), les flammes dans `feu` (`dessin.js`). Pour voir les trois : `?demo=feu`.
- 100 % de CPU veut dire tous les cœurs : un seul cœur à fond, sur 32, fait 3 %. Le GPU compte comme le Gestionnaire des tâches.
- Un programme revient à la conversation qui l'a lancé, même s'il lui survit : un éditeur Unreal ouvert par un agent compte pour lui. Claude, Codex et Antigravity notent leur numéro de conversation dans l'environnement de leurs commandes ; `mesure.rs` ne lit que ce numéro.
- Les sous-agents de Claude comptent avec leur chef : ils partagent le même programme.
- Une fois l'agent parti du bureau, ses programmes comptent à part, sous leur propre nom.
- Un relevé toutes les trois secondes, lissé. La mesure s'arrête quand la fenêtre est cachée.

Les seuils sont en haut de `moteur/machine/src/conso.rs`.

## Sous-conversations

Une conversation lancée par une autre est rangée sous elle : une seule carte, un seul « à traiter », et un trait dans le bureau. Le lien vient du début des journaux (`derived-from` chez Claude, `source_thread_id` chez Codex). La fin d'une sous-conversation n'est pas annoncée, sa conversation principale s'en charge.

## Conversations sans dossier

Ouverte sans choisir de dossier, une conversation démarre « Hors projet ». Elle rejoint un projet quand ses commandes et ses fichiers en citent les chemins : au moins cinq gestes, deux tiers de ceux qui citent un projet, et un dixième de tous. Sinon elle prend le projet de la conversation qui l'a lancée. Une question générale, ou qui touche à plusieurs projets, reste « Hors projet ». Un sous-agent suit toujours son chef.

« Chercher » garde le dossier de départ, et « Conversation neuve » s'ouvre toujours dans ce dossier. Les seuils sont en haut de `moteur/fiche/src/lieu.rs`.

## Changer de conversation

L'app pousse à repartir d'une conversation neuve, sans afficher de chiffre. Rien n'apparaît tant que la conversation est courte. Ensuite, une pastille sur la bulle, sans texte, et une ligne dans la liste :

- orange, « Ça commence à faire beaucoup » : à la moitié de la limite, ou après un résumé automatique ;
- rouge, « Change de conversation » : à 70 % de la limite, ou après deux résumés.

La limite est celle du résumé automatique : 367 000 tokens pour Claude, celle que Codex annonce pour Codex. Antigravity n'en donne pas : ses conversations n'ont pas de conseil. Les seuils sont dans `contexte` (`moteur/src/agents.rs`), et recopiés dans `demo` (`bureau.js`).

Une tâche finie n'affiche rien de tout cela : il n'y a rien à renouveler. Si tu relances la conversation, le conseil revient.

Quand l’agent et ses sous-agents se sont arrêtés et qu’une réponse est attendue, **Passer le relais** apparaît directement sur la carte, au-dessus des actions habituelles. En mode Sérieux, il se trouve dans le détail de la conversation.

- Pour Claude, un clic suffit : une nouvelle conversation s’ouvre dans le même dossier, avec le texte déjà dans la zone de saisie. Relis-le et envoie-le. Il donne le journal de l’ancienne conversation et son dernier message ; le nouvel agent y retrouve la suite, puis te dit où on en est avant de modifier quoi que ce soit. L’ancien agent n’a rien à faire. Claude peut demander de confirmer le dossier.
- Si Codex peut préparer le résumé directement, sa fenêtre s’ouvre avec la demande de résumé préremplie. Tu peux la modifier avant de cliquer sur « Demander le résumé ». Fermer la fenêtre sans envoyer ne démarre pas le relais.
- Si Codex ne peut pas préparer le résumé directement, c’est comme pour Claude.

Dès qu’il reconnaît le résumé de Codex, Open Space ouvre une nouvelle conversation dans le même dossier avec le résumé prêt à relire et à envoyer. « Annuler » arrête la reprise automatique, sans interrompre le travail de l’agent. Si tu as relancé Open Space entre-temps, clique sur « Reprendre avec le résumé » quand il est prêt.

Le résumé est reconnu à sa première phrase, « Relais d'une conversation précédente » (`resume_de`, dans `moteur/machine/src/travail.rs`). La demande est dans `DEMANDE` (`bureau.js`) : les deux vont ensemble. Le texte sans résumé est dans `passation`, à côté de `resume_de`.

Ces liens n'envoient rien. Liens utilisés : `claude://code/new?q=…&folder=…`, `codex://threads/new?prompt=…&path=…` et `antigravity://open?prompt=…&project=…`.

## Nouvelle tâche et file d'attente

« Nouvelle tâche », en bas à droite même quand la barre est cachée, ou `Ctrl + Alt + N` depuis n'importe quelle app, demande deux choses : le projet, et l'IA avec qui travailler. « Ouvrir dans… », ou Entrée, ouvre une conversation vide dans son app, dans ce projet : la demande s'écrit là-bas. « Garder pour plus tard », ou `Ctrl + Entrée`, la met dans « À lancer ». La première de chaque projet passe à « Projet libre » quand plus aucun agent n'y travaille, et la notification de fin la rappelle. « À lancer » vient après « En cours » : une carte pour les tâches prêtes, une ligne pour les autres, qui se déplie d'un clic.

**Sans projet** reste sélectionné à la prochaine ouverture, même si un agent du projet précédent est encore sélectionné. Une tâche gardée sans projet reste sans dossier quand tu l'ouvres depuis « À lancer ». Tu peux ensuite choisir un projet en cliquant sur sa pastille.

Dans l'app Windows, Open Space choisit « Partir de zéro » dans le menu du dossier de la nouvelle session Claude et vérifie le résultat. Si la fenêtre ou le menu n’est pas reconnu, un message indique le choix à faire.

Dans l'app Windows, une nouvelle tâche vide sans projet utilise la commande de conversation indépendante de Codex (`Ctrl + Alt + O`). Le lien ordinaire peut reprendre le dernier dossier. Si Open Space ne reconnaît pas la fenêtre de Codex au premier plan, il t'indique le raccourci à utiliser. Depuis un navigateur, fais ce raccourci toi-même dans Codex.

### Les tâches gardées avant la 1.4.3

Elles ont encore leur texte. Il est déjà écrit dans la conversation qui s'ouvre. Avec un projet et Codex, « Lancer avec Codex » fait partir l'agent sans ouvrir son app, et sa fenêtre s'ouvre (« La tâche d'un agent »). Une « tâche lourde » attend toujours qu'Unreal ait fini, quel que soit le projet : elle passe alors à « PC libre », et la notification « Machine libre » la rappelle.

- **Autorisations** : il part avec le mode choisi dans son app, relu à chaque départ (`moteur/src/modes.rs`). En automatique, rien ne t'est demandé d'habitude ; en accès complet, il n'a pas de limites ici non plus. C'est le mode de son app, sinon celui de `config.toml`. Sans choix, il modifie le dossier du projet et demande ton accord pour le reste. Ses serveurs MCP et ses extensions ne restent qu'en automatique et en accès complet.
- **Pendant qu'il travaille** : « Arrêter » remplace « Ouvrir ». Ce qu'il a déjà modifié reste.
- **Fermer Open Space l'arrête**, mise à jour comprise : l'app le dit avant, et tu peux annuler. Sa conversation reste, et peut reprendre.
- **À la fin** : « Ouvrir » reprend la conversation dans son app, par `codex://threads/…`. S'il n'a pas pu démarrer, la carte dit pourquoi, avec ton texte.
- **Il faut** l'app Codex, installée et connectée. Sinon le bouton n'apparaît pas.

« Avec » tient compte de tes choix dans « Réglages », « Tes IA ». Par défaut, ce sont les IA trouvées sur ce PC. Si une seule convient, le bouton « Ouvrir dans… » la nomme directement. Une tâche déjà gardée pour une IA écartée la garde. Les agents au bureau ne sont pas filtrés. Le choix est dans `taches.json` (`ia`).

Pour un projet, Claude est proposé si une conversation Claude a déjà utilisé ce dossier ou un de ses sous-dossiers. Pour Codex, Open Space vérifie les dossiers enregistrés dans l’app. Avec les anciennes versions de Codex sans liste de projets, il se fie aux conversations. La vérification se répète avant de garder ou d’ouvrir la tâche. Si aucune IA activée ne convient, ouvre d’abord le dossier dans ton logiciel puis rouvre « Nouvelle tâche ». « Sans projet » garde toutes les IA activées.

Les projets s'affichent en pastilles, à leur couleur, du plus récent au plus ancien. Au-delà de huit, un bouton montre les autres. Ils viennent des traces de Claude, de Codex et d'Antigravity et des dossiers enregistrés dans Codex. Les copies de travail de Git n'y sont pas.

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

Chaque choix s'applique et s'enregistre tout de suite. Un clic à côté ne ferme pas la fenêtre ; la croix ou Échap passe le reste. Elle revient à chaque ouverture tant qu'on ne l'a pas fermée. « Revoir l'accueil », dans « Réglages », la rouvre. Pour l'essayer sans rien enregistrer : `?demo&accueil`.

Les aperçus sont dans `apercus/`. Quand un thème change, `node app/apercus.mjs` les refait.

## Pendant ton absence

Après dix minutes sans clavier ni souris, une ligne apparaît au retour : combien de pannes, de questions et de tâches finies. Un clic sur un nombre mène à la première. Les cartes concernées portent « Nouveau » jusqu'à « C'est lu ». Les nombres baissent à mesure que tu les traites. Dans l'app seulement, pas dans le navigateur.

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

Une notification annonce la fin d'Unreal, si ça a duré plus d'une minute.

## Photos et vidéos

Les photos et vidéos qu'un agent a créées, modifiées ou regardées apparaissent en vignettes sous sa ligne : toujours sur une carte « À traiter », et sur l'agent choisi ailleurs. Elles sont aussi dans sa fenêtre. Un clic les ouvre en grand. Flèches pour passer de l'une à l'autre, molette pour zoomer là où pointe la souris, clic gauche maintenu pour déplacer la photo, simple clic pour passer de la taille réelle à la photo entière. Au clavier : `+`, `-` et `0`. « Ouvrir le dossier » montre le fichier dans l'Explorateur.

- Les chemins viennent du journal : outils et messages de l'agent, et de ses sous-agents. Un fichier vu seulement dans le résultat d'une commande ne compte que s'il a été créé ou modifié pendant la conversation.
- Un fichier supprimé ou déplacé n'apparaît plus. Une image collée dans la conversation, sans fichier, n'apparaît pas.
- Les captures du navigateur de l'agent viennent après les vrais fichiers. 60 au plus, les plus récentes.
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

La barre de titre de Windows est remplacée par celle de l'app : quatre blocs (« Open Space », l'app elle-même, puis « Projets », « Semaine » et « Mémoire »), puis « Chercher » et « Réglages ». On la saisit pour déplacer la fenêtre, un double clic l'agrandit. Les blocs sont les mêmes dans tous les modes, le bloc ouvert est teinté. Au clavier : les flèches passent de l'un à l'autre, Échap ramène à « Open Space ». Un nouveau bloc s'ajoute dans `#onglets` et déclare dans `VUES_ONGLETS` ce qu'il fait à l'arrivée et au départ (`onglets.js`). En mode Sérieux, sur le bureau, « Chercher » est un champ à droite du titre. Elle est dessinée par la page (`#barre` dans `index.html`) ; `Programme.cs` retire le cadre du haut, garde une bande de 4 px pour redimensionner et dessine les trois boutons. Un nouveau thème doit donner à `--barre` la couleur de fond de `Habiller`, et `--haut` (36 px dans l'app) va avec `Page`.

## Si l'app se bloque

Elle se débloque seule (`app/Secours.cs`). La fenêtre demande deux fois par seconde à la page si elle va bien.

- **Page figée** : sans réponse pendant 20 secondes, 8 dans la première minute, elle est rechargée. Si ça recommence, l'app passe sur un thème sobre, Light le plus souvent, cherche une mise à jour et dit pourquoi.
- **App fermée pendant le blocage** : après deux ouvertures ratées, la suivante part directement sur le thème sobre.
- **Page plantée** : elle revient, avec le même thème.
- **Moteur arrêté ou bloqué**. L’app relance un moteur arrêté. Avant même de lancer un agent, le moteur prévient la fenêtre. S’il cesse de répondre pendant le travail, elle lui laisse deux minutes de plus pour reprendre avant de le relancer, car une relance arrêterait les agents. Dès que le dernier agent a fini, le délai habituel s’applique à nouveau.
- **Juste après une mise à jour** : l'ancienne version revient.
- **Une mise à jour est déjà prête** : elle est posée, elle corrige peut-être la panne.

Les réglages et les tâches ne changent pas, sauf le thème.

## Chercher

« Chercher », ou `Ctrl + K`, cherche dans toutes les conversations de Claude, de Codex et d'Antigravity. L'index, `recherche.sqlite`, reste sur le PC avec les réglages. Il ne garde que les messages, pas les outils, et oublie les conversations supprimées. On peut l'effacer : il se refait tout seul.

## Réglages

« Réglages », en haut à droite de la fenêtre, ou `Ctrl + ,`. Quatre rubriques : « Apparence » (mode, thème et, dans Geek, Station, Usine, Labo et Planque, le chat), « Notifications » (et leur son), « Projets » (leur dossier, en ajouter, retirer ceux ajoutés à la main) et « Aide » (l'accueil et les raccourcis clavier). Chaque choix s'applique et s'enregistre tout de suite. Un nouveau raccourci s'ajoute aussi dans `#g-touches`, dans `index.html`.

## Thèmes

Il y a trois modes : « Fun », « Sérieux » et « Jeu », décrit plus bas. Le mode « Fun » a neuf thèmes, qui changent le décor, les meubles, les tenues et les couleurs : « Geek » (salle d'arcade), « Office » (bureaux sobres), « Taverne », « Station » (en orbite), « Jardin japonais », « Île », « Usine », « Labo » (laboratoire de recherche) et « Planque » (l'arrière-boutique d'un dealer de weed). Le plan et les places des agents sont les mêmes. Dans Geek et Office, les agents travaillent sur PC. Dans les sept autres, ils ont un métier : leur établi montre ce qu'ils font. Tous partagent le style de Geek : des robots à visage-écran, une pièce sombre à toute heure, des arêtes et une enseigne en néon. Mode « Sérieux » : la pièce et les personnages disparaissent. « Light » et « Dark » sont le même logiciel sobre, en clair ou en sombre, en trois panneaux : les listes à gauche, les conversations au milieu, le détail à droite. Ce qui t'attend est en cartes, en haut : le message, puis « Ouvrir ». Le reste tient sur une ligne : l'état, le nom, le projet, l'activité, l'avancement (une case par étape), la charge du PC et la durée ; ses boutons viennent au survol. Une seule couleur d'interface, celle de la visière du logo : les autres disent l'état d'un agent ou son projet. Les titres et les chiffres sont en Bahnschrift, livrée avec Windows. Un clic ouvre le détail à droite : le message, les tests, les fichiers, les images et les conversations liées. Échap le ferme. Mêmes gestes, et rien n'est dessiné en arrière-plan. Chaque mode se souvient de son thème. Le choix est gardé dans `taches.json`, et la barre de titre de l'app suit. Pour essayer sans rien enregistrer : `?demo&theme=taverne`, ou un autre nom de `THEMES`.

Un thème Fun est un « habit » : une entrée de `HABITS`, avec ses dessins, ses couleurs et ses tenues. Ce qu'il ne définit pas vient de Geek (`dessin.js`). Taverne, Station, Jardin, Île, Usine, Labo et Planque partagent la charpente de `habits.js` (pièce, bureaux, canapé, lit, cuisine), et n'apportent que leurs matières et leurs détails. `animer`, appelé dans `decor`, ajoute au décor un élément qui bouge. `neons.js` leur donne le style de Geek : dans `DA`, chaque univers a sa gamme de couleurs, ses deux néons, ses coiffes et son enseigne. Toutes les matières passent dans cette gamme au moment du dessin (`ton`, dans `dessin.js`), sauf les néons, les écrans et les flammes. `neons.css` met la page aux mêmes couleurs. Le mode Jeu n'est pas concerné. Le début de `habits.js` dit ce qu'il faut toucher pour en ajouter un. Le jaune reste réservé aux agents qui t'attendent. Un nouveau meuble dans `dessin.js` doit avoir son équivalent dans chaque thème.

Dans Taverne, Station, Jardin, Île, Usine, Labo et Planque, l'activité de l'agent choisit son établi. Pour du code : le bois à fendre, une coupole à monter, un bonsaï, un château de sable, un mécanisme, une molécule, un plant. Pour une commande : la forge, un moteur de fusée, un tambour, des noix de coco, une presse, un ballon sur le feu, des sachets à sceller. Lire, chercher sur Internet, réfléchir et diriger d'autres agents ont aussi le leur. Souvent, l'ouvrage grandit avec l'avancement. Le liseré au pied de l'établi est à la couleur du projet. `gens.js` dessine les visages et assemble l'établi (`etabli`) et les bras (`manie`) ; chaque thème donne ses dessins dans `POSTES` et, sauf Station, `GESTES`.

## Mode Jeu

Le mode Jeu ouvre directement la Vallée. Comme en mode Fun, tu vois les agents de tous tes projets en même temps, y compris les sous-agents. Chaque projet a sa terre, son château et ses quêtes. Taverne reste un thème du mode Fun.

Tout ce que montre et permet la pièce du mode Fun marche aussi ici, avec le même code :

- **Les mêmes projets.** Un projet a son château tant qu'un agent y travaille, y attend, ou s'est arrêté depuis moins de cinq minutes (`projetsPresents`, dans `bureau.js`). Ensuite le château quitte la carte. Ses pierres, son XP et ses bâtiments restent, et le projet se choisit toujours dans le bandeau. S'il lui reste des coffres, ils attendent dans une clairière à part, « Coffres ».
- **Les mêmes clics.** Un clic sur un agent le met en tête de la liste et ouvre sa fenêtre. Un double-clic l'ouvre dans son app. Un clic à côté ne choisit plus personne. Au survol, sa bulle s'affiche en entier.
- **Les mêmes repères.** L'IA, l'avancement, le CPU, le GPU, les gros logiciels, la conversation trop longue, les traits entre conversations liées, le feu, le gardien, les boules de papier et l'horloge.

Une nouveauté de la pièce doit donc arriver aussi dans la Vallée : `acteurJeu` et `bullesVallee` (`jeu.js`) présentent ses agents aux fonctions de `bureau.js`.

Fais glisser la carte avec le bouton gauche ou central. La molette zoome sur le pointeur, les touches + et − sur le centre. Double-clique dans le vide ou appuie sur 0 pour retrouver la vue d’ensemble.

### Quêtes et progression

Chaque projet possède son village. « Nouvelle quête » ouvre la création habituelle d’une tâche. Le panneau « Quêtes » présente les résultats à tester et les étapes en cours. Clique sur la quête sous les ressources pour retrouver sa fiche. Le travail de l’agent remplit les réserves. Seule ta validation fait évoluer la place du village.

Teste le résultat puis clique sur « Valider après essai » dans le bilan. La fiche estime automatiquement l’ampleur du travail. Une quête rapporte 100 XP, un coffre et un chantier. La récompense double à partir de trois étapes distinctes terminées ou de trois fichiers modifiés. Elle triple si les contrôles repérés sont tous réussis et à jour, avec au moins six étapes, six fichiers ou trois de chaque. À défaut d’indices, la récompense de base s’applique. Le temps passé et les relances ne rapportent rien de plus. Même une grosse mission compte pour une seule validation du jour. Les questions, les blocages, les essais, les sous-agents et le simple retrait d’une tâche ne donnent pas d’XP. Un résultat validé compte une seule fois, même dans un autre mode ou après une relance. Les anciennes validations ne sont pas recréditées. Le registre local conserve le projet, le jour, l’état et la prime fixée à la première validation, séparément des stocks. Les résultats déjà enregistrés sans prime gardent leur valeur de 100 XP.

Dès 100 XP, le hameau devient village et reçoit une fontaine. À 300, 600 et 1 000 XP, le bourg, la cité puis le royaume embellissent le monument. L’objectif du jour est une validation, sans pénalité en cas de pause. Annuler une validation retire ses XP et réduit les chantiers disponibles. Les coffres et les constructions réalisées restent acquis. Revalider le même résultat rétablit le score sans offrir de nouveaux coffres.

Choisis le projet à gérer dans le bandeau, ou clique sur son château ou un de ses agents. Les agents des autres projets restent visibles et la caméra garde sa position. Le bandeau indique l’XP, les stocks et les chantiers du projet choisi. La place autour du feu montre ses bâtiments, ses améliorations et son monument. Clique sur un bâtiment ou sur « Construire » pour ouvrir les travaux. La touche Espace ouvre aussi ce panneau.

La récolte automatique est activée au départ. En bas de la carte, désactive « Récolte auto » pour mettre les gains du village en réserve. « Récolter » verse le tout dans le stock, tout comme la réactivation du mode automatique. Le choix et la réserve sont conservés par projet, même après fermeture.

Chaque étape terminée produit des ressources pour son projet. Les villages déjà créés continuent à produire dans les autres modes lorsque l’application relève une étape terminée. Le bûcheron produit du bois en écrivant du code, le forgeron du fer en lançant des commandes, le copiste du savoir en lisant, le pêcheur des vivres en cherchant sur Internet et le crieur de l’influence en coordonnant les agents. Sans liste d’étapes, une mission peut toujours donner un coffre. Quand un résultat marqué « Validé par toi » est relevé, ses coffres rapportent les cinq ressources une seule fois. La tâche reste dans la liste de travail.

« Construire » indique les chantiers disponibles. Chaque construction ou amélioration consomme un chantier et les ressources indiquées. Les bâtiments acquis avant les quêtes sont conservés. Tu peux améliorer deux fois le château, l’auberge et les ateliers. Le château augmente le contenu des coffres. L’auberge augmente la production de vivres et d’influence. Les ateliers augmentent celle de bois, de fer et de savoir. Le troc échange deux unités contre une d’une autre sorte. Les anciens lots en attente sont crédités automatiquement à la reprise. Les stocks et les bâtiments sont enregistrés séparément par projet dans `taches.json` sous `villages`.

Les six améliorations ouvrent le quartier des artisans au sud du feu. « Construire » propose alors le moulin, puis le laboratoire, puis l’observatoire. Le meunier fournit du bois et des vivres toutes les deux nouvelles étapes, l’alchimiste du fer et du savoir toutes les trois, l’astronome de l’influence toutes les quatre. Leurs compteurs sont conservés à la fermeture. Chaque rang supplémentaire multiplie le rendement de base par le nouveau rang. Le coût augmente dans la même proportion. Les bâtiments s’ornent au rang 2, puis le rang et la production continuent de progresser jusqu’à 1 000 000.

Pour tester dans la fenêtre Windows après fabrication, lance `"Open Space.exe" --demo-village`. Les agents sont fictifs et la progression est enregistrée dans un profil de démonstration temporaire distinct. Avec `--demo-quartier` à la place de `--demo-village`, Valbois commence avec le moulin et des réserves dans un autre profil. Ajoute `--essai-jetable` pour faire un essai sans reprendre de sauvegarde. Trois résultats fictifs permettent de tester le zoom, le panneau des quêtes et la récolte. Seules les étapes des agents avancent automatiquement dans la démo. La validation reste manuelle.

### Explorer la Vallée

Clique directement sur un château ou le panneau des missions pour ouvrir sa fiche. Un agent ou un coffre s'ouvre comme en mode Fun. E ouvre le panneau des missions. Échap ferme la fiche.

- Chaque projet a sa terre et son château. Chaque agent au travail y affronte un monstre : ses cœurs sont les étapes qu'il lui reste, s'il tient une liste.
- Une étape finie laisse une pierre. Clique dessus pour la ramasser, faire grandir le château et monter de niveau.
- Un « ! » marque un agent qui t'attend ou en panne. S'il est hors de l'écran, clique sur sa flèche au bord pour le retrouver. Un travail fini devient un coffre à relire.
- Au village, le panneau ouvre la création d’une quête, et les agents en pause sont autour du feu. Celui qui attend son équipe ou une suite reste sur sa terre, une tasse à la main.

Quand tu traites un travail fini, dans sa fenêtre ou dans la liste, son coffre donne trois pierres, une seule fois. Cette progression en pierres reste distincte de l’XP des quêtes validées.

Les pierres et les coffres ouverts sont gardés dans `taches.json` (clé `jeu`, geste `jeu`, `lire_jeu` dans `moteur/src/suivi.rs`). `jeu.js` dessine la carte ; `bureau.js` l'appelle à chaque relevé (`jouer`), à chaque image (`imageJeu`) et au changement de mode (`entrerJeu`). Pour l’essayer sans rien enregistrer, ouvre `?demo&theme=jeu` pour la vue d’ensemble ou `?demo=village&theme=jeu` pour les trois quêtes fictives.

## Où est quoi

Les fichiers en `.rs` sont ceux du moteur, dans `moteur/`. Les autres sont ceux de la page.

- `moteur/src/` : lit les sessions de Claude, de Codex et d'Antigravity, mesure leur contexte, garde les réglages et sert la page.
- `moteur/socle/src/` : `js.rs` et `journal.rs`, les outils communs.
- `moteur/socle/src/antigravity.rs` : lit les conversations d'Antigravity et les traduit dans la forme de celles de Claude.
- `moteur/machine/src/travail.rs`, `lanceur.js` : nouvelle tâche, file d'attente, absence, suivi d'Unreal.
- `moteur/machine/src/depart.rs` : le programme de Codex, les agents lancés d'ici et leur arrêt.
- `moteur/machine/src/repondre.rs`, `repondre.js` : démarrer Codex, gérer ses accords, ses choix et les demandes de résumé.
- `moteur/src/fil.rs`, `fil.js`, `fil.css` : la fenêtre d'un agent : sa tâche et ses étapes.
- `accueil.js`, `apercus/` : l'accueil du premier lancement, et les images des thèmes.
- `moteur/machine/src/quota.rs` : les quotas de Claude et de Codex.
- `moteur/machine/src/logiciels.rs` : les gros logiciels reconnus, et leur activité.
- `moteur/fiche/src/medias.rs`, `medias.js` : les photos et vidéos des agents.
- `moteur/fiche/src/bilan.rs`, `bilan.js` : la fiche de fin de tâche.
- `moteur/fiche/src/changements.rs`, `changements.js` : les changements ligne à ligne, et les remarques.
- `moteur/fiche/src/relance.rs` : relancer un essai.
- `moteur/fiche/src/lire.rs`, `lire.js` : le dernier message entier d'un agent.
- `moteur/archives/src/git.rs`, `moteur/src/publications.rs`, `veille.js` : l'état de Git et les publications par projet.
- `moteur/src/versions.rs`, `livraison.rs`, `preparation.rs`, `versions.js` et `versions.css` suivent les PR et préparent les notes de la prochaine version.
- `onglets.js` : les blocs du haut.
- `avancement.js`, `historique.js`, `avancement.css` : « Projets », son historique et l'allure des étapes. Les tâches finies sont gardées par `retenir_faites`, dans `moteur/src/suivi.rs`.
- `moteur/archives/src/semaine.rs`, `semaine.js` : le journal de la semaine.
- `moteur/fiche/src/lieu.rs` : le projet d'une conversation ouverte sans dossier.
- `moteur/machine/src/conso.rs`, `mesure.rs` : la part de CPU et de GPU de chaque agent.
- `moteur/socle/src/attente.rs` : le travail qu'un agent attend après avoir rendu la main.
- `moteur/socle/src/annonces.rs` : ce que dit un message, et quand le notifier.
- `moteur/socle/src/cartes.rs`, `moteur/src/boites.rs` : les cartes à boutons de Claude et de Codex ; `moteur/socle/src/questions.rs` : leurs choix.
- `moteur/archives/src/recherche.rs`, `recherche.js` : l'index des conversations et la recherche.
- `moteur/archives/src/memoire.rs`, `memoire.js` : la vue mémoire, par projet. Lecture seule.
- `index.html`, `bureau.js`, `dessin.js` : la page et ses dessins.
- `chats.js` : les chats de Geek, Station, Usine, Labo et Planque, au choix dans les réglages. Le roux dort toujours ; les autres prennent les poses de `vieChat`. En ajouter un : une robe dans `CHATS`, et son nom dans `CHATS` de `moteur/src/suivi.rs`.
- `papier.js`, `moteur/src/paroles.rs` : les boules de papier, et qui parle à qui.
- `office.js` : les dessins du thème Office.
- `habits.js`, `habits.css` : la charpente commune des sept thèmes suivants, et leurs couleurs de page.
- `neons.js`, `neons.css` : le style de Geek dans les huit autres thèmes Fun.
- `gens.js` : les visages des villageois du mode Jeu, et ce qui sert à dessiner les établis.
- `taverne.js`, `station.js`, `jardin.js`, `ile.js`, `usine.js`, `labo.js`, `planque.js` : les dessins de chacun.
- `jeu.js` et `jeu.css` gèrent le mode Jeu. `village-jeu.js` pilote la gestion par projet, `village-gestion.js` les récompenses et les coûts. `village-batiments.js`, `village-metiers.js` et `village-quartier.js` dessinent les améliorations de la place et les ressources.
- `signaux.js` : les poses, les visages et les écrans de ceux qui t'attendent ou sont en panne, dans tous les thèmes.
- `actions.js` : le clic et le double-clic sur un agent de la pièce.
- `reglages.js`, `reglages.css` : la fenêtre des réglages.
- `serieux.js`, `serieux.css` : le mode Sérieux, et les couleurs de Light et de Dark.
- `moteur/reseau/src/maj.rs`, `maj.js`, `maj.css` : la mise à jour et la fenêtre « Nouveautés ».
- `NOUVEAUTES.md` : le numéro de version et les notes.
- `moteur/CONVENTIONS.md` : comment écrire, compiler et essayer le moteur.
- `app/Secours.cs` : débloque l'app toute seule.
- `app/moteur.mjs` : fabrique le moteur pour l'app, et rassemble ses licences.
- `app/publier.mjs` : fabrique et publie une version.
- `sons/` : les sons de notification, fabriqués par calcul pour l'app. `sons/fabriquer.mjs` refait les six modernes : Bulle, Verre, Pulse, Néon, Orbite, Déclic.
- `tests/` : les essais.
- `app/Programme.cs` : la fenêtre Windows et les notifications.
- `app/icone.html`, `app/icone.mjs` : le dessin de l'icône. `node app/icone.mjs` refait `icone.ico`.
- `app/apercus.mjs` : refait les aperçus des thèmes.

Dans l'app, le moteur ne répond qu'à sa fenêtre : elle seule a la clé, tirée au hasard à chaque ouverture. Lancé à la main sur le port 4848, il répond à tout programme de ce PC.

Les réglages restent dans `%LOCALAPPDATA%\LeBureau`, l'ancien nom de l'app. La variable `BUREAU_DONNEES` en donne un autre, pour essayer sans y toucher, même à côté de l'app ouverte. Avec `BUREAU_DISCRET=1` en plus, la fenêtre de cette copie s'ouvre hors de l'écran, sans prendre la main, sans notification ni son, préécoute comprise. L'essai de mise à jour choisit « Aucun » pour que l'ancienne version reste aussi silencieuse. `BUREAU_ANTIGRAVITY` donne un autre dossier d'Antigravity, pour les essais.

## Licence

Open Space est sous [licence MIT](LICENSE). L'app fabriquée contient aussi .NET, WebView2 et des bibliothèques Rust, chacun sous sa licence : les textes sont dans son dossier `licences`. Ceux de WebView2 sont dans `app/lib/`, les autres sont copiés pendant la fabrication.
