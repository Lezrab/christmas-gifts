import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { GiftEvent, GiftEventAction } from '../models/gift/gift';
import { Supabase } from '../services/supabase';
import { Toast } from '../services/toast';

// Historique des actions sur les cadeaux (admin) : qui a acheté, réservé, supprimé... et quand
@Component({
  selector: 'app-history',
  standalone: true,
  templateUrl: './history.html',
  styleUrl: './history.css',
  imports: [FormsModule],
})
export class HistoryComponent implements OnInit {
  private supabaseSvc = inject(Supabase);
  private router = inject(Router);
  private toastSvc = inject(Toast);

  events = signal<GiftEvent[]>([]);
  isLoading = signal(true);
  memberFilter = signal('');
  actionFilter = signal<'' | GiftEventAction>('');

  // Partial : une action ajoutée côté base plus tard s'affiche quand même (nom brut)
  readonly actionLabels: Partial<Record<string, string>> = {
    created: '➕ a ajouté',
    edited: '✏️ a modifié',
    purchased: '🛍️ a marqué comme acheté',
    unpurchased: '↩️ a retiré « acheté » de',
    reserved: '🎁 a réservé',
    unreserved: '🔓 a libéré',
    deleted: '🗑️ a mis à la corbeille',
    restored: '♻️ a restauré',
    permanently_deleted: '❌ a supprimé définitivement',
  };
  readonly actions: GiftEventAction[] = [
    'created',
    'edited',
    'purchased',
    'unpurchased',
    'reserved',
    'unreserved',
    'deleted',
    'restored',
    'permanently_deleted',
  ];

  readonly members = computed(() =>
    [...new Set(this.events().map((e) => e.member_name).filter((n): n is string => !!n))].sort(),
  );

  readonly filteredEvents = computed(() => {
    const member = this.memberFilter();
    const action = this.actionFilter();
    return this.events().filter(
      (e) => (!member || e.member_name === member) && (!action || e.action === action),
    );
  });

  async ngOnInit() {
    try {
      this.events.set(await this.supabaseSvc.getGiftEvents(500));
    } catch (err) {
      console.error(err);
      this.toastSvc.show("Erreur lors du chargement de l'historique", 'error');
    } finally {
      this.isLoading.set(false);
    }
  }

  formatDate(dateString: string): string {
    return new Intl.DateTimeFormat('fr-FR', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(dateString));
  }

  openList(event: GiftEvent) {
    if (event.member_id) this.router.navigate(['/list', event.member_id]);
  }

  goBack() {
    this.router.navigate(['/']);
  }
}
