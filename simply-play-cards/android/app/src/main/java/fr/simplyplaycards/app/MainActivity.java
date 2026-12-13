package fr.simplyplaycards.app;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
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
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.OutputStream;

/** L'appli : un navigateur intégré sur le jeu servi par ce téléphone (http://127.0.0.1:8080). */
public final class MainActivity extends Activity {
    private WebView web; private final Handler ui = new Handler(Looper.getMainLooper());
    private ValueCallback<Uri[]> fileCb; private boolean wantHotspot;
    private static final int REQ_FILE = 7, REQ_PERM_HS = 8, REQ_NOTIF = 9;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIF);
        startForegroundService(new Intent(this, ServerService.class));

        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false); s.setAllowFileAccess(false); s.setAllowContentAccess(true);
        s.setUserAgentString(s.getUserAgentString() + " SimplyPlayCardsApp/" + BuildConfig.VERSION_NAME);
        web.addJavascriptInterface(new Bridge(), "SPCApp");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl(); String h = u.getHost();
                if ("127.0.0.1".equals(h) || "localhost".equals(h)) return false;
                openExternal(u.toString()); return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (fileCb != null) fileCb.onReceiveValue(null); fileCb = cb;
                try { startActivityForResult(p.createIntent(), REQ_FILE); } catch (ActivityNotFoundException e) { fileCb = null; return false; }
                return true;
            }
        });
        setContentView(web);
        ServerService.listener = () -> ui.post(() -> {
            if (ServerService.port == 0) { finish(); return; }
            web.evaluateJavascript("window.SPC_onNet&&window.SPC_onNet()", null);
        });
        load(0);
    }
    /* le serveur démarre dans le service : on attend son port */
    private void load(int tries) {
        int p = ServerService.port;
        if (p > 0) { if (web.getUrl() == null) web.loadUrl("http://127.0.0.1:" + p + "/"); return; }
        if (tries > 50) { Toast.makeText(this, "Le serveur du jeu n’a pas pu démarrer.", Toast.LENGTH_LONG).show(); return; }
        ui.postDelayed(() -> load(tries + 1), 100);
    }

    @Override public void onBackPressed() { if (web != null && web.canGoBack()) web.goBack(); else moveTaskToBack(true); }
    @Override protected void onDestroy() { ServerService.listener = null; super.onDestroy(); }

    @Override protected void onActivityResult(int req, int res, Intent data) {
        if (req == REQ_FILE) { if (fileCb != null) fileCb.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, data)); fileCb = null; return; }
        super.onActivityResult(req, res, data);
    }
    @Override public void onRequestPermissionsResult(int req, String[] perms, int[] res) {
        if (req == REQ_PERM_HS) {
            boolean ok = res.length > 0; for (int r : res) ok &= r == PackageManager.PERMISSION_GRANTED;
            if (ok && wantHotspot) startHotspot();
            else { Hotspot.setErr("Autorisation refusée : sans elle, le téléphone ne peut pas créer de Wi-Fi local. Tu peux utiliser le point d’accès du téléphone."); notifyWeb(); }
        }
    }

    private void notifyWeb() { ui.post(() -> web.evaluateJavascript("window.SPC_onNet&&window.SPC_onNet()", null)); }
    private void openExternal(String url) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (Exception e) { Toast.makeText(this, url, Toast.LENGTH_LONG).show(); }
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

    /** Fonctions appelées par la page (window.SPCApp). */
    final class Bridge {
        @JavascriptInterface public String version() { return BuildConfig.VERSION_NAME; }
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
                String job = "Simply Play Cards";
                pm.print(job, web.createPrintDocumentAdapter(job), new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build());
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
