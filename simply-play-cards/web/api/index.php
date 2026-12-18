<?php
// Simply Play Cards — API REST (PHP/MySQL, hébergement IONOS). Toutes les routes /api/v1/... arrivent ici via .htaccess.
// Principe : le téléphone « hôte » d'une partie (un joueur humain, élu automatiquement) exécute le moteur de jeu et les IA ;
// le serveur stocke l'état complet (lu par l'hôte seulement) et une vue filtrée par place (chaque joueur ne reçoit que la sienne).
define('SPC', 1);
ini_set('display_errors', '0');
error_reporting(E_ALL);
require __DIR__ . '/lib.php';
require __DIR__ . '/acct.php';

const HOST_TTL = 15000;      // ms sans nouvelles de l'hôte avant qu'un autre joueur reprenne la main
const MAX_MEMBERS = 30;

$ROUTES = [];
function R($m, $p, $auth, $fn, $big = false) { global $ROUTES; $ROUTES[] = ['m' => $m, 're' => '#^/api/v1' . $p . '$#', 'auth' => $auth, 'fn' => $fn, 'big' => $big]; }

/* ---------- accès aux données ---------- */
function game($gid, $lock = false) {
    if ($lock && isMy()) q('SELECT id FROM ' . T('games') . ' WHERE id=? FOR UPDATE', [$gid]);
    $g = row('SELECT * FROM ' . T('games') . ' WHERE id=?', [$gid]); if (!$g) throw E(404, 'game_not_found');
    if ((int)$g['deleted_at'] > 0) throw E(410, 'game_deleted', ['title' => $g['title']]);
    return $g;
}
function seatsOf($g) { $s = jdec($g['seats']); return is_array($s) && count($s) === 4 ? $s : [aiSeat(0), aiSeat(1), aiSeat(2), aiSeat(3)]; }
function seatOf($seats, $mid) { foreach ($seats as $i => $s) if (($s['k'] ?? '') === 'h' && ($s['mid'] ?? '') === $mid) return $i; return null; }
function metaOf($g) { $m = jdec($g['meta']); return is_array($m) ? $m + ['match' => 1, 'wins' => [0, 0]] : ['match' => 1, 'wins' => [0, 0]]; }
function bumpM($gid) { q('UPDATE ' . T('games') . ' SET mver=mver+1 WHERE id=?', [$gid]); }
function bumpV($gid) { q('UPDATE ' . T('games') . ' SET ver=ver+1 WHERE id=?', [$gid]); }
function newMember($gid, $name, $av, $role) {
    $n = (int)val('SELECT COUNT(*) FROM ' . T('members') . ' WHERE game_id=?', [$gid]); if ($n >= MAX_MEMBERS) throw E(409, 'too_many_members');
    $mid = rid(8); $now = nowms();
    q('INSERT INTO ' . T('members') . '(game_id,id,name,av,role,joined_at,seen_at,archived,quit) VALUES(?,?,?,?,?,?,?,0,0)', [$gid, $mid, $name, $av, $role, $now, $now]);
    $tok = mkToken(); q('INSERT INTO ' . T('sessions') . '(th,game_id,member_id,created_at) VALUES(?,?,?,?)', [sha($tok), $gid, $mid, $now]);
    return [$mid, $tok];
}
function membersOut($gid) {
    $now = nowms();
    return array_map(function ($m) use ($now) { return ['id' => $m['id'], 'name' => $m['name'], 'av' => $m['av'], 'role' => $m['role'], 'quit' => !!$m['quit'], 'online' => $now - (int)$m['seen_at'] < 30000, 'media' => (int)($m['media'] ?? 0)]; },
        rows('SELECT id,name,av,role,quit,seen_at,media FROM ' . T('members') . ' WHERE game_id=? ORDER BY joined_at', [$gid]));
}
function gameMeta($g) { $m = metaOf($g); return ['back' => jdec($g['back'] ?? null), 'look' => jdec($g['look'] ?? null), 'reqs' => reqsOf($g), 'id' => $g['id'], 'title' => $g['title'], 'code' => $g['code'], 'opts' => cleanOpts(jdec($g['opts'])), 'status' => $g['status'], 'match' => (int)$m['match'], 'wins' => $m['wins'], 'creator' => $g['creator'], 'created_at' => (int)$g['created_at']]; }
/* 1.5 : demandes à l'organisateur (rejoindre une place tenue par une IA, remplacer un joueur absent) */
const REQ_TTL = 180000;
/* 1.7 : une place est libre si une IA la tient ou si le joueur a quitté la partie */
function seatFree($gid, $s) { if (($s['k'] ?? '') === 'ai') return true; return (int)val('SELECT quit FROM ' . T('members') . ' WHERE game_id=? AND id=?', [$gid, $s['mid'] ?? '']) === 1; }
function reqsOf($g) { $r = jdec($g['reqs'] ?? null); $now = nowms(); return is_array($r) ? array_values(array_filter($r, function ($x) use ($now) { return is_array($x) && $now - (int)($x['at'] ?? 0) < REQ_TTL; })) : []; }
function adminOnline($gid, $except) { return (int)val('SELECT COUNT(*) FROM ' . T('members') . " WHERE game_id=? AND role='admin' AND quit=0 AND id<>? AND seen_at>?", [$gid, (string)$except, nowms() - 45000]) > 0; }
function needApproval($g, $mid) { return $g['status'] === 'play' && adminOnline($g['id'], $mid); }
function addReq($g, $req) { $r = array_values(array_filter(reqsOf($g), function ($x) use ($req) { return !($x['k'] === $req['k'] && (int)$x['seat'] === (int)$req['seat'] && $x['mid'] === $req['mid']); }));
    $req['id'] = rid(6); $req['at'] = nowms(); $r[] = $req; q('UPDATE ' . T('games') . ' SET reqs=?, mver=mver+1 WHERE id=?', [jenc(array_slice($r, -12)), $g['id']]); return $req['id']; }
