import AsyncStorage from '@react-native-async-storage/async-storage';
import { gcm } from '@noble/ciphers/aes.js';
import { pbkdf2Async } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { Platform } from 'react-native';
import type { Planning } from './planning';

type Fichier = { v: number; maj: string; iter: number; sel: string; iv: string; data: string };

const ADRESSE = Platform.OS === 'web' ? 'planning.json' : 'https://marcoooo131.github.io/SA-IA/mon-planning/planning.json';

export async function lire<T>(cle: string): Promise<T | null> {
  try {
    const v = await AsyncStorage.getItem(cle);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}
export async function ecrire(cle: string, valeur: unknown) {
  try {
    await AsyncStorage.setItem(cle, JSON.stringify(valeur));
  } catch {
    // Stockage indisponible (navigation privée) : l'app fonctionne, sans mémoire.
  }
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function octets(b64: string): Uint8Array {
  const s = b64.replace(/=+$/, '');
  const out = new Uint8Array(Math.floor((s.length * 3) / 4));
  let tampon = 0, bits = 0, n = 0;
  for (let i = 0; i < s.length; i++) {
    tampon = ((tampon << 6) | ALPHABET.indexOf(s[i])) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[n++] = (tampon >> bits) & 255;
    }
  }
  return out;
}
const hexa = (o: Uint8Array) => Array.from(o, (x) => x.toString(16).padStart(2, '0')).join('');
const deHexa = (h: string) => new Uint8Array(h.match(/../g)!.map((x) => parseInt(x, 16)));
const ascii = (s: string) => new Uint8Array(Array.from(s, (c) => c.charCodeAt(0)));

function utf8(o: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') return new TextDecoder().decode(o);
  let h = '';
  for (let i = 0; i < o.length; i++) h += '%' + o[i].toString(16).padStart(2, '0');
  return decodeURIComponent(h);
}

export const normaliser = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');

export async function deriver(code: string, f: Fichier): Promise<string> {
  return hexa(await pbkdf2Async(sha256, ascii(normaliser(code)), ascii(f.sel), { c: f.iter, dkLen: 32 }));
}

/** Lève une erreur si la clé n'est pas la bonne (contrôle d'intégrité AES-GCM). */
export function ouvrir(f: Fichier, cle: string): Planning {
  return JSON.parse(utf8(gcm(deHexa(cle), octets(f.iv)).decrypt(octets(f.data))));
}

export async function telecharger(): Promise<Fichier> {
  const arret = new AbortController();
  const minuterie = setTimeout(() => arret.abort(), 15000);
  try {
    const r = await fetch(`${ADRESSE}?t=${Date.now()}`, { signal: arret.signal });
    if (!r.ok) throw new Error(String(r.status));
    return (await r.json()) as Fichier;
  } finally {
    clearTimeout(minuterie);
  }
}
export type { Fichier };
