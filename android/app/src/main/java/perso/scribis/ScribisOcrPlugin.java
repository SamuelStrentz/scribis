package perso.scribis;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;

/**
 * Lecture du texte d'une photo avec ML Kit (Google) : modèle embarqué dans l'appli,
 * fonctionne hors ligne, sans compte ni service payant. Alphabet latin (français, anglais…).
 */
@CapacitorPlugin(name = "ScribisOcr")
public class ScribisOcrPlugin extends Plugin {
    private TextRecognizer recognizer;

    @PluginMethod
    public void recognize(PluginCall call) {
        String data = call.getString("image");
        if (data == null || data.isEmpty()) {
            call.reject("Image manquante.");
            return;
        }
        int comma = data.indexOf(',');
        if (data.startsWith("data:") && comma > 0) data = data.substring(comma + 1);
        final Bitmap bitmap;
        try {
            byte[] bytes = Base64.decode(data, Base64.DEFAULT);
            bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
        } catch (IllegalArgumentException e) {
            call.reject("Image illisible.");
            return;
        }
        if (bitmap == null) {
            call.reject("Image illisible.");
            return;
        }
        if (recognizer == null) recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
        recognizer.process(InputImage.fromBitmap(bitmap, 0))
            .addOnSuccessListener(result -> {
                // un bloc de texte = un paragraphe ; les lignes d'un bloc sont recollées par l'interface
                StringBuilder sb = new StringBuilder();
                for (Text.TextBlock block : result.getTextBlocks()) {
                    if (sb.length() > 0) sb.append("\n\n");
                    sb.append(block.getText());
                }
                JSObject ret = new JSObject();
                ret.put("text", sb.toString());
                bitmap.recycle();
                call.resolve(ret);
            })
            .addOnFailureListener(e -> {
                bitmap.recycle();
                call.reject("La lecture du texte a échoué : " + e.getMessage(), e);
            });
    }

    @Override
    protected void handleOnDestroy() {
        if (recognizer != null) recognizer.close();
    }
}
