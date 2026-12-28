import './style.css';
import tweaksData from '../shared/tweaks.json';

const TWEAKS = tweaksData.tweaks;
const TWEAK_BY_ID = Object.fromEntries(TWEAKS.map(t => [t.id, t]));
const READY_TWEAKS = TWEAKS.filter(t => t.status === 'ready');
const TOTAL_WEIGHT = READY_TWEAKS.reduce((s, t) => s + (t.weight || 5), 0);
const IS_ELECTRON = !!window.optimizerAPI;

/* ============================================================
   DEMO BRIDGE — used only in the browser preview.
   In the Windows (.exe) build the real Electron bridge
   (electron/preload.cjs) is used and every toggle below
   executes real PowerShell / registry commands.
   ============================================================ */
const demoSaved = JSON.parse(localStorage.getItem('nova-demo-state') || '{}');
const demoState = {
  enabled: demoSaved.enabled || {},
  config: demoSaved.config || { autoGameMode: true, autoBoost: true, standbyAutoClean: false, standbyIntervalMin: 5, gameExes: [] },
  ramExtra: 0,
  services: [
    { Name: 'SysMain', Display: 'SysMain (Superfetch)', Status: 'Running', StartType: 'Automatic' },
    { Name: 'WSearch', Display: 'Поиск Windows', Status: 'Running', StartType: 'Automatic' },
    { Name: 'DiagTrack', Display: 'Служба диагностики (телеметрия)', Status: 'Running', StartType: 'Automatic' },
    { Name: 'XboxGipSvc', Display: 'Служба аксессуаров Xbox', Status: 'Stopped', StartType: 'Manual' },
    { Name: 'XblGameSave', Display: 'Служба сохранений Xbox Live', Status: 'Stopped', StartType: 'Manual' },
    { Name: 'Spooler', Display: 'Диспетчер печати', Status: 'Running', StartType: 'Automatic' },
    { Name: 'MapsBroker', Display: 'Диспетчер скачанных карт', Status: 'Stopped', StartType: 'Automatic' },
    { Name: 'WerSvc', Display: 'Служба отчётов об ошибках', Status: 'Stopped', StartType: 'Manual' },
  ],
  customGames: demoSaved.customGames || [],
};
function demoSave() {
  localStorage.setItem('nova-demo-state', JSON.stringify({
    enabled: demoState.enabled, config: demoState.config, customGames: demoState.customGames,
  }));
}
const wait = (ms) => new Promise(r => setTimeout(r, ms));
const demoStats = { cpu: 22, gpu: 14, ramUsed: 8.4, ramTotal: 16, ramFree: 7.6, gpuTemp: 52, gpuName: 'NVIDIA GeForce RTX 4070 · 14% · 52°C', uptime: 3.2 };
function demoTickStats() {
  const on = Object.keys(demoState.enabled).filter(k => demoState.enabled[k]).length;
  const relief = Math.min(9, on * 0.45);
  demoStats.cpu = Math.max(4, 24 + Math.sin(Date.now() / 4000) * 7 + Math.random() * 5 - relief);
  demoStats.gpu = Math.max(3, 16 + Math.sin(Date.now() / 5500) * 9 + Math.random() * 6 - relief * 0.6);
  demoStats.ramUsed = Math.max(4.5, 8.9 + Math.sin(Date.now() / 9000) * 0.7 - demoState.ramExtra);
  demoStats.ramFree = demoStats.ramTotal - demoStats.ramUsed;
  demoStats.gpuTemp = Math.round(48 + demoStats.gpu * 0.35);
  demoStats.gpuName = `NVIDIA GeForce RTX 4070 · ${Math.round(demoStats.gpu)}% · ${demoStats.gpuTemp}°C`;
  return { ...demoStats, cpu: +demoStats.cpu.toFixed(1), gpu: +demoStats.gpu.toFixed(1), ramUsed: +demoStats.ramUsed.toFixed(1), ramFree: +demoStats.ramFree.toFixed(1), top: 'chrome|312.4|1840;steam|48.1|620;cs2|12.0|2400' };
}
const demoAPI = {
  isElectron: false,
  minimize() {}, maximize() {}, close() {},
  async applyTweak(id) { await wait(450 + Math.random() * 450); demoState.enabled[id] = true; demoSave(); return { ok: true, output: `[СИМУЛЯЦИЯ] Применён твик «${TWEAK_BY_ID[id]?.title || id}»` }; },
  async revertTweak(id) { await wait(350 + Math.random() * 400); demoState.enabled[id] = false; demoSave(); return { ok: true, output: `[СИМУЛЯЦИЯ] Откачён твик «${TWEAK_BY_ID[id]?.title || id}»` }; },
  async getTweakStates() { return { ...demoState.enabled }; },
  async getStats() { await wait(120); return demoTickStats(); },
  async getSystemInfo() {
    await wait(150);
    return { os: 'Windows 11 Pro 23H2 (веб-превью)', build: '22631', cpu: 'Intel Core i7-13700K', cores: 24, ramGB: 16, gpu: 'NVIDIA GeForce RTX 4070', user: 'Gamer', isAdmin: false, diskFreeGB: 184.2, diskTotalGB: 931.5 };
  },
  async createRestorePoint() { await wait(1600); return { ok: true, output: '[СИМУЛЯЦИЯ] Точка восстановления «BOOST PRO backup» создана' }; },
  async backupRegistry() { await wait(1100); return { ok: true, output: '[СИМУЛЯЦИЯ] Реестр экспортирован', dir: 'C:\\Users\\Gamer\\Documents\\NOVA-FPS-Backups\\2026-preview' }; },
  async cleanRam() { await wait(100); return { ok: false, output: '[СИМУЛЯЦИЯ] Принудительная очистка RAM отключена: она может вызвать микрофризы.' }; },
  async cleanTemp() { await wait(300); return { ok: true, output: '[СИМУЛЯЦИЯ] Веб-превью: реальная очистка не выполняется.' }; },
  async listServices() { await wait(300); return demoState.services.map(s => ({ ...s })); },
  async setService(name, mode) { await wait(200); return { ok: false, output: 'Веб-превью не меняет службы Windows. Запустите BOOST PRO для Windows.' }; },
  async detectGames() {
    await wait(400);
    const games = [{ name: 'Counter-Strike 2', pid: 13337, exe: 'cs2.exe', path: 'C:\\Steam\\steamapps\\common\\Counter-Strike Global Offensive\\game\\bin\\win64\\cs2.exe' }];
    for (const g of demoState.customGames) games.push({ name: g, pid: 4242, exe: g.toLowerCase(), path: 'C:\\Games\\' + g });
    return games;
  },
  async boostGame(pid) { await wait(100); return { ok: false, output: `[СИМУЛЯЦИЯ] Приоритет процесса ${pid} не изменён в веб-превью.` }; },
  async addGameExe() { return { ok: false, canceled: true }; },
  async getConfig() { return { ...demoState.config }; },
  async setConfig(patch) { demoState.config = { ...demoState.config, ...patch }; demoSave(); return { ...demoState.config }; },
  async openFolder() {},
  onLog() {}, onGames() {},
};
const API = window.optimizerAPI || demoAPI;

/* ============================================================ App state */
const savedUI = JSON.parse(localStorage.getItem('nova-ui') || '{}');
const state = {
  page: 'dashboard',
  search: '',
  enabled: IS_ELECTRON ? {} : { ...demoState.enabled },
  appliedAt: savedUI.appliedAt || {},
  accent: savedUI.accent || 'purple',
  config: { autoGameMode: true, autoBoost: true, standbyAutoClean: false, standbyIntervalMin: 5, gameExes: [] },
  services: null,
  games: [],
  sysInfo: null,
  stats: null,
  busyTweaks: new Set(),
  lastBackupDir: '',
};
function persistUI() {
  localStorage.setItem('nova-ui', JSON.stringify({ appliedAt: state.appliedAt, accent: state.accent }));
  if (!IS_ELECTRON) { demoState.enabled = { ...state.enabled }; demoSave(); }
}

