import { signal } from '@angular/core';

// Une passkey ne marche que sur le domaine où elle a été créée. Ce domaine doit être le même que
// « Relying Party ID » dans Supabase (Authentication > Passkeys). Le changer rend inutilisables
// les passkeys existantes : chacun devra en recréer une.
export const PASSKEY_DOMAIN = 'christmaslist.netlify.app';

// Appareil compatible, et site ouvert à la bonne adresse (ou en local)
export function passkeyAvailable(hostname = location.hostname): boolean {
  return 'PublicKeyCredential' in window && [PASSKEY_DOMAIN, 'localhost'].includes(hostname);
}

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
      return 'Cet appareil a déjà une passkey pour ton compte';
    case 'webauthn_credential_not_found':
      return "Cette passkey n'est plus reconnue : connecte-toi avec Google ou un code";
    case 'webauthn_challenge_expired':
    case 'webauthn_challenge_not_found':
      return 'Trop de temps écoulé, réessaie';
    case 'too_many_passkeys':
      return 'Nombre maximum de passkeys atteint : retires-en une avant';
    case 'captcha_failed':
      return 'La vérification anti-robot a échoué, réessaie';
    default:
      return 'La passkey ne marche pas pour le moment';
  }
}
