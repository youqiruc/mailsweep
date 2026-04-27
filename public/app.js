/**
 * MailSweep — 前端应用逻辑
 */

const API = '';

// ===================== STATE =====================
const state = {
  currentView: 'dashboard',
  accounts: [],
  providers: [],
  categories: [],
  stats: null,
  emailFilter: {
    category: null,
    account: null,
    search: '',
    page: 1,
    pageSize: 50,
  },
  emails: [],
  emailTotal: 0,
  emailTotalPages: 1,
  selectedUids: new Set(),
  charts: {
    categories: null,
    timeline: null,
  },
};

// ===================== INIT =====================
document.addEventListener('DOMContentLoaded', async () => {
  setupNavigation();
  setupEventListeners();
  await loadProviders();
  await loadAccounts();
  await loadCategories();

  if (state.accounts.length > 0) {
    showDashboardContent();
    await loadStats();
  }
});

// ===================== NAVIGATION =====================
function setupNavigation() {
  document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', () => {
      const view = item.dataset.view;
      switchView(view);
    });
  });
}

function switchView(view) {
  state.currentView = view;

  // Update nav
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  document.querySelector(`[data-view="${view}"]`)?.classList.add('active');

  // Update views
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  const viewEl = document.getElementById(`view-${view}`);
  if (viewEl) {
    viewEl.classList.remove('active');
    // Force reflow for animation
    void viewEl.offsetWidth;
    viewEl.classList.add('active');
  }

  // Update title
  const titles = { dashboard: '仪表盘', emails: '邮件管理', settings: '账户设置' };
  document.getElementById('page-title').textContent = titles[view] || '';

  // Show/hide topbar elements
  document.getElementById('search-box').style.display = view === 'emails' ? 'flex' : 'none';
  document.getElementById('btn-fetch-all').style.display =
    (view === 'dashboard' || view === 'emails') && state.accounts.length > 0 ? 'inline-flex' : 'none';

  // Load data for view
  if (view === 'emails') {
    buildCategoryTabs();
    loadEmails();
  }
}

// ===================== EVENT LISTENERS =====================
function setupEventListeners() {
  // Go to settings from empty state
  document.getElementById('btn-goto-settings')?.addEventListener('click', () => switchView('settings'));

  // Menu toggle (mobile)
  document.getElementById('menu-toggle')?.addEventListener('click', () => {
    document.getElementById('sidebar').classList.toggle('open');
  });

  // Fetch all emails
  document.getElementById('btn-fetch-all')?.addEventListener('click', fetchAllEmails);

  // Account form
  document.getElementById('account-form')?.addEventListener('submit', handleAddAccount);

  // Provider select
  document.getElementById('input-provider')?.addEventListener('change', handleProviderChange);

  // Password toggle
  document.getElementById('password-toggle')?.addEventListener('click', () => {
    const input = document.getElementById('input-password');
    input.type = input.type === 'password' ? 'text' : 'password';
  });

  // Search
  let searchTimeout;
  document.getElementById('search-input')?.addEventListener('input', (e) => {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => {
      state.emailFilter.search = e.target.value;
      state.emailFilter.page = 1;
      loadEmails();
    }, 350);
  });

  // Select all
  document.getElementById('btn-select-all')?.addEventListener('click', () => {
    state.emails.forEach(em => state.selectedUids.add(em.uid));
    renderEmailList();
    updateDeleteButtons();
  });

  // Deselect all
  document.getElementById('btn-deselect-all')?.addEventListener('click', () => {
    state.selectedUids.clear();
    renderEmailList();
    updateDeleteButtons();
  });

  // Invert selection
  document.getElementById('btn-invert-selection')?.addEventListener('click', () => {
    state.emails.forEach(em => {
      if (state.selectedUids.has(em.uid)) {
        state.selectedUids.delete(em.uid);
      } else {
        state.selectedUids.add(em.uid);
      }
    });
    renderEmailList();
    updateDeleteButtons();
  });

  // Delete selected
  document.getElementById('btn-delete-selected')?.addEventListener('click', handleDeleteSelected);

  // Delete category
  document.getElementById('btn-delete-category')?.addEventListener('click', handleDeleteCategory);

  // Pagination
  document.getElementById('btn-prev-page')?.addEventListener('click', () => {
    if (state.emailFilter.page > 1) {
      state.emailFilter.page--;
      loadEmails();
    }
  });
  document.getElementById('btn-next-page')?.addEventListener('click', () => {
    if (state.emailFilter.page < state.emailTotalPages) {
      state.emailFilter.page++;
      loadEmails();
    }
  });

  // Preview close
  document.getElementById('preview-close')?.addEventListener('click', closePreview);
  document.getElementById('preview-overlay')?.addEventListener('click', (e) => {
    if (e.target === document.getElementById('preview-overlay')) closePreview();
  });

  // Click outside sidebar to close (mobile)
  document.addEventListener('click', (e) => {
    const sidebar = document.getElementById('sidebar');
    const toggle = document.getElementById('menu-toggle');
    if (sidebar.classList.contains('open') && !sidebar.contains(e.target) && !toggle.contains(e.target)) {
      sidebar.classList.remove('open');
    }
  });
}

