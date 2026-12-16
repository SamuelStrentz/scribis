package perso.scribis;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;

import java.io.File;
import java.util.ArrayList;
import java.util.List;

/** Lignes de la note affichées par le widget (liste qui défile, quelle que soit la taille du widget) */
public class ScribisWidgetService extends RemoteViewsService {
    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new Factory(getApplicationContext(), intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, 0));
    }

    static class Factory implements RemoteViewsFactory {
        private final Context c;
        private final int id;
        private List<CharSequence> lines = new ArrayList<>();
        private int ink = 0xFF111111;

        Factory(Context c, int id) { this.c = c; this.id = id; }

        @Override public void onCreate() { load(); }
        @Override public void onDataSetChanged() { load(); }
        @Override public void onDestroy() { lines.clear(); }
        @Override public int getCount() { return lines.size(); }
        @Override public RemoteViews getLoadingView() { return null; }
        @Override public int getViewTypeCount() { return 1; }
        @Override public long getItemId(int position) { return position; }
        @Override public boolean hasStableIds() { return false; }

        private void load() {
            String path = ScribisNoteWidget.prefs(c).getString("path_" + id, null);
            String theme = ScribisNoteWidget.resolveTheme(c, ScribisNoteWidget.prefs(c).getString("theme_" + id, "auto"));
            ink = ScribisNoteWidget.ink(theme);
            String md = path == null ? null : ScribisNoteWidget.read(new File(path));
            lines = ScribisNoteWidget.render(md, ink, ScribisNoteWidget.soft(theme));
        }

        @Override
        public RemoteViews getViewAt(int position) {
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_line);
            v.setTextViewText(R.id.widget_line, position < lines.size() ? lines.get(position) : "");
            v.setTextColor(R.id.widget_line, ink);
            v.setOnClickFillInIntent(R.id.widget_line, new Intent());
            return v;
        }
    }
}
