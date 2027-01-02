import { Router } from 'express';
import { requireAuth, type AuthRequest } from '../../src/middleware/auth.ts';
import {
  clearHistoryForUser,
  deleteHistoryItem,
  getOrCreateUser,
  getSettingsForUser,
  listHistoryForUser,
  toggleHistoryFavorite,
  upsertHistoryItem,
  upsertSettingsForUser,
  type HistorySyncInput,
} from '../../src/db/users.ts';

export const syncRouter = Router();

async function resolveUser(req: AuthRequest) {
  const token = req.user!;
  const email = typeof token.email === 'string' ? token.email : '';
  const displayName = typeof token.name === 'string' ? token.name : '';
  const photoUrl = typeof token.picture === 'string' ? token.picture : '';
  return getOrCreateUser(token.uid, email, displayName, photoUrl);
}

function serializeHistoryRow(row: {
  clientId: string;
  type: string;
  sourceText: string;
  translation: string;
  sourceLang: string;
  detectedLangName: string;
  targetLang: string;
  style: string;
  favorite: boolean;
  createdAt: Date;
}) {
  return {
    id: row.clientId,
    type: row.type,
    sourceText: row.sourceText,
    translation: row.translation,
    sourceLang: row.sourceLang,
    detectedLangName: row.detectedLangName,
    targetLang: row.targetLang,
    style: row.style,
    favorite: row.favorite,
    createdAt: row.createdAt.toISOString(),
  };
}

// 1. Oturum profili
syncRouter.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveUser(req);
    res.json({
      user: {
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        photoUrl: user.photoUrl,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Profil alınamadı.';
    res.status(500).json({ error: message });
  }
});

// 2. Platformlar arası başlangıç senkronizasyonu (yerel geçmişi tekilleştirerek PostgreSQL'e taşır)
syncRouter.post('/api/sync/bootstrap', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveUser(req);
    const localItems = Array.isArray(req.body?.localHistory)
      ? (req.body.localHistory as Array<Record<string, unknown>>).slice(0, 60)
      : [];

    for (const raw of localItems) {
      const clientId = String(raw?.id || raw?.clientId || '').trim();
      const sourceText = String(raw?.sourceText || '').trim();
      const translation = String(raw?.translation || '').trim();
      if (!clientId || (!sourceText && !translation)) continue;
      await upsertHistoryItem(user.id, {
        clientId,
        type: String(raw?.type || 'text'),
        sourceText,
        translation,
        sourceLang: String(raw?.sourceLang || 'auto'),
        detectedLangName: String(raw?.detectedLangName || 'Otomatik'),
        targetLang: String(raw?.targetLang || 'tr'),
        style: String(raw?.style || 'dogal'),
        favorite: Boolean(raw?.favorite),
        createdAt: typeof raw?.createdAt === 'string' ? raw.createdAt : undefined,
      });
    }

    const [settings, rows] = await Promise.all([
      getSettingsForUser(user.id),
      listHistoryForUser(user.id, 120),
    ]);

    res.json({
      user: {
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        photoUrl: user.photoUrl,
      },
      settings: settings
        ? {
            theme: settings.theme === 'light' ? 'light' : 'dark',
            targetLang: settings.targetLang,
            style: settings.style,
            saveHistory: settings.saveHistory,
            showFloatingButton: settings.showFloatingButton,
            confirmBeforeUpload: settings.confirmBeforeUpload,
            preferredEngine: settings.preferredEngine,
            libreUrl: settings.libreUrl,
            allowCloudFallback: settings.allowCloudFallback,
            updatedAt: settings.updatedAt.toISOString(),
          }
        : null,
      history: rows.map(serializeHistoryRow),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Senkronizasyon başarısız.';
    res.status(500).json({ error: message });
  }
});

// 3. Ayarlar (GET / PUT)
syncRouter.get('/api/settings', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveUser(req);
    const settings = await getSettingsForUser(user.id);
    res.json({ settings });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Ayarlar alınamadı.';
    res.status(500).json({ error: message });
  }
});

