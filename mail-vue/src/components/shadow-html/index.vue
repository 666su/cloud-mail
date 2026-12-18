<template>
  <div class="content-box" ref="contentBox">
    <div ref="container" class="content-html"></div>
  </div>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount, watch } from 'vue'
import { sanitizeEmailHtml } from '@/utils/email-html.js'
import { buildCodeMatchers, findCodeMatches } from '@/utils/email-code.js'

const BLOCKED_TAGS = new Set(['SCRIPT', 'IFRAME', 'OBJECT', 'EMBED', 'LINK', 'META', 'BASE', 'FRAME'])

const HOST_CSS = `
  :host {
    all: initial;
    width: 100%;
    height: 100%;
    font-family: Inter, 'Helvetica Neue', Helvetica, 'PingFang SC',
                'Hiragino Sans GB', 'Microsoft YaHei', '微软雅黑', Arial, sans-serif;
    font-size: 14px;
    line-height: 1.5;
    color: #13181D;
    word-break: break-word;
  }

  h1, h2, h3, h4 {
    font-size: 18px;
    font-weight: 700;
  }

  p {
    margin: 0;
  }

  a {
    text-decoration: none;
    color: #0E70DF;
  }

  .shadow-content {
    background: #FFFFFF;
    width: fit-content;
    height: fit-content;
    min-width: 100%;
  }

  img:not(table img) {
    max-width: 100%;
    height: auto !important;
  }

  .email-code-copy {
    cursor: pointer !important;
    color: inherit !important;
    background: rgba(14, 112, 223, 0.1) !important;
    border-bottom: 1px dashed #0E70DF !important;
    border-radius: 4px !important;
    padding: 0 2px !important;
  }

  .email-code-copy:hover {
    background: rgba(14, 112, 223, 0.2) !important;
  }

  .email-code-copy:active {
    background: rgba(14, 112, 223, 0.3) !important;
  }
`

const props = defineProps({
  html: {
    type: String,
    required: true
  },
  codes: {
    type: Array,
    default: () => []
  },
  copyHint: {
    type: String,
    default: ''
  }
})

const emit = defineEmits(['code-copied'])

const container = ref(null)
const contentBox = ref(null)
let shadowRoot = null

function updateContent() {
  if (!shadowRoot) return

  const style = document.createElement('style')
  style.textContent = HOST_CSS

  const content = document.createElement('div')
  content.className = 'shadow-content'

  const doc = new DOMParser().parseFromString(sanitizeEmailHtml(props.html) || '', 'text/html')
  // 只取 CSSOM 解析后的声明。属性值里的标签不会再被当成 HTML。
  if (doc.body?.style?.cssText) {
    content.style.cssText = doc.body.style.cssText
  }

  for (const node of doc.head.querySelectorAll('style')) {
    content.appendChild(document.importNode(node, true))
  }
  for (const node of [...doc.body.childNodes]) {
    if (node.nodeType === Node.ELEMENT_NODE && BLOCKED_TAGS.has(node.tagName)) continue
    content.appendChild(document.importNode(node, true))
  }
  content.querySelectorAll('script,iframe,object,embed,link,meta,base,frame').forEach((node) => node.remove())
  wrapVerificationCodes(content)

  shadowRoot.replaceChildren(style, content)
}

function wrapVerificationCodes(root) {
  const matchers = buildCodeMatchers(props.codes)
  if (matchers.numeric.size === 0 && matchers.alnum.length === 0) return

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement
      if (!parent) return NodeFilter.FILTER_REJECT
      if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT
      if (parent.closest('a,button,textarea,input,select,option,script,style,title,noscript,template,svg,math,.email-code-copy')) {
        return NodeFilter.FILTER_REJECT
      }
      return NodeFilter.FILTER_ACCEPT
    }
  })
  const nodes = []
  while (walker.nextNode()) {
    nodes.push(walker.currentNode)
  }

  for (const node of nodes) {
    const matches = findCodeMatches(node.nodeValue, matchers)
    if (matches.length === 0) continue
    const fragment = document.createDocumentFragment()
    let lastIndex = 0
    for (const match of matches) {
      if (match.start > lastIndex) {
        fragment.appendChild(document.createTextNode(node.nodeValue.slice(lastIndex, match.start)))
      }
      const span = document.createElement('span')
      span.className = 'email-code-copy'
      span.dataset.code = match.code
      span.textContent = node.nodeValue.slice(match.start, match.end)
      if (props.copyHint) span.title = props.copyHint
      fragment.appendChild(span)
      lastIndex = match.end
    }
    if (lastIndex < node.nodeValue.length) {
      fragment.appendChild(document.createTextNode(node.nodeValue.slice(lastIndex)))
    }
    node.parentNode.replaceChild(fragment, node)
  }
}

async function writeClipboard(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text)
      return
    } catch (e) {
      // 继续尝试兼容方案
    }
  }
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.top = '-9999px'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  textarea.select()
  let ok = false
  try {
    ok = document.execCommand('copy')
  } finally {
    textarea.remove()
  }
  if (!ok) {
    throw new Error('copy failed')
  }
}

async function handleShadowClick(event) {
  const target = event.target
  if (!(target instanceof Element)) return
  const el = target.closest('.email-code-copy')
  if (!el) return
  event.preventDefault()
  event.stopPropagation()
  const code = el.dataset.code || ''
  try {
    await writeClipboard(code)
    emit('code-copied', { code, ok: true })
  } catch (e) {
    emit('code-copied', { code, ok: false })
  }
}

function autoScale() {
  if (!shadowRoot || !contentBox.value) return

  const parent = contentBox.value
  const shadowContent = shadowRoot.querySelector('.shadow-content')

  if (!shadowContent) return

  const parentWidth = parent.offsetWidth
  const childWidth = shadowContent.scrollWidth

  if (childWidth === 0) return

  const scale = parentWidth / childWidth

  const hostElement = shadowRoot.host
  hostElement.style.zoom = scale
}

onMounted(() => {
  shadowRoot = container.value.attachShadow({ mode: 'open' })
  shadowRoot.addEventListener('click', handleShadowClick)
  updateContent()
  autoScale()
})

onBeforeUnmount(() => {
  shadowRoot?.removeEventListener('click', handleShadowClick)
})

watch(() => [props.html, props.codes], () => {
  updateContent()
  autoScale()
})
</script>

<style scoped>
.content-box {
  width: 100%;
  height: 100%;
  overflow: hidden;
  font-family: Inter, "Helvetica Neue", Helvetica, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "微软雅黑", Arial, sans-serif;
}

.content-html {
  width: 100%;
  height: 100%;
}
</style>
