// 팀 예산관리 화면 스크립트 (빌드 도구·외부 라이브러리 없음)
(function () {
  'use strict';

  var URL_ = window.APP_CONFIG && window.APP_CONFIG.WEB_APP_URL;
  var $ = function (id) { return document.getElementById(id); };

  // ── 로그인 상태 (탭을 닫으면 사라지는 sessionStorage) ──
  var TOKEN_KEY = 'teambudget.token', USER_KEY = 'teambudget.user';
  var token = sessionStorage.getItem(TOKEN_KEY) || '';
  var user = null;
  try { user = JSON.parse(sessionStorage.getItem(USER_KEY) || 'null'); } catch (e) { user = null; }

  // ── 서버 호출: POST + text/plain (CORS 사전요청 회피), 응답은 JSON ──
  // login 외 모든 요청에 토큰을 실어 보낸다. 서버가 code:'AUTH' 로 거부하면 로그인 화면으로.
  function api(action, payload) {
    return fetch(URL_, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: action, token: token, payload: payload || {} })
    }).then(function (res) {
      if (!res.ok) throw new Error('서버 응답 오류 (HTTP ' + res.status + ')');
      return res.json();
    }).then(function (r) {
      if (!r.ok) {
        if (r.code === 'AUTH' && action !== 'login') onAuthLost(r.error);
        throw new Error(r.error || '알 수 없는 오류');
      }
      return r;
    });
  }

  // ── 표시 도우미 ──
  // 시트 내용은 누구나 쓸 수 있으므로 화면에 넣을 때 반드시 이스케이프한다.
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function won(n) { return Number(n || 0).toLocaleString('ko-KR'); }
  function pct(n) { return (Math.round(n * 10) / 10).toFixed(1) + '%'; }

  function showMsg(text, type) {
    var el = $('msg');
    el.textContent = text;
    el.className = 'msg show ' + (type || 'info');
  }
  function hideMsg() { $('msg').className = 'msg'; }

  function fillSelect(sel, values) {
    while (sel.options.length > 1) sel.remove(1); // 첫 항목(전체/선택)만 남기고 다시 채움
    values.forEach(function (v) {
      var o = document.createElement('option');
      o.value = v; o.textContent = v;
      sel.appendChild(o);
    });
  }

  function currentFilter() {
    return {
      dept: $('f-dept').value,
      item: $('f-item').value,
      from: $('f-from').value,
      to: $('f-to').value
    };
  }

  // ── 그리기 ──
  function renderSummary(rows) {
    var body = $('summary-body');
    if (!rows.length) {
      body.innerHTML = '<tr><td colspan="6" class="empty">조건에 맞는 예산이 없습니다.</td></tr>';
      return;
    }
    body.innerHTML = rows.map(function (s) {
      var over = s.집행률 > 100;
      var cls = over ? 'over' : (s.집행률 >= 90 ? 'warn' : '');
      var w = Math.min(s.집행률, 100);
      return '<tr class="' + (over ? 'over' : '') + '">' +
        '<td>' + esc(s.부서) + '</td><td>' + esc(s.항목) + '</td>' +
        '<td class="num">' + won(s.연간예산) + '</td>' +
        '<td class="num">' + won(s.집행액) + '</td>' +
        '<td class="num">' + won(s.잔액) + '</td>' +
        '<td><span class="bar"><span class="' + cls + '" style="width:' + w + '%"></span></span>' +
        pct(s.집행률) + (over ? ' 초과' : '') + '</td></tr>';
    }).join('');
  }

  function renderKpis(rows) {
    var budget = 0, spent = 0;
    rows.forEach(function (s) { budget += s.연간예산; spent += s.집행액; });
    $('k-budget').textContent = won(budget);
    $('k-spent').textContent = won(spent);
    $('k-left').textContent = won(budget - spent);
    $('k-rate').textContent = budget > 0 ? pct(spent / budget * 100) : '-';
  }

  var expenseById = {}; // 현재 목록 (수정 폼 채우기용)

  function renderExpenses(rows) {
    expenseById = {};
    rows.forEach(function (x) { expenseById[x.ID] = x; });
    $('expense-count').textContent = rows.length + '건';
    var body = $('expense-body');
    if (!rows.length) {
      body.innerHTML = '<tr><td colspan="9" class="empty">조건에 맞는 지출이 없습니다.</td></tr>';
      return;
    }
    body.innerHTML = rows.map(function (x) {
      return '<tr data-id="' + esc(x.ID) + '"' + (x.ID === editingId ? ' class="editing"' : '') + '>' +
        '<td>' + esc(x.ID) + '</td><td>' + esc(x.일자) + '</td>' +
        '<td>' + esc(x.부서) + '</td><td>' + esc(x.항목) + '</td>' +
        '<td class="num">' + won(x.금액) + '</td>' +
        '<td class="wrap">' + esc(x.내용) + '</td><td>' + esc(x.작성자) + '</td>' +
        '<td>' + esc(x.수정일시) + '</td>' +
        '<td class="col-act"><button type="button" class="small" data-act="edit" data-id="' + esc(x.ID) + '">수정</button> ' +
        '<button type="button" class="small danger" data-act="delete" data-id="' + esc(x.ID) + '">삭제</button></td></tr>';
    }).join('');
  }

  // ── 변경이력 ──
  var FIELDS = ['일자', '부서', '항목', '금액', '내용', '작성자', '상태'];

  function fmtVal(k, v) { return k === '금액' ? won(v) : (v === '' || v == null ? '(빈칸)' : v); }

  /** 이력 1건의 변경 내용을 사람이 읽기 쉬운 HTML 로 */
  function describeChange(h) {
    var a = h.이전값 || {}, b = h.새값 || {};
    if (h.작업 === '등록') {
      return esc(b.일자 + ' · ' + b.부서 + ' ' + b.항목 + ' · ' + won(b.금액) + '원' +
        (b.내용 ? ' · ' + b.내용 : '') + ' · ' + b.작성자);
    }
    var diffs = FIELDS.filter(function (k) { return a[k] !== b[k]; }).map(function (k) {
      return '<b>' + esc(k) + '</b> ' + esc(fmtVal(k, a[k])) + ' → ' + esc(fmtVal(k, b[k]));
    });
    return diffs.length ? diffs.join(' &nbsp;|&nbsp; ') : '(변경 없음)';
  }

  function loadHistory() {
    var id = $('h-id').value.trim();
    return api('history', { id: id, limit: 50 }).then(function (r) {
      var rows = r.data.rows;
      $('history-count').textContent = (id ? id + ' · ' : '') + '최근 ' + rows.length + '건 / 전체 ' + r.data.total + '건';
      var body = $('history-body');
      if (!rows.length) {
        body.innerHTML = '<tr><td colspan="5" class="empty">변경이력이 없습니다.</td></tr>';
        return;
      }
      body.innerHTML = rows.map(function (h) {
        return '<tr><td>' + esc(h.일시) + '</td>' +
          '<td><span class="act ' + esc(h.작업) + '">' + esc(h.작업) + '</span></td>' +
          '<td><a class="idlink" data-hid="' + esc(h.대상ID) + '">' + esc(h.대상ID) + '</a></td>' +
          '<td>' + esc(h.작업자 || '-') + '</td>' +
          '<td class="wrap chg">' + describeChange(h) + '</td></tr>';
      }).join('');
    }).catch(function (e) {
      $('history-body').innerHTML = '<tr><td colspan="5" class="empty">이력 조회 실패: ' + esc(e.message) + '</td></tr>';
    });
  }

  // ── 동작 ──
  function setBusy(busy) {
    $('btn-search').disabled = busy;
    $('btn-search').textContent = busy ? '조회 중…' : '조회';
  }

  function load() {
    var f = currentFilter();
    if (f.from && f.to && f.from > f.to) {
      showMsg('시작일이 종료일보다 늦습니다.', 'error');
      return Promise.resolve();
    }
    hideMsg();
    setBusy(true);
    var filtered = !!(f.dept || f.item || f.from || f.to);
    var listDone = api('list', f).then(function (r) {
      renderSummary(r.data.summary);
      renderKpis(r.data.summary);
      renderExpenses(r.data.expenses);
      // 경영 분석은 조회 조건과 상관없이 전체 데이터 기준
      return filtered ? api('list', {}).then(function (all) { return all.data.expenses; }) : r.data.expenses;
    }).then(function (allExpenses) {
      if (allExpenses) { analysisData = allExpenses; renderAnalysis(); }
    }).catch(function (e) {
      showMsg('조회 실패: ' + e.message, 'error');
    });
    return Promise.all([listDone, loadHistory()]).then(function () { setBusy(false); });
  }

  // ── 경영 분석 ──
  var analysisData = null;
  function renderAnalysis() {
    if (!analysisData || !window.BudgetAnalysis) return;
    try {
      window.BudgetAnalysis.render(analysisData, budgets, {
        excludeAnomalies: $('an-exclude').checked, onIssues: renderNotifyList
      });
    } catch (e) {
      showMsg('분석 화면을 그리지 못했습니다: ' + e.message, 'error');
    }
  }

  // ── 담당 부서 알림 메일 ──
  var previewDept = null;
  function showNotifyMsg(text, type) {
    var el = $('notify-msg');
    el.textContent = text;
    el.className = 'msg show ' + (type || 'info');
  }
  function renderNotifyList(issues) {
    var list = issues.filter(function (d) { return d.count > 0; });
    $('notify-list').innerHTML = list.length ? list.map(function (d) {
      var parts = [];
      if (d.budget) parts.push('예산 ' + d.budget + '건');
      if (d.anomaly) parts.push('이상 지출 ' + d.anomaly + '건');
      return '<div class="notify-item"><span class="nm">' + esc(d.부서) + '</span><span class="cnt">' + esc(parts.join(' · ')) + '</span>' +
        '<button type="button" class="small" data-notify="' + esc(d.부서) + '">✉ 미리보기</button></div>';
    }).join('') : '<span class="empty">지금 알릴 문제가 있는 부서가 없습니다.</span>';
  }
  function previewNotify(dept) {
    previewDept = dept;
    $('notify-msg').className = 'msg';
    $('btn-np-send').disabled = true;
    return api('notifyPreview', { dept: dept, memo: $('np-memo').value }).then(function (r) {
      var d = r.data;
      $('np-to').textContent = d.to.length ? d.to.join(', ') : '(없음)';
      $('np-cc').textContent = d.cc.join(', ');
      $('np-cc-row').hidden = !d.cc.length;
      $('np-subject').textContent = d.subject;
      $('np-body').textContent = d.body;
      $('notify-preview').hidden = false;
      if (d.contactProblem) showNotifyMsg(d.contactProblem + " 스프레드시트의 '담당자' 탭을 채워 주세요.", 'warn');
      else if (!d.hasIssue) showNotifyMsg('이 부서에는 지금 알릴 문제가 없습니다.', 'info');
      $('btn-np-send').disabled = !!d.contactProblem || !d.hasIssue;
    }).catch(function (e) { showNotifyMsg('미리보기 실패: ' + e.message, 'error'); });
  }
  function sendNotify() {
    if (!previewDept) return;
    var to = $('np-to').textContent;
    if (!window.confirm(previewDept + ' 담당자(' + to + ')에게 메일을 보낼까요?\n보낸 기록은 발송이력 시트에 남습니다.')) return;
    var btn = $('btn-np-send');
    btn.disabled = true; btn.textContent = '보내는 중…';
    api('notify', { dept: previewDept, memo: $('np-memo').value }).then(function (r) {
      showNotifyMsg('보냈습니다: ' + r.data.dept + ' → ' + r.data.to.join(', '), 'ok');
      $('notify-preview').hidden = true;
      $('np-memo').value = '';
    }).catch(function (e) {
      showNotifyMsg('발송 실패: ' + e.message, 'error');
    }).then(function () {
      btn.disabled = false; btn.textContent = '📨 메일 보내기';
    });
  }

  // ── 탭 ──
  function showTab(id) {
    document.querySelectorAll('.tab').forEach(function (t) {
      var on = t.getAttribute('data-tab') === id;
      t.classList.toggle('active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    document.querySelectorAll('.tab-panel').forEach(function (p) { p.hidden = p.id !== id; });
  }

  // ── 등록 폼 ──
  var budgets = []; // [{부서, 항목, 연간예산}] — 화면 미리 검증용 (서버가 최종 검증)

  function showFormMsg(text, type) {
    var el = $('form-msg');
    el.textContent = text;
    el.className = 'msg show ' + (type || 'info');
  }
  function hideFormMsg() { $('form-msg').className = 'msg'; }

  function today() {
    var d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 10);
  }

  function readForm() {
    return {
      일자: $('e-date').value,
      부서: $('e-dept').value,
      항목: $('e-item').value,
      금액: $('e-amount').value === '' ? '' : Number($('e-amount').value),
      내용: $('e-content').value.trim()
    };
  }

  /** 서버와 같은 규칙으로 미리 검사 (편의용) */
  function checkForm(v) {
    var errs = [];
    if (!v.일자) errs.push('일자를 입력하세요.');
    if (!v.부서) errs.push('부서를 선택하세요.');
    if (!v.항목) errs.push('항목을 선택하세요.');
    if (v.부서 && v.항목 && !budgets.some(function (b) { return b.부서 === v.부서 && b.항목 === v.항목; })) {
      errs.push('등록되지 않은 부서·항목입니다.');
    }
    if (v.금액 === '') errs.push('금액을 입력하세요.');
    else if (!Number.isInteger(v.금액)) errs.push('금액은 정수(원 단위)로 입력하세요.');
    else if (v.금액 <= 0) errs.push('금액은 0보다 커야 합니다.');
    return errs;
  }

  // ── 수정 모드 ──
  var editingId = null;

  function setEditMode(id) {
    editingId = id;
    var editing = !!id;
    $('form-card').classList.toggle('editing', editing);
    $('form-title').textContent = editing ? '지출 수정 (' + id + ')' : '지출 등록';
    $('btn-save').textContent = editing ? '수정 저장' : '등록';
    $('btn-clear').hidden = editing;
    $('btn-cancel').hidden = !editing;
    document.querySelectorAll('#expense-body tr').forEach(function (tr) {
      tr.classList.toggle('editing', tr.getAttribute('data-id') === id);
    });
  }

  function startEdit(id) {
    var x = expenseById[id];
    if (!x) return;
    $('e-date').value = x.일자;
    $('e-dept').value = x.부서;
    $('e-item').value = x.항목;
    $('e-amount').value = x.금액;
    $('e-content').value = x.내용;
    hideFormMsg();
    showTab('tab-manage');
    setEditMode(id);
    $('form-card').scrollIntoView({ behavior: 'smooth', block: 'center' });
    $('e-amount').focus({ preventScroll: true });
  }

  function cancelEdit() {
    setEditMode(null);
    clearForm();
    hideFormMsg();
  }

  // ── 삭제 (상태만 '삭제' 로 바뀜) ──
  function showListMsg(text, type) {
    var el = $('list-msg');
    el.textContent = text;
    el.className = 'msg show ' + (type || 'info');
  }

  function deleteExpense(id, btn) {
    var x = expenseById[id];
    if (!x) return;
    var ask = id + ' · ' + x.일자 + ' · ' + x.부서 + ' ' + x.항목 + ' · ' + won(x.금액) + '원\n' +
      (x.내용 ? x.내용 + '\n' : '') + '\n이 지출을 삭제할까요?\n(시트에서 지워지지 않고 상태만 "삭제"로 바뀝니다)';
    if (!window.confirm(ask)) return;

    btn.disabled = true; btn.textContent = '삭제 중…';
    api('delete', { id: id }).then(function (r) {
      if (editingId === id) cancelEdit();
      showListMsg('삭제했습니다 (' + r.data.id + ').', 'ok');
      return load();
    }).catch(function (e) {
      btn.disabled = false; btn.textContent = '삭제';
      showListMsg('삭제 실패: ' + e.message, 'error');
    });
  }

  function clearForm() {
    $('e-date').value = today();
    $('e-dept').value = ''; $('e-item').value = '';
    $('e-amount').value = ''; $('e-content').value = '';
    document.querySelectorAll('#expense-form .touched').forEach(function (el) { el.classList.remove('touched'); });
  }

  function onSubmit(ev) {
    ev.preventDefault();
    document.querySelectorAll('#expense-form [required]').forEach(function (el) { el.classList.add('touched'); });
    var v = readForm();
    var errs = checkForm(v);
    if (errs.length) { showFormMsg(errs.join(' '), 'error'); return; }

    var btn = $('btn-save');
    var isEdit = !!editingId;
    var action = isEdit ? 'update' : 'create';
    if (isEdit) v.id = editingId;
    btn.disabled = true; btn.textContent = '저장 중…';
    api(action, v).then(function (r) {
      var done = r.data.unchanged ? '바뀐 내용이 없습니다 (' + r.data.id + ').'
        : (isEdit ? '수정했습니다 (' : '등록했습니다 (') + r.data.id + ').';
      if (r.warning) showFormMsg(done + ' ⚠️ ' + r.warning, 'warn');
      else showFormMsg(done, r.data.unchanged ? 'info' : 'ok');
      if (isEdit) setEditMode(null);
      clearForm();
      return load();
    }).catch(function (e) {
      showFormMsg('저장 실패: ' + e.message, 'error');
    }).then(function () {
      btn.disabled = false;
      btn.textContent = editingId ? '수정 저장' : '등록';
    });
  }

  // ── 로그인 화면 ↔ 본 화면 ──
  function saveSession(t, u) {
    token = t || ''; user = u || null;
    if (token) {
      sessionStorage.setItem(TOKEN_KEY, token);
      sessionStorage.setItem(USER_KEY, JSON.stringify(user));
    } else {
      sessionStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(USER_KEY);
    }
  }

  function showLogin(message, type) {
    $('app-view').hidden = true;
    $('user-info').hidden = true;
    $('btn-logout').hidden = true;
    $('login-view').hidden = false;
    var el = $('login-msg');
    if (message) { el.textContent = message; el.className = 'msg show ' + (type || 'error'); }
    else el.className = 'msg';
    $('l-pw').value = '';
    ($('l-id').value ? $('l-pw') : $('l-id')).focus();
  }

  var authLost = false;
  function onAuthLost(message) {
    if (authLost) return; // 동시에 여러 요청이 거부돼도 한 번만
    authLost = true;
    saveSession('', null);
    if (editingId) setEditMode(null);
    showLogin(message || '다시 로그인하세요.');
  }

  function enterApp() {
    authLost = false;
    $('login-view').hidden = true;
    $('app-view').hidden = false;
    var readonly = user && user.권한 === '열람';
    document.body.classList.toggle('readonly', !!readonly);
    $('user-info').textContent = (user ? user.이름 + ' (' + user.권한 + ')' : '');
    $('user-info').hidden = false;
    $('btn-logout').hidden = false;

    setBusy(true);
    return api('meta').then(function (r) {
      budgets = r.data.budgets;
      fillSelect($('f-dept'), r.data.depts);
      fillSelect($('f-item'), r.data.items);
      fillSelect($('e-dept'), r.data.depts);
      fillSelect($('e-item'), r.data.items);
      return load();
    }).catch(function (e) {
      setBusy(false);
      if (!authLost) showMsg('초기 데이터를 불러오지 못했습니다: ' + e.message, 'error');
    });
  }

  function onLogin(ev) {
    ev.preventDefault();
    var id = $('l-id').value.trim(), pw = $('l-pw').value;
    if (!id || !pw) { showLogin('아이디와 비밀번호를 입력하세요.'); return; }
    var btn = $('btn-login');
    btn.disabled = true; btn.textContent = '확인 중…';
    api('login', { id: id, pw: pw }).then(function (r) {
      saveSession(r.data.token, r.data.user);
      $('l-pw').value = '';
      return enterApp();
    }).catch(function (e) {
      showLogin(e.message);
    }).then(function () {
      btn.disabled = false; btn.textContent = '로그인';
    });
  }

  function onLogout() {
    var t = token;
    saveSession('', null);
    if (editingId) setEditMode(null);
    showLogin('로그아웃했습니다.', 'info');
    if (t) {
      fetch(URL_, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'logout', token: t })
      }).catch(function () { /* 토큰은 어차피 6시간 뒤 만료 */ });
    }
  }

  function init() {
    if (!URL_) {
      $('login-view').hidden = false;
      $('login-msg').textContent = 'config.js 에 WEB_APP_URL 이 없습니다.';
      $('login-msg').className = 'msg show error';
      return;
    }
    $('login-form').addEventListener('submit', onLogin);
    document.querySelectorAll('.tab').forEach(function (t) {
      t.addEventListener('click', function () { showTab(t.getAttribute('data-tab')); });
    });
    $('an-exclude').addEventListener('change', renderAnalysis);
    $('notify-list').addEventListener('click', function (ev) {
      var b = ev.target.closest('button[data-notify]');
      if (b) previewNotify(b.getAttribute('data-notify'));
    });
    $('btn-np-refresh').addEventListener('click', function () { if (previewDept) previewNotify(previewDept); });
    $('btn-np-send').addEventListener('click', sendNotify);
    $('btn-np-close').addEventListener('click', function () { $('notify-preview').hidden = true; previewDept = null; });
    $('btn-print').addEventListener('click', function () { showTab('tab-analysis'); window.print(); });
    if (window.BudgetAnalysis) window.BudgetAnalysis.bindTooltip($('tab-analysis'));
    $('btn-logout').addEventListener('click', onLogout);
    $('btn-search').addEventListener('click', load);
    $('btn-reset').addEventListener('click', function () {
      $('f-dept').value = ''; $('f-item').value = '';
      $('f-from').value = ''; $('f-to').value = '';
      load();
    });
    ['f-dept', 'f-item'].forEach(function (id) { $(id).addEventListener('change', load); });

    $('expense-form').addEventListener('submit', onSubmit);
    $('btn-clear').addEventListener('click', function () { clearForm(); hideFormMsg(); });
    $('btn-cancel').addEventListener('click', cancelEdit);
    $('btn-history').addEventListener('click', loadHistory);
    $('btn-history-all').addEventListener('click', function () { $('h-id').value = ''; loadHistory(); });
    $('h-id').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') loadHistory(); });
    $('history-body').addEventListener('click', function (ev) {
      var a = ev.target.closest('a[data-hid]');
      if (!a) return;
      $('h-id').value = a.getAttribute('data-hid');
      loadHistory();
    });
    $('expense-body').addEventListener('click', function (ev) {
      var b = ev.target.closest('button[data-act]');
      if (!b) return;
      var act = b.getAttribute('data-act'), id = b.getAttribute('data-id');
      if (act === 'edit') startEdit(id);
      if (act === 'delete') deleteExpense(id, b);
    });
    $('e-date').value = today();

    if (token) enterApp(); // 같은 탭에서 새로고침한 경우: 서버가 토큰을 다시 확인
    else showLogin();
  }

  init();
})();
