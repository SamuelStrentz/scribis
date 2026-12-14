// Synchronisation des notes avec un dépôt GitHub privé (API REST, sans Git installé).
// Principe : à chaque passage, on compare trois états pour chaque fichier :
//   la version locale, la version du dépôt et la « base » (état commun au dernier passage réussi).
//   - changé seulement d'un côté  -> on recopie de l'autre côté (y compris les suppressions)
//   - changé des deux côtés       -> conflit : on garde les deux (copie « (conflit Appareil) »)
// Les fichiers sont comparés par leur empreinte Git (SHA-1 de « blob <taille>\0<contenu> »),
// ce qui évite de télécharger ce qui n'a pas bougé.
const API = 'https://api.github.com';
const TEXT_RE = /\.(md|markdown|mdown|mkd|txt|json)$/i;
const MAX_SIZE = 50 * 1024 * 1024;
const INIT_FILE = '.scribis-sync.md';

/** Espace d'un chemin relatif (séparateur « / ») ou null s'il ne doit jamais être synchronisé. */
export function spaceOf(path) {
  const p = path.replace(/\\/g, '/');
  const name = p.split('/').pop();
  if (p === INIT_FILE || name.endsWith('.scribis-tmp') || /^(desktop\.ini|thumbs\.db|\.ds_store)$/i.test(name)) return null;
  if (/(^|\/)(\.git|\.stfolder|\.stversions|node_modules|~syncthing~)(\/|$)/i.test(p)) return null;
  if (p.startsWith('.scribis/prive/historique/')) return null;
  if (p.startsWith('.scribis/prive/')) return 'prive';
  if (p.startsWith('.scribis/partage/')) return 'partage';
  if (p.startsWith('.scribis/') || p.split('/').some((s) => s.startsWith('.'))) return null;
  return 'public';
}

export class SyncError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

/** Empreinte Git d'un contenu (base64) : SHA-1 de « blob <taille>\0<octets> ». */
export async function gitSha(b64) {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const head = new TextEncoder().encode(`blob ${bytes.length}\0`);
  const all = new Uint8Array(head.length + bytes.length);
  all.set(head);
  all.set(bytes, head.length);
  const d = new Uint8Array(await crypto.subtle.digest('SHA-1', all));
  return [...d].map((x) => x.toString(16).padStart(2, '0')).join('');
}
const b64ToText = (b64) => new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));

/**
 * @param {object} o
 *  config()   -> { repo: 'compte/depot', token, device, scopes: { public, prive, partage } }
 *  adapter    -> { key(), scan() [{path, sha, size}], read(path) b64, write(path, b64), remove(path), vaultConflict?(path, remoteB64) bool }
 *  onStatus(s)   { state: 'off'|'sync'|'ok'|'error', at, message, down, up, conflicts }
 */
