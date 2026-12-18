<template>
  <div class="account-box">
    <div class="head-opt">
      <Icon v-perm="'account:add'" class="icon add" icon="ion:add-outline" width="23" height="23" @click="add"/>
      <Icon class="icon refresh" icon="ion:reload" width="18" height="18" @click="refresh"/>
      <el-tooltip v-if="hasPerm('account:query')" :content="$t('groupManage')" placement="bottom">
        <Icon class="icon group" icon="fluent:folder-people-24-regular" width="20" height="20" @click="openGroupManage"/>
      </el-tooltip>
    </div>
    <div class="search-box" v-if="hasPerm('account:query')">
      <el-input v-model="searchText" size="small" clearable :placeholder="$t('searchEmail')">
        <template #prefix>
          <Icon icon="mdi:magnify" width="15" height="15"/>
        </template>
      </el-input>
    </div>
    <el-scrollbar class="scrollbar" ref="scrollbarRef">
      <div>
        <template v-for="group in displayGroups" :key="group.key">
          <div v-if="group.header" class="group-header" :class="{ 'drag-group-over': dragState.active && dragOver.groupId === group.groupId }"
               :data-group-id="group.groupId" @click="toggleGroup(group.groupId)">
            <Icon :icon="isCollapsed(group.groupId) ? 'mdi:chevron-right' : 'mdi:chevron-down'" width="17" height="17"/>
            <span class="group-title">{{ group.name || $t('groupUngrouped') }}</span>
            <span class="group-count">{{ group.accounts.length }}</span>
            <span class="group-actions" v-if="group.groupId > 0" @click.stop>
              <Icon icon="mdi:pencil-outline" width="15" height="15" @click.stop="renameGroup(group.groupId, group.name)"/>
              <Icon icon="mdi:trash-can-outline" width="15" height="15" @click.stop="deleteGroup(group.groupId, group.name)"/>
            </span>
          </div>
          <template v-if="!isCollapsed(group.groupId)">
            <el-card class="item" :class="[itemBg(item.accountId), dragCardClass(item)]" v-for="item in group.accounts" :key="item.accountId"
                     :data-account-id="item.accountId"
                     @pointerdown="onCardPointerDown($event, item)" @click="changeAccount(item)">
              <div class="account">
                {{ item.email }}
              </div>
              <div class="opt">
                <div class="send-email" @click.stop>
                  <Icon @click="setAllReceive(item)" v-if="!item.allReceive" icon="eva:email-fill" width="22" height="22" color="#fccb1a"/>
                  <Icon @click="setAllReceive(item)" v-else icon="flat-color-icons:folder" width="22" height="22" color="#23c4f1" />
                </div>
                <div class="settings" @click.stop>
                  <Icon icon="fluent-color:clipboard-24" width="22" height="22" @click.stop="copyAccount(item.email)"/>
                  <Icon icon="fluent:settings-24-filled" width="21" height="21" color="#909399"
                        v-if="showNullSetting(item)"/>
                  <el-dropdown v-else>
                    <Icon icon="fluent:settings-24-filled" width="21" height="21" color="#909399"/>
                    <template #dropdown>
                      <el-dropdown-menu>
                        <el-dropdown-item v-if="hasPerm('email:send')" @click="openSetName(item)">{{ $t('rename') }}</el-dropdown-item>
                        <el-dropdown-item @click="openGroupManage">{{ $t('groupSet') }}</el-dropdown-item>
                        <el-dropdown-item v-if="item.accountId !== userStore.user.account.accountId" @click="setAsTop(item)">{{ $t('pin') }}</el-dropdown-item>
                        <el-dropdown-item v-if="item.accountId !== userStore.user.account.accountId && hasPerm('account:delete')"
                                          @click="remove(item)">{{ $t('delete') }}
                        </el-dropdown-item>
                      </el-dropdown-menu>
                    </template>
                  </el-dropdown>
                </div>
              </div>
            </el-card>
          </template>
        </template>

        <!-- Initial Loading Skeleton -->
        <template v-if="loading">
          <el-skeleton v-for="i in skeletonRows" :key="i" animated>
            <template #template>
              <el-card class="item">
                <el-skeleton-item variant="p" style="width: 70%; height: 20px; margin-bottom: 25px"/>
                <div style="display: flex; justify-content: space-between">
                  <el-skeleton-item variant="text" style="width: 20px"/>
                  <el-skeleton-item variant="text" style="width: 20px"/>
                </div>
              </el-card>
            </template>
          </el-skeleton>
        </template>

        <div class="empty" v-if="!loading && !displayGroups.some(group => group.accounts.length > 0)">
          <el-empty :description="$t('noMessagesFound')"/>
        </div>
      </div>

    </el-scrollbar>
    <el-dialog v-model="showAdd" :title="$t('addAccount')">
      <div class="container">
        <el-input v-model="addForm.email" ref="addRef" type="text" :placeholder="$t('emailAccount')" autocomplete="off" @keyup.enter="submit">
          <template #append>
            <div @click.stop="openSelect">
              <el-select
                  ref="mySelect"
                  v-model="addForm.suffix"
                  :placeholder="$t('select')"
                  class="select"
              >
                <el-option
                    v-for="item in domainList"
                    :key="item"
                    :label="item"
                    :value="item"
                />
              </el-select>
              <div>
                <span>{{ addForm.suffix }}</span>
                <Icon class="setting-icon" icon="mingcute:down-small-fill" width="20" height="20"/>
              </div>
            </div>
          </template>
        </el-input>
        <el-button class="btn" type="primary" @click="submit" :loading="addLoading"
        >{{ $t('add') }}
        </el-button>
      </div>
      <div
          ref="turnstileContainer"
          :key="turnstileContainerKey"
          class="add-email-turnstile"
          :class="verifyShow ? 'turnstile-show' : 'turnstile-hide'"
          :data-sitekey="settingStore.settings.siteKey"
          data-callback="onTurnstileSuccess"
          data-error-callback="onTurnstileError"
      >
        <span style="font-size: 12px;color: #F56C6C" v-if="botJsError">{{ $t('verifyModuleFailed', {action: $t('add')}) }}</span>
      </div>
    </el-dialog>
    <el-dialog v-model="setNameShow" :title="$t('changeUserName')">
      <div class="container">
        <el-input v-model="accountName" type="text" :placeholder="$t('username')" autocomplete="off" @keyup.enter="setName">
        </el-input>
        <el-button class="btn" type="primary" @click="setName" :loading="setNameLoading"
        >{{ $t('save') }}
        </el-button>
      </div>
    </el-dialog>
    <el-dialog v-model="groupManageShow" :title="$t('groupManage')" width="640px" class="group-manage-dialog">
      <div class="group-tip">{{ $t('groupManageTip') }}</div>
      <div class="group-toolbar">
        <el-button size="small" type="primary" @click="createGroup">{{ $t('groupNew') }}</el-button>
      </div>
      <div class="group-tags" v-if="groups.length">
        <div class="group-tag-row" v-for="group in groups" :key="group.groupId">
          <span class="group-tag-name">{{ group.name }}</span>
          <span class="group-tag-count">{{ groupCount(group.groupId) }}</span>
          <Icon class="group-tag-icon" icon="mdi:pencil-outline" width="15" height="15"
                @click="renameGroup(group.groupId, group.name)"/>
          <Icon class="group-tag-icon" icon="mdi:trash-can-outline" width="15" height="15"
                @click="deleteGroup(group.groupId, group.name)"/>
        </div>
      </div>
      <div class="bulk-bar">
        <el-select v-model="bulkGroupId" size="small" filterable
                   :placeholder="$t('groupBulkPlaceholder')" class="bulk-select">
          <el-option :label="$t('groupUngrouped')" :value="0"/>
          <el-option v-for="group in groups" :key="group.groupId" :label="group.name" :value="Number(group.groupId)"/>
        </el-select>
        <el-button size="small" type="primary" :disabled="!selectedAccounts.length || bulkGroupId === null || bulkGroupId === undefined"
                   @click="applyBulkGroup">
          {{ $t('groupBulkApply') }} ({{ selectedAccounts.length }})
        </el-button>
      </div>
      <el-table :data="accounts" size="small" max-height="360" @selection-change="onSelectionChange" class="group-table">
        <el-table-column type="selection" width="42"/>
        <el-table-column prop="email" :label="$t('emailAccount')" min-width="220" show-overflow-tooltip/>
        <el-table-column :label="$t('groupSet')" width="190">
          <template #default="{ row }">
            <el-select v-model="row.groupId" size="small" filterable
                       :placeholder="$t('groupUngrouped')" @change="(value) => changeGroup(row, value)">
              <el-option :label="$t('groupUngrouped')" :value="0"/>
              <el-option v-for="group in groups" :key="group.groupId" :label="group.name" :value="Number(group.groupId)"/>
            </el-select>
          </template>
        </el-table-column>
      </el-table>
    </el-dialog>
    <div v-if="dragState.active && dragState.account" class="drag-ghost"
         :style="{ left: dragState.x + 'px', top: dragState.y + 'px' }">
      <Icon icon="fluent:mail-24-filled" width="16" height="16"/>
      <span>{{ dragState.account.email }}</span>
    </div>
  </div>
