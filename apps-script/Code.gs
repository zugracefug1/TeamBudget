/**
 * 팀 예산관리 — Apps Script 서버 코드
 *
 * 보안 (prd.md 7장)
 *  - 웹앱은 "실행: 나 / 액세스: 모든 사용자" 로 배포되지만, login 외 모든 요청은
 *    '계정' 시트로 서버가 확인한 로그인 토큰이 있어야 처리한다.
 *  - 비밀번호는 첫 로그인 때 솔트+SHA-256(반복) 값으로 바꿔 저장한다.
 *  - 스프레드시트 자체에 접근 권한이 있는 사람은 시트를 직접 고칠 수 있고, 그 변경은 변경이력에 남지 않는다.
 */

// ───────────────────────── 공통 상수 ─────────────────────────
var SHEET = {
  BUDGET: '예산',
  EXPENSE: '지출',
  HISTORY: '변경이력',
  ACCOUNT: '계정',
  CONTACT: '담당자',
  MAILLOG: '발송이력'
};

var HEADERS = {
  BUDGET: ['부서', '항목', '연간예산'],
  EXPENSE: ['ID', '일자', '부서', '항목', '금액', '내용', '작성자', '상태', '수정일시'],
  HISTORY: ['일시', '작업', '대상ID', '이전값', '새값', '작업자'],
  ACCOUNT: ['아이디', '비밀번호', '이름', '권한', '사용'],
  CONTACT: ['부서', '담당자', '이메일', '참조(CC)', '사용'],
  MAILLOG: ['일시', '부서', '받는사람', '참조', '제목', '보낸사람', '결과']
};

var MAIL = {
  APP_URL: 'https://zugracefug1.github.io/TeamBudget/', // 메일 본문의 바로가기 (공개 주소)
  SAME_DEPT_GAP_SEC: 600,     // 같은 부서로 10분 안에 다시 보내지 않음
  MEMO_MAX: 500,
  ANOMALY_MULTIPLE: 5, ANOMALY_MIN: 1000000
};

var ROLE = { EDIT: '수정', VIEW: '열람' };
var AUTH = {
  SESSION_SEC: 21600,   // 로그인 유지 6시간 (CacheService 최대치)
  MAX_FAIL: 5,          // 같은 아이디로 연속 실패 허용 횟수
  LOCKOUT_SEC: 600,     // 초과 시 10분 잠금
  HASH_ROUNDS: 300,     // 비밀번호 해시 반복 횟수
  HASH_PREFIX: 'sha256$'
};

var STATUS = { NORMAL: '정상', DELETED: '삭제' };
var TZ = 'Asia/Seoul';

// ───────────────────────── 가상 데이터 ─────────────────────────
// 실제 조직·사람과 무관한 가상 값이다.
var SAMPLE_BUDGETS = [
  ['생산팀', '소모품비', 12000000],
  ['생산팀', '교육비', 5000000],
  ['생산팀', '출장비', 8000000],
  ['생산팀', '회의비', 2000000],
  ['품질팀', '소모품비', 6000000],
  ['품질팀', '교육비', 4000000],
  ['품질팀', '출장비', 5000000],
  ['품질팀', '회의비', 1500000],
  ['관리팀', '소모품비', 3000000],
  ['관리팀', '교육비', 3000000],
  ['관리팀', '출장비', 2000000], // 지출 합계 2,150,000 → 107.5% (초과 표시 시험용)
  ['관리팀', '회의비', 1000000]  // 지출 합계   950,000 →  95.0% (초과 경고 시험용)
];

// [일자, 부서, 항목, 금액, 내용, 작성자]
var SAMPLE_EXPENSES = [
  ['2026-01-08', '생산팀', '소모품비', 1250000, '공구·장갑 구매', '홍길동'],
  ['2026-01-15', '품질팀', '교육비', 600000, '측정기기 교육', '김철수'],
  ['2026-01-22', '관리팀', '회의비', 180000, '신년 회의 다과', '이영희'],
  ['2026-02-03', '생산팀', '출장비', 820000, '협력사 방문', '홍길동'],
  ['2026-02-12', '품질팀', '소모품비', 430000, '시약 구매', '김철수'],
  ['2026-02-20', '관리팀', '출장비', 650000, '본사 출장', '이영희'],
  ['2026-03-05', '생산팀', '교육비', 900000, '안전교육 외부강사', '박민수'],
  ['2026-03-14', '품질팀', '출장비', 760000, '고객사 품질회의', '최지우'],
  ['2026-03-25', '관리팀', '소모품비', 270000, '사무용품', '이영희'],
  ['2026-04-02', '생산팀', '소모품비', 2100000, '설비 소모 부품', '박민수'],
  ['2026-04-10', '생산팀', '회의비', 240000, '공정 개선 회의', '홍길동'],
  ['2026-04-18', '품질팀', '회의비', 150000, '분기 품질회의', '최지우'],
  ['2026-04-28', '관리팀', '교육비', 500000, '회계 실무 교육', '정수빈'],
  ['2026-05-07', '생산팀', '출장비', 1150000, '장비 시운전 출장', '박민수'],
  ['2026-05-16', '품질팀', '소모품비', 880000, '검사 지그 제작', '김철수'],
  ['2026-05-27', '관리팀', '회의비', 260000, '상반기 점검 회의', '정수빈'],
  ['2026-06-04', '생산팀', '소모품비', 1640000, '윤활유 구매', '홍길동'],
  ['2026-06-13', '품질팀', '교육비', 1200000, '품질 자격 과정', '최지우'],
  ['2026-06-24', '관리팀', '출장비', 720000, '교육 참석 출장', '정수빈'],
  ['2026-07-03', '생산팀', '교육비', 450000, '신입 직무교육', '박민수'],
  ['2026-07-15', '품질팀', '출장비', 980000, '협력사 감사', '김철수'],
  ['2026-07-29', '관리팀', '소모품비', 340000, '프린터 토너', '이영희'],
  ['2026-08-06', '생산팀', '회의비', 320000, '하계 안전회의', '홍길동'],
  ['2026-08-19', '품질팀', '소모품비', 560000, '샘플 보관함', '최지우'],
  ['2026-08-28', '관리팀', '출장비', 780000, '지사 업무협의', '이영희'],
  ['2026-09-09', '생산팀', '출장비', 940000, '기술 세미나 참석', '박민수'],
  ['2026-09-22', '관리팀', '회의비', 310000, '예산 편성 회의', '정수빈'],
  ['2026-10-14', '품질팀', '회의비', 210000, '고객 클레임 회의', '김철수'],
  ['2026-10-27', '생산팀', '소모품비', 1480000, '안전용품 보충', '홍길동'],
  ['2026-11-12', '관리팀', '회의비', 200000, '연말 점검 회의', '정수빈']
];

