// 웹앱 API 자동 시험
// 실행: TEST_ID=아이디 TEST_PW=비밀번호 node tests/api-test.mjs
//       (선택) TEST_VIEW_ID / TEST_VIEW_PW = '열람' 권한 계정
// 계정 정보는 환경변수로만 받는다 — 파일에 적지 않는다.
// 계정이 없으면 '로그인 없이는 거부되는지'만 시험한다.
// 시험으로 만든 지출은 끝에 자동으로 삭제(상태=삭제) 처리한다.
import { readFileSync } from 'node:fs';

const cfg = readFileSync(new URL('../config.js', import.meta.url), 'utf8');
const URL_ = cfg.match(/WEB_APP_URL:\s*'([^']+)'/)[1];

let pass = 0, fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log('  ✔', name); }
  else { fail++; console.log('  ✘', name, detail); }
}

let TOKEN = '';
const created = [];
async function call(action, payload, rawBody, token = TOKEN) {
  const res = await fetch(URL_, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: rawBody ?? JSON.stringify({ action, token, payload }),
    redirect: 'follow'
  });
  const text = await res.text();
  let r;
  try { r = JSON.parse(text); }
  catch { throw new Error(`JSON 아님 (HTTP ${res.status}): ${text.slice(0, 200)}`); }
  if (action === 'create' && r.ok) created.push(r.data.id);
  return r;
}

const sum = (arr, f) => arr.reduce((a, x) => a + f(x), 0);

// ── 10단계: 로그인 ──
console.log('[로그인 없이 거부]');
for (const a of ['meta', 'list', 'history', 'create', 'update', 'delete']) {
  const r = await call(a, {}, undefined, '');
  check(`${a} 토큰 없음 → AUTH`, r.ok === false && r.code === 'AUTH', JSON.stringify(r));
}
const fake = await call('list', {}, undefined, 'x'.repeat(64));
check('가짜 토큰 → AUTH', fake.ok === false && fake.code === 'AUTH');
const noPw = await call('login', { id: 'nobody' });
check('비밀번호 없이 로그인 → 거부', noPw.ok === false);

console.log('[무차별 대입 잠금 (없는 아이디로 시험)]');
const ghost = 'ghost-' + Date.now();
for (let i = 0; i < 5; i++) await call('login', { id: ghost, pw: 'wrong' + i });
const locked = await call('login', { id: ghost, pw: 'wrong' });
check('5번 실패 후 잠금 안내', locked.ok === false && locked.error.includes('잠겼'), JSON.stringify(locked));

const { TEST_ID, TEST_PW, TEST_VIEW_ID, TEST_VIEW_PW } = process.env;
if (!TEST_ID || !TEST_PW) {
  console.log('\n※ TEST_ID / TEST_PW 가 없어 로그인 이후 시험은 건너뜀');
  console.log(`\n결과: 통과 ${pass} / 실패 ${fail}`);
  process.exit(fail ? 1 : 0);
}

console.log('[로그인]');
const wrong = await call('login', { id: TEST_ID, pw: TEST_PW + '#틀림' });
check('틀린 비밀번호 → 거부(같은 문구)', wrong.ok === false && wrong.error.includes('올바르지 않'));
const login = await call('login', { id: TEST_ID, pw: TEST_PW });
check('로그인 성공 + 토큰', login.ok && typeof login.data.token === 'string' && login.data.token.length >= 32, JSON.stringify(login));
const me = login.data?.user;
check('수정 권한 계정', me?.권한 === '수정', JSON.stringify(me));
TOKEN = login.data?.token || '';
const login2 = await call('login', { id: TEST_ID, pw: TEST_PW });
check('해시로 바뀐 뒤에도 같은 비밀번호로 로그인', login2.ok === true);

