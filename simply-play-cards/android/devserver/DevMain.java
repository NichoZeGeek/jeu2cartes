import fr.simplyplaycards.server.*;
import java.io.*;
import java.util.*;

/** Banc d'essai sur ordinateur : même serveur que dans l'appli, fichiers lus dans simply-play-cards/web.
 *  java -cp out DevMain <dossier web> <port> <fichier données> ; Internet simulé par la présence du fichier <données>.internet */
public class DevMain {
    public static void main(String[] a) throws Exception {
        File web = new File(a[0]); int port = Integer.parseInt(a[1]); File data = new File(a[2]); File net = new File(a[2] + ".internet");
        String online = a.length > 3 ? a[3] : "";
        Api api = new Api(data, new Api.Platform() {
            public boolean internet() { return net.exists(); }
            public Map<String, Object> hotspot() { return Json.o("on", true, "ssid", "SimplyPlay-Test", "pass", "carte1234"); }
            public void syncChanged() { System.out.println("sync changé"); }
        }, online);
        WebServer ws = new WebServer(api, p -> { File f = new File(web, p); return f.isFile() ? new FileInputStream(f) : null; }, port);
        ws.start(); System.out.println("Serveur sur :" + port);
        try (InputStream in = new FileInputStream(new File(web, "../android/app/src/main/assets/tls/spc-local.p12"))) { WebServer t = new WebServer(api, ws.assets, port + 363, WebServer.sslFrom(in, "simplyplay".toCharArray())); t.start(); System.out.println("HTTPS sur :" + (port + 363)); } catch (Exception e) { System.out.println("pas de HTTPS : " + e); }
        File fo = new File(a[2] + ".fromonline");   // essai « emporter une partie du site » : {"online","gid","mid","token"}
        new Thread(() -> { while (true) { try { Thread.sleep(500); if (fo.exists()) { Map<String, Object> q = Json.map(Json.parse(new String(java.nio.file.Files.readAllBytes(fo.toPath()), "UTF-8"))); fo.delete();
            try { Map<String, Object> r = api.fromOnline(Json.str(q.get("online")), Json.str(q.get("gid")), Json.str(q.get("mid")), Json.str(q.get("token"))); java.nio.file.Files.write(new File(a[2] + ".fromonline.out").toPath(), Json.write(r).getBytes("UTF-8")); }
            catch (Exception e) { java.nio.file.Files.write(new File(a[2] + ".fromonline.out").toPath(), ("{\"error\":" + Json.write(String.valueOf(e.getMessage())) + "}").getBytes("UTF-8")); } } } catch (Exception e) { } } }).start();
        new Thread(() -> { boolean last = net.exists(); while (true) { try { Thread.sleep(1000); } catch (Exception e) {} boolean n = net.exists(); if (n != last) { last = n; api.networkChanged(); } } }).start();
        Thread.currentThread().join();
    }
}
