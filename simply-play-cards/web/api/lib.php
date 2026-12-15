<?php
// Simply Play Cards — bibliothèque commune : configuration, base des PARTIES, utilitaires. (Ne pas appeler directement.)
// Repris du framework Cuenta mi ! (mêmes conventions : PDO MySQL chez IONOS, SQLite pour les tests).
if (!defined('SPC')) { http_response_code(403); exit; }

class HttpError extends Exception {
    public $s; public $code_; public $extra;
    public function __construct($s, $code, $extra = null) { parent::__construct($code); $this->s = $s; $this->code_ = $code; $this->extra = $extra; }
}
function E($s, $c, $x = null) { return new HttpError($s, $c, $x); }

/* ---------- configuration ---------- */
function cfg($k = null) {
    static $c = null;
    if ($c === null) {
        $f = __DIR__ . '/config.php';
        $c = is_file($f) ? require $f : [];
        // surcharges par variables d'environnement (tests uniquement)
        foreach (['SPC_DSN' => 'dsn', 'SPC_ACCT_DSN' => 'acct_dsn', 'SPC_ADMIN_KEY' => 'admin_key', 'SPC_ACCT_KEY' => 'acct_key', 'SPC_LONGPOLL' => 'longpoll'] as $env => $key) {
            $v = getenv($env); if ($v !== false && $v !== '') $c[$key] = ctype_digit($v) ? (int)$v : $v;
        }
    }
    return $k === null ? $c : ($c[$k] ?? null);
}