// ── 2단계: 조회 API ──
console.log('[meta]');
const meta = await call('meta', {});
check('ok', meta.ok, JSON.stringify(meta));
check('부서 3개', meta.data?.depts.length === 3, meta.data?.depts);
check('항목 4개', meta.data?.items.length === 4, meta.data?.items);
check('예산 12행', meta.data?.budgets.length === 12);

console.log('[list 전체]');
const all = await call('list', {});
check('ok', all.ok, JSON.stringify(all).slice(0, 300));
const ex = all.data.expenses, sm = all.data.summary;
check('정상 지출 30건 이상', ex.length >= 30, ex.length);
check('모두 상태=정상', ex.every(x => x.상태 === '정상'));
check('일자 내림차순', ex.every((x, i) => i === 0 || ex[i - 1].일자 >= x.일자));
check('집행률 표 12행', sm.length === 12);
check('집행액 합계 = 지출 합계', sum(sm, s => s.집행액) === sum(ex, x => x.금액));
check('행별 집행액·잔액·집행률 재계산 일치', sm.every(s => {
  const used = sum(ex.filter(x => x.부서 === s.부서 && x.항목 === s.항목), x => x.금액);
  return used === s.집행액 && s.잔액 === s.연간예산 - used &&
    s.집행률 === Math.round(used / s.연간예산 * 1000) / 10;
}));
const ids = ex.map(x => x.ID);
check('ID 중복 없음', new Set(ids).size === ids.length);

console.log('[list 필터]');
const d = await call('list', { dept: '관리팀' });
check('부서 필터', d.ok && d.data.expenses.every(x => x.부서 === '관리팀') && d.data.summary.length === 4);
const di = await call('list', { dept: '관리팀', item: '출장비' });
check('부서+항목 필터 → 1행', di.ok && di.data.summary.length === 1);
const p = await call('list', { from: '2026-03-01', to: '2026-03-31' });
check('기간 필터', p.ok && p.data.expenses.length > 0 &&
  p.data.expenses.every(x => x.일자 >= '2026-03-01' && x.일자 <= '2026-03-31'));
check('기간 필터에도 연간예산 유지', p.ok && sum(p.data.summary, s => s.연간예산) === sum(sm, s => s.연간예산));

console.log('[오류 처리]');
const bad = await call('nope', {});
check('알 수 없는 action → ok:false', bad.ok === false && !!bad.error);
const badJson = await call(null, null, '이건 JSON 아님');
check('JSON 아닌 본문 → ok:false', badJson.ok === false);
const badDate = await call('list', { from: '2026-13-40' });
check('잘못된 날짜 → ok:false', badDate.ok === false);
const rev = await call('list', { from: '2026-05-01', to: '2026-04-01' });
check('시작일>종료일 → ok:false', rev.ok === false);

// ── 4단계: 등록 ──
// 시험 데이터는 내용에 [자동시험] 을 붙인다 (7단계 후 setupSheets 로 초기화 가능)
const base = { 일자: '2026-12-01', 부서: '생산팀', 항목: '소모품비', 금액: 10000, 내용: '[자동시험] 정상 등록', 작성자: '시험봇' };

console.log('[create 정상]');
const before = (await call('list', {})).data.expenses;
const c1 = await call('create', base);
check('ok + ID 형식', c1.ok && /^E-\d{4,}$/.test(c1.data.id), JSON.stringify(c1));
check('예산 여유 → 경고 없음', c1.ok && !c1.warning, c1.warning);
const maxBefore = Math.max(...before.map(x => Number(x.ID.slice(2))));
check('ID = 기존 최대 + 1 이상', c1.ok && Number(c1.data.id.slice(2)) > maxBefore);
const after = (await call('list', {})).data.expenses;
const saved = after.find(x => x.ID === c1.data?.id);
check('목록에 반영(정상 상태·값 일치)', saved && saved.상태 === '정상' && saved.금액 === 10000 &&
  saved.일자 === '2026-12-01' && saved.작성자 === me.이름, JSON.stringify(saved));
check('정상 건수 +1', after.length === before.length + 1);

