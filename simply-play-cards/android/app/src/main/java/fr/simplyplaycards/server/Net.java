package fr.simplyplaycards.server;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** Adresses IPv4 du téléphone sur les réseaux locaux (point d'accès d'abord), pour les QR codes d'invitation. */
public final class Net {
    private Net() {}
    public static List<Object> lanIps() {
        List<String[]> found = new ArrayList<>();
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback()) continue;
                String n = ni.getName().toLowerCase();
                if (n.startsWith("rmnet") || n.startsWith("ccmni") || n.startsWith("tun") || n.startsWith("dummy") || n.startsWith("docker") || n.startsWith("veth")) continue;
                for (InetAddress a : Collections.list(ni.getInetAddresses())) {
                    if (!(a instanceof Inet4Address) || a.isLoopbackAddress() || a.isLinkLocalAddress()) continue;
                    int rank = n.startsWith("ap") || n.startsWith("swlan") || n.contains("softap") ? 0 : n.startsWith("wlan") ? 1 : n.startsWith("rndis") || n.startsWith("usb") ? 2 : n.startsWith("eth") ? 3 : 4;
                    found.add(new String[]{String.valueOf(rank), a.getHostAddress(), n});
                }
            }
        } catch (Exception e) { /* pas de réseau */ }
        Collections.sort(found, (x, y) -> x[0].compareTo(y[0]));
        List<Object> out = new ArrayList<>(); for (String[] f : found) if (!out.contains(f[1])) out.add(f[1]);
        return out;
    }
}
