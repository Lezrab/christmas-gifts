import { Component, inject, OnInit, signal, ChangeDetectionStrategy } from '@angular/core';
import { Router } from '@angular/router';
import { Auth } from '../services/auth';
import { Supabase } from '../services/supabase';
import { Toast } from '../services/toast';
import { ConfirmService } from '../services/confirm';
import { Member } from '../models/member/member';
import { ProfileClaim } from '../models/claim/claim';

// Choix du profil après l'inscription : crée une demande, qu'un admin doit valider
@Component({
  selector: 'app-choose-profile',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './choose-profile.html',
})
export class ChooseProfileComponent implements OnInit {
  protected auth = inject(Auth);
  private supabaseSvc = inject(Supabase);
  private router = inject(Router);
  private toastSvc = inject(Toast);
  private confirmSvc = inject(ConfirmService);

  profiles = signal<Member[]>([]);
  pendingClaim = signal<ProfileClaim | null>(null);
  isLoading = signal(true);
  isClaiming = signal(false);

  async ngOnInit() {
    await this.load();
  }

  private async load() {
    this.isLoading.set(true);
    try {
      const [claim, profiles] = await Promise.all([
        this.supabaseSvc.getMyPendingClaim(),
        this.supabaseSvc.getUnclaimedProfiles(),
      ]);
      this.pendingClaim.set(claim);
      this.profiles.set(profiles);

      // Demande acceptée entre-temps : le compte a maintenant un profil
      if (!claim) {
        await this.auth.refresh();
        if (this.auth.myProfile()) await this.router.navigate(['/']);
      }
    } catch (err) {
      console.error(err);
      this.toastSvc.show('Erreur lors du chargement des profils', 'error');
    } finally {
      this.isLoading.set(false);
    }
  }

  async choose(member: Member) {
    if (this.isClaiming()) return;
    const sure = await this.confirmSvc.ask(
      `Tu es bien ${member.name} ? Un admin va vérifier ta demande avant de l'accepter.`,
      'Oui, c’est moi',
    );
    if (!sure) return;

    this.isClaiming.set(true);
    try {
      await this.supabaseSvc.claimProfile(member.id);
      this.pendingClaim.set(await this.supabaseSvc.getMyPendingClaim());
      this.toastSvc.show('Demande envoyée 📬');
    } catch (err: any) {
      console.error(err);
      this.toastSvc.show(err?.message ?? 'Impossible de choisir ce profil', 'error');
      // Le profil a peut-être été pris entre-temps : on recharge la liste
      this.profiles.set(await this.supabaseSvc.getUnclaimedProfiles().catch(() => []));
    } finally {
      this.isClaiming.set(false);
    }
  }

  async cancelClaim() {
    try {
      await this.supabaseSvc.cancelMyClaim();
      this.pendingClaim.set(null);
      this.toastSvc.show('Demande annulée');
    } catch (err) {
      console.error(err);
      this.toastSvc.show("Impossible d'annuler la demande", 'error');
    }
  }

  // « Vérifier » : relance le chargement pour voir si un admin a répondu
  async checkAgain() {
    await this.load();
    if (this.pendingClaim()) this.toastSvc.show("Toujours en attente de l'admin");
  }

  async signOut() {
    await this.auth.signOut();
    this.router.navigate(['/login']);
  }
}