function exportGame($g) {
    $gid = $g['id']; $mem = []; foreach (rows('SELECT id,name,av,role,quit FROM ' . T('members') . ' WHERE game_id=? ORDER BY joined_at', [$gid]) as $m) $mem[] = ['lid' => $m['id'], 'name' => $m['name'], 'av' => $m['av'], 'role' => $m['role'], 'quit' => !!$m['quit']];
    $seats = array_map(function ($x) { return ($x['k'] ?? '') === 'h' ? ['k' => 'h', 'lid' => $x['mid']] : $x; }, seatsOf($g));
    $views = null; if ($g['state'] !== null) { $views = [null, null, null, null]; foreach (rows('SELECT seat,data FROM ' . T('views') . ' WHERE game_id=?', [$gid]) as $v) $views[(int)$v['seat']] = jdec($v['data']); }
    $chat = array_map(function ($x) { return ['lid' => $x['member_id'], 't' => $x['text'], 'at' => (int)$x['at']]; }, rows('SELECT member_id,text,at FROM ' . T('chat') . ' WHERE game_id=? ORDER BY id DESC LIMIT 200', [$gid]));
    return ['title' => $g['title'], 'opts' => cleanOpts(jdec($g['opts'])), 'status' => $g['status'], 'members' => $mem, 'seats' => $seats, 'state' => jdec($g['state']), 'views' => $views,
        'pub' => jdec($g['pub']), 'meta' => metaOf($g), 'back' => jdec($g['back'] ?? null), 'look' => jdec($g['look'] ?? null), 'chat' => array_reverse($chat)];
}

/* donne l'administration à un autre joueur quand le créateur s'en va */
function ensureAdmin($gid, $seats) {
    if (val('SELECT COUNT(*) FROM ' . T('members') . " WHERE game_id=? AND role='admin' AND quit=0", [$gid])) return;
    foreach ($seats as $s) if (($s['k'] ?? '') === 'h' && !(int)val('SELECT quit FROM ' . T('members') . ' WHERE game_id=? AND id=?', [$gid, $s['mid']])) { q('UPDATE ' . T('members') . " SET role='admin' WHERE game_id=? AND id=?", [$gid, $s['mid']]); return; }
}

/* ---------- routes publiques ---------- */
R('GET', '/health', 'none', function ($c) { pdo(); return ['ok' => true, 'longpoll' => longpollSec()]; });

R('POST', '/games', 'none', function ($c) {
    $b = $c['b']; limitCheck('newgame' . $c['ip'], 40); limitHit('newgame' . $c['ip'], 3600000);
    $title = slice(jtrim(str(G($b, 'title'))), 80) ?: 'Coinche';
    $opts = cleanOpts(G($b, 'opts')); $name = cleanName(G($b, 'name')); $av = cleanAv(G($b, 'av'));
    $ai = is_array(G($b, 'ai')) ? G($b, 'ai') : [];
    return tx(function () use ($title, $opts, $name, $av, $ai, $b) {
        $gid = rid(10); $code = rid(8); while (val('SELECT 1 FROM ' . T('games') . ' WHERE code=?', [$code])) $code = rid(8);
        [$mid, $tok] = newMember($gid, $name, $av, 'admin');
        $seats = [['k' => 'h', 'mid' => $mid]]; for ($i = 1; $i <= 3; $i++) $seats[] = aiSeat($i - 1, $ai[$i - 1] ?? []);
        $now = nowms(); $status = G($b, 'start') ? 'play' : 'lobby';
        q('INSERT INTO ' . T('games') . '(id,code,title,kind,opts,seats,status,ver,mver,cseq,aseq,state,pub,meta,creator,host_member,host_seen,created_at,seen_at,deleted_at,back,look) VALUES(?,?,?,?,?,?,?,1,1,0,0,NULL,NULL,?,?,?,0,?,?,0,?,?)',
            [$gid, $code, $title, 'coinche', jenc($opts), jenc($seats), $status, jenc(['match' => 1, 'wins' => [0, 0]]), $mid, '', $now, $now, cleanBack(G($b, 'back')), cleanLook(G($b, 'look'))]);
        return ['gid' => $gid, 'mid' => $mid, 'token' => $tok, 'code' => $code];
    });
}, true);

/* Import d'une partie jouée sans Internet (appli Android) : la partie continue ensuite ici, chaque joueur reçoit un nouveau jeton */
R('POST', '/import', 'none', function ($c) {
    $b = $c['b']; limitCheck('import' . $c['ip'], 30); limitHit('import' . $c['ip'], 3600000);
    $title = slice(jtrim(str(G($b, 'title'))), 80) ?: 'Coinche';
    $opts = cleanOpts(G($b, 'opts')); $mem = G($b, 'members'); $seatsIn = G($b, 'seats'); $st = G($b, 'state'); $views = G($b, 'views');
    if (!is_array($mem) || !$mem || count($mem) > MAX_MEMBERS || !is_array($seatsIn) || count($seatsIn) !== 4) throw E(400, 'bad_import');
    if ($st !== null && !is_array($st)) throw E(400, 'bad_import');
    return tx(function () use ($b, $title, $opts, $mem, $seatsIn, $st, $views) {
        $gid = rid(10); $code = rid(8); while (val('SELECT 1 FROM ' . T('games') . ' WHERE code=?', [$code])) $code = rid(8);
        $map = []; $out = []; $creator = null;
        foreach ($mem as $m) {
            $lid = str(G($m, 'lid')); if ($lid === '' || isset($map[$lid])) throw E(400, 'bad_import');
            $role = G($m, 'role') === 'admin' ? 'admin' : 'member';
            [$mid, $tok] = newMember($gid, cleanName(G($m, 'name')), cleanAv(G($m, 'av')), $role);
            if (G($m, 'quit')) q('UPDATE ' . T('members') . ' SET quit=1 WHERE game_id=? AND id=?', [$gid, $mid]);
            $map[$lid] = $mid; $out[] = ['lid' => $lid, 'mid' => $mid, 'token' => $tok]; if ($role === 'admin' && !$creator) $creator = $mid;
        }
        $seats = [];
        foreach ($seatsIn as $i => $s) {
            if (is_array($s) && ($s['k'] ?? '') === 'h' && isset($map[str($s['lid'] ?? '')])) $seats[] = ['k' => 'h', 'mid' => $map[str($s['lid'])]];
            else $seats[] = aiSeat($i, is_array($s) ? $s : []);
        }
        ensureAdmin($gid, $seats);
        $meta = G($b, 'meta'); $meta = ['match' => max(1, (int)($meta['match'] ?? 1)), 'wins' => [(int)($meta['wins'][0] ?? 0), (int)($meta['wins'][1] ?? 0)]];
        $pub = G($b, 'pub'); $pubc = is_array($pub) ? ['phase' => str($pub['phase'] ?? ''), 'round' => (int)($pub['round'] ?? 0), 'scores' => array_map('intval', array_slice((array)($pub['scores'] ?? [0, 0]), 0, 2)), 'turn' => isset($pub['turn']) && is_int($pub['turn']) ? $pub['turn'] : null, 'dealer' => (int)($pub['dealer'] ?? 0)] : null;
        $now = nowms(); $status = G($b, 'status') === 'lobby' ? 'lobby' : 'play';
        q('INSERT INTO ' . T('games') . '(id,code,title,kind,opts,seats,status,ver,mver,cseq,aseq,state,pub,meta,creator,host_member,host_seen,created_at,seen_at,deleted_at,back) VALUES(?,?,?,?,?,?,?,1,1,0,0,?,?,?,?,?,0,?,?,0,?)',
            [$gid, $code, $title, 'coinche', jenc($opts), jenc($seats), $status, $st === null ? null : jenc($st), $pubc ? jenc($pubc) : null, jenc($meta), $creator ?: '', '', $now, $now, cleanBack(G($b, 'back'))]);
        $lk = cleanLook(G($b, 'look')); if ($lk) q('UPDATE ' . T('games') . ' SET look=? WHERE id=?', [$lk, $gid]);
        if (is_array($views) && count($views) === 4 && $st !== null) foreach ($views as $i => $vw) if (is_array($vw)) upsertView($gid, (int)$i, jenc($vw));
        $chat = G($b, 'chat'); $n = 0;
        if (is_array($chat)) foreach (array_slice($chat, -200) as $x) { $lid = str(G($x, 'lid')); if (!isset($map[$lid])) continue; $t = slice(jtrim(str(G($x, 't'))), 300); if ($t === '') continue; $n++; q('INSERT INTO ' . T('chat') . '(game_id,id,member_id,text,at) VALUES(?,?,?,?,?)', [$gid, $n, $map[$lid], $t, (int)(G($x, 'at') ?: $now)]); }
        if ($n) q('UPDATE ' . T('games') . ' SET cseq=? WHERE id=?', [$n, $gid]);
        return ['gid' => $gid, 'code' => $code, 'members' => $out];
    });
}, true);

