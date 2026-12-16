package perso.scribis;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

/** Widget « Dictée » : un appui lance la reconnaissance vocale et enregistre une note dans note_vocale/. */
public class ScribisVoiceWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        for (int id : ids) update(c, m, id);
    }

    static void updateAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        for (int id : m.getAppWidgetIds(new ComponentName(c, ScribisVoiceWidget.class))) update(c, m, id);
    }

    static void update(Context c, AppWidgetManager m, int id) {
        String theme = ScribisNoteWidget.appTheme(c);
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_voice);
        v.setInt(R.id.widget_root, "setBackgroundResource", ScribisNoteWidget.bgRes(theme));
        ScribisNoteWidget.styleTab(c, v, theme);
        v.setInt(R.id.voice_icon, "setColorFilter", ScribisNoteWidget.ink(theme));
        v.setTextColor(R.id.voice_label, ScribisNoteWidget.soft(theme));
        Intent i = new Intent(c, ScribisDictation.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_ANIMATION);
        v.setOnClickPendingIntent(R.id.widget_root, PendingIntent.getActivity(c, 500000 + id, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        m.updateAppWidget(id, v);
    }
}