// ===================== API CALLS =====================
async function api(endpoint, options = {}) {
  const { method = 'GET', body } = options;
  const config = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };
  if (body) config.body = JSON.stringify(body);

  const res = await fetch(`${API}${endpoint}`, config);
  const data = await res.json();

  if (!res.ok) {
    throw new Error(data.error || `请求失败 (${res.status})`);
  }
  return data;
}

// ===================== DATA LOADING =====================
async function loadProviders() {
  try {
    state.providers = await api('/api/providers');
    const select = document.getElementById('input-provider');
    state.providers.forEach(p => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name;
      select.appendChild(opt);
    });
  } catch (e) {
    console.error('Failed to load providers:', e);
  }
}

async function loadCategories() {
  try {
    state.categories = await api('/api/categories');
  } catch (e) {
    console.error('Failed to load categories:', e);
  }
}

async function loadAccounts() {
  try {
    state.accounts = await api('/api/accounts');
    renderAccountList();
    renderSidebarAccounts();

    if (state.accounts.length > 0) {
      showDashboardContent();
      document.getElementById('btn-fetch-all').style.display =
        state.currentView !== 'settings' ? 'inline-flex' : 'none';
    } else {
      hideDashboardContent();
    }
  } catch (e) {
    console.error('Failed to load accounts:', e);
  }
}

async function loadStats() {
  try {
    state.stats = await api('/api/stats');
    renderDashboard();
  } catch (e) {
    console.error('Failed to load stats:', e);
  }
}

async function loadEmails() {
  try {
    const params = new URLSearchParams();
    if (state.emailFilter.account) params.set('account', state.emailFilter.account);
    if (state.emailFilter.category) params.set('category', state.emailFilter.category);
    if (state.emailFilter.search) params.set('search', state.emailFilter.search);
    params.set('page', state.emailFilter.page);
    params.set('pageSize', state.emailFilter.pageSize);

    const data = await api(`/api/emails?${params}`);
    state.emails = data.emails;
    state.emailTotal = data.total;
    state.emailTotalPages = data.totalPages;

    renderEmailList();
    renderPagination();
  } catch (e) {
    console.error('Failed to load emails:', e);
  }
}

// ===================== FETCH EMAILS =====================
async function fetchAllEmails() {
  if (state.accounts.length === 0) {
    showToast('请先添加邮箱账户', 'error');
    return;
  }

  const days = parseInt(document.getElementById('setting-days')?.value) || 30;
  const limit = parseInt(document.getElementById('setting-limit')?.value) || 200;

  showLoading(`正在获取邮件... (0/${state.accounts.length} 账户)`);

  try {
    for (let i = 0; i < state.accounts.length; i++) {
      const acc = state.accounts[i];
      updateLoading(`正在获取 ${acc.email} 的邮件... (${i + 1}/${state.accounts.length})`);

      await api('/api/emails/fetch', {
        method: 'POST',
        body: { accountId: acc.id, limit, days },
      });
    }

    hideLoading();
    showToast('邮件获取完成！', 'success');

    await loadStats();
    await loadAccounts();

    if (state.currentView === 'emails') {
      await loadEmails();
      buildCategoryTabs();
    }
  } catch (e) {
    hideLoading();
    showToast(`获取失败: ${e.message}`, 'error');
  }
}

