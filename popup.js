// 할 일 후보 작은 창 (PC 앱이 후보마다 하나씩 띄움): 제목 고치고 Y = Memo에 추가 / N = 버림 / 메일 = Outlook에서 원본 열기
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getDatabase, ref, onValue, update, get, push } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js';
import { firebaseConfig } from './firebase-config.js';
import { ymd, inboxDecide, inboxDismiss } from './core.js?v=20261223b';

const db = getDatabase(initializeApp(firebaseConfig));
const host = window.chrome && window.chrome.webview;
const key = localStorage.getItem('ai-key');
const id = new URLSearchParams(location.search).get('id');
const $ = s => document.getElementById(s);
const close = () => host ? host.postMessage('close') : window.close();

let cand = null, busy = false;
if (!key || !id) close();
else onValue(ref(db, `u/${key}/inbox/${id}`), snap => {
  const c = snap.val();
  if (!c || c.status !== 'new') { if (!busy) close(); return; }   // 다른 기기에서 이미 골랐으면 닫힘
  const first = !cand;
  cand = { id, ...c };
  if (first) {
    $('ctitle').value = c.title;
    $('cwhy').textContent = c.why || '';
    $('cwhy').title = c.why || '';
    $('cmail').hidden = !c.srcKey || !host;
    $('cand').hidden = false;
    if (document.hasFocus()) $('cyes').focus();   // 창이 나타날 땐 하던 일의 포커스를 뺏지 않음 (창을 누르면 그때)
  }
});

async function decide(yes) {
  if (!cand || busy) return;
  busy = true;
  try {
    const items = yes ? Object.entries((await get(ref(db, `u/${key}/items`))).val() || {}).map(([i, v]) => ({ id: i, ...v })) : [];
    await update(ref(db, `u/${key}`), inboxDecide(cand, yes, $('ctitle').value, items, ymd(new Date()), Date.now(), push(ref(db, `u/${key}/items`)).key));
    close();
  } catch (e) {
    busy = false;
    $('cwhy').textContent = '저장 실패: ' + e.message;
  }
}
$('cyes').onclick = () => decide(true);
$('cno').onclick = () => decide(false);
window.addEventListener('focus', () => { if (document.activeElement === document.body) $('cyes').focus(); });
// 창 X로 닫으면 PC 앱이 'dismiss'를 보냄 → 기록(설정 > 후보 기록)으로 옮긴 뒤 닫힘
if (host) host.addEventListener('message', async e => {
  if (e.data !== 'dismiss' || busy) return;
  busy = true;
  try { await update(ref(db, `u/${key}`), inboxDismiss(id, Date.now())); } catch { }
  close();
});
$('cmail').onclick = () => cand && cand.srcKey && host.postMessage('mail:' + cand.srcKey);

// 키보드: 제목 칸에선 Enter = Y · Esc = 칸 나가기 / 밖에선 Y·N·Enter (한글 입력 상태여도 키 위치로)
document.addEventListener('keydown', e => {
  if (e.isComposing) return;
  if (e.target.id === 'ctitle') {
    if (e.key === 'Enter') { e.preventDefault(); decide(true); }
    if (e.key === 'Escape') $('cyes').focus();
    return;
  }
  if (e.code === 'KeyY' || (e.key === 'Enter' && e.target.tagName !== 'BUTTON')) { e.preventDefault(); decide(true); }
  else if (e.code === 'KeyN') { e.preventDefault(); decide(false); }
});
