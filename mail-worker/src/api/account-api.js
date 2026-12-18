import app from '../hono/hono';
import accountService from '../service/account-service';
import result from '../model/result';
import userContext from '../security/user-context';

app.get('/account/list', async (c) => {
	const list = await accountService.list(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok(list));
});

app.get('/account/allList', async (c) => {
	const list = await accountService.allList(c, userContext.getUserId(c));
	return c.json(result.ok(list));
});

app.get('/account/groupList', async (c) => {
	const list = await accountService.groupList(c, userContext.getUserId(c));
	return c.json(result.ok(list));
});

app.post('/account/groupAdd', async (c) => {
	const group = await accountService.groupAdd(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(group));
});

app.put('/account/groupRename', async (c) => {
	await accountService.groupRename(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok());
});

app.delete('/account/groupDelete', async (c) => {
	await accountService.groupDelete(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok());
});

app.put('/account/setGroup', async (c) => {
	await accountService.setGroup(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok());
});

app.put('/account/setGroupBatch', async (c) => {
	await accountService.setGroupBatch(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok());
});

app.put('/account/setOrder', async (c) => {
	await accountService.setOrder(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok());
});

app.delete('/account/delete', async (c) => {
	await accountService.delete(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok());
});

app.post('/account/add', async (c) => {
	const account = await accountService.add(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(account));
});

app.put('/account/setName', async (c) => {
	await accountService.setName(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok());
});

app.put('/account/setAllReceive', async (c) => {
	await accountService.setAllReceive(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok());
});

app.put('/account/setAsTop', async (c) => {
	await accountService.setAsTop(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok());
});
