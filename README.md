# MailSweep 📧

智能邮件管理工具 — 自动分类、批量清理你的收件箱。

![MailSweep Screenshot](https://img.shields.io/badge/Platform-macOS-blue) ![License](https://img.shields.io/badge/License-MIT-green)

## ✨ 功能

- 📊 **7 类邮件自动分类**: 验证码、推广营销、社交通知、订阅/新闻、交易/收据、垃圾邮件、个人/其他
- 🗑️ **批量一键删除**: 按类别快速清空，支持全选/反选
- 📈 **数据仪表盘**: 分类饼图、时间趋势、发件人排行
- 🔍 **邮件搜索与筛选**: 按发件人、主题、日期筛选
- 📧 **多邮箱支持**: Gmail、QQ邮箱、网易163/126、Outlook、Yahoo、iCloud
- 🔒 **隐私安全**: 完全本地运行，数据不上传任何服务器

## 📦 安装

### macOS 客户端

从 [Releases](https://github.com/youqiruc/mailsweep/releases) 下载最新的 `.dmg` 文件，拖入 Applications 即可使用。

### 从源码运行

```bash
git clone https://github.com/youqiruc/mailsweep.git
cd mailsweep
npm install
npm start
```

## 🔧 配置邮箱

### Gmail
1. 前往 [Google 应用专用密码](https://myaccount.google.com/apppasswords)
2. 生成应用专用密码
3. 在 MailSweep 设置中选择 Gmail，填入邮箱和应用专用密码

### QQ 邮箱
1. 登录 QQ 邮箱网页版 → 设置 → 账户
2. 开启 IMAP 服务，获取授权码
3. 在 MailSweep 中使用授权码作为密码

### 网易 163/126
1. 登录邮箱 → 设置 → POP3/SMTP/IMAP
2. 开启 IMAP，设置客户端授权密码

## 🛠 技术栈

- **Electron** — macOS 桌面客户端
- **Node.js + Express** — 后端 API
- **ImapFlow** — IMAP 协议连接
- **mailparser** — 邮件解析
- **Chart.js** — 数据可视化

## 📄 License

MIT
