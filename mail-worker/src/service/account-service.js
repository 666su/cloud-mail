import BizError from '../error/biz-error';
import verifyUtils from '../utils/verify-utils';
import emailUtils from '../utils/email-utils';
import userService from './user-service';
import emailService from './email-service';
import orm from '../entity/orm';
import account from '../entity/account';
import accountGroup from '../entity/account-group';
import { and, asc, eq, gt, inArray, count, sql, ne, or, lt, desc } from 'drizzle-orm';
import {accountConst, isDel, settingConst} from '../const/entity-const';
import settingService from './setting-service';
import turnstileService from './turnstile-service';
import roleService from './role-service';
import { t } from '../i18n/i18n';
import verifyRecordService from './verify-record-service';

const accountService = {

	async add(c, params, userId) {

		const { addEmailVerify , addEmail, manyEmail, addVerifyCount, minEmailPrefix, emailPrefixFilter } = await settingService.query(c);

		let { email, token } = params;


		if (!(addEmail === settingConst.addEmail.OPEN && manyEmail === settingConst.manyEmail.OPEN)) {
			throw new BizError(t('addAccountDisabled'));
		}


		if (!email) {
			throw new BizError(t('emptyEmail'));
		}

		if (!verifyUtils.isEmail(email)) {
			throw new BizError(t('notEmail'));
		}

		if (!c.env.domain.includes(emailUtils.getDomain(email))) {
			throw new BizError(t('notExistDomain'));
		}

		if (emailUtils.getName(email).length < minEmailPrefix) {
			throw new BizError(t('minEmailPrefix', { msg: minEmailPrefix } ));
		}

		if (emailPrefixFilter.some(content => emailUtils.getName(email).includes(content))) {
			throw new BizError(t('banEmailPrefix'));
		}

		let accountRow = await this.selectByEmailIncludeDel(c, email);

		if (accountRow && accountRow.isDel === isDel.DELETE) {
			throw new BizError(t('isDelAccount'));
		}

		if (accountRow) {
			throw new BizError(t('isRegAccount'));
		}

		if (email.includes('+')) {
			const baseEmail = emailUtils.getBaseEmail(email);
			const baseAccount = await this.selectByEmailIncludeDel(c, baseEmail);
			if (!baseAccount || baseAccount.userId !== userId) {
				throw new BizError(t('notOwner'));
			}
		}

		const userRow = await userService.selectById(c, userId);
		const roleRow = await roleService.selectById(c, userRow.type);

		if (userRow.email !== c.env.admin) {

			if (roleRow.accountCount > 0) {
				const userAccountCount = await accountService.countUserAccount(c, userId)
				if(userAccountCount >= roleRow.accountCount) throw new BizError(t('accountLimit'), 403);
			}

			if(!roleService.hasAvailDomainPerm(roleRow.availDomain, email)) {
				throw new BizError(t('noDomainPermAdd'),403)
			}

		}

		let addVerifyOpen = false

		if (addEmailVerify === settingConst.addEmailVerify.OPEN) {
			addVerifyOpen = true
			await turnstileService.verify(c, token);
		}

		if (addEmailVerify === settingConst.addEmailVerify.COUNT) {
			addVerifyOpen = await verifyRecordService.isOpenAddVerify(c, addVerifyCount);
			if (addVerifyOpen) {
				await turnstileService.verify(c,token)
			}
		}


		accountRow = await orm(c).insert(account).values({ email: email, userId: userId, name: emailUtils.getName(email) }).returning().get();

		if (addEmailVerify === settingConst.addEmailVerify.COUNT && !addVerifyOpen) {
			const row = await verifyRecordService.increaseAddCount(c);
			addVerifyOpen = row.count >= addVerifyCount
		}

		accountRow.addVerifyOpen = addVerifyOpen
		return accountRow;
	},

	selectByEmailIncludeDel(c, email) {
		return orm(c).select().from(account).where(sql`${account.email} COLLATE NOCASE = ${email}`).get();
	},

	list(c, params, userId) {

		let { accountId, size, lastSort } = params;

		accountId = Number(accountId);
		size = Number(size);
		lastSort = Number(lastSort);

		if (size > 30) {
			size = 30;
		}

		if (!accountId) {
			accountId = 0;
		}

		if(Number.isNaN(lastSort)) {
			lastSort = 9999999999;
		}

		return orm(c).select().from(account).where(
			and(
				eq(account.userId, userId),
				eq(account.isDel, isDel.NORMAL),
					or(
						lt(account.sort, lastSort),
						and(
							eq(account.sort, lastSort),
							gt(account.accountId, accountId)
						)
					))
				)
			.orderBy(desc(account.sort), asc(account.accountId))
			.limit(size)
			.all();
	},

	async allList(c, userId) {
		return orm(c).select().from(account).where(
			and(
				eq(account.userId, userId),
				eq(account.isDel, isDel.NORMAL)
			)
		)
			.orderBy(desc(account.sort), asc(account.accountId))
			.all();
	},

	async delete(c, params, userId) {

		let { accountId } = params;

		const user = await userService.selectById(c, userId);
		const accountRow = await this.selectById(c, accountId);

		if (accountRow.email === user.email) {
			throw new BizError(t('delMyAccount'));
		}

		if (accountRow.userId !== user.userId) {
			throw new BizError(t('noUserAccount'));
		}

		const { syncDelete } = await settingService.query(c);
		if (syncDelete === settingConst.syncDelete.OPEN) {
			await this.physicsDelete(c, { accountId });
			return;
		}

		await orm(c).update(account).set({ isDel: isDel.DELETE }).where(
			and(eq(account.userId, userId),
				eq(account.accountId, accountId)))
			.run();
	},

	selectById(c, accountId) {
		return orm(c).select().from(account).where(
			and(eq(account.accountId, accountId),
				eq(account.isDel, isDel.NORMAL)))
			.get();
	},

	async insert(c, params) {
		await orm(c).insert(account).values({ ...params }).returning();
	},

	async insertList(c, list) {
		await orm(c).insert(account).values(list).run();
	},

	async physicsDeleteByUserIds(c, userIds) {
		await emailService.physicsDeleteUserIds(c, userIds);
		await orm(c).delete(account).where(inArray(account.userId,userIds)).run();
	},

	async selectUserAccountCountList(c, userIds, del = isDel.NORMAL) {
		const result = await orm(c)
			.select({
				userId: account.userId,
				count: count(account.accountId)
			})
			.from(account)
			.where(and(
				inArray(account.userId, userIds),
				eq(account.isDel, del)
			))
			.groupBy(account.userId)
		return result;
	},

	async countUserAccount(c, userId) {
		const { num } = await orm(c).select({num: count()}).from(account).where(and(eq(account.userId, userId),eq(account.isDel, isDel.NORMAL))).get();
		return num;
	},

	async restoreByEmail(c, email) {
		await orm(c).update(account).set({isDel: isDel.NORMAL}).where(sql`${account.email} COLLATE NOCASE = ${email}`).run();
	},

	async restoreByUserId(c, userId) {
		await orm(c).update(account).set({isDel: isDel.NORMAL}).where(eq(account.userId, userId)).run();
	},

	async setName(c, params, userId) {
		const { name, accountId } = params
		if (name.length > 30) {
			throw new BizError(t('usernameLengthLimit'));
		}
		await orm(c).update(account).set({name}).where(and(eq(account.userId, userId),eq(account.accountId, accountId))).run();
	},

	async groupList(c, userId) {
		return orm(c).select().from(accountGroup)
			.where(eq(accountGroup.userId, userId))
			.orderBy(asc(accountGroup.sort), asc(accountGroup.groupId))
			.all();
	},

	async groupAdd(c, params, userId) {
		const name = String(params.name ?? '').trim();
		if (!name) {
			throw new BizError(t('emptyGroupName'));
		}
		if (name.length > 30) {
			throw new BizError(t('groupNameLengthLimit'));
		}
		const exist = await orm(c).select().from(accountGroup)
			.where(and(eq(accountGroup.userId, userId), eq(accountGroup.name, name)))
			.get();
		if (exist) {
			throw new BizError(t('groupNameExists'));
		}
		return await orm(c).insert(accountGroup).values({ name, userId }).returning().get();
	},

	async groupRename(c, params, userId) {
		const groupId = Number(params.groupId);
		const name = String(params.name ?? '').trim();
		if (!groupId) {
			throw new BizError(t('groupNotExist'));
		}
		if (!name) {
			throw new BizError(t('emptyGroupName'));
		}
		if (name.length > 30) {
			throw new BizError(t('groupNameLengthLimit'));
		}
		const groupRow = await orm(c).select().from(accountGroup)
			.where(and(eq(accountGroup.userId, userId), eq(accountGroup.groupId, groupId)))
			.get();
		if (!groupRow) {
			throw new BizError(t('groupNotExist'));
		}
		const exist = await orm(c).select().from(accountGroup)
			.where(and(eq(accountGroup.userId, userId), eq(accountGroup.name, name), ne(accountGroup.groupId, groupId)))
			.get();
		if (exist) {
			throw new BizError(t('groupNameExists'));
		}
		await orm(c).update(accountGroup).set({ name })
			.where(and(eq(accountGroup.userId, userId), eq(accountGroup.groupId, groupId)))
			.run();
	},

	async groupDelete(c, params, userId) {
		const groupId = Number(params.groupId);
		if (!groupId) {
			return;
		}
		await orm(c).update(account).set({ groupId: 0 })
			.where(and(eq(account.userId, userId), eq(account.groupId, groupId)))
			.run();
		await orm(c).delete(accountGroup)
			.where(and(eq(accountGroup.userId, userId), eq(accountGroup.groupId, groupId)))
			.run();
	},

	async setGroup(c, params, userId) {
		const accountId = Number(params.accountId);
		const groupId = Number(params.groupId ?? 0);
		if (groupId > 0) {
			const groupRow = await orm(c).select().from(accountGroup)
				.where(and(eq(accountGroup.userId, userId), eq(accountGroup.groupId, groupId)))
				.get();
			if (!groupRow) {
				throw new BizError(t('groupNotExist'));
			}
		}
		await orm(c).update(account).set({ groupId })
			.where(and(eq(account.userId, userId), eq(account.accountId, accountId)))
			.run();
	},

	async setGroupBatch(c, params, userId) {
		const groupId = Number(params.groupId ?? 0);
		const accountIds = Array.isArray(params.accountIds)
			? params.accountIds.map(Number).filter(id => Number.isInteger(id) && id > 0)
			: [];
		if (accountIds.length === 0) {
			return;
		}
		if (groupId > 0) {
			const groupRow = await orm(c).select().from(accountGroup)
				.where(and(eq(accountGroup.userId, userId), eq(accountGroup.groupId, groupId)))
				.get();
			if (!groupRow) {
				throw new BizError(t('groupNotExist'));
			}
		}
		await orm(c).update(account).set({ groupId })
			.where(and(eq(account.userId, userId), inArray(account.accountId, accountIds)))
			.run();
	},

	async setOrder(c, params, userId) {
		const list = Array.isArray(params.accounts) ? params.accounts : [];
		const rows = [];
		const groupIds = new Set();
		for (const item of list) {
			const accountId = Number(item?.accountId);
			const groupId = Number(item?.groupId ?? 0);
			if (!Number.isInteger(accountId) || accountId <= 0) continue;
			if (!Number.isInteger(groupId) || groupId < 0) continue;
			rows.push({ accountId, groupId });
			if (groupId > 0) groupIds.add(groupId);
		}
		if (rows.length === 0) {
			return;
		}
		if (groupIds.size > 0) {
			const groups = await orm(c).select({ groupId: accountGroup.groupId }).from(accountGroup)
				.where(and(eq(accountGroup.userId, userId), inArray(accountGroup.groupId, [...groupIds])))
				.all();
			if (groups.length !== groupIds.size) {
				throw new BizError(t('groupNotExist'));
			}
		}
		const total = rows.length;
		const statements = rows.map((row, index) =>
			c.env.db.prepare('UPDATE account SET sort = ?, group_id = ? WHERE account_id = ? AND user_id = ?')
				.bind(total - index, row.groupId, row.accountId, userId)
		);
		for (let i = 0; i < statements.length; i += 50) {
			await c.env.db.batch(statements.slice(i, i + 50));
		}
	},

	async allAccount(c, params) {

		let { userId, num, size } = params

		userId = Number(userId)

		num = Number(num)
		size = Number(size)

		if (size > 30) {
			size = 30;
		}

		num = (num - 1) * size;

		const userRow = await userService.selectByIdIncludeDel(c, userId);

		const list = await orm(c).select().from(account).where(and(eq(account.userId, userId),ne(account.email,userRow.email))).limit(size).offset(num);
		const { total } = await orm(c).select({ total: count() }).from(account).where(eq(account.userId, userId)).get();

		return { list, total }
	},

	async physicsDelete(c, params) {
		const { accountId } = params
		await emailService.physicsDeleteByAccountId(c, accountId)
		await orm(c).delete(account).where(eq(account.accountId, accountId)).run();
	},

	async setAllReceive(c, params, userId) {
		let a = null
		const { accountId } = params;
		const accountRow = await this.selectById(c, accountId);
		if (accountRow.userId !== userId) {
			return;
		}
		await orm(c).update(account).set({ allReceive: accountConst.allReceive.CLOSE }).where(eq(account.userId, userId)).run();
		await orm(c).update(account).set({ allReceive: accountRow.allReceive ? 0 : 1 }).where(eq(account.accountId, accountId)).run();
	},

	async setAsTop(c, params, userId) {
		const { accountId } = params;
		const userRow = await userService.selectById(c, userId);
		const mainAccountRow = await accountService.selectByEmailIncludeDel(c, userRow.email);
		let mainSort = mainAccountRow.sort === 0 ? 2 : mainAccountRow.sort + 1;
		await orm(c).update(account).set({ sort: mainSort }).where(eq(account.accountId, mainAccountRow.accountId)).run();
		await orm(c).update(account).set({ sort: mainSort - 1 }).where(and(eq(account.accountId, accountId),eq(account.userId,userId))).run();
	}
};

export default accountService;
