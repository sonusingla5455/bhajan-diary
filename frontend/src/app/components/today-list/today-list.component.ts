import { Component, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { BhajanService } from '../../services/bhajan.service';
import { ToastService } from '../../services/toast.service';
import { Bhajan } from '../../models/bhajan.model';

@Component({
  selector: 'app-today-list',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="card">
      <div class="page-toolbar">
        <button type="button" class="secondary" aria-label="Back" (click)="goHome()">←</button>
        <h2>📋 आज की भजन List</h2>
        <button type="button" class="secondary btn-mini" (click)="share()">📤 Share</button>
      </div>
      <div class="small" style="margin-bottom:10px">आज के कीर्तन / जागरण के भजन क्रम में (↑ ↓ से क्रम बदलें)</div>

      <div *ngIf="!items().length" class="empty-state">
        <span class="empty-emoji">📋</span>आज की List अभी खाली है। किसी भजन पर 📋 दबाकर जोड़ें।
      </div>

      <div *ngFor="let x of items(); let i = index; trackBy: trackById" class="today-card-item">
        <div class="today-item-top" (click)="open(x.id)">
          <span class="today-num">{{ i + 1 }}</span>
          <div class="item-main">
            <h3 style="margin:0;font-size:16px;color:var(--navy)">{{ x.title }}</h3>
            <div *ngIf="x.titleEnglish" class="item-eng">{{ x.titleEnglish }}</div>
            <div class="item-tags">
              <span class="tag">{{ x.category || 'बिना श्रेणी' }}</span>
              <span *ngIf="x.scale" class="tag scale">🎼 {{ x.scale }}{{ x.scaleType ? ' ' + x.scaleType : '' }}</span>
              <span *ngIf="x.bpm" class="tag bpm">BPM {{ x.bpm }}</span>
            </div>
          </div>
          <span class="chevron">›</span>
        </div>
        <div class="today-actions">
          <button type="button" class="secondary" [disabled]="i === 0" (click)="svc.moveToday(x.id, -1)" title="ऊपर">↑</button>
          <button type="button" class="secondary" [disabled]="i === items().length - 1" (click)="svc.moveToday(x.id, 1)" title="नीचे">↓</button>
          <button type="button" [class.secondary]="!x.favorite" (click)="svc.toggleFav(x.id)" title="Favourite">
            {{ x.favorite ? '⭐' : '☆' }}
          </button>
          <button type="button" class="danger" (click)="svc.removeFromToday(x.id)" title="Remove">✕</button>
        </div>
      </div>

      <button *ngIf="items().length" type="button" class="danger" style="margin-top:8px" (click)="clearAll()">
        🗑️ आज की List खाली करें
      </button>
    </div>
  `,
})
export class TodayListComponent {
  readonly svc = inject(BhajanService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  readonly items = computed<Bhajan[]>(() =>
    this.svc.todayIds()
      .map((id) => this.svc.getById(id))
      .filter((b): b is Bhajan => !!b)
  );

  trackById(_i: number, b: Bhajan): string { return b.id; }
  goHome(): void { void this.router.navigate(['/']); }
  open(id: string): void { void this.router.navigate(['/bhajan', id]); }

  clearAll(): void {
    if (confirm('आज की पूरी List खाली करें?')) this.svc.clearToday();
  }

  share(): void {
    const arr = this.items();
    if (!arr.length) { this.toast.show('Today List खाली है'); return; }
    const lines = ['📋 आज की भजन List', ''];
    arr.forEach((x, i) => {
      const extra: string[] = [];
      if (x.scale) extra.push(x.scale + (x.scaleType ? ' ' + x.scaleType : ''));
      if (x.bpm) extra.push('BPM ' + x.bpm);
      lines.push(`${i + 1}. ${x.title}${extra.length ? ' (' + extra.join(', ') + ')' : ''}`);
    });
    this.svc.copyText(lines.join('\n'), '✓ Today List copy हो गई!');
  }
}