</template>
<script setup>
import {Icon} from "@iconify/vue";
import {computed, nextTick, onBeforeUnmount, reactive, ref, watch} from "vue";
import {
  accountAllList,
  accountAdd,
  accountDelete,
  accountSetName,
  accountSetAllReceive,
  accountSetAsTop,
  accountSetGroup,
  accountSetGroupBatch,
  accountGroupList,
  accountGroupAdd,
  accountGroupRename,
  accountGroupDelete,
  accountSetOrder
} from "@/request/account.js";
import {isEmail} from "@/utils/verify-utils.js";
import {useSettingStore} from "@/store/setting.js";
import {useAccountStore} from "@/store/account.js";
import {useEmailStore} from "@/store/email.js";
import {useUserStore} from "@/store/user.js";
import {hasPerm} from "@/perm/perm.js"
import {useI18n} from "vue-i18n";
import {AccountAllReceiveEnum} from "@/enums/account-enum.js";
import {reloadTurnstileScript} from "@/utils/turnstile-script.js";

const {t} = useI18n();
const userStore = useUserStore();
const accountStore = useAccountStore();
const settingStore = useSettingStore();
const emailStore = useEmailStore();
const showAdd = ref(false)
const addLoading = ref(false);
const domainList = computed(() => settingStore.domainList)
const accounts = reactive([])
const loading = ref(false)
const verifyShow = ref(false)
const setNameShow = ref(false)
const setNameLoading = ref(false)
const accountName = ref(null)
const addRef = ref({})
const scrollbarRef = ref({})
let account = null
let turnstileId = null
const botJsError = ref(false)
let verifyToken = ''
let verifyErrorCount = 0
let turnstileRecoveryAttempted = false
const turnstileContainer = ref(null)
const turnstileContainerKey = ref(0)
const addForm = reactive({
  email: '',
  suffix: settingStore.domainList[0]
})
let skeletonRows = 10