// ===================== ACCOUNT MANAGEMENT =====================
async function handleAddAccount(e) {
  e.preventDefault();

  const provider = document.getElementById('input-provider').value;
  const email = document.getElementById('input-email').value;
  const password = document.getElementById('input-password').value;
  const host = document.getElementById('input-host')?.value;
  const port = parseInt(document.getElementById('input-port')?.value) || 993;
  const secure = document.getElementById('input-secure')?.checked ?? true;

  if (!provider || !email || !password) {
    showToast('请填写所有必填项', 'error');
    return;
  }

  const btn = document.getElementById('btn-add-account');
  btn.disabled = true;
  btn.innerHTML = '<span class="btn-icon">⏳</span> 连接中...';

  try {
    await api('/api/accounts', {
      method: 'POST',
      body: { email, password, provider, host, port, secure },
    });

    showToast(`${email} 连接成功！`, 'success');

    // Reset form
    document.getElementById('account-form').reset();
    document.getElementById('provider-hint').style.display = 'none';
    document.getElementById('custom-server-fields').style.display = 'none';

    await loadAccounts();

    // Auto-fetch
    showDashboardContent();
  } catch (e) {
    showToast(e.message, 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<span class="btn-icon">🔗</span> 连接并添加';
  }
}

function handleProviderChange(e) {
  const provider = state.providers.find(p => p.id === e.target.value);
  const hint = document.getElementById('provider-hint');
  const custom = document.getElementById('custom-server-fields');

  if (provider) {
    if (provider.hint) {
      hint.textContent = '💡 ' + provider.hint;
      hint.style.display = 'block';
    } else {
      hint.style.display = 'none';
    }
    custom.style.display = provider.id === 'custom' ? 'block' : 'none';
  } else {
    hint.style.display = 'none';
    custom.style.display = 'none';
  }
}

async function removeAccount(id) {
  const confirmed = await showConfirm(
    '删除账户',
    '确定要移除此邮箱账户吗？已获取的邮件缓存将被清除。',
    '⚠️'
  );
  if (!confirmed) return;

  try {
    await api(`/api/accounts/${id}`, { method: 'DELETE' });
    showToast('账户已移除', 'success');
    await loadAccounts();
    await loadStats();
  } catch (e) {
    showToast(`删除失败: ${e.message}`, 'error');
  }
}

// ===================== DELETE OPERATIONS =====================
async function handleDeleteSelected() {
  if (state.selectedUids.size === 0) return;

  const count = state.selectedUids.size;
  const confirmed = await showConfirm(
    '删除邮件',
    `确定要删除选中的 ${count} 封邮件吗？\n邮件将被移至垃圾箱。`,
    '🗑️'
  );
  if (!confirmed) return;

  showLoading('正在删除邮件...');

  try {
    // Group by account and folder
    const groups = {};
    state.emails.filter(e => state.selectedUids.has(e.uid)).forEach(e => {
      const key = `${e.accountEmail}|${e.folder}`;
      if (!groups[key]) groups[key] = { accountEmail: e.accountEmail, folder: e.folder, uids: [] };
      groups[key].uids.push(e.uid);
    });

    for (const group of Object.values(groups)) {
      await api('/api/emails/delete', {
        method: 'POST',
        body: group,
      });
    }

    state.selectedUids.clear();
    hideLoading();
    showToast(`已删除 ${count} 封邮件`, 'success');

    await loadEmails();
    await loadStats();
  } catch (e) {
    hideLoading();
    showToast(`删除失败: ${e.message}`, 'error');
  }
}

async function handleDeleteCategory() {
  const cat = state.emailFilter.category;
  if (!cat) {
    showToast('请先选择一个类别', 'error');
    return;
  }

  const catInfo = state.categories.find(c => c.id === cat);
  const catName = catInfo ? `${catInfo.icon} ${catInfo.name}` : cat;

  const confirmed = await showConfirm(
    '清空类别',
    `确定要删除"${catName}"中的所有邮件吗？\n邮件将被移至垃圾箱。`,
    '🧹'
  );
  if (!confirmed) return;

  showLoading(`正在清空 ${catName}...`);

  try {
    const result = await api('/api/emails/delete-category', {
      method: 'POST',
      body: { categoryId: cat },
    });

    hideLoading();
    showToast(`已删除 ${result.count} 封邮件`, 'success');

    await loadEmails();
    await loadStats();
    buildCategoryTabs();
  } catch (e) {
    hideLoading();
    showToast(`删除失败: ${e.message}`, 'error');
  }
}

async function deleteCategoryFromDashboard(categoryId) {
  const catInfo = state.categories.find(c => c.id === categoryId);
  const catName = catInfo ? `${catInfo.icon} ${catInfo.name}` : categoryId;
  const count = state.stats?.categories?.[categoryId] || 0;

  if (count === 0) {
    showToast('此类别没有邮件', 'info');
    return;
  }

  const confirmed = await showConfirm(
    '清空类别',
    `确定要删除"${catName}"中的 ${count} 封邮件吗？\n邮件将被移至垃圾箱。`,
    '🧹'
  );
  if (!confirmed) return;

  showLoading(`正在清空 ${catName}...`);

  try {
    const result = await api('/api/emails/delete-category', {
      method: 'POST',
      body: { categoryId },
    });

    hideLoading();
    showToast(`已删除 ${result.count} 封邮件`, 'success');
    await loadStats();
  } catch (e) {
    hideLoading();
    showToast(`删除失败: ${e.message}`, 'error');
  }
}

// ===================== RENDERING =====================
function showDashboardContent() {
  document.getElementById('dashboard-empty').style.display = 'none';
  document.getElementById('dashboard-content').style.display = 'block';
}

function hideDashboardContent() {
  document.getElementById('dashboard-empty').style.display = 'flex';
  document.getElementById('dashboard-content').style.display = 'none';
}

function renderDashboard() {
  if (!state.stats) return;

  // Stats cards
  document.getElementById('stat-total').textContent = state.stats.total.toLocaleString();
  document.getElementById('stat-unread').textContent = state.stats.unread.toLocaleString();
  document.getElementById('stat-size').textContent = formatSize(state.stats.totalSize);
  document.getElementById('stat-accounts').textContent = state.accounts.length;

  // Category grid
  renderCategoryGrid();

  // Charts
  renderCategoryChart();
  renderTimelineChart();

  // Top senders
  renderTopSenders();
}

function renderCategoryGrid() {
  const grid = document.getElementById('category-grid');
  grid.innerHTML = '';

  state.categories.forEach(cat => {
    const count = state.stats?.categories?.[cat.id] || 0;
    const size = state.stats?.sizeByCategory?.[cat.id] || 0;

    const card = document.createElement('div');
    card.className = 'category-card';
    card.innerHTML = `
      <div class="category-card-header">
        <div class="category-icon-name">
          <span class="category-card-icon">${cat.icon}</span>
          <span class="category-card-name">${cat.name}</span>
        </div>
      </div>
      <div class="category-card-count">${count}</div>
      <div class="category-card-size">${formatSize(size)}</div>
      ${count > 0 ? `<button class="btn btn-danger-outline btn-sm btn-delete-cat" onclick="event.stopPropagation(); deleteCategoryFromDashboard('${cat.id}')">🗑️ 清空</button>` : ''}
      <div class="category-card-bar" style="background: ${cat.color}"></div>
    `;

    card.addEventListener('click', () => {
      state.emailFilter.category = cat.id;
      state.emailFilter.page = 1;
      switchView('emails');
    });

    grid.appendChild(card);
  });
}

function renderCategoryChart() {
  const ctx = document.getElementById('chart-categories');
  if (!ctx) return;

  if (state.charts.categories) {
    state.charts.categories.destroy();
  }

  const labels = [];
  const data = [];
  const colors = [];

  state.categories.forEach(cat => {
    const count = state.stats?.categories?.[cat.id] || 0;
    if (count > 0) {
      labels.push(`${cat.icon} ${cat.name}`);
      data.push(count);
      colors.push(cat.color);
    }
  });

  // Store category IDs for click mapping
  const categoryIds = [];
  state.categories.forEach(cat => {
    const count = state.stats?.categories?.[cat.id] || 0;
    if (count > 0) {
      categoryIds.push(cat.id);
    }
  });

  state.charts.categories = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels,
      datasets: [{
        data,
        backgroundColor: colors,
        borderColor: 'rgba(10, 14, 23, 0.8)',
        borderWidth: 3,
        hoverOffset: 8,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '62%',
      onClick: (event, elements) => {
        if (elements.length > 0) {
          const idx = elements[0].index;
          const catId = categoryIds[idx];
          if (catId) {
            state.emailFilter.category = catId;
            state.emailFilter.page = 1;
            switchView('emails');
          }
        }
      },
      plugins: {
        legend: {
          position: 'right',
          labels: {
            color: '#94a3b8',
            font: { family: 'Inter', size: 12 },
            padding: 12,
            usePointStyle: true,
            pointStyleWidth: 10,
          },
        },
        tooltip: {
          backgroundColor: 'rgba(15, 23, 42, 0.95)',
          titleColor: '#f1f5f9',
          bodyColor: '#94a3b8',
          borderColor: 'rgba(255,255,255,0.08)',
          borderWidth: 1,
          cornerRadius: 8,
          padding: 12,
          callbacks: {
            label: (ctx) => ` ${ctx.label}: ${ctx.parsed} 封 (点击查看)`,
          },
        },
      },
    },
  });
}

