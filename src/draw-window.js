// Fenêtre de dessin de la version PC : une vraie fenêtre, déplaçable sur un autre écran et en plein écran.
// Elle reçoit le dessin à modifier de la fenêtre principale et lui renvoie le PNG à insérer.
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import './styles/fonts.css';
import './styles/document.css';
import './styles/ui.css';
import './styles/themes.css';
import { setLang } from './i18n.js';
import { openDrawing } from './draw.js';
import { listen, emitTo } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';

const me = getCurrentWindow();
let ctl = null;

const toB64 = (buf) => {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

async function start({ lang, theme, mono, palette, edit }) {
  setLang(lang || 'fr');
  document.documentElement.dataset.theme = theme || 'light';
  if (mono) document.documentElement.dataset.mono = '1';
  if (palette) document.documentElement.dataset.palette = palette;
  if (ctl) ctl.close();
  ctl = openDrawing({
    mode: 'window',
    initial: edit && edit.data,
    onInsert: async (blob) => {
      await emitTo('main', 'draw:insert', { b64: toB64(await blob.arrayBuffer()), src: edit ? edit.src : null });
    },
    onClose: async () => { await emitTo('main', 'draw:closed', {}).catch(() => {}); me.destroy(); },
    fullscreen: async () => { await me.setFullscreen(!(await me.isFullscreen())); },
  });
  await me.show();
  await me.setFocus();
}

// la fenêtre principale envoie le dessin (vide ou à modifier) dès que la page est prête
listen('draw:init', ({ payload }) => start(payload || {}));
// nouveau dessin demandé alors que celui-ci est ouvert : on le montre
listen('draw:focus', async () => { await me.unminimize(); await me.setFocus(); });
// fermeture par la croix de la fenêtre : même confirmation que le bouton « Fermer »
me.onCloseRequested((e) => {
  if (!ctl || !ctl.open) return;
  e.preventDefault();
  ctl.requestClose();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'F11') { e.preventDefault(); me.isFullscreen().then((f) => me.setFullscreen(!f)); }
});
emitTo('main', 'draw:ready', {});
