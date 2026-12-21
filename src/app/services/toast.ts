import { Injectable, signal } from '@angular/core';

export interface ToastAction {
  label: string;
  run: () => void | Promise<void>;
}

export interface ToastMessage {
  id: number;
  text: string;
  type: 'success' | 'error';
  action?: ToastAction;
}

@Injectable({
  providedIn: 'root',
})
export class Toast {
  messages = signal<ToastMessage[]>([]);
  private nextId = 0;

  // Avec une action (ex : « Annuler »), le toast reste un peu plus longtemps
  show(text: string, type: ToastMessage['type'] = 'success', action?: ToastAction) {
    const id = this.nextId++;
    this.messages.update((current) => [...current, { id, text, type, action }]);
    setTimeout(() => this.dismiss(id), action ? 6000 : 3500);
  }

  dismiss(id: number) {
    this.messages.update((current) => current.filter((m) => m.id !== id));
  }

  async runAction(id: number) {
    const toast = this.messages().find((m) => m.id === id);
    this.dismiss(id);
    await toast?.action?.run();
  }
}
