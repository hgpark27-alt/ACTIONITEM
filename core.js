// 순수 로직 (화면·DB와 무관) — 테스트 대상

const pad = n => String(n).padStart(2, '0');
export const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };

function validDate(y, m, d) {
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d ? ymd(dt) : null;
}

// "오늘", "11/3", "@11-3", "2026-11-03" → "YYYY-MM-DD" (못 알아들으면 null)
export function parseDateToken(tok, today) {
  tok = tok.replace(/^@/, '');
  if (tok === '오늘') return today;
  if (tok === '내일') return addDays(today, 1);
  if (tok === '모레') return addDays(today, 2);
  let m = tok.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return validDate(+m[1], +m[2], +m[3]);
  m = tok.match(/^(\d{1,2})[\/-](\d{1,2})$/);
  if (m) {
    const y = +today.slice(0, 4);
    const r = validDate(y, +m[1], +m[2]);
    if (!r) return null;
    // 60일 넘게 지난 날짜면 내년으로 본다 (연말에 1월 일정 입력)
    return r < addDays(today, -60) ? validDate(y + 1, +m[1], +m[2]) : r;
  }
  return null;
}

// "Valicy > LED Signage > 할 일 11/3" → { category, title, date }
export function parseQuickInput(text, today) {
  const words = text.trim().split(/\s+/);
  let date = null;
  for (let i = words.length - 1; i >= 0; i--) {
    const d = parseDateToken(words[i], today);
    if (d) { date = d; words.splice(i, 1); break; }
  }
  const parts = words.join(' ').split('>').map(s => s.trim()).filter(Boolean);
  const title = parts.pop() || '';
  return { category: parts.join(' > '), title, date };
}

// 이름 → 저장 위치 열쇠 (같은 이름이면 어느 기기에서든 같은 열쇠)
export const normalizeName = s => s.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
export async function nameToKey(name) {
  const buf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode('actionitem:' + normalizeName(name)));
  return 'n' + [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 24);
}


const byRecent = (a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0);
const uniq = arr => [...new Set(arr)];

// 카테고리 칩: 최근에 쓴 순서
export const categoryList = items =>
  uniq([...items].sort(byRecent).map(i => i.category).filter(Boolean));
// 분류 고르는 창·끌어다 놓을 곳에는 최근 쓴 것만
export const recentCategories = (items, n = 10) => categoryList(items).slice(0, n);

// 분류 단어 → 고유 색상(hue 0~359). 같은 단어는 어느 기기에서든 같은 색
export function catHue(word) {
  let h = 2166136261;
  for (const ch of word.trim()) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  return (h >>> 0) % 360;
}

// "A > B > C" 경로 정리 (공백·빈 단계 제거)
export const cleanPath = s => (s || '').split('>').map(x => x.trim()).filter(Boolean).join(' > ');

// 분류 트리: 상위 단계도 포함해 단계별로 정렬
export function categoryTree(items) {
  const paths = new Set();
  for (const it of items) {
    const parts = cleanPath(it.category).split(' > ').filter(Boolean);
    parts.forEach((_, i) => paths.add(parts.slice(0, i + 1).join(' > ')));
  }
  return [...paths]
    .sort((a, b) => { const x = a.split(' > '), y = b.split(' > ');
      for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i].localeCompare(y[i]);
      return x.length - y.length; })
    .map(path => { const parts = path.split(' > '); return { path, name: parts.at(-1), depth: parts.length - 1 }; });
}

// 분류 이름 변경: 자기 자신 + 하위 분류를 쓰는 항목 → {id: 새 분류}
export function renameCategory(items, from, to) {
  to = cleanPath(to);
  const out = {};
  for (const it of items) {
    const c = it.category || '';
    if (c === from) out[it.id] = to;
    else if (c.startsWith(from + ' > ')) out[it.id] = cleanPath(to + c.slice(from.length));
  }
  return out;
}

export const dateLabel = s => { const d = parseYmd(s); return `${d.getMonth() + 1}월 ${d.getDate()}일`; };
export const fullTitle = it => (it.category ? `${it.category} > ` : '') + it.title;

// 미완료는 전부, 완료는 (날짜가 오늘 이후) 또는 (오늘 완료) 인 것만
export function visibleItems(items, today) {
  return items.filter(it =>
    !it.done || (it.date && it.date >= today) || (it.doneAt && ymd(new Date(it.doneAt)) === today));
}

