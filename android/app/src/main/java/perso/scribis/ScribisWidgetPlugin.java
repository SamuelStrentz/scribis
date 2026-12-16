package perso.scribis;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.SharedPreferences;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Lien entre Scribis et ses widgets : dossier des notes, mise à jour après un enregistrement, note renommée */
@CapacitorPlugin(name = "ScribisWidget")
public class ScribisWidgetPlugin extends Plugin {
    @PluginMethod
    public void setFolder(PluginCall call) {
        ScribisNoteWidget.prefs(getContext()).edit().putString("folder", call.getString("folder", "")).apply();
        call.resolve();
    }

    @PluginMethod
    public void refresh(PluginCall call) {
        ScribisNoteWidget.updateAll(getContext());
        call.resolve();
    }

    /** Une note affichée par un widget a été renommée ou déplacée : le widget la suit */
    @PluginMethod
    public void renamed(PluginCall call) {
        String from = call.getString("from");
        String to = call.getString("to");
        if (from != null && to != null) {
            SharedPreferences p = ScribisNoteWidget.prefs(getContext());
            SharedPreferences.Editor e = p.edit();
            boolean changed = false;
            for (String k : p.getAll().keySet()) {
                String v = p.getString(k, null);
                if (!k.startsWith("path_") || v == null) continue;
                // la note elle-même, ou un dossier qui la contient
                if (v.equals(from)) { e.putString(k, to); changed = true; }
                else if (v.startsWith(from + "/")) { e.putString(k, to + v.substring(from.length())); changed = true; }
            }
            e.apply();
            if (changed) ScribisNoteWidget.updateAll(getContext());
        }
        call.resolve();
    }

    @PluginMethod
    public void count(PluginCall call) {
        AppWidgetManager m = AppWidgetManager.getInstance(getContext());
        JSObject r = new JSObject();
        r.put("count", m.getAppWidgetIds(new ComponentName(getContext(), ScribisNoteWidget.class)).length);
        call.resolve(r);
    }
}
