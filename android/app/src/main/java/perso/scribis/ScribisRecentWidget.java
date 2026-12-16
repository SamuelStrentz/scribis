package perso.scribis;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;

import java.io.File;
import java.util.ArrayList;
import java.util.List;

/** Widget « Fichiers récents » : les trois derniers fichiers ouverts dans Scribis ; un appui ouvre le fichier. */
public class ScribisRecentWidget extends AppWidgetProvider {
    static final int[][] ROWS = {
        {R.id.recent_1, R.id.recent_1_name, R.id.recent_1_dir},
        {R.id.recent_2, R.id.recent_2_name, R.id.recent_2_dir},
        {R.id.recent_3, R.id.recent_3_name, R.id.recent_3_dir},
    };

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        for (int id : ids) update(c, m, id);
    }

    static void updateAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        for (int id : m.getAppWidgetIds(new ComponentName(c, ScribisRecentWidget.class))) update(c, m, id);
    }

    /** Fichiers récents qui existent encore (liste écrite par l'appli) */
    static List<String> recent(Context c) {
        List<String> out = new ArrayList<>();
        try {
            JSONArray a = new JSONArray(ScribisNoteWidget.prefs(c).getString("recent", "[]"));
            for (int i = 0; i < a.length() && out.size() < 3; i++) {
                String p = a.optString(i, null);
                if (p != null && new File(p).isFile()) out.add(p);
            }
        } catch (Exception ignored) { /* liste vide */ }
        return out;
    }

    static void update(Context c, AppWidgetManager m, int id) {
        String theme = ScribisNoteWidget.appTheme(c);
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_recent);
        v.setInt(R.id.widget_root, "setBackgroundResource", ScribisNoteWidget.bgRes(theme));
        ScribisNoteWidget.styleTab(c, v, theme);
        String folder = ScribisNoteWidget.prefs(c).getString("folder", "");
        List<String> files = recent(c);
        v.setViewVisibility(R.id.recent_empty, files.isEmpty() ? View.VISIBLE : View.GONE);
        v.setTextColor(R.id.recent_empty, ScribisNoteWidget.soft(theme));
        for (int i = 0; i < ROWS.length; i++) {
            if (i >= files.size()) { v.setViewVisibility(ROWS[i][0], View.GONE); continue; }
            File f = new File(files.get(i));
            String dir = f.getParent() == null ? "" : f.getParent();
            if (!folder.isEmpty() && dir.startsWith(folder)) dir = dir.substring(folder.length()).replaceFirst("^/", "");
            v.setViewVisibility(ROWS[i][0], View.VISIBLE);
            v.setTextViewText(ROWS[i][1], ScribisNoteWidget.noteName(f.getName()));
            v.setTextViewText(ROWS[i][2], dir.isEmpty() ? "Dossier des notes" : dir);
            v.setTextColor(ROWS[i][1], ScribisNoteWidget.ink(theme));
            v.setTextColor(ROWS[i][2], ScribisNoteWidget.soft(theme));
            v.setOnClickPendingIntent(ROWS[i][0], ScribisNoteWidget.openIntent(c, files.get(i), 400000 + id * 4 + i));
        }
        m.updateAppWidget(id, v);
    }
}
