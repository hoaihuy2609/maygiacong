/* ================================================
   MAY GIA CÔNG – App Logic (Mobile-first)
   Lưu trữ: IndexedDB
================================================ */

// ════════════════════════════════════════════════
//  IndexedDB
// ════════════════════════════════════════════════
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

// ════════════════════════════════════════════════
//  State
// ════════════════════════════════════════════════
let rows         = [];
let rowIdCounter = 0;

// ════════════════════════════════════════════════
//  DOM
// ════════════════════════════════════════════════
const rowListEl   = document.getElementById('rowList');
const emptyEl     = document.getElementById('empty');
const sumMoneyEl  = document.getElementById('sumMoney');
const toastEl     = document.getElementById('toast');
const saveIndEl   = document.getElementById('saveIndicator');

// ════════════════════════════════════════════════
//  Helpers
// ════════════════════════════════════════════════
const fmt  = n => (!n || isNaN(n)) ? '0 ₫' : (+n).toLocaleString('vi-VN') + ' ₫';
const fmtN = n => (!n || isNaN(n)) ? '0'   : (+n).toLocaleString('vi-VN');
const esc  = s => String(s||'')
  .replace(/&/g,'&amp;').replace(/</g,'&lt;')
  .replace(/>/g,'&gt;').replace(/"/g,'&quot;');

// ════════════════════════════════════════════════
//  Auto-save (debounced)
// ════════════════════════════════════════════════
let saveTimer = null;
let saveIndicatorTimer = null;

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try {
      await idbSave({ rows, rowIdCounter });
      // Show "Đã lưu" indicator briefly
      saveIndEl.classList.add('show');
      clearTimeout(saveIndicatorTimer);
      saveIndicatorTimer = setTimeout(() => saveIndEl.classList.remove('show'), 2000);
    } catch(e) { console.error('Save error', e); }
  }, 500);
}

// ════════════════════════════════════════════════
//  Row CRUD
// ════════════════════════════════════════════════
function addRow() {
  const id = ++rowIdCounter;
  rows.push({ id, name: '', qty: '', price: '' });
  renderRows();
  updateSummary();
  // Scroll to + focus the new card's name input
  setTimeout(() => {
    const inp = document.querySelector(`[data-id="${id}"][data-field="name"]`);
    if (inp) {
      inp.scrollIntoView({ behavior: 'smooth', block: 'center' });
      inp.focus();
    }
  }, 60);
  scheduleSave();
}

function deleteRow(id) {
  rows = rows.filter(r => r.id !== id);
  // Animate out
  const card = document.querySelector(`.row-card[data-row-id="${id}"]`);
  if (card) {
    card.style.transition = 'all 0.22s ease';
    card.style.opacity    = '0';
    card.style.transform  = 'translateX(40px) scale(0.95)';
    setTimeout(() => { renderRows(); updateSummary(); scheduleSave(); }, 220);
  } else {
    renderRows(); updateSummary(); scheduleSave();
  }
}

function onFieldChange(id, field, value) {
  const row = rows.find(r => r.id === id);
  if (!row) return;
  row[field] = value;

  if (field === 'qty' || field === 'price') {
    const qty   = parseFloat(row.qty)   || 0;
    const price = parseFloat(row.price) || 0;
    const total = qty * price;
    const el = document.querySelector(`.card-total-val[data-id="${id}"]`);
    if (el) {
      el.textContent = fmt(total);
      el.classList.toggle('has-val', total > 0);
    }
    updateSummary();
  }
  scheduleSave();
}