// ───────────────────────── 시트 초기화 ─────────────────────────
/**
 * 편집기에서 직접 실행하는 함수.
 * 시트 3개를 만들고(이미 있으면 내용을 지우고) 머리글과 가상 데이터를 넣는다.
 * 변경이력은 머리글만 남긴다(초기 데이터는 이력 대상 아님).
 */
function setupSheets() {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var now = nowText_();

    // 예산
    var budget = resetSheet_(ss, SHEET.BUDGET, HEADERS.BUDGET);
    budget.getRange(2, 1, SAMPLE_BUDGETS.length, HEADERS.BUDGET.length).setValues(SAMPLE_BUDGETS);
    budget.getRange(2, 3, SAMPLE_BUDGETS.length, 1).setNumberFormat('#,##0');

    // 지출 — ID·일자·수정일시는 날짜 자동 변환을 막으려고 텍스트 서식으로 저장
    var expense = resetSheet_(ss, SHEET.EXPENSE, HEADERS.EXPENSE);
    expense.getRange('A:B').setNumberFormat('@');
    expense.getRange('I:I').setNumberFormat('@');
    var rows = SAMPLE_EXPENSES.map(function (e, i) {
      return [makeId_(i + 1), e[0], e[1], e[2], e[3], e[4], e[5], STATUS.NORMAL, now];
    });
    expense.getRange(2, 1, rows.length, HEADERS.EXPENSE.length).setValues(rows);
    expense.getRange(2, 5, rows.length, 1).setNumberFormat('#,##0');

    // 변경이력
    var history = resetSheet_(ss, SHEET.HISTORY, HEADERS.HISTORY);
    history.getRange('A:A').setNumberFormat('@');

    // 기본으로 생기는 빈 "시트1" 정리
    ss.getSheets().forEach(function (s) {
      var name = s.getName();
      if (name !== SHEET.BUDGET && name !== SHEET.EXPENSE && name !== SHEET.HISTORY &&
          s.getLastRow() === 0 && ss.getSheets().length > 1) {
        ss.deleteSheet(s);
      }
    });

    SpreadsheetApp.flush();
    Logger.log('setupSheets 완료: 예산 %s행, 지출 %s행, 변경이력 0행',
      SAMPLE_BUDGETS.length, rows.length);
  } finally {
    lock.releaseLock();
  }
}

// ───────────────────────── 웹앱 진입점 ─────────────────────────
/**
 * 화면은 POST + Content-Type: text/plain 으로 {action, payload} JSON 문자열을 보낸다.
 * (text/plain 이라 CORS 사전요청이 생기지 않는다)
 * 응답: { ok:true, data, warning? } 또는 { ok:false, error }
 */
function doPost(e) {
  try {
    var body = parseBody_(e);
    if (body.action === 'login') return json_(apiLogin_(body.payload || {}));
    if (body.action === 'logout') return json_(apiLogout_(body.token));
    var handler = ACTIONS[body.action];
    if (!handler) throw new UserError_('알 수 없는 요청입니다: ' + body.action);
    var user = authenticate_(body.token);
    if (WRITE_ACTIONS[body.action] && user.권한 !== ROLE.EDIT) {
      throw new UserError_('수정 권한이 없습니다 (열람 전용 계정).');
    }
    return json_(handler(body.payload || {}, user));
  } catch (err) {
    return json_(errorResult_(err));
  }
}

/** 브라우저로 주소를 직접 열었을 때 동작 확인용 */
function doGet() {
  return json_({ ok: true, data: { name: '팀 예산관리 API', usage: 'POST {action, payload}' } });
}

var ACTIONS = {
  meta: apiMeta_,
  list: apiList_,
  create: apiCreate_,
  update: apiUpdate_,
  delete: apiDelete_,
  history: apiHistory_,
  notifyPreview: apiNotifyPreview_,
  notify: apiNotify_
};

var WRITE_ACTIONS = { create: true, update: true, delete: true, notify: true };

var LIMIT = { CONTENT: 200, MAX_AMOUNT: 10000000000 }; // 금액 상한 100억(입력 실수 방지)
var LOCK_WAIT_MS = 30000; // 동시 10건 시험에서 10초는 부족(건당 약 1.1초)

// ───────────────────────── 조회 API ─────────────────────────
/** 부서·항목 목록과 예산표 */
function apiMeta_() {
  var budgets = readBudgets_();
  return {
    ok: true,
    data: {
      depts: unique_(budgets.map(function (b) { return b.부서; })),
      items: unique_(budgets.map(function (b) { return b.항목; })),
      budgets: budgets
    }
  };
}

/**
 * 지출 목록(상태=정상)과 항목별 집행률.
 * payload: { dept?, item?, from?(yyyy-MM-dd), to?(yyyy-MM-dd) }
 * 기간 필터는 집행액에만 적용하고 연간예산은 그대로 둔다.
 */
