package fr.simplyplaycards.app;

import android.Manifest;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.pm.ActivityInfo;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import fr.simplyplaycards.server.Api;

/**
 * Deux vues ouvertes en même temps, pour passer de l'une à l'autre sans attendre :
 *  - « web » : le site Simply Play Cards (parties en ligne, toujours à jour) ;
 *  - « local » : le jeu servi par ce téléphone (parties sans Internet, Wi-Fi local).
 */
public final class MainActivity extends Activity {
    static final String ONLINE = BuildConfig.ONLINE_URL;
    static final Pattern CONN = Pattern.compile("#/c/([a-z0-9]{6,16})/([a-z0-9]{6,16})/([A-Za-z0-9_-]{20,})");
    private WebView webOn, webLoc; private boolean onLoaded; private String mode = "web";
    private final Handler ui = new Handler(Looper.getMainLooper());
    private ValueCallback<Uri[]> fileCb; private boolean wantHotspot; private PermissionRequest pendingPerm;
    private SharedPreferences prefs; private volatile boolean fg; private int notifN = 100;
    private static final int REQ_FILE = 7, REQ_PERM_HS = 8, REQ_NOTIF = 9, REQ_MEDIA = 10;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        prefs = getSharedPreferences("spc", MODE_PRIVATE);
        /* l'appli reste en portrait ; seuls les graphiques plein écran peuvent pivoter (SPCApp.allowRotate) */
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
        ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).createNotificationChannel(new NotificationChannel("game", "Ton tour et messages", NotificationManager.IMPORTANCE_HIGH));
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIF);
        startForegroundService(new Intent(this, ServerService.class));
        FrameLayout root = new FrameLayout(this);
        webOn = makeWeb("web"); webLoc = makeWeb("local");
        root.addView(webLoc); root.addView(webOn); setContentView(root);
        ServerService.listener = () -> ui.post(() -> {
            if (ServerService.port == 0) { if (!ServerService.hasInternet(this)) finish(); return; }
            if (!onLoaded && ServerService.hasInternet(this)) loadOnline();
            for (WebView w : new WebView[]{webOn, webLoc}) w.evaluateJavascript("window.SPC_onNet&&window.SPC_onNet()", null);
        });
        loadLocal(0);
        boolean net = ServerService.hasInternet(this);
        if (net) loadOnline();
        String m = prefs.getString("mode", net ? "web" : "local");
        show(net ? m : "local", null);
        if (!net) Toast.makeText(this, "Pas d’Internet : parties sans Internet", Toast.LENGTH_SHORT).show();
    }

    private WebView makeWeb(String which) {
        WebView w = new WebView(this);
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false); s.setAllowFileAccess(false); s.setAllowContentAccess(true);
        s.setUserAgentString(s.getUserAgentString() + " SimplyPlayCardsApp/" + BuildConfig.VERSION_NAME);
        w.addJavascriptInterface(new Bridge(which), "SPCApp");
        w.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl(); String h = u.getHost();
                if ("local".equals(which) && ("127.0.0.1".equals(h) || "localhost".equals(h))) return false;
                if ("web".equals(which) && Uri.parse(ONLINE).getHost().equals(h)) return false;
                openExternal(u.toString()); return true;
            }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if ("web".equals(which) && r.isForMainFrame()) ui.post(() -> {
                    onLoaded = false;
                    if ("web".equals(mode)) { Toast.makeText(MainActivity.this, "Site injoignable : parties sans Internet", Toast.LENGTH_LONG).show(); show("local", null); }
                });
            }
        });
        w.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (fileCb != null) fileCb.onReceiveValue(null); fileCb = cb;
                try { startActivityForResult(p.createIntent(), REQ_FILE); } catch (ActivityNotFoundException e) { fileCb = null; return false; }
                return true;
            }
            @Override public void onPermissionRequest(PermissionRequest req) {
                ui.post(() -> {
                    List<String> need = new ArrayList<>();
                    for (String r : req.getResources()) {
                        if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r) && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) need.add(Manifest.permission.RECORD_AUDIO);
                        if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r) && checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) need.add(Manifest.permission.CAMERA);
                    }
                    if (need.isEmpty()) { req.grant(req.getResources()); return; }
                    if (pendingPerm != null) pendingPerm.deny(); pendingPerm = req;
                    requestPermissions(need.toArray(new String[0]), REQ_MEDIA);
                });
            }
        });
        return w;
    }
    private void loadOnline() { onLoaded = true; webOn.loadUrl(ONLINE + "/"); }
    private void loadLocal(int tries) {
        int p = ServerService.port;
        if (p > 0) { webLoc.loadUrl("http://127.0.0.1:" + p + "/#/local"); return; }
        if (tries > 80) { Toast.makeText(this, "Le serveur du jeu n’a pas pu démarrer.", Toast.LENGTH_LONG).show(); return; }
        ui.postDelayed(() -> loadLocal(tries + 1), 100);
    }
    private WebView cur() { return "local".equals(mode) ? webLoc : webOn; }

    /** affiche une des deux vues (instantané : les deux restent ouvertes) ; hash = écran à ouvrir dans cette vue */
    void show(String m, String hash) {
        if ("web".equals(m) && !onLoaded) {
            if (!ServerService.hasInternet(this)) { Toast.makeText(this, "Pas d’Internet : les parties en ligne reviendront avec le réseau.", Toast.LENGTH_LONG).show(); m = "local"; }
            else loadOnline();
        }
        mode = m; prefs.edit().putString("mode", m).apply();
        webOn.setVisibility("web".equals(m) ? View.VISIBLE : View.INVISIBLE);
        webLoc.setVisibility("local".equals(m) ? View.VISIBLE : View.INVISIBLE);
        if (hash != null && !hash.isEmpty()) cur().evaluateJavascript("location.hash=" + JSONObject.quote(hash), null);
        cur().requestFocus();
    }
    /* une partie passée d'une vue à l'autre arrive dans la liste de l'autre vue */
    private void addGameTo(WebView w, String gid, String mid, String token, String title) {
        try {
            JSONObject o = new JSONObject(); o.put("gid", gid); o.put("mid", mid); o.put("token", token); o.put("title", title == null ? "Partie" : title);
            w.evaluateJavascript("window.SPC_addGame&&window.SPC_addGame(" + o + ")", null);
        } catch (Exception e) { /* rien */ }
    }

    @Override public void onBackPressed() { WebView w = cur(); if (w.canGoBack()) w.goBack(); else moveTaskToBack(true); }
    @Override protected void onResume() { super.onResume(); fg = true;
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        try { for (android.service.notification.StatusBarNotification sb : nm.getActiveNotifications()) if ("game".equals(sb.getTag())) nm.cancel("game", sb.getId()); } catch (Exception e) { /* rien */ } }
    @Override protected void onPause() { super.onPause(); fg = false; }
    @Override protected void onNewIntent(Intent i) {
        super.onNewIntent(i); setIntent(i);
        String m = i.getStringExtra("spcMode"), h = i.getStringExtra("spcHash");
        if (m != null) show(m, h);
    }
    /** notification « à toi de jouer » / « nouveau message », seulement si l'écran du jeu n'est pas sous les yeux */
    void notifyGame(String which, String title, String body, String tag, String hash) {
        if (fg && which.equals(mode)) return;
        Intent it = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra("spcMode", which).putExtra("spcHash", hash);
        PendingIntent pi = PendingIntent.getActivity(this, (tag == null ? 0 : tag.hashCode()) & 0xffff, it, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(this, "game").setSmallIcon(R.drawable.ic_stat).setContentTitle(title).setContentText(body)
            .setStyle(new Notification.BigTextStyle().bigText(body)).setAutoCancel(true).setContentIntent(pi).setCategory(Notification.CATEGORY_MESSAGE).build();
        try { ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).notify("game", tag == null ? notifN++ : 1000 + (tag.hashCode() & 0xfff), n); } catch (SecurityException e) { /* permission refusée */ }
    }

    @Override protected void onDestroy() {
        ServerService.listener = null; Api a = ServerService.api;
        boolean busy = a != null && (a.pendingSyncs() || a.clients().size() > 1) || Hotspot.isOn();
        if (!busy) stopService(new Intent(this, ServerService.class));
        super.onDestroy();
    }
    @Override protected void onActivityResult(int req, int res, Intent data) {
        if (req == REQ_FILE) { if (fileCb != null) fileCb.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, data)); fileCb = null; return; }
        super.onActivityResult(req, res, data);
    }
    @Override public void onRequestPermissionsResult(int req, String[] perms, int[] res) {
        if (req == REQ_PERM_HS) {
            boolean ok = res.length > 0; for (int r : res) ok &= r == PackageManager.PERMISSION_GRANTED;
            if (ok && wantHotspot) startHotspot();
            else { Hotspot.setErr("Autorisation refusée : sans elle, le téléphone ne peut pas créer de Wi-Fi local. Tu peux utiliser le point d’accès du téléphone."); notifyWeb(); }
        } else if (req == REQ_MEDIA && pendingPerm != null) {
            List<String> ok = new ArrayList<>();
            for (String r : pendingPerm.getResources()) {
                if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r) && checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) ok.add(r);
                if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r) && checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) ok.add(r);
            }
            if (ok.isEmpty()) pendingPerm.deny(); else pendingPerm.grant(ok.toArray(new String[0]));
            pendingPerm = null;
        }
    }

    private void notifyWeb() { ui.post(() -> { for (WebView w : new WebView[]{webOn, webLoc}) w.evaluateJavascript("window.SPC_onNet&&window.SPC_onNet()", null); }); }
    private void js(WebView w, String code) { ui.post(() -> w.evaluateJavascript(code, null)); }
    private void openExternal(String url) {
        Uri u = Uri.parse(url);
        if (u.getHost() != null && u.getHost().equals(Uri.parse(ONLINE).getHost())) {   // le site : dans la vue en ligne
            Matcher mm = CONN.matcher(url);
            if (mm.find()) { addGameTo(webOn, mm.group(1), mm.group(2), mm.group(3), null); show("web", "#/g/" + mm.group(1) + "/jeu"); }
            else show("web", u.getFragment() == null ? null : "#" + u.getFragment());
            return;
        }
        try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception e) { Toast.makeText(this, url, Toast.LENGTH_LONG).show(); }
    }
    private void startHotspot() {
        String[] need = Build.VERSION.SDK_INT >= 33 ? new String[]{Manifest.permission.NEARBY_WIFI_DEVICES} : new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION};
        for (String p : need) if (checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) { wantHotspot = true; requestPermissions(need, REQ_PERM_HS); return; }
        wantHotspot = false;
        if (Build.VERSION.SDK_INT < 33 && Build.VERSION.SDK_INT >= 28) {
            LocationManager lm = (LocationManager) getSystemService(LOCATION_SERVICE);
            if (lm != null && !lm.isLocationEnabled()) { Hotspot.setErr("Active la localisation du téléphone (exigée par Android pour créer un Wi-Fi local), puis réessaie."); notifyWeb(); startActivity(new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS)); return; }
        }
        Hotspot.start(this, this::notifyWeb);
    }
    /* partie du site emportée sur ce téléphone ; l'avancement s'affiche dans la pop-up de la vue en ligne */
    private void toLocal(String json) {
        final String gid, mid, token, title;
        try { JSONObject o = new JSONObject(json); gid = o.getString("gid"); mid = o.getString("mid"); token = o.getString("token"); title = o.optString("title", "Partie"); }
        catch (Exception e) { js(webOn, "window.SPC_xfer&&SPC_xfer({err:'Demande invalide.'})"); return; }
        new Thread(() -> {
            try {
                for (int i = 0; i < 80 && ServerService.api == null; i++) Thread.sleep(100);
                Api a = ServerService.api; if (a == null) throw new Exception("le serveur du téléphone n’a pas démarré");
                Map<String, Object> r = a.fromOnline(ONLINE, gid, mid, token, i -> js(webOn, "window.SPC_xfer&&SPC_xfer({step:" + i + "})"));
                String lg = String.valueOf(r.get("gid"));
                ui.post(() -> {
                    addGameTo(webLoc, lg, String.valueOf(r.get("mid")), String.valueOf(r.get("token")), title);
                    webOn.evaluateJavascript("window.SPC_xfer&&SPC_xfer({done:true,gid:" + JSONObject.quote(lg) + "})", null);
                });
            } catch (Exception e) { js(webOn, "window.SPC_xfer&&SPC_xfer({err:" + JSONObject.quote(String.valueOf(e.getMessage())) + "})"); }
        }, "spc-tolocal").start();
    }

    /** Fonctions appelées par les pages (window.SPCApp) ; chaque vue a la sienne. */
    final class Bridge {
        final String which; Bridge(String w) { which = w; }
        @JavascriptInterface public String version() { return BuildConfig.VERSION_NAME; }
        @JavascriptInterface public String mode() { return which; }
        @JavascriptInterface public void notify(String title, String body, String tag, String hash) { ui.post(() -> notifyGame(which, title, body, tag, hash)); }
        @JavascriptInterface public void allowRotate(boolean on) { ui.post(() -> setRequestedOrientation(on ? ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR : ActivityInfo.SCREEN_ORIENTATION_PORTRAIT)); }
        @JavascriptInterface public void show(String m, String hash) { ui.post(() -> MainActivity.this.show("local".equals(m) ? "local" : "web", hash)); }
        @JavascriptInterface public void setMode(String m) { show(m, null); }
        @JavascriptInterface public boolean internet() { return ServerService.hasInternet(MainActivity.this); }
        @JavascriptInterface public int wifiCount() { Api a = ServerService.api; return a == null ? 0 : a.deviceCount(); }
        @JavascriptInterface public void setLast(String gid) { prefs.edit().putString("last", which + ":" + gid).apply(); }
        @JavascriptInterface public void current() {
            ui.post(() -> {
                String l = prefs.getString("last", null);
                if (l == null) { Toast.makeText(MainActivity.this, "Aucune partie récente", Toast.LENGTH_SHORT).show(); return; }
                String[] p = l.split(":", 2); MainActivity.this.show(p[0], "#/g/" + p[1] + "/jeu");
            });
        }
        @JavascriptInterface public void addOnline(String url, String title) {
            ui.post(() -> { Matcher mm = CONN.matcher(url); if (mm.find()) addGameTo(webOn, mm.group(1), mm.group(2), mm.group(3), title); });
        }
        /* un seul profil pour les deux vues : la dernière modification gagne et part dans l'autre vue */
        @JavascriptInterface public String profile() { return prefs.getString("profile", ""); }
        @JavascriptInterface public void saveProfile(String json) {
            prefs.edit().putString("profile", json).apply();
            WebView other = "local".equals(which) ? webOn : webLoc;
            ui.post(() -> other.evaluateJavascript("window.SPC_profile&&window.SPC_profile(" + JSONObject.quote(json) + ")", null));
        }
        @JavascriptInterface public void toLocal(String json) { ui.post(() -> MainActivity.this.toLocal(json)); }
        @JavascriptInterface public void share(String title, String text, String url) {
            ui.post(() -> {
                Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_SUBJECT, title).putExtra(Intent.EXTRA_TEXT, (text == null || text.isEmpty() ? "" : text + "\n") + url);
                startActivity(Intent.createChooser(i, "Partager"));
            });
        }
        @JavascriptInterface public void openExternal(String url) { ui.post(() -> MainActivity.this.openExternal(url)); }
        @JavascriptInterface public void print() {
            ui.post(() -> {
                PrintManager pm = (PrintManager) getSystemService(PRINT_SERVICE);
                String job = "Simply Play Cards"; WebView w = "local".equals(which) ? webLoc : webOn;
                pm.print(job, w.createPrintDocumentAdapter(job), new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build());
            });
        }
        @JavascriptInterface public void hotspot(boolean on) { ui.post(() -> { if (on) startHotspot(); else { Hotspot.stop(); notifyWeb(); } }); }
        @JavascriptInterface public void hotspotSettings() {
            ui.post(() -> {
                Intent t = new Intent(Intent.ACTION_MAIN).setClassName("com.android.settings", "com.android.settings.TetherSettings");
                try { startActivity(t); } catch (Exception e) { try { startActivity(new Intent(Settings.ACTION_WIRELESS_SETTINGS)); } catch (Exception x) { startActivity(new Intent(Settings.ACTION_SETTINGS)); } }
            });
        }
        @JavascriptInterface public void saveImage(String dataUrl, String name) {
            ui.post(() -> {
                if (Build.VERSION.SDK_INT < 29) { Toast.makeText(MainActivity.this, "Fais une capture d’écran du QR code.", Toast.LENGTH_LONG).show(); return; }
                try {
                    byte[] png = Base64.decode(dataUrl.substring(dataUrl.indexOf(',') + 1), Base64.DEFAULT);
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.Images.Media.DISPLAY_NAME, name); v.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
                    v.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Simply Play Cards");
                    Uri u = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
                    try (OutputStream os = getContentResolver().openOutputStream(u)) { os.write(png); }
                    Toast.makeText(MainActivity.this, "QR code enregistré dans Images", Toast.LENGTH_SHORT).show();
                } catch (Exception e) { Toast.makeText(MainActivity.this, "Enregistrement impossible", Toast.LENGTH_SHORT).show(); }
            });
        }
    }
}