// 날짜 오름차순, Pending(null)은 맨 뒤, 그룹 안은 order 순
export function groupByDate(items) {
  const map = new Map();
  for (const it of items) {
    const k = it.date || null;
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(it);
  }
  return [...map.keys()]
    .sort((a, b) => (a === null) - (b === null) || (a < b ? -1 : a > b ? 1 : 0))
    .map(date => ({ date, items: map.get(date).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)) }));
}

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// 전체 데이터 내보내기 (엑셀에서 열리는 CSV)
export function toCSV(items) {
  const cell = v => { v = v == null ? '' : String(v); return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
  const day = t => (t ? ymd(new Date(t)) : '');
  const rows = [['구분', '날짜', '분류', '할 일', '완료', '변경표시', '완료일', '생성일']];
  const sorted = [...items].sort((a, b) => (!!a.memo - !!b.memo) || (a.date || '9').localeCompare(b.date || '9') || (a.order ?? 0) - (b.order ?? 0));
  for (const i of sorted)
    rows.push([i.memo ? '메모' : '액션', i.date || '', i.category || '', i.title, i.done ? 'Y' : '', i.changed ? 'Y' : '', i.done ? day(i.doneAt) : '', day(i.createdAt)]);
  return rows.map(r => r.map(cell).join(',')).join('\r\n');
}

// 업무보고 형식: 텍스트(메모장/메신저용) + HTML(메일용, 변경은 빨강, 완료는 빨강 취소선)
// 번호: 날짜 칸은 날짜가 바뀌어도 1, 2, 3… 이어서 / Pending은 1부터 다시
export function buildReport(items, today) {
  const groups = groupByDate(visibleItems(items.filter(i => !i.memo && !i.noCopy), today));
  const text = [], html = [];
  let n = 0;
  for (const g of groups) {
    if (!g.date) n = 0;
    const head = g.date ? `[${dateLabel(g.date)}]` : '[Pending 업무]';
    const lines = g.items.map(it => ({ it, line: `${++n}. ${fullTitle(it)}` }));
    text.push([head, ...lines.map(l => l.line)].join('\n'));
    html.push(`<p><b>${esc(head)}</b></p>` + lines.map(({ it, line }) => {
      const st = it.done ? ';color:#d00000;text-decoration:line-through' : it.changed ? ';color:#d00000' : '';
      return `<p style="margin:0${st}">${esc(line)}</p>`;
    }).join('') + '<p>&nbsp;</p>');
  }
  return { text: text.join('\n\n'), html: html.join('') };
}

/* ---------- 노트(RAW 메모) → 메모 항목 ---------- */
// 줄마다 하나의 항목. 빈 줄은 버리고 앞의 글머리(-, *, •, ·, 1. 1)) 제거
export function noteLines(text) {
  return String(text).split(/\r?\n/)
    .map(l => l.replace(/^\s*(?:[-*•·]|\d+[.)])\s+/, '').trim())
    .filter(Boolean);
}
// 노트 서식: 밑줄(u)·줄(div)·줄바꿈(br)만 허용. 다른 태그는 글자만 남기고, 속성은 모두 제거
export function cleanNoteHtml(html) {
  return String(html)
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, m => m.replace(/<[^>]*>/g, ''))
    .replace(/<(\/?)([a-z0-9]+)\b[^>]*>/gi, (m, close, tag) => {
      const t = tag.toLowerCase() === 'p' ? 'div' : tag.toLowerCase();
      if (t === 'br') return close ? '' : '<br>';
      return t === 'u' || t === 'div' ? `<${close}${t}>` : '';
    })
    .replace(/<(?!\/?(?:u|div|br)>)/g, '&lt;');
}
// 노트 서식 → 줄글 (줄 = div, 빈 줄 = <div><br></div>)
export function noteHtmlToText(html) {
  return cleanNoteHtml(html)
    .replace(/<br><\/div>/g, '</div>')
    .replace(/<div>/g, '\n').replace(/<\/div>/g, '').replace(/<br>/g, '\n')
    .replace(/<\/?u>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .replace(/^\n/, '');
}
// 예전에 줄글로 저장된 노트 → 줄마다 div
export function textToNoteHtml(text) {
  const e = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return String(text).split(/\r?\n/).map(l => `<div>${l ? e(l) : '<br>'}</div>`).join('');
}

/* ---------- 주간업무 (월~금 반복 업무) ---------- */
// 저장 형식: 요일마다 [{t: 글, c: 직접 고른 성격(없으면 단어로 추측), r: 반복, a: 반복 기준 날짜}]. 예전 줄글도 읽음
const TIME_RE = /(?:^|\s)([01]?\d|2[0-3]):([0-5]\d)(?=\s|$)/;
const TIME_KO = /(?:^|\s)([01]?\d|2[0-3])시(?:\s*(반|[0-5]?\d분))?(?=\s|$)/;   // 9시 · 9시반 · 9시 30분
export function weekList(v) {
  if (Array.isArray(v)) return v.filter(x => x && String(x.t || '').trim()).map(x => {
    const o = x.id ? { id: x.id, t: x.t } : { t: x.t };
    if (x.c) o.c = x.c;
    if (x.r && x.a) { o.r = x.r; o.a = x.a; }
    return o;
  });
  const out = [];
  for (const raw of String(v || '').split(/\r?\n/)) {
    const l = raw.trim();
    if (!l) continue;
    if (out.length && /^([01]?\d|2[0-3]):[0-5]\d$/.test(l)) out[out.length - 1].t += ' ' + l;
    else out.push({ t: l });
  }
  return out;
}
export function weekSplit(t) {
  const strip = re => String(t).replace(re, ' ').replace(/\s+/g, ' ').trim();
  const m = String(t).match(TIME_RE);
  if (m) return { time: m[1].padStart(2, '0') + ':' + m[2], text: strip(TIME_RE) };
  const k = String(t).match(TIME_KO);
  if (k) return { time: k[1].padStart(2, '0') + ':' + (k[2] === '반' ? '30' : k[2] ? k[2].replace('분', '').padStart(2, '0') : '00'), text: strip(TIME_KO) };
  return { time: '', text: String(t).trim() };
}
// 줄 끝에 붙는 짧은 시간: 09:30 → 9:30
export const weekTimeShort = time => time.replace(/^0(\d)/, '$1');

/* 반복: r 없음 = 매주 · '2w' = 격주(기준 날짜 a 의 주부터 2주마다) · 'm' = 매월 a 와 같은 n째 요일 · 'ml' = 매월 마지막 그 요일 */
const DAY = 86400000;
const utcOf = d => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const isoOf = ms => new Date(ms).toISOString().slice(0, 10);
const lastDay = d => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 0)).getUTCDate();
const nth = d => Math.ceil(+d.slice(8, 10) / 7);
const NTH = ['', '첫째', '둘째', '셋째', '넷째'];
export function weekOccurs(it, date) {
  if (!it.r || !it.a) return true;
  if (it.r === '2w') return Math.round((utcOf(date) - utcOf(it.a)) / DAY / 7) % 2 === 0;
  if (it.r === 'm') return nth(date) === nth(it.a);
  if (it.r === 'ml') return +date.slice(8, 10) + 7 > lastDay(date);
  return true;
}
// 그날 기준으로 고를 수 있는 반복 (다섯째 주는 "마지막"만)
export function weekCycles(date) {
  const n = nth(date);
  return [{ r: '', label: '매주' }, { r: '2w', label: '격주' },
    ...(n <= 4 ? [{ r: 'm', label: '매월 ' + NTH[n] }] : []), { r: 'ml', label: '매월 마지막' }];
}
export function weekCycleLabel(it) {
  if (!it.r || !it.a) return '매주';
  if (it.r === '2w') return '격주';
  if (it.r === 'm') return '매월 ' + NTH[nth(it.a)];
  return '매월 마지막';
}
// 그 달의 월~금 주들 (1일이 주말이면 다음 주부터, 말일이 든 주까지)
export function monthWeeks(date) {
  const first = date.slice(0, 8) + '01', f = utcOf(first);
  let mon = f - ((new Date(f).getUTCDay() + 6) % 7) * DAY;
  if (mon + 4 * DAY < f) mon += 7 * DAY;
  const end = utcOf(date.slice(0, 8) + String(lastDay(date)).padStart(2, '0'));
  const out = [];
  for (; mon <= end; mon += 7 * DAY) out.push([0, 1, 2, 3, 4].map(i => isoOf(mon + i * DAY)));
  return out;
}
export const WEEK_CATS = ['meet', 'prep', 'send', 'etc'];
export function weekCat(it) {
  if (it.c && WEEK_CATS.includes(it.c)) return it.c;
  const t = String(it.t).toLowerCase();
  if (/회의|미팅|컨콜|콜|call|meeting|면담|ojt/.test(t)) return 'meet';
  if (/송부|메일|보고|발송|공유|제출|mail/.test(t)) return 'send';
  if (/자료|준비|정리|작성|검토|업뎃|업데이트/.test(t)) return 'prep';
  return 'etc';
}
export function weekSorted(list) {
  const r = list.map((x, i) => ({ ...x, i, time: weekSplit(x.t).time }));
  return [...r.filter(x => x.time).sort((a, b) => a.time.localeCompare(b.time) || a.i - b.i), ...r.filter(x => !x.time)];
}