/* Résumé des parties de l'utilisateur (la liste des jetons est gardée sur le téléphone, et dans le coffre du compte) */
R('POST', '/mine', 'none', function ($c) {
    $toks = G($c['b'], 'tokens'); if (!is_array($toks)) throw E(400, 'bad_tokens'); $toks = array_slice($toks, 0, 150); $out = []; $now = nowms();
    foreach ($toks as $i => $t) {
        $s = row('SELECT * FROM ' . T('sessions') . ' WHERE th=?', [sha(str($t))]);
        if (!$s) { $out[] = ['i' => $i, 'gone' => true]; continue; }
        $g = row('SELECT id,title,status,seats,pub,meta,opts,deleted_at,created_at,seen_at,ver,moved FROM ' . T('games') . ' WHERE id=?', [$s['game_id']]);
        $m = row('SELECT id,name,role,archived,quit FROM ' . T('members') . ' WHERE game_id=? AND id=?', [$s['game_id'], $s['member_id']]);
        if (!$g || !$m) { $out[] = ['i' => $i, 'gone' => true]; continue; }
        $ttl = (int)(jdec($g['opts'])['ttl'] ?? 0); if ($ttl > 0 && (int)$g['deleted_at'] === 0 && (int)$g['seen_at'] < $now - $ttl * 86400000) { q('UPDATE ' . T('games') . ' SET deleted_at=? WHERE id=?', [$now, $g['id']]); $g['deleted_at'] = $now; }
        $seats = seatsOf($g); $seat = seatOf($seats, $m['id']); $pub = jdec($g['pub']) ?: null; $meta = metaOf($g);
        $names = []; foreach ($seats as $k => $st) $names[] = ($st['k'] === 'ai') ? ['n' => $st['name'], 'ai' => true] : ['n' => (string)val('SELECT name FROM ' . T('members') . ' WHERE game_id=? AND id=?', [$g['id'], $st['mid']])];
        $turn = is_array($pub) && isset($pub['turn']) && $seat !== null && $pub['turn'] === $seat && in_array($pub['phase'] ?? '', ['bid', 'play', 'coinche', 'surco'], true);
        $out[] = ['i' => $i, 'gid' => $g['id'], 'mid' => $m['id'], 'title' => $g['title'], 'status' => $g['status'], 'deleted' => (int)$g['deleted_at'] > 0, 'archived' => !!$m['archived'], 'quit' => !!$m['quit'],
            'role' => $m['role'], 'seat' => $seat, 'pub' => $pub, 'match' => (int)$meta['match'], 'wins' => $meta['wins'], 'myTurn' => $turn, 'names' => $names, 'seen_at' => (int)$g['seen_at'], 'created_at' => (int)$g['created_at'], 'target' => cleanOpts(jdec($g['opts']))['target']];
        $mv = jdec($g['moved'] ?? null); if (is_array($mv)) { $out[count($out) - 1]['moved'] = true; $out[count($out) - 1]['url'] = $mv['links'][$m['id']] ?? ($mv['url'] ?? ''); $out[count($out) - 1]['myTurn'] = false; }
    }
    return ['games' => $out];
});

R('GET', '/invite/([a-z0-9]{6,16})', 'none', function ($c) {
    limitCheck('inv' . $c['ip'], 120); limitHit('inv' . $c['ip'], 600000);
    $g = row('SELECT * FROM ' . T('games') . ' WHERE code=?', [$c['a'][0]]); if (!$g || (int)$g['deleted_at'] > 0) throw E(404, 'bad_code');
    $seats = seatsOf($g); $out = [];
    foreach ($seats as $s) {
        if ($s['k'] === 'ai') $out[] = ['k' => 'ai', 'name' => $s['name'], 'av' => $s['av']];
        else { $m = row('SELECT name,av,quit FROM ' . T('members') . ' WHERE game_id=? AND id=?', [$g['id'], $s['mid']]); $out[] = ['k' => $m && (int)$m['quit'] ? 'free' : 'h', 'name' => $m ? $m['name'] : '?', 'av' => $m ? $m['av'] : 'b:0']; }
    }
    return ['gid' => $g['id'], 'title' => $g['title'], 'status' => $g['status'], 'opts' => cleanOpts(jdec($g['opts'])), 'seats' => $out];
});
R('POST', '/invite/([a-z0-9]{6,16})', 'none', function ($c) {
    limitCheck('inv' . $c['ip'], 120); limitHit('inv' . $c['ip'], 600000);
    $b = $c['b']; $name = cleanName(G($b, 'name')); $av = cleanAv(G($b, 'av')); $seat = G($b, 'seat');
    if (!is_int($seat) || $seat < 0 || $seat > 3) throw E(400, 'bad_seat');
    $code = $c['a'][0];
    return tx(function () use ($code, $name, $av, $seat) {
        $gid = val('SELECT id FROM ' . T('games') . ' WHERE code=?', [$code]); if (!$gid) throw E(404, 'bad_code');
        $g = game($gid, true); $seats = seatsOf($g);
        if (!seatFree($gid, $seats[$seat])) throw E(409, 'seat_taken');
        if ($g['moved']) throw E(404, 'bad_code');
        [$mid, $tok] = newMember($gid, $name, $av, 'member');
        if (needApproval($g, $mid)) { addReq($g, ['k' => 'join', 'mid' => $mid, 'seat' => $seat]); return ['gid' => $gid, 'mid' => $mid, 'token' => $tok, 'pending' => true]; }
        $seats[$seat] = ['k' => 'h', 'mid' => $mid];
        q('UPDATE ' . T('games') . ' SET seats=?, mver=mver+1 WHERE id=?', [jenc($seats), $gid]);
        return ['gid' => $gid, 'mid' => $mid, 'token' => $tok];
    });
});

