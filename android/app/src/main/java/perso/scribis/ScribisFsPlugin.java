package perso.scribis;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.database.Cursor;
import android.util.Base64;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Accès direct aux fichiers du stockage interne (notes .md, images).
 * Nécessite l'autorisation « Accès à tous les fichiers » (Android 11+),
 * ou les permissions de stockage classiques sur Android 10 et moins.
 */
@CapacitorPlugin(name = "ScribisFs")
public class ScribisFsPlugin extends Plugin {

    private boolean granted() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            return Environment.isExternalStorageManager();
        }
        return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.WRITE_EXTERNAL_STORAGE)
                == PackageManager.PERMISSION_GRANTED;
    }

    private static String code(Exception e) {
        String m = String.valueOf(e.getMessage());
        if (m.contains("EACCES") || m.contains("denied")) return "EACCES";
        if (m.contains("ENOENT") || m.contains("No such file")) return "ENOENT";
        return "EIO";
    }

    @PluginMethod
    public void hasAccess(PluginCall call) {
        JSObject r = new JSObject();
        r.put("granted", granted());
        r.put("root", Environment.getExternalStorageDirectory().getAbsolutePath());
        call.resolve(r);
    }

    @PluginMethod
    public void requestAccess(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            try {
                Intent intent = new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION);
                intent.setData(Uri.parse("package:" + getContext().getPackageName()));
                getActivity().startActivity(intent);
            } catch (Exception e) {
                getActivity().startActivity(new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION));
            }
        } else {
            ActivityCompat.requestPermissions(getActivity(), new String[] {
                    Manifest.permission.READ_EXTERNAL_STORAGE,
                    Manifest.permission.WRITE_EXTERNAL_STORAGE
            }, 4242);
        }
        call.resolve();
    }

    @PluginMethod
    public void read(PluginCall call) {
        String path = call.getString("path");
        boolean base64 = Boolean.TRUE.equals(call.getBoolean("base64", false));
        try (InputStream in = new FileInputStream(new File(path))) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
            byte[] bytes = out.toByteArray();
            String data = base64 ? Base64.encodeToString(bytes, Base64.NO_WRAP) : new String(bytes, StandardCharsets.UTF_8);
            if (!base64 && data.startsWith("﻿")) data = data.substring(1);
            JSObject r = new JSObject();
            r.put("data", data);
            call.resolve(r);
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()), code(e));
        }
    }

    @PluginMethod
    public void write(PluginCall call) {
        String path = call.getString("path");
        String data = call.getString("data", "");
        boolean base64 = Boolean.TRUE.equals(call.getBoolean("base64", false));
        File file = new File(path);
        File parent = file.getParentFile();
        if (parent != null && !parent.exists()) parent.mkdirs();
        // écriture dans un fichier temporaire puis renommage : pas de note à moitié écrite
        File tmp = new File(file.getAbsolutePath() + ".scribis-tmp");
        try (OutputStream out = new FileOutputStream(tmp)) {
            byte[] bytes = base64 ? Base64.decode(data, Base64.DEFAULT) : data.getBytes(StandardCharsets.UTF_8);
            out.write(bytes);
        } catch (Exception e) {
            tmp.delete();
            call.reject(String.valueOf(e.getMessage()), code(e));
            return;
        }
        if (file.exists() && !file.delete()) {
            tmp.delete();
            call.reject("Impossible de remplacer " + path, "EACCES");
            return;
        }
        if (!tmp.renameTo(file)) {
            call.reject("Impossible d'enregistrer " + path, "EIO");
            return;
        }
        call.resolve();
    }

    @PluginMethod
    public void list(PluginCall call) {
        File dir = new File(call.getString("path"));
        File[] children = dir.listFiles();
        if (children == null) {
            call.reject("Dossier illisible : " + dir.getAbsolutePath(), dir.exists() ? "EACCES" : "ENOENT");
            return;
        }
        JSArray entries = new JSArray();
        for (File f : children) {
            JSObject o = new JSObject();
            o.put("name", f.getName());
            o.put("dir", f.isDirectory());
            o.put("mtime", f.lastModified());
            entries.put(o);
        }
        JSObject r = new JSObject();
        r.put("entries", entries);
        call.resolve(r);
    }

    @PluginMethod
    public void mkdir(PluginCall call) {
        File dir = new File(call.getString("path"));
        if (dir.isDirectory() || dir.mkdirs()) call.resolve();
        else call.reject("Impossible de créer le dossier " + dir.getAbsolutePath(), "EACCES");
    }

    private static boolean deleteRecursive(File f) {
        if (f.isDirectory()) {
            File[] children = f.listFiles();
            if (children != null) {
                for (File c : children) {
                    if (!deleteRecursive(c)) return false;
                }
            }
        }
        return f.delete();
    }

    @PluginMethod
    public void remove(PluginCall call) {
        File f = new File(call.getString("path"));
        boolean recursive = Boolean.TRUE.equals(call.getBoolean("recursive", false));
        boolean ok = !f.exists() || (recursive ? deleteRecursive(f) : f.delete());
        if (ok) call.resolve();
        else call.reject("Impossible de supprimer " + f.getAbsolutePath(), "EACCES");
    }

    @PluginMethod
    public void rename(PluginCall call) {
        File from = new File(call.getString("from"));
        File to = new File(call.getString("to"));
        if (from.renameTo(to)) call.resolve();
        else call.reject("Impossible de renommer " + from.getName(), "EIO");
    }

    @PluginMethod
    public void exists(PluginCall call) {
        JSObject r = new JSObject();
        r.put("exists", new File(call.getString("path")).exists());
        call.resolve(r);
    }

    private static boolean copyRecursive(File from, File to) {
        if (from.isDirectory()) {
            if (!to.exists() && !to.mkdirs()) return false;
            File[] children = from.listFiles();
            if (children != null) {
                for (File c : children) {
                    if (!copyRecursive(c, new File(to, c.getName()))) return false;
                }
            }
            return true;
        }
        try (InputStream in = new FileInputStream(from); OutputStream out = new FileOutputStream(to)) {
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @PluginMethod
    public void copy(PluginCall call) {
        File from = new File(call.getString("from"));
        File to = new File(call.getString("to"));
        if (to.exists()) {
            call.reject("Existe déjà : " + to.getName(), "EEXIST");
            return;
        }
        if (copyRecursive(from, to)) call.resolve();
        else call.reject("Impossible de copier " + from.getName(), "EIO");
    }

    /* ---------- Fichiers ouverts depuis une autre appli (« Ouvrir avec Scribis ») ---------- */

    /** Chemin réel d'un content:// quand c'est possible (Scribis a l'accès à tous les fichiers). */
    private String realPath(Uri uri) {
        try {
            if ("file".equals(uri.getScheme())) return uri.getPath();
            if (DocumentsContract.isDocumentUri(getContext(), uri)) {
                String id = DocumentsContract.getDocumentId(uri);
                if (id.startsWith("raw:")) return id.substring(4);
                if ("com.android.externalstorage.documents".equals(uri.getAuthority())) {
                    String[] parts = id.split(":", 2);
                    if (parts.length == 2 && "primary".equalsIgnoreCase(parts[0])) {
                        return Environment.getExternalStorageDirectory().getAbsolutePath() + "/" + parts[1];
                    }
                    if (parts.length == 2) return "/storage/" + parts[0] + "/" + parts[1];
                }
            }
            String p = uri.getPath();
            if (p != null) {
                int i = p.indexOf("/storage/");
                if (i >= 0 && new File(p.substring(i)).exists()) return p.substring(i);
                // fournisseurs du type /external_files/Documents/note.md ou /root/storage/...
                int slash = p.indexOf('/', 1);
                if (slash > 0) {
                    File f = new File(Environment.getExternalStorageDirectory(), p.substring(slash + 1));
                    if (f.exists()) return f.getAbsolutePath();
                }
            }
        } catch (Exception ignored) {
            // on retombe sur la lecture par le content resolver
        }
        return null;
    }

    private String displayName(Uri uri) {
        try (Cursor c = getContext().getContentResolver().query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst()) return c.getString(0);
        } catch (Exception ignored) {
            // nom par défaut ci-dessous
        }
        String last = uri.getLastPathSegment();
        return last != null ? last.substring(last.lastIndexOf('/') + 1) : "note.md";
    }

    @PluginMethod
    public void openUri(PluginCall call) {
        Uri uri = Uri.parse(call.getString("uri"));
        JSObject r = new JSObject();
        r.put("name", displayName(uri));
        String path = realPath(uri);
        if (path != null && new File(path).canRead()) {
            r.put("path", path);
            call.resolve(r);
            return;
        }
        try (InputStream in = getContext().getContentResolver().openInputStream(uri)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
            String data = new String(out.toByteArray(), StandardCharsets.UTF_8);
            if (data.startsWith("\uFEFF")) data = data.substring(1);
            r.put("data", data);
            call.resolve(r);
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()), code(e));
        }
    }

    @PluginMethod
    public void writeUri(PluginCall call) {
        Uri uri = Uri.parse(call.getString("uri"));
        try (OutputStream out = getContext().getContentResolver().openOutputStream(uri, "wt")) {
            out.write(call.getString("data", "").getBytes(StandardCharsets.UTF_8));
            call.resolve();
        } catch (Exception e) {
            call.reject("Cette appli n’autorise pas l’enregistrement du fichier : " + e.getMessage(), "EACCES");
        }
    }

    @PluginMethod
    public void cacheDir(PluginCall call) {
        JSObject r = new JSObject();
        r.put("path", getContext().getCacheDir().getAbsolutePath());
        call.resolve(r);
    }
}
