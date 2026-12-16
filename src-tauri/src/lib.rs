// Scribis — partie « système » de la version PC (Tauri).
// L'interface (dossier src/) fait l'essentiel du travail ; ici : fichiers, surveillance, journal, jeton GitHub,
// capture d'écran, export PDF (Edge ou Chrome sans fenêtre), Pandoc, ouverture de liens et fenêtre principale.
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use sha1::{Digest, Sha1};
use std::collections::HashMap;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder};

type Res<T> = Result<T, String>;
fn err<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

const MD_EXT: [&str; 10] = ["md", "markdown", "mdown", "mkd", "txt", "xml", "xsd", "xsl", "xslt", "log"];
fn is_markdown(p: &Path) -> bool {
    p.extension()
        .and_then(|e| e.to_str())
        .map(|e| MD_EXT.contains(&e.to_lowercase().as_str()))
        .unwrap_or(false)
}

/* ---------- Fenêtre de dessin ---------- */
/// Fenêtre à part (déplaçable sur un autre écran, plein écran) ; affichée par la page une fois prête.
#[tauri::command]
async fn draw_window_open(app: AppHandle) -> Res<bool> {
    if let Some(w) = app.get_webview_window("draw") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
        return Ok(false);
    }
    WebviewWindowBuilder::new(&app, "draw", WebviewUrl::App("draw.html".into()))
        .title("Scribis — Dessin")
        .inner_size(1180.0, 780.0)
        .min_inner_size(640.0, 420.0)
        .visible(false)
        .disable_drag_drop_handler()
        .build()
        .map_err(err)?;
    Ok(true)
}

/* ---------- État ---------- */
#[derive(Default)]
struct Watchers {
    files: Option<RecommendedWatcher>,
    folder: Option<RecommendedWatcher>,
}
#[derive(Default)]
struct Capture {
    image: Option<image::RgbaImage>,
    done: Option<std::sync::mpsc::Sender<Option<Rect>>>,
}
#[derive(Default)]
struct AppState {
    watchers: Mutex<Watchers>,
    sha_cache: Mutex<HashMap<PathBuf, (u128, u64, String)>>,
    capture: Mutex<Capture>,
    initial_file: Mutex<Option<String>>,
}

/* ---------- Fichiers ---------- */
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Entry {
    name: String,
    is_dir: bool,
    is_file: bool,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Stat {
    is_file: bool,
    is_dir: bool,
    size: u64,
    mtime_ms: f64,
}
fn mtime_ms(m: &fs::Metadata) -> f64 {
    m.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs_f64() * 1000.0)
        .unwrap_or(0.0)
}
/// Écrit d'abord un fichier temporaire puis le renomme : jamais de note à moitié écrite.
fn write_atomic(path: &Path, data: &[u8]) -> Res<()> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(err)?;
    }
    let mut tmp = path.as_os_str().to_owned();
    tmp.push(".scribis-tmp");
    let tmp = PathBuf::from(tmp);
    fs::write(&tmp, data).map_err(err)?;
    if let Err(e) = fs::rename(&tmp, path) {
        // fichier verrouillé par un autre logiciel : écriture directe
        let _ = fs::remove_file(&tmp);
        fs::write(path, data).map_err(|_| err(e))?;
    }
    Ok(())
}

