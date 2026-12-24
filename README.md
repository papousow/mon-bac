# MON BAC

Site de révision du Baccalauréat (Mali). Les comptes, les sujets et les corrigés sont gérés par Supabase.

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
