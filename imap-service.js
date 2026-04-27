/**
 * MailSweep — IMAP 服务
 * 管理 IMAP 连接、获取/删除/移动邮件
 */

const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');
const { classifyEmail, CATEGORIES } = require('./classifier');

// Pre-configured IMAP settings for popular providers
const PROVIDER_PRESETS = {
  gmail: {
    name: 'Gmail',
    host: 'imap.gmail.com',
    port: 993,
    secure: true,
    hint: '需要使用"应用专用密码"。前往 Google 账户 → 安全 → 两步验证 → 应用专用密码',
  },
  outlook: {
    name: 'Outlook / Hotmail',
    host: 'outlook.office365.com',
    port: 993,
    secure: true,
    hint: '直接使用邮箱密码，或在安全设置中生成应用密码',
  },
  qq: {
    name: 'QQ邮箱',
    host: 'imap.qq.com',
    port: 993,
    secure: true,
    hint: '需要在 QQ邮箱设置 → 账户 → 开启IMAP → 生成授权码',
  },
  netease163: {
    name: '网易163邮箱',
    host: 'imap.163.com',
    port: 993,
    secure: true,
    hint: '需要在邮箱设置中开启IMAP → 设置客户端授权密码',
  },
  netease126: {
    name: '网易126邮箱',
    host: 'imap.126.com',
    port: 993,
    secure: true,
    hint: '需要在邮箱设置中开启IMAP → 设置客户端授权密码',
  },
  yahoo: {
    name: 'Yahoo Mail',
    host: 'imap.mail.yahoo.com',
    port: 993,
    secure: true,
    hint: '需要生成应用专用密码: Yahoo 账户 → 安全 → 生成应用密码',
  },
  icloud: {
    name: 'iCloud Mail',
    host: 'imap.mail.me.com',
    port: 993,
    secure: true,
    hint: '需要在 Apple ID → 安全 → 应用专用密码 中创建',
  },
  custom: {
    name: '自定义',
    host: '',
    port: 993,
    secure: true,
    hint: '请输入你的 IMAP 服务器地址',
  },
};

/**
 * Create an IMAP client for an account
 */
function createClient(account) {
  const preset = PROVIDER_PRESETS[account.provider] || PROVIDER_PRESETS.custom;
  return new ImapFlow({
    host: account.host || preset.host,
    port: account.port || preset.port,
    secure: account.secure !== undefined ? account.secure : preset.secure,
    auth: {
      user: account.email,
      pass: account.password,
    },
    logger: false, // Suppress verbose IMAP logging
  });
}

/**
 * Test connection to an IMAP server
 */
