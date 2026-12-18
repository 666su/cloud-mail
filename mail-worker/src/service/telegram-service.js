import orm from '../entity/orm';
import email from '../entity/email';
import settingService from './setting-service';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
dayjs.extend(utc);
dayjs.extend(timezone);
import { eq } from 'drizzle-orm';
import jwtUtils from '../utils/jwt-utils';
import emailMsgTemplate from '../template/email-msg';
import emailTextTemplate from '../template/email-text';
import emailHtmlTemplate from '../template/email-html';
import domainUtils from "../utils/domain-uitls";
import proxyService from './proxy-service';

// Telegram 单条消息上限 4096，留出余量
const TG_TEXT_LIMIT = 3900;

/**
 * 把 Telegram HTML 文本降级成纯文本，用于 HTML 解析失败时的兜底重发
 */
function toPlainText(input = '') {
	return String(input)
		.replace(/<br\s*\/?>/gi, '\n')
		.replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
		.replace(/<[^>]*>/g, '')
		.replace(/&nbsp;/g, ' ')
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'")
		.replace(/&amp;/g, '&')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
}

function clampText(text = '', limit = TG_TEXT_LIMIT) {
	const value = String(text || '');
	if (value.length <= limit) {
		return value;
	}
	return value.slice(0, Math.max(0, limit - 3)) + '...';
}

async function callSendMessage(botToken, payload) {

	const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json'
		},
		body: JSON.stringify(payload)
	});

	let data = null;
	try {
		data = await res.json();
	} catch (e) {
		data = null;
	}

	return {
		ok: res.ok && data?.ok !== false,
		status: res.status,
		data
	};
}

const telegramService = {

	async getEmailContent(c, params) {

		const { token } = params

		const result = await jwtUtils.verifyToken(c, token);

		if (!result) {
			return emailTextTemplate('Access denied')
		}

		const emailRow = await orm(c).select().from(email).where(eq(email.emailId, result.emailId)).get();

		if (emailRow) {

			if (emailRow.content) {
				// Telegram 网页预览：外链图改成 /proxy?url=，避免暴露打开者 IP。
				const html = await proxyService.rewriteHtml(c, emailRow.content, emailRow.emailId);
				return emailHtmlTemplate(html || '')
			} else {
				return emailTextTemplate(emailRow.text || '')
			}

		} else {
			return emailTextTemplate('The email does not exist')
		}

	},

	async sendEmailToBot(c, emailRow) {

		const { tgBotToken, tgChatId, customDomain, tgMsgTo, tgMsgFrom, tgMsgText } = await settingService.query(c);

		const chatIds = String(tgChatId || '')
			.split(',')
			.map(item => item.trim())
			.filter(Boolean);

		if (!tgBotToken) {
			console.warn('[TG] 跳过推送：未配置 tgBotToken');
			return;
		}

		if (chatIds.length === 0) {
			console.warn('[TG] 跳过推送：未配置 tgChatId');
			return;
		}

		// 生成查看链接失败不应该阻断整条推送
		let jwtToken = '';
		try {
			jwtToken = await jwtUtils.generateToken(c, { emailId: emailRow.emailId });
		} catch (e) {
			console.error('[TG] 生成邮件查看链接失败，本次推送将不带 View 按钮:', e?.message);
		}

		const webAppUrl = (jwtToken && customDomain)
			? `${domainUtils.toOssDomain(customDomain)}/api/telegram/getEmail/${jwtToken}`
			: '';

		const inlineKeyboard = [];

		// web_app 按钮必须是 https，否则 Telegram 会直接 400 拒整条消息
		if (webAppUrl.startsWith('https://')) {
			inlineKeyboard.push([
				{
					text: 'View',
					web_app: { url: webAppUrl }
				}
			]);
		} else if (webAppUrl) {
			inlineKeyboard.push([
				{
					text: 'View',
					url: webAppUrl
				}
			]);
		}

		if (emailRow.code) {
			inlineKeyboard.push([
				{
					text: emailRow.code,
					copy_text: { text: emailRow.code }
				}
			]);
		}

		const htmlText = clampText(emailMsgTemplate(emailRow, tgMsgTo, tgMsgFrom, tgMsgText));
		const plainText = clampText(toPlainText(htmlText) || String(emailRow.subject || '(无主题)'));
		const shortText = clampText(
			`${emailRow.subject || '(无主题)'}${emailRow.code ? `\n验证码: ${emailRow.code}` : ''}`,
			400
		);

		// 逐级降级：任何一级成功就停
		const attempts = [
			{
				name: 'HTML+按钮',
				payload: {
					parse_mode: 'HTML',
					text: htmlText,
					...(inlineKeyboard.length ? { reply_markup: { inline_keyboard: inlineKeyboard } } : {})
				}
			},
			{
				name: '纯文本+按钮',
				payload: {
					text: plainText,
					...(inlineKeyboard.length ? { reply_markup: { inline_keyboard: inlineKeyboard } } : {})
				}
			},
			{
				name: '纯文本',
				payload: {
					text: plainText
				}
			},
			{
				name: '极简文本',
				payload: {
					text: shortText
				}
			}
		];

		await Promise.all(chatIds.map(async chatId => {

			let lastError = '';

			for (let i = 0; i < attempts.length; i++) {

				const attempt = attempts[i];

				try {

					const { ok, status, data } = await callSendMessage(tgBotToken, {
						...attempt.payload,
						chat_id: chatId
					});

					if (ok) {
						if (i > 0) {
							console.warn(`[TG] chat_id=${chatId} 已降级为「${attempt.name}」发送成功`);
						} else {
							console.log(`[TG] chat_id=${chatId} 发送成功 message_id=${data?.result?.message_id}`);
						}
						return;
					}

					lastError = `status=${status} ${JSON.stringify(data)}`;
					console.error(`[TG] chat_id=${chatId} 「${attempt.name}」发送失败 ${lastError}`);

				} catch (e) {
					lastError = e?.message || String(e);
					console.error(`[TG] chat_id=${chatId} 「${attempt.name}」请求异常: ${lastError}`);
				}

			}

			console.error(`[TG] chat_id=${chatId} 全部发送方式均失败，最后一次错误: ${lastError}`);

		}));

	}

}

export default telegramService
