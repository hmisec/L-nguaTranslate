var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc2) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc2 = __getOwnPropDesc(from, key)) || desc2.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// server.ts
var import_dotenv = __toESM(require("dotenv"), 1);
var import_express2 = __toESM(require("express"), 1);
var import_fs = __toESM(require("fs"), 1);
var import_path = __toESM(require("path"), 1);
var import_archiver = require("archiver");
var import_genai2 = require("@google/genai");
var import_tesseract = require("tesseract.js");

// server/routes/sync.ts
var import_express = require("express");

// src/lib/firebase-admin.ts
var import_app = require("firebase-admin/app");
var import_auth = require("firebase-admin/auth");

// firebase-applet-config.json
var firebase_applet_config_default = {
  projectId: "vast-store-h0z9n",
  appId: "1:1038344768695:web:cef3960080c1b654915132",
  apiKey: "AIzaSyAFGqLJAwe5cX104VC1e18gofZlyE2wPMU",
  authDomain: "vast-store-h0z9n.firebaseapp.com",
  storageBucket: "vast-store-h0z9n.firebasestorage.app",
  messagingSenderId: "1038344768695",
  measurementId: "",
  oAuthClientId: "1038344768695-fv51tmnrrsgumek2qlkts87vpbk3b649.apps.googleusercontent.com",
  recaptchaSiteKey: ""
};

// src/lib/firebase-admin.ts
var adminApp = (0, import_app.getApps)().length ? (0, import_app.getApp)() : (0, import_app.initializeApp)({
  projectId: firebase_applet_config_default.projectId
});
var adminAuth = (0, import_auth.getAuth)(adminApp);

// src/middleware/auth.ts
var requireAuth = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Oturum do\u011Frulamas\u0131 gerekli." });
    return;
  }
  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    res.status(401).json({ error: "Ge\xE7ersiz oturum belirteci." });
    return;
  }
  try {
    req.user = await adminAuth.verifyIdToken(token);
    next();
  } catch (error) {
    console.error("Error verifying Firebase ID token:", error);
    res.status(401).json({ error: "Oturum s\xFCresi dolmu\u015F veya ge\xE7ersiz." });
  }
};

// src/db/users.ts
var import_drizzle_orm2 = require("drizzle-orm");

// src/db/index.ts
var import_node_postgres = require("drizzle-orm/node-postgres");
var import_pg = require("pg");

// src/db/schema.ts
var schema_exports = {};
__export(schema_exports, {
  translationHistory: () => translationHistory,
  translationHistoryRelations: () => translationHistoryRelations,
  userSettings: () => userSettings,
  userSettingsRelations: () => userSettingsRelations,
  users: () => users,
  usersRelations: () => usersRelations
});
var import_drizzle_orm = require("drizzle-orm");
var import_pg_core = require("drizzle-orm/pg-core");
var users = (0, import_pg_core.pgTable)("users", {
  id: (0, import_pg_core.serial)("id").primaryKey(),
  uid: (0, import_pg_core.text)("uid").notNull().unique(),
  email: (0, import_pg_core.text)("email").notNull(),
  displayName: (0, import_pg_core.text)("display_name").notNull().default(""),
  photoUrl: (0, import_pg_core.text)("photo_url").notNull().default(""),
  createdAt: (0, import_pg_core.timestamp)("created_at").defaultNow().notNull(),
  updatedAt: (0, import_pg_core.timestamp)("updated_at").defaultNow().notNull()
});
var userSettings = (0, import_pg_core.pgTable)("user_settings", {
  userId: (0, import_pg_core.integer)("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  theme: (0, import_pg_core.text)("theme").notNull().default("dark"),
  targetLang: (0, import_pg_core.text)("target_lang").notNull().default("tr"),
  style: (0, import_pg_core.text)("style").notNull().default("dogal"),
  saveHistory: (0, import_pg_core.boolean)("save_history").notNull().default(true),
  showFloatingButton: (0, import_pg_core.boolean)("show_floating_button").notNull().default(true),
  confirmBeforeUpload: (0, import_pg_core.boolean)("confirm_before_upload").notNull().default(false),
  preferredEngine: (0, import_pg_core.text)("preferred_engine").notNull().default("libretranslate"),
  libreUrl: (0, import_pg_core.text)("libre_url").notNull().default("http://127.0.0.1:5000"),
  allowCloudFallback: (0, import_pg_core.boolean)("allow_cloud_fallback").notNull().default(false),
  updatedAt: (0, import_pg_core.timestamp)("updated_at").defaultNow().notNull()
});
var translationHistory = (0, import_pg_core.pgTable)(
  "translation_history",
  {
    id: (0, import_pg_core.serial)("id").primaryKey(),
    userId: (0, import_pg_core.integer)("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    clientId: (0, import_pg_core.text)("client_id").notNull(),
    type: (0, import_pg_core.text)("type").notNull().default("text"),
    sourceText: (0, import_pg_core.text)("source_text").notNull(),
    translation: (0, import_pg_core.text)("translation").notNull(),
    sourceLang: (0, import_pg_core.text)("source_lang").notNull().default("auto"),
    detectedLangName: (0, import_pg_core.text)("detected_lang_name").notNull().default("Otomatik"),
    targetLang: (0, import_pg_core.text)("target_lang").notNull().default("tr"),
    style: (0, import_pg_core.text)("style").notNull().default("dogal"),
    favorite: (0, import_pg_core.boolean)("favorite").notNull().default(false),
    createdAt: (0, import_pg_core.timestamp)("created_at").defaultNow().notNull()
  },
  (table) => [
    (0, import_pg_core.uniqueIndex)("translation_history_user_client_idx").on(table.userId, table.clientId),
    (0, import_pg_core.index)("translation_history_user_created_idx").on(table.userId, table.createdAt)
  ]
);
var usersRelations = (0, import_drizzle_orm.relations)(users, ({ one, many }) => ({
  settings: one(userSettings, {
    fields: [users.id],
    references: [userSettings.userId]
  }),
  history: many(translationHistory)
}));
var userSettingsRelations = (0, import_drizzle_orm.relations)(userSettings, ({ one }) => ({
  user: one(users, {
    fields: [userSettings.userId],
    references: [users.id]
  })
}));
var translationHistoryRelations = (0, import_drizzle_orm.relations)(translationHistory, ({ one }) => ({
  user: one(users, {
    fields: [translationHistory.userId],
    references: [users.id]
  })
}));

// src/db/index.ts
var createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new import_pg.Pool({
      host: process.env["SQL_HOST"],
      user: process.env["SQL_USER"],
      password: process.env["SQL_PASSWORD"],
      database: process.env["SQL_DB_NAME"],
      max: 10,
      connectionTimeoutMillis: 15e3
    });
    global._postgresPool.on("error", (err) => {
      console.error("Unexpected error on idle SQL pool client:", err);
    });
  }
  return global._postgresPool;
};
var pool = createPool();
var db = (0, import_node_postgres.drizzle)(pool, { schema: schema_exports });

// src/db/users.ts
var VALID_TYPES = /* @__PURE__ */ new Set(["text", "image", "batch_image", "screenshot", "webpage", "pdf"]);
var VALID_STYLES = /* @__PURE__ */ new Set(["dogal", "resmi", "gunluk", "akademik", "teknik"]);
function safeType(raw) {
  return VALID_TYPES.has(raw) ? raw : "text";
}
function safeStyle(raw) {
  return VALID_STYLES.has(raw) ? raw : "dogal";
}
async function getOrCreateUser(uid, email, displayName = "", photoUrl = "") {
  try {
    const result = await db.insert(users).values({
      uid,
      email,
      displayName,
      photoUrl,
      updatedAt: /* @__PURE__ */ new Date()
    }).onConflictDoUpdate({
      target: users.uid,
      set: {
        email,
        ...displayName ? { displayName } : {},
        ...photoUrl ? { photoUrl } : {},
        updatedAt: /* @__PURE__ */ new Date()
      }
    }).returning();
    return result[0];
  } catch (error) {
    console.error("Database user upsert failed:", error);
    throw new Error("Kullan\u0131c\u0131 profili senkronize edilemedi.", { cause: error });
  }
}
async function getSettingsForUser(userId) {
  try {
    const rows = await db.select().from(userSettings).where((0, import_drizzle_orm2.eq)(userSettings.userId, userId)).limit(1);
    return rows[0] || null;
  } catch (error) {
    console.error("Database getSettings failed:", error);
    throw new Error("Ayarlar veritaban\u0131ndan okunamad\u0131.", { cause: error });
  }
}
async function upsertSettingsForUser(userId, input) {
  try {
    const theme = input.theme === "light" ? "light" : "dark";
    const targetLang = String(input.targetLang || "tr").slice(0, 16);
    const style = safeStyle(String(input.style || "dogal"));
    const saveHistory = typeof input.saveHistory === "boolean" ? input.saveHistory : true;
    const showFloatingButton = typeof input.showFloatingButton === "boolean" ? input.showFloatingButton : true;
    const confirmBeforeUpload = typeof input.confirmBeforeUpload === "boolean" ? input.confirmBeforeUpload : false;
    const preferredEngine = String(input.preferredEngine || "libretranslate").slice(0, 40);
    const libreUrl = String(input.libreUrl || "http://127.0.0.1:5000").slice(0, 240);
    const allowCloudFallback = typeof input.allowCloudFallback === "boolean" ? input.allowCloudFallback : false;
    const result = await db.insert(userSettings).values({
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
      updatedAt: /* @__PURE__ */ new Date()
    }).onConflictDoUpdate({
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
        updatedAt: /* @__PURE__ */ new Date()
      }
    }).returning();
    return result[0];
  } catch (error) {
    console.error("Database upsertSettings failed:", error);
    throw new Error("Ayarlar veritaban\u0131na kaydedilemedi.", { cause: error });
  }
}
async function listHistoryForUser(userId, limit = 100) {
  try {
    const safeLimit = Math.max(1, Math.min(200, Math.round(limit)));
    return await db.select({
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
      createdAt: translationHistory.createdAt
    }).from(translationHistory).where((0, import_drizzle_orm2.eq)(translationHistory.userId, userId)).orderBy((0, import_drizzle_orm2.desc)(translationHistory.createdAt)).limit(safeLimit);
  } catch (error) {
    console.error("Database listHistory failed:", error);
    throw new Error("\xC7eviri ge\xE7mi\u015Fi okunamad\u0131.", { cause: error });
  }
}
async function upsertHistoryItem(userId, item) {
  try {
    const clientId = String(item.clientId || "").trim().slice(0, 120);
    if (!clientId) {
      throw new Error("Ge\xE7ersiz ge\xE7mi\u015F kayd\u0131 kimli\u011Fi.");
    }
    const createdAt = item.createdAt && !Number.isNaN(Date.parse(item.createdAt)) ? new Date(item.createdAt) : /* @__PURE__ */ new Date();
    const rows = await db.insert(translationHistory).values({
      userId,
      clientId,
      type: safeType(item.type),
      sourceText: String(item.sourceText || "").slice(0, 12e3),
      translation: String(item.translation || "").slice(0, 12e3),
      sourceLang: String(item.sourceLang || "auto").slice(0, 20),
      detectedLangName: String(item.detectedLangName || "Otomatik").slice(0, 80),
      targetLang: String(item.targetLang || "tr").slice(0, 20),
      style: safeStyle(item.style),
      favorite: Boolean(item.favorite),
      createdAt
    }).onConflictDoUpdate({
      target: [translationHistory.userId, translationHistory.clientId],
      set: {
        favorite: Boolean(item.favorite),
        translation: String(item.translation || "").slice(0, 12e3)
      }
    }).returning();
    return rows[0];
  } catch (error) {
    console.error("Database upsertHistoryItem failed:", error);
    throw new Error("\xC7eviri ge\xE7mi\u015Fi kaydedilemedi.", { cause: error });
  }
}
async function toggleHistoryFavorite(userId, clientId) {
  try {
    const existing = await db.select({
      id: translationHistory.id,
      favorite: translationHistory.favorite
    }).from(translationHistory).where(
      (0, import_drizzle_orm2.and)((0, import_drizzle_orm2.eq)(translationHistory.userId, userId), (0, import_drizzle_orm2.eq)(translationHistory.clientId, clientId))
    ).limit(1);
    if (existing.length === 0) return null;
    const nextFav = !existing[0].favorite;
    const updated = await db.update(translationHistory).set({ favorite: nextFav }).where((0, import_drizzle_orm2.and)((0, import_drizzle_orm2.eq)(translationHistory.id, existing[0].id), (0, import_drizzle_orm2.eq)(translationHistory.userId, userId))).returning();
    return updated[0] || null;
  } catch (error) {
    console.error("Database toggleFavorite failed:", error);
    throw new Error("Favori durumu g\xFCncellenemedi.", { cause: error });
  }
}
async function deleteHistoryItem(userId, clientId) {
  try {
    const deleted = await db.delete(translationHistory).where(
      (0, import_drizzle_orm2.and)((0, import_drizzle_orm2.eq)(translationHistory.userId, userId), (0, import_drizzle_orm2.eq)(translationHistory.clientId, clientId))
    ).returning({ id: translationHistory.id });
    return deleted.length > 0;
  } catch (error) {
    console.error("Database deleteHistoryItem failed:", error);
    throw new Error("Ge\xE7mi\u015F kayd\u0131 silinemedi.", { cause: error });
  }
}
async function clearHistoryForUser(userId) {
  try {
    await db.delete(translationHistory).where((0, import_drizzle_orm2.eq)(translationHistory.userId, userId));
    return true;
  } catch (error) {
    console.error("Database clearHistory failed:", error);
    throw new Error("\xC7eviri ge\xE7mi\u015Fi temizlenemedi.", { cause: error });
  }
}