/* ---------- base des parties ---------- */
function isMy() { return !(strpos((string)(cfg('dsn') ?: ''), 'sqlite:') === 0); }
function T($n) { return (cfg('prefix') ?: 'sp_') . $n; }
function pdo() {
    static $p = null; if ($p) return $p;
    $dsn = cfg('dsn');
    try {
        if ($dsn) $p = new PDO($dsn);
        else $p = new PDO('mysql:host=' . cfg('db_host') . ';port=' . (int)(cfg('db_port') ?: 3306) . ';dbname=' . cfg('db_name') . ';charset=utf8mb4', cfg('db_user'), cfg('db_pass'), [PDO::ATTR_TIMEOUT => 8]);
    } catch (Throwable $e) { error_log('Simply Play Cards : connexion à la base des parties impossible : ' . $e->getMessage()); throw E(500, 'db_connect'); }
    $p->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $p->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
    if (isMy()) { $p->setAttribute(PDO::ATTR_EMULATE_PREPARES, false); $p->exec('SET NAMES utf8mb4'); }
    else { $p->exec('PRAGMA busy_timeout=8000'); $p->exec('PRAGMA journal_mode=WAL'); }
    ensureSchema($p);
    return $p;
}
const SCHEMA_V = '1.5';
function ensureSchema($p) {
    try { $m = $p->query('SELECT v FROM ' . T('settings') . " WHERE k='schema'")->fetchColumn(); if ($m === SCHEMA_V) return; } catch (Throwable $e) {}
    $my = isMy(); $eng = $my ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4' : ''; $big = $my ? 'BIGINT' : 'INTEGER'; $txt = $my ? 'MEDIUMTEXT' : 'TEXT';
    $S = [
        'CREATE TABLE IF NOT EXISTS ' . T('settings') . '(k VARCHAR(40) PRIMARY KEY, v VARCHAR(200))' . $eng,
        'CREATE TABLE IF NOT EXISTS ' . T('limits') . "(k VARCHAR(64) PRIMARY KEY, n INT, until_at $big)$eng",
        'CREATE TABLE IF NOT EXISTS ' . T('games') . "(id VARCHAR(16) PRIMARY KEY, code VARCHAR(16), title VARCHAR(120), kind VARCHAR(16) DEFAULT 'coinche', opts TEXT, seats TEXT, status VARCHAR(8) DEFAULT 'lobby',
            ver $big DEFAULT 1, mver $big DEFAULT 1, cseq $big DEFAULT 0, aseq $big DEFAULT 0, state $txt, pub TEXT, meta TEXT, creator VARCHAR(12), host_member VARCHAR(12) DEFAULT '', host_seen $big DEFAULT 0,
            created_at $big, seen_at $big DEFAULT 0, deleted_at $big DEFAULT 0)$eng",
        'CREATE UNIQUE INDEX ' . T('games_code') . ' ON ' . T('games') . '(code)',
        'CREATE TABLE IF NOT EXISTS ' . T('views') . "(game_id VARCHAR(16), seat INT, data $txt, PRIMARY KEY(game_id, seat))$eng",
        'CREATE TABLE IF NOT EXISTS ' . T('members') . "(game_id VARCHAR(16), id VARCHAR(12), name VARCHAR(60), av $txt, role VARCHAR(8) DEFAULT 'member', joined_at $big, seen_at $big DEFAULT 0, archived TINYINT DEFAULT 0, quit TINYINT DEFAULT 0, PRIMARY KEY(game_id, id))$eng",
        'CREATE TABLE IF NOT EXISTS ' . T('sessions') . "(th VARCHAR(64) PRIMARY KEY, game_id VARCHAR(16), member_id VARCHAR(12), created_at $big)$eng",
        'CREATE TABLE IF NOT EXISTS ' . T('actions') . "(game_id VARCHAR(16), id $big, member_id VARCHAR(12), seat INT, role VARCHAR(8), data TEXT, at $big, done TINYINT DEFAULT 0, res TEXT, PRIMARY KEY(game_id, id))$eng",
        'CREATE TABLE IF NOT EXISTS ' . T('chat') . "(game_id VARCHAR(16), id $big, member_id VARCHAR(12), text TEXT, at $big, PRIMARY KEY(game_id, id))$eng",
    ];
    foreach ($S as $sql) { try { $p->exec($sql); } catch (Throwable $e) { if (stripos($sql, 'CREATE UNIQUE INDEX') !== 0) throw $e; } }
    // 1.1 : dos des cartes choisi pour la partie (vu par tous les joueurs)
    try { $p->exec('ALTER TABLE ' . T('games') . " ADD COLUMN back $txt"); } catch (Throwable $e) {}
    // 1.5 : apparence commune (tapis, scores), demandes à l'organisateur, partie déplacée, audio/vidéo (signalisation WebRTC)
    foreach (["games ADD COLUMN look VARCHAR(80)", "games ADD COLUMN reqs TEXT", "games ADD COLUMN moved TEXT", "games ADD COLUMN xseq $big DEFAULT 0", "members ADD COLUMN media INT DEFAULT 0"] as $alt)
        try { $p->exec('ALTER TABLE ' . T(explode(' ', $alt)[0]) . ' ' . substr($alt, strpos($alt, ' ') + 1)); } catch (Throwable $e) {}
    $p->exec('CREATE TABLE IF NOT EXISTS ' . T('rtc') . "(game_id VARCHAR(16), id $big, from_mid VARCHAR(12), to_mid VARCHAR(12), data TEXT, at $big, PRIMARY KEY(game_id, id))$eng");
    try { $p->exec('DELETE FROM ' . T('settings') . " WHERE k='schema'"); $p->exec('INSERT INTO ' . T('settings') . "(k,v) VALUES('schema','" . SCHEMA_V . "')"); } catch (Throwable $e) {}
}
function q($sql, $params = []) { $st = pdo()->prepare($sql); $st->execute($params); return $st; }
const INTCOLS = ['ver', 'mver', 'cseq', 'aseq', 'host_seen', 'created_at', 'seen_at', 'deleted_at', 'joined_at', 'archived', 'quit', 'seat', 'aid', 'at', 'done', 'n', 'until_at', 'last_login', 'active', 'vrev', 'requested_at', 'expires_at', 'used_at', 'prepared_at', 'xseq', 'media'];
function fixRow($r) { if (!$r) return $r; foreach ($r as $k => $v) if ($v !== null && in_array($k, INTCOLS, true) && is_numeric($v)) $r[$k] = (int)$v; return $r; }
function row($sql, $p = []) { $r = q($sql, $p)->fetch(); return $r ? fixRow($r) : null; }
function rows($sql, $p = []) { return array_map('fixRow', q($sql, $p)->fetchAll()); }
function val($sql, $p = []) { $r = q($sql, $p)->fetch(PDO::FETCH_NUM); return $r ? $r[0] : null; }
$GLOBALS['SPC_DEPTH'] = 0;
function tx($fn) {
    $p = pdo();
    if ($GLOBALS['SPC_DEPTH'] > 0) { $GLOBALS['SPC_DEPTH']++; try { $r = $fn(); $GLOBALS['SPC_DEPTH']--; return $r; } catch (Throwable $e) { $GLOBALS['SPC_DEPTH']--; throw $e; } }
    $p->exec(isMy() ? 'START TRANSACTION' : 'BEGIN IMMEDIATE'); $GLOBALS['SPC_DEPTH'] = 1;
    try { $r = $fn(); $p->exec('COMMIT'); $GLOBALS['SPC_DEPTH'] = 0; return $r; }
    catch (Throwable $e) { try { $p->exec('ROLLBACK'); } catch (Throwable $e2) {} $GLOBALS['SPC_DEPTH'] = 0; throw $e; }
}
function upsertView($gid, $seat, $data) {
    if (isMy()) q('INSERT INTO ' . T('views') . '(game_id,seat,data) VALUES(?,?,?) ON DUPLICATE KEY UPDATE data=VALUES(data)', [$gid, $seat, $data]);
    else q('INSERT INTO ' . T('views') . '(game_id,seat,data) VALUES(?,?,?) ON CONFLICT(game_id,seat) DO UPDATE SET data=excluded.data', [$gid, $seat, $data]);
}