function apiList_(p) {
  var f = {
    dept: str_(p.dept),
    item: str_(p.item),
    from: optDate_(p.from, '시작일'),
    to: optDate_(p.to, '종료일')
  };
  if (f.from && f.to && f.from > f.to) throw new UserError_('시작일이 종료일보다 늦습니다.');

  var expenses = readExpenses_().filter(function (x) {
    return x.상태 === STATUS.NORMAL && matchFilter_(x, f) &&
      (!f.from || x.일자 >= f.from) && (!f.to || x.일자 <= f.to);
  });
  expenses.sort(function (a, b) {
    return a.일자 < b.일자 ? 1 : a.일자 > b.일자 ? -1 : (a.ID < b.ID ? 1 : -1);
  });

  var spent = {};
  expenses.forEach(function (x) {
    var k = key_(x.부서, x.항목);
    spent[k] = (spent[k] || 0) + x.금액;
  });

  var summary = readBudgets_().filter(function (b) { return matchFilter_(b, f); })
    .map(function (b) {
      var used = spent[key_(b.부서, b.항목)] || 0;
      return {
        부서: b.부서, 항목: b.항목, 연간예산: b.연간예산,
        집행액: used, 잔액: b.연간예산 - used,
        집행률: b.연간예산 > 0 ? Math.round(used / b.연간예산 * 1000) / 10 : 0
      };
    });

  return { ok: true, data: { expenses: expenses.map(stripRow_), summary: summary } };
}

/**
 * 변경이력 조회 (최신순). payload: { id?, limit?(기본 50, 최대 500) }
 * 이전값·새값은 JSON 을 풀어 객체로 돌려준다(등록의 이전값은 null).
 */
function apiHistory_(p) {
  var id = str_(p.id);
  var limit = Math.floor(Number(p.limit) || 50);
  limit = Math.max(1, Math.min(limit, 500));

  var rows = readRows_(SHEET.HISTORY, HEADERS.HISTORY).map(function (r) {
    return {
      일시: dateTimeText_(r.일시), 작업: str_(r.작업), 대상ID: str_(r.대상ID),
      이전값: parseJsonCell_(r.이전값), 새값: parseJsonCell_(r.새값), 작업자: str_(r.작업자), _row: r._row
    };
  }).filter(function (h) { return !id || h.대상ID === id; });

  var total = rows.length;
  rows.sort(function (a, b) { return b._row - a._row; }); // 시트에 추가된 순서의 역순 = 최신순
  rows = rows.slice(0, limit).map(function (h) { delete h._row; return h; });
  return { ok: true, data: { rows: rows, total: total } };
}

function parseJsonCell_(v) {
  var s = str_(v);
  if (!s) return null;
  try { return JSON.parse(s); } catch (e) { return s; }
}

// ───────────────────────── 담당자 알림 메일 ─────────────────────────
/**
 * 편집기에서 직접 1회 실행: '담당자'·'발송이력' 시트를 만들고 메일 발송 권한을 승인받는다.
 * (메일 권한은 사람이 편집기에서 승인해야 해서 웹앱만으로는 켤 수 없다)
 */
function setupContacts() {
  ensureContactSheet_();
  ensureSheet_(SHEET.MAILLOG, HEADERS.MAILLOG);
  Logger.log('담당자 시트 준비 완료. 오늘 남은 메일 발송 가능 수: %s', MailApp.getRemainingDailyQuota());
}

/** 미리보기: 보내지 않고 받는 사람·제목·본문만 돌려준다 */
function apiNotifyPreview_(p, user) {
  var m = buildDeptMail_(str_(p.dept), p.memo, user);
  return { ok: true, data: {
    dept: m.dept, to: m.to, cc: m.cc, subject: m.subject, body: m.body,
    hasIssue: m.report.hasIssue, issueCount: m.report.issueCount,
    contactProblem: m.contactProblem, quota: safeQuota_()
  } };
}

/** 발송: 담당자 시트의 주소로만, 서버가 만든 내용으로만 보낸다 */
function apiNotify_(p, user) {
  var m = buildDeptMail_(str_(p.dept), p.memo, user);
  if (m.contactProblem) throw new UserError_(m.contactProblem);
  if (!m.report.hasIssue) throw new UserError_(m.dept + '에는 지금 알릴 문제가 없습니다.');
  var cache = CacheService.getScriptCache();
  var key = 'mail:' + m.dept;
  if (cache.get(key)) throw new UserError_(m.dept + ' 담당자에게 10분 안에 이미 보냈습니다. 잠시 후 다시 시도하세요.');
  var quota = safeQuota_();
  if (quota !== null && quota < 1) throw new UserError_('오늘 보낼 수 있는 메일 수를 다 썼습니다(구글 일일 한도).');

  var result = '발송';
  try {
    MailApp.sendEmail({
      to: m.to.join(','), cc: m.cc.join(','), subject: m.subject,
      body: m.body, htmlBody: m.html, name: '팀 예산관리'
    });
  } catch (e) {
    result = '실패: ' + e.message;
  }
  withLock_(function () {
    ensureSheet_(SHEET.MAILLOG, HEADERS.MAILLOG).appendRow([
      nowText_(), m.dept, m.to.join(', '), m.cc.join(', '), m.subject, user.이름 + ' (' + user.아이디 + ')', result
    ].map(safeCell_));
  });
  if (result !== '발송') throw new Error('메일 발송 실패 — ' + result);
  cache.put(key, '1', MAIL.SAME_DEPT_GAP_SEC);
  return { ok: true, data: { dept: m.dept, to: m.to, cc: m.cc, subject: m.subject } };
}

function safeQuota_() {
  try { return MailApp.getRemainingDailyQuota(); } catch (e) { return null; }
}

