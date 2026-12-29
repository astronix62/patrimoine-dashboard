# Patrimoine · Fluidité et sessions

**Version de départ** 4d82b41. **Version applicative finale** da4d12e. Le repère local `validation-fluidite-1` ajoute le contrôle des temps et ce rapport, sans changement applicatif. La version est préparée pour validation avant toute fusion ou publication.

La vue d’ensemble est révélée explicitement après « Bon retour » ou « Bienvenue ». Les graphiques des pages visibles démarrent dès que les données et le cadre sont disponibles. Le simulateur tient dans les neuf formats de bureau demandés avec le scénario de référence. Deux limites restent à vérifier sur matériel réel, la cadence du moteur WebKit et le rendu dans Opera GX.

## 0 · Point de départ

Branche locale `fluidite-sessions-4d82b41`, point de retour `restauration-4d82b41`. Au départ, HEAD, main distant et Pages correspondent à 4d82b41, avec index.html identique. Aucune modification locale préalable.

Sur trois connexions Chromium à 1366 × 768 avec le SDK et des réponses HTTP isolées, l’entrée CSS de la page active se termine derrière l’accueil. Les autres pages conservent leur animation dans ce scénario. Pas de preuve d’abonnement Supabase en double. Six instances après chargement, zéro après déconnexion, mais le sous-onglet Objectifs persiste. Les rendus différés de 40 ms donnent des largeurs non nulles après 58 à 76 ms sur les graphiques visibles testés. Le graphique d’objectifs finit à y=929, le résultat à 1007.

Points de contrôle dans index.html (authentification, rendu, navigation et simulation), desktop-auth.js (accueil), loading.js (lectures progressives), plots.js (Chart.js), workspace.js et CSS associés (viewport et mouvement).

## 1 · Rejouer l’entrée à la révélation de la session

L’accueil et les lectures démarrent en parallèle. Sortie interactive dès le fondu, entrée explicite du tableau, contrôles de génération sur les retours asynchrones et remise à zéro des panneaux, champs de simulation et animations. Suppression des attentes de chargement et du rappel différé, le rappel suit désormais les événements réels. Tests Chromium desktop-auth et session réussis, y compris interruption, inscription, récupération, réduction des animations, latence à 800 ms et bibliothèque graphique absente. Contrôles assets réussis.

## 2 · Unifier les transitions et leur interruption

Variables de mouvement partagées, cascade bornée, annulation à la navigation et à la réduction de mouvement. Fermeture des fenêtres liée à la fin effective de leur animation et protégée contre une réouverture. Les listes natives gardent le comportement du système. Tests motion et signature Chromium réussis, y compris réouverture immédiate, navigation, clavier, bureau et deux modes mobiles.

## 3 · Dessiner dans les conteneurs prêts

Suppression du rendu différé. Chart.js est appelé dans la navigation une fois la page active, ou par ResizeObserver si le cadre est momentanément sans taille. Arrêt des tracés masqués, conservation des modèles, libération à la déconnexion, regroupement des redimensionnements et protection du premier tracé contre les mises à jour secondaires identiques. Chromium a vérifié cinq sessions distinctes et les sept pages sans rechargement. À chaque passage, 13 instances distinctes après le parcours, 0 après la sortie. Largeur et hauteur positives au retour de showPage sur chaque graphique visible. Contrôle du chargement interrompu, de la restauration et d’un conteneur temporairement masqué. Suites stabilisation et thèmes réussies.

## 4 · Adapter le simulateur au cadre disponible

Deux colonnes suivant la largeur du contenu, hauteur flexible issue du viewport, du bandeau et de l’en-tête mesurés. Graphique de 230 px minimum dans cette disposition. Les petits cadres repassent en sections dans le flux. Sélection et contribution préservées sur actualisation secondaire. Le pas de la contribution passe de dix à une unité pour que le montant affiché soit réellement simulé. Formules intactes. Tests Chromium et WebKit sur 11 dimensions, trois échelles et deux états du bandeau. À 1366 × 768 le tracé finit à 656 et le résultat à 740.

## 5 · Vérifier les pages et fenêtres, corriger les espaces résiduels

Sept pages et 23 fenêtres ouvertes sans soumission. À 1093 × 614 la page Paramètres dépassait de 3 px. Les lignes sont adaptées aux fenêtres courtes et la transition redondante des onglets a été retirée. La projection classique utilise aussi les deux colonnes lorsque son contenu tient en largeur. À 1024 × 600, le dernier contrôle ciblé confirme la suppression des 2 px superflus. Les pages longues restent défilables. Santé financière ne présente pas de défilement résiduel avec la fixture. Purge en mémoire des aperçus CSV, champs de relevés et listes de comptes au changement de session. Vérification du premier défilement et du clavier par workspace.