function renderTimelineChart() {
  const ctx = document.getElementById('chart-timeline');
  if (!ctx) return;

  if (state.charts.timeline) {
    state.charts.timeline.destroy();
  }

  const timeline = state.stats?.timeline || {};
  const sortedDates = Object.keys(timeline).sort();
  const labels = sortedDates.map(d => {
    const date = new Date(d);
    return `${date.getMonth() + 1}/${date.getDate()}`;
  });
  const data = sortedDates.map(d => timeline[d]);

  state.charts.timeline = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: '邮件数量',
        data,
        borderColor: '#6366f1',
        backgroundColor: 'rgba(99, 102, 241, 0.1)',
        fill: true,
        tension: 0.4,
        borderWidth: 2,
        pointRadius: 3,
        pointHoverRadius: 6,
        pointBackgroundColor: '#6366f1',
        pointBorderColor: '#0a0e17',
        pointBorderWidth: 2,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: {
          grid: { color: 'rgba(255,255,255,0.04)' },
          ticks: { color: '#64748b', font: { size: 11 } },
        },
        y: {
          beginAtZero: true,
          grid: { color: 'rgba(255,255,255,0.04)' },
          ticks: { color: '#64748b', font: { size: 11 }, stepSize: 1 },
        },
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: 'rgba(15, 23, 42, 0.95)',
          titleColor: '#f1f5f9',
          bodyColor: '#94a3b8',
          borderColor: 'rgba(255,255,255,0.08)',
          borderWidth: 1,
          cornerRadius: 8,
          padding: 12,
        },
      },
    },
  });
}

