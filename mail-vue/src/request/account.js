import http from '@/axios/index.js'

export function accountList(accountId, size, lastSort) {
    return http.get('/account/list', {params: {accountId, size, lastSort}});
}

export function accountAllList() {
    return http.get('/account/allList');
}

export function accountGroupList() {
    return http.get('/account/groupList');
}

export function accountGroupAdd(name) {
    return http.post('/account/groupAdd', {name});
}

export function accountGroupRename(groupId, name) {
    return http.put('/account/groupRename', {groupId, name});
}

export function accountGroupDelete(groupId) {
    return http.delete('/account/groupDelete', {params: {groupId}});
}

export function accountSetGroup(accountId, groupId) {
    return http.put('/account/setGroup', {accountId, groupId});
}

export function accountSetGroupBatch(accountIds, groupId) {
    return http.put('/account/setGroupBatch', {accountIds, groupId});
}

export function accountSetOrder(accounts) {
    return http.put('/account/setOrder', {accounts});
}

export function accountAdd(email,token) {
    return http.post('/account/add', {email,token})
}

export function accountSetName(accountId,name) {
    return http.put('/account/setName', {name,accountId})
}

export function accountDelete(accountId) {
    return http.delete('/account/delete', {params: {accountId}})
}

export function accountSetAllReceive(accountId) {
    return http.put('/account/setAllReceive', {accountId})
}

export function accountSetAsTop(accountId) {
    return http.put('/account/setAsTop', {accountId})
}
