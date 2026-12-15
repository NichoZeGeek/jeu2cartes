<?php
// Simply Play Cards — COMPTES : base SÉPARÉE de celle des parties (identifiants, mots de passe, coffre chiffré).
// Repris de Cuenta mi ! : sans 'acct_db_name' dans config.php, les tables « sa_ » vont dans la base des parties (moins étanche, mais fonctionne tout de suite).
// Le coffre d'un compte contient le profil (pseudo, avatar, dos, styles) et la liste des parties (jetons d'accès), chiffrés en AES-256-GCM. Ne pas appeler directement.
if (!defined('SPC')) { http_response_code(403); exit; }

function ap() {
    static $p = null; if ($p) return $p;
    $dsn = cfg('acct_dsn');
    try {
        if ($dsn) $p = new PDO($dsn);
        elseif (cfg('acct_db_name')) $p = new PDO('mysql:host=' . (cfg('acct_db_host') ?: cfg('db_host')) . ';port=' . (int)(cfg('acct_db_port') ?: (cfg('db_port') ?: 3306)) . ';dbname=' . cfg('acct_db_name') . ';charset=utf8mb4', cfg('acct_db_user') ?: cfg('db_user'), cfg('acct_db_pass') ?: cfg('db_pass'), [PDO::ATTR_TIMEOUT => 8]);
        else return $p = pdo();
    } catch (Throwable $e) { error_log('Simply Play Cards : base des comptes inaccessible : ' . $e->getMessage()); throw E(500, 'acct_db'); }
    $p->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $p->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
    if (strpos((string)$dsn, 'sqlite:') === 0) { $p->exec('PRAGMA busy_timeout=8000'); $p->exec('PRAGMA journal_mode=WAL'); }
    else { $p->setAttribute(PDO::ATTR_EMULATE_PREPARES, false); $p->exec('SET NAMES utf8mb4'); }
    return $p;
}
function amy() { $d = (string)(cfg('acct_dsn') ?: ''); if ($d !== '') return strpos($d, 'sqlite:') !== 0; if (cfg('acct_db_name')) return true; return isMy(); }
function AT($n) { return (cfg('acct_prefix') ?: 'sa_') . $n; }
function aq($sql, $params = []) { acctSchema(); $st = ap()->prepare($sql); $st->execute($params); return $st; }
function arow($sql, $p = []) { $r = aq($sql, $p)->fetch(); return $r ? fixRow($r) : null; }
function arows($sql, $p = []) { return array_map('fixRow', aq($sql, $p)->fetchAll()); }
function aval($sql, $p = []) { $r = aq($sql, $p)->fetch(PDO::FETCH_NUM); return $r ? $r[0] : null; }
function acctSchema() {
    static $done = false; if ($done) return; $done = true;
    $p = ap(); $t = AT('accounts');
    try { $p->query("SELECT 1 FROM $t LIMIT 1"); return; } catch (Throwable $e) {}
    $my = amy(); $eng = $my ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4' : ''; $big = $my ? 'BIGINT' : 'INTEGER'; $txt = $my ? 'MEDIUMTEXT' : 'TEXT';
    try { foreach ([
        "CREATE TABLE IF NOT EXISTS $t(id VARCHAR(16) PRIMARY KEY, email VARCHAR(190) NOT NULL, pseudo VARCHAR(60), pw_hash VARCHAR(255), created_at $big, last_login $big DEFAULT 0, active TINYINT DEFAULT 1, vault $txt, vrev $big DEFAULT 0, ngames INT DEFAULT 0, UNIQUE (email))$eng",
        'CREATE TABLE IF NOT EXISTS ' . AT('sessions') . "(th VARCHAR(64) PRIMARY KEY, account_id VARCHAR(16), created_at $big, seen_at $big)$eng",
        'CREATE TABLE IF NOT EXISTS ' . AT('resets') . "(id VARCHAR(16) PRIMARY KEY, account_id VARCHAR(16), requested_at $big, token_hash VARCHAR(64), expires_at $big DEFAULT 0, used_at $big DEFAULT 0, prepared_at $big DEFAULT 0)$eng",
    ] as $sql) $p->exec($sql); }
    catch (Throwable $e) { error_log('Simply Play Cards : création des tables de comptes impossible : ' . $e->getMessage()); throw E(500, 'acct_db'); }
}