const CATEGORIES = {
  power:    { icon: '⚡',  title: 'Питание и CPU',        desc: 'Параметры питания и процессора временно заблокированы до аудита точного отката.' },
  gpu:      { icon: '🎮',  title: 'GPU и Дисплей',        desc: 'Доступны только отдельные пользовательские параметры Game Mode и Game Bar. Драйверные и системные твики заблокированы.' },
  network:  { icon: '🌐',  title: 'Сеть и Пинг',          desc: 'Сетевые изменения заблокированы до аудита. Настройка DNS/TCP не гарантирует снижения игрового ping.' },
  system:   { icon: '⚙️', title: 'Система Windows',      desc: 'Мышь без акселерации, телеметрия, таймер, визуальные эффекты и прочий мусор, который мешает играм.' },
  services: { icon: '🧩',  title: 'Службы Windows',       desc: 'Изменение служб временно заблокировано до реализации точного сохранения их типа запуска и состояния.' },
  ram:      { icon: '💾',  title: 'RAM и Очистка',        desc: 'Принудительная очистка Standby и рабочих наборов отключена: она может вызывать микрофризы.' },
};
const STATIC_PAGES = [
  { id: 'dashboard', icon: '📊', title: 'Дашборд' },
  { id: 'gaming',    icon: '🚀', title: 'Игровой режим' },
  { id: 'all',       icon: '🗂️', title: 'Все твики' },
  { id: 'backup',    icon: '↩️', title: 'Откат и бэкап' },
];
const NAV_ORDER = ['dashboard', 'power', 'gpu', 'network', 'system', 'services', 'ram', 'gaming', 'all', 'backup'];

/* ============================================================ Helpers */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const timeNow = () => new Date().toLocaleTimeString('ru-RU', { hour12: false });

function log(msg, type = '') {
  const box = $('#log-lines');
  if (!box) return;
  const line = document.createElement('div');
  line.innerHTML = `<span class="t">[${timeNow()}]</span> <span class="${type}">${esc(msg)}</span>`;
  box.appendChild(line);
  while (box.children.length > 140) box.firstChild.remove();
  const body = $('.log-body'); if (body) body.scrollTop = body.scrollHeight;
  const bar = $('.logbar'); if (bar && !bar.classList.contains('open')) { /* keep closed */ }
}

let latestUpdate = null;
let updateBusy = false;
function setUpdateButton(label, available = false, disabled = false) {
  const button = $('#update-btn');
  if (!button) return;
  button.textContent = label;
  button.classList.toggle('available', available);
  button.disabled = disabled;
}
async function checkForUpdates(showCurrent = true) {
  if (!IS_ELECTRON || updateBusy) return;
  updateBusy = true;
  setUpdateButton('Проверка…', false, true);
  try {
    const result = await API.checkForUpdates();
    if (!result?.ok) {
      toast('Не удалось проверить обновления', result?.message || 'Проверьте подключение к интернету.', 'err');
      setUpdateButton('↻ Обновления');
      return;
    }
    if (result.portable) {
      toast('Portable-версия', result.message || 'Для автообновления установите версию Setup.', 'warn');
      setUpdateButton('↻ Обновления');
      return;
    }
    if (result.available) {
      latestUpdate = result;
      setUpdateButton('Обновить до ' + result.latestVersion, true);
      const notes = esc(result.notes || 'Описание изменений не опубликовано.').replace(/\r?\n/g, '<br>');
      const ok = await confirmModal(
        'Доступно обновление BOOST PRO ' + esc(result.latestVersion),
        '<p>Текущая версия: <b>' + esc(result.currentVersion) + '</b><br>Новая версия: <b>' + esc(result.latestVersion) + '</b></p><p style="margin-top:12px">' + notes + '</p><p style="margin-top:12px;color:var(--muted)">Настройки, профили и снимки отката хранятся отдельно от файлов программы и не должны затрагиваться обновлением.</p>',
        'Скачать и установить'
      );
      if (ok) await installAvailableUpdate();
    } else {
      latestUpdate = null;
      setUpdateButton('✓ Актуальная версия');
      if (showCurrent) toast('Обновлений нет', 'Установлена последняя версия BOOST PRO ' + (result.currentVersion || ''));
      setTimeout(() => setUpdateButton('↻ Обновления'), 5000);
    }
  } catch (error) {
    toast('Ошибка обновления', error.message || 'Не удалось проверить обновления.', 'err');
    setUpdateButton('↻ Обновления');
  } finally {
    updateBusy = false;
    const b = $('#update-btn');
    if (b) b.disabled = false;
  }
}
async function installAvailableUpdate() {
  if (!IS_ELECTRON || updateBusy) return;
  updateBusy = true;
  setUpdateButton('Скачивание…', true, true);
  log('Загрузка обновления BOOST PRO…');
  try {
    const result = await API.installUpdate();
    if (result?.ok) {
      toast('Обновление подготовлено', result.message || 'Запускается установщик.');
      log(result.message || 'Установщик запущен.', 'ok');
    } else {
      toast('Не удалось установить обновление', result?.message || 'Проверьте журнал.', 'err');
      setUpdateButton('↻ Обновления');
    }
  } catch (error) {
    toast('Ошибка установки', error.message || 'Не удалось установить обновление.', 'err');
    setUpdateButton('↻ Обновления');
  } finally {
    updateBusy = false;
    const b = $('#update-btn');
    if (b) b.disabled = false;
  }
}

function toast(title, text = '', kind = 'ok') {
  const wrap = $('#toasts');
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.innerHTML = `<b>${esc(title)}</b>${text ? `<span>${esc(text)}</span>` : ''}`;
  wrap.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateX(20px)'; el.style.transition = '.3s'; setTimeout(() => el.remove(), 320); }, 4200);
}
function enabledCount() { return Object.values(state.enabled).filter(Boolean).length; }
function score() {
  const got = READY_TWEAKS.filter(t => state.enabled[t.id]).reduce((s, t) => s + (t.weight || 5), 0);
  return Math.round(got / TOTAL_WEIGHT * 100);
}
function riskTag(r) {
  return r === 'advanced' ? '<span class="tag advanced">ПРОДВИНУТЫЙ</span>'
    : r === 'medium' ? '<span class="tag medium">СРЕДНИЙ РИСК</span>'
    : '<span class="tag safe">БЕЗОПАСНО</span>';
}

let confirmResolve = null;
function confirmModal(title, text, okText = 'Продолжить', danger = false) {
  return new Promise((resolve) => {
    confirmResolve = resolve;
    $('#modal-root').innerHTML = `
      <div class="modal-bg" id="confirm-bg">
        <div class="modal" style="width:min(480px,92vw)">
          <h2>${esc(title)}</h2><p>${text}</p>
          <div class="actions">
            <button class="btn ghost" id="confirm-no">Отмена</button>
            <button class="btn ${danger ? 'danger' : 'primary'}" id="confirm-yes">${esc(okText)}</button>
          </div>
        </div>
      </div>`;
    $('#confirm-no').onclick = () => { closeConfirm(false); };
    $('#confirm-yes').onclick = () => { closeConfirm(true); };
    $('#confirm-bg').onclick = (e) => { if (e.target.id === 'confirm-bg') closeConfirm(false); };
  });
}
function closeConfirm(v) { $('#modal-root').innerHTML = ''; if (confirmResolve) { confirmResolve(v); confirmResolve = null; } }