function renderTopSenders() {
  const list = document.getElementById('senders-list');
  if (!list) return;
  list.innerHTML = '';

  const senders = state.stats?.topSenders || [];
  const maxCount = senders.length > 0 ? senders[0].count : 1;

  senders.forEach((sender, i) => {
    const item = document.createElement('div');
    item.className = 'sender-item';
    const barWidth = (sender.count / maxCount * 100).toFixed(1);
    item.innerHTML = `
      <span class="sender-rank ${i < 3 ? 'top-3' : ''}">${i + 1}</span>
      <span class="sender-name">${escapeHtml(sender.name)}</span>
      <div class="sender-bar-bg">
        <div class="sender-bar" style="width: ${barWidth}%"></div>
      </div>
      <span class="sender-count">${sender.count} 封</span>
    `;
    list.appendChild(item);
  });

  if (senders.length === 0) {
    list.innerHTML = '<div style="text-align:center; padding:20px; color: var(--text-muted);">暂无数据</div>';
  }
}

function buildCategoryTabs() {
  const tabs = document.getElementById('category-tabs');
  tabs.innerHTML = '';

  // "All" tab
  const allTab = document.createElement('button');
  allTab.className = `category-tab ${!state.emailFilter.category ? 'active' : ''}`;
  allTab.innerHTML = `📨 全部 <span class="category-tab-count">${state.stats?.total || 0}</span>`;
  allTab.addEventListener('click', () => {
    state.emailFilter.category = null;
    state.emailFilter.page = 1;
    buildCategoryTabs();
    loadEmails();
  });
  tabs.appendChild(allTab);

  state.categories.forEach(cat => {
    const count = state.stats?.categories?.[cat.id] || 0;
    const tab = document.createElement('button');
    tab.className = `category-tab ${state.emailFilter.category === cat.id ? 'active' : ''}`;
    tab.innerHTML = `${cat.icon} ${cat.name} <span class="category-tab-count">${count}</span>`;
    tab.addEventListener('click', () => {
      state.emailFilter.category = cat.id;
      state.emailFilter.page = 1;
      buildCategoryTabs();
      loadEmails();
    });
    tabs.appendChild(tab);
  });

  updateDeleteButtons();
}

