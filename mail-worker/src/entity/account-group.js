import { sqliteTable, text, integer} from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
export const accountGroup = sqliteTable('account_group', {
	groupId: integer('group_id').primaryKey({ autoIncrement: true }),
	name: text('name').notNull(),
	userId: integer('user_id').notNull(),
	sort: integer('sort').default(0).notNull(),
	createTime: text('create_time').default(sql`CURRENT_TIMESTAMP`),
});
export default accountGroup
