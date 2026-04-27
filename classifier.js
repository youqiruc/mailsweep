/**
 * MailSweep — 邮件分类引擎
 * 基于规则的邮件自动分类（关键词 + 发件人 + 邮件头）
 */

const CATEGORIES = {
  VERIFICATION: {
    id: 'verification',
    name: '验证码',
    icon: '🔑',
    color: '#6C5CE7',
    priority: 1,
  },
  PROMOTION: {
    id: 'promotion',
    name: '推广营销',
    icon: '📢',
    color: '#E17055',
    priority: 2,
  },
  SOCIAL: {
    id: 'social',
    name: '社交通知',
    icon: '🔔',
    color: '#00B894',
    priority: 3,
  },
  NEWSLETTER: {
    id: 'newsletter',
    name: '订阅/新闻',
    icon: '📰',
    color: '#0984E3',
    priority: 4,
  },
  TRANSACTION: {
    id: 'transaction',
    name: '交易/收据',
    icon: '💰',
    color: '#FDCB6E',
    priority: 5,
  },
  SPAM: {
    id: 'spam',
    name: '垃圾邮件',
    icon: '⚠️',
    color: '#D63031',
    priority: 6,
  },
  PERSONAL: {
    id: 'personal',
    name: '个人/其他',
    icon: '📬',
    color: '#636E72',
    priority: 7,
  },
};

// ---- Verification Code patterns ----
const VERIFICATION_KEYWORDS = [
  // Chinese
  '验证码', '校验码', '确认码', '安全码', '动态码', '短信码',
  '认证码', '激活码', '邀请码', '提取码',
  // English
  'verification code', 'verify your', 'confirm your email',
  'one-time password', 'one-time code', 'otp', 'passcode',
  'security code', 'confirmation code', 'activation',
  'verify your account', 'confirm your account',
  'two-factor', '2fa', 'two-step',
  'sign-in code', 'login code', 'access code',
];

// ---- Promotion / Marketing patterns ----
const PROMOTION_KEYWORDS = [
  // Chinese
  '促销', '优惠', '折扣', '满减', '特价', '秒杀', '限时',
  '狂欢', '大促', '红包', '返现', '打折', '低至', '半价',
  '免费领', '抢购', '团购', '会员专享', '积分', '赠品',
  '双十一', '618', '黑五', '年货节',
  // English
  'sale', 'offer', 'discount', 'deal', 'promo', 'promotion',
  'save up to', '% off', 'limited time', 'exclusive',
  'flash sale', 'clearance', 'free shipping', 'buy now',
  'don\'t miss', 'hurry', 'last chance', 'act now',
  'unbeatable', 'best price', 'special offer', 'coupon',
  'shop now', 'order now', 'black friday', 'cyber monday',
];

// ---- Social notification sender domains ----
const SOCIAL_DOMAINS = [
  'facebookmail.com', 'facebook.com',
  'twitter.com', 'x.com',
  'linkedin.com', 'linkedinmail.com',
  'instagram.com',
  'pinterest.com',
  'reddit.com', 'redditmail.com',
  'tiktok.com',
  'youtube.com',
  'discord.com', 'discordapp.com',
  'slack.com',
  'telegram.org',
  'whatsapp.com',
  'wechat.com', 'weixin.qq.com',
  'weibo.com', 'weibo.cn',
  'zhihu.com',
  'douban.com',
  'xiaohongshu.com',
  'bilibili.com',
  'github.com',
  'gitlab.com',
  'medium.com',
  'quora.com',
  'tumblr.com',
  'snapchat.com',
];

const SOCIAL_KEYWORDS = [
  'commented on', 'liked your', 'followed you', 'mentioned you',
  'tagged you', 'shared your', 'replied to', 'reacted to',
  'new follower', 'friend request', 'connection request',
  'invited you', 'new message from',
  '关注了你', '评论了', '点赞', '提到了你', '回复了你',
  '新粉丝', '好友请求', '私信',
];

// ---- Newsletter patterns ----
const NEWSLETTER_KEYWORDS = [
  'newsletter', 'digest', 'weekly', 'monthly', 'daily',
  'roundup', 'recap', 'update', 'bulletin', 'briefing',
  'unsubscribe', 'manage preferences', 'email preferences',
  '订阅', '退订', '周刊', '月刊', '日报', '简报',
  '资讯', '周报', '半月刊',
];

