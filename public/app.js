const STORAGE_KEY_ACTIVE = 'temp_webmail_active_address';
const STORAGE_KEY_RECENT = 'temp_webmail_recent_addresses';

const state = {
  domain: window.location.hostname.replace(/^mail\./, '') || 'yourdomain.com',
  address: '',
  recent: [],
  emails: [],
  timerId: null,
};

const els = {
  ttlBadge: document.getElementById('ttlBadge'),
  emailInput: document.getElementById('emailInput'),
  btnCopy: document.getElementById('btnCopy'),
  btnNew: document.getElementById('btnNew'),
  btnRefresh: document.getElementById('btnRefresh'),
  reloadIcon: document.getElementById('reloadIcon'),
  btnCustom: document.getElementById('btnCustom'),
  recentContainer: document.getElementById('recentContainer'),
  recentList: document.getElementById('recentList'),
  emailCount: document.getElementById('emailCount'),
  syncStatus: document.getElementById('syncStatus'),
  inboxList: document.getElementById('inboxList'),
  emptyState: document.getElementById('emptyState'),
  customModal: document.getElementById('customModal'),
  closeModalBtn: document.getElementById('closeModalBtn'),
  cancelModalBtn: document.getElementById('cancelModalBtn'),
  applyModalBtn: document.getElementById('applyModalBtn'),
  customInput: document.getElementById('customInput'),
  modalDomainAddon: document.getElementById('modalDomainAddon'),
  toast: document.getElementById('toast'),
};

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.remove('hidden');
  clearTimeout(showToast._tid);
  showToast._tid = setTimeout(() => {
    els.toast.classList.add('hidden');
  }, 2000);
}

const ADJECTIVES = [
  'blue', 'swift', 'happy', 'bright', 'cool', 'calm', 'quick', 'silver',
  'golden', 'green', 'smart', 'fresh', 'cosmic', 'silent', 'amber', 'shadow',
  'cyber', 'neon', 'urban', 'crystal', 'solar', 'lunar', 'polar', 'velvet'
];

const NOUNS = [
  'fox', 'otter', 'falcon', 'tiger', 'panda', 'wave', 'cloud', 'star',
  'river', 'pixel', 'spark', 'breeze', 'leaf', 'comet', 'orbit', 'flame',
  'echo', 'atlas', 'prism', 'falcon', 'harbor', 'forest', 'meadow', 'rider'
];

function generateRandomAlias() {
  const adj = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
  const noun = NOUNS[Math.floor(Math.random() * NOUNS.length)];
  const num = Math.floor(10 + Math.random() * 90); // 2 digit angka natural
  return `${adj}.${noun}${num}`;
}

function sanitizeAlias(raw) {
  return raw
    .trim()
    .toLowerCase()
    .split('@')[0]
    .replace(/[^a-z0-9._-]/g, '');
}

function loadRecent() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY_RECENT) || '[]');
    return Array.isArray(parsed) ? parsed.slice(0, 5) : [];
  } catch {
    return [];
  }
}

function saveRecent(address) {
  const next = [address, ...state.recent.filter((item) => item !== address)].slice(0, 5);
  state.recent = next;
  localStorage.setItem(STORAGE_KEY_RECENT, JSON.stringify(next));
  renderRecent();
}

function renderRecent() {
  if (state.recent.length <= 1) {
    els.recentContainer.classList.add('hidden');
    return;
  }
  els.recentContainer.classList.remove('hidden');
  els.recentList.innerHTML = '';
  for (const addr of state.recent) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = `recent-chip ${addr === state.address ? 'active' : ''}`;
    chip.textContent = addr.split('@')[0];
    chip.title = addr;
    chip.addEventListener('click', () => setActiveAddress(addr));
    els.recentList.appendChild(chip);
  }
}

function setActiveAddress(address) {
  state.address = address;
  localStorage.setItem(STORAGE_KEY_ACTIVE, address);
  els.emailInput.value = address;
  saveRecent(address);
  fetchEmails();
}

function formatTime(ms) {
  const date = new Date(ms);
  return date.toLocaleString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: 'short',
  });
}

function createMailCard(item) {
  const card = document.createElement('div');
  card.className = 'mail-card';
  card.id = `mail-${item.id}`;
  card.dataset.id = item.id;

  const header = document.createElement('div');
  header.className = 'mail-header';
  header.innerHTML = `
    <div class="mail-header-left">
      <span class="mail-from">${escapeHtml(item.senderName || item.sender)}</span>
      <span class="mail-subject">${escapeHtml(item.subject)}</span>
      <span class="mail-snippet">${escapeHtml(item.snippet || '')}</span>
    </div>
    <div class="mail-header-right">
      <span class="mail-time">${formatTime(item.receivedAt)}</span>
      <svg class="mail-chevron" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
    </div>
  `;

  const content = document.createElement('div');
  content.className = 'mail-content';

  header.addEventListener('click', async () => {
    const isOpen = card.classList.toggle('open');
    if (isOpen && !card.dataset.loaded) {
      content.innerHTML = '<p style="color:var(--muted);font-size:13px;">Memuat isi email...</p>';
      try {
        const res = await fetch(`/api/emails/${encodeURIComponent(item.id)}`);
        if (!res.ok) throw new Error();
        const detail = await res.json();
        renderMailBody(content, detail.email);
        card.dataset.loaded = '1';
      } catch {
        content.innerHTML = '<p style="color:var(--danger);font-size:13px;">Gagal memuat isi email.</p>';
      }
    }
  });

  card.appendChild(header);
  card.appendChild(content);
  return card;
}