/* ============================================================ Core tweak engine */
async function applyCore(id, on) {
  const tweak = TWEAK_BY_ID[id];
  if (!tweak) return { ok: false, output: 'Не найден твик ' + id };
  state.busyTweaks.add(id); refreshSwitch(id);
  log(on ? `Применение: ${tweak.title} …` : `Откат: ${tweak.title} …`);
  try {
    let r;
    if (Array.isArray(tweak.serviceNames) && tweak.serviceNames.length) {
      const changed = [];
      if (on) {
        for (const name of tweak.serviceNames) {
          const result = await API.setService(name, 'disabled');
          if (!result?.ok) {
            const rollback = [];
            for (const done of changed.reverse()) {
              const restored = await API.setService(done, 'restore');
              if (!restored?.ok) rollback.push(done);
            }
            r = { ok: false, output: `Не удалось отключить службу ${name}. ${result?.output || ''}${rollback.length ? ' Не удалось автоматически восстановить: ' + rollback.join(', ') : ' Предыдущие изменения отменены.'}` };
            break;
          }
          changed.push(name);
        }
        if (!r) r = { ok: true, output: 'Службы отключены; исходные типы запуска и состояния сохранены.' };
      } else {
        const errors = [];
        for (const name of tweak.serviceNames) {
          const result = await API.setService(name, 'restore');
          if (!result?.ok) errors.push(`${name}: ${result?.output || 'ошибка отката'}`);
        }
        r = errors.length ? { ok: false, output: 'Не все службы восстановлены. Повторите откат: ' + errors.join(' | ') } : { ok: true, output: 'Исходные типы запуска и состояния служб восстановлены.' };
      }
    } else {
      r = on ? await API.applyTweak(id) : await API.revertTweak(id);
    }
    if (r && r.ok) {
      state.enabled[id] = on;
      state.appliedAt[id] = new Date().toLocaleString('ru-RU');
      persistUI();
      log(`✓ ${tweak.title} — ${r.output || (on ? 'включён' : 'отключён')}`, 'ok');
      if (id === 'standby-auto-clean') { state.config.standbyAutoClean = on; await API.setConfig({ standbyAutoClean: on }); }
    } else {
      log(`✗ ${tweak.title}: ${r?.output || 'ошибка'}`, 'err');
    }
    return r || { ok: false, output: 'Нет ответа' };
  } catch (e) {
    log(`✗ ${tweak.title}: ${e.message}`, 'err');
    return { ok: false, output: e.message };
  } finally {
    state.busyTweaks.delete(id); refreshSwitch(id); updateScoreUI(); updateBadges();
  }
}
function refreshSwitch(id) {
  const tweak = TWEAK_BY_ID[id];
  $$(`[data-toggle="${id}"]`).forEach(sw => {
    sw.classList.toggle('on', !!state.enabled[id]);
    sw.classList.toggle('busy', state.busyTweaks.has(id));
  });
  $$(`[data-tweak-card="${id}"]`).forEach(card => {
    card.classList.toggle('on', !!state.enabled[id]);
    const at = card.querySelector('.applied-at');
    if (at) at.textContent = state.enabled[id] ? (state.appliedAt[id] ? 'Применён: ' + state.appliedAt[id] : 'Активен') : '';
  });
  void tweak;
}
async function toggleTweak(id) {
  const t = TWEAK_BY_ID[id];
  if (!t) return;
  const next = !state.enabled[id];
  if (next && t.status !== 'ready') { toast('Твик временно заблокирован', t.statusReason || 'Точный откат ещё не реализован.', 'warn'); return; }
  if (next && ['medium','advanced'].includes(t.risk)) {
    const ok = await confirmModal('Продвинутый твик', `«${esc(t.title)}» меняет системные параметры с потенциальными побочными эффектами. Создайте точку восстановления и применяйте только при необходимости.`, 'Включить всё равно', true);
    if (!ok) return;
  }
  const r = await applyCore(id, next);
  if (r.ok) toast(next ? 'Твик включён' : 'Твик отключён', t.title);
  else toast('Не удалось применить', r.output || 'Проверьте права доступа; для этой операции администратор не требуется', 'err');
}

/* Profile apply modal with live progress */
async function runProfile(profileId) {
  const profile = tweaksData.profiles[profileId];
  if (!profile) return;
  const list = profile.tweaks.map(id => TWEAK_BY_ID[id]).filter(t => t && t.status === 'ready');
  if (!list.length) { toast('Профиль недоступен', 'Нет твиков, прошедших аудит точного отката.', 'warn'); return; }
  const ok = await confirmModal('Применить профиль', `«${esc(profile.name)}»: ${list.length} проверяемых пользовательских настроек. Для каждого твика отдельно сохраняется исходное состояние; при ошибке выполняется немедленный откат.`, 'Применить профиль', true);
  if (!ok) return;
  $('#modal-root').innerHTML = `
    <div class="modal-bg"><div class="modal">
      <h2>Профиль «${esc(profile.name)}»</h2>
      <p>${esc(profile.desc)} Каждый твик сохраняет индивидуальный снимок исходных параметров.</p>
      <div class="apply-list">${list.map(t => `<div class="row" id="prow-${t.id}"><span class="st">${state.enabled[t.id] ? '✓' : '·'}</span><span style="flex:1">${esc(t.title)}</span><span style="color:var(--muted2);font-size:11px">реестр HKCU</span></div>`).join('')}</div>
      <div class="actions"><button class="btn ghost" id="profile-cancel">Закрыть</button><button class="btn primary" id="profile-start">Начать</button></div>
    </div></div>`;
  const close = () => { $('#modal-root').innerHTML = ''; renderPage(); };
  $('#profile-cancel').onclick = close;
  $('#profile-start').onclick = async (e) => {
    e.target.disabled = true; $('#profile-cancel').disabled = true;
    let done = 0, failed = 0;
    for (const t of list) {
      const row = $(`#prow-${t.id} .st`);
      if (state.enabled[t.id]) { if (row) row.textContent = '✓'; continue; }
      if (row) row.innerHTML = '<span class="spin"></span>';
      const r = await applyCore(t.id, true);
      if (row) row.innerHTML = r.ok ? '<span style="color:#6ee7b7">✓</span>' : '<span style="color:#fb4d6d">✗</span>';
      r.ok ? done++ : failed++;
    }
    log(`Профиль ${profile.name}: применено ${done}, ошибок ${failed}`, failed ? 'warn' : 'ok');
    toast(`Профиль ${profile.name}`, `Успешно: ${done}; ошибок: ${failed}`, failed ? 'warn' : 'ok');
    e.target.textContent = 'Готово'; e.target.disabled = false; e.target.onclick = close;
    const cancel = $('#profile-cancel'); if (cancel) { cancel.textContent = 'Закрыть'; cancel.disabled = false; }
  };
}

async function revertAll() {
  const ids = Object.keys(state.enabled).filter(k => state.enabled[k] && TWEAK_BY_ID[k]?.status === 'ready');
  if (!ids.length) { toast('Откатывать нечего', 'Нет активных твиков', 'warn'); return; }
  const ok = await confirmModal('Откатить всё?', `Будут восстановлены исходные значения ${ids.length} активных твиков, включая службы, управляемые BOOST PRO. Сетевые настройки не изменяются.`, 'Откатить всё', true);
  if (!ok) return;
  $('#modal-root').innerHTML = `<div class="modal-bg"><div class="modal"><h2>Откат всех твиков…</h2><div class="apply-list">${ids.map(id => `<div class="row" id="rrow-${id}"><span class="st">·</span><span>${esc(TWEAK_BY_ID[id]?.title || id)}</span></div>`).join('')}</div><div class="actions"><button class="btn primary hidden" id="revert-close">Закрыть</button></div></div></div>`;
  let failed = 0;
  for (const id of ids) {
    const st = $(`#rrow-${id} .st`); if (st) st.innerHTML = '<span class="spin"></span>';
    const r = await applyCore(id, false);
    if (!r.ok) failed++;
    if (st) st.innerHTML = r.ok ? '<span style="color:#6ee7b7">✓</span>' : '<span style="color:#fb4d6d">✗</span>';
  }
  log(failed ? `Откат завершён с ошибками: ${ids.length - failed} успешно, ${failed} не восстановлено` : `Исходные значения ${ids.length} твиков восстановлены`, failed ? 'warn' : 'ok');
  const btn = $('#revert-close');
  if (btn) { btn.classList.remove('hidden'); btn.onclick = () => { $('#modal-root').innerHTML = ''; renderPage(); }; }
  else { $('#modal-root').innerHTML = ''; renderPage(); }
}

