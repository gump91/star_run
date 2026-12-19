/**
 * 별하람초등학교 아침운동장 학생·교직원 개인 입력 프로그램
 * 이름 검색으로 본인을 찾아 활동내용을 확인하고, 오늘의 체력활동(걷기/달리기/줄넘기/기타)을 입력합니다.
 */

(function () {
  const D = window.ByeolharamData;
  // 학생 화면이 열려 있는 탭에서는 관리자 로그인 상태를 해제 (학생 화면 → 관리 화면 이동으로 잠금을 우회하지 못하게)
  try {
    sessionStorage.removeItem('byeolharam_admin_session');
  } catch (e) {
    /* 무시 */
  }
  let state = D.loadData();
  // 처음에는 아무도 선택하지 않음: 본인 이름을 직접 검색해서 고르도록 함
  let selectedStudentId = '';
  let selectedActivityId = '';

  // 학생이 기록할 수 있는 날짜 범위: 오늘부터 최근 7일까지
  const STUDENT_BACKDATE_DAYS = 7;

  // ---------- 본인 확인(PIN) 세션 ----------
  const IDLE_LOGOUT_MS = 3 * 60 * 1000; // 3분 동안 조작이 없으면 자동 로그아웃
  let verifiedStudentId = '';
  let verifiedPinHash = '';
  let idleTimer = null;
  let lockRefreshTimer = null;

  function isPinRequired() {
    // 학생용 PIN 기능은 일시적으로 비활성화 (다시 켜려면 아래 줄을 원래대로 복구)
    // return state.schoolInfo.requireStudentPin !== false;
    return false;
  }

  function isVerified() {
    if (!selectedStudentId) return false;
    return !isPinRequired() || verifiedStudentId === selectedStudentId;
  }

  function resetIdleTimer() {
    clearTimeout(idleTimer);
    if (!verifiedStudentId) return;
    idleTimer = setTimeout(() => {
      logout('3분 동안 사용하지 않아 자동으로 나갔어요.');
    }, IDLE_LOGOUT_MS);
  }

  function logout(message) {
    verifiedStudentId = '';
    verifiedPinHash = '';
    clearTimeout(idleTimer);
    // 여러 학생이 같은 기기를 쓰므로 선택·입력값도 모두 비움
    selectedStudentId = '';
    ['stuPinInput', 'stuValueInput', 'stuNoteInput', 'stuSearchInput'].forEach((id) => {
      document.getElementById(id).value = '';
    });
    document.getElementById('stuPinMessage').textContent = '';
    renderAll();
    if (message) showToast(message, 'success', 4000);
  }

  function renderPinArea() {
    const box = document.getElementById('stuPinBox');
    const bar = document.getElementById('stuSessionBar');
    const msg = document.getElementById('stuPinMessage');
    const input = document.getElementById('stuPinInput');
    const btn = document.getElementById('stuPinConfirmBtn');
    const card = document.getElementById('stuInputCard');
    const stu = state.students.find((s) => s.id === selectedStudentId);
    const required = isPinRequired();
    const verified = isVerified();

    box.hidden = !stu || !required || verified;
    bar.hidden = !(stu && required && verified);
    card.classList.toggle('locked-card', !verified);

    if (!stu || !required || verified) return;

    clearTimeout(lockRefreshTimer);
    if (!D.hasPin(stu)) {
      input.disabled = true;
      btn.disabled = true;
      msg.textContent = '아직 PIN이 없어요. 선생님께 PIN을 받아 주세요.';
      return;
    }
    const lockMs = D.getPinLockRemaining(stu.id);
    if (lockMs > 0) {
      input.disabled = true;
      btn.disabled = true;
      msg.textContent = `PIN을 여러 번 틀려서 잠겼어요. ${Math.ceil(lockMs / 60000)}분 뒤에 다시 해 보세요.`;
      lockRefreshTimer = setTimeout(() => {
        msg.textContent = '';
        renderPinArea();
      }, lockMs + 500);
      return;
    }
    input.disabled = false;
    btn.disabled = false;
  }

  function tryVerifyPin() {
    const stu = state.students.find((s) => s.id === selectedStudentId);
    if (!stu) return;
    const input = document.getElementById('stuPinInput');
    const msg = document.getElementById('stuPinMessage');

    if (D.getPinLockRemaining(stu.id) > 0) {
      renderPinArea();
      return;
    }
    const pin = input.value.trim();
    if (!D.isValidPinFormat(pin)) {
      msg.textContent = `숫자 ${D.PIN_LENGTH}자리를 입력해 주세요.`;
      return;
    }

    // 선생님이 방금 재발급했을 수 있으므로 최신 데이터로 확인
    state = D.loadData();
    const fresh = state.students.find((s) => s.id === stu.id);
    input.value = '';

    if (fresh && D.verifyPin(fresh, pin)) {
      D.clearPinFailures(fresh.id);
      verifiedStudentId = fresh.id;
      verifiedPinHash = fresh.pinHash;
      msg.textContent = '';
      resetIdleTimer();
      renderAll();
      showToast(`${fresh.name}님, 반가워요! 오늘도 힘차게 운동해요 💪`);
      return;
    }

    const result = D.recordPinFailure(stu.id);
    msg.textContent = result.locked
      ? `PIN을 ${D.PIN_MAX_FAILS}번 틀려서 5분 동안 잠겼어요.`
      : `PIN이 맞지 않아요. (남은 기회 ${result.remaining}번)`;
    renderPinArea();
    if (!result.locked) input.focus();
  }

  function getActiveActivities() {
    return state.activities.filter((a) => !a.archived);
  }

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

  function showToast(message, type = 'success', duration = 2800) {
    const container = document.getElementById('toastContainer');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => el.remove(), duration);
  }

  function getClassMap() {
    const map = {};
    (state.classes || D.DEFAULT_CLASSES).forEach((c) => {
      map[c.id] = c;
    });
    return map;
  }

  function getClassName(classId) {
    return getClassMap()[classId]?.name || '미배정';
  }

  function getStudentBalance(studentId) {
    return state.payLedger
      .filter((p) => p.studentId === studentId)
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  }

  function getSelectedActivity() {
    const acts = getActiveActivities();
    return acts.find((a) => a.id === selectedActivityId) || acts[0];
  }

  function renderClassFilterOptions() {
    const sel = document.getElementById('stuClassFilter');
    const prev = sel.value;
    const classes = state.classes || D.DEFAULT_CLASSES;
    sel.innerHTML =
      `<option value="all">전체 학급 (${state.students.length}명)</option>` +
      classes.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
    if (prev && (prev === 'all' || classes.some((c) => c.id === prev))) {
      sel.value = prev;
    }
  }

  function renderSearchResults() {
    const kw = document.getElementById('stuSearchInput').value.trim().toLowerCase();
    const classId = document.getElementById('stuClassFilter').value || 'all';
    const container = document.getElementById('stuSearchResults');
    const banner = document.getElementById('stuSelectedBanner');

    let matched = state.students.filter((s) => {
      if (classId !== 'all' && s.classId !== classId) return false;
      if (!kw) return true;
      const cName = getClassName(s.classId).toLowerCase();
      return s.name.toLowerCase().includes(kw) || cName.includes(kw);
    });

    // 검색 결과는 최대 40명까지 표시해 빠른 반응 유지
    const totalMatched = matched.length;
    matched = matched.slice(0, 40);

    if (totalMatched === 0) {
      container.innerHTML = '<div style="font-size:13px;color:#64748b;">검색 결과가 없습니다. 관리자 페이지에서 이름을 먼저 등록해 주세요.</div>';
    } else {
      container.innerHTML = matched
        .map((s) => {
          const cName = getClassName(s.classId);
          const isSel = s.id === selectedStudentId;
          return `
            <button type="button" class="search-result-chip ${isSel ? 'selected' : ''}" data-stu-id="${s.id}">
              ${escapeHtml(cName)} ${s.number}번 ${escapeHtml(s.name)}
            </button>
          `;
        })
        .join('');
    }

    const selectedStu = state.students.find((s) => s.id === selectedStudentId);
    if (selectedStu) {
      const cName = getClassName(selectedStu.classId);
      const payText = isVerified()
        ? `보유 별하람 PAY: ⭐ ${getStudentBalance(selectedStu.id).toLocaleString()} PAY`
        : '🔒 PIN 확인 후 볼 수 있어요';
      banner.innerHTML = `
        <span>선택됨: <strong>${escapeHtml(cName)} ${selectedStu.number}번 ${escapeHtml(selectedStu.name)}</strong></span>
        <span>${payText}</span>
      `;
    } else {
      banner.textContent = '이름을 검색하거나 위 목록에서 본인을 선택해 주세요.';
    }
  }

  function renderActivityButtons() {
    const grid = document.getElementById('stuActivityButtons');
    const acts = getActiveActivities();
    if (acts.length === 0) {
      grid.innerHTML = '<div class="empty-state">등록된 체력활동 종목이 없습니다.</div>';
      return;
    }

    if (!acts.some((a) => a.id === selectedActivityId)) {
      selectedActivityId = acts[0].id;
    }

    grid.innerHTML = acts
      .map(
        (act) => `
      <button type="button" class="activity-choice-btn ${act.id === selectedActivityId ? 'selected' : ''}" data-act-id="${act.id}">
        <span class="activity-choice-icon">${escapeHtml(act.icon)}</span>
        <span class="activity-choice-name">${escapeHtml(act.name)}</span>
        <span class="activity-choice-rule">기본 ${act.basePay} + ${act.payPerUnit}/${escapeHtml(act.unit)}</span>
      </button>
    `
      )
      .join('');

    updateActivityMetaAndPreview();
  }

  function getSelectedStudentGrade() {
    const stu = state.students.find((s) => s.id === selectedStudentId);
    if (!stu) return 6;
    return getClassMap()[stu.classId]?.grade ?? 6;
  }

  function updateActivityMetaAndPreview() {
    const act = getSelectedActivity();
    const badge = document.getElementById('stuRuleBadge');
    const unitLabel = document.getElementById('stuUnitLabel');
    const previewEl = document.getElementById('stuPreviewPay');
    const stampEl = document.getElementById('stuPreviewStamp');
    const guideEl = document.getElementById('stuStampGuide');

    if (!act) {
      badge.textContent = '종목 없음';
      unitLabel.textContent = '-';
      previewEl.textContent = '+0 PAY';
      stampEl.innerHTML = '';
      guideEl.textContent = '';
      return;
    }

    const grade = getSelectedStudentGrade();
    badge.textContent = `${act.icon} ${act.name} (${act.basePay} + ${act.payPerUnit}/${act.unit})`;
    unitLabel.textContent = act.unit;
    guideEl.textContent = D.getStampGuideText(act, grade);

    const maxVal = D.getMaxValue(act);
    const valueInput = document.getElementById('stuValueInput');
    valueInput.min = '1';
    valueInput.max = String(maxVal);

    const val = Number(valueInput.value) || 0;
    if (val > maxVal) {
      previewEl.textContent = `최대 ${maxVal}${act.unit}까지 입력할 수 있어요`;
      stampEl.innerHTML = '';
      return;
    }
    const pay = val > 0 ? D.calculatePay(act, val) : 0;
    previewEl.textContent = `+${pay.toLocaleString()} PAY`;

    if (val > 0) {
      const st = D.getActivityStamp(act.id, val, grade);
      stampEl.innerHTML = `<span class="stamp-badge ${st.badgeClass}">${st.icon} ${st.label}</span>`;
    } else {
      stampEl.innerHTML = '';
    }
  }

  function renderDailyStampBoard(stuId, grade, actMap) {
    const board = document.getElementById('stuStampBoard');
    if (!stuId) {
      board.innerHTML = '<div style="grid-column:1/-1;text-align:center;color:#64748b;font-size:13px;">본인을 선택하면 최근 14일 스탬프판이 표시됩니다.</div>';
      return;
    }

    const tierRank = { best: 4, great: 3, good: 2, cheer: 1, none: 0 };
    const cards = [];
    for (let i = -13; i <= 0; i++) {
      const d = D.getTodayStr(i);
      const dayLogs = state.logs.filter((l) => l.studentId === stuId && l.date === d);
      if (dayLogs.length === 0) {
        cards.push(`
          <div class="stamp-day-card">
            <span class="stamp-day-date">${d.slice(5).replace('-', '/')}</span>
            <span class="stamp-day-icon" style="opacity:0.25;">⬜</span>
            <span class="stamp-day-label" style="color:#94a3b8;">미참여</span>
          </div>
        `);
      } else {
        let bestStamp = { tier: 'none', label: '-', icon: '', badgeClass: '' };
        let bestLog = dayLogs[0];
        dayLogs.forEach((l) => {
          const st = D.getActivityStamp(l.activityId, l.value, grade);
          if (tierRank[st.tier] > tierRank[bestStamp.tier]) {
            bestStamp = st;
            bestLog = l;
          }
        });
        const act = actMap[bestLog.activityId];
        cards.push(`
          <div class="stamp-day-card has-stamp">
            <span class="stamp-day-date">${d.slice(5).replace('-', '/')}</span>
            <span class="stamp-day-icon">${bestStamp.icon}</span>
            <span class="stamp-badge ${bestStamp.badgeClass}">${bestStamp.label}</span>
            <span class="stamp-day-sub">${act ? escapeHtml(act.name) : ''} ${bestLog.value}${act ? escapeHtml(act.unit) : ''}</span>
          </div>
        `);
      }
    }
    board.innerHTML = cards.join('');
  }

  function renderStudentSummaryAndLogs() {
    const payEl = document.getElementById('stuCurrentPay');
    const countBadge = document.getElementById('stuLogCountBadge');
    const tbody = document.getElementById('stuRecentLogsTbody');

    const actMap = {};
    state.activities.forEach((a) => {
      actMap[a.id] = a;
    });

    if (!selectedStudentId || !state.students.some((s) => s.id === selectedStudentId)) {
      payEl.textContent = '0 PAY';
      countBadge.textContent = '0건';
      renderDailyStampBoard('', 6, actMap);
      tbody.innerHTML = '<tr><td colspan="6" class="empty-state">이름을 검색해 본인을 선택하면 활동 내역이 표시됩니다.</td></tr>';
      return;
    }

    if (!isVerified()) {
      payEl.textContent = '🔒';
      countBadge.textContent = '-';
      document.getElementById('stuStampBoard').innerHTML =
        '<div style="grid-column:1/-1;text-align:center;color:#64748b;font-size:13px;">🔒 PIN을 확인하면 나의 스탬프판이 보여요.</div>';
      tbody.innerHTML = '<tr><td colspan="6" class="empty-state">🔒 PIN을 확인하면 나의 활동 내역이 보여요.</td></tr>';
      return;
    }

    const balance = getStudentBalance(selectedStudentId);
    payEl.textContent = `${balance.toLocaleString()} PAY`;
    const grade = getSelectedStudentGrade();
    renderDailyStampBoard(selectedStudentId, grade, actMap);

    const myLogs = state.logs
      .filter((l) => l.studentId === selectedStudentId)
      .sort((a, b) => (b.date > a.date ? 1 : b.date < a.date ? -1 : 0))
      .slice(0, 15);

    countBadge.textContent = `${myLogs.length}건`;

    if (myLogs.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="empty-state">아직 기록한 아침 활동이 없습니다.</td></tr>';
      return;
    }

    tbody.innerHTML = myLogs
      .map((l) => {
        const act = actMap[l.activityId];
        const st = D.getActivityStamp(l.activityId, l.value, grade);
        const stampHtml = st.tier !== 'none'
          ? `<span class="stamp-badge ${st.badgeClass}">${st.icon} ${st.label}</span>`
          : '-';
        return `
          <tr>
            <td>${l.date}</td>
            <td>${act ? `${escapeHtml(act.icon)} ${escapeHtml(act.name)}` : '기타'}</td>
            <td><strong>${l.value} ${act ? escapeHtml(act.unit) : ''}</strong></td>
            <td>${stampHtml}</td>
            <td><span class="badge badge-gold">+${l.earnedPay} PAY</span></td>
            <td>${escapeHtml(l.note || '-')}</td>
          </tr>
        `;
      })
      .join('');
  }

  function renderAll() {
    const info = state.schoolInfo;
    document.getElementById('stuHeroTitle').textContent = `⭐ ${info.schoolName || '별하람초등학교'} 아침운동장`;
    document.getElementById('stuHeroSubtitle').textContent = `전교 35학급 · 교직원 개인 기록 · 이름 검색 후 활동을 확인하고 입력하세요!`;

    const dateInput = document.getElementById('stuDateInput');
    dateInput.max = D.getTodayStr(0);
    dateInput.min = D.getTodayStr(-STUDENT_BACKDATE_DAYS);
    if (!dateInput.value) dateInput.value = D.getTodayStr(0);

    renderClassFilterOptions();
    renderSearchResults();
    renderPinArea();
    renderActivityButtons();
    renderStudentSummaryAndLogs();
  }

  function bindEvents() {
    document.getElementById('stuSearchInput').addEventListener('input', renderSearchResults);
    document.getElementById('stuClassFilter').addEventListener('change', renderSearchResults);

    document.getElementById('stuSearchResults').addEventListener('click', (e) => {
      const chip = e.target.closest('.search-result-chip');
      if (!chip) return;
      if (chip.dataset.stuId !== selectedStudentId) {
        // 다른 사람을 고르면 이전 본인 확인은 해제
        verifiedStudentId = '';
        verifiedPinHash = '';
        clearTimeout(idleTimer);
        document.getElementById('stuPinInput').value = '';
        document.getElementById('stuPinMessage').textContent = '';
      }
      selectedStudentId = chip.dataset.stuId;
      renderSearchResults();
      renderPinArea();
      updateActivityMetaAndPreview();
      renderStudentSummaryAndLogs();
      const pinInput = document.getElementById('stuPinInput');
      if (!isVerified() && !pinInput.disabled) pinInput.focus();
    });

    document.getElementById('stuPinConfirmBtn').addEventListener('click', tryVerifyPin);
    document.getElementById('stuPinInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') tryVerifyPin();
    });
    document.getElementById('stuPinInput').addEventListener('input', (e) => {
      e.target.value = e.target.value.replace(/\D/g, '').slice(0, D.PIN_LENGTH);
    });
    document.getElementById('stuLogoutBtn').addEventListener('click', () => {
      logout('나갔어요. 다음 친구가 사용할 수 있어요!');
    });

    // 화면을 조작하면 자동 로그아웃 시간을 다시 계산
    ['click', 'keydown', 'input', 'touchstart'].forEach((evt) => {
      document.addEventListener(evt, resetIdleTimer, { passive: true });
    });

    document.getElementById('stuActivityButtons').addEventListener('click', (e) => {
      const btn = e.target.closest('.activity-choice-btn');
      if (!btn) return;
      selectedActivityId = btn.dataset.actId;
      renderActivityButtons();
    });

    document.getElementById('stuValueInput').addEventListener('input', updateActivityMetaAndPreview);

    document.getElementById('stuSubmitBtn').addEventListener('click', () => {
      const stu = state.students.find((s) => s.id === selectedStudentId);
      const dateStr = document.getElementById('stuDateInput').value || D.getTodayStr(0);
      const act = getSelectedActivity();
      const value = Number(document.getElementById('stuValueInput').value) || 0;
      const note = document.getElementById('stuNoteInput').value.trim().slice(0, 100);

      if (!stu) {
        showToast('이름을 검색해 본인을 먼저 선택해 주세요.', 'error');
        return;
      }
      if (!isVerified()) {
        showToast('PIN으로 본인 확인을 먼저 해 주세요.', 'error');
        return;
      }
      if (!act) {
        showToast('체력활동 종목을 선택해 주세요.', 'error');
        return;
      }
      if (value <= 0) {
        showToast('1 이상의 활동 수치를 입력해 주세요.', 'error');
        return;
      }
      if (value > D.getMaxValue(act)) {
        showToast(`${act.name}은(는) 한 번에 최대 ${D.getMaxValue(act)}${act.unit}까지 기록할 수 있어요.`, 'error');
        return;
      }
      const today = D.getTodayStr(0);
      if (!D.isValidDateStr(dateStr) || dateStr > today || dateStr < D.getTodayStr(-STUDENT_BACKDATE_DAYS)) {
        showToast(`오늘부터 최근 ${STUDENT_BACKDATE_DAYS}일 사이의 날짜만 기록할 수 있어요.`, 'error');
        return;
      }

      // 다른 탭에서 바뀐 내용이 있을 수 있으므로 최신 데이터를 다시 읽고 중복 확인
      state = D.loadData();
      const freshStu = state.students.find((s) => s.id === stu.id);
      if (!freshStu) {
        showToast('명단에서 찾을 수 없습니다. 선생님께 확인해 주세요.', 'error');
        logout();
        return;
      }
      if (isPinRequired() && freshStu.pinHash !== verifiedPinHash) {
        logout('PIN이 바뀌었어요. 새 PIN으로 다시 확인해 주세요.');
        return;
      }
      const already = state.logs.some(
        (l) => l.studentId === stu.id && l.date === dateStr && l.activityId === act.id
      );
      if (already) {
        showToast(`${dateStr}에 ${act.name} 기록이 이미 있어요. 고쳐야 하면 선생님께 말씀해 주세요.`, 'error', 4000);
        return;
      }

      const earnedPay = D.calculatePay(act, value);
      const logId = uid('log');

      state.logs.push({
        id: logId,
        date: dateStr,
        studentId: stu.id,
        activityId: act.id,
        value,
        earnedPay,
        note
      });

      state.payLedger.push({
        id: uid('pay'),
        date: dateStr,
        studentId: stu.id,
        type: 'earn',
        amount: earnedPay,
        reason: `${act.name} (${value}${act.unit})${note ? ` - ${note}` : ''}`,
        refLogId: logId
      });

      if (!D.saveData(state)) {
        // 저장 실패 시 화면 상태도 되돌려 실제 저장 내용과 맞춤
        state.logs.pop();
        state.payLedger.pop();
        showToast('저장 공간이 부족해 기록하지 못했어요. 선생님께 알려 주세요.', 'error', 6000);
        return;
      }
      document.getElementById('stuValueInput').value = '';
      document.getElementById('stuNoteInput').value = '';
      updateActivityMetaAndPreview();
      renderSearchResults();
      renderStudentSummaryAndLogs();
      showToast(`${stu.name}님 기록 완료! +${earnedPay.toLocaleString()} 별하람 PAY가 적립되었습니다!`);
    });

    document.getElementById('stuExportBtn').addEventListener('click', () => {
      const stu = state.students.find((s) => s.id === selectedStudentId);
      if (!stu) {
        showToast('제출할 학생/교직원을 먼저 선택해 주세요.', 'error');
        return;
      }
      if (!isVerified()) {
        showToast('PIN으로 본인 확인을 먼저 해 주세요.', 'error');
        return;
      }

      const myLogs = state.logs.filter((l) => l.studentId === stu.id);
      const myPays = state.payLedger.filter((p) => p.studentId === stu.id && p.refLogId);
      // PIN 정보(해시)는 제출 파일에 넣지 않음
      const { pinHash, pinSalt, ...stuPublic } = stu;

      const payload = {
        type: 'byeolharam_student_submission',
        exportedAt: new Date().toISOString(),
        student: stuPublic,
        logs: myLogs,
        payLedger: myPays
      };

      D.downloadFile(
        `별하람초_${getClassName(stu.classId)}_${stu.number}번_${stu.name}_활동제출_${D.getTodayStr(0)}.json`,
        JSON.stringify(payload, null, 2),
        'application/json'
      );
      showToast('선생님께 제출할 JSON 파일이 저장되었습니다.');
    });

    window.addEventListener('storage', (e) => {
      if (e.key === D.STORAGE_KEY) {
        state = D.loadData();
        // 확인된 학생이 삭제됐거나 PIN이 재발급되면 다시 확인하도록 로그아웃
        if (verifiedStudentId) {
          const s = state.students.find((x) => x.id === verifiedStudentId);
          if (!s || s.pinHash !== verifiedPinHash) {
            logout('PIN이 바뀌어 다시 확인이 필요해요.');
            return;
          }
        }
        renderAll();
      }
    });
  }

  bindEvents();
  renderAll();
})();
