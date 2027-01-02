import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default(''),
  photoUrl: text('photo_url').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const userSettings = pgTable('user_settings', {
  userId: integer('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  theme: text('theme').notNull().default('dark'),
  targetLang: text('target_lang').notNull().default('tr'),
  style: text('style').notNull().default('dogal'),
  saveHistory: boolean('save_history').notNull().default(true),
  showFloatingButton: boolean('show_floating_button').notNull().default(true),
  confirmBeforeUpload: boolean('confirm_before_upload').notNull().default(false),
  preferredEngine: text('preferred_engine').notNull().default('libretranslate'),
  libreUrl: text('libre_url').notNull().default('http://127.0.0.1:5000'),
  allowCloudFallback: boolean('allow_cloud_fallback').notNull().default(false),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const translationHistory = pgTable(
  'translation_history',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    clientId: text('client_id').notNull(),
    type: text('type').notNull().default('text'),
    sourceText: text('source_text').notNull(),
    translation: text('translation').notNull(),
    sourceLang: text('source_lang').notNull().default('auto'),
    detectedLangName: text('detected_lang_name').notNull().default('Otomatik'),
    targetLang: text('target_lang').notNull().default('tr'),
    style: text('style').notNull().default('dogal'),
    favorite: boolean('favorite').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('translation_history_user_client_idx').on(table.userId, table.clientId),
    index('translation_history_user_created_idx').on(table.userId, table.createdAt),
  ]
);

export const usersRelations = relations(users, ({ one, many }) => ({
  settings: one(userSettings, {
    fields: [users.id],
    references: [userSettings.userId],
  }),
  history: many(translationHistory),
}));

export const userSettingsRelations = relations(userSettings, ({ one }) => ({
  user: one(users, {
    fields: [userSettings.userId],
    references: [users.id],
  }),
}));

export const translationHistoryRelations = relations(translationHistory, ({ one }) => ({
  user: one(users, {
    fields: [translationHistory.userId],
    references: [users.id],
  }),
}));