/** 부서 1곳의 알림 메일(받는 사람·제목·본문)을 만든다 */
function buildDeptMail_(dept, memo, user) {
  if (!dept) throw new UserError_('부서를 고르세요.');
  var report = deptReport_(dept);
  var contact = readContacts_().filter(function (c) { return c.부서 === dept; })[0];
  var contactProblem = '';
  if (!contact) contactProblem = "'담당자' 시트에 " + dept + ' 줄이 없습니다.';
  else if (!contact.사용) contactProblem = dept + ' 담당자 알림이 꺼져 있습니다(사용=N).';
  else if (!contact.to.length) contactProblem = "'담당자' 시트에 " + dept + ' 이메일이 비어 있거나 형식이 틀렸습니다.';

  var note = str_(memo).slice(0, MAIL.MEMO_MAX);
  var name = contact && contact.담당자 ? contact.담당자 + '님' : dept + ' 담당자님';
  var subject = '[팀 예산관리] ' + dept + ' 예산 점검 요청 (' + report.summary + ')';

  var lines = [];
  lines.push(name + ', 안녕하세요.');
  lines.push('팀 예산관리에서 ' + dept + '의 예산 집행에 확인이 필요한 항목이 있어 알려 드립니다.');
  lines.push('기준일 ' + report.asOf + ' · 연간 경과 ' + report.elapsedPct + '%');
  lines.push('');
  if (report.items.length) {
    lines.push('■ 예산 상태');
    report.items.forEach(function (r) {
      lines.push('- ' + r.항목 + ': ' + r.label + ' — 집행 ' + fmt_(r.집행) + '원 / 예산 ' + fmt_(r.예산) + '원 (' + r.rate + '%, 연말 예상 ' + r.fRate + '%)');
    });
    lines.push('');
  }
  if (report.anomalies.length) {
    lines.push('■ 이상 지출 (같은 항목 평소 금액의 ' + MAIL.ANOMALY_MULTIPLE + '배 이상 — 입력 오류 여부 확인 부탁드립니다)');
    report.anomalies.forEach(function (a) {
      lines.push('- ' + a.ID + ' ' + a.일자 + ' ' + a.항목 + ' ' + fmt_(a.금액) + '원 (평소 ' + fmt_(Math.round(a.median)) + '원의 ' + a.multiple + '배) ' + a.내용);
    });
    lines.push('');
  }
  if (!report.hasIssue) { lines.push('현재 알릴 문제는 없습니다.'); lines.push(''); }
  if (note) { lines.push('■ 보낸 사람 메모'); lines.push(note); lines.push(''); }
  lines.push('확인: ' + MAIL.APP_URL);
  lines.push('보낸 사람: ' + (user ? user.이름 : '') + ' (팀 예산관리 자동 알림 · 가상 데이터 실습)');
  var body = lines.join('\n');

  var html = '<div style="font-family:Malgun Gothic,sans-serif;font-size:14px;line-height:1.6;color:#3b3526">' +
    lines.map(function (l) {
      if (!l) return '<br>';
      var e = htmlEsc_(l);
      if (l.indexOf('■') === 0) return '<p style="margin:12px 0 4px;font-weight:bold;color:#2f4a33">' + e + '</p>';
      if (l.indexOf('확인: ') === 0) return '<p><a href="' + MAIL.APP_URL + '">팀 예산관리 열기</a></p>';
      return '<div>' + e + '</div>';
    }).join('') + '</div>';

  return {
    dept: dept, report: report, subject: subject, body: body, html: html,
    to: contact ? contact.to : [], cc: contact ? contact.cc : [], contactProblem: contactProblem
  };
}

/** 부서 1곳의 진단 (화면 analysis.js 와 같은 기준) */
function deptReport_(dept) {
  var budgets = readBudgets_();
  var mine = budgets.filter(function (b) { return b.부서 === dept; });
  if (!mine.length) throw new UserError_('등록되지 않은 부서입니다: ' + dept);

  var now = new Date();
  var year = Utilities.formatDate(now, TZ, 'yyyy');
  var Y = Number(year);
  var dayOfYear = Number(Utilities.formatDate(now, TZ, 'D'));
  var daysInYear = (Y % 4 === 0 && Y % 100 !== 0) || Y % 400 === 0 ? 366 : 365;
  var elapsed = Math.min(1, dayOfYear / daysInYear);

  var all = readExpenses_().filter(function (x) { return x.상태 === STATUS.NORMAL && x.일자.slice(0, 4) === year; });
  var byItem = {};
  all.forEach(function (x) { (byItem[x.항목] = byItem[x.항목] || []).push(x.금액); });
  var med = {};
  Object.keys(byItem).forEach(function (k) { med[k] = median_(byItem[k]); });

  var anomalies = all.filter(function (x) {
    return x.부서 === dept && x.금액 >= MAIL.ANOMALY_MIN && med[x.항목] > 0 && x.금액 >= med[x.항목] * MAIL.ANOMALY_MULTIPLE;
  }).map(function (x) {
    return { ID: x.ID, 일자: x.일자, 항목: x.항목, 금액: x.금액, 내용: x.내용, median: med[x.항목],
      multiple: Math.round(x.금액 / med[x.항목] * 10) / 10 };
  });

  var items = mine.map(function (b) {
    var spent = all.filter(function (x) { return x.부서 === dept && x.항목 === b.항목; })
      .reduce(function (a, x) { return a + x.금액; }, 0);
    var forecast = elapsed > 0 ? spent / elapsed : spent;
    var fRate = b.연간예산 > 0 ? forecast / b.연간예산 * 100 : 0;
    var label = spent > b.연간예산 ? '초과' : forecast > b.연간예산 ? '초과 예상' : fRate >= 90 ? '주의(소진 임박)' : '';
    return { 항목: b.항목, 예산: b.연간예산, 집행: spent, label: label,
      rate: b.연간예산 > 0 ? Math.round(spent / b.연간예산 * 1000) / 10 : 0, fRate: Math.round(fRate * 10) / 10 };
  }).filter(function (r) { return r.label; });

  var parts = [];
  var cnt = function (l) { return items.filter(function (r) { return r.label === l; }).length; };
  if (cnt('초과')) parts.push('초과 ' + cnt('초과') + '건');
  if (cnt('초과 예상')) parts.push('초과 예상 ' + cnt('초과 예상') + '건');
  if (cnt('주의(소진 임박)')) parts.push('주의 ' + cnt('주의(소진 임박)') + '건');
  if (anomalies.length) parts.push('이상 지출 ' + anomalies.length + '건');

  return {
    dept: dept, asOf: Utilities.formatDate(now, TZ, 'yyyy-MM-dd'), elapsedPct: Math.round(elapsed * 1000) / 10,
    items: items, anomalies: anomalies, issueCount: items.length + anomalies.length,
    hasIssue: items.length + anomalies.length > 0, summary: parts.length ? parts.join('·') : '문제 없음'
  };
}