/* ---------- réglages du service (modifiés depuis /admin) ---------- */
function setting($k, $def = null) {
    static $c = []; if (array_key_exists($k, $c)) return $c[$k];
    try { $v = val('SELECT v FROM ' . T('settings') . ' WHERE k=?', [$k]); } catch (Throwable $e) { $v = null; }
    return $c[$k] = ($v === null ? $def : $v);
}
function setSetting($k, $v) { q('DELETE FROM ' . T('settings') . ' WHERE k=?', [$k]); q('INSERT INTO ' . T('settings') . '(k,v) VALUES(?,?)', [$k, (string)$v]); }
function ttlDays() { $t = (int)setting('ttl_days', cfg('ttl_days') ?: 365); return $t > 0 ? $t : 365; }
function longpollSec() { $v = setting('longpoll', null); if ($v === null) $v = cfg('longpoll') ?? 12; return max(0, min(25, (int)$v)); }
function deleteGame($id) { tx(function () use ($id) { foreach (['games', 'views', 'members', 'sessions', 'actions', 'chat', 'rtc'] as $t) q('DELETE FROM ' . T($t) . ' WHERE ' . ($t === 'games' ? 'id' : 'game_id') . '=?', [$id]); }); }

/* ---------- utilitaires ---------- */
function nowms() { return (int)round(microtime(true) * 1000); }
function jenc($v) { return json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE); }
function jdec($s) { return json_decode((string)$s, true); }
function sha($s) { return hash('sha256', $s); }
function same($a, $b) { return is_string($a) && is_string($b) && hash_equals($a, $b); }
const ALPHA = 'abcdefghjkmnpqrstuvwxyz23456789';
function rid($n = 10) { $o = ''; foreach (str_split(random_bytes($n)) as $c) $o .= ALPHA[ord($c) % strlen(ALPHA)]; return $o; }
function mkToken() { return rtrim(strtr(base64_encode(random_bytes(24)), '+/', '-_'), '='); }
function jtrim($s) { return preg_replace('/^[\s\x{00a0}\x{feff}]+|[\s\x{00a0}\x{feff}]+$/u', '', (string)$s); }
function str($v) { return (is_string($v) || is_int($v) || is_float($v)) ? (string)$v : ''; }
function slice($s, $n) { return mb_substr((string)$s, 0, $n, 'UTF-8'); }
function G($b, $k) { return is_array($b) && array_key_exists($k, $b) ? $b[$k] : null; }

