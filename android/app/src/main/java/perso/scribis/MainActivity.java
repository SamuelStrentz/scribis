package perso.scribis;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Plugin maison d'accès aux fichiers (voir ScribisFsPlugin.java)
        registerPlugin(ScribisFsPlugin.class);
        // Lecture du texte des photos (voir ScribisOcrPlugin.java)
        registerPlugin(ScribisOcrPlugin.class);
        // Widgets de l'écran d'accueil (voir ScribisNoteWidget.java)
        registerPlugin(ScribisWidgetPlugin.class);
        // Mises à jour depuis GitHub (voir ScribisUpdatePlugin.java)
        registerPlugin(ScribisUpdatePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
