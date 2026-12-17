# Scribis

## À venir
- Piste : historique des versions des notes du coffre sur Android
- Piste : lecture du texte en japonais dans le scanner
- Piste : ouverture rapide d'une note par son nom (Ctrl+P)
- Piste : liens entre notes [[Note]]
- Piste : export PDF avec en-tête et pied de page sur Android
- Piste : redimensionnement de la hauteur des lignes de tableau
- Piste : table des matières automatique et modèles de texte réutilisables
- Piste : autres fichiers de code et fichiers .log en mode source coloré

## 2.0.0 — 2026-12-17 — Nouveau logo en verre et onglets fiables
### Nouveautés
- Nouveau logo : le même S, posé sur un carré effet verre liquide (application, raccourcis Windows, icône Android, crédits)
- Crédits : logo du groupe Isara
- PC : quand le dernier fichier est fermé, Scribis reste sur l'écran principal avec un petit texte discret pour créer ou ouvrir un fichier (plus de retour à l'accueil)

### Correctifs
- PC : après avoir fermé d'un clic à côté la question « Enregistrer les modifications ? », plus aucun bouton ne répondait (onglets bloqués, croix des onglets, fermeture de la fenêtre) ; la question reçoit maintenant « Annuler »
- PC : une action qui échoue ou reste bloquée ne bloque plus les suivantes (changer d'onglet, fermer un onglet, menus)
- PC : la fermeture de la fenêtre n'attend plus les autres actions
- PC : après un aperçu PDF, l'export restait suspendu (erreur « destroy is not a function ») et bloquait tous les boutons ; l'aperçu se ferme désormais toujours proprement
- PC : la roue des paramètres n'ouvre plus aussi les crédits (seuls le logo et le nom les ouvrent)
- Crédits : le logo de Scribis n'a plus de cadre décalé autour

## 1.9.9 — 2026-12-16 — Crédits, accueil par espace et finitions mobiles
### Nouveautés
- Accueil : les fichiers récents sont rangés par espace, Public, Privé (notes du coffre ouvertes depuis le démarrage, jamais écrites sur le disque) et Partagé
- Un clic sur le logo ouvre une petite fenêtre de crédits : tous droits réservés à Samuel Strentz et Noémie Hudry, application du groupe Isara
- Paramètres : le thème se choisit dans une liste déroulante (Général, Sobres clairs, Sobres sombres)
- Répondre à un paragraphe : le bloc d'origine devient lui-même la citation et la réponse s'écrit juste dessous (plus de doublon)
- PC : une corbeille apparaît au survol d'une image pour la supprimer en un clic
- Android : un appui long sur une image propose de la supprimer (ou de modifier le dessin)
- Android : dans le menu de gauche, le logo, la synchro et les paramètres passent en bas
- Dictée vocale : la fenêtre s'affiche au centre de l'écran
- Dictée vocale : reconnaissance du téléphone utilisée quand elle existe, avec ponctuation et majuscules automatiques (Android 13 et plus), et commandes dites à voix haute comprises partout (« virgule », « point », « point d'interrogation », « à la ligne »…)
- GitHub : un script supprime automatiquement les anciens fichiers du dossier livrables à chaque envoi, seule la dernière version reste

### Correctifs
- Android : toucher une image ne fait plus apparaître le clavier
- Android : les panneaux du bas (bouton +, paramètres…) suivent le doigt et se ferment en les tirant vers le bas
- Android : pas de changement de note par glissement gauche-droite sur une zone de dessin ou une image

## 1.9.8 — 2026-12-16 — Mises à jour automatiques
### Nouveautés
- Au démarrage, Scribis compare sa version à la dernière publiée sur GitHub et propose la mise à jour dans une petite carte (nouveautés, « Mettre à jour » ou « Plus tard »)
- PC : un clic télécharge l'installeur, vérifie sa signature, l'installe sans question et relance Scribis ; les notes modifiées sont enregistrées avant
- Android : un appui télécharge le nouvel APK et ouvre l'installation d'Android (une autorisation à donner la première fois, puis la mise à jour reprend toute seule)
- « Plus tard » : la même version n'est reproposée que le lendemain ; Aide › Rechercher une mise à jour (PC) et Paramètres › Rechercher une mise à jour (Android) pour vérifier à la demande
- maj.ps1 : crée une fois la clé de signature des mises à jour, signe l'installeur et écrit livrables/latest.json
- maj.ps1 : le dossier livrables ne garde que la version qui vient d'être construite (tous les anciens fichiers sont supprimés) et les fichiers sont débloqués pour Windows

## 1.9.7 — 2026-12-16 — Correctifs note vocale et export PDF
### Correctifs
- Note vocale ouverte depuis un widget alors que Scribis était fermé : le titre et le texte ne sont plus effacés à l'ouverture (la note attend que l'éditeur soit prêt)
- Android : jamais d'enregistrement automatique d'une note vide par-dessus une note pleine juste après son ouverture
- Export PDF : Edge est attendu jusqu'à ce que le fichier soit complètement écrit (il rendait parfois la main avant), avec une limite de 45 secondes et un second essai en réglages simples
- Export PDF : chaque essai est noté dans le journal de Scribis, avec la raison d'un échec
- Export PDF : si l'aperçu ne peut pas s'afficher, le PDF est quand même proposé à l'enregistrement

## 1.9.6 — 2026-12-16 — Aperçu PDF et copier-coller de cellules
### Nouveautés
- Aperçu du PDF avant l'export : pages du PDF réel, zoom, puis « Enregistrer le PDF… » ou « Annuler »
- Tableaux : plusieurs cellules copiées ou coupées se collent avec la même disposition à partir de la cellule choisie (B1:C1 collées en C3 arrivent en C3:D3), le tableau s'agrandit si besoin ; un tableau copié depuis Excel se colle de la même façon
- Nouveau fichier depuis l'accueil, le « + » des onglets ou Ctrl+N : créé tout de suite dans le dossier ouvert, visible dans la barre latérale et prêt à être renommé
- Graphiques : icônes au survol pour modifier ou supprimer le graphique
- Confirmations et messages d'erreur dans une fenêtre aux couleurs de l'application (suppression d'un fichier comprise)
- Widget « Dictée » : fenêtre de dictée qui affiche le texte au fur et à mesure, écoute en continu jusqu'à « Terminer » ; heure du nom de fichier à la seconde (note_JJMMAA_HHhMMmSSs.md)

### Correctifs
- Widget « Dictée » : le texte est récupéré directement auprès de la reconnaissance vocale du téléphone (sans passer par sa fenêtre) et enregistré en paragraphe sous le titre
- Plus de demande de rechargement après avoir nommé un fichier créé depuis la barre latérale
- Graphique créé depuis un tableau : plus de « Graphique sans données » quand les étiquettes sont vides ou s'appellent comme un réglage (Type, Titre…)
- Graphiques : nombres écrits 1.234,5 ou avec le signe − reconnus
- Export PDF : le bord droit des tableaux n'est plus coupé

## 1.9.5 — 2026-12-16 — Graphiques, journaux et widgets
### Nouveautés
- Fichiers .log ouverts en mode source, colorés (dates, niveaux ERROR, WARN, INFO, DEBUG, nombres, chaînes, identifiants entre crochets), ouverts presque instantanément même pour des dizaines de milliers de lignes
- Gros fichiers .txt (plus de 2 500 lignes) ouverts en mode source pour rester instantanés
- Graphiques en camembert, en courbes ou en jauges (menu « / » › Graphique), avec une fenêtre de saisie des données et un aperçu en direct ; « Modifier le graphique » au survol
- Clic droit dans un tableau : « Transformer en graphique… » avec la plage sélectionnée (ou tout le tableau), formules calculées comprises
- Formules entre notes : =[a;table;1;B2] lit la cellule B2 du 1er tableau de la note a.md du même dossier, aussi dans les fonctions (=SOMME([a;table;1;B2:B9])) ; syntaxe dans Aide › Fonctions des formules
- Kanban : languette à gauche de chaque carte pour la glisser vers une autre colonne
- Dessins : fond transparent, aux couleurs du thème ; en thème sombre, traits et textes éclaircis (dans la note comme dans la fenêtre de dessin) ; grille aux couleurs du thème
- Barres de défilement aux couleurs du thème
- Widgets : languette en haut avec le petit logo Scribis à la place du nom de la note
- Widget « Fichiers récents » : les trois derniers fichiers ouverts, un appui ouvre le fichier
- Widget « Dictée » : la note dictée est enregistrée dans note_vocale/note_JJMMAA_HHhMM.md
- Widgets « Fichiers récents » et « Dictée » aux couleurs du thème de l'appli

### Correctifs
- Fermer l'onglet d'un fichier XML ou .log ne laisse plus son contenu affiché
- Kanban : un clic hors du texte ne sélectionne plus tout le bloc
- Kanban : « Ajouter une carte » disparaît dès le clic et se replace sous la nouvelle carte
- Menu « / » compact et toujours entièrement visible, quelle que soit la mise en page

## 1.9.4 — 2026-12-16 — Widget et thèmes sobres
### Nouveautés
- Android : widget « Note Scribis » pour l'écran d'accueil, qui affiche la note de votre choix
- Widget redimensionnable librement, du plus petit carré au plein écran ; le texte défile, le titre se masque quand le widget est très bas
- Widget : titres, listes, cases à cocher, citations, gras, italique et code affichés simplement ; un appui ouvre la note dans Scribis
- Widget : choix de la note (avec recherche) et de son thème à l'ajout, puis par un appui long « Reconfigurer » ; il se met à jour à chaque enregistrement et suit la note renommée ou déplacée
- Six thèmes sobres pour l'appli (PC et Android) et le widget : Blanc pur, Papier et Brume en clair, Graphite, Encre et Nuit en sombre

## 1.9.2 — 2026-12-16 — Fenêtre de dessin, XML et texte
### Nouveautés
- Dessin (PC) : la page de dessin s'ouvre dans sa propre fenêtre, déplaçable sur un autre écran, avec un bouton plein écran (F11)
- Dessin : repères d'alignement pendant un déplacement : centre et quarts de la feuille, centres et bords des autres formes (Alt : sans repère)
- Dessin : Ctrl maintenu pour déplacer un élément quel que soit l'outil choisi ; en relâchant Ctrl, on retrouve l'outil
- Dessin : traits plus fins et gris anthracite, contours et flèches légèrement transparents, texte des formes plus petit
- Dessin : mise en forme du texte des formes et des zones de texte, comme dans la note : gras, italique, souligné, barré, code, surlignage, couleur, relief, flou, alignement (Ctrl+B, Ctrl+I, Ctrl+U)
- Ouverture des fichiers .txt, affichés comme une note et enregistrés sans réglages en tête
- Ouverture des fichiers .xml (et .xsd, .xsl, .xslt), toujours en mode source, colorés comme dans Notepad++, avec numéros de ligne et repli des balises ; fins de ligne Windows conservées
- Barre latérale : petite étiquette discrète du type de fichier après chaque nom (md, txt, xml), en teintes pastel

## 1.9.1 — 2026-12-16 — Diagrammes et réponses
### Nouveautés
- Dessin : sur PC, la page de dessin s'ouvre dans une fenêtre par-dessus la note ; sur Android, dans un onglet à part (fermeture par sa croix)
- Dessin : bouton « Modifier le dessin » au survol d'un dessin inséré, qui le rouvre avec tous ses éléments ; « Mettre à jour » remplace l'image
- Dessin : grille affichable et aimantée (bouton Grille), absente de l'image insérée
- Dessin : blocs de diagramme (processus, début / fin, décision, données, document, note, ellipse, rond, triangle, hexagone) et formes informatiques (base de données, serveur, nuage, utilisateur, écran, accolades)
- Dessin : rotation libre des formes par la poignée du haut (Maj : pas de 15°), ou de 90° par le clic droit
- Dessin : quatre points de liaison au survol d'une forme ; un clic crée le bloc suivant relié par une flèche, un glissé tire une flèche qui s'accroche à la forme visée
- Dessin : flèches à angles droits suivant la grille, qui restent reliées aux formes déplacées et passent toujours derrière elles
- Dessin : texte dans les formes au double clic (ou en tapant sur une forme sélectionnée), légende grisée sous la forme par le clic droit (appui long sur Android)
- Dessin : menu du clic droit (texte, légende, rotation, premier plan, arrière-plan, dupliquer, supprimer), Ctrl+D pour dupliquer, flèches du clavier pour déplacer
- Répondre à un paragraphe ou à une liste (clic droit sur PC, bouton de la barre d'outils sur Android) : le bloc d'origine s'affiche en petit dans un encadré estompé, la réponse s'écrit dessous
- PC : Maj + clic droit garde le menu habituel (correcteur d'orthographe)

### Correctifs
- Les fichiers supprimés ou déplacés disparaissent des fichiers récents (accueil et menu Fichier)

## 1.9.0 — 2026-12-15 — Dessin et recherche avancée
### Nouveautés
- Page de dessin (bouton de la barre d'outils, Ctrl+Maj+D, menu Mise en page ou /) : « Insérer » ajoute le dessin à la note en image PNG, recadrée autour du dessin
- Dessin libre avec quatre mines : standard, crayon papier, stylo et stylo plume ; épaisseur, intensité, couleurs et pression du stylet
- Formes (rectangle, carré, rectangle arrondi, ellipse, rond, triangle, losange, hexagone, étoile), avec ou sans remplissage
- Connecteurs : flèche, flèche double sens, ligne, flèche en pointillés, flèche coudée
- Zones de texte en six tailles, modifiables d'un double clic
- Outil de sélection pour déplacer et redimensionner chaque élément, gomme, annuler et rétablir
- Recherche (Ctrl+F) façon Notepad++ : mot entier, dans la sélection, Compter, Tout remplacer
- Marquer toutes les occurrences en cinq couleurs, marques conservées pendant la saisie jusqu'à « Effacer »

## 1.8.3 — 2026-12-14 — Recadrage avant lecture
### Nouveautés
- Scanner : recadrage de la photo avant la lecture, en tirant les coins ou les bords du cadre, ou en le déplaçant
- Scanner : boutons « Lire cette zone » et « Toute l'image »
- Android : bouton « Reprendre la photo » au recadrage et dans la fenêtre de relecture
- PC : recadrage aussi pour « Scanner le texte d'une image »

### Correctifs
- Retour au logo d'origine (S sur fond blanc), en carré plein bord à bord pour le tableau de bord des applis

## 1.8.2 — 2026-12-14 — Scanner Android avec ML Kit
### Nouveautés
- Android : lecture du texte des photos par ML Kit (Google), embarqué dans l'appli et hors ligne
- Étape en cours affichée pendant la lecture (chargement, lecture), avec une barre animée quand l'avancement n'est pas connu

### Correctifs
- Android : le scanner restait bloqué à 0 %
- Scanner : message d'erreur au bout de 90 secondes au lieu d'une attente sans fin
- Android : APK allégé du moteur Tesseract, qui ne sert plus que sur PC

## 1.8.1 — 2026-12-13 — Appareil photo du scanner
### Correctifs
- Android : « Prendre une photo » dans le scanner ouvre l'appareil photo au lieu de la galerie

## 1.8.0 — 2026-12-13 — Version PC sous Tauri
### Nouveautés
- Version PC reconstruite avec Tauri : installeur d'une dizaine de Mo au lieu d'environ 115 Mo
- Barre de menus dessinée dans la fenêtre, aux couleurs de Scribis, avec les mêmes menus et raccourcis (Alt+lettre pour ouvrir un menu, flèches pour s'y déplacer)
- Export PDF par Edge sans fenêtre : en-tête, pied de page et numéros de page dans les marges, A4 portrait ou paysage
- Jeton GitHub rangé dans le Gestionnaire d'identification de Windows
- Réglages, fichiers récents et historique des versions repris automatiquement de la version précédente
- Lecture du texte des captures faite dans l'interface, comme sur Android
- Construction de l'installeur possible sur GitHub (onglet Actions, « Version Windows ») sans rien installer sur le PC

### Correctifs
- Scanner du texte à l'écran : raccourci Ctrl+Maj+J, Ctrl+Maj+O restant « Ouvrir un dossier »
- Note glissée depuis l'explorateur : ouverte comme nouveau document

## 1.7.0 — 2026-12-13 — Scanner du texte et confort sur Android
### Nouveautés
- Scanner du texte, hors ligne : le texte lu s'affiche dans une fenêtre pour être relu et corrigé avant insertion
- PC : délimitation d'une zone de l'écran comme l'outil Capture d'écran (Ctrl+Maj+O, bouton de la barre du bas, menu Mise en page ou /), ou lecture d'une image
- Android : bouton Scanner dans la barre d'insertion, photo prise avec l'appareil ou image de la galerie
- Lecture en français et en anglais, option pour garder les retours à la ligne
- Android : bouton « case suivante » dans la barre d'insertion pendant l'édition d'un tableau (nouvelle ligne depuis la dernière case)

### Correctifs
- Android : fermer le clavier avec le bouton retour quitte aussi la zone de texte
- Android : les onglets ne disparaissent plus à l'ouverture du clavier, plus de recadrage automatique à l'ouverture et à la fermeture du clavier
- Android : bulles des pense-bêtes déplacées en bas, juste au-dessus de la barre d'insertion
- Version PC allégée : seules les langues française, anglaise et japonaise de l'interface Chromium sont embarquées

## 1.6.0 — 2026-12-11 — Pense-bêtes, cadrage des images et coffre sur Android
### Nouveautés
- Pense-bêtes : saisie dans une fenêtre sur fond flouté, ✓ pour coller la note dans la colonne de droite, ✕ pour fermer
- Pense-bêtes rangés d'un clic sur l'œil dans une bulle qui dépasse sous la barre du haut (3 bulles au plus), un clic sur les bulles les ressort tous
- Pense-bêtes en 5 couleurs, modifiables d'un double clic, enregistrés avec la note
- Orientation de la page dans Affichage : portrait ou paysage (zone de texte plus large, PDF et impression à l'horizontale)
- Pastille d'enregistrement à côté du compteur de mots : verte quand tout est enregistré, orange clair sinon
- Fenêtre « Enregistrer les modifications ? » dans le style de Scribis à la fermeture d'un onglet ou de l'appli
- Style de texte Flou (Ctrl+Maj+B) : le passage reste caché jusqu'au survol
- Statut personnalisé : texte et couleur au choix, sous la liste des statuts, gardé pour les fois suivantes
- Bouton + au survol des espaces Public, Privé et Partagé pour y créer une note ou un dossier
- Nom du fichier lié au titre principal : renommer la note change son titre H1, modifier le titre renomme le fichier (désactivable dans les Paramètres)
- Aide-mémoire des fonctions de formule (menu Aide, clic droit dans un tableau, panneau Android)
- Cadrage des images au survol : originale, carré, 4:3, 16:9 ou rond, largeur de 25 à 100 % et alignement
- Android : nom de l'appli en haut du tiroir avec la synchronisation et la roue crantée des paramètres
- Android : boutons + et actualiser à la place de « Changer » (le dossier des notes se choisit dans les paramètres)
- Android : panneau d'actions ouvert en balayant de droite à gauche, refermé en balayant vers la droite (remplace ⋮)
- Android : espaces Public, Privé et Partagé dans le tiroir, avec le coffre chiffré (création, ouverture, modification, verrouillage)
- Android : tableaux à leur taille d'origine, défilement horizontal au doigt et zoom en pinçant
- Android : pense-bêtes, orientation, pastille d'enregistrement et style Flou

### Correctifs
- Barre d'alignement des images remplacée par le bouton de cadrage, qui ne gêne plus la sélection du texte

## 1.5.0 — 2026-12-10 — Synchronisation GitHub
### Nouveautés
- Synchronisation des notes avec un dépôt GitHub privé, sur PC et sur Android, sans logiciel à installer
- Réglage en une fois par appareil : dépôt, jeton d'accès et nom de l'appareil
- Choix des espaces synchronisés : Public, Privé et Partagé
- Envoi automatique quelques secondes après chaque enregistrement, réception à l'ouverture, au retour dans l'appli et toutes les 3 minutes
- Notes de l'espace Privé envoyées chiffrées : GitHub ne voit que des fichiers illisibles
- Conflits gérés sans perte : si une note change sur deux appareils, les deux versions sont gardées
- Fusion automatique de l'index du coffre quand il change sur deux appareils (coffre déverrouillé)
- Indicateur de synchronisation dans la barre d'état (PC) et dans le tiroir (Android), clic pour synchroniser
- Jeton GitHub chiffré par Windows sur PC
- Espace Partagé visible dans le tiroir sur Android

## 1.4.0 — 2026-12-10 — Espaces, coffre chiffré et mises en page
### Nouveautés
- Trois espaces dans la barre latérale : Public, Privé et Partagé
- Espace Privé chiffré (AES-256) : contenu et noms des notes illisibles sans la clé, dans Scribis comme depuis Windows
- Création du coffre avec une clé choisie ou générée, déverrouillage pour la session et verrouillage à la demande
- Déplacement des notes et dossiers d'un espace à l'autre par glisser-déposer, avec chiffrement ou déchiffrement automatique
- Espace Partagé préparé pour la future synchronisation cloud
- Roue crantée à côté du logo : fenêtre de paramètres sur fond flouté
- Choix de la langue : français, anglais et japonais
- Thème monochrome articulé autour de la nuance #4682B6
- Canevas de blocs avec / : 2 blocs côte à côte, un titre et 2 blocs dessous, 3 colonnes ou 4 blocs
- Kanban avec / : colonnes et cartes à ajouter ou supprimer au survol, cartes déplaçables d'une colonne à l'autre
- Petites icônes minimalistes à insérer avec / (88 icônes, recherche par nom)
- Étiquettes colorées à insérer avec /, texte et couleur modifiables d'un clic
- Historique des versions : languette à droite (icône ⓘ) pour voir et restaurer les anciennes versions d'une note
- Journal de la version PC (un fichier par jour, gardé 14 jours) et option de journal détaillé
- Menus, boîtes de dialogue et menu / traduits selon la langue choisie
- Recherche dans le dossier étendue aux espaces Privé (déverrouillé) et Partagé
- Langue et thème monochrome sur Android

## 1.3.0 — 2026-12-10 — Tableaux calculés et écran partagé
### Nouveautés
- Étiquettes de statut colorées (À faire, En cours, En attente, Bloqué, Terminé, Annulé), à changer d'un clic
- Case à cocher seule à trois états, utilisable dans un tableau
- Catégorie Tableau dans le menu / : tableau, étiquette de statut et case à cocher
- Décompte J-X entre une date de départ (aujourd'hui par défaut) et une date cible
- Formules dans les tableaux comme dans Excel : références A1, plages, colonnes entières, SOMME, MOYENNE, NB.SI, SI…
- Choix d'une plage de cellules à la souris pendant la saisie d'une formule
- Ligne de total qui reste en bas du tableau quand on ajoute des lignes
- Clic droit dans une cellule : insérer ou supprimer des lignes et des colonnes, ajouter la ligne de total
- Suppression de plusieurs lignes à partir d'une sélection de cellules
- Flèche au survol pour replier ou déplier les sous-éléments d'une liste
- Champ de recherche sous Fichiers et Plan : dans la note ouverte ou dans tout le dossier
- Barre des onglets en haut de la page
- Écran partagé pour afficher deux documents côte à côte (Ctrl+Alt+S)
- Cinq largeurs de page au choix
- Barre de mise en forme affichée seulement au relâchement du clic
- Effet d'onde au clic et survols plus doux dans la barre latérale
- Recherche dans le tiroir et onglets en haut sur Android
- Formules, statuts, cases, décomptes, tâches annulées et mentions respectés à l'export HTML et PDF
### Correctifs
- La corbeille de la dernière ligne et de la dernière colonne d'un tableau s'affiche correctement au survol
- La croix d'une tâche annulée suit le modèle de la coche : carré rouge et croix blanche

## 1.2.0 — 2026-12-07 — Onglets, styles et synchronisation
### Nouveautés
- Onglets en bas de l'écran pour garder plusieurs notes ouvertes, sur PC et sur Android
- Raccourcis Ctrl+W, Ctrl+Tab et Ctrl+Maj+Tab pour fermer et parcourir les onglets sur PC
- Souligné, avec le raccourci Ctrl+U sur PC
- Surlignage en six couleurs (jaune, vert, bleu, rose, orange, violet), avec Ctrl+Maj+H pour le jaune sur PC
- Texte en relief avec ombre portée, avec Ctrl+Maj+R sur PC
- Boutons souligné, surligner et relief dans les barres d'outils PC et Android
- Mise en avant automatique des noms écrits avec @ (fond et couleur)
- Cases de tâche à trois états : cochée, croix rouge, puis vide
- Tab dans la dernière cellule d'un tableau ajoute une ligne
- Maj+Entrée dans une cellule de tableau fait un retour à la ligne dans la cellule
- Ctrl+A dans un tableau sélectionne la cellule, un second Ctrl+A sélectionne tout le document
- Dupliquer, copier et coller une note ou un dossier depuis la barre latérale sur PC et depuis le tiroir sur Android
- Bouton « Ouvrir un fichier… » sur l'écran d'accueil Android pour parcourir tout le téléphone
- Scribis se propose pour ouvrir les fichiers .md sur Android (« Ouvrir avec »)
- Rechargement automatique des notes modifiées par Syncthing ou un autre appareil, sur PC et sur Android
- Rafraîchissement automatique de l'arborescence quand le dossier change sur le disque
- Numéro de version affiché sur l'écran d'accueil
- Fichiers EXE et APK rangés dans livrables/ avec leur numéro de version par maj.ps1

## 1.1.0 — 2026-12-05 — Gestion des fichiers et écran d'accueil
### Nouveautés
- Écran d'accueil au démarrage avec les notes récentes, sur PC et sur Android
- Barre latérale PC : renommer et supprimer au survol, menu clic droit, création de note ou de dossier, déplacement par glisser-déposer
- Android : appui long sur une note ou un dossier pour renommer ou supprimer, glisser pour déplacer
- Android : bouton de création de dossier dans le tiroir
- Android : balayer vers la droite pour ouvrir le tiroir, vers la gauche pour le fermer
- Liens des images recalculés quand une note change de dossier
- Script maj.ps1 pour reconstruire l'installeur Windows et l'APK en une commande
### Correctifs
- maj.ps1 choisit automatiquement un Java 17 à 24 pour compiler l'APK (échec avec le Java 25 d'Android Studio)

## 1.0.4 — 2026-12-05 — Version Android
### Nouveautés
- Application Android avec le même éditeur et la même mise en page que sur PC
- Barre d'outils de mise en forme au-dessus du clavier
- Enregistrement automatique des notes
- Choix du dossier des notes pour le synchroniser avec le PC
- Partage en Markdown et export HTML depuis le téléphone
- Tableaux utilisables au doigt

## 1.0.3 — 2026-12-05 — Mise en page et exports
### Nouveautés
- Logo et nom espacé dans la barre latérale
- Maj+Tab pour retirer une indentation
- Couleur du document (dix teintes pastel ou nuance libre) appliquée aux titres et aux citations
- Export en Markdown
- En-tête et pied de page pour l'export PDF
- Alignement de l'élément sélectionné (gauche, centre, droite, justifié)
- Texte indicatif « Commencez à écrire... » dans une note vide
- Fond des citations légèrement plus foncé
- Installeur Windows
### Correctifs
- Ouverture des fichiers .md depuis l'explorateur Windows
- Le clavier ne se bloque plus après un nouveau document ou une boîte de dialogue

## 1.0.2 — 2026-12-05 — Tableaux et citations
### Nouveautés
- Tableaux sur toute la largeur avec boutons d'ajout et de suppression au survol
- Redimensionnement des colonnes de tableau
- Citations plus petites, en italique et plus claires
- Tâches cochées affichées en plus clair
### Correctifs
- L'écran ne saute plus au clic ou pendant une sélection

## 1.0.1 — 2026-12-05 — Identité et menu d'insertion
### Nouveautés
- Nouveau nom : Scribis
- Logo S gothique sur fond blanc légèrement grisé
- Police TeX Gyre Adventor pour les titres
- Menu d'insertion de blocs en tapant / (titres, listes, tableau, code…)

## 1.0.0 — 2026-12-05 — Première version
### Nouveautés
- Éditeur Markdown visuel pour Windows inspiré de Typora
- Mise en page préconfigurée (titres, paragraphes, listes, code, citations)
- Mode source, mode concentration et mode machine à écrire
- Barre latérale avec arborescence des fichiers et plan du document
- Rechercher et remplacer
- Formules mathématiques et diagrammes Mermaid
- Export PDF et HTML, impression
- Thèmes clair et sombre
