/* ================================================
   MAY GIA CÔNG – App Logic
   Nhóm công đoạn theo ngày, lưu IndexedDB
================================================ */

// ══════════════════════════════════════════════
//  IndexedDB
// ══════════════════════════════════════════════
const DB_NAME = 'MayGiaCongDB';
const DB_VER  = 1;
const STORE   = 'data';
const KEY     = 'main';
let db = null;

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = e => {
      const d = e.target.result;
      if (!d.objectStoreNames.contains(STORE))
        d.createObjectStore(STORE, { keyPath: 'key' });
    };
    req.onsuccess = e => { db = e.target.result; resolve(); };
    req.onerror   = e => reject(e.target.error);
  });
}

const idbSave = payload => new Promise((res, rej) => {
  const req = db.transaction(STORE,'readwrite').objectStore(STORE).put({ key: KEY, ...payload });
  req.onsuccess = () => res();
  req.onerror   = () => rej(req.error);
});

const idbLoad = () => new Promise((res, rej) => {
  const req = db.transaction(STORE,'readonly').objectStore(STORE).get(KEY);
  req.onsuccess = () => res(req.result || null);
  req.onerror   = () => rej(req.error);
});

// ══════════════════════════════════════════════
//  State
//  days = [{ date: 'YYYY-MM-DD', rows: [...], rowIdCounter: N }]
//  Sorted ascending (oldest → newest = today)
// ══════════════════════════════════════════════
let days = [];
let expandedDates = new Set(); // UI-only, not persisted

// ══════════════════════════════════════════════
//  Date helpers
// ══════════════════════════════════════════════
const getToday = () => new Date().toISOString().split('T')[0];

function formatDayTitle(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  return `Ngày ${d.getDate()} tháng ${d.getMonth() + 1}`;
}

function ensureTodayEntry() {
  const t = getToday();
  if (!days.find(d => d.date === t)) {
    days.push({ date: t, rows: [], rowIdCounter: 0 });
  }
  days.sort((a, b) => a.date.localeCompare(b.date));
}

const getTodayEntry  = ()    => days.find(d => d.date === getToday());
const getDayEntry    = date  => days.find(d => d.date === date);

// ══════════════════════════════════════════════
//  DOM refs
// ══════════════════════════════════════════════
const daysContainer = document.getElementById('daysContainer');
const emptyEl       = document.getElementById('empty');
const sumMoneyEl    = document.getElementById('sumMoney');
const toastEl       = document.getElementById('toast');
const saveIndEl     = document.getElementById('saveIndicator');

// ══════════════════════════════════════════════
//  Helpers
// ══════════════════════════════════════════════
const fmt = n => (!n || isNaN(n)) ? '0 ₫' : (+n).toLocaleString('vi-VN') + ' ₫';
const esc = s => String(s||'')
  .replace(/&/g,'&amp;').replace(/</g,'&lt;')
  .replace(/>/g,'&gt;').replace(/"/g,'&quot;');

function calcDayTotal(dayEntry) {
  return dayEntry.rows.reduce(
    (s, r) => s + (parseFloat(r.qty)||0) * (parseFloat(r.price)||0), 0
  );
}

// ══════════════════════════════════════════════
//  Auto-save
// ══════════════════════════════════════════════
let saveTimer = null, saveHideTimer = null;

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try {
      await idbSave({ days });
      saveIndEl.classList.add('show');
      clearTimeout(saveHideTimer);
      saveHideTimer = setTimeout(() => saveIndEl.classList.remove('show'), 2000);
    } catch(e) { console.error('Save error', e); }
  }, 500);
}

// ══════════════════════════════════════════════
//  Row CRUD
// ══════════════════════════════════════════════
function addRow() {
  const today = getTodayEntry();
  if (!today) return;

  const id = ++today.rowIdCounter;
  today.rows.push({ id, name: '', qty: '', price: '' });

  // Re-populate today's rows container only (no full re-render)
  const todaySection   = document.querySelector(`.day-section[data-date="${getToday()}"]`);
  const todayRowsEl    = todaySection?.querySelector('.day-rows');
  if (todayRowsEl) {
    populateRows(today, todayRowsEl);
    refreshDayHeader(today);
  } else {
    renderAll();
  }

  updateSummary();
  emptyEl.classList.remove('show');

  // Focus the new card's name input
  setTimeout(() => {
    const inp = document.querySelector(
      `.day-section[data-date="${getToday()}"] input[data-field="name"][data-id="${id}"]`
    );
    if (inp) { inp.scrollIntoView({ behavior: 'smooth', block: 'center' }); inp.focus(); }
  }, 60);

  scheduleSave();
}