syncRouter.put('/api/settings', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveUser(req);
    const saved = await upsertSettingsForUser(user.id, {
      theme: req.body?.theme === 'light' ? 'light' : 'dark',
      targetLang: typeof req.body?.targetLang === 'string' ? req.body.targetLang : 'tr',
      style: typeof req.body?.style === 'string' ? req.body.style : 'dogal',
      saveHistory: typeof req.body?.saveHistory === 'boolean' ? req.body.saveHistory : true,
      showFloatingButton:
        typeof req.body?.showFloatingButton === 'boolean' ? req.body.showFloatingButton : true,
      confirmBeforeUpload:
        typeof req.body?.confirmBeforeUpload === 'boolean' ? req.body.confirmBeforeUpload : false,
      preferredEngine:
        typeof req.body?.preferredEngine === 'string' ? req.body.preferredEngine : 'libretranslate',
      libreUrl:
        typeof req.body?.libreUrl === 'string' ? req.body.libreUrl : 'http://127.0.0.1:5000',
      allowCloudFallback:
        typeof req.body?.allowCloudFallback === 'boolean' ? req.body.allowCloudFallback : false,
    });
    res.json({
      settings: {
        theme: saved.theme,
        targetLang: saved.targetLang,
        style: saved.style,
        saveHistory: saved.saveHistory,
        showFloatingButton: saved.showFloatingButton,
        confirmBeforeUpload: saved.confirmBeforeUpload,
        preferredEngine: saved.preferredEngine,
        libreUrl: saved.libreUrl,
        allowCloudFallback: saved.allowCloudFallback,
        updatedAt: saved.updatedAt.toISOString(),
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Ayarlar kaydedilemedi.';
    res.status(500).json({ error: message });
  }
});

// 4. Geçmiş ve Favoriler (Strict per-user ownership)
syncRouter.get('/api/history', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveUser(req);
    const limit = Number(req.query.limit || 120);
    const rows = await listHistoryForUser(user.id, Number.isFinite(limit) ? limit : 120);
    res.json({ history: rows.map(serializeHistoryRow) });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Geçmiş alınamadı.';
    res.status(500).json({ error: message });
  }
});

syncRouter.post('/api/history', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveUser(req);
    const payload: HistorySyncInput = {
      clientId: String(req.body?.id || req.body?.clientId || '').trim(),
      type: String(req.body?.type || 'text'),
      sourceText: String(req.body?.sourceText || ''),
      translation: String(req.body?.translation || ''),
      sourceLang: String(req.body?.sourceLang || 'auto'),
      detectedLangName: String(req.body?.detectedLangName || 'Otomatik'),
      targetLang: String(req.body?.targetLang || 'tr'),
      style: String(req.body?.style || 'dogal'),
      favorite: Boolean(req.body?.favorite),
      createdAt: typeof req.body?.createdAt === 'string' ? req.body.createdAt : undefined,
    };
    if (!payload.clientId) {
      res.status(400).json({ error: 'Kayıt kimliği (id) zorunludur.' });
      return;
    }
    const saved = await upsertHistoryItem(user.id, payload);
    res.status(201).json({ item: serializeHistoryRow(saved) });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Kayıt eklenemedi.';
    res.status(500).json({ error: message });
  }
});

syncRouter.patch('/api/history/:clientId/favorite', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveUser(req);
    const clientId = String(req.params.clientId || '').trim();
    const updated = await toggleHistoryFavorite(user.id, clientId);
    if (!updated) {
      res.status(404).json({ error: 'Kayıt bulunamadı.' });
      return;
    }
    res.json({ item: serializeHistoryRow(updated) });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Favori güncellenemedi.';
    res.status(500).json({ error: message });
  }
});

syncRouter.delete('/api/history/:clientId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveUser(req);
    const clientId = String(req.params.clientId || '').trim();
    const ok = await deleteHistoryItem(user.id, clientId);
    if (!ok) {
      res.status(404).json({ error: 'Kayıt bulunamadı.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Kayıt silinemedi.';
    res.status(500).json({ error: message });
  }
});

syncRouter.delete('/api/history', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveUser(req);
    await clearHistoryForUser(user.id);
    res.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Geçmiş temizlenemedi.';
    res.status(500).json({ error: message });
  }
});