/* ============================================================ Rendering */
function navItem(id, icon, title, cnt) {
  return `<button class="nav-item ${state.page === id ? 'active' : ''}" data-nav="${id}"><span class="ico">${icon}</span>${title}${cnt !== undefined ? `<span class="cnt" data-badge="${id}">${cnt}</span>` : ''}</button>`;
}
function buildShell() {
  document.body.dataset.accent = state.accent;
  document.body.classList.toggle('web', !IS_ELECTRON);
  $('#app').innerHTML = `
  <div class="titlebar">
    <div class="tb-logo"><span class="bolt">⚡</span><span>BOOST PRO<small>OPTIMIZER · WINDOWS</small></span></div>
    <div class="tb-spacer"></div>
    ${IS_ELECTRON ? `<span class="tb-badge" id="admin-badge">ПРОВЕРКА ПРАВ…</span><button class="tb-update" id="update-btn" title="Проверить обновления">↻ Обновления</button>` : `<span class="tb-badge demo">ВЕБ-ПРЕВЬЮ</span>`}
    <span class="tb-badge pro" id="pro-badge" style="cursor:pointer" title="Активация PRO">★ PRO</span>
    <div class="winbtns" id="winbtns">
      <button class="winbtn" id="wb-min" title="Свернуть">—</button>
      <button class="winbtn" id="wb-max" title="Развернуть">▢</button>
      <button class="winbtn close" id="wb-close" title="Закрыть">✕</button>
    </div>
  </div>
  <div class="shell">
    <aside class="sidebar">
      <div class="nav-label">ГЛАВНОЕ</div>
      ${navItem('dashboard', '📊', 'Дашборд')}
      ${navItem('gaming', '🚀', 'Игровой режим')}
      <div class="nav-label">ОПТИМИЗАЦИЯ</div>
      ${Object.entries(CATEGORIES).map(([id, c]) => navItem(id, c.icon, c.title, TWEAKS.filter(t => t.category === id && state.enabled[t.id]).length)).join('')}
      <div class="nav-label">СИСТЕМА</div>
      ${navItem('all', '🗂️', 'Все твики')}
      ${navItem('backup', '↩️', 'Откат и бэкап')}
      <div class="side-card">
        <h4 id="side-sys-title">Ваш ПК</h4>
        <p id="side-sys">Загрузка информации о системе…</p>
      </div>
      <div class="side-card" style="margin-top:12px">
        <h4>Применённые настройки</h4>
        <div class="bar" style="margin-top:8px"><i id="side-score-bar" style="width:0%"></i></div>
        <p style="margin-top:8px"><b id="side-score" style="color:#fff;font-size:15px">0%</b> · <span id="side-score-cnt">0/${READY_TWEAKS.length}</span> проверенных твиков активно</p>
      </div>
    </aside>
    <main class="main">
      <div class="page-scroll" id="page"></div>
      <div class="logbar open" id="logbar">
        <div class="log-head" id="log-head"><b>ЖИВОЙ ЛОГ</b><span style="font-size:11px;color:var(--muted2)">${IS_ELECTRON ? 'команды выполняются через PowerShell; системные операции требуют прав администратора' : 'веб-превью: команды имитируются, в .exe будут выполняться реально'}</span><span style="flex:1"></span><span class="chev">▾</span></div>
        <div class="log-body"><div class="log-lines" id="log-lines"></div></div>
      </div>
    </main>
  </div>
  <div class="toasts" id="toasts"></div>
  <div id="modal-root"></div>`;

  $('#wb-min').onclick = () => IS_ELECTRON ? API.minimize() : toast('Web-превью', 'В .exe версии окно сворачивается как обычно');
  $('#wb-max').onclick = () => IS_ELECTRON ? API.maximize() : toast('Web-превью', 'В .exe версии окно разворачивается');
  $('#wb-close').onclick = () => IS_ELECTRON ? API.close() : toast('Web-превью', 'В .exe версии приложение закрывается');
  $('#pro-badge').onclick = openLicenseModal;
  if (IS_ELECTRON) $('#update-btn').onclick = () => latestUpdate ? installAvailableUpdate() : checkForUpdates(true);
  $('#log-head').onclick = (e) => { if (!e.target.closest('button')) $('#logbar').classList.toggle('open'); };
  $$('[data-nav]').forEach(b => b.onclick = () => { state.page = b.dataset.nav; state._gamesLoaded = false; if (b.dataset.nav !== 'all') { state.search = ''; const s = $('#global-search'); if (s) s.value = ''; } renderPage(); });
}
function updateBadges() {
  $$('[data-badge]').forEach(el => {
    const cat = el.dataset.badge;
    el.textContent = TWEAKS.filter(t => t.category === cat && state.enabled[t.id]).length;
  });
  const bar = $('#side-score-bar'), txt = $('#side-score'), cnt = $('#side-score-cnt');
  const sc = score();
  if (bar) bar.style.width = sc + '%';
  if (txt) txt.textContent = sc + '%';
  if (cnt) cnt.textContent = `${enabledCount()}/${TWEAKS.length}`;
}
function updateScoreUI() {
  updateBadges();
  const sc = score();
  const circle = $('#score-circle'), num = $('#score-num');
  if (circle) circle.style.strokeDashoffset = (314.16 * (1 - sc / 100)).toFixed(1);
  if (num) num.textContent = sc;
  const gain = $('#score-gain'); if (gain) gain.textContent = `+${sc}% к отзывчивости системы`;
}
function topbarHTML(title, sub) {
  return `<div class="topbar">
    <div><h1>${title}</h1><div class="sub">${sub}</div></div>
    <div class="searchbox"><input id="global-search" placeholder="Поиск твиков… (мышь, DNS, служба)" value="${esc(state.search)}"></div>
    <button class="btn primary" data-action="ultra">⚡ ULTRA GAMING — в 1 клик</button>
  </div>`;
}
function bindSearch() {
  const input = $('#global-search');
  if (!input) return;
  input.addEventListener('input', () => {
    state.search = input.value.trim().toLowerCase();
    if (state.page !== 'all') state.page = 'all';
    renderPage(true);
    const ni = $('#global-search'); if (ni) { ni.focus(); ni.setSelectionRange(ni.value.length, ni.value.length); }
  });
}
function tweakCard(t) {
  const on = !!state.enabled[t.id];
  const ready = t.status === 'ready';
  const control = ready
    ? `<button class="switch ${on ? 'on' : ''} ${state.busyTweaks.has(t.id) ? 'busy' : ''}" data-toggle="${t.id}" title="${on ? 'Восстановить исходные настройки' : 'Применить настройку'}" aria-label="${on ? 'Откатить ' : 'Включить '}${esc(t.title)}"></button>`
    : `<span class="tag advanced" title="${esc(t.statusReason || 'Твик ещё не прошёл аудит')}">НЕДОСТУПНО</span>`;
  return `<div class="tweak ${on ? 'on' : ''}" data-tweak-card="${t.id}">
    <div class="trow"><h4>${esc(t.title)}</h4>${control}</div>
    <p class="desc">${esc(t.desc)}${ready ? '' : `<br><b>Причина блокировки:</b> ${esc(t.statusReason || 'Требуется технический аудит.')}`}</p>
    <div class="meta">${riskTag(t.risk)}<span class="tag ${ready ? 'live' : 'advanced'}">${ready ? 'ПРОВЕРЯЕТСЯ ПРИ ПРИМЕНЕНИИ' : 'ЗАБЛОКИРОВАНО ДО АУДИТА'}</span><span class="tag">+${t.weight || 5} очков</span><span class="applied-at">${on && state.appliedAt[t.id] ? 'Применён: ' + state.appliedAt[t.id] : ''}</span></div>
  </div>`;
}
function tweakGrid(list) {
  if (!list.length) return `<div class="empty"><div class="big">🔍</div>Ничего не найдено. Попробуйте другой запрос.</div>`;
  return `<div class="tweak-grid">${list.map(tweakCard).join('')}</div>`;
}
function filterTweaks(list) {
  if (!state.search) return list;
  const q = state.search;
  return list.filter(t => (t.title + ' ' + t.desc + ' ' + t.id).toLowerCase().includes(q));
}