function deleteRow(date, id) {
  const day  = getDayEntry(date);
  if (!day) return;

  const card = document.querySelector(`.row-card[data-row-id="${id}"][data-date="${date}"]`);
  day.rows = day.rows.filter(r => r.id !== id);

  const doUpdate = () => {
    const section  = document.querySelector(`.day-section[data-date="${date}"]`);
    const rowsEl   = section?.querySelector('.day-rows');
    if (rowsEl) {
      populateRows(day, rowsEl);
      refreshDayHeader(day);
    }
    updateSummary();
    scheduleSave();
    // Empty state for today
    if (date === getToday() && day.rows.length === 0) emptyEl.classList.add('show');
  };

  if (card) {
    card.style.transition = 'all 0.2s ease';
    card.style.opacity    = '0';
    card.style.transform  = 'translateX(40px) scale(0.95)';
    setTimeout(doUpdate, 200);
  } else {
    doUpdate();
  }

  showToast('🗑️ Đã xoá công đoạn');
}

function onFieldChange(date, id, field, value) {
  const day = getDayEntry(date);
  if (!day) return;
  const row = day.rows.find(r => r.id === id);
  if (!row) return;

  row[field] = value;

  if (field === 'qty' || field === 'price') {
    const qty   = parseFloat(row.qty)   || 0;
    const price = parseFloat(row.price) || 0;
    const total = qty * price;

    // Update thành tiền cell
    const cell = document.querySelector(
      `.card-total-val[data-id="${id}"][data-date="${date}"]`
    );
    if (cell) { cell.textContent = fmt(total); cell.classList.toggle('has-val', total > 0); }

    // Update day subtotal in header
    refreshDaySubtotal(day);
    updateSummary();
  }
  scheduleSave();
}

// ══════════════════════════════════════════════
//  Render – full
// ══════════════════════════════════════════════
function renderAll() {
  daysContainer.innerHTML = '';

  const today     = getToday();
  const todayData = getTodayEntry();

  // Past days (show newest first → oldest at top? or oldest at top?)
  // Oldest first makes timeline sense; today is always last (at bottom near FAB)
  const pastDays = days.filter(d => d.date !== today);  // already sorted ascending

  pastDays.forEach(day => {
    daysContainer.appendChild(buildDaySection(day, false));
  });

  if (todayData) {
    daysContainer.appendChild(buildDaySection(todayData, true));
  }

  // Empty state: show only if today has no rows AND no past days
  const hasContent = (todayData && todayData.rows.length > 0) || pastDays.length > 0;
  emptyEl.classList.toggle('show', !hasContent);
}

// ══════════════════════════════════════════════
//  Build a day section DOM element
// ══════════════════════════════════════════════
function buildDaySection(dayEntry, isToday) {
  const date      = dayEntry.date;
  const subtotal  = calcDayTotal(dayEntry);
  const isExpanded = isToday || expandedDates.has(date);

  const section = document.createElement('div');
  section.className = `day-section${isToday ? ' day-today' : ''}`;
  section.dataset.date = date;

  // ── Header ──
  const header = document.createElement('div');
  header.className = `day-header${isToday ? ' day-header-today' : ''}`;
  header.innerHTML = `
    <div class="day-header-left">
      <span class="day-icon">${isToday ? '📌' : '📁'}</span>
      <div class="day-info">
        <span class="day-title">${formatDayTitle(date)}</span>
        <span class="day-meta">
          ${isToday
            ? '<span class="today-badge">Hôm nay</span>'
            : `${dayEntry.rows.length} công đoạn`}
        </span>
      </div>
    </div>
    <div class="day-header-right">
      <span class="day-subtotal" data-date="${date}">${fmt(subtotal)}</span>
      ${!isToday
        ? `<svg class="day-chevron${isExpanded ? ' open' : ''}"
               xmlns="http://www.w3.org/2000/svg" width="18" height="18"
               viewBox="0 0 24 24" fill="none" stroke="currentColor"
               stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"
               style="pointer-events:none">
             <polyline points="9 18 15 12 9 6"/>
           </svg>`
        : ''}
    </div>
  `;

  // ── Rows container ──
  const rowsEl = document.createElement('div');
  rowsEl.className = `day-rows${(!isToday && !isExpanded) ? ' collapsed' : ''}`;
  populateRows(dayEntry, rowsEl);

  // ── Toggle for past days ──
  if (!isToday) {
    header.addEventListener('click', () => {
      const nowCollapsed = rowsEl.classList.contains('collapsed');
      rowsEl.classList.toggle('collapsed', !nowCollapsed);
      const chevron = header.querySelector('.day-chevron');
      if (chevron) chevron.classList.toggle('open', nowCollapsed);
      if (nowCollapsed) expandedDates.add(date);
      else              expandedDates.delete(date);
    });
  }

  section.appendChild(header);
  section.appendChild(rowsEl);
  return section;
}