/* 헤더 시계: 미국 지역 현재 시각 (서머타임은 시간대 이름으로 자동 반영) */
const WORLD_CLOCKS = [['LV', '라스베가스', 'America/Los_Angeles'], ['MN', '미네소타', 'America/Chicago'], ['NY', '뉴욕', 'America/New_York']];
export function worldClocks(now = new Date()) {
  return WORLD_CLOCKS.map(([city, name, timeZone]) => ({
    city, name, time: new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now),
  }));
}

/* 빨강(변경 표시)은 켠 지 12시간 지나면 자동으로 꺼짐. changed = 켠 시각(ms). 예전 true 는 지금부터 셈 */
export const RED_TTL = 12 * 60 * 60 * 1000;
export function redExpiry(items, now = Date.now()) {
  const u = {};
  for (const i of items) {
    if (i.changed === true) u[`${i.id}/changed`] = now;
    else if (typeof i.changed === 'number' && now - i.changed >= RED_TTL) u[`${i.id}/changed`] = null;
  }
  return u;
}

// 주간업무 → 액션 아이템으로 보낼 것: 오늘부터 7일 안(월~금), 반복이 맞는 날. 글은 "업무 9:30" (시간 뒤로)
const WEEK_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri'];
export function weekDue(week, today, days = 7) {
  const out = [];
  for (let k = 0; k < days; k++) {
    const date = isoOf(utcOf(today) + k * DAY), wd = new Date(utcOf(date)).getUTCDay();
    if (wd === 0 || wd === 6) continue;
    for (const x of weekSorted(week[WEEK_KEYS[wd - 1]] || [])) {
      if (!x.id || !weekOccurs(x, date)) continue;
      const s = weekSplit(x.t);
      out.push({ date, id: x.id, title: s.time ? s.text + ' ' + weekTimeShort(s.time) : s.text });
    }
  }
  return out;
}
// 주간업무 → 액션 아이템 연동 계획 (위 달력이 원본, 아래는 따라감). update() 에 그대로 넣는 값
// · 7일 안 업무: 없으면 만듦(번호 = wk-날짜-업무번호 라 PC·폰이 같이 해도 하나), 글 바뀌면 따라 바꿈
// · 7일 안인데 위에서 빠진 것: 지움 (완료한 건 남김) · 지난 날짜는 그대로
// · 예전 버전이 복사해 둔 같은 날짜·같은 글(연동 표시 없음)은 정리
export function weekSyncPlan(week, items, today, now = Date.now()) {
  const u = {}, byKey = new Map(items.map(i => [i.id, i]));
  const end = isoOf(utcOf(today) + 6 * DAY), want = new Set(), lastOrder = {};
  const nextOrder = date => {
    if (!(date in lastOrder)) lastOrder[date] = Math.max(-1, ...items.filter(i => !i.memo && i.date === date).map(i => i.order ?? 0));
    return ++lastOrder[date];
  };
  for (const x of weekDue(week, today)) {
    const k = `wk-${x.date}-${x.id}`, cur = byKey.get(k);
    want.add(k);
    if (cur) { if (cur.title !== x.title) u[`${k}/title`] = x.title; continue; }
    for (const i of items) if (!i.wk && !i.memo && !i.category && i.date === x.date && i.title === x.title) u[i.id] = null;
    u[k] = { category: '', title: x.title, date: x.date, done: false, wk: x.id, order: nextOrder(x.date), createdAt: now, updatedAt: now };
  }
  for (const i of items) if (i.wk && !i.done && i.date >= today && i.date <= end && !want.has(i.id)) u[i.id] = null;
  return u;
}

