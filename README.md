# MON BAC

Site de révision du Baccalauréat (Mali). Les comptes, les sujets et les corrigés sont gérés par Supabase.

## Menu de gauche défilable et case du lot vidée (v83)

Sur ordinateur, quand le menu de gauche est plus haut que la fenêtre, une barre de défilement dorée et deux boutons ronds ⬆ ⬇ apparaissent ; les flèches ↑ ↓ du clavier font aussi défiler le menu quand la souris est dessus. Dans l'espace admin, une fois un lot publié, la case « Zip du lot », l'aperçu et la barre sont vidés et le bouton « Envoyer et publier le lot » s'éteint (en cas d'arrêt à mi-parcours, le zip reste choisi pour relancer).
Fichiers : `modern.js`, `modern.css`, `lot.js`, `index.html`, cache `monbac-v83`.

## PDF en lecture seule (v82)

Les PDF des sujets et des corrigés s'ouvrent dans un lecteur intégré à MON BAC (`lecteur.js`, bibliothèque pdf.js 6.2.108 sous licence Apache-2.0 dans `lib/pdfjs/`, avec ses polices et décodeurs d'images). Pas de bouton Télécharger, Imprimer ou Enregistrer, pas de lien direct vers le fichier, pas d'onglet du navigateur : les pages sont dessinées sur l'écran. Clic droit, copier, glisser, Ctrl/Cmd + S / P / U et l'impression de la page sont bloqués ; le bouton Imprimer de la fenêtre du sujet est masqué quand le document est un PDF.
Le fichier est lu avec la session de l'élève (route `storage/v1/object/authenticated/`) ; si le navigateur bloque cette réponse, repli sur un lien signé de 2 minutes, jamais écrit dans la page. Sans lecteur (navigateur trop ancien), le PDF ne s'ouvre pas : le message invite à mettre à jour le navigateur.
Limites : une capture d'écran reste possible, et une personne technique peut copier la réponse du serveur depuis l'outil réseau de son navigateur. Les fichiers Word et les photos isolées gardent leur ouverture actuelle. Les PDF du rapport payant « Objectif BAC 2027 » gardent leur bouton « Télécharger en PDF » (décision du DG attendue).
Fichiers : `lecteur.js`, `lib/pdfjs/`, `supabase.js` (clic sur un lien `sb:` PDF), `app.js` (`printViewer`), `index.html` (CSP : `'wasm-unsafe-eval'`), `styles.css`, cache `monbac-v82`.

## Menu à gauche sur ordinateur (v74)

Sur écran large (plus de 900 px), le menu des rubriques est une barre fixe à gauche, toujours visible : mêmes groupes que le tiroir du téléphone (Sujets du Bac, Réviser, Mon espace), l'élève (nom, série) en haut, « Se déconnecter » en bas. La barre du haut ne garde que la marque, le bouton Pass et la liste du compte. Sur téléphone et petite fenêtre (900 px et moins), rien ne change : bouton 3 traits et tiroir.
La liste du compte (Papou ▾) ne dépasse plus le bas de la fenêtre : elle défile à l'intérieur, donc « Se déconnecter » reste atteignable (corrige le cas d'une fenêtre peu haute).
Fichiers : `modern.css` (bloc v74), `app.js` (`toggleUserDropdown`), cache `monbac-v74`.

## Notification des nouveaux sujets (v73)
Quand un sujet (ou un lot) est déposé sur le site, chaque élève reçoit un seul message dans sa Messagerie (type « nouveau », icône 🆕) et la pastille de la Messagerie s'allume. Aucun bandeau pour ces messages. Le message est écrit par la base (tâche automatique chaque minute, 3 minutes de calme après le dernier ajout) : le site se contente de l'afficher. Cache du service worker : `monbac-v73`.

## Chaîne WhatsApp (v72)
Trois liens vers la chaîne WhatsApp « MON BAC » (adresse publique, pas un secret) : bouton « Rejoindre la chaîne WhatsApp » sur l'accueil, « Chaîne WhatsApp » dans le menu mobile et dans la liste déroulante du compte. Ils s'ouvrent dans un nouvel onglet. Cache du service worker : `monbac-v72`.

## Application installable (v71)

Le site s'installe comme une application, sans magasin d'applications : `manifest.webmanifest`, `icons/`, `sw.js` (service worker) et `install.js` (bouton « Installer MON BAC »).
Android : proposition d'installation du navigateur. iPhone : Safari > Partager > « Sur l'écran d'accueil ».
Le service worker ne touche qu'aux fichiers du site (même adresse, méthode GET), demande toujours le réseau en premier (les mises à jour arrivent dès la prochaine ouverture) et ne sert le cache que hors connexion. Aucune clé, aucun PDF.
