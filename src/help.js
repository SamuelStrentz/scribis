const rows = (list) => `<table>${list.map(([a, b]) => `<tr><td>${a}</td><td><kbd>${b}</kbd></td></tr>`).join('')}</table>`;

export const SHORTCUTS_HTML = `
<h2>Raccourcis clavier</h2>
<h3>Fichier</h3>
${rows([
  ['Nouveau', 'Ctrl+N'], ['Ouvrir', 'Ctrl+O'], ['Ouvrir un dossier', 'Ctrl+Maj+O'],
  ['Fermer l’onglet', 'Ctrl+W'], ['Onglet suivant / précédent', 'Ctrl+Tab / Ctrl+Maj+Tab'],
  ['Enregistrer', 'Ctrl+S'], ['Enregistrer sous', 'Ctrl+Maj+S'], ['Exporter en PDF', 'Ctrl+Maj+P'], ['Imprimer', 'Ctrl+P'],
])}
<h3>Édition</h3>
${rows([
  ['Annuler / Rétablir', 'Ctrl+Z / Ctrl+Y'], ['Coller en texte brut', 'Ctrl+Maj+V'], ['Copier en Markdown', 'Ctrl+Maj+C'],
  ['Rechercher', 'Ctrl+F'], ['Remplacer', 'Ctrl+H'], ['Occurrence suivante / précédente', 'F3 / Maj+F3'],
  ['Rechercher dans la barre latérale (note ou dossier)', 'Ctrl+Maj+F'],
])}
<h3>Paragraphe</h3>
${rows([
  ['Titre 1 à 6', 'Ctrl+1 … Ctrl+6'], ['Paragraphe', 'Ctrl+0'], ['Monter / baisser le niveau de titre', 'Ctrl+= / Ctrl+-'],
  ['Tableau', 'Ctrl+T'], ['Bloc de code', 'Ctrl+Maj+K'], ['Bloc de formule', 'Ctrl+Maj+M'], ['Citation', 'Ctrl+Maj+Q'],
  ['Liste numérotée', 'Ctrl+Maj+['], ['Liste à puces', 'Ctrl+Maj+]'], ['Liste de tâches', 'Ctrl+Maj+X'], ['Image', 'Ctrl+Maj+I'],
  ['Indenter / désindenter (liste, code)', 'Tab / Maj+Tab'], ['Menu d’insertion de bloc', '/'],
])}
<h3>Tableaux (au survol)</h3>
${rows([
  ['Ajouter une colonne', '+ coin haut droit'], ['Ajouter une ligne', '+ coin bas gauche'],
  ['Supprimer une ligne / colonne', 'corbeille à gauche / en haut'],
  ['Redimensionner une colonne', 'glisser le séparateur'], ['Revenir aux largeurs automatiques', 'double-clic sur le séparateur'],
  ['Cellule suivante / précédente', 'Tab / Maj+Tab'], ['Nouvelle ligne (depuis la dernière cellule)', 'Tab'],
  ['Retour à la ligne dans la cellule', 'Maj+Entrée'], ['Sélectionner la cellule, puis tout le document', 'Ctrl+A, Ctrl+A'],
  ['Insérer / supprimer des lignes, ligne de total', 'clic droit dans une cellule'],
  ['Choisir une plage pour une formule', 'taper =SOMME( puis cliquer-glisser'], ['Liste des fonctions', 'Aide › Fonctions des formules'],
])}
<h3>Formules dans les tableaux</h3>
<p style="color:var(--text-soft);margin:0 0 8px">Une cellule qui commence par = est calculée. Colonnes A, B, C… ; ligne 1 = en-tête.</p>
${rows([
  ['Cellule, plage, colonne entière', 'B2 · B2:B9 · B:B'], ['Opérations', '+ - * / ^ %'],
  ['Somme, moyenne, minimum, maximum', 'SOMME · MOYENNE · MIN · MAX'], ['Nombre de valeurs', 'NB · NBVAL'],
  ['Compter / additionner selon un critère', 'NB.SI(E:E;"Terminé") · SOMME.SI(…)'],
  ['Condition, arrondi', 'SI(B2>10;"cher";"ok") · ARRONDI(B2;1)'], ['Cases cochées', 'NB.SI(F:F;VRAI)'],
])}
<h3>Format</h3>
${rows([
  ['Gras', 'Ctrl+B'], ['Italique', 'Ctrl+I'], ['Souligné', 'Ctrl+U'], ['Surligner (jaune)', 'Ctrl+Maj+H'], ['Relief', 'Ctrl+Maj+R'], ['Flou (visible au survol)', 'Ctrl+Maj+B'], ['Code', 'Ctrl+Maj+`'], ['Barré', 'Alt+Maj+5'], ['Lien', 'Ctrl+K'], ['Formule en ligne', 'Ctrl+Maj+E'],
  ['Ouvrir un lien', 'Ctrl+clic'],
  ['Aligner à gauche / centrer / à droite / justifier', 'Ctrl+L / Ctrl+E / Ctrl+R / Ctrl+J'],
  ['Retirer une indentation', 'Maj+Tab'],
  ['Case de tâche : cochée → croix rouge → vide', 'clic'], ['Mettre un nom en avant', '@nom'],
])}
<h3>Affichage</h3>
${rows([
  ['Barre latérale', 'Ctrl+Maj+L'], ['Plan / Fichiers', 'Ctrl+Maj+1 / Ctrl+Maj+2'], ['Mode source', 'Ctrl+/'],
  ['Mode concentration', 'F8'], ['Mode machine à écrire', 'F9'], ['Plein écran', 'F11'],
  ['Écran partagé (deux documents)', 'Ctrl+Alt+S'], ['Page en portrait / paysage', 'Affichage › Orientation de la page'], ['Pense-bête', 'Ctrl+Maj+N'], ['Nouveau dessin', 'Ctrl+Maj+D'], ['Scanner du texte à l’écran', 'Ctrl+Maj+J'], ['Paramètres', 'Ctrl+,'], ['Historique des versions', 'icône ⓘ en haut à droite'], ['Largeur de la page', 'icône ↔ en haut à droite'],
  ['Zoom avant / arrière / normal', 'Ctrl+Maj+= / Ctrl+Maj+- / Ctrl+Maj+0'],
])}`;

export const MARKDOWN_HTML = `
<h2>Aide-mémoire Markdown</h2>
<p style="color:var(--text-soft);margin:0 0 8px">Tapez la syntaxe : elle se transforme automatiquement à la frappe.</p>
${rows([
  ['Titre 1, 2, 3…', '# Titre'], ['Gras', '**texte**'], ['Italique', '*texte*'], ['Barré', '~~texte~~'], ['Code en ligne', '`code`'],
  ['Lien', '[texte](https://…)'], ['Image', '![légende](chemin.png)'], ['Liste à puces', '- élément'], ['Liste numérotée', '1. élément'],
  ['Tâche', '- [ ] à faire'], ['Citation', '> texte'], ['Bloc de code', '``` + Entrée'], ['Bloc de code avec langage', '```python'],
  ['Formule en ligne', '$E=mc^2$'], ['Bloc de formule', '$$ + Entrée'], ['Diagramme', '```mermaid'],
  ['Tableau', '|a|b| + Entrée (ou Ctrl+T)'], ['Ligne horizontale', '--- + Entrée'],
  ['Menu d’insertion (listes, tableau, statut, case, décompte…)', '/ en début de ligne'],
  ['Canevas de blocs, Kanban', '/canevas · /kanban'], ['Icône, étiquette colorée', '/icône · /étiquette'],
])}`;

/* ---------- Pense-bête des fonctions de formule ---------- */
const fn = (list) => `<table class="fn-table">${list.map(([name, syntax, what, ex]) => `<tr><td><b>${name}</b></td><td><code>${syntax}</code></td><td>${what}<div class="fn-ex">${ex}</div></td></tr>`).join('')}</table>`;
export const FORMULAS_HTML = `<h2>Fonctions des formules</h2>
<p style="color:var(--text-soft);margin:0 0 6px">Une cellule qui commence par <code>=</code> est calculée. Séparateur d'arguments : <code>;</code> (la virgule marche aussi). Les noms anglais (SUM, IF…) sont acceptés.</p>
<h3>Références</h3>
${fn([
  ['Cellule', 'B2', 'Colonne B, ligne 2 (ligne 1 = en-tête)', '=B2*2'],
  ['Plage', 'B2:D5', 'Rectangle de cellules', '=SOMME(B2:D5)'],
  ['Colonne entière', 'B:B', 'Toutes les cellules de la colonne, hors en-tête et total', '=MOYENNE(C:C)'],
  ['Opérateurs', '+ - * / ^ %', 'Calculs et puissance ; % divise par 100', '=B2*(1+20%)'],
  ['Comparaisons', '= <> < > <= >=', 'Utiles dans SI et les critères', '=SI(B2>=10;"ok";"bas")'],
])}
<h3>Tableaux des autres notes</h3>
<p style="color:var(--text-soft);margin:0 0 6px">Une formule peut lire un tableau d'une autre note : <code>[note;table;n;cellule]</code>. La note est cherchée dans le dossier de la note ouverte (un sous-dossier s'écrit <code>dossier/note</code>) ; <code>n</code> est le numéro du tableau dans la note, dans l'ordre de la page.</p>
${fn([
  ['Cellule', '[a;table;1;B2]', 'Cellule B2 du 1er tableau de la note a.md', '=[a;table;1;B2]'],
  ['Plage', '[a;table;2;B2:B9]', 'Plage du 2e tableau de a.md, dans une fonction', '=SOMME([a;table;2;B2:B9])'],
  ['Calcul', '[a;table;1;C4]*2', 'Se mélange aux cellules du tableau', '=B2-[budget;table;1;D5]'],
  ['…', '', 'Lecture de l’autre note en cours', ''],
])}
<h3>Calculs</h3>
${fn([
  ['SOMME', 'SOMME(plage; …)', 'Additionne les nombres', '=SOMME(B:B)'],
  ['MOYENNE', 'MOYENNE(plage; …)', 'Moyenne des nombres', '=MOYENNE(B2:B9)'],
  ['MIN / MAX', 'MIN(plage) · MAX(plage)', 'Plus petite / plus grande valeur', '=MAX(C:C)'],
  ['PRODUIT', 'PRODUIT(plage; …)', 'Multiplie les nombres', '=PRODUIT(B2;C2)'],
  ['ARRONDI', 'ARRONDI(nombre; chiffres)', 'Arrondit au nombre de décimales voulu', '=ARRONDI(B2/3;2)'],
  ['ABS', 'ABS(nombre)', 'Valeur absolue', '=ABS(B2-C2)'],
])}
<h3>Comptage</h3>
${fn([
  ['NB', 'NB(plage)', 'Nombre de cellules contenant un nombre', '=NB(B:B)'],
  ['NBVAL', 'NBVAL(plage)', 'Nombre de cellules non vides', '=NBVAL(A:A)'],
  ['NB.SI', 'NB.SI(plage; critère)', 'Compte les cellules qui respectent le critère', '=NB.SI(E:E;"Terminé") · =NB.SI(B:B;">10") · =NB.SI(F:F;VRAI)'],
  ['SOMME.SI', 'SOMME.SI(plage; critère; [plage à sommer])', 'Additionne selon un critère', '=SOMME.SI(A:A;"Courses";C:C)'],
])}
<h3>Logique</h3>
${fn([
  ['SI', 'SI(test; si vrai; [si faux])', 'Choisit une valeur selon une condition', '=SI(C2>100;"cher";"ok")'],
  ['ET / OU', 'ET(test; …) · OU(test; …)', 'Vrai si toutes / au moins une des conditions sont vraies', '=SI(ET(B2>0;C2>0);"oui";"non")'],
  ['NON', 'NON(test)', 'Inverse une condition', '=NON(F2)'],
  ['VRAI / FAUX', 'VRAI · FAUX', 'Valeurs logiques ; une case cochée vaut VRAI', '=NB.SI(F:F;VRAI)'],
])}
<h3>Erreurs</h3>
${fn([
  ['#DIV/0!', '', 'Division par zéro', '=B2/0'],
  ['#REF!', '', 'Cellule hors du tableau, ou note ou tableau introuvable', '=Z99 · =[inconnue;table;1;A1]'],
  ['#NOM?', '', 'Fonction inconnue', '=TOTO(B2)'],
  ['#VALEUR!', '', 'Texte là où un nombre est attendu', '="abc"*2'],
  ['#CYCLE!', '', 'La formule dépend d’elle-même', '=B2 dans B2'],
  ['#ERREUR!', '', 'Formule mal écrite', '=SOMME(B2'],
])}`;
