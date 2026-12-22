import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { euros, iOwe, myCost, owedToMe, Purchase } from '../models/purchase/purchase';
import { Supabase } from '../services/supabase';
import { Toast } from '../services/toast';
import { revealedUntil } from '../theme';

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

  // Aujourd'hui en heure de Paris, au format des champs date (AAAA-MM-JJ), comme la base
  readonly today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
  // Dernier jour déjà révélé (le jour même à partir de 20 h)
  readonly revealedUntil = revealedUntil();
  savingReveal = signal<string | null>(null);

  // Date habituelle : Noël, sinon l'anniversaire du destinataire
  occasionName(p: Purchase): string {
    return p.reveal_on?.endsWith('-12-25') ? 'Noël' : 'son anniversaire';
  }

  longDate(date: string): string {
    return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).format(
      new Date(`${date}T12:00:00`),
    );
  }

  // Jour où le cadeau est offert (null : date habituelle) ; la base recalcule la date affichée
  async changeRevealOn(p: Purchase, date: string | null) {
    if (date === '' || (date && date < this.today)) {
      this.toastSvc.show('Choisis une date à partir d’aujourd’hui', 'error');
      this.purchases.update((list) => [...list]); // Remet la date enregistrée dans le champ
      return;
    }
    if (!p.purchase_id) return;
    this.savingReveal.set(p.gift_id);
    try {
      await this.supabaseSvc.setPurchaseRevealOn(p.purchase_id, date);
      this.purchases.set(await this.supabaseSvc.getMyPurchases());
      this.toastSvc.show(
        date ? `${p.member_name} le découvrira le ${this.longDate(date)}` : 'Date habituelle remise',
      );
    } catch (err) {
      console.error(err);
      this.toastSvc.show('La date n’a pas pu être enregistrée', 'error');
      this.purchases.update((list) => [...list]);
    } finally {
      this.savingReveal.set(null);
    }
  }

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
