import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <div style="max-width:420px;margin:28px auto;background:var(--surface);border:1px solid var(--border-strong);border-radius:16px;padding:24px 22px">
      <h2 style="margin:0 0 6px;font-size:24px;font-weight:800">🔐 Editor Login</h2>
      <p style="margin:0 0 16px;font-size:13px;color:var(--text-sub)">
        All bhajans are public to read. Sign in to add, edit, or delete bhajans.
      </p>

      <form (ngSubmit)="submit()">
        <label for="u">Username</label>
        <input id="u" name="username" [(ngModel)]="username" autocomplete="username" placeholder="Enter username" required />

        <label for="p">Password</label>
        <input id="p" name="password" type="password" [(ngModel)]="password" autocomplete="current-password" placeholder="Enter password" required />

        <div *ngIf="error()" style="margin-top:12px;padding:9px 12px;border-radius:9px;background:var(--red-soft);color:var(--red);font-size:13px;font-weight:600">
          {{ error() }}
        </div>

        <div style="display:grid;grid-template-columns:1fr 1.5fr;gap:8px;margin-top:18px">
          <button type="button" class="secondary" (click)="cancel()">Cancel</button>
          <button type="submit" [disabled]="loading()">{{ loading() ? 'Signing in…' : 'Sign In' }}</button>
        </div>
      </form>

      <div style="margin-top:16px;text-align:center;font-size:13px;color:var(--text-sub)">
        New here? <a routerLink="/signup" style="color:var(--green-bright);font-weight:700;text-decoration:none">Create an account</a>
      </div>
    </div>
  `,
})
export class LoginComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  username = '';
  password = '';
  readonly loading = signal(false);
  readonly error = signal('');

  async submit(): Promise<void> {
    this.error.set('');
    this.loading.set(true);
    try {
      await this.auth.login(this.username.trim(), this.password);
      const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl') || '/';
      void this.router.navigateByUrl(returnUrl);
    } catch (err: unknown) {
      const msg =
        (err as { error?: { error?: string }; message?: string })?.error?.error ||
        (err as { message?: string })?.message ||
        'Invalid username or password';
      this.error.set(msg);
    } finally {
      this.loading.set(false);
    }
  }

  cancel(): void { void this.router.navigate(['/']); }
}
