import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { Bhajan, MasterLists, SyncState } from '../models/bhajan.model';
import { ToastService } from './toast.service';
import { AuthService } from './auth.service';
import { getAntaraKeys } from '../utils/transliterate';

const LOCAL_KEY = 'meri_bhajan_diary_v3';
const MASTER_CACHE_KEY = 'bhajan_master_cache_v1';
const TODAY_KEY = 'meri_bhajan_today_list_v1';
const FONT_KEY = 'bhajan_font_size_level';

@Injectable({ providedIn: 'root' })
export class BhajanService {
  private readonly http = inject(HttpClient);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);

  readonly bhajans = signal<Bhajan[]>(this.readJson<Bhajan[]>(LOCAL_KEY, []));
  readonly todayIds = signal<string[]>(this.readJson<string[]>(TODAY_KEY, []).map(String));
  readonly masters = signal<MasterLists>(
    this.readJson<MasterLists>(MASTER_CACHE_KEY, { categories: [], singers: [], surs: [] })
  );
  readonly syncState = signal<SyncState>('ready');
  readonly syncLabel = signal('● Ready');
  readonly fontSizeLevel = signal<number>(Number(localStorage.getItem(FONT_KEY) || 0));

  readonly totalCount = computed(() => this.bhajans().length);
  readonly favCount = computed(() => this.bhajans().filter((b) => b.favorite).length);
  readonly todayCount = computed(() => {
    const list = this.bhajans();
    if (!list.length) return this.todayIds().length;
    return this.todayIds().filter((id) => list.some((b) => b.id === id)).length;
  });
  readonly fontPercent = computed(() =>
    Math.max(80, Math.min(140, 100 + this.fontSizeLevel() * 10))
  );

  constructor() {
    this.init();
  }

  private readJson<T>(key: string, fallback: T): T {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed ?? fallback;
    } catch {
      return fallback;
    }
  }

  private saveLocal(): void {
    try { localStorage.setItem(LOCAL_KEY, JSON.stringify(this.bhajans())); } catch {}
  }

  private saveToday(): void {
    try { localStorage.setItem(TODAY_KEY, JSON.stringify(this.todayIds())); } catch {}
  }

  async init(): Promise<void> {
    await this.loadMasters();
    await this.loadBhajans(false);
  }

  async refresh(): Promise<void> {
    await this.loadMasters();
    await this.loadBhajans(true);
  }

  async loadMasters(): Promise<void> {
    try {
      if (environment.apiBaseUrl) {
        const res = await firstValueFrom(this.http.get<MasterLists>(`${environment.apiBaseUrl}/masters`));
        if (res && Array.isArray(res.categories)) {
          this.masters.set(res);
          localStorage.setItem(MASTER_CACHE_KEY, JSON.stringify(res));
          return;
        }
      }
    } catch {
      // Fallback to direct Google Sheet API if local Node backend isn't running
    }
    try {
      const [categories, singers, surs] = await Promise.all([
        firstValueFrom(this.http.get<unknown[]>(`${environment.sheetApiUrl}?sheet=Category%20List`)),
        firstValueFrom(this.http.get<unknown[]>(`${environment.sheetApiUrl}?sheet=Singer%20List`)),
        firstValueFrom(this.http.get<unknown[]>(`${environment.sheetApiUrl}?sheet=Sur%20List`)),
      ]);
      const merged: MasterLists = {
        categories: Array.isArray(categories) ? (categories as MasterLists['categories']) : [],
        singers: Array.isArray(singers) ? (singers as MasterLists['singers']) : [],
        surs: Array.isArray(surs) ? (surs as MasterLists['surs']) : [],
      };
      this.masters.set(merged);
      localStorage.setItem(MASTER_CACHE_KEY, JSON.stringify(merged));
    } catch {
      // Keep cached masters silently
    }
  }

  async loadBhajans(manual = false): Promise<void> {
    this.syncState.set('syncing');
    this.syncLabel.set('● Syncing…');
    let rows: Record<string, unknown>[] | null = null;

    if (environment.apiBaseUrl) {
      try {
        const data = await firstValueFrom(this.http.get<Record<string, unknown>[]>(`${environment.apiBaseUrl}/bhajans`));
        if (Array.isArray(data)) rows = data;
      } catch {
        // Fallback to direct Sheet URL
      }
    }

    if (!rows) {
      try {
        const data = await firstValueFrom(
          this.http.get<Record<string, unknown>[]>(`${environment.sheetApiUrl}?t=${Date.now()}`)
        );
        if (Array.isArray(data)) rows = data;
      } catch {
        this.syncState.set('err');
        this.syncLabel.set('Offline');
        if (manual) this.toast.show('Offline: Sheet से sync नहीं हो पाया');
        return;
      }
    }

    const mapped = (rows || []).map((x) => this.sheetToBhajan(x)).filter((b) => b.title.trim());
    this.bhajans.set(mapped);
    this.saveLocal();
    this.syncState.set('ok');
    this.syncLabel.set('✓ Synced');
    if (manual) this.toast.show('✓ Sync हो गया');
  }

  private sheetToBhajan(x: Record<string, unknown>): Bhajan {
    const m = this.masters();
    const rawCategoryIds = String(x['Category ID'] || x['categoryIds'] || '')
      .split(',').map((v) => v.trim()).filter(Boolean);
    const catRows = rawCategoryIds
      .map((id) => m.categories.find((c) => String(c.ID || '') === id))
      .filter((r): r is NonNullable<typeof r> => !!r);
    const singerId = String(x['Singer ID'] || x['singerId'] || '');
    const singerRow = m.singers.find((s) => String(s.ID || '') === singerId);
    const surId = String(x['Sur ID'] || x['surId'] || '');
    const surRow = m.surs.find((r) => String(r.ID || '') === surId);

    const antaras: Record<string, string> = {};
    Object.keys(x).forEach((k) => {
      const match = k.match(/^Antara (\d+)$/i);
      if (match) antaras['antara' + match[1]] = String(x[k] || '');
    });
    Object.keys(x).forEach((k) => {
      if (/^antara\d+$/i.test(k) && !antaras[k.toLowerCase()]) {
        antaras[k.toLowerCase()] = String(x[k] || '');
      }
    });

    const scale = surRow
      ? String(surRow['Sur / सुर'] || '')
      : String(x['scale'] || x['scaleKey'] || x['Sur'] || x['Scale'] || '');
    const identity = surRow
      ? String(surRow['पहचान'] || '')
      : String(x['scaleIdentity'] || x['Sur Identity'] || '');

    return {
      id: String(x['ID'] || x['id'] || ''),
      title: String(x['Bhajan Name Hindi'] || x['Bhajan Name'] || x['title'] || x['name'] || ''),
      titleEnglish: String(x['Bhajan Name English'] || x['titleEnglish'] || x['nameEnglish'] || ''),
      category: catRows.length
        ? catRows.map((c) => c['Category Hindi'] || '').filter(Boolean).join(', ')
        : String(x['category'] || x['Category Hindi'] || x['Category'] || ''),
      categoryEnglish: catRows.length
        ? catRows.map((c) => c['Category English'] || '').filter(Boolean).join(', ')
        : String(x['categoryEnglish'] || x['Category English'] || ''),
      categoryIds: rawCategoryIds.join(','),
      singer: singerRow ? String(singerRow['Singer Hindi'] || '') : String(x['singer'] || x['Singer Hindi'] || ''),
      singerEnglish: singerRow ? String(singerRow['Singer English'] || '') : String(x['singerEnglish'] || x['Singer English'] || ''),
      singerId,
      scale,
      scaleKey: scale,
      scaleIdentity: identity,
      surId,
      scaleType: String(x['Scale Type'] || x['scaleType'] || ''),
      bpm: (x['BPM'] || x['bpm'] || '') as string | number,
      sthayi: String(x['Sthayi'] || x['sthayi'] || ''),
      ...antaras,
      favorite: String(x['Favourite'] ?? x['favorite'] ?? '').toUpperCase() === 'TRUE' || x['favorite'] === true,
      reference1Id: String(x['Reference 1 ID'] || x['reference1Id'] || ''),
      reference2Id: String(x['Reference 2 ID'] || x['reference2Id'] || ''),
      reference3Id: String(x['Reference 3 ID'] || x['reference3Id'] || ''),
      reference4Id: String(x['Reference 4 ID'] || x['reference4Id'] || ''),
      reference5Id: String(x['Reference 5 ID'] || x['reference5Id'] || ''),
      youtube: String(x['YouTube'] || x['youtube'] || ''),
      tarz: String(x['Tarz'] || x['tarz'] || x['तर्ज'] || ''),
      raag: String(x['Raag'] || x['raag'] || ''),
      taal: String(x['Taal'] || x['taal'] || ''),
    };
  }

  private async sendMutation(bhajan: Bhajan, action: 'save' | 'delete'): Promise<void> {
    if (!this.auth.isLoggedIn()) {
      return;
    }
    const payload: Record<string, unknown> = { ...bhajan, action };
    try {
      if (environment.apiBaseUrl) {
        const headers = this.auth.token()
          ? new HttpHeaders({ Authorization: `Bearer ${this.auth.token()}` })
          : undefined;
        if (action === 'delete') {
          await firstValueFrom(
            this.http.request('delete', `${environment.apiBaseUrl}/bhajans/${encodeURIComponent(bhajan.id)}`, { body: payload, headers })
          );
        } else {
          await firstValueFrom(this.http.post(`${environment.apiBaseUrl}/bhajans`, payload, { headers }));
        }
        this.syncState.set('ok');
        this.syncLabel.set('✓ Synced');
        return;
      }
    } catch {
      // Fallback directly to Google Sheet API
    }
    try {
      const res = await fetch(environment.sheetApiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
      });
      await res.json();
      this.syncState.set('ok');
      this.syncLabel.set('✓ Synced');
    } catch {
      this.syncState.set('err');
      this.syncLabel.set('Sync pending');
      this.toast.show('Local में save हुआ (Sheet sync fail)');
    }
  }

  getById(id: string): Bhajan | undefined {
    return this.bhajans().find((b) => b.id === String(id));
  }

  isInToday(id: string): boolean {
    return this.todayIds().includes(String(id));
  }

  saveBhajan(data: Partial<Bhajan>, editId: string | null): Bhajan {
    let saved: Bhajan;
    if (editId) {
      const existing = this.getById(editId);
      saved = { ...(existing as Bhajan), ...data, id: String(editId) };
      this.bhajans.update((list) => list.map((b) => (b.id === String(editId) ? saved : b)));
      this.toast.show('✓ भजन update हो गया');
    } else {
      saved = {
        id: Date.now().toString(),
        title: '', titleEnglish: '', category: '', categoryEnglish: '', categoryIds: '',
        singer: '', singerEnglish: '', singerId: '', scale: '', scaleKey: '', scaleIdentity: '',
        surId: '', scaleType: '', bpm: '', sthayi: '', favorite: false,
        reference1Id: '', reference2Id: '', reference3Id: '', reference4Id: '', reference5Id: '',
        youtube: '', tarz: '', raag: '', taal: '',
        ...data,
      };
      this.bhajans.update((list) => [saved, ...list]);
      this.toast.show('✓ नया भजन save हो गया');
    }
    this.saveLocal();
    void this.sendMutation(saved, 'save');
    return saved;
  }

  toggleFav(id: string): void {
    const target = this.getById(id);
    if (!target) return;
    const updated: Bhajan = { ...target, favorite: !target.favorite };
    this.bhajans.update((list) => list.map((b) => (b.id === String(id) ? updated : b)));
    this.saveLocal();
    this.toast.show(updated.favorite ? '⭐ Favourite में जोड़ा गया' : 'Favourite से हटाया गया');
    void this.sendMutation(updated, 'save');
  }

  deleteBhajan(id: string): void {
    const target = this.getById(id);
    if (!target) return;
    this.bhajans.update((list) => list.filter((b) => b.id !== String(id)));
    this.todayIds.update((ids) => ids.filter((tid) => tid !== String(id)));
    this.saveLocal();
    this.saveToday();
    this.toast.show('🗑️ भजन delete हो गया');
    void this.sendMutation(target, 'delete');
  }

  addToToday(id: string): void {
    const sid = String(id);
    if (this.todayIds().includes(sid)) return;
    this.todayIds.update((ids) => [...ids, sid]);
    this.saveToday();
    this.toast.show('✓ Today List में जोड़ा गया');
  }

  removeFromToday(id: string): void {
    const sid = String(id);
    this.todayIds.update((ids) => ids.filter((x) => x !== sid));
    this.saveToday();
    this.toast.show('Today List से हटाया गया');
  }

  moveToday(id: string, delta: number): void {
    const sid = String(id);
    const ids = [...this.todayIds()];
    const i = ids.indexOf(sid);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    this.todayIds.set(ids);
    this.saveToday();
  }

  clearToday(): void {
    this.todayIds.set([]);
    this.saveToday();
    this.toast.show('Today List खाली हो गई');
  }

  changeFont(delta: number): void {
    const next = Math.max(-2, Math.min(4, this.fontSizeLevel() + delta));
    this.fontSizeLevel.set(next);
    localStorage.setItem(FONT_KEY, String(next));
  }

  resetFont(): void {
    this.fontSizeLevel.set(0);
    localStorage.setItem(FONT_KEY, '0');
  }

  exportJson(): void {
    const blob = new Blob([JSON.stringify(this.bhajans(), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bhajan-diary-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.toast.show('✓ Backup download हो रहा है');
  }

  importJson(data: Bhajan[]): void {
    this.bhajans.set(data);
    this.saveLocal();
    this.toast.show('✓ Backup restore हो गया');
  }

  copyText(text: string, okMsg: string): void {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(() => this.toast.show(okMsg)).catch(() => this.fallbackCopy(text, okMsg));
    } else {
      this.fallbackCopy(text, okMsg);
    }
  }

  private fallbackCopy(text: string, okMsg: string): void {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      this.toast.show(okMsg);
    } catch {
      this.toast.show('Copy नहीं हो पाया');
    }
    ta.remove();
  }

  copyLyrics(b: Bhajan): void {
    const lines = [b.title];
    if (b.titleEnglish) lines.push(b.titleEnglish);
    const meta: string[] = [];
    if (b.scale) meta.push(`Scale: ${b.scale}${b.scaleType ? ' ' + b.scaleType : ''}`);
    if (b.bpm) meta.push(`BPM: ${b.bpm}`);
    if (b.tarz) meta.push(`तर्ज: ${b.tarz}`);
    if (meta.length) lines.push(meta.join(' | '));
    if (b.sthayi) lines.push('', '【स्थायी】', b.sthayi.trim());
    getAntaraKeys(b).forEach((k) => lines.push('', `【अंतरा ${k.slice(6)}】`, String(b[k]).trim()));
    this.copyText(lines.join('\n'), '✓ Lyrics copy हो गए!');
  }

  duplicateTitleExists(hindi: string, english: string, ignoreId: string | null): boolean {
    const h = hindi.trim().toLowerCase();
    const e = english.trim().toLowerCase();
    if (!h && !e) return false;
    return this.bhajans().some((x) => {
      if (x.id === String(ignoreId)) return false;
      const xh = x.title.trim().toLowerCase();
      const xe = x.titleEnglish.trim().toLowerCase();
      return (!!h && (xh === h || xe === h)) || (!!e && (xh === e || xe === e));
    });
  }
}