#[tauri::command]
fn fs_read_text(path: String) -> Res<String> {
    let bytes = fs::read(&path).map_err(err)?;
    Ok(String::from_utf8_lossy(&bytes).into_owned())
}
#[tauri::command]
fn fs_read_b64(path: String) -> Res<String> {
    Ok(B64.encode(fs::read(&path).map_err(err)?))
}
#[tauri::command]
fn fs_write_text(path: String, content: String) -> Res<()> {
    write_atomic(Path::new(&path), content.as_bytes())
}
#[tauri::command]
fn fs_write_b64(path: String, data: String) -> Res<()> {
    write_atomic(Path::new(&path), &B64.decode(data).map_err(err)?)
}
#[tauri::command]
fn fs_exists(path: String) -> bool {
    Path::new(&path).exists()
}
#[tauri::command]
fn fs_stat(path: String) -> Option<Stat> {
    fs::metadata(&path).ok().map(|m| Stat {
        is_file: m.is_file(),
        is_dir: m.is_dir(),
        size: m.len(),
        mtime_ms: mtime_ms(&m),
    })
}
#[tauri::command]
fn fs_list(dir: String) -> Res<Vec<Entry>> {
    let mut out = Vec::new();
    for ent in fs::read_dir(&dir).map_err(err)?.flatten() {
        let ft = match ent.file_type() {
            Ok(t) => t,
            Err(_) => continue,
        };
        // lien symbolique : on suit la cible
        let (is_dir, is_file) = if ft.is_symlink() {
            fs::metadata(ent.path()).map(|m| (m.is_dir(), m.is_file())).unwrap_or((false, false))
        } else {
            (ft.is_dir(), ft.is_file())
        };
        out.push(Entry { name: ent.file_name().to_string_lossy().into_owned(), is_dir, is_file });
    }
    Ok(out)
}
#[tauri::command]
fn fs_mkdir(path: String) -> Res<()> {
    fs::create_dir_all(&path).map_err(err)
}
fn copy_rec(from: &Path, to: &Path) -> std::io::Result<()> {
    if from.is_dir() {
        fs::create_dir_all(to)?;
        for ent in fs::read_dir(from)?.flatten() {
            copy_rec(&ent.path(), &to.join(ent.file_name()))?;
        }
        Ok(())
    } else {
        if let Some(d) = to.parent() {
            fs::create_dir_all(d)?;
        }
        fs::copy(from, to).map(|_| ())
    }
}
#[tauri::command]
fn fs_rename(from: String, to: String) -> Res<()> {
    if fs::rename(&from, &to).is_ok() {
        return Ok(());
    }
    // autre disque : copie puis suppression
    copy_rec(Path::new(&from), Path::new(&to)).map_err(err)?;
    let p = Path::new(&from);
    if p.is_dir() { fs::remove_dir_all(p) } else { fs::remove_file(p) }.map_err(err)
}
#[tauri::command]
fn fs_copy(from: String, to: String) -> Res<()> {
    copy_rec(Path::new(&from), Path::new(&to)).map_err(err)
}
#[tauri::command]
fn fs_remove(path: String) -> Res<()> {
    let p = Path::new(&path);
    if !p.exists() {
        return Ok(());
    }
    if p.is_dir() { fs::remove_dir_all(p) } else { fs::remove_file(p) }.map_err(err)
}
/// Corbeille de Windows ; false si elle n'est pas disponible (clé USB, disque réseau…).
#[tauri::command]
fn fs_trash(path: String) -> bool {
    trash::delete(&path).is_ok()
}

/* ---------- Synchronisation : empreintes Git de tous les fichiers du dossier ---------- */
#[derive(Serialize)]
struct SyncEntry {
    path: String,
    sha: Option<String>,
    size: u64,
}
fn git_sha(data: &[u8]) -> String {
    let mut h = Sha1::new();
    h.update(format!("blob {}\0", data.len()).as_bytes());
    h.update(data);
    h.finalize().iter().map(|b| format!("{b:02x}")).collect()
}
#[tauri::command]
fn sync_scan(root: String, state: State<AppState>) -> Vec<SyncEntry> {
    let mut out = Vec::new();
    let mut cache = state.sha_cache.lock().unwrap();
    fn walk(dir: &Path, rel: &str, depth: u32, out: &mut Vec<SyncEntry>, cache: &mut HashMap<PathBuf, (u128, u64, String)>) {
        if depth > 12 {
            return;
        }
        let Ok(rd) = fs::read_dir(dir) else { return };
        for ent in rd.flatten() {
            let name = ent.file_name().to_string_lossy().into_owned();
            let lower = name.to_lowercase();
            if [".git", "node_modules", ".stfolder", ".stversions"].contains(&lower.as_str()) {
                continue;
            }
            let r = if rel.is_empty() { name.clone() } else { format!("{rel}/{name}") };
            let abs = ent.path();
            let Ok(meta) = fs::metadata(&abs) else { continue };
            if meta.is_dir() {
                walk(&abs, &r, depth + 1, out, cache);
                continue;
            }
            if !meta.is_file() || name.ends_with(".scribis-tmp") {
                continue;
            }
            let mt = meta.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_millis()).unwrap_or(0);
            let size = meta.len();
            let mut sha = cache.get(&abs).filter(|c| c.0 == mt && c.1 == size).map(|c| c.2.clone());
            if sha.is_none() && size <= 50 * 1024 * 1024 {
                if let Ok(data) = fs::read(&abs) {
                    let s = git_sha(&data);
                    cache.insert(abs.clone(), (mt, size, s.clone()));
                    sha = Some(s);
                } else {
                    continue;
                }
            }
            out.push(SyncEntry { path: r, sha, size });
        }
    }
    walk(Path::new(&root), "", 0, &mut out, &mut cache);
    out
}
#[tauri::command]
fn git_sha_b64(data: String) -> Res<String> {
    Ok(git_sha(&B64.decode(data).map_err(err)?))
}

