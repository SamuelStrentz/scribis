package perso.scribis;

import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.text.Editable;
import android.text.TextUtils;
import android.text.TextWatcher;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.BaseAdapter;
import android.widget.EditText;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.TextView;

import androidx.appcompat.app.AppCompatActivity;

import java.io.File;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

/** Choix de la note (et du thème) affichée par un widget. S'ouvre à l'ajout du widget, ou d'un appui quand la note manque. */
public class ScribisWidgetConfig extends AppCompatActivity {
    private int widgetId = AppWidgetManager.INVALID_APPWIDGET_ID;
    private final List<File> all = new ArrayList<>();
    private final List<File> shown = new ArrayList<>();
    private String theme = "auto";
    private String current = null;
    private File root;
    private boolean dark;
    private LinearLayout chips;

    private int dp(float v) { return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()); }

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        setResult(RESULT_CANCELED); // retour sans choix : le widget n'est pas ajouté
        Bundle extras = getIntent().getExtras();
        if (extras != null) widgetId = extras.getInt(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) { finish(); return; }

        SharedPreferences p = ScribisNoteWidget.prefs(this);
        theme = p.getString("theme_" + widgetId, "auto");
        current = p.getString("path_" + widgetId, null);
        String folder = p.getString("folder", "");
        root = new File(TextUtils.isEmpty(folder) ? "/storage/emulated/0/Documents/Scribis" : folder);
        dark = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        int bg = dark ? 0xFF1E1E1E : 0xFFFFFFFF;
        int ink = dark ? 0xFFDCDCDC : 0xFF1F2328;
        int faint = dark ? 0xFF8C8C8C : 0xFF8A919C;
        int line = dark ? 0xFF2E2E2E : 0xFFEAEAEA;

        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setBackgroundColor(bg);
        box.setPadding(dp(18), dp(22), dp(18), dp(8));

        TextView title = new TextView(this);
        title.setText("Note du widget");
        title.setTextSize(20);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setTextColor(ink);
        box.addView(title);

        TextView sub = new TextView(this);
        sub.setText("Thème");
        sub.setTextSize(12);
        sub.setTextColor(faint);
        sub.setPadding(0, dp(14), 0, dp(6));
        box.addView(sub);

        HorizontalScrollView hs = new HorizontalScrollView(this);
        hs.setHorizontalScrollBarEnabled(false);
        chips = new LinearLayout(this);
        chips.setOrientation(LinearLayout.HORIZONTAL);
        hs.addView(chips);
        box.addView(hs);
        buildChips(ink, line);

        EditText search = new EditText(this);
        search.setHint("Rechercher une note");
        search.setTextColor(ink);
        search.setHintTextColor(faint);
        search.setSingleLine(true);
        search.setTextSize(15);
        GradientDrawable sbg = new GradientDrawable();
        sbg.setCornerRadius(dp(10));
        sbg.setColor(dark ? 0xFF262626 : 0xFFF4F5F7);
        search.setBackground(sbg);
        search.setPadding(dp(12), dp(10), dp(12), dp(10));
        LinearLayout.LayoutParams slp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        slp.setMargins(0, dp(16), 0, dp(8));
        box.addView(search, slp);

        ListView list = new ListView(this);
        list.setDivider(null);
        box.addView(list, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        TextView empty = new TextView(this);
        empty.setText("Aucune note trouvée dans " + root.getPath());
        empty.setTextColor(faint);
        empty.setPadding(0, dp(20), 0, 0);
        empty.setVisibility(View.GONE);
        box.addView(empty);
        setContentView(box);

        collect(root, 0);
        Collections.sort(all, (a, b) -> Long.compare(b.lastModified(), a.lastModified()));
        shown.addAll(all);
        empty.setVisibility(all.isEmpty() ? View.VISIBLE : View.GONE);

        BaseAdapter adapter = new BaseAdapter() {
            @Override public int getCount() { return shown.size(); }
            @Override public Object getItem(int i) { return shown.get(i); }
            @Override public long getItemId(int i) { return i; }
            @Override public View getView(int i, View cv, ViewGroup parent) {
                LinearLayout row = new LinearLayout(ScribisWidgetConfig.this);
                row.setOrientation(LinearLayout.VERTICAL);
                row.setPadding(dp(4), dp(11), dp(4), dp(11));
                File f = shown.get(i);
                TextView n = new TextView(ScribisWidgetConfig.this);
                n.setText(ScribisNoteWidget.noteName(f.getName()));
                n.setTextSize(16);
                n.setTextColor(ink);
                if (f.getPath().equals(current)) n.setTypeface(Typeface.DEFAULT_BOLD);
                TextView d = new TextView(ScribisWidgetConfig.this);
                String rel = f.getParentFile() == null ? "" : f.getParent().replace(root.getPath(), "").replaceFirst("^/", "");
                d.setText(rel.isEmpty() ? "Dossier des notes" : rel);
                d.setTextSize(12);
                d.setTextColor(faint);
                row.addView(n);
                row.addView(d);
                return row;
            }
        };
        list.setAdapter(adapter);
        list.setOnItemClickListener((parent, view, i, id) -> choose(shown.get(i)));
        search.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int a, int b, int c) {}
            @Override public void onTextChanged(CharSequence s, int a, int b, int c) {}
            @Override public void afterTextChanged(Editable s) {
                String q = s.toString().trim().toLowerCase(Locale.ROOT);
                shown.clear();
                for (File f : all) if (q.isEmpty() || f.getName().toLowerCase(Locale.ROOT).contains(q)) shown.add(f);
                adapter.notifyDataSetChanged();
            }
        });
    }

    private void buildChips(int ink, int line) {
        chips.removeAllViews();
        for (int k = 0; k < ScribisNoteWidget.THEMES.length; k++) {
            String id = ScribisNoteWidget.THEMES[k];
            TextView c = new TextView(this);
            c.setText(ScribisNoteWidget.THEME_LABELS[k]);
            c.setTextSize(13);
            c.setGravity(Gravity.CENTER);
            c.setPadding(dp(12), dp(7), dp(12), dp(7));
            GradientDrawable g = new GradientDrawable();
            g.setCornerRadius(dp(16));
            String t = id.equals("auto") ? (dark ? "graphite" : "blanc") : id;
            int chipBg = id.equals("auto") ? (dark ? 0xFF262626 : 0xFFF4F5F7) : bgColor(t);
            g.setColor(chipBg);
            g.setStroke(dp(id.equals(theme) ? 2 : 1), id.equals(theme) ? 0xFF4682B6 : line);
            c.setBackground(g);
            c.setTextColor(id.equals("auto") ? ink : ScribisNoteWidget.ink(t));
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            lp.setMargins(0, 0, dp(6), 0);
            c.setOnClickListener((v) -> {
                theme = id;
                buildChips(ink, line);
                // reconfiguration d'un widget qui a déjà sa note : le thème s'applique tout de suite
                if (current != null) save(current, false);
            });
            chips.addView(c, lp);
        }
    }
    static int bgColor(String t) {
        switch (t) {
            case "papier": return 0xFFF7F4EE;
            case "brume": return 0xFFF2F4F5;
            case "graphite": return 0xFF1E1E1E;
            case "encre": return 0xFF0B0B0B;
            case "nuit": return 0xFF131820;
            default: return 0xFFFFFFFF;
        }
    }

    /** Notes du dossier (sans les dossiers cachés : le coffre chiffré n'est jamais affiché) */
    private void collect(File dir, int depth) {
        if (depth > 6 || all.size() > 2000) return;
        File[] kids = dir.listFiles();
        if (kids == null) return;
        for (File f : kids) {
            String n = f.getName();
            if (n.startsWith(".") || n.equals("assets")) continue;
            if (f.isDirectory()) collect(f, depth + 1);
            else if (n.toLowerCase(Locale.ROOT).matches(".*\\.(md|markdown|mdown|mkd|txt)$")) all.add(f);
        }
    }

    private void choose(File f) { save(f.getPath(), true); }

    private void save(String path, boolean close) {
        ScribisNoteWidget.prefs(this).edit().putString("path_" + widgetId, path).putString("theme_" + widgetId, theme).apply();
        current = path;
        ScribisNoteWidget.update(this, AppWidgetManager.getInstance(this), widgetId);
        Intent r = new Intent();
        r.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
        setResult(RESULT_OK, r);
        if (close) finish();
    }
}
