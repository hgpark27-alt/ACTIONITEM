// Action Items 브리지: Claude Code·Duet가 Action Items 앱(Firebase)에 직접 항목을 넣고 보고 완료한다.
// 앱의 core.js(parseQuickInput, nameToKey)를 그대로 써서 앱에서 직접 친 것과 같은 모양으로 들어간다.
//
//   node ai.mjs add "ATI > Marquis > Lewis 선적방법 회신 1230" [--src-key <메일 EntryID>] [--src-thread "<스레드 제목>"] [--note "한 줄"]
//   새 항목은 무조건 Memo 칸으로 들어간다. 날짜(액션 아이템 칸)는 사용자가 앱에서 직접 정한다.
//   기한은 글 안에 "1230"처럼 MMDD로 쓴다. "12/30"처럼 쓰면 앱이 날짜로 바꿔 버리므로 브리지가 "1230"으로 고쳐 넣는다.
//   node ai.mjs list [--all] [--json]      열린 항목(완료 안 된 액션 아이템), 며칠째인지
//   node ai.mjs done <id>  /  node ai.mjs undone <id>  /  node ai.mjs del <id>  (by:claude 로 넣은 항목만 지움)
//   node ai.mjs find --src-thread "<스레드 제목>"
//
//   할 일 후보 (앱이 PC에 팝업으로 띄우고 사용자가 Y/N. Y면 Memo 맨 위에 들어감):
//   node ai.mjs inbox-add <후보.json>     [{ "title": "고객사 > 제품 > 할 일 1230", "why": "근거 한 줄", "srcKey": "<EntryID>" }, ...]
//                                         이미 올린 메일(srcKey, Y/N 끝난 것 포함)·이미 항목에 있는 메일은 건너뜀. 쓰기는 PATCH 한 번
//   node ai.mjs inbox-list [--days 14]    최근 후보와 Y/N 결과 (new = 아직 안 고름, closed = 창 닫음. N·closed는 앱 설정 > 후보 기록에서 복구 가능)
// 사용자 이름은 앱에 입력한 이름(기본 RDRG). 바꾸려면 환경변수 AI_NAME.
import { readFileSync } from 'node:fs';
import { nameToKey, claudeMemo, inboxAddPlan } from '../core.js';

const DB = 'https://actionitem-hg27-default-rtdb.asia-southeast1.firebasedatabase.app';
const NAME = process.env.AI_NAME || 'RDRG';
const ymd = d => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const today = () => ymd(new Date());
const args = process.argv.slice(2);
const opt = (k, d = null) => { const i = args.indexOf('--' + k); return i >= 0 ? (args[i + 1] ?? true) : d; };
const flag = k => args.includes('--' + k);

const key = await nameToKey(NAME);
const url = (p, base = 'items') => `${DB}/u/${key}/${base}${p}.json`;
async function req(p, method = 'GET', body, base) {
  const r = await fetch(url(p, base), { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!r.ok) throw new Error(`${method} ${p} -> ${r.status} ${await r.text()}`);
  return r.json();
}
const all = async () => Object.entries((await req('')) || {}).map(([id, v]) => ({ id, ...v }));
const age = it => Math.floor((Date.now() - (it.createdAt || Date.now())) / 864e5);
const open = items => items.filter(i => !i.done && !i.wk);   // 메모와 액션 아이템 둘 다 (주간업무 자동 항목 제외)
const show = i => `${i.id} | ${i.memo ? 'Memo' : (i.date || 'Pending')} | ${age(i)}일째 | ${i.category ? i.category + ' > ' : ''}${i.title}${i.srcThread ? ' | 메일: ' + i.srcThread : ''}`;

const cmd = args[0];
try {
  if (cmd === 'add') {
    const text = args[1];
    if (!text) throw new Error('넣을 글이 없음');
    const thread = opt('src-thread');
    const items = await all();
    if (thread) {   // 같은 메일 스레드로 이미 열린 항목이 있으면 다시 넣지 않음
      const dup = open(items).find(i => i.srcThread === thread);
      if (dup) { console.log('SKIP | 이미 있음 | ' + show(dup)); process.exit(0); }
    }
    const data = claudeMemo(text, items, today(), Date.now());   // Memo 맨 위 (앱의 후보 Y와 같은 모양)
    if (!data) throw new Error('제목을 못 읽음');
    if (thread) data.srcThread = thread;
    if (opt('src-key')) data.srcKey = String(opt('src-key')).replace(/^outlook:/, '');
    if (opt('note')) data.note = opt('note');
    const r = await req('', 'POST', data);
    console.log('OK | 추가 | ' + show({ id: r.name, ...data }));
  } else if (cmd === 'list') {
    const items = await all();
    const list = (flag('all') ? items : open(items)).sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || (a.order ?? 0) - (b.order ?? 0));
    if (flag('json')) console.log(JSON.stringify(list.map(i => ({ ...i, age: age(i) }))));
    else { list.forEach(i => console.log(show(i))); console.log(`열린 항목 ${list.length}개`); }
  } else if (cmd === 'done' || cmd === 'undone') {
    const id = args[1], done = cmd === 'done';
    await req('/' + id, 'PATCH', { done, doneAt: done ? Date.now() : null, updatedAt: Date.now(), changed: Date.now() });
    console.log(`OK | ${done ? '완료' : '완료 해제'} | ${id}`);
  } else if (cmd === 'del') {
    const id = args[1], it = await req('/' + id);
    if (!it) throw new Error('없는 항목');
    if (it.by !== 'claude') throw new Error('사용자가 직접 넣은 항목은 지우지 않음');
    await req('/' + id, 'DELETE');
    console.log('OK | 삭제 | ' + id);
  } else if (cmd === 'find') {
    const t = opt('src-thread');
    open(await all()).filter(i => i.srcThread === t).forEach(i => console.log(show(i)));
  } else if (cmd === 'inbox-add') {
    if (!args[1]) throw new Error('후보 파일 경로가 없음');
    let cands = JSON.parse(readFileSync(args[1], 'utf8').replace(/^\uFEFF/, ''));
    if (!Array.isArray(cands)) cands = [cands];
    const [inbox, items] = await Promise.all([req('', 'GET', undefined, 'inbox'), all()]);
    const { add, skipped } = inboxAddPlan(cands, inbox, items, Date.now());
    if (Object.keys(add).length) await req('', 'PATCH', add, 'inbox');
    Object.values(add).forEach(c => console.log('OK | 올림 | ' + c.title));
    skipped.forEach(c => console.log(`SKIP | ${c.reason} | ${c.title}`));
    console.log(`올림 ${Object.keys(add).length}개, 건너뜀 ${skipped.length}개`);
  } else if (cmd === 'inbox-list') {
    const days = +opt('days', 14), from = Date.now() - days * 864e5;
    const list = Object.entries((await req('', 'GET', undefined, 'inbox')) || {}).map(([id, c]) => ({ id, ...c }))
      .filter(c => c.status === 'new' || (c.createdAt ?? 0) >= from).sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
    list.forEach(c => console.log(`${c.status} | ${ymd(new Date(c.createdAt ?? 0)).slice(5)} | ${c.title} | ${c.srcKey || '-'}`));
    const n = s => list.filter(c => c.status === s).length;
    console.log(`최근 ${days}일: 안 고름 ${n('new')} · Y ${n('yes')} · N ${n('no')} · 창 닫음 ${n('closed')}`);
  } else {
    console.log('사용: add | list | done | undone | del | find | inbox-add | inbox-list  (파일 맨 위 설명 참고)');
  }
} catch (e) { console.log('FAIL | ' + e.message); process.exit(1); }