// ════════════════════════════════════════════════
//  Render
// ════════════════════════════════════════════════
function renderRows() {
  rowListEl.innerHTML = '';

  if (rows.length === 0) {
    emptyEl.classList.add('show');
    return;
  }
  emptyEl.classList.remove('show');

  rows.forEach((row, idx) => {
    const qty   = parseFloat(row.qty)   || 0;
    const price = parseFloat(row.price) || 0;
    const total = qty * price;

    const card = document.createElement('div');
    card.className = 'row-card';
    card.dataset.rowId = row.id;

    card.innerHTML = `
      <!-- top: badge + name + delete -->
      <div class="card-top">
        <span class="card-badge">${idx + 1}</span>
        <input
          class="card-name"
          type="text"
          data-id="${row.id}"
          data-field="name"
          value="${esc(row.name)}"
          placeholder="Tên công đoạn..."
          maxlength="60"
          autocomplete="off"
          autocorrect="off"
          spellcheck="false"
        />
        <button class="card-del" data-id="${row.id}" aria-label="Xoá công đoạn">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="3 6 5 6 21 6"/>
            <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>
            <path d="M10 11v6"/><path d="M14 11v6"/>
          </svg>
        </button>
      </div>

      <!-- bottom: qty + price + total -->
      <div class="card-bottom">
        <div class="card-field">
          <label>Số lượng</label>
          <input
            type="number"
            data-id="${row.id}"
            data-field="qty"
            value="${row.qty}"
            placeholder="0"
            min="0" step="1"
            inputmode="numeric"
            pattern="[0-9]*"
          />
        </div>
        <div class="card-field">
          <label>Đơn giá (đ)</label>
          <input
            type="number"
            data-id="${row.id}"
            data-field="price"
            value="${row.price}"
            placeholder="0"
            min="0" step="100"
            inputmode="numeric"
            pattern="[0-9]*"
          />
        </div>
        <div class="card-total-wrap">
          <span class="card-total-label">Thành tiền</span>
          <span class="card-total-val ${total > 0 ? 'has-val' : ''}" data-id="${row.id}">
            ${fmt(total)}
          </span>
        </div>
      </div>
    `;

    rowListEl.appendChild(card);
  });

  // ── Event listeners ──
  rowListEl.querySelectorAll('input[data-field]').forEach(inp => {
    inp.addEventListener('input', e =>
      onFieldChange(+e.target.dataset.id, e.target.dataset.field, e.target.value)
    );
    // Enter → next input
    inp.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return;
      const all = [...rowListEl.querySelectorAll('input[data-field]')];
      const i = all.indexOf(e.target);
      if (i < all.length - 1) all[i + 1].focus();
      else { e.target.blur(); addRow(); }
    });
  });

  rowListEl.querySelectorAll('.card-del').forEach(btn => {
    btn.addEventListener('click', () => {
      const id  = +btn.dataset.id;
      const row = rows.find(r => r.id === id);
      if (row?.name) {
        openModal(`Xoá "<strong>${esc(row.name)}</strong>"?`, () => deleteRow(id));
      } else {
        deleteRow(id);
      }
    });
  });
}

// ════════════════════════════════════════════════
//  Summary
// ════════════════════════════════════════════════
function updateSummary() {
  let money = 0;
  rows.forEach(r => {
    money += (parseFloat(r.qty)||0) * (parseFloat(r.price)||0);
  });
  sumMoneyEl.textContent = fmt(money);
}

// ════════════════════════════════════════════════
//  Toast
// ════════════════════════════════════════════════
let toastTmr = null;
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTmr);
  toastTmr = setTimeout(() => toastEl.classList.remove('show'), 2400);
}

// ════════════════════════════════════════════════
//  Modal (bottom sheet)
// ════════════════════════════════════════════════
let modalCb = null;
const overlay = document.getElementById('overlay');

function openModal(desc, onOk) {
  document.getElementById('mDesc').innerHTML = desc;
  modalCb = onOk;
  overlay.classList.add('show');
}
function closeModal() { overlay.classList.remove('show'); modalCb = null; }

document.getElementById('mCancel').addEventListener('click', closeModal);
document.getElementById('mOk').addEventListener('click', () => { closeModal(); modalCb?.(); });
overlay.addEventListener('click', e => { if (e.target === overlay) closeModal(); });

// ════════════════════════════════════════════════
//  FAB
// ════════════════════════════════════════════════
document.getElementById('btnAdd').addEventListener('click', addRow);

// ════════════════════════════════════════════════
//  Boot
// ════════════════════════════════════════════════
openDB().then(async () => {
  const saved = await idbLoad();
  if (saved?.rows?.length) {
    rows         = saved.rows;
    rowIdCounter = saved.rowIdCounter || rows.length;
  }
  renderRows();
  updateSummary();
}).catch(err => {
  console.error('IndexedDB error:', err);
  showToast('⚠️ Không thể lưu dữ liệu!');
  renderRows();
  updateSummary();
});