/* ---------- synchronisation (attente longue) ---------- */
R('GET', '/g/([a-z0-9]{6,16})/sync', 'member', function ($c) {
    $gid = $c['a'][0]; $me = $c['ses']['member_id'];
    $v = (int)($_GET['v'] ?? 0); $m = (int)($_GET['m'] ?? 0); $cs = (int)($_GET['c'] ?? 0); $a = (int)($_GET['a'] ?? 0); $r = (int)($_GET['r'] ?? -1); $h = ($_GET['h'] ?? '') === '1'; $pend = ($_GET['p'] ?? '') === '1';
    $wait = ($_GET['w'] ?? '') === '1' ? longpollSec() : 0; $wantState = ($_GET['s'] ?? '1') === '1'; $x = (int)($_GET['x'] ?? -1);
    if ($wait) { @set_time_limit($wait + 20); ignore_user_abort(false); }
    $deadline = microtime(true) + $wait; $seats = null; $smv = -1; $now = nowms();
    $mrow = row('SELECT seen_at FROM ' . T('members') . ' WHERE game_id=? AND id=?', [$gid, $me]);
    if ($mrow && $now - (int)$mrow['seen_at'] > 15000) q('UPDATE ' . T('members') . ' SET seen_at=? WHERE game_id=? AND id=?', [$now, $gid, $me]);
    $hostTouch = 0;
    while (true) {
        $g = row('SELECT id,ver,mver,cseq,aseq,status,host_member,host_seen,deleted_at,seen_at,xseq,moved FROM ' . T('games') . ' WHERE id=?', [$gid]);
        if (!$g) throw E(404, 'game_not_found'); if ((int)$g['deleted_at'] > 0) throw E(410, 'game_deleted');
        if ($g['moved']) { $mv = jdec($g['moved']); throw E(410, 'moved', ['url' => $mv['links'][$me] ?? '', 'where' => $mv['where'] ?? 'local']); }
        if ($smv !== $g['mver']) { $seats = seatsOf(row('SELECT seats FROM ' . T('games') . ' WHERE id=?', [$gid])); $smv = $g['mver']; }
        $seat = seatOf($seats, $me); $now = nowms();
        // élection de l'hôte : un joueur humain assis ; reprise automatique si l'hôte ne donne plus de nouvelles
        if ($seat !== null && $g['status'] === 'play') {
            if ($g['host_member'] === $me) { if ($now - $hostTouch > 4000) { q('UPDATE ' . T('games') . ' SET host_seen=? WHERE id=? AND host_member=?', [$now, $gid, $me]); $hostTouch = $now; } }
            elseif ($g['host_member'] === '' || $g['host_member'] === null || $now - (int)$g['host_seen'] > HOST_TTL || seatOf($seats, $g['host_member']) === null) {
                $n = q('UPDATE ' . T('games') . ' SET host_member=?, host_seen=? WHERE id=? AND (host_member=? OR host_member IS NULL) AND host_seen=?', [$me, $now, $gid, (string)$g['host_member'], (int)$g['host_seen']])->rowCount();
                if ($n) { $g['host_member'] = $me; $hostTouch = $now; }
            }
        }
        $isHost = $g['host_member'] === $me && $seat !== null;
        $changed = $g['ver'] !== $v || $g['mver'] !== $m || $g['cseq'] !== $cs || ($isHost && $g['aseq'] > $a) || ($isHost !== $h) || ($x >= 0 && (int)$g['xseq'] > $x && val('SELECT 1 FROM ' . T('rtc') . ' WHERE game_id=? AND to_mid=? AND id>? LIMIT 1', [$gid, $me, $x]));
        if (!$changed && $pend) $changed = (int)val('SELECT COUNT(*) FROM ' . T('actions') . ' WHERE game_id=? AND member_id=? AND done=1 AND id>?', [$gid, $me, $r]) > 0;
        if ($changed || microtime(true) >= $deadline || connection_aborted()) break;
        usleep(200000);
    }
    if ($now - (int)$g['seen_at'] > 3600000) q('UPDATE ' . T('games') . ' SET seen_at=? WHERE id=?', [$now, $gid]);
    $out = ['ver' => $g['ver'], 'mver' => $g['mver'], 'cseq' => $g['cseq'], 'aseq' => $g['aseq'], 'status' => $g['status'], 'host' => $isHost, 'seat' => $seat, 'me' => $me, 'hostMember' => (string)$g['host_member'], 'xseq' => (int)$g['xseq']];
    if ($x >= 0 && (int)$g['xseq'] > $x) $out['rtc'] = array_map(function ($y) { return ['id' => (int)$y['id'], 'from' => $y['from_mid'], 'd' => jdec($y['data'])]; },
        rows('SELECT id,from_mid,data FROM ' . T('rtc') . ' WHERE game_id=? AND to_mid=? AND id>? AND id<=? ORDER BY id LIMIT 200', [$gid, $me, $x, (int)$g['xseq']]));
    $out['online'] = array_map(function ($x) { return $x['id']; }, rows('SELECT id FROM ' . T('members') . ' WHERE game_id=? AND quit=0 AND seen_at>?', [$gid, $now - 30000]));
    if ($g['mver'] !== $m) { $full = row('SELECT * FROM ' . T('games') . ' WHERE id=?', [$gid]); $out['meta'] = gameMeta($full); $out['seats'] = $seats; $out['members'] = membersOut($gid); }
    if ($g['ver'] !== $v || $isHost !== $h) {
        $full = row('SELECT state,pub FROM ' . T('games') . ' WHERE id=?', [$gid]);
        $out['pub'] = jdec($full['pub']);
        if ($isHost) { if ($wantState || $isHost !== $h) $out['state'] = $full['state'] === null ? null : jdec($full['state']); }
        elseif ($seat !== null) { $vw = val('SELECT data FROM ' . T('views') . ' WHERE game_id=? AND seat=?', [$gid, $seat]); $out['view'] = $vw === null || $full['state'] === null ? null : jdec($vw); }
        else $out['view'] = null;
    }
    if ($isHost) $out['acts'] = array_map(function ($x) { return ['id' => (int)$x['id'], 'seat' => (int)$x['seat'], 'mid' => $x['member_id'], 'role' => $x['role'], 'd' => jdec($x['data'])]; },
        rows('SELECT id,seat,member_id,role,data FROM ' . T('actions') . ' WHERE game_id=? AND done=0 AND id>? ORDER BY id LIMIT 60', [$gid, $a]));
    if ($g['cseq'] !== $cs) $out['chat'] = array_map(function ($x) { return ['id' => (int)$x['id'], 'mid' => $x['member_id'], 't' => $x['text'], 'at' => (int)$x['at']]; },
        array_reverse(rows('SELECT id,member_id,text,at FROM ' . T('chat') . ' WHERE game_id=? AND id>? ORDER BY id DESC LIMIT 80', [$gid, $cs])));
    if ($r >= 0) $out['res'] = array_map(function ($x) { return ['id' => (int)$x['id'], 'res' => jdec($x['res'])]; },
        rows('SELECT id,res FROM ' . T('actions') . ' WHERE game_id=? AND member_id=? AND done=1 AND id>? ORDER BY id LIMIT 20', [$gid, $me, $r]));
    return $out;
});