async function testConnection(account) {
  const client = createClient(account);
  try {
    await client.connect();
    await client.logout();
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

/**
 * Fetch and classify emails from an account
 * @param {Object} account - Account configuration
 * @param {Object} options - Fetch options
 * @param {number} options.limit - Max number of emails to fetch (default: 200)
 * @param {string} options.folder - Mailbox folder (default: 'INBOX')
 * @param {number} options.days - Fetch emails from last N days (default: 30)
 * @param {Function} onProgress - Progress callback(current, total)
 */
async function fetchAndClassify(account, options = {}, onProgress) {
  const client = createClient(account);
  const limit = options.limit || 200;
  const folder = options.folder || 'INBOX';
  const days = options.days || 30;

  const emails = [];

  try {
    await client.connect();

    const lock = await client.getMailboxLock(folder);
    try {
      // Calculate date range
      const since = new Date();
      since.setDate(since.getDate() - days);

      // Search for messages in date range
      const searchResult = await client.search({
        since: since,
      });

      if (!searchResult || searchResult.length === 0) {
        return { emails: [], stats: buildStats([]) };
      }

      // Take only the latest `limit` messages
      const uids = searchResult.slice(-limit);
      const total = uids.length;
      let processed = 0;

      // Fetch messages
      for await (const message of client.fetch(uids, {
        uid: true,
        envelope: true,
        source: true,
        flags: true,
        bodyStructure: true,
        size: true,
      })) {
        try {
          const parsed = await simpleParser(message.source);
          
          const fromAddr = parsed.from?.value?.[0]?.address || '';
          const fromName = parsed.from?.value?.[0]?.name || '';
          
          // Build email object
          const emailObj = {
            uid: message.uid,
            seq: message.seq,
            subject: parsed.subject || '(无主题)',
            from: fromAddr,
            fromName: fromName || fromAddr.split('@')[0],
            to: parsed.to?.text || '',
            date: parsed.date || new Date(),
            text: (parsed.text || '').slice(0, 3000),
            html: parsed.html || '',
            snippet: generateSnippet(parsed.text || parsed.html || ''),
            size: message.size || 0,
            flags: message.flags ? [...message.flags] : [],
            seen: message.flags?.has('\\Seen') || false,
            folder: folder,
            accountEmail: account.email,
            headers: {
              'list-unsubscribe': parsed.headers?.get('list-unsubscribe') || null,
            },
            hasAttachments: parsed.attachments?.length > 0,
            attachmentCount: parsed.attachments?.length || 0,
          };

          // Classify
          emailObj.category = classifyEmail(emailObj);

          emails.push(emailObj);

          processed++;
          if (onProgress) {
            onProgress(processed, total);
          }
        } catch (parseErr) {
          // Skip malformed emails
          console.error(`Failed to parse email UID ${message.uid}:`, parseErr.message);
          processed++;
        }
      }
    } finally {
      lock.release();
    }

    // Also fetch from Spam/Junk if it's a standard fetch
    if (folder === 'INBOX') {
      try {
        const spamFolders = ['[Gmail]/Spam', 'Junk', 'Spam', 'SPAM', '垃圾邮件'];
        for (const spamFolder of spamFolders) {
          try {
            const spamLock = await client.getMailboxLock(spamFolder);
            try {
              const since = new Date();
              since.setDate(since.getDate() - days);
              const spamSearch = await client.search({ since });
              if (spamSearch && spamSearch.length > 0) {
                const spamUids = spamSearch.slice(-50); // Limit spam
                for await (const message of client.fetch(spamUids, {
                  uid: true,
                  envelope: true,
                  source: true,
                  size: true,
                })) {
                  try {
                    const parsed = await simpleParser(message.source);
                    const fromAddr = parsed.from?.value?.[0]?.address || '';
                    emails.push({
                      uid: message.uid,
                      subject: parsed.subject || '(无主题)',
                      from: fromAddr,
                      fromName: parsed.from?.value?.[0]?.name || fromAddr.split('@')[0],
                      date: parsed.date || new Date(),
                      snippet: generateSnippet(parsed.text || ''),
                      size: message.size || 0,
                      seen: true,
                      folder: spamFolder,
                      accountEmail: account.email,
                      category: CATEGORIES.SPAM,
                      hasAttachments: parsed.attachments?.length > 0,
                      headers: {},
                    });
                  } catch (e) { /* skip */ }
                }
              }
            } finally {
              spamLock.release();
            }
            break; // Found a valid spam folder, stop trying
          } catch (e) {
            // This spam folder doesn't exist, try next
          }
        }
      } catch (e) {
        // No spam folder accessible
      }
    }

    await client.logout();
  } catch (err) {
    try { await client.logout(); } catch (e) { /* ignore */ }
    throw err;
  }

  // Sort by date descending
  emails.sort((a, b) => new Date(b.date) - new Date(a.date));

  return {
    emails,
    stats: buildStats(emails),
  };
}

/**
 * Delete (move to Trash) multiple emails
 */
async function deleteEmails(account, uids, folder = 'INBOX', permanent = false) {
  const client = createClient(account);
  
  try {
    await client.connect();
    const lock = await client.getMailboxLock(folder);
    
    try {
      if (permanent) {
        await client.messageDelete(uids, { uid: true });
      } else {
        // Try to move to Trash
        const trashFolders = ['[Gmail]/Trash', 'Trash', 'Deleted Items', 'Deleted', '已删除'];
        let moved = false;
        
        for (const trashFolder of trashFolders) {
          try {
            await client.messageMove(uids, trashFolder, { uid: true });
            moved = true;
            break;
          } catch (e) {
            // Try next trash folder name
          }
        }
        
        if (!moved) {
          // Fallback: flag as deleted
          await client.messageFlagsAdd(uids, ['\\Deleted'], { uid: true });
          await client.messageDelete(uids, { uid: true });
        }
      }
    } finally {
      lock.release();
    }
    
    await client.logout();
    return { success: true, count: uids.length };
  } catch (err) {
    try { await client.logout(); } catch (e) { /* ignore */ }
    throw err;
  }
}

/**
 * List available mailboxes/folders
 */
async function listFolders(account) {
  const client = createClient(account);
  try {
    await client.connect();
    const folders = await client.list();
    await client.logout();
    return folders.map(f => ({
      path: f.path,
      name: f.name,
      specialUse: f.specialUse || null,
      delimiter: f.delimiter,
    }));
  } catch (err) {
    try { await client.logout(); } catch (e) { /* ignore */ }
    throw err;
  }
}

/**
 * Generate a short snippet from email content
 */
function generateSnippet(content, maxLength = 150) {
  // Strip HTML tags
  let text = content.replace(/<[^>]+>/g, ' ');
  // Normalize whitespace
  text = text.replace(/\s+/g, ' ').trim();
  if (text.length > maxLength) {
    return text.slice(0, maxLength) + '...';
  }
  return text;
}

/**
 * Build statistics from classified emails
 */
function buildStats(emails) {
  const stats = {
    total: emails.length,
    categories: {},
    topSenders: {},
    sizeByCategory: {},
    timeline: {},
  };

  // Initialize categories
  Object.values(CATEGORIES).forEach(cat => {
    stats.categories[cat.id] = 0;
    stats.sizeByCategory[cat.id] = 0;
  });

  emails.forEach(email => {
    const catId = email.category?.id || 'personal';
    stats.categories[catId] = (stats.categories[catId] || 0) + 1;
    stats.sizeByCategory[catId] = (stats.sizeByCategory[catId] || 0) + (email.size || 0);

    // Track senders
    const sender = email.fromName || email.from;
    stats.topSenders[sender] = (stats.topSenders[sender] || 0) + 1;

    // Timeline (by date)
    const dateKey = new Date(email.date).toISOString().split('T')[0];
    stats.timeline[dateKey] = (stats.timeline[dateKey] || 0) + 1;
  });

  // Sort top senders
  stats.topSenders = Object.entries(stats.topSenders)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([name, count]) => ({ name, count }));

  return stats;
}

module.exports = {
  PROVIDER_PRESETS,
  createClient,
  testConnection,
  fetchAndClassify,
  deleteEmails,
  listFolders,
};
