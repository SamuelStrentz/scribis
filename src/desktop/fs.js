// Accès aux fichiers de la version PC : petites commandes du programme Tauri (src-tauri/src/lib.rs).
import { invoke } from '@tauri-apps/api/core';

export function b64ToBytes(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
export function bytesToB64(bytes) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}
const enoent = (e, p) => {
  const err = new Error(`${String(e)} : ${p}`);
  if (/os error 2\b|not found|introuvable|No such file/i.test(String(e))) err.code = 'ENOENT';
  return err;
};
const call = async (cmd, args, p) => { try { return await invoke(cmd, args); } catch (e) { throw enoent(e, p); } };

export const readText = async (p) => (await call('fs_read_text', { path: p }, p)).replace(/^﻿/, '');
export const readB64 = (p) => call('fs_read_b64', { path: p }, p);
export const readBytes = async (p) => b64ToBytes(await readB64(p));
export const writeText = (p, content) => call('fs_write_text', { path: p, content }, p);
export const writeB64 = (p, data) => call('fs_write_b64', { path: p, data }, p);
export const writeBytes = (p, bytes) => writeB64(p, bytesToB64(bytes));
export const exists = (p) => invoke('fs_exists', { path: p });
export const stat = (p) => invoke('fs_stat', { path: p });
export const list = (dir) => call('fs_list', { dir }, dir);
export const mkdir = (p) => call('fs_mkdir', { path: p }, p);
export const rename = (from, to) => call('fs_rename', { from, to }, from);
export const copy = (from, to) => call('fs_copy', { from, to }, from);
export const remove = (p) => call('fs_remove', { path: p }, p);
export const trash = (p) => invoke('fs_trash', { path: p });
