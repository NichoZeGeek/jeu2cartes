package fr.simplyplaycards.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.content.res.AssetManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.util.Map;

import fr.simplyplaycards.server.Api;
import fr.simplyplaycards.server.WebServer;

/** Garde le serveur du jeu allumé (service au premier plan), même écran éteint : les invités continuent de jouer. */
public final class ServerService extends Service {
    static volatile Api api; static volatile WebServer web, tls; static volatile int port;
    interface Listener { void changed(); }
    static volatile Listener listener;
    static final String STOP = "fr.simplyplaycards.STOP";
    private PowerManager.WakeLock wake; private WifiManager.WifiLock wifi;
    private ConnectivityManager.NetworkCallback netCb;

    @Override public IBinder onBind(Intent i) { return null; }

    @Override public void onCreate() {
        super.onCreate();
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        nm.createNotificationChannel(new NotificationChannel("server", "Partie en cours", NotificationManager.IMPORTANCE_LOW));
        Notification n = notif();
        if (Build.VERSION.SDK_INT >= 29) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE); else startForeground(1, n);
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "spc:server"); wake.acquire();
        WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        wifi = wm.createWifiLock(Build.VERSION.SDK_INT >= 29 ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY : WifiManager.WIFI_MODE_FULL_HIGH_PERF, "spc:wifi"); wifi.acquire();
        startServer();
        ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
        netCb = new ConnectivityManager.NetworkCallback() {
            @Override public void onAvailable(Network net) { ping(); }
            @Override public void onLost(Network net) { ping(); }
            @Override public void onCapabilitiesChanged(Network net, NetworkCapabilities c) { ping(); }
        };
        try { cm.registerDefaultNetworkCallback(netCb); } catch (Exception e) { netCb = null; }
    }
    private void ping() { Api a = api; if (a != null) a.networkChanged(); Listener l = listener; if (l != null) l.changed(); }

    private Notification notif() {
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE);
        PendingIntent stop = PendingIntent.getService(this, 1, new Intent(this, ServerService.class).setAction(STOP), PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(this, "server").setSmallIcon(android.R.drawable.stat_sys_data_bluetooth)
                .setContentTitle("Simply Play Cards").setContentText("Parties sans Internet prêtes sur ce téléphone.")
                .setContentIntent(pi).setOngoing(true)
                .addAction(new Notification.Action.Builder(null, "Arrêter", stop).build()).build();
    }

    private void startServer() {
        if (web != null) return;
        final AssetManager am = getAssets();
        Api a = new Api(new File(getFilesDir(), "parties.json"), new Api.Platform() {
            @Override public boolean internet() { return hasInternet(ServerService.this); }
            @Override public Map<String, Object> hotspot() { return Hotspot.info(); }
            @Override public void syncChanged() { Listener l = listener; if (l != null) l.changed(); }
        }, BuildConfig.ONLINE_URL);
        WebServer.Assets assets = path -> { try { return am.open("www/" + path); } catch (FileNotFoundException e) { return null; } };
        for (int p = 8080; p <= 8090; p++) {
            WebServer w = new WebServer(a, assets, p);
            try { w.start(); web = w; api = a; port = p; break; } catch (IOException e) { /* port occupé : suivant */ }
        }
        /* même jeu en HTTPS (certificat du téléphone, à accepter une fois) : les navigateurs des invités n'autorisent le micro qu'en connexion sécurisée */
        if (web != null) {
            try (InputStream in = am.open("tls/spc-local.p12")) {
                javax.net.ssl.SSLContext ctx = WebServer.sslFrom(in, "simplyplay".toCharArray());
                for (int p = 8443; p <= 8453; p++) { WebServer t = new WebServer(api, assets, p, ctx); try { t.start(); tls = t; break; } catch (IOException e) { /* suivant */ } }
            } catch (Exception e) { /* pas de HTTPS : l'audio des invités restera indisponible */ }
        }
    }
    static boolean hasInternet(Context ctx) {
        ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService(CONNECTIVITY_SERVICE);
        Network n = cm.getActiveNetwork(); if (n == null) return false;
        NetworkCapabilities c = cm.getNetworkCapabilities(n);
        return c != null && c.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) && c.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
    }

    @Override public int onStartCommand(Intent i, int flags, int id) {
        if (i != null && STOP.equals(i.getAction())) { stopForeground(STOP_FOREGROUND_REMOVE); stopSelf(); Listener l = listener; if (l != null) l.changed(); return START_NOT_STICKY; }
        return START_STICKY;
    }

    @Override public void onDestroy() {
        Hotspot.stop();
        if (netCb != null) try { ((ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE)).unregisterNetworkCallback(netCb); } catch (Exception e) {}
        WebServer w = web, t2 = tls; Api a = api; web = null; tls = null; api = null; port = 0;
        if (w != null) w.stop(); if (t2 != null) t2.stop(); if (a != null) a.stop();
        if (wake != null && wake.isHeld()) wake.release(); if (wifi != null && wifi.isHeld()) wifi.release();
        super.onDestroy();
    }
}