/* ---------- chiffrement du coffre : clé maître (config.php, sinon api/acct_key.php créé au premier usage) ---------- */
function acctMaster() {
    static $k = null; if ($k) return $k;
    $c = cfg('acct_key');
    if (!is_string($c) || strlen($c) < 16) {
        $f = __DIR__ . '/acct_key.php';
        if (is_file($f)) $c = include $f;
        if (!is_string($c) || strlen($c) < 16) {
            $c = bin2hex(random_bytes(32));
            if (@file_put_contents($f, "<?php\n// Clé maître de chiffrement des coffres de comptes. NE JAMAIS PERDRE NI DIFFUSER CE FICHIER (sans lui, les coffres sont illisibles).\nif (!defined('SPC')) { http_response_code(403); exit; }\nreturn '" . $c . "';\n", LOCK_EX) === false) throw E(500, 'acct_key');
            @chmod($f, 0600);
        }
    }
    return $k = hash('sha256', 'spc-acct|' . $c, true);
}
function aenc($plain, $aad) {
    $iv = random_bytes(12); $tag = '';
    $ct = openssl_encrypt($plain, 'aes-256-gcm', acctMaster(), OPENSSL_RAW_DATA, $iv, $tag, $aad, 16);
    if ($ct === false) throw E(500, 'crypto');
    return 'v1:' . base64_encode($iv . $tag . $ct);
}
function adec($s, $aad) {
    if (!is_string($s) || strncmp($s, 'v1:', 3) !== 0) return null; $b = base64_decode(substr($s, 3), true); if ($b === false || strlen($b) < 28) return null;
    $r = openssl_decrypt(substr($b, 28), 'aes-256-gcm', acctMaster(), OPENSSL_RAW_DATA, substr($b, 0, 12), substr($b, 12, 16), $aad);
    return $r === false ? null : $r;
}

