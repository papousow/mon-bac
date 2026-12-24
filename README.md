# MON BAC

Site de révision du Baccalauréat (Mali). Les comptes, les sujets et les corrigés sont gérés par Supabase.

## Notification des nouveaux sujets (v73)
Quand un sujet (ou un lot) est déposé sur le site, chaque élève reçoit un seul message dans sa Messagerie (type « nouveau », icône 🆕) et la pastille de la Messagerie s'allume. Aucun bandeau pour ces messages. Le message est écrit par la base (tâche automatique chaque minute, 3 minutes de calme après le dernier ajout) : le site se contente de l'afficher. Cache du service worker : `monbac-v73`.

## Chaîne WhatsApp (v72)
Trois liens vers la chaîne WhatsApp « MON BAC » (adresse publique, pas un secret) : bouton « Rejoindre la chaîne WhatsApp » sur l'accueil, « Chaîne WhatsApp » dans le menu mobile et dans la liste déroulante du compte. Ils s'ouvrent dans un nouvel onglet. Cache du service worker : `monbac-v72`.

## Application installable (v71)

Le site s'installe comme une application, sans magasin d'applications : `manifest.webmanifest`, `icons/`, `sw.js` (service worker) et `install.js` (bouton « Installer MON BAC »).
Android : proposition d'installation du navigateur. iPhone : Safari > Partager > « Sur l'écran d'accueil ».
Le service worker ne touche qu'aux fichiers du site (même adresse, méthode GET), demande toujours le réseau en premier (les mises à jour arrivent dès la prochaine ouverture) et ne sert le cache que hors connexion. Aucune clé, aucun PDF.
