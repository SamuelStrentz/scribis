# Scribis

Éditeur Markdown personnel inspiré de Typora : le rendu s'affiche pendant la frappe et la mise en page est déjà réglée. Il n'y a rien à configurer.

## Lancer

- **Installeur** : `livrables\Scribis-<version>.exe` (créé par `maj.ps1`). Il ajoute Scribis au menu Démarrer et l'associe aux fichiers `.md`.
- La version PC utilise **Tauri** : l'affichage passe par WebView2 (le moteur d'Edge déjà présent dans Windows 10 et 11), d'où un installeur d'une dizaine de Mo au lieu de 110 Mo avec Electron.

## Construire la version PC

À installer une fois (gratuit) :

1. Node.js 20 ou plus récent.
2. « Build Tools for Visual Studio », option « Développement Desktop en C++ ».
3. Rust : https://rustup.rs (`rustup-init.exe`, choix par défaut).

Puis `maj.ps1`, ou à la main :

```
npm install
npm run dist
```

L'installeur est créé dans `src-tauri\target\release\bundle\nsis\`. Pour développer : `npm run dev`.

Sans rien installer : sur GitHub, onglet **Actions** → **Version Windows** → **Run workflow**. L'installeur se télécharge ensuite en bas de la page de l'exécution (Artifacts). Une construction prend environ 15 minutes, comptées dans le quota gratuit de GitHub Actions.

## Ce qui est réglé d'avance (`src/styles/document.css`)

- Texte en Inter 16 px, interligne 1,7, ligne d'environ 70 caractères.
- Tapez `/` en début de ligne pour insérer un bloc (titre, liste, tableau, code, formule, diagramme…).
- Titres en TeX Gyre Adventor (géométrique, façon Century Gothic), sur une échelle d'environ 1,25. L'espace au-dessus d'un titre est plus grand que l'espace en dessous.
- Un seul pas d'espacement entre les blocs. Les listes sont serrées et leur niveau d'imbrication reste lisible.
- Code en JetBrains Mono, indentation de 4 espaces, ligatures désactivées.
- Tableaux, citations, images et lignes horizontales ont un style homogène, en thème clair comme sombre.
- Tableaux, citations, blocs de code et lignes occupent toujours toute la largeur. Les largeurs de colonnes réglées à la souris sont gardées dans l'en-tête YAML du fichier (clé `scribis-colonnes`).
- Réglages propres à chaque document, rangés eux aussi dans l'en-tête YAML : couleur des titres et des citations (Format → Couleur du document), en-tête et pied de page (Mise en page), alignement des blocs (barre flottante ou Ctrl+L/E/R/J). « Exporter → Markdown » produit une copie sans ces réglages.
- Les exports PDF et HTML reprennent exactement la même feuille de style. Le PDF est en A4 avec numéros de page.

## Fichiers

