import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { BhajanService } from '../../services/bhajan.service';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { Bhajan } from '../../models/bhajan.model';
import { getAntaraKeys } from '../../utils/transliterate';

@Component({
  selector: 'app-bhajan-list',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <div class="search-box">
      <span class="search-icon">🔍</span>
      <input
        type="search"
        [ngModel]="search()"
        (ngModelChange)="search.set($event)"
        placeholder="Search bhajan (Hindi / English / Lyrics / Tarz)..."
      />
      <button *ngIf="search()" type="button" class="search-clear" aria-label="Clear search" (click)="search.set('')">✕</button>
    </div>

    <div class="filter-row">
      <select [ngModel]="categoryFilter()" (ngModelChange)="categoryFilter.set($event)" aria-label="Filter by category">
        <option value="">सभी श्रेणियाँ</option>
        <option *ngFor="let c of categories()" [value]="c">{{ c }}</option>
      </select>
      <select [ngModel]="singerFilter()" (ngModelChange)="singerFilter.set($event)" aria-label="Filter by singer">
        <option value="">सभी गायक</option>
        <option *ngFor="let s of singers()" [value]="s">{{ s }}</option>
      </select>
    </div>

    <div class="card">
      <div class="list-header">
        <h2>{{ favoritesOnly() ? '⭐ Favourite भजन' : '📖 मेरे भजन' }} ({{ filtered().length }})</h2>
        <div class="list-meta-right">
          <span class="sync-pill" [ngClass]="svc.syncState()">{{ svc.syncLabel() }}</span>
          <button type="button" class="secondary btn-mini" (click)="svc.refresh()">↻ Sync</button>
        </div>
      </div>

      <div *ngIf="hasActiveFilter()" class="filter-chip-bar">
        <button type="button" class="secondary btn-mini" (click)="clearFilters()">✕ Filter हटाएँ</button>
      </div>

      <div *ngIf="!filtered().length && svc.syncState() === 'syncing'" class="empty-state">
        <span class="empty-emoji">⏳</span>भजन load हो रहे हैं...
      </div>

      <div *ngIf="!filtered().length && svc.syncState() !== 'syncing'" class="empty-state">
        <span class="empty-emoji">{{ svc.bhajans().length ? '🔍' : '🎵' }}</span>
        {{ svc.bhajans().length ? 'कोई भजन नहीं मिला।' : 'अभी कोई भजन नहीं है। नीचे ＋ नया भजन दबाएँ।' }}
        <div *ngIf="hasActiveFilter()" style="margin-top:8px">
          <button type="button" class="secondary btn-mini" (click)="clearFilters()">सभी भजन देखें</button>
        </div>
      </div>

      <div *ngFor="let x of filtered(); trackBy: trackById" class="item" (click)="openBhajan(x.id)">
        <div class="item-main">
          <h3>{{ x.title }}</h3>
          <div *ngIf="x.titleEnglish" class="item-eng">{{ x.titleEnglish }}</div>
          <div class="item-tags">
            <span class="tag">{{ x.category || 'बिना श्रेणी' }}</span>
            <span *ngIf="x.scale" class="tag scale">🎼 {{ x.scale }}{{ x.scaleType ? ' ' + x.scaleType : '' }}</span>
            <span *ngIf="x.bpm" class="tag bpm">BPM {{ x.bpm }}</span>
            <span *ngIf="x.singer" class="tag singer">🎤 {{ x.singer }}</span>
          </div>
        </div>
        <div class="item-right" (click)="$event.stopPropagation()">
          <button type="button" class="icon-btn" [class.fav-on]="x.favorite" (click)="svc.toggleFav(x.id)" aria-label="Favourite">
            {{ x.favorite ? '★' : '☆' }}
          </button>
          <button type="button" class="icon-btn" [class.today-on]="svc.isInToday(x.id)" (click)="toggleToday(x.id)" aria-label="Today List">
            {{ svc.isInToday(x.id) ? '🗓️' : '📋' }}
          </button>
          <span class="chevron">›</span>
        </div>
      </div>

      <div class="utility-bar">
        <button type="button" class="secondary btn-mini" (click)="svc.exportJson()">⬇ Backup JSON</button>
        <button *ngIf="auth.isLoggedIn()" type="button" class="secondary btn-mini" (click)="fileInput.click()">⬆ Restore JSON</button>
        <input #fileInput type="file" accept="application/json" class="hidden" (change)="onImport($event)" />
      </div>
    </div>
  `,
})
export class BhajanListComponent {
  readonly svc = inject(BhajanService);
  readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly favoritesOnly = signal(false);
  readonly search = signal('');
  readonly categoryFilter = signal('');
  readonly singerFilter = signal('');

  constructor() {
    this.route.data.subscribe((d) => {
      this.favoritesOnly.set(!!d['favoritesOnly']);
      this.clearFilters();
    });
  }

  readonly categories = computed(() => {
    const set = new Set<string>();
    this.svc.bhajans().forEach((b) =>
      String(b.category || '').split(',').map((v) => v.trim()).filter(Boolean).forEach((v) => set.add(v))
    );
    return [...set].sort((a, b) => a.localeCompare(b, 'hi'));
  });

  readonly singers = computed(() => {
    const set = new Set<string>();
    this.svc.bhajans().forEach((b) => {
      const s = String(b.singer || '').trim();
      if (s) set.add(s);
    });
    return [...set].sort((a, b) => a.localeCompare(b, 'hi'));
  });

  readonly hasActiveFilter = computed(
    () => !!(this.search().trim() || this.categoryFilter() || this.singerFilter())
  );

  readonly filtered = computed(() => {
    const q = this.search().toLowerCase().trim();
    const cat = this.categoryFilter();
    const singer = this.singerFilter();
    const favOnly = this.favoritesOnly();

    return this.svc.bhajans().filter((x) => {
      if (favOnly && !x.favorite) return false;
      if (cat && !String(x.category || '').split(',').map((v) => v.trim()).includes(cat)) return false;
      if (singer && String(x.singer || '') !== singer) return false;
      if (!q) return true;
      const antaras = getAntaraKeys(x).map((k) => String(x[k] || ''));
      const hay = [
        x.title, x.titleEnglish, x.category, x.categoryEnglish,
        x.singer, x.singerEnglish, x.tarz, x.raag, x.taal, x.scale,
        x.sthayi, ...antaras,
      ].join(' ').toLowerCase();
      return hay.includes(q);
    });
  });

  trackById(_i: number, b: Bhajan): string { return b.id; }

  clearFilters(): void {
    this.search.set('');
    this.categoryFilter.set('');
    this.singerFilter.set('');
  }

  openBhajan(id: string): void {
    void this.router.navigate(['/bhajan', id]);
  }

  toggleToday(id: string): void {
    if (this.svc.isInToday(id)) this.svc.removeFromToday(id);
    else this.svc.addToToday(id);
  }

  onImport(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result || ''));
        if (!Array.isArray(data)) throw new Error('Invalid');
        if (confirm(`${data.length} भजन restore करें?`)) {
          this.svc.importJson(data as Bhajan[]);
        }
      } catch {
        this.toast.show('Invalid backup JSON file');
      }
    };
    reader.readAsText(file);
    input.value = '';
  }
}