## 6 · Non-régression et validation

Les réponses réseau des comptes, y compris les routes de l’authentification, ont été interceptées par Playwright. Les montants, noms et adresses affichés sont fictifs. L’essai des écritures SQL a utilisé une instance PostgreSQL éphémère. Le branchement de production reste inchangé. Aucun envoi vers Supabase, aucune migration, aucune modification des règles d’accès ni des formules de projection ou de score.

Plusieurs cas supplémentaires sont apparus en validation WebKit. L’alerte persistante après un conflit de solde pouvait temporairement rester invisible après rechargement, malgré le blocage correct des écritures et le statut partiel conservé. Le mode de mouvement réduit appliquait une durée de transition à tous les éléments, même pour la visibilité. Les transitions y sont maintenant désactivées. Un graphique dont le parent retrouvait une taille pouvait déclencher une alerte de boucle ResizeObserver. Seul ce cas reporte le montage au prochain cadre, hors de la notification de taille, avec annulation si la page ou la session change. Les mesures de la barre de session sont aussi regroupées hors de la notification. À 125 %, WebKit étendait la largeur défilable jusqu’au dernier caractère d’un nom long. Le sélecteur gère désormais ce retour à la ligne et le nom complet est repris dans le récapitulatif. À la première ouverture le simulateur choisit l’objectif principal s’il existe, puis respecte la sélection manuelle.

### Mouvement et rendu

Les variables CSS de Signature sont déclinées pour le bureau dans `workspace.css`. Le pilote Web Animations dans `workspace.js` lit ces variables, annule la séquence précédente et intervient sur l’opacité et la translation des composants visibles. Aucune capture de l’ancien contenu financier n’est conservée pour effectuer une transition. Les sorties de fenêtres et de notifications utilisent la fin réelle du mouvement. Le passage à la préférence système de mouvement réduit annule aussi les animations JavaScript.

| Usage | Durée prévue | Choix |
|---|---:|---|
| Bouton, survol, onglet sélectionné | 190 à 230 ms | Réponse brève, changement de couleur progressif |
| Carte ou sous-onglet | 420 ms | Translation de 8 px pour les cartes, par pas de 45 ms limités à quatre décalages |
| Navigation | 540 ms | Fondu de la page, géométrie stable |
| Sortie de l’accueil et entrée du tableau | 480 et 820 ms en parallèle | L’interface devient interactive dès le début du fondu de sortie |
| Fenêtre | 420 ms en entrée et 350 ms en sortie | Réouverture protégée contre une fermeture obsolète |
| Premier tracé de bureau | 940 ms | Chart.js, easeOutQuart. Les modifications de données sur une instance existante sont immédiates |

Courbes de Bézier utilisées pour l’entrée `(.22,1,.36,1)`, les changements d’état `(.65,0,.35,1)` et la sortie `(.4,0,1,1)`. Les temps de lecture du succès et du message d’accueil sont indépendants du chargement. Les listes déroulantes natives conservent le comportement et les raccourcis du navigateur.

### Mesures et contrôles

- `cycles.cjs` enchaîne cinq identités dans le même document, interrompt un sixième chargement, reconnecte avant la réponse obsolète, restaure une session et vérifie le mode anonyme. Chromium compte les écouteurs sur window, document, l’application, le formulaire de connexion et le bouton de déconnexion après chaque cycle. Les cinq séries restent identiques, avec respectivement 23, 9, 1, 1 et 1 écouteurs. Le test vérifie aussi le nombre de lectures de comptes et la disparition des aperçus de relevés et CSV.
- `motion.cjs` examine les animations du navigateur, les étapes réelles d’un tracé, la fermeture interrompue, la reprise, la barre latérale, les notifications et la réduction du mouvement en direct. Les durées programmées et les temps muraux sont distincts. Le temps de livraison des événements varie selon la charge de la machine.
- `geometry.cjs` et `workspace.cjs` contrôlent les sept rubriques, les cadres de 23 fenêtres, la santé financière, les en-têtes, la molette, le clavier et la possibilité de défiler. Les fenêtres sont ouvertes sans valider d’action destructive. Un tableau long ou les réglages sur une petite hauteur peuvent légitimement défiler.
- `simulator.cjs` combine onze dimensions, deux états du bandeau et trois échelles. Les neuf formats demandés et deux tailles intermédiaires sont repris à chaque échelle. Vérifications de la taille utile, du débordement, des montants, de la persistance des saisies, du nom long, de l’échéance et de l’absence d’objectif. Le zoom est reproduit par dimensions CSS et densité. En complément, `zoom.cjs` contrôle les trois niveaux dans des profils Chromium temporaires avec le zoom natif.
- `desktop-auth.cjs`, `session.cjs`, `stabilisation.cjs` et `atomic.cjs` couvrent notamment création et retour, récupération, lectures lentes ou partielles, panne de Chart.js, nouvelle tentative, écritures concurrentes, blocage après conflit, isolation des lignes et annulation de lot.
- `signature.cjs`, `themes.cjs` et `iphone-v2.cjs` contrôlent les réglages, les thèmes prédéfinis et personnalisés, la navigation tactile, les graphiques, les comptes, les transactions, l’historique, les objectifs, les devises et le CSV. `assets.cjs` vérifie les scripts, les 75 symboles et les liens des notifications.

