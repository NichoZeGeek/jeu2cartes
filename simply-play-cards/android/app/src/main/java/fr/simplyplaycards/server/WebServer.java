package fr.simplyplaycards.server;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Petit serveur HTTP/1.1 (sans dépendance) : fichiers du jeu + API. Une tâche par connexion (attentes longues). */
public final class WebServer {
    /** Fichiers du jeu (assets Android, ou dossier pour les essais). null si absent. */
    public interface Assets { InputStream open(String path) throws IOException; }

    final Api api; public final Assets assets; final int port; ServerSocket ss; final ExecutorService pool = Executors.newCachedThreadPool(r -> { Thread t = new Thread(r, "spc-http"); t.setDaemon(true); return t; });
    volatile boolean running;

    final javax.net.ssl.SSLContext ssl;
    public WebServer(Api api, Assets assets, int port) { this(api, assets, port, null); }
    /** ssl non nul : connexion sécurisée (HTTPS), pour que les navigateurs des invités puissent utiliser le micro */
    public WebServer(Api api, Assets assets, int port, javax.net.ssl.SSLContext ssl) { this.api = api; this.assets = assets; this.port = port; this.ssl = ssl; if (ssl == null) api.port = port; else api.tlsPort = port; }
    public static javax.net.ssl.SSLContext sslFrom(InputStream p12, char[] pass) throws Exception {
        java.security.KeyStore ks = java.security.KeyStore.getInstance("PKCS12"); ks.load(p12, pass);
        javax.net.ssl.KeyManagerFactory kmf = javax.net.ssl.KeyManagerFactory.getInstance(javax.net.ssl.KeyManagerFactory.getDefaultAlgorithm()); kmf.init(ks, pass);
        javax.net.ssl.SSLContext c = javax.net.ssl.SSLContext.getInstance("TLS"); c.init(kmf.getKeyManagers(), null, null); return c;
    }

    public void start() throws IOException {
        ss = ssl != null ? ssl.getServerSocketFactory().createServerSocket() : new ServerSocket(); ss.setReuseAddress(true); ss.bind(new InetSocketAddress((InetAddress) null, port), 64); running = true;
        Thread t = new Thread(() -> {
            while (running) {
                try { Socket s = ss.accept(); pool.execute(() -> serve(s)); }
                catch (IOException e) { if (!running) break; }
            }
        }, "spc-accept"); t.setDaemon(true); t.start();
    }
    public void stop() { running = false; try { ss.close(); } catch (Exception e) {} pool.shutdownNow(); }

    private void serve(Socket s) {
        try {
            s.setSoTimeout(65000); s.setTcpNoDelay(true);
            InputStream in = new BufferedInputStream(s.getInputStream(), 16384); OutputStream out = s.getOutputStream();
            boolean loop = s.getInetAddress().isLoopbackAddress();
            while (running) {
                String line = readLine(in); if (line == null) break; if (line.isEmpty()) continue;
                String[] p = line.split(" "); if (p.length < 3) break;
                Map<String, String> h = new HashMap<>(); String l;
                while ((l = readLine(in)) != null && !l.isEmpty()) { int k = l.indexOf(':'); if (k > 0) h.put(l.substring(0, k).trim().toLowerCase(Locale.ROOT), l.substring(k + 1).trim()); }
                if (l == null) break;
                boolean keep = !"close".equalsIgnoreCase(h.get("connection")) && p[2].endsWith("1.1");
                String method = p[0], target = p[1], path = target, qs = ""; int qi = target.indexOf('?'); if (qi >= 0) { path = target.substring(0, qi); qs = target.substring(qi + 1); }
                try { path = URLDecoder.decode(path.replace("+", "%2B"), "UTF-8"); } catch (Exception e) { send(out, 400, "text/plain", "bad".getBytes(), keep, null); break; }
                long len = 0; try { len = Long.parseLong(h.getOrDefault("content-length", "0")); } catch (Exception e) { len = -1; }
                if (!loop) api.seen(s.getInetAddress().getHostAddress());
                boolean isApi = path.startsWith("/api/");
                long max = isApi && api.isBig(method, path) ? 2097152 : 262144;
                if (len < 0 || len > max || h.containsKey("transfer-encoding")) { send(out, 413, "application/json; charset=utf-8", "{\"error\":\"too_big\"}".getBytes(), false, null); break; }
                byte[] body = new byte[(int) len]; int got = 0; while (got < len) { int n = in.read(body, got, (int) len - got); if (n < 0) throw new IOException("eof"); got += n; }
                if (isApi) {
                    Api.Req r = new Api.Req(); r.method = method; r.path = path; r.loopback = loop; r.ip = s.getInetAddress().getHostAddress();
                    for (String kv : qs.split("&")) { if (kv.isEmpty()) continue; int e = kv.indexOf('='); try { r.query.put(URLDecoder.decode(e < 0 ? kv : kv.substring(0, e), "UTF-8"), e < 0 ? "" : URLDecoder.decode(kv.substring(e + 1), "UTF-8")); } catch (Exception x) {} }
                    String auth = h.getOrDefault("authorization", ""); r.token = auth.startsWith("Bearer ") ? auth.substring(7).trim() : "";
                    Object[] res;
                    if (len > 0) { try { r.body = Json.parse(new String(body, StandardCharsets.UTF_8)); if (!(r.body instanceof Map) && !(r.body instanceof java.util.List)) throw new IllegalArgumentException(); } catch (Exception e) { res = new Object[]{400, "{\"error\":\"bad_json\"}"}; send(out, 400, "application/json; charset=utf-8", ((String) res[1]).getBytes(StandardCharsets.UTF_8), keep, null); if (!keep) break; continue; } }
                    res = api.handle(r);
                    send(out, (Integer) res[0], "application/json; charset=utf-8", ((String) res[1]).getBytes(StandardCharsets.UTF_8), keep, null);
                } else staticFile(out, method, path, keep);
                if (!keep) break;
            }
        } catch (SocketTimeoutException e) { /* inactif */ } catch (IOException e) { /* client parti */ }
        finally { try { s.close(); } catch (Exception e) {} }
    }