function renderEmails() {
  els.emailCount.textContent = `(${state.emails.length})`;

  const incomingIds = new Set(state.emails.map((item) => item.id));
  const cardMap = new Map();

  for (const existing of els.inboxList.querySelectorAll('.mail-card')) {
    const id = existing.dataset.id;
    if (!id || !incomingIds.has(id)) {
      existing.remove();
    } else {
      cardMap.set(id, existing);
    }
  }

  if (state.emails.length === 0) {
    els.emptyState.classList.remove('hidden');
    return;
  }

  els.emptyState.classList.add('hidden');

  for (let i = 0; i < state.emails.length; i++) {
    const item = state.emails[i];
    const card = cardMap.get(item.id) || createMailCard(item);
    const currentAtPos = els.inboxList.children[i + 1];
    if (currentAtPos !== card) {
      els.inboxList.insertBefore(card, currentAtPos || null);
    }
  }
}

function renderMailBody(container, email) {
  container.innerHTML = `
    <div class="mail-meta-details">
      <div><strong>Dari:</strong> ${escapeHtml(email.senderName ? `${email.senderName} <${email.sender}>` : email.sender)}</div>
      <div><strong>Kepada:</strong> ${escapeHtml(email.recipient)}</div>
      <div><strong>Waktu:</strong> ${formatTime(email.receivedAt)}</div>
    </div>
  `;

  const frame = document.createElement('iframe');
  frame.className = 'mail-frame';
  frame.title = 'Isi Email';
  frame.setAttribute('sandbox', 'allow-popups allow-popups-to-escape-sandbox');

  const content = email.htmlBody && email.htmlBody.trim() ? email.htmlBody : escapeHtml(email.textBody || '(Email kosong)');
  const doc = `<!doctype html><html><head><meta charset="utf-8"><base target="_blank"><style>html,body{margin:0;padding:12px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:14px;color:#1e293b;line-height:1.55;word-break:break-word}img{max-width:100%!important;height:auto}a{color:#2563eb}table{max-width:100%!important}</style></head><body>${content}</body></html>`;

  frame.addEventListener('load', () => {
    try {
      const h = frame.contentDocument?.body?.scrollHeight || 160;
      frame.style.height = `${Math.min(Math.max(h + 20, 140), 2000)}px`;
    } catch (_) {}
  });
  frame.srcdoc = doc;
  container.appendChild(frame);

  const actions = document.createElement('div');
  actions.className = 'mail-actions';
  const delBtn = document.createElement('button');
  delBtn.type = 'button';
  delBtn.className = 'btn btn-ghost btn-del';
  delBtn.textContent = 'Hapus Email';
  delBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    await fetch(`/api/emails/${encodeURIComponent(email.id)}`, { method: 'DELETE' });
    state.emails = state.emails.filter((m) => m.id !== email.id);
    renderEmails();
    showToast('Email dihapus');
  });
  actions.appendChild(delBtn);
  container.appendChild(actions);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function fetchEmails() {
  if (!state.address) return;
  els.reloadIcon.classList.add('spin');
  try {
    const res = await fetch(`/api/emails?address=${encodeURIComponent(state.address)}`);
    if (!res.ok) throw new Error();
    const data = await res.json();
    state.emails = data.emails || [];
    renderEmails();
  } catch (_) {
    // Abaikan jika offline sementara
  } finally {
    els.reloadIcon.classList.remove('spin');
  }
}

async function init() {
  state.recent = loadRecent();

  try {
    const res = await fetch('/api/config');
    if (res.ok) {
      const cfg = await res.json();
      if (cfg.domain) {
        state.domain = cfg.domain;
        if (els.modalDomainAddon) els.modalDomainAddon.textContent = `@${cfg.domain}`;
      }
      if (cfg.ttlHours) els.ttlBadge.textContent = `Auto delete ${cfg.ttlHours}h`;
    }
  } catch (_) {}

  const saved = localStorage.getItem(STORAGE_KEY_ACTIVE);
  const initialAddress =
    saved && saved.endsWith(`@${state.domain}`)
      ? saved
      : `${generateRandomAlias()}@${state.domain}`;

  setActiveAddress(initialAddress);

  // Auto refresh tiap 5 detik
  clearInterval(state.timerId);
  state.timerId = setInterval(fetchEmails, 5000);
}

// Copy button
els.btnCopy.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(state.address);
    showToast('Email berhasil disalin!');
  } catch (_) {
    els.emailInput.select();
    showToast('Salin manual');
  }
});

// New Email
els.btnNew.addEventListener('click', () => {
  setActiveAddress(`${generateRandomAlias()}@${state.domain}`);
  showToast('Alamat baru dibuat!');
});

// Refresh Button
els.btnRefresh.addEventListener('click', fetchEmails);

// Custom Modal
els.btnCustom.addEventListener('click', () => {
  els.customInput.value = '';
  els.customModal.classList.remove('hidden');
  els.customInput.focus();
});

function closeModal() {
  els.customModal.classList.add('hidden');
}

els.closeModalBtn.addEventListener('click', closeModal);
els.cancelModalBtn.addEventListener('click', closeModal);

els.applyModalBtn.addEventListener('click', () => {
  const alias = sanitizeAlias(els.customInput.value);
  if (!alias) {
    showToast('Masukkan nama yang valid');
    return;
  }
  closeModal();
  setActiveAddress(`${alias}@${state.domain}`);
  showToast('Alamat kustom aktif!');
});

els.customInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') els.applyModalBtn.click();
});

init();
