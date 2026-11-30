import { Component, inject, OnInit, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Auth } from '../services/auth';
import { Supabase } from '../services/supabase';
import { Toast } from '../services/toast';
import { Member } from '../models/member/member';

@Component({
  selector: 'app-choose-profile',
  standalone: true,
  templateUrl: './choose-profile.html',
})
export class ChooseProfileComponent implements OnInit {
  protected auth = inject(Auth);
  private supabaseSvc = inject(Supabase);
  private router = inject(Router);
  private toastSvc = inject(Toast);

  profiles = signal<Member[]>([]);
  isLoading = signal(true);
  isClaiming = signal(false);

  async ngOnInit() {
    try {
      this.profiles.set(await this.supabaseSvc.getUnclaimedProfiles());
    } catch (err) {
      console.error(err);
      this.toastSvc.show('Erreur lors du chargement des profils', 'error');
    } finally {
      this.isLoading.set(false);
    }
  }

  async choose(member: Member) {
    if (this.isClaiming()) return;
    if (!confirm(`Tu es bien ${member.name} ? Ce choix ne pourra être modifié que par l'admin.`)) {
      return;
    }

    this.isClaiming.set(true);
    try {
      await this.supabaseSvc.claimProfile(member.id);
      await this.auth.refresh();
      this.toastSvc.show(`Bienvenue ${member.name} !`);
      await this.router.navigate(['/']);
    } catch (err: any) {
      console.error(err);
      this.toastSvc.show(err?.message ?? 'Impossible de choisir ce profil', 'error');
      // Le profil a peut-être été pris entre-temps : on recharge la liste
      this.profiles.set(await this.supabaseSvc.getUnclaimedProfiles().catch(() => []));
    } finally {
      this.isClaiming.set(false);
    }
  }

  async signOut() {
    await this.auth.signOut();
    this.router.navigate(['/login']);
  }
}