/* ---------- Pages ---------- */
function pageDashboard() {
  const profiles = Object.entries(tweaksData.profiles);
  return `
  ${!IS_ELECTRON ? `<div class="banner"><span style="font-size:18px">👋</span><span><b>Это веб-превью интерфейса.</b> Веб-превью показывает только интерфейс. В текущей Windows-версии доступны лишь отмеченные твики с индивидуальным точным откатом; остальные заблокированы до завершения аудита.</span></div>` : ''}
  ${topbarHTML('BOOST PRO', 'Проверяемые настройки Windows с индивидуальным сохранением и точным откатом.')}
  <div class="grid g-stats">
    <div class="card stat-card"><div class="lab">ПРОЦЕССОР <span class="pulse-dot"></span></div><div class="val"><span data-stat="cpu">–</span><small>%</small></div><div class="bar"><i data-bar="cpu" style="width:0%"></i></div><div class="foot" data-stat="cpuName">Загрузка CPU в реальном времени</div></div>
    <div class="card stat-card"><div class="lab">ВИДЕОКАРТА <span class="pulse-dot"></span></div><div class="val"><span data-stat="gpu">–</span><small>%</small></div><div class="bar"><i data-bar="gpu" style="width:0%"></i></div><div class="foot" data-stat="gpuName">GPU</div></div>
    <div class="card stat-card"><div class="lab">ОПЕРАТИВНАЯ ПАМЯТЬ</div><div class="val"><span data-stat="ramUsed">–</span><small> / <span data-stat="ramTotal">–</span> ГБ</small></div><div class="bar"><i data-bar="ram" style="width:0%"></i></div><div class="foot">Свободно: <span data-stat="ramFree">–</span> ГБ</div></div>
    <div class="card stat-card"><div class="lab">СИСТЕМА</div><div class="val" style="font-size:19px;padding-top:8px" id="dash-os">…</div><div class="foot" id="dash-uptime">Аптайм: –</div><div class="foot" id="dash-admin">${IS_ELECTRON ? 'Проверка прав администратора…' : 'Режим симуляции (превью)'}</div></div>
  </div>
  <div class="grid g-main">
    <div class="card"><div style="display:flex;align-items:center;gap:14px"><h3>Монитор в реальном времени</h3><span style="flex:1"></span><div class="chart-legend"><span><i style="background:var(--accent)"></i>CPU</span><span><i style="background:var(--accent2)"></i>GPU</span><span><i style="background:var(--accent3)"></i>RAM</span></div><span class="pulse-dot"></span></div>
      <canvas id="chart" class="chart"></canvas><div class="hint">Опрос системы каждую секунду: CPU (счётчики Windows), GPU (nvidia-smi / WMI), RAM (Win32_OperatingSystem).</div></div>
    <div class="card"><h3>Применённые настройки</h3><p class="hint">Доля доступных настроек, включённых в приложении. Это не показатель FPS или input lag.</p>
      <div class="score-wrap" style="margin-top:14px">
        <div class="ring"><svg width="118" height="118"><circle cx="59" cy="59" r="50" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="10"/><circle id="score-circle" cx="59" cy="59" r="50" fill="none" stroke="url(#grad)" stroke-width="10" stroke-linecap="round" stroke-dasharray="314.16" stroke-dashoffset="314.16" style="transition:stroke-dashoffset .8s cubic-bezier(.2,.8,.2,1)"/><defs><linearGradient id="grad" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" style="stop-color:var(--accent)"/><stop offset="100%" style="stop-color:var(--accent2)"/></linearGradient></defs></svg><div class="num"><div><b id="score-num">0</b><br><span>ИЗ 100</span></div></div></div>
        <div><b id="score-gain" style="font-size:15px">Начните с профиля ULTRA</b><p class="hint" id="score-cnt2">${enabledCount()} из ${READY_TWEAKS.length} проверенных твиков активно</p><button class="btn primary sm" data-action="ultra" style="margin-top:10px">⚡ Применить всё</button></div>
      </div></div>
  </div>
  <div class="section-title">ПРОФИЛИ ОПТИМИЗАЦИИ</div>
  <div class="profile-cards">
    ${profiles.map(([id, p]) => `<button class="card profile-card ${id === 'ultra' ? 'hot' : ''}" data-profile="${id}"><div class="pname">${id === 'ultra' ? '⚡' : id === 'competitive' ? '🎯' : id === 'balanced' ? '⚖️' : '💻'} ${esc(p.name)}</div><div class="pcnt">${p.tweaks.length} ТВИКОВ · В 1 КЛИК</div><p class="hint" style="margin-top:7px">${esc(p.desc)}</p></button>`).join('')}
  </div>
  <div class="section-title">БЫСТРЫЕ ДЕЙСТВИЯ</div>
  <div class="grid g-quick">
    <button class="quick-btn" data-action="restore"><div class="qi">🛟</div><b>Точка восстановления Windows</b><span>Требует администратора. Без него доступны пользовательский бэкап HKCU и индивидуальные снимки отката.</span></button>
    <button class="quick-btn" data-action="clean-ram"><div class="qi">🧹</div><b>Очистка RAM отключена</b><span>Принудительная очистка может вызвать микрофризы; функция недоступна в BOOST PRO.</span></button>
    <button class="quick-btn" data-action="clean-temp"><div class="qi">🗑️</div><b>Очистка пользовательской TEMP</b><span>Только файлы пользовательской TEMP старше 7 дней. Кэш шейдеров, DNS и системные папки не затрагиваются.</span></button>
    <button class="quick-btn" data-action="revert-all"><div class="qi">↩️</div><b>Откатить всё</b><span>Вернуть Windows к стандартным настройкам одним нажатием.</span></button>
  </div>`;
}