function median_(arr) {
  var s = arr.slice().sort(function (a, b) { return a - b; });
  var m = Math.floor(s.length / 2);
  return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : 0;
}

var EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
function emailList_(v) {
  return str_(v).split(/[,;\s]+/).map(function (e) { return e.trim(); })
    .filter(function (e) { return EMAIL_RE.test(e); });
}

function readContacts_() {
  ensureContactSheet_();
  return readRows_(SHEET.CONTACT, HEADERS.CONTACT).map(function (r) {
    var use = str_(r.사용).toUpperCase();
    return { 부서: str_(r.부서), 담당자: str_(r.담당자), to: emailList_(r.이메일), cc: emailList_(r['참조(CC)']),
      사용: !(use === 'N' || use === '아니오' || use === 'FALSE') };
  }).filter(function (c) { return c.부서; });
}

/** '담당자' 시트가 없으면 예산 시트의 부서로 줄을 미리 만들어 둔다 (이메일은 비워 둠) */
function ensureContactSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ss.getSheetByName(SHEET.CONTACT)) return;
  var sh = ensureSheet_(SHEET.CONTACT, HEADERS.CONTACT);
  var depts = unique_(readBudgets_().map(function (b) { return b.부서; }));
  if (depts.length) {
    sh.getRange(2, 1, depts.length, HEADERS.CONTACT.length)
      .setValues(depts.map(function (d) { return [d, '', '', '', 'Y']; }));
  }
  sh.getRange('C1').setNote('알림 받을 이메일. 여러 명이면 쉼표(,)로 구분');
  sh.getRange('D1').setNote('참조로 받을 이메일(선택). 여러 명이면 쉼표(,)로 구분');
  sh.getRange('E1').setNote('Y = 알림 받음 / N = 안 받음');
  sh.getRange('E2:E').setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInList(['Y', 'N'], true).setAllowInvalid(false).build());
  sh.setColumnWidth(3, 260); sh.setColumnWidth(4, 220);
}

/** 시트가 없으면 머리글과 함께 만든다 */
function ensureSheet_(name, headers) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(name);
  if (sh) return sh;
  sh = ss.insertSheet(name);
  sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#eef3f8');
  sh.setFrozenRows(1);
  return sh;
}

function htmlEsc_(s) {
  return String(s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

// ───────────────────────── 로그인 ─────────────────────────
/**
 * 로그인. payload: { id, pw } → { token, user:{아이디,이름,권한}, expiresIn }
 * - 계정 시트에 없거나, 사용=N 이거나, 비밀번호가 틀리면 같은 문구로 거부(어느 쪽인지 알려 주지 않음)
 * - 같은 아이디로 5번 연속 실패하면 10분 잠금
 * - 비밀번호 칸이 아직 평문이면 로그인 성공 시 해시로 바꿔 저장
 */
function apiLogin_(p) {
  var id = str_(p.id);
  var pw = p.pw === null || p.pw === undefined ? '' : String(p.pw);
  if (!id || !pw) throw new AuthError_('아이디와 비밀번호를 입력하세요.');

  var cache = CacheService.getScriptCache();
  var failKey = 'fail:' + id;
  var fails = Number(cache.get(failKey) || 0);
  if (fails >= AUTH.MAX_FAIL) {
    throw new AuthError_('로그인 실패가 ' + AUTH.MAX_FAIL + '번 넘어 10분 동안 잠겼습니다. 잠시 후 다시 시도하세요.');
  }

  var acc = readAccounts_().filter(function (a) { return a.아이디 === id; })[0];
  if (!acc || !acc.사용 || !checkPassword_(acc.비밀번호, pw)) {
    cache.put(failKey, String(fails + 1), AUTH.LOCKOUT_SEC);
    throw new AuthError_('아이디 또는 비밀번호가 올바르지 않습니다.');
  }
  cache.remove(failKey);

  if (acc.비밀번호.indexOf(AUTH.HASH_PREFIX) !== 0) {
    withLock_(function () {
      sheet_(SHEET.ACCOUNT).getRange(acc._row, 2).setValue(makePasswordHash_(pw));
    });
  }

  var token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  cache.put('tok:' + token, acc.아이디, AUTH.SESSION_SEC);
  return { ok: true, data: { token: token, user: publicUser_(acc), expiresIn: AUTH.SESSION_SEC } };
}

function apiLogout_(token) {
  var t = str_(token);
  if (t) CacheService.getScriptCache().remove('tok:' + t);
  return { ok: true, data: {} };
}

/** 토큰 확인 → 로그인한 사용자. 계정이 지워지거나 사용=N 이 되면 바로 막힌다 */
function authenticate_(token) {
  var t = str_(token);
  if (!t) throw new AuthError_('로그인이 필요합니다.');
  var cache = CacheService.getScriptCache();
  var id = cache.get('tok:' + t);
  if (!id) throw new AuthError_('로그인이 만료되었습니다. 다시 로그인하세요.');
  var acc = readAccounts_().filter(function (a) { return a.아이디 === id; })[0];
  if (!acc || !acc.사용) {
    cache.remove('tok:' + t);
    throw new AuthError_('사용할 수 없는 계정입니다.');
  }
  return publicUser_(acc);
}

function publicUser_(acc) {
  return { 아이디: acc.아이디, 이름: acc.이름 || acc.아이디, 권한: acc.권한 };
}

/** 계정 목록. 권한 빈칸=수정, '열람'만 열람 전용. 사용 빈칸=Y, 'N'이면 사용 안 함 */
function readAccounts_() {
  ensureAccountSheet_();
  return readRows_(SHEET.ACCOUNT, HEADERS.ACCOUNT).map(function (r) {
    var use = str_(r.사용).toUpperCase();
    return {
      아이디: str_(r.아이디), 비밀번호: str_(r.비밀번호), 이름: str_(r.이름),
      권한: str_(r.권한) === ROLE.VIEW ? ROLE.VIEW : ROLE.EDIT,
      사용: !(use === 'N' || use === '아니오' || use === 'FALSE'),
      _row: r._row
    };
  }).filter(function (a) { return a.아이디; });
}

/** '계정' 시트가 없으면 머리글·입력 안내와 함께 만든다 */
function ensureAccountSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ss.getSheetByName(SHEET.ACCOUNT)) return;
  var sh = ss.insertSheet(SHEET.ACCOUNT);
  sh.getRange(1, 1, 1, HEADERS.ACCOUNT.length).setValues([HEADERS.ACCOUNT])
    .setFontWeight('bold').setBackground('#eef3f8');
  sh.setFrozenRows(1);
  sh.getRange('A:B').setNumberFormat('@'); // 아이디·비밀번호가 숫자로 바뀌지 않게
  sh.getRange('B1').setNote('비밀번호를 그대로 입력하세요. 첫 로그인 때 자동으로 암호화(sha256$...)됩니다.\n' +
    '비밀번호를 바꾸려면 이 칸에 새 비밀번호를 다시 입력하면 됩니다.');
  sh.getRange('D1').setNote('수정 = 조회·등록·수정·삭제 가능 / 열람 = 조회만 (빈칸이면 수정)');
  sh.getRange('E1').setNote('Y = 사용 / N = 로그인 막기 (빈칸이면 Y)');
  sh.getRange('D2:D').setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInList([ROLE.EDIT, ROLE.VIEW], true).setAllowInvalid(false).build());
  sh.getRange('E2:E').setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInList(['Y', 'N'], true).setAllowInvalid(false).build());
  sh.setColumnWidth(2, 260);
}