function renderEmailList() {
  const list = document.getElementById('email-list');
  list.innerHTML = '';

  if (state.emails.length === 0) {
    list.innerHTML = '<div class="email-list-empty"><p>暂无邮件</p></div>';
    return;
  }

  state.emails.forEach(email => {
    const item = document.createElement('div');
    item.className = `email-item ${state.selectedUids.has(email.uid) ? 'selected' : ''} ${!email.seen ? 'unread' : ''}`;
    
    const catColor = email.category?.color || '#6b7280';
    
    item.innerHTML = `
      <label class="email-checkbox checkbox-label" onclick="event.stopPropagation()">
        <input type="checkbox" ${state.selectedUids.has(email.uid) ? 'checked' : ''} data-uid="${email.uid}">
      </label>
      <div class="email-category-dot" style="background: ${catColor}"></div>
      <div class="email-content">
        <div class="email-top-row">
          <span class="email-sender">${escapeHtml(email.fromName || email.from)}</span>
          <span class="email-date">${formatDate(email.date)}</span>
        </div>
        <div class="email-subject">${escapeHtml(email.subject)}</div>
        <div class="email-snippet">${escapeHtml(email.snippet || '')}</div>
      </div>
      <div class="email-meta">
        ${email.hasAttachments ? '<span class="email-attachment-icon">📎</span>' : ''}
        <span class="email-size">${formatSize(email.size)}</span>
      </div>
    `;

    // Checkbox change
    const checkbox = item.querySelector('input[type="checkbox"]');
    checkbox.addEventListener('change', (e) => {
      if (e.target.checked) {
        state.selectedUids.add(email.uid);
        item.classList.add('selected');
      } else {
        state.selectedUids.delete(email.uid);
        item.classList.remove('selected');
      }
      updateDeleteButtons();
    });

    // Click to preview
    item.addEventListener('click', (e) => {
      if (e.target.type === 'checkbox' || e.target.closest('.email-checkbox')) return;
      showPreview(email);
    });

    list.appendChild(item);
  });
}

function renderPagination() {
  const pagination = document.getElementById('pagination');
  if (state.emailTotalPages <= 1) {
    pagination.style.display = 'none';
    return;
  }
  pagination.style.display = 'flex';
  document.getElementById('page-info').textContent =
    `${state.emailFilter.page} / ${state.emailTotalPages} (共 ${state.emailTotal} 封)`;

  document.getElementById('btn-prev-page').disabled = state.emailFilter.page <= 1;
  document.getElementById('btn-next-page').disabled = state.emailFilter.page >= state.emailTotalPages;
}

function renderAccountList() {
  const list = document.getElementById('account-list-settings');
  list.innerHTML = '';

  if (state.accounts.length === 0) {
    list.innerHTML = '<div style="text-align:center; padding:20px; color: var(--text-muted);">尚未添加任何账户</div>';
    return;
  }

  state.accounts.forEach(acc => {
    const card = document.createElement('div');
    card.className = 'account-card';
    card.innerHTML = `
      <div class="account-info">
        <div class="account-avatar-lg">${getInitial(acc.email)}</div>
        <div class="account-details">
          <span class="account-email-text">${escapeHtml(acc.email)}</span>
          <span class="account-provider-text">${acc.providerName} · ${acc.emailCount || 0} 封已缓存</span>
        </div>
      </div>
      <div class="account-actions">
        <button class="btn btn-sm btn-danger-outline" onclick="removeAccount('${acc.id}')">移除</button>
      </div>
    `;
    list.appendChild(card);
  });
}