function pageCategory(catId) {
  const c = CATEGORIES[catId];
  const list = filterTweaks(TWEAKS.filter(t => t.category === catId));
  return `${topbarHTML(c.title, c.desc)}${tweakGrid(list)}`;
}
function pageAll() {
  const list = filterTweaks(TWEAKS);
  return `${topbarHTML('Все <span>твики</span>', `${TWEAKS.length} настроек в каталоге. Переключатели доступны только для функций, прошедших проверку применения и точного отката.`)}${tweakGrid(list)}`;
}
function pageServices() {
  const rows = state.services === null
    ? `<div class="empty"><span class="spin"></span>&nbsp; Чтение служб Windows…</div>`
    : state.services.map(s => {
        const disabled = s.StartType === 'Disabled';
        const running = s.Status === 'Running';
        const automatic = ['Auto', 'Automatic'].includes(s.StartType);
        const startPill = disabled ? '<span class="pill dis">ОТКЛЮЧЕНА</span>' : automatic ? '<span class="pill auto">АВТО</span>' : '<span class="pill man">ВРУЧНУЮ</span>';
        return `<tr><td><b>${esc(s.Name)}</b><div style="color:var(--muted);font-size:11.5px">${esc(s.Display || '')}</div></td>
        <td>${running ? '<span class="pill run">● РАБОТАЕТ</span>' : '<span class="pill stop">ОСТАНОВЛЕНА</span>'}</td><td>${startPill}</td>
        <td style="text-align:right;white-space:nowrap">${disabled ? `<button class="btn sm" data-svc-enable="${esc(s.Name)}">Включить (авто)</button>` : `<button class="btn sm danger" data-svc-disable="${esc(s.Name)}">Отключить</button>`} ${s.HasSnapshot ? `<button class="btn sm" data-svc-restore="${esc(s.Name)}">Вернуть исходное</button>` : ''}</td></tr>`;
      }).join('');
  return `${topbarHTML('Службы <span>Windows</span>', 'Живой список служб Windows. Изменения запрашивают UAC и требуют учётную запись администратора. Перед изменением сохраняются исходный тип запуска, состояние и DelayedAutoStart; для каждой изменённой службы доступно восстановление.')}
  <div class="card" style="padding:6px 10px"><table><thead><tr><th>СЛУЖБА</th><th>СОСТОЯНИЕ</th><th>ЗАПУСК</th><th style="text-align:right">ДЕЙСТВИЕ</th></tr></thead><tbody>${rows}</tbody></table></div>
  <p class="hint" style="margin-top:12px;color:var(--muted);font-size:12px;line-height:1.6">В карточках раздела «Службы Windows» (слева в меню) те же действия доступны быстрыми переключателями наравне с остальными твиками.</p>`;
}
function pageRam() {
  return `${topbarHTML('RAM и <span>Очистка</span>', 'Windows самостоятельно управляет Standby Memory. Принудительное вытеснение рабочих наборов и удаление кэша шейдеров не используются.')}
  <div class="grid" style="grid-template-columns:1fr">
    <div class="card"><h3>Оперативная память</h3><p class="hint">Занято <b style="color:#fff"><span data-stat="ramUsed">–</span> ГБ</b> из <span data-stat="ramTotal">–</span> ГБ · свободно <span data-stat="ramFree">–</span> ГБ</p>
      <div class="bar" style="height:12px;margin:16px 0"><i data-bar="ram" style="width:0%"></i></div>
      <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn" data-action="clean-ram" disabled title="Принудительная очистка памяти отключена">Очистка RAM отключена</button><button class="btn" data-action="clean-temp">🗑️ Временные файлы</button></div>
      <p class="hint" style="margin-top:12px">Память очищается автоматически самой Windows. Это предотвращает лишнюю повторную загрузку данных и возможные микрофризы.</p></div>
  </div>`;
}
function pageGaming() {
  const cfg = state.config;
  const gamesHtml = state.games.length
    ? state.games.map(g => `<div class="game-chip"><span class="gicon">🎮</span><span style="flex:1"><b>${esc(g.name)}</b><div style="color:var(--muted);font-size:11.5px">${esc(g.exe || '')} · PID ${esc(g.pid)} · ${esc(g.path || '')}</div></span><button class="btn sm primary" data-action="boost" data-pid="${esc(g.pid)}">⚡ AboveNormal</button></div>`).join('')
    : `<div class="empty"><div class="big">🎮</div>Игры не обнаружены. Запустите игру и нажмите «Сканировать», либо добавьте свой .exe ниже.</div>`;
  return `${topbarHTML('Игровой <span>режим</span>', 'Автодетект запущенных игр: опциональный приоритет AboveNormal без изменения affinity CPU.')}
  <div class="card" style="margin-bottom:16px"><h3>Автоматика при запуске игры</h3>
    <div class="rowline"><div class="grow"><b>Следить за играми</b><p>Опрос процессов каждые 3 секунды (known games: CS2, Valorant, Fortnite, Apex, GTA V, Dota 2… + ваши .exe)</p></div><button class="switch ${cfg.autoGameMode ? 'on' : ''}" data-config-toggle="autoGameMode"></button></div>
    <div class="rowline"><div class="grow"><b>Авто-приоритет AboveNormal</b><p>При обнаружении игры установить приоритет AboveNormal; affinity CPU не меняется</p></div><button class="switch ${cfg.autoBoost ? 'on' : ''}" data-config-toggle="autoBoost"></button></div>
    <div class="rowline"><div class="grow"><b>Добавить свою игру</b><p>Укажите имя .exe файла игры — она попадёт в список автодетекта</p></div>
      <div style="display:flex;gap:8px"><input class="txt" style="width:210px" id="manual-exe" placeholder="например, MyGame.exe"><button class="btn sm" data-action="add-manual">Добавить</button><button class="btn sm" data-action="add-file">Выбрать .exe…</button></div></div>
  </div>
  <div style="display:flex;align-items:center;gap:12px;margin-bottom:12px"><div class="section-title" style="margin:0">ОБНАРУЖЕННЫЕ ИГРЫ</div><span class="pulse-dot"></span><span style="flex:1"></span><button class="btn sm primary" data-action="detect">⟳ Сканировать сейчас</button></div>
  <div style="display:flex;flex-direction:column;gap:10px">${gamesHtml}</div>`;
}
function pageBackup() {
  const si = state.sysInfo || {};
  return `${topbarHTML('Откат и <span>бэкап</span>', 'Безопасность прежде всего: точки восстановления, экспорт реестра и полный откат — всё в одном месте.')}
  <div class="grid" style="grid-template-columns:1fr 1fr;align-items:start">
    <div class="card"><h3>Система</h3>
      <div style="margin-top:8px">
        <div class="kv"><b>Windows</b><span>${esc(si.os || '—')} ${si.build ? '(build ' + esc(si.build) + ')' : ''}</span></div>
        <div class="kv"><b>Процессор</b><span>${esc(si.cpu || '—')}</span></div>
        <div class="kv"><b>Логических ядер</b><span>${esc(si.cores || '—')}</span></div>
        <div class="kv"><b>RAM</b><span>${esc(si.ramGB || '—')} ГБ</span></div>
        <div class="kv"><b>Видеокарта</b><span>${esc(si.gpu || '—')}</span></div>
        <div class="kv"><b>Диск C:</b><span>${esc(si.diskFreeGB ?? '—')} ГБ свободно из ${esc(si.diskTotalGB ?? '—')} ГБ</span></div>
        <div class="kv"><b>Права администратора</b><span>${si.isAdmin ? '✅ Есть (доступные операции работают с повышенными правами)' : IS_ELECTRON ? 'ℹ️ Пользовательский режим — доступно 7 проверенных настроек HKCU' : 'Симуляция превью'}</span></div>
      </div></div>
    <div class="card"><h3>Защита и откат</h3><p class="hint">Снимок Windows требует администратора. Экспорт сохраняет только пользовательские ветки HKCU и снимки точного отката.</p>
      <div style="display:flex;flex-direction:column;gap:10px;margin-top:14px">
        <button class="btn primary" data-action="restore">🛟 Создать точку восстановления</button>
        <button class="btn" data-action="backup-reg">💾 Экспорт реестра (бэкап твиков)</button>
        <button class="btn" data-action="open-backup" ${state.lastBackupDir ? '' : 'disabled'}>📂 Открыть папку бэкапов</button>
        <button class="btn" data-action="export-config">⬇️ Экспорт профиля (JSON)</button>
        <label class="btn" style="justify-content:center;cursor:pointer">⬆️ Импорт профиля (JSON)<input type="file" id="import-file" accept=".json" class="hidden"></label>
        <button class="btn danger" data-action="revert-all">↩️ Откатить все активные проверенные настройки</button>
      </div></div>
  </div>
  <div class="card" style="margin-top:16px"><h3>Цвет интерфейса</h3><p class="hint">Акцентная тема приложения</p>
    <div class="swatches" style="margin-top:12px">
      <button class="swatch ${state.accent === 'purple' ? 'sel' : ''}" data-accent-pick="purple" style="background:linear-gradient(135deg,#8b5cff,#22d3ee)"></button>
      <button class="swatch ${state.accent === 'cyan' ? 'sel' : ''}" data-accent-pick="cyan" style="background:linear-gradient(135deg,#06b6d4,#3b82f6)"></button>
      <button class="swatch ${state.accent === 'green' ? 'sel' : ''}" data-accent-pick="green" style="background:linear-gradient(135deg,#10b981,#a3e635)"></button>
      <button class="swatch ${state.accent === 'orange' ? 'sel' : ''}" data-accent-pick="orange" style="background:linear-gradient(135deg,#f97316,#fbbf24)"></button>
      <button class="swatch ${state.accent === 'pink' ? 'sel' : ''}" data-accent-pick="pink" style="background:linear-gradient(135deg,#ec4899,#a855f7)"></button>
    </div></div>`;
}

function renderPage(keepScroll = false) {
  $$('[data-nav]').forEach(b => b.classList.toggle('active', b.dataset.nav === state.page));
  const page = $('#page');
  const scrollTop = page.scrollTop;
  const map = {
    dashboard: pageDashboard, gaming: pageGaming, all: pageAll, backup: pageBackup, services: pageServices, ram: pageRam,
  };
  page.innerHTML = `<div class="fade-in">${(map[state.page] || (() => pageCategory(state.page)))()}</div>`;
  if (keepScroll) page.scrollTop = scrollTop;
  bindSearch();
  bindPageActions();
  updateScoreUI();
  if (state.page === 'dashboard') { drawChart(); updateStatsUI(state.stats, true); }
  if (state.page === 'services' && state.services === null) loadServices();
  if (state.page === 'gaming' && !state._gamesLoaded) { state._gamesLoaded = true; detectGamesUI(); }
  if (state.stats) updateStatsUI(state.stats, true);
}