function checkPassword_(stored, pw) {
  if (!stored) return false;
  if (stored.indexOf(AUTH.HASH_PREFIX) === 0) {
    var parts = stored.split('$'); // sha256$솔트$해시
    return parts.length === 3 && hashPassword_(pw, parts[1]) === parts[2];
  }
  return stored === pw; // 아직 평문 (첫 로그인 전)
}

function makePasswordHash_(pw) {
  var salt = Utilities.getUuid().replace(/-/g, '');
  return AUTH.HASH_PREFIX + salt + '$' + hashPassword_(pw, salt);
}

function hashPassword_(pw, salt) {
  var h = salt;
  for (var i = 0; i < AUTH.HASH_ROUNDS; i++) {
    h = toHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + ':' + pw, Utilities.Charset.UTF_8));
  }
  return h;
}

function toHex_(bytes) {
  return bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

// ───────────────────────── 쓰기 API ─────────────────────────
/**
 * 지출 등록. payload: { 일자, 부서, 항목, 금액, 내용 } — 작성자는 로그인한 사람 이름
 * 검증 실패 → ok:false. 저장 후 해당 연도 (부서,항목) 집행액이 연간예산을 넘으면 warning.
 */
function apiCreate_(p, user) {
  return withLock_(function () {
    var budgets = readBudgets_();
    var v = validateExpense_(p, budgets);
    var sh = sheet_(SHEET.EXPENSE);
    var expenses = readExpenses_();

    var row = {
      ID: makeId_(nextIdNumber_(expenses)),
      일자: v.일자, 부서: v.부서, 항목: v.항목, 금액: v.금액, 내용: v.내용, 작성자: user.이름,
      상태: STATUS.NORMAL, 수정일시: nowText_()
    };
    var r = sh.getLastRow() + 1;
    sh.getRange(r, 1, 1, HEADERS.EXPENSE.length).setValues([toSheetRow_(row)]);
    sh.getRange(r, 5).setNumberFormat('#,##0');
    writeHistory_('등록', row.ID, null, row, user);
    SpreadsheetApp.flush();

    var result = { ok: true, data: { id: row.ID, row: row } };
    var warning = overBudgetWarning_(expenses.concat([row]), budgets, row);
    if (warning) result.warning = warning;
    return result;
  });
}

/**
 * 지출 수정. payload: { id, 일자, 부서, 항목, 금액, 내용 }
 * ID·상태·작성자(최초 등록자)는 바꿀 수 없다. 누가 고쳤는지는 변경이력의 작업자에 남는다. 삭제된 건은 수정 불가. 바뀐 값이 없으면 저장·이력 없이 unchanged.
 */
function apiUpdate_(p, user) {
  return withLock_(function () {
    var budgets = readBudgets_();
    var expenses = readExpenses_();
    var before = findExpense_(expenses, p.id);
    if (before.상태 === STATUS.DELETED) throw new UserError_('삭제된 지출은 수정할 수 없습니다: ' + before.ID);
    var v = validateExpense_(p, budgets);

    var changed = ['일자', '부서', '항목', '금액', '내용'].some(function (k) {
      return before[k] !== v[k];
    });
    if (!changed) return { ok: true, data: { id: before.ID, unchanged: true, row: stripRow_(before) } };

    var after = {
      ID: before.ID, 일자: v.일자, 부서: v.부서, 항목: v.항목, 금액: v.금액, 내용: v.내용, 작성자: before.작성자,
      상태: before.상태, 수정일시: nowText_()
    };
    sheet_(SHEET.EXPENSE).getRange(before._row, 1, 1, HEADERS.EXPENSE.length)
      .setValues([toSheetRow_(after)]);
    writeHistory_('수정', after.ID, before, after, user);
    SpreadsheetApp.flush();

    var result = { ok: true, data: { id: after.ID, row: after } };
    var updated = expenses.map(function (x) { return x.ID === after.ID ? after : x; });
    var warning = overBudgetWarning_(updated, budgets, after);
    if (warning) result.warning = warning;
    return result;
  });
}

/**
 * 지출 삭제 (소프트 삭제). payload: { id }
 * 행을 지우지 않고 상태만 '삭제' 로, 수정일시 갱신. 이미 삭제된 건은 거부.
 */
function apiDelete_(p, user) {
  return withLock_(function () {
    var before = findExpense_(readExpenses_(), p.id);
    if (before.상태 === STATUS.DELETED) throw new UserError_('이미 삭제된 지출입니다: ' + before.ID);

    var after = stripRow_(before);
    after.상태 = STATUS.DELETED;
    after.수정일시 = nowText_();
    var col = HEADERS.EXPENSE.indexOf('상태') + 1; // 상태·수정일시는 나란히 있음
    sheet_(SHEET.EXPENSE).getRange(before._row, col, 1, 2).setValues([[after.상태, after.수정일시]]);
    writeHistory_('삭제', after.ID, before, after, user);
    SpreadsheetApp.flush();
    return { ok: true, data: { id: after.ID } };
  });
}

/** ID 로 지출 1건 찾기. 없으면 UserError_ */
function findExpense_(expenses, id) {
  var key = str_(id);
  if (!key) throw new UserError_('수정·삭제할 지출 ID 가 없습니다.');
  var hit = expenses.filter(function (x) { return x.ID === key; })[0];
  if (!hit) throw new UserError_('지출을 찾을 수 없습니다: ' + key);
  return hit;
}

// ───────────────────────── 검증·경고 ─────────────────────────
/** 입력값을 검사하고 정리된 값을 돌려준다. 하나라도 틀리면 UserError_ */
function validateExpense_(p, budgets) {
  var errors = [];
  var 일자 = str_(p.일자);
  var 부서 = str_(p.부서);
  var 항목 = str_(p.항목);
  var 내용 = str_(p.내용);
  var 금액 = typeof p.금액 === 'number' ? p.금액 : Number(str_(p.금액).replace(/,/g, ''));

  if (!일자) errors.push('일자를 입력하세요.');
  else if (!isValidDate_(일자)) errors.push('일자가 올바른 날짜가 아닙니다(yyyy-MM-dd).');

  if (!부서) errors.push('부서를 선택하세요.');
  if (!항목) errors.push('항목을 선택하세요.');
  if (부서 && 항목) {
    var found = budgets.some(function (b) { return b.부서 === 부서 && b.항목 === 항목; });
    if (!found) errors.push('등록되지 않은 부서·항목입니다: ' + 부서 + ' / ' + 항목);
  }

  if (str_(p.금액) === '' ) errors.push('금액을 입력하세요.');
  else if (!isFinite(금액) || Math.floor(금액) !== 금액) errors.push('금액은 정수(원 단위)로 입력하세요.');
  else if (금액 <= 0) errors.push('금액은 0보다 커야 합니다.');
  else if (금액 > LIMIT.MAX_AMOUNT) errors.push('금액이 너무 큽니다(100억 원 이하).');

  if (내용.length > LIMIT.CONTENT) errors.push('내용은 ' + LIMIT.CONTENT + '자 이하로 입력하세요.');

  if (errors.length) throw new UserError_(errors.join(' '));
  return { 일자: 일자, 부서: 부서, 항목: 항목, 금액: 금액, 내용: 내용 };
}

/** row 가 속한 연도의 (부서,항목) 정상 지출 합계가 연간예산을 넘으면 경고 문구 */
function overBudgetWarning_(expenses, budgets, row) {
  var budget = budgets.filter(function (b) { return b.부서 === row.부서 && b.항목 === row.항목; })[0];
  if (!budget) return '';
  var year = row.일자.slice(0, 4);
  var used = expenses.filter(function (x) {
    return x.상태 === STATUS.NORMAL && x.부서 === row.부서 && x.항목 === row.항목 &&
      x.일자.slice(0, 4) === year;
  }).reduce(function (a, x) { return a + x.금액; }, 0);
  if (used <= budget.연간예산) return '';
  return '예산 초과: ' + row.부서 + ' ' + row.항목 + ' ' + year + '년 집행액 ' +
    fmt_(used) + '원 / 연간예산 ' + fmt_(budget.연간예산) + '원 (' +
    (Math.round(used / budget.연간예산 * 1000) / 10) + '%)';
}

// ───────────────────────── 시트 쓰기 ─────────────────────────
/** 쓰기 작업은 모두 스크립트 잠금 안에서 실행 (동시 저장 보호) */
function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_WAIT_MS)) {
    throw new UserError_('다른 사람이 저장 중입니다. 잠시 후 다시 시도하세요.');
  }
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function sheet_(name) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh) throw new Error('시트가 없습니다: ' + name + ' (setupSheets 를 먼저 실행하세요)');
  return sh;
}