/* ---------- Surveillance des notes ouvertes et du dossier ---------- */
#[tauri::command]
fn watch_files(paths: Vec<String>, app: AppHandle, state: State<AppState>) -> Res<()> {
    let mut w = state.watchers.lock().unwrap();
    w.files = None;
    if paths.is_empty() {
        return Ok(());
    }
    let wanted: Vec<PathBuf> = paths.iter().map(PathBuf::from).collect();
    let app2 = app.clone();
    let list = wanted.clone();
    let mut watcher = notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
        if let Ok(ev) = res {
            if matches!(ev.kind, notify::EventKind::Modify(_) | notify::EventKind::Create(_)) {
                for p in ev.paths {
                    if let Some(f) = list.iter().find(|f| **f == p) {
                        let _ = app2.emit("file:changed", f.to_string_lossy().to_string());
                    }
                }
            }
        }
    })
    .map_err(err)?;
    // on surveille les dossiers parents (les logiciels de synchro remplacent le fichier entier)
    let mut dirs: Vec<PathBuf> = wanted.iter().filter_map(|p| p.parent().map(|d| d.to_path_buf())).collect();
    dirs.sort();
    dirs.dedup();
    for d in dirs {
        let _ = watcher.watch(&d, RecursiveMode::NonRecursive);
    }
    w.files = Some(watcher);
    Ok(())
}
#[tauri::command]
fn watch_folder(dir: Option<String>, app: AppHandle, state: State<AppState>) -> Res<()> {
    let mut w = state.watchers.lock().unwrap();
    w.folder = None;
    let Some(dir) = dir else { return Ok(()) };
    let last = std::sync::Arc::new(Mutex::new(SystemTime::UNIX_EPOCH));
    let watcher_app = app.clone();
    let mut watcher = notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
        let Ok(ev) = res else { return };
        if matches!(ev.kind, notify::EventKind::Access(_)) {
            return;
        }
        // fichiers temporaires et cachés (Syncthing, écriture en cours) : ignorés
        let relevant = ev.paths.iter().any(|p| {
            let s = p.to_string_lossy();
            !(s.contains("/.") || s.contains("\\.") || s.contains("~syncthing~") || s.ends_with(".tmp") || s.ends_with(".scribis-tmp"))
        });
        if !relevant {
            return;
        }
        // regroupe les changements rapprochés
        let now = SystemTime::now();
        let mut l = last.lock().unwrap();
        if now.duration_since(*l).unwrap_or_default() < Duration::from_millis(400) {
            return;
        }
        *l = now;
        let a = watcher_app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(400));
            let _ = a.emit("folder:changed", ());
        });
    })
    .map_err(err)?;
    if watcher.watch(Path::new(&dir), RecursiveMode::Recursive).is_ok() {
        w.folder = Some(watcher);
    }
    Ok(())
}