// ══════════════════════════════════════════════
//  Populate rows inside a .day-rows element
// ══════════════════════════════════════════════
function populateRows(dayEntry, rowsEl) {
  const date = dayEntry.date;
  rowsEl.innerHTML = '';

  dayEntry.rows.forEach((row, idx) => {
    const qty   = parseFloat(row.qty)   || 0;
    const price = parseFloat(row.price) || 0;
    const total = qty * price;

    const card = document.createElement('div');
    card.className    = 'row-card';
    card.dataset.rowId = row.id;
    card.dataset.date  = date;

    card.innerHTML = `
      <div class="card-top">
        <span class="card-badge">${idx + 1}</span>
        <input class="card-name" type="text"
          data-id="${row.id}" data-date="${date}" data-field="name"
          value="${esc(row.name)}" placeholder="Tên công đoạn..."
          maxlength="60" autocomplete="off" autocorrect="off" spellcheck="false"
        />
        <button class="card-del" data-id="${row.id}" data-date="${date}" aria-label="Xoá">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"
               viewBox="0 0 24 24" fill="none" stroke="currentColor"
               stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"
               style="pointer-events:none">
            <polyline points="3 6 5 6 21 6"/>
            <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>
            <path d="M10 11v6"/><path d="M14 11v6"/>
          </svg>
        </button>
      </div>
      <div class="card-bottom">
        <div class="card-field">
          <label>Số lượng</label>
          <input type="number"
            data-id="${row.id}" data-date="${date}" data-field="qty"
            value="${row.qty}" placeholder="0" min="0" step="1"
            inputmode="numeric" pattern="[0-9]*" />
        </div>
        <div class="card-field">
          <label>Đơn giá (đ)</label>
          <input type="number"
            data-id="${row.id}" data-date="${date}" data-field="price"
            value="${row.price}" placeholder="0" min="0" step="100"
            inputmode="numeric" pattern="[0-9]*" />
        </div>
        <div class="card-total-wrap">
          <span class="card-total-label">Thành tiền</span>
          <span class="card-total-val ${total > 0 ? 'has-val' : ''}"
                data-id="${row.id}" data-date="${date}">
            ${fmt(total)}
          </span>
        </div>
      </div>
    `;

    rowsEl.appendChild(card);
  });

  // Events
  rowsEl.querySelectorAll('input[data-field]').forEach(inp => {
    inp.addEventListener('input', e =>
      onFieldChange(e.target.dataset.date, +e.target.dataset.id, e.target.dataset.field, e.target.value)
    );
    inp.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return;
      const all = [...rowsEl.querySelectorAll('input[data-field]')];
      const i   = all.indexOf(e.target);
      if (i < all.length - 1) all[i + 1].focus();
      else { e.target.blur(); if (date === getToday()) addRow(); }
    });
  });

  rowsEl.querySelectorAll('.card-del').forEach(btn => {
    btn.addEventListener('click', () => {
      deleteRow(btn.dataset.date, +btn.dataset.id);
    });
  });
}

// ══════════════════════════════════════════════
//  Refresh header parts (no full re-render)
// ══════════════════════════════════════════════
function refreshDaySubtotal(dayEntry) {
  const el = document.querySelector(`.day-subtotal[data-date="${dayEntry.date}"]`);
  if (el) el.textContent = fmt(calcDayTotal(dayEntry));
}

function refreshDayHeader(dayEntry) {
  const date    = dayEntry.date;
  const isToday = date === getToday();
  refreshDaySubtotal(dayEntry);
  if (!isToday) {
    const meta = document.querySelector(`.day-section[data-date="${date}"] .day-meta`);
    if (meta) meta.textContent = `${dayEntry.rows.length} công đoạn`;
  }
}

