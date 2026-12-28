/**
 * LINGUA AI — OpenAI / Groq / OpenRouter Uyumlu Çeviri Servisi
 */
(function (root) {
  'use strict';

  function polish(text, targetLang) {
    if (root.LinguaLibre && typeof root.LinguaLibre.polishTranslatedText === 'function') {
      return root.LinguaLibre.polishTranslatedText(text, targetLang);
    }
    return String(text || '').trim();
  }

  function normCaps(text) {
    if (root.LinguaLibre && typeof root.LinguaLibre.normalizeAllCapsForTranslation === 'function') {
      return root.LinguaLibre.normalizeAllCapsForTranslation(text);
    }
    return String(text || '').trim();
  }

  async function translateBatch(items, targetLang = 'tr', sourceLang = 'auto', style = 'dogal', config = {}) {
    const apiKey = String(config.apiKey || '').trim();
    if (!apiKey) throw new Error('OpenAI API anahtarı bulunamadı.');
    const baseUrl = String(config.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
    const model = String(config.model || 'gpt-4o-mini').trim();
    const tgtLabel =
      root.LinguaTranslator && typeof root.LinguaTranslator.getLanguageName === 'function'
        ? root.LinguaTranslator.getLanguageName(targetLang)
        : targetLang;

    const prompt = `Aşağıdaki JSON dizisindeki her metni ${tgtLabel} diline çevir (üslup: ${style || 'dogal'}).
Sadece şu JSON formatında yanıt ver: {"detectedLangCode":"en","translations":["..."]}
Girdi (${items.length} öğe): ${JSON.stringify(items.map(normCaps))}`;

    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: 'Profesyonel çevirmensin. Yalnızca geçerli JSON döndür.' },
          { role: 'user', content: prompt },
        ],
      }),
    });

    if (!res.ok) {
      const err = new Error(`OpenAI/LLM hatası (${res.status})`);
      err.status = res.status;
      throw err;
    }

    const json = await res.json();
    const content = String((json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content) || '')
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    const parsed = JSON.parse(content);
    if (!Array.isArray(parsed.translations) || parsed.translations.length !== items.length) {
      throw new Error('OpenAI çeviri dizi uzunluğu eşleşmedi.');
    }
    return {
      detectedLangCode: String(parsed.detectedLangCode || sourceLang || 'auto').toLowerCase(),
      translations: parsed.translations.map((t) => polish(String(t || ''), targetLang)),
    };
  }

  root.LinguaOpenAI = {
    translateBatch,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