console.log('[create 검증 거부]');
const bads = [
  ['금액 0', { 금액: 0 }],
  ['금액 음수', { 금액: -5000 }],
  ['금액 소수', { 금액: 1.5 }],
  ['금액 문자', { 금액: 'abc' }],
  ['금액 없음', { 금액: '' }],
  ['미등록 부서', { 부서: '영업팀' }],
  ['미등록 항목', { 항목: '간식비' }],
  ['없는 날짜', { 일자: '2026-02-30' }],
  ['날짜 형식', { 일자: '2026/03/01' }],
  ['내용 200자 초과', { 내용: 'x'.repeat(201) }]
];
for (const [name, patch] of bads) {
  const r = await call('create', { ...base, ...patch });
  check(`${name} → 거부`, r.ok === false && !!r.error, JSON.stringify(r));
}
const afterBad = (await call('list', {})).data.expenses;
check('거부된 요청은 저장 안 됨', afterBad.length === after.length);

console.log('[create 예산 초과 경고]');
// 관리팀 출장비는 이미 107.5% → 소액 등록해도 경고가 나와야 함
const over = await call('create', { ...base, 부서: '관리팀', 항목: '출장비', 금액: 1000, 내용: '[자동시험] 초과 경고' });
check('저장됨 + warning', over.ok && typeof over.warning === 'string' && over.warning.includes('예산 초과'), JSON.stringify(over));

console.log('[create 수식 주입 방지]');
const fx = await call('create', { ...base, 내용: '=1+1' });
const fxRow = fx.ok && (await call('list', {})).data.expenses.find(x => x.ID === fx.data.id);
check('수식이 계산되지 않고 글자 그대로 저장', fxRow && fxRow.내용 === '=1+1', JSON.stringify(fxRow));
check('작성자 = 로그인한 사람(입력값 무시)', fxRow && fxRow.작성자 === me.이름);

// ── 5단계: 수정 ──
const listNow = async () => (await call('list', {})).data.expenses;
const findRow = async id => (await listNow()).find(x => x.ID === id);

console.log('[update 정상]');
const u0 = await call('create', { ...base, 내용: '[자동시험] 수정 대상' });
const cntBeforeUpdate = (await listNow()).length;
const orig = await findRow(u0.data.id);
check('응답에 내부 행번호(_row) 노출 안 됨', orig && !('_row' in orig));
const u1 = await call('update', { id: u0.data.id, ...base, 금액: 25000, 내용: '[자동시험] 수정됨', 일자: '2026-12-02' });
check('ok', u1.ok && u1.data.id === u0.data.id && !u1.data.unchanged, JSON.stringify(u1));
const ed = await findRow(u0.data.id);
check('값 반영(금액·내용·일자)', ed && ed.금액 === 25000 && ed.내용 === '[자동시험] 수정됨' && ed.일자 === '2026-12-02', JSON.stringify(ed));
check('ID·상태·작성자 유지', ed && ed.ID === orig.ID && ed.상태 === '정상' && ed.작성자 === orig.작성자);
check('수정일시 갱신(이전 이상)', ed && ed.수정일시 >= orig.수정일시);
check('건수 변화 없음(새 행 안 생김)', (await listNow()).length === cntBeforeUpdate);

console.log('[update 변경 없음]');
const same = await call('update', { id: ed.ID, 일자: ed.일자, 부서: ed.부서, 항목: ed.항목, 금액: ed.금액, 내용: ed.내용 });
check('unchanged 응답', same.ok && same.data.unchanged === true, JSON.stringify(same));

console.log('[update 거부]');
const ue1 = await call('update', { id: 'E-9999', ...base });
check('없는 ID → 거부', ue1.ok === false, JSON.stringify(ue1));
const ue2 = await call('update', { ...base });
check('ID 없음 → 거부', ue2.ok === false);
const ue3 = await call('update', { id: ed.ID, ...base, 금액: -1 });
check('음수 금액 → 거부', ue3.ok === false);
const ue4 = await call('update', { id: ed.ID, ...base, 부서: '영업팀' });
check('미등록 부서 → 거부', ue4.ok === false);
const still = await findRow(ed.ID);
check('거부 후 값 그대로', still && still.금액 === 25000 && still.부서 === '생산팀');

