/**
 * LINGUA AI — Akıllı Çeviri Motoru (55+ Dil, Bağlam, Stil, Özet, Dilbilgisi, Sözlük)
 */
(function (root) {
  'use strict';

  const LANGUAGES = [
    { code: 'auto', name: 'Otomatik Algıla', native: 'Auto' },
    { code: 'tr', name: 'Türkçe', native: 'Türkçe' },
    { code: 'en', name: 'İngilizce', native: 'English' },
    { code: 'de', name: 'Almanca', native: 'Deutsch' },
    { code: 'fr', name: 'Fransızca', native: 'Français' },
    { code: 'es', name: 'İspanyolca', native: 'Español' },
    { code: 'it', name: 'İtalyanca', native: 'Italiano' },
    { code: 'pt', name: 'Portekizce', native: 'Português' },
    { code: 'ru', name: 'Rusça', native: 'Русский' },
    { code: 'ar', name: 'Arapça', native: 'العربية' },
    { code: 'zh', name: 'Çince (Basitleştirilmiş)', native: '简体中文' },
    { code: 'zh-TW', name: 'Çince (Geleneksel)', native: '繁體中文' },
    { code: 'ja', name: 'Japonca', native: '日本語' },
    { code: 'ko', name: 'Korece', native: '한국어' },
    { code: 'nl', name: 'Hollandaca', native: 'Nederlands' },
    { code: 'pl', name: 'Lehçe', native: 'Polski' },
    { code: 'sv', name: 'İsveççe', native: 'Svenska' },
    { code: 'no', name: 'Norveççe', native: 'Norsk' },
    { code: 'da', name: 'Danca', native: 'Dansk' },
    { code: 'fi', name: 'Fince', native: 'Suomi' },
    { code: 'el', name: 'Yunanca', native: 'Ελληνικά' },
    { code: 'cs', name: 'Çekçe', native: 'Čeština' },
    { code: 'sk', name: 'Slovakça', native: 'Slovenčina' },
    { code: 'hu', name: 'Macarca', native: 'Magyar' },
    { code: 'ro', name: 'Romence', native: 'Română' },
    { code: 'bg', name: 'Bulgarca', native: 'Български' },
    { code: 'uk', name: 'Ukraynaca', native: 'Українська' },
    { code: 'hr', name: 'Hırvatça', native: 'Hrvatski' },
    { code: 'sr', name: 'Sırpça', native: 'Српски' },
    { code: 'sl', name: 'Slovence', native: 'Slovenščina' },
    { code: 'he', name: 'İbranice', native: 'עברית' },
    { code: 'fa', name: 'Farsça', native: 'فارسی' },
    { code: 'hi', name: 'Hintçe', native: 'हिन्दी' },
    { code: 'bn', name: 'Bengalce', native: 'বাংলা' },
    { code: 'ur', name: 'Urduca', native: 'اردو' },
    { code: 'th', name: 'Tayca', native: 'ไทย' },
    { code: 'vi', name: 'Vietnamca', native: 'Tiếng Việt' },
    { code: 'id', name: 'Endonezce', native: 'Bahasa Indonesia' },
    { code: 'ms', name: 'Malayca', native: 'Bahasa Melayu' },
    { code: 'tl', name: 'Tagalogca', native: 'Tagalog' },
    { code: 'az', name: 'Azerbaycanca', native: 'Azərbaycan' },
    { code: 'kk', name: 'Kazakça', native: 'Қазақша' },
    { code: 'uz', name: 'Özbekçe', native: 'Oʻzbekcha' },
    { code: 'tk', name: 'Türkmence', native: 'Türkmençe' },
    { code: 'ka', name: 'Gürcüce', native: 'ქართული' },
    { code: 'hy', name: 'Ermenice', native: 'Հայերեն' },
    { code: 'ku', name: 'Kürtçe', native: 'Kurdî' },
    { code: 'ca', name: 'Katalanca', native: 'Català' },
    { code: 'et', name: 'Estonca', native: 'Eesti' },
    { code: 'lv', name: 'Letonca', native: 'Latviešu' },
    { code: 'lt', name: 'Litvanca', native: 'Lietuvių' },
    { code: 'is', name: 'İzlandaca', native: 'Íslenska' },
    { code: 'ga', name: 'İrlandaca', native: 'Gaeilge' },
    { code: 'sw', name: 'Svahili', native: 'Kiswahili' },
    { code: 'af', name: 'Afrikaanca', native: 'Afrikaans' },
    { code: 'la', name: 'Latince', native: 'Latina' },
  ];

  const STYLES = {
    dogal: 'Doğal ve akıcı günlük anlatım',
    resmi: 'Resmi, kurumsal ve kibar üslup',
    gunluk: 'Samimi, rahat ve konuşma dili',
    akademik: 'Akademik, bilimsel ve terminolojik',
    teknik: 'Teknik, kesin ve yazılım/mühendislik odaklı',
  };

  function getLanguageName(code) {
    const found = LANGUAGES.find((l) => l.code === code);
    return found ? found.name : code;
  }

  async function translateText({ text, sourceLang = 'auto', targetLang = 'tr', style = 'dogal', detailed = true }) {
    const clean = String(text || '').trim();
    if (!clean) throw new Error('Çevrilecek metin boş olamaz.');

    let res;
    if (root.LinguaRouter && typeof root.LinguaRouter.translate === 'function') {
      res = await root.LinguaRouter.translate(clean, sourceLang, targetLang, style, detailed ? 3 : 0);
    } else {
      res = await root.LinguaLibre.translate(clean, sourceLang, targetLang, detailed ? 3 : 0);
      res.engine = 'libretranslate';
    }
    const detectedCode = res.detectedLangCode || sourceLang || 'auto';
    const detectedLangName =
      detectedCode === 'auto' ? 'Otomatik' : getLanguageName(detectedCode);

    // Cümle bazlı karşılaştırmayı hızlı ve kotasız yerel ayırıcıyla oluştur
    let sentences = [];
    if (detailed) {
      const origSentences = clean
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const tgtSentences = String(res.translatedText || '')
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter(Boolean);
      sentences = origSentences.slice(0, 12).map((orig, idx) => ({
        original: orig,
        translated: tgtSentences[idx] || res.translatedText || '',
      }));
    }

    return {
      sourceText: clean,
      sourceLang: detectedCode,
      detectedLangName,
      targetLang,
      style,
      translation: res.translatedText || '',
      alternatives: Array.isArray(res.alternatives) ? res.alternatives : [],
      sentences,
      grammarNotes: '',
      difficultWords: [],
      idioms: [],
      examples: [],
      engine: res.engine || 'libretranslate',
    };
  }

  async function translateBatch(items, targetLang = 'tr', sourceLang = 'auto', style = 'dogal') {
    if (!Array.isArray(items) || items.length === 0) return [];
    if (root.LinguaRouter && typeof root.LinguaRouter.translateBatch === 'function') {
      const res = await root.LinguaRouter.translateBatch(items, targetLang, sourceLang, style);
      return res.translations || [];
    }
    return root.LinguaLibre.translateBatch(items, targetLang, sourceLang);
  }

  async function runTextTool({ text, tool, targetLang = 'tr' }) {
    const clean = String(text || '').trim();
    if (!clean) throw new Error('Analiz edilecek metin boş olamaz.');

    // İsteğe bağlı Gemini anahtarı kayıtlıysa gelişmiş analiz yap, yoksa anlaşılır Türkçe uyarı ver
    const geminiCfg = root.LinguaGemini ? await root.LinguaGemini.getConfig() : null;
    if (!geminiCfg || !geminiCfg.apiKey) {
      if (tool === 'summarize' || tool === 'simplify') {
        const tr = await root.LinguaLibre.translate(clean, 'auto', targetLang, 0);
        const sents = String(tr.translatedText || '')
          .split(/(?<=[.!?])\s+/)
          .map((s) => s.trim())
          .filter(Boolean);
        return tool === 'summarize'
          ? sents.slice(0, 3).map((s) => '• ' + s).join('\n')
          : sents.join('\n\n');
      }
      throw new Error(
        'Dilbilgisi ve deyim analizi için isteğe bağlı Gemini API anahtarı gerekir. Standart çeviriler LibreTranslate üzerinden kotasız çalışır.'
      );
    }

    const tgtLabel = getLanguageName(targetLang);
    const instructions = {
      summarize: `Aşağıdaki metni ${tgtLabel} dilinde kısa, net ve madde işaretli biçimde özetle.`,
      simplify: `Aşağıdaki metni anlamını bozmadan çok daha sade ve anlaşılır bir dille (${tgtLabel}) yeniden yaz.`,
      grammar: `Aşağıdaki metindeki yazım ve dilbilgisi hatalarını tespit et. Türkçe olarak düzeltilmiş metni ve yapılan düzeltmeleri listele.`,
      idioms: `Aşağıdaki metindeki deyimleri, kalıplaşmış ifadeleri ve kültürel kullanımları Türkçe açıkla.`,
    };
    const prompt = `${instructions[tool] || instructions.summarize}\n\nMetin:\n"""\n${clean}\n"""`;
    return root.LinguaGemini.generate({
      systemInstruction: 'Sen LINGUA AI dil uzmanısın. Yanıtların düzenli, net ve Türkçe olmalı.',
      parts: [{ text: prompt }],
    });
  }

  async function lookupWord({ word, targetLang = 'tr' }) {
    const clean = String(word || '').trim();
    if (!clean) throw new Error('Aranacak kelime boş olamaz.');
    const res =
      root.LinguaRouter && typeof root.LinguaRouter.translate === 'function'
        ? await root.LinguaRouter.translate(clean, 'auto', targetLang, 'dogal', 4)
        : await root.LinguaLibre.translate(clean, 'auto', targetLang, 4);
    const detectedLangName =
      res.detectedLangCode && res.detectedLangCode !== 'auto'
        ? getLanguageName(res.detectedLangCode)
        : 'Otomatik';

    return {
      word: clean,
      detectedLangName,
      pronunciation: '',
      partOfSpeech: '',
      meanings: [
        {
          definition: res.translatedText || '',
          example: '',
          exampleTranslation: '',
        },
        ...(res.alternatives || []).map((alt) => ({
          definition: alt,
          example: '',
          exampleTranslation: '',
        })),
      ].filter((m) => m.definition),
      synonyms: Array.isArray(res.alternatives) ? res.alternatives : [],
      antonyms: [],
      idioms: [],
      usageNote: `Motor: ${res.engine || 'libretranslate'} — hızlı çeviri ve alternatif anlamlar getirildi.`,
    };
  }

  function speakText(text, langCode = 'tr') {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      throw new Error('Bu tarayıcı sesli okuma özelliğini desteklemiyor.');
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(String(text || ''));
    utter.lang = langCode === 'auto' ? 'tr-TR' : langCode;
    utter.rate = 0.96;
    window.speechSynthesis.speak(utter);
  }

  root.LinguaTranslator = {
    LANGUAGES,
    STYLES,
    getLanguageName,
    translateText,
    translateBatch,
    runTextTool,
    lookupWord,
    speakText,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