/* ---------- action d'un joueur (traitée par l'hôte) ---------- */
R('POST', '/g/([a-z0-9]{6,16})/act', 'member', function ($c) {
    $gid = $c['a'][0]; $d = G($c['b'], 'd'); if (!is_array($d) || !is_string($d['t'] ?? null) || strlen($d['t']) > 20) throw E(400, 'bad_action');
    $json = jenc($d); if (strlen($json) > 3000) throw E(413, 'action_too_big');
    $g = game($gid, true); if ($g['status'] !== 'play') throw E(409, 'not_started');
    $seat = seatOf(seatsOf($g), $c['ses']['member_id']); if ($seat === null) throw E(403, 'no_seat');
    q('UPDATE ' . T('games') . ' SET aseq=aseq+1 WHERE id=?', [$gid]); $id = (int)val('SELECT aseq FROM ' . T('games') . ' WHERE id=?', [$gid]);
    q('INSERT INTO ' . T('actions') . '(game_id,id,member_id,seat,role,data,at,done,res) VALUES(?,?,?,?,?,?,?,0,NULL)', [$gid, $id, $c['ses']['member_id'], $seat, $c['ses']['role'], $json, nowms()]);
    if ($id % 50 === 0) q('DELETE FROM ' . T('actions') . ' WHERE game_id=? AND done=1 AND id<?', [$gid, $id - 200]);
    return ['aid' => $id];
});

/* ---------- l'hôte publie le nouvel état et les vues filtrées ---------- */
R('POST', '/g/([a-z0-9]{6,16})/state', 'member', function ($c) {
    $gid = $c['a'][0]; $b = $c['b']; $me = $c['ses']['member_id'];
    $g = game($gid, true);
    if ($g['host_member'] !== $me) throw E(409, 'not_host');
    if ((int)G($b, 'base') !== $g['ver']) throw E(409, 'conflict', ['ver' => $g['ver']]);
    $st = G($b, 'state'); $views = G($b, 'views'); $pub = G($b, 'pub');
    if (!is_array($st) || !is_array($views) || count($views) !== 4) throw E(400, 'bad_state');
    $pubc = is_array($pub) ? ['phase' => str($pub['phase'] ?? ''), 'round' => (int)($pub['round'] ?? 0), 'scores' => array_map('intval', array_slice((array)($pub['scores'] ?? [0, 0]), 0, 2)), 'turn' => isset($pub['turn']) && is_int($pub['turn']) ? $pub['turn'] : null, 'dealer' => (int)($pub['dealer'] ?? 0)] : null;
    q('UPDATE ' . T('games') . ' SET state=?, pub=?, ver=ver+1, host_seen=? WHERE id=?', [jenc($st), jenc($pubc), nowms(), $gid]);
    foreach ($views as $i => $vw) upsertView($gid, (int)$i, jenc($vw));
    $done = G($b, 'done');
    if (is_array($done)) foreach (array_slice($done, 0, 100) as $x) if (is_array($x) && is_int($x['id'] ?? null)) q('UPDATE ' . T('actions') . ' SET done=1, res=? WHERE game_id=? AND id=?', [isset($x['res']) ? jenc($x['res']) : null, $gid, $x['id']]);
    return ['ver' => $g['ver'] + 1];
});
/* l'hôte écarte des actions sans changer l'état (erreurs) */
R('POST', '/g/([a-z0-9]{6,16})/ack', 'member', function ($c) {
    $gid = $c['a'][0]; $g = game($gid, true); if ($g['host_member'] !== $c['ses']['member_id']) throw E(409, 'not_host');
    $done = G($c['b'], 'done'); if (is_array($done)) foreach (array_slice($done, 0, 100) as $x) if (is_array($x) && is_int($x['id'] ?? null)) q('UPDATE ' . T('actions') . ' SET done=1, res=? WHERE game_id=? AND id=?', [isset($x['res']) ? jenc($x['res']) : null, $gid, $x['id']]);
    return ['ok' => true];
});

R('POST', '/g/([a-z0-9]{6,16})/chat', 'member', function ($c) {
    $gid = $c['a'][0]; $t = slice(jtrim(str(G($c['b'], 't'))), 300); if ($t === '') throw E(400, 'empty');
    limitCheck('chat' . $gid . $c['ses']['member_id'], 40); limitHit('chat' . $gid . $c['ses']['member_id'], 60000);
    game($gid, true); q('UPDATE ' . T('games') . ' SET cseq=cseq+1 WHERE id=?', [$gid]); $id = (int)val('SELECT cseq FROM ' . T('games') . ' WHERE id=?', [$gid]);
    q('INSERT INTO ' . T('chat') . '(game_id,id,member_id,text,at) VALUES(?,?,?,?,?)', [$gid, $id, $c['ses']['member_id'], $t, nowms()]);
    if ($id % 50 === 0) q('DELETE FROM ' . T('chat') . ' WHERE game_id=? AND id<?', [$gid, $id - 300]);
    return ['id' => $id];
});

