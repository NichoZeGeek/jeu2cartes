<?php
// Simply Play Cards — configuration du serveur. Exemple (copier en config.php) : avec les identifiants de vos bases IONOS.
// Lors des mises à jour, NE PAS écraser ce fichier.
if (!defined('SPC')) { http_response_code(403); exit; }

return [
    // Base des PARTIES (obligatoire) : parties, joueurs, états de jeu, discussions.
    'db_host' => 'localhost', 'db_port' => 3306, 'db_name' => 'NOM_BASE_PARTIES', 'db_user' => 'UTILISATEUR', 'db_pass' => 'MOT_DE_PASSE',
    'prefix'  => 'sp_',

    // Base des COMPTES (identifiants et mots de passe), séparée comme dans Cuenta mi !.
    // Laissez 'acct_db_name' vide pour utiliser la base des parties (tables « sa_ »).
    'acct_db_name' => '', 'acct_db_host' => '', 'acct_db_user' => '', 'acct_db_pass' => '',
    'acct_prefix' => 'sa_',
    // Clé de chiffrement des coffres de comptes (facultatif : sinon api/acct_key.php est créé au premier usage).
    'acct_key' => '',

    // Back-office /admin : phrase secrète d'au moins 12 caractères (laisser vide = back-office désactivé).
    'admin_key' => '',

    'ttl_days' => 365,     // parties inactives depuis ce nombre de jours : proposées à la suppression dans /admin
    'longpoll' => 12,      // secondes d'attente longue de la synchronisation (0 = sondage simple chaque seconde)
    'trust_proxy' => false,
];
