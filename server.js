/**
 * MailSweep — Express 服务器
 * REST API + 静态文件服务
 */

const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const {
  PROVIDER_PRESETS,
  testConnection,
  fetchAndClassify,
  deleteEmails,
  listFolders,
} = require('./imap-service');
const { CATEGORIES } = require('./classifier');

const app = express();
const PORT = process.env.PORT || 3847;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// In-memory storage (persisted to file)
const DATA_FILE = path.join(__dirname, '.mailsweep-data.json');
let appData = {
  accounts: [],
  emailCache: {},  // accountEmail -> emails array
};

// Load persisted data
function loadData() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf8');
      const loaded = JSON.parse(raw);
      appData.accounts = loaded.accounts || [];
      // Don't load email cache from disk to save memory
    }
  } catch (e) {
    console.error('Failed to load data:', e.message);
  }
}

// Save data (only accounts, not email cache)
function saveData() {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify({
      accounts: appData.accounts.map(a => ({
        ...a,
        // Don't persist password in plain text - in production use keychain
      })),
    }, null, 2));
  } catch (e) {
    console.error('Failed to save data:', e.message);
  }
}

loadData();

// ==================== API ROUTES ====================

/**
 * GET /api/providers - Get available email provider presets
 */
app.get('/api/providers', (req, res) => {
  const providers = Object.entries(PROVIDER_PRESETS).map(([key, val]) => ({
    id: key,
    ...val,
  }));
  res.json(providers);
});

/**
 * GET /api/categories - Get all category definitions
 */
app.get('/api/categories', (req, res) => {
  res.json(Object.values(CATEGORIES));
});

/**
 * POST /api/accounts - Add a new email account
 */
app.post('/api/accounts', async (req, res) => {
  const { email, password, provider, host, port, secure } = req.body;
  
  if (!email || !password || !provider) {
    return res.status(400).json({ error: '请填写邮箱地址、密码和邮箱类型' });
  }

  // Check duplicate
  if (appData.accounts.find(a => a.email === email)) {
    return res.status(400).json({ error: '该邮箱已添加' });
  }

  const account = { email, password, provider, host, port, secure };

  // Test connection
  const result = await testConnection(account);
  if (!result.success) {
    return res.status(400).json({ 
      error: `连接失败: ${result.error}`,
      hint: PROVIDER_PRESETS[provider]?.hint || '',
    });
  }

  account.id = Date.now().toString();
  account.addedAt = new Date().toISOString();
  appData.accounts.push(account);
  saveData();

  res.json({
    success: true,
    account: { id: account.id, email: account.email, provider: account.provider },
  });
});

/**
 * GET /api/accounts - List all accounts (without passwords)
 */
app.get('/api/accounts', (req, res) => {
  const safe = appData.accounts.map(a => ({
    id: a.id,
    email: a.email,
    provider: a.provider,
    addedAt: a.addedAt,
    providerName: PROVIDER_PRESETS[a.provider]?.name || a.provider,
    emailCount: (appData.emailCache[a.email] || []).length,
  }));
  res.json(safe);
});

/**
 * DELETE /api/accounts/:id - Remove an account
 */
app.delete('/api/accounts/:id', (req, res) => {
  const idx = appData.accounts.findIndex(a => a.id === req.params.id);
  if (idx === -1) {
    return res.status(404).json({ error: '账户不存在' });
  }
  const removed = appData.accounts.splice(idx, 1)[0];
  delete appData.emailCache[removed.email];
  saveData();
  res.json({ success: true });
});

/**
 * POST /api/emails/fetch - Fetch and classify emails from an account
 */
app.post('/api/emails/fetch', async (req, res) => {
  const { accountId, limit = 200, days = 30 } = req.body;
  
  const account = appData.accounts.find(a => a.id === accountId);
  if (!account) {
    return res.status(404).json({ error: '账户不存在' });
  }

  try {
    const result = await fetchAndClassify(account, { limit, days });
    
    // Cache emails
    appData.emailCache[account.email] = result.emails;

    res.json({
      success: true,
      count: result.emails.length,
      stats: result.stats,
    });
  } catch (err) {
    res.status(500).json({ error: `获取邮件失败: ${err.message}` });
  }
});

/**
 * GET /api/emails - Get cached emails with optional filtering
 */
app.get('/api/emails', (req, res) => {
  const { account, category, search, page = 1, pageSize = 50 } = req.query;
  
  let emails = [];
  
  if (account) {
    emails = appData.emailCache[account] || [];
  } else {
    // All accounts
    Object.values(appData.emailCache).forEach(arr => {
      emails = emails.concat(arr);
    });
  }

  // Filter by category
  if (category) {
    emails = emails.filter(e => e.category?.id === category);
  }

  // Search
  if (search) {
    const q = search.toLowerCase();
    emails = emails.filter(e => 
      (e.subject || '').toLowerCase().includes(q) ||
      (e.from || '').toLowerCase().includes(q) ||
      (e.fromName || '').toLowerCase().includes(q) ||
      (e.snippet || '').toLowerCase().includes(q)
    );
  }

  // Sort by date descending
  emails.sort((a, b) => new Date(b.date) - new Date(a.date));

  // Paginate
  const total = emails.length;
  const start = (page - 1) * pageSize;
  const paged = emails.slice(start, start + parseInt(pageSize));

  // Strip heavy fields for list view
  const light = paged.map(e => ({
    uid: e.uid,
    subject: e.subject,
    from: e.from,
    fromName: e.fromName,
    date: e.date,
    snippet: e.snippet,
    size: e.size,
    seen: e.seen,
    folder: e.folder,
    accountEmail: e.accountEmail,
    category: e.category,
    hasAttachments: e.hasAttachments,
  }));

  res.json({
    emails: light,
    total,
    page: parseInt(page),
    pageSize: parseInt(pageSize),
    totalPages: Math.ceil(total / pageSize),
  });
});