function bindPageActions() {
  $$('[data-toggle]').forEach(el => el.onclick = () => toggleTweak(el.dataset.toggle));
  $$('[data-profile]').forEach(el => el.onclick = () => runProfile(el.dataset.profile));
  $$('[data-action]').forEach(el => el.onclick = () => handleAction(el.dataset.action, el));
  $$('[data-config-toggle]').forEach(el => el.onclick = async () => {
    const key = el.dataset.configToggle;
    const next = !state.config[key];
    state.config[key] = next;
    el.classList.toggle('on', next);
    await API.setConfig({ [key]: next });
    log(`Настройка ${key} = ${next}`, 'ok');
    toast('Настройка сохранена', `${key}: ${next ? 'ВКЛ' : 'ВЫКЛ'}`);
    if (key === 'autoGameMode' && next) detectGamesUI();
  });
  $$('[data-svc-disable]').forEach(el => el.onclick = () => setServiceUI(el.dataset.svcDisable, 'disabled'));
  $$('[data-svc-enable]').forEach(el => el.onclick = () => setServiceUI(el.dataset.svcEnable, 'auto'));
  $$('[data-svc-restore]').forEach(el => el.onclick = () => setServiceUI(el.dataset.svcRestore, 'restore'));
  $$('[data-accent-pick]').forEach(el => el.onclick = () => {
    state.accent = el.dataset.accentPick;
    document.body.dataset.accent = state.accent;
    persistUI(); renderPage(true);
    log('Акцентная тема: ' + state.accent);
  });
  const interval = $('#standby-interval');
  if (interval) interval.onchange = async () => {
    state.config.standbyIntervalMin = +interval.value;
    await API.setConfig({ standbyIntervalMin: +interval.value });
    toast('Интервал обновлён', `Авто-очистка RAM каждые ${interval.value} мин`);
    log(`Standby auto-clean interval = ${interval.value} min`, 'ok');
  };
  const imp = $('#import-file');
  if (imp) imp.onchange = importProfile;
}

