# Fluidité et sessions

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