// ---- Transaction patterns ----
const TRANSACTION_KEYWORDS = [
  // Chinese
  '订单', '付款', '支付', '交易', '收据', '发票', '账单',
  '确认订单', '发货通知', '物流', '快递', '签收',
  '退款', '退货', '充值', '转账', '到账',
  // English
  'order confirmation', 'order #', 'invoice', 'receipt',
  'payment', 'transaction', 'purchase', 'billing',
  'shipping confirmation', 'shipped', 'delivered', 'tracking',
  'refund', 'charge', 'statement', 'your order',
];

const TRANSACTION_DOMAINS = [
  'paypal.com', 'stripe.com', 'square.com',
  'amazon.com', 'amazon.cn',
  'taobao.com', 'tmall.com', 'alipay.com',
  'jd.com',
  'apple.com', 'itunes.com',
  'google.com', // Google Pay receipts
  'uber.com', 'ubereats.com',
  'airbnb.com',
  'booking.com',
  'ebay.com',
  'shopify.com',
  'weidian.com',
  'pinduoduo.com', 'pdd.net',
  'meituan.com', 'dianping.com',
  'ele.me',
];

/**
 * Classify a single email
 * @param {Object} email - Parsed email object
 * @param {string} email.subject - Email subject
 * @param {string} email.from - Sender address
 * @param {string} email.fromName - Sender display name
 * @param {string} email.text - Email text content (first 2000 chars)
 * @param {Object} email.headers - Email headers map
 * @param {string} email.folder - Source folder/mailbox name
 * @returns {Object} Category object from CATEGORIES
 */
function classifyEmail(email) {
  const subject = (email.subject || '').toLowerCase();
  const from = (email.from || '').toLowerCase();
  const fromName = (email.fromName || '').toLowerCase();
  const text = (email.text || '').toLowerCase().slice(0, 3000);
  const headers = email.headers || {};
  const folder = (email.folder || '').toLowerCase();

  // --- Step 0: If already in spam/junk folder ---
  if (folder.includes('spam') || folder.includes('junk') || folder.includes('垃圾')) {
    return CATEGORIES.SPAM;
  }

  // --- Step 1: Verification codes (highest priority) ---
  if (matchesAny(subject + ' ' + text, VERIFICATION_KEYWORDS)) {
    // Extra check: verification emails are typically short
    return CATEGORIES.VERIFICATION;
  }

  // --- Step 2: Transactions ---
  const fromDomain = extractDomain(from);
  if (TRANSACTION_DOMAINS.includes(fromDomain)) {
    if (matchesAny(subject + ' ' + text, TRANSACTION_KEYWORDS)) {
      return CATEGORIES.TRANSACTION;
    }
  }
  if (matchesCount(subject + ' ' + text, TRANSACTION_KEYWORDS) >= 2) {
    return CATEGORIES.TRANSACTION;
  }

  // --- Step 3: Social notifications ---
  if (SOCIAL_DOMAINS.includes(fromDomain)) {
    return CATEGORIES.SOCIAL;
  }
  if (matchesAny(subject + ' ' + text, SOCIAL_KEYWORDS)) {
    return CATEGORIES.SOCIAL;
  }

  // --- Step 4: Newsletter ---
  const hasListUnsubscribe = !!(headers['list-unsubscribe'] || headers['List-Unsubscribe']);
  if (hasListUnsubscribe && matchesAny(subject + ' ' + text, NEWSLETTER_KEYWORDS)) {
    return CATEGORIES.NEWSLETTER;
  }

  // --- Step 5: Promotion / Marketing ---
  if (hasListUnsubscribe && matchesCount(subject + ' ' + text, PROMOTION_KEYWORDS) >= 1) {
    return CATEGORIES.PROMOTION;
  }
  if (matchesCount(subject + ' ' + text, PROMOTION_KEYWORDS) >= 2) {
    return CATEGORIES.PROMOTION;
  }

  // --- Step 6: Newsletter fallback (has List-Unsubscribe but didn't match promo) ---
  if (hasListUnsubscribe) {
    return CATEGORIES.NEWSLETTER;
  }

  // --- Default ---
  return CATEGORIES.PERSONAL;
}

/**
 * Check if text matches any keyword in the list
 */
function matchesAny(text, keywords) {
  return keywords.some(kw => text.includes(kw.toLowerCase()));
}

/**
 * Count how many keywords match the text
 */
function matchesCount(text, keywords) {
  return keywords.filter(kw => text.includes(kw.toLowerCase())).length;
}

/**
 * Extract domain from email address
 */
function extractDomain(email) {
  const match = email.match(/@([^>]+)/);
  return match ? match[1].replace(/^.*\.(?=[^.]+\.[^.]+$)/, '') : '';
}

module.exports = { classifyEmail, CATEGORIES };