console.log('[update 예산 초과 경고]');
const uo = await call('update', { id: ed.ID, ...base, 부서: '관리팀', 항목: '출장비', 금액: 1000, 내용: '[자동시험] 수정→초과' });
check('저장됨 + warning', uo.ok && typeof uo.warning === 'string' && uo.warning.includes('예산 초과'), JSON.stringify(uo));

// ── 6단계: 삭제 ──
console.log('[delete 정상]');
const d0 = await call('create', { ...base, 금액: 7000, 내용: '[자동시험] 삭제 대상' });
const s0 = (await call('list', { dept: '생산팀', item: '소모품비' })).data.summary[0];
const cntBeforeDel = (await listNow()).length;
const d1 = await call('delete', { id: d0.data.id });
check('ok', d1.ok && d1.data.id === d0.data.id, JSON.stringify(d1));
check('목록에서 빠짐', !(await findRow(d0.data.id)));
check('정상 건수 -1', (await listNow()).length === cntBeforeDel - 1);
const s1 = (await call('list', { dept: '생산팀', item: '소모품비' })).data.summary[0];
check('집행액에서 금액만큼 빠짐', s1.집행액 === s0.집행액 - 7000, `${s0.집행액} → ${s1.집행액}`);

console.log('[delete 후 행 유지 확인]');
const d2 = await call('delete', { id: d0.data.id });
check('다시 삭제 → "이미 삭제" (행은 남아 있음)', d2.ok === false && d2.error.includes('이미 삭제'), JSON.stringify(d2));
const d3 = await call('update', { id: d0.data.id, ...base });
check('삭제된 건 수정 → 거부', d3.ok === false && d3.error.includes('삭제된'), JSON.stringify(d3));

console.log('[delete 거부]');
const d4 = await call('delete', { id: 'E-9999' });
check('없는 ID → 거부', d4.ok === false && d4.error.includes('찾을 수 없'));
const d5 = await call('delete', {});
check('ID 없음 → 거부', d5.ok === false);

console.log('[삭제 후 ID 재사용 없음]');
const d6 = await call('create', { ...base, 내용: '[자동시험] 삭제 후 등록' });
check('새 ID > 삭제된 ID', d6.ok && Number(d6.data.id.slice(2)) > Number(d0.data.id.slice(2)), `${d0.data.id} → ${d6.data?.id}`);

// ── 7단계: 변경이력 ──
const hist = async (p = {}) => (await call('history', p)).data;

console.log('[history 한 건의 일생: 등록→수정→삭제]');
const h0 = await call('create', { ...base, 금액: 3000, 내용: '[자동시험] 이력 대상' });
await call('update', { id: h0.data.id, ...base, 금액: 4000, 내용: '[자동시험] 이력 대상' });
await call('delete', { id: h0.data.id });
const hr = await hist({ id: h0.data.id });
check('이력 3건', hr.rows.length === 3 && hr.total === 3, JSON.stringify(hr).slice(0, 300));
check('최신순: 삭제→수정→등록', hr.rows.map(h => h.작업).join() === '삭제,수정,등록');
const [hDel, hUpd, hNew] = hr.rows;
check('등록: 이전값 없음, 새값 일치', hNew.이전값 === null && hNew.새값.ID === h0.data.id && hNew.새값.금액 === 3000 && hNew.새값.상태 === '정상');
check('수정: 금액 3000 → 4000', hUpd.이전값.금액 === 3000 && hUpd.새값.금액 === 4000);
check('삭제: 상태 정상 → 삭제', hDel.이전값.상태 === '정상' && hDel.새값.상태 === '삭제' && hDel.새값.금액 === 4000);
check('일시 형식', hr.rows.every(h => /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(h.일시)));
check('작업자 = 로그인한 사람', hr.rows.every(h => h.작업자 === `${me.이름} (${me.아이디})`), hr.rows.map(h => h.작업자).join());

