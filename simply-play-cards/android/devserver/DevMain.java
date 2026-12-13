import fr.simplyplaycards.server.*;
import java.io.*;
import java.util.*;

/** Banc d'essai sur ordinateur : même serveur que dans l'appli, fichiers lus dans simply-play-cards/web.
 *  java -cp out DevMain <dossier web> <port> <fichier données> ; Internet simulé par la présence du fichier <données>.internet */
public class DevMain {
    public static void main(String[] a) throws Exception {
        File web = new File(a[0]); int port = Integer.parseInt(a[1]); File data = new File(a[2]); File net = new File(a[2] + ".internet");
        Api api = new Api(data, new Api.Platform() {
            public boolean internet() { return net.exists(); }
            public Map<String, Object> hotspot() { return Json.o("on", true, "ssid", "SimplyPlay-Test", "pass", "carte1234"); }
            public void syncChanged() { System.out.println("sync changé"); }
        });
        WebServer ws = new WebServer(api, p -> { File f = new File(web, p); return f.isFile() ? new FileInputStream(f) : null; }, port);
        ws.start(); System.out.println("Serveur sur :" + port);
        new Thread(() -> { boolean last = net.exists(); while (true) { try { Thread.sleep(1000); } catch (Exception e) {} boolean n = net.exists(); if (n != last) { last = n; api.networkChanged(); } } }).start();
        Thread.currentThread().join();
    }
}
