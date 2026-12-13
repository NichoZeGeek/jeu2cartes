<?php
// Simply Play Cards — back-office (comme Cuenta mi !) : administration en ligne des deux bases (parties et comptes).
// Accès protégé par la clé 'admin_key' de api/config.php. N'affiche jamais les cartes ni les messages des joueurs.
define('SPC', 1);
require __DIR__ . '/../api/lib.php';
require __DIR__ . '/../api/acct.php';
header('Cache-Control: no-store'); header('X-Robots-Tag: noindex, nofollow'); header('Content-Type: text/html; charset=utf-8');
$https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');
session_name('spc_admin'); session_set_cookie_params(['lifetime' => 0, 'path' => '/', 'secure' => $https, 'httponly' => true, 'samesite' => 'Strict']);
session_start();

function h($s) { return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8'); }
function fd($ms) { return $ms ? date('d/m/Y H:i', (int)($ms / 1000)) : '—'; }
function page($title, $body) {
    echo '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>' . h($title) . '</title><link rel="stylesheet" href="admin.css"></head><body><main>' . $body . '</main></body></html>'; exit;
}
function back($msg = '', $q = '') { if ($msg !== '') $_SESSION['flash'] = $msg; header('Location: index.php' . $q); exit; }

$key = (string)cfg('admin_key');
if (strlen($key) < 12) page('Back-office désactivé', '<h1>Back-office désactivé</h1><div class="card"><p>Pour l’activer, renseignez dans <code>api/config.php</code> :</p><pre>\'admin_key\' =&gt; \'une-longue-phrase-secrète-d-au-moins-12-caractères\',</pre><p>Puis rechargez cette page.</p></div>');

$ip = $_SERVER['REMOTE_ADDR'] ?? '?'; $now = nowms();
try { pdo(); } catch (Throwable $e) { page('Base inaccessible', '<h1>Base des parties inaccessible</h1><div class="card"><p class="err">Vérifiez les identifiants de la base dans <code>api/config.php</code>.</p></div>'); }
if (($_POST['act'] ?? '') === 'login') {
    try { limitCheck('admin:' . $ip, 5); } catch (HttpError $e) { page('Connexion', '<h1>Connexion</h1><div class="card"><p class="err">Trop d’essais. Réessayez dans 10 minutes.</p></div>'); }
    if (same((string)($_POST['key'] ?? ''), $key)) { limitClear('admin:' . $ip); session_regenerate_id(true); $_SESSION = ['ok' => 1, 't' => time(), 'csrf' => bin2hex(random_bytes(16))]; back(); }
    limitHit('admin:' . $ip, 600000); usleep(700000); $loginErr = true;
}
if (empty($_SESSION['ok']) || time() - ($_SESSION['t'] ?? 0) > 3600) {
    $_SESSION = [];
    page('Connexion', '<h1>Simply Play Cards · back-office</h1><div class="card"><form method="post"><label for="k">Clé d’accès</label><input id="k" type="password" name="key" autocomplete="current-password" autofocus><input type="hidden" name="act" value="login">' . (!empty($loginErr) ? '<p class="err">Clé incorrecte.</p>' : '') . '<button class="p">Entrer</button></form></div>');
}
$_SESSION['t'] = time(); $csrf = $_SESSION['csrf'];
if ($_SERVER['REQUEST_METHOD'] === 'POST' && !same((string)($_POST['csrf'] ?? ''), $csrf)) { http_response_code(403); page('Refusé', '<h1>Refusé</h1><p>Session invalide. <a href="index.php">Revenir</a></p>'); }
$act = $_POST['act'] ?? '';
if ($act === 'logout') { $_SESSION = []; session_destroy(); back(); }
$F = '<input type="hidden" name="csrf" value="' . h($csrf) . '">';

/* ---------- réglages ---------- */
if ($act === 'settings') {
    $t = (int)($_POST['ttl'] ?? 0); $lp = (int)($_POST['lp'] ?? -1);
    if ($t < 7 || $t > 3650) back('Durée invalide (7 à 3650 jours).');
    if ($lp < 0 || $lp > 25) back('Attente longue invalide (0 à 25 secondes).');
    setSetting('ttl_days', $t); setSetting('longpoll', $lp); back('Réglages enregistrés.');
}
/* ---------- parties ---------- */
$tg = T('games'); $tm = T('members');
if (in_array($act, ['gdel', 'grestore', 'gask', 'gpurge', 'gaskidle'], true)) {
    $ids = array_values(array_filter((array)($_POST['ids'] ?? []), function ($i) { return is_string($i) && preg_match('/^[a-z0-9]{6,16}$/', $i); }));
    if ($act === 'gaskidle') { $lim = $now - ttlDays() * 86400000; $ids = array_map(function ($r) { return $r['id']; }, rows("SELECT id FROM $tg WHERE (deleted_at>0 AND deleted_at<?) OR (deleted_at=0 AND seen_at<?)", [$now - 30 * 86400000, $lim])); $act = 'gask'; }
    if (!$ids) back('Aucune partie sélectionnée.');
    if ($act === 'gdel') { foreach ($ids as $i) q("UPDATE $tg SET deleted_at=?, ver=ver+1, mver=mver+1 WHERE id=? AND deleted_at=0", [$now, $i]); back(count($ids) . ' partie(s) supprimée(s) (restaurables pendant 30 jours).'); }
    if ($act === 'grestore') { foreach ($ids as $i) q("UPDATE $tg SET deleted_at=0, seen_at=?, ver=ver+1, mver=mver+1 WHERE id=?", [$now, $i]); back(count($ids) . ' partie(s) restaurée(s).'); }
    if ($act === 'gpurge') { foreach (array_slice($ids, 0, 500) as $i) deleteGame($i); back(count($ids) . ' partie(s) effacée(s) définitivement.'); }
    $li = ''; foreach (array_slice($ids, 0, 500) as $i) { $g = row("SELECT title,created_at,seen_at FROM $tg WHERE id=?", [$i]); if ($g) $li .= '<li><b>' . h($g['title']) . '</b> <span class="m">· créée le ' . fd($g['created_at']) . ' · vue le ' . fd($g['seen_at']) . '</span><input type="hidden" name="ids[]" value="' . h($i) . '"></li>'; }
    page('Effacer définitivement', '<h1>Effacer définitivement ?</h1><div class="card"><form method="post">' . $F . '<input type="hidden" name="act" value="gpurge"><p class="err"><b>Effacement définitif</b> de ces parties (états, joueurs, discussions). Impossible à annuler.</p><ul>' . $li . '</ul><div class="row"><button class="d">Effacer définitivement</button><a class="btn" href="index.php">Annuler</a></div></form></div>');
}
/* ---------- comptes ---------- */
$acctOk = true; $acctErr = '';
try { aval('SELECT COUNT(*) FROM ' . AT('accounts')); } catch (Throwable $e) { $acctOk = false; $acctErr = 'Base des comptes inaccessible : vérifiez acct_db_* dans api/config.php.'; }
if ($acctOk && $act === 'acct_tog') { $id = (string)($_POST['id'] ?? ''); aq('UPDATE ' . AT('accounts') . ' SET active=1-active WHERE id=?', [$id]); aq('DELETE FROM ' . AT('sessions') . ' WHERE account_id=?', [$id]); back('Compte mis à jour.'); }
if ($acctOk && $act === 'acct_ask') { $a = arow('SELECT * FROM ' . AT('accounts') . ' WHERE id=?', [(string)($_POST['id'] ?? '')]); if (!$a) back('Compte introuvable.');
    page('Supprimer un compte', '<h1>Supprimer le compte ?</h1><div class="card"><form method="post">' . $F . '<input type="hidden" name="act" value="acct_del"><input type="hidden" name="id" value="' . h($a['id']) . '"><p class="err"><b>Suppression définitive</b> du compte <code>' . h($a['email']) . '</code> (' . h($a['pseudo']) . ') et de son coffre. Les parties elles-mêmes ne sont pas supprimées.</p><div class="row"><button class="d">Supprimer le compte</button><a class="btn" href="index.php">Annuler</a></div></form></div>'); }
if ($acctOk && $act === 'acct_del') { acctDelete((string)($_POST['id'] ?? '')); back('Compte supprimé.'); }
if ($acctOk && $act === 'acct_prep') {
    $rq = arow('SELECT r.id, a.email, a.pseudo FROM ' . AT('resets') . ' r JOIN ' . AT('accounts') . ' a ON a.id=r.account_id WHERE r.id=? AND r.used_at=0', [(string)($_POST['rid'] ?? '')]);
    if (!$rq) back('Demande introuvable ou déjà traitée.');
    $tok = acctPrepareReset($rq['id']);
    $link = ($https ? 'https://' : 'http://') . ($_SERVER['HTTP_HOST'] ?? 'localhost') . '/#/reset/' . $tok;
    $msg = "Bonjour " . $rq['pseudo'] . ",\n\nTu as demandé à réinitialiser le mot de passe de ton compte Simply Play Cards.\nClique sur ce lien pour en choisir un nouveau (valable 24 h, une seule fois) :\n\n" . $link . "\n\nTes parties sont conservées.\nSi tu n’es pas à l’origine de cette demande, ignore ce message.";
    page('E-mail à envoyer', '<h1>E-mail à envoyer</h1><div class="card"><p class="m">Le lien est à usage unique et valable 24 h. <b>Il ne sera plus affiché</b> : copiez le message maintenant.</p><p><b>Destinataire</b><br><code>' . h($rq['email']) . '</code></p><p><b>Objet</b><br>Simply Play Cards : réinitialisation de ton mot de passe</p><textarea readonly rows="11">' . h($msg) . '</textarea><div class="row"><a class="btn" href="index.php">Retour</a></div></div>');
}
if ($acctOk && $act === 'acct_rdel') { aq('DELETE FROM ' . AT('resets') . ' WHERE id=?', [(string)($_POST['rid'] ?? '')]); back('Demande écartée.'); }

/* ---------- affichage ---------- */
$flash = $_SESSION['flash'] ?? ''; unset($_SESSION['flash']);
$f = $_GET['f'] ?? 'all'; $qs = trim((string)($_GET['q'] ?? ''));
$games = rows("SELECT g.id,g.title,g.status,g.seats,g.pub,g.meta,g.created_at,g.seen_at,g.deleted_at,g.host_seen,(SELECT COUNT(*) FROM $tm m WHERE m.game_id=g.id AND m.quit=0) AS nm FROM $tg g ORDER BY g.seen_at DESC LIMIT 2000");
$lim = $now - ttlDays() * 86400000;
$cnt = ['all' => 0, 'live' => 0, 'idle' => 0, 'del' => 0]; $list = [];
foreach ($games as $g) {
    $del = (int)$g['deleted_at'] > 0; $idle = !$del && (int)$g['seen_at'] < $lim; $live = !$del && $now - (int)$g['host_seen'] < 60000;
    $cnt['all']++; if ($live) $cnt['live']++; if ($idle) $cnt['idle']++; if ($del) $cnt['del']++;
    if (($f === 'live' && !$live) || ($f === 'idle' && !$idle) || ($f === 'del' && !$del)) continue;
    if ($qs !== '' && mb_stripos($g['title'], $qs) === false && $g['id'] !== $qs) continue;
    $g['_live'] = $live; $g['_idle'] = $idle; $g['_del'] = $del; $list[] = $g;
}
$nacc = $acctOk ? (int)aval('SELECT COUNT(*) FROM ' . AT('accounts')) : 0;
$sepAcct = cfg('acct_db_name') || cfg('acct_dsn');
$html = '<div class="top"><h1>Simply Play Cards · back-office</h1><form method="post">' . $F . '<input type="hidden" name="act" value="logout"><button>Se déconnecter</button></form></div>';
if ($flash) $html .= '<div class="flash">' . h($flash) . '</div>';
$html .= '<div class="stats"><div><b>' . $cnt['all'] . '</b><span>parties</span></div><div><b>' . $cnt['live'] . '</b><span>jouées en ce moment</span></div><div><b>' . (int)val("SELECT COUNT(*) FROM $tm WHERE quit=0") . '</b><span>joueurs inscrits</span></div><div><b>' . $nacc . '</b><span>comptes</span></div></div>';
$html .= '<div class="card"><h2>Bases de données</h2><p class="m">Parties : <code>' . h(isMy() ? (cfg('db_name') ?: 'MySQL') : 'SQLite') . '</code> (tables <code>' . h(T('')) . '*</code>) · Comptes : ' . ($sepAcct ? '<b>base séparée</b> <code>' . h(cfg('acct_db_name') ?: 'dsn') . '</code>' : 'dans la base des parties') . ' (tables <code>' . h(AT('')) . '*</code>)' . ($acctErr ? ' · <span class="err">' . h($acctErr) . '</span>' : '') . '</p></div>';
// réglages
$html .= '<div class="card"><h2>Réglages</h2><form method="post" class="row">' . $F . '<input type="hidden" name="act" value="settings"><label>Parties inactives après <input type="number" name="ttl" min="7" max="3650" value="' . ttlDays() . '" style="width:90px"> jours</label><label>Attente longue <input type="number" name="lp" min="0" max="25" value="' . longpollSec() . '" style="width:70px"> s</label><button>Enregistrer</button></form><p class="m">L’attente longue rend le jeu à distance plus réactif (réponse dès qu’un joueur agit). Mettez 0 si l’hébergement limite le nombre de connexions : les téléphones interrogeront alors le serveur chaque seconde.</p></div>';
// parties
$tabs = ''; foreach (['all' => 'Toutes', 'live' => 'En cours', 'idle' => 'Inactives', 'del' => 'Supprimées'] as $k => $l) $tabs .= '<a class="btn' . ($f === $k ? ' on' : '') . '" href="?f=' . $k . '">' . $l . ' (' . $cnt[$k] . ')</a>';
$html .= '<div class="card"><h2>Parties</h2><div class="row">' . $tabs . '<form method="get" class="row" style="margin:0"><input type="hidden" name="f" value="' . h($f) . '"><input type="search" name="q" placeholder="Titre ou identifiant" value="' . h($qs) . '"><button>Chercher</button></form></div>';
$html .= '<form method="post">' . $F . '<div class="scroll"><table><thead><tr><th></th><th>Titre</th><th>Créée</th><th>Dernière activité</th><th>Joueurs</th><th>État</th><th>Score</th></tr></thead><tbody>';
foreach (array_slice($list, 0, 500) as $g) {
    $seats = jdec($g['seats']) ?: []; $nh = 0; foreach ($seats as $s) if (($s['k'] ?? '') === 'h') $nh++; $pub = jdec($g['pub']); $meta = jdec($g['meta']) ?: [];
    $etat = $g['_del'] ? '<span class="err">supprimée ' . fd($g['deleted_at']) . '</span>' : ($g['status'] === 'lobby' ? 'salon' : (($pub['phase'] ?? '') === 'over' ? 'terminée' : 'en cours')) . ($g['_live'] ? ' <span class="ok">● en direct</span>' : '') . ($g['_idle'] ? ' <span class="m">inactive</span>' : '');
    $sc = is_array($pub) ? (int)($pub['scores'][0] ?? 0) . ' – ' . (int)($pub['scores'][1] ?? 0) . ' <span class="m">manche ' . (int)($pub['round'] ?? 0) . ', partie n°' . (int)($meta['match'] ?? 1) . '</span>' : '—';
    $html .= '<tr><td><input type="checkbox" name="ids[]" value="' . h($g['id']) . '" aria-label="Sélectionner"></td><td><b>' . h($g['title']) . '</b><br><span class="m">' . h($g['id']) . '</span></td><td>' . fd($g['created_at']) . '</td><td>' . fd($g['seen_at']) . '</td><td>' . $nh . ' humain(s), ' . (4 - $nh) . ' IA <span class="m">(' . (int)$g['nm'] . ' inscrits)</span></td><td>' . $etat . '</td><td>' . $sc . '</td></tr>';
}
if (!$list) $html .= '<tr><td colspan="7" class="m">Aucune partie.</td></tr>';
$html .= '</tbody></table></div><div class="row"><button name="act" value="gdel">Supprimer la sélection</button><button name="act" value="grestore">Restaurer la sélection</button><button class="d" name="act" value="gask">Effacer définitivement…</button></div></form>';
$html .= '<form method="post" class="row">' . $F . '<input type="hidden" name="act" value="gaskidle"><button class="d">Effacer les parties inactives depuis plus de ' . ttlDays() . ' jours et les supprimées depuis 30 jours…</button></form></div>';
// comptes
if ($acctOk) {
    $req = arows('SELECT r.id,r.requested_at,r.prepared_at,a.email,a.pseudo FROM ' . AT('resets') . ' r JOIN ' . AT('accounts') . ' a ON a.id=r.account_id WHERE r.used_at=0 ORDER BY r.requested_at DESC LIMIT 50');
    $html .= '<div class="card"><h2>Comptes</h2>';
    if ($req) { $html .= '<p><b>Demandes de nouveau mot de passe</b></p>'; foreach ($req as $r) $html .= '<form method="post" class="row">' . $F . '<input type="hidden" name="rid" value="' . h($r['id']) . '"><span><b>' . h($r['pseudo']) . '</b> <code>' . h($r['email']) . '</code> <span class="m">le ' . fd($r['requested_at']) . ($r['prepared_at'] ? ' · lien déjà préparé' : '') . '</span></span><button name="act" value="acct_prep">Préparer l’e-mail</button><button name="act" value="acct_rdel">Écarter</button></form>'; }
    $accs = arows('SELECT id,email,pseudo,created_at,last_login,active,ngames FROM ' . AT('accounts') . ' ORDER BY last_login DESC LIMIT 1000');
    $html .= '<div class="scroll"><table><thead><tr><th>Pseudo</th><th>E-mail</th><th>Créé</th><th>Dernière connexion</th><th>Parties</th><th>État</th><th></th></tr></thead><tbody>';
    foreach ($accs as $a) $html .= '<tr><td><b>' . h($a['pseudo']) . '</b></td><td><code>' . h($a['email']) . '</code></td><td>' . fd($a['created_at']) . '</td><td>' . fd($a['last_login']) . '</td><td>' . (int)$a['ngames'] . '</td><td>' . ((int)$a['active'] ? 'actif' : '<span class="err">désactivé</span>') . '</td><td><form method="post" class="row" style="margin:0">' . $F . '<input type="hidden" name="id" value="' . h($a['id']) . '"><button name="act" value="acct_tog">' . ((int)$a['active'] ? 'Désactiver' : 'Réactiver') . '</button><button class="d" name="act" value="acct_ask">Supprimer…</button></form></td></tr>';
    if (!$accs) $html .= '<tr><td colspan="7" class="m">Aucun compte.</td></tr>';
    $html .= '</tbody></table></div></div>';
}
page('Simply Play Cards · back-office', $html);
