package fr.simplyplaycards.server;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** JSON minimal (objets = LinkedHashMap, tableaux = ArrayList, entiers = Long, décimaux = Double). Aucune dépendance. */
public final class Json {
    private final String s; private int i;
    private Json(String s) { this.s = s; }

    public static Object parse(String s) {
        if (s == null) return null;
        Json p = new Json(s); p.ws(); Object v = p.val(); p.ws();
        if (p.i != s.length()) throw new IllegalArgumentException("json: caractères en trop");
        return v;
    }

    private void ws() { while (i < s.length()) { char c = s.charAt(i); if (c == ' ' || c == '\n' || c == '\r' || c == '\t') i++; else break; } }
    private IllegalArgumentException err() { return new IllegalArgumentException("json invalide @" + i); }
    private Object val() {
        if (i >= s.length()) throw err();
        char c = s.charAt(i);
        switch (c) {
            case '{': return obj();
            case '[': return arr();
            case '"': return str();
            case 't': lit("true"); return Boolean.TRUE;
            case 'f': lit("false"); return Boolean.FALSE;
            case 'n': lit("null"); return null;
            default: return num();
        }
    }
    private void lit(String w) { if (!s.startsWith(w, i)) throw err(); i += w.length(); }
    private Map<String, Object> obj() {
        Map<String, Object> m = new LinkedHashMap<>(); i++; ws();
        if (i < s.length() && s.charAt(i) == '}') { i++; return m; }
        while (true) {
            ws(); if (i >= s.length() || s.charAt(i) != '"') throw err();
            String k = str(); ws(); if (i >= s.length() || s.charAt(i) != ':') throw err(); i++; ws();
            m.put(k, val()); ws();
            if (i >= s.length()) throw err();
            char c = s.charAt(i++);
            if (c == '}') return m; if (c != ',') throw err();
        }
    }
    private List<Object> arr() {
        List<Object> l = new ArrayList<>(); i++; ws();
        if (i < s.length() && s.charAt(i) == ']') { i++; return l; }
        while (true) {
            ws(); l.add(val()); ws();
            if (i >= s.length()) throw err();
            char c = s.charAt(i++);
            if (c == ']') return l; if (c != ',') throw err();
        }
    }
    private String str() {
        StringBuilder b = new StringBuilder(); i++;
        while (true) {
            if (i >= s.length()) throw err();
            char c = s.charAt(i++);
            if (c == '"') return b.toString();
            if (c != '\\') { b.append(c); continue; }
            if (i >= s.length()) throw err();
            char e = s.charAt(i++);
            switch (e) {
                case '"': b.append('"'); break; case '\\': b.append('\\'); break; case '/': b.append('/'); break;
                case 'b': b.append('\b'); break; case 'f': b.append('\f'); break; case 'n': b.append('\n'); break;
                case 'r': b.append('\r'); break; case 't': b.append('\t'); break;
                case 'u': if (i + 4 > s.length()) throw err(); b.append((char) Integer.parseInt(s.substring(i, i + 4), 16)); i += 4; break;
                default: throw err();
            }
        }
    }
    private Object num() {
        int st = i; boolean dec = false;
        if (i < s.length() && s.charAt(i) == '-') i++;
        while (i < s.length()) {
            char c = s.charAt(i);
            if (c >= '0' && c <= '9') i++;
            else if (c == '.' || c == 'e' || c == 'E' || c == '+' || c == '-') { dec = true; i++; }
            else break;
        }
        String t = s.substring(st, i); if (t.isEmpty() || t.equals("-")) throw err();
        if (!dec) { try { return Long.parseLong(t); } catch (NumberFormatException x) { return Double.parseDouble(t); } }
        double d = Double.parseDouble(t);
        if (d == Math.rint(d) && Math.abs(d) < 9e15 && !t.contains(".")) return (long) d;
        return d;
    }