/* ---------- 할 일 후보: Claude(DUET)가 u/{key}/inbox 에 올리고, 사용자가 Y/N ---------- */
// 후보 = { title: "고객사 > 제품 > 할 일 MMDD", why: 근거 한 줄, srcKey: Outlook EntryID, createdAt, status: new|yes|no }
// 기한은 글 안에 "1230"처럼 MMDD로 둔다. "12/30"은 앱이 날짜로 바꿔 버리므로 1230으로 고쳐 넣음
export const fixMMDD = text => String(text).replace(/(^|[^\d/])(\d{1,2})\/(\d{1,2})(?![\d/])/g, (m, a, mm, dd) => a + mm.padStart(2, '0') + dd.padStart(2, '0'));
// Claude가 넣는 항목: 무조건 Memo 맨 위 (날짜·액션 아이템 칸은 사용자가 정함)
export function claudeMemo(text, items, today, now, extra = {}) {
  const p = parseQuickInput(fixMMDD(text), today);
  if (!p.title) return null;
  return { category: p.category, title: p.title, done: false, createdAt: now, updatedAt: now, by: 'claude',
    memo: true, order: Math.min(0, ...items.filter(i => i.memo).map(i => i.order ?? 0)) - 1, ...extra };
}
export const srcKeyOf = s => String(s ?? '').trim().replace(/^outlook:/i, '');
// 올릴 것 고르기: 이미 올린 메일(Y/N 끝난 것 포함)·이미 항목에 있는 메일·같은 묶음 안 중복·제목 없음은 건너뜀
export function inboxAddPlan(cands, inbox, items, now) {
  const seen = new Set([...Object.values(inbox || {}).map(c => c.srcKey), ...items.map(i => i.srcKey)].filter(Boolean));
  const titles = new Set(Object.values(inbox || {}).filter(c => c.status === 'new').map(c => c.title));
  const add = {}, skipped = [];
  cands.forEach((c, k) => {
    const title = String(c.title ?? '').trim(), srcKey = srcKeyOf(c.srcKey);
    if (!title) return skipped.push({ title, reason: '제목 없음' });
    if (srcKey ? seen.has(srcKey) : titles.has(title)) return skipped.push({ title, reason: '이미 있음' });
    if (srcKey) seen.add(srcKey); else titles.add(title);
    const data = { title, why: String(c.why ?? '').trim(), srcKey, createdAt: now, status: 'new' };
    if (!data.why) delete data.why;
    if (!data.srcKey) delete data.srcKey;
    add['c' + now.toString(36) + k.toString(36).padStart(2, '0')] = data;
  });
  return { add, skipped };
}
// 아직 안 고른 후보, 올린 순서대로
export const inboxNew = inbox => Object.entries(inbox || {}).map(([id, c]) => ({ id, ...c }))
  .filter(c => c.status === 'new').sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0) || a.id.localeCompare(b.id));