// ══════════════════════════════════════════════
//  Summary (tổng tất cả mọi ngày)
// ══════════════════════════════════════════════
function updateSummary() {
  const total = days.reduce((s, day) => s + calcDayTotal(day), 0);
  sumMoneyEl.textContent = fmt(total);
}

// ══════════════════════════════════════════════
//  Toast
// ══════════════════════════════════════════════
let toastTmr = null;
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTmr);
  toastTmr = setTimeout(() => toastEl.classList.remove('show'), 2400);
}

document.getElementById('btnAdd').addEventListener('click', addRow);

// ══════════════════════════════════════════════
//  Settings & Confirm sheets
// ══════════════════════════════════════════════
const settingsOverlay = document.getElementById('settingsOverlay');
const confirmOverlay  = document.getElementById('confirmOverlay');

const openSettings  = () => settingsOverlay.classList.add('show');
const closeSettings = () => settingsOverlay.classList.remove('show');
const openConfirm   = () => confirmOverlay.classList.add('show');
const closeConfirm  = () => confirmOverlay.classList.remove('show');

document.getElementById('btnGear').addEventListener('click', openSettings);
document.getElementById('settingsClose').addEventListener('click', closeSettings);
settingsOverlay.addEventListener('click', e => { if (e.target === settingsOverlay) closeSettings(); });

document.getElementById('confirmCancel').addEventListener('click', closeConfirm);
confirmOverlay.addEventListener('click', e => { if (e.target === confirmOverlay) closeConfirm(); });

// ══════════════════════════════════════════════
//  Export Excel (SheetJS)
//  Dữ liệu lấy thẳng từ state `days` → 100% khớp màn hình
// ══════════════════════════════════════════════
document.getElementById('btnExportReset').addEventListener('click', () => {
  closeSettings();
  exportExcel();
});

function exportExcel() {
  // Build worksheet rows
  const wsData = [
    ['STT', 'Ngày', 'Tên công đoạn', 'Số lượng', 'Đơn giá (đ)', 'Thành tiền (đ)']
  ];

  let stt = 1;
  days.forEach(day => {
    day.rows.forEach(row => {
      const qty   = parseFloat(row.qty)   || 0;
      const price = parseFloat(row.price) || 0;
      wsData.push([
        stt++,
        formatDayTitle(day.date),
        row.name || '',
        qty,
        price,
        qty * price
      ]);
    });
  });

  // Dòng tổng
  const grandTotal = days.reduce((s, day) => s + calcDayTotal(day), 0);
  wsData.push(['', '', '', '', 'TỔNG CỘNG', grandTotal]);

  // Tạo sheet
  const ws = XLSX.utils.aoa_to_sheet(wsData);
  ws['!cols'] = [
    { wch: 5  },
    { wch: 18 },
    { wch: 28 },
    { wch: 12 },
    { wch: 14 },
    { wch: 16 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Cong Doan');

  const dateStr = new Date().toLocaleDateString('vi-VN').replace(/\//g, '-');
  XLSX.writeFile(wb, `MayGiaCong_${dateStr}.xlsx`);

  // Mở confirm sau khi file đã tải
  setTimeout(openConfirm, 500);
}

// ══════════════════════════════════════════════
//  Reset về 0 (chốt kỳ)
// ══════════════════════════════════════════════
document.getElementById('confirmOk').addEventListener('click', async () => {
  closeConfirm();
  days = [];
  expandedDates.clear();
  ensureTodayEntry();
  try { await idbSave({ days }); } catch(e) { console.error(e); }
  renderAll();
  updateSummary();
  showToast('✅ Đã chốt kỳ – bắt đầu kỳ mới!');
});

// ══════════════════════════════════════════════
//  Boot
// ══════════════════════════════════════════════
openDB().then(async () => {
  const saved = await idbLoad();
  if (saved) {
    if (saved.days) {
      days = saved.days;
    } else if (saved.rows) {
      days = [{ date: getToday(), rows: saved.rows, rowIdCounter: saved.rowIdCounter || saved.rows.length }];
    }
  }
  ensureTodayEntry();
  renderAll();
  updateSummary();
}).catch(err => {
  console.error('IDB error:', err);
  ensureTodayEntry();
  renderAll();
  updateSummary();
});