/* ---------- limitation des essais (en base) ---------- */
function limitCheck($key, $max) {
    $k = substr(sha($key), 0, 40); $r = row('SELECT n,until_at FROM ' . T('limits') . ' WHERE k=?', [$k]);
    if ($r && $r['until_at'] >= nowms() && $r['n'] >= $max) throw E(429, 'too_many_attempts');
}
function limitHit($key, $win) {
    $k = substr(sha($key), 0, 40); $now = nowms(); $r = row('SELECT n,until_at FROM ' . T('limits') . ' WHERE k=?', [$k]);
    if ($r && $r['until_at'] >= $now) q('UPDATE ' . T('limits') . ' SET n=n+1 WHERE k=?', [$k]);
    else { q('DELETE FROM ' . T('limits') . ' WHERE k=?', [$k]); try { q('INSERT INTO ' . T('limits') . '(k,n,until_at) VALUES(?,?,?)', [$k, 1, $now + $win]); } catch (Throwable $e) {} }
}
function limitClear($key) { q('DELETE FROM ' . T('limits') . ' WHERE k=?', [substr(sha($key), 0, 40)]); }

/* ---------- règles d'une partie : seules les valeurs connues sont acceptées ---------- */
function cleanOpts($o) {
    $o = is_array($o) ? $o : [];
    $pick = function ($k, $allowed, $def) use ($o) { $v = $o[$k] ?? $def; return in_array($v, $allowed, true) ? $v : $def; };
    return [
        'variant' => 'coinche',
        'target' => $pick('target', [500, 1000, 1500, 2000, 3000], 1000),
        'rules' => $pick('rules', ['enforce', 'warn', 'free'], 'enforce'),
        'count' => $pick('count', ['contract', 'auto'], 'contract'),
        'dir' => $pick('dir', ['ccw', 'cw'], 'ccw'),
        'annonces' => !empty($o['annonces']),
        'ta' => !empty($o['ta']),
        'surcoinche' => array_key_exists('surcoinche', $o) ? !empty($o['surcoinche']) : true,
        'ttl' => $pick('ttl', [0, 30, 90, 180, 365], 0),
        'coinche' => true,
    ];
}
const AI_NAMES = ['Agathe', 'Francis', 'Manon', 'Gaston', 'Lucette', 'Raymond', 'Simone', 'Marcel'];
function aiSeat($n, $x = []) {
    $x = is_array($x) ? $x : [];
    $sk = (int)($x['skill'] ?? 3); $rk = (int)($x['risk'] ?? 3);
    $av = $x['av'] ?? null; if (!is_array($av) || count($av) !== 2) $av = [$n % 4, ($n * 2 + 1) % 6];
    return ['k' => 'ai', 'name' => slice(jtrim(str($x['name'] ?? '')), 24) ?: AI_NAMES[$n % count(AI_NAMES)], 'skill' => max(1, min(5, $sk)), 'risk' => max(1, min(5, $rk)), 'av' => [(int)$av[0] % 4, (int)$av[1] % 6]];
}
/* dos des cartes d'une partie : un des modèles (0 à 6) ou une image recadrée */
const FELTS = ['classique', 'ardoise', 'bistrot']; const SCORES = ['moderne', 'carnet', 'ardoise'];
function cleanLook($v) { if (!is_array($v)) return null; $f = in_array($v['felt'] ?? '', FELTS, true) ? $v['felt'] : null; $s = in_array($v['score'] ?? '', SCORES, true) ? $v['score'] : null; return ($f || $s) ? jenc(['felt' => $f ?: 'classique', 'score' => $s ?: 'moderne']) : null; }
function cleanBack($v) {
    if (is_array($v) && isset($v['i']) && is_int($v['i'])) return jenc(['i' => max(0, min(6, $v['i']))]);
    if (is_array($v) && is_string($v['custom'] ?? null)) {
        $u = $v['custom'];
        if (strlen($u) > 120000) throw E(413, 'back_too_big');
        if (!preg_match('#^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$#', $u)) throw E(400, 'bad_back');
        return jenc(['custom' => $u]);
    }
    return null;
}
function cleanName($v) { $n = slice(jtrim(str($v)), 24); if ($n === '') throw E(400, 'bad_name'); return $n; }
function cleanAv($v) {
    $v = str($v);
    if (preg_match('/^b:\d{1,2}$/', $v)) return $v;
    if (strncmp($v, 'data:image/jpeg;base64,', 23) === 0 || strncmp($v, 'data:image/png;base64,', 22) === 0 || strncmp($v, 'data:image/webp;base64,', 23) === 0) {
        if (strlen($v) > 90000) throw E(413, 'avatar_too_big');
        if (!preg_match('#^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$#', $v)) throw E(400, 'bad_avatar');
        return $v;
    }
    return 'b:0';
}