    static final Map<String, String> TYPES = new HashMap<>();
    static {
        TYPES.put("html", "text/html; charset=utf-8"); TYPES.put("js", "text/javascript; charset=utf-8"); TYPES.put("css", "text/css; charset=utf-8");
        TYPES.put("svg", "image/svg+xml"); TYPES.put("png", "image/png"); TYPES.put("jpg", "image/jpeg"); TYPES.put("webp", "image/webp"); TYPES.put("ico", "image/x-icon");
        TYPES.put("json", "application/json"); TYPES.put("webmanifest", "application/manifest+json"); TYPES.put("txt", "text/plain; charset=utf-8"); TYPES.put("woff2", "font/woff2");
    }
    private void staticFile(OutputStream out, String method, String path, boolean keep) throws IOException {
        if (!method.equals("GET") && !method.equals("HEAD")) { send(out, 405, "text/plain", new byte[0], keep, null); return; }
        if (path.equals("/") || path.isEmpty()) path = "/index.html";
        if (path.contains("..") || path.contains("\\") || path.startsWith("/api") || path.startsWith("/admin") || path.endsWith(".php") || path.endsWith(".md")) { send(out, 404, "text/plain; charset=utf-8", "Introuvable".getBytes(StandardCharsets.UTF_8), keep, null); return; }
        if (path.equals("/sw.js")) {   // pas de cache hors ligne (le serveur est sur le téléphone) : seulement les notifications des invités
            byte[] js = ("self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',e=>e.waitUntil(clients.claim()));"
                + "self.addEventListener('notificationclick',e=>{e.notification.close();const u=(e.notification.data&&e.notification.data.url)||'/';"
                + "e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(l=>{for(const c of l)if('focus' in c)return c.focus();return clients.openWindow(u);}));});").getBytes(java.nio.charset.StandardCharsets.UTF_8);
            send(out, 200, "text/javascript; charset=utf-8", js, keep, null); return;
        }
        InputStream is = null; try { is = assets.open(path.substring(1)); } catch (IOException e) { is = null; }
        if (is == null) { send(out, 404, "text/plain; charset=utf-8", "Introuvable".getBytes(StandardCharsets.UTF_8), keep, null); return; }
        ByteArrayOutputStream b = new ByteArrayOutputStream(); byte[] buf = new byte[16384]; int n; while ((n = is.read(buf)) > 0) b.write(buf, 0, n); is.close();
        String ext = path.substring(path.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
        send(out, 200, TYPES.getOrDefault(ext, "application/octet-stream"), method.equals("HEAD") ? null : b.toByteArray(), keep, b.size());
    }
    private static void send(OutputStream out, int status, String type, byte[] body, boolean keep, Integer headLen) throws IOException {
        int len = body == null ? (headLen == null ? 0 : headLen) : body.length;
        String h = "HTTP/1.1 " + status + " " + reason(status) + "\r\nContent-Type: " + type + "\r\nContent-Length: " + len + "\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\nConnection: " + (keep ? "keep-alive" : "close") + "\r\n\r\n";
        out.write(h.getBytes(StandardCharsets.ISO_8859_1)); if (body != null) out.write(body); out.flush();
    }
    private static String reason(int s) { switch (s) { case 200: return "OK"; case 400: return "Bad Request"; case 401: return "Unauthorized"; case 403: return "Forbidden"; case 404: return "Not Found"; case 405: return "Method Not Allowed"; case 409: return "Conflict"; case 410: return "Gone"; case 413: return "Payload Too Large"; case 503: return "Service Unavailable"; default: return "Status"; } }
    private static String readLine(InputStream in) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream(); int c;
        while ((c = in.read()) >= 0) { if (c == '\n') break; if (c != '\r') b.write(c); if (b.size() > 16384) throw new IOException("ligne trop longue"); }
        if (c < 0 && b.size() == 0) return null; return new String(b.toByteArray(), StandardCharsets.ISO_8859_1);
    }
}
