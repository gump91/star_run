/**
 * 별하람초등학교 아침운동장 활동 & 별하람 PAY 관리 프로그램
 * 전교 35학급(1~6학년) + 교직원 1학급 데이터 모델 및 LocalStorage 저장소
 */

(function (global) {
  const STORAGE_KEY = 'byeolharam_playground_pay_v5';

  // 학년별 학급 수 및 정원 정의: 총 35학급(각 30명) + 교직원 1학급(100명)
  const GRADE_CONFIG = [
    { grade: 1, classCount: 7, capacity: 30, label: '1학년' },
    { grade: 2, classCount: 6, capacity: 30, label: '2학년' },
    { grade: 3, classCount: 6, capacity: 30, label: '3학년' },
    { grade: 4, classCount: 6, capacity: 30, label: '4학년' },
    { grade: 5, classCount: 5, capacity: 30, label: '5학년' },
    { grade: 6, classCount: 5, capacity: 30, label: '6학년' }
  ];

  function buildClassList() {
    const list = [];
    GRADE_CONFIG.forEach((g) => {
      for (let c = 1; c <= g.classCount; c++) {
        list.push({
          id: `cls_${g.grade}_${c}`,
          grade: g.grade,
          classNum: c,
          name: `${g.grade}학년 ${c}반`,
          capacity: g.capacity,
          isStaff: false
        });
      }
    });
    list.push({
      id: 'cls_staff',
      grade: 0,
      classNum: 1,
      name: '교직원',
      capacity: 100,
      isStaff: true
    });
    return list;
  }

  const DEFAULT_CLASSES = buildClassList();

  const DEFAULT_ACTIVITIES = [
    {
      id: 'act_walk',
      name: '걷기',
      icon: '🚶',
      unit: '바퀴',
      payPerUnit: 1,
      basePay: 1,
      color: '#f59e0b',
      description: '운동장 아침 걷기 활동'
    },
    {
      id: 'act_run',
      name: '달리기',
      icon: '🏃',
      unit: '바퀴',
      payPerUnit: 1,
      basePay: 1,
      color: '#3b82f6',
      description: '운동장 트랙 달리기'
    },
    {
      id: 'act_rope',
      name: '줄넘기',
      icon: '🪢',
      unit: '회',
      payPerUnit: 1,
      basePay: 1,
      color: '#10b981',
      description: '개인/단체 줄넘기'
    },
    {
      id: 'act_etc',
      name: '기타',
      icon: '⚽',
      unit: '분',
      payPerUnit: 1,
      basePay: 1,
      color: '#8b5cf6',
      description: '피구, 훌라후프, 스트레칭 등 기타 체력활동'
    }
  ];

  const DEFAULT_REWARDS = [
    { id: 'rew_music', name: '아침 방송 신청곡권', icon: '🎵', cost: 10 },
    { id: 'rew_snack', name: '학급 매점 간식 쿠폰', icon: '🍪', cost: 15 },
    { id: 'rew_helper', name: '1일 학급 도우미 우선권', icon: '🌟', cost: 20 },
    { id: 'rew_seat', name: '원하는 자리 선택권', icon: '🪑', cost: 25 },
    { id: 'rew_hw', name: '일기/과제 1회 자유권', icon: '📝', cost: 40 }
  ];

  // 학년군별 스탬프 기준표: [최고예요 최소값, 멋져요 최소값, 잘했어요 최소값]
  // (관리자 화면과 학생 화면이 이 표 하나만 사용합니다)
  const STAMP_RULES = {
    act_walk: { low: [10, 6, 3], mid: [15, 9, 4], high: [20, 11, 5] },
    act_run: { low: [10, 6, 3], mid: [15, 9, 4], high: [20, 11, 5] },
    act_rope: { low: [50, 30, 15], mid: [80, 45, 20], high: [100, 60, 30] },
    act_etc: { low: [20, 12, 5], mid: [25, 15, 8], high: [30, 20, 10] }
  };

  // 1회 기록당 입력 가능한 최대 수치(단위별 기본값). 종목에 maxValue가 있으면 그 값을 우선 사용
  const UNIT_MAX_VALUE = { 바퀴: 100, 회: 3000, 분: 180 };
  const DEFAULT_MAX_VALUE = 1000;

  // ---------- 학생 본인 확인(PIN) ----------
  const PIN_LENGTH = 4;
  const PIN_FAIL_KEY = 'byeolharam_pin_failures';
  const PIN_MAX_FAILS = 5; // 연속 실패 허용 횟수
  const PIN_LOCK_MS = 5 * 60 * 1000; // 잠금 시간: 5분

  // cyrb53 해시 (동기식, file:// 환경에서도 동작). PIN 원문은 저장하지 않고 salt+해시만 저장
  function cyrb53(str, seed = 0) {
    let h1 = 0xdeadbeef ^ seed;
    let h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
  }

  function randomHex(bytes) {
    const arr = new Uint8Array(bytes);
    (global.crypto || window.crypto).getRandomValues(arr);
    return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  function hashPin(pin, salt) {
    const s = `${salt}:${pin}:byeolharam`;
    return cyrb53(s, 1) + cyrb53(s, 2);
  }

  /** 관리자 비밀번호·복구 코드용: salt와 함께 여러 번 반복 해시해 무차별 대입을 느리게 함 */
  function hashSecret(secret, salt, rounds = 3000) {
    let h = `${salt}:${secret}:byeolharam-admin`;
    for (let i = 0; i < rounds; i++) {
      h = cyrb53(h + i, 3) + cyrb53(h, 4);
    }
    return h;
  }

  function isValidPinFormat(pin) {
    return new RegExp(`^\\d{${PIN_LENGTH}}$`).test(String(pin ?? ''));
  }

  /** 무작위 4자리 PIN 생성 (0000, 1234처럼 너무 쉬운 번호는 제외) */
  function generatePin() {
    const weak = new Set(['0000', '1111', '2222', '3333', '4444', '5555', '6666', '7777', '8888', '9999', '1234', '4321', '0123', '9876']);
    let pin = '';
    do {
      const arr = new Uint32Array(1);
      (global.crypto || window.crypto).getRandomValues(arr);
      pin = String(arr[0] % 10 ** PIN_LENGTH).padStart(PIN_LENGTH, '0');
    } while (weak.has(pin));
    return pin;
  }

  /** 학생 객체에 새 PIN을 설정하고 PIN 원문을 반환 (원문은 저장하지 않음) */
  function assignNewPin(student) {
    const pin = generatePin();
    student.pinSalt = randomHex(8);
    student.pinHash = hashPin(pin, student.pinSalt);
    return pin;
  }

  function hasPin(student) {
    return !!(student && student.pinHash && student.pinSalt);
  }

  function verifyPin(student, pin) {
    if (!hasPin(student) || !isValidPinFormat(pin)) return false;
    return hashPin(String(pin), student.pinSalt) === student.pinHash;
  }

  function readPinFailures() {
    try {
      return JSON.parse(localStorage.getItem(PIN_FAIL_KEY) || '{}') || {};
    } catch (e) {
      return {};
    }
  }

  function writePinFailures(map) {
    try {
      localStorage.setItem(PIN_FAIL_KEY, JSON.stringify(map));
    } catch (e) {
      /* 저장 실패 시 잠금 기록만 유지되지 않음 */
    }
  }

  /** @returns {number} 잠금 해제까지 남은 ms (0이면 잠금 아님) */
  function getPinLockRemaining(studentId) {
    const rec = readPinFailures()[studentId];
    if (!rec || !rec.lockedUntil) return 0;
    return Math.max(0, rec.lockedUntil - Date.now());
  }

  /** 실패 기록. @returns {{ remaining: number, locked: boolean }} 남은 시도 횟수 */
  function recordPinFailure(studentId) {
    const map = readPinFailures();
    const rec = map[studentId] || { count: 0, lockedUntil: 0 };
    if (rec.lockedUntil && rec.lockedUntil <= Date.now()) {
      rec.count = 0;
      rec.lockedUntil = 0;
    }
    rec.count += 1;
    let locked = false;
    if (rec.count >= PIN_MAX_FAILS) {
      rec.lockedUntil = Date.now() + PIN_LOCK_MS;
      rec.count = 0;
      locked = true;
    }
    map[studentId] = rec;
    writePinFailures(map);
    return { remaining: locked ? 0 : PIN_MAX_FAILS - rec.count, locked };
  }

  function clearPinFailures(studentId) {
    const map = readPinFailures();
    if (map[studentId]) {
      delete map[studentId];
      writePinFailures(map);
    }
  }

  function getTodayStr(offsetDays = 0) {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  // ---------- 입력값 정규화(가져온 파일/저장소 데이터 검증) ----------
  function safeId(value, prefix) {
    const s = String(value ?? '').replace(/[^A-Za-z0-9_-]/g, '');
    return s || `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function safeNum(value, def = 0) {
    const n = Number(value);
    return Number.isFinite(n) ? n : def;
  }

  function safeStr(value, maxLen = 200) {
    return value == null ? '' : String(value).slice(0, maxLen);
  }

  function safeColor(value) {
    return /^#[0-9a-fA-F]{3,8}$/.test(String(value ?? '')) ? value : '#3b82f6';
  }

  function isValidDateStr(value) {
    return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
  }

  /**
   * 저장소나 백업 파일에서 읽은 데이터를 안전한 형태로 바꿉니다.
   * 숫자는 숫자로, ID는 영문/숫자/_/-만, 날짜는 YYYY-MM-DD 형식만 허용합니다.
   * (화면에 그대로 출력되는 값에 HTML이 섞여 들어오는 것을 막습니다)
   */
  function normalizeData(parsed) {
    const base = createEmptyData();
    const p = parsed && typeof parsed === 'object' ? parsed : {};
    const si = p.schoolInfo && typeof p.schoolInfo === 'object' ? p.schoolInfo : {};

    const classes =
      Array.isArray(p.classes) && p.classes.length
        ? p.classes.map((c) => ({
            id: safeId(c.id, 'cls'),
            grade: safeNum(c.grade),
            classNum: safeNum(c.classNum),
            name: safeStr(c.name, 50),
            capacity: Math.max(1, Math.round(safeNum(c.capacity, 30))),
            isStaff: !!c.isStaff
          }))
        : base.classes;

    const activities = Array.isArray(p.activities)
      ? p.activities.map((a) => {
          const act = {
            id: safeId(a.id, 'act'),
            name: safeStr(a.name, 50),
            icon: safeStr(a.icon, 10),
            unit: safeStr(a.unit, 10),
            payPerUnit: safeNum(a.payPerUnit),
            basePay: safeNum(a.basePay),
            color: safeColor(a.color),
            description: safeStr(a.description)
          };
          if (a.maxValue != null) act.maxValue = Math.max(1, safeNum(a.maxValue, DEFAULT_MAX_VALUE));
          if (a.archived) act.archived = true;
          return act;
        })
      : base.activities;

    const rewards = Array.isArray(p.rewards)
      ? p.rewards.map((r) => ({
          id: safeId(r.id, 'rew'),
          name: safeStr(r.name, 50),
          icon: safeStr(r.icon, 10),
          cost: Math.max(1, Math.round(safeNum(r.cost, 1)))
        }))
      : base.rewards;

    const isHex = (v) => typeof v === 'string' && /^[0-9a-f]{8,64}$/.test(v);
    const students = Array.isArray(p.students)
      ? p.students.map((s) => {
          const stu = {
            id: safeId(s.id, 'stu'),
            classId: safeId(s.classId, 'cls'),
            number: Math.round(safeNum(s.number)),
            name: safeStr(s.name, 30),
            memo: safeStr(s.memo, 100)
          };
          if (isHex(s.pinHash) && isHex(s.pinSalt)) {
            stu.pinHash = s.pinHash;
            stu.pinSalt = s.pinSalt;
          }
          return stu;
        })
      : [];

    const logs = Array.isArray(p.logs)
      ? p.logs
          .filter((l) => l && isValidDateStr(l.date))
          .map((l) => ({
            id: safeId(l.id, 'log'),
            date: l.date,
            studentId: safeId(l.studentId, 'stu'),
            activityId: safeId(l.activityId, 'act'),
            value: safeNum(l.value),
            earnedPay: Math.round(safeNum(l.earnedPay)),
            note: safeStr(l.note, 100)
          }))
      : [];

    const payLedger = Array.isArray(p.payLedger)
      ? p.payLedger
          .filter((x) => x && isValidDateStr(x.date))
          .map((x) => ({
            id: safeId(x.id, 'pay'),
            date: x.date,
            studentId: safeId(x.studentId, 'stu'),
            type: x.type === 'spend' ? 'spend' : 'earn',
            amount: Math.round(safeNum(x.amount)),
            reason: safeStr(x.reason),
            refLogId: x.refLogId ? safeId(x.refLogId, 'log') : null
          }))
      : [];

    const deletedLogIds = Array.isArray(p.deletedLogIds)
      ? p.deletedLogIds.map((id) => String(id ?? '').replace(/[^A-Za-z0-9_-]/g, '')).filter(Boolean)
      : [];

    return {
      schoolInfo: {
        schoolName: safeStr(si.schoolName ?? base.schoolInfo.schoolName, 50),
        gradeClass: safeStr(si.gradeClass ?? base.schoolInfo.gradeClass, 50),
        teacherName: safeStr(si.teacherName ?? base.schoolInfo.teacherName, 30),
        payName: safeStr(si.payName ?? base.schoolInfo.payName, 30),
        dailyGoalStudents: Math.max(1, Math.round(safeNum(si.dailyGoalStudents, 100))),
        requireStudentPin: si.requireStudentPin !== false
      },
      classes,
      activities,
      rewards,
      students,
      logs,
      payLedger,
      deletedLogIds
    };
  }

  function createSampleData() {
    const students = [
      { id: 'stu_1', classId: 'cls_1_1', number: 1, name: '김하람', memo: '달리기 에이스' },
      { id: 'stu_2', classId: 'cls_1_1', number: 2, name: '이별빛', memo: '줄넘기 2단뛰기 가능' },
      { id: 'stu_3', classId: 'cls_2_3', number: 1, name: '박도윤', memo: '' },
      { id: 'stu_4', classId: 'cls_3_2', number: 1, name: '최서연', memo: '아침 체조 리더' },
      { id: 'stu_5', classId: 'cls_4_1', number: 1, name: '정우진', memo: '' },
      { id: 'stu_6', classId: 'cls_5_2', number: 1, name: '강지민', memo: '피구 주장' },
      { id: 'stu_7', classId: 'cls_6_5', number: 1, name: '조민준', memo: '' },
      { id: 'stu_8', classId: 'cls_staff', number: 1, name: '김선생님', memo: '5학년 담임' },
      { id: 'stu_9', classId: 'cls_staff', number: 2, name: '이선생님', memo: '체육 전담' }
    ];

    // 샘플 학생은 체험용 공통 PIN '2468' (실제 운영 시 [학생·교직원 등록]에서 재발급)
    students.forEach((s, i) => {
      s.pinSalt = (i + 1).toString(16).padStart(16, '0');
      s.pinHash = hashPin('2468', s.pinSalt);
    });

    const logs = [];
    const payLedger = [];
    let logCounter = 1;
    let payCounter = 1;

    const samplePatterns = [
      { offset: -4, stuIdx: [0, 1, 2, 5, 7], actIdx: 1, vals: [5, 3, 4, 6, 4] },
      { offset: -3, stuIdx: [0, 1, 3, 6, 8], actIdx: 2, vals: [120, 150, 80, 100, 90] },
      { offset: -2, stuIdx: [1, 2, 4, 5, 6], actIdx: 3, vals: [20, 20, 15, 25, 20] },
      { offset: -1, stuIdx: [0, 2, 3, 4, 7], actIdx: 0, vals: [15, 15, 20, 10, 25] },
      { offset: 0, stuIdx: [0, 1, 3, 5, 8], actIdx: 1, vals: [6, 4, 5, 3, 5] }
    ];

    samplePatterns.forEach((pat) => {
      const dateStr = getTodayStr(pat.offset);
      const act = DEFAULT_ACTIVITIES[pat.actIdx];
      pat.stuIdx.forEach((sIdx, i) => {
        const stu = students[sIdx];
        const value = pat.vals[i];
        const earnedPay = Math.round(act.basePay + value * act.payPerUnit);
        const logId = `log_${logCounter++}`;
        logs.push({
          id: logId,
          date: dateStr,
          studentId: stu.id,
          activityId: act.id,
          value: value,
          earnedPay: earnedPay,
          note: ''
        });
        payLedger.push({
          id: `pay_${payCounter++}`,
          date: dateStr,
          studentId: stu.id,
          type: 'earn',
          amount: earnedPay,
          reason: `${act.name} (${value}${act.unit})`,
          refLogId: logId
        });
      });
    });

    payLedger.push({
      id: `pay_${payCounter++}`,
      date: getTodayStr(-1),
      studentId: 'stu_1',
      type: 'spend',
      amount: -10,
      reason: '아침 방송 신청곡권 사용',
      refLogId: null
    });

    return {
      schoolInfo: {
        schoolName: '별하람초등학교',
        gradeClass: '전교 35학급 + 교직원',
        teacherName: '관리자',
        payName: '별하람 PAY',
        dailyGoalStudents: 100,
        requireStudentPin: true
      },
      classes: JSON.parse(JSON.stringify(DEFAULT_CLASSES)),
      activities: JSON.parse(JSON.stringify(DEFAULT_ACTIVITIES)),
      rewards: JSON.parse(JSON.stringify(DEFAULT_REWARDS)),
      students,
      logs,
      payLedger,
      deletedLogIds: []
    };
  }

  function createEmptyData() {
    return {
      schoolInfo: {
        schoolName: '별하람초등학교',
        gradeClass: '전교 35학급 + 교직원',
        teacherName: '관리자',
        payName: '별하람 PAY',
        dailyGoalStudents: 100,
        requireStudentPin: true
      },
      classes: JSON.parse(JSON.stringify(DEFAULT_CLASSES)),
      activities: JSON.parse(JSON.stringify(DEFAULT_ACTIVITIES)),
      rewards: JSON.parse(JSON.stringify(DEFAULT_REWARDS)),
      students: [],
      logs: [],
      payLedger: [],
      // 삭제한 활동 기록 ID: 학생 제출 파일을 다시 가져와도 되살아나지 않도록 보관
      deletedLogIds: []
    };
  }

  function loadData() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const sample = createSampleData();
        saveData(sample);
        return sample;
      }
      return normalizeData(JSON.parse(raw));
    } catch (e) {
      console.error('데이터 로드 실패:', e);
      return createSampleData();
    }
  }

  /**
   * @returns {boolean} 저장 성공 여부 (브라우저 저장 공간이 가득 차면 false)
   */
  function saveData(data) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      return true;
    } catch (e) {
      console.error('데이터 저장 실패:', e);
      return false;
    }
  }

  function calculatePay(activity, value) {
    if (!activity) return 0;
    const numVal = Number(value) || 0;
    if (numVal <= 0) return 0;
    return Math.round((Number(activity.basePay) || 0) + numVal * (Number(activity.payPerUnit) || 0));
  }

  function getMaxValue(activity) {
    if (!activity) return DEFAULT_MAX_VALUE;
    if (Number(activity.maxValue) > 0) return Number(activity.maxValue);
    return UNIT_MAX_VALUE[activity.unit] || DEFAULT_MAX_VALUE;
  }

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function exportCSV(filename, headers, rows) {
    const escapeCell = (cell) => {
      const str = String(cell ?? '');
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };
    const csvLines = [
      headers.map(escapeCell).join(','),
      ...rows.map((r) => r.map(escapeCell).join(','))
    ];
    const bom = '\uFEFF';
    downloadFile(filename, bom + csvLines.join('\r\n'), 'text/csv;charset=utf-8;');
  }

  // 학년군 구분: low(1~2학년), mid(3~4학년), high(5~6학년 및 교직원)
  function getGradeGroup(grade) {
    const gNum = Number(grade) || 0;
    return gNum === 1 || gNum === 2 ? 'low' : gNum === 3 || gNum === 4 ? 'mid' : 'high';
  }

  function getStampThresholds(activityId, grade) {
    const group = getGradeGroup(grade);
    return (STAMP_RULES[activityId] && STAMP_RULES[activityId][group]) || STAMP_RULES.act_etc[group];
  }

  /**
   * 학년별(저학년 1~2, 중학년 3~4, 고학년 5~6/교직원) 활동량에 따른 스탬프 판정
   * @returns {{ tier: string, label: string, icon: string, badgeClass: string }}
   */
  function getActivityStamp(activityId, value, grade) {
    const val = Number(value) || 0;
    if (val <= 0) {
      return { tier: 'none', label: '-', icon: '', badgeClass: '' };
    }

    const [bestMin, greatMin, goodMin] = getStampThresholds(activityId, grade);

    if (val >= bestMin) {
      return { tier: 'best', label: '최고예요', icon: '🏆', badgeClass: 'stamp-best' };
    }
    if (val >= greatMin) {
      return { tier: 'great', label: '멋져요', icon: '🌟', badgeClass: 'stamp-great' };
    }
    if (val >= goodMin) {
      return { tier: 'good', label: '잘했어요', icon: '👍', badgeClass: 'stamp-good' };
    }
    return { tier: 'cheer', label: '힘내요', icon: '💪', badgeClass: 'stamp-cheer' };
  }

  /** 스탬프 기준 안내 문구 (STAMP_RULES에서 자동 생성) */
  function getStampGuideText(activity, grade) {
    if (!activity) return '';
    const group = getGradeGroup(grade);
    const [best, great, good] = getStampThresholds(activity.id, grade);
    const label = group === 'low' ? '1~2학년' : group === 'mid' ? '3~4학년' : '5~6학년·교직원';
    const unit = activity.unit || '';
    return `${label} 기준: ${best}${unit}↑ 최고예요 · ${great}~${best - 1} 멋져요 · ${good}~${great - 1} 잘했어요 · 1~${good - 1} 힘내요`;
  }

  global.ByeolharamData = {
    STORAGE_KEY,
    GRADE_CONFIG,
    DEFAULT_CLASSES,
    DEFAULT_ACTIVITIES,
    DEFAULT_REWARDS,
    STAMP_RULES,
    getTodayStr,
    createSampleData,
    createEmptyData,
    normalizeData,
    isValidDateStr,
    loadData,
    saveData,
    calculatePay,
    getMaxValue,
    getActivityStamp,
    getStampGuideText,
    downloadFile,
    exportCSV,
    hashSecret,
    randomHex,
    PIN_LENGTH,
    PIN_MAX_FAILS,
    isValidPinFormat,
    assignNewPin,
    hasPin,
    verifyPin,
    getPinLockRemaining,
    recordPinFailure,
    clearPinFailures
  };
})(window);
