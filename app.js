/**
 * 별하람초등학교 아침운동장 활동 & 별하람 PAY 관리 프로그램
 * 메인 UI 렌더링 및 비즈니스 로직
 */

(function () {
  const D = window.ByeolharamData;
  let state = D.loadData();
  let currentTab = 'dashboard';

  const TAB_META = {
    dashboard: {
      title: '대시보드',
      subtitle: '아침 운동장 활동 현황과 별하람 PAY 적립 통계를 한눈에 확인하세요.'
    },
    activities: {
      title: '아침 활동 기록',
      subtitle: '운동장 활동 수치를 입력하면 별하람 PAY가 자동으로 계산되어 적립됩니다.'
    },
    pay: {
      title: '별하람 PAY 관리',
      subtitle: '학생별 보유 PAY 확인, 학급 상점 보상 교환 및 보너스 지급을 관리합니다.'
    },
    stats: {
      title: '수치 통계 리포트',
      subtitle: '기간별 운동장 활동 수치와 학생별 참여 통계를 분석하고 엑셀로 내보냅니다.'
    },
    students: {
      title: '학생·교직원 등록',
      subtitle: '전교 35학급(각 30명)과 교직원 1학급(100명) 명단을 등록하고 관리합니다.'
    },
    settings: {
      title: '학교·종목 설정',
      subtitle: '학교 정보, 운동장 활동 종목과 별하람 PAY 환산 규칙, 상점 보상을 설정합니다.'
    }
  };

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function uid(prefix) {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  }

  // 저장 실패 직후에는 "완료" 안내를 띄우지 않기 위한 플래그
  let lastSaveFailed = false;

  function showToast(message, type = 'success', duration = 2800) {
    if (type === 'success' && lastSaveFailed) return;
    const container = document.getElementById('toastContainer');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, duration);
  }

  // 렌더링 중 반복 계산을 줄이기 위한 캐시 (상태가 바뀌면 renderAll에서 비움)
  let paySummaryCache = null;
  let classMapCache = null;

  function invalidateCaches() {
    paySummaryCache = null;
    classMapCache = null;
  }

  function saveAndRender() {
    invalidateCaches();
    const ok = D.saveData(state);
    renderAll();
    if (!ok) {
      lastSaveFailed = true;
      setTimeout(() => {
        lastSaveFailed = false;
      }, 0);
      showToast(
        '⚠️ 브라우저 저장 공간이 부족해 방금 변경 내용이 저장되지 않았습니다. 창을 닫기 전에 [학교·종목 설정 > JSON 백업]으로 바로 백업한 뒤 오래된 기록을 정리해 주세요.',
        'error',
        10000
      );
    }
    return ok;
  }

  function getActiveActivities() {
    return state.activities.filter((a) => !a.archived);
  }

  function getStudentMap() {
    const map = {};
    state.students.forEach((s) => {
      map[s.id] = s;
    });
    return map;
  }

  function getActivityMap() {
    const map = {};
    state.activities.forEach((a) => {
      map[a.id] = a;
    });
    return map;
  }

  function getStudentPaySummary(studentId) {
    if (!paySummaryCache) {
      paySummaryCache = {};
      state.payLedger.forEach((item) => {
        const sum =
          paySummaryCache[item.studentId] ||
          (paySummaryCache[item.studentId] = { earned: 0, spent: 0, balance: 0 });
        if (item.amount >= 0) sum.earned += item.amount;
        else sum.spent += Math.abs(item.amount);
        sum.balance = sum.earned - sum.spent;
      });
    }
    const sum = paySummaryCache[studentId];
    return sum ? { ...sum } : { earned: 0, spent: 0, balance: 0 };
  }

  function getClassMap() {
    if (!classMapCache) {
      classMapCache = {};
      (state.classes || D.DEFAULT_CLASSES).forEach((c) => {
        classMapCache[c.id] = c;
      });
    }
    return classMapCache;
  }

  function logKey(studentId, date, activityId) {
    return `${studentId}|${date}|${activityId}`;
  }

  function getClassName(classId) {
    const cls = getClassMap()[classId];
    return cls ? cls.name : '미배정';
  }

  function populateClassSelect(selectEl, includeAll = false, showCount = true) {
    const prev = selectEl.value;
    const classes = state.classes || D.DEFAULT_CLASSES;
    const countMap = {};
    state.students.forEach((s) => {
      countMap[s.classId] = (countMap[s.classId] || 0) + 1;
    });

    let html = includeAll ? `<option value="all">전체 학급 (${state.students.length}명)</option>` : '';
    html += classes
      .map((c) => {
        const cnt = countMap[c.id] || 0;
        const label = showCount ? `${c.name} (${cnt}/${c.capacity}명)` : c.name;
        return `<option value="${c.id}">${escapeHtml(label)}</option>`;
      })
      .join('');

    selectEl.innerHTML = html;
    if (prev && (prev === 'all' && includeAll || classes.some((c) => c.id === prev))) {
      selectEl.value = prev;
    } else if (!includeAll && classes.length > 0) {
      selectEl.value = classes[0].id;
    }
  }

  function getSortedStudents(classId = 'all') {
    const list = classId === 'all'
      ? state.students
      : state.students.filter((s) => s.classId === classId);
    const clsMap = getClassMap();
    return [...list].sort((a, b) => {
      const ca = clsMap[a.classId];
      const cb = clsMap[b.classId];
      const ga = ca ? (ca.isStaff ? 99 : ca.grade * 100 + ca.classNum) : 999;
      const gb = cb ? (cb.isStaff ? 99 : cb.grade * 100 + cb.classNum) : 999;
      if (ga !== gb) return ga - gb;
      return (a.number || 0) - (b.number || 0);
    });
  }

  function isDateInPeriod(dateStr, period) {
    if (period === 'all') return true;
    const today = D.getTodayStr(0);
    if (period === 'today') return dateStr === today;
    if (period === 'week') {
      const weekStart = D.getTodayStr(-6);
      return dateStr >= weekStart && dateStr <= today;
    }
    if (period === 'month') {
      return dateStr.slice(0, 7) === today.slice(0, 7);
    }
    return true;
  }

  // 탭 전환
  function switchTab(tabId) {
    currentTab = tabId;
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabId);
    });
    document.querySelectorAll('.tab-view').forEach((view) => {
      view.classList.toggle('active', view.id === `tab-${tabId}`);
    });
    const meta = TAB_META[tabId] || TAB_META.dashboard;
    document.getElementById('pageTitle').textContent = meta.title;
    document.getElementById('pageSubtitle').textContent = meta.subtitle;
    renderAll();
  }

  // 사이드바 & 헤더 렌더링
  function renderHeader() {
    const info = state.schoolInfo;
    document.getElementById('sidebarSchoolName').textContent = info.schoolName || '별하람초등학교';
    document.getElementById('sidebarClassInfo').textContent = `${info.gradeClass || ''} · 아침운동장`;
    document.getElementById('sidebarToday').textContent = `오늘: ${D.getTodayStr(0)}`;
  }

  // 1. 대시보드 렌더링
  function renderDashboard() {
    const today = D.getTodayStr(0);
    const todayLogs = state.logs.filter((l) => l.date === today);
    const todayParticipants = new Set(todayLogs.map((l) => l.studentId)).size;
    const todayPay = todayLogs.reduce((sum, l) => sum + (l.earnedPay || 0), 0);

    const totalCirculation = state.students.reduce(
      (sum, s) => sum + getStudentPaySummary(s.id).balance,
      0
    );

    const kpis = [
      {
        icon: '👟',
        bg: '#eff6ff',
        label: '오늘 아침 활동 참여',
        value: `${todayParticipants}명`,
        sub: `전체 ${state.students.length}명 중`
      },
      {
        icon: '🔥',
        bg: '#d1fae5',
        label: '오늘 총 활동 기록',
        value: `${todayLogs.length}건`,
        sub: '종목별 참여 합계'
      },
      {
        icon: '🪙',
        bg: '#fef3c7',
        label: '오늘 지급된 별하람 PAY',
        value: `${todayPay.toLocaleString()} PAY`,
        sub: '아침 활동 자동 적립'
      },
      {
        icon: '⭐',
        bg: '#ede9fe',
        label: '전교 전체 보유 PAY',
        value: `${totalCirculation.toLocaleString()} PAY`,
        sub: '사용 가능한 총 포인트'
      }
    ];

    document.getElementById('dashboardKpis').innerHTML = kpis
      .map(
        (k) => `
      <div class="kpi-card">
        <div class="kpi-icon" style="background:${k.bg}">${k.icon}</div>
        <div>
          <div class="kpi-label">${k.label}</div>
          <div class="kpi-value">${k.value}</div>
          <div class="kpi-sub">${k.sub}</div>
        </div>
      </div>`
      )
      .join('');

    renderWeeklyChart();
    renderPayRanking();
    renderActivityDistribution();
    renderGoalProgress(todayParticipants);
  }

  function renderWeeklyChart() {
    const container = document.getElementById('weeklyChartContainer');
    const days = [];
    for (let i = -6; i <= 0; i++) {
      const dateStr = D.getTodayStr(i);
      const dayLogs = state.logs.filter((l) => l.date === dateStr);
      const participants = new Set(dayLogs.map((l) => l.studentId)).size;
      const paySum = dayLogs.reduce((s, l) => s + (l.earnedPay || 0), 0);
      days.push({
        label: dateStr.slice(5).replace('-', '/'),
        participants,
        paySum
      });
    }

    const maxVal = Math.max(...days.map((d) => d.participants), 1);
    const width = 460;
    const height = 200;
    const barW = 36;
    const gap = 24;
    const startX = 28;

    const barsSvg = days
      .map((d, idx) => {
        const x = startX + idx * (barW + gap);
        const barH = Math.round((d.participants / maxVal) * 120);
        const y = 148 - barH;
        return `
          <g>
            <rect x="${x}" y="${y}" width="${barW}" height="${Math.max(barH, 4)}" rx="6" fill="#3b82f6" opacity="0.88" />
            <text x="${x + barW / 2}" y="${y - 6}" text-anchor="middle" font-size="11" font-weight="700" fill="#1e293b">${d.participants}명</text>
            <text x="${x + barW / 2}" y="168" text-anchor="middle" font-size="11" fill="#64748b">${d.label}</text>
            <text x="${x + barW / 2}" y="185" text-anchor="middle" font-size="10" font-weight="600" fill="#d97706">${d.paySum}P</text>
          </g>
        `;
      })
      .join('');

    container.innerHTML = `
      <svg viewBox="0 0 ${width} ${height}" width="100%" height="210">
        <line x1="16" y1="148" x2="${width - 16}" y2="148" stroke="#e2e8f0" stroke-width="1.5" />
        ${barsSvg}
      </svg>
    `;
  }

  function renderPayRanking() {
    const container = document.getElementById('payRankingList');
    if (state.students.length === 0) {
      container.innerHTML = '<div class="empty-state">등록된 학생이 없습니다.</div>';
      return;
    }

    const ranked = state.students
      .map((s) => ({ ...s, ...getStudentPaySummary(s.id) }))
      .sort((a, b) => b.balance - a.balance)
      .slice(0, 5);

    container.innerHTML = ranked
      .map((s, idx) => {
        const topClass = idx === 0 ? 'top1' : idx === 1 ? 'top2' : idx === 2 ? 'top3' : '';
        return `
          <div class="rank-item">
            <div class="rank-left">
              <div class="rank-num ${topClass}">${idx + 1}</div>
              <div>
                <strong>${s.number}번 ${escapeHtml(s.name)}</strong>
                <div style="font-size:11px;color:#64748b;">${escapeHtml(getClassName(s.classId))} · 누적 ${s.earned.toLocaleString()} PAY</div>
              </div>
            </div>
            <span class="badge badge-gold">⭐ ${s.balance.toLocaleString()} PAY</span>
          </div>
        `;
      })
      .join('');
  }

  function renderActivityDistribution() {
    const container = document.getElementById('activityDistContainer');
    const totalCount = state.logs.length;
    if (totalCount === 0) {
      container.innerHTML = '<div class="empty-state">아직 기록된 활동이 없습니다.</div>';
      return;
    }

    container.innerHTML = state.activities
      .map((act) => {
        const actLogs = state.logs.filter((l) => l.activityId === act.id);
        const count = actLogs.length;
        const totalValue = actLogs.reduce((s, l) => s + (Number(l.value) || 0), 0);
        const pct = Math.round((count / totalCount) * 100);
        return `
          <div class="dist-item">
            <div class="dist-label-row">
              <span>${escapeHtml(act.icon)} ${escapeHtml(act.name)}</span>
              <span>${count}회 (총 ${totalValue.toLocaleString()}${escapeHtml(act.unit)} · ${pct}%)</span>
            </div>
            <div class="progress-track">
              <div class="progress-fill" style="width:${pct}%;background:${act.color || '#3b82f6'}"></div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function renderGoalProgress(todayParticipants) {
    const goal = Math.max(1, Number(state.schoolInfo.dailyGoalStudents) || 1);
    const pct = Math.min(100, Math.round((todayParticipants / goal) * 100));
    document.getElementById('goalBadge').textContent = `목표 ${goal}명`;
    document.getElementById('goalProgressContainer').innerHTML = `
      <div class="goal-percent">${pct}%</div>
      <div class="progress-track" style="height:14px;">
        <div class="progress-fill" style="width:${pct}%;background:linear-gradient(90deg,#3b82f6,#10b981);"></div>
      </div>
      <p style="font-size:13px;color:#64748b;">
        오늘 <strong>${todayParticipants}명</strong>의 학생이 아침 운동장에 참여했습니다.
        ${todayParticipants >= goal ? '🎉 오늘의 학급 목표를 달성했어요!' : `목표까지 ${goal - todayParticipants}명 남았습니다.`}
      </p>
    `;
  }

  // 2. 아침 활동 기록 뷰 렌더링
  function renderActivitiesTab() {
    const dateInput = document.getElementById('logDateInput');
    if (!dateInput.value) dateInput.value = D.getTodayStr(0);

    populateClassSelect(document.getElementById('logClassSelect'), false, true);

    const actSelect = document.getElementById('logActivitySelect');
    const prevAct = actSelect.value;
    const activeActs = getActiveActivities();
    actSelect.innerHTML = activeActs
      .map((a) => `<option value="${a.id}">${escapeHtml(a.icon)} ${escapeHtml(a.name)} (${escapeHtml(a.unit)})</option>`)
      .join('');
    if (prevAct && activeActs.some((a) => a.id === prevAct)) {
      actSelect.value = prevAct;
    }

    const filterAct = document.getElementById('filterLogActivity');
    const prevFilter = filterAct.value;
    filterAct.innerHTML =
      '<option value="all">전체 종목</option>' +
      state.activities.map((a) => `<option value="${a.id}">${escapeHtml(a.icon)} ${escapeHtml(a.name)}</option>`).join('');
    filterAct.value = prevFilter || 'all';

    updateActivityRuleAndBatchTable();
    renderActivityLogsTable();
  }

  function updateActivityRuleAndBatchTable() {
    const classId = document.getElementById('logClassSelect').value;
    const actId = document.getElementById('logActivitySelect').value;
    const actMap = getActivityMap();
    const act = actMap[actId];
    const preview = document.getElementById('activityRulePreview');
    const tbody = document.getElementById('batchStudentTbody');

    if (!act) {
      preview.textContent = '종목을 추가해 주세요.';
      tbody.innerHTML = '';
      return;
    }

    preview.textContent = `${act.icon} ${act.name}: 기본 ${act.basePay} PAY + 1${act.unit}당 ${act.payPerUnit} PAY`;

    const students = getSortedStudents(classId);
    if (students.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" class="empty-state">선택한 학급에 등록된 학생이 없습니다. [학생·교직원 등록] 메뉴에서 먼저 등록해 주세요.</td></tr>';
      return;
    }

    const clsMap = getClassMap();
    const buildActOptions = (selectedId) =>
      getActiveActivities()
        .map(
          (a) =>
            `<option value="${a.id}" ${a.id === selectedId ? 'selected' : ''}>${escapeHtml(a.icon)} ${escapeHtml(a.name)}</option>`
        )
        .join('');

    tbody.innerHTML = students
      .map(
        (s) => {
          const grade = clsMap[s.classId]?.grade ?? 6;
          return `
      <tr data-student-id="${s.id}" data-grade="${grade}">
        <td><input type="checkbox" class="batch-check" /></td>
        <td>${s.number}번</td>
        <td><strong>${escapeHtml(s.name)}</strong></td>
        <td>
          <select class="input input-sm batch-activity" style="width:145px;">
            ${buildActOptions(actId)}
          </select>
        </td>
        <td>
          <div style="display:flex;align-items:center;gap:6px;">
            <input type="number" class="input input-sm batch-val" min="0" max="${D.getMaxValue(act)}" step="1" placeholder="0" style="width:85px;" />
            <span class="batch-unit" style="font-size:12px;color:#64748b;font-weight:600;">${escapeHtml(act.unit)}</span>
          </div>
        </td>
        <td class="batch-stamp-preview">-</td>
        <td class="batch-pay-preview" style="font-weight:700;color:#b45309;">0 PAY</td>
        <td><input type="text" class="input input-sm batch-note" placeholder="기타 활동명 또는 메모" /></td>
      </tr>
    `;
        }
      )
      .join('');

    tbody.querySelectorAll('tr').forEach((row) => {
      const check = row.querySelector('.batch-check');
      const actSel = row.querySelector('.batch-activity');
      const valInput = row.querySelector('.batch-val');
      const unitSpan = row.querySelector('.batch-unit');
      const stampCell = row.querySelector('.batch-stamp-preview');
      const payCell = row.querySelector('.batch-pay-preview');
      const grade = Number(row.dataset.grade) || 0;

      const updateRowPay = () => {
        const rowAct = actMap[actSel.value];
        if (rowAct) {
          unitSpan.textContent = rowAct.unit;
          valInput.max = D.getMaxValue(rowAct);
        }
        const val = Number(valInput.value) || 0;
        if (val > 0 && !check.checked) check.checked = true;
        if (rowAct && val > D.getMaxValue(rowAct)) {
          payCell.innerHTML = `<span style="color:#dc2626;">최대 ${D.getMaxValue(rowAct)}${escapeHtml(rowAct.unit)}</span>`;
          stampCell.textContent = '-';
          return;
        }
        const active = check.checked && val > 0 && rowAct;
        const pay = active ? D.calculatePay(rowAct, val) : 0;
        payCell.textContent = `${pay.toLocaleString()} PAY`;
        if (active) {
          const st = D.getActivityStamp(rowAct.id, val, grade);
          stampCell.innerHTML = `<span class="stamp-badge ${st.badgeClass}">${st.icon} ${st.label}</span>`;
        } else {
          stampCell.textContent = '-';
        }
      };

      actSel.addEventListener('change', updateRowPay);
      valInput.addEventListener('input', updateRowPay);
      check.addEventListener('change', updateRowPay);
    });
  }

  function renderActivityLogsTable() {
    const filterDate = document.getElementById('filterLogDate').value;
    const filterAct = document.getElementById('filterLogActivity').value;
    const stuMap = getStudentMap();
    const actMap = getActivityMap();
    const clsMap = getClassMap();

    const filtered = state.logs
      .filter((l) => {
        if (filterDate && l.date !== filterDate) return false;
        if (filterAct !== 'all' && l.activityId !== filterAct) return false;
        return true;
      })
      .sort((a, b) => (b.date > a.date ? 1 : b.date < a.date ? -1 : 0));

    const tbody = document.getElementById('activityLogsTbody');
    if (filtered.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" class="empty-state">조건에 맞는 활동 기록이 없습니다.</td></tr>';
      return;
    }

    tbody.innerHTML = filtered
      .map((l) => {
        const stu = stuMap[l.studentId];
        const act = actMap[l.activityId];
        const grade = stu ? (clsMap[stu.classId]?.grade ?? 0) : 0;
        const st = D.getActivityStamp(l.activityId, l.value, grade);
        const stampHtml = st.tier !== 'none'
          ? `<span class="stamp-badge ${st.badgeClass}">${st.icon} ${st.label}</span>`
          : '-';
        return `
          <tr>
            <td>${l.date}</td>
            <td>${stu ? `${escapeHtml(getClassName(stu.classId))} ${stu.number}번 ${escapeHtml(stu.name)}` : '삭제된 학생'}</td>
            <td>${act ? `${escapeHtml(act.icon)} ${escapeHtml(act.name)}` : '삭제된 종목'}</td>
            <td><strong>${l.value} ${act ? escapeHtml(act.unit) : ''}</strong></td>
            <td>${stampHtml}</td>
            <td><span class="badge badge-gold">+${l.earnedPay} PAY</span></td>
            <td>${escapeHtml(l.note || '-')}</td>
            <td>
              <button class="btn btn-danger btn-sm delete-log-btn" data-id="${l.id}">삭제</button>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  // 3. 별하람 PAY 뷰 렌더링
  function renderPayTab() {
    const classFilterEl = document.getElementById('payClassFilter');
    populateClassSelect(classFilterEl, true, true);
    const classId = classFilterEl.value || 'all';

    const students = getSortedStudents(classId);
    const stuOptions = students
      .map((s) => {
        const sum = getStudentPaySummary(s.id);
        return `<option value="${s.id}">[${escapeHtml(getClassName(s.classId))}] ${s.number}번 ${escapeHtml(s.name)} (보유: ${sum.balance.toLocaleString()} PAY)</option>`;
      })
      .join('');

    document.getElementById('spendStudentSelect').innerHTML = stuOptions || '<option value="">학생 없음</option>';
    document.getElementById('manualPayStudent').innerHTML = stuOptions || '<option value="">학생 없음</option>';

    document.getElementById('spendRewardSelect').innerHTML =
      state.rewards
        .map((r) => `<option value="${r.id}">${escapeHtml(r.icon)} ${escapeHtml(r.name)} (${r.cost} PAY)</option>`)
        .join('') || '<option value="">보상 항목 없음</option>';

    updateSpendSummary();
    renderPayBalancesTable(students);
    renderPayLedgerTable();
  }

  function updateSpendSummary() {
    const stuId = document.getElementById('spendStudentSelect').value;
    const rewId = document.getElementById('spendRewardSelect').value;
    const box = document.getElementById('spendSummaryBox');
    const reward = state.rewards.find((r) => r.id === rewId);

    if (!stuId || !reward) {
      box.textContent = '학생과 보상 항목을 선택해 주세요.';
      return;
    }

    const { balance } = getStudentPaySummary(stuId);
    const after = balance - reward.cost;
    if (after < 0) {
      box.innerHTML = `<span style="color:#dc2626;font-weight:700;">잔액 부족!</span> 현재 ${balance} PAY (필요: ${reward.cost} PAY)`;
    } else {
      box.innerHTML = `현재 <strong>${balance} PAY</strong> → 교환 후 <strong>${after} PAY</strong>`;
    }
  }

  function renderPayBalancesTable(students) {
    const tbody = document.getElementById('payBalancesTbody');
    if (students.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="empty-state">등록된 학생/교직원이 없습니다.</td></tr>';
      return;
    }
    tbody.innerHTML = students
      .map((s) => {
        const sum = getStudentPaySummary(s.id);
        return `
          <tr>
            <td>${escapeHtml(getClassName(s.classId))}</td>
            <td>${s.number}번</td>
            <td><strong>${escapeHtml(s.name)}</strong></td>
            <td style="color:#059669;">+${sum.earned.toLocaleString()} PAY</td>
            <td style="color:#dc2626;">-${sum.spent.toLocaleString()} PAY</td>
            <td><span class="badge badge-gold">⭐ ${sum.balance.toLocaleString()} PAY</span></td>
          </tr>
        `;
      })
      .join('');
  }

  function renderPayLedgerTable() {
    const filter = document.getElementById('filterPayType').value;
    const stuMap = getStudentMap();
    const list = state.payLedger
      .filter((p) => (filter === 'all' ? true : p.type === filter))
      .sort((a, b) => (b.date > a.date ? 1 : b.date < a.date ? -1 : 0));

    const tbody = document.getElementById('payLedgerTbody');
    if (list.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="empty-state">PAY 거래 내역이 없습니다.</td></tr>';
      return;
    }

    tbody.innerHTML = list
      .map((p) => {
        const stu = stuMap[p.studentId];
        const isEarn = p.amount >= 0;
        return `
          <tr>
            <td>${p.date}</td>
            <td>${stu ? `${escapeHtml(getClassName(stu.classId))} ${stu.number}번 ${escapeHtml(stu.name)}` : '삭제된 학생'}</td>
            <td><span class="badge ${isEarn ? 'badge-green' : 'badge-red'}">${isEarn ? '적립' : '사용/차감'}</span></td>
            <td style="font-weight:700;color:${isEarn ? '#059669' : '#dc2626'};">
              ${isEarn ? '+' : ''}${p.amount.toLocaleString()} PAY
            </td>
            <td>${escapeHtml(p.reason)}</td>
            <td>
              ${
                p.refLogId
                  ? '<span style="font-size:11px;color:#64748b;">활동연동</span>'
                  : `<button class="btn btn-danger btn-sm delete-pay-btn" data-id="${p.id}">삭제</button>`
              }
            </td>
          </tr>
        `;
      })
      .join('');
  }

  // 4. 수치 통계 뷰 렌더링
  function computeStatsRows(period, classId = 'all') {
    const students = getSortedStudents(classId);
    const stuIdSet = new Set(students.map((s) => s.id));
    const periodLogs = state.logs.filter(
      (l) => isDateInPeriod(l.date, period) && (classId === 'all' || stuIdSet.has(l.studentId))
    );

    // 학생별로 한 번만 묶어 두고 사용 (학생 수 × 기록 수 반복 방지)
    const logsByStudent = {};
    periodLogs.forEach((l) => {
      (logsByStudent[l.studentId] || (logsByStudent[l.studentId] = [])).push(l);
    });

    const rows = students.map((s) => {
      const sLogs = logsByStudent[s.id] || [];
      const uniqueDays = new Set(sLogs.map((l) => l.date)).size;
      const periodPay = sLogs.reduce((sum, l) => sum + (l.earnedPay || 0), 0);

      const actBreakdown = state.activities
        .map((act) => {
          const sumVal = sLogs
            .filter((l) => l.activityId === act.id)
            .reduce((sum, l) => sum + (Number(l.value) || 0), 0);
          return sumVal > 0 ? `${act.name} ${sumVal}${act.unit}` : null;
        })
        .filter(Boolean)
        .join(', ');

      return {
        student: s,
        className: getClassName(s.classId),
        uniqueDays,
        logCount: sLogs.length,
        actBreakdown: actBreakdown || '-',
        periodPay,
        balance: getStudentPaySummary(s.id).balance
      };
    });

    return { periodLogs, rows };
  }

  function renderStatsTab() {
    const classSel = document.getElementById('statsClassSelect');
    populateClassSelect(classSel, true, true);
    const classId = classSel.value || 'all';
    const period = document.getElementById('statsPeriodSelect').value;
    const { periodLogs, rows } = computeStatsRows(period, classId);

    const summaryContainer = document.getElementById('statsActivitySummary');
    summaryContainer.innerHTML = state.activities
      .map((act) => {
        const logs = periodLogs.filter((l) => l.activityId === act.id);
        const totalVal = logs.reduce((s, l) => s + (Number(l.value) || 0), 0);
        const totalPay = logs.reduce((s, l) => s + (l.earnedPay || 0), 0);
        return `
          <div class="kpi-card">
            <div class="kpi-icon" style="background:${act.color}20">${escapeHtml(act.icon)}</div>
            <div>
              <div class="kpi-label">${escapeHtml(act.name)}</div>
              <div class="kpi-value">${totalVal.toLocaleString()} ${escapeHtml(act.unit)}</div>
              <div class="kpi-sub">${logs.length}회 참여 · ${totalPay.toLocaleString()} PAY</div>
            </div>
          </div>
        `;
      })
      .join('');

    const tbody = document.getElementById('statsStudentTbody');
    if (rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" class="empty-state">등록된 학생/교직원이 없습니다.</td></tr>';
      return;
    }

    tbody.innerHTML = rows
      .map(
        (r) => `
      <tr>
        <td>${escapeHtml(r.className)}</td>
        <td>${r.student.number}번</td>
        <td><strong>${escapeHtml(r.student.name)}</strong></td>
        <td>${r.uniqueDays}일</td>
        <td>${r.logCount}회</td>
        <td>${escapeHtml(r.actBreakdown)}</td>
        <td style="color:#059669;font-weight:700;">+${r.periodPay.toLocaleString()} PAY</td>
        <td><span class="badge badge-gold">⭐ ${r.balance.toLocaleString()} PAY</span></td>
      </tr>
    `
      )
      .join('');

    renderDailyStampMatrix(classId);
  }

  function renderDailyStampMatrix(classId) {
    const thead = document.getElementById('statsStampThead');
    const tbody = document.getElementById('statsStampTbody');
    const dates = [];
    for (let i = -6; i <= 0; i++) {
      dates.push(D.getTodayStr(i));
    }

    thead.innerHTML = `
      <tr>
        <th>소속</th>
        <th>이름</th>
        ${dates.map((d) => `<th style="text-align:center;">${d.slice(5).replace('-', '/')}</th>`).join('')}
      </tr>
    `;

    const students = getSortedStudents(classId).slice(0, 40);
    if (students.length === 0) {
      tbody.innerHTML = `<tr><td colspan="${dates.length + 2}" class="empty-state">등록된 학생/교직원이 없습니다.</td></tr>`;
      return;
    }

    const clsMap = getClassMap();
    const tierRank = { best: 4, great: 3, good: 2, cheer: 1, none: 0 };

    // 표시할 학생·날짜의 기록만 미리 묶어 둠
    const stuIds = new Set(students.map((s) => s.id));
    const firstDate = dates[0];
    const logsByKey = {};
    state.logs.forEach((l) => {
      if (!stuIds.has(l.studentId) || l.date < firstDate) return;
      const key = `${l.studentId}|${l.date}`;
      (logsByKey[key] || (logsByKey[key] = [])).push(l);
    });

    tbody.innerHTML = students
      .map((s) => {
        const grade = clsMap[s.classId]?.grade ?? 0;
        const cells = dates
          .map((d) => {
            const dayLogs = logsByKey[`${s.id}|${d}`] || [];
            if (dayLogs.length === 0) {
              return '<td style="text-align:center;color:#cbd5e1;">-</td>';
            }
            let bestStamp = { tier: 'none', label: '-', icon: '', badgeClass: '' };
            dayLogs.forEach((l) => {
              const st = D.getActivityStamp(l.activityId, l.value, grade);
              if (tierRank[st.tier] > tierRank[bestStamp.tier]) {
                bestStamp = st;
              }
            });
            return `<td style="text-align:center;"><span class="stamp-badge ${bestStamp.badgeClass}">${bestStamp.icon} ${bestStamp.label}</span></td>`;
          })
          .join('');

        return `
          <tr>
            <td>${escapeHtml(getClassName(s.classId))}</td>
            <td><strong>${s.number}번 ${escapeHtml(s.name)}</strong></td>
            ${cells}
          </tr>
        `;
      })
      .join('');
  }

  // 5. 학생·교직원 등록 뷰 렌더링
  function renderStudentsTab() {
    const classSel = document.getElementById('stuManageClassSelect');
    populateClassSelect(classSel, false, true);
    const selectedClassId = classSel.value;
    const cls = getClassMap()[selectedClassId];

    const studentCount = state.students.filter((s) => s.classId !== 'cls_staff').length;
    const staffCount = state.students.filter((s) => s.classId === 'cls_staff').length;

    document.getElementById('schoolCapacityKpis').innerHTML = `
      <div class="kpi-card">
        <div class="kpi-icon" style="background:#eff6ff">🏫</div>
        <div>
          <div class="kpi-label">전체 학급 구성</div>
          <div class="kpi-value">35학급 + 교직원 1학급</div>
          <div class="kpi-sub">1학년7 · 2~4학년각6 · 5~6학년각5</div>
        </div>
      </div>
      <div class="kpi-card">
        <div class="kpi-icon" style="background:#d1fae5">🎒</div>
        <div>
          <div class="kpi-label">등록 학생 수</div>
          <div class="kpi-value">${studentCount.toLocaleString()} / 1,050명</div>
          <div class="kpi-sub">학급당 정원 30명</div>
        </div>
      </div>
      <div class="kpi-card">
        <div class="kpi-icon" style="background:#ede9fe">👩‍🏫</div>
        <div>
          <div class="kpi-label">등록 교직원 수</div>
          <div class="kpi-value">${staffCount.toLocaleString()} / 100명</div>
          <div class="kpi-sub">교직원 학급 정원 100명</div>
        </div>
      </div>
    `;

    const classMembers = state.students.filter((s) => s.classId === selectedClassId);
    if (cls) {
      document.getElementById('stuClassCapacityBadge').textContent =
        `${cls.name}: ${classMembers.length} / ${cls.capacity}명`;
    }

    const searchKw = document.getElementById('stuManageSearchInput').value.trim().toLowerCase();
    const listToShow = searchKw
      ? getSortedStudents('all').filter((s) => {
          const cName = getClassName(s.classId).toLowerCase();
          return s.name.toLowerCase().includes(searchKw) || cName.includes(searchKw);
        })
      : getSortedStudents(selectedClassId);

    // PIN 발급 현황
    const noPinTotal = state.students.filter((s) => !D.hasPin(s)).length;
    const noPinClass = classMembers.filter((s) => !D.hasPin(s)).length;
    const pinOn = state.schoolInfo.requireStudentPin !== false;
    document.getElementById('stuPinStatusText').innerHTML = pinOn
      ? `${cls ? escapeHtml(cls.name) : '선택 학급'} PIN 미발급 <strong>${noPinClass}명</strong> · 전체 미발급 <strong>${noPinTotal}명</strong>${
          noPinTotal > 0 ? ' <span style="color:#dc2626;">(미발급 학생은 학생 화면에서 기록할 수 없습니다)</span>' : ''
        }`
      : '<span style="color:#b45309;">현재 PIN 확인이 꺼져 있습니다. [학교·종목 설정]에서 켤 수 있습니다.</span>';

    const tbody = document.getElementById('settingsStudentsTbody');
    if (listToShow.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="empty-state">해당 조건에 맞는 인원이 없습니다. 위에서 이름을 등록해 주세요.</td></tr>';
      return;
    }

    tbody.innerHTML = listToShow
      .map((s) => {
        const sum = getStudentPaySummary(s.id);
        const pinBadge = D.hasPin(s)
          ? '<span class="badge badge-green">설정됨</span>'
          : '<span class="badge badge-red">미발급</span>';
        return `
          <tr>
            <td>${escapeHtml(getClassName(s.classId))}</td>
            <td>${s.number}번</td>
            <td><strong>${escapeHtml(s.name)}</strong></td>
            <td>${escapeHtml(s.memo || '-')}</td>
            <td><span class="badge badge-gold">⭐ ${sum.balance.toLocaleString()} PAY</span></td>
            <td>${pinBadge}</td>
            <td>
              <div style="display:flex;gap:6px;">
                <button class="btn btn-outline btn-sm issue-pin-btn" data-id="${s.id}">${D.hasPin(s) ? 'PIN 재발급' : 'PIN 발급'}</button>
                <button class="btn btn-danger btn-sm delete-stu-btn" data-id="${s.id}">삭제</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  // 6. 학교·종목 설정 뷰 렌더링
  function renderSettingsTab() {
    const info = state.schoolInfo;
    document.getElementById('settingSchoolName').value = info.schoolName || '';
    document.getElementById('settingGradeClass').value = info.gradeClass || '';
    document.getElementById('settingTeacherName').value = info.teacherName || '';
    document.getElementById('settingDailyGoal').value = info.dailyGoalStudents || 100;
    document.getElementById('settingRequirePin').checked = info.requireStudentPin !== false;

    document.getElementById('settingsActivitiesTbody').innerHTML =
      state.activities
        .map(
          (a) => `
        <tr${a.archived ? ' style="opacity:0.55;"' : ''}>
          <td>${escapeHtml(a.icon)} ${escapeHtml(a.name)}${a.archived ? ' <span class="badge">보관됨</span>' : ''}</td>
          <td>${escapeHtml(a.unit)}</td>
          <td>${a.basePay} PAY</td>
          <td>${a.payPerUnit} PAY</td>
          <td>${
            a.archived
              ? `<button class="btn btn-primary btn-sm restore-act-btn" data-id="${a.id}">복원</button>`
              : `<button class="btn btn-danger btn-sm delete-act-btn" data-id="${a.id}">삭제</button>`
          }</td>
        </tr>
      `
        )
        .join('') || '<tr><td colspan="5" class="empty-state">등록된 종목이 없습니다.</td></tr>';

    const REWARD_ICONS = ['🎁', '🪑', '🍪', '📝', '🎵', '🌟', '🎟️', '🍦', '📚', '🎨', '🏅', '✏️', '🧃', '🎉'];
    const buildRewardIconOptions = (selectedIcon) => {
      const icons = REWARD_ICONS.includes(selectedIcon)
        ? REWARD_ICONS
        : [selectedIcon, ...REWARD_ICONS];
      return icons
        .map((ic) => `<option value="${escapeHtml(ic)}" ${ic === selectedIcon ? 'selected' : ''}>${escapeHtml(ic)}</option>`)
        .join('');
    };

    document.getElementById('settingsRewardsTbody').innerHTML =
      state.rewards
        .map(
          (r) => `
        <tr data-rew-id="${r.id}">
          <td>
            <select class="input input-sm edit-rew-icon" style="width:72px;">
              ${buildRewardIconOptions(r.icon || '🎁')}
            </select>
          </td>
          <td><strong>${escapeHtml(r.name)}</strong></td>
          <td>
            <input type="number" class="input input-sm edit-rew-cost" min="1" step="1" value="${r.cost}" style="width:88px;" />
          </td>
          <td>
            <div style="display:flex;gap:6px;">
              <button class="btn btn-primary btn-sm save-rew-btn" data-id="${r.id}">변경</button>
              <button class="btn btn-danger btn-sm delete-rew-btn" data-id="${r.id}">삭제</button>
            </div>
          </td>
        </tr>
      `
        )
        .join('') || '<tr><td colspan="4" class="empty-state">등록된 보상이 없습니다.</td></tr>';
  }

  function renderAll() {
    invalidateCaches();
    renderHeader();
    if (currentTab === 'dashboard') renderDashboard();
    else if (currentTab === 'activities') renderActivitiesTab();
    else if (currentTab === 'pay') renderPayTab();
    else if (currentTab === 'stats') renderStatsTab();
    else if (currentTab === 'students') renderStudentsTab();
    else if (currentTab === 'settings') renderSettingsTab();
  }

  // 이벤트 바인딩
  function bindEvents() {
    // 네비게이션
    document.getElementById('navMenu').addEventListener('click', (e) => {
      const btn = e.target.closest('.nav-item');
      if (btn) switchTab(btn.dataset.tab);
    });

    document.getElementById('quickRecordBtn').addEventListener('click', () => {
      switchTab('activities');
    });

    // 아침 활동 기록 이벤트
    document.getElementById('logClassSelect').addEventListener('change', updateActivityRuleAndBatchTable);
    document.getElementById('logActivitySelect').addEventListener('change', updateActivityRuleAndBatchTable);

    document.getElementById('applyBatchValueBtn').addEventListener('click', () => {
      const val = document.getElementById('batchDefaultValue').value;
      if (!val || Number(val) <= 0) {
        showToast('적용할 수치를 입력해 주세요.', 'error');
        return;
      }
      document.querySelectorAll('#batchStudentTbody tr').forEach((row) => {
        const check = row.querySelector('.batch-check');
        const input = row.querySelector('.batch-val');
        if (check && input) {
          check.checked = true;
          input.value = val;
          input.dispatchEvent(new Event('input'));
        }
      });
    });

    document.getElementById('selectAllStudentsBtn').addEventListener('click', () => {
      const checks = Array.from(document.querySelectorAll('#batchStudentTbody .batch-check'));
      const allChecked = checks.length > 0 && checks.every((c) => c.checked);
      checks.forEach((c) => {
        c.checked = !allChecked;
        c.dispatchEvent(new Event('change'));
      });
    });

    document.getElementById('saveBatchLogsBtn').addEventListener('click', () => {
      const dateStr = document.getElementById('logDateInput').value || D.getTodayStr(0);
      if (!D.isValidDateStr(dateStr)) {
        showToast('올바른 날짜를 선택해 주세요.', 'error');
        return;
      }
      const actMap = getActivityMap();

      // 1단계: 입력값 수집 및 검증
      const entries = [];
      const overMax = [];
      document.querySelectorAll('#batchStudentTbody tr').forEach((row) => {
        const check = row.querySelector('.batch-check');
        const actSel = row.querySelector('.batch-activity');
        const valInput = row.querySelector('.batch-val');
        const noteInput = row.querySelector('.batch-note');
        if (!check || !check.checked || !actSel) return;

        const rowAct = actMap[actSel.value];
        const value = Number(valInput.value) || 0;
        if (!rowAct || value <= 0) return;
        if (value > D.getMaxValue(rowAct)) {
          overMax.push(row.querySelector('td:nth-child(3)')?.textContent.trim() || '');
          return;
        }
        entries.push({
          studentId: row.dataset.studentId,
          rowAct,
          value,
          note: (noteInput.value || '').trim().slice(0, 100)
        });
      });

      if (overMax.length > 0) {
        showToast(`최대 수치를 넘은 입력이 있습니다: ${overMax.join(', ')}. 수치를 확인해 주세요.`, 'error', 5000);
        return;
      }

      // 2단계: 같은 날짜·같은 종목의 기존 기록 확인 (두 번 저장해 PAY가 중복 지급되는 것 방지)
      const existingKeys = new Set(state.logs.map((l) => logKey(l.studentId, l.date, l.activityId)));
      const dupEntries = entries.filter((en) => existingKeys.has(logKey(en.studentId, dateStr, en.rowAct.id)));
      let toSave = entries;
      if (dupEntries.length > 0) {
        const stuMap = getStudentMap();
        const names = dupEntries
          .slice(0, 5)
          .map((en) => stuMap[en.studentId]?.name || '')
          .join(', ');
        const more = dupEntries.length > 5 ? ` 외 ${dupEntries.length - 5}명` : '';
        const includeDup = confirm(
          `${names}${more}은(는) ${dateStr}에 같은 종목 기록이 이미 있습니다.\n\n` +
            `[확인] 중복 학생도 추가로 저장 (PAY 추가 지급)\n[취소] 중복 학생은 건너뛰고 저장`
        );
        if (!includeDup) {
          const dupSet = new Set(dupEntries);
          toSave = entries.filter((en) => !dupSet.has(en));
        }
      }

      let addedCount = 0;
      let totalPay = 0;

      toSave.forEach(({ studentId, rowAct, value, note }) => {
        const earnedPay = D.calculatePay(rowAct, value);
        const logId = uid('log');

        state.logs.push({
          id: logId,
          date: dateStr,
          studentId,
          activityId: rowAct.id,
          value,
          earnedPay,
          note
        });

        state.payLedger.push({
          id: uid('pay'),
          date: dateStr,
          studentId,
          type: 'earn',
          amount: earnedPay,
          reason: `${rowAct.name} (${value}${rowAct.unit})${note ? ` - ${note}` : ''}`,
          refLogId: logId
        });

        addedCount++;
        totalPay += earnedPay;
      });

      if (addedCount === 0) {
        showToast(
          entries.length > 0 ? '저장할 새 기록이 없습니다. (중복 학생 모두 건너뜀)' : '체크된 학생과 0보다 큰 활동 수치를 입력해 주세요.',
          'error'
        );
        return;
      }

      saveAndRender();
      showToast(`${addedCount}명의 활동 저장 및 총 ${totalPay.toLocaleString()} PAY 지급 완료!`);
    });

    document.getElementById('filterLogDate').addEventListener('change', renderActivityLogsTable);
    document.getElementById('filterLogActivity').addEventListener('change', renderActivityLogsTable);
    document.getElementById('clearLogFilterBtn').addEventListener('click', () => {
      document.getElementById('filterLogDate').value = '';
      document.getElementById('filterLogActivity').value = 'all';
      renderActivityLogsTable();
    });

    document.getElementById('activityLogsTbody').addEventListener('click', (e) => {
      const btn = e.target.closest('.delete-log-btn');
      if (!btn) return;
      const logId = btn.dataset.id;
      if (!confirm('이 활동 기록과 연동된 PAY 적립 내역을 삭제할까요?')) return;
      state.logs = state.logs.filter((l) => l.id !== logId);
      state.payLedger = state.payLedger.filter((p) => p.refLogId !== logId);
      state.deletedLogIds.push(logId);
      saveAndRender();
      showToast('활동 기록과 연동된 PAY가 삭제되었습니다.');
    });

    // 별하람 PAY 이벤트
    document.getElementById('spendStudentSelect').addEventListener('change', updateSpendSummary);
    document.getElementById('spendRewardSelect').addEventListener('change', updateSpendSummary);

    document.getElementById('executeSpendBtn').addEventListener('click', () => {
      const stuId = document.getElementById('spendStudentSelect').value;
      const rewId = document.getElementById('spendRewardSelect').value;
      const reward = state.rewards.find((r) => r.id === rewId);
      if (!stuId || !reward) return;

      const { balance } = getStudentPaySummary(stuId);
      if (balance < reward.cost) {
        showToast('보유한 별하람 PAY가 부족합니다.', 'error');
        return;
      }

      state.payLedger.push({
        id: uid('pay'),
        date: D.getTodayStr(0),
        studentId: stuId,
        type: 'spend',
        amount: -reward.cost,
        reason: `${reward.name} 교환`,
        refLogId: null
      });
      saveAndRender();
      showToast(`${reward.name} 교환 완료! (-${reward.cost} PAY)`);
    });

    document.getElementById('executeManualPayBtn').addEventListener('click', () => {
      const stuId = document.getElementById('manualPayStudent').value;
      const type = document.getElementById('manualPayType').value;
      const rawAmount = Number(document.getElementById('manualPayAmount').value);
      const reason = document.getElementById('manualPayReason').value.trim();

      if (!stuId || !rawAmount || rawAmount <= 0) {
        showToast('대상 학생과 1 이상의 금액을 입력해 주세요.', 'error');
        return;
      }

      if (type !== 'earn') {
        const { balance } = getStudentPaySummary(stuId);
        if (balance < Math.round(rawAmount)) {
          showToast(`보유 PAY(${balance.toLocaleString()} PAY)보다 많이 차감할 수 없습니다.`, 'error');
          return;
        }
      }

      const amount = type === 'earn' ? Math.round(rawAmount) : -Math.round(rawAmount);
      state.payLedger.push({
        id: uid('pay'),
        date: D.getTodayStr(0),
        studentId: stuId,
        type,
        amount,
        reason: reason || (type === 'earn' ? '선생님 보너스 지급' : '수동 차감'),
        refLogId: null
      });

      document.getElementById('manualPayAmount').value = '';
      document.getElementById('manualPayReason').value = '';
      saveAndRender();
      showToast('별하람 PAY 내역이 반영되었습니다.');
    });

    document.getElementById('payClassFilter').addEventListener('change', renderPayTab);
    document.getElementById('filterPayType').addEventListener('change', renderPayLedgerTable);

    document.getElementById('payLedgerTbody').addEventListener('click', (e) => {
      const btn = e.target.closest('.delete-pay-btn');
      if (!btn) return;
      const payId = btn.dataset.id;
      state.payLedger = state.payLedger.filter((p) => p.id !== payId);
      saveAndRender();
      showToast('PAY 거래 내역이 삭제되었습니다.');
    });

    // 통계 이벤트
    document.getElementById('statsClassSelect').addEventListener('change', renderStatsTab);
    document.getElementById('statsPeriodSelect').addEventListener('change', renderStatsTab);
    document.getElementById('exportStatsCsvBtn').addEventListener('click', () => {
      const classId = document.getElementById('statsClassSelect').value || 'all';
      const period = document.getElementById('statsPeriodSelect').value;
      const { rows } = computeStatsRows(period, classId);
      const headers = ['소속', '번호', '이름', '참여일수', '총활동횟수', '종목별누적수치', '기간내적립PAY', '현재보유PAY'];
      const csvRows = rows.map((r) => [
        r.className,
        r.student.number,
        r.student.name,
        r.uniqueDays,
        r.logCount,
        r.actBreakdown,
        r.periodPay,
        r.balance
      ]);
      D.exportCSV(`별하람초_아침운동장_통계_${D.getTodayStr(0)}.csv`, headers, csvRows);
      showToast('엑셀(CSV) 파일이 다운로드되었습니다.');
    });

    // 학생·교직원 등록 이벤트
    document.getElementById('stuManageClassSelect').addEventListener('change', renderStudentsTab);
    document.getElementById('stuManageSearchInput').addEventListener('input', renderStudentsTab);

    document.getElementById('addStudentBtn').addEventListener('click', () => {
      const classId = document.getElementById('stuManageClassSelect').value;
      const cls = getClassMap()[classId];
      const currentCount = state.students.filter((s) => s.classId === classId).length;
      if (cls && currentCount >= cls.capacity) {
        showToast(`${cls.name} 정원(${cls.capacity}명)이 가득 찼습니다.`, 'error');
        return;
      }

      const rawNum = Number(document.getElementById('newStuNum').value);
      const num = rawNum > 0 ? rawNum : currentCount + 1;
      const name = document.getElementById('newStuName').value.trim();
      const memo = document.getElementById('newStuMemo').value.trim();
      if (!name) {
        showToast('이름을 입력해 주세요.', 'error');
        return;
      }
      state.students.push({ id: uid('stu'), classId, number: num, name, memo });
      document.getElementById('newStuNum').value = '';
      document.getElementById('newStuName').value = '';
      document.getElementById('newStuMemo').value = '';
      saveAndRender();
      showToast(`${cls ? cls.name : ''} ${name} 등록 완료!`);
    });

    document.getElementById('bulkAddStudentsBtn').addEventListener('click', () => {
      const classId = document.getElementById('stuManageClassSelect').value;
      const cls = getClassMap()[classId];
      const capacity = cls ? cls.capacity : 30;
      let currentCount = state.students.filter((s) => s.classId === classId).length;

      const text = document.getElementById('bulkStudentsInput').value.trim();
      if (!text) return;
      const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
      let count = 0;
      let skipped = 0;

      lines.forEach((line) => {
        if (currentCount >= capacity) {
          skipped++;
          return;
        }
        const parts = line.split(/\s+/);
        if (parts.length >= 2 && !isNaN(Number(parts[0]))) {
          state.students.push({
            id: uid('stu'),
            classId,
            number: Number(parts[0]),
            name: parts.slice(1).join(' '),
            memo: ''
          });
        } else {
          state.students.push({
            id: uid('stu'),
            classId,
            number: currentCount + 1,
            name: line,
            memo: ''
          });
        }
        currentCount++;
        count++;
      });

      document.getElementById('bulkStudentsInput').value = '';
      saveAndRender();
      if (skipped > 0) {
        showToast(`${count}명 등록 완료 (정원 ${capacity}명 초과 ${skipped}명 제외)`, 'error');
      } else {
        showToast(`${cls ? cls.name : ''}에 ${count}명이 일괄 등록되었습니다.`);
      }
    });

    document.getElementById('saveSchoolInfoBtn').addEventListener('click', () => {
      state.schoolInfo = {
        ...state.schoolInfo,
        schoolName: document.getElementById('settingSchoolName').value.trim() || '별하람초등학교',
        gradeClass: document.getElementById('settingGradeClass').value.trim(),
        teacherName: document.getElementById('settingTeacherName').value.trim(),
        dailyGoalStudents: Number(document.getElementById('settingDailyGoal').value) || 100,
        requireStudentPin: document.getElementById('settingRequirePin').checked
      };
      saveAndRender();
      showToast('학교 정보가 저장되었습니다.');
    });

    // 학급 단위 PIN 일괄 발급 → 배부용 CSV 다운로드
    document.getElementById('issueClassPinsBtn').addEventListener('click', () => {
      const classId = document.getElementById('stuManageClassSelect').value;
      const cls = getClassMap()[classId];
      const members = getSortedStudents(classId);
      if (!cls || members.length === 0) {
        showToast('선택한 학급에 등록된 인원이 없습니다.', 'error');
        return;
      }

      const withPin = members.filter((s) => D.hasPin(s));
      let targets = members.filter((s) => !D.hasPin(s));
      if (withPin.length > 0) {
        const reissueAll = confirm(
          `${cls.name}: ${members.length}명 중 ${withPin.length}명은 이미 PIN이 있습니다.\n\n` +
            `[확인] 전원 새 PIN으로 재발급 (기존 PIN은 더 이상 쓸 수 없음)\n[취소] PIN이 없는 ${targets.length}명만 발급`
        );
        if (reissueAll) targets = members;
      }
      if (targets.length === 0) {
        showToast('새로 발급할 학생이 없습니다.', 'error');
        return;
      }

      const issued = targets.map((s) => ({ s, pin: D.assignNewPin(s) }));
      if (!saveAndRender()) return;

      D.exportCSV(
        `별하람초_${cls.name}_PIN배부용_${D.getTodayStr(0)}.csv`,
        ['소속', '번호', '이름', 'PIN'],
        // ="0123" 형식: 엑셀에서 앞자리 0이 사라지지 않도록 함
        issued.map(({ s, pin }) => [cls.name, s.number, s.name, `="${pin}"`])
      );
      showToast(`${cls.name} ${issued.length}명의 PIN을 발급했습니다. CSV를 인쇄해 나눠 준 뒤 파일은 삭제해 주세요.`, 'success', 6000);
    });

    document.getElementById('settingsStudentsTbody').addEventListener('click', (e) => {
      const pinBtn = e.target.closest('.issue-pin-btn');
      if (pinBtn) {
        const stu = state.students.find((s) => s.id === pinBtn.dataset.id);
        if (!stu) return;
        const label = `${getClassName(stu.classId)} ${stu.number}번 ${stu.name}`;
        if (D.hasPin(stu) && !confirm(`${label}의 PIN을 재발급할까요?\n기존 PIN은 더 이상 사용할 수 없습니다.`)) return;
        const pin = D.assignNewPin(stu);
        D.clearPinFailures(stu.id);
        if (!saveAndRender()) return;
        alert(`${label}\n\n새 PIN: ${pin}\n\n학생에게 알려 주세요. 이 창을 닫으면 다시 볼 수 없습니다.`);
        return;
      }

      const btn = e.target.closest('.delete-stu-btn');
      if (!btn) return;
      const stuId = btn.dataset.id;
      const stu = state.students.find((s) => s.id === stuId);
      if (!stu) return;
      const stuLogIds = state.logs.filter((l) => l.studentId === stuId).map((l) => l.id);
      const payCount = state.payLedger.filter((p) => p.studentId === stuId).length;
      const detail =
        stuLogIds.length || payCount
          ? `\n활동 기록 ${stuLogIds.length}건과 PAY 거래 ${payCount}건도 함께 삭제됩니다.\n(필요하면 먼저 JSON 백업을 해 두세요.)`
          : '';
      if (!confirm(`${getClassName(stu.classId)} ${stu.number}번 ${stu.name}을(를) 삭제할까요?${detail}`)) return;

      state.students = state.students.filter((s) => s.id !== stuId);
      state.logs = state.logs.filter((l) => l.studentId !== stuId);
      state.payLedger = state.payLedger.filter((p) => p.studentId !== stuId);
      state.deletedLogIds.push(...stuLogIds);
      saveAndRender();
      showToast('학생과 관련 기록이 삭제되었습니다.');
    });

    document.getElementById('addActivityBtn').addEventListener('click', () => {
      const icon = document.getElementById('newActIcon').value.trim() || '🏅';
      const name = document.getElementById('newActName').value.trim();
      const unit = document.getElementById('newActUnit').value.trim() || '회';
      const basePay = Number(document.getElementById('newActBasePay').value) || 0;
      const payPerUnit = Number(document.getElementById('newActPayPerUnit').value) || 0;

      if (!name) {
        showToast('종목 이름을 입력해 주세요.', 'error');
        return;
      }

      state.activities.push({
        id: uid('act'),
        icon,
        name,
        unit,
        basePay,
        payPerUnit,
        color: '#0ea5e9'
      });
      document.getElementById('newActIcon').value = '';
      document.getElementById('newActName').value = '';
      document.getElementById('newActUnit').value = '';
      document.getElementById('newActBasePay').value = '';
      document.getElementById('newActPayPerUnit').value = '';
      saveAndRender();
      showToast(`${name} 종목이 추가되었습니다.`);
    });

    document.getElementById('settingsActivitiesTbody').addEventListener('click', (e) => {
      const restoreBtn = e.target.closest('.restore-act-btn');
      if (restoreBtn) {
        const act = state.activities.find((a) => a.id === restoreBtn.dataset.id);
        if (act) {
          delete act.archived;
          saveAndRender();
          showToast(`${act.name} 종목을 다시 사용할 수 있습니다.`);
        }
        return;
      }

      const btn = e.target.closest('.delete-act-btn');
      if (!btn) return;
      const id = btn.dataset.id;
      const act = state.activities.find((a) => a.id === id);
      if (!act) return;
      const usedCount = state.logs.filter((l) => l.activityId === id).length;

      if (usedCount > 0) {
        // 기존 기록이 있으면 지우지 않고 '보관' 처리: 입력 목록에서만 숨기고 통계·기록은 유지
        if (!confirm(`${act.name} 종목에는 활동 기록 ${usedCount}건이 있습니다.\n기록과 통계는 그대로 두고 입력 목록에서만 숨길까요? (나중에 복원 가능)`)) return;
        act.archived = true;
        saveAndRender();
        showToast(`${act.name} 종목이 보관되었습니다.`);
        return;
      }

      if (!confirm(`${act.name} 종목을 삭제할까요?`)) return;
      state.activities = state.activities.filter((a) => a.id !== id);
      saveAndRender();
      showToast('활동 종목이 삭제되었습니다.');
    });

    document.getElementById('addRewardBtn').addEventListener('click', () => {
      const icon = document.getElementById('newRewIcon').value.trim() || '🎁';
      const name = document.getElementById('newRewName').value.trim();
      const cost = Number(document.getElementById('newRewCost').value);
      if (!name || !cost || cost <= 0) {
        showToast('보상 이름과 필요 PAY를 입력해 주세요.', 'error');
        return;
      }
      state.rewards.push({ id: uid('rew'), icon, name, cost: Math.round(cost) });
      document.getElementById('newRewIcon').value = '🎁';
      document.getElementById('newRewName').value = '';
      document.getElementById('newRewCost').value = '';
      saveAndRender();
      showToast(`${name} 보상이 추가되었습니다.`);
    });

    document.getElementById('settingsRewardsTbody').addEventListener('click', (e) => {
      const saveBtn = e.target.closest('.save-rew-btn');
      if (saveBtn) {
        const id = saveBtn.dataset.id;
        const row = saveBtn.closest('tr');
        const newIcon = row.querySelector('.edit-rew-icon')?.value || '🎁';
        const newCost = Number(row.querySelector('.edit-rew-cost')?.value);
        if (!newCost || newCost <= 0) {
          showToast('1 이상의 필요 PAY를 입력해 주세요.', 'error');
          return;
        }
        const reward = state.rewards.find((r) => r.id === id);
        if (reward) {
          reward.icon = newIcon;
          reward.cost = Math.round(newCost);
          saveAndRender();
          showToast(`${reward.name} 보상이 수정되었습니다. (${reward.icon} ${reward.cost} PAY)`);
        }
        return;
      }

      const delBtn = e.target.closest('.delete-rew-btn');
      if (!delBtn) return;
      const id = delBtn.dataset.id;
      state.rewards = state.rewards.filter((r) => r.id !== id);
      saveAndRender();
      showToast('보상 항목이 삭제되었습니다.');
    });

    // 백업 / 복원 / 샘플 / 초기화
    document.getElementById('exportJsonBtn').addEventListener('click', () => {
      D.downloadFile(
        `별하람초_백업_${D.getTodayStr(0)}.json`,
        JSON.stringify(state, null, 2),
        'application/json'
      );
      showToast('전체 데이터 백업 파일이 저장되었습니다.');
    });

    document.getElementById('importJsonInput').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const imported = JSON.parse(ev.target.result);
          if (!imported.students || !imported.activities) {
            throw new Error('올바른 백업 파일이 아닙니다.');
          }
          state = D.normalizeData(imported);
          saveAndRender();
          showToast('백업 데이터를 성공적으로 불러왔습니다.');
        } catch (err) {
          showToast('파일을 읽을 수 없습니다: ' + err.message, 'error');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    document.getElementById('loadSampleDataBtn').addEventListener('click', () => {
      if (!confirm('현재 데이터를 샘플 데이터로 덮어쓸까요?')) return;
      state = D.createSampleData();
      saveAndRender();
      showToast('별하람초 샘플 데이터를 불러왔습니다.');
    });

    document.getElementById('resetAllDataBtn').addEventListener('click', () => {
      if (!confirm('모든 학생, 활동 기록, PAY 내역을 초기화할까요?')) return;
      state = D.createEmptyData();
      saveAndRender();
      showToast('데이터가 초기화되었습니다.');
    });

    // 학생 개인 입력 제출 파일(.json) 일괄 가져오기/병합
    document.getElementById('importStudentSubmissionInput').addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      if (files.length === 0) return;

      const existingLogIds = new Set(state.logs.map((l) => l.id));
      const deletedLogIds = new Set(state.deletedLogIds);
      const existingKeys = new Set(state.logs.map((l) => logKey(l.studentId, l.date, l.activityId)));
      const actMap = getActivityMap();
      const clsMap = getClassMap();
      const today = D.getTodayStr(0);
      let addedLogs = 0;
      let rejectedLogs = 0;
      let duplicateLogs = 0;
      let skippedFiles = 0;
      let newStudents = 0;

      for (const file of files) {
        try {
          const text = await file.text();
          const payload = JSON.parse(text);
          if (
            !payload ||
            payload.type !== 'byeolharam_student_submission' ||
            !Array.isArray(payload.logs) ||
            !payload.student ||
            typeof payload.student !== 'object'
          ) {
            skippedFiles++;
            continue;
          }

          // 학생 매칭: 학급까지 일치해야 같은 학생으로 인정 (다른 반의 동명이인·같은 번호 방지)
          const ps = payload.student;
          const psClassId = String(ps.classId ?? '');
          const psName = String(ps.name ?? '').trim().slice(0, 30);
          const psNumber = Math.round(Number(ps.number) || 0);

          let target =
            state.students.find((s) => s.id === ps.id && s.classId === psClassId) ||
            state.students.find((s) => s.classId === psClassId && s.number === psNumber && s.name === psName);

          if (!target) {
            const cls = clsMap[psClassId];
            const classCount = state.students.filter((s) => s.classId === psClassId).length;
            if (!cls || !psName || classCount >= cls.capacity) {
              skippedFiles++;
              continue;
            }
            target = { id: uid('stu'), classId: psClassId, number: psNumber || classCount + 1, name: psName, memo: '' };
            state.students.push(target);
            newStudents++;
          }

          payload.logs.forEach((log) => {
            if (!log || typeof log !== 'object') return;
            const logId = String(log.id ?? '').replace(/[^A-Za-z0-9_-]/g, '');
            // 이미 반영했거나 선생님이 삭제한 기록은 다시 넣지 않음
            if (!logId || existingLogIds.has(logId) || deletedLogIds.has(logId)) return;

            // 값 검증: 현재 등록된 종목, 올바른 날짜(미래 불가), 1 ~ 최대 수치
            const act = actMap[log.activityId];
            const value = Number(log.value);
            if (
              !act ||
              !D.isValidDateStr(log.date) ||
              log.date > today ||
              !Number.isFinite(value) ||
              value <= 0 ||
              value > D.getMaxValue(act)
            ) {
              rejectedLogs++;
              return;
            }

            const key = logKey(target.id, log.date, act.id);
            if (existingKeys.has(key)) {
              duplicateLogs++;
              return;
            }

            // PAY는 제출 파일의 값을 믿지 않고 현재 규칙으로 다시 계산
            const earnedPay = D.calculatePay(act, value);
            const note = String(log.note ?? '').trim().slice(0, 100);
            existingLogIds.add(logId);
            existingKeys.add(key);
            state.logs.push({
              id: logId,
              date: log.date,
              studentId: target.id,
              activityId: act.id,
              value,
              earnedPay,
              note
            });
            state.payLedger.push({
              id: uid('pay'),
              date: log.date,
              studentId: target.id,
              type: 'earn',
              amount: earnedPay,
              reason: `${act.name} (${value}${act.unit})${note ? ` - ${note}` : ''} [학생 제출]`,
              refLogId: logId
            });
            addedLogs++;
          });
        } catch (err) {
          skippedFiles++;
          console.error('제출 파일 읽기 실패:', err);
        }
      }

      e.target.value = '';
      const extras = [];
      if (newStudents) extras.push(`새 학생 ${newStudents}명 등록`);
      if (duplicateLogs) extras.push(`같은 날 같은 종목 중복 ${duplicateLogs}건 제외`);
      if (rejectedLogs) extras.push(`잘못된 값 ${rejectedLogs}건 제외`);
      if (skippedFiles) extras.push(`읽을 수 없는 파일 ${skippedFiles}개`);
      const extraText = extras.length ? ` (${extras.join(', ')})` : '';

      if (addedLogs > 0 || newStudents > 0) {
        saveAndRender();
        showToast(`학생 제출 기록 ${addedLogs}건을 연동했습니다.${extraText}`, 'success', 5000);
      } else {
        showToast(`새로 추가할 활동 기록이 없습니다.${extraText}`, 'error', 5000);
      }
    });

    // 같은 브라우저의 학생 입력 화면(student.html)에서 저장 시 자동 동기화
    window.addEventListener('storage', (e) => {
      if (e.key === D.STORAGE_KEY) {
        state = D.loadData();
        renderAll();
      }
    });
  }

  // 초기화
  bindEvents();
  renderAll();
})();