/* ---------- joueur : profil dans la partie, archive, départ, prise d'une place ---------- */
R('POST', '/g/([a-z0-9]{6,16})/me', 'member', function ($c) {
    $gid = $c['a'][0]; $b = $c['b']; game($gid, true);
    if (G($b, 'name') !== null) q('UPDATE ' . T('members') . ' SET name=? WHERE game_id=? AND id=?', [cleanName(G($b, 'name')), $gid, $c['ses']['member_id']]);
    if (G($b, 'av') !== null) q('UPDATE ' . T('members') . ' SET av=? WHERE game_id=? AND id=?', [cleanAv(G($b, 'av')), $gid, $c['ses']['member_id']]);
    bumpM($gid); return ['ok' => true];
});
R('POST', '/g/([a-z0-9]{6,16})/archive', 'member', function ($c) {
    $gid = $c['a'][0]; q('UPDATE ' . T('members') . ' SET archived=? WHERE game_id=? AND id=?', [G($c['b'], 'on') ? 1 : 0, $gid, $c['ses']['member_id']]); return ['ok' => true];
});
R('POST', '/g/([a-z0-9]{6,16})/leave', 'member', function ($c) {
    $gid = $c['a'][0]; $me = $c['ses']['member_id'];
    $g = game($gid, true); $seats = seatsOf($g); $s = seatOf($seats, $me);
    if ($s !== null && $g['status'] !== 'play') $seats[$s] = aiSeat($s + 3);
    q('UPDATE ' . T('members') . " SET quit=1, role='member' WHERE game_id=? AND id=?", [$gid, $me]);
    q('UPDATE ' . T('games') . ' SET seats=?, mver=mver+1' . ($g['host_member'] === $me ? ", host_member=''" : '') . ' WHERE id=?', [jenc($seats), $gid]);
    ensureAdmin($gid, $seats);
    q('DELETE FROM ' . T('sessions') . ' WHERE th=?', [$c['ses']['th']]);
    return ['ok' => true];
});
R('POST', '/g/([a-z0-9]{6,16})/take', 'member', function ($c) {
    $gid = $c['a'][0]; $me = $c['ses']['member_id']; $seat = G($c['b'], 'seat'); if (!is_int($seat) || $seat < 0 || $seat > 3) throw E(400, 'bad_seat');
    $g = game($gid, true); $seats = seatsOf($g);
    if (seatOf($seats, $me) !== null) throw E(409, 'already_seated');
    if (!seatFree($gid, $seats[$seat])) throw E(409, 'seat_taken');
    if ($c['ses']['role'] !== 'admin' && needApproval($g, $me)) { addReq($g, ['k' => 'take', 'mid' => $me, 'seat' => $seat]); return ['ok' => true, 'pending' => true]; }
    $seats[$seat] = ['k' => 'h', 'mid' => $me];
    q('UPDATE ' . T('games') . ' SET seats=?, mver=mver+1 WHERE id=?', [jenc($seats), $gid]); return ['ok' => true];
});

/* un joueur à table fait jouer une IA à la place d'un joueur absent (il pourra reprendre une place en revenant) */
R('POST', '/g/([a-z0-9]{6,16})/replace', 'member', function ($c) {
    $gid = $c['a'][0]; $seat = G($c['b'], 'seat'); if (!is_int($seat) || $seat < 0 || $seat > 3) throw E(400, 'bad_seat');
    $g = game($gid, true); $seats = seatsOf($g);
    if (seatOf($seats, $c['ses']['member_id']) === null && $c['ses']['role'] !== 'admin') throw E(403, 'no_seat');
    if ($seats[$seat]['k'] !== 'h') throw E(409, 'seat_ai');
    $mid = $seats[$seat]['mid'];
    $mm = row('SELECT seen_at,quit FROM ' . T('members') . ' WHERE game_id=? AND id=?', [$gid, $mid]);
    if ($mm && !(int)$mm['quit'] && nowms() - (int)$mm['seen_at'] < 30000) throw E(409, 'player_present');
    if ($c['ses']['role'] !== 'admin' && adminOnline($gid, $c['ses']['member_id'])) { addReq($g, ['k' => 'replace', 'mid' => $c['ses']['member_id'], 'seat' => $seat, 'target' => $mid]); return ['ok' => true, 'pending' => true]; }
    $ai = G($c['b'], 'ai'); $seats[$seat] = aiSeat($seat + 4, is_array($ai) ? $ai : []);
    q('UPDATE ' . T('games') . ' SET seats=?, mver=mver+1' . ($g['host_member'] === $mid ? ", host_member=''" : '') . ' WHERE id=?', [jenc($seats), $gid]);
    return ['ok' => true];
});

/* ---------- 1.5 : audio / vidéo (WebRTC). Le serveur ne fait que relayer les messages de connexion entre joueurs. ---------- */
R('POST', '/g/([a-z0-9]{6,16})/media', 'member', function ($c) {
    $m = (int)G($c['b'], 'm'); if ($m < 0 || $m > 2) throw E(400, 'bad_media');
    q('UPDATE ' . T('members') . ' SET media=? WHERE game_id=? AND id=?', [$m, $c['a'][0], $c['ses']['member_id']]);
    q('UPDATE ' . T('games') . ' SET mver=mver+1 WHERE id=?', [$c['a'][0]]); return ['ok' => true];
});
R('POST', '/g/([a-z0-9]{6,16})/rtc', 'member', function ($c) {
    $gid = $c['a'][0]; $to = str(G($c['b'], 'to')); $d = G($c['b'], 'd');
    if (!is_array($d)) throw E(400, 'bad_rtc'); $data = jenc($d); if (strlen($data) > 30000) throw E(413, 'rtc_too_big');
    if (!val('SELECT 1 FROM ' . T('members') . ' WHERE game_id=? AND id=? AND quit=0', [$gid, $to])) throw E(404, 'no_member');
    game($gid, true); q('UPDATE ' . T('games') . ' SET xseq=xseq+1 WHERE id=?', [$gid]); $id = (int)val('SELECT xseq FROM ' . T('games') . ' WHERE id=?', [$gid]); $now = nowms();
    q('INSERT INTO ' . T('rtc') . '(game_id,id,from_mid,to_mid,data,at) VALUES(?,?,?,?,?,?)', [$gid, $id, $c['ses']['member_id'], $to, $data, $now]);
    if ($id % 40 === 0) q('DELETE FROM ' . T('rtc') . ' WHERE game_id=? AND at<?', [$gid, $now - 120000]);
    return ['id' => $id];
}, true);