// Y/N → u/{key} 에 update() 할 값. Y면 고친 제목(비우면 원래 제목)으로 Memo 맨 위에 항목을 만듦
export function inboxDecide(cand, yes, title, items, today, now, newId) {
  const u = { [`inbox/${cand.id}/status`]: yes ? 'yes' : 'no', [`inbox/${cand.id}/decidedAt`]: now };
  if (!yes) return u;
  const it = claudeMemo(String(title ?? '').trim() || cand.title, items, today, now, cand.srcKey ? { srcKey: cand.srcKey } : {});
  return it ? { [`items/${newId}`]: it, ...u } : u;
}
// 창 닫음(X) = 기록으로 / 복구 = 다시 후보(new)
export const inboxDismiss = (id, now) => ({ [`inbox/${id}/status`]: 'closed', [`inbox/${id}/decidedAt`]: now });
export const inboxRestore = id => ({ [`inbox/${id}/status`]: 'new', [`inbox/${id}/decidedAt`]: null });
// 기록: N·닫음, 고른 시각 최신순 (고른 시각 없는 옛것은 올린 시각)
export const inboxArchive = inbox => Object.entries(inbox || {}).map(([id, c]) => ({ id, ...c, at: c.decidedAt ?? c.createdAt ?? 0 }))
  .filter(c => c.status === 'no' || c.status === 'closed').sort((a, b) => b.at - a.at);
