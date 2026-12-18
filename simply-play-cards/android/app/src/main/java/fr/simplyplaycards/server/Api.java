package fr.simplyplaycards.server;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static fr.simplyplaycards.server.Json.*;

/**
 * Même API que le site PHP (api/index.php), en mémoire avec sauvegarde dans un fichier, pour jouer sans Internet :
 * le téléphone hôte fait serveur sur son Wi-Fi local. Les routes /_local/... (réservées au téléphone hôte) gèrent
 * le Wi-Fi local et le transfert des parties vers le site en ligne dès qu'Internet est disponible.
 */
public final class Api {
    public static final long HOST_TTL = 15000;
    public static final int MAX_MEMBERS = 30;
    public static final int LONGPOLL = 12;
    static final String ALPHA = "abcdefghjkmnpqrstuvwxyz23456789";
    static final String[] AI_NAMES = {"Agathe", "Francis", "Manon", "Gaston", "Lucette", "Raymond", "Simone", "Marcel"};
    static final Pattern IMG = Pattern.compile("^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$");

    /** Ce que fournit le téléphone (Android) ou le banc d'essai. */
    public interface Platform {
        boolean internet();
        Map<String, Object> hotspot();   // {on, ssid, pass, err}
        void syncChanged();               // une partie vient d'être transférée (ou a échoué)
    }

    public static final class HttpError extends RuntimeException {
        public final int status; public final String code; public final Map<String, Object> extra;
        public HttpError(int s, String c) { this(s, c, null); }
        public HttpError(int s, String c, Map<String, Object> x) { super(c); status = s; code = c; extra = x; }
    }
    static HttpError E(int s, String c) { return new HttpError(s, c); }

    /* ================= données ================= */
    static final class Member { String id, name, av, role, ip; long joinedAt, seenAt; boolean archived, quit; int media; }
    static final class Rtc { long id; String from, to, data; long at; }
    static final class Act { long id; String mid; int seat; String role, data, res; long at; boolean done; }
    static final class Chat { long id; String mid, text; long at; }
    static final class Game {
        String id, code, title, status = "lobby", creator = "", hostMember = "", state, back, look;
        final List<Object> reqs = new ArrayList<>(); final List<Rtc> rtc = new ArrayList<>(); long xseq; final Map<String, String> tokens = new LinkedHashMap<>();
        Map<String, Object> opts, pub, meta; List<Object> seats;
        long ver = 1, mver = 1, cseq = 0, aseq = 0, hostSeen, createdAt, seenAt, deletedAt;
        String[] views = new String[4];
        final List<Member> members = new ArrayList<>(); final List<Act> acts = new ArrayList<>(); final List<Chat> chat = new ArrayList<>();
        Map<String, Object> sync;  // {status: pending|sending|error|done, err, at, online, ogid, links:{mid:{url}}}
        boolean syncing;
        Member member(String mid) { for (Member m : members) if (m.id.equals(mid)) return m; return null; }
        boolean moved() { return sync != null && "done".equals(sync.get("status")); }
    }

    final Object lock = new Object();
    final Map<String, Game> games = new LinkedHashMap<>();
    final Map<String, String[]> sessions = new HashMap<>();   // sha(jeton) -> {gid, mid}
    final Map<String, Object> settings = new LinkedHashMap<>();
    final File file; final Platform platform; final SecureRandom rnd = new SecureRandom();
    volatile boolean dirty; volatile boolean alive = true; public volatile int port = 8080; public volatile int tlsPort = 0;
    final Object syncWake = new Object();
    final Map<String, Long> ipSeen = new java.util.concurrent.ConcurrentHashMap<>();

    final String onlineDefault;
    public Api(File dataFile, Platform p) { this(dataFile, p, ""); }
    public Api(File dataFile, Platform p, String online) {
        file = dataFile; platform = p; onlineDefault = online == null ? "" : online.replaceAll("/+$", ""); load();
        Thread saver = new Thread(() -> { while (alive) { try { Thread.sleep(1500); } catch (InterruptedException e) { break; } if (dirty) save(); } }, "spc-save");
        saver.setDaemon(true); saver.start();
        Thread syncer = new Thread(this::syncLoop, "spc-sync"); syncer.setDaemon(true); syncer.start();
    }
    public void stop() { alive = false; if (dirty) save(); synchronized (syncWake) { syncWake.notifyAll(); } }
    /** à appeler quand le réseau change (Internet retrouvé) */
    public void networkChanged() { synchronized (syncWake) { syncWake.notifyAll(); } }

