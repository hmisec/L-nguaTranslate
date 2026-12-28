var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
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
var import_express = __toESM(require("express"), 1);
var import_fs = __toESM(require("fs"), 1);
var import_path = __toESM(require("path"), 1);
var import_archiver = require("archiver");
var import_genai2 = require("@google/genai");
var import_tesseract = require("tesseract.js");

// server-providers.ts
var import_genai = require("@google/genai");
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
function normalizeAllCapsForTranslation(text) {
  const s = String(text || "").trim();
  const letters = s.match(/[A-Za-z\u00C0-\u024F\u0400-\u04FF]/g);
  if (!letters || letters.length < 4) return s;
  const upperCount = letters.filter((ch) => ch === ch.toUpperCase() && ch !== ch.toLowerCase()).length;
  if (upperCount / letters.length < 0.85) return s;
  const lower = s.toLowerCase();
  return lower.replace(
    /(^|[.!?]\s+)([a-z\u00e0-\u024f\u0430-\u044f])/g,
    (_, pre, ch) => pre + ch.toUpperCase()
  );
}
function polishTranslatedText(text, targetLang) {
  let s = String(text || "").replace(/\s+/g, " ").replace(/\s+([.,!?;:…])/g, "$1").replace(/\.{3,}/g, "\u2026").replace(/([.,!?;:])([^\s.,!?;:…)"'\]\d])/g, "$1 $2").trim();
  if (!s) return s;
  const isTr = String(targetLang || "").toLowerCase().startsWith("tr");
  const up = (ch) => isTr ? ch.toLocaleUpperCase("tr-TR") : ch.toUpperCase();
  s = s.replace(/(^|[.!?…]\s+)([a-zçğıöşü\u00e0-\u024f\u0430-\u044f])/gu, (_, pre, ch) => pre + up(ch));
  return s;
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
var GEMINI_TEXT_MODEL = "gemini-2.5-flash";
var GEMINI_FALLBACK_MODEL = "gemini-helium";
async function geminiTranslateBatch(items, targetLang, sourceLang, style, apiKey) {
  const client = new import_genai.GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } }
  });
  const tgtLabel = getLangNameTr(targetLang);
  const srcLabel = sourceLang && sourceLang !== "auto" ? getLangNameTr(sourceLang) : "otomatik alg\u0131lanan dil";
  const prompt = `A\u015Fa\u011F\u0131daki JSON dizisindeki her metni ${srcLabel} dilinden ${tgtLabel} diline \xE7evir (\xFCslup: ${style || "do\u011Fal"}).
\xC7izgi roman/diyalog ifadelerini do\u011Fal ve deyimlerine uygun \xE7evir; a\xE7\u0131klama ekleme.
Sadece \u015Fu JSON format\u0131nda yan\u0131t ver:
{"detectedLangCode":"en","translations":["\xE7eviri 1"]}

Girdi:
${JSON.stringify(items.map(normalizeAllCapsForTranslation))}`;
  let raw = "";
  try {
    const resp = await client.models.generateContent({
      model: GEMINI_TEXT_MODEL,
      contents: prompt,
      config: {
        systemInstruction: "Profesyonel \xE7evirmensin. Yaln\u0131zca ge\xE7erli JSON d\xF6nd\xFCr.",
        responseMimeType: "application/json",
        temperature: 0.2
      }
    });
    raw = String(resp.text || "");
  } catch {
    const interaction = await client.interactions.create({
      model: GEMINI_FALLBACK_MODEL,
      system_instruction: "Profesyonel \xE7evirmensin. Yaln\u0131zca ge\xE7erli JSON d\xF6nd\xFCr.",
      input: prompt,
      store: false
    });
    raw = String(interaction.output_text || "");
  }
  const clean = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const parsed = JSON.parse(clean);
  if (!Array.isArray(parsed.translations) || parsed.translations.length !== items.length) {
    throw new Error("Gemini toplu \xE7eviri dizi uzunlu\u011Fu e\u015Fle\u015Fmedi.");
  }
  return {
    detectedLangCode: String(parsed.detectedLangCode || sourceLang || "auto").toLowerCase(),
    translations: parsed.translations.map((t) => polishTranslatedText(String(t || ""), targetLang))
  };
}
async function geminiVisionOcrTranslate(base64Data, mimeType, targetLang, style, apiKey) {
  const client = new import_genai.GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } }
  });
  const tgtLabel = getLangNameTr(targetLang);
  const prompt = `Bu g\xF6rseldeki t\xFCm metin bloklar\u0131n\u0131, konu\u015Fma balonlar\u0131n\u0131, tabelalar\u0131 veya etiketleri tespit et ve ${tgtLabel} diline (\xFCslup: ${style || "do\u011Fal"}) \xE7evir.
Her metin b\xF6lgesi i\xE7in 0-1000 \xF6l\xE7e\u011Finde [ymin, xmin, ymax, xmax] koordinatlar\u0131n\u0131, arka plan rengini (#hex), yaz\u0131 rengini (#hex) ve konu\u015Fma balonu olup olmad\u0131\u011F\u0131n\u0131 (isBubble) d\xF6nd\xFCr.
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
  const resp = await client.models.generateContent({
    model: GEMINI_TEXT_MODEL,
    contents: [
      {
        role: "user",
        parts: [
          { inlineData: { data: base64Data, mimeType } },
          { text: prompt }
        ]
      }
    ],
    config: {
      responseMimeType: "application/json",
      temperature: 0.15
    }
  });
  const clean = String(resp.text || "").replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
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
async function googleFreeTranslateOne(text, targetLang, sourceLang = "auto") {
  const sl = mapGoogleFreeLang(sourceLang);
  const tl = mapGoogleFreeLang(targetLang);
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&dt=t&dt=at&q=${encodeURIComponent(normalizeAllCapsForTranslation(text))}`;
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
      translatedText: polishTranslatedText(translated || text, targetLang),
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

