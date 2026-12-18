# 相对上游的改动

上游仓库：https://github.com/maillab/cloud-mail

本仓库基于上游 `main`（v3.6.1 及之后提交，包含自动初始化数据库、图片代理修复等）。

## 账号分组与排序

- `account` 表增加 `group_id`，新增 `account_group` 表；分组归属于用户，支持先创建空分组。
- 新增接口：
  - `GET /account/allList`
  - `GET /account/groupList`
  - `POST /account/groupAdd`
  - `PUT /account/groupRename`
  - `DELETE /account/groupDelete`
  - `PUT /account/setGroup`
  - `PUT /account/setGroupBatch`
  - `PUT /account/setOrder`
- 左侧账号栏支持：
  - 分组标题折叠/展开
  - 按邮箱搜索
  - 新建、重命名、删除分组
  - 勾选多个邮箱批量设置分组
  - 长按账号卡片约 0.4 秒后拖动排序；拖到分组标题可移入该分组
- 数据库变更在首次请求时自动执行（`SETTING_VERSION = 302`）。

## Telegram 推送加固

- 单条消息内容过长时截断
- HTML 解析失败时降级为纯文本 / 极简文本重试
- `chat_id` 去空白并过滤空值
- 生成查看链接失败不阻断推送
- `web_app` 按钮仅在 URL 为 `https` 时使用
- 保留上游 v3.6 的 Telegram XSS 修复和邮件图片代理预览

## 转发规则兼容

- 上游 v3.5 起“规则转发”只按用户登录邮箱匹配 `rule_email`；旧配置里填的是收件邮箱时会漏推。
- 现同时按**用户登录邮箱**和**收件地址**匹配，兼容旧版规则配置（站内邮件与入站邮件均适用）。

## 部署说明

本仓库不包含任何个人部署信息（域名、D1/KV ID、jwt 密钥、Telegram 凭证等）。
本地部署请自行创建 `wrangler.deploy.toml`（已在 `.gitignore` 中忽略）。

默认的 `mail-worker/wrangler.toml` 没有填写 D1/KV 绑定。为避免 Cloudflare
Workers Builds 在推送后自动用它覆盖线上 Worker、导致绑定丢失，`[build]`
命令会检测 `WORKERS_CI` 环境变量并拒绝在 Workers Builds 中部署。请使用包含
完整绑定的 `wrangler.deploy.toml` 手动部署，或在 Workers Builds 中配置正确的
部署命令与绑定。

## 验证码点击复制

- 阅读邮件时自动提取疑似验证码（4-8 位数字，支持中间带空格/连字符；并参考 AI 识别的验证码）。
- 邮件正文中命中的验证码会高亮显示，点击即可复制到剪贴板。
- 自动跳过链接、按钮、脚本和样式等区域，避免破坏原有邮件排版。