const searchText = ref('')
const groupManageShow = ref(false)
const selectedAccounts = ref([])
const groups = reactive([])
const bulkGroupId = ref(null)
const collapsedGroups = ref(loadCollapsedGroups())

const dragState = reactive({ active: false, account: null, x: 0, y: 0 })
const dragOver = reactive({ accountId: null, position: '', groupId: null })
let pressTimer = null
let pressStart = null
let pressAccount = null
let lastPointer = { x: 0, y: 0 }
let suppressClickUntil = 0

const mySelect = ref()

if (hasPerm('account:query')) {
  getAccountList()
}

watch(() => accountStore.changeUserAccountName, () => {
  if (accounts.length > 0) accounts[0].name = accountStore.changeUserAccountName
})

watch(() => settingStore.domainList, (list) => {
  if (!addForm.suffix && list.length > 0) {
    addForm.suffix = list[0]
  }
}, {immediate: true})

const groupMap = computed(() => {
  const map = new Map()
  groups.forEach(group => map.set(Number(group.groupId), group))
  return map
})

const displayGroups = computed(() => {
  const keyword = searchText.value.trim().toLowerCase()
  const list = keyword
    ? accounts.filter(item => `${item.email || ''} ${item.name || ''}`.toLowerCase().includes(keyword))
    : accounts
  const hasGrouping = accounts.some(item => Number(item.groupId) > 0)
  if (!hasGrouping && !keyword) {
    return [{ key: '__all__', groupId: 0, name: '', header: false, accounts: list }]
  }
  const buckets = new Map()
  for (const item of list) {
    const groupId = Number(item.groupId) || 0
    if (!buckets.has(groupId)) buckets.set(groupId, [])
    buckets.get(groupId).push(item)
  }
  const ids = [...buckets.keys()].filter(id => id > 0).sort((a, b) => a - b)
  if (buckets.has(0)) ids.push(0)
  return ids.map(groupId => ({
    key: groupId === 0 ? '__ungrouped__' : `group-${groupId}`,
    groupId,
    name: groupId === 0 ? '' : (groupMap.value.get(groupId)?.name || ''),
    header: true,
    accounts: buckets.get(groupId)
  }))
})

function loadCollapsedGroups() {
  try {
    const value = localStorage.getItem('account-group-collapsed-v2')
    const parsed = value ? JSON.parse(value) : []
    return Array.isArray(parsed) ? parsed : []
  } catch (e) {
    return []
  }
}

function persistCollapsedGroups() {
  try {
    localStorage.setItem('account-group-collapsed-v2', JSON.stringify(collapsedGroups.value))
  } catch (e) {
    // 忽略本地存储不可用
  }
}