/* ---------- administrateur de la partie ---------- */
R('POST', '/g/([a-z0-9]{6,16})/req', 'admin', function ($c) {
    $gid = $c['a'][0]; $id = str(G($c['b'], 'id')); $ok = !!G($c['b'], 'ok');
    $g = game($gid, true); $r = reqsOf($g); $req = null; foreach ($r as $x) if ($x['id'] === $id) $req = $x;
    $r = array_values(array_filter($r, function ($x) use ($id) { return $x['id'] !== $id; }));
    $seats = seatsOf($g); $hostReset = false; $res = 'gone';
    if ($req && $ok) {
        $s = (int)$req['seat'];
        if (($req['k'] === 'join' || $req['k'] === 'take') && seatFree($gid, $seats[$s]) && seatOf($seats, $req['mid']) === null) { $seats[$s] = ['k' => 'h', 'mid' => $req['mid']]; $res = 'done'; }
        elseif ($req['k'] === 'replace' && ($seats[$s]['k'] ?? '') === 'h' && $seats[$s]['mid'] === ($req['target'] ?? '')) { $seats[$s] = aiSeat($s + 4); $hostReset = $g['host_member'] === $req['target']; $res = 'done'; }
    } elseif ($req) $res = 'refused';
    q('UPDATE ' . T('games') . ' SET reqs=?, seats=?, mver=mver+1' . ($hostReset ? ", host_member=''" : '') . ' WHERE id=?', [jenc($r), jenc($seats), $gid]);
    return ['ok' => true, 'res' => $res];
});
R('POST', '/g/([a-z0-9]{6,16})/ttl', 'admin', function ($c) {
    $gid = $c['a'][0]; $g = game($gid, true); $o = jdec($g['opts']); $o['ttl'] = (int)G($c['b'], 'days'); $o = cleanOpts($o);
    q('UPDATE ' . T('games') . ' SET opts=?, mver=mver+1 WHERE id=?', [jenc($o), $gid]); return ['ok' => true, 'ttl' => $o['ttl']];
});
R('POST', '/g/([a-z0-9]{6,16})/look', 'admin', function ($c) {
    $gid = $c['a'][0]; $lk = cleanLook(G($c['b'], 'look')); if ($lk === null) throw E(400, 'bad_look');
    game($gid, true); q('UPDATE ' . T('games') . ' SET look=?, mver=mver+1 WHERE id=?', [$lk, $gid]); return ['ok' => true];
});
/* partie emportée sur le Wi-Fi local de l'appli Android : export, puis liens des joueurs (la partie en ligne s'arrête) */
R('GET', '/g/([a-z0-9]{6,16})/export', 'admin', function ($c) { return exportGame(game($c['a'][0])); });
R('POST', '/g/([a-z0-9]{6,16})/moved', 'admin', function ($c) {
    $gid = $c['a'][0]; $links = G($c['b'], 'links'); if (!is_array($links)) throw E(400, 'bad_links'); $clean = [];
    foreach ($links as $k => $u) if (is_string($u) && preg_match('#^https?://[^\s]{4,300}$#', $u)) $clean[(string)$k] = $u;
    game($gid, true); q('UPDATE ' . T('games') . ' SET moved=?, ver=ver+1, mver=mver+1 WHERE id=?', [jenc(['links' => $clean, 'where' => 'local', 'at' => nowms()]), $gid]); return ['ok' => true];
});

R('POST', '/g/([a-z0-9]{6,16})/seat', 'admin', function ($c) {
    $gid = $c['a'][0]; $b = $c['b']; $seat = G($b, 'seat'); if (!is_int($seat) || $seat < 0 || $seat > 3) throw E(400, 'bad_seat');
    $g = game($gid, true); $seats = seatsOf($g);
    if ($seats[$seat]['k'] === 'h') {
        if (!G($b, 'free')) throw E(409, 'seat_human');
        $mid = $seats[$seat]['mid']; $seats[$seat] = aiSeat($seat + 3, $b);
        if ($g['host_member'] === $mid) q('UPDATE ' . T('games') . " SET host_member='' WHERE id=?", [$gid]);
    } else $seats[$seat] = aiSeat($seat, $b + $seats[$seat]);
    q('UPDATE ' . T('games') . ' SET seats=?, mver=mver+1 WHERE id=?', [jenc($seats), $gid]); return ['ok' => true];
});
R('POST', '/g/([a-z0-9]{6,16})/back', 'admin', function ($c) {
    $gid = $c['a'][0]; $bk = cleanBack(G($c['b'], 'back')); if ($bk === null) throw E(400, 'bad_back');
    game($gid, true); q('UPDATE ' . T('games') . ' SET back=?, mver=mver+1 WHERE id=?', [$bk, $gid]); return ['ok' => true];
}, true);
R('POST', '/g/([a-z0-9]{6,16})/start', 'admin', function ($c) {
    $gid = $c['a'][0]; $g = game($gid, true); if ($g['status'] === 'play') return ['ok' => true];
    q("UPDATE " . T('games') . " SET status='play', ver=ver+1, mver=mver+1 WHERE id=?", [$gid]); return ['ok' => true];
});
R('POST', '/g/([a-z0-9]{6,16})/opts', 'admin', function ($c) {
    $gid = $c['a'][0]; $b = $c['b']; $g = game($gid, true);
    $title = G($b, 'title') !== null ? (slice(jtrim(str(G($b, 'title'))), 80) ?: $g['title']) : $g['title'];
    $opts = G($b, 'opts') !== null ? cleanOpts(G($b, 'opts')) : cleanOpts(jdec($g['opts']));
    if (G($b, 'opts') !== null && $g['status'] === 'play' && $g['state'] !== null) throw E(409, 'game_running');
    q('UPDATE ' . T('games') . ' SET title=?, opts=?, mver=mver+1 WHERE id=?', [$title, jenc($opts), $gid]); return ['ok' => true];
});
/* Recommencer à zéro (scores effacés) ou revanche (partie terminée comptée, nouvelle partie avec les mêmes joueurs) */
R('POST', '/g/([a-z0-9]{6,16})/restart', 'admin', function ($c) {
    $gid = $c['a'][0]; $b = $c['b']; $mode = G($b, 'mode') === 'revanche' ? 'revanche' : 'reset';
    $g = game($gid, true); $meta = metaOf($g); $pub = jdec($g['pub']);
    if ($mode === 'revanche') {
        if (is_array($pub) && ($pub['phase'] ?? '') === 'over') { $sc = $pub['scores'] ?? [0, 0]; $w = $sc[0] >= $sc[1] ? 0 : 1; $meta['wins'][$w] = (int)$meta['wins'][$w] + 1; }
        $meta['match'] = (int)$meta['match'] + 1;
    }
    $opts = G($b, 'opts') !== null ? cleanOpts(G($b, 'opts')) : cleanOpts(jdec($g['opts']));
    q("UPDATE " . T('games') . " SET state=NULL, pub=NULL, status='play', meta=?, opts=?, ver=ver+1, mver=mver+1 WHERE id=?", [jenc($meta), jenc($opts), $gid]);
    q('DELETE FROM ' . T('views') . ' WHERE game_id=?', [$gid]);
    q('UPDATE ' . T('actions') . ' SET done=1, res=? WHERE game_id=? AND done=0', [jenc(['err' => 'La partie a été relancée.']), $gid]);
    return ['ok' => true, 'mode' => $mode];
});
R('DELETE', '/g/([a-z0-9]{6,16})', 'admin', function ($c) {
    $gid = $c['a'][0]; game($gid, true); q('UPDATE ' . T('games') . ' SET deleted_at=?, ver=ver+1, mver=mver+1 WHERE id=?', [nowms(), $gid]); return ['ok' => true];
});

