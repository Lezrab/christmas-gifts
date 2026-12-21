import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { euros, iOwe, myCost, owedToMe, Purchase } from '../models/purchase/purchase';
import { Supabase } from '../services/supabase';
import { Toast } from '../services/toast';

interface PurchaseGroup {
  title: string;
  items: Purchase[];
  total: number;
  unknown: number; // Cadeaux au montant inconnu, donc absents du total
}

const sum = (items: Purchase[], amount: (p: Purchase) => number | null) =>
  items.reduce((total, p) => total + (amount(p) ?? 0), 0);

// Mes achats : toutes les listes confondues, avec ce que ça me coûte
@Component({
  selector: 'app-purchases',
  standalone: true,
  templateUrl: './purchases.html',
  styleUrl: './purchases.css',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [RouterLink],
})
export class PurchasesComponent implements OnInit {
  private supabaseSvc = inject(Supabase);
  private toastSvc = inject(Toast);

  purchases = signal<Purchase[]>([]);
  isLoading = signal(true);
  hasError = signal(false);

  readonly owedToMeTotal = computed(() => sum(this.purchases(), owedToMe));
  readonly iOweTotal = computed(() => sum(this.purchases(), iOwe));

  // Ce qui reste à acheter d'abord, puis les achats par année
  readonly groups = computed<PurchaseGroup[]>(() => {
    const byTitle = new Map<string, Purchase[]>();
    const add = (title: string, p: Purchase) =>
      byTitle.set(title, [...(byTitle.get(title) ?? []), p]);

    for (const p of this.purchases()) if (!p.is_purchased) add('Pas encore acheté', p);
    for (const p of this.purchases()) {
      if (!p.is_purchased) continue;
      add(p.purchased_at ? `Acheté en ${new Date(p.purchased_at).getFullYear()}` : 'Acheté', p);
    }
    return [...byTitle].map(([title, items]) => ({
      title,
      items,
      total: sum(items, myCost),
      unknown: items.filter((p) => myCost(p) === null).length,
    }));
  });

  protected readonly myCost = myCost;
  protected readonly iOwe = iOwe;
  protected readonly owedToMe = owedToMe;
  protected readonly euros = euros;

  async ngOnInit() {
    try {
      this.purchases.set(await this.supabaseSvc.getMyPurchases());
    } catch (err) {
      console.error(err);
      this.hasError.set(true);
      this.toastSvc.show('Impossible de charger tes achats', 'error');
    } finally {
      this.isLoading.set(false);
    }
  }
}