/* ---------- Dossiers de l'appli, journal ---------- */
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Paths {
    data: String,
    documents: String,
    temp: String,
    logs: String,
    legacy: String,
    sep: String,
    platform: String,
    hostname: String,
    version: String,
}
fn data_dir(app: &AppHandle) -> PathBuf {
    app.path().app_data_dir().unwrap_or_else(|_| std::env::temp_dir().join("Scribis"))
}
fn logs_dir(app: &AppHandle) -> PathBuf {
    data_dir(app).join("logs")
}
#[tauri::command]
fn app_paths(app: AppHandle) -> Paths {
    let s = |p: PathBuf| p.to_string_lossy().into_owned();
    Paths {
        data: s(data_dir(&app)),
        documents: s(app.path().document_dir().unwrap_or_else(|_| std::env::temp_dir())),
        temp: s(std::env::temp_dir()),
        logs: s(logs_dir(&app)),
        // réglages de l'ancienne version (Electron) : %APPDATA%\Scribis
        legacy: s(app.path().config_dir().map(|d| d.join("Scribis")).unwrap_or_default()),
        sep: std::path::MAIN_SEPARATOR.to_string(),
        platform: std::env::consts::OS.to_string(),
        hostname: gethostname::gethostname().to_string_lossy().into_owned(),
        version: app.package_info().version.to_string(),
    }
}
#[tauri::command]
fn log_append(level: String, msg: String, app: AppHandle) {
    let dir = logs_dir(&app);
    let _ = fs::create_dir_all(&dir);
    let now = chrono::Local::now();
    let file = dir.join(format!("scribis-{}.log", now.format("%Y-%m-%d")));
    if let Ok(mut f) = fs::OpenOptions::new().create(true).append(true).open(file) {
        let _ = writeln!(f, "{} [{}] {}", now.format("%Y-%m-%d %H:%M:%S%.3f"), level, msg);
    }
}
/// Journaux de plus de 14 jours : supprimés au démarrage.
fn clean_logs(app: &AppHandle) {
    let dir = logs_dir(app);
    let Ok(rd) = fs::read_dir(&dir) else { return };
    let limit = SystemTime::now() - Duration::from_secs(14 * 86400);
    for ent in rd.flatten() {
        let name = ent.file_name().to_string_lossy().into_owned();
        if name.starts_with("scribis-") && name.ends_with(".log") {
            if let Ok(m) = ent.metadata().and_then(|m| m.modified()) {
                if m < limit {
                    let _ = fs::remove_file(ent.path());
                }
            }
        }
    }
}

/* ---------- Jeton GitHub : coffre-fort de Windows (Gestionnaire d'identification), jamais en clair ---------- */
fn token_entry() -> Res<keyring::Entry> {
    keyring::Entry::new("Scribis", "github").map_err(err)
}
#[tauri::command]
fn secret_set(token: String) -> Res<()> {
    let e = token_entry()?;
    if token.is_empty() {
        let _ = e.delete_credential();
        Ok(())
    } else {
        e.set_password(&token).map_err(err)
    }
}
#[tauri::command]
fn secret_get() -> String {
    token_entry().and_then(|e| e.get_password().map_err(err)).unwrap_or_default()
}

/* ---------- Ouvrir un lien, un fichier, le montrer dans l'explorateur ---------- */
#[tauri::command]
fn shell_open(target: String, app: AppHandle) -> Res<()> {
    use tauri_plugin_opener::OpenerExt;
    let low = target.to_lowercase();
    if low.starts_with("http:") || low.starts_with("https:") || low.starts_with("mailto:") {
        app.opener().open_url(target, None::<&str>).map_err(err)
    } else {
        app.opener().open_path(target, None::<&str>).map_err(err)
    }
}
#[tauri::command]
fn reveal(path: String, app: AppHandle) -> Res<()> {
    use tauri_plugin_opener::OpenerExt;
    app.opener().reveal_item_in_dir(path).map_err(err)
}

/* ---------- Programmes externes : Pandoc, export PDF ---------- */
fn command(program: &Path) -> std::process::Command {
    #[allow(unused_mut)]
    let mut c = std::process::Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000); // CREATE_NO_WINDOW : pas de console qui clignote
    }
    c
}
#[tauri::command]
fn pandoc_version() -> Option<String> {
    let out = command(Path::new("pandoc")).arg("--version").output().ok()?;
    if !out.status.success() {
        return None;
    }
    String::from_utf8_lossy(&out.stdout).lines().next().map(|s| s.to_string())
}
#[tauri::command]
async fn pandoc_run(args: Vec<String>, cwd: Option<String>) -> Res<()> {
    let mut c = command(Path::new("pandoc"));
    c.args(&args);
    if let Some(d) = cwd {
        c.current_dir(d);
    }
    let out = c.output().map_err(err)?;
    if out.status.success() {
        Ok(())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).into_owned())
    }
}

