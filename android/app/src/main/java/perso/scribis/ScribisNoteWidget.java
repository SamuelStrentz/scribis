package perso.scribis;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.style.ForegroundColorSpan;
import android.text.style.RelativeSizeSpan;
import android.text.style.StrikethroughSpan;
import android.text.style.StyleSpan;
import android.text.style.TypefaceSpan;
import android.text.style.UnderlineSpan;
import android.view.View;
import android.widget.RemoteViews;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Widget « Note » : affiche une note choisie, à n'importe quelle taille (le texte défile dans le widget).
 * Un appui ouvre la note dans Scribis. Les réglages de chaque widget (note, thème) sont dans les préférences.
 */
public class ScribisNoteWidget extends AppWidgetProvider {
    static final String PREFS = "scribis_widgets";

    /* ---------- Thèmes : fond, texte, texte secondaire ---------- */
    static final String[] THEMES = {"auto", "blanc", "papier", "brume", "graphite", "encre", "nuit"};
    static final String[] THEME_LABELS = {"Auto", "Blanc pur", "Papier", "Brume", "Graphite", "Encre", "Nuit"};

    static String resolveTheme(Context c, String theme) {
        if (theme == null || theme.equals("auto")) {
            int night = c.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
            return night == Configuration.UI_MODE_NIGHT_YES ? "graphite" : "blanc";
        }
        return theme;
    }
    static int bgRes(String t) {
        switch (t) {
            case "papier": return R.drawable.widget_bg_papier;
            case "brume": return R.drawable.widget_bg_brume;
            case "graphite": return R.drawable.widget_bg_graphite;
            case "encre": return R.drawable.widget_bg_encre;
            case "nuit": return R.drawable.widget_bg_nuit;
            default: return R.drawable.widget_bg_blanc;
        }
    }
    static int ink(String t) {
        switch (t) {
            case "papier": return 0xFF2E2A25;
            case "brume": return 0xFF2C3238;
            case "graphite": return 0xFFDCDCDC;
            case "encre": return 0xFFE8E8E8;
            case "nuit": return 0xFFD5DCE6;
            default: return 0xFF111111;
        }
    }
    static int soft(String t) {
        switch (t) {
            case "papier": return 0xFF8A8072;
            case "brume": return 0xFF7D8893;
            case "graphite": return 0xFF8C8C8C;
            case "encre": return 0xFF7A7A7A;
            case "nuit": return 0xFF7F8C9C;
            default: return 0xFF8A8A8A;
        }
    }

    /** Couleur de la languette du haut, un peu plus marquée que le fond */
    static int tabColor(String t) {
        switch (t) {
            case "papier": return 0xFFEAE3D6;
            case "brume": return 0xFFE2E7EA;
            case "graphite": return 0xFF2C2C2C;
            case "encre": return 0xFF1A1A1A;
            case "nuit": return 0xFF1F2834;
            default: return 0xFFF0F0F0;
        }
    }
    /** Languette en haut au centre avec le petit logo ; un appui ouvre Scribis */
    static void styleTab(Context c, RemoteViews v, String theme) {
        v.setInt(R.id.widget_tab_bg, "setColorFilter", tabColor(theme));
        v.setInt(R.id.widget_logo, "setColorFilter", ink(theme));
        Intent i = c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
        if (i != null) v.setOnClickPendingIntent(R.id.widget_tab, PendingIntent.getActivity(c, 300000, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
    }
    /** Thème de l'appli (pour les widgets Récents et Dictée) */
    static String appTheme(Context c) { return resolveTheme(c, prefs(c).getString("app_theme", "auto")); }

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        for (int id : ids) update(c, m, id);
    }


    @Override
    public void onDeleted(Context c, int[] ids) {
        SharedPreferences.Editor e = prefs(c).edit();
        for (int id : ids) { e.remove("path_" + id); e.remove("theme_" + id); }
        e.apply();
    }

    /** Ouvre une note dans Scribis (scribis://open?path=…) */
    static PendingIntent openIntent(Context c, String path, int requestCode) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("scribis://open?path=" + Uri.encode(path == null ? "" : path)), c, MainActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(c, requestCode, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
    static PendingIntent configIntent(Context c, int id) {
        Intent i = new Intent(c, ScribisWidgetConfig.class);
        i.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
        i.setData(Uri.parse("scribis-widget://config/" + id));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(c, 100000 + id, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void update(Context c, AppWidgetManager m, int id) {
        String path = prefs(c).getString("path_" + id, null);
        String theme = resolveTheme(c, prefs(c).getString("theme_" + id, "auto"));
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_note);
        v.setInt(R.id.widget_root, "setBackgroundResource", bgRes(theme));
        v.setTextColor(R.id.widget_empty, soft(theme));
        styleTab(c, v, theme);

        File f = path == null ? null : new File(path);
        if (f == null || !f.isFile()) {
            v.setTextViewText(R.id.widget_empty, path == null ? "Touchez pour choisir une note" : "Note introuvable : touchez pour en choisir une autre");
            v.setViewVisibility(R.id.widget_list, View.GONE);
            v.setViewVisibility(R.id.widget_empty, View.VISIBLE);
            v.setOnClickPendingIntent(R.id.widget_root, configIntent(c, id));
            m.updateAppWidget(id, v);
            return;
        }
        v.setViewVisibility(R.id.widget_list, View.VISIBLE);
        v.setTextViewText(R.id.widget_empty, "Note vide");
        v.setEmptyView(R.id.widget_list, R.id.widget_empty);

        Intent svc = new Intent(c, ScribisWidgetService.class);
        svc.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
        svc.setData(Uri.parse("scribis-widget://lines/" + id + "/" + Uri.encode(path) + "/" + theme));
        v.setRemoteAdapter(R.id.widget_list, svc);

        PendingIntent open = openIntent(c, path, id);
        v.setOnClickPendingIntent(R.id.widget_root, open);
        v.setOnClickPendingIntent(R.id.widget_tab, open);
        // appui sur une ligne du texte : même ouverture (modèle d'intention pour la liste)
        Intent tpl = new Intent(Intent.ACTION_VIEW, Uri.parse("scribis://open?path=" + Uri.encode(path)), c, MainActivity.class);
        tpl.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        int mutable = Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0;
        v.setPendingIntentTemplate(R.id.widget_list, PendingIntent.getActivity(c, 200000 + id, tpl, PendingIntent.FLAG_UPDATE_CURRENT | mutable));
        m.updateAppWidget(id, v);
        m.notifyAppWidgetViewDataChanged(id, R.id.widget_list);
    }

    /** Met à jour tous les widgets (après un enregistrement dans Scribis) */
    static void updateAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, ScribisNoteWidget.class));
        for (int id : ids) update(c, m, id);
        ScribisRecentWidget.updateAll(c);
        ScribisVoiceWidget.updateAll(c);
    }

