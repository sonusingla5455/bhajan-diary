import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { ToastService } from './toast.service';

export interface AuthSession {
  token: string;
  user: { username: string; displayName?: string; role: string };
}

const AUTH_KEY = 'bhajan_editor_session_v1';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly toast = inject(ToastService);

  private readonly session = signal<AuthSession | null>(this.readSession());
  readonly isLoggedIn = computed(() => !!this.session()?.user?.username);
  readonly username = computed(() => this.session()?.user?.displayName || this.session()?.user?.username || '');
  readonly token = computed(() => this.session()?.token || '');

  private readSession(): AuthSession | null {
    try {
      const raw = localStorage.getItem(AUTH_KEY);
      return raw ? (JSON.parse(raw) as AuthSession) : null;
    } catch {
      return null;
    }
  }

  async login(username: string, password: string): Promise<void> {
    if (!environment.apiBaseUrl) {
      throw new Error('Backend API URL is not configured in environment.prod.ts.');
    }
    const res = await firstValueFrom(
      this.http.post<{ ok: boolean; token: string; user: AuthSession['user'] }>(
        `${environment.apiBaseUrl}/auth/login`,
        { username, password }
      )
    );
    const s: AuthSession = { token: res.token, user: res.user };
    this.session.set(s);
    localStorage.setItem(AUTH_KEY, JSON.stringify(s));
    this.toast.show(`✓ Logged in as ${res.user.displayName || res.user.username}`);
  }

  async signup(username: string, password: string, displayName = ''): Promise<void> {
    if (!environment.apiBaseUrl) {
      throw new Error('Backend API URL is not configured in environment.prod.ts.');
    }
    const res = await firstValueFrom(
      this.http.post<{ ok: boolean; token: string; user: AuthSession['user'] }>(
        `${environment.apiBaseUrl}/auth/signup`,
        { username, password, displayName }
      )
    );
    const s: AuthSession = { token: res.token, user: res.user };
    this.session.set(s);
    localStorage.setItem(AUTH_KEY, JSON.stringify(s));
    this.toast.show(`✓ Account created! Welcome ${res.user.displayName || res.user.username}`);
  }

  logout(): void {
    this.session.set(null);
    localStorage.removeItem(AUTH_KEY);
    this.toast.show('Logged out (read-only mode)');
  }
}