/// Navigateur capable d'imprimer en PDF sans fenêtre : Edge (présent sur Windows), sinon Chrome ou Chromium.
fn pdf_browser() -> Option<PathBuf> {
    let mut c: Vec<PathBuf> = Vec::new();
    if cfg!(windows) {
        for var in ["ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"] {
            if let Ok(base) = std::env::var(var) {
                let b = PathBuf::from(base);
                c.push(b.join("Microsoft\\Edge\\Application\\msedge.exe"));
                c.push(b.join("Google\\Chrome\\Application\\chrome.exe"));
            }
        }
    } else {
        for p in ["/usr/bin/microsoft-edge", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"] {
            c.push(PathBuf::from(p));
        }
        if let Ok(p) = std::env::var("SCRIBIS_PDF_BROWSER") {
            c.insert(0, PathBuf::from(p));
        }
    }
    c.into_iter().find(|p| p.exists())
}
#[tauri::command]
fn pdf_available() -> bool {
    pdf_browser().is_some()
}
#[tauri::command]
async fn pdf_export(html_path: String, out_path: String, app: AppHandle) -> Res<()> {
    // travail bloquant (attente du navigateur) hors des fils de Tauri
    tauri::async_runtime::spawn_blocking(move || pdf_export_run(html_path, out_path, app)).await.map_err(err)?
}
fn pdf_export_run(html_path: String, out_path: String, app: AppHandle) -> Res<()> {
    let browser = pdf_browser().ok_or("Ni Edge ni Chrome n’ont été trouvés pour créer le PDF.")?;
    let url = url_from_path(&html_path);
    // 1er essai : rendu complet (polices et images chargées) ; 2e essai : réglages minimaux.
    // Chaque essai est limité dans le temps : Edge peut rendre la main avant d'avoir écrit le fichier,
    // ou rester bloqué ; on attend le fichier, sans jamais bloquer Scribis indéfiniment.
    let attempts: [&[&str]; 2] = [
        &["--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--disable-extensions",
          "--allow-file-access-from-files", "--no-pdf-header-footer", "--run-all-compositor-stages-before-draw", "--virtual-time-budget=4000"],
        &["--headless", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--disable-extensions",
          "--allow-file-access-from-files", "--no-pdf-header-footer", "--print-to-pdf-no-header"],
    ];
    let mut last = String::new();
    for (n, flags) in attempts.iter().enumerate() {
        let profile = std::env::temp_dir().join(format!("scribis-pdf-{}-{}", std::process::id(), n));
        let _ = fs::remove_file(&out_path);
        let child = command(&browser)
            .args(flags.iter())
            .arg(format!("--user-data-dir={}", profile.to_string_lossy()))
            .arg(format!("--print-to-pdf={out_path}"))
            .arg(&url)
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::piped())
            .spawn();
        let mut child = match child {
            Ok(c) => c,
            Err(e) => { last = e.to_string(); continue; }
        };
        let started = std::time::Instant::now();
        let mut exited = false;
        let mut stable = 0u32;
        let mut size = 0u64;
        // jusqu'à 45 s : le fichier doit exister et ne plus grossir
        while started.elapsed() < std::time::Duration::from_secs(45) {
            if !exited { if let Ok(Some(_)) = child.try_wait() { exited = true; } }
            if let Ok(m) = fs::metadata(&out_path) {
                if m.len() > 0 && m.len() == size { stable += 1; } else { stable = 0; size = m.len(); }
                if (exited && stable >= 1) || stable >= 4 { break; }
            } else if exited && started.elapsed() > std::time::Duration::from_secs(20) {
                break; // navigateur terminé depuis longtemps sans fichier
            }
            std::thread::sleep(Duration::from_millis(250));
        }
        if !exited { let _ = child.kill(); }
        let mut err_text = String::new();
        if let Some(mut e) = child.stderr.take() { use std::io::Read; let _ = e.read_to_string(&mut err_text); }
        let _ = child.wait();
        let _ = fs::remove_dir_all(&profile);
        let ok = fs::metadata(&out_path).map(|m| m.len() > 0).unwrap_or(false);
        log_append(if ok { "info".into() } else { "warn".into() },
            format!("PDF essai {} avec {} : {}{}", n + 1, browser.to_string_lossy(), if ok { "ok" } else { "échec" },
                err_text.lines().filter(|l| !l.trim().is_empty()).last().map(|l| format!(" ({l})")).unwrap_or_default()),
            app.clone());
        if ok { return Ok(()); }
        last = err_text.lines().filter(|l| !l.trim().is_empty()).last().unwrap_or("").to_string();
    }
    Err(format!("Le PDF n’a pas été créé par {}. {last}", browser.file_name().map(|f| f.to_string_lossy().to_string()).unwrap_or_default()))
}
fn url_from_path(p: &str) -> String {
    let s = p.replace('\\', "/");
    let s = if s.starts_with('/') { s } else { format!("/{s}") };
    let mut out = String::from("file://");
    for ch in s.chars() {
        match ch {
            'a'..='z' | 'A'..='Z' | '0'..='9' | '/' | '-' | '_' | '.' | '~' | ':' => out.push(ch),
            _ => {
                let mut buf = [0u8; 4];
                for b in ch.encode_utf8(&mut buf).bytes() {
                    out.push_str(&format!("%{b:02X}"));
                }
            }
        }
    }
    out
}

