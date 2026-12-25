# Patrimoine Dashboard · Stabilisation

## Livraison

- Version de départ et publication contrôlées avant intervention · `2a317c503f1cedc9017a715b802f63f9e48bfa47`, identique au dépôt distant et au fichier HTML servi par GitHub Pages.
- Point de restauration local `restauration-2a317c5`, branche de travail `stabilisation-2a317c5`. Version applicative préparée pour publication · `4ba051c`. Le dernier commit documentaire porte le rapport.
- Hébergement inchangé sur [GitHub Pages](https://astronix62.github.io/patrimoine-dashboard/). L’application reste statique et les bibliothèques nécessaires au démarrage sont livrées sur la même origine.
- Le contrôle de publication compare l’identifiant du build Pages et les octets des ressources servies à ceux du dépôt. Le bilan joint à la livraison indique le résultat. Aucun script SQL exécuté en production.

## Diagnostic et performances

L’ancienne lecture commune attendait les sondes de colonnes et des sources secondaires. Un refus simulé sur `indicators` suffisait à priver l’écran de comptes déjà reçus. Une indisponibilité de Chart.js produisait trois erreurs JavaScript et empêchait aussi le calcul du score. Les deux symptômes sont reproductibles séparément. La durée réelle signalée de cinq minutes n’a pas été reproduite et sa cause exacte reste inconnue.

Dix lectures initiales indépendantes remplacent quatorze lectures, dont trois sondes et la lecture d’indicateurs déjà calculables. Une réponse valide alimentant les comptes suffit à rendre le total. La vue Santé attend les éléments de calcul. Préférences et historique secondaire arrivent indépendamment. Les liens compte–objectif sont résolus en mémoire à la lecture. Il n’y a plus de réécriture automatique des rattachements à la connexion.

Les requêtes paginées sont ordonnées et comptées, par tranches de 500 au plus. Les limites inférieures annoncées par le serveur sont prises en compte. Les lectures simultanées d’une même table partagent une promesse. Une tentative dure au plus 6,5 s ou 15 s pour les mouvements. Une seconde tentative est possible pour les échecs transitoires. Un échec permanent laisse un bouton de relance par source. Un changement de session annule les lectures et invalide les réponses en retard.

### Mesures reproductibles

Chromium local, SDK Supabase réel, réponses HTTP de test interceptées, jeu de trois comptes, cinq relevés, une transaction, un objectif. Une observation par latence ajoutée à chaque lecture. Temps en millisecondes depuis la disponibilité de la session, hors saisie et animation d’accueil. Le premier total est observé dans le DOM. La fin est celle du parcours initial avant correction et de toutes les lectures avec rendu de leur état après correction. Les ressources statiques sont locales. Ces mesures n’estiment ni la latence du serveur réel ni le délai jusqu’à la dernière image d’une animation.

| Latence injectée | Premier total avant | Après | Fin avant | Après |
|---|---:|---:|---:|---:|
| 50 ms | 390 | 385 | 508 | 437 |
| 250 ms | 888 | 629 | 1 154 | 699 |
| 800 ms | 2 543 | 1 112 | 3 364 | 1 249 |

Dans ces essais isolés, les cibles de 2 s pour le premier total, 3 s pour les données principales et 5 s pour l’ensemble sont atteintes. La pagination volumineuse, les autres tâches du navigateur, les autorisations et le réseau réel peuvent modifier ces durées. Aucune valeur personnelle ou donnée de connexion n’est journalisée par l’instrumentation.

## Matrice de conformité

Les contrôles locaux combinent le parcours d’authentification avec SDK et réponses HTTP isolées, des tests d’interactions avec doubles de test et une base PostgreSQL éphémère. « Validé » se rapporte au périmètre indiqué dans la dernière colonne.

| Attendu | État initial / anomalie | Livraison et résultat local | Vérification |
|---|---|---|---|
| Connexion, inscription et déconnexion | Présentes, chargement couplé à la disponibilité de sources annexes | Validé, retour à l’écran de connexion sur ordinateur, bienvenue initiale et retour distincts | desktop-auth, session |
| Restauration, démo et changement d’utilisateur | Présents, risque de réponses périmées | Validé, invalidation des réponses, nettoyage des vues, isolation de l’apparence | stabilisation, themes, workspace |
| Récupération du mot de passe | Envoi possible, formulaire final manquant | Ajout du nouveau mot de passe et de la confirmation, déconnexion locale ensuite | desktop-auth, événement du lien simulé |
| Paramètres et profil | Présents, valeurs par défaut ambiguës | Données manquantes distinguées, champs protégés, brouillons et file de sauvegarde conservés | signature, workspace, stabilisation |
| Notifications | Présentes, erreur pouvant perturber le parcours | Lecture indépendante et relance ciblée, bascules contrôlées | assets, iphone-v2, stabilisation. Livraison push réelle non testée |
| Comptes, soldes et catégories personnalisées | Présents, répartition incomplète dans Analyse | Totaux et répartition dynamique, contrôles de concurrence sur solde | iphone-v2, stabilisation |
| Mouvements, changements de compte et import CSV | Écritures séparées | Verrou de saisie, contrôle des valeurs antérieures, alerte persistante, relecture proposée. Atomicité réservée à la RPC préparée | iphone-v2, stabilisation, atomic |
| Virements | Catégorie de mouvements, sans paire atomique dédiée | Fonctionnement conservé, catégorie identifiée exclue des nouveaux calculs de flux. Pas de second mouvement inventé | Audit du modèle, lot sur base isolée |
| Historique, export et objectifs | Relevés par mois et liens de comptes existants | Tri, contrôle des doublons, insertion distincte du remplacement confirmé, libellés CSV protégés, liens locaux conservés | iphone-v2, stabilisation, contrôle du code d’export |
| Projection et simulation d’objectif | Durée implicite de 60 mois, dernier point parfois absent | Horizon modifiable si date absente, affichage distinct du capital, des apports et intérêts. Échéance de 35 mois testée | stabilisation, themes, iphone-v2 |
| Simulateur de dépenses | Références historiques présentées comme épargne | Limites et hypothèses précisées, dont l’âge de 30 ans quand il est inconnu. Saisie protégée pendant le chargement | Audit du calcul et contrôles d’interface |
| Diagnostic de santé | Une panne graphique empêchait le score | Note et pondérations conservées, explication des hypothèses et du revenu absent, zéro neutre | workspace, 15 combinaisons de situation et d’horizon |
| Navigation, logo, défilement, modales | Présents, désynchronisation de hauteur observée sur WebKit | Mesure du viewport actualisée au redimensionnement. Contrôles clavier, historique, widgets et préférence de mouvement réduit | signature, workspace, themes |
| États vides, données partielles et actions sensibles | Absence et erreur confondues | États séparés, garde de session, blocage des écritures dépendantes, confirmation par saisie conservée | stabilisation, signature. Aucune suppression de compte réel |
| Thèmes, graphiques et persistance | Fondations Signature seules | Signature, Platinum, Midnight, Ivory, éditeur à 12 couleurs avec prévisualisation, validation, contraste, annulation et restauration | themes sur les sept rubriques et les deux interfaces iPhone |

Les exigences vérifiables proviennent du dépôt, de la mission et de l’historique accessible. Une capture ou une ancienne consigne absente ne peut pas faire l’objet d’une comparaison pixel par pixel.

## Interprétation financière retenue

- Le patrimoine net est la somme signée des soldes. Le cercle de répartition porte sur les soldes positifs et le précise en présence de soldes négatifs. Les comptes personnalisés participent au total et aux ventilations. Une devise modifie l’affichage, sans conversion de change.
- Les moyennes portent sur douze intervalles disponibles au maximum. Pour +1 000, −500, +1 500, 0, on obtient 1 250 de hausse moyenne et 500 de variation moyenne. Ces observations peuvent inclure des variations de valorisation. Les données manquantes ne créent pas de mois à zéro. Le ratio historique est désormais appelé « Hausses / revenu ». La valeur arrondie historique du barème est conservée.
- Le solde moyen des flux saisis utilise les mois renseignés sur les six derniers mois calendaires, mois courant inclus, hors catégorie Virement. Les flux non classés et les écritures absentes limitent cette approximation. L’application ne déduit aucune épargne réelle ou plus-value certaine de ces valeurs.
- Le score conserve les seuils et la normalisation existants. Sans revenu positif, le facteur hausses / revenu utilise 50/100 par défaut. Avec revenu et moins de deux relevés, l’ancienne formule attribue zéro à la hausse, signalé comme provisoire. La régularité compte les périodes stables comme non décroissantes. Une variation de score nulle est affichée comme stable.
- Les montants non renseignés restent absents. Une combinaison déjà stockée identique aux préréglages historiques 2 200 / 20 000 / 1 800 déclenche une invitation à vérifier. Son origine ne peut être distinguée d’une vraie saisie identique. Aucun remplacement silencieux. La réinitialisation volontaire existante indique ces préréglages avant confirmation.
- Les scénarios capitalisent au taux annuel nominal divisé par douze, versements de fin de mois. Les coefficients historiques de taux et de versements sont conservés. Le résultat n’est pas garanti. Le simulateur d’objectif examine chaque mois même si seules certaines dates sont tracées.

## Rendu, thèmes et confidentialité

Les mini-courbes, diagrammes de répartition, courbe de patrimoine, classement des comptes, courbes par compte, histogrammes, répartition empilée, répartition Analyse et projections passent par un gestionnaire commun. Les instances sont mises à jour ou détruites proprement. Une erreur de tracé propose une relance locale. Le score, l’anneau d’objectif, les barres et l’historique du score en SVG restent indépendants de Chart.js. Les données manquantes et l’absence de bibliothèque ont des états distincts.

Signature continue d’utiliser les variables d’origine. Un thème différent définit les couleurs des surfaces, textes, graphiques, contrôles et états financiers. Les deux entrées de couleur restent synchronisées, les hexadécimaux invalides sont refusés. L’avertissement de contraste utilise les luminances relatives. Un choix personnalisé reste libre, sans certification WCAG de chaque combinaison.

La préférence est enregistrée par identifiant sur l’appareil. La synchronisation est facultative à l’application du thème via `auth.updateUser` et `user_metadata.patrimoine_appearance`, sans colonne ni table supplémentaire. Au retour, la préférence valide la plus récente l’emporte selon l’horodatage client. Un refus réseau laisse l’enregistrement local. Le thème est réinitialisé à Signature hors session pour garder les comptes séparés. Les métadonnées ne donnent aucun droit d’accès.

Les contrôles portent sur l’échappement des données textuelles, la validation des couleurs, les routes de notification, les conditions d’appartenance des lectures, les changements de session, les confirmations sensibles, les dépendances et la présence de secrets privilégiés. Aucune clé privilégiée ajoutée. Le service worker de notification ne met pas en cache les réponses financières. Les préférences, l’historique de score et les compléments historiques locaux préexistants restent sur l’appareil, séparés par compte. Le stockage navigateur ne remplace pas un chiffrement du poste. Les règles RLS, déclencheurs, droits, contraintes et redirections de production n’ont pas été inspectés.

## Migration facultative d’atomicité

Le client publié fonctionne avec le schéma existant, `useMovementRPC = false`. Un contrôle compare le solde d’origine au moment d’écrire. Les erreurs après insertion, les conflits et les résultats incertains réclament une relecture des comptes avant de poursuivre. Il n’y a pas de répétition automatique d’une écriture financière incertaine. Cette protection ne garantit pas une transaction distribuée entre les appels. Un appareil hors ligne ou deux appareils simultanés peuvent encore exiger une vérification manuelle.

La fonction proposée `database/movements.sql` couvre les lots, insertions, modifications, changements de compte et suppressions. Elle associe l’identifiant de requête à `auth.uid()`, utilise les droits de l’appelant et verrouille les comptes dans un ordre déterministe. Seuls les mouvements et les soldes sont dans son périmètre. Les liens d’objectifs restent dérivés à la lecture. Le registre de déduplication et ses règles RLS ont été testés sur un schéma synthétique.

1. Avant activation, reproduire le schéma réel sur un environnement jetable avec ses types, politiques et déclencheurs. Vérifier notamment qu’aucun déclencheur existant n’ajuste déjà les soldes.
2. Exécuter le SQL uniquement sur cet environnement isolé. Contrôler deux sessions concurrentes, les droits de deux propriétaires, un lot invalide, le rejeu, la compatibilité des anciens mouvements sans compte et les limites de lot.
3. Demander l’autorisation explicite de migration et d’activation en production. La publication des fichiers SQL ne les exécute pas.
4. Si elle est autorisée, déployer la migration vérifiée, puis le client activé dans une livraison séparée. Pour revenir en arrière, redéployer le client désactivé, attendre la fin des écritures et faire autoriser `database/rollback.sql`. Celui-ci révoque les droits et conserve le registre.

## Vérification réelle en lecture seule

Aucun compte de production n’a été utilisé. L’application ordinaire peut enregistrer un historique de score ou un état de notification. Une simple connexion en production n’est donc pas un test strictement passif.

1. Sur un poste autorisé, utiliser un profil isolé avec une session déjà valide et un compte de contrôle. Interdire le service worker et toute méthode autre que GET, HEAD et OPTIONS vers Supabase avant ouverture. Ne pas renouveler la session pendant ce contrôle. Ne jamais copier jetons, réponses métier ou en-têtes dans un rapport.
2. Depuis l’URL publiée, vérifier les ressources locales, chronométrer le total, les catégories de données et la fin des lectures. Relever uniquement les noms de tables, durées et codes HTTP. Contrôler séparément les refus, quotas et pages tronquées.
3. Comparer les montants visibles et les séries aux valeurs de référence sur le poste, sans captures personnelles. Parcourir les sept rubriques et vérifier l’absence de requête d’écriture autorisée. Fermer le profil de test.
4. Réserver l’envoi de courriels, le changement de mot de passe, les notifications réelles, les mutations et la concurrence à un environnement de recette distinct. La validation RLS complète demande le schéma et la configuration autorisés.

## Retour à la version précédente

Créer une branche depuis la révision publiée. Utiliser `git revert --no-commit 2a317c5..REVISION_PUBLIEE` en remplaçant le dernier identifiant, contrôler le diff, tester puis créer un commit de retour et le publier normalement. Ne pas réécrire l’historique. Aucun retour SQL n’est requis pour cette version.

## Fichiers et contrôles

| Zone | Fichiers |
|---|---|
| Application, authentification, rendu et chargement | `index.html`, `recovery.js`, `loading.js`, `plots.js` |
| Ergonomie, diagnostic et thèmes | `workspace.css`, `workspace.js`, `diagnostic.js`, `settings.js`, `appearance.css`, `appearance.js` |
| Intégrité et proposition SQL | `movements.js`, `database/movements.sql`, `database/rollback.sql` |
| Dépendances locales | `vendor/chart.umd-4.4.1.js`, `vendor/supabase-js-2.121.0.js` et leurs deux licences MIT. Fichiers comparés octet par octet aux distributions récupérées |
| Tests créés ou enrichis | `tests/assets.cjs`, `tests/desktop-auth.cjs`, `tests/iphone-v2.cjs`, `tests/signature.cjs`, `tests/workspace.cjs`, `tests/session.cjs`, `tests/stabilisation.cjs`, `tests/themes.cjs`, `tests/atomic.cjs` |
| Documentation | `STABILISATION.md` |

Les tests se reproduisent avec Node 24, Playwright 1.62.1 et un serveur statique lancé à la racine du dépôt. Les tests de base utilisent uniquement `@electric-sql/pglite@0.3.14`, installé hors de l’application. Les services externes d’authentification et de données sont remplacés ou interceptés. Pour les captures, définir `SHOTS` sur un dossier local avant d’exécuter `themes.cjs` et `workspace.cjs`.

```sh
# Dans un premier terminal
python3 -m http.server 8000 --bind 127.0.0.1
# Dans un second terminal avec les dépendances de test disponibles
export TEST_ORIGIN=http://127.0.0.1:8000
for suite in assets desktop-auth session atomic
do
  node "tests/$suite.cjs" || exit 1
done
for engine in chromium webkit
do
  for suite in iphone-v2 workspace signature stabilisation themes
  do
    TEST_ENGINE="$engine" node "tests/$suite.cjs" || exit 1
  done
done
```

### Résultats de la campagne

Les neuf suites ont réussi sur leur périmètre. Les tests de mise en page ont été rejoués dans les deux moteurs après la dernière correction de hauteur et de focus.

- Validation statique de la syntaxe, de 75 symboles d’icônes et du routage des notifications.
- Chromium et WebKit sous Linux, téléphones émulés. Affichage normal et après disparition du bandeau, contenu long, tableaux, dialogues, clavier, réduction des animations, zoom par largeur CSS de 80 à 200 % et facteur d’échelle visuel dans Chromium.
- Formats ordinateur de 1 024 × 768 à 2 560 × 1 440, dont 1 280 × 720, 1 366 × 768, 1 440 × 900, 1 868 × 952 et 1 920 × 1 080. Cas supplémentaire à 1 250 × 425 pour vérifier le défilement latéral au clavier. Mobile classique, iPhone V2, petit format 320 × 568, iPhone 12 à 390 × 844 et paysage à 844 × 390.
- Les contrôles ont révélé un débordement vertical de la projection en fenêtre basse, un contraste insuffisant sur l’avatar Ivory et une désynchronisation des mesures WebKit après redimensionnement. La taille des panneaux a été adaptée et la barre latérale observe la hauteur effectivement rendue. Les tests d’interaction attendent la fin de l’accueil et la réponse vide avant de juger les contrôles.
- Les cas couverts avec le véritable SDK incluent la session complète ou vide, les données partielles, une lecture lente, un refus puis une relance ciblée, une ancienne réponse après déconnexion, la pagination, les doublons, les montants invalides, une grande valeur et un solde négatif. L’indisponibilité de la bibliothèque, l’échec d’un seul graphique puis sa récupération et les doubles envois avec conflit de solde sont vérifiés séparément.
- Les vérifications SQL isolées contrôlent les droits par propriétaire, le rejeu, l’annulation du lot, le déplacement d’un mouvement, la suppression, la concurrence simulée par une version périmée et la révocation. Aucune base de production sollicitée par les tests.
- La comparaison visuelle utilise des données fictives, sans identité réelle. Elle ne constitue pas un essai sur iPhone physique ou Opera GX.

### Périmètre de la publication

La publication concerne le client GitHub Pages et ses ressources. L’activation de la RPC reste exclue de cette livraison. Seule une autorisation distincte permettrait d’intervenir sur la base de production. Les contrôles métiers locaux ne certifient pas les performances réseau, les politiques ni le fonctionnement du service d’envoi de courriels réel.