// server.ts
import_dotenv.default.config();
var PORT = Number(process.env.PORT) || 3e3;
var ROOT_DIR = process.env.LINGUA_ROOT_DIR ? import_path.default.resolve(process.env.LINGUA_ROOT_DIR) : process.cwd();
var EXT_DIR = import_path.default.resolve(ROOT_DIR, "extension");
var EXPORTS_DIR = process.env.LINGUA_EXPORTS_DIR ? import_path.default.resolve(process.env.LINGUA_EXPORTS_DIR) : import_path.default.resolve(ROOT_DIR, "exports");
var GEMINI_FALLBACK_MODEL2 = "gemini-helium";
var DEFAULT_LIBRE_URL = "https://libretranslate.com";
var LIBRE_TIMEOUT_MS = 2e4;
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
  "service-worker.js",
  "background.js",
  "content.js",
  "content.css",
  "gemini-service.js",
  "translation.js",
  "image-translation.js",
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
  const rawUrl = String(apiConfig?.libreUrl || process.env.LIBRETRANSLATE_URL || DEFAULT_LIBRE_URL).trim();
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("LIBRETRANSLATE_URL ge\xE7erli bir http/https adresi de\u011Fil.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("LIBRETRANSLATE_URL yaln\u0131zca http veya https protokol\xFCn\xFC destekler.");
  }
  const cleanPath = parsed.pathname.replace(/\/+$/, "");
  const baseUrl = `${parsed.origin}${cleanPath}`;
  const apiKey = String(apiConfig?.libreKey || process.env.LIBRETRANSLATE_API_KEY || "").trim();
  return { baseUrl, apiKey };
}
var LibreApiError = class extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
};
function sanitizeString(value, maxLen) {
  return String(value ?? "").trim().slice(0, maxLen);
}
function mapLibreError(status, rawMessage) {
  if (/api key|portal\.libretranslate/i.test(rawMessage) || status === 403) {
    return new LibreApiError(
      403,
      "LibreTranslate API anahtar\u0131 gerekiyor. Ayarlar > Secrets panelinden LIBRETRANSLATE_API_KEY ekleyin veya anahtars\u0131z \xE7al\u0131\u015Fan yerel sunucunuzu LIBRETRANSLATE_URL (\xF6r. http://127.0.0.1:5000) olarak tan\u0131mlay\u0131n."
    );
  }
  if (status === 429) {
    return new LibreApiError(429, "LibreTranslate h\u0131z s\u0131n\u0131r\u0131 a\u015F\u0131ld\u0131 (429). Birka\xE7 saniye sonra tekrar deneyin.");
  }
  if (status === 404) {
    return new LibreApiError(404, "LibreTranslate u\xE7 noktas\u0131 bulunamad\u0131 (404). LIBRETRANSLATE_URL adresini kontrol edin.");
  }
  if (status >= 500) {
    return new LibreApiError(502, `LibreTranslate sunucusunda ge\xE7ici bir hata olu\u015Ftu (${status}).`);
  }
  return new LibreApiError(status || 500, rawMessage ? `LibreTranslate Hatas\u0131: ${rawMessage}` : `\xC7eviri iste\u011Fi ba\u015Far\u0131s\u0131z oldu (${status}).`);
}
async function libreFetchJson(endpoint, payload, retries = 2, apiConfig) {
  const { baseUrl, apiKey } = getLibreConfig(apiConfig);
  const url = `${baseUrl}${endpoint}`;
  const body = apiKey ? { ...payload, api_key: apiKey } : payload;
  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), LIBRE_TIMEOUT_MS);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal
      });
      clearTimeout(timer);
      let data = {};
      const text = await response.text();
      if (text) {
        try {
          data = JSON.parse(text);
        } catch {
          data = { error: text.slice(0, 240) };
        }
      }
      if (response.ok) return data;
      const serverMsg = String(data.error || data.message || "");
      if ((response.status === 429 || response.status >= 500) && attempt < retries) {
        await new Promise((r) => setTimeout(r, 450 * (attempt + 1)));
        continue;
      }
      throw mapLibreError(response.status, serverMsg);
    } catch (err) {
      clearTimeout(timer);
      if (err instanceof LibreApiError) throw err;
      const isAbort = err instanceof Error && err.name === "AbortError";
      if (attempt < retries) {
        lastErr = err;
        await new Promise((r) => setTimeout(r, 450 * (attempt + 1)));
        continue;
      }
      if (isAbort) {
        throw new LibreApiError(504, "LibreTranslate iste\u011Fi zaman a\u015F\u0131m\u0131na u\u011Frad\u0131.");
      }
      const msg = err instanceof Error ? err.message : String(err);
      throw new LibreApiError(502, `LibreTranslate sunucusuna ba\u011Flan\u0131lamad\u0131. LIBRETRANSLATE_URL ayar\u0131n\u0131 kontrol edin. (${msg})`);
    }
  }
  throw lastErr instanceof Error ? lastErr : new LibreApiError(500, "LibreTranslate iste\u011Fi ba\u015Far\u0131s\u0131z.");
}
async function libreTranslateOne(text, sourceLang = "auto", targetLang = "tr", alternatives = 0, apiConfig) {
  const cleanText = String(text || "").trim();
  const src = normalizeLibreLang(sourceLang);
  const tgt = normalizeLibreLang(targetLang);
  if (!cleanText) return { translatedText: "", detectedLangCode: src, alternatives: [] };
  const cacheKey = `${src}|${tgt}|${alternatives}|${cleanText}`;
  const cached = cacheGet(cacheKey);
  if (cached) return cached;
  const payload = {
    q: normalizeAllCapsForTranslation(cleanText),
    source: src,
    target: tgt,
    format: "text"
  };
  if (alternatives > 0) payload.alternatives = alternatives;
  const data = await libreFetchJson("/translate", payload, 2, apiConfig);
  const detectedObj = data.detectedLanguage;
  const detectedLangCode = String(detectedObj?.language || (src === "auto" ? "auto" : src));
  const translatedText = polishTranslatedText(String(data.translatedText || ""), tgt);
  const alts = Array.isArray(data.alternatives) ? data.alternatives.map((a) => polishTranslatedText(String(a || "").trim(), tgt)).filter(Boolean) : [];
  const result = { translatedText, detectedLangCode, alternatives: alts };
  cacheSet(cacheKey, result);
  return result;
}
async function libreTranslateBatch(items, targetLang = "tr", sourceLang = "auto", apiConfig) {
  const src = normalizeLibreLang(sourceLang);
  const tgt = normalizeLibreLang(targetLang);
  const results = new Array(items.length).fill("");
  const uniqueMap = /* @__PURE__ */ new Map();
  let detectedLangCode = src === "auto" ? "auto" : src;
  items.forEach((raw, idx) => {
    const clean = String(raw || "").trim();
    if (!clean) {
      results[idx] = "";
      return;
    }
    const cached = cacheGet(`${src}|${tgt}|0|${clean}`);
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
  if (uniqueTexts.length === 0) return { translations: results, detectedLangCode };
  try {
    const data = await libreFetchJson(
      "/translate",
      {
        q: uniqueTexts.map(normalizeAllCapsForTranslation),
        source: src,
        target: tgt,
        format: "text"
      },
      2,
      apiConfig
    );
    const outArr = Array.isArray(data.translatedText) ? data.translatedText : null;
    if (!outArr || outArr.length !== uniqueTexts.length) {
      throw new Error("Batch yan\u0131t dizisi e\u015Fle\u015Fmedi");
    }
    const detectedObj = data.detectedLanguage;
    if (Array.isArray(detectedObj) && detectedObj[0]?.language) {
      detectedLangCode = String(detectedObj[0].language);
    } else if (detectedObj && !Array.isArray(detectedObj) && detectedObj.language) {
      detectedLangCode = String(detectedObj.language);
    }
    uniqueTexts.forEach((orig, uIdx) => {
      const tr = polishTranslatedText(String(outArr[uIdx] ?? orig), tgt);
      cacheSet(`${src}|${tgt}|0|${orig}`, { translatedText: tr, detectedLangCode, alternatives: [] });
      for (const targetIdx of uniqueMap.get(orig) || []) {
        results[targetIdx] = tr;
      }
    });
    return { translations: results, detectedLangCode };
  } catch (batchErr) {
    if (batchErr instanceof LibreApiError && (batchErr.status === 403 || batchErr.status === 404)) {
      throw batchErr;
    }
    const concurrency = 4;
    let cursor = 0;
    const worker = async () => {
      while (cursor < uniqueTexts.length) {
        const current = cursor++;
        const orig = uniqueTexts[current];
        const single = await libreTranslateOne(orig, src, tgt, 0, apiConfig);
        if (detectedLangCode === "auto" && single.detectedLangCode && single.detectedLangCode !== "auto") {
          detectedLangCode = single.detectedLangCode;
        }
        for (const targetIdx of uniqueMap.get(orig) || []) {
          results[targetIdx] = single.translatedText || orig;
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, uniqueTexts.length) }, () => worker()));
    return { translations: results, detectedLangCode };
  }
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
  "deepl",
  "openai",
  "gemini",
  "azure",
  "google_cloud",
  "google_free",
  "lingva",
  "mymemory",
  "libretranslate"
];
async function routedTranslateBatch(items, targetLang = "tr", sourceLang = "auto", style = "dogal", apiConfig) {
  const src = normalizeLibreLang(sourceLang);
  const tgt = normalizeLibreLang(targetLang);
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
  const preferred = String(apiConfig?.preferredEngine || "").trim();
  if (preferred && preferred !== "auto" && DEFAULT_ENGINE_ORDER.includes(preferred)) {
    order = [preferred, ...order.filter((p) => p !== preferred)];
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
          const res = await geminiTranslateBatch(uniqueTexts, targetLang, src, style, key);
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
function chunkTextForMyMemory(text, maxBytes = 440) {
  const clean = String(text || "").trim();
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
async function routedTranslateOne(text, sourceLang = "auto", targetLang = "tr", style = "dogal", detailed = false, apiConfig) {
  const routed = await routedTranslateBatch([text], targetLang, sourceLang, style, apiConfig);
  let alternatives = [];
  if (detailed) {
    try {
      const g = await googleFreeTranslateOne(text, targetLang, sourceLang);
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
function splitSentences(text) {
  const matches = String(text || "").match(/[^.!?\n]+[.!?]+|[^.!?\n]+/g);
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
async function runLocalOcr(imageBuffer, imgW = 0, ocrLang = "eng") {
  const job = ocrQueue.then(async () => {
    const worker = await getOcrWorker(ocrLang);
    const { data } = await worker.recognize(imageBuffer, {}, { blocks: true, text: true });
    const lines = [];
    if (Array.isArray(data.blocks)) {
      for (const block of data.blocks) {
        for (const para of block.paragraphs || []) {
          for (const line of para.lines || []) {
            if (!line.bbox || line.bbox.x1 <= line.bbox.x0 || line.bbox.y1 <= line.bbox.y0) continue;
            const rawWords = Array.isArray(line.words) ? line.words : [];
            const goodWords = rawWords.filter((w) => {
              const stripped = String(w.text || "").trim().replace(OCR_EDGE_GARBAGE_RE, "");
              if (!stripped || Number(w.confidence || 0) < 42) return false;
              const letters = countOcrLetters(stripped);
              const digits = (stripped.match(/[0-9]/g) || []).length;
              if (letters === 0 && digits === 0) return false;
              if ((letters + digits) / stripped.length < 0.6) return false;
              if (stripped.length === 1 && !/^[aAiIoO0-9]$/.test(stripped)) return false;
              return true;
            });
            if (rawWords.length > 0 && goodWords.length === 0) continue;
            const text = goodWords.length > 0 ? goodWords.map((w) => String(w.text || "").trim().replace(OCR_EDGE_GARBAGE_RE, "")).filter(Boolean).join(" ") : String(line.text || "").replace(/\s+/g, " ").trim().replace(OCR_EDGE_GARBAGE_RE, "");
            const conf = goodWords.length > 0 ? goodWords.reduce((sum, w) => sum + Number(w.confidence || 0), 0) / goodWords.length : Number(line.confidence || 0);
            const x0 = goodWords.length > 0 ? Math.min(...goodWords.map((w) => w.bbox.x0)) : line.bbox.x0;
            const y0 = goodWords.length > 0 ? Math.min(...goodWords.map((w) => w.bbox.y0)) : line.bbox.y0;
            const x1 = goodWords.length > 0 ? Math.max(...goodWords.map((w) => w.bbox.x1)) : line.bbox.x1;
            const y1 = goodWords.length > 0 ? Math.max(...goodWords.map((w) => w.bbox.y1)) : line.bbox.y1;
            if (!text || conf < 58) continue;
            const rawNonWs = String(line.text || "").replace(/\s+/g, "").length;
            if (rawNonWs > 0 && rawWords.length === 0 && countOcrLetters(line.text || "") / rawNonWs < 0.5) continue;
            const nonWs = text.replace(/\s+/g, "").length;
            if (nonWs === 0 || countOcrLetters(text) / nonWs < 0.62) continue;
            const tokens = text.split(" ").filter(Boolean);
            if (!tokens.some((t) => countOcrLetters(t) >= 2)) continue;
            if (tokens.length === 1 && nonWs <= 2 && conf < 82) continue;
            const singleCharCount = tokens.filter((t) => t.replace(/[^a-zA-Z0-9]/g, "").length <= 1).length;
            if (tokens.length >= 3 && singleCharCount / tokens.length > 0.5) continue;
            if (imgW > 0 && text.length <= 6 && x1 - x0 > imgW * 0.42) continue;
            lines.push({ text, x0, y0, x1, y1, confidence: conf });
          }
        }
      }
    }
    return { lines, fullText: lines.map((l) => l.text).join("\n") };
  });
  ocrQueue = job.catch(() => {
  });
  return job;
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
var app = (0, import_express.default)();
app.use(import_express.default.json({ limit: "32mb" }));
app.get("/api/health", (_req, res) => {
  let libreUrl = DEFAULT_LIBRE_URL;
  let libreKeyConfigured = false;
  try {
    const cfg = getLibreConfig();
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
    engine: "multi-fallback",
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
app.post("/api/gemini/translate", async (req, res) => {
  try {
    const text = sanitizeString(req.body?.text, 12e3);
    const sourceLang = sanitizeString(req.body?.sourceLang || "auto", 16);
    const targetLang = sanitizeString(req.body?.targetLang || "tr", 16);
    const style = sanitizeString(req.body?.style || "dogal", 20);
    const detailed = req.body?.detailed !== false;
    const apiConfig = extractRuntimeConfig(req);
    if (!text) {
      res.status(400).json({ error: "\xC7evrilecek metin bo\u015F olamaz." });
      return;
    }
    const result = await routedTranslateOne(text, sourceLang, targetLang, style, detailed, apiConfig);
    let sentences = [];
    if (detailed) {
      const parts = splitSentences(text);
      if (parts.length > 1) {
        try {
          const batch = await routedTranslateBatch(parts, targetLang, result.detectedLangCode || sourceLang, style, apiConfig);
          sentences = parts.map((orig, i) => ({
            original: orig,
            translated: batch.translations[i] || orig
          }));
        } catch {
          sentences = [{ original: text, translated: result.translatedText }];
        }
      } else {
        sentences = [{ original: text, translated: result.translatedText }];
      }
    }
    res.json({
      sourceText: text,
      sourceLang: result.detectedLangCode || sourceLang,
      detectedLangName: getLangNameTr(result.detectedLangCode || sourceLang),
      targetLang,
      style,
      translation: result.translatedText,
      alternatives: result.alternatives,
      sentences,
      grammarNotes: "",
      difficultWords: [],
      idioms: [],
      examples: [],
      engine: result.engine
    });
  } catch (err) {
    const info = getRouteError(err);
    res.status(info.status).json({ error: info.message });
  }
});
app.post("/api/gemini/tool", async (req, res) => {
  try {
    const text = sanitizeString(req.body?.text, 12e3);
    const tool = sanitizeString(req.body?.tool || "summarize", 24);
    const targetLang = sanitizeString(req.body?.targetLang || "tr", 16);
    const apiConfig = extractRuntimeConfig(req);
    if (!text) {
      res.status(400).json({ error: "Analiz edilecek metin bo\u015F olamaz." });
      return;
    }
    if (tool === "summarize" || tool === "simplify") {
      const parts = splitSentences(text);
      const picked = tool === "summarize" ? parts.slice(0, Math.min(4, Math.max(2, parts.length))) : parts;
      const sourceText = picked.length > 0 ? picked.join("\n") : text;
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
${text}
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
        const vision = await geminiVisionOcrTranslate(base64Data, mimeType, targetLang, style, gKeys[0]);
        if (vision.blocks.length > 0) {
          res.json({
            detectedLangCode: vision.detectedLangCode,
            detectedLangName: getLangNameTr(vision.detectedLangCode),
            extractedText: vision.extractedText,
            translatedText: vision.translatedText,
            blocks: vision.blocks,
            engine: "gemini-vision"
          });
          return;
        }
      } catch {
      }
    }
    const imageBuffer = Buffer.from(base64Data, "base64");
    const dims = getImageDimensions(imageBuffer);
    const { lines, fullText } = await runLocalOcr(imageBuffer, dims.width, ocrLang);
    if (lines.length === 0 && !fullText) {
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
    const clustered = clusterOcrLines(lines, dims.width, dims.height);
    const originals = clustered.length > 0 ? clustered.map((b) => b.original) : [fullText];
    const batch = await routedTranslateBatch(originals, targetLang, "auto", style, apiConfig);
    const blocks = clustered.map((b, i) => ({
      ...b,
      translated: batch.translations[i] || b.original
    }));
    const detectedLangCode = batch.detectedLangCode || "auto";
    res.json({
      detectedLangCode,
      detectedLangName: getLangNameTr(detectedLangCode),
      extractedText: originals.filter(Boolean).join("\n"),
      translatedText: batch.translations.filter(Boolean).join("\n"),
      blocks,
      engine: `tesseract.js(${ocrLang})+${batch.engine}`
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
app.post("/api/batch/save-folder", (req, res) => {
  try {
    const rawFolder = sanitizeString(req.body?.folderName || `toplu-ceviri-${Date.now()}`, 80).replace(/[^a-zA-Z0-9_\-\u00C0-\u024F\u011E\u011F\u0130\u0131\u015E\u015F\u00DC\u00FC\u00D6\u00F6\u00C7\u00E7]/g, "_");
    const folderName = rawFolder || `toplu-ceviri-${Date.now()}`;
    const targetDir = import_path.default.resolve(EXPORTS_DIR, folderName);
    if (!targetDir.startsWith(EXPORTS_DIR + import_path.default.sep)) {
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
    for (const item of files.slice(0, 250)) {
      const safeName = import_path.default.basename(String(item?.filename || `gorsel_${savedCount + 1}.png`)).replace(/[^a-zA-Z0-9._-]/g, "_");
      const dataUrl = String(item?.dataUrl || "");
      const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
      if (match) {
        import_fs.default.writeFileSync(import_path.default.join(targetDir, safeName), Buffer.from(match[2], "base64"));
        savedCount++;
      } else if (typeof item?.textContent === "string") {
        import_fs.default.writeFileSync(import_path.default.join(targetDir, safeName), item.textContent, "utf8");
        savedCount++;
      }
    }
    res.json({
      ok: true,
      savedCount,
      folderPath: targetDir,
      folderName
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
    "electron-builder.json",
    "index.html",
    "vite.config.ts",
    "tsconfig.json",
    "server.ts",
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
  const dirs = ["electron", "src", "extension", "public"];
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
    app.use(import_express.default.static(distDir));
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
