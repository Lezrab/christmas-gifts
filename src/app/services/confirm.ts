import { Injectable, signal } from '@angular/core';

export interface ConfirmRequest {
  message: string;
  confirmLabel: string;
}

// Confirmation dans une fenêtre du site, à la place de window.confirm() : certains téléphones
// (navigateur intégré à une appli comme Gmail, appli installée) n'affichent jamais celle du navigateur.
// La fenêtre est affichée par App ; sans elle (tests unitaires d'un composant seul), on retombe sur confirm().
@Injectable({ providedIn: 'root' })
export class ConfirmService {
  readonly request = signal<ConfirmRequest | null>(null);
  hostReady = false;
  private resolve: ((ok: boolean) => void) | null = null;

  ask(message: string, confirmLabel = 'Confirmer'): Promise<boolean> {
    if (!this.hostReady) return Promise.resolve(window.confirm(message));
    this.resolve?.(false); // Une question à la fois : la précédente vaut « non »
    this.request.set({ message, confirmLabel });
    return new Promise((resolve) => (this.resolve = resolve));
  }

  answer(ok: boolean) {
    const resolve = this.resolve;
    this.resolve = null;
    this.request.set(null);
    resolve?.(ok);
  }
}