export function createSync({ config, adapter, onStatus = () => {}, log = () => {} }) {
  let running = null;
  let again = false;

  async function gh(method, url, body) {
    const { repo, token } = config();
    let res;
    try {
      res = await fetch(`${config().apiBase || API}/repos/${repo}${url}`, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        cache: 'no-store',
      });
    } catch {
      throw new SyncError('Pas de connexion à GitHub (hors ligne ?)', 0);
    }
    if (res.ok) return res.status === 204 ? null : res.json();
    let msg = '';
    try { msg = (await res.json()).message || ''; } catch { /* corps vide */ }
    if (res.status === 401) throw new SyncError('Jeton refusé par GitHub (expiré ou incorrect)', 401);
    if (res.status === 403 && /rate limit/i.test(msg)) throw new SyncError('Trop de requêtes vers GitHub : nouvel essai dans quelques minutes', 403);
    if (res.status === 403) throw new SyncError('Le jeton n’a pas le droit d’écrire dans ce dépôt (permission « Contents : Read and write »)', 403);
    if (res.status === 404 && url === '') throw new SyncError('Dépôt introuvable, ou jeton sans accès à ce dépôt', 404);
    throw new SyncError(`GitHub ${res.status} : ${msg}`, res.status);
  }

  const stateKey = () => `scribis-sync:${config().repo}:${adapter.key()}`;
  const loadState = () => { try { return JSON.parse(localStorage.getItem(stateKey()) || 'null') || { base: {} }; } catch { return { base: {} }; } };
  const saveState = (s) => { try { localStorage.setItem(stateKey(), JSON.stringify(s)); } catch { /* stockage plein */ } };
  const inScope = (path) => { const sp = spaceOf(path); const sc = config().scopes || {}; return !!sp && sc[sp] !== false; };

  async function head(branch) {
    try {
      const ref = await gh('GET', `/git/ref/heads/${encodeURIComponent(branch)}`);
      return ref.object.sha;
    } catch (e) {
      if (e.status !== 409 && e.status !== 404) throw e;
      // dépôt vide : premier commit pour pouvoir utiliser l'API Git
      await gh('PUT', `/contents/${INIT_FILE}`, {
        message: 'Scribis : dépôt de synchronisation',
        content: btoa(unescape(encodeURIComponent('# Notes Scribis\n\nCe dépôt est synchronisé par Scribis. Ne pas modifier à la main.\n'))),
        branch,
      });
      const ref = await gh('GET', `/git/ref/heads/${encodeURIComponent(branch)}`);
      return ref.object.sha;
    }
  }

  const conflictName = (path) => {
    const d = new Date();
    const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const dev = (config().device || 'appareil').replace(/[\\/:*?"<>|]/g, '');
    const i = path.lastIndexOf('.');
    const slash = path.lastIndexOf('/');
    const [stem, ext] = i > slash ? [path.slice(0, i), path.slice(i)] : [path, ''];
    return `${stem} (conflit ${dev} ${stamp})${ext}`;
  };

  async function pool(items, n, fn) {
    const queue = [...items];
    await Promise.all(Array.from({ length: Math.min(n, queue.length) }, async () => { while (queue.length) await fn(queue.shift()); }));
  }

  /** Un passage complet ; renvoie le nombre de changements faits localement par la résolution de conflits du coffre. */
  async function pass(repoInfo, stats) {
    const branch = repoInfo.default_branch || 'main';
    const state = loadState();
    const headSha = await head(branch);
    const commit = await gh('GET', `/git/commits/${headSha}`);
    // fichiers du dépôt
    let remote = {};
    if (state.head === headSha && state.remote) remote = state.remote;
    else {
      const tree = await gh('GET', `/git/trees/${commit.tree.sha}?recursive=1`);
      for (const e of tree.tree) if (e.type === 'blob' && inScope(e.path)) remote[e.path] = e.sha;
    }
    // fichiers locaux
    const local = {};
    const sizes = {};
    for (const f of await adapter.scan()) {
      if (!inScope(f.path)) continue;
      if (f.size > MAX_SIZE) { stats.skipped.push(f.path); continue; }
      local[f.path] = f.sha;
      sizes[f.path] = f.size;
    }
    const base = state.base || {};
    const down = [];
    const delLocal = [];
    const up = [];
    const delRemote = [];
    const conflicts = [];
    const paths = new Set([...Object.keys(local), ...Object.keys(remote), ...Object.keys(base)]);
    for (const p of paths) {
      if (!inScope(p)) continue;
      const L = local[p] || null;
      const R = remote[p] || null;
      const B = base[p] || null;
      if (L === R) continue;
      if (L === B) { if (R) down.push(p); else delLocal.push(p); continue; }
      if (R === B) { if (L) up.push(p); else delRemote.push(p); continue; }
      // modifié des deux côtés
      if (!L) { down.push(p); continue; } // supprimé ici, modifié là-bas : on garde la version modifiée
      if (!R) { up.push(p); continue; } // modifié ici, supprimé là-bas : idem
      conflicts.push(p);
    }
    let handlerChanges = 0;
    const deferred = new Set();
    // conflits : la version du dépôt prend la place, la version locale devient une copie
    for (const p of conflicts) {
      const blob = await gh('GET', `/git/blobs/${remote[p]}`);
      const remoteB64 = blob.content.replace(/\n/g, '');
      if (p.startsWith('.scribis/prive/')) {
        const r = adapter.vaultConflict ? await adapter.vaultConflict(p, remoteB64) : null;
        if (r) {
          // coffre déverrouillé : index fusionné, ou note en conflit copiée sous un autre nom
          local[p] = r.sha;
          if (r.sha !== remote[p]) up.push(p);
          if (r.changedOthers) handlerChanges++;
          stats.conflicts++;
          stats.downloaded.push(p);
          continue;
        }
        stats.skipped.push(p); // coffre verrouillé : on fusionnera plus tard
        deferred.add(p);
        continue;
      }
      const copy = conflictName(p);
      await adapter.write(copy, await adapter.read(p));
      await adapter.write(p, remoteB64);
      local[copy] = local[p];
      local[p] = remote[p];
      up.push(copy);
      stats.conflicts++;
      stats.downloaded.push(p);
    }
    // réception
    await pool(down, 6, async (p) => {
      const blob = await gh('GET', `/git/blobs/${remote[p]}`);
      await adapter.write(p, blob.content.replace(/\n/g, ''));
      local[p] = remote[p];
      stats.down++;
      stats.downloaded.push(p);
    });
    for (const p of delLocal) { await adapter.remove(p); delete local[p]; stats.down++; stats.downloaded.push(p); }
    // envoi
    let newHead = headSha;
    if (up.length || delRemote.length) {
      const entries = [];
      await pool(up, 4, async (p) => {
        const b64 = await adapter.read(p);
        let text = null;
        if (TEXT_RE.test(p)) { try { text = b64ToText(b64); } catch { text = null; } }
        if (text !== null) entries.push({ path: p, mode: '100644', type: 'blob', content: text });
        else {
          const b = await gh('POST', '/git/blobs', { content: b64, encoding: 'base64' });
          entries.push({ path: p, mode: '100644', type: 'blob', sha: b.sha });
        }
      });
      for (const p of delRemote) if (remote[p]) entries.push({ path: p, mode: '100644', type: 'blob', sha: null });
      if (entries.length) {
        const tree = await gh('POST', '/git/trees', { base_tree: commit.tree.sha, tree: entries });
        const c = await gh('POST', '/git/commits', {
          message: `Scribis — ${config().device || 'appareil'} — ${up.length} envoyé(s), ${delRemote.length} supprimé(s)`,
          tree: tree.sha,
          parents: [headSha],
        });
        try {
          await gh('PATCH', `/git/refs/heads/${encodeURIComponent(branch)}`, { sha: c.sha, force: false });
        } catch (e) {
          if (e.status === 422) return -1; // un autre appareil vient d'envoyer : on recommence
          throw e;
        }
        newHead = c.sha;
        for (const p of up) remote[p] = local[p];
        for (const p of delRemote) delete remote[p];
        stats.up += up.length + delRemote.length;
      }
    }
    // nouvelle base : ce qui est identique des deux côtés
    const nextBase = {};
    for (const [p, s] of Object.entries(local)) if (remote[p] === s) nextBase[p] = s;
    for (const p of deferred) if (base[p]) nextBase[p] = base[p]; else delete nextBase[p];
    saveState({ base: nextBase, head: newHead, remote });
    log(`Synchronisation : ${stats.down} reçu(s), ${stats.up} envoyé(s), ${stats.conflicts} conflit(s)`);
    return handlerChanges;
  }

  async function run() {
    const cfg = config();
    if (!cfg || !cfg.repo || !cfg.token) { onStatus({ state: 'off' }); return null; }
    onStatus({ state: 'sync' });
    const stats = { down: 0, up: 0, conflicts: 0, skipped: [], downloaded: [] };
    try {
      const repoInfo = await gh('GET', '');
      if (!repoInfo.private) throw new SyncError('Ce dépôt est public : choisissez un dépôt privé pour vos notes', 0);
      for (let i = 0; i < 4; i++) {
        const r = await pass(repoInfo, stats);
        if (r === 0) break;
      }
      onStatus({ state: 'ok', at: Date.now(), ...stats });
      return stats;
    } catch (e) {
      onStatus({ state: 'error', at: Date.now(), message: e.message, ...stats });
      log(`Synchronisation impossible : ${e.message}`, 'warn');
      return null;
    }
  }

  return {
    /** Lance une synchronisation (ou la reprogramme si une est déjà en cours). */
    async now() {
      if (running) { again = true; return running; }
      running = run();
      const r = await running;
      running = null;
      if (again) { again = false; return this.now(); }
      return r;
    },
    /** Vérifie le dépôt et le jeton. */
    async test() {
      const info = await gh('GET', '');
      if (!info.private) throw new SyncError('Ce dépôt est public : choisissez un dépôt privé pour vos notes', 0);
      if (info.permissions && !info.permissions.push) throw new SyncError('Le jeton ne peut pas écrire dans ce dépôt', 403);
      return info;
    },
    /** Oublie l'état commun (au changement de dépôt). */
    reset() { try { localStorage.removeItem(stateKey()); } catch { /* ignore */ } },
    busy: () => !!running,
  };
}
