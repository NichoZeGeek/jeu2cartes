package fr.simplyplaycards.app;

import android.content.Context;
import android.net.wifi.SoftApConfiguration;
import android.net.wifi.WifiConfiguration;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

import java.util.Map;

import fr.simplyplaycards.server.Json;

/** Wi-Fi local créé par le téléphone (LocalOnlyHotspot) : les autres téléphones s'y connectent, sans Internet. */
final class Hotspot {
    private Hotspot() {}
    private static WifiManager.LocalOnlyHotspotReservation res;
    private static volatile String ssid, pass, err; private static volatile boolean starting;
    interface Done { void run(); }

    static synchronized Map<String, Object> info() {
        return Json.o("on", res != null, "starting", starting, "ssid", ssid, "pass", pass, "err", err);
    }
    static boolean isOn() { return res != null; }

    static synchronized void start(Context ctx, Done done) {
        if (res != null || starting) { done.run(); return; }
        err = null; starting = true;
        WifiManager wm = (WifiManager) ctx.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        try {
            wm.startLocalOnlyHotspot(new WifiManager.LocalOnlyHotspotCallback() {
                @Override public void onStarted(WifiManager.LocalOnlyHotspotReservation r) {
                    synchronized (Hotspot.class) {
                        res = r; starting = false;
                        if (Build.VERSION.SDK_INT >= 30) {
                            SoftApConfiguration c = r.getSoftApConfiguration();
                            ssid = ssidOf(c); pass = c.getPassphrase();
                        } else {
                            WifiConfiguration c = r.getWifiConfiguration();
                            ssid = c == null ? null : c.SSID; pass = c == null ? null : c.preSharedKey;
                        }
                        if (ssid != null && ssid.length() > 1 && ssid.startsWith("\"") && ssid.endsWith("\"")) ssid = ssid.substring(1, ssid.length() - 1);
                    }
                    done.run();
                }
                @Override public void onStopped() { synchronized (Hotspot.class) { res = null; starting = false; } done.run(); }
                @Override public void onFailed(int reason) {
                    synchronized (Hotspot.class) {
                        res = null; starting = false;
                        err = reason == ERROR_INCOMPATIBLE_MODE ? "Impossible pendant que le point d’accès ou le Wi-Fi est utilisé : passe en mode avion, active seulement le Wi-Fi (sans réseau), puis réessaie. Sinon, utilise le point d’accès du téléphone."
                            : reason == ERROR_TETHERING_DISALLOWED ? "Ce téléphone interdit le partage de connexion. Utilise le point d’accès d’un autre téléphone."
                            : reason == ERROR_NO_CHANNEL ? "Aucun canal Wi-Fi disponible. Réessaie dans un instant."
                            : "Le Wi-Fi local n’a pas pu démarrer. Réessaie, ou utilise le point d’accès du téléphone.";
                    }
                    done.run();
                }
            }, new Handler(Looper.getMainLooper()));
        } catch (SecurityException e) {
            starting = false; err = "Autorisation refusée : accepte la demande d’accès aux appareils Wi-Fi (ou à la localisation), puis réessaie."; done.run();
        } catch (IllegalStateException e) {
            starting = false; err = "Un Wi-Fi local est déjà demandé par une autre appli."; done.run();
        }
    }
    @SuppressWarnings("deprecation")
    private static String ssidOf(SoftApConfiguration c) {
        if (Build.VERSION.SDK_INT >= 33 && c.getWifiSsid() != null) { String s = c.getWifiSsid().toString(); return s; }
        return c.getSsid();
    }
    static synchronized void stop() { if (res != null) { try { res.close(); } catch (Exception e) {} res = null; } ssid = pass = null; starting = false; }
    static synchronized void setErr(String e) { err = e; }
}