/* ---------- comptes (base séparée) ---------- */
R('POST', '/acct/signup', 'none', function ($c) { return acctSignup($c['b'], $c['ip']); });
R('POST', '/acct/login', 'none', function ($c) { return acctLogin($c['b'], $c['ip']); });
R('POST', '/acct/forgot', 'none', function ($c) { return acctForgot($c['b'], $c['ip']); });
R('POST', '/acct/reset', 'none', function ($c) { return acctReset($c['b'], $c['ip']); });
R('POST', '/acct/logout', 'acct', function ($c) { aq('DELETE FROM ' . AT('sessions') . ' WHERE th=?', [$c['acc']['_th']]); return ['ok' => true]; });
R('GET', '/acct/vault', 'acct', function ($c) { return acctVaultGet($c['acc']); });
R('PUT', '/acct/vault', 'acct', function ($c) { return acctVaultPut($c['acc'], $c['b']); }, true);
R('POST', '/acct/password', 'acct', function ($c) { return acctSetPw($c['acc'], $c['b']); });
R('POST', '/acct/delete', 'acct', function ($c) {
    if (!password_verify(str(G($c['b'], 'password')), (string)$c['acc']['pw_hash'])) { usleep(400000); throw E(401, 'bad_login'); }
    acctDelete($c['acc']['id']); return ['ok' => true];
});

/* ---------- répartiteur ---------- */
function reqHeader($n) { $k = 'HTTP_' . strtoupper(str_replace('-', '_', $n)); return $_SERVER[$k] ?? null; }
function sendOut($s, $body, $type = 'application/json; charset=utf-8') {
    http_response_code($s);
    header('Content-Type: ' . $type); header('Cache-Control: no-store'); header('X-Content-Type-Options: nosniff'); header('Referrer-Policy: no-referrer');
    echo $body;
}
function bearer() {
    $h = reqHeader('authorization') ?? ($_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? null);
    if ($h === null && function_exists('getallheaders')) foreach (getallheaders() as $k => $v) if (strtolower($k) === 'authorization') $h = $v;
    return preg_replace('/^Bearer /', '', (string)$h);
}
function clientIp() {
    if (cfg('trust_proxy') && !empty($_SERVER['HTTP_X_FORWARDED_FOR'])) return trim(explode(',', $_SERVER['HTTP_X_FORWARDED_FOR'])[0]);
    return $_SERVER['REMOTE_ADDR'] ?? '?';
}
function readBody($max) {
    $raw = file_get_contents('php://input', false, null, 0, $max + 1);
    if (strlen((string)$raw) > $max) throw E(413, 'too_big');
    if ($raw === '' || $raw === false) return [];
    $b = json_decode($raw, true); if (!is_array($b)) throw E(400, 'bad_json'); return $b;
}

try {
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    $path = rawurldecode(parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH));
    $route = null; $a = [];
    foreach ($ROUTES as $r) if ($r['m'] === $method && preg_match($r['re'], $path, $mm)) { $route = $r; $a = array_slice($mm, 1); break; }
    if (!$route) throw E(404, 'not_found');
    $ctx = ['a' => $a, 'ip' => clientIp(), 'b' => [], 'ses' => null, 'acc' => null];
    if (in_array($method, ['POST', 'PUT', 'PATCH'], true)) $ctx['b'] = readBody($route['big'] ? 2097152 : 262144);
    $fn = $route['fn'];
    if ($route['auth'] === 'acct') { $ctx['acc'] = acctAuth(); $res = $fn($ctx); }
    elseif ($route['auth'] !== 'none') {
        $tok = bearer(); if ($tok === '') throw E(401, 'unauthorized');
        $ses = row('SELECT * FROM ' . T('sessions') . ' WHERE th=?', [sha($tok)]);
        if (!$ses || $ses['game_id'] !== $a[0]) throw E(401, 'unauthorized');
        $mr = row('SELECT role,quit FROM ' . T('members') . ' WHERE game_id=? AND id=?', [$a[0], $ses['member_id']]);
        if (!$mr || (int)$mr['quit']) throw E(401, 'unauthorized');
        $ses['role'] = $mr['role'] ?: 'member';
        if ($route['auth'] === 'admin' && $ses['role'] !== 'admin') throw E(403, 'admin_only');
        $ctx['ses'] = $ses;
        $res = $method === 'GET' ? $fn($ctx) : tx(function () use ($fn, $ctx) { return $fn($ctx); });
    } else $res = $fn($ctx);
    sendOut(200, jenc($res));
} catch (HttpError $e) {
    sendOut($e->s, jenc(['error' => $e->code_] + (is_array($e->extra) ? $e->extra : [])));
} catch (Throwable $e) {
    error_log('Simply Play Cards : ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
    sendOut(500, jenc(['error' => 'server_error']));
}