    static long now() { return System.currentTimeMillis(); }
    String rid(int n) { StringBuilder b = new StringBuilder(); for (int k = 0; k < n; k++) b.append(ALPHA.charAt(rnd.nextInt(ALPHA.length()))); return b.toString(); }
    String mkToken() { byte[] x = new byte[24]; rnd.nextBytes(x); return Base64.getUrlEncoder().withoutPadding().encodeToString(x); }
    static String sha(String s) {
        try { byte[] d = MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)); StringBuilder b = new StringBuilder(); for (byte x : d) b.append(String.format("%02x", x & 255)); return b.toString(); }
        catch (Exception e) { throw new RuntimeException(e); }
    }
    void changed() { dirty = true; lock.notifyAll(); }

    /* ================= nettoyage des entrées (comme lib.php) ================= */
    static String jtrim(String s) { return s.replaceAll("^[\\s\\u00a0\\ufeff]+|[\\s\\u00a0\\ufeff]+$", ""); }
    static String slice(String s, int n) { int cp = s.codePointCount(0, s.length()); return cp <= n ? s : s.substring(0, s.offsetByCodePoints(0, n)); }
    static Map<String, Object> cleanOpts(Object o) {
        Map<String, Object> m = map(o); if (m == null) m = new HashMap<>();
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("variant", "coinche");
        Object t = m.get("target"); long tv = isInt(t) ? lng(t, 1000) : 1000; r.put("target", (tv == 500 || tv == 1000 || tv == 1500 || tv == 2000 || tv == 3000) ? tv : 1000L);
        r.put("rules", pick(m.get("rules"), "enforce", "enforce", "warn", "free"));
        r.put("count", pick(m.get("count"), "contract", "contract", "auto"));
        r.put("dir", pick(m.get("dir"), "ccw", "ccw", "cw"));
        r.put("annonces", truthy(m.get("annonces")));
        r.put("ta", truthy(m.get("ta")));
        r.put("surcoinche", m.containsKey("surcoinche") ? truthy(m.get("surcoinche")) : true);
        long ttl = isInt(m.get("ttl")) ? lng(m.get("ttl"), 0) : 0; r.put("ttl", (ttl == 30 || ttl == 90 || ttl == 180 || ttl == 365) ? ttl : 0L);
        r.put("coinche", true);
        return r;
    }
    static String pick(Object v, String def, String... allowed) { for (String a : allowed) if (a.equals(v)) return a; return def; }
    static Map<String, Object> aiSeat(int n, Object xo) {
        Map<String, Object> x = map(xo); if (x == null) x = new HashMap<>();
        long sk = lng(x.get("skill"), 3), rk = lng(x.get("risk"), 3);
        List<Object> av = list(x.get("av")); long a0, a1;
        if (av == null || av.size() != 2) { a0 = n % 4; a1 = (n * 2 + 1) % 6; } else { a0 = lng(av.get(0), 0); a1 = lng(av.get(1), 0); }
        String nm = slice(jtrim(str(x.get("name"))), 24); if (nm.isEmpty()) nm = AI_NAMES[n % AI_NAMES.length];
        return o("k", "ai", "name", nm, "skill", Math.max(1, Math.min(5, sk)), "risk", Math.max(1, Math.min(5, rk)), "av", a(a0 % 4, a1 % 6));
    }
    static String cleanBack(Object v) {
        Map<String, Object> m = map(v); if (m == null) return null;
        if (isInt(m.get("i"))) return write(o("i", Math.max(0, Math.min(6, lng(m.get("i"), 0)))));
        if (m.get("custom") instanceof String) {
            String u = (String) m.get("custom"); if (u.length() > 120000) throw E(413, "back_too_big");
            if (!IMG.matcher(u).matches()) throw E(400, "bad_back"); return write(o("custom", u));
        }
        return null;
    }
    static String cleanName(Object v) { String n = slice(jtrim(str(v)), 24); if (n.isEmpty()) throw E(400, "bad_name"); return n; }
    static String cleanAv(Object v) {
        String s = str(v);
        if (s.matches("^b:\\d{1,2}$")) return s;
        if (s.startsWith("data:image/jpeg;base64,") || s.startsWith("data:image/png;base64,") || s.startsWith("data:image/webp;base64,")) {
            if (s.length() > 90000) throw E(413, "avatar_too_big"); if (!IMG.matcher(s).matches()) throw E(400, "bad_avatar"); return s;
        }
        return "b:0";
    }
    static Map<String, Object> cleanPub(Object p) {
        Map<String, Object> m = map(p); if (m == null) return null;
        List<Object> sc = list(m.get("scores")); List<Object> scores = a(0L, 0L);
        if (sc != null) for (int k = 0; k < 2 && k < sc.size(); k++) scores.set(k, lng(sc.get(k), 0));
        return o("phase", str(m.get("phase")), "round", lng(m.get("round"), 0), "scores", scores, "turn", isInt(m.get("turn")) ? m.get("turn") : null, "dealer", lng(m.get("dealer"), 0));
    }

    /* ================= accès ================= */
    Game game(String gid) {
        Game g = games.get(gid); if (g == null) throw E(404, "game_not_found");
        if (g.deletedAt > 0) throw new HttpError(410, "game_deleted", o("title", g.title));
        return g;
    }
    static Integer seatOf(List<Object> seats, String mid) {
        for (int k = 0; k < seats.size(); k++) { Map<String, Object> s = map(seats.get(k)); if (s != null && "h".equals(s.get("k")) && mid.equals(s.get("mid"))) return k; }
        return null;
    }
    static String sk(Object s) { return str(get(s, "k")); }
    String[] newMember(Game g, String name, String av, String role) {
        if (g.members.size() >= MAX_MEMBERS) throw E(409, "too_many_members");
        Member m = new Member(); m.id = rid(8); m.name = name; m.av = av; m.role = role; m.joinedAt = m.seenAt = now(); g.members.add(m);
        String tok = mkToken(); sessions.put(sha(tok), new String[]{g.id, m.id});
        return new String[]{m.id, tok};
    }
    List<Object> membersOut(Game g) {
        long n = now(); List<Object> l = new ArrayList<>();
        for (Member m : g.members) l.add(o("id", m.id, "name", m.name, "av", m.av, "role", m.role, "quit", m.quit, "online", n - m.seenAt < 30000, "media", (long) m.media));
        return l;
    }
    Map<String, Object> metaOf(Game g) { Map<String, Object> m = g.meta != null ? g.meta : o(); if (!m.containsKey("match")) m.put("match", 1L); if (!m.containsKey("wins")) m.put("wins", a(0L, 0L)); return m; }
    Map<String, Object> gameMeta(Game g) {
        Map<String, Object> m = metaOf(g);
        return o("back", g.back == null ? null : Json.parse(g.back), "look", g.look == null ? null : Json.parse(g.look), "reqs", reqsOf(g), "id", g.id, "title", g.title, "code", g.code, "opts", cleanOpts(g.opts), "status", g.status,
                "match", lng(m.get("match"), 1), "wins", m.get("wins"), "creator", g.creator, "created_at", g.createdAt);
    }
    boolean seatFree(Game g, Object s) { if ("ai".equals(sk(s))) return true; Member m = g.member(str(get(s, "mid"))); return m != null && m.quit; }
    void ensureAdmin(Game g) {
        for (Member m : g.members) if ("admin".equals(m.role) && !m.quit) return;
        /* sans Internet, seul l'appli du téléphone peut organiser : un invité (navigateur sur le Wi-Fi) ne devient jamais admin */
        for (Object s : g.seats) if ("h".equals(sk(s))) { Member m = g.member(str(get(s, "mid"))); if (m != null && !m.quit && !guest(m)) { m.role = "admin"; return; } }
        for (Member m : g.members) if (!m.quit && !guest(m)) { m.role = "admin"; return; }
    }
    static boolean guest(Member m) { return m.ip != null && !m.ip.isEmpty(); }
    static final long REQ_TTL = 180000;
    List<Object> reqsOf(Game g) { long n = now(); g.reqs.removeIf(x -> n - lng(get(x, "at"), 0) >= REQ_TTL); return new ArrayList<>(g.reqs); }
    boolean adminOnline(Game g, String except) { long n = now(); for (Member m : g.members) if ("admin".equals(m.role) && !m.quit && !m.id.equals(except) && m.seenAt > n - 45000) return true; return false; }
    boolean needApproval(Game g, String mid) { return "play".equals(g.status) && adminOnline(g, mid); }
    void addReq(Game g, Map<String, Object> req) {
        reqsOf(g); g.reqs.removeIf(x -> str(get(x, "k")).equals(req.get("k")) && lng(get(x, "seat"), -1) == lng(req.get("seat"), -2) && str(get(x, "mid")).equals(req.get("mid")));
        req.put("id", rid(6)); req.put("at", now()); g.reqs.add(req); while (g.reqs.size() > 12) g.reqs.remove(0); g.mver++;
    }
    static final List<String> FELTS = java.util.Arrays.asList("classique", "ardoise", "bistrot"), SCORES = java.util.Arrays.asList("moderne", "carnet", "ardoise");
    static String cleanLook(Object v) { Map<String, Object> m = map(v); if (m == null) return null; String f = FELTS.contains(str(m.get("felt"))) ? str(m.get("felt")) : null, sc = SCORES.contains(str(m.get("score"))) ? str(m.get("score")) : null;
        return f == null && sc == null ? null : write(o("felt", f == null ? "classique" : f, "score", sc == null ? "moderne" : sc)); }
    String uniqueCode() { String c; outer: while (true) { c = rid(8); for (Game x : games.values()) if (c.equals(x.code)) continue outer; return c; } }

    /* ================= requêtes ================= */
    public static final class Req {
        public String method, path, ip = ""; public Map<String, String> query = new HashMap<>(); public Object body; public String token = ""; public boolean loopback;
        Map<String, Object> b() { Map<String, Object> m = map(body); return m == null ? new HashMap<>() : m; }
        String q(String k, String d) { String v = query.get(k); return v == null ? d : v; }
    }
    static final class Ctx { String gid, mid, role, th; Game g; String[] a; }
    interface H { Object run(Req r, Ctx c); }
    static final class Route { final String m; final Pattern re; final String auth; final H fn; final boolean big;
        Route(String m, String p, String auth, H fn, boolean big) { this.m = m; this.re = Pattern.compile("^/api/v1" + p + "$"); this.auth = auth; this.fn = fn; this.big = big; } }
    final List<Route> routes = new ArrayList<>();
    void R(String m, String p, String auth, H fn) { routes.add(new Route(m, p, auth, fn, false)); }
    void R(String m, String p, String auth, H fn, boolean big) { routes.add(new Route(m, p, auth, fn, big)); }
    public boolean isBig(String method, String path) { for (Route r : routes) if (r.m.equals(method) && r.re.matcher(path).matches()) return r.big; return false; }

    /** Traite une requête de l'API ; renvoie {statut, JSON}. */
    public Object[] handle(Req r) {
        try {
            Route route = null; String[] a = null;
            for (Route x : routes) { if (!x.m.equals(r.method)) continue; Matcher mm = x.re.matcher(r.path); if (mm.matches()) { route = x; a = new String[mm.groupCount()]; for (int k = 0; k < a.length; k++) a[k] = mm.group(k + 1); break; } }
            if (route == null) throw E(404, "not_found");
            Ctx c = new Ctx(); c.a = a;
            Object res;
            if ("sync".equals(route.auth)) res = route.fn.run(r, c);   // gère lui-même le verrou (attente longue)
            else synchronized (lock) {
                if ("local".equals(route.auth) && !r.loopback) throw E(403, "local_only");
                if ("member".equals(route.auth) || "admin".equals(route.auth)) auth(r, c, route.auth);
                res = route.fn.run(r, c);
            }
            return new Object[]{200, write(res)};
        } catch (HttpError e) {
            Map<String, Object> m = o("error", e.code); if (e.extra != null) m.putAll(e.extra); return new Object[]{e.status, write(m)};
        } catch (Exception e) {
            e.printStackTrace(); return new Object[]{500, write(o("error", "server_error"))};
        }
    }
    void auth(Req r, Ctx c, String level) {
        if (r.token.isEmpty()) throw E(401, "unauthorized");
        String th = sha(r.token); String[] s = sessions.get(th);
        if (s == null || !s[0].equals(c.a[0])) throw E(401, "unauthorized");
        Game g = games.get(s[0]); Member m = g == null ? null : g.member(s[1]);
        if (g == null || m == null || m.quit) throw E(401, "unauthorized");
        if (g.moved()) throw new HttpError(410, "moved", o("url", linkFor(g, m.id), "online", g.sync.get("online")));
        if (g.deletedAt > 0) throw new HttpError(410, "game_deleted", o("title", g.title));
        c.gid = g.id; c.mid = m.id; c.role = m.role == null ? "member" : m.role; c.th = th; c.g = g;
        if ("admin".equals(level) && !"admin".equals(c.role)) throw E(403, "admin_only");
    }
    void writable(Game g) { if (g.syncing) throw E(503, "syncing"); }
    String linkFor(Game g, String mid) { Map<String, Object> l = map(get(g.sync.get("links"), mid)); return l == null ? str(g.sync.get("online")) : str(l.get("url")); }

    { routes(); }
    private void routes() {
        R("GET", "/health", "none", (r, c) -> o("ok", true, "offline", true, "app", "android", "longpoll", (long) LONGPOLL, "online", online(), "tls", (long) tlsPort));

        R("POST", "/games", "none", (r, c) -> {
            if (!r.loopback) throw E(403, "app_only");   // les invités du Wi-Fi rejoignent, ils ne créent pas
            Map<String, Object> b = r.b();
            String title = slice(jtrim(str(b.get("title"))), 80); if (title.isEmpty()) title = "Coinche";
            Map<String, Object> opts = cleanOpts(b.get("opts")); String name = cleanName(b.get("name")), av = cleanAv(b.get("av"));
            List<Object> ai = list(b.get("ai")); if (ai == null) ai = new ArrayList<>();
            String back = cleanBack(b.get("back"));
            Game g = new Game(); g.id = rid(10); g.code = uniqueCode(); g.title = title; g.opts = opts;
            String[] mt = newMember(g, name, av, "admin");
            g.seats = new ArrayList<>(); g.seats.add(o("k", "h", "mid", mt[0]));
            for (int k = 1; k <= 3; k++) g.seats.add(aiSeat(k - 1, k - 1 < ai.size() ? ai.get(k - 1) : null));
            g.status = truthy(b.get("start")) ? "play" : "lobby"; g.meta = o("match", 1L, "wins", a(0L, 0L)); g.creator = mt[0];
            g.createdAt = g.seenAt = now(); g.back = back; g.look = cleanLook(b.get("look")); games.put(g.id, g); changed();
            return o("gid", g.id, "mid", mt[0], "token", mt[1], "code", g.code);
        }, true);

        R("POST", "/mine", "none", (r, c) -> {
            List<Object> toks = list(r.b().get("tokens")); if (toks == null) throw E(400, "bad_tokens");
            List<Object> out = new ArrayList<>();
            for (int i = 0; i < toks.size() && i < 150; i++) {
                String[] s = sessions.get(sha(str(toks.get(i)))); Game g = s == null ? null : games.get(s[0]); Member m = g == null ? null : g.member(s[1]);
                if (g == null || m == null) { out.add(o("i", (long) i, "gone", true)); continue; }
                long ttl = lng(cleanOpts(g.opts).get("ttl"), 0); if (ttl > 0 && g.deletedAt == 0 && g.seenAt < now() - ttl * 86400000L) { g.deletedAt = now(); dirty = true; }
                Integer seat = seatOf(g.seats, m.id); Map<String, Object> pub = g.pub; Map<String, Object> meta = metaOf(g);
                List<Object> names = new ArrayList<>();
                for (Object st : g.seats) { if ("ai".equals(sk(st))) names.add(o("n", get(st, "name"), "ai", true)); else { Member x = g.member(str(get(st, "mid"))); names.add(o("n", x == null ? "" : x.name)); } }
                boolean turn = pub != null && seat != null && isInt(pub.get("turn")) && lng(pub.get("turn"), -1) == seat
                        && ("bid".equals(pub.get("phase")) || "play".equals(pub.get("phase")) || "coinche".equals(pub.get("phase")) || "surco".equals(pub.get("phase")));
                Map<String, Object> e = o("i", (long) i, "gid", g.id, "mid", m.id, "title", g.title, "status", g.status, "deleted", g.deletedAt > 0, "archived", m.archived, "quit", m.quit,
                        "role", m.role, "seat", seat == null ? null : (long) seat, "pub", pub, "match", lng(meta.get("match"), 1), "wins", meta.get("wins"), "myTurn", turn && !g.moved(), "names", names,
                        "seen_at", g.seenAt, "created_at", g.createdAt, "target", cleanOpts(g.opts).get("target"));
                if (g.moved()) { e.put("moved", true); e.put("url", linkFor(g, m.id)); }
                out.add(e);
            }
            return o("games", out);
        });

        R("GET", "/invite/([a-z0-9]{6,16})", "none", (r, c) -> {
            Game g = byCode(c.a[0]); if (g == null || g.deletedAt > 0 || g.moved()) throw E(404, "bad_code");
            List<Object> out = new ArrayList<>();
            for (Object s : g.seats) {
                if ("ai".equals(sk(s))) out.add(o("k", "ai", "name", get(s, "name"), "av", get(s, "av")));
                else { Member m = g.member(str(get(s, "mid"))); out.add(o("k", m != null && m.quit ? "free" : "h", "name", m == null ? "?" : m.name, "av", m == null ? "b:0" : m.av)); }
            }
            return o("gid", g.id, "title", g.title, "status", g.status, "opts", cleanOpts(g.opts), "seats", out);
        });
        R("POST", "/invite/([a-z0-9]{6,16})", "none", (r, c) -> {
            Map<String, Object> b = r.b(); String name = cleanName(b.get("name")), av = cleanAv(b.get("av")); Object so = b.get("seat");
            if (!isInt(so) || lng(so, -1) < 0 || lng(so, -1) > 3) throw E(400, "bad_seat"); int seat = (int) lng(so, 0);
            Game g0 = byCode(c.a[0]); if (g0 == null || g0.moved()) throw E(404, "bad_code");
            Game g = game(g0.id); writable(g);
            if (!seatFree(g, g.seats.get(seat))) throw E(409, "seat_taken");
            String[] mt = newMember(g, name, av, "member");
            if (needApproval(g, mt[0])) { addReq(g, o("k", "join", "mid", mt[0], "seat", (long) seat)); changed(); return o("gid", g.id, "mid", mt[0], "token", mt[1], "pending", true); }
            g.seats.set(seat, o("k", "h", "mid", mt[0])); g.mver++; changed();
            return o("gid", g.id, "mid", mt[0], "token", mt[1]);
        });

        /* ---------- synchronisation (attente longue, réveil immédiat à chaque changement) ---------- */
        R("GET", "/g/([a-z0-9]{6,16})/sync", "sync", (r, c) -> {
            synchronized (lock) {
                auth(r, c, "member");
                Game g = c.g; String me = c.mid;
                long v = lng(r.q("v", "0"), 0), m = lng(r.q("m", "0"), 0), cs = lng(r.q("c", "0"), 0), a = lng(r.q("a", "0"), 0), rr = lng(r.q("r", "-1"), -1);
                boolean h = "1".equals(r.q("h", "")), pend = "1".equals(r.q("p", "")), wantState = "1".equals(r.q("s", "1"));
                long wait = "1".equals(r.q("w", "")) ? LONGPOLL * 1000L : 0; long deadline = now() + wait; long xc = lng(r.q("x", "-1"), -1);
                Member mem = g.member(me); long n = now(); if (mem != null && n - mem.seenAt > 15000) mem.seenAt = n; if (mem != null) { mem.ip = r.loopback ? "" : r.ip; if (!r.loopback) { ipSeen.put(r.ip, n); if ("admin".equals(mem.role)) { mem.role = "member"; ensureAdmin(g); changed(); } } }
                long hostTouch = 0; Integer seat; boolean isHost;
                while (true) {
                    if (g.deletedAt > 0) throw E(410, "game_deleted");
                    if (g.moved()) throw new HttpError(410, "moved", o("url", linkFor(g, me), "online", g.sync.get("online")));
                    if (!games.containsKey(g.id)) throw E(404, "game_not_found");
                    seat = seatOf(g.seats, me); n = now();
                    if (seat != null && "play".equals(g.status)) {
                        if (g.hostMember.equals(me)) { if (n - hostTouch > 4000) { g.hostSeen = n; hostTouch = n; } }
                        else if (g.hostMember.isEmpty() || n - g.hostSeen > HOST_TTL || seatOf(g.seats, g.hostMember) == null) { g.hostMember = me; g.hostSeen = n; hostTouch = n; }
                    }
                    isHost = g.hostMember.equals(me) && seat != null;
                    boolean ch = g.ver != v || g.mver != m || g.cseq != cs || (isHost && g.aseq > a) || (isHost != h);
                    if (!ch && pend) for (Act x : g.acts) if (x.mid.equals(me) && x.done && x.id > rr) { ch = true; break; }
                    if (!ch && xc >= 0 && g.xseq > xc) for (Rtc x : g.rtc) if (x.to.equals(me) && x.id > xc) { ch = true; break; }
                    long left = deadline - now();
                    if (ch || left <= 0) break;
                    try { lock.wait(Math.min(left, 1000)); } catch (InterruptedException e) { break; }
                }
                n = now(); if (n - g.seenAt > 3600000) { g.seenAt = n; dirty = true; }
                Map<String, Object> out = o("ver", g.ver, "mver", g.mver, "cseq", g.cseq, "aseq", g.aseq, "status", g.status, "host", isHost, "seat", seat == null ? null : (long) seat, "me", me, "hostMember", g.hostMember, "xseq", g.xseq);
                if (xc >= 0 && g.xseq > xc) { List<Object> rl = new ArrayList<>(); for (Rtc x : g.rtc) if (x.to.equals(me) && x.id > xc && rl.size() < 200) rl.add(o("id", x.id, "from", x.from, "d", new Raw(x.data))); out.put("rtc", rl); }
                List<Object> online = new ArrayList<>(); for (Member x : g.members) if (!x.quit && x.seenAt > n - 30000) online.add(x.id); out.put("online", online);
                if (g.mver != m) { out.put("meta", gameMeta(g)); out.put("seats", g.seats); out.put("members", membersOut(g)); }
                if (g.ver != v || isHost != h) {
                    out.put("pub", g.pub);
                    if (isHost) { if (wantState || isHost != h) out.put("state", g.state == null ? null : new Raw(g.state)); }
                    else if (seat != null) { String vw = g.views[seat]; out.put("view", vw == null || g.state == null ? null : new Raw(vw)); }
                    else out.put("view", null);
                }
                if (isHost) { List<Object> acts = new ArrayList<>(); for (Act x : g.acts) if (!x.done && x.id > a && acts.size() < 60) acts.add(o("id", x.id, "seat", (long) x.seat, "mid", x.mid, "role", x.role, "d", new Raw(x.data))); out.put("acts", acts); }
                if (g.cseq != cs) { List<Object> ch = new ArrayList<>(); int from = Math.max(0, g.chat.size() - 80); for (int k = from; k < g.chat.size(); k++) { Chat x = g.chat.get(k); if (x.id > cs) ch.add(o("id", x.id, "mid", x.mid, "t", x.text, "at", x.at)); } out.put("chat", ch); }
                if (rr >= 0) { List<Object> res = new ArrayList<>(); for (Act x : g.acts) if (x.mid.equals(me) && x.done && x.id > rr && res.size() < 20) res.add(o("id", x.id, "res", x.res == null ? null : new Raw(x.res))); out.put("res", res); }
                return out;
            }
        });

        R("POST", "/g/([a-z0-9]{6,16})/act", "member", (r, c) -> {
            Object d = r.b().get("d"); Map<String, Object> dm = map(d);
            if (dm == null || !(dm.get("t") instanceof String) || ((String) dm.get("t")).length() > 20) throw E(400, "bad_action");
            String json = write(d); if (json.length() > 3000) throw E(413, "action_too_big");
            Game g = c.g; writable(g); if (!"play".equals(g.status)) throw E(409, "not_started");
            Integer seat = seatOf(g.seats, c.mid); if (seat == null) throw E(403, "no_seat");
            Act x = new Act(); x.id = ++g.aseq; x.mid = c.mid; x.seat = seat; x.role = c.role; x.data = json; x.at = now(); g.acts.add(x);
            if (x.id % 50 == 0) g.acts.removeIf(y -> y.done && y.id < x.id - 200);
            changed(); return o("aid", x.id);
        });
        R("POST", "/g/([a-z0-9]{6,16})/state", "member", (r, c) -> {
            Map<String, Object> b = r.b(); Game g = c.g; writable(g);
            if (!g.hostMember.equals(c.mid)) throw E(409, "not_host");
            if (!isInt(b.get("base")) || lng(b.get("base"), -1) != g.ver) throw new HttpError(409, "conflict", o("ver", g.ver));
            Object st = b.get("state"); List<Object> views = list(b.get("views"));
            if (map(st) == null || views == null || views.size() != 4) throw E(400, "bad_state");
            g.state = write(st); g.pub = cleanPub(b.get("pub")); g.ver++; g.hostSeen = now();
            for (int k = 0; k < 4; k++) g.views[k] = write(views.get(k));
            done(g, b.get("done")); changed(); return o("ver", g.ver);
        });
        R("POST", "/g/([a-z0-9]{6,16})/ack", "member", (r, c) -> {
            Game g = c.g; if (!g.hostMember.equals(c.mid)) throw E(409, "not_host");
            done(g, r.b().get("done")); changed(); return o("ok", true);
        });
        R("POST", "/g/([a-z0-9]{6,16})/chat", "member", (r, c) -> {
            String t = slice(jtrim(str(r.b().get("t"))), 300); if (t.isEmpty()) throw E(400, "empty");
            Game g = c.g; writable(g); Chat x = new Chat(); x.id = ++g.cseq; x.mid = c.mid; x.text = t; x.at = now(); g.chat.add(x);
            if (g.chat.size() > 300) g.chat.subList(0, g.chat.size() - 300).clear();
            changed(); return o("id", x.id);
        });
        R("POST", "/g/([a-z0-9]{6,16})/me", "member", (r, c) -> {
            Map<String, Object> b = r.b(); Member m = c.g.member(c.mid);
            if (b.get("name") != null) m.name = cleanName(b.get("name")); if (b.get("av") != null) m.av = cleanAv(b.get("av"));
            c.g.mver++; changed(); return o("ok", true);
        });
        R("POST", "/g/([a-z0-9]{6,16})/archive", "member", (r, c) -> { c.g.member(c.mid).archived = truthy(r.b().get("on")); changed(); return o("ok", true); });
        R("POST", "/g/([a-z0-9]{6,16})/leave", "member", (r, c) -> {
            Game g = c.g; writable(g); Integer s = seatOf(g.seats, c.mid);
            if (s != null && !"play".equals(g.status)) g.seats.set(s, aiSeat(s + 3, null));
            Member m = g.member(c.mid); m.quit = true; m.role = "member";
            g.mver++; if (g.hostMember.equals(c.mid)) g.hostMember = "";
            ensureAdmin(g); sessions.remove(c.th); changed(); return o("ok", true);
        });
        R("POST", "/g/([a-z0-9]{6,16})/take", "member", (r, c) -> {
            int seat = seatArg(r); Game g = c.g; writable(g);
            if (seatOf(g.seats, c.mid) != null) throw E(409, "already_seated");
            if (!seatFree(g, g.seats.get(seat))) throw E(409, "seat_taken");
            if (!"admin".equals(c.role) && needApproval(g, c.mid)) { addReq(g, o("k", "take", "mid", c.mid, "seat", (long) seat)); changed(); return o("ok", true, "pending", true); }
            g.seats.set(seat, o("k", "h", "mid", c.mid)); g.mver++; changed(); return o("ok", true);
        });
        R("POST", "/g/([a-z0-9]{6,16})/replace", "member", (r, c) -> {
            if (!r.loopback) throw E(403, "app_only");   // remplacer par une IA : seulement depuis l'appli
            int seat = seatArg(r); Game g = c.g; writable(g);
            if (seatOf(g.seats, c.mid) == null && !"admin".equals(c.role)) throw E(403, "no_seat");
            if (!"h".equals(sk(g.seats.get(seat)))) throw E(409, "seat_ai");
            String mid = str(get(g.seats.get(seat), "mid")); Member m = g.member(mid);
            if (m != null && !m.quit && now() - m.seenAt < 30000) throw E(409, "player_present");
            if (!"admin".equals(c.role) && adminOnline(g, c.mid)) { addReq(g, o("k", "replace", "mid", c.mid, "seat", (long) seat, "target", mid)); changed(); return o("ok", true, "pending", true); }
            g.seats.set(seat, aiSeat(seat + 4, r.b().get("ai"))); g.mver++; if (g.hostMember.equals(mid)) g.hostMember = "";
            changed(); return o("ok", true);
        });
        R("POST", "/g/([a-z0-9]{6,16})/media", "member", (r, c) -> {
            long m = lng(r.b().get("m"), -1); if (m < 0 || m > 2) throw E(400, "bad_media");
            c.g.member(c.mid).media = (int) m; c.g.mver++; changed(); return o("ok", true);
        });
        R("POST", "/g/([a-z0-9]{6,16})/rtc", "member", (r, c) -> {
            String to = str(r.b().get("to")); Object d = r.b().get("d"); if (map(d) == null) throw E(400, "bad_rtc");
            String data = write(d); if (data.length() > 30000) throw E(413, "rtc_too_big");
            Member t = c.g.member(to); if (t == null || t.quit) throw E(404, "no_member");
            Rtc x = new Rtc(); x.id = ++c.g.xseq; x.from = c.mid; x.to = to; x.data = data; x.at = now(); c.g.rtc.add(x);
            long lim = now() - 120000; c.g.rtc.removeIf(y -> y.at < lim);
            lock.notifyAll(); return o("id", x.id);
        }, true);
        R("POST", "/g/([a-z0-9]{6,16})/req", "admin", (r, c) -> {
            String id = str(r.b().get("id")); boolean ok = truthy(r.b().get("ok")); Game g = c.g; Map<String, Object> req = null;
            for (Object x : reqsOf(g)) if (id.equals(get(x, "id"))) req = map(x);
            final Map<String, Object> rq = req; g.reqs.removeIf(x -> x == rq); String res = "gone";
            if (req != null && ok) {
                int s = (int) lng(req.get("seat"), 0); String k = str(req.get("k")), mid = str(req.get("mid"));
                if ((k.equals("join") || k.equals("take")) && seatFree(g, g.seats.get(s)) && seatOf(g.seats, mid) == null) { g.seats.set(s, o("k", "h", "mid", mid)); res = "done"; }
                else if (k.equals("replace") && "h".equals(sk(g.seats.get(s))) && str(get(g.seats.get(s), "mid")).equals(str(req.get("target")))) { g.seats.set(s, aiSeat(s + 4, null)); if (g.hostMember.equals(str(req.get("target")))) g.hostMember = ""; res = "done"; }
            } else if (req != null) res = "refused";
            g.mver++; changed(); return o("ok", true, "res", res);
        });
        R("POST", "/g/([a-z0-9]{6,16})/ttl", "admin", (r, c) -> {
            Map<String, Object> o = new LinkedHashMap<>(cleanOpts(c.g.opts)); o.put("ttl", r.b().get("days")); c.g.opts = cleanOpts(o); c.g.mver++; changed(); return o("ok", true, "ttl", c.g.opts.get("ttl"));
        });
        R("POST", "/g/([a-z0-9]{6,16})/look", "admin", (r, c) -> {
            String lk = cleanLook(r.b().get("look")); if (lk == null) throw E(400, "bad_look");
            c.g.look = lk; c.g.mver++; changed(); return o("ok", true);
        });
        R("GET", "/g/([a-z0-9]{6,16})/export", "admin", (r, c) -> exportGame(c.g));
        R("GET", "/_local/links", "local", (r, c) -> {
            Game g = game(r.q("gid", "")); List<Object> l = new ArrayList<>();
            for (Map.Entry<String, String> e : g.tokens.entrySet()) { Member m = g.member(e.getKey()); if (m != null && !m.quit) l.add(o("mid", m.id, "name", m.name + (seatOf(g.seats, m.id) == null ? " (spectateur)" : ""), "token", e.getValue())); }
            return o("links", l);
        });
        R("POST", "/g/([a-z0-9]{6,16})/seat", "admin", (r, c) -> {
            Map<String, Object> b = r.b(); int seat = seatArg(r); Game g = c.g; writable(g);
            if ("h".equals(sk(g.seats.get(seat)))) {
                if (!truthy(b.get("free"))) throw E(409, "seat_human");
                String mid = str(get(g.seats.get(seat), "mid")); g.seats.set(seat, aiSeat(seat + 3, b));
                if (g.hostMember.equals(mid)) g.hostMember = "";
            } else { Map<String, Object> x = new LinkedHashMap<>(map(g.seats.get(seat))); x.putAll(b); g.seats.set(seat, aiSeat(seat, x)); }
            g.mver++; changed(); return o("ok", true);
        });
        R("POST", "/g/([a-z0-9]{6,16})/back", "admin", (r, c) -> {
            String bk = cleanBack(r.b().get("back")); if (bk == null) throw E(400, "bad_back");
            c.g.back = bk; c.g.mver++; changed(); return o("ok", true);
        }, true);
        R("POST", "/g/([a-z0-9]{6,16})/start", "admin", (r, c) -> {
            Game g = c.g; writable(g); if ("play".equals(g.status)) return o("ok", true);
            g.status = "play"; g.ver++; g.mver++; changed(); return o("ok", true);
        });
        R("POST", "/g/([a-z0-9]{6,16})/opts", "admin", (r, c) -> {
            Map<String, Object> b = r.b(); Game g = c.g; writable(g);
            String title = g.title; if (b.get("title") != null) { String t = slice(jtrim(str(b.get("title"))), 80); if (!t.isEmpty()) title = t; }
            if (b.get("opts") != null && "play".equals(g.status) && g.state != null) throw E(409, "game_running");
            g.opts = b.get("opts") != null ? cleanOpts(b.get("opts")) : cleanOpts(g.opts); g.title = title; g.mver++; changed(); return o("ok", true);
        });
        R("POST", "/g/([a-z0-9]{6,16})/restart", "admin", (r, c) -> {
            Map<String, Object> b = r.b(); String mode = "revanche".equals(b.get("mode")) ? "revanche" : "reset";
            Game g = c.g; writable(g); Map<String, Object> meta = metaOf(g); Map<String, Object> pub = g.pub;
            if (mode.equals("revanche")) {
                List<Object> wins = list(meta.get("wins")); if (wins == null || wins.size() < 2) { wins = a(0L, 0L); meta.put("wins", wins); }
                if (pub != null && "over".equals(pub.get("phase"))) { List<Object> sc = list(pub.get("scores")); long s0 = sc == null ? 0 : lng(sc.get(0), 0), s1 = sc == null ? 0 : lng(sc.get(1), 0); int w = s0 >= s1 ? 0 : 1; wins.set(w, lng(wins.get(w), 0) + 1); }
                meta.put("match", lng(meta.get("match"), 1) + 1);
            }
            g.meta = meta; g.opts = b.get("opts") != null ? cleanOpts(b.get("opts")) : cleanOpts(g.opts);
            g.state = null; g.pub = null; g.status = "play"; g.ver++; g.mver++; g.views = new String[4];
            String err = write(o("err", "La partie a été relancée.")); for (Act x : g.acts) if (!x.done) { x.done = true; x.res = err; }
            changed(); return o("ok", true, "mode", mode);
        });
        R("DELETE", "/g/([a-z0-9]{6,16})", "admin", (r, c) -> { c.g.deletedAt = now(); c.g.ver++; c.g.mver++; changed(); return o("ok", true); });

        /* comptes : uniquement en ligne */
        R("POST", "/acct/(\\w+)", "none", (r, c) -> { throw E(503, "offline"); });
        R("GET", "/acct/(\\w+)", "none", (r, c) -> { throw E(503, "offline"); });
        R("PUT", "/acct/(\\w+)", "none", (r, c) -> { throw E(503, "offline"); });

        /* ---------- réservé au téléphone hôte (adresse locale) ---------- */
        R("GET", "/_local/info", "local", (r, c) -> info());
        R("POST", "/_local/online", "local", (r, c) -> {
            String u = jtrim(str(r.b().get("url"))).replaceAll("/+$", "");
            if (!u.isEmpty() && !u.matches("^https?://[^\\s/]+(/[^\\s]*)?$")) throw E(400, "bad_url");
            settings.put("online", u); dirty = true; networkChanged(); return info();
        });
        R("POST", "/_local/sync", "local", (r, c) -> {
            Game g = game(str(r.b().get("gid")));
            if (online().isEmpty()) throw E(409, "no_online_url");
            if (g.sync == null || !"done".equals(g.sync.get("status"))) { g.sync = o("status", "pending", "at", now(), "online", online()); dirty = true; networkChanged(); }
            return syncView(g);
        });
        R("GET", "/_local/syncs", "local", (r, c) -> {
            List<Object> l = new ArrayList<>(); for (Game g : games.values()) if (g.sync != null) l.add(syncView(g)); return o("syncs", l);
        });
    }
    int seatArg(Req r) { Object s = r.b().get("seat"); if (!isInt(s) || lng(s, -1) < 0 || lng(s, -1) > 3) throw E(400, "bad_seat"); return (int) lng(s, 0); }
    void done(Game g, Object d) {
        List<Object> l = list(d); if (l == null) return;
        for (int k = 0; k < l.size() && k < 100; k++) { Map<String, Object> x = map(l.get(k)); if (x == null || !isInt(x.get("id"))) continue; long id = lng(x.get("id"), 0);
            for (Act y : g.acts) if (y.id == id) { y.done = true; y.res = x.containsKey("res") && x.get("res") != null ? write(x.get("res")) : null; } }
    }
    Game byCode(String code) { for (Game g : games.values()) if (code.equals(g.code)) return g; return null; }

    /* ================= Wi-Fi local et informations pour l'accueil ================= */
    /** des transferts attendent encore Internet (le serveur doit rester allumé) */
    public boolean pendingSyncs() { synchronized (lock) { for (Game g : games.values()) if (g.sync != null && !"done".equals(g.sync.get("status")) && g.deletedAt == 0) return true; } return false; }
    /** appareils qui jouent sur ce téléphone (vus depuis 30 s), avec les pseudos ; ce téléphone en premier */
    /** chaque requête d'un autre appareil (page, liste, partie) le compte comme connecté */
    public void seen(String ip) { if (ip != null && !ip.isEmpty()) ipSeen.put(ip, now()); }
    /** nombre affiché sur l'onglet Wi-Fi : appareils connectés + ce téléphone ; 0 s'il n'y a ni Wi-Fi local ni invité */
    public int deviceCount() {
        int others = clients().size() - 1; boolean hs = platform != null && truthy(platform.hotspot().get("on"));
        return others > 0 ? others + 1 : (hs ? 1 : 0);
    }
    public List<Object> clients() {
        long lim = now() - 45000; Map<String, List<Object>> by = new LinkedHashMap<>(); by.put("", new ArrayList<>());
        synchronized (lock) { for (Game g : games.values()) for (Member m : g.members) if (m.ip != null && !m.quit && (m.ip.isEmpty() ? m.seenAt > lim : ipSeen.getOrDefault(m.ip, 0L) > lim)) { List<Object> l = by.computeIfAbsent(m.ip, k -> new ArrayList<>()); if (!l.contains(m.name)) l.add(m.name); } }
        for (Map.Entry<String, Long> e : ipSeen.entrySet()) if (e.getValue() > lim && !e.getKey().isEmpty()) by.computeIfAbsent(e.getKey(), k -> new ArrayList<>());
        List<Object> out = new ArrayList<>(); for (Map.Entry<String, List<Object>> e : by.entrySet()) out.add(o("ip", e.getKey(), "me", e.getKey().isEmpty(), "names", e.getValue()));
        return out;
    }
    String online() { String u = str(settings.get("online")); return u.isEmpty() ? onlineDefault : u; }
    Map<String, Object> info() {
        Map<String, Object> hs = platform == null ? o("on", false) : platform.hotspot();
        return o("app", true, "port", (long) port, "ips", Net.lanIps(), "hotspot", hs, "online", online(), "internet", platform != null && platform.internet(), "clients", clients(), "count", (long) deviceCount());
    }

    /* ================= transfert vers le site en ligne ================= */
    Map<String, Object> syncView(Game g) {
        Map<String, Object> s = g.sync; Map<String, Object> out = o("gid", g.id, "title", g.title, "status", s.get("status"), "err", s.get("err"), "online", s.get("online"));
        if (g.moved()) {
            List<Object> links = new ArrayList<>();
            for (Object st : g.seats) if ("h".equals(sk(st))) { String mid = str(get(st, "mid")); Member m = g.member(mid); if (m != null) links.add(o("mid", mid, "name", m.name, "url", linkFor(g, mid))); }
            for (Member m : g.members) { boolean seated = seatOf(g.seats, m.id) != null; if (!seated && !m.quit) links.add(o("mid", m.id, "name", m.name + " (spectateur)", "url", linkFor(g, m.id))); }
            out.put("links", links);
        }
        return out;
    }
    Map<String, Object> exportGame(Game g) {
        List<Object> mem = new ArrayList<>(); for (Member m : g.members) mem.add(o("lid", m.id, "name", m.name, "av", m.av, "role", m.role, "quit", m.quit));
        List<Object> seats = new ArrayList<>(); for (Object s : g.seats) seats.add("h".equals(sk(s)) ? o("k", "h", "lid", get(s, "mid")) : s);
        List<Object> chat = new ArrayList<>(); for (Chat c : g.chat) chat.add(o("lid", c.mid, "t", c.text, "at", c.at));
        List<Object> views = null; if (g.state != null) { views = new ArrayList<>(); for (String v : g.views) views.add(v == null ? null : new Raw(v)); }
        return o("title", g.title, "opts", g.opts, "status", g.status, "members", mem, "seats", seats, "state", g.state == null ? null : new Raw(g.state), "views", views,
                "pub", g.pub, "meta", metaOf(g), "back", g.back == null ? null : Json.parse(g.back), "look", g.look == null ? null : Json.parse(g.look), "chat", chat);
    }
    private void syncLoop() {
        while (alive) {
            Game todo = null; String online = null; String body = null;
            synchronized (lock) {
                String u = online();
                if (!u.isEmpty() && platform != null && platform.internet())
                    for (Game g : games.values()) {
                        if (g.sync == null || g.deletedAt > 0) continue; Object st = g.sync.get("status");
                        if ("pending".equals(st) || ("error".equals(st) && now() - lng(g.sync.get("at"), 0) > 20000)) { todo = g; break; }
                    }
                if (todo != null) {
                    online = str(todo.sync.get("online")); if (online.isEmpty()) online = u;
                    todo.syncing = true; todo.sync.put("status", "sending"); body = write(exportGame(todo)); lock.notifyAll();
                }
            }
            if (todo == null) { synchronized (syncWake) { try { syncWake.wait(15000); } catch (InterruptedException e) { return; } } continue; }
            String err = null; Map<String, Object> res = null;
            try { res = map(Json.parse(post(online + "/api/v1/import", body))); if (res == null || res.get("gid") == null) err = "réponse inattendue du site"; }
            catch (Exception e) { err = e.getMessage() == null ? e.toString() : e.getMessage(); }
            synchronized (lock) {
                todo.syncing = false; todo.sync.put("at", now());
                if (err != null) { todo.sync.put("status", "error"); todo.sync.put("err", err); }
                else {
                    Map<String, Object> links = new LinkedHashMap<>(); List<Object> ms = list(res.get("members"));
                    if (ms != null) for (Object x : ms) links.put(str(get(x, "lid")), o("mid", str(get(x, "mid")), "url", online + "/#/c/" + str(res.get("gid")) + "/" + str(get(x, "mid")) + "/" + str(get(x, "token"))));
                    todo.sync.put("status", "done"); todo.sync.put("err", null); todo.sync.put("online", online); todo.sync.put("ogid", res.get("gid")); todo.sync.put("links", links);
                    todo.ver++; todo.mver++;
                }
                changed();
            }
            if (platform != null) platform.syncChanged();
        }
    }
    static String post(String url, String body) throws Exception { return http("POST", url, body, null); }
    static String http(String method, String url, String body, String token) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setRequestMethod(method); c.setConnectTimeout(15000); c.setReadTimeout(30000);
        c.setRequestProperty("Accept", "application/json"); if (token != null) c.setRequestProperty("Authorization", "Bearer " + token);
        if (body != null) {
            c.setDoOutput(true); c.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            byte[] b = body.getBytes(StandardCharsets.UTF_8); c.setFixedLengthStreamingMode(b.length);
            try (OutputStream os = c.getOutputStream()) { os.write(b); }
        }
        int code = c.getResponseCode(); InputStream is = code >= 400 ? c.getErrorStream() : c.getInputStream();
        String txt = is == null ? "" : readAll(is);
        if (code != 200) { Object e = null; try { e = get(Json.parse(txt), "error"); } catch (Exception x) {} throw new Exception("le site a répondu " + code + (e != null ? " (" + e + ")" : "")); }
        return txt;
    }
    static String readAll(InputStream is) throws java.io.IOException { ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] buf = new byte[16384]; int n; while ((n = is.read(buf)) > 0) o.write(buf, 0, n); is.close(); return new String(o.toByteArray(), StandardCharsets.UTF_8); }

    /** Partie du site emportée sur ce téléphone : export (jeton de l'organisateur), import local, puis le site renvoie chacun vers le Wi-Fi local. */
    public interface Progress { void step(int i); }
    public Map<String, Object> fromOnline(String online, String ogid, String omid, String token) throws Exception { return fromOnline(online, ogid, omid, token, null); }
    public Map<String, Object> fromOnline(String online, String ogid, String omid, String token, Progress pr) throws Exception {
        online = online.replaceAll("/+$", ""); if (pr != null) pr.step(0);
        Map<String, Object> ex = map(Json.parse(http("GET", online + "/api/v1/g/" + ogid + "/export", null, token)));
        if (ex == null) throw new Exception("réponse inattendue du site");
        if (pr != null) pr.step(1); Map<String, Object> res; synchronized (lock) { res = importGame(ex); }
        if (pr != null) pr.step(2);
        String lgid = str(res.get("gid")), lmid = null, ltok = null; List<Object> ips = Net.lanIps();
        String base = ips.isEmpty() ? null : "http://" + ips.get(0) + ":" + port; Map<String, Object> links = new LinkedHashMap<>();
        for (Object x : list(res.get("members"))) {
            String lid = str(get(x, "lid")), mid = str(get(x, "mid")), tk = str(get(x, "token"));
            if (lid.equals(omid)) { lmid = mid; ltok = tk; }
            if (base != null) links.put(lid, base + "/#/c/" + lgid + "/" + mid + "/" + tk);
        }
        if (pr != null) pr.step(3);
        try { http("POST", online + "/api/v1/g/" + ogid + "/moved", write(o("links", links)), token); }
        catch (Exception e) { synchronized (lock) { games.remove(lgid); changed(); } throw e; }
        if (lmid == null) throw new Exception("joueur introuvable");
        synchronized (lock) { Game g = games.get(lgid); if (g != null) g.status = str(ex.get("status")).equals("lobby") ? "lobby" : "play"; changed(); }
        return o("gid", lgid, "mid", lmid, "token", ltok, "title", str(ex.get("title")));
    }

    /* ================= sauvegarde ================= */
    void save() {
        String txt;
        synchronized (lock) {
            dirty = false; List<Object> gs = new ArrayList<>(); long cutoff = now() - 365L * 86400000;
            for (Game g : games.values()) {
                if (g.seenAt < cutoff && g.createdAt < cutoff) continue;
                List<Object> mem = new ArrayList<>(); for (Member m : g.members) mem.add(o("id", m.id, "name", m.name, "av", m.av, "role", m.role, "joinedAt", m.joinedAt, "seenAt", m.seenAt, "archived", m.archived, "quit", m.quit, "media", (long) m.media));
                List<Object> acts = new ArrayList<>(); for (Act x : g.acts) if (!x.done || x.id > g.aseq - 60) acts.add(o("id", x.id, "mid", x.mid, "seat", (long) x.seat, "role", x.role, "data", x.data, "res", x.res, "at", x.at, "done", x.done));
                List<Object> chat = new ArrayList<>(); for (Chat c : g.chat) chat.add(o("id", c.id, "mid", c.mid, "text", c.text, "at", c.at));
                List<Object> views = new ArrayList<>(); for (String v : g.views) views.add(v);
                gs.add(o("id", g.id, "code", g.code, "title", g.title, "status", g.status, "creator", g.creator, "hostMember", g.hostMember, "state", g.state, "back", g.back,
                        "opts", g.opts, "pub", g.pub, "meta", g.meta, "seats", g.seats, "ver", g.ver, "mver", g.mver, "cseq", g.cseq, "aseq", g.aseq, "hostSeen", g.hostSeen,
                        "createdAt", g.createdAt, "seenAt", g.seenAt, "deletedAt", g.deletedAt, "views", views, "members", mem, "acts", acts, "chat", chat, "sync", g.sync, "look", g.look, "reqs", g.reqs, "tokens", g.tokens));
            }
            Map<String, Object> ses = new LinkedHashMap<>(); for (Map.Entry<String, String[]> e : sessions.entrySet()) ses.put(e.getKey(), a(e.getValue()[0], e.getValue()[1]));
            txt = write(o("v", 1L, "settings", settings, "games", gs, "sessions", ses));
        }
        if (file == null) return;
        try {
            File tmp = new File(file.getPath() + ".tmp");
            try (FileOutputStream f = new FileOutputStream(tmp)) { f.write(txt.getBytes(StandardCharsets.UTF_8)); f.getFD().sync(); }
            if (!tmp.renameTo(file)) { file.delete(); tmp.renameTo(file); }
        } catch (Exception e) { e.printStackTrace(); dirty = true; }
    }
    void load() {
        if (file == null || !file.exists()) return;
        try (FileInputStream f = new FileInputStream(file)) {
            Map<String, Object> d = map(Json.parse(readAll(f))); if (d == null) return;
            Map<String, Object> st = map(d.get("settings")); if (st != null) settings.putAll(st);
            List<Object> gs = list(d.get("games"));
            if (gs != null) for (Object go : gs) {
                Map<String, Object> x = map(go); Game g = new Game();
                g.id = str(x.get("id")); g.code = str(x.get("code")); g.title = str(x.get("title")); g.status = str(x.get("status")); g.creator = str(x.get("creator")); g.hostMember = str(x.get("hostMember"));
                g.state = (String) x.get("state"); g.back = (String) x.get("back"); g.opts = map(x.get("opts")); g.pub = map(x.get("pub")); g.meta = map(x.get("meta")); g.seats = list(x.get("seats"));
                g.ver = lng(x.get("ver"), 1); g.mver = lng(x.get("mver"), 1); g.cseq = lng(x.get("cseq"), 0); g.aseq = lng(x.get("aseq"), 0); g.hostSeen = lng(x.get("hostSeen"), 0);
                g.createdAt = lng(x.get("createdAt"), 0); g.seenAt = lng(x.get("seenAt"), 0); g.deletedAt = lng(x.get("deletedAt"), 0);
                List<Object> vs = list(x.get("views")); if (vs != null) for (int k = 0; k < 4 && k < vs.size(); k++) g.views[k] = (String) vs.get(k);
                for (Object mo : list(x.get("members"))) { Map<String, Object> y = map(mo); Member m = new Member(); m.id = str(y.get("id")); m.name = str(y.get("name")); m.av = str(y.get("av")); m.role = str(y.get("role")); m.joinedAt = lng(y.get("joinedAt"), 0); m.seenAt = lng(y.get("seenAt"), 0); m.archived = truthy(y.get("archived")); m.quit = truthy(y.get("quit")); m.media = 0; g.members.add(m); }
                for (Object ao : list(x.get("acts"))) { Map<String, Object> y = map(ao); Act z = new Act(); z.id = lng(y.get("id"), 0); z.mid = str(y.get("mid")); z.seat = (int) lng(y.get("seat"), 0); z.role = str(y.get("role")); z.data = str(y.get("data")); z.res = (String) y.get("res"); z.at = lng(y.get("at"), 0); z.done = truthy(y.get("done")); g.acts.add(z); }
                for (Object co : list(x.get("chat"))) { Map<String, Object> y = map(co); Chat z = new Chat(); z.id = lng(y.get("id"), 0); z.mid = str(y.get("mid")); z.text = str(y.get("text")); z.at = lng(y.get("at"), 0); g.chat.add(z); }
                g.look = (String) x.get("look"); List<Object> rq = list(x.get("reqs")); if (rq != null) g.reqs.addAll(rq);
                Map<String, Object> tk = map(x.get("tokens")); if (tk != null) for (Map.Entry<String, Object> e : tk.entrySet()) g.tokens.put(e.getKey(), str(e.getValue()));
                g.sync = map(x.get("sync")); if (g.sync != null && "sending".equals(g.sync.get("status"))) g.sync.put("status", "pending");
                games.put(g.id, g);
            }
            Map<String, Object> ses = map(d.get("sessions"));
            if (ses != null) for (Map.Entry<String, Object> e : ses.entrySet()) { List<Object> v = list(e.getValue()); if (v != null && v.size() == 2) sessions.put(e.getKey(), new String[]{str(v.get(0)), str(v.get(1))}); }
        } catch (Exception e) { e.printStackTrace(); }
    }

    /* POST /import (pour essayer le transfert entre deux serveurs locaux, et pour les tests) */
    { R("POST", "/import", "none", (r, c) -> importGame(r.b()), true); }
    Map<String, Object> importGame(Map<String, Object> b) {
        String title = slice(jtrim(str(b.get("title"))), 80); if (title.isEmpty()) title = "Coinche";
        List<Object> mem = list(b.get("members")), seatsIn = list(b.get("seats")); Object st = b.get("state");
        if (mem == null || mem.isEmpty() || mem.size() > MAX_MEMBERS || seatsIn == null || seatsIn.size() != 4) throw E(400, "bad_import");
        if (st != null && map(st) == null) throw E(400, "bad_import");
        Game g = new Game(); g.id = rid(10); g.code = uniqueCode(); g.title = title; g.opts = cleanOpts(b.get("opts"));
        Map<String, String> idmap = new HashMap<>(); List<Object> out = new ArrayList<>(); String creator = null;
        for (Object mo : mem) {
            String lid = str(get(mo, "lid")); if (lid.isEmpty() || idmap.containsKey(lid)) throw E(400, "bad_import");
            String role = "admin".equals(get(mo, "role")) ? "admin" : "member";
            String[] mt = newMember(g, cleanName(get(mo, "name")), cleanAv(get(mo, "av")), role);
            if (truthy(get(mo, "quit"))) g.member(mt[0]).quit = true;
            idmap.put(lid, mt[0]); out.add(o("lid", lid, "mid", mt[0], "token", mt[1])); if (role.equals("admin") && creator == null) creator = mt[0];
        }
        g.seats = new ArrayList<>();
        for (int k = 0; k < 4; k++) { Object s = seatsIn.get(k); String lid = str(get(s, "lid")); if ("h".equals(sk(s)) && idmap.containsKey(lid)) g.seats.add(o("k", "h", "mid", idmap.get(lid))); else g.seats.add(aiSeat(k, s)); }
        ensureAdmin(g);
        Map<String, Object> mi = map(b.get("meta")); List<Object> w = mi == null ? null : list(mi.get("wins"));
        g.meta = o("match", Math.max(1, mi == null ? 1 : lng(mi.get("match"), 1)), "wins", a(w == null || w.size() < 1 ? 0L : lng(w.get(0), 0), w == null || w.size() < 2 ? 0L : lng(w.get(1), 0)));
        g.pub = cleanPub(b.get("pub")); g.status = "lobby".equals(b.get("status")) ? "lobby" : "play"; g.state = st == null ? null : write(st);
        g.creator = creator == null ? "" : creator; g.createdAt = g.seenAt = now(); g.back = cleanBack(b.get("back")); g.look = cleanLook(b.get("look"));
        for (Object x : out) g.tokens.put(str(get(x, "mid")), str(get(x, "token")));
        List<Object> views = list(b.get("views")); if (views != null && views.size() == 4 && st != null) for (int k = 0; k < 4; k++) if (map(views.get(k)) != null) g.views[k] = write(views.get(k));
        List<Object> chat = list(b.get("chat"));
        if (chat != null) for (int k = Math.max(0, chat.size() - 200); k < chat.size(); k++) { Object x = chat.get(k); String lid = str(get(x, "lid")); if (!idmap.containsKey(lid)) continue; String t = slice(jtrim(str(get(x, "t"))), 300); if (t.isEmpty()) continue; Chat c = new Chat(); c.id = ++g.cseq; c.mid = idmap.get(lid); c.text = t; c.at = lng(get(x, "at"), now()); g.chat.add(c); }
        games.put(g.id, g); changed();
        return o("gid", g.id, "code", g.code, "members", out);
    }
}
