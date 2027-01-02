import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { translationHistory, userSettings, users } from './schema.ts';

export interface UserSettingsInput {
  theme?: 'dark' | 'light';
  targetLang?: string;
  style?: string;
  saveHistory?: boolean;
  showFloatingButton?: boolean;
  confirmBeforeUpload?: boolean;
  preferredEngine?: string;
  libreUrl?: string;
  allowCloudFallback?: boolean;
}

export interface HistorySyncInput {
  clientId: string;
  type: string;
  sourceText: string;
  translation: string;
  sourceLang: string;
  detectedLangName: string;
  targetLang: string;
  style: string;
  favorite?: boolean;
  createdAt?: string;
}

const VALID_TYPES = new Set(['text', 'image', 'batch_image', 'screenshot', 'webpage', 'pdf']);
const VALID_STYLES = new Set(['dogal', 'resmi', 'gunluk', 'akademik', 'teknik']);

function safeType(raw: string): string {
  return VALID_TYPES.has(raw) ? raw : 'text';
}

function safeStyle(raw: string): string {
  return VALID_STYLES.has(raw) ? raw : 'dogal';
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName = '',
  photoUrl = ''
) {
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName,
        photoUrl,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          ...(displayName ? { displayName } : {}),
          ...(photoUrl ? { photoUrl } : {}),
          updatedAt: new Date(),
        },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Kullanıcı profili senkronize edilemedi.', { cause: error });
  }
}

export async function getSettingsForUser(userId: number) {
  try {
    const rows = await db
      .select()
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1);
    return rows[0] || null;
  } catch (error) {
    console.error('Database getSettings failed:', error);
    throw new Error('Ayarlar veritabanından okunamadı.', { cause: error });
  }
}

export async function upsertSettingsForUser(userId: number, input: UserSettingsInput) {
  try {
    const theme = input.theme === 'light' ? 'light' : 'dark';
    const targetLang = String(input.targetLang || 'tr').slice(0, 16);
    const style = safeStyle(String(input.style || 'dogal'));
    const saveHistory = typeof input.saveHistory === 'boolean' ? input.saveHistory : true;
    const showFloatingButton =
      typeof input.showFloatingButton === 'boolean' ? input.showFloatingButton : true;
    const confirmBeforeUpload =
      typeof input.confirmBeforeUpload === 'boolean' ? input.confirmBeforeUpload : false;
    const preferredEngine = String(input.preferredEngine || 'libretranslate').slice(0, 40);
    const libreUrl = String(input.libreUrl || 'http://127.0.0.1:5000').slice(0, 240);
    const allowCloudFallback =
      typeof input.allowCloudFallback === 'boolean' ? input.allowCloudFallback : false;

    const result = await db
      .insert(userSettings)
      .values({
        userId,
        theme,
        targetLang,
        style,
        saveHistory,
        showFloatingButton,
        confirmBeforeUpload,
        preferredEngine,
        libreUrl,
        allowCloudFallback,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: userSettings.userId,
        set: {
          theme,
          targetLang,
          style,
          saveHistory,
          showFloatingButton,
          confirmBeforeUpload,
          preferredEngine,
          libreUrl,
          allowCloudFallback,
          updatedAt: new Date(),
        },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database upsertSettings failed:', error);
    throw new Error('Ayarlar veritabanına kaydedilemedi.', { cause: error });
  }
}

export async function listHistoryForUser(userId: number, limit = 100) {
  try {
    const safeLimit = Math.max(1, Math.min(200, Math.round(limit)));
    return await db
      .select({
        id: translationHistory.id,
        clientId: translationHistory.clientId,
        type: translationHistory.type,
        sourceText: translationHistory.sourceText,
        translation: translationHistory.translation,
        sourceLang: translationHistory.sourceLang,
        detectedLangName: translationHistory.detectedLangName,
        targetLang: translationHistory.targetLang,
        style: translationHistory.style,
        favorite: translationHistory.favorite,
        createdAt: translationHistory.createdAt,
      })
      .from(translationHistory)
      .where(eq(translationHistory.userId, userId))
      .orderBy(desc(translationHistory.createdAt))
      .limit(safeLimit);
  } catch (error) {
    console.error('Database listHistory failed:', error);
    throw new Error('Çeviri geçmişi okunamadı.', { cause: error });
  }
}

export async function upsertHistoryItem(userId: number, item: HistorySyncInput) {
  try {
    const clientId = String(item.clientId || '').trim().slice(0, 120);
    if (!clientId) {
      throw new Error('Geçersiz geçmiş kaydı kimliği.');
    }
    const createdAt =
      item.createdAt && !Number.isNaN(Date.parse(item.createdAt))
        ? new Date(item.createdAt)
        : new Date();

    const rows = await db
      .insert(translationHistory)
      .values({
        userId,
        clientId,
        type: safeType(item.type),
        sourceText: String(item.sourceText || '').slice(0, 12000),
        translation: String(item.translation || '').slice(0, 12000),
        sourceLang: String(item.sourceLang || 'auto').slice(0, 20),
        detectedLangName: String(item.detectedLangName || 'Otomatik').slice(0, 80),
        targetLang: String(item.targetLang || 'tr').slice(0, 20),
        style: safeStyle(item.style),
        favorite: Boolean(item.favorite),
        createdAt,
      })
      .onConflictDoUpdate({
        target: [translationHistory.userId, translationHistory.clientId],
        set: {
          favorite: Boolean(item.favorite),
          translation: String(item.translation || '').slice(0, 12000),
        },
      })
      .returning();
    return rows[0];
  } catch (error) {
    console.error('Database upsertHistoryItem failed:', error);
    throw new Error('Çeviri geçmişi kaydedilemedi.', { cause: error });
  }
}

export async function toggleHistoryFavorite(userId: number, clientId: string) {
  try {
    const existing = await db
      .select({
        id: translationHistory.id,
        favorite: translationHistory.favorite,
      })
      .from(translationHistory)
      .where(
        and(eq(translationHistory.userId, userId), eq(translationHistory.clientId, clientId))
      )
      .limit(1);

    if (existing.length === 0) return null;
    const nextFav = !existing[0].favorite;
    const updated = await db
      .update(translationHistory)
      .set({ favorite: nextFav })
      .where(and(eq(translationHistory.id, existing[0].id), eq(translationHistory.userId, userId)))
      .returning();
    return updated[0] || null;
  } catch (error) {
    console.error('Database toggleFavorite failed:', error);
    throw new Error('Favori durumu güncellenemedi.', { cause: error });
  }
}

export async function deleteHistoryItem(userId: number, clientId: string) {
  try {
    const deleted = await db
      .delete(translationHistory)
      .where(
        and(eq(translationHistory.userId, userId), eq(translationHistory.clientId, clientId))
      )
      .returning({ id: translationHistory.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Database deleteHistoryItem failed:', error);
    throw new Error('Geçmiş kaydı silinemedi.', { cause: error });
  }
}

export async function clearHistoryForUser(userId: number) {
  try {
    await db
      .delete(translationHistory)
      .where(eq(translationHistory.userId, userId));
    return true;
  } catch (error) {
    console.error('Database clearHistory failed:', error);
    throw new Error('Çeviri geçmişi temizlenemedi.', { cause: error });
  }
}