/* ---------- Capture d'une zone de l'écran (scanner du texte) ---------- */
#[derive(serde::Deserialize, Clone, Copy)]
struct Rect {
    x: f64,
    y: f64,
    w: f64,
    h: f64,
}
fn png_data_url(img: &image::RgbaImage) -> Res<String> {
    let mut buf = std::io::Cursor::new(Vec::new());
    img.write_to(&mut buf, image::ImageFormat::Png).map_err(err)?;
    Ok(format!("data:image/png;base64,{}", B64.encode(buf.into_inner())))
}
#[tauri::command]
async fn capture_screen(app: AppHandle, lang: Option<String>) -> Res<Option<String>> {
    let main = app.get_webview_window("main").ok_or("fenêtre introuvable")?;
    let cursor = main.cursor_position().map_err(err)?;
    let was_max = main.is_maximized().unwrap_or(false);
    main.hide().map_err(err)?;
    std::thread::sleep(Duration::from_millis(320)); // le temps que Scribis disparaisse de l'écran
    let result = (|| -> Res<Option<String>> {
        let monitors = xcap::Monitor::all().map_err(err)?;
        let mon = xcap::Monitor::from_point(cursor.x as i32, cursor.y as i32)
            .ok()
            .or_else(|| monitors.into_iter().next())
            .ok_or("Aucun écran trouvé.")?;
        let shot = mon.capture_image().map_err(|_| "Capture de l’écran impossible.".to_string())?;
        let (mx, my) = (mon.x().unwrap_or(0), mon.y().unwrap_or(0));
        let (mw, mh) = (mon.width().unwrap_or(shot.width()), mon.height().unwrap_or(shot.height()));
        let (tx, rx) = std::sync::mpsc::channel();
        {
            let st = app.state::<AppState>();
            let mut c = st.capture.lock().unwrap();
            c.image = Some(shot.clone());
            c.done = Some(tx);
        }
        let scale = main.scale_factor().unwrap_or(1.0);
        let ov = WebviewWindowBuilder::new(&app, "capture", WebviewUrl::App(format!("capture.html?lang={}", lang.unwrap_or_default()).into()))
            .title("Scribis")
            .decorations(false)
            .resizable(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .shadow(false)
            .visible(false)
            .position(mx as f64 / scale, my as f64 / scale)
            .inner_size(mw as f64 / scale, mh as f64 / scale)
            .build()
            .map_err(err)?;
        let _ = ov.set_position(tauri::PhysicalPosition::new(mx, my));
        let _ = ov.set_size(tauri::PhysicalSize::new(mw, mh));
        let rect = rx.recv_timeout(Duration::from_secs(600)).ok().flatten();
        let ov_scale = ov.scale_factor().unwrap_or(scale);
        let _ = ov.destroy();
        app.state::<AppState>().capture.lock().unwrap().image = None;
        let Some(r) = rect else { return Ok(None) };
        // la zone est donnée en pixels CSS de la fenêtre de sélection
        let kx = shot.width() as f64 / (mw as f64 / ov_scale);
        let ky = shot.height() as f64 / (mh as f64 / ov_scale);
        let x = ((r.x * kx).round().max(0.0) as u32).min(shot.width().saturating_sub(1));
        let y = ((r.y * ky).round().max(0.0) as u32).min(shot.height().saturating_sub(1));
        let w = ((r.w * kx).round() as u32).clamp(1, shot.width() - x);
        let h = ((r.h * ky).round() as u32).clamp(1, shot.height() - y);
        let crop = image::imageops::crop_imm(&shot, x, y, w, h).to_image();
        png_data_url(&crop).map(Some)
    })();
    if was_max {
        let _ = main.maximize();
    }
    let _ = main.show();
    let _ = main.set_focus();
    result
}
/// Image affichée par la fenêtre de sélection (elle la demande une fois chargée).
#[tauri::command]
fn capture_image(app: AppHandle, state: State<AppState>) -> Res<String> {
    let img = state.capture.lock().unwrap().image.clone().ok_or("aucune capture")?;
    if let Some(w) = app.get_webview_window("capture") {
        let _ = w.show();
        let _ = w.set_focus();
    }
    png_data_url(&img)
}
#[tauri::command]
fn capture_done(rect: Option<Rect>, state: State<AppState>) {
    if let Some(tx) = state.capture.lock().unwrap().done.take() {
        let _ = tx.send(rect);
    }
}

/* ---------- Démarrage ---------- */
fn file_from_args(args: &[String]) -> Option<String> {
    args.iter().skip(1).filter(|a| !a.starts_with('-')).map(PathBuf::from).find(|p| p.is_file() && is_markdown(p)).map(|p| {
        fs::canonicalize(&p).map(|c| {
            let s = c.to_string_lossy().into_owned();
            s.strip_prefix(r"\\?\").map(|x| x.to_string()).unwrap_or(s)
        }).unwrap_or_else(|_| p.to_string_lossy().into_owned())
    })
}
/// Fichier passé au lancement (double-clic sur un .md) : lu une seule fois par l'interface.
#[tauri::command]
fn initial_file(state: State<AppState>) -> Option<String> {
    state.initial_file.lock().unwrap().take()
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            // deuxième lancement (double-clic sur un autre .md) : on l'ouvre dans la fenêtre existante
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
            if let Some(f) = file_from_args(&argv) {
                let _ = app.emit("menu", ("file:open-path", f));
            }
        }))
        .plugin(tauri_plugin_window_state::Builder::default().with_denylist(&["capture"]).build())
        // mises à jour : vérification au démarrage, téléchargement, installation, relance
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(AppState::default())
        .setup(|app| {
            let args: Vec<String> = std::env::args().collect();
            *app.state::<AppState>().initial_file.lock().unwrap() = file_from_args(&args);
            clean_logs(app.handle());
            let w = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("Scribis")
                .inner_size(1200.0, 820.0)
                .min_inner_size(560.0, 400.0)
                .visible(false) // affichée par l'interface une fois prête : pas de flash blanc
                .disable_drag_drop_handler() // glisser-déposer HTML (arborescence, Kanban, images)
                .build()?;
            let _ = w;
            Ok(())
        })
        .on_window_event(|w, e| {
            // fenêtre principale fermée : la fenêtre de dessin se ferme avec elle
            if w.label() == "main" && matches!(e, tauri::WindowEvent::Destroyed) {
                if let Some(d) = w.app_handle().get_webview_window("draw") {
                    let _ = d.destroy();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            draw_window_open,
            fs_read_text, fs_read_b64, fs_write_text, fs_write_b64, fs_exists, fs_stat, fs_list, fs_mkdir,
            fs_rename, fs_copy, fs_remove, fs_trash, sync_scan, git_sha_b64, watch_files, watch_folder,
            app_paths, log_append, secret_set, secret_get, shell_open, reveal, pandoc_version, pandoc_run,
            pdf_available, pdf_export, capture_screen, capture_image, capture_done, initial_file
        ])
        .run(tauri::generate_context!())
        .expect("erreur au lancement de Scribis");
}