function renderSidebarAccounts() {
  const list = document.getElementById('account-list-sidebar');
  list.innerHTML = '';

  state.accounts.forEach(acc => {
    const item = document.createElement('div');
    item.className = 'sidebar-account-item';
    item.innerHTML = `
      <div class="account-avatar">${getInitial(acc.email)}</div>
      <span class="account-email-sidebar">${acc.email}</span>
    `;
    list.appendChild(item);
  });
}

function updateDeleteButtons() {
  const btnDelete = document.getElementById('btn-delete-selected');
  const btnDeleteCat = document.getElementById('btn-delete-category');

  if (btnDelete) {
    btnDelete.disabled = state.selectedUids.size === 0;
    if (state.selectedUids.size > 0) {
      btnDelete.textContent = `🗑️ 删除选中 (${state.selectedUids.size})`;
    } else {
      btnDelete.textContent = '🗑️ 删除选中';
    }
  }

  if (btnDeleteCat) {
    btnDeleteCat.disabled = !state.emailFilter.category;
  }
}

// ===================== PREVIEW =====================
function showPreview(email) {
  document.getElementById('preview-subject').textContent = email.subject;
  document.getElementById('preview-meta').innerHTML = `
    <div><strong>发件人:</strong> ${escapeHtml(email.fromName)} &lt;${escapeHtml(email.from)}&gt;</div>
    <div><strong>时间:</strong> ${new Date(email.date).toLocaleString('zh-CN')}</div>
    <div><strong>分类:</strong> ${email.category?.icon || ''} ${email.category?.name || '未分类'}</div>
    ${email.hasAttachments ? `<div><strong>附件:</strong> 📎 ${email.attachmentCount || 0} 个附件</div>` : ''}
  `;
  document.getElementById('preview-body').textContent = email.snippet || '(无内容)';
  document.getElementById('preview-overlay').style.display = 'flex';
}

function closePreview() {
  document.getElementById('preview-overlay').style.display = 'none';
}

// ===================== UI HELPERS =====================
function showLoading(text) {
  document.getElementById('loading-text').textContent = text;
  document.getElementById('loading-progress').textContent = '';
  document.getElementById('loading-overlay').style.display = 'flex';
}

function updateLoading(text) {
  document.getElementById('loading-text').textContent = text;
}

function hideLoading() {
  document.getElementById('loading-overlay').style.display = 'none';
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const icons = { success: '✅', error: '❌', info: 'ℹ️', warning: '⚠️' };

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `
    <span class="toast-icon">${icons[type] || icons.info}</span>
    <span class="toast-text">${escapeHtml(message)}</span>
    <button class="toast-close" onclick="this.parentElement.remove()">✕</button>
  `;

  container.appendChild(toast);
  setTimeout(() => {
    toast.style.transition = 'opacity 0.3s, transform 0.3s';
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(100%)';
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

function showConfirm(title, message, icon = '⚠️') {
  return new Promise((resolve) => {
    document.getElementById('dialog-icon').textContent = icon;
    document.getElementById('dialog-title').textContent = title;
    document.getElementById('dialog-message').textContent = message;
    document.getElementById('dialog-overlay').style.display = 'flex';

    const handleConfirm = () => {
      cleanup();
      resolve(true);
    };
    const handleCancel = () => {
      cleanup();
      resolve(false);
    };
    const cleanup = () => {
      document.getElementById('dialog-overlay').style.display = 'none';
      document.getElementById('dialog-confirm').removeEventListener('click', handleConfirm);
      document.getElementById('dialog-cancel').removeEventListener('click', handleCancel);
    };

    document.getElementById('dialog-confirm').addEventListener('click', handleConfirm);
    document.getElementById('dialog-cancel').addEventListener('click', handleCancel);
  });
}

// ===================== UTILITIES =====================
function formatSize(bytes) {
  if (!bytes || bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return (bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1) + ' ' + units[i];
}

function formatDate(date) {
  const d = new Date(date);
  const now = new Date();
  const diff = now - d;

  if (diff < 60000) return '刚刚';
  if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`;
  if (diff < 604800000) return `${Math.floor(diff / 86400000)} 天前`;

  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function escapeHtml(str) {
  if (!str) return '';
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function getInitial(email) {
  return (email || '?')[0].toUpperCase();
}
