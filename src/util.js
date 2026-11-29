// Small shared helpers.
let seq = 0;
export const nextId = (prefix = '') => `${prefix}${Date.now().toString(36)}${(seq++).toString(36)}`;
export const first = (...vals) => vals.find((v) => v !== undefined && v !== null && v !== '');
export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
export const num = (v, fallback = 0) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Number(v) : fallback);

export function imageUrl(img) {
  if (!img) return undefined;
  if (typeof img === 'string') return img;
  return first(img.urlList?.[0], img.url?.[0], img.url_list?.[0]);
}

// Replaces {placeholders} in user-written text. Unknown placeholders are left as-is.
export function fillTemplate(text, vars) {
  return String(text ?? '').replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : m));
}

// Values available as {placeholders} for an event.
export function eventVars(ev, extra = {}) {
  const g = ev?.gift;
  return {
    nickname: ev?.user?.nickname ?? '',
    username: ev?.user?.uniqueId ?? '',
    comment: ev?.comment ?? '',
    args: ev?.args ?? '',
    gift: g?.name ?? '',
    count: g?.count ?? ev?.likeCount ?? 1,
    coins: g ? g.diamonds * g.count : 0,
    giftCoins: g?.diamonds ?? 0,
    likes: ev?.likeCount ?? 0,
    totalLikes: ev?.totalLikes ?? 0,
    teamLevel: ev?.user?.teamLevel ?? 0,
    ...extra,
  };
}

export function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}
