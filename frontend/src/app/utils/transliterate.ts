const DEV_CONSONANTS: Record<string, string> = {
  क: 'k', ख: 'kh', ग: 'g', घ: 'gh', ङ: 'ng', च: 'ch', छ: 'chh', ज: 'j', झ: 'jh', ञ: 'ny',
  ट: 't', ठ: 'th', ड: 'd', ढ: 'dh', ण: 'n', त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n',
  प: 'p', फ: 'ph', ब: 'b', भ: 'bh', म: 'm', य: 'y', र: 'r', ल: 'l', व: 'v', श: 'sh',
  ष: 'sh', स: 's', ह: 'h', 'क़': 'q', 'ख़': 'kh', 'ग़': 'gh', 'ज़': 'z', 'ड़': 'r', 'ढ़': 'rh', 'फ़': 'f',
};
const DEV_VOWELS: Record<string, string> = {
  अ: 'a', आ: 'aa', इ: 'i', ई: 'ee', उ: 'u', ऊ: 'oo', ऋ: 'ri', ए: 'e', ऐ: 'ai', ओ: 'o', औ: 'au',
};
const MATRAS: Record<string, string> = {
  'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'ृ': 'ri', 'े': 'e', 'ै': 'ai',
  'ो': 'o', 'ौ': 'au', 'ं': 'n', 'ः': 'h', 'ँ': 'n', '्': '',
};
const DEV_DIGITS: Record<string, string> = {
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
};

export function transliterateHindi(text: string): string {
  const t = String(text || '').trim();
  let out = '';
  let pending = false;
  for (const ch of t) {
    if (DEV_DIGITS[ch]) { if (pending) { out += 'a'; pending = false; } out += DEV_DIGITS[ch]; continue; }
    if (DEV_VOWELS[ch]) { if (pending) { out += 'a'; pending = false; } out += DEV_VOWELS[ch]; continue; }
    if (DEV_CONSONANTS[ch]) { if (pending) { out += 'a'; pending = false; } out += DEV_CONSONANTS[ch]; pending = true; continue; }
    if (MATRAS[ch] !== undefined) { out += MATRAS[ch]; pending = false; continue; }
    if (ch === ' ' || /[,.!?;:'"()\-]/.test(ch)) { if (pending) { out += 'a'; pending = false; } out += ch; continue; }
    if (pending) { out += 'a'; pending = false; }
    out += ch;
  }
  if (pending) out += 'a';
  return out.replace(/\s+/g, ' ').trim().replace(/(^|\s)([a-z])/g, (_, sp: string, c: string) => sp + c.toUpperCase());
}

export function normalizeTitle(value: string): string {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.,!?;:'"“”‘’()\[\]{}|/\\_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function titleSimilarity(a: string, b: string): number {
  const na = normalizeTitle(a);
  const nb = normalizeTitle(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.includes(nb) || nb.includes(na)) {
    return Math.min(na.length, nb.length) / Math.max(na.length, nb.length) + 0.18;
  }
  const wa = [...new Set(na.split(' ').filter(Boolean))];
  const wb = [...new Set(nb.split(' ').filter(Boolean))];
  const common = wa.filter((w) => wb.includes(w)).length;
  const wordScore = common / Math.max(wa.length, wb.length);
  const prev = Array.from({ length: nb.length + 1 }, (_, i) => i);
  for (let i = 1; i <= na.length; i++) {
    const cur = [i];
    for (let j = 1; j <= nb.length; j++) {
      cur[j] = na[i - 1] === nb[j - 1]
        ? prev[j - 1]
        : Math.min(prev[j - 1] + 1, prev[j] + 1, cur[j - 1] + 1);
    }
    for (let j = 0; j <= nb.length; j++) prev[j] = cur[j];
  }
  return Math.max(wordScore, 1 - prev[nb.length] / Math.max(na.length, nb.length));
}

export function scaleEnglish(v: string): string {
  const m: Record<string, string> = {
    C: 'First White', 'C#': 'First Black', D: 'Second White', 'D#': 'Second Black',
    E: 'Third White', F: 'Fourth White', 'F#': 'Third Black', G: 'Fifth White',
    'G#': 'Fourth Black', A: 'Sixth White', 'A#': 'Fifth Black', B: 'Seventh White',
  };
  return m[v] || v || '';
}

export function scaleHindi(v: string): string {
  const m: Record<string, string> = {
    C: 'पहला सफ़ेद', 'C#': 'पहला काला', D: 'दूसरा सफ़ेद', 'D#': 'दूसरा काला',
    E: 'तीसरा सफ़ेद', F: 'चौथा सफ़ेद', 'F#': 'तीसरा काला', G: 'पाँचवाँ सफ़ेद',
    'G#': 'चौथा काला', A: 'छठा सफ़ेद', 'A#': 'पाँचवाँ काला', B: 'सातवाँ सफ़ेद',
  };
  return m[v] || '';
}

export function safeHttpUrl(url: string): string {
  const u = String(url || '').trim();
  return /^https?:\/\//i.test(u) ? u : '';
}

export function getAntaraKeys(obj: Record<string, unknown>): string[] {
  return Object.keys(obj || {})
    .filter((k) => /^antara\d+$/i.test(k) && String(obj[k] || '').trim())
    .sort((a, b) => Number(a.slice(6)) - Number(b.slice(6)));
}