/* ---------- comptes ---------- */
function acctEmail($v) { $e = strtolower(trim(str($v))); if (strlen($e) > 190 || !filter_var($e, FILTER_VALIDATE_EMAIL)) throw E(400, 'bad_email'); return $e; }
function acctPseudo($v) { $n = slice(jtrim(str($v)), 40); if ($n === '') throw E(400, 'bad_pseudo'); return $n; }
function acctPw($v) { $p = str($v); if (strlen($p) < 8 || strlen($p) > 200) throw E(400, 'bad_acct_pw'); return $p; }
function acctOut($a) { return ['id' => $a['id'], 'email' => $a['email'], 'pseudo' => $a['pseudo']]; }
function acctNewSession($id) { $t = mkToken(); $now = nowms(); aq('INSERT INTO ' . AT('sessions') . '(th,account_id,created_at,seen_at) VALUES(?,?,?,?)', [sha($t), $id, $now, $now]); return $t; }
function acctAuth() {
    $tok = bearer(); if ($tok === '') throw E(401, 'unauthorized');
    $s = arow('SELECT * FROM ' . AT('sessions') . ' WHERE th=?', [sha($tok)]); $now = nowms();
    if (!$s || $now - (int)$s['seen_at'] > 365 * 86400000) throw E(401, 'unauthorized');
    $a = arow('SELECT * FROM ' . AT('accounts') . ' WHERE id=?', [$s['account_id']]); if (!$a || !(int)$a['active']) throw E(401, 'unauthorized');
    if ($now - (int)$s['seen_at'] > 3600000) aq('UPDATE ' . AT('sessions') . ' SET seen_at=? WHERE th=?', [$now, $s['th']]);
    $a['_th'] = $s['th']; return $a;
}
function acctSignup($b, $ip) {
    limitCheck('acctnew' . $ip, 10); limitHit('acctnew' . $ip, 3600000);
    $email = acctEmail(G($b, 'email')); $pseudo = acctPseudo(G($b, 'pseudo')); $pw = acctPw(G($b, 'password'));
    if (arow('SELECT id FROM ' . AT('accounts') . ' WHERE email=?', [$email])) throw E(409, 'email_taken');
    $id = rid(12); $now = nowms();
    aq('INSERT INTO ' . AT('accounts') . '(id,email,pseudo,pw_hash,created_at,last_login,active,vault,vrev) VALUES(?,?,?,?,?,?,1,NULL,0)', [$id, $email, $pseudo, password_hash($pw, PASSWORD_DEFAULT), $now, $now]);
    return ['token' => acctNewSession($id), 'account' => ['id' => $id, 'email' => $email, 'pseudo' => $pseudo], 'vrev' => 0];
}
function acctLogin($b, $ip) {
    $email = strtolower(trim(str(G($b, 'email')))); $pw = str(G($b, 'password'));
    limitCheck('acctlog' . $ip, 20); limitCheck('acctmail' . $email, 10);
    $a = arow('SELECT * FROM ' . AT('accounts') . ' WHERE email=?', [$email]);
    if (!$a || !password_verify($pw, (string)$a['pw_hash'])) { limitHit('acctlog' . $ip, 900000); limitHit('acctmail' . $email, 900000); usleep(400000); throw E(401, 'bad_login'); }
    if (!(int)$a['active']) throw E(403, 'acct_disabled');
    limitClear('acctmail' . $email);
    aq('UPDATE ' . AT('accounts') . ' SET last_login=? WHERE id=?', [nowms(), $a['id']]);
    return ['token' => acctNewSession($a['id']), 'account' => acctOut($a), 'vrev' => (int)$a['vrev']];
}
function acctVaultGet($a) {
    $d = $a['vault'] ? adec($a['vault'], 'vault|' . $a['id']) : null;
    return ['account' => acctOut($a), 'vrev' => (int)$a['vrev'], 'data' => $d === null ? null : jdec($d)];
}
function acctVaultPut($a, $b) {
    $data = G($b, 'data'); if (!is_array($data)) throw E(400, 'bad_vault');
    $json = jenc($data); if (strlen($json) > 1500000) throw E(413, 'vault_too_big');
    $base = (int)G($b, 'base');
    $ng = is_array($data['games'] ?? null) ? count($data['games']) : 0;
    $n = aq('UPDATE ' . AT('accounts') . ' SET vault=?, vrev=vrev+1, ngames=? WHERE id=? AND vrev=?', [aenc($json, 'vault|' . $a['id']), $ng, $a['id'], $base])->rowCount();
    if (!$n) throw E(409, 'vault_conflict', ['vrev' => (int)aval('SELECT vrev FROM ' . AT('accounts') . ' WHERE id=?', [$a['id']])]);
    return ['vrev' => $base + 1];
}
function acctSetPw($a, $b) {
    if (!password_verify(str(G($b, 'old')), (string)$a['pw_hash'])) { usleep(400000); throw E(401, 'bad_login'); }
    aq('UPDATE ' . AT('accounts') . ' SET pw_hash=? WHERE id=?', [password_hash(acctPw(G($b, 'password')), PASSWORD_DEFAULT), $a['id']]);
    aq('DELETE FROM ' . AT('sessions') . ' WHERE account_id=? AND th<>?', [$a['id'], $a['_th']]);
    return ['ok' => true];
}
function acctDelete($id) { aq('DELETE FROM ' . AT('sessions') . ' WHERE account_id=?', [$id]); aq('DELETE FROM ' . AT('resets') . ' WHERE account_id=?', [$id]); aq('DELETE FROM ' . AT('accounts') . ' WHERE id=?', [$id]); }
/* Mot de passe oublié (comme Cuenta mi !) : la demande apparaît dans /admin, qui prépare un lien à usage unique à envoyer par e-mail. */
function acctForgot($b, $ip) {
    limitCheck('forgot' . $ip, 5); limitHit('forgot' . $ip, 3600000);
    $email = strtolower(trim(str(G($b, 'email'))));
    $a = arow('SELECT id FROM ' . AT('accounts') . ' WHERE email=? AND active=1', [$email]);
    if ($a && !arow('SELECT id FROM ' . AT('resets') . ' WHERE account_id=? AND used_at=0 AND requested_at>?', [$a['id'], nowms() - 86400000]))
        aq('INSERT INTO ' . AT('resets') . '(id,account_id,requested_at,token_hash,expires_at,used_at,prepared_at) VALUES(?,?,?,?,0,0,0)', [rid(12), $a['id'], nowms(), '']);
    return ['ok' => true]; // même réponse que l'adresse existe ou non
}
function acctPrepareReset($rid) {
    $t = mkToken(); aq('UPDATE ' . AT('resets') . ' SET token_hash=?, expires_at=?, prepared_at=? WHERE id=?', [sha($t), nowms() + 86400000, nowms(), $rid]); return $t;
}
function acctReset($b, $ip) {
    limitCheck('reset' . $ip, 10); limitHit('reset' . $ip, 3600000);
    $r = arow('SELECT * FROM ' . AT('resets') . ' WHERE token_hash=? AND used_at=0', [sha(str(G($b, 'token')))]);
    if (!$r || (int)$r['expires_at'] < nowms()) throw E(400, 'bad_reset');
    aq('UPDATE ' . AT('accounts') . ' SET pw_hash=? WHERE id=?', [password_hash(acctPw(G($b, 'password')), PASSWORD_DEFAULT), $r['account_id']]);
    aq('UPDATE ' . AT('resets') . ' SET used_at=? WHERE id=?', [nowms(), $r['id']]);
    aq('DELETE FROM ' . AT('sessions') . ' WHERE account_id=?', [$r['account_id']]);
    return ['ok' => true];
}
