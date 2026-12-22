import { signal } from '@angular/core';

// Une passkey ne marche que sur le domaine où elle a été créée. Ce domaine doit être le même que
// « Relying Party ID » dans Supabase (Authentication > Passkeys). Le changer rend inutilisables
// les passkeys existantes : chacun devra en recréer une.
export const PASSKEY_DOMAIN = 'christmaslist.netlify.app';

// Appareil compatible, et site ouvert à la bonne adresse (ou en local)
export function passkeyAvailable(hostname = location.hostname): boolean {
  return 'PublicKeyCredential' in window && [PASSKEY_DOMAIN, 'localhost'].includes(hostname);
}

// Le mot « passkey » parle peu : on nomme ce que la personne utilise vraiment. Le navigateur ne le
// dit pas, on le devine d'après le système (un Mac sans Touch ID demande en fait son mot de passe).
export function unlockMethod(ua = navigator.userAgent, touchPoints = navigator.maxTouchPoints): string {
  if (/iPhone|iPod/.test(ua)) return 'Face ID';
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1)) return 'Face ID ou Touch ID'; // iPad récent : se dit Mac
  if (/Macintosh/.test(ua)) return 'Touch ID';
  if (/Windows/.test(ua)) return 'Windows Hello';
  if (/Android/.test(ua)) return 'ton empreinte';
  return 'le code de ton appareil';
}

export const UNLOCK = unlockMethod();

// Icône à côté du nom : visage (Face ID, Windows Hello), empreinte (Touch ID, Android), sinon cadenas
export type UnlockIcon = 'face' | 'fingerprint' | 'lock';
export function unlockIcon(method = UNLOCK): UnlockIcon {
  if (method.startsWith('Face ID') || method === 'Windows Hello') return 'face';
  if (method === 'Touch ID' || method === 'ton empreinte') return 'fingerprint';
  return 'lock';
}
const UNLOCK_CAPITALIZED = UNLOCK[0].toUpperCase() + UNLOCK.slice(1);
export const UNLOCK_READY = `C’est prêt : la prochaine fois, ${UNLOCK} suffira 🔑`;

// Un navigateur ne dit pas si une passkey existe : on retient qu'elle a servi sur cet appareil
const DEVICE_KEY = 'passkey';

function readDevice(): boolean {
  try {
    return localStorage.getItem(DEVICE_KEY) === '1';
  } catch {
    return false;
  }
}

// Signal partagé : le bandeau d'accueil disparaît dès qu'une passkey est créée, d'où qu'elle vienne
export const passkeyOnDevice = signal(readDevice());

export function deviceHasPasskey(): boolean {
  return passkeyOnDevice();
}

export function rememberPasskey(known: boolean) {
  passkeyOnDevice.set(known);
  try {
    if (known) localStorage.setItem(DEVICE_KEY, '1');
    else localStorage.removeItem(DEVICE_KEY);
  } catch {}
}

// Message à afficher, ou null si la personne a simplement fermé la fenêtre
export function passkeyError(err: any): string | null {
  if (err?.name === 'NotAllowedError' || err?.cause?.name === 'NotAllowedError') return null;
  switch (err?.code) {
    case 'ERROR_CEREMONY_ABORTED':
      return null;
    case 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED':
    case 'webauthn_credential_exists':
      return 'Cet appareil est déjà prêt pour ton compte';
    case 'webauthn_credential_not_found':
      return "Cet appareil n'est plus reconnu : connecte-toi avec Google ou un code";
    case 'webauthn_challenge_expired':
    case 'webauthn_challenge_not_found':
      return 'Trop de temps écoulé, réessaie';
    case 'too_many_passkeys':
      return "Trop d'appareils enregistrés : retires-en un avant";
    case 'captcha_failed':
      return 'La vérification anti-robot a échoué, réessaie';
    default:
      return `${UNLOCK_CAPITALIZED} ne marche pas pour le moment`;
  }
}