// server/routes/sync.ts
var syncRouter = (0, import_express.Router)();
async function resolveUser(req) {
  const token = req.user;
  const email = typeof token.email === "string" ? token.email : "";
  const displayName = typeof token.name === "string" ? token.name : "";
  const photoUrl = typeof token.picture === "string" ? token.picture : "";
  return getOrCreateUser(token.uid, email, displayName, photoUrl);
}
function serializeHistoryRow(row) {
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
    createdAt: row.createdAt.toISOString()
  };
}
syncRouter.get("/api/auth/me", requireAuth, async (req, res) => {
  try {
    const user = await resolveUser(req);
    res.json({
      user: {
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        photoUrl: user.photoUrl
      }
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Profil al\u0131namad\u0131.";
    res.status(500).json({ error: message });
  }
});
syncRouter.post("/api/sync/bootstrap", requireAuth, async (req, res) => {
  try {
    const user = await resolveUser(req);
    const localItems = Array.isArray(req.body?.localHistory) ? req.body.localHistory.slice(0, 60) : [];
    for (const raw of localItems) {
      const clientId = String(raw?.id || raw?.clientId || "").trim();
      const sourceText = String(raw?.sourceText || "").trim();
      const translation = String(raw?.translation || "").trim();
      if (!clientId || !sourceText && !translation) continue;
      await upsertHistoryItem(user.id, {
        clientId,
        type: String(raw?.type || "text"),
        sourceText,
        translation,
        sourceLang: String(raw?.sourceLang || "auto"),
        detectedLangName: String(raw?.detectedLangName || "Otomatik"),
        targetLang: String(raw?.targetLang || "tr"),
        style: String(raw?.style || "dogal"),
        favorite: Boolean(raw?.favorite),
        createdAt: typeof raw?.createdAt === "string" ? raw.createdAt : void 0
      });
    }
    const [settings, rows] = await Promise.all([
      getSettingsForUser(user.id),
      listHistoryForUser(user.id, 120)
    ]);
    res.json({
      user: {
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        photoUrl: user.photoUrl
      },
      settings: settings ? {
        theme: settings.theme === "light" ? "light" : "dark",
        targetLang: settings.targetLang,
        style: settings.style,
        saveHistory: settings.saveHistory,
        showFloatingButton: settings.showFloatingButton,
        confirmBeforeUpload: settings.confirmBeforeUpload,
        preferredEngine: settings.preferredEngine,
        libreUrl: settings.libreUrl,
        allowCloudFallback: settings.allowCloudFallback,
        updatedAt: settings.updatedAt.toISOString()
      } : null,
      history: rows.map(serializeHistoryRow)
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Senkronizasyon ba\u015Far\u0131s\u0131z.";
    res.status(500).json({ error: message });
  }
});
syncRouter.get("/api/settings", requireAuth, async (req, res) => {
  try {
    const user = await resolveUser(req);
    const settings = await getSettingsForUser(user.id);
    res.json({ settings });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Ayarlar al\u0131namad\u0131.";
    res.status(500).json({ error: message });
  }
});
syncRouter.put("/api/settings", requireAuth, async (req, res) => {
  try {
    const user = await resolveUser(req);
    const saved = await upsertSettingsForUser(user.id, {
      theme: req.body?.theme === "light" ? "light" : "dark",
      targetLang: typeof req.body?.targetLang === "string" ? req.body.targetLang : "tr",
      style: typeof req.body?.style === "string" ? req.body.style : "dogal",
      saveHistory: typeof req.body?.saveHistory === "boolean" ? req.body.saveHistory : true,
      showFloatingButton: typeof req.body?.showFloatingButton === "boolean" ? req.body.showFloatingButton : true,
      confirmBeforeUpload: typeof req.body?.confirmBeforeUpload === "boolean" ? req.body.confirmBeforeUpload : false,
      preferredEngine: typeof req.body?.preferredEngine === "string" ? req.body.preferredEngine : "libretranslate",
      libreUrl: typeof req.body?.libreUrl === "string" ? req.body.libreUrl : "http://127.0.0.1:5000",
      allowCloudFallback: typeof req.body?.allowCloudFallback === "boolean" ? req.body.allowCloudFallback : false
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
        updatedAt: saved.updatedAt.toISOString()
      }
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Ayarlar kaydedilemedi.";
    res.status(500).json({ error: message });
  }
});
syncRouter.get("/api/history", requireAuth, async (req, res) => {
  try {
    const user = await resolveUser(req);
    const limit = Number(req.query.limit || 120);
    const rows = await listHistoryForUser(user.id, Number.isFinite(limit) ? limit : 120);
    res.json({ history: rows.map(serializeHistoryRow) });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Ge\xE7mi\u015F al\u0131namad\u0131.";
    res.status(500).json({ error: message });
  }
});
syncRouter.post("/api/history", requireAuth, async (req, res) => {
  try {
    const user = await resolveUser(req);
    const payload = {
      clientId: String(req.body?.id || req.body?.clientId || "").trim(),
      type: String(req.body?.type || "text"),
      sourceText: String(req.body?.sourceText || ""),
      translation: String(req.body?.translation || ""),
      sourceLang: String(req.body?.sourceLang || "auto"),
      detectedLangName: String(req.body?.detectedLangName || "Otomatik"),
      targetLang: String(req.body?.targetLang || "tr"),
      style: String(req.body?.style || "dogal"),
      favorite: Boolean(req.body?.favorite),
      createdAt: typeof req.body?.createdAt === "string" ? req.body.createdAt : void 0
    };
    if (!payload.clientId) {
      res.status(400).json({ error: "Kay\u0131t kimli\u011Fi (id) zorunludur." });
      return;
    }
    const saved = await upsertHistoryItem(user.id, payload);
    res.status(201).json({ item: serializeHistoryRow(saved) });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Kay\u0131t eklenemedi.";
    res.status(500).json({ error: message });
  }
});
syncRouter.patch("/api/history/:clientId/favorite", requireAuth, async (req, res) => {
  try {
    const user = await resolveUser(req);
    const clientId = String(req.params.clientId || "").trim();
    const updated = await toggleHistoryFavorite(user.id, clientId);
    if (!updated) {
      res.status(404).json({ error: "Kay\u0131t bulunamad\u0131." });
      return;
    }
    res.json({ item: serializeHistoryRow(updated) });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Favori g\xFCncellenemedi.";
    res.status(500).json({ error: message });
  }
});
syncRouter.delete("/api/history/:clientId", requireAuth, async (req, res) => {
  try {
    const user = await resolveUser(req);
    const clientId = String(req.params.clientId || "").trim();
    const ok = await deleteHistoryItem(user.id, clientId);
    if (!ok) {
      res.status(404).json({ error: "Kay\u0131t bulunamad\u0131." });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Kay\u0131t silinemedi.";
    res.status(500).json({ error: message });
  }
});
syncRouter.delete("/api/history", requireAuth, async (req, res) => {
  try {
    const user = await resolveUser(req);
    await clearHistoryForUser(user.id);
    res.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Ge\xE7mi\u015F temizlenemedi.";
    res.status(500).json({ error: message });
  }
});

// server-providers.ts
var import_genai = require("@google/genai");
var AI_TONE_INSTRUCTIONS = {
  "cizgi-roman-konusma": {
    label: "\xC7izgi Roman Konu\u015Fma Dili",
    prompt: "\xC7izgi roman ve g\xF6rsel roman diyaloglar\u0131na uygun, k\u0131sa, ak\u0131c\u0131, canl\u0131 ve do\u011Fal g\xFCnl\xFCk konu\u015Fma dili kullan. Balon i\xE7inde rahat okunan do\u011Fal c\xFCmleler kur; kelimesi kelimesine robotik \xE7eviri yapma."
  },
  "edebi-roman": {
    label: "Edebi Roman",
    prompt: "Profesyonel edebi roman \xE7evirmeni gibi yaz. Zengin ama do\u011Fal bir T\xFCrk\xE7e, do\u011Fru devrik/kurall\u0131 c\xFCmle ritmi, deyimlerin k\xFClt\xFCrel kar\u015F\u0131l\u0131klar\u0131 ve kusursuz noktalama kullan."
  },
  "gergin-aksiyon": {
    label: "Gergin / Aksiyon",
    prompt: "Aciliyet, gerilim ve korku/heyecan hissini koruyan k\u0131sa, vurucu, nefes nefese do\u011Fal replikler yaz. Gereksiz uzatmalardan ka\xE7\u0131n."
  },
  "romantik-duygusal": {
    label: "Romantik / Duygusal",
    prompt: "S\u0131cak, duygusal derinli\u011Fi olan, yapay durmayan ak\u0131c\u0131 ve samimi replikler olu\u015Ftur."
  },
  "mizahi-samimi": {
    label: "Mizahi / Samimi",
    prompt: "Esprili, do\u011Fal ve g\xFCnl\xFCk konu\u015Fmaya yak\u0131n; \u015Fakalar\u0131n ve i\u011Fnelemelerin ruhunu hedef dile uyarlayan samimi bir \xFCslup kullan."
  },
  "dogal-diyalog": {
    label: "Do\u011Fal Diyalog",
    prompt: "Sade, modern ve ger\xE7ek insanlar\u0131n konu\u015Faca\u011F\u0131 gibi ak\u0131c\u0131 diyalog dili kullan. Kal\u0131p \xE7eviri kokusunu tamamen temizle."
  }
};
function buildNovelStylePrompt(style = "dogal", apiConfig) {
  const toneKey = String(apiConfig?.aiTone || (apiConfig?.novelMode ? "cizgi-roman-konusma" : "")).trim();
  const tone = AI_TONE_INSTRUCTIONS[toneKey];
  const parts = [];
  if (apiConfig?.novelMode) {
    parts.push("Roman ve \xE7izgi roman diyalog modu A\xC7IK: deyimleri, duygu tonunu ve konu\u015Fmac\u0131 do\u011Fall\u0131\u011F\u0131n\u0131 koru.");
  }
  if (tone) {
    parts.push(`Ton (${tone.label}): ${tone.prompt}`);
  } else if (style) {
    parts.push(`\xDCslup: ${style}.`);
  }
  const glossary = String(apiConfig?.customGlossaryPrompt || "").trim().slice(0, 600);
  if (glossary) {
    parts.push(`\xD6zel karakter/terim/\xFCslup notu: ${glossary}`);
  }
  return parts.join("\n");
}
var ProviderApiError = class extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
};
var LANG_NAMES_TR = {
  auto: "Otomatik",
  tr: "T\xFCrk\xE7e",
  en: "\u0130ngilizce",
  de: "Almanca",
  fr: "Frans\u0131zca",
  es: "\u0130spanyolca",
  it: "\u0130talyanca",
  pt: "Portekizce",
  ru: "Rus\xE7a",
  ja: "Japonca",
  ko: "Korece",
  zh: "\xC7ince",
  zt: "\xC7ince (Geleneksel)",
  "zh-TW": "\xC7ince (Geleneksel)",
  ar: "Arap\xE7a",
  fa: "Fars\xE7a",
  hi: "Hint\xE7e",
  nl: "Felemenk\xE7e",
  pl: "Leh\xE7e",
  sv: "\u0130sve\xE7\xE7e",
  no: "Norve\xE7\xE7e",
  da: "Danca",
  fi: "Fince",
  el: "Yunanca",
  cs: "\xC7ek\xE7e",
  sk: "Slovak\xE7a",
  hu: "Macarca",
  ro: "Rumence",
  bg: "Bulgarca",
  uk: "Ukraynaca",
  he: "\u0130branice",
  id: "Endonezce",
  ms: "Malayca",
  th: "Tayca",
  vi: "Vietnamca",
  az: "Azerbaycanca",
  ca: "Katalanca",
  sq: "Arnavut\xE7a",
  eo: "Esperanto",
  et: "Estonca",
  ga: "\u0130rlandaca",
  lv: "Letonca",
  lt: "Litvanca",
  sl: "Slovence",
  tl: "Tagalogca",
  ur: "Urduca",
  bn: "Bengalce"
};
function getLangNameTr(code) {
  const norm = String(code || "auto").trim();
  return LANG_NAMES_TR[norm] || LANG_NAMES_TR[norm.toLowerCase()] || norm.toUpperCase();
}
function normalizeLangCode(code) {
  const c = String(code || "auto").trim();
  if (!c || c === "auto") return "auto";
  if (c === "zh-TW" || c === "zh-Hant") return "zt";
  if (c === "zh-CN" || c === "zh-Hans") return "zh";
  return c.split("-")[0].toLowerCase();
}
function parseKeyList(raw) {
  const arr = Array.isArray(raw) ? raw : String(raw || "").split(/[\r\n,;]+/);
  const seen = /* @__PURE__ */ new Set();
  return arr.map((s) => String(s || "").trim()).filter((s) => {
    if (!s || seen.has(s)) return false;
    seen.add(s);
    return true;
  });
}
function normalizeAllCapsForTranslation(text2) {
  const s = String(text2 || "").trim();
  const letters = s.match(/[A-Za-zÇĞİÖŞÜçğıöşü\u00C0-\u024F\u0400-\u04FF]/g);
  if (!letters || letters.length < 4) return s;
  const upperCount = letters.filter((ch) => ch === ch.toUpperCase() && ch !== ch.toLowerCase()).length;
  if (upperCount / letters.length < 0.85) return s;
  const isTr = /[ÇĞİÖŞÜ]/.test(s);
  const lower = isTr ? s.toLocaleLowerCase("tr-TR") : s.toLowerCase();
  const up = (ch) => isTr ? ch.toLocaleUpperCase("tr-TR") : ch.toUpperCase();
  return lower.replace(
    /(^|[.!?]\s+|\n)([a-zçğıöşü\u00e0-\u024f\u0430-\u044f])/gu,
    (_, pre, ch) => pre + up(ch)
  );
}
function polishTranslatedText(text2, targetLang) {
  const isTr = String(targetLang || "").toLowerCase().startsWith("tr");
  const up = (ch) => isTr ? ch.toLocaleUpperCase("tr-TR") : ch.toUpperCase();
  return String(text2 || "").replace(/\r\n/g, "\n").split("\n").map((line) => {
    const s = line.replace(/[ \t\f\v]+/g, " ").replace(/\s+([.,!?;:…])/g, "$1").replace(/\.{3,}/g, "\u2026").replace(/([.,!?;:])([^\s.,!?;:…)"'\]\d])/g, "$1 $2").trim();
    if (!s) return "";
    return s.replace(
      /(^|[.!?…]\s+)([a-zçğıöşü\u00e0-\u024f\u0430-\u044f])/gu,
      (_, pre, ch) => pre + up(ch)
    );
  }).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
var MAX_TEXT_CACHE = 1500;
var textCache = /* @__PURE__ */ new Map();
function cacheGet(key) {
  const val = textCache.get(key);
  if (!val) return null;
  textCache.delete(key);
  textCache.set(key, val);
  return val;
}
function cacheSet(key, value) {
  if (textCache.size >= MAX_TEXT_CACHE) {
    const oldest = textCache.keys().next().value;
    if (oldest) textCache.delete(oldest);
  }
  textCache.set(key, value);
}
var providerCooldowns = /* @__PURE__ */ new Map();
function isSlotCoolingDown(slotId) {
  const rec = providerCooldowns.get(slotId);
  if (!rec) return false;
  if (Date.now() >= rec.until) {
    providerCooldowns.delete(slotId);
    return false;
  }
  return true;
}
function markSlotCooldown(slotId, err) {
  const status = Number(err?.status || 0);
  const msg = String(err?.message || err || "");
  let durationMs = 45 * 1e3;
  let reason = "Ge\xE7ici hata";
  if (status === 456 || /456|quota/i.test(msg)) {
    durationMs = 6 * 60 * 60 * 1e3;
    reason = "Ayl\u0131k kota doldu (456)";
  } else if (status === 401 || status === 403 || /401|403|api key|unauthorized/i.test(msg)) {
    durationMs = 30 * 60 * 1e3;
    reason = "Anahtar hatas\u0131 (401/403)";
  } else if (status === 429 || /429|resource_exhausted|rate/i.test(msg)) {
    durationMs = /day|daily/i.test(msg) ? 20 * 60 * 1e3 : 90 * 1e3;
    reason = "Kota/h\u0131z s\u0131n\u0131r\u0131 (429)";
  }
  providerCooldowns.set(slotId, { until: Date.now() + durationMs, reason });
}
var TIMEOUT_MS = 22e3;
var DEEPL_SUPPORTED_TARGETS = /* @__PURE__ */ new Set([
  "AR",
  "BG",
  "CS",
  "DA",
  "DE",
  "EL",
  "EN",
  "EN-GB",
  "EN-US",
  "ES",
  "ET",
  "FI",
  "FR",
  "HU",
  "ID",
  "IT",
  "JA",
  "KO",
  "LT",
  "LV",
  "NB",
  "NL",
  "PL",
  "PT",
  "PT-BR",
  "PT-PT",
  "RO",
  "RU",
  "SK",
  "SL",
  "SV",
  "TR",
  "UK",
  "ZH",
  "ZH-HANS",
  "ZH-HANT"
]);
function mapDeepLLang(code, isTarget) {
  const c = String(code || "").trim().toLowerCase();
  if (!c || c === "auto") return isTarget ? "TR" : null;
  if (c === "zh-tw" || c === "zh-hant" || c === "zt") return isTarget ? "ZH-HANT" : "ZH";
  if (c === "zh-cn" || c === "zh-hans" || c === "zh") return isTarget ? "ZH-HANS" : "ZH";
  if (c === "en") return isTarget ? "EN-US" : "EN";
  if (c === "pt") return isTarget ? "PT-PT" : "PT";
  if (c === "no" || c === "nb" || c === "nn") return "NB";
  return c.split("-")[0].toUpperCase();
}
async function deeplTranslateBatch(items, targetLang, sourceLang, apiKey, style = "dogal") {
  const targetCode = mapDeepLLang(targetLang, true) || "TR";
  if (!DEEPL_SUPPORTED_TARGETS.has(targetCode)) {
    throw new ProviderApiError(400, `DeepL hedef dili desteklemiyor: ${targetLang}`);
  }
  const baseUrl = apiKey.endsWith(":fx") ? "https://api-free.deepl.com" : "https://api.deepl.com";
  const payload = {
    text: items.map(normalizeAllCapsForTranslation),
    target_lang: targetCode
  };
  const srcCode = mapDeepLLang(sourceLang, false);
  if (srcCode && DEEPL_SUPPORTED_TARGETS.has(srcCode)) {
    payload.source_lang = srcCode;
  }
  if (style === "resmi") payload.formality = "prefer_more";
  else if (style === "gunluk") payload.formality = "prefer_less";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${baseUrl}/v2/translate`, {
      method: "POST",
      headers: {
        Authorization: `DeepL-Auth-Key ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    const raw = await res.text();
    if (!res.ok) {
      throw new ProviderApiError(res.status, `DeepL hatas\u0131 (${res.status}): ${raw.slice(0, 180)}`);
    }
    const data = JSON.parse(raw);
    const arr = Array.isArray(data.translations) ? data.translations : [];
    return {
      translations: items.map((orig, idx) => polishTranslatedText(String(arr[idx]?.text ?? orig), targetLang)),
      detectedLangCode: String(arr[0]?.detected_source_language || sourceLang || "auto").toLowerCase()
    };
  } finally {
    clearTimeout(timer);
  }
}
async function openaiTranslateBatch(items, targetLang, sourceLang, style, apiKey, baseUrl = "https://api.openai.com/v1", model = "gpt-4o-mini") {
  const tgtLabel = getLangNameTr(targetLang);
  const srcLabel = sourceLang && sourceLang !== "auto" ? getLangNameTr(sourceLang) : "otomatik alg\u0131lanan dil";
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const prompt = `A\u015Fa\u011F\u0131daki JSON dizisindeki her metni ${srcLabel} dilinden ${tgtLabel} diline \xE7evir (\xFCslup: ${style || "do\u011Fal"}).
\xC7izgi roman, tabela, men\xFC ve diyalog ifadelerini ba\u011Flam\u0131na ve deyimlerine uygun, ak\u0131c\u0131 \u015Fekilde \xE7evir; a\xE7\u0131klama ekleme.
Yaln\u0131zca \u015Fu JSON format\u0131nda yan\u0131t ver:
{"detectedLangCode":"en","translations":["\xE7eviri 1"]}

Girdi (${items.length} \xF6\u011Fe):
${JSON.stringify(items.map(normalizeAllCapsForTranslation))}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${cleanBase}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: "Profesyonel \xE7evirmensin. Yaln\u0131zca ge\xE7erli JSON d\xF6nd\xFCr." },
          { role: "user", content: prompt }
        ]
      }),
      signal: controller.signal
    });
    const raw = await res.text();
    if (!res.ok) {
      throw new ProviderApiError(res.status, `OpenAI/LLM hatas\u0131 (${res.status}): ${raw.slice(0, 180)}`);
    }
    const json = JSON.parse(raw);
    const content = String(json.choices?.[0]?.message?.content || "").replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
    const parsed = JSON.parse(content);
    if (!Array.isArray(parsed.translations) || parsed.translations.length !== items.length) {
      throw new Error("OpenAI toplu \xE7eviri dizi uzunlu\u011Fu e\u015Fle\u015Fmedi.");
    }
    return {
      detectedLangCode: String(parsed.detectedLangCode || sourceLang || "auto").toLowerCase(),
      translations: parsed.translations.map((t) => polishTranslatedText(String(t || ""), targetLang))
    };
  } finally {
    clearTimeout(timer);
  }
}
var GEMINI_TEXT_MODEL = "gemini-helium";
var GEMINI_FALLBACK_MODEL = "gemini-helium";
async function geminiTranslateBatch(items, targetLang, sourceLang, style, apiKey, apiConfig) {
  const client = new import_genai.GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } }
  });
  const tgtLabel = getLangNameTr(targetLang);
  const srcLabel = sourceLang && sourceLang !== "auto" ? getLangNameTr(sourceLang) : "otomatik alg\u0131lanan dil";
  const novelGuide = buildNovelStylePrompt(style, apiConfig);
  const prompt = `A\u015Fa\u011F\u0131daki JSON dizisindeki t\xFCm replikleri/paragraflar\u0131 bir SAHNE B\xDCT\xDCN\xDC olarak de\u011Ferlendirerek ${srcLabel} dilinden ${tgtLabel} diline \xE7evir.
${novelGuide}
Konu\u015Fmac\u0131lar aras\u0131 tutarl\u0131l\u0131\u011F\u0131, \xF6zel isimlerin do\u011Fru b\xFCy\xFCk harf kullan\u0131m\u0131n\u0131 ve do\u011Fal T\xFCrk\xE7e karakterleri (\xE7, \u011F, \u0131, \u0130, \xF6, \u015F, \xFC) koru.
Yaln\u0131zca ge\xE7erli JSON d\xF6nd\xFCr:
{"detectedLangCode":"en","translations":["\xE7eviri 1"]}

Girdi (dizi uzunlu\u011Fu: ${items.length}):
${JSON.stringify(items.map(normalizeAllCapsForTranslation))}`;
  const schema = {
    type: "object",
    properties: {
      detectedLangCode: { type: "string" },
      translations: { type: "array", items: { type: "string" } }
    },
    required: ["detectedLangCode", "translations"]
  };
  const interaction = await client.interactions.create({
    model: GEMINI_TEXT_MODEL,
    system_instruction: "Profesyonel roman, \xE7izgi roman ve diyalog \xE7evirmenisin. Yaln\u0131zca ge\xE7erli JSON d\xF6nd\xFCr.",
    input: prompt,
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema
    },
    store: false
  });
  const clean = String(interaction.output_text || "").replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const parsed = JSON.parse(clean);
  if (!Array.isArray(parsed.translations) || parsed.translations.length !== items.length) {
    throw new Error("Gemini toplu \xE7eviri dizi uzunlu\u011Fu e\u015Fle\u015Fmedi.");
  }
  return {
    detectedLangCode: String(parsed.detectedLangCode || sourceLang || "auto").toLowerCase(),
    translations: parsed.translations.map((t) => polishTranslatedText(String(t || ""), targetLang))
  };
}
async function geminiRefineNovelBatch(originals, draftTranslations, targetLang, sourceLang, style, apiKey, apiConfig) {
  if (originals.length === 0) return [];
  const client = new import_genai.GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } }
  });
  const tgtLabel = getLangNameTr(targetLang);
  const srcLabel = sourceLang && sourceLang !== "auto" ? getLangNameTr(sourceLang) : "\u0130ngilizce / kaynak dil";
  const novelGuide = buildNovelStylePrompt(style, apiConfig);
  const sceneRows = originals.map((orig, i) => ({
    index: i,
    ocrSource: normalizeAllCapsForTranslation(orig),
    draftTranslation: draftTranslations[i] || ""
  }));
  const prompt = `Sen \xF6d\xFCll\xFC bir \xE7izgi roman ve roman yerelle\u015Ftirme edit\xF6r\xFCs\xFCn.
A\u015Fa\u011F\u0131daki ayn\u0131 sayfadan / sahneden al\u0131nan bloklar yerel OCR ile okunmu\u015F ve taslak makine \xE7evirisinden ge\xE7irilmi\u015Ftir.

G\xD6REV\u0130N:
1. Yerel OCR kaynakl\u0131 g\xFCr\xFClt\xFC ve kenar art\u0131klar\u0131n\u0131 (\xF6r. ba\u015Ftaki/sondaki anlams\u0131z "Rd", "Ee id", "1", "ha "", "T"->"I", yanl\u0131\u015F okunmu\u015F "hip"->"ship", "tay"->"sit" gibi ba\u011Flama uymayan bozuk kelimeleri) sahne b\xFCt\xFCnl\xFC\u011F\xFCnden faydalanarak sessizce ONAR.
2. Robotik/acemi taslak \xE7eviriyi ${srcLabel} ba\u011Flam\u0131n\u0131 koruyarak kusursuz, do\u011Fal, ak\u0131c\u0131 ${tgtLabel} diyaloglar\u0131na d\xF6n\xFC\u015Ft\xFCr.
3. \xD6zel isimleri do\u011Fru b\xFCy\xFCk harfle yaz (\xF6r. "victoria" -> "Victoria"). T\xFCrk\xE7e karakterleri (\xE7, \u011F, \u0131, \u0130, \xF6, \u015F, \xFC) do\u011Fru kullan.
4. Dizi uzunlu\u011Funu ve s\u0131ras\u0131n\u0131 KES\u0130NL\u0130KLE de\u011Fi\u015Ftirme (tam olarak ${originals.length} \xF6\u011Fe d\xF6nd\xFCr). A\xE7\u0131klama veya not ekleme.

${novelGuide}

Sahne Bloklar\u0131:
${JSON.stringify(sceneRows)}`;
  const schema = {
    type: "object",
    properties: {
      refined: { type: "array", items: { type: "string" } }
    },
    required: ["refined"]
  };
  const interaction = await client.interactions.create({
    model: GEMINI_FALLBACK_MODEL,
    system_instruction: "Profesyonel roman/\xE7izgi roman edit\xF6r\xFC ve OCR d\xFCzeltme uzman\u0131s\u0131n. Yaln\u0131zca istenen JSON \u015Femas\u0131yla yan\u0131t ver.",
    input: prompt,
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema
    },
    store: false
  });
  const clean = String(interaction.output_text || "").replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const parsed = JSON.parse(clean);
  if (!Array.isArray(parsed.refined) || parsed.refined.length !== originals.length) {
    throw new Error("AI ba\u011Flam d\xFCzeltme dizi uzunlu\u011Fu e\u015Fle\u015Fmedi.");
  }
  return parsed.refined.map(
    (t, idx) => polishTranslatedText(String(t || draftTranslations[idx] || originals[idx] || ""), targetLang)
  );
}
async function geminiVisionOcrTranslate(base64Data, mimeType, targetLang, style, apiKey, apiConfig) {
  const client = new import_genai.GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } }
  });
  const tgtLabel = getLangNameTr(targetLang);
  const novelGuide = buildNovelStylePrompt(style, apiConfig);
  const prompt = `Bu bir \xE7izgi roman, g\xF6rsel roman (visual novel) veya foto\u011Frafl\u0131 metin olabilir.
G\xF6rseldeki konu\u015Fma balonlar\u0131, d\xFC\u015F\xFCnce balonlar\u0131, ba\u011F\u0131rma balonlar\u0131, anlat\u0131m kutular\u0131, tabelalar ve etiketleri tespit et; t\xFCm sahneyi konu\u015Fmac\u0131lar aras\u0131 ba\u011Flam\u0131 g\xF6zeterek ${tgtLabel} diline \xE7evir.

${novelGuide}

\xD6nemli kurallar:
1. Her konu\u015Fma/d\xFC\u015F\xFCnce balonunun i\xE7indeki T\xDCM sat\u0131rlar\u0131 (kenarlara yak\u0131n k\u0131sa kelimeler dahil) tek bir "original" blo\u011Funda eksiksiz birle\u015Ftir; ayn\u0131 balonu iki ayr\u0131 kutuya b\xF6lme.
2. "box" koordinatlar\u0131 0-1000 \xF6l\xE7e\u011Finde [ymin, xmin, ymax, xmax] olarak balonun i\xE7 metin alan\u0131n\u0131 ve kenardaki t\xFCm harfleri eksiksiz kapsas\u0131n.
3. K\xF6\u015Fe filigranlar\u0131n\u0131, site adreslerini (.com/.net, Patreon, SubscribeStar, Fanbox, Gumroad), yay\u0131nc\u0131/\xE7izer logolar\u0131n\u0131 ve imza metinlerini ATLAMA (bunlar\u0131 blocks dizisine ekleme).
4. B\xFCy\xFCk harfle yaz\u0131lm\u0131\u015F diyaloglar\u0131 do\u011Fal konu\u015Fma T\xFCrk\xE7esi/hedef dili b\xFCy\xFCk-k\xFC\xE7\xFCk harf kural\u0131yla \xE7evir; \xF6zel isimleri do\u011Fru yaz.
5. Arka plan rengini (#hex), yaz\u0131 rengini (#hex) ve konu\u015Fma/d\xFC\u015F\xFCnce balonu olup olmad\u0131\u011F\u0131n\u0131 (isBubble) do\u011Fru belirt.

Yaln\u0131zca \u015Fu JSON format\u0131nda yan\u0131t ver:
{
  "detectedLangCode": "en",
  "blocks": [
    {
      "original": "orijinal metin",
      "translated": "\xE7evrilmi\u015F metin",
      "box": [100, 120, 220, 480],
      "bgColor": "#ffffff",
      "textColor": "#111827",
      "isBubble": true
    }
  ]
}`;
  const schema = {
    type: "object",
    properties: {
      detectedLangCode: { type: "string" },
      blocks: {
        type: "array",
        items: {
          type: "object",
          properties: {
            original: { type: "string" },
            translated: { type: "string" },
            box: { type: "array", items: { type: "number" } },
            bgColor: { type: "string" },
            textColor: { type: "string" },
            isBubble: { type: "boolean" }
          },
          required: ["original", "translated", "box"]
        }
      }
    },
    required: ["detectedLangCode", "blocks"]
  };
  const interaction = await client.interactions.create({
    model: GEMINI_TEXT_MODEL,
    system_instruction: "Profesyonel \xE7izgi roman ve g\xF6rsel roman yerelle\u015Ftirme uzman\u0131s\u0131n. Yaln\u0131zca istenen JSON \u015Femas\u0131yla yan\u0131t ver.",
    input: [
      { type: "image", data: base64Data, mime_type: mimeType },
      { type: "text", text: prompt }
    ],
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema
    },
    store: false
  });
  const clean = String(interaction.output_text || "").replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const parsed = JSON.parse(clean);
  const blocks = (Array.isArray(parsed.blocks) ? parsed.blocks : []).filter((b) => Array.isArray(b.box) && b.box.length === 4 && (b.original || b.translated)).map((b) => ({
    original: String(b.original || "").trim(),
    translated: polishTranslatedText(String(b.translated || b.original || ""), targetLang),
    box: [
      Math.max(0, Math.min(1e3, Math.round(Number(b.box[0])))),
      Math.max(0, Math.min(1e3, Math.round(Number(b.box[1])))),
      Math.max(0, Math.min(1e3, Math.round(Number(b.box[2])))),
      Math.max(0, Math.min(1e3, Math.round(Number(b.box[3]))))
    ],
    bgColor: /^#[0-9a-fA-F]{6}$/.test(String(b.bgColor || "")) ? String(b.bgColor) : "#ffffff",
    textColor: /^#[0-9a-fA-F]{6}$/.test(String(b.textColor || "")) ? String(b.textColor) : "#111827",
    isBubble: Boolean(b.isBubble)
  }));
  return {
    detectedLangCode: String(parsed.detectedLangCode || "auto").toLowerCase(),
    blocks,
    extractedText: blocks.map((b) => b.original).filter(Boolean).join("\n"),
    translatedText: blocks.map((b) => b.translated).filter(Boolean).join("\n")
  };
}
async function azureTranslateBatch(items, targetLang, sourceLang, apiKey, region = "global") {
  const tgt = targetLang === "zt" || targetLang === "zh-TW" ? "zh-Hant" : targetLang === "zh" ? "zh-Hans" : normalizeLangCode(targetLang);
  const src = sourceLang && sourceLang !== "auto" ? normalizeLangCode(sourceLang) : "";
  const url = new URL("https://api.cognitive.microsofttranslator.com/translate");
  url.searchParams.set("api-version", "3.0");
  url.searchParams.set("to", tgt);
  if (src) url.searchParams.set("from", src);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const headers = {
      "Ocp-Apim-Subscription-Key": apiKey,
      "Content-Type": "application/json"
    };
    if (region && region !== "global") {
      headers["Ocp-Apim-Subscription-Region"] = region;
    }
    const res = await fetch(url.toString(), {
      method: "POST",
      headers,
      body: JSON.stringify(items.map((t) => ({ Text: normalizeAllCapsForTranslation(t) }))),
      signal: controller.signal
    });
    const raw = await res.text();
    if (!res.ok) {
      throw new ProviderApiError(res.status, `Azure Translator hatas\u0131 (${res.status}): ${raw.slice(0, 180)}`);
    }
    const data = JSON.parse(raw);
    const detectedLangCode = String(data[0]?.detectedLanguage?.language || sourceLang || "auto").toLowerCase();
    const translations = items.map(
      (orig, idx) => polishTranslatedText(String(data[idx]?.translations?.[0]?.text ?? orig), targetLang)
    );
    return { translations, detectedLangCode };
  } finally {
    clearTimeout(timer);
  }
}
async function googleCloudTranslateBatch(items, targetLang, sourceLang, apiKey) {
  const tgt = targetLang === "zt" ? "zh-TW" : targetLang;
  const body = {
    q: items.map(normalizeAllCapsForTranslation),
    target: tgt,
    format: "text"
  };
  if (sourceLang && sourceLang !== "auto") {
    body.source = sourceLang;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    const raw = await res.text();
    if (!res.ok) {
      throw new ProviderApiError(res.status, `Google Cloud Translate hatas\u0131 (${res.status}): ${raw.slice(0, 180)}`);
    }
    const json = JSON.parse(raw);
    const arr = json.data?.translations || [];
    const detectedLangCode = String(arr[0]?.detectedSourceLanguage || sourceLang || "auto").toLowerCase();
    const translations = items.map(
      (orig, idx) => polishTranslatedText(String(arr[idx]?.translatedText ?? orig), targetLang)
    );
    return { translations, detectedLangCode };
  } finally {
    clearTimeout(timer);
  }
}
function mapGoogleFreeLang(code) {
  const c = String(code || "auto").trim();
  if (!c || c === "auto") return "auto";
  if (c === "zt" || c === "zh-TW" || c === "zh-Hant") return "zh-TW";
  if (c === "zh" || c === "zh-CN" || c === "zh-Hans") return "zh-CN";
  return c.split("-")[0].toLowerCase();
}
async function googleFreeTranslateOne(text2, targetLang, sourceLang = "auto") {
  const sl = mapGoogleFreeLang(sourceLang);
  const tl = mapGoogleFreeLang(targetLang);
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&dt=t&dt=at&q=${encodeURIComponent(normalizeAllCapsForTranslation(text2))}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14e3);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: controller.signal
    });
    if (!res.ok) {
      throw new ProviderApiError(res.status, `Google Translate GTX hatas\u0131 (${res.status})`);
    }
    const data = await res.json();
    const segments = Array.isArray(data[0]) ? data[0] : [];
    const translated = segments.map((seg) => String(seg[0] || "")).join("");
    const detected = typeof data[2] === "string" ? data[2].toLowerCase() : sl;
    const altList = [];
    if (Array.isArray(data[5])) {
      for (const entry of data[5]) {
        if (Array.isArray(entry) && Array.isArray(entry[2])) {
          for (const candidate of entry[2]) {
            if (candidate && candidate[0]) altList.push(String(candidate[0]));
          }
        }
      }
    }
    return {
      translatedText: polishTranslatedText(translated || text2, targetLang),
      detectedLangCode: detected || "auto",
      alternatives: Array.from(new Set(altList)).slice(0, 5)
    };
  } finally {
    clearTimeout(timer);
  }
}
async function googleFreeTranslateBatch(items, targetLang, sourceLang = "auto") {
  const results = new Array(items.length).fill("");
  let detectedLangCode = sourceLang === "auto" ? "auto" : sourceLang;
  const concurrency = 4;
  let cursor = 0;
  const worker = async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      const orig = items[idx];
      if (!orig.trim()) {
        results[idx] = "";
        continue;
      }
      const res = await googleFreeTranslateOne(orig, targetLang, sourceLang);
      results[idx] = res.translatedText;
      if (detectedLangCode === "auto" && res.detectedLangCode && res.detectedLangCode !== "auto") {
        detectedLangCode = res.detectedLangCode;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
  return { translations: results, detectedLangCode };
}
async function lingvaTranslateBatch(items, targetLang, sourceLang = "auto", baseUrl = "https://lingva.ml") {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const sl = mapGoogleFreeLang(sourceLang);
  const tl = mapGoogleFreeLang(targetLang);
  const results = new Array(items.length).fill("");
  let detectedLangCode = sourceLang === "auto" ? "auto" : sourceLang;
  const concurrency = 3;
  let cursor = 0;
  const worker = async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      const orig = items[idx];
      if (!orig.trim()) {
        results[idx] = "";
        continue;
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 14e3);
      try {
        const res = await fetch(
          `${cleanBase}/api/v1/${encodeURIComponent(sl)}/${encodeURIComponent(tl)}/${encodeURIComponent(normalizeAllCapsForTranslation(orig))}`,
          { signal: controller.signal }
        );
        if (!res.ok) throw new ProviderApiError(res.status, `Lingva hatas\u0131 (${res.status})`);
        const data = await res.json();
        results[idx] = polishTranslatedText(String(data.translation || orig), targetLang);
        if (detectedLangCode === "auto" && data.info?.detectedSource) {
          detectedLangCode = String(data.info.detectedSource).toLowerCase();
        }
      } finally {
        clearTimeout(timer);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
  return { translations: results, detectedLangCode };
}

// libre-translate.ts
var DEFAULT_LIBRE_URL = "http://127.0.0.1:5000";
var LIBRE_STATUS_TIMEOUT_MS = 4500;
var LIBRE_TRANSLATE_TIMEOUT_MS = 25e3;
var LIBRE_MAX_TEXT_LENGTH = 12e3;
var LIBRE_PARAGRAPH_CHUNK_CHARS = 1800;
var LibreTranslateError = class extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = "LibreTranslateError";
    this.status = status;
    this.code = code;
  }
};
function resolveLibreConfig(apiConfig) {
  const rawUrl = String(
    apiConfig?.libreUrl || process.env.LIBRETRANSLATE_URL || DEFAULT_LIBRE_URL
  ).trim();
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new LibreTranslateError(
      400,
      "INVALID_URL",
      "LibreTranslate adresi ge\xE7erli de\u011Fil. \xD6rnek: http://127.0.0.1:5000"
    );
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new LibreTranslateError(
      400,
      "INVALID_URL",
      "LibreTranslate adresi yaln\u0131zca http:// veya https:// ile ba\u015Flayabilir."
    );
  }
  const cleanPath = parsed.pathname.replace(/\/+$/, "");
  const baseUrl = `${parsed.origin}${cleanPath}`;
  const isLocalhost = /^(127\.0\.0\.1|localhost|\[::1\]|0\.0\.0\.0)$/i.test(parsed.hostname);
  const customKey = String(apiConfig?.libreKey || "").trim();
  const envKey = String(process.env.LIBRETRANSLATE_API_KEY || "").trim();
  const apiKey = customKey || envKey;
  return { baseUrl, apiKey, isLocalhost };
}
function classifyNetworkError(err, cfg) {
  if (err instanceof LibreTranslateError) return err;
  const errObj = err;
  const causeCode = String(errObj?.cause?.code || "");
  const msg = String(errObj?.message || "");
  const causeMsg = String(errObj?.cause?.message || "");
  const combined = `${causeCode} ${msg} ${causeMsg}`;
  if (errObj?.name === "AbortError" || /abort|timeout|ETIMEDOUT/i.test(combined)) {
    return new LibreTranslateError(
      504,
      "TIMEOUT",
      "LibreTranslate yan\u0131t vermedi (zaman a\u015F\u0131m\u0131). Docker konteyneri yo\u011Fun olabilir veya ba\u015Flat\u0131l\u0131yor olabilir."
    );
  }
  if (/ECONNREFUSED|connection refused/i.test(combined)) {
    return new LibreTranslateError(
      503,
      "DOCKER_OFFLINE",
      cfg.isLocalhost ? `Yerel LibreTranslate servisine ba\u011Flan\u0131lamad\u0131 (${cfg.baseUrl}). Docker Desktop ve "lingua-libretranslate" konteynerinin \xE7al\u0131\u015Ft\u0131\u011F\u0131n\u0131 kontrol edin.` : `LibreTranslate sunucusu ba\u011Flant\u0131y\u0131 reddetti (${cfg.baseUrl}). Sunucunun a\xE7\u0131k oldu\u011Funu kontrol edin.`
    );
  }
  if (/ENOTFOUND|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH|fetch failed/i.test(combined)) {
    return new LibreTranslateError(
      503,
      "UNREACHABLE",
      cfg.isLocalhost ? `LibreTranslate servisine ula\u015F\u0131lam\u0131yor (${cfg.baseUrl}). Docker konteynerinin \xE7al\u0131\u015Ft\u0131\u011F\u0131ndan ve port ayar\u0131n\u0131n (5000) do\u011Fru oldu\u011Fundan emin olun.` : `LibreTranslate adresine ula\u015F\u0131lam\u0131yor (${cfg.baseUrl}). \u0130nternet ba\u011Flant\u0131s\u0131n\u0131 veya sunucu adresini kontrol edin.`
    );
  }
  return new LibreTranslateError(
    502,
    "UNREACHABLE",
    `LibreTranslate servisine ba\u011Flan\u0131lamad\u0131 (${cfg.baseUrl}). Docker konteynerini kontrol edip tekrar deneyin.`
  );
}
function mapHttpError(status, rawError, cfg) {
  if (/not supported|language pair|is not supported/i.test(rawError)) {
    return new LibreTranslateError(
      400,
      "UNSUPPORTED_PAIR",
      "Se\xE7ilen dil \xE7ifti bu LibreTranslate sunucusunda desteklenmiyor. Farkl\u0131 bir dil \xE7ifti se\xE7in."
    );
  }
  if (/api key|portal\.libretranslate/i.test(rawError) || status === 401 || status === 403) {
    return new LibreTranslateError(
      403,
      "AUTH_REQUIRED",
      cfg.isLocalhost ? "LibreTranslate sunucusu API anahtar\u0131 istiyor. Ayarlar b\xF6l\xFCm\xFCnden anahtar\u0131 girin veya Docker \xFCzerinde anahtars\u0131z \xE7al\u0131\u015Ft\u0131r\u0131n." : "Bu LibreTranslate sunucusu API anahtar\u0131 gerektiriyor. Yerel Docker adresini (http://127.0.0.1:5000) kullan\u0131n veya API anahtar\u0131 ekleyin."
    );
  }
  if (status === 404) {
    return new LibreTranslateError(
      404,
      "ENDPOINT_NOT_FOUND",
      `LibreTranslate adresi do\u011Fru g\xF6r\xFCnm\xFCyor (${cfg.baseUrl}). /translate ve /languages u\xE7 noktalar\u0131 bulunamad\u0131.`
    );
  }
  if (status === 413) {
    return new LibreTranslateError(
      413,
      "TEXT_TOO_LONG",
      "Metin tek seferde \xE7evrilemeyecek kadar uzun. L\xFCtfen metni daha k\u0131sa par\xE7alara b\xF6lerek deneyin."
    );
  }
  if (status === 429) {
    return new LibreTranslateError(
      429,
      "RATE_LIMIT",
      "LibreTranslate istek s\u0131n\u0131r\u0131 a\u015F\u0131ld\u0131. Birka\xE7 saniye bekleyip tekrar deneyin."
    );
  }
  if (status >= 500) {
    return new LibreTranslateError(
      502,
      "SERVER_ERROR",
      "LibreTranslate sunucusunda ge\xE7ici bir sorun olu\u015Ftu. Birka\xE7 saniye sonra tekrar deneyin."
    );
  }
  return new LibreTranslateError(
    status || 500,
    "TRANSLATION_FAILED",
    rawError ? `\xC7eviri tamamlanamad\u0131: ${rawError.slice(0, 180)}` : "\xC7eviri i\u015Flemi tamamlanamad\u0131. L\xFCtfen tekrar deneyin."
  );
}
function normalizeLibreCode(code) {
  const norm = normalizeLangCode(code);
  if (!norm) return "auto";
  return norm;
}
function normalizeUpperForLibre(text2, sourceLang) {
  const s = String(text2 || "");
  const letters = s.match(/[A-Za-zÇĞİÖŞÜçğıöşü\u00C0-\u024F\u0400-\u04FF]/g);
  if (!letters || letters.length < 4) return s;
  const upperCount = letters.filter((ch) => ch === ch.toUpperCase() && ch !== ch.toLowerCase()).length;
  if (upperCount / letters.length < 0.85) return s;
  const isTrSource = sourceLang === "tr" || /[ÇĞİÖŞÜ]/.test(s);
  const lower = isTrSource ? s.toLocaleLowerCase("tr-TR") : s.toLowerCase();
  const toUp = (ch) => isTrSource ? ch.toLocaleUpperCase("tr-TR") : ch.toUpperCase();
  return lower.replace(
    /(^|[.!?]\s+|\n)([a-zçğıöşü\u00e0-\u024f\u0430-\u044f])/gu,
    (_, pre, ch) => pre + toUp(ch)
  );
}
function polishPreservingParagraphs(text2, targetLang) {
  const isTr = String(targetLang || "").toLowerCase().startsWith("tr");
  const toUp = (ch) => isTr ? ch.toLocaleUpperCase("tr-TR") : ch.toUpperCase();
  return String(text2 || "").replace(/\r\n/g, "\n").split("\n").map((line) => {
    const cleaned = line.replace(/[ \t\f\v]+/g, " ").replace(/\s+([.,!?;:…])/g, "$1").replace(/\.{3,}/g, "\u2026").replace(/([.,!?;:])([^\s.,!?;:…)"'\]\d])/g, "$1 $2").trim();
    if (!cleaned) return "";
    return cleaned.replace(
      /(^|[.!?…]\s+)([a-zçğıöşü\u00e0-\u024f\u0430-\u044f])/gu,
      (_, pre, ch) => pre + toUp(ch)
    );
  }).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
var LANG_CACHE_TTL_MS = 3e4;
var langCache = /* @__PURE__ */ new Map();
function sortLanguagesWithPriority(list) {
  const rank = (code) => {
    if (code === "en") return 0;
    if (code === "tr") return 1;
    return 2;
  };
  return [...list].sort((a, b) => {
    const ra = rank(a.code);
    const rb = rank(b.code);
    if (ra !== rb) return ra - rb;
    return a.nameTr.localeCompare(b.nameTr, "tr");
  });
}
async function fetchLibreLanguages(apiConfig, options) {
  const cfg = resolveLibreConfig(apiConfig);
  const cached = langCache.get(cfg.baseUrl);
  if (!options?.forceRefresh && cached && Date.now() - cached.fetchedAt < LANG_CACHE_TTL_MS) {
    return { baseUrl: cfg.baseUrl, languages: cached.languages };
  }
  const controller = new AbortController();
  const timeoutMs = options?.timeoutMs ?? LIBRE_STATUS_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${cfg.baseUrl}/languages`, {
      method: "GET",
      headers: { Accept: "application/json; charset=utf-8" },
      signal: controller.signal
    });
    const rawText = await response.text();
    if (!response.ok) {
      let errMsg = "";
      try {
        const errJson = JSON.parse(rawText);
        errMsg = String(errJson.error || errJson.message || "");
      } catch {
        errMsg = rawText.slice(0, 200);
      }
      throw mapHttpError(response.status, errMsg, cfg);
    }
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      throw new LibreTranslateError(
        502,
        "INVALID_RESPONSE",
        "LibreTranslate dil listesi i\xE7in ge\xE7ersiz bir yan\u0131t d\xF6nd\xFCrd\xFC."
      );
    }
    if (!Array.isArray(parsed)) {
      throw new LibreTranslateError(
        502,
        "INVALID_RESPONSE",
        "LibreTranslate dil listesi beklenen bi\xE7imde de\u011Fil."
      );
    }
    const mapped = parsed.filter(
      (item) => Boolean(item && typeof item === "object" && typeof item.code === "string")
    ).map((item) => {
      const code = String(item.code).trim();
      const name = String(item.name || code.toUpperCase()).trim();
      const nameTr = getLangNameTr(code) !== code.toUpperCase() ? getLangNameTr(code) : name;
      const targets = Array.isArray(item.targets) ? item.targets.map((t) => String(t).trim()).filter(Boolean) : [];
      return { code, name, nameTr, targets };
    });
    if (mapped.length === 0) {
      throw new LibreTranslateError(
        502,
        "INVALID_RESPONSE",
        "LibreTranslate sunucusunda kullan\u0131labilir dil bulunamad\u0131."
      );
    }
    const sorted = sortLanguagesWithPriority(mapped);
    langCache.set(cfg.baseUrl, { fetchedAt: Date.now(), languages: sorted });
    return { baseUrl: cfg.baseUrl, languages: sorted };
  } catch (err) {
    throw classifyNetworkError(err, cfg);
  } finally {
    clearTimeout(timer);
  }
}
async function checkLibreStatus(apiConfig) {
  const checkedAt = (/* @__PURE__ */ new Date()).toISOString();
  let cfg;
  try {
    cfg = resolveLibreConfig(apiConfig);
  } catch (err) {
    const e = err instanceof LibreTranslateError ? err : new LibreTranslateError(400, "INVALID_URL", "Ge\xE7ersiz adres.");
    return {
      connected: false,
      state: "error",
      code: e.code,
      message: e.message,
      baseUrl: String(apiConfig?.libreUrl || process.env.LIBRETRANSLATE_URL || DEFAULT_LIBRE_URL),
      keyConfigured: false,
      languagesCount: 0,
      enTrSupported: false,
      trEnSupported: false,
      checkedAt
    };
  }
  try {
    const { languages } = await fetchLibreLanguages(apiConfig, {
      forceRefresh: true,
      timeoutMs: LIBRE_STATUS_TIMEOUT_MS
    });
    const enLang = languages.find((l) => l.code === "en");
    const trLang = languages.find((l) => l.code === "tr");
    const enTrSupported = Boolean(enLang && trLang && (enLang.targets.length === 0 || enLang.targets.includes("tr")));
    const trEnSupported = Boolean(trLang && enLang && (trLang.targets.length === 0 || trLang.targets.includes("en")));
    return {
      connected: true,
      state: "connected",
      message: "LibreTranslate ba\u011Fl\u0131 ve \xE7eviriye haz\u0131r.",
      baseUrl: cfg.baseUrl,
      keyConfigured: Boolean(cfg.apiKey),
      languagesCount: languages.length,
      enTrSupported,
      trEnSupported,
      checkedAt
    };
  } catch (err) {
    const e = classifyNetworkError(err, cfg);
    let state = "disconnected";
    if (e.code === "TIMEOUT") state = "timeout";
    else if (e.code === "INVALID_RESPONSE") state = "invalid_response";
    else if (e.code === "AUTH_REQUIRED" || e.code === "ENDPOINT_NOT_FOUND" || e.code === "SERVER_ERROR") state = "error";
    return {
      connected: false,
      state,
      code: e.code,
      message: e.message,
      baseUrl: cfg.baseUrl,
      keyConfigured: Boolean(cfg.apiKey),
      languagesCount: 0,
      enTrSupported: false,
      trEnSupported: false,
      checkedAt
    };
  }
}
function isLanguagePairSupported(languages, sourceCode, targetCode) {
  const src = normalizeLibreCode(sourceCode);
  const tgt = normalizeLibreCode(targetCode);
  if (!tgt || tgt === "auto") return false;
  const tgtInfo = languages.find((l) => l.code === tgt);
  if (!tgtInfo) return false;
  if (src === "auto") return true;
  const srcInfo = languages.find((l) => l.code === src);
  if (!srcInfo) return false;
  if (srcInfo.targets.length > 0) {
    return srcInfo.targets.includes(tgt);
  }
  return true;
}
async function ensureLanguagePairSupported(cfg, sourceCode, targetCode, apiConfig) {
  const cached = langCache.get(cfg.baseUrl);
  let languages = cached?.languages;
  if (!languages) {
    try {
      const loaded = await fetchLibreLanguages(apiConfig, { timeoutMs: LIBRE_STATUS_TIMEOUT_MS });
      languages = loaded.languages;
    } catch {
      return;
    }
  }
  if (!languages || languages.length === 0) return;
  if (!isLanguagePairSupported(languages, sourceCode, targetCode)) {
    const srcLabel = getLangNameTr(sourceCode);
    const tgtLabel = getLangNameTr(targetCode);
    throw new LibreTranslateError(
      400,
      "UNSUPPORTED_PAIR",
      `${srcLabel} \u2192 ${tgtLabel} dil \xE7ifti bu LibreTranslate sunucusunda desteklenmiyor.`
    );
  }
}
async function postLibreTranslate(payload, cfg, retries = 1) {
  const body = cfg.apiKey ? { ...payload, api_key: cfg.apiKey } : payload;
  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), LIBRE_TRANSLATE_TIMEOUT_MS);
    try {
      const response = await fetch(`${cfg.baseUrl}/translate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          Accept: "application/json; charset=utf-8"
        },
        body: JSON.stringify(body),
        signal: controller.signal
      });
      const rawText = await response.text();
      if (!response.ok) {
        let errMsg = "";
        try {
          const errJson = JSON.parse(rawText);
          errMsg = String(errJson.error || errJson.message || "");
        } catch {
          errMsg = rawText.slice(0, 240);
        }
        if ((response.status === 429 || response.status >= 500) && attempt < retries) {
          await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
          continue;
        }
        throw mapHttpError(response.status, errMsg, cfg);
      }
      if (!rawText.trim()) {
        throw new LibreTranslateError(
          502,
          "INVALID_RESPONSE",
          "LibreTranslate bo\u015F yan\u0131t d\xF6nd\xFCrd\xFC."
        );
      }
      let data;
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new LibreTranslateError(
          502,
          "INVALID_RESPONSE",
          "LibreTranslate ge\xE7ersiz JSON yan\u0131t\u0131 d\xF6nd\xFCrd\xFC."
        );
      }
      if (!data || typeof data !== "object" || !("translatedText" in data)) {
        throw new LibreTranslateError(
          502,
          "INVALID_RESPONSE",
          "LibreTranslate yan\u0131t\u0131nda \xE7eviri metni bulunamad\u0131."
        );
      }
      return data;
    } catch (err) {
      const mapped = classifyNetworkError(err, cfg);
      lastErr = mapped;
      if (mapped.code === "DOCKER_OFFLINE" || mapped.code === "UNSUPPORTED_PAIR" || mapped.code === "AUTH_REQUIRED" || mapped.code === "ENDPOINT_NOT_FOUND" || mapped.code === "INVALID_URL" || mapped.code === "TEXT_TOO_LONG" || mapped.code === "INVALID_RESPONSE") {
        throw mapped;
      }
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        continue;
      }
      throw mapped;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr instanceof LibreTranslateError ? lastErr : new LibreTranslateError(500, "TRANSLATION_FAILED", "\xC7eviri i\u015Flemi ba\u015Far\u0131s\u0131z oldu.");
}
function splitLongParagraph(paragraph, maxChars = LIBRE_PARAGRAPH_CHUNK_CHARS) {
  const clean = paragraph.trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];
  const sentences = clean.match(/[^.!?…]+[.!?…]+|[^.!?…]+/g) || [clean];
  const chunks = [];
  let current = "";
  for (const part of sentences) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const candidate = current ? `${current} ${trimmed}` : trimmed;
    if (candidate.length <= maxChars) {
      current = candidate;
      continue;
    }
    if (current) {
      chunks.push(current);
      current = "";
    }
    if (trimmed.length <= maxChars) {
      current = trimmed;
      continue;
    }
    for (const word of trimmed.split(/\s+/)) {
      const wCand = current ? `${current} ${word}` : word;
      if (wCand.length <= maxChars) current = wCand;
      else {
        if (current) chunks.push(current);
        current = word;
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}
async function translateTextWithLibre(rawText, sourceLang = "auto", targetLang = "tr", alternatives = 0, apiConfig) {
  const text2 = String(rawText ?? "").replace(/\r\n/g, "\n").trim();
  if (!text2) {
    throw new LibreTranslateError(400, "EMPTY_TEXT", "\xC7evrilecek metin bo\u015F olamaz.");
  }
  if (text2.length > LIBRE_MAX_TEXT_LENGTH) {
    throw new LibreTranslateError(
      413,
      "TEXT_TOO_LONG",
      `Metin \xE7ok uzun (en fazla ${LIBRE_MAX_TEXT_LENGTH} karakter). L\xFCtfen metni b\xF6lerek \xE7evirin.`
    );
  }
  const cfg = resolveLibreConfig(apiConfig);
  const src = normalizeLibreCode(sourceLang);
  const tgt = normalizeLibreCode(targetLang);
  if (!tgt || tgt === "auto") {
    throw new LibreTranslateError(400, "UNSUPPORTED_PAIR", "L\xFCtfen ge\xE7erli bir hedef dil se\xE7in.");
  }
  await ensureLanguagePairSupported(cfg, src, tgt, apiConfig);
  if (src !== "auto" && src === tgt) {
    return {
      translatedText: text2,
      detectedLangCode: src,
      alternatives: [],
      engine: "libretranslate"
    };
  }
  const cacheKey = `libre:${cfg.baseUrl}|${src}|${tgt}|${alternatives}|${text2}`;
  const cached = cacheGet(cacheKey);
  if (cached) {
    return {
      translatedText: cached.translatedText,
      detectedLangCode: cached.detectedLangCode,
      alternatives: cached.alternatives,
      engine: "libretranslate"
    };
  }
  const lines = text2.split("\n");
  const isSingleBlock = lines.length === 1 && text2.length <= LIBRE_PARAGRAPH_CHUNK_CHARS;
  let detectedLangCode = src === "auto" ? "auto" : src;
  let translatedText = "";
  let altList = [];
  if (isSingleBlock) {
    const payload = {
      q: normalizeUpperForLibre(text2, src),
      source: src,
      target: tgt,
      format: "text"
    };
    if (alternatives > 0) payload.alternatives = alternatives;
    const data = await postLibreTranslate(payload, cfg, 1);
    const detectedObj = data.detectedLanguage;
    detectedLangCode = String(detectedObj?.language || detectedLangCode);
    translatedText = polishPreservingParagraphs(String(data.translatedText ?? ""), tgt);
    altList = Array.isArray(data.alternatives) ? data.alternatives.map((a) => polishPreservingParagraphs(String(a ?? ""), tgt)).filter(Boolean) : [];
  } else {
    const outLines = [];
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {
        outLines.push("");
        continue;
      }
      const chunks = splitLongParagraph(trimmed, LIBRE_PARAGRAPH_CHUNK_CHARS);
      const translatedChunks = [];
      for (const chunk of chunks) {
        const data = await postLibreTranslate(
          {
            q: normalizeUpperForLibre(chunk, detectedLangCode === "auto" ? src : detectedLangCode),
            source: src,
            target: tgt,
            format: "text"
          },
          cfg,
          1
        );
        const detectedObj = data.detectedLanguage;
        if (detectedLangCode === "auto" && detectedObj?.language) {
          detectedLangCode = String(detectedObj.language);
        }
        translatedChunks.push(polishPreservingParagraphs(String(data.translatedText ?? ""), tgt));
      }
      outLines.push(translatedChunks.join(" "));
    }
    translatedText = outLines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  }
  const result = {
    translatedText,
    detectedLangCode,
    alternatives: altList,
    engine: "libretranslate"
  };
  cacheSet(cacheKey, result);
  return result;
}
async function translateBatchWithLibre(items, targetLang = "tr", sourceLang = "auto", apiConfig) {
  const cfg = resolveLibreConfig(apiConfig);
  const src = normalizeLibreCode(sourceLang);
  const tgt = normalizeLibreCode(targetLang);
  const results = new Array(items.length).fill("");
  const uniqueMap = /* @__PURE__ */ new Map();
  let detectedLangCode = src === "auto" ? "auto" : src;
  items.forEach((raw, idx) => {
    const clean = String(raw || "").trim();
    if (!clean) {
      results[idx] = "";
      return;
    }
    const cached = cacheGet(`libre:${cfg.baseUrl}|${src}|${tgt}|0|${clean}`);
    if (cached) {
      results[idx] = cached.translatedText;
      if (detectedLangCode === "auto" && cached.detectedLangCode && cached.detectedLangCode !== "auto") {
        detectedLangCode = cached.detectedLangCode;
      }
      return;
    }
    const idxs = uniqueMap.get(clean);
    if (idxs) idxs.push(idx);
    else uniqueMap.set(clean, [idx]);
  });
  const uniqueTexts = Array.from(uniqueMap.keys());
  if (uniqueTexts.length === 0) {
    return { translations: results, detectedLangCode, engine: "libretranslate" };
  }
  await ensureLanguagePairSupported(cfg, src, tgt, apiConfig);
  if (src !== "auto" && src === tgt) {
    uniqueTexts.forEach((orig) => {
      for (const targetIdx of uniqueMap.get(orig) || []) {
        results[targetIdx] = orig;
      }
    });
    return { translations: results, detectedLangCode: src, engine: "libretranslate" };
  }
  try {
    const data = await postLibreTranslate(
      {
        q: uniqueTexts.map((t) => normalizeUpperForLibre(t, src)),
        source: src,
        target: tgt,
        format: "text"
      },
      cfg,
      1
    );
    const outArr = Array.isArray(data.translatedText) ? data.translatedText : null;
    if (!outArr || outArr.length !== uniqueTexts.length) {
      throw new LibreTranslateError(502, "INVALID_RESPONSE", "Toplu \xE7eviri yan\u0131t\u0131 e\u015Fle\u015Fmedi.");
    }
    const detectedObj = data.detectedLanguage;
    if (Array.isArray(detectedObj) && detectedObj[0]?.language) {
      detectedLangCode = String(detectedObj[0].language);
    } else if (detectedObj && !Array.isArray(detectedObj) && detectedObj.language) {
      detectedLangCode = String(detectedObj.language);
    }
    uniqueTexts.forEach((orig, uIdx) => {
      const tr = polishPreservingParagraphs(String(outArr[uIdx] ?? orig), tgt);
      cacheSet(`libre:${cfg.baseUrl}|${src}|${tgt}|0|${orig}`, {
        translatedText: tr,
        detectedLangCode,
        alternatives: [],
        engine: "libretranslate"
      });
      for (const targetIdx of uniqueMap.get(orig) || []) {
        results[targetIdx] = tr;
      }
    });
    return { translations: results, detectedLangCode, engine: "libretranslate" };
  } catch (batchErr) {
    if (batchErr instanceof LibreTranslateError && (batchErr.code === "DOCKER_OFFLINE" || batchErr.code === "UNREACHABLE" || batchErr.code === "TIMEOUT" || batchErr.code === "UNSUPPORTED_PAIR" || batchErr.code === "AUTH_REQUIRED" || batchErr.code === "ENDPOINT_NOT_FOUND" || batchErr.code === "INVALID_URL")) {
      throw batchErr;
    }
    for (const orig of uniqueTexts) {
      const single = await translateTextWithLibre(orig, src, tgt, 0, apiConfig);
      if (detectedLangCode === "auto" && single.detectedLangCode && single.detectedLangCode !== "auto") {
        detectedLangCode = single.detectedLangCode;
      }
      for (const targetIdx of uniqueMap.get(orig) || []) {
        results[targetIdx] = single.translatedText || orig;
      }
    }
    return { translations: results, detectedLangCode, engine: "libretranslate" };
  }
}

// server.ts
import_dotenv.default.config();
var PORT = Number(process.env.PORT) || 3e3;
var ROOT_DIR = process.env.LINGUA_ROOT_DIR ? import_path.default.resolve(process.env.LINGUA_ROOT_DIR) : process.cwd();
var EXT_DIR = import_path.default.resolve(ROOT_DIR, "extension");
var EXPORTS_DIR = process.env.LINGUA_EXPORTS_DIR ? import_path.default.resolve(process.env.LINGUA_EXPORTS_DIR) : import_path.default.resolve(ROOT_DIR, "exports");
var GEMINI_FALLBACK_MODEL2 = "gemini-helium";
var LIBRE_TIMEOUT_MS = LIBRE_TRANSLATE_TIMEOUT_MS;
var ALLOW_CLOUD_FALLBACK_DEFAULT = String(process.env.ALLOW_CLOUD_FALLBACK || "false").toLowerCase() === "true";
var geminiClients = parseKeyList(process.env.GEMINI_API_KEY).map((apiKey) => ({
  keyId: `gemini:${apiKey.slice(0, 6)}_${apiKey.slice(-4)}`,
  apiKey,
  client: new import_genai2.GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } }
  })
}));
var geminiAi = geminiClients[0]?.client || null;
var ALLOWED_IMAGE_MIMES = /* @__PURE__ */ new Set(["image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif"]);
var EXTENSION_FILES = [
  "manifest.json",
  "manifest.chrome.json",
  "_locales/tr/messages.json",
  "browser-polyfill.js",
  "libre-service.js",
  "deepl-service.js",
  "mymemory-service.js",
  "google-service.js",
  "openai-service.js",
  "router-service.js",
  "ocr-service.js",
  "offscreen.html",
  "offscreen.js",
  "vendor/tesseract/tesseract.min.js",
  "vendor/tesseract/worker.min.js",
  "vendor/tesseract/tesseract-core-simd-lstm.wasm.js",
  "vendor/jszip.min.js",
  "service-worker.js",
  "background.js",
  "content.js",
  "content.css",
  "gemini-service.js",
  "translation.js",
  "bubble-engine.js",
  "image-translation.js",
  "batch-images.js",
  "screenshot.js",
  "pdf-translation.js",
  "popup.html",
  "popup.css",
  "popup.js",
  "options.html",
  "options.css",
  "options.js",
  "README.md",
  "icons/icon-16.png",
  "icons/icon-48.png",
  "icons/icon-128.png"
];
function normalizeLibreLang(code) {
  return normalizeLangCode(code);
}
function getLibreConfig(apiConfig) {
  const cfg = resolveLibreConfig(apiConfig);
  return { baseUrl: cfg.baseUrl, apiKey: cfg.apiKey };
}
var LibreApiError = class extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
};
function sanitizeString(value, maxLen) {
  return String(value ?? "").replace(/\r\n/g, "\n").trim().slice(0, maxLen);
}
async function libreTranslateBatch(items, targetLang = "tr", sourceLang = "auto", apiConfig) {
  return translateBatchWithLibre(items, targetLang, sourceLang, apiConfig);
}
function getDeepLKeys(apiConfig) {
  const custom = parseKeyList(apiConfig?.deeplKeys);
  const env = parseKeyList(process.env.DEEPL_API_KEY);
  return parseKeyList([...custom, ...env]);
}
function getGeminiKeys(apiConfig) {
  const custom = parseKeyList(apiConfig?.geminiKeys);
  const env = geminiClients.map((g) => g.apiKey);
  return parseKeyList([...custom, ...env]);
}
function getMyMemoryEntries(apiConfig) {
  const custom = parseKeyList(apiConfig?.mymemoryKeys);
  const env = parseKeyList(process.env.MYMEMORY_API_KEY);
  return parseKeyList([...custom, ...env]);
}
var DEFAULT_ENGINE_ORDER = [
  "libretranslate",
  "deepl",
  "openai",
  "gemini",
  "azure",
  "google_cloud",
  "google_free",
  "lingva",
  "mymemory"
];
function isCloudFallbackAllowed(apiConfig) {
  if (typeof apiConfig?.allowCloudFallback === "boolean") return apiConfig.allowCloudFallback;
  const preferred = String(apiConfig?.preferredEngine || "").trim();
  if (preferred && preferred !== "auto" && preferred !== "libretranslate") return true;
  return ALLOW_CLOUD_FALLBACK_DEFAULT;
}
async function routedTranslateBatch(items, targetLang = "tr", sourceLang = "auto", style = "dogal", apiConfig) {
  const src = normalizeLibreLang(sourceLang);
  const tgt = normalizeLibreLang(targetLang);
  const allowCloud = isCloudFallbackAllowed(apiConfig);
  const preferred = String(apiConfig?.preferredEngine || "libretranslate").trim();
  if (!allowCloud || preferred === "libretranslate") {
    if (!allowCloud) {
      const localRes = await libreTranslateBatch(items, tgt, src, apiConfig);
      return {
        translations: localRes.translations,
        detectedLangCode: localRes.detectedLangCode,
        engine: "libretranslate"
      };
    }
  }
  const results = new Array(items.length).fill("");
  const uniqueMap = /* @__PURE__ */ new Map();
  let detectedLangCode = src === "auto" ? "auto" : src;
  items.forEach((raw, idx) => {
    const clean = String(raw || "").trim();
    if (!clean) {
      results[idx] = "";
      return;
    }
    const cached = cacheGet(`${src}|${tgt}|${style}|${clean}`);
    if (cached) {
      results[idx] = cached.translatedText;
      if (detectedLangCode === "auto" && cached.detectedLangCode && cached.detectedLangCode !== "auto") {
        detectedLangCode = cached.detectedLangCode;
      }
      return;
    }
    const idxs = uniqueMap.get(clean);
    if (idxs) idxs.push(idx);
    else uniqueMap.set(clean, [idx]);
  });
  const uniqueTexts = Array.from(uniqueMap.keys());
  if (uniqueTexts.length === 0) return { translations: results, detectedLangCode, engine: "cache" };
  const storeResult = (outList, detected, engine) => {
    uniqueTexts.forEach((orig, uIdx) => {
      const tr = outList[uIdx] || orig;
      cacheSet(`${src}|${tgt}|${style}|${orig}`, {
        translatedText: tr,
        detectedLangCode: detected || src,
        alternatives: [],
        engine
      });
      for (const targetIdx of uniqueMap.get(orig) || []) results[targetIdx] = tr;
    });
  };
  let order = Array.isArray(apiConfig?.providerOrder) && apiConfig.providerOrder.length > 0 ? apiConfig.providerOrder.filter((p) => DEFAULT_ENGINE_ORDER.includes(p)) : [...DEFAULT_ENGINE_ORDER];
  for (const p of DEFAULT_ENGINE_ORDER) {
    if (!order.includes(p)) order.push(p);
  }
  if (preferred && preferred !== "auto" && DEFAULT_ENGINE_ORDER.includes(preferred)) {
    order = [preferred, ...order.filter((p) => p !== preferred)];
  }
  if (!allowCloud) {
    order = ["libretranslate"];
  }
  const errors = [];
  for (const provider of order) {
    if (provider === "deepl") {
      const deeplKeys = getDeepLKeys(apiConfig);
      for (let i = 0; i < deeplKeys.length; i++) {
        const key = deeplKeys[i];
        const slotId = `deepl:${key.slice(0, 6)}_${key.slice(-4)}`;
        if (isSlotCoolingDown(slotId)) continue;
        try {
          const res = await deeplTranslateBatch(uniqueTexts, targetLang, src, key, style);
          const eng = deeplKeys.length > 1 ? `deepl-#${i + 1}` : "deepl";
          storeResult(res.translations, res.detectedLangCode, eng);
          return { translations: results, detectedLangCode: res.detectedLangCode || detectedLangCode, engine: eng };
        } catch (err) {
          errors.push(`DeepL #${i + 1}: ${err instanceof Error ? err.message : String(err)}`);
          if (!(err instanceof ProviderApiError && err.status === 400)) markSlotCooldown(slotId, err);
        }
      }
    }
    if (provider === "openai") {
      const openaiKey = String(apiConfig?.openaiKey || process.env.OPENAI_API_KEY || "").trim();
      if (openaiKey) {
        const slotId = `openai:${openaiKey.slice(0, 6)}_${openaiKey.slice(-4)}`;
        if (!isSlotCoolingDown(slotId)) {
          try {
            const baseUrl = String(apiConfig?.openaiBaseUrl || process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").trim();
            const model = String(apiConfig?.openaiModel || process.env.OPENAI_MODEL || "gpt-4o-mini").trim();
            const res = await openaiTranslateBatch(uniqueTexts, targetLang, src, style, openaiKey, baseUrl, model);
            storeResult(res.translations, res.detectedLangCode, "openai");
            return { translations: results, detectedLangCode: res.detectedLangCode || detectedLangCode, engine: `openai (${model})` };
          } catch (err) {
            errors.push(`OpenAI: ${err instanceof Error ? err.message : String(err)}`);
            markSlotCooldown(slotId, err);
          }
        }
      }
    }
    if (provider === "gemini") {
      const gKeys = getGeminiKeys(apiConfig);
      for (let i = 0; i < gKeys.length; i++) {
        const key = gKeys[i];
        const slotId = `gemini:${key.slice(0, 6)}_${key.slice(-4)}`;
        if (isSlotCoolingDown(slotId)) continue;
        try {
          const res = await geminiTranslateBatch(uniqueTexts, targetLang, src, style, key, apiConfig);
          const eng = gKeys.length > 1 ? `gemini-#${i + 1}` : "gemini";
          storeResult(res.translations, res.detectedLangCode, eng);
          return { translations: results, detectedLangCode: res.detectedLangCode || detectedLangCode, engine: eng };
        } catch (err) {
          errors.push(`Gemini #${i + 1}: ${err instanceof Error ? err.message : String(err)}`);
          markSlotCooldown(slotId, err);
        }
      }
    }
    if (provider === "azure") {
      const azureKey = String(apiConfig?.azureKey || process.env.AZURE_TRANSLATOR_KEY || "").trim();
      if (azureKey) {
        const slotId = `azure:${azureKey.slice(0, 6)}_${azureKey.slice(-4)}`;
        if (!isSlotCoolingDown(slotId)) {
          try {
            const region = String(apiConfig?.azureRegion || process.env.AZURE_TRANSLATOR_REGION || "global").trim();
            const res = await azureTranslateBatch(uniqueTexts, targetLang, src, azureKey, region);
            storeResult(res.translations, res.detectedLangCode, "azure");
            return { translations: results, detectedLangCode: res.detectedLangCode || detectedLangCode, engine: "azure" };
          } catch (err) {
            errors.push(`Azure: ${err instanceof Error ? err.message : String(err)}`);
            markSlotCooldown(slotId, err);
          }
        }
      }
    }
    if (provider === "google_cloud") {
      const gKey = String(apiConfig?.googleCloudKey || process.env.GOOGLE_TRANSLATE_API_KEY || "").trim();
      if (gKey) {
        const slotId = `gcloud:${gKey.slice(0, 6)}_${gKey.slice(-4)}`;
        if (!isSlotCoolingDown(slotId)) {
          try {
            const res = await googleCloudTranslateBatch(uniqueTexts, targetLang, src, gKey);
            storeResult(res.translations, res.detectedLangCode, "google_cloud");
            return { translations: results, detectedLangCode: res.detectedLangCode || detectedLangCode, engine: "google_cloud" };
          } catch (err) {
            errors.push(`Google Cloud: ${err instanceof Error ? err.message : String(err)}`);
            markSlotCooldown(slotId, err);
          }
        }
      }
    }
    if (provider === "google_free") {
      const slotId = "google_free:gtx";
      if (!isSlotCoolingDown(slotId)) {
        try {
          const res = await googleFreeTranslateBatch(uniqueTexts, targetLang, src);
          storeResult(res.translations, res.detectedLangCode, "google_free");
          return { translations: results, detectedLangCode: res.detectedLangCode || detectedLangCode, engine: "google_translate" };
        } catch (err) {
          errors.push(`Google Free: ${err instanceof Error ? err.message : String(err)}`);
          markSlotCooldown(slotId, err);
        }
      }
    }
    if (provider === "lingva") {
      const lingvaUrl = String(apiConfig?.lingvaUrl || process.env.LINGVA_URL || "https://lingva.ml").trim();
      const slotId = `lingva:${lingvaUrl}`;
      if (!isSlotCoolingDown(slotId)) {
        try {
          const res = await lingvaTranslateBatch(uniqueTexts, targetLang, src, lingvaUrl);
          storeResult(res.translations, res.detectedLangCode, "lingva");
          return { translations: results, detectedLangCode: res.detectedLangCode || detectedLangCode, engine: "lingva" };
        } catch (err) {
          errors.push(`Lingva: ${err instanceof Error ? err.message : String(err)}`);
          markSlotCooldown(slotId, err);
        }
      }
    }
    if (provider === "mymemory") {
      const mymemoryEntries = getMyMemoryEntries(apiConfig);
      const list = mymemoryEntries.length > 0 ? mymemoryEntries : [""];
      for (let i = 0; i < list.length; i++) {
        const cred = list[i];
        const slotId = cred ? `mymemory:${cred.slice(0, 6)}_${cred.slice(-4)}` : "mymemory:anon";
        if (isSlotCoolingDown(slotId)) continue;
        try {
          const res = await mymemoryTranslateBatch(uniqueTexts, targetLang, src, cred);
          const eng = list.length > 1 ? `mymemory-#${i + 1}` : "mymemory";
          storeResult(res.translations, res.detectedLangCode, eng);
          return { translations: results, detectedLangCode: res.detectedLangCode || detectedLangCode, engine: eng };
        } catch (err) {
          errors.push(`MyMemory: ${err instanceof Error ? err.message : String(err)}`);
          markSlotCooldown(slotId, err);
        }
      }
    }
    if (provider === "libretranslate") {
      try {
        const res = await libreTranslateBatch(uniqueTexts, targetLang, src, apiConfig);
        storeResult(res.translations, res.detectedLangCode, "libretranslate");
        return { translations: results, detectedLangCode: res.detectedLangCode || detectedLangCode, engine: "libretranslate" };
      } catch (err) {
        errors.push(`LibreTranslate: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }
  throw new LibreApiError(502, `T\xFCm \xE7eviri motorlar\u0131 ba\u015Far\u0131s\u0131z oldu: ${errors.join(" | ")}`);
}
function isEmailCredential(val) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim());
}
function chunkTextForMyMemory(text2, maxBytes = 440) {
  const clean = String(text2 || "").trim();
  if (!clean) return [];
  if (Buffer.byteLength(clean, "utf8") <= maxBytes) return [clean];
  const sentences = clean.match(/[^.!?\n]+[.!?\n]+|[^.!?\n]+/g) || [clean];
  const chunks = [];
  let cur = "";
  for (const rawPart of sentences) {
    const part = rawPart.trim();
    if (!part) continue;
    const cand = cur ? `${cur} ${part}` : part;
    if (Buffer.byteLength(cand, "utf8") <= maxBytes) {
      cur = cand;
      continue;
    }
    if (cur) {
      chunks.push(cur);
      cur = "";
    }
    if (Buffer.byteLength(part, "utf8") <= maxBytes) {
      cur = part;
      continue;
    }
    for (const word of part.split(/\s+/)) {
      const wCand = cur ? `${cur} ${word}` : word;
      if (Buffer.byteLength(wCand, "utf8") <= maxBytes) cur = wCand;
      else {
        if (cur) chunks.push(cur);
        cur = word;
      }
    }
  }
  if (cur) chunks.push(cur);
  return chunks;
}
async function mymemoryTranslateBatch(items, targetLang, sourceLang, credential) {
  const src = sourceLang && sourceLang !== "auto" ? normalizeLibreLang(sourceLang) : "autodetect";
  const tgt = normalizeLibreLang(targetLang);
  const translations = [];
  let detected = src === "autodetect" ? "auto" : src;
  for (const orig of items) {
    const chunks = chunkTextForMyMemory(orig, 440);
    const outParts = [];
    for (const chunk of chunks) {
      const params = new URLSearchParams({
        q: normalizeAllCapsForTranslation(chunk),
        langpair: `${src}|${tgt}`
      });
      if (credential) {
        if (isEmailCredential(credential)) params.set("de", credential);
        else params.set("key", credential);
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), LIBRE_TIMEOUT_MS);
      try {
        const res = await fetch(`https://api.mymemory.translated.net/get?${params.toString()}`, {
          signal: controller.signal
        });
        const raw = await res.text();
        if (!res.ok) throw new LibreApiError(res.status, `MyMemory hatas\u0131 (${res.status})`);
        const data = JSON.parse(raw);
        const trText = String(data.responseData?.translatedText || "");
        const details = String(data.responseDetails || "");
        if (data.quotaFinished || Number(data.responseStatus) === 429 || /YOU USED ALL AVAILABLE FREE TRANSLATIONS|QUOTA|DAILY LIMIT/i.test(trText + " " + details)) {
          throw new LibreApiError(429, "MyMemory g\xFCnl\xFCk kotas\u0131 doldu (429).");
        }
        if (Number(data.responseStatus) === 403) {
          throw new LibreApiError(403, "MyMemory API anahtar\u0131 ge\xE7ersiz (403).");
        }
        if (Number(data.responseStatus) && Number(data.responseStatus) !== 200) {
          throw new LibreApiError(Number(data.responseStatus), details || "MyMemory hatas\u0131.");
        }
        if (detected === "auto" && data.responseData?.detectedLanguage) {
          detected = String(data.responseData.detectedLanguage).toLowerCase();
        }
        outParts.push(trText || chunk);
      } finally {
        clearTimeout(timer);
      }
    }
    translations.push(polishTranslatedText(outParts.join(" "), targetLang));
  }
  return { translations, detectedLangCode: detected };
}
async function routedTranslateOne(text2, sourceLang = "auto", targetLang = "tr", style = "dogal", detailed = false, apiConfig) {
  const allowCloud = isCloudFallbackAllowed(apiConfig);
  const preferred = String(apiConfig?.preferredEngine || "libretranslate").trim();
  if (!allowCloud || preferred === "libretranslate") {
    try {
      const local = await translateTextWithLibre(text2, sourceLang, targetLang, detailed ? 3 : 0, apiConfig);
      return {
        translatedText: local.translatedText,
        detectedLangCode: local.detectedLangCode,
        alternatives: local.alternatives,
        engine: "libretranslate"
      };
    } catch (err) {
      if (!allowCloud) throw err;
    }
  }
  const routed = await routedTranslateBatch([text2], targetLang, sourceLang, style, apiConfig);
  let alternatives = [];
  if (detailed && allowCloud) {
    try {
      const g = await googleFreeTranslateOne(text2, targetLang, sourceLang);
      alternatives = g.alternatives;
    } catch {
    }
  }
  return {
    translatedText: routed.translations[0] || "",
    detectedLangCode: routed.detectedLangCode || sourceLang,
    alternatives,
    engine: routed.engine
  };
}
function splitSentences(text2) {
  const matches = String(text2 || "").match(/[^.!?\n]+[.!?]+|[^.!?\n]+/g);
  if (!matches) return [];
  return matches.map((s) => s.trim()).filter((s) => s.length > 0).slice(0, 20);
}
function getImageDimensions(buf) {
  if (buf.length >= 24 && buf[0] === 137 && buf[1] === 80 && buf[2] === 78 && buf[3] === 71) {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  if (buf.length >= 10 && buf.toString("ascii", 0, 3) === "GIF") {
    return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
  }
  if (buf.length >= 30 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") {
    const chunk = buf.toString("ascii", 12, 16);
    if (chunk === "VP8X" && buf.length >= 30) {
      return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
    }
    if (chunk === "VP8L" && buf.length >= 25) {
      const bits = buf.readUInt32LE(21);
      return { width: (bits & 16383) + 1, height: (bits >> 14 & 16383) + 1 };
    }
    if (chunk === "VP8 " && buf.length >= 30) {
      return { width: buf.readUInt16LE(26) & 16383, height: buf.readUInt16LE(28) & 16383 };
    }
  }
  if (buf.length >= 4 && buf[0] === 255 && buf[1] === 216) {
    let offset = 2;
    while (offset + 9 < buf.length) {
      if (buf[offset] !== 255) break;
      const marker = buf[offset + 1];
      const len = buf.readUInt16BE(offset + 2);
      if (marker >= 192 && marker <= 195) {
        return { height: buf.readUInt16BE(offset + 5), width: buf.readUInt16BE(offset + 7) };
      }
      offset += 2 + len;
    }
  }
  return { width: 0, height: 0 };
}
var ocrWorkerPromises = /* @__PURE__ */ new Map();
var ocrQueue = Promise.resolve();
function sanitizeOcrLang(raw) {
  const clean = String(raw || "eng").trim().replace(/[^a-zA-Z_+]/g, "");
  return clean || "eng";
}
function getOcrWorker(ocrLang = "eng") {
  const lang = sanitizeOcrLang(ocrLang);
  let p = ocrWorkerPromises.get(lang);
  if (!p) {
    p = (0, import_tesseract.createWorker)(lang).then(async (worker) => {
      await worker.setParameters({
        tessedit_pageseg_mode: "11",
        preserve_interword_spaces: "1"
      }).catch(() => {
      });
      return worker;
    }).catch((err) => {
      ocrWorkerPromises.delete(lang);
      throw err;
    });
    ocrWorkerPromises.set(lang, p);
  }
  return p;
}
var OCR_WORD_LETTER_RE = /[a-zA-Z\u00C0-\u024F\u0400-\u04FF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/g;
var OCR_EDGE_GARBAGE_RE = /^[^a-zA-Z0-9\u00C0-\u024F\u0400-\u04FF"'([\])]+|[^a-zA-Z0-9\u00C0-\u024F\u0400-\u04FF.!?,:;"')\]%]+$/g;
function countOcrLetters(str) {
  const m = String(str || "").match(OCR_WORD_LETTER_RE);
  return m ? m.length : 0;
}
async function runLocalOcr(imageBuffer, imgW = 0, ocrLang = "eng", options) {
  const psm = options?.psm || "11";
  const isBubbleCrop = Boolean(options?.isBubbleCrop);
  const job = ocrQueue.then(async () => {
    const worker = await getOcrWorker(ocrLang);
    await worker.setParameters({
      tessedit_pageseg_mode: psm,
      preserve_interword_spaces: "1"
    }).catch(() => {
    });
    const { data } = await worker.recognize(imageBuffer, {}, { blocks: true, text: true });
    const lines = [];
    const minWordConf = isBubbleCrop ? 36 : 42;
    const minLineConf = isBubbleCrop ? 36 : 58;
    if (Array.isArray(data.blocks)) {
      for (const block of data.blocks) {
        for (const para of block.paragraphs || []) {
          for (const line of para.lines || []) {
            if (!line.bbox || line.bbox.x1 <= line.bbox.x0 || line.bbox.y1 <= line.bbox.y0) continue;
            const rawWords = Array.isArray(line.words) ? line.words : [];
            const goodWords = rawWords.filter((w) => {
              const rawW = String(w.text || "").trim().replace(/\|/g, "I");
              const stripped = rawW.replace(OCR_EDGE_GARBAGE_RE, "");
              if (!stripped) return false;
              const conf2 = Number(w.confidence || 0);
              if (conf2 < minWordConf) return false;
              const letters = countOcrLetters(stripped);
              const digits = (stripped.match(/[0-9]/g) || []).length;
              if (letters === 0 && digits === 0) return false;
              if ((letters + digits) / stripped.length < (isBubbleCrop ? 0.55 : 0.6)) return false;
              if (isBubbleCrop) {
                const alphaOnly = stripped.replace(/[^a-zA-Z\u00C0-\u024F]/g, "");
                const hasVowel = /[aeiouyAEIOUY\u00C0-\u024F]/.test(alphaOnly);
                if (conf2 < 58 && alphaOnly.length <= 2 && !hasVowel) return false;
                if (conf2 < 68 && digits > 0 && letters > 0) return false;
                if (conf2 < 72 && /^[0-9]+$/.test(stripped) && stripped.length <= 2) return false;
                if (stripped.length === 1 && !/^[aAiIoO0-9]$/.test(stripped) && conf2 < 72) return false;
              } else if (stripped.length === 1 && !/^[aAiIoO0-9]$/.test(stripped)) {
                return false;
              }
              return true;
            });
            if (rawWords.length > 0 && goodWords.length === 0) continue;
            const text2 = goodWords.length > 0 ? goodWords.map((w) => String(w.text || "").trim().replace(/\|/g, "I").replace(OCR_EDGE_GARBAGE_RE, "")).filter(Boolean).join(" ") : String(line.text || "").replace(/\|/g, "I").replace(/\s+/g, " ").trim().replace(OCR_EDGE_GARBAGE_RE, "");
            const conf = goodWords.length > 0 ? goodWords.reduce((sum, w) => sum + Number(w.confidence || 0), 0) / goodWords.length : Number(line.confidence || 0);
            const x0 = goodWords.length > 0 ? Math.min(...goodWords.map((w) => w.bbox.x0)) : line.bbox.x0;
            const y0 = goodWords.length > 0 ? Math.min(...goodWords.map((w) => w.bbox.y0)) : line.bbox.y0;
            const x1 = goodWords.length > 0 ? Math.max(...goodWords.map((w) => w.bbox.x1)) : line.bbox.x1;
            const y1 = goodWords.length > 0 ? Math.max(...goodWords.map((w) => w.bbox.y1)) : line.bbox.y1;
            if (!text2 || conf < minLineConf) continue;
            const rawNonWs = String(line.text || "").replace(/\s+/g, "").length;
            if (rawNonWs > 0 && rawWords.length === 0 && countOcrLetters(line.text || "") / rawNonWs < 0.45) continue;
            const nonWs = text2.replace(/\s+/g, "").length;
            if (nonWs === 0 || countOcrLetters(text2) / nonWs < (isBubbleCrop ? 0.5 : 0.62)) continue;
            const tokens = text2.split(" ").filter(Boolean);
            if (!isBubbleCrop && !tokens.some((t) => countOcrLetters(t) >= 2)) continue;
            if (!isBubbleCrop && tokens.length === 1 && nonWs <= 2 && conf < 82) continue;
            const singleCharCount = tokens.filter((t) => t.replace(/[^a-zA-Z0-9]/g, "").length <= 1).length;
            if (!isBubbleCrop && tokens.length >= 3 && singleCharCount / tokens.length > 0.5) continue;
            if (!isBubbleCrop && imgW > 0 && text2.length <= 6 && x1 - x0 > imgW * 0.42) continue;
            lines.push({ text: text2, x0, y0, x1, y1, confidence: conf });
          }
        }
      }
    }
    const hasBlocks = Array.isArray(data.blocks) && data.blocks.length > 0;
    const joined = isBubbleCrop ? cleanComicOcrText(
      lines.length > 0 ? lines.map((l) => l.text).join(" ") : hasBlocks ? "" : String(data.text || "").replace(/\|/g, "I")
    ) : lines.map((l) => l.text).join("\n");
    return { lines, fullText: joined };
  });
  ocrQueue = job.catch(() => {
  });
  return job;
}
function cleanComicOcrText(raw) {
  return String(raw || "").replace(/\r\n/g, "\n").replace(/\|/g, "I").replace(/([a-zA-Z])-\s*\n\s*([a-zA-Z])/g, "$1$2").replace(
    /([a-zA-Z])-\s+([a-zA-Z])/g,
    (match, a, b) => match.includes(" - ") ? match : `${a}${b}`
  ).replace(/\n+/g, " ").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\bl'm\b/gi, "I'm").replace(/\bl'll\b/gi, "I'll").replace(/\bI'II\b/g, "I'll").replace(/\bl've\b/gi, "I've").replace(/\b1'm\b/gi, "I'm").replace(/\s+/g, " ").replace(/\s+([.,!?;:])/g, "$1").replace(/\.{2,}/g, "\u2026").trim();
}
var WATERMARK_BRAND_RE = /\b(subscribes?tar|patreon|fanbox|gumroad|boosty|ko-?fi|discord|twitter|x\.com|instagram|comics?|adult|yetişkin|watermark|copyright|all rights reserved|ps[- ]?cal|pegasussmith|pegasus)\b|cs\.com|\.(com|net|org|io|tv|me|gg|adult)\b|[@©®™]/i;
function isLikelyWatermarkOrLogo(text2, box) {
  const clean = String(text2 || "").trim();
  if (!clean) return true;
  const [ymin, xmin, ymax, xmax] = box;
  const boxW = Math.max(0, xmax - xmin);
  const boxH = Math.max(0, ymax - ymin);
  const inCornerY = ymin >= 820 || ymax <= 150;
  const inCornerX = xmin <= 180 || xmax >= 820;
  const inEdgeCorner = inCornerY && inCornerX;
  if (WATERMARK_BRAND_RE.test(clean) && (inCornerY || boxH < 95)) {
    return true;
  }
  if (inEdgeCorner && boxW < 280 && boxH < 130) {
    const words = clean.split(/\s+/).filter(Boolean);
    if (words.length <= 2 && clean.length <= 18) return true;
    if (/^[A-Z0-9._:/-]+$/.test(clean)) return true;
  }
  return false;
}
function boxOverlapRatio(a, b) {
  const iy0 = Math.max(a[0], b[0]);
  const ix0 = Math.max(a[1], b[1]);
  const iy1 = Math.min(a[2], b[2]);
  const ix1 = Math.min(a[3], b[3]);
  if (iy1 <= iy0 || ix1 <= ix0) return 0;
  const inter = (iy1 - iy0) * (ix1 - ix0);
  const areaA = Math.max(1, (a[2] - a[0]) * (a[3] - a[1]));
  const areaB = Math.max(1, (b[2] - b[0]) * (b[3] - b[1]));
  return inter / Math.min(areaA, areaB);
}
function clusterOcrLines(lines, imgW, imgH) {
  if (lines.length === 0) return [];
  const safeW = imgW > 0 ? imgW : Math.max(...lines.map((l) => l.x1)) * 1.05;
  const safeH = imgH > 0 ? imgH : Math.max(...lines.map((l) => l.y1)) * 1.05;
  const sorted = [...lines].sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
  const clusters = [];
  for (const line of sorted) {
    const lineH = Math.max(8, line.y1 - line.y0);
    const lineW = Math.max(8, line.x1 - line.x0);
    const lineCx = (line.x0 + line.x1) / 2;
    let bestCluster = null;
    for (const group of clusters) {
      const last = group[group.length - 1];
      const gx0 = Math.min(...group.map((g) => g.x0));
      const gx1 = Math.max(...group.map((g) => g.x1));
      const gW = Math.max(8, gx1 - gx0);
      const gCx = (gx0 + gx1) / 2;
      const lastH = Math.max(8, last.y1 - last.y0);
      const avgH = (lineH + lastH) / 2;
      const vGap = line.y0 - last.y1;
      const overlapX = Math.min(line.x1, gx1) - Math.max(line.x0, gx0);
      const overlapRatio = overlapX / Math.max(1, Math.min(lineW, gW));
      const heightRatio = Math.max(lineH, lastH) / Math.min(lineH, lastH);
      const centerAligned = Math.abs(lineCx - gCx) <= Math.min(gW, lineW) * 0.35;
      if (vGap >= -avgH * 0.25 && vGap <= avgH * 1.15 && heightRatio <= 1.8 && (overlapRatio >= 0.25 || overlapX > 0 && centerAligned)) {
        bestCluster = group;
        break;
      }
    }
    if (bestCluster) bestCluster.push(line);
    else clusters.push([line]);
  }
  return clusters.map((group) => {
    group.sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
    const x0 = Math.min(...group.map((g) => g.x0));
    const y0 = Math.min(...group.map((g) => g.y0));
    const x1 = Math.max(...group.map((g) => g.x1));
    const y1 = Math.max(...group.map((g) => g.y1));
    const joined = group.map((g) => g.text).join(" ").replace(/-\s+/g, "").replace(/\s+/g, " ").trim();
    const clamp = (v) => Math.max(0, Math.min(1e3, Math.round(v)));
    const box = [
      clamp(y0 / safeH * 1e3),
      clamp(x0 / safeW * 1e3),
      clamp(y1 / safeH * 1e3),
      clamp(x1 / safeW * 1e3)
    ];
    return {
      original: joined,
      box,
      bgColor: "#ffffff",
      textColor: "#111827",
      isBubble: false
    };
  });
}
function getRouteError(err) {
  if (err instanceof LibreTranslateError) {
    return { status: err.status, message: err.message, code: err.code };
  }
  if (err instanceof LibreApiError) {
    return { status: err.status, message: err.message };
  }
  const msg = err instanceof Error ? err.message : String(err);
  return { status: 500, message: msg || "\u0130\u015Flem s\u0131ras\u0131nda beklenmeyen bir sunucu hatas\u0131 olu\u015Ftu." };
}
function extractRuntimeConfig(req) {
  const fromBody = req.body && typeof req.body.apiConfig === "object" ? req.body.apiConfig : null;
  const rawHeader = req.headers["x-lingua-config"];
  let fromHeader = null;
  if (typeof rawHeader === "string" && rawHeader.trim()) {
    try {
      fromHeader = JSON.parse(Buffer.from(rawHeader, "base64").toString("utf8"));
    } catch {
      try {
        fromHeader = JSON.parse(rawHeader);
      } catch {
      }
    }
  }
  const merged = { ...fromHeader || {}, ...fromBody || {} };
  return Object.keys(merged).length > 0 ? merged : void 0;
}
var app = (0, import_express2.default)();
app.use((req, res, next) => {
  const origin = String(req.headers.origin || "").trim();
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").trim();
  const isAllowedExtensionOrLocal = /^chrome-extension:\/\/[a-p]{32}$/.test(origin) || /^moz-extension:\/\/[0-9a-f-]{36}$/i.test(origin) || /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin) || host && origin === `https://${host}` || host && origin === `http://${host}`;
  if (origin && isAllowedExtensionOrLocal) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, X-Lingua-Config, X-Requested-With"
    );
  }
  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }
  next();
});
app.use(import_express2.default.json({ limit: "32mb" }));
app.use(syncRouter);
app.get("/api/health", (req, res) => {
  const runtimeCfg = extractRuntimeConfig(req);
  let libreUrl = DEFAULT_LIBRE_URL;
  let libreKeyConfigured = false;
  try {
    const cfg = getLibreConfig(runtimeCfg);
    libreUrl = cfg.baseUrl;
    libreKeyConfigured = Boolean(cfg.apiKey);
  } catch {
  }
  const deeplKeys = getDeepLKeys();
  const mymemoryKeys = getMyMemoryEntries();
  const gKeys = getGeminiKeys();
  const openaiConfigured = Boolean(String(process.env.OPENAI_API_KEY || "").trim());
  const azureConfigured = Boolean(String(process.env.AZURE_TRANSLATOR_KEY || "").trim());
  const googleCloudConfigured = Boolean(String(process.env.GOOGLE_TRANSLATE_API_KEY || "").trim());
  res.json({
    ok: true,
    engine: "libretranslate",
    primaryEngine: "libretranslate",
    defaultLibreUrl: DEFAULT_LIBRE_URL,
    allowCloudFallbackDefault: ALLOW_CLOUD_FALLBACK_DEFAULT,
    maxTextLength: LIBRE_MAX_TEXT_LENGTH,
    chain: DEFAULT_ENGINE_ORDER,
    deeplKeyCount: deeplKeys.length,
    mymemoryKeyCount: mymemoryKeys.length,
    geminiKeyCount: gKeys.length,
    openaiConfigured,
    azureConfigured,
    googleCloudConfigured,
    googleFreeReady: true,
    lingvaReady: true,
    ocr: "tesseract.js+ai-vision",
    libreUrl,
    libreKeyConfigured,
    geminiFallbackConfigured: gKeys.length > 0
  });
});
app.get("/api/libre/status", async (req, res) => {
  const runtimeCfg = extractRuntimeConfig(req);
  const report = await checkLibreStatus(runtimeCfg);
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.json(report);
});
app.get("/api/libre/languages", async (req, res) => {
  try {
    const runtimeCfg = extractRuntimeConfig(req);
    const forceRefresh = req.query.refresh === "1" || req.query.refresh === "true";
    const data = await fetchLibreLanguages(runtimeCfg, { forceRefresh });
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.json({
      ok: true,
      baseUrl: data.baseUrl,
      languages: data.languages,
      count: data.languages.length
    });
  } catch (err) {
    const info = getRouteError(err);
    res.status(info.status).json({ ok: false, error: info.message, code: info.code });
  }
});
app.post("/api/gemini/translate", async (req, res) => {
  try {
    const rawText = String(req.body?.text ?? "").replace(/\r\n/g, "\n").trim();
    const sourceLang = sanitizeString(req.body?.sourceLang || "auto", 16);
    const targetLang = sanitizeString(req.body?.targetLang || "tr", 16);
    const style = sanitizeString(req.body?.style || "dogal", 20);
    const detailed = req.body?.detailed !== false;
    const apiConfig = extractRuntimeConfig(req);
    if (!rawText) {
      res.status(400).json({ error: "\xC7evrilecek metin bo\u015F olamaz.", code: "EMPTY_TEXT" });
      return;
    }
    if (rawText.length > LIBRE_MAX_TEXT_LENGTH) {
      res.status(413).json({
        error: `Metin \xE7ok uzun (en fazla ${LIBRE_MAX_TEXT_LENGTH} karakter). L\xFCtfen metni b\xF6lerek \xE7evirin.`,
        code: "TEXT_TOO_LONG"
      });
      return;
    }
    const result = await routedTranslateOne(rawText, sourceLang, targetLang, style, detailed, apiConfig);
    let finalTranslation = result.translatedText;
    let engineLabel = result.engine;
    const gKeys = getGeminiKeys(apiConfig);
    if (Boolean(apiConfig?.contextCorrection) && gKeys.length > 0 && !String(result.engine || "").toLowerCase().startsWith("gemini")) {
      try {
        const refined = await geminiRefineNovelBatch(
          [rawText],
          [result.translatedText],
          targetLang,
          result.detectedLangCode || sourceLang,
          style,
          gKeys[0],
          apiConfig
        );
        if (refined[0] && refined[0].trim()) {
          finalTranslation = refined[0];
          engineLabel += `+ai-duzelt(${apiConfig?.aiTone || "diyalog"})`;
        }
      } catch {
      }
    }
    let sentences = [];
    if (detailed) {
      const parts = splitSentences(rawText);
      if (parts.length > 1) {
        try {
          const batch = await routedTranslateBatch(parts, targetLang, result.detectedLangCode || sourceLang, style, apiConfig);
          let sentenceTranslations = batch.translations;
          if (Boolean(apiConfig?.contextCorrection) && gKeys.length > 0 && !String(batch.engine || "").toLowerCase().startsWith("gemini")) {
            try {
              sentenceTranslations = await geminiRefineNovelBatch(
                parts,
                batch.translations,
                targetLang,
                result.detectedLangCode || sourceLang,
                style,
                gKeys[0],
                apiConfig
              );
            } catch {
            }
          }
          sentences = parts.map((orig, i) => ({
            original: orig,
            translated: sentenceTranslations[i] || orig
          }));
        } catch {
          sentences = [{ original: rawText, translated: finalTranslation }];
        }
      } else {
        sentences = [{ original: rawText, translated: finalTranslation }];
      }
    }
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.json({
      sourceText: rawText,
      sourceLang: result.detectedLangCode || sourceLang,
      detectedLangName: getLangNameTr(result.detectedLangCode || sourceLang),
      targetLang,
      style,
      translation: finalTranslation,
      alternatives: result.alternatives,
      sentences,
      grammarNotes: "",
      difficultWords: [],
      idioms: [],
      examples: [],
      engine: engineLabel
    });
  } catch (err) {
    const info = getRouteError(err);
    res.status(info.status).json({ error: info.message, code: info.code });
  }
});
app.post("/api/gemini/tool", async (req, res) => {
  try {
    const text2 = sanitizeString(req.body?.text, 12e3);
    const tool = sanitizeString(req.body?.tool || "summarize", 24);
    const targetLang = sanitizeString(req.body?.targetLang || "tr", 16);
    const apiConfig = extractRuntimeConfig(req);
    if (!text2) {
      res.status(400).json({ error: "Analiz edilecek metin bo\u015F olamaz." });
      return;
    }
    if (tool === "summarize" || tool === "simplify") {
      const parts = splitSentences(text2);
      const picked = tool === "summarize" ? parts.slice(0, Math.min(4, Math.max(2, parts.length))) : parts;
      const sourceText = picked.length > 0 ? picked.join("\n") : text2;
      const tr = await routedTranslateOne(sourceText, "auto", targetLang, "dogal", false, apiConfig);
      const output = tool === "summarize" ? tr.translatedText.split(/\n+/).map((line) => line.trim()).filter(Boolean).map((line) => `\u2022 ${line}`).join("\n") : tr.translatedText;
      res.json({ output, engine: tr.engine });
      return;
    }
    const gKeys = getGeminiKeys(apiConfig);
    if (gKeys.length === 0) {
      res.status(400).json({
        error: "Dilbilgisi ve deyim analizi i\xE7in GEMINI_API_KEY tan\u0131ml\u0131 olmal\u0131d\u0131r."
      });
      return;
    }
    const prompts = {
      grammar: "A\u015Fa\u011F\u0131daki metindeki yaz\u0131m ve dilbilgisi hatalar\u0131n\u0131 tespit et. \xD6nce d\xFCzeltilmi\u015F metni, ard\u0131ndan T\xFCrk\xE7e olarak k\u0131sa hata a\xE7\u0131klamalar\u0131n\u0131 ver.",
      idioms: "A\u015Fa\u011F\u0131daki metindeki deyimleri, mecazlar\u0131, kal\u0131pla\u015Fm\u0131\u015F ifadeleri ve k\xFClt\xFCrel kullan\u0131mlar\u0131 T\xFCrk\xE7e olarak a\xE7\u0131kla."
    };
    const client = new import_genai2.GoogleGenAI({ apiKey: gKeys[0], httpOptions: { headers: { "User-Agent": "aistudio-build" } } });
    const interaction = await client.interactions.create({
      model: GEMINI_FALLBACK_MODEL2,
      system_instruction: "Sen LINGUA AI dil uzman\u0131s\u0131n. A\xE7\u0131k, yap\u0131land\u0131r\u0131lm\u0131\u015F ve do\u011Fal T\xFCrk\xE7e yan\u0131t ver.",
      input: `${prompts[tool] || prompts.grammar}

Metin:
"""
${text2}
"""`,
      store: false
    });
    res.json({ output: interaction.output_text || "", engine: "gemini-optional" });
  } catch (err) {
    const info = getRouteError(err);
    res.status(info.status).json({ error: info.message });
  }
});
app.post("/api/gemini/image-translate", async (req, res) => {
  try {
    const rawDataUrl = String(req.body?.imageDataUrl || "");
    const targetLang = sanitizeString(req.body?.targetLang || "tr", 16);
    const style = sanitizeString(req.body?.style || "dogal", 20);
    const ocrLang = sanitizeOcrLang(req.body?.ocrLang || "eng");
    const useAiVision = Boolean(req.body?.useAiVision);
    const skipWatermarks = req.body?.skipWatermarks !== false;
    const detectExtraText = Boolean(req.body?.detectExtraText);
    const rawBubbles = Array.isArray(req.body?.bubbles) ? req.body.bubbles.slice(0, 28) : [];
    const apiConfig = extractRuntimeConfig(req);
    const match = /^data:([^;]+);base64,(.+)$/.exec(rawDataUrl);
    if (!match) {
      res.status(400).json({ error: "Ge\xE7ersiz g\xF6rsel veri bi\xE7imi. PNG, JPEG veya WebP g\xF6rsel y\xFCkleyin." });
      return;
    }
    const mimeType = match[1].toLowerCase();
    const base64Data = match[2];
    if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
      res.status(400).json({ error: "Desteklenmeyen g\xF6rsel t\xFCr\xFC." });
      return;
    }
    const gKeys = getGeminiKeys(apiConfig);
    if (useAiVision && gKeys.length > 0) {
      try {
        const vision = await geminiVisionOcrTranslate(base64Data, mimeType, targetLang, style, gKeys[0], apiConfig);
        const filteredVision = skipWatermarks ? vision.blocks.filter((b) => !isLikelyWatermarkOrLogo(b.original, b.box)) : vision.blocks;
        if (filteredVision.length > 0) {
          res.json({
            detectedLangCode: vision.detectedLangCode,
            detectedLangName: getLangNameTr(vision.detectedLangCode),
            extractedText: filteredVision.map((b) => b.original).filter(Boolean).join("\n"),
            translatedText: filteredVision.map((b) => b.translated).filter(Boolean).join("\n"),
            blocks: filteredVision,
            engine: `gemini-vision${apiConfig?.aiTone ? `(${apiConfig.aiTone})` : ""}`
          });
          return;
        }
      } catch {
      }
    }
    const extractedBlocks = [];
    if (rawBubbles.length > 0) {
      for (const rb of rawBubbles) {
        if (!rb || typeof rb !== "object") continue;
        const box = Array.isArray(rb.box) && rb.box.length === 4 ? rb.box.map((n) => Math.max(0, Math.min(1e3, Math.round(Number(n))))) : null;
        const cropUrl = String(rb.cropDataUrl || "");
        const cropMatch = /^data:([^;]+);base64,(.+)$/.exec(cropUrl);
        if (!box || !cropMatch) continue;
        const cropBuf = Buffer.from(cropMatch[2], "base64");
        const cropDims = getImageDimensions(cropBuf);
        const ocrRes = await runLocalOcr(cropBuf, cropDims.width, ocrLang, {
          psm: "6",
          isBubbleCrop: true
        });
        const text2 = cleanComicOcrText(ocrRes.fullText);
        if (!text2 || countOcrLetters(text2) < 2) continue;
        if (skipWatermarks && isLikelyWatermarkOrLogo(text2, box)) continue;
        extractedBlocks.push({
          original: text2,
          box,
          bgColor: /^#[0-9a-fA-F]{6}$/.test(String(rb.bgColor || "")) ? String(rb.bgColor) : "#ffffff",
          textColor: /^#[0-9a-fA-F]{6}$/.test(String(rb.textColor || "")) ? String(rb.textColor) : "#111827",
          isBubble: rb.isBubble !== false
        });
      }
    }
    const shouldRunFullScan = extractedBlocks.length === 0 || detectExtraText;
    if (shouldRunFullScan) {
      const imageBuffer = Buffer.from(base64Data, "base64");
      const dims = getImageDimensions(imageBuffer);
      const { lines, fullText } = await runLocalOcr(imageBuffer, dims.width, ocrLang, {
        psm: "11",
        isBubbleCrop: false
      });
      if (lines.length > 0) {
        const clustered = clusterOcrLines(lines, dims.width, dims.height);
        for (const cb of clustered) {
          const cleaned = cleanComicOcrText(cb.original);
          if (!cleaned || countOcrLetters(cleaned) < 2) continue;
          if (skipWatermarks && isLikelyWatermarkOrLogo(cleaned, cb.box)) continue;
          const overlapsBubble = extractedBlocks.some((eb) => boxOverlapRatio(eb.box, cb.box) >= 0.25);
          if (!overlapsBubble) {
            extractedBlocks.push({
              ...cb,
              original: cleaned
            });
          }
        }
      } else if (extractedBlocks.length === 0 && fullText) {
        const cleaned = cleanComicOcrText(fullText);
        if (cleaned) {
          extractedBlocks.push({
            original: cleaned,
            box: [100, 100, 900, 900],
            bgColor: "#ffffff",
            textColor: "#111827",
            isBubble: false
          });
        }
      }
    }
    if (extractedBlocks.length === 0) {
      res.json({
        detectedLangCode: "auto",
        detectedLangName: "Metin Bulunamad\u0131",
        extractedText: "",
        translatedText: "",
        blocks: [],
        engine: `tesseract.js(${ocrLang})`
      });
      return;
    }
    const originals = extractedBlocks.map((b) => b.original);
    const batch = await routedTranslateBatch(originals, targetLang, "auto", style, apiConfig);
    let finalTranslations = batch.translations;
    let engineLabel = rawBubbles.length > 0 && extractedBlocks.some((b) => b.isBubble) ? `balon-ocr(${ocrLang})+${batch.engine}` : `tesseract.js(${ocrLang})+${batch.engine}`;
    const shouldRefine = Boolean(apiConfig?.contextCorrection);
    if (shouldRefine && gKeys.length > 0 && originals.length > 0) {
      try {
        finalTranslations = await geminiRefineNovelBatch(
          originals,
          batch.translations,
          targetLang,
          batch.detectedLangCode || "auto",
          style,
          gKeys[0],
          apiConfig
        );
        engineLabel += `+ai-duzelt(${apiConfig?.aiTone || "diyalog"})`;
      } catch {
      }
    }
    const blocks = extractedBlocks.map((b, i) => ({
      ...b,
      translated: finalTranslations[i] || b.original
    }));
    const detectedLangCode = batch.detectedLangCode || "auto";
    res.json({
      detectedLangCode,
      detectedLangName: getLangNameTr(detectedLangCode),
      extractedText: originals.filter(Boolean).join("\n"),
      translatedText: finalTranslations.filter(Boolean).join("\n"),
      blocks,
      engine: engineLabel
    });
  } catch (err) {
    const info = getRouteError(err);
    res.status(info.status).json({ error: info.message });
  }
});
app.post("/api/ai/refine-dialogue", async (req, res) => {
  try {
    const originals = Array.isArray(req.body?.originals) ? req.body.originals.map((s) => sanitizeString(s, 4e3)) : [];
    const draftTranslations = Array.isArray(req.body?.draftTranslations) ? req.body.draftTranslations.map((s) => sanitizeString(s, 4e3)) : [];
    const targetLang = sanitizeString(req.body?.targetLang || "tr", 16);
    const sourceLang = sanitizeString(req.body?.sourceLang || "auto", 16);
    const style = sanitizeString(req.body?.style || "dogal", 20);
    const apiConfig = extractRuntimeConfig(req);
    if (originals.length === 0) {
      res.status(400).json({ error: "D\xFCzeltilecek metin veya balon bulunamad\u0131." });
      return;
    }
    if (originals.length > 60) {
      res.status(400).json({ error: "Tek seferde en fazla 60 blok d\xFCzeltilebilir." });
      return;
    }
    const gKeys = getGeminiKeys(apiConfig);
    if (gKeys.length === 0) {
      res.status(400).json({
        error: "AI ba\u011Flam ve ton d\xFCzeltme i\xE7in GEMINI_API_KEY tan\u0131ml\u0131 olmal\u0131d\u0131r."
      });
      return;
    }
    const refined = await geminiRefineNovelBatch(
      originals,
      draftTranslations,
      targetLang,
      sourceLang,
      style,
      gKeys[0],
      apiConfig
    );
    res.json({
      ok: true,
      translations: refined,
      engine: `ai-baglam(${apiConfig?.aiTone || "cizgi-roman-konusma"})`
    });
  } catch (err) {
    const info = getRouteError(err);
    res.status(info.status).json({ error: info.message });
  }
});
app.post("/api/gemini/batch-translate", async (req, res) => {
  try {
    const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 80).map((x) => sanitizeString(x, 1200)) : [];
    const targetLang = sanitizeString(req.body?.targetLang || "tr", 16);
    const style = sanitizeString(req.body?.style || "dogal", 20);
    const apiConfig = extractRuntimeConfig(req);
    if (items.length === 0) {
      res.status(400).json({ error: "\xC7evrilecek metin blo\u011Fu bulunamad\u0131." });
      return;
    }
    const batch = await routedTranslateBatch(items, targetLang, "auto", style, apiConfig);
    res.json({
      detectedLangName: getLangNameTr(batch.detectedLangCode || "auto"),
      translations: items.map(
        (orig, idx) => batch.translations[idx] && batch.translations[idx].trim() ? batch.translations[idx] : orig
      ),
      engine: batch.engine
    });
  } catch (err) {
    const info = getRouteError(err);
    res.status(info.status).json({ error: info.message });
  }
});
app.post("/api/gemini/dictionary", async (req, res) => {
  try {
    const word = sanitizeString(req.body?.word, 120);
    const targetLang = sanitizeString(req.body?.targetLang || "tr", 16);
    const apiConfig = extractRuntimeConfig(req);
    if (!word) {
      res.status(400).json({ error: "Sorgulanacak kelime bo\u015F olamaz." });
      return;
    }
    const result = await routedTranslateOne(word, "auto", targetLang, "dogal", true, apiConfig);
    const defs = [result.translatedText, ...result.alternatives].map((s) => s.trim()).filter(Boolean).filter((s, idx, arr) => arr.indexOf(s) === idx);
    res.json({
      word,
      detectedLangName: getLangNameTr(result.detectedLangCode || "auto"),
      pronunciation: "",
      partOfSpeech: "",
      meanings: defs.map((def) => ({ definition: def })),
      synonyms: result.alternatives.slice(0, 6),
      antonyms: [],
      idioms: [],
      usageNote: `${result.engine} \xFCzerinden h\u0131zl\u0131 \xE7eviri ve alternatif anlamlar getirildi.`,
      engine: result.engine
    });
  } catch (err) {
    const info = getRouteError(err);
    res.status(info.status).json({ error: info.message });
  }
});
function sanitizeExportFilename(rawName, fallback) {
  const base = import_path.default.basename(String(rawName || fallback));
  const cleaned = base.replace(/[<>:"/\\|?*\u0000-\u001F]/g, "_").replace(/\.+$/g, "").trim();
  if (!cleaned || cleaned === "." || cleaned === "..") return fallback;
  return cleaned.slice(0, 180);
}
app.post("/api/batch/save-folder", (req, res) => {
  try {
    const createSubfolder = req.body?.createSubfolder !== false;
    const rawFolder = sanitizeString(req.body?.folderName || `toplu-ceviri-${Date.now()}`, 80).replace(/[<>:"/\\|?*\u0000-\u001F]/g, "_").replace(/\.+$/g, "").trim();
    const folderName = rawFolder || `toplu-ceviri-${Date.now()}`;
    const targetDir = createSubfolder ? import_path.default.resolve(EXPORTS_DIR, folderName) : EXPORTS_DIR;
    if (createSubfolder && !targetDir.startsWith(EXPORTS_DIR + import_path.default.sep)) {
      res.status(400).json({ error: "Ge\xE7ersiz klas\xF6r ad\u0131." });
      return;
    }
    const files = Array.isArray(req.body?.files) ? req.body.files : [];
    if (files.length === 0) {
      res.status(400).json({ error: "Kaydedilecek dosya bulunamad\u0131." });
      return;
    }
    import_fs.default.mkdirSync(targetDir, { recursive: true });
    let savedCount = 0;
    for (const item of files.slice(0, 1e3)) {
      const safeName = sanitizeExportFilename(item?.filename, `gorsel_${savedCount + 1}.png`);
      const fullPath = import_path.default.resolve(targetDir, safeName);
      if (!fullPath.startsWith(targetDir + import_path.default.sep)) continue;
      const dataUrl = String(item?.dataUrl || "");
      const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
      if (match) {
        import_fs.default.writeFileSync(fullPath, Buffer.from(match[2], "base64"));
        savedCount++;
      } else if (typeof item?.textContent === "string") {
        import_fs.default.writeFileSync(fullPath, item.textContent, "utf8");
        savedCount++;
      }
    }
    res.json({
      ok: true,
      savedCount,
      folderPath: targetDir,
      folderName: createSubfolder ? folderName : import_path.default.basename(targetDir)
    });
  } catch (err) {
    const info = getRouteError(err);
    res.status(info.status).json({ error: info.message });
  }
});
app.get("/api/extension/files", (_req, res) => {
  const files = EXTENSION_FILES.map((name) => {
    const full = import_path.default.resolve(EXT_DIR, name);
    const exists = full.startsWith(EXT_DIR + import_path.default.sep) && import_fs.default.existsSync(full);
    const size = exists ? import_fs.default.statSync(full).size : 0;
    const isBinary = name.endsWith(".png");
    return { name, size, exists, isBinary };
  }).filter((f) => f.exists);
  res.json({ files });
});
app.get("/api/extension/file", (req, res) => {
  const requested = String(req.query.name || "");
  if (!EXTENSION_FILES.includes(requested) || requested.endsWith(".png")) {
    res.status(404).json({ error: "Dosya bulunamad\u0131." });
    return;
  }
  const full = import_path.default.resolve(EXT_DIR, requested);
  if (!full.startsWith(EXT_DIR + import_path.default.sep) || !import_fs.default.existsSync(full)) {
    res.status(404).json({ error: "Dosya eri\u015Filemiyor." });
    return;
  }
  const content = import_fs.default.readFileSync(full, "utf8");
  res.json({ name: requested, content });
});
app.get("/api/extension/download", (req, res) => {
  const target = req.query.target === "chrome" ? "chrome" : "firefox";
  const zipName = target === "chrome" ? "lingua-ai-chrome.zip" : "lingua-ai-firefox.zip";
  res.setHeader("Content-Type", "application/zip");
  res.setHeader("Content-Disposition", `attachment; filename="${zipName}"`);
  const archive = new import_archiver.ZipArchive({ zlib: { level: 9 } });
  archive.on("error", (err) => {
    if (!res.headersSent) {
      res.status(500).json({ error: "ZIP olu\u015Fturulamad\u0131: " + err.message });
    } else {
      res.end();
    }
  });
  archive.pipe(res);
  for (const relName of EXTENSION_FILES) {
    if (relName === "manifest.chrome.json") continue;
    if (target === "chrome" && relName === "manifest.json") {
      const chromeManifestPath = import_path.default.resolve(EXT_DIR, "manifest.chrome.json");
      if (import_fs.default.existsSync(chromeManifestPath)) {
        archive.file(chromeManifestPath, { name: "manifest.json" });
      }
      continue;
    }
    const full = import_path.default.resolve(EXT_DIR, relName);
    if (full.startsWith(EXT_DIR + import_path.default.sep) && import_fs.default.existsSync(full)) {
      archive.file(full, { name: relName });
    }
  }
  archive.finalize();
});
app.get("/api/desktop/download", (_req, res) => {
  const zipName = "lingua-ai-windows-desktop.zip";
  res.setHeader("Content-Type", "application/zip");
  res.setHeader("Content-Disposition", `attachment; filename="${zipName}"`);
  const archive = new import_archiver.ZipArchive({ zlib: { level: 6 } });
  archive.on("error", (err) => {
    if (!res.headersSent) {
      res.status(500).json({ error: "Windows paketi olu\u015Fturulamad\u0131: " + err.message });
    } else {
      res.end();
    }
  });
  archive.pipe(res);
  const singleFiles = [
    "package.json",
    "package-lock.json",
    "pnpm-workspace.yaml",
    "tsconfig.base.json",
    "firebase-applet-config.json",
    "electron-builder.json",
    "index.html",
    "vite.config.ts",
    "tsconfig.json",
    "server.ts",
    "libre-translate.ts",
    "server-providers.ts",
    "metadata.json",
    ".env.example",
    ".gitignore",
    ".github/workflows/build-windows.yml"
  ];
  for (const rel of singleFiles) {
    const full = import_path.default.resolve(ROOT_DIR, rel);
    if (full.startsWith(ROOT_DIR + import_path.default.sep) && import_fs.default.existsSync(full) && import_fs.default.statSync(full).isFile()) {
      archive.file(full, { name: rel });
    }
  }
  const isSkippedEntry = (entry) => {
    if (!entry || !entry.name) return true;
    const normalized = entry.name.replace(/\\/g, "/");
    return normalized.includes("node_modules/") || normalized.includes(".git/") || normalized.includes("assets/aistudio/") || normalized.startsWith(".env") || normalized.endsWith(".env");
  };
  const dirs = ["electron", "src", "packages", "server", "apps", "extension", "public"];
  for (const dirName of dirs) {
    const fullDir = import_path.default.resolve(ROOT_DIR, dirName);
    if (fullDir.startsWith(ROOT_DIR + import_path.default.sep) && import_fs.default.existsSync(fullDir)) {
      archive.directory(fullDir, dirName, (entry) => isSkippedEntry(entry) ? false : entry);
    }
  }
  for (const builtDir of ["dist", "dist-server"]) {
    const fullBuilt = import_path.default.resolve(ROOT_DIR, builtDir);
    if (fullBuilt.startsWith(ROOT_DIR + import_path.default.sep) && import_fs.default.existsSync(fullBuilt)) {
      archive.directory(fullBuilt, builtDir, (entry) => isSkippedEntry(entry) ? false : entry);
    }
  }
  const rootStartBat = [
    "@echo off",
    "chcp 65001 >nul",
    'cd /d "%~dp0"',
    'if not exist "electron\\LINGUA-AI-Baslat.bat" (',
    '  echo [HATA] Lutfen once ZIP dosyasina sag tiklayip "Tumunu Ayikla" diyerek bir klasore cikarin!',
    "  pause",
    "  exit /b 1",
    ")",
    'call "electron\\LINGUA-AI-Baslat.bat"',
    ""
  ].join("\r\n");
  const rootExeBat = [
    "@echo off",
    "chcp 65001 >nul",
    'cd /d "%~dp0"',
    'if not exist "electron\\LINGUA-AI-EXE-Olustur.bat" (',
    '  echo [HATA] Lutfen once ZIP dosyasina sag tiklayip "Tumunu Ayikla" diyerek bir klasore cikarin!',
    "  pause",
    "  exit /b 1",
    ")",
    'call "electron\\LINGUA-AI-EXE-Olustur.bat"',
    ""
  ].join("\r\n");
  const quickGuide = [
    "LINGUA AI \u2014 WINDOWS HIZLI KURULUM REHBERI",
    "==========================================",
    "",
    "ONEMLI: Dosyalari ZIP penceresinin ICINDE cift tiklamayin!",
    "",
    'ADIM 1: Indirdiginiz ZIP dosyasina sag tiklayin -> "Tumunu Ayikla..." (Extract All) secin',
    "        ve ornegin Masaustu\\LINGUA-AI klasorune cikarin.",
    "",
    "ADIM 2: Bilgisayarinizda Node.js LTS kurulu olsun (ucretsiz):",
    "        https://nodejs.org",
    "",
    "ADIM 3: Cikardiginiz klasordeki su dosyalardan birine cift tiklayin:",
    "        - BASLAT-LINGUA-AI.bat  -> Hemen uygulama penceresinde acar (kurulumsuz .exe gerekmez)",
    "        - EXE-OLUSTUR.bat       -> release\\ klasorunde gercek Windows .exe kurulum dosyasi uretir",
    "",
    "IPUCU (ZIP OLMADAN EN KOLAY YOL):",
    "Microsoft Edge veya Google Chrome ile LINGUA AI web adresini acin,",
    'adres cubugunun sagindaki "Uygulama olarak yukle" simgesine tiklayin.',
    "Bu yontem Node.js veya ZIP gerektirmez.",
    "",
    "TARAYICI EKLENTISI KURULUMU:",
    "Chrome / Edge: chrome://extensions (veya edge://extensions) -> Gelistirici modunu ac",
    '               -> "Paketlenmemis oge yukle" -> cikardiginiz "extension" klasorunu secin.',
    'Firefox:       about:debugging#/runtime/this-firefox -> "Gecici Eklenti Yukle"',
    "               -> extension\\manifest.json dosyasini secin.",
    ""
  ].join("\r\n");
  archive.append(rootStartBat, { name: "BASLAT-LINGUA-AI.bat" });
  archive.append(rootExeBat, { name: "EXE-OLUSTUR.bat" });
  archive.append(quickGuide, { name: "KURULUM-REHBERI.txt" });
  archive.finalize();
});
async function startServer() {
  const isProd = process.env.NODE_ENV === "production" || import_fs.default.existsSync(import_path.default.resolve(ROOT_DIR, "dist/index.html")) && process.env.DISABLE_HMR === void 0 && process.argv.includes("--prod");
  if (!isProd && process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false
      },
      appType: "spa"
    });
    app.get("/@vite/client", (_req, res) => {
      res.type("application/javascript").send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay {}
`);
    });
    app.use(vite.middlewares);
  } else {
    const distDir = import_path.default.resolve(ROOT_DIR, "dist");
    app.use(import_express2.default.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(import_path.default.resolve(distDir, "index.html"));
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`LINGUA AI server listening on http://localhost:${PORT}`);
  });
}
startServer().catch((err) => {
  console.error("Server boot error:", err);
  process.exit(1);
});