    static String noteName(String file) {
        return file.replaceAll("(?i)\\.(md|markdown|mdown|mkd|txt)$", "");
    }

    /* ---------- Markdown -> texte mis en forme (simple) ---------- */
    static String read(File f) {
        // java.nio.file n'existe qu'à partir d'Android 8 : lecture classique
        try (java.io.FileInputStream in = new java.io.FileInputStream(f)) {
            java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
            return new String(bo.toByteArray(), StandardCharsets.UTF_8);
        } catch (Exception e) { return null; }
    }

    static final Pattern HEADING = Pattern.compile("^(#{1,6})\\s+(.*?)\\s*#*\\s*$");
    static final Pattern TASK = Pattern.compile("^(\\s*)[-*+]\\s+\\[([ xX])\\]\\s+(.*)$");
    static final Pattern BULLET = Pattern.compile("^(\\s*)[-*+]\\s+(.*)$");
    static final Pattern NUMBER = Pattern.compile("^(\\s*)(\\d+[.)])\\s+(.*)$");
    static final Pattern QUOTE = Pattern.compile("^>\\s?(.*)$");
    static final Pattern TABLE_SEP = Pattern.compile("^\\s*\\|?\\s*:?-{2,}.*$");

    /** Une entrée par ligne affichée */
    static List<CharSequence> render(String md, int ink, int soft) {
        List<CharSequence> out = new ArrayList<>();
        if (md == null) return out;
        String[] lines = md.replace("\r\n", "\n").split("\n", -1);
        int i = 0;
        // réglages en tête de fichier (front matter) : non affichés
        if (lines.length > 0 && lines[0].trim().equals("---")) {
            for (int k = 1; k < lines.length; k++) if (lines[k].trim().equals("---") || lines[k].trim().equals("...")) { i = k + 1; break; }
        }
        boolean code = false;
        boolean lastEmpty = true;
        for (; i < lines.length; i++) {
            String l = lines[i];
            if (l.trim().startsWith("```") || l.trim().startsWith("~~~")) { code = !code; continue; }
            if (code) {
                SpannableStringBuilder sb = new SpannableStringBuilder(l.isEmpty() ? " " : l);
                sb.setSpan(new TypefaceSpan("monospace"), 0, sb.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                sb.setSpan(new RelativeSizeSpan(0.88f), 0, sb.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                out.add(sb);
                lastEmpty = false;
                continue;
            }
            if (l.trim().isEmpty()) { if (!lastEmpty) out.add(""); lastEmpty = true; continue; }
            if (l.trim().matches("^(-{3,}|\\*{3,}|_{3,})$")) { out.add(colored("───", soft)); lastEmpty = false; continue; }
            lastEmpty = false;
            Matcher mt;
            if ((mt = HEADING.matcher(l)).matches()) {
                SpannableStringBuilder sb = inline(mt.group(2), soft);
                float size = new float[]{1.3f, 1.18f, 1.08f, 1f, 1f, 1f}[mt.group(1).length() - 1];
                sb.setSpan(new StyleSpan(Typeface.BOLD), 0, sb.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                sb.setSpan(new RelativeSizeSpan(size), 0, sb.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                out.add(sb);
            } else if ((mt = TASK.matcher(l)).matches()) {
                boolean done = !mt.group(2).equals(" ");
                SpannableStringBuilder sb = new SpannableStringBuilder(indent(mt.group(1)) + (done ? "☑  " : "☐  "));
                int start = sb.length();
                sb.append(inline(mt.group(3), soft));
                if (done) {
                    sb.setSpan(new StrikethroughSpan(), start, sb.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                    sb.setSpan(new ForegroundColorSpan(soft), 0, sb.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                }
                out.add(sb);
            } else if ((mt = BULLET.matcher(l)).matches()) {
                SpannableStringBuilder sb = new SpannableStringBuilder(indent(mt.group(1)) + "•  ");
                sb.append(inline(mt.group(2), soft));
                out.add(sb);
            } else if ((mt = NUMBER.matcher(l)).matches()) {
                SpannableStringBuilder sb = new SpannableStringBuilder(indent(mt.group(1)) + mt.group(2) + "  ");
                sb.append(inline(mt.group(3), soft));
                out.add(sb);
            } else if ((mt = QUOTE.matcher(l)).matches()) {
                SpannableStringBuilder sb = new SpannableStringBuilder("▏ ");
                sb.append(inline(mt.group(1), soft));
                sb.setSpan(new ForegroundColorSpan(soft), 0, sb.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                sb.setSpan(new StyleSpan(Typeface.ITALIC), 2, sb.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                out.add(sb);
            } else if (l.trim().startsWith("|")) {
                if (TABLE_SEP.matcher(l).matches() && !l.matches(".*[A-Za-z0-9].*")) continue;
                String row = l.trim().replaceAll("^\\|", "").replaceAll("\\|$", "").replaceAll("\\s*\\|\\s*", "   ·   ");
                out.add(inline(row, soft));
            } else out.add(inline(l, soft));
        }
        while (!out.isEmpty() && out.get(out.size() - 1).length() == 0) out.remove(out.size() - 1);
        return out;
    }
    static String indent(String spaces) {
        int n = spaces.replace("\t", "    ").length() / 2;
        StringBuilder s = new StringBuilder();
        for (int k = 0; k < n; k++) s.append("    ");
        return s.toString();
    }
    static CharSequence colored(String s, int color) {
        SpannableStringBuilder sb = new SpannableStringBuilder(s);
        sb.setSpan(new ForegroundColorSpan(color), 0, sb.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        return sb;
    }

    // gras, italique, barré, code, souligné ; liens et images réduits à leur texte ; balises HTML retirées
    static final Pattern INLINE = Pattern.compile(
            "(!\\[([^\\]]*)\\]\\([^)]*\\))|(\\[([^\\]]+)\\]\\([^)]*\\))|(\\*\\*(.+?)\\*\\*)|(__(.+?)__)|(~~(.+?)~~)|(`([^`]+)`)|(<u>(.+?)</u>)|(\\*(?!\\s)(.+?)\\*)|((?<![\\p{L}\\p{N}])_(?!\\s)(.+?)_(?![\\p{L}\\p{N}]))|(<[^>]+>)");

    static SpannableStringBuilder inline(String s, int soft) {
        SpannableStringBuilder sb = new SpannableStringBuilder();
        Matcher m = INLINE.matcher(s);
        int last = 0;
        while (m.find()) {
            sb.append(s, last, m.start());
            int a = sb.length();
            if (m.group(1) != null) {
                String alt = m.group(2);
                sb.append("▣ ").append(alt == null || alt.isEmpty() || alt.matches("^[\\d.]+$") ? "image" : alt);
                sb.setSpan(new ForegroundColorSpan(soft), a, sb.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            } else if (m.group(3) != null) {
                sb.append(inline(m.group(4), soft));
                sb.setSpan(new UnderlineSpan(), a, sb.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            } else if (m.group(5) != null || m.group(7) != null) {
                sb.append(inline(m.group(5) != null ? m.group(6) : m.group(8), soft));
                sb.setSpan(new StyleSpan(Typeface.BOLD), a, sb.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            } else if (m.group(9) != null) {
                sb.append(inline(m.group(10), soft));
                sb.setSpan(new StrikethroughSpan(), a, sb.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            } else if (m.group(11) != null) {
                sb.append(m.group(12));
                sb.setSpan(new TypefaceSpan("monospace"), a, sb.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            } else if (m.group(13) != null) {
                sb.append(inline(m.group(14), soft));
                sb.setSpan(new UnderlineSpan(), a, sb.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            } else if (m.group(15) != null || m.group(17) != null) {
                sb.append(inline(m.group(15) != null ? m.group(16) : m.group(18), soft));
                sb.setSpan(new StyleSpan(Typeface.ITALIC), a, sb.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            }
            // group(19) : balise HTML, retirée
            last = m.end();
        }
        sb.append(s, last, s.length());
        return sb;
    }
}