/** 기존 ID 중 가장 큰 번호 + 1 (삭제 건 포함 → ID 재사용 없음) */
function nextIdNumber_(expenses) {
  var max = 0;
  expenses.forEach(function (x) {
    var m = /^E-(\d+)$/.exec(x.ID);
    if (m) max = Math.max(max, Number(m[1]));
  });
  return max + 1;
}

function toSheetRow_(row) {
  return HEADERS.EXPENSE.map(function (h) { return safeCell_(row[h]); });
}

/** = + - @ 로 시작하는 글자는 수식으로 해석되지 않게 앞에 ' 를 붙인다 (수식 주입 방지) */
function safeCell_(v) {
  if (typeof v === 'string' && /^[=+\-@]/.test(v)) return "'" + v;
  return v;
}

function writeHistory_(action, id, before, after, user) {
  var sh = sheet_(SHEET.HISTORY);
  var col = HEADERS.HISTORY.length;
  if (sh.getRange(1, col).getValue() !== HEADERS.HISTORY[col - 1]) { // 로그인 도입 전 시트 호환
    sh.getRange(1, col).setValue(HEADERS.HISTORY[col - 1]).setFontWeight('bold').setBackground('#eef3f8');
  }
  sh.appendRow([
    nowText_(), action, id,
    before ? JSON.stringify(stripRow_(before)) : '',
    after ? JSON.stringify(stripRow_(after)) : '',
    user ? user.이름 + ' (' + user.아이디 + ')' : ''
  ].map(safeCell_));
}