function isCollapsed(groupId) {
  return !searchText.value.trim() && collapsedGroups.value.includes(String(groupId))
}

function toggleGroup(groupId) {
  const key = String(groupId)
  if (collapsedGroups.value.includes(key)) {
    collapsedGroups.value = collapsedGroups.value.filter(item => item !== key)
  } else {
    collapsedGroups.value = [...collapsedGroups.value, key]
  }
  persistCollapsedGroups()
}

function groupCount(groupId) {
  return accounts.filter(item => Number(item.groupId) === Number(groupId)).length
}

function openGroupManage() {
  bulkGroupId.value = null
  selectedAccounts.value = []
  groupManageShow.value = true
}

function onSelectionChange(rows) {
  selectedAccounts.value = rows
}

async function changeGroup(row, value) {
  const groupId = Number(value ?? 0)
  row.groupId = groupId
  accountSetGroup(row.accountId, groupId).then(() => {
    ElMessage({ message: t('saveSuccessMsg'), type: 'success', plain: true })
  }).catch(() => {
    getAccountList()
  })
}

async function applyBulkGroup() {
  if (!selectedAccounts.value.length || bulkGroupId.value === null || bulkGroupId.value === undefined) return
  const groupId = Number(bulkGroupId.value)
  const rows = [...selectedAccounts.value]
  try {
    await accountSetGroupBatch(rows.map(row => row.accountId), groupId)
    rows.forEach(row => {
      row.groupId = groupId
    })
    ElMessage({ message: t('saveSuccessMsg'), type: 'success', plain: true })
  } catch (e) {
    await getAccountList()
  }
}

function createGroup() {
  ElMessageBox.prompt(t('groupNamePlaceholder'), t('groupNew'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    inputValidator: (value) => {
      const v = String(value ?? '').trim()
      if (!v) return t('groupEmptyName')
      if (v.length > 30) return t('groupNameLengthLimit')
      if (groups.some(group => group.name === v)) return t('groupNameExists')
      return true
    }
  }).then(({value}) => {
    const name = String(value ?? '').trim()
    if (!name) return
    return accountGroupAdd(name).then(group => {
      groups.push(group)
      ElMessage({ message: t('saveSuccessMsg'), type: 'success', plain: true })
    })
  }).catch(() => {})
}

function renameGroup(groupId, name) {
  ElMessageBox.prompt(t('groupRenamePrompt'), t('groupRename'), {
    inputValue: name,
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    inputValidator: (value) => {
      const v = String(value ?? '').trim()
      if (!v) return t('groupEmptyName')
      if (v.length > 30) return t('groupNameLengthLimit')
      if (groups.some(group => group.name === v && Number(group.groupId) !== Number(groupId))) return t('groupNameExists')
      return true
    }
  }).then(({value}) => {
    const newName = String(value ?? '').trim()
    if (!newName || newName === name) return
    return accountGroupRename(groupId, newName).then(() => {
      const group = groups.find(item => Number(item.groupId) === Number(groupId))
      if (group) group.name = newName
      ElMessage({ message: t('saveSuccessMsg'), type: 'success', plain: true })
    })
  }).catch(() => {})
}

