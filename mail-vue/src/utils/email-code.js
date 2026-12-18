const VERIFICATION_KEYWORDS = /(验证码|驗證碼|校验码|校驗碼|校验|验证|動態碼|动态码|确认码|確認碼|登录码|安全码|verification(?:\s+code)?|verify|security\s+code|authentication(?:\s+code)?|passcode|one[- ]?time\s*(?:password|passcode|code)|otp|code)/i

function htmlToPlainText(html = '') {
  const source = String(html || '')
  if (!source) return ''
  if (typeof DOMParser === 'undefined') {
    return source.replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
  }
  try {
    const doc = new DOMParser().parseFromString(source, 'text/html')
    doc.querySelectorAll('style,script,title,noscript,template').forEach(node => node.remove())
    return (doc.body?.textContent || '').replace(/\u00a0/g, ' ')
  } catch (e) {
    return source.replace(/<[^>]+>/g, ' ')
  }
}

function isVerificationContext(text, start, end) {
  const before = text.slice(Math.max(0, start - 100), start).toLowerCase()
  const after = text.slice(end, Math.min(text.length, end + 60)).toLowerCase()
  return VERIFICATION_KEYWORDS.test(before) || VERIFICATION_KEYWORDS.test(after)
}

/**
 * 从邮件主题、纯文本或 HTML 正文里提取可能的验证码。
 * 只返回数字 4-8 位（允许中间有空格/连字符）以及 AI 识别出的代码。
 */
export function extractVerificationCodes({ subject = '', text = '', html = '', aiCode = '' } = {}) {
  const codes = new Set()

  const aiValue = String(aiCode || '').trim()
  const aiDigits = aiValue.replace(/[\s-]/g, '')
  if (/^\d{4,8}$/.test(aiDigits)) {
    codes.add(aiDigits)
  } else if (/^[A-Za-z0-9-]{4,8}$/.test(aiValue) && /[A-Za-z]/.test(aiValue) && /\d/.test(aiValue)) {
    codes.add(aiValue)
  }

  const htmlText = html ? htmlToPlainText(html) : ''
  const combined = [subject, text, htmlText]
    .map(value => String(value || ''))
    .join('\n')
    .slice(0, 200000)
  if (!combined.trim()) {
    return [...codes]
  }

  const numericPattern = /\d(?:[ \t\u00a0\u202f\u2009-]?\d){3,7}/g
  let match
  while ((match = numericPattern.exec(combined)) !== null) {
    const raw = match[0]
    const start = match.index
    const end = start + raw.length
    if (lowSurroundedByDigit(combined, start, end)) continue
    if (/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$/.test(raw)) continue
    if ((raw.match(/-/g) || []).length > 1) continue
    if (!isVerificationContext(combined, start, end)) continue
    const digits = raw.replace(/\D/g, '')
    if (digits.length >= 4 && digits.length <= 8) {
      codes.add(digits)
    }
  }

  return [...codes]
}

export function buildCodeMatchers(codes = []) {
  const numeric = new Set()
  const alnum = new Set()
  for (const item of codes || []) {
    const code = String(item || '').trim()
    if (/^\d{4,8}$/.test(code)) {
      numeric.add(code)
    } else if (/^[A-Za-z0-9-]{4,8}$/.test(code) && /[A-Za-z]/.test(code) && /\d/.test(code)) {
      alnum.add(code.toLowerCase())
    }
  }
  return { numeric, alnum: [...alnum] }
}

export function findCodeMatches(text, matchers) {
  const source = String(text || '')
  const found = []

  if (matchers.numeric.size > 0) {
    const pattern = /\d(?:[ \t\u00a0\u202f\u2009-]?\d){3,7}/g
    let match
    while ((match = pattern.exec(source)) !== null) {
      const start = match.index
      const end = start + match[0].length
      if (start > 0 && /\d/.test(source[start - 1])) continue
      if (end < source.length && /\d/.test(source[end])) continue
      const digits = match[0].replace(/\D/g, '')
      if (!matchers.numeric.has(digits)) continue
      found.push({ start, end, code: digits })
    }
  }

  for (const codeLower of matchers.alnum) {
    const lower = source.toLowerCase()
    let from = 0
    while (from < lower.length) {
      const index = lower.indexOf(codeLower, from)
      if (index === -1) break
      const start = index
      const end = index + codeLower.length
      const prev = start > 0 ? source[start - 1] : ''
      const next = end < source.length ? source[end] : ''
      if (!/[A-Za-z0-9]/.test(prev) && !/[A-Za-z0-9]/.test(next)
        && !found.some(item => start < item.end && end > item.start)) {
        found.push({ start, end, code: source.slice(start, end) })
      }
      from = end
    }
  }

  return found.sort((a, b) => a.start - b.start || b.end - a.end)
}

function lowSurroundedByDigit(text, start, end) {
  const before = text.slice(Math.max(0, start - 2), start)
  const after = text.slice(end, end + 2)
  if (start > 0 && /\d/.test(text[start - 1])) return true
  if (end < text.length && /\d/.test(text[end])) return true
  if (/[\s\u00a0\u202f\u2009-]\d$/.test(before)) return true
  if (/^[\s\u00a0\u202f\u2009-]\d/.test(after)) return true
  return false
}