function stripRow_(row) {
  var o = {};
  HEADERS.EXPENSE.forEach(function (h) { o[h] = row[h]; });
  return o;
}

function fmt_(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

// ───────────────────────── 시트 읽기 ─────────────────────────
function readBudgets_() {
  return readRows_(SHEET.BUDGET, HEADERS.BUDGET).map(function (r) {
    return { 부서: str_(r.부서), 항목: str_(r.항목), 연간예산: Number(r.연간예산) || 0 };
  }).filter(function (b) { return b.부서 && b.항목; });
}

function readExpenses_() {
  return readRows_(SHEET.EXPENSE, HEADERS.EXPENSE).map(function (r) {
    return {
      ID: str_(r.ID), 일자: dateText_(r.일자), 부서: str_(r.부서), 항목: str_(r.항목),
      금액: Number(r.금액) || 0, 내용: str_(r.내용), 작성자: str_(r.작성자),
      상태: str_(r.상태), 수정일시: dateTimeText_(r.수정일시),
      _row: r._row // 시트 행 번호 (수정·삭제용, 응답에는 넣지 않음)
    };
  }).filter(function (x) { return x.ID; });
}

/** 시트를 머리글 이름 기준 객체 배열로 읽는다. 각 객체에 _row(시트 행 번호) 포함 */
function readRows_(sheetName, headers) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(sheetName);
  if (!sh) throw new Error('시트가 없습니다: ' + sheetName + ' (setupSheets 를 먼저 실행하세요)');
  var last = sh.getLastRow();
  if (last < 2) return [];
  var values = sh.getRange(2, 1, last - 1, headers.length).getValues();
  return values.map(function (v, i) {
    var o = { _row: i + 2 };
    headers.forEach(function (h, j) { o[h] = v[j]; });
    return o;
  });
}

// ───────────────────────── 응답·오류 ─────────────────────────
function UserError_(message) {
  this.message = message;
  this.isUser = true;
}

/** 로그인 관련 오류. 화면은 code:'AUTH' 를 받으면 로그인 화면으로 돌아간다 */
function AuthError_(message) {
  this.message = message;
  this.isUser = true;
  this.code = 'AUTH';
}

function errorResult_(err) {
  if (err && err.isUser) {
    var r = { ok: false, error: err.message };
    if (err.code) r.code = err.code;
    return r;
  }
  console.error(err && err.stack ? err.stack : err);
  return { ok: false, error: '서버 오류: ' + (err && err.message ? err.message : String(err)) };
}

function parseBody_(e) {
  var raw = e && e.postData && e.postData.contents;
  if (!raw) throw new UserError_('요청 본문이 비어 있습니다.');
  var body;
  try {
    body = JSON.parse(raw);
  } catch (x) {
    throw new UserError_('요청 형식이 JSON 이 아닙니다.');
  }
  if (!body || typeof body.action !== 'string') throw new UserError_('action 이 없습니다.');
  return body;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// ───────────────────────── 도우미 ─────────────────────────
function str_(v) {
  return v === null || v === undefined ? '' : String(v).trim();
}

function key_(dept, item) {
  return dept + '\u0000' + item;
}

function unique_(arr) {
  var seen = {};
  return arr.filter(function (v) { return seen[v] ? false : (seen[v] = true); });
}

function matchFilter_(row, f) {
  return (!f.dept || row.부서 === f.dept) && (!f.item || row.항목 === f.item);
}

/** 셀 값(텍스트 또는 Date)을 yyyy-MM-dd 로 */
function dateText_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  return str_(v);
}

function dateTimeText_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd HH:mm:ss');
  return str_(v);
}

/** 실제로 존재하는 yyyy-MM-dd 날짜인지 */
function isValidDate_(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  var d = new Date(s + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}

function optDate_(v, label) {
  var s = str_(v);
  if (!s) return '';
  if (!isValidDate_(s)) throw new UserError_(label + ' 형식이 올바르지 않습니다(yyyy-MM-dd).');
  return s;
}

// ───────────────────────── 편집기 시험용 ─────────────────────────
function testList() {
  var r = apiList_({});
  Logger.log('지출 %s건', r.data.expenses.length);
  r.data.summary.forEach(function (s) {
    Logger.log('%s / %s : %s / %s (%s%)', s.부서, s.항목, s.집행액, s.연간예산, s.집행률);
  });
}

function resetSheet_(ss, name, headers) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.clear();
  sh.getRange(1, 1, 1, headers.length).setValues([headers])
    .setFontWeight('bold').setBackground('#eef3f8');
  sh.setFrozenRows(1);
  return sh;
}

function makeId_(n) {
  return 'E-' + ('0000' + n).slice(-4);
}

function nowText_() {
  return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss');
}