/**
 * GET /api/stats - Get aggregated statistics
 */
app.get('/api/stats', (req, res) => {
  const { account } = req.query;
  
  let emails = [];
  if (account) {
    emails = appData.emailCache[account] || [];
  } else {
    Object.values(appData.emailCache).forEach(arr => {
      emails = emails.concat(arr);
    });
  }

  const stats = {
    total: emails.length,
    categories: {},
    topSenders: {},
    sizeByCategory: {},
    timeline: {},
    unread: 0,
    totalSize: 0,
  };

  Object.values(CATEGORIES).forEach(cat => {
    stats.categories[cat.id] = 0;
    stats.sizeByCategory[cat.id] = 0;
  });

  emails.forEach(email => {
    const catId = email.category?.id || 'personal';
    stats.categories[catId] = (stats.categories[catId] || 0) + 1;
    stats.sizeByCategory[catId] = (stats.sizeByCategory[catId] || 0) + (email.size || 0);

    if (!email.seen) stats.unread++;
    stats.totalSize += email.size || 0;

    const sender = email.fromName || email.from;
    stats.topSenders[sender] = (stats.topSenders[sender] || 0) + 1;

    const dateKey = new Date(email.date).toISOString().split('T')[0];
    stats.timeline[dateKey] = (stats.timeline[dateKey] || 0) + 1;
  });

  stats.topSenders = Object.entries(stats.topSenders)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([name, count]) => ({ name, count }));

  res.json(stats);
});

/**
 * POST /api/emails/delete - Batch delete emails
 */
app.post('/api/emails/delete', async (req, res) => {
  const { accountEmail, uids, folder = 'INBOX', permanent = false } = req.body;
  
  if (!uids || uids.length === 0) {
    return res.status(400).json({ error: '请选择要删除的邮件' });
  }

  const account = appData.accounts.find(a => a.email === accountEmail);
  if (!account) {
    return res.status(404).json({ error: '账户不存在' });
  }

  try {
    const result = await deleteEmails(account, uids, folder, permanent);
    
    // Remove from cache
    if (appData.emailCache[accountEmail]) {
      appData.emailCache[accountEmail] = appData.emailCache[accountEmail].filter(
        e => !uids.includes(e.uid) || e.folder !== folder
      );
    }

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: `删除失败: ${err.message}` });
  }
});

/**
 * POST /api/emails/delete-category - Delete all emails in a category
 */
app.post('/api/emails/delete-category', async (req, res) => {
  const { accountEmail, categoryId, permanent = false } = req.body;
  
  let emails = [];
  if (accountEmail) {
    emails = (appData.emailCache[accountEmail] || []).filter(
      e => e.category?.id === categoryId
    );
  } else {
    // All accounts
    Object.entries(appData.emailCache).forEach(([email, arr]) => {
      const filtered = arr.filter(e => e.category?.id === categoryId);
      filtered.forEach(e => { e._accountEmail = email; });
      emails = emails.concat(filtered);
    });
  }

  if (emails.length === 0) {
    return res.json({ success: true, count: 0, message: '没有可删除的邮件' });
  }

  // Group by account and folder
  const groups = {};
  emails.forEach(e => {
    const key = `${e.accountEmail || e._accountEmail}|${e.folder}`;
    if (!groups[key]) groups[key] = { accountEmail: e.accountEmail || e._accountEmail, folder: e.folder, uids: [] };
    groups[key].uids.push(e.uid);
  });

  let totalDeleted = 0;
  const errors = [];

  for (const group of Object.values(groups)) {
    const account = appData.accounts.find(a => a.email === group.accountEmail);
    if (!account) continue;

    try {
      await deleteEmails(account, group.uids, group.folder, permanent);
      totalDeleted += group.uids.length;
      
      // Remove from cache
      if (appData.emailCache[group.accountEmail]) {
        const uidSet = new Set(group.uids);
        appData.emailCache[group.accountEmail] = appData.emailCache[group.accountEmail].filter(
          e => !(uidSet.has(e.uid) && e.folder === group.folder)
        );
      }
    } catch (err) {
      errors.push(`${group.accountEmail}: ${err.message}`);
    }
  }

  res.json({
    success: errors.length === 0,
    count: totalDeleted,
    errors: errors.length > 0 ? errors : undefined,
  });
});

// Catch-all: serve index.html for SPA routing
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Start server
app.listen(PORT, () => {
  console.log(`\n  ╔══════════════════════════════════════╗`);
  console.log(`  ║     📧 MailSweep 智能邮件管理工具     ║`);
  console.log(`  ╠══════════════════════════════════════╣`);
  console.log(`  ║  🌐 http://localhost:${PORT}            ║`);
  console.log(`  ║  按 Ctrl+C 停止服务                   ║`);
  console.log(`  ╚══════════════════════════════════════╝\n`);
});