    /* ---------- écriture ---------- */
    public static String write(Object v) { StringBuilder b = new StringBuilder(); w(b, v); return b.toString(); }
    @SuppressWarnings("unchecked")
    private static void w(StringBuilder b, Object v) {
        if (v == null) b.append("null");
        else if (v instanceof Raw) b.append(((Raw) v).json);
        else if (v instanceof String) q(b, (String) v);
        else if (v instanceof Boolean) b.append(((Boolean) v) ? "true" : "false");
        else if (v instanceof Double || v instanceof Float) {
            double d = ((Number) v).doubleValue();
            if (Double.isNaN(d) || Double.isInfinite(d)) b.append("null");
            else if (d == Math.rint(d) && Math.abs(d) < 9e15) b.append((long) d);
            else b.append(d);
        }
        else if (v instanceof Number) b.append(((Number) v).longValue());
        else if (v instanceof Map) {
            b.append('{'); boolean f = true;
            for (Map.Entry<String, Object> e : ((Map<String, Object>) v).entrySet()) { if (!f) b.append(','); f = false; q(b, e.getKey()); b.append(':'); w(b, e.getValue()); }
            b.append('}');
        } else if (v instanceof List) {
            b.append('['); boolean f = true;
            for (Object o : (List<Object>) v) { if (!f) b.append(','); f = false; w(b, o); }
            b.append(']');
        } else if (v instanceof Object[]) {
            b.append('['); boolean f = true;
            for (Object o : (Object[]) v) { if (!f) b.append(','); f = false; w(b, o); }
            b.append(']');
        } else q(b, String.valueOf(v));
    }
    private static void q(StringBuilder b, String s) {
        b.append('"');
        for (int k = 0; k < s.length(); k++) {
            char c = s.charAt(k);
            switch (c) {
                case '"': b.append("\\\""); break; case '\\': b.append("\\\\"); break;
                case '\n': b.append("\\n"); break; case '\r': b.append("\\r"); break; case '\t': b.append("\\t"); break;
                case ' ': b.append("\\u2028"); break; case ' ': b.append("\\u2029"); break;
                default: if (c < 0x20) b.append(String.format("\\u%04x", (int) c)); else b.append(c);
            }
        }
        b.append('"');
    }

    /** JSON déjà sérialisé, recopié tel quel (états de partie volumineux). */
    public static final class Raw { public final String json; public Raw(String j) { json = j; } }

    /* ---------- accès pratiques ---------- */
    @SuppressWarnings("unchecked") public static Map<String, Object> map(Object o) { return o instanceof Map ? (Map<String, Object>) o : null; }
    @SuppressWarnings("unchecked") public static List<Object> list(Object o) { return o instanceof List ? (List<Object>) o : null; }
    public static Object get(Object o, String k) { Map<String, Object> m = map(o); return m == null ? null : m.get(k); }
    public static String str(Object v) { return v instanceof String ? (String) v : (v instanceof Long || v instanceof Integer) ? String.valueOf(v) : v instanceof Double ? Json.write(v) : ""; }
    /** entier JSON strict (comme is_int en PHP) */
    public static boolean isInt(Object v) { return v instanceof Long || v instanceof Integer; }
    public static long lng(Object v, long def) {
        if (v instanceof Number) return ((Number) v).longValue();
        if (v instanceof String) { try { return Long.parseLong(((String) v).trim()); } catch (Exception e) { return def; } }
        if (v instanceof Boolean) return ((Boolean) v) ? 1 : 0;
        return def;
    }
    public static boolean truthy(Object v) {
        if (v == null) return false; if (v instanceof Boolean) return (Boolean) v;
        if (v instanceof Number) return ((Number) v).doubleValue() != 0;
        if (v instanceof String) return !((String) v).isEmpty() && !"0".equals(v);
        if (v instanceof List) return !((List<?>) v).isEmpty(); if (v instanceof Map) return !((Map<?, ?>) v).isEmpty();
        return true;
    }
    public static Map<String, Object> o(Object... kv) { Map<String, Object> m = new LinkedHashMap<>(); for (int k = 0; k + 1 < kv.length; k += 2) m.put((String) kv[k], kv[k + 1]); return m; }
    public static List<Object> a(Object... xs) { List<Object> l = new ArrayList<>(); for (Object x : xs) l.add(x); return l; }
}