#### Simulateur dans Chromium, bandeau affiché, zoom 100 %

Mesures en pixels CSS depuis le haut du viewport sur le scénario « Projet », avec un versement de 131 par mois. Le test a recalculé indépendamment le capital final à 60 mois pour le comparer au dernier point tracé.

| Viewport | Tracé, largeur × hauteur | Bas du tracé | Fin du résultat |
|---|---:|---:|---:|
| 1024 × 600 | 420 × 237 | 492 | 576 |
| 1280 × 650 | 673 × 306 | 562 | 626 |
| 1366 × 768 | 725 × 374 | 656 | 740 |
| 1440 × 760 | 774 × 363 | 647 | 732 |
| 1440 × 900 | 771 × 491 | 784 | 870 |
| 1536 × 864 | 823 × 448 | 744 | 832 |
| 1700 × 850 | 921 × 427 | 726 | 818 |
| 1920 × 1080 | 1077 × 606 | 944 | 1041 |
| 2560 × 1440 | 1710 × 950 | 1297 | 1399 |

À partir de 1366 × 768, le zoom natif à 80 %, 100 % et 125 % donne respectivement 1707 × 960, 1366 × 768 et 1093 × 614 utiles. La fin du résultat se trouve à 925, 740 et 590 px. À 819 × 480 utiles la présentation repasse en sections et conserve la hauteur du tracé avec défilement vertical.

### Durées observées et limites des essais

Les 12 suites Chromium et les 9 suites WebKit prévues pour ces moteurs, ainsi que les contrôles statiques et PostgreSQL, ont abouti. Les mesures ci-dessous sont celles d’un passage local et incluent la livraison des événements. Le dernier point de la courbe Évolution est échantillonné après chaque dessin. Le nombre de positions distinctes décrit cette courbe, pas la cadence de tout l’écran.

| Moteur | Accueil vers tableau, ms | Page, ms | Ouverture, ms | Fermeture, ms | Positions du point |
|---|---:|---:|---:|---:|---|
| Chromium | 835 | 550 | 459 | 358 | 41 sur 905 ms |
| WebKit WPE | 1663 | 719 | 615 | 433 | 2 sur 1669 ms |
| WebKit WPE, rendu CPU Skia forcé en test | 833 | 586 | 513 | 362 | 4 sur 956 ms |

Le premier test de tracé interrompait lui-même la courbe à la fin de la transition de page. La nouvelle mesure attend la fin de Chart.js indépendamment de cette transition et vérifie toujours plusieurs positions. Le test d’interruption volontaire demeure dans les changements rapides de page. La cadence sur WebKit Linux sans écran est très inférieure à celle obtenue sur Chromium. Le tracé se termine et les données restent accessibles. La régularité visuelle sur Safari ou Opera GX reste à confirmer sur les appareils concernés.

### Matrice de conformité

Les mentions « Validé » se rapportent aux scénarios exécutés. Une vérification spécifique à Opera GX ou à un appareil physique est distinguée de ces essais.

