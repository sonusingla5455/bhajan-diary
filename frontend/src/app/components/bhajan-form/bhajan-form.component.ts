import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { BhajanService } from '../../services/bhajan.service';
import { ToastService } from '../../services/toast.service';
import { scaleHindi, titleSimilarity, transliterateHindi } from '../../utils/transliterate';
import { Bhajan } from '../../models/bhajan.model';

@Component({
  selector: 'app-bhajan-form',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="card">
      <div class="page-toolbar">
        <button type="button" class="secondary" aria-label="Back" (click)="cancel()">←</button>
        <h2>{{ editId() ? '✏️ भजन Edit करें' : '➕ नया भजन' }}</h2>
        <button type="button" (click)="save()">💾 Save</button>
      </div>

      <label for="f-title">भजन का नाम (Hindi) <span class="required">*</span></label>
      <input
        id="f-title"
        [(ngModel)]="title"
        (ngModelChange)="onHindiTitleChange($event)"
        placeholder="जैसे: मेरे सिर पे रख दो हाथ, सांवरे"
      />

      <div *ngIf="similarMatches().length" class="title-suggestion">
        <div class="title-suggestion-head">⚠️ मिलता-जुलता भजन पहले से मौजूद है</div>
        <button
          *ngFor="let m of similarMatches()"
          type="button"
          class="title-suggestion-item"
          (click)="openBhajan(m.id)"
        >
          <span>🎵</span><span class="sug-text">{{ m.title }}</span><span>›</span>
        </button>
        <div class="field-note" style="margin:4px 0 0">यह केवल suggestion है — आप फिर भी नया भजन save कर सकते हैं।</div>
      </div>

      <label for="f-titleEng">भजन का नाम (English) <span class="required">*</span></label>
      <input
        id="f-titleEng"
        [(ngModel)]="titleEnglish"
        (ngModelChange)="englishManual = true"
        placeholder="Mere Sir Pe Rakh Do Hath, Sanware"
      />

      <label for="f-cat">भगवान / श्रेणी <span class="required">*</span></label>
      <select id="f-cat" multiple size="5" [(ngModel)]="selectedCategories">
        <option *ngFor="let c of sortedCategories()" [value]="c['Category Hindi'] || ''">
          {{ c['Category Hindi'] }}
        </option>
      </select>
      <div class="field-note">एक से अधिक Category चुन सकते हैं (Desktop पर Ctrl/Cmd दबाकर क्लिक करें)</div>
      <input class="readonly-box" readonly [value]="categoryEnglishPreview()" placeholder="Hindi Category select करने पर English दिखेगा" />

      <div class="form-section-title">📖 Lyrics / बोल</div>
      <label for="f-sthayi">स्थायी <span class="required">*</span></label>
      <textarea id="f-sthayi" [(ngModel)]="sthayi" placeholder="स्थायी यहाँ लिखें..."></textarea>

      <div *ngFor="let a of antaras; let i = index; trackBy: trackByIndex">
        <label [for]="'f-antara-' + i">अंतरा {{ i + 1 }}</label>
        <textarea [id]="'f-antara-' + i" [(ngModel)]="antaras[i]" [placeholder]="'अंतरा ' + (i + 1) + ' यहाँ लिखें...'"></textarea>
      </div>
      <button type="button" class="secondary" style="margin-top:8px" (click)="addAntara()">➕ अंतरा जोड़ें</button>

      <div class="form-section-title">🎵 संगीत जानकारी</div>
      <label for="f-tarz">तर्ज</label>
      <input id="f-tarz" [(ngModel)]="tarz" placeholder="यह भजन किस गीत / भजन की तर्ज पर है?" />

      <label for="f-yt">▶️ YouTube Link</label>
      <input id="f-yt" type="url" [(ngModel)]="youtube" placeholder="https://youtube.com/..." />

      <label for="f-singer">🎤 भजन गायक</label>
      <select id="f-singer" [(ngModel)]="singer">
        <option value="">Singer चुनें</option>
        <option *ngFor="let s of sortedSingers()" [value]="s['Singer Hindi'] || ''">
          {{ s['Singer Hindi'] }}
        </option>
      </select>
      <input class="readonly-box" readonly [value]="singerEnglishPreview()" placeholder="Hindi Singer select करने पर English दिखेगा" />

      <div class="form-grid-2">
        <div>
          <label for="f-scale">🎼 सुर / Sur</label>
          <select id="f-scale" [(ngModel)]="scaleKey">
            <option value="">सुर चुनें</option>
            <option *ngFor="let r of sortedSurs()" [value]="r['Sur / सुर'] || ''">
              {{ r['Sur / सुर'] }}
            </option>
          </select>
          <div class="field-note" *ngIf="surIdentityText()">पहचान: {{ surIdentityText() }}</div>
        </div>
        <div>
          <label for="f-scaleType">Scale Type</label>
          <select id="f-scaleType" [(ngModel)]="scaleType">
            <option value="">Major / Minor चुनें</option>
            <option value="Major">Major</option>
            <option value="Minor">Minor</option>
          </select>
        </div>
      </div>

      <div class="form-grid-2">
        <div>
          <label for="f-bpm">BPM</label>
          <input id="f-bpm" type="number" min="1" max="400" [(ngModel)]="bpm" placeholder="जैसे: 100" />
        </div>
        <div>
          <label for="f-raag">राग</label>
          <input id="f-raag" [(ngModel)]="raag" placeholder="जैसे: भैरवी" />
        </div>
      </div>

      <label for="f-taal">ताल</label>
      <input id="f-taal" [(ngModel)]="taal" placeholder="जैसे: कहरवा" />

      <div class="form-section-title">🔗 Reference Bhajan</div>
      <div class="field-note">अधिकतम 5 reference भजन चुनें • Search करके चुन सकते हैं</div>
      <div *ngFor="let idx of [0,1,2,3,4]" class="reference-picker">
        <input [(ngModel)]="refSearch[idx]" [placeholder]="'🔍 Reference ' + (idx + 1) + ' search...'" />
        <select [(ngModel)]="refs[idx]">
          <option value="">Reference Bhajan {{ idx + 1 }} चुनें</option>
          <option *ngFor="let b of filteredRefs(idx)" [value]="b.id">
            {{ b.title }}{{ b.titleEnglish ? ' / ' + b.titleEnglish : '' }}
          </option>
        </select>
      </div>

      <div class="form-bottom-actions">
        <button type="button" class="secondary" (click)="cancel()">Cancel</button>
        <button type="button" (click)="save()">💾 Save Bhajan</button>
      </div>
    </div>
  `,
})
export class BhajanFormComponent {
  readonly svc = inject(BhajanService);
  private readonly toast = inject(ToastService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly editId = signal<string | null>(null);

  title = '';
  titleEnglish = '';
  englishManual = false;
  selectedCategories: string[] = [];
  sthayi = '';
  antaras: string[] = ['', '', '', ''];
  tarz = '';
  youtube = '';
  singer = '';
  scaleKey = '';
  scaleType = '';
  bpm: string | number = '';
  raag = '';
  taal = '';
  refs = ['', '', '', '', ''];
  refSearch = ['', '', '', '', ''];

  constructor() {
    this.route.paramMap.subscribe((pm) => {
      const id = pm.get('id');
      this.editId.set(id);
      if (id) {
        const existing = this.svc.getById(id);
        if (existing) this.loadBhajan(existing);
      }
    });
  }

  private loadBhajan(x: Bhajan): void {
    this.title = x.title || '';
    this.titleEnglish = x.titleEnglish || '';
    this.englishManual = true;
    const catNames = String(x.category || '').split(',').map((v) => v.trim()).filter(Boolean);
    this.selectedCategories = catNames;
    this.sthayi = x.sthayi || '';
    const nums = Object.keys(x)
      .filter((k) => /^antara\d+$/.test(k))
      .map((k) => Number(k.slice(6)))
      .filter(Boolean);
    const max = Math.max(4, nums.length ? Math.max(...nums) : 4);
    this.antaras = Array.from({ length: max }, (_, i) => String(x['antara' + (i + 1)] || ''));
    this.tarz = x.tarz || '';
    this.youtube = x.youtube || '';
    this.singer = x.singer || '';
    this.scaleKey = x.scale || x.scaleKey || '';
    this.scaleType = x.scaleType || '';
    this.bpm = x.bpm || '';
    this.raag = x.raag || '';
    this.taal = x.taal || '';
    this.refs = [x.reference1Id || '', x.reference2Id || '', x.reference3Id || '', x.reference4Id || '', x.reference5Id || ''];
  }

  readonly sortedCategories = computed(() =>
    this.svc.masters().categories.slice().sort((a, b) => Number(a['Sorting Order'] || 999) - Number(b['Sorting Order'] || 999))
  );
  readonly sortedSingers = computed(() =>
    this.svc.masters().singers.slice().sort((a, b) => Number(a['Sorting Order'] || 999) - Number(b['Sorting Order'] || 999))
  );
  readonly sortedSurs = computed(() =>
    this.svc.masters().surs.slice().sort((a, b) => Number(a['Sorting Order'] || 999) - Number(b['Sorting Order'] || 999))
  );

  categoryEnglishPreview(): string {
    const cats = this.svc.masters().categories;
    return this.selectedCategories
      .map((c) => cats.find((x) => String(x['Category Hindi'] || '') === c))
      .filter(Boolean)
      .map((x) => x?.['Category English'] || '')
      .filter(Boolean)
      .join(', ');
  }

  singerEnglishPreview(): string {
    const sm = this.svc.masters().singers.find((x) => String(x['Singer Hindi'] || '') === this.singer);
    return sm ? String(sm['Singer English'] || '') : '';
  }

  surIdentityText(): string {
    const sm = this.svc.masters().surs.find((x) => String(x['Sur / सुर'] || '') === this.scaleKey);
    return sm ? String(sm['पहचान'] || '') : scaleHindi(this.scaleKey);
  }

  onHindiTitleChange(val: string): void {
    if (!this.englishManual || !this.titleEnglish.trim()) {
      this.titleEnglish = transliterateHindi(val);
    }
  }

  similarMatches(): Bhajan[] {
    const t = this.title.trim();
    if (t.length < 4) return [];
    const curId = this.editId();
    return this.svc.bhajans()
      .filter((x) => x.id !== curId)
      .map((x) => ({ x, score: titleSimilarity(t, x.title) }))
      .filter((o) => o.score >= 0.72)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map((o) => o.x);
  }

  filteredRefs(idx: number): Bhajan[] {
    const q = (this.refSearch[idx] || '').trim().toLowerCase();
    const curId = this.editId();
    const selectedId = this.refs[idx];
    const all = this.svc.bhajans()
      .filter((x) => x.id !== curId)
      .slice()
      .sort((a, b) => a.title.localeCompare(b.title, 'hi'));
    const matches = all.filter((x) => !q || [x.title, x.titleEnglish].join(' ').toLowerCase().includes(q));
    if (selectedId && !matches.some((x) => x.id === selectedId)) {
      const sel = all.find((x) => x.id === selectedId);
      if (sel) matches.unshift(sel);
    }
    return matches;
  }

  trackByIndex(i: number): number { return i; }
  addAntara(): void { this.antaras.push(''); }
  openBhajan(id: string): void { void this.router.navigate(['/bhajan', id]); }

  cancel(): void {
    const id = this.editId();
    if (id) void this.router.navigate(['/bhajan', id]);
    else void this.router.navigate(['/']);
  }

  save(): void {
    const title = this.title.trim();
    const titleEnglish = this.titleEnglish.trim();
    const sthayi = this.sthayi.trim();

    if (!title) { this.toast.show('भजन का नाम (Hindi) लिखें'); return; }
    if (!titleEnglish) { this.toast.show('भजन का नाम (English) लिखें'); return; }
    if (!this.selectedCategories.length) { this.toast.show('कम से कम एक श्रेणी चुनें'); return; }
    if (!sthayi) { this.toast.show('स्थायी लिखें'); return; }
    if (this.svc.duplicateTitleExists(title, titleEnglish, this.editId())) {
      this.toast.show('यह भजन पहले से मौजूद है (duplicate title)');
      return;
    }

    const cats = this.svc.masters().categories;
    const singerRow = this.svc.masters().singers.find((x) => String(x['Singer Hindi'] || '') === this.singer);
    const surRow = this.svc.masters().surs.find((x) => String(x['Sur / सुर'] || '') === this.scaleKey);

    const payload: Partial<Bhajan> = {
      title,
      titleEnglish,
      category: this.selectedCategories.join(', '),
      categoryEnglish: this.categoryEnglishPreview(),
      categoryIds: this.selectedCategories
        .map((c) => cats.find((x) => String(x['Category Hindi'] || '') === c))
        .map((m) => (m ? String(m.ID || '') : ''))
        .filter(Boolean)
        .join(','),
      singer: this.singer,
      singerEnglish: this.singerEnglishPreview(),
      singerId: singerRow ? String(singerRow.ID || '') : '',
      scale: this.scaleKey,
      scaleKey: this.scaleKey,
      scaleIdentity: surRow ? String(surRow['पहचान'] || '') : '',
      surId: surRow ? String(surRow.ID || '') : '',
      scaleType: this.scaleType,
      bpm: this.bpm,
      raag: this.raag.trim(),
      taal: this.taal.trim(),
      tarz: this.tarz.trim(),
      youtube: this.youtube.trim(),
      sthayi: this.sthayi,
      reference1Id: this.refs[0] || '',
      reference2Id: this.refs[1] || '',
      reference3Id: this.refs[2] || '',
      reference4Id: this.refs[3] || '',
      reference5Id: this.refs[4] || '',
    };
    this.antaras.forEach((txt, i) => { payload['antara' + (i + 1)] = txt; });

    const saved = this.svc.saveBhajan(payload, this.editId());
    void this.router.navigate(['/bhajan', saved.id]);
  }
}
