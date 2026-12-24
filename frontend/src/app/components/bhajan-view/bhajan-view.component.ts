import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { BhajanService } from '../../services/bhajan.service';
import { AuthService } from '../../services/auth.service';
import { getAntaraKeys, safeHttpUrl, scaleEnglish, scaleHindi } from '../../utils/transliterate';
import { Bhajan } from '../../models/bhajan.model';

@Component({
  selector: 'app-bhajan-view',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="card" *ngIf="bhajan() as x; else missing">
      <div class="font-controls" aria-label="Lyrics font size">
        <button type="button" class="secondary" (click)="svc.changeFont(-1)">A−</button>
        <span class="font-size-label">{{ svc.fontPercent() }}%</span>
        <button type="button" class="secondary" (click)="svc.changeFont(1)">A+</button>
        <button type="button" class="secondary" (click)="svc.resetFont()">Reset</button>
      </div>

      <div class="page-toolbar">
        <button type="button" class="secondary" aria-label="Back" (click)="goHome()">←</button>
        <h2>भजन विवरण</h2>
        <button *ngIf="auth.isLoggedIn()" type="button" (click)="edit(x.id)">✏️ Edit</button>
        <button *ngIf="!auth.isLoggedIn()" type="button" class="secondary" (click)="goLogin()">🔐 Login</button>
      </div>

      <h2 class="view-title">{{ x.title }}</h2>
      <div *ngIf="x.titleEnglish" class="view-eng">{{ x.titleEnglish }}</div>

      <div class="view-meta-grid">
        <div class="meta-pill">
          <b>श्रेणी / Category</b>
          {{ x.category || '—' }}{{ x.categoryEnglish ? ' / ' + x.categoryEnglish : '' }}
        </div>
        <div class="meta-pill">
          <b>सुर / Scale</b>
          {{ x.scale ? x.scale + (x.scaleType ? ' ' + x.scaleType : '') : '—' }}
          <span *ngIf="x.scale"> ({{ x.scaleIdentity || scaleHi(x.scale) }} / {{ scaleEn(x.scale) }})</span>
        </div>
        <div *ngIf="x.bpm" class="meta-pill"><b>BPM</b>{{ x.bpm }}</div>
        <div *ngIf="x.singer" class="meta-pill">
          <b>गायक / Singer</b>{{ x.singer }}{{ x.singerEnglish ? ' / ' + x.singerEnglish : '' }}
        </div>
        <div *ngIf="x.raag" class="meta-pill"><b>राग / Raag</b>{{ x.raag }}</div>
        <div *ngIf="x.taal" class="meta-pill"><b>ताल / Taal</b>{{ x.taal }}</div>
        <div *ngIf="x.tarz" class="meta-pill full"><b>🎵 तर्ज / Tarz</b>{{ x.tarz }}</div>
      </div>

      <div class="view-actions">
        <button type="button" [class.secondary]="!x.favorite" (click)="svc.toggleFav(x.id)">
          {{ x.favorite ? '⭐ Favourite' : '☆ Favourite' }}
        </button>
        <button
          type="button"
          [class.success]="svc.isInToday(x.id)"
          [class.secondary]="!svc.isInToday(x.id)"
          (click)="toggleToday(x.id)"
        >
          {{ svc.isInToday(x.id) ? '🗓️ Today में है' : '📋 Today में जोड़ें' }}
        </button>
        <button type="button" class="secondary" (click)="svc.copyLyrics(x)">📄 Copy Lyrics</button>
        <button *ngIf="auth.isLoggedIn()" type="button" class="danger" (click)="remove(x)">🗑️ Delete</button>
      </div>

      <ng-container *ngIf="x.sthayi">
        <div class="section-title">🎵 स्थायी</div>
        <div class="lyrics-box" [style.font-size.px]="lyricsPx()">{{ x.sthayi }}</div>
      </ng-container>

      <ng-container *ngFor="let a of antaras()">
        <div class="section-title">🎵 अंतरा {{ a.num }}</div>
        <div class="lyrics-box" [style.font-size.px]="lyricsPx()">{{ a.text }}</div>
      </ng-container>

      <div *ngIf="references().length" class="reference-box">
        <div class="reference-title">🔗 Reference Bhajan</div>
        <button *ngFor="let r of references()" type="button" class="reference-link" (click)="openRef(r.id)">
          <span>🎵 {{ r.title }}</span><span>›</span>
        </button>
      </div>

      <a *ngIf="youtubeUrl() as yt" class="youtube-btn" [href]="yt" target="_blank" rel="noopener noreferrer">
        ▶️ YouTube पर भजन खोलें
      </a>
    </div>

    <ng-template #missing>
      <div class="card empty-state">
        <span class="empty-emoji">🔍</span>
        भजन नहीं मिला।
        <div style="margin-top:10px">
          <button type="button" class="secondary btn-mini" (click)="goHome()">← Home वापस जाएँ</button>
        </div>
      </div>
    </ng-template>
  `,
})
export class BhajanViewComponent {
  readonly svc = inject(BhajanService);
  readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly id = signal('');

  constructor() {
    this.route.paramMap.subscribe((pm) => this.id.set(pm.get('id') || ''));
  }

  readonly bhajan = computed(() => this.svc.getById(this.id()));
  readonly lyricsPx = computed(() => (17 * this.svc.fontPercent()) / 100);

  readonly antaras = computed(() => {
    const b = this.bhajan();
    if (!b) return [];
    return getAntaraKeys(b).map((k) => ({ num: k.slice(6), text: String(b[k] || '') }));
  });

  readonly references = computed<Bhajan[]>(() => {
    const b = this.bhajan();
    if (!b) return [];
    return [b.reference1Id, b.reference2Id, b.reference3Id, b.reference4Id, b.reference5Id]
      .map((id) => String(id || '').trim())
      .filter(Boolean)
      .map((id) => this.svc.getById(id))
      .filter((r): r is Bhajan => !!r);
  });

  readonly youtubeUrl = computed(() => safeHttpUrl(this.bhajan()?.youtube || ''));

  scaleEn = scaleEnglish;
  scaleHi = scaleHindi;

  goHome(): void { void this.router.navigate(['/']); }
  goLogin(): void { void this.router.navigate(['/login'], { queryParams: { returnUrl: this.router.url } }); }
  edit(id: string): void { void this.router.navigate(['/edit', id]); }
  openRef(id: string): void { void this.router.navigate(['/bhajan', id]); }

  toggleToday(id: string): void {
    if (this.svc.isInToday(id)) this.svc.removeFromToday(id);
    else this.svc.addToToday(id);
  }

  remove(b: Bhajan): void {
    if (!confirm(`"${b.title}" को delete करना है?`)) return;
    this.svc.deleteBhajan(b.id);
    void this.router.navigate(['/']);
  }
}