| Exigence | Implémentation | Test réalisé | Résultat |
|---|---|---|---|
| Animation après « Bon retour » | Entrée déclenchée à la révélation de la vue | Opacité réelle, vidéo et animation dashboard dans motion | Validé |
| Animation après chaque reconnexion | Séquence annulable par génération | Cinq entrées successives dans le même document | Validé |
| Graphiques après plusieurs reconnexions | Dessin immédiat ou observation du cadre, destruction à la sortie | Cinq parcours, 13 instances distinctes puis zéro par cycle, masquage et réouverture | Validé |
| Transitions entre pages | Appel sur changement de rubrique uniquement | Sept pages après chaque reconnexion et retour par historique | Validé |
| Animations d’apparition | Cartes, sections, fenêtres, notification et tracé | Mesure des quatre décalages et de la progression visuelle | Validé |
| Animations de disparition | Fondu d’accueil, repli de la colonne, fermeture et notification | Fin effective, réouverture immédiate et contrôle des états inert | Validé |
| Courbes non linéaires | Courbes partagées et interpolation Chart.js | Lecture des effets et styles réellement appliqués | Validé |
| Durées cohérentes et légèrement plus tranquilles | Durées distinctes suivant le composant | Chronométrage dans deux moteurs. Tracé peu fluide dans WebKit WPE sur cet hôte | Partiellement validé |
| Navigation rapide sans blocage | Annulation des effets précédents, aucun délai de navigation | Changements successifs dans un même tour, page finale opaque et interactive | Validé |
| Simulateur d’objectifs réorganisé | Paramètres et résultats regroupés selon la largeur | Sélection, saisie, rendement, durée, échéance, nom long et absence de cible | Validé |
| Graphique du simulateur correctement visible | Colonne flexible et hauteur minimale | Mesures du canevas et du résultat aux neuf tailles cibles, captures | Validé |
| Absence de chevauchement | Grilles adaptatives et défilement du document | Rectangles des éléments, largeur des pages et fenêtres, contrôle visuel des captures | Validé |
| Adaptation au viewport réel | En-tête et bandeau mesurés, conteneur de contenu | Redimensionnement et zoom Chromium natif, WebKit aux échelles équivalentes. Opera GX indisponible | Partiellement validé |
| Audit transversal effectué | Retouches ciblées des réglages et de la projection | Sept pages, 23 fenêtres, défilement initial, clavier et Santé financière | Validé |
| Préservation des thèmes | Palette et éditeur existants conservés, redessin coordonné | Signature, platine, nuit, ivoire et palette personnalisée, restauration et isolation | Validé |
| Préservation des données | Aucun changement de schéma, de formule ni de chemin d’écriture | Identités simulées, réponses tardives, conflits, test PostgreSQL isolé | Validé |
| Absence de régression mobile connue | Styles du simulateur conditionnés à l’espace, navigation tactile conservée | Émulation Android, iPhone classique et V2 sur Chromium, contrôles mobiles WebKit | Validé |
| Respect du périmètre artistique | Identité Signature et pages métier conservées | Inspection du diff et des captures. Aucune refonte de Comptes ou Analyse | Validé |

### Fichiers et reprise

| Domaine | Fichiers |
|---|---|
| Cycle de session, rendu et simulation | `index.html`, `desktop-auth.js`, `plots.js` |
| Mesures, transitions et réglages | `workspace.js`, `workspace.css`, `settings.js`, `settings.css` |
| Contrôles | `tests/cycles.cjs`, `tests/motion.cjs`, `tests/geometry.cjs`, `tests/simulator.cjs`, `tests/zoom.cjs` et extension du serveur simulé dans `tests/session.cjs` |
| Journal de travail | `FLUIDITE.md` |

La version de validation est locale. La branche de production et le site publié restent inchangés. Pour reprendre à partir du dépôt de travail, utiliser `git switch fluidite-sessions-4d82b41`. Pour comparer, utiliser `git diff restauration-4d82b41..validation-fluidite-1`. Les contrôles utilisent un serveur HTTP statique en boucle locale et Playwright. Exécuter les suites depuis la racine avec `TEST_ORIGIN` pointant sur ce serveur. Les tests à deux moteurs prennent `TEST_ENGINE=chromium` ou `TEST_ENGINE=webkit`. Le test de zoom utilise Chromium complet et le test SQL utilise PGlite. Aucune de ces dépendances n’est nécessaire au site.

**Retour arrière.** Avant fusion, il suffit de laisser la branche de production en place. Pour examiner l’ancienne version sans toucher aux travaux en cours, créer un répertoire séparé avec `git worktree add --detach ../patrimoine-reference restauration-4d82b41`. Après une éventuelle intégration, annuler uniquement les commits de cette livraison avec `git revert` sur une branche dédiée, contrôler le diff, rejouer les tests et déployer par la procédure habituelle. Aucun retour SQL à effectuer.

**Limites.** La validation locale couvre Chromium et WebKit. Opera GX et les appareils iOS et Android physiques n’étaient pas fournis. Le parcours de connexion et la reprise utilisent le SDK avec des réponses de test, sans service Supabase de production. Les chronométrages sur machine partagée ne garantissent pas une cadence d’affichage sur tout matériel. La vidéo est une capture réelle de navigateur, silencieuse, sur données fictives. Les mécanismes de sauvegarde et le choix existant de ne pas activer les procédures SQL expérimentales restent inchangés.

**Décision de livraison.** Candidat prêt pour validation utilisateur. Aucun envoi de branche, aucune fusion, aucune publication. Le point de contrôle restant avant publication est l’examen du résultat par l’utilisateur, idéalement avec son propre Opera GX.
