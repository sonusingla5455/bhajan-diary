import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-signup',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <div style="max-width:420px;margin:28px auto;background:var(--surface);border:1px solid var(--border-strong);border-radius:16px;padding:24px 22px">
      <h2 style="margin:0 0 6px;font-size:24px;font-weight:800">✨ Create Account</h2>
      <p style="margin:0 0 16px;font-size:13px;color:var(--text-sub)">
        Sign up to add, edit, and organize bhajans in MongoDB Atlas.
      </p>

      <form (ngSubmit)="submit()">
        <label for="su-name">Display Name</label>
        <input id="su-name" name="displayName" [(ngModel)]="displayName" autocomplete="name" placeholder="Your name (optional)" />

        <label for="su-user">Username <span class="required">*</span></label>
        <input id="su-user" name="username" [(ngModel)]="username" autocomplete="username" placeholder="3-30 chars (a-z, 0-9, ., _, -)" required />

        <label for="su-pass">Password <span class="required">*</span></label>
        <input id="su-pass" name="password" type="password" [(ngModel)]="password" autocomplete="new-password" placeholder="At least 6 characters" required />

        <label for="su-confirm">Confirm Password <span class="required">*</span></label>
        <input id="su-confirm" name="confirmPassword" type="password" [(ngModel)]="confirmPassword" autocomplete="new-password" placeholder="Re-enter password" required />

        <div *ngIf="error()" style="margin-top:12px;padding:9px 12px;border-radius:9px;background:var(--red-soft);color:var(--red);font-size:13px;font-weight:600">
          {{ error() }}
        </div>

        <div style="display:grid;grid-template-columns:1fr 1.5fr;gap:8px;margin-top:18px">
          <button type="button" class="secondary" (click)="cancel()">Cancel</button>
          <button type="submit" [disabled]="loading()">{{ loading() ? 'Creating…' : 'Sign Up' }}</button>
        </div>
      </form>

      <div style="margin-top:16px;text-align:center;font-size:13px;color:var(--text-sub)">
        Already have an account? <a routerLink="/login" style="color:var(--green-bright);font-weight:700;text-decoration:none">Sign In</a>
      </div>
    </div>
  `,
})
export class SignupComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  displayName = '';
  username = '';
  password = '';
  confirmPassword = '';
  readonly loading = signal(false);
  readonly error = signal('');

  async submit(): Promise<void> {
    this.error.set('');
    const u = this.username.trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,30}$/.test(u)) {
      this.error.set('Username must be 3-30 characters (letters, numbers, ., _, -)');
      return;
    }
    if (this.password.length < 6) {
      this.error.set('Password must be at least 6 characters');
      return;
    }
    if (this.password !== this.confirmPassword) {
      this.error.set('Passwords do not match');
      return;
    }
    this.loading.set(true);
    try {
      await this.auth.signup(u, this.password, this.displayName.trim());
      void this.router.navigate(['/']);
    } catch (err: unknown) {
      const msg =
        (err as { error?: { error?: string }; message?: string })?.error?.error ||
        (err as { message?: string })?.message ||
        'Signup failed';
      this.error.set(msg);
    } finally {
      this.loading.set(false);
    }
  }

  cancel(): void { void this.router.navigate(['/']); }
}