async function handleAction(action, el) {
  const busy = (btn, label) => { const old = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<span class="spin"></span> ' + (label || ''); return () => { btn.disabled = false; btn.innerHTML = old; }; };
  if (action === 'ultra') return runProfile('ultra');
  if (action === 'restore') {
    const done = busy(el, 'Создаём точку…');
    const r = await API.createRestorePoint(); done();
    log('Точка восстановления: ' + (r.output || ''), r.ok ? 'ok' : 'err');
    toast(r.ok ? 'Точка восстановления создана' : 'Не удалось создать точку', r.output || 'Нужны права администратора', r.ok ? 'ok' : 'err');
    return;
  }
  if (action === 'clean-ram') {
    const done = busy(el, 'Чистим RAM…');
    const r = await API.cleanRam(); done();
    log('RAM: ' + (r.output || ''), r.ok ? 'ok' : 'err');
    toast(r.ok ? 'RAM очищена' : 'Ошибка очистки RAM', r.output || '', r.ok ? 'ok' : 'err');
    return;
  }
  if (action === 'clean-temp') {
    const done = busy(el, 'Очищаем…');
    const r = await API.cleanTemp(); done();
    log('Очистка: ' + (r.output || ''), r.ok ? 'ok' : 'err');
    toast(r.ok ? 'Очистка завершена' : 'Ошибка очистки', r.output || '', r.ok ? 'ok' : 'err');
    return;
  }
  if (action === 'revert-all') return revertAll();
  if (action === 'backup-reg') {
    const done = busy(el, 'Экспортируем…');
    const r = await API.backupRegistry(); done();
    if (r.dir) state.lastBackupDir = r.dir;
    log('Бэкап реестра: ' + (r.dir || r.output || ''), r.ok ? 'ok' : 'err');
    toast(r.ok ? 'Бэкап реестра сохранён' : 'Ошибка бэкапа', r.dir || r.output || '', r.ok ? 'ok' : 'err');
    renderPage(true);
    return;
  }
  if (action === 'open-backup') { await API.openFolder(state.lastBackupDir); return; }
  if (action === 'export-config') {
    const blob = new Blob([JSON.stringify({ app: 'BOOST PRO', version: 1, enabled: Object.keys(state.enabled).filter(k => state.enabled[k]), config: state.config }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'boost-pro-profile.json'; a.click();
    URL.revokeObjectURL(a.href);
    toast('Профиль экспортирован', 'Файл boost-pro-profile.json сохранён');
    return;
  }
  if (action === 'detect') { await detectGamesUI(true); return; }
  if (action === 'boost') {
    const r = await API.boostGame(el.dataset.pid);
    log('Boost игры: ' + (r.output || ''), r.ok ? 'ok' : 'err');
    toast(r.ok ? 'Игра усилена' : 'Ошибка boost', r.output || '', r.ok ? 'ok' : 'err');
    return;
  }
  if (action === 'add-file') {
    const r = await API.addGameExe();
    if (r && r.ok) { toast('Игра добавлена', r.exe); log('Добавлена игра: ' + r.exe, 'ok'); await detectGamesUI(true); }
    else if (!IS_ELECTRON) toast('Веб-превью', 'В .exe версии откроется проводник Windows. Сейчас введите имя .exe в поле слева.', 'warn');
    return;
  }
  if (action === 'add-manual') {
    const inp = $('#manual-exe');
    const val = (inp?.value || '').trim();
    if (!val) { toast('Введите имя .exe', 'Например: MyGame.exe', 'warn'); return; }
    const name = val.toLowerCase().endsWith('.exe') ? val : val + '.exe';
    if (!IS_ELECTRON) { demoState.customGames = [...new Set([...demoState.customGames, name])]; demoSave(); }
    state.config.gameExes = [...new Set([...(state.config.gameExes || []), name])];
    await API.setConfig({ gameExes: state.config.gameExes });
    toast('Игра добавлена в автодетект', name);
    log('Добавлена игра в автодетект: ' + name, 'ok');
    await detectGamesUI(true);
    return;
  }
}
async function importProfile(e) {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const ids = [...new Set(data.enabled || [])].filter(id => TWEAK_BY_ID[id]?.status === 'ready');
    if (!ids.length) { toast('Пустой профиль', 'В файле нет известных твиков', 'err'); return; }
    toast('Импорт профиля', `Применяем твиков: ${ids.length}`);
    for (const id of ids) if (!state.enabled[id]) await applyCore(id, true);
    renderPage();
  } catch (err) { toast('Ошибка импорта', err.message, 'err'); }
}
async function loadServices() {
  try {
    state.services = await API.listServices();
    log(`Служб загружено: ${state.services?.length || 0}`, 'ok');
    if (state.page === 'services') renderPage(true);
  } catch (e) { state.services = []; log('Ошибка служб: ' + e.message, 'err'); if (state.page === 'services') renderPage(true); }
}
async function setServiceUI(name, mode) {
  log(`Служба ${name} → ${mode} …`);
  const r = await API.setService(name, mode);
  log(r.output || `${name} ${mode}`, r.ok ? 'ok' : 'err');
  toast(r.ok ? `Служба ${name}` : 'Ошибка службы', r.output || '', r.ok ? 'ok' : 'err');
  // Service state is tracked by its own snapshot and service list, not by disabled registry-tweak cards.
  state.services = null;
  if (state.page === 'services') renderPage(true);
}
async function detectGamesUI(force = false) {
  try {
    const fresh = await API.detectGames();
    const changed = JSON.stringify(fresh) !== JSON.stringify(state.games);
    state.games = fresh;
    state._gamesLoaded = true;
    if (state.page === 'gaming' && (force || changed)) renderPage(true);
    if (force) log(`Игр обнаружено: ${state.games.length}`, state.games.length ? 'ok' : 'warn');
  } catch (e) { log('Ошибка детекта игр: ' + e.message, 'err'); }
}

/* License modal (PRO activation placeholder for the paid build) */
function openLicenseModal() {
  $('#modal-root').innerHTML = `
  <div class="modal-bg" id="lic-bg"><div class="modal" style="width:min(470px,92vw)">
    <h2>★ BOOST PRO <span style="background:var(--grad);-webkit-background-clip:text;background-clip:text;color:transparent">PRO</span></h2>
    <p>Активируйте ключ PRO, чтобы снять ограничение триала и получить все будущие обновления. Введите ключ формата <b style="color:#fff">BOOST-XXXX-XXXX-XXXX</b>, который придёт после оплаты.</p>
    <input class="txt" id="lic-key" placeholder="BOOST-XXXX-XXXX-XXXX" style="margin-top:16px;font-family:Consolas,monospace;letter-spacing:.08em">
    <p id="lic-msg" style="margin-top:10px;min-height:18px"></p>
    <div class="actions"><button class="btn ghost" id="lic-close">Закрыть</button><button class="btn primary" id="lic-activate">Активировать</button></div>
    <p style="font-size:11.5px;margin-top:10px">Продавец подключает проверку ключей провайдера (Gumroad / Plati / LicenseSpring) в файле <b style="color:#fff">electron/main.cjs</b> — см. README, раздел «Продажа».</p>
  </div></div>`;
  const close = () => { $('#modal-root').innerHTML = ''; };
  $('#lic-close').onclick = close;
  $('#lic-bg').onclick = (e) => { if (e.target.id === 'lic-bg') close(); };
  $('#lic-activate').onclick = () => {
    const v = $('#lic-key').value.trim().toUpperCase();
    const msg = $('#lic-msg');
    if (/^BOOST-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(v)) {
      msg.innerHTML = '<span style="color:#fcd34d">Формат ключа корректный, но серверная проверка лицензии не подключена. Ключ НЕ активирован.</span>';
      log('Проверен только формат PRO-ключа; активация не выполнена.', 'warn');
    } else {
      msg.innerHTML = '<span style="color:#fb8fa5">Ключ не подходит под формат BOOST-XXXX-XXXX-XXXX. Для боевой версии подключите серверную проверку провайдера лицензий.</span>';
    }
  };
}

/* ============================================================ Real-time stats + chart */
const hist = { cpu: [], gpu: [], ram: [] };
function pushHist(s) {
  if (!s) return;
  hist.cpu.push(s.cpu || 0); hist.gpu.push(s.gpu || 0);
  hist.ram.push(s.ramTotal ? (s.ramUsed / s.ramTotal) * 100 : 0);
  for (const k of Object.keys(hist)) if (hist[k].length > 60) hist[k].shift();
}
function fmt(n, d = 0) { return n === undefined || n === null || isNaN(n) ? '–' : Number(n).toFixed(d); }
function updateStatsUI(s, forceDraw = false) {
  if (!s) return;
  state.stats = s;
  $$('[data-stat="cpu"]').forEach(e => e.textContent = fmt(s.cpu, 1));
  $$('[data-stat="gpu"]').forEach(e => e.textContent = fmt(s.gpu, 0));
  $$('[data-stat="ramUsed"]').forEach(e => e.textContent = fmt(s.ramUsed, 1));
  $$('[data-stat="ramTotal"]').forEach(e => e.textContent = fmt(s.ramTotal, 1));
  $$('[data-stat="ramFree"]').forEach(e => e.textContent = fmt(s.ramFree, 1));
  $$('[data-stat="gpuName"]').forEach(e => e.textContent = s.gpuTemp ? `${s.gpuName || 'GPU'} · ${Math.round(s.gpu || 0)}% · ${s.gpuTemp}°C` : (s.gpuName || 'GPU'));
  $$('[data-bar="cpu"]').forEach(e => e.style.width = Math.min(100, s.cpu || 0) + '%');
  $$('[data-bar="gpu"]').forEach(e => e.style.width = Math.min(100, s.gpu || 0) + '%');
  const ramPct = s.ramTotal ? (s.ramUsed / s.ramTotal) * 100 : 0;
  $$('[data-bar="ram"]').forEach(e => e.style.width = ramPct + '%');
  const up = $('#dash-uptime'); if (up && s.uptime) up.textContent = `Аптайм: ${fmt(s.uptime, 1)} ч · обновлено ${timeNow()}`;
  if (forceDraw || state.page === 'dashboard') drawChart();
}
function drawChart() {
  const canvas = $('#chart');
  if (!canvas) return;
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  if (canvas.width !== w * dpr) { canvas.width = w * dpr; canvas.height = h * dpr; }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const accent = getComputedStyle(document.body).getPropertyValue('--accent').trim() || '#8b5cff';
  const accent2 = getComputedStyle(document.body).getPropertyValue('--accent2').trim() || '#22d3ee';
  ctx.strokeStyle = 'rgba(255,255,255,.07)'; ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(0, h * i / 4); ctx.lineTo(w, h * i / 4); ctx.stroke(); }
  const line = (data, color, fill) => {
    if (data.length < 2) return;
    ctx.beginPath();
    data.forEach((v, i) => {
      const x = (i / 59) * w, y = h - Math.min(100, v) / 100 * h;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
    if (fill) {
      ctx.lineTo((data.length - 1) / 59 * w, h); ctx.lineTo(0, h); ctx.closePath();
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, color + '44'); g.addColorStop(1, color + '00');
      ctx.fillStyle = g; ctx.fill();
    }
  };
  line(hist.ram, '#34d399', false);
  line(hist.gpu, accent2, false);
  line(hist.cpu, accent, true);
}
async function statsLoop() {
  try {
    const s = await API.getStats();
    if (s && !s.error) { pushHist(s); updateStatsUI(s); }
  } catch {}
}
function updateSysInfoUI(si) {
  state.sysInfo = si;
  if (!si) return;
  const side = $('#side-sys');
  if (side) side.innerHTML = `${esc(si.os || '')}<br><b style="color:#fff">${esc(si.cpu || '')}</b><br>${esc(si.gpu || '')}<br>RAM: ${esc(si.ramGB || '–')} ГБ · ядер: ${esc(si.cores || '–')}`;
  const dashOs = $('#dash-os'); if (dashOs) dashOs.textContent = (si.os || '').split('(')[0].trim() || 'Windows';
  const adm = $('#dash-admin'); if (adm && IS_ELECTRON) adm.textContent = si.isAdmin ? '✅ Права администратора есть' : 'ℹ️ Пользовательский режим: доступны проверенные настройки текущего пользователя';
  const badge = $('#admin-badge');
  if (badge && IS_ELECTRON) {
    badge.textContent = si.isAdmin ? '● РЕЖИМ АДМИНИСТРАТОРА' : '● ПОЛЬЗОВАТЕЛЬСКИЙ РЕЖИМ';
    badge.style.color = '#6ee7b7';
    if (!si.isAdmin) badge.title = 'BOOST PRO работает без администратора. Доступны только проверенные настройки HKCU; системные операции требуют администратора.';
  }
}

/* ============================================================ Init */
async function init() {
  buildShell();
  renderPage();
  updateScoreUI();

  log(`BOOST PRO запущен (${IS_ELECTRON ? 'Windows .exe, реальный режим' : 'веб-превью, режим симуляции'})`, 'ok');
  log(`Всего в каталоге: ${TWEAKS.length}; проверено и разрешено: ${READY_TWEAKS.length}; заблокировано до аудита: ${TWEAKS.length - READY_TWEAKS.length}; профилей: ${Object.keys(tweaksData.profiles).length}`);

  // Config from backend (Electron userData / demo storage)
  try {
    const cfg = await API.getConfig();
    if (cfg && Object.keys(cfg).length) { state.config = { ...state.config, ...cfg }; }
    if (cfg?.standbyAutoClean) state.enabled['standby-auto-clean'] = true;
  } catch {}

  // Real tweak states from Windows registry/services (Electron) or saved demo state
  try {
    const states = await API.getTweakStates();
    if (states && Object.keys(states).length) {
      Object.entries(states).forEach(([k, v]) => { if (TWEAK_BY_ID[k]) state.enabled[k] = !!v; });
      log(`Сверка с системой: активно твиков — ${enabledCount()}`, 'ok');
    }
  } catch (e) { log('Ошибка сверки состояния твиков: ' + e.message, 'warn'); }

  try { updateSysInfoUI(await API.getSystemInfo()); } catch {}
  updateScoreUI();
  renderPage(true);

  if (localStorage.getItem('nova-license')) log('PRO лицензия активирована на этом ПК', 'ok');

  // Live updates
  if (IS_ELECTRON) {
    API.onUpdateProgress?.((info) => log(info?.message || 'Обновление…'));
    setTimeout(() => checkForUpdates(false), 8000);
  }
  statsLoop();
  setInterval(statsLoop, IS_ELECTRON ? 2500 : 1200);
  if (IS_ELECTRON) {
    API.onLog?.((msg) => log(msg));
    API.onGames?.((games) => { state.games = games || []; if (state.page === 'gaming') renderPage(true); if (games?.length) log(`Обнаружена игра: ${games[0].name}`); });
  }
  setInterval(() => { if (state.page === 'gaming' && state.config.autoGameMode) detectGamesUI(); }, 5000);
  window.addEventListener('resize', () => drawChart());
}

init();
