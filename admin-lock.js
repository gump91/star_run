/**
 * 관리자 화면 잠금 (admin.html 전용)
 * - 처음 열면 관리자 비밀번호를 정하고, 이후에는 비밀번호를 입력해야 화면이 열립니다.
 * - 비밀번호·복구 코드는 salt + 반복 해시로만 저장합니다(원문 저장 안 함).
 * - 로그인 상태는 이 탭에서만 유지되고(sessionStorage), 30분 동안 조작이 없으면 다시 잠깁니다.
 * - 5번 틀리면 5분 동안 잠깁니다.
 * ※ 브라우저 안에서 동작하는 잠금이라 학생이 실수로/호기심으로 여는 것을 막는 용도입니다.
 *   개발자 도구까지 쓰는 사용자를 막는 강력한 보안은 아닙니다.
 */
(function () {
  const D = window.ByeolharamData;
  const AUTH_KEY = 'byeolharam_admin_auth';
  const SESSION_KEY = 'byeolharam_admin_session';
  const IDLE_MS = 30 * 60 * 1000;
  const MAX_FAILS = 5;
  const LOCK_MS = 5 * 60 * 1000;
  const MIN_PW_LENGTH = 6;
  const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 헷갈리는 문자(0,O,1,I) 제외

  // ---------- 저장소 ----------
  function readAuth() {
    try {
      const a = JSON.parse(localStorage.getItem(AUTH_KEY) || 'null');
      return a && a.hash && a.salt ? a : null;
    } catch (e) {
      return null;
    }
  }

  function writeAuth(auth) {
    try {
      localStorage.setItem(AUTH_KEY, JSON.stringify(auth));
      return true;
    } catch (e) {
      return false;
    }
  }

  function generateRecoveryCode() {
    const arr = new Uint8Array(12);
    window.crypto.getRandomValues(arr);
    const chars = Array.from(arr, (b) => RECOVERY_ALPHABET[b % RECOVERY_ALPHABET.length]);
    return `${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}-${chars.slice(8, 12).join('')}`;
  }

  function normalizeRecovery(code) {
    return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  function checkPassword(auth, pw) {
    return D.hashSecret(String(pw), auth.salt) === auth.hash;
  }

  function checkRecovery(auth, code) {
    return !!auth.recHash && D.hashSecret(normalizeRecovery(code), auth.recSalt) === auth.recHash;
  }

  function buildAuth(password, recoveryCode, prev) {
    const salt = D.randomHex(8);
    const recSalt = D.randomHex(8);
    return {
      salt,
      hash: D.hashSecret(password, salt),
      recSalt,
      recHash: D.hashSecret(normalizeRecovery(recoveryCode), recSalt),
      fails: 0,
      lockedUntil: 0,
      createdAt: prev?.createdAt || Date.now()
    };
  }

  // ---------- 로그인 세션 ----------
  let lastActive = Date.now();
  let unlocked = false;

  function markSession() {
    try {
      sessionStorage.setItem(SESSION_KEY, String(Date.now()));
    } catch (e) {
      /* 세션 저장 불가 시 새로고침하면 다시 로그인 */
    }
  }

  function hasValidSession() {
    const t = Number(sessionStorage.getItem(SESSION_KEY));
    return Number.isFinite(t) && t > 0 && Date.now() - t < IDLE_MS;
  }

  // ---------- 화면 ----------
  const shell = document.querySelector('.app-shell');
  const overlay = document.createElement('div');
  overlay.id = 'adminLockOverlay';
  overlay.style.cssText =
    'position:fixed;inset:0;z-index:9999;display:none;align-items:center;justify-content:center;' +
    'background:linear-gradient(135deg,#1e3a8a,#0f766e);padding:20px;overflow:auto;';
  document.body.appendChild(overlay);

  function setLocked(locked) {
    unlocked = !locked;
    overlay.style.display = locked ? 'flex' : 'none';
    if (shell) {
      if (locked) shell.setAttribute('inert', '');
      else shell.removeAttribute('inert');
    }
    if (!locked) {
      lastActive = Date.now();
      markSession();
    } else {
      try {
        sessionStorage.removeItem(SESSION_KEY);
      } catch (e) {
        /* 무시 */
      }
    }
  }

  function renderPanel(title, bodyHtml) {
    overlay.innerHTML = `
      <div style="background:#fff;border-radius:18px;padding:28px 26px;width:100%;max-width:400px;box-shadow:0 20px 50px rgba(0,0,0,.3);">
        <div style="text-align:center;font-size:34px;">🔒</div>
        <h2 style="text-align:center;font-size:19px;margin:6px 0 14px;">${title}</h2>
        ${bodyHtml}
      </div>`;
  }

  const FIELD = 'class="input" style="width:100%;margin-bottom:10px;"';
  const BTN = 'class="btn btn-primary" style="width:100%;margin-top:4px;"';
  const LINK = 'style="background:none;border:none;color:#2563eb;cursor:pointer;font-size:13px;margin-top:12px;width:100%;"';
  const MSG = 'id="lockMsg" style="color:#dc2626;font-size:13px;font-weight:600;min-height:18px;margin:2px 0 6px;"';

  function setMsg(text) {
    const el = document.getElementById('lockMsg');
    if (el) el.textContent = text;
  }

  function onEnter(ids, fn) {
    ids.forEach((id) => {
      document.getElementById(id).addEventListener('keydown', (e) => {
        if (e.key === 'Enter') fn();
      });
    });
  }

  // 처음 사용: 비밀번호 설정
  function showSetup(prevAuth) {
    renderPanel(
      prevAuth ? '새 비밀번호 설정' : '관리자 비밀번호 만들기',
      `<p style="font-size:13px;color:#475569;margin-bottom:12px;">학생이 관리 화면을 열지 못하도록 비밀번호를 정해 주세요. (${MIN_PW_LENGTH}자 이상)</p>
       <input type="password" id="lockPw1" ${FIELD} placeholder="새 비밀번호" autocomplete="new-password" />
       <input type="password" id="lockPw2" ${FIELD} placeholder="비밀번호 다시 입력" autocomplete="new-password" />
       <div ${MSG}></div>
       <button id="lockSetupBtn" ${BTN}>비밀번호 저장</button>`
    );
    const submit = () => {
      const p1 = document.getElementById('lockPw1').value;
      const p2 = document.getElementById('lockPw2').value;
      if (p1.length < MIN_PW_LENGTH) return setMsg(`비밀번호는 ${MIN_PW_LENGTH}자 이상이어야 합니다.`);
      if (p1 !== p2) return setMsg('두 비밀번호가 서로 다릅니다.');
      const code = generateRecoveryCode();
      if (!writeAuth(buildAuth(p1, code, prevAuth))) return setMsg('브라우저에 저장하지 못했습니다. 저장 공간을 확인해 주세요.');
      showRecoveryCode(code);
    };
    document.getElementById('lockSetupBtn').addEventListener('click', submit);
    onEnter(['lockPw1', 'lockPw2'], submit);
    document.getElementById('lockPw1').focus();
  }

  // 복구 코드는 한 번만 보여 줌
  function showRecoveryCode(code) {
    renderPanel(
      '복구 코드를 보관해 주세요',
      `<p style="font-size:13px;color:#475569;margin-bottom:10px;">비밀번호를 잊었을 때 이 코드로만 새 비밀번호를 만들 수 있습니다. <strong>지금만 볼 수 있으니</strong> 적어 두거나 사진으로 남겨 안전한 곳(학생이 못 보는 곳)에 보관하세요.</p>
       <div style="text-align:center;font-size:24px;font-weight:800;letter-spacing:2px;padding:14px;background:#f1f5f9;border:2px dashed #94a3b8;border-radius:12px;margin-bottom:12px;user-select:all;">${code}</div>
       <label style="display:flex;gap:8px;align-items:center;font-size:13px;margin-bottom:10px;cursor:pointer;">
         <input type="checkbox" id="lockSavedCheck" /> 복구 코드를 안전하게 보관했습니다
       </label>
       <button id="lockSavedBtn" ${BTN} disabled>시작하기</button>`
    );
    const chk = document.getElementById('lockSavedCheck');
    const btn = document.getElementById('lockSavedBtn');
    chk.addEventListener('change', () => {
      btn.disabled = !chk.checked;
    });
    btn.addEventListener('click', () => setLocked(false));
  }

  // 로그인
  function showLogin() {
    renderPanel(
      '관리자 로그인',
      `<input type="password" id="lockPw" ${FIELD} placeholder="관리자 비밀번호" autocomplete="current-password" />
       <div ${MSG}></div>
       <button id="lockLoginBtn" ${BTN}>열기</button>
       <button id="lockForgotBtn" ${LINK}>비밀번호를 잊으셨나요? (복구 코드로 재설정)</button>
       <a href="student.html" style="display:block;text-align:center;font-size:13px;margin-top:8px;color:#64748b;">학생 입력 화면으로 이동</a>`
    );
    const input = document.getElementById('lockPw');
    const btn = document.getElementById('lockLoginBtn');
    let timer = null;

    const refreshLock = () => {
      const auth = readAuth();
      const remain = auth ? (auth.lockedUntil || 0) - Date.now() : 0;
      if (remain > 0) {
        input.disabled = true;
        btn.disabled = true;
        setMsg(`비밀번호를 여러 번 틀려 잠겼습니다. ${Math.ceil(remain / 60000)}분 뒤에 다시 시도해 주세요.`);
        clearTimeout(timer);
        timer = setTimeout(() => {
          input.disabled = false;
          btn.disabled = false;
          setMsg('');
          refreshLock();
        }, Math.min(remain + 300, 30000));
        return true;
      }
      return false;
    };

    const submit = () => {
      if (refreshLock()) return;
      const auth = readAuth();
      if (!auth) return showSetup(null);
      const pw = input.value;
      input.value = '';
      if (checkPassword(auth, pw)) {
        auth.fails = 0;
        auth.lockedUntil = 0;
        writeAuth(auth);
        setLocked(false);
        return;
      }
      auth.fails = (auth.fails || 0) + 1;
      if (auth.fails >= MAX_FAILS) {
        auth.fails = 0;
        auth.lockedUntil = Date.now() + LOCK_MS;
        writeAuth(auth);
        refreshLock();
        return;
      }
      writeAuth(auth);
      setMsg(`비밀번호가 맞지 않습니다. (남은 기회 ${MAX_FAILS - auth.fails}번)`);
      input.focus();
    };

    btn.addEventListener('click', submit);
    onEnter(['lockPw'], submit);
    document.getElementById('lockForgotBtn').addEventListener('click', showRecover);
    if (!refreshLock()) input.focus();
  }

  // 복구 코드로 재설정
  function showRecover() {
    renderPanel(
      '비밀번호 재설정',
      `<input type="text" id="lockRecCode" ${FIELD} placeholder="복구 코드 (예: ABCD-EFGH-JKLM)" autocomplete="off" />
       <input type="password" id="lockPw1" ${FIELD} placeholder="새 비밀번호" autocomplete="new-password" />
       <input type="password" id="lockPw2" ${FIELD} placeholder="새 비밀번호 다시 입력" autocomplete="new-password" />
       <div ${MSG}></div>
       <button id="lockRecoverBtn" ${BTN}>재설정</button>
       <button id="lockBackBtn" ${LINK}>← 로그인으로 돌아가기</button>`
    );
    const submit = () => {
      const auth = readAuth();
      if (!auth) return showSetup(null);
      const remain = (auth.lockedUntil || 0) - Date.now();
      if (remain > 0) return setMsg(`잠금 상태입니다. ${Math.ceil(remain / 60000)}분 뒤에 다시 시도해 주세요.`);

      const code = document.getElementById('lockRecCode').value;
      const p1 = document.getElementById('lockPw1').value;
      const p2 = document.getElementById('lockPw2').value;
      if (p1.length < MIN_PW_LENGTH) return setMsg(`새 비밀번호는 ${MIN_PW_LENGTH}자 이상이어야 합니다.`);
      if (p1 !== p2) return setMsg('두 비밀번호가 서로 다릅니다.');

      if (!checkRecovery(auth, code)) {
        auth.fails = (auth.fails || 0) + 1;
        if (auth.fails >= MAX_FAILS) {
          auth.fails = 0;
          auth.lockedUntil = Date.now() + LOCK_MS;
          writeAuth(auth);
          return setMsg('여러 번 틀려 5분 동안 잠겼습니다.');
        }
        writeAuth(auth);
        return setMsg(`복구 코드가 맞지 않습니다. (남은 기회 ${MAX_FAILS - auth.fails}번)`);
      }
      // 복구 성공: 새 비밀번호 + 새 복구 코드 발급 (이전 코드는 폐기)
      const newCode = generateRecoveryCode();
      if (!writeAuth(buildAuth(p1, newCode, auth))) return setMsg('브라우저에 저장하지 못했습니다.');
      showRecoveryCode(newCode);
    };
    document.getElementById('lockRecoverBtn').addEventListener('click', submit);
    document.getElementById('lockBackBtn').addEventListener('click', showLogin);
    onEnter(['lockRecCode', 'lockPw1', 'lockPw2'], submit);
    document.getElementById('lockRecCode').focus();
  }

  // ---------- 진입 ----------
  function lockNow() {
    setLocked(true);
    if (readAuth()) showLogin();
    else showSetup(null);
  }

  const initialAuth = readAuth();
  if (initialAuth && hasValidSession()) {
    setLocked(false);
  } else {
    lockNow();
  }

  // 조작이 없으면 자동 잠금 (활동 기록은 1초 이상 간격으로만 갱신해 부담을 줄임)
  ['click', 'keydown', 'input', 'touchstart', 'scroll'].forEach((evt) => {
    document.addEventListener(
      evt,
      () => {
        if (!unlocked) return;
        const now = Date.now();
        if (now - lastActive > 1000) {
          lastActive = now;
          markSession();
        }
      },
      { passive: true, capture: true }
    );
  });
  setInterval(() => {
    if (unlocked && Date.now() - lastActive >= IDLE_MS) lockNow();
  }, 30000);

  // 다른 탭에서 잠금 설정이 바뀌면(비밀번호 변경 등) 이 탭도 다시 확인
  window.addEventListener('storage', (e) => {
    if (e.key === AUTH_KEY && unlocked) lockNow();
  });

  // ---------- 설정 화면: 비밀번호 변경 / 지금 잠그기 / 복구 코드 재발급 ----------
  function bindSettings() {
    const status = (msg, ok) => {
      const el = document.getElementById('adminPwStatus');
      if (!el) return;
      el.textContent = msg;
      el.style.color = ok ? '#047857' : '#dc2626';
    };

    document.getElementById('lockNowBtn')?.addEventListener('click', lockNow);

    document.getElementById('changeAdminPwBtn')?.addEventListener('click', () => {
      const auth = readAuth();
      const cur = document.getElementById('adminPwCurrent').value;
      const n1 = document.getElementById('adminPwNew').value;
      const n2 = document.getElementById('adminPwNew2').value;
      if (!auth || !checkPassword(auth, cur)) return status('현재 비밀번호가 맞지 않습니다.', false);
      if (n1.length < MIN_PW_LENGTH) return status(`새 비밀번호는 ${MIN_PW_LENGTH}자 이상이어야 합니다.`, false);
      if (n1 !== n2) return status('새 비밀번호 두 칸이 서로 다릅니다.', false);

      // 기존 복구 코드는 그대로 유지 (salt/hash 재사용)
      const salt = D.randomHex(8);
      const updated = { ...auth, salt, hash: D.hashSecret(n1, salt), fails: 0, lockedUntil: 0 };
      if (!writeAuth(updated)) return status('저장하지 못했습니다.', false);
      ['adminPwCurrent', 'adminPwNew', 'adminPwNew2'].forEach((id) => {
        document.getElementById(id).value = '';
      });
      status('비밀번호를 변경했습니다.', true);
    });

    document.getElementById('reissueRecoveryBtn')?.addEventListener('click', () => {
      const auth = readAuth();
      const cur = document.getElementById('adminPwCurrent').value;
      if (!auth || !checkPassword(auth, cur)) return status('위 "현재 비밀번호" 칸에 현재 비밀번호를 입력해 주세요.', false);
      if (!confirm('복구 코드를 새로 발급할까요? 이전 복구 코드는 더 이상 쓸 수 없습니다.')) return;
      const code = generateRecoveryCode();
      const recSalt = D.randomHex(8);
      const updated = { ...auth, recSalt, recHash: D.hashSecret(normalizeRecovery(code), recSalt) };
      if (!writeAuth(updated)) return status('저장하지 못했습니다.', false);
      document.getElementById('adminPwCurrent').value = '';
      alert(`새 복구 코드\n\n${code}\n\n지금만 볼 수 있습니다. 안전한 곳에 적어 두세요.`);
      status('복구 코드를 다시 발급했습니다.', true);
    });
  }
  bindSettings();
})();