console.log('[history 기록 안 되는 경우]');
const totalBefore = (await hist({ limit: 1 })).total;
await call('create', { ...base, 금액: -1 });                       // 검증 거부
await call('delete', { id: h0.data.id });                          // 이미 삭제
const hu = await call('create', { ...base, 내용: '[자동시험] 변경없음 대상' });
const totalMid = (await hist({ limit: 1 })).total;
const hx = (await listNow()).find(x => x.ID === hu.data.id);
await call('update', { id: hx.ID, 일자: hx.일자, 부서: hx.부서, 항목: hx.항목, 금액: hx.금액, 내용: hx.내용 });
const totalAfter = (await hist({ limit: 1 })).total;
check('거부된 요청은 이력 없음 (등록 1건만 +1)', totalMid === totalBefore + 1, `${totalBefore} → ${totalMid}`);
check('변경 없는 수정은 이력 없음', totalAfter === totalMid);

console.log('[history 기타]');
const hl = await hist({ limit: 2 });
check('limit 적용', hl.rows.length === 2 && hl.total >= 2);
const hAll = await hist({ limit: 500 });
check('초기 가상 데이터(E-0001~0030)는 이력 대상 아님',
  hAll.rows.every(h => Number(h.대상ID.slice(2)) > 30), hAll.rows.filter(h => Number(h.대상ID.slice(2)) <= 30).map(h => h.대상ID).join());
const hn = await hist({ id: 'E-9999' });
check('없는 ID → 0건', hn.rows.length === 0 && hn.total === 0);

// ── 7단계: 동시 저장 ──
console.log('[동시 등록 10건]');
const N = 10;
const cntBeforeCon = (await listNow()).length;
const histBeforeCon = (await hist({ limit: 1 })).total;
const t0 = Date.now();
const results = await Promise.all(Array.from({ length: N }, (_, i) =>
  call('create', { ...base, 금액: 1000 + i, 내용: `[자동시험] 동시 ${i + 1}` }).catch(e => ({ ok: false, error: e.message }))));
console.log(`    (걸린 시간 ${((Date.now() - t0) / 1000).toFixed(1)}초)`);
const okIds = results.filter(r => r.ok).map(r => r.data.id);
const failed = results.filter(r => !r.ok);
failed.forEach(r => console.log('    실패 응답:', r.error));
check(`성공 ${okIds.length}/${N}`, okIds.length === N);
check('실패가 있다면 잠금 대기 초과 안내뿐', failed.every(r => (r.error || '').includes('저장 중')));
check('ID 모두 다름', new Set(okIds).size === okIds.length, okIds.join());
const afterCon = await listNow();
check('성공 건 모두 목록에 존재(덮어쓰기 없음)', okIds.every(id => afterCon.some(x => x.ID === id)));
check('정상 건수 = 이전 + 성공 수', afterCon.length === cntBeforeCon + okIds.length, `${cntBeforeCon} + ${okIds.length} ≠ ${afterCon.length}`);
const amounts = afterCon.filter(x => okIds.includes(x.ID)).map(x => x.금액).sort();
check('각 건 금액이 섞이지 않음', new Set(amounts).size === okIds.length);
check('이력도 성공 수만큼 추가', (await hist({ limit: 1 })).total === histBeforeCon + okIds.length);

