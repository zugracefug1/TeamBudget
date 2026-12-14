// 경영 분석 — 화면에서 계산 (서버 변경 없음)
// 입력: 정상 지출 목록 + 예산표. 출력: 요약 지표, 자동 경영 요약, 차트 3개, 위험 진단 표, 이상 지출 표.
(function () {
  'use strict';

  // 차트 색: 검증기(dataviz validate_palette) 통과한 순서 — 항목 순서에 고정, 순위로 바꾸지 않는다
  var ITEM_COLORS = ['#3f7fc0', '#d0703f', '#9a6fb8', '#4f9a5a'];
  var ANOMALY = { MULTIPLE: 5, MIN_AMOUNT: 1000000 }; // 같은 항목 중앙값의 5배 이상 & 100만 원 이상

  var $ = function (id) { return document.getElementById(id); };
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function won(n) { return Math.round(Number(n || 0)).toLocaleString('ko-KR'); }
  function pct(n) { return (Math.round(n * 10) / 10).toFixed(1) + '%'; }
  /** 짧은 금액: 1.2억 / 350만 */
  function short(n) {
    var a = Math.abs(n), s = n < 0 ? '-' : '';
    if (a >= 1e8) return s + (Math.round(a / 1e7) / 10) + '억';
    if (a >= 1e4) return s + Math.round(a / 1e4).toLocaleString('ko-KR') + '만';
    return s + Math.round(a).toLocaleString('ko-KR');
  }
  function median(arr) {
    if (!arr.length) return 0;
    var s = arr.slice().sort(function (a, b) { return a - b; });
    var m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  // ── 계산 ──
  function analyze(expenses, budgets, opts) {
    opts = opts || {};
    var now = opts.today || new Date();
    var years = {};
    expenses.forEach(function (x) { var y = x.일자.slice(0, 4); years[y] = (years[y] || 0) + 1; });
    var year = Object.keys(years).sort(function (a, b) { return years[b] - years[a]; })[0] || String(now.getFullYear());
    var Y = Number(year);
    var start = new Date(Y, 0, 1), end = new Date(Y, 11, 31);
    var asOf = now < start ? start : (now > end ? end : now);
    var daysInYear = Math.round((new Date(Y + 1, 0, 1) - start) / 864e5);
    var elapsedDays = Math.floor((asOf - start) / 864e5) + 1;
    var elapsed = elapsedDays / daysInYear;

    var inYear = expenses.filter(function (x) { return x.일자.slice(0, 4) === year; });

    // 이상 지출: 같은 항목 금액의 중앙값 대비
    var byItem = {};
    inYear.forEach(function (x) { (byItem[x.항목] = byItem[x.항목] || []).push(x.금액); });
    var med = {};
    Object.keys(byItem).forEach(function (k) { med[k] = median(byItem[k]); });
    var anomalies = inYear.filter(function (x) {
      return x.금액 >= ANOMALY.MIN_AMOUNT && med[x.항목] > 0 && x.금액 >= med[x.항목] * ANOMALY.MULTIPLE;
    }).map(function (x) { return { x: x, median: med[x.항목], multiple: x.금액 / med[x.항목] }; })
      .sort(function (a, b) { return b.x.금액 - a.x.금액; });
    var anomalyIds = {};
    anomalies.forEach(function (a) { anomalyIds[a.x.ID] = true; });

    var used = opts.excludeAnomalies ? inYear.filter(function (x) { return !anomalyIds[x.ID]; }) : inYear;

    // 부서·항목별 진단
    var spent = {};
    used.forEach(function (x) { var k = x.부서 + '|' + x.항목; spent[k] = (spent[k] || 0) + x.금액; });
    var rows = budgets.map(function (b) {
      var s = spent[b.부서 + '|' + b.항목] || 0;
      var forecast = elapsed > 0 ? s / elapsed : s;
      var rate = b.연간예산 > 0 ? s / b.연간예산 * 100 : 0;
      var fRate = b.연간예산 > 0 ? forecast / b.연간예산 * 100 : 0;
      var status, advice;
      if (s > b.연간예산) {
        status = 'over'; advice = '이미 초과 — 추가 집행 중단, 원인 확인 후 예산 조정 또는 재배분';
      } else if (forecast > b.연간예산) {
        status = 'risk'; advice = '현 추세면 연내 초과 — 남은 집행 계획 점검';
      } else if (fRate >= 90) {
        status = 'watch'; advice = '소진 임박 — 신규 집행 사전 승인';
      } else if (fRate < 50) {
        status = 'slack'; advice = '집행 부진 — 계획 지연 확인, 재배분 후보';
      } else {
        status = 'ok'; advice = '계획 범위 안';
      }
      var exhaust = '';
      if (s >= b.연간예산 && b.연간예산 > 0) exhaust = '소진됨';
      else if (s > 0 && elapsedDays > 0) {
        var daily = s / elapsedDays;
        var dayN = Math.ceil(b.연간예산 / daily);
        if (dayN <= daysInYear) {
          var d = new Date(Y, 0, dayN);
          exhaust = (d.getMonth() + 1) + '월 ' + d.getDate() + '일 예상';
        } else exhaust = '연내 소진 안 함';
      } else exhaust = '집행 없음';
      return {
        부서: b.부서, 항목: b.항목, 예산: b.연간예산, 집행: s, 잔액: b.연간예산 - s,
        집행률: rate, 예상집행: forecast, 예상률: fRate, status: status, advice: advice, exhaust: exhaust
      };
    });

    var totalBudget = rows.reduce(function (a, r) { return a + r.예산; }, 0);
    var totalSpent = rows.reduce(function (a, r) { return a + r.집행; }, 0);
    var totalForecast = rows.reduce(function (a, r) { return a + r.예상집행; }, 0);

    // 월별
    var monthly = [];
    for (var m = 1; m <= 12; m++) monthly.push(0);
    used.forEach(function (x) { monthly[Number(x.일자.slice(5, 7)) - 1] += x.금액; });
    var asOfMonth = asOf.getMonth() + 1;

    // 부서별
    var depts = [];
    budgets.forEach(function (b) { if (depts.indexOf(b.부서) < 0) depts.push(b.부서); });
    var items = [];
    budgets.forEach(function (b) { if (items.indexOf(b.항목) < 0) items.push(b.항목); });
    var deptRows = depts.map(function (d) {
      var rs = rows.filter(function (r) { return r.부서 === d; });
      var bud = rs.reduce(function (a, r) { return a + r.예산; }, 0);
      var sp = rs.reduce(function (a, r) { return a + r.집행; }, 0);
      return {
        부서: d, 예산: bud, 집행: sp, 집행률: bud > 0 ? sp / bud * 100 : 0,
        parts: items.map(function (it) {
          var r = rs.filter(function (x) { return x.항목 === it; })[0];
          return { 항목: it, 집행: r ? r.집행 : 0 };
        })
      };
    });

    var remainMonths = Math.max(0, 12 - asOfMonth + (1 - asOf.getDate() / new Date(Y, asOfMonth, 0).getDate()));
    return {
      year: year, asOf: asOf, elapsed: elapsed, rows: rows, items: items, depts: depts, deptRows: deptRows,
      totalBudget: totalBudget, totalSpent: totalSpent, totalForecast: totalForecast,
      monthly: monthly, asOfMonth: asOfMonth, anomalies: anomalies,
      remainMonths: remainMonths, excludeAnomalies: !!opts.excludeAnomalies,
      rawSpent: inYear.reduce(function (a, x) { return a + x.금액; }, 0)
    };
  }

  // ── 자동 경영 요약 ──
  var STATUS = {
    over: { icon: '✕', label: '초과', cls: 'st-over' },
    risk: { icon: '▲', label: '초과 예상', cls: 'st-risk' },
    watch: { icon: '!', label: '주의', cls: 'st-watch' },
    ok: { icon: '✓', label: '양호', cls: 'st-ok' },
    slack: { icon: '○', label: '집행 부진', cls: 'st-slack' }
  };

  function insights(a) {
    var out = [];
    var rate = a.totalBudget ? a.totalSpent / a.totalBudget * 100 : 0;
    var gap = rate - a.elapsed * 100;
    out.push({
      st: gap > 10 ? 'risk' : (gap < -25 ? 'slack' : 'ok'),
      text: a.year + '년 전체 집행 <b>' + short(a.totalSpent) + '원</b> / 예산 ' + short(a.totalBudget) + '원 (<b>' + pct(rate) +
        '</b>). 연간 경과 ' + pct(a.elapsed * 100) + ' 대비 ' +
        (gap > 10 ? '<b>집행 속도가 빠릅니다</b>' : gap < -25 ? '<b>집행이 크게 늦습니다</b>' : '대체로 계획 범위입니다') + '.'
    });
    var over = a.rows.filter(function (r) { return r.status === 'over'; }).sort(function (x, y) { return y.집행률 - x.집행률; });
    if (over.length) {
      var overAmt = over.reduce(function (s, r) { return s + (r.집행 - r.예산); }, 0);
      out.push({
        st: 'over',
        text: '<b>예산 초과 ' + over.length + '건</b>, 초과액 합계 <b>' + short(overAmt) + '원</b>: ' +
          over.slice(0, 3).map(function (r) { return esc(r.부서 + ' ' + r.항목) + '(' + pct(r.집행률) + ')'; }).join(', ') +
          (over.length > 3 ? ' 외' : '') + '.'
      });
    }
    var risk = a.rows.filter(function (r) { return r.status === 'risk'; });
    if (risk.length) {
      out.push({
        st: 'risk',
        text: '현 추세가 이어지면 <b>' + risk.length + '건이 연내 초과</b> 예상: ' +
          risk.map(function (r) { return esc(r.부서 + ' ' + r.항목) + '(예상 ' + pct(r.예상률) + ')'; }).join(', ') + '.'
      });
    }
    if (a.anomalies.length) {
      var anAmt = a.anomalies.reduce(function (s, x) { return s + x.x.금액; }, 0);
      out.push({
        st: 'watch',
        text: '<b>이상 지출 ' + a.anomalies.length + '건</b>(같은 항목 평소 금액의 ' + ANOMALY.MULTIPLE + '배 이상, 합계 ' + short(anAmt) +
          '원) — 입력 오류인지 먼저 확인하세요. 이 건들이 전체 집행의 ' + pct(a.rawSpent ? anAmt / a.rawSpent * 100 : 0) + '를 차지합니다.' +
          (a.excludeAnomalies ? ' <i>(지금은 이상 지출을 빼고 계산한 화면)</i>' : '')
      });
    }
    var slack = a.rows.filter(function (r) { return r.status === 'slack' && r.잔액 > 0; });
    var slackAmt = slack.reduce(function (s, r) { return s + Math.max(0, r.예산 - r.예상집행); }, 0);
    var overNeed = a.rows.reduce(function (s, r) { return s + Math.max(0, r.예상집행 - r.예산); }, 0);
    if (slack.length) {
      out.push({
        st: 'slack',
        text: '집행 부진 ' + slack.length + '건에서 연말까지 쓰지 않을 것으로 보이는 예산 약 <b>' + short(slackAmt) + '원</b>' +
          (overNeed > 0 ? ' — 초과(예상) 부족분 ' + short(overNeed) + '원의 ' +
            (slackAmt >= overNeed ? '<b>전액을 재배분으로 충당 가능</b>' : '<b>' + pct(slackAmt / overNeed * 100) + '만 충당 가능</b>') : '') + '.'
      });
    }
    if (a.deptRows.length > 1) {
      var ds = a.deptRows.slice().sort(function (x, y) { return y.집행률 - x.집행률; });
      out.push({
        st: 'ok',
        text: '부서별 집행률: 가장 높은 곳 <b>' + esc(ds[0].부서) + ' ' + pct(ds[0].집행률) + '</b>, 가장 낮은 곳 <b>' +
          esc(ds[ds.length - 1].부서) + ' ' + pct(ds[ds.length - 1].집행률) + '</b>.'
      });
    }
    return out;
  }

  // ── 차트 공통 ──
  /** 눈금 간격이 1·2·5 단위로 떨어지는 축: { max, ticks } */
  function niceScale(v, count) {
    count = count || 4;
    if (!(v > 0)) return { max: 1, ticks: [0, 1] };
    var raw = v / count;
    var p = Math.pow(10, Math.floor(Math.log10(raw)));
    var n = raw / p;
    var step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
    var max = Math.ceil(v / step) * step;
    var t = [];
    for (var x = 0; x <= max + step / 2; x += step) t.push(x);
    return { max: max, ticks: t };
  }

  // 누적 집행 vs 예산 균등선 (+ 현 추세 예상)
  function cumulativeChart(a) {
    var W = 640, H = 260, L = 56, R = 96, T = 16, B = 28;
    var cum = [], s = 0;
    a.monthly.forEach(function (v, i) { s += v; cum.push(s); });
    var sc = niceScale(Math.max(a.totalBudget, a.totalForecast, s) * 1.02), max = sc.max;
    var x = function (m) { return L + (W - L - R) * (m / 12); };
    var y = function (v) { return T + (H - T - B) * (1 - v / max); };
    var g = [];
    sc.ticks.forEach(function (t) {
      g.push('<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(t) + '" y2="' + y(t) + '"/>' +
        '<text class="axis" x="' + (L - 8) + '" y="' + (y(t) + 4) + '" text-anchor="end">' + short(t) + '</text>');
    });
    for (var m = 1; m <= 12; m++) {
      if (m % 2 === 1 || m === 12) g.push('<text class="axis" x="' + x(m) + '" y="' + (H - 8) + '" text-anchor="middle">' + m + '월</text>');
    }
    // 예산 균등선
    g.push('<line class="pace" x1="' + x(0) + '" y1="' + y(0) + '" x2="' + x(12) + '" y2="' + y(a.totalBudget) + '"/>');
    g.push('<text class="lbl" x="' + (x(12) + 6) + '" y="' + (y(a.totalBudget) + 4) + '">예산 ' + short(a.totalBudget) + '</text>');
    // 실제 누적 (기준월까지)
    var pts = ['M' + x(0) + ',' + y(0)];
    for (var i = 1; i <= a.asOfMonth; i++) pts.push('L' + x(i) + ',' + y(cum[i - 1]));
    g.push('<path class="actual" d="' + pts.join(' ') + '"/>');
    // 현 추세 예상
    var lastX = x(a.asOfMonth), lastY = y(cum[a.asOfMonth - 1]);
    if (a.asOfMonth < 12 || a.elapsed < 1) {
      g.push('<path class="forecast" d="M' + lastX + ',' + lastY + ' L' + x(12) + ',' + y(a.totalForecast) + '"/>');
    }
    var labelGap = Math.abs(y(a.totalForecast) - y(a.totalBudget)) < 14 ? 14 : 0;
    g.push('<text class="lbl strong" x="' + (x(12) + 6) + '" y="' + (y(a.totalForecast) + 4 + (y(a.totalForecast) >= y(a.totalBudget) ? labelGap : -labelGap)) +
      '">예상 ' + short(a.totalForecast) + '</text>');
    // 점 + 툴팁
    for (var j = 1; j <= a.asOfMonth; j++) {
      g.push('<circle class="dot" cx="' + x(j) + '" cy="' + y(cum[j - 1]) + '" r="4" data-tip="' +
        esc(a.year + '년 ' + j + '월 말 누적 ' + won(cum[j - 1]) + '원 · 균등선 ' + won(a.totalBudget * j / 12) + '원') + '"/>');
      g.push('<rect class="hit" x="' + (x(j) - 14) + '" y="' + T + '" width="28" height="' + (H - T - B) + '" data-tip="' +
        esc(a.year + '년 ' + j + '월 말 누적 ' + won(cum[j - 1]) + '원 · 균등선 ' + won(a.totalBudget * j / 12) + '원') + '"/>');
    }
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="누적 집행과 예산 균등선">' + g.join('') + '</svg>';
  }

  // 월별 집행액 막대
  function monthlyChart(a) {
    var W = 640, H = 220, L = 56, R = 16, T = 16, B = 28;
    var sc = niceScale(Math.max.apply(null, a.monthly) * 1.08 || 1), max = sc.max;
    var bw = (W - L - R) / 12;
    var y = function (v) { return T + (H - T - B) * (1 - v / max); };
    var g = [];
    sc.ticks.forEach(function (t) {
      g.push('<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(t) + '" y2="' + y(t) + '"/>' +
        '<text class="axis" x="' + (L - 8) + '" y="' + (y(t) + 4) + '" text-anchor="end">' + short(t) + '</text>');
    });
    var peak = a.monthly.indexOf(Math.max.apply(null, a.monthly));
    a.monthly.forEach(function (v, i) {
      var x0 = L + bw * i + bw * 0.2, w = bw * 0.6;
      var h = Math.max(0, y(0) - y(v));
      if (v > 0) {
        var r = Math.min(4, w / 2, h);
        // 위쪽만 둥근 막대 (바닥에 붙음)
        g.push('<path class="mbar" d="M' + x0 + ',' + y(0) + ' V' + (y(v) + r) + ' Q' + x0 + ',' + y(v) + ' ' + (x0 + r) + ',' + y(v) +
          ' H' + (x0 + w - r) + ' Q' + (x0 + w) + ',' + y(v) + ' ' + (x0 + w) + ',' + (y(v) + r) + ' V' + y(0) + ' Z"/>');
      }
      g.push('<rect class="hit" x="' + (L + bw * i) + '" y="' + T + '" width="' + bw + '" height="' + (H - T - B) + '" data-tip="' +
        esc((i + 1) + '월 집행 ' + won(v) + '원') + '"/>');
      g.push('<text class="axis" x="' + (L + bw * i + bw / 2) + '" y="' + (H - 8) + '" text-anchor="middle">' + (i + 1) + '</text>');
      if (i === peak && v > 0) g.push('<text class="lbl strong" x="' + (x0 + w / 2) + '" y="' + (y(v) - 6) + '" text-anchor="middle">' + short(v) + '</text>');
    });
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="월별 집행액">' + g.join('') + '</svg>';
  }

  // 부서별 항목 구성 (가로 누적 막대, 항목 색 고정)
  function deptChart(a) {
    var W = 1100, rowH = 40, T = 6, L = 70, R = 150;
    var H = T + a.deptRows.length * rowH + 4;
    var max = niceScale(Math.max.apply(null, a.deptRows.map(function (d) { return Math.max(d.집행, d.예산); })) || 1).max;
    var x = function (v) { return L + (W - L - R) * (v / max); };
    var g = [];
    a.deptRows.forEach(function (d, i) {
      var yy = T + i * rowH, bh = 18, by = yy + 8;
      g.push('<text class="axis strong" x="' + (L - 10) + '" y="' + (by + 13) + '" text-anchor="end">' + esc(d.부서) + '</text>');
      var acc = 0;
      d.parts.forEach(function (p, k) {
        if (p.집행 <= 0) return;
        var x0 = x(acc), x1 = x(acc + p.집행);
        var w = Math.max(1, x1 - x0 - 2); // 2px 간격
        g.push('<rect class="seg" x="' + x0 + '" y="' + by + '" width="' + w + '" height="' + bh + '" rx="3" fill="' + ITEM_COLORS[k % ITEM_COLORS.length] +
          '" data-tip="' + esc(d.부서 + ' · ' + p.항목 + ' ' + won(p.집행) + '원') + '"/>');
        acc += p.집행;
      });
      // 예산 표시선
      g.push('<line class="budget-mark" x1="' + x(d.예산) + '" x2="' + x(d.예산) + '" y1="' + (by - 4) + '" y2="' + (by + bh + 4) + '"/>');
      g.push('<text class="lbl" x="' + (Math.max(x(d.집행), x(d.예산)) + 8) + '" y="' + (by + 13) + '">' + short(d.집행) + ' · ' + pct(d.집행률) + '</text>');
    });
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="부서별 항목 구성">' + g.join('') + '</svg>';
  }

  function legend(items) {
    return items.map(function (it, k) {
      return '<span class="lg"><i style="background:' + ITEM_COLORS[k % ITEM_COLORS.length] + '"></i>' + esc(it) + '</span>';
    }).join('') + '<span class="lg"><i class="lg-line"></i>예산</span>';
  }

  // ── 그리기 ──
  function render(expenses, budgets, opts) {
    var a = analyze(expenses, budgets, opts);
    var rate = a.totalBudget ? a.totalSpent / a.totalBudget * 100 : 0;
    var fRate = a.totalBudget ? a.totalForecast / a.totalBudget * 100 : 0;
    var riskCount = a.rows.filter(function (r) { return r.status === 'over' || r.status === 'risk'; }).length;
    var remain = a.totalBudget - a.totalSpent;

    $('an-asof').textContent = '기준일 ' + a.asOf.getFullYear() + '-' + pad2(a.asOf.getMonth() + 1) + '-' + pad2(a.asOf.getDate()) +
      ' · 연간 경과 ' + pct(a.elapsed * 100) + (a.excludeAnomalies ? ' · 이상 지출 제외' : '');
    $('an-kpis').innerHTML = [
      ['연말 예상 집행', short(a.totalForecast) + '원', '예산 대비 ' + pct(fRate), fRate > 100 ? 'bad' : ''],
      ['현재 집행률', pct(rate), '경과율 ' + pct(a.elapsed * 100), ''],
      ['초과·초과 예상', riskCount + '건', '전체 ' + a.rows.length + '개 예산 중', riskCount ? 'bad' : ''],
      ['이상 지출', a.anomalies.length + '건', a.anomalies.length ? '확인 필요' : '없음', a.anomalies.length ? 'warn' : ''],
      ['남은 기간 월 가용액', remain > 0 && a.remainMonths > 0.05 ? short(remain / a.remainMonths) + '원' : (remain > 0 ? short(remain) + '원' : '없음'),
        '잔액 ' + short(remain) + '원', remain < 0 ? 'bad' : '']
    ].map(function (k) {
      return '<div class="kpi ' + k[3] + '"><div class="label">' + k[0] + '</div><div class="value">' + k[1] + '</div><div class="sub">' + k[2] + '</div></div>';
    }).join('');

    $('an-insights').innerHTML = insights(a).map(function (i) {
      var s = STATUS[i.st];
      return '<li class="' + s.cls + '"><span class="st-badge">' + s.icon + ' ' + s.label + '</span><span>' + i.text + '</span></li>';
    }).join('');

    $('an-cum').innerHTML = cumulativeChart(a);
    $('an-month').innerHTML = monthlyChart(a);
    $('an-dept').innerHTML = deptChart(a);
    $('an-legend').innerHTML = legend(a.items);

    var order = { over: 0, risk: 1, watch: 2, slack: 3, ok: 4 };
    $('an-risk-body').innerHTML = a.rows.slice().sort(function (x, y) {
      return order[x.status] - order[y.status] || y.예상률 - x.예상률;
    }).map(function (r) {
      var s = STATUS[r.status];
      return '<tr><td>' + esc(r.부서) + '</td><td>' + esc(r.항목) + '</td>' +
        '<td class="num">' + won(r.예산) + '</td><td class="num">' + won(r.집행) + '</td>' +
        '<td class="num">' + pct(r.집행률) + '</td><td class="num">' + pct(r.예상률) + '</td>' +
        '<td>' + esc(r.exhaust) + '</td>' +
        '<td><span class="st-badge ' + s.cls + '">' + s.icon + ' ' + s.label + '</span></td>' +
        '<td class="wrap">' + esc(r.advice) + '</td></tr>';
    }).join('');

    // 부서별 알릴 문제 수 (초과·초과 예상·주의 + 이상 지출) — 알림 카드용
    a.deptIssues = a.depts.map(function (d) {
      var n = a.rows.filter(function (r) { return r.부서 === d && (r.status === 'over' || r.status === 'risk' || r.status === 'watch'); }).length;
      var an = a.anomalies.filter(function (x) { return x.x.부서 === d; }).length;
      return { 부서: d, count: n + an, budget: n, anomaly: an };
    });
    if (typeof opts === 'object' && opts && typeof opts.onIssues === 'function') opts.onIssues(a.deptIssues);

    $('an-anom-body').innerHTML = a.anomalies.length ? a.anomalies.map(function (n) {
      return '<tr><td>' + esc(n.x.ID) + '</td><td>' + esc(n.x.일자) + '</td><td>' + esc(n.x.부서) + '</td><td>' + esc(n.x.항목) + '</td>' +
        '<td class="num">' + won(n.x.금액) + '</td><td class="num">' + won(n.median) + '</td>' +
        '<td class="num"><b>' + (Math.round(n.multiple * 10) / 10) + '배</b></td><td class="wrap">' + esc(n.x.내용) + '</td></tr>';
    }).join('') : '<tr><td colspan="8" class="empty">이상 지출이 없습니다.</td></tr>';
  }

  // ── 툴팁 (data-tip 이 있는 모든 차트 요소) ──
  function bindTooltip(root) {
    var tip = document.createElement('div');
    tip.className = 'viz-tip';
    tip.hidden = true;
    document.body.appendChild(tip);
    root.addEventListener('mousemove', function (ev) {
      var t = ev.target.closest('[data-tip]');
      if (!t) { tip.hidden = true; return; }
      tip.textContent = t.getAttribute('data-tip');
      tip.hidden = false;
      var x = ev.clientX + 14, y = ev.clientY + 14;
      if (x + tip.offsetWidth > window.innerWidth - 8) x = ev.clientX - tip.offsetWidth - 14;
      tip.style.left = x + 'px'; tip.style.top = y + 'px';
    });
    root.addEventListener('mouseleave', function () { tip.hidden = true; });
  }

  window.BudgetAnalysis = { render: render, analyze: analyze, bindTooltip: bindTooltip };
})();