function deleteGroup(groupId, name) {
  ElMessageBox.confirm(t('groupDeleteConfirm', {msg: name}), t('groupDelete'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(() => {
    return accountGroupDelete(groupId).then(() => {
      const index = groups.findIndex(item => Number(item.groupId) === Number(groupId))
      if (index > -1) groups.splice(index, 1)
      accounts.forEach(item => {
        if (Number(item.groupId) === Number(groupId)) item.groupId = 0
      })
      const key = String(groupId)
      if (collapsedGroups.value.includes(key)) {
        collapsedGroups.value = collapsedGroups.value.filter(item => item !== key)
        persistCollapsedGroups()
      }
      ElMessage({ message: t('delSuccessMsg'), type: 'success', plain: true })
    })
  }).catch(() => {})
}

function clearPressTimer() {
  if (pressTimer) {
    clearTimeout(pressTimer)
    pressTimer = null
  }
}

function removeDragListeners() {
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp, true)
  window.removeEventListener('pointercancel', onPointerUp, true)
}

function cancelPress() {
  clearPressTimer()
  pressAccount = null
  pressStart = null
  if (!dragState.active) {
    removeDragListeners()
  }
}

function onCardPointerDown(event, item) {
  if (dragState.active) return
  if (event.pointerType === 'mouse' && event.button !== 0) return
  const target = event.target
  if (target && typeof target.closest === 'function'
      && (target.closest('.opt') || target.closest('.el-dropdown'))) {
    return
  }
  cancelPress()
  pressAccount = item
  pressStart = { x: event.clientX, y: event.clientY }
  lastPointer = { x: event.clientX, y: event.clientY }
  pressTimer = setTimeout(() => {
    pressTimer = null
    if (!pressAccount) return
    dragState.active = true
    dragState.account = pressAccount
    dragState.x = lastPointer.x
    dragState.y = lastPointer.y
    dragOver.accountId = null
    dragOver.position = ''
    dragOver.groupId = null
    suppressClickUntil = Date.now() + 600
    document.body.classList.add('account-dragging')
    updateDragOver(lastPointer.x, lastPointer.y)
  }, 420)
  window.addEventListener('pointermove', onPointerMove, { passive: false })
  window.addEventListener('pointerup', onPointerUp, true)
  window.addEventListener('pointercancel', onPointerUp, true)
}

function onPointerMove(event) {
  lastPointer = { x: event.clientX, y: event.clientY }
  if (!dragState.active) {
    if (pressStart) {
      const dx = Math.abs(event.clientX - pressStart.x)
      const dy = Math.abs(event.clientY - pressStart.y)
      if (dx > 6 || dy > 6) {
        cancelPress()
      }
    }
    return
  }
  if (event.cancelable) {
    event.preventDefault()
  }
  dragState.x = event.clientX
  dragState.y = event.clientY
  updateDragOver(event.clientX, event.clientY)
}

function updateDragOver(x, y) {
  dragOver.accountId = null
  dragOver.position = ''
  dragOver.groupId = null
  const element = document.elementFromPoint(x, y)
  if (!element || typeof element.closest !== 'function') return
  const card = element.closest('[data-account-id]')
  if (card) {
    const accountId = Number(card.dataset.accountId)
    if (accountId === dragState.account.accountId) return
    const rect = card.getBoundingClientRect()
    dragOver.accountId = accountId
    dragOver.position = y < rect.top + rect.height / 2 ? 'before' : 'after'
    return
  }
  const header = element.closest('[data-group-id]')
  if (header) {
    dragOver.groupId = Number(header.dataset.groupId)
  }
}

function dragCardClass(item) {
  const classes = []
  if (dragState.active && dragState.account && dragState.account.accountId === item.accountId) {
    classes.push('drag-source')
  }
  if (dragState.active && dragOver.accountId === item.accountId) {
    classes.push(dragOver.position === 'before' ? 'drag-over-before' : 'drag-over-after')
  }
  return classes
}

function cleanupDrag() {
  dragState.active = false
  dragState.account = null
  dragOver.accountId = null
  dragOver.position = ''
  dragOver.groupId = null
  pressAccount = null
  pressStart = null
  clearPressTimer()
  removeDragListeners()
  document.body.classList.remove('account-dragging')
}

function onPointerUp() {
  if (!dragState.active) {
    cancelPress()
    return
  }
  const account = dragState.account
  const targetAccountId = dragOver.accountId
  const targetGroupId = dragOver.groupId
  const position = dragOver.position
  cleanupDrag()
  suppressClickUntil = Date.now() + 400
  if (account && (targetAccountId !== null || targetGroupId !== null)) {
    applyDrop(account, targetAccountId, targetGroupId, position)
  }
}

async function applyDrop(account, targetAccountId, targetGroupId, position) {
  const fromIndex = accounts.findIndex(item => item.accountId === account.accountId)
  if (fromIndex === -1) return
  const [moved] = accounts.splice(fromIndex, 1)
  if (targetAccountId !== null && targetAccountId !== undefined) {
    const targetIndexBefore = accounts.findIndex(item => item.accountId === targetAccountId)
    if (targetIndexBefore === -1) {
      accounts.splice(fromIndex, 0, moved)
      return
    }
    const target = accounts[targetIndexBefore]
    moved.groupId = Number(target.groupId) || 0
    let insertIndex = targetIndexBefore
    if (position === 'after') insertIndex = targetIndexBefore + 1
    accounts.splice(insertIndex, 0, moved)
  } else if (targetGroupId !== null && targetGroupId !== undefined) {
    moved.groupId = Number(targetGroupId) || 0
    const collapseKey = String(moved.groupId)
    if (collapsedGroups.value.includes(collapseKey)) {
      collapsedGroups.value = collapsedGroups.value.filter(item => item !== collapseKey)
      persistCollapsedGroups()
    }
    let insertIndex = -1
    for (let i = 0; i < accounts.length; i++) {
      if (Number(accounts[i].groupId) === Number(moved.groupId)) insertIndex = i
    }
    if (insertIndex === -1) {
      accounts.push(moved)
    } else {
      accounts.splice(insertIndex + 1, 0, moved)
    }
  } else {
    accounts.splice(fromIndex, 0, moved)
    return
  }
  try {
    await accountSetOrder(accounts.map(item => ({
      accountId: item.accountId,
      groupId: Number(item.groupId) || 0
    })))
  } catch (e) {
    ElMessage({ message: t('saveFailMsg'), type: 'error', plain: true })
    await getAccountList()
  }
}

onBeforeUnmount(() => {
  cleanupDrag()
})

const openSelect = () => {
  mySelect.value.toggleMenu()
}

async function recoverTurnstile() {
  if (turnstileRecoveryAttempted) return
  turnstileRecoveryAttempted = true
  botJsError.value = false
  verifyToken = ''
  turnstileId = null
  turnstileContainerKey.value++
  try {
    const api = await reloadTurnstileScript()
    await nextTick()
    if (!showAdd.value || !turnstileContainer.value) return
    turnstileId = api.render(turnstileContainer.value)
  } catch (error) {
    botJsError.value = true
    console.warn('Turnstile recovery failed', error)
  } finally {
    turnstileRecoveryAttempted = false
  }
}

window.onTurnstileError = (e) => {
  if (verifyErrorCount >= 4) {
    return
  }
  verifyErrorCount++
  console.warn('人机验加载失败', e)
  setTimeout(() => {
    nextTick(() => {
      if (!turnstileId) {
        turnstileId = window.turnstile.render('.add-email-turnstile')
      } else {
        window.turnstile.reset(turnstileId);
      }
    })
  }, 1500)
};

window.onTurnstileSuccess = (token) => {
  verifyToken = token;
};

function setName() {

  if (setNameLoading.value) return

  let name = accountName.value

  if (name === account.name) {
    setNameShow.value = false
    return
  }

  if (!name) {
    ElMessage({
      message: t('emptyUserNameMsg'),
      type: 'error',
      plain: true,
    })
    return;
  }

  setNameLoading.value = true
  accountSetName(account.accountId, name).then(() => {
    account.name = name
    setNameShow.value = false

    if (account.accountId === userStore.user.account.accountId) {
      userStore.user.name = name
    }

    ElMessage({
      message: t('saveSuccessMsg'),
      type: "success",
      plain: true
    })
  }).finally(() => {
    setNameLoading.value = false
  })
}

function openSetName(accountItem) {
  accountName.value = accountItem.name
  account = accountItem
  setNameShow.value = true
}

function setAllReceive(account) {
  let allReceiveAccount = accounts.find(account => account.allReceive === AccountAllReceiveEnum.ENABLED);
  if (allReceiveAccount && allReceiveAccount.accountId !== account.accountId) allReceiveAccount.allReceive = AccountAllReceiveEnum.DISABLED;
  account.allReceive = account.allReceive === AccountAllReceiveEnum.DISABLED ? AccountAllReceiveEnum.ENABLED : AccountAllReceiveEnum.DISABLED;
  accountSetAllReceive(account.accountId).catch(() => {
    account.allReceive = account.allReceive === AccountAllReceiveEnum.DISABLED ? AccountAllReceiveEnum.ENABLED : AccountAllReceiveEnum.DISABLED;
    if (allReceiveAccount) allReceiveAccount.allReceive = AccountAllReceiveEnum.ENABLED;
  }).then(() => {
    changeAccount(account);
    emailStore.emailScroll?.refreshList();
    emailStore.sendScroll?.refreshList();
  })
}


function showNullSetting(item) {
  return !hasPerm('email:send') && !(item.accountId !== userStore.user.account.accountId && hasPerm('account:delete'))
}

function itemBg(accountId) {
  return accountStore.currentAccountId === accountId ? 'item-choose' : ''
}



function remove(account) {
  ElMessageBox.confirm(t('delConfirm', {msg: account.email}), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(() => {
    accountDelete(account.accountId).then(() => {
      const index = accounts.findIndex(item => item.accountId === account.accountId);
      accounts.splice(index, 1);
      ElMessage({
        message: t('delSuccessMsg'),
        type: 'success',
        plain: true,
      })
    })
  });
}

function refresh() {
  if (loading.value) {
    return
  }
  loading.value = false
  scrollbarRef.value.setScrollTop?.(0)
  accounts.splice(0, accounts.length)
  getAccountList()
}

function changeAccount(account) {
  if (dragState.active || Date.now() < suppressClickUntil) return
  accountStore.currentAccountId = account.accountId
  accountStore.currentAccount = account
}

function add() {
  addForm.suffix = addForm.suffix || settingStore.domainList[0]
  showAdd.value = true
  setTimeout(() => {
    addRef.value.focus()
  }, 100)
}

function setAsTop(account) {
  accountSetAsTop(account.accountId).then(() => {
    ElMessage({
      message: t('setSuccess'),
      type: 'success',
      plain: true,
    })

    const index = accounts.findIndex(item => item.accountId === account.accountId);
    if (index > -1) {
      const [item] = accounts.splice(index, 1);
      accounts.splice(1, 0, item);
    }

  });
}

async function copyAccount(account) {
  try {
    await navigator.clipboard.writeText(account);
    ElMessage({
      message: t('copySuccessMsg'),
      type: 'success',
      plain: true,
    })
  } catch (err) {
    console.error(`${t('copyFailMsg')}:`, err);
    ElMessage({
      message: t('copyFailMsg'),
      type: 'error',
      plain: true,
    })
  }
}

function getAccountList() {
  if (loading.value) return
  loading.value = true
  Promise.all([accountAllList(), accountGroupList()]).then(([list, groupList]) => {
    if (accounts.length === 0 && list && list.length > 0) {
      accountStore.currentAccount = list[0]
    }
    accounts.splice(0, accounts.length, ...(list || []))
    groups.splice(0, groups.length, ...(groupList || []))
    loading.value = false
  }).catch(() => {
    loading.value = false
  })
}


function submit() {

  if (addLoading.value) return

  if (!addForm.email) {
    ElMessage({
      message: t('emptyEmailMsg'),
      type: "error",
      plain: true
    })
    return
  }

  if (addForm.email.length < settingStore.settings.minEmailPrefix) {
    ElMessage({
      message: t('minEmailPrefix', {msg: settingStore.settings.minEmailPrefix}),
      type: 'error',
      plain: true,
    })
    return
  }

  if (!isEmail(addForm.email + addForm.suffix)) {
    ElMessage({
      message: t('notEmailMsg'),
      type: "error",
      plain: true
    })
    return
  }

  if (!verifyToken && (settingStore.settings.addEmailVerify === 0 || (settingStore.settings.addEmailVerify === 2 && settingStore.settings.addVerifyOpen))) {
    if (turnstileRecoveryAttempted) return
    if (!verifyShow.value) {
      verifyShow.value = true
      nextTick(() => {
        if (!turnstileId) {
          try {
            turnstileId = window.turnstile.render('.add-email-turnstile')
          } catch (e) {
            botJsError.value = true
            console.log('人机验证js加载失败')
            recoverTurnstile()
          }
        } else {
          window.turnstile.reset('.add-email-turnstile')
        }
      })
    } else if (botJsError.value) {
      recoverTurnstile()
    } else {
      ElMessage({
        message: t('botVerifyMsg'),
        type: "error",
        plain: true
      })
    }
    return;
  }

  addLoading.value = true
  accountAdd(addForm.email + addForm.suffix, verifyToken).then(account => {
    addLoading.value = false
    addForm.email = ''
    accounts.push(account)
    verifyToken = ''
    settingStore.settings.addVerifyOpen = account.addVerifyOpen
    ElMessage({
      message: t('addSuccessMsg'),
      type: "success",
      plain: true
    })
    verifyShow.value = false
    showAdd.value = false
    userStore.refreshUserInfo()
  }).catch(res => {
    if (res.code === 400) {
      verifyToken = ''
      if (turnstileId) {
        window.turnstile.reset(turnstileId)
      } else {
        nextTick(() => {
          turnstileId = window.turnstile.render('.add-email-turnstile')
        })
      }
      verifyShow.value = true
    }
    addLoading.value = false
  })
}
</script>
<style>
path[fill="#ffdda1"] {
  fill: #ffdd7d;
}
body.account-dragging {
  cursor: grabbing;
  user-select: none;
}
</style>
<style scoped lang="scss">
.account-box {

  border-right: 1px solid var(--el-border-color) !important;
  background-color: var(--el-bg-color);
  height: 100%;
  overflow: hidden;
  display: flex;
  flex-direction: column;

  .head-opt {
    display: flex;
    align-items: center;
    height: 38px;
    flex-shrink: 0;
    box-shadow: var(--header-actions-border);
    padding-left: 10px;
    padding-right: 10px;

    .icon {
      cursor: pointer;
    }

    .refresh {
      margin-left: 10px;
    }

    .add {
      margin-left: 2px;
    }

    .group {
      margin-left: auto;
      margin-right: 2px;
    }
  }

  .search-box {
    padding: 8px 10px 2px 10px;
    flex-shrink: 0;

    :deep(.el-input__wrapper) {
      border-radius: 6px;
    }
  }

  .scrollbar {
    width: 100%;
    flex: 1 1 auto;
    min-height: 0;
    height: auto;
    overflow: auto;

    .empty {
      display: flex;
      justify-content: center;
      align-items: center;
      height: 100%;
    }

    .group-header {
      display: flex;
      align-items: center;
      gap: 4px;
      padding: 8px 12px 4px 12px;
      margin-top: 6px;
      cursor: pointer;
      user-select: none;
      color: var(--el-text-color-primary);
      font-size: 13px;
      font-weight: 600;

      &.drag-group-over {
        background: var(--el-color-primary-light-9);
        border-radius: 6px;
      }

      .group-title {
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
      }

      .group-count {
        color: var(--el-text-color-secondary);
        font-weight: 400;
        font-size: 12px;
      }

      .group-actions {
        margin-left: auto;
        display: flex;
        gap: 8px;
        align-items: center;
        color: var(--el-text-color-secondary);

        .mdi-icon {
          cursor: pointer;
        }
      }
    }
  }

  .btn {
    width: 100%;
    margin-top: 15px;
  }

  .item {
    background-color: var(--el-bg-color);
    border-radius: 8px;
    padding: 10px;
    margin-bottom: 11px;
    margin-left: 10px;
    margin-right: 10px;
    cursor: pointer;
    user-select: none;
    position: relative;

    &.drag-source {
      opacity: 0.35;
    }

    &.drag-over-before::before,
    &.drag-over-after::after {
      content: '';
      position: absolute;
      left: 8px;
      right: 8px;
      height: 3px;
      border-radius: 2px;
      background: var(--el-color-primary);
      pointer-events: none;
      z-index: 1;
    }

    &.drag-over-before::before {
      top: 0;
    }

    &.drag-over-after::after {
      bottom: 0;
    }

    .account {
      font-weight: 400;
      font-size: 15px;
      margin-bottom: 20px;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }

    .opt {
      display: flex;
      justify-content: space-between;
      font-size: 12px;
      color: #888;

      .settings {
        display: flex;
        align-items: center;
        gap: 10px;
      }

      .send-email {
        display: flex;
        align-items: center;
      }
    }

    :deep(.el-card__body) {
      padding: 0;
    }
  }

  .item:first-child {
    margin-top: 10px;
  }

  .item-choose {
    background: var(--choose-account-background);
  }
}


.setting-icon {
  position: relative;
  top: 6px;
}

:deep(.el-input-group__append) {
  padding: 0 !important;
  padding-left: 8px !important;
  background: var(--el-bg-color);
}

.select {
  position: absolute;
  right: 30px;
  width: 100px;
  opacity: 0;
  pointer-events: none;
}

:deep(.el-dialog) {
  width: 400px !important;
  @media (max-width: 440px) {
    width: calc(100% - 40px) !important;
    margin-right: 20px !important;
    margin-left: 20px !important;
  }
}

:deep(.el-dialog.group-manage-dialog) {
  width: 640px !important;
  @media (max-width: 720px) {
    width: calc(100% - 40px) !important;
    margin-right: 20px !important;
    margin-left: 20px !important;
  }
}

:deep(.el-pagination .el-select) {
  width: 100px;
  background: var(--el-bg-color);
}

.add-email-turnstile {
  margin-top: 15px;
}

.turnstile-show {
  opacity: 1;
}

.turnstile-hide {
  opacity: 0;
  pointer-events: none;
  position: fixed;
}

.group-tip {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  margin-bottom: 10px;
}

.group-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;

  .group-tag-row {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 3px 8px;
    border-radius: 6px;
    background: var(--el-fill-color-light);
    font-size: 13px;

    .group-tag-name {
      max-width: 160px;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }

    .group-tag-count {
      color: var(--el-text-color-secondary);
      font-size: 12px;
    }

    .group-tag-icon {
      cursor: pointer;
      color: var(--el-text-color-secondary);
    }
  }
}

.group-toolbar {
  margin-bottom: 10px;
}

.drag-ghost {
  position: fixed;
  z-index: 3000;
  pointer-events: none;
  display: flex;
  align-items: center;
  gap: 6px;
  max-width: 230px;
  padding: 8px 12px;
  border-radius: 8px;
  background: var(--el-bg-color);
  color: var(--el-text-color-primary);
  border: 1px solid var(--el-border-color);
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.18);
  font-size: 14px;
  transform: translate(10px, 10px);

  span {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
}

.bulk-bar {
  display: flex;
  gap: 8px;
  margin-bottom: 10px;

  .bulk-select {
    width: 220px;
  }
}

</style>
