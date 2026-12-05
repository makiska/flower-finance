import { initTelegram } from './telegram.js';
import { api, setLedgerView } from './api.js';
import { escapeHtml } from './utils.js';
import { renderHome } from './tabs/home.js';
import { openOpsForm } from './tabs/ops.js';
import { renderHistory } from './tabs/history.js';
import { renderAnalytics, cleanupAnalytics } from './tabs/analytics.js';
import { renderProfile } from './tabs/profile.js';
import { renderCatalog } from './tabs/catalog.js';

const TAB_TITLES = {
  home: 'Главная',
  catalog: 'Ассортимент',
  history: 'История',
  analytics: 'Отчёты',
  profile: 'Профиль',
};

const content = document.getElementById('tab-content');
const pageTitle = document.getElementById('page-title');
const ledgerSwitch = document.getElementById('ledger-switch');
const tabButtons = document.querySelectorAll('.tab-btn');

let currentTab = 'home';

const ctx = {
  setTab,
  openOpsForm: (type) => openOpsForm(type, ctx),
  ledger: { view: 'self', readOnly: false, showOwner: false },
};

function setTab(name) {
  currentTab = name;
  tabButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === name);
  });
  pageTitle.textContent = TAB_TITLES[name] || '';
  if (name !== 'analytics') cleanupAnalytics();
  renderCurrent();
}

async function renderCurrent() {
  if (currentTab === 'home') return renderHome(content, ctx);
  if (currentTab === 'catalog') return renderCatalog(content, ctx);
  if (currentTab === 'history') return renderHistory(content, ctx);
  if (currentTab === 'analytics') return renderAnalytics(content, ctx);
  if (currentTab === 'profile') return renderProfile(content, ctx);
}

tabButtons.forEach((btn) => {
  btn.addEventListener('click', () => setTab(btn.dataset.tab));
});

function applyLedger(view, users, selfId) {
  const chosen = users.some((user) => user.id === view) || view === 'all' ? view : 'all';
  const mine = chosen === selfId;
  ctx.ledger = {
    view: mine ? 'self' : chosen,
    readOnly: !mine,
    showOwner: chosen === 'all',
  };
  setLedgerView(mine ? selfId : chosen);
  try {
    sessionStorage.setItem('ledger-view', mine ? selfId : chosen);
  } catch {
    /* private mode */
  }
}

function renderLedgerSwitch(users, selfId) {
  const saved = (() => {
    try {
      return sessionStorage.getItem('ledger-view') || 'all';
    } catch {
      return 'all';
    }
  })();
  applyLedger(saved, users, selfId);
  const current = ctx.ledger.showOwner ? 'all' : ctx.ledger.view === 'self' ? selfId : ctx.ledger.view;
  ledgerSwitch.classList.remove('hidden');
  ledgerSwitch.innerHTML = `
    <span>Учёт</span>
    <select id="ledger-view" aria-label="Чей учёт открыт">
      <option value="all" ${current === 'all' ? 'selected' : ''}>Все пользователи</option>
      ${users
        .map(
          (user) =>
            `<option value="${escapeHtml(user.id)}" ${user.id === current ? 'selected' : ''}>${escapeHtml(user.name)}${user.id === selfId ? ' (я)' : ''}</option>`
        )
        .join('')}
    </select>
  `;
  ledgerSwitch.querySelector('#ledger-view').addEventListener('change', (event) => {
    applyLedger(event.target.value, users, selfId);
    renderCurrent();
  });
}

async function boot() {
  initTelegram();
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (zone) await api.setTimezone(zone);
  } catch {
    /* Остаётся город, сохранённый раньше. */
  }
  try {
    const me = await api.getMe();
    ctx.isAdmin = Boolean(me?.isAdmin);
    if (me?.isAdmin) {
      const users = await api.getUsers();
      renderLedgerSwitch(Array.isArray(users) ? users : [], me.userId);
    }
  } catch {
    ctx.isAdmin = false;
  }
  setTab('home');
}

boot();
