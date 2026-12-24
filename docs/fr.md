# Komodo

Cette intégration amène **[Komodo](https://komo.do)** — l'outil libre qui gère
vos serveurs, stacks Docker Compose et déploiements — dans Gladys : un
appareil par serveur (en ligne, processeur, mémoire, disque) et un par stack
(son état, en marche, mise à jour disponible), pour les stacks et alertes que
vous choisissez. Les scènes peuvent réagir quand une stack échoue ou quand
Komodo ouvre une alerte et — si vous l'autorisez — redéployer, démarrer,
arrêter ou redémarrer une stack ; un widget de tableau de bord montre tout le
homelab d'un coup d'œil.

Elle dialogue avec l'**API de Komodo Core** sur votre réseau local, avec une
clé d'API ; rien ne passe par le cloud.

Testée contre un vrai Komodo 2.4 (Core, Periphery et MongoDB en conteneurs,
avec des stacks de test) : les listes, les quatre opérations, un conteneur tué
dans le dos de Komodo, un healthcheck en échec, un serveur coupé, une mauvaise
clé, une clé sans la permission Execute, un déploiement qui échoue et Komodo
Core arrêté. Développée sans instance Gladys réelle : vos retours sont les
bienvenus sur [les issues](https://github.com/guim31/gladys-komodo/issues).

## Ce qu'il faut

- Gladys Assistant 5.1.0 ou plus récent.
- Komodo 1.17 ou plus récent (2.x testé), son Core joignable depuis la machine
  Gladys (port 9120 par défaut, ou derrière votre reverse proxy).
- Une clé d'API d'un utilisateur Komodo. La permission Read sur les serveurs
  et les stacks suffit pour les suivre ; piloter des stacks demande
  **Execute** sur elles.

## Mise en route

### 1. Créer une clé d'API

Dans Komodo, ouvrez votre page de profil (votre nom d'utilisateur, en haut à
droite) et créez une **API key**. Komodo affiche une **clé** (elle commence par
`K_`) et un **secret** (il commence par `S_`) — le secret une seule fois :
copiez les deux.

Pour une clé qui ne peut que lire, créez un **service user** dans Komodo
(Settings → Users), donnez-lui Read sur les serveurs et stacks à suivre, et
créez sa clé à cet endroit ; ajoutez Execute sur les stacks que Gladys pourra
piloter.

### 2. Configurer l'intégration

Dans Gladys, **Intégrations → Komodo → Configuration** :

- **Adresse de Komodo Core** : l'adresse avec laquelle vous ouvrez Komodo, par
  exemple `192.168.1.20:9120` (port 9120 s'il est omis) ou
  `https://komodo.example.com` ;
- **Clé d'API** et **Secret de l'API** ;
- **Intervalle de rafraîchissement** : 30 secondes par défaut ;
- **Autoriser le pilotage des stacks** : désactivé par défaut — Gladys ne fait
  alors que lire Komodo. Activez-le pour que les scènes et le widget puissent
  redéployer, démarrer, arrêter et redémarrer des stacks ;
- **Langue des noms** : la langue des noms des fonctionnalités, des états des
  stacks et des messages.

**Tester la connexion** lit Komodo et dit ce qu'il a trouvé.

### 3. Ajouter les appareils

Dans l'onglet **Découverte**, ajoutez les serveurs et les stacks à suivre. Ils
sont identifiés par leur identifiant Komodo : renommés dans Komodo, ils gardent
leur appareil et leur historique. Une stack supprimée puis recréée est un
nouvel appareil.

## Les appareils

### Serveurs

- **En ligne** : 1 tant que Komodo joint la Periphery du serveur ;
- **Processeur**, **Mémoire**, **Disque** : l'utilisation en pourcentage,
  telle que Komodo la mesure (tous les disques suivis par Periphery réunis).

### Stacks

- **État** : l'état donné par Komodo — En marche, Arrêtée, En mauvaise santé
  (un healthcheck en échec, ou ses conteneurs dans des états mélangés), Morte,
  Redémarrage, Non déployée, Inconnu (son serveur injoignable)…
- **En marche** : 1 quand tous les conteneurs de la stack tournent ;
- **Mise à jour disponible** : 1 quand Komodo a trouvé une image plus récente
  pour l'un de ses services (seulement si « Poll for updates » est activé pour
  la stack dans Komodo).

Une stack dont Komodo ne joint plus le serveur, ou qui a été supprimée,
apparaît injoignable.

## Tableau de bord

Le widget **Komodo** montre les serveurs en ligne, les stacks en marche et les
alertes ouvertes, puis les stacks — celles ajoutées, toutes si aucune ne l'est
— les problèmes d'abord. Une fois **Autoriser le pilotage des stacks** activé,
choisissez une stack dans ses réglages pour avoir les boutons **Redéployer**,
**Démarrer** ou **Arrêter**, et **Redémarrer** (Gladys demande d'abord
confirmation) ; **Actualiser** relit Komodo. La liste et chaque bouton peuvent
être masqués.

## Scènes

### Déclencheurs

- **Stack en échec** : une stack passe en mauvaise santé, morte ou en
  redémarrage, ou une stack en marche s'arrête d'elle-même (son unique conteneur a planté). Une opération demandée par Gladys, ou lancée dans Komodo lui-même (son interface, une procédure, une planification), ne déclenche rien.
  Peut être limité à un appareil stack. Variables : stack, état (le mot de Komodo : unhealthy, dead, restarting, stopped), serveur.
- **Nouvelle alerte Komodo** : Komodo lève une alerte — serveur injoignable, processeur, mémoire ou disque au-dessus de ses seuils, Docker indisponible, stack en mauvaise santé ou qui change d'état, mise à jour disponible, build, procédure ou action en échec… — ou une alerte ouverte passe d'avertissement à critique. Peut être limité
  à un type et à un niveau (avertissement ou critique). Variables : type
  d'alerte, niveau, ressource et une description prête à envoyer.

Les alertes sont celles qu'enregistre Komodo, dans sa page Alerts : leurs seuils et les ressources qui
les envoient se règlent dans Komodo. Les stacks et les alertes sont suivies
que leurs appareils soient ajoutés ou non.

### Actions

Disponibles une fois **Autoriser le pilotage des stacks** activé :

- **Redéployer une stack** : la redéploie (tire ses images si la stack est
  réglée ainsi dans Komodo) ;
- **Démarrer une stack**, **Arrêter une stack**, **Redémarrer une stack**.

L'action attend que Komodo l'ait terminée (100 secondes au plus ; au-delà,
elle continue dans Komodo). Les sorties sont le nom de la stack et son état
ensuite. Un échec (Komodo signale une erreur, permission Execute manquante…)
s'arrête en rouge avec la raison.

### Idées de scènes

- Me prévenir avec le nom de la stack quand une stack échoue.
- M'envoyer la description de chaque alerte Komodo critique.
- Redéployer la stack multimédia chaque dimanche soir, pour appliquer les
  nouvelles images.
- Redémarrer la stack du pont domotique quand son alerte Komodo s'ouvre.

## Dépannage

- **Komodo Core ne répond pas** : vérifiez l'adresse depuis la machine Gladys
  (le port 9120 doit lui être ouvert, ou utilisez l'adresse de votre reverse
  proxy).
- **Clé d'API ou secret refusé** : la clé a été supprimée, a expiré, ou le
  secret est faux. Komodo bloque une adresse quelques secondes après cinq
  tentatives refusées : l'intégration ne réessaie pas avant le rafraîchissement
  suivant.
- **Aucune stack ou aucun serveur** : l'utilisateur de la clé n'a pas Read sur
  eux.
- **L'utilisateur de la clé d'API n'a pas la permission** : donnez-lui Execute
  sur la stack, dans Komodo.
- **Komodo signale un échec** : l'exécution a eu lieu et a échoué ; son
  journal est dans les Updates de la stack dans Komodo.
- **Logs** : réglez `LOG_LEVEL=debug` sur l'intégration pour voir chaque
  lecture.

## Limites

- Un seul Komodo Core par intégration.
- Les deployments (conteneurs seuls), builds, repos et procédures ne sont pas
  des appareils ; leurs alertes arrivent quand même au déclencheur **Nouvelle alerte Komodo**.
- Les stacks Swarm sont listées, sans le détail par nœud.
- Chaque rafraîchissement envoie cinq petites requêtes à Komodo Core.
- Sans lien avec le projet Komodo ni ses auteurs.