// ── 10단계: 열람 권한 · 로그아웃 ──
if (TEST_VIEW_ID && TEST_VIEW_PW) {
  console.log('[열람 전용 계정]');
  const v = await call('login', { id: TEST_VIEW_ID, pw: TEST_VIEW_PW });
  check('로그인 + 권한=열람', v.ok && v.data.user.권한 === '열람', JSON.stringify(v));
  const vt = v.data?.token;
  check('조회 가능', (await call('list', {}, undefined, vt)).ok === true);
  const vc = await call('create', base, undefined, vt);
  check('등록 거부', vc.ok === false && vc.error.includes('권한'), JSON.stringify(vc));
  const vd = await call('delete', { id: 'E-0001' }, undefined, vt);
  check('삭제 거부', vd.ok === false && vd.error.includes('권한'));
  const vn = await call('notify', { dept: '품질팀' }, undefined, vt);
  check('메일 발송 거부', vn.ok === false && vn.error.includes('권한'));
} else {
  console.log('※ TEST_VIEW_ID / TEST_VIEW_PW 없음 → 열람 권한 시험 건너뜀');
}

// ── 12단계: 담당자 알림 ──
console.log('[알림 미리보기]');
const np0 = await call('notifyPreview', { dept: '생산팀' }, undefined, '');
check('토큰 없음 → AUTH', np0.ok === false && np0.code === 'AUTH');
const npBad = await call('notifyPreview', { dept: '영업팀' });
check('없는 부서 → 거부', npBad.ok === false, JSON.stringify(npBad));
// 데이터에 따라 문제 부서가 달라지므로, 문제가 있는 부서를 찾아서 시험한다
let issueDept = null, np1 = null;
for (const d of ['생산팀', '품질팀', '관리팀']) {
  const r = await call('notifyPreview', { dept: d, memo: '<b>확인</b> 부탁' });
  check(`${d} 미리보기 ok + 제목에 부서`, r.ok && r.data.subject.includes(d), JSON.stringify(r).slice(0, 200));
  if (r.ok && !r.data.hasIssue) check(`${d} 문제 없음 → 제목에 '문제 없음'`, r.data.subject.includes('문제 없음'));
  if (r.ok && r.data.hasIssue && !issueDept) { issueDept = d; np1 = r; }
}
check('문제 있는 부서 1곳 이상', !!issueDept);
check('본문에 문제 내용 포함', np1 && /초과|주의|이상 지출/.test(np1.data.body), np1 && np1.data.body);
check('메모가 글자 그대로 들어감', np1 && np1.data.body.includes('<b>확인</b> 부탁'));
check('받는 사람은 담당자 시트에서만', np1 && Array.isArray(np1.data.to));
const npInject = await call('notifyPreview', { dept: issueDept || '관리팀', to: 'attacker@example.com' });
check('요청에 넣은 주소는 무시', npInject.ok && !npInject.data.to.includes('attacker@example.com'));
if (process.env.TEST_SEND === '1') {
  console.log('[알림 실제 발송 — TEST_SEND=1]');
  const sent = await call('notify', { dept: process.env.TEST_SEND_DEPT || issueDept, memo: '[자동시험] 발송 시험' });
  check('발송 ok', sent.ok === true, JSON.stringify(sent));
  const again = await call('notify', { dept: process.env.TEST_SEND_DEPT || issueDept });
  check('10분 안 재발송 → 거부', again.ok === false && again.error.includes('10분'), JSON.stringify(again));
} else {
  console.log('※ TEST_SEND=1 이 아니라 실제 메일 발송 시험은 건너뜀');
}

console.log('[시험 데이터 정리]');
let cleaned = 0;
for (const id of created) {
  const r = await call('delete', { id });
  if (r.ok || (r.error || '').includes('이미 삭제')) cleaned++;
}
check(`이번 실행에서 만든 ${created.length}건 모두 삭제 처리`, cleaned === created.length);

console.log('[로그아웃]');
await call('logout', {});
const after_ = await call('list', {});
check('로그아웃한 토큰 → AUTH', after_.ok === false && after_.code === 'AUTH');

console.log(`\n결과: 통과 ${pass} / 실패 ${fail}`);
process.exit(fail ? 1 : 0);