- `src-tauri/` : programme Tauri (Rust) : fenêtre, fichiers, surveillance des dossiers, journal, jeton GitHub (Gestionnaire d'identification de Windows), capture d'écran, PDF (Edge ou Chrome sans fenêtre), Pandoc
- `src/desktop/backend.js` : tout ce que l'interface demande au système (`window.scribis`) : réglages, fichiers, exports, coffre, historique, synchronisation
- `src/desktop/menubar.js` : barre de menus et raccourcis clavier
- `src/desktop/vault.js` : espace Privé chiffré (AES-256-GCM, clé dérivée par PBKDF2-SHA256, WebCrypto), rangé dans `.scribis/prive` du dossier des notes
- `src/desktop/history.js` : historique des versions (données de l'appli, ou chiffré dans le coffre)
- `src/desktop/fs.js`, `path.js` : accès aux fichiers et chemins
- `src/public/capture.html`, `capture.js` : sélection d'une zone de l'écran
- `src/app.js` : logique de l'interface (documents, barre latérale, commandes)
- `src/editor.js` : éditeur visuel (Milkdown), Mermaid, recherche, mode concentration
- `src/marks.js` : souligné, surlignage en couleurs, relief, mentions @nom, tâches annulées (croix rouge)
- `src/inline.js` : étiquettes de statut, cases à cocher seules, décomptes J-X
- `src/formulas.js` + `src/tablecalc.js` : formules des tableaux, ligne de total, menu clic droit des cellules
- `src/folds.js` : listes repliables
- `src/sidesearch.js` : recherche de la barre latérale (note ou dossier)
- `src/ripple.js` : effet d'onde au clic
- `src/layout.js` : canevas de blocs et Kanban
- `src/notes.js` + `src/styles/notes.css` : pense-bêtes (colonne de droite, bulles sous la barre du haut)
- `src/imgframe.js` : cadrage, largeur et alignement des images
- `src/draw.js` + `src/styles/draw.css` : page de dessin (dessin libre, blocs de diagramme, connecteurs, texte), insérée en PNG
- `src/draw/render.js` : tracé des formes, des connecteurs à angles droits et de la grille ; `src/draw/png.js` : éléments du dessin gardés dans le PNG pour le modifier
- `src/draw/rich.js` : texte mis en forme du dessin (édition et tracé)
- `src/draw.html` + `src/draw-window.js` : fenêtre de dessin à part de la version PC
- `src/doctypes.js` : types de fichiers ouverts (Markdown, texte, XML en mode source)
- `src/themes.js` + `src/styles/themes.css` : thèmes (dont les six thèmes sobres)
- `android/.../ScribisNoteWidget.java`, `ScribisWidgetService.java`, `ScribisWidgetConfig.java`, `ScribisWidgetPlugin.java` : widget « Note » de l'écran d'accueil
- `src/charts.js` + `src/chart-dialog.js` + `src/styles/charts.css` : graphiques (camembert, courbes, jauges) et leur fenêtre de saisie
- `src/xrefs.js` : formules qui lisent les tableaux d'autres notes (=[a;table;1;B2])
- `android/.../ScribisRecentWidget.java`, `ScribisVoiceWidget.java`, `ScribisDictation.java` : widgets « Fichiers récents » et « Dictée »
- `src/tableclip.js` : copier-coller de plages de cellules
- `src/desktop/dialogs.js` + `src/desktop/pdfpreview.js` : fenêtres de confirmation et aperçu du PDF (pdf.js)
- `src/reply.js` : « Répondre » (citation du bloc d'origine au-dessus de la réponse)
- `src/findmarks.js` : marques de couleur de la recherche (Marquer tout)
- `src/scan.js` + `src/styles/scan.css` : scanner du texte (préparation de l'image, fenêtre de relecture, insertion)
- `src/icons.js` : icônes (tracés Lucide, licence ISC dans `src/icons-LICENCE-lucide.txt`)
- `src/i18n.js` + `src/i18n/*.json` : langues (le texte français sert de clé)
- `src/source.js` : mode source (CodeMirror)
- `src/find.js` : rechercher / remplacer
- `src/tables.js` : boutons des tableaux et redimensionnement des colonnes
- `src/align.js` : alignement des blocs
- `src/meta.js` : réglages du document (couleur, en-tête, pied de page, cadrage des images, orientation, pense-bêtes) dans l'en-tête YAML
- `src/export.js` : conversion en HTML et PDF
- `src/styles/` : `document.css` (mise en page du document), `ui.css` (interface), `fonts.css`
- `src/fonts/` : TeX Gyre Adventor (titres), avec sa licence GUST à conserver

Les réglages (thème, barre latérale, fichiers récents…) sont enregistrés dans `%APPDATA%\perso.scribis\settings.json`, le journal dans `logs\` à côté. Au premier lancement, les réglages et l'historique de l'ancienne version (`%APPDATA%\Scribis`) sont repris.

## Mise à jour en une commande

`maj.ps1` reconstruit tout : l'installeur Windows et l'APK Android, rangés dans `livrables\` sous la forme `Scribis-<version>.exe` et `Scribis-<version>.apk` (les anciennes versions sont supprimées).

## Versions

L'historique est dans `CHANGELOG.md` (lu par le tableau de bord Isara). La version affichée dans l'appli (écran d'accueil, À propos) vient de `package.json` ; pour Android, `versionName` dans `android/app/build.gradle`. Les trois doivent toujours correspondre à la dernière entrée du CHANGELOG.

## Synchronisation (dépôt GitHub privé)

`src/sync.js` compare, pour chaque fichier, la version locale, celle du dépôt et l'état commun du dernier passage (empreintes Git) : un changement d'un seul côté est recopié, un changement des deux côtés donne une copie « (conflit Appareil date) ». L'API REST de GitHub suffit (aucun Git installé). Réglages : Paramètres → Synchronisation GitHub (PC), roue crantée du tiroir → Synchronisation GitHub (Android). Sur PC, le jeton est rangé dans le Gestionnaire d'identification de Windows.

## Surveillance des fichiers

Scribis surveille les notes ouvertes et le dossier affiché : quand la synchronisation (ou un autre logiciel) dépose une nouvelle version, la note est rechargée (sur PC immédiatement, sur Android toutes les 4 secondes et au retour dans l'appli). Si la note a des modifications non enregistrées sur le PC, Scribis demande avant de recharger.

## Version téléphone (Android, Capacitor)

Le même éditeur, emballé en appli Android. Le code propre au téléphone est dans `mobile/`, le projet Android dans `android/`. Tout le reste (éditeur, tableaux, mise en page) est partagé avec la version PC (`src/`).

- `mobile/mobile.js` : interface du téléphone (barre du haut, tiroir, panneau de droite en balayant vers la gauche, barre d'outils au-dessus du clavier, enregistrement automatique)
- `mobile/fs.js` : accès aux fichiers (via le plugin natif ci-dessous)
- `src/ocr-web.js` : lecture du texte des images sur PC (Tesseract dans un worker ; fichiers copiés dans `ocr/` à la compilation par `vite.ocr-files.mjs`)
- `android/app/src/main/java/perso/scribis/ScribisOcrPlugin.java` : lecture du texte des photos sur Android (ML Kit de Google, modèle embarqué, hors ligne)
- `mobile/vault.js` : coffre de l'espace Privé lu et écrit avec WebCrypto, même format que sur PC
- `AndroidManifest.xml` : Scribis se propose pour ouvrir les fichiers `.md` (« Ouvrir avec »)
- `android/app/src/main/java/perso/scribis/ScribisFsPlugin.java` : lecture et écriture des `.md` dans le stockage du téléphone (autorisation « Accès à tous les fichiers »)
- `capacitor.config.json`, `vite.mobile.config.mjs` : configuration

Commandes :

```
npm run mobile:build   # compile l'interface et la copie dans le projet Android
npm run mobile:open    # ouvre le projet dans Android Studio
npm run mobile:apk     # compile directement l'APK (JAVA_HOME et ANDROID_HOME requis)
```

L'APK se trouve ensuite dans `android\app\build\outputs\apk\debug\app-debug.apk`.

## Mises à jour automatiques

`maj.ps1` construit l'installeur signé et l'APK, puis écrit `livrables/latest.json`. Une fois les livrables poussés sur GitHub (dépôt public `SamuelStrentz/scribis`), Scribis les trouve au démarrage via `https://raw.githubusercontent.com/SamuelStrentz/scribis/main/livrables/latest.json`.

- La clé de signature est créée une fois dans `%USERPROFILE%\.tauri\scribis-maj.key`, avec son mot de passe tiré au hasard dans `scribis-maj.mdp` (jamais dans le dépôt). À sauvegarder ensemble : sans eux, les versions suivantes ne peuvent plus être installées automatiquement.
- La clé publique est recopiée par `maj.ps1` dans `src-tauri/tauri.conf.json` (`plugins.updater.pubkey`).
- Android : l'APK doit toujours être construit sur le même PC (même clé de signature Android), sinon Android refuse la mise à jour.
- `.github/workflows/livrables.yml` : à chaque envoi sur `main`, GitHub supprime du dossier `livrables` tout ce qui n'est pas `Scribis-<version>.exe`, `Scribis-<version>.apk` ou `latest.json` (version lue dans `package.json`).
- `src/credits.js` : fenêtre de crédits ouverte par le logo (logos dans `src/assets/logo.png` et `src/assets/isara.png`).
