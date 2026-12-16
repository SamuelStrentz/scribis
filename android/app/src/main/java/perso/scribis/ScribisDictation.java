package perso.scribis;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.Locale;

/**
 * Dictée lancée par le widget. La reconnaissance vocale du téléphone écoute en continu ; le texte s'affiche
 * au fur et à mesure dans une petite fenêtre. « Terminer » enregistre la note dans
 * <dossier des notes>/note_vocale/note_JJMMAA_HHhMMmSSs.md (titre, puis le texte en paragraphe normal).
 */
public class ScribisDictation extends Activity {
    private static final int REQ_INTENT = 42;
    private static final int REQ_MIC = 43;

    private SpeechRecognizer rec;
    private final StringBuilder text = new StringBuilder();
    private String partial = "";
    private boolean finishing = false;
    private boolean saved = false;
    private TextView live;
    private TextView status;
    private ScrollView scroll;
    private Date started;

    private int dp(float v) { return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()); }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        started = new Date();
        if (!SpeechRecognizer.isRecognitionAvailable(this)) { startIntentDictation(); return; }
        buildUi();
        if (Build.VERSION.SDK_INT >= 23 && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_MIC);
        } else startListening();
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        super.onRequestPermissionsResult(code, perms, results);
        if (code != REQ_MIC) return;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) startListening();
        else { Toast.makeText(this, "Le micro est nécessaire pour la dictée", Toast.LENGTH_LONG).show(); finish(); }
    }

    /* ---------- Fenêtre de dictée ---------- */
    private void buildUi() {
        String theme = ScribisNoteWidget.appTheme(this);
        int ink = ScribisNoteWidget.ink(theme);
        int soft = ScribisNoteWidget.soft(theme);
        FrameLayout back = new FrameLayout(this);
        back.setBackgroundColor(0x66000000);
        back.setOnClickListener((v) -> { /* rien : on garde la dictée ouverte */ });

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(20), dp(18), dp(20), dp(12));
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(20));
        bg.setColor(ScribisWidgetConfig.bgColor(theme));
        card.setBackground(bg);

        TextView title = new TextView(this);
        title.setText("Dictée");
        title.setTextSize(17);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setTextColor(ink);
        card.addView(title);

        status = new TextView(this);
        status.setText("J’écoute…");
        status.setTextSize(12);
        status.setTextColor(soft);
        status.setPadding(0, dp(2), 0, dp(10));
        card.addView(status);

        scroll = new ScrollView(this);
        live = new TextView(this);
        live.setTextSize(16);
        live.setTextColor(ink);
        live.setLineSpacing(0, 1.2f);
        live.setMinHeight(dp(90));
        scroll.addView(live);
        card.addView(scroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(170)));

        LinearLayout buttons = new LinearLayout(this);
        buttons.setGravity(Gravity.END);
        buttons.setPadding(0, dp(10), 0, 0);
        TextView cancel = button("Annuler", soft);
        cancel.setOnClickListener((v) -> { finishing = true; saved = true; stop(); finish(); });
        TextView done = button("Terminer", 0xFF4682B6);
        done.setTypeface(Typeface.DEFAULT_BOLD);
        done.setOnClickListener((v) -> finishDictation());
        buttons.addView(cancel);
        buttons.addView(done);
        card.addView(buttons);

        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM);
        lp.setMargins(dp(12), 0, dp(12), dp(28));
        back.addView(card, lp);
        setContentView(back);
        render();
    }
    private TextView button(String label, int color) {
        TextView b = new TextView(this);
        b.setText(label);
        b.setTextSize(15);
        b.setTextColor(color);
        b.setPadding(dp(16), dp(10), dp(16), dp(10));
        return b;
    }
    private void render() {
        String shown = (text.toString() + (partial.isEmpty() ? "" : (text.length() > 0 ? " " : "") + partial)).trim();
        live.setText(shown.isEmpty() ? "Parlez, le texte s’affiche ici." : shown);
        live.setAlpha(shown.isEmpty() ? 0.5f : 1f);
        scroll.post(() -> scroll.fullScroll(ScrollView.FOCUS_DOWN));
    }

    /* ---------- Reconnaissance vocale continue ---------- */
    private Intent recognizerIntent() {
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag());
        i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName());
        i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 2500);
        return i;
    }
    private void startListening() {
        if (rec == null) {
            rec = SpeechRecognizer.createSpeechRecognizer(this);
            rec.setRecognitionListener(new RecognitionListener() {
                @Override public void onReadyForSpeech(Bundle b) { status.setText("J’écoute…"); }
                @Override public void onBeginningOfSpeech() {}
                @Override public void onRmsChanged(float v) {}
                @Override public void onBufferReceived(byte[] b) {}
                @Override public void onEndOfSpeech() { status.setText("…"); }
                @Override public void onEvent(int t, Bundle b) {}
                @Override public void onPartialResults(Bundle b) {
                    String s = best(b);
                    if (s != null) { partial = s; render(); }
                }
                @Override public void onResults(Bundle b) {
                    String s = best(b);
                    if (TextUtils.isEmpty(s)) s = partial;
                    append(s);
                    partial = "";
                    render();
                    if (finishing) save(); else restart();
                }
                @Override public void onError(int error) {
                    // fin de phrase sans rien reconnu : on garde l'éventuel texte partiel et on réécoute
                    if (!partial.isEmpty()) { append(partial); partial = ""; render(); }
                    if (finishing) { save(); return; }
                    if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT
                            || error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY) { restart(); return; }
                    if (error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) { status.setText("Micro non autorisé"); return; }
                    if (error == SpeechRecognizer.ERROR_NETWORK || error == SpeechRecognizer.ERROR_NETWORK_TIMEOUT) { status.setText("Reconnaissance vocale indisponible (réseau)"); return; }
                    restart();
                }
            });
        }
        try { rec.startListening(recognizerIntent()); } catch (Exception e) { status.setText("Reconnaissance vocale indisponible"); }
    }
    private void restart() {
        if (finishing || rec == null) return;
        live.postDelayed(() -> { if (!finishing && rec != null) { try { rec.cancel(); rec.startListening(recognizerIntent()); } catch (Exception ignored) { /* réessai au prochain appui */ } } }, 150);
    }
    private static String best(Bundle b) {
        if (b == null) return null;
        ArrayList<String> r = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        return r == null || r.isEmpty() ? null : r.get(0);
    }
    private void append(String s) {
        if (TextUtils.isEmpty(s) || s.trim().isEmpty()) return;
        if (text.length() > 0) text.append(' ');
        text.append(s.trim());
    }
    private void finishDictation() {
        if (finishing) return;
        finishing = true;
        status.setText("Enregistrement…");
        if (rec == null) { save(); return; }
        // on laisse la reconnaissance rendre la dernière phrase (au plus 1,5 s)
        try { rec.stopListening(); } catch (Exception ignored) { /* déjà arrêtée */ }
        live.postDelayed(this::save, 1500);
    }
    private void stop() {
        if (rec != null) { try { rec.cancel(); rec.destroy(); } catch (Exception ignored) { /* déjà arrêtée */ } rec = null; }
    }

    @Override
    protected void onDestroy() {
        stop();
        super.onDestroy();
    }

    /* ---------- Repli : fenêtre de dictée du système ---------- */
    private void startIntentDictation() {
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag());
        i.putExtra(RecognizerIntent.EXTRA_PROMPT, "Dictez votre note");
        try { startActivityForResult(i, REQ_INTENT); } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "Aucune reconnaissance vocale sur ce téléphone", Toast.LENGTH_LONG).show();
            finish();
        }
    }
    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQ_INTENT) return;
        ArrayList<String> res = data == null ? null : data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
        if (resultCode == RESULT_OK && res != null && !res.isEmpty()) append(res.get(0));
        finishing = true;
        save();
    }

    /* ---------- Enregistrement ---------- */
    private void save() {
        if (saved) return;
        saved = true;
        stop();
        String body = text.toString().trim();
        if (body.isEmpty()) {
            Toast.makeText(this, "Rien n’a été dicté : aucune note créée", Toast.LENGTH_LONG).show();
            finish();
            return;
        }
        try {
            File f = write(body);
            Toast.makeText(this, "Note vocale enregistrée : " + f.getName(), Toast.LENGTH_LONG).show();
            ScribisNoteWidget.updateAll(this);
        } catch (Exception e) {
            Toast.makeText(this, "Impossible d’enregistrer la note vocale : " + e.getMessage(), Toast.LENGTH_LONG).show();
        }
        finish();
    }

    private File write(String body) throws Exception {
        String folder = ScribisNoteWidget.prefs(this).getString("folder", "");
        File root = new File(TextUtils.isEmpty(folder) ? "/storage/emulated/0/Documents/Scribis" : folder);
        File dir = new File(root, "note_vocale");
        if (!dir.isDirectory() && !dir.mkdirs()) throw new Exception("dossier note_vocale");
        // « : » est interdit dans les noms de fichiers (Android, Windows) : l'heure s'écrit 14h33m05s
        String base = "note_" + new SimpleDateFormat("ddMMyy_HH'h'mm'm'ss's'", Locale.FRANCE).format(started);
        File f = new File(dir, base + ".md");
        for (int n = 2; f.exists(); n++) f = new File(dir, base + "_" + n + ".md");
        String md = "# Note vocale du " + new SimpleDateFormat("dd/MM/yy 'à' HH:mm:ss", Locale.FRANCE).format(started) + "\n\n"
            + Character.toUpperCase(body.charAt(0)) + body.substring(1) + "\n";
        try (FileOutputStream out = new FileOutputStream(f)) { out.write(md.getBytes(StandardCharsets.UTF_8)); }
        // en tête des fichiers récents
        try {
            JSONArray old = new JSONArray(ScribisNoteWidget.prefs(this).getString("recent", "[]"));
            JSONArray a = new JSONArray();
            a.put(f.getPath());
            for (int i = 0; i < old.length() && a.length() < 10; i++) if (!f.getPath().equals(old.optString(i))) a.put(old.optString(i));
            ScribisNoteWidget.prefs(this).edit().putString("recent", a.toString()).apply();
        } catch (Exception ignored) { /* liste des récents inchangée */ }
        return f;
    }
}
