import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import type {
  AppLanguage,
  ConcreteLanguage,
  RateEstimate,
  UserRole,
  WorkerAvailabilityStatus,
} from "../types";
import {
  STATIC_UI_TRANSLATIONS,
  getLanguageScriptGuide,
  getTtsSpeechStyle,
  normalizeConcreteLanguage,
} from "./ttsTranslations";

const TEXT_MODELS = [
  "gemini-4-hydrogen",
  "gemini-2.5-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
] as const;

const TTS_MODELS = [
  "gemini-3.8-flash-lite-tts",
  "gemini-3.8-flash-tts",
] as const;

const modelCooldownUntil = new Map<string, number>();
const translationMemoryCache = new Map<string, string>();
const TRANSLATION_STORAGE_KEY = "meri-awaaz-tts-translations-v1";

function getGeminiApiKey(): string {
  const viteKey =
    typeof import.meta !== "undefined" && import.meta.env
      ? (import.meta.env.VITE_GEMINI_API_KEY as string | undefined)
      : undefined;
  const processKey =
    typeof process !== "undefined" && process.env
      ? process.env.GEMINI_API_KEY
      : undefined;
  return (viteKey || processKey || "").trim();
}

let cachedApiKey = "";
let cachedAiClient: GoogleGenAI | null = null;
let cachedTtsClient: GoogleGenAI | null = null;

function requireAiClients(): { ai: GoogleGenAI; ttsAi: GoogleGenAI } {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error(
      "Gemini API key configure nahi hai. Vercel par VITE_GEMINI_API_KEY lagayein."
    );
  }
  if (!cachedAiClient || !cachedTtsClient || cachedApiKey !== apiKey) {
    cachedApiKey = apiKey;
    cachedAiClient = new GoogleGenAI({ apiKey });
    cachedTtsClient = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
    });
  }
  return { ai: cachedAiClient, ttsAi: cachedTtsClient };
}

function isQuotaError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED");
}

function isDailyQuotaError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return msg.includes("PerDay") || msg.includes("GenerateRequestsPerDay");
}

function isTransientServiceError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return (
    msg.includes("503") ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("DEADLINE_EXCEEDED")
  );
}

function isModelNotFoundError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return msg.includes("404") || msg.includes("NOT_FOUND");
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error: unknown) {
      lastError = error;
      const msg = error instanceof Error ? error.message : String(error);
      const isDaily = isDailyQuotaError(error);
      const isTransient =
        !isDaily &&
        (msg.includes("429") ||
          msg.includes("503") ||
          msg.includes("UNAVAILABLE") ||
          msg.includes("DEADLINE_EXCEEDED"));
      if (!isTransient || attempt === maxRetries) {
        throw error;
      }
      await new Promise((resolve) =>
        setTimeout(resolve, 600 * Math.pow(2, attempt))
      );
    }
  }
  throw lastError;
}

function formatGeminiClientError(error: unknown): Error {
  const message =
    error instanceof Error ? error.message : "AI service error";

  if (
    message.includes("API_KEY_INVALID") ||
    message.includes("PERMISSION_DENIED") ||
    message.includes("API key")
  ) {
    return new Error(
      "API کلید درست نہیں ہے۔ براہ کرم VITE_GEMINI_API_KEY چیک کریں۔"
    );
  }

  if (isQuotaError(error)) {
    return new Error(
      "ابھی AI کی مفت حد پوری ہو گئی ہے، تھوڑی دیر بعد دوبارہ کوشش کریں۔"
    );
  }

  if (isTransientServiceError(error)) {
    return new Error(
      "AI سروس پر ابھی رش ہے، براہ کرم چند سیکنڈ بعد دوبارہ کوشش کریں۔"
    );
  }

  return error instanceof Error ? error : new Error(message);
}

async function generateWithModelFallback(
  buildRequest: (model: (typeof TEXT_MODELS)[number]) => {
    contents: Parameters<GoogleGenAI["models"]["generateContent"]>[0]["contents"];
    config?: Parameters<GoogleGenAI["models"]["generateContent"]>[0]["config"];
  }
) {
  const { ai } = requireAiClients();
  let lastError: unknown = null;

  for (const modelName of TEXT_MODELS) {
    const cooldown = modelCooldownUntil.get(modelName) ?? 0;
    if (Date.now() < cooldown) {
      continue;
    }

    try {
      const req = buildRequest(modelName);
      const config = { ...(req.config || {}) };
      if (modelName !== "gemini-4-hydrogen" && "thinkingConfig" in config) {
        delete config.thinkingConfig;
      }
      return await withRetry(() =>
        ai.models.generateContent({
          model: modelName,
          contents: req.contents,
          config,
        })
      );
    } catch (err: unknown) {
      lastError = err;
      if (isQuotaError(err)) {
        modelCooldownUntil.set(
          modelName,
          Date.now() + (isDailyQuotaError(err) ? 30 * 60 * 1000 : 2 * 60 * 1000)
        );
        continue;
      }
      if (isTransientServiceError(err)) {
        modelCooldownUntil.set(modelName, Date.now() + 45 * 1000);
        continue;
      }
      if (isModelNotFoundError(err)) {
        modelCooldownUntil.set(modelName, Date.now() + 60 * 60 * 1000);
        continue;
      }
      throw formatGeminiClientError(err);
    }
  }

  throw formatGeminiClientError(
    lastError || new Error("429 RESOURCE_EXHAUSTED: All Gemini models cooling down.")
  );
}

function parseGeminiJson<T>(rawText: string | undefined): T {
  const trimmed = (rawText ?? "{}").trim();
  const unwrapped = trimmed
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  return JSON.parse(unwrapped || "{}") as T;
}

function loadTranslationCache(): void {
  if (translationMemoryCache.size > 0 || typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(TRANSLATION_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, string>;
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "string") translationMemoryCache.set(k, v);
    }
  } catch {
    // ignore storage read errors
  }
}

function saveTranslationCacheEntry(key: string, value: string): void {
  if (translationMemoryCache.size >= 250) {
    const oldest = translationMemoryCache.keys().next().value;
    if (oldest) translationMemoryCache.delete(oldest);
  }
  translationMemoryCache.set(key, value);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(
        TRANSLATION_STORAGE_KEY,
        JSON.stringify(Object.fromEntries(translationMemoryCache.entries()))
      );
    } catch {
      // ignore storage quota errors
    }
  }
}

export async function translateUrduTextForSpeechClient(
  urduText: string,
  targetLang: ConcreteLanguage
): Promise<string> {
  if (targetLang === "urdu") return urduText;

  const staticHit = STATIC_UI_TRANSLATIONS[targetLang]?.[urduText];
  if (staticHit) return staticHit;

  loadTranslationCache();
  const cacheKey = `${targetLang}:${urduText}`;
  const cached = translationMemoryCache.get(cacheKey);
  if (cached) return cached;

  const langPrompt = getLanguageScriptGuide(targetLang);
  const response = await generateWithModelFallback((model) => ({
    contents: `Translate and naturally adapt this Pakistani worker app message into the target language for spoken audio output. Preserve customer names, work items, and all amounts accurately, writing every number in natural spoken words in the target language. If the input is already written naturally in the target language script, preserve it cleanly and spell out any digits as spoken words in the target language. Output ONLY the translated sentence(s) with no quotes or explanation.\n\nInput:\n${urduText}`,
    config: {
      ...(model === "gemini-4-hydrogen"
        ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
        : {}),
      systemInstruction: `You translate Pakistani app messages into ${langPrompt}. Keep the tone warm, respectful, and crystal clear for a Pakistani daily-wage worker.`,
    },
  }));

  const translated = (response.text ?? "").trim();
  if (translated) {
    saveTranslationCacheEntry(cacheKey, translated);
    return translated;
  }
  return urduText;
}

export function decodeBase64ToUint8Array(base64: string): Uint8Array {
  const cleaned = base64
    .replace(/^data:[^;]+;base64,/i, "")
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .replace(/\s+/g, "");
  const padded =
    cleaned.length % 4 === 0
      ? cleaned
      : cleaned + "=".repeat(4 - (cleaned.length % 4));
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function generateTtsSpeechAudioClient(params: {
  text: string;
  language?: AppLanguage;
  skipTranslation?: boolean;
}): Promise<{
  audioBytes: Uint8Array;
  mimeType: string;
  language: ConcreteLanguage;
  spokenText: string;
}> {
  const { ttsAi } = requireAiClients();
  const cleanText = params.text.trim();
  const targetLang = normalizeConcreteLanguage(params.language);

  if (!cleanText) {
    throw new Error("آواز بنانے کے لیے تحریر ضروری ہے۔");
  }

  let spokenText = cleanText;
  if (targetLang !== "urdu" && !params.skipTranslation) {
    try {
      spokenText = await translateUrduTextForSpeechClient(cleanText, targetLang);
    } catch {
      spokenText = cleanText;
    }
  }

  let lastError: unknown = null;

  for (const modelName of TTS_MODELS) {
    const cooldown = modelCooldownUntil.get(modelName) ?? 0;
    if (Date.now() < cooldown) {
      continue;
    }

    try {
      const response = await ttsAi.models.generateContent({
        model: modelName,
        contents: [
          {
            role: "user",
            parts: [
              {
                text: spokenText,
                speechMetadata: {
                  style: getTtsSpeechStyle(targetLang),
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: "Puck" },
            },
          },
        },
      });

      const inlineData =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
      const base64Audio = inlineData?.data;

      if (base64Audio) {
        return {
          audioBytes: decodeBase64ToUint8Array(base64Audio),
          mimeType: inlineData?.mimeType || "audio/wav",
          language: targetLang,
          spokenText,
        };
      }
    } catch (err: unknown) {
      lastError = err;
      if (isQuotaError(err)) {
        modelCooldownUntil.set(
          modelName,
          Date.now() + (isDailyQuotaError(err) ? 30 * 60 * 1000 : 10 * 60 * 1000)
        );
      }
    }
  }

  throw formatGeminiClientError(
    lastError || new Error("429 RESOURCE_EXHAUSTED: TTS quota exceeded.")
  );
}

export async function transcribeChatVoiceClient(params: {
  audioBase64: string;
  mimeType?: string;
  preferredLanguage?: AppLanguage;
}): Promise<{
  romanText: string;
  urduText: string;
  detectedLanguage: ConcreteLanguage;
  responseLanguage: ConcreteLanguage;
}> {
  const fallbackLang = normalizeConcreteLanguage(params.preferredLanguage);
  let transcribedRoman = "Voice Note";
  let transcribedUrdu = "وائس پیغام";
  let detectedLang: ConcreteLanguage = fallbackLang;

  try {
    const response = await generateWithModelFallback((model) => ({
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: params.mimeType || "audio/webm",
              data: params.audioBase64,
            },
          },
          {
            text: `Listen to this short Pakistani worker/customer chat voice message (could be Urdu, Punjabi, Pashto, Saraiki, or Sindhi سنڌي). Preferred UI language if ambiguous: ${fallbackLang} (${getLanguageScriptGuide(fallbackLang)}).
Return JSON with:
- detectedLanguage: exact spoken language ("pashto" | "saraiki" | "punjabi" | "sindhi" | "urdu")
- romanText: faithful natural Roman Urdu transcription/summary (1-2 short sentences)
- urduText: exact natural transcription (1-2 short sentences) strictly in the detected language script (if Sindhi or if preferredLanguage is Sindhi and speech is ambiguous, write strictly in ${getLanguageScriptGuide("sindhi")}) suitable for text-to-speech playback.`,
          },
        ],
      },
      config: {
        ...(model === "gemini-4-hydrogen"
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : {}),
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            detectedLanguage: { type: Type.STRING },
            romanText: { type: Type.STRING },
            urduText: { type: Type.STRING },
          },
          required: ["detectedLanguage", "romanText", "urduText"],
        },
      },
    }));

    const parsed = parseGeminiJson<{
      detectedLanguage?: string;
      romanText?: string;
      urduText?: string;
    }>(response.text);

    detectedLang = normalizeConcreteLanguage(
      parsed.detectedLanguage?.toLowerCase()
    );
    if (parsed.romanText?.trim()) {
      transcribedRoman = parsed.romanText.trim().slice(0, 800);
    }
    if (parsed.urduText?.trim()) {
      transcribedUrdu = parsed.urduText.trim().slice(0, 800);
    }
  } catch {
    // Keep saving the voice note even if transcription fails
  }

  const responseLanguage: ConcreteLanguage =
    detectedLang !== "urdu" ? detectedLang : fallbackLang;

  return {
    romanText: transcribedRoman,
    urduText: transcribedUrdu,
    detectedLanguage: detectedLang,
    responseLanguage,
  };
}

function sanitizeAvailability(raw: unknown): WorkerAvailabilityStatus {
  if (raw === "online" || raw === "booked" || raw === "offline") return raw;
  return "online";
}

export async function extractWorkerAvailabilityVoiceClient(params: {
  audioBase64?: string;
  mimeType?: string;
  text?: string;
  preferredLanguage?: AppLanguage;
  currentArea?: string;
}): Promise<{
  detectedLanguage: ConcreteLanguage;
  responseLanguage: ConcreteLanguage;
  availabilityStatus: WorkerAvailabilityStatus;
  liveAreaNote: string;
  liveAreaNoteUrdu: string;
  transcript: string;
  urduConfirmation: string;
}> {
  const cleanText = params.text?.trim() || "";
  const hasAudio = Boolean(params.audioBase64);
  const fallbackLang = normalizeConcreteLanguage(params.preferredLanguage);

  if (!cleanText && !hasAudio) {
    throw new Error("براہ کرم بول کر بتائیں کہ آپ ابھی فارغ ہیں یا مصروف۔");
  }

  const systemInstruction = `You are "Meri Awaaz", helping a Pakistani skilled worker (plumber, electrician, mason, painter, technician) update their live inDrive-style availability status by voice.
Listen to or read their statement in Pashto (پښتو), Saraiki (سرائیکی), Punjabi (پنجابی), Sindhi (سنڌي), Urdu (اردو), or Roman Urdu.
Examples:
- "Main aaj Raja Bazaar mein farigh hun" -> status: "online", liveAreaNote: "Raja Bazaar"
- "آئون اڄ صدر بازار ۾ فارغ آهيان" / "Aaun aaj Saddar mein farigh aahiyan" -> status: "online", liveAreaNote: "Saddar Bazaar" (detectedLanguage: "sindhi")
- "Abhi main booked hun" / "Kaam par masroof hun" / "اڃا ڪم ۾ مصروف آهيان" -> status: "booked"
- "Aaj chutti hai" / "Main offline ja raha hun" / "اڄ موڪل آهي" -> status: "offline"
- "Main G-9 mein online hun" -> status: "online", liveAreaNote: "G-9"

Current registered worker area (context only): ${params.currentArea?.trim() || "Pakistan"}
Preferred UI Language (if they spoke Urdu/Roman Urdu): ${fallbackLang} (${getLanguageScriptGuide(fallbackLang)})

Language Detection & Confirmation Rules (CRITICAL):
- Detect exact language spoken: "pashto", "saraiki", "punjabi", "sindhi", or "urdu".
- If detectedLanguage is "sindhi", write "urduConfirmation" strictly in ${getLanguageScriptGuide("sindhi")}.
- Otherwise write "urduConfirmation" strictly in that detected language script (or ${fallbackLang} if Urdu/Roman Urdu) confirming the new status ("Online / Abhi Farigh", "Booked / Masroof", or "Offline / Band") and the live area if mentioned.
- Only populate "liveAreaNote" and "liveAreaNoteUrdu" if the speaker actually mentioned a location/area/bazaar/sector/city; otherwise return empty strings "".
- Write "transcript" concisely in Roman Urdu summarizing what the speaker said.`;

  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [];
  if (hasAudio && params.audioBase64) {
    parts.push({
      inlineData: {
        mimeType: params.mimeType || "audio/webm",
        data: params.audioBase64,
      },
    });
    parts.push({
      text: "Listen to the worker's spoken availability update in Urdu, Punjabi, Pashto, Saraiki, or Sindhi (online/farigh, booked/masroof, or offline/chutti/mokal) and any area/bazaar mentioned. Return JSON.",
    });
  } else {
    parts.push({
      text: `Worker availability update: "${cleanText}". Extract status, optional area note, transcript, language, and spoken confirmation.`,
    });
  }

  const response = await generateWithModelFallback((model) => ({
    contents: { parts },
    config: {
      ...(model === "gemini-4-hydrogen"
        ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
        : {}),
      systemInstruction,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          detectedLanguage: { type: Type.STRING },
          availabilityStatus: { type: Type.STRING },
          liveAreaNote: { type: Type.STRING },
          liveAreaNoteUrdu: { type: Type.STRING },
          transcript: { type: Type.STRING },
          urduConfirmation: { type: Type.STRING },
        },
        required: [
          "detectedLanguage",
          "availabilityStatus",
          "liveAreaNote",
          "liveAreaNoteUrdu",
          "transcript",
          "urduConfirmation",
        ],
      },
    },
  }));

  const parsed = parseGeminiJson<{
    detectedLanguage?: string;
    availabilityStatus?: string;
    liveAreaNote?: string;
    liveAreaNoteUrdu?: string;
    transcript?: string;
    urduConfirmation?: string;
  }>(response.text);

  const detectedLang = normalizeConcreteLanguage(
    parsed.detectedLanguage?.toLowerCase()
  );
  const responseLanguage: ConcreteLanguage =
    detectedLang !== "urdu" ? detectedLang : fallbackLang;

  const status = sanitizeAvailability(
    parsed.availabilityStatus?.toLowerCase().trim()
  );
  const liveAreaNote = parsed.liveAreaNote?.trim() || "";
  const liveAreaNoteUrdu = parsed.liveAreaNoteUrdu?.trim() || liveAreaNote;

  const defaultUrduMsg =
    status === "online"
      ? liveAreaNoteUrdu
        ? `آپ کا اسٹیٹس آن لائن ہو گیا ہے، اب ${liveAreaNoteUrdu} میں گاہک آپ کو بلا سکتے ہیں۔`
        : "آپ کا اسٹیٹس آن لائن ہو گیا ہے، اب قریبی گاہک آپ کو کام کے لیے بلا سکتے ہیں۔"
      : status === "booked"
        ? "آپ کا اسٹیٹس بُکڈ ہو گیا ہے، یعنی آپ ابھی کام پر مصروف ہیں۔"
        : "آپ کا اسٹیٹس آف لائن ہو گیا ہے۔";

  const urduConfirmation =
    parsed.urduConfirmation?.trim() ||
    (await translateUrduTextForSpeechClient(defaultUrduMsg, responseLanguage));

  return {
    detectedLanguage: detectedLang,
    responseLanguage,
    availabilityStatus: status,
    liveAreaNote,
    liveAreaNoteUrdu,
    transcript:
      parsed.transcript?.trim() ||
      cleanText ||
      (liveAreaNote ? `${status} (${liveAreaNote})` : status),
    urduConfirmation,
  };
}

export async function extractBolKhataClient(params: {
  text?: string;
  audioBase64?: string;
  mimeType?: string;
  preferredLanguage?: AppLanguage;
  existingEntries?: Array<{
    id: string;
    customerName: string;
    customerNameUrdu?: string;
    workDescription: string;
    totalAmount: number;
    paidAmount: number;
    pendingAmount: number;
  }>;
}): Promise<{
  detectedLanguage: ConcreteLanguage;
  responseLanguage: ConcreteLanguage;
  action: "create" | "update";
  matchedEntryId: string;
  paymentReceived: number;
  customerName: string;
  customerNameUrdu: string;
  workDescription: string;
  workDescriptionUrdu: string;
  totalAmount: number;
  paidAmount: number;
  pendingAmount: number;
  urduConfirmation: string;
  spokenConfirmation: string;
  rawTranscript: string;
}> {
  const cleanText = params.text?.trim() || "";
  const hasAudio = Boolean(params.audioBase64);
  const fallbackLang = normalizeConcreteLanguage(params.preferredLanguage);

  if (!cleanText && !hasAudio) {
    throw new Error("براہ کرم آواز ریکارڈ کریں یا کام کی تفصیل لکھیں۔");
  }

  const ledgerContext =
    Array.isArray(params.existingEntries) && params.existingEntries.length > 0
      ? JSON.stringify(params.existingEntries.slice(0, 25))
      : "[]";

  const systemInstruction = `You are "Meri Awaaz", a helpful voice ledger assistant for daily-wage workers (plumbers, electricians, masons, painters) in Pakistan.
Listen to or read the worker's statement carefully in Pashto (پښتو), Saraiki (سرائیکی), Punjabi (پنجابی), Sindhi (سنڌي), Urdu (اردو), or Roman Urdu.

Preferred UI Language (used ONLY if the worker speaks generic Urdu/Roman Urdu): ${fallbackLang} (${getLanguageScriptGuide(fallbackLang)})

Determine whether this is:
1) "create": A NEW job/customer entry (e.g. "Aslam bhai ka geyser lagaya, total 4500 rupay bane, 2000 mil gaye, baqi 2500 rehte hain", or in Sindhi: "اسلم جي گهر بجلي جو ڪم ڪيو، چار هزار رپيا ٿيا، ٽي هزار ملي ويا، هڪ هزار باقي آهي", or in Pashto/Saraiki/Punjabi).
2) "update": A PAYMENT UPDATE for an EXISTING entry in the worker's ledger (e.g. "Aslam ne baqi 1500 de diye hain", "Aslam ne 1000 aur de diye", "Aslam ka baqi hisaab mil gaya", or in Sindhi: "اسلم باقي هڪ هزار رپيا ڏئي ڇڏيا آهن", or in Pashto/Saraiki/Punjabi).

Existing Khata Entries JSON:
${ledgerContext}

Sindhi Numbers & Trade Vocabulary Guide:
- Numbers: هڪ (1), ٻه (2), ٽي (3), چار (4), پنج (5), ڇهه (6), ست (7), اٺ (8), نو (9), ڏهه (10), سؤ (100), هزار (1000), لک (100000).
- Payment/Trade terms: ملي ويا (paid/received), ورتا / وصول ٿيا (collected), باقي آهي / رهيل آهي (pending balance), اوڌار (credit/pending), حساب صاف (settled), پيشگي (advance), ڪل رپيا / ٿيا (total amount), ڪيو (did work), جي گهر (at someone's house), بجلي جو ڪم (electrical work), پائيپ / پلمبر جو ڪم (plumbing work).

Language Detection & Confirmation Rules (CRITICAL):
- Detect the exact language the worker spoke or wrote: "pashto", "saraiki", "punjabi", "sindhi", or "urdu".
  - Pashto cues: پښتو vocabulary like زه، د، څو، روپۍ، ولیکه، پاتې، کار، پیسې، دی، شو، کړه، ورکړې.
  - Saraiki cues: سرائیکی vocabulary like میݙا، تہاݙا، ڳیا، ڳئے، ہن، تھی، ݙے، ݙتے، بݨے، پنج، سرائیکی.
  - Punjabi cues: پنجابی vocabulary like مینوں، تہاڈا، کیتا اے، بنے نیں، مل گئے نیں، رہندے نیں، پنجابی.
  - Sindhi cues: سنڌي vocabulary and letters like آهي، آهن، ٿيا، ملي ويا، باقي، اوڌار، رپيا، جي گهر، جو ڪم، ڪيو، هڪ، ٻه، ٽي، چار، ڏئي ڇڏيا، منهنجو، توهان، ڳ، ڄ، ڏ، ٻ، ڪ، گھ، ڻ.
  - Otherwise "urdu".
- For "urduConfirmation" (which will be spoken aloud by a male voice):
  - If detectedLanguage is "pashto", write urduConfirmation STRICTLY in ${getLanguageScriptGuide("pashto")}.
  - If detectedLanguage is "saraiki", write urduConfirmation STRICTLY in ${getLanguageScriptGuide("saraiki")}.
  - If detectedLanguage is "punjabi", write urduConfirmation STRICTLY in ${getLanguageScriptGuide("punjabi")}.
  - If detectedLanguage is "sindhi", write urduConfirmation STRICTLY in ${getLanguageScriptGuide("sindhi")}.
  - If detectedLanguage is "urdu", write urduConfirmation STRICTLY in ${getLanguageScriptGuide(fallbackLang)}.

Ledger Extraction Rules:
- If the statement indicates receiving a payment or settling balance for an existing customer in Existing Khata Entries (especially one with pendingAmount > 0), set action = "update", set matchedEntryId to that entry's exact "id", and set paymentReceived to the amount newly paid (if they say "saare baqi de diye" or "hisaab saaf kar diya" or "سڀ باقي ملي ويا", set paymentReceived to that entry's pendingAmount). Also compute the new total paidAmount (= existing paidAmount + paymentReceived) and new pendingAmount (= Math.max(0, existing totalAmount - new paidAmount)).
- Otherwise set action = "create", matchedEntryId = "", and paymentReceived = 0.
- Extract structured JSON fields:
  - detectedLanguage: One of "pashto", "saraiki", "punjabi", "sindhi", or "urdu"
  - action: "create" or "update"
  - matchedEntryId: Exact id from Existing Khata Entries if action is "update", else ""
  - paymentReceived: Integer PKR newly received in an update (0 if create)
  - customerName: Customer's name in clean Roman Urdu (e.g. "Aslam Bhai"). If missing, use "Gahak".
  - customerNameUrdu: Customer's name in proper Arabic/Urdu/Sindhi script (e.g. "اسلم بھائی"). If missing, use "گاہک".
  - workDescription: Concise work description in Roman Urdu.
  - workDescriptionUrdu: Concise work description in natural Urdu/native script.
  - totalAmount: Total amount in PKR (integer >= 0).
  - paidAmount: Paid/received amount in PKR (integer >= 0).
  - pendingAmount: Remaining balance in PKR (integer >= 0).
  - urduConfirmation: Warm, short 1-sentence confirmation in the EXACT matched language script ONLY (no English/Roman words, numbers spelled out as words in that language).
  - spokenConfirmation: Short summary in Roman Urdu for on-screen banner display.
  - rawTranscript: Accurate transcription of what was spoken or the cleaned input text.`;

  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [];

  if (hasAudio && params.audioBase64) {
    parts.push({
      inlineData: {
        mimeType: params.mimeType || "audio/webm",
        data: params.audioBase64,
      },
    });
    parts.push({
      text: cleanText
        ? `Transcribe this audio and also consider this note: "${cleanText}". Detect the spoken language (Pashto/Saraiki/Punjabi/Sindhi/Urdu) and extract the khata entry JSON.`
        : "Listen carefully to this Pakistani worker's voice note (could be Pashto, Saraiki, Punjabi, Sindhi, or Urdu), detect the language, and extract the khata entry JSON with confirmation in that exact language.",
    });
  } else {
    parts.push({
      text: `Worker voice/text entry: "${cleanText}". Detect the language (Pashto/Saraiki/Punjabi/Sindhi/Urdu) and extract the khata entry JSON.`,
    });
  }

  const response = await generateWithModelFallback(() => ({
    contents: { parts },
    config: {
      systemInstruction,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          detectedLanguage: { type: Type.STRING },
          action: { type: Type.STRING },
          matchedEntryId: { type: Type.STRING },
          paymentReceived: { type: Type.NUMBER },
          customerName: { type: Type.STRING },
          customerNameUrdu: { type: Type.STRING },
          workDescription: { type: Type.STRING },
          workDescriptionUrdu: { type: Type.STRING },
          totalAmount: { type: Type.NUMBER },
          paidAmount: { type: Type.NUMBER },
          pendingAmount: { type: Type.NUMBER },
          urduConfirmation: { type: Type.STRING },
          spokenConfirmation: { type: Type.STRING },
          rawTranscript: { type: Type.STRING },
        },
        required: [
          "detectedLanguage",
          "action",
          "matchedEntryId",
          "paymentReceived",
          "customerName",
          "customerNameUrdu",
          "workDescription",
          "workDescriptionUrdu",
          "totalAmount",
          "paidAmount",
          "pendingAmount",
          "urduConfirmation",
          "spokenConfirmation",
          "rawTranscript",
        ],
      },
    },
  }));

  const parsed = parseGeminiJson<{
    detectedLanguage?: string;
    action?: string;
    matchedEntryId?: string;
    paymentReceived?: number;
    customerName?: string;
    customerNameUrdu?: string;
    workDescription?: string;
    workDescriptionUrdu?: string;
    totalAmount?: number;
    paidAmount?: number;
    pendingAmount?: number;
    urduConfirmation?: string;
    spokenConfirmation?: string;
    rawTranscript?: string;
  }>(response.text);

  const detectedLang = normalizeConcreteLanguage(
    parsed.detectedLanguage?.toLowerCase()
  );
  const responseLanguage: ConcreteLanguage =
    detectedLang !== "urdu" ? detectedLang : fallbackLang;

  const totalAmount = Math.max(0, Math.round(Number(parsed.totalAmount) || 0));
  const paidAmount = Math.max(0, Math.round(Number(parsed.paidAmount) || 0));
  const paymentReceived = Math.max(
    0,
    Math.round(Number(parsed.paymentReceived) || 0)
  );
  const pendingAmount =
    typeof parsed.pendingAmount === "number" && !Number.isNaN(parsed.pendingAmount)
      ? Math.max(0, Math.round(parsed.pendingAmount))
      : Math.max(0, totalAmount - paidAmount);

  const confirmationText =
    parsed.urduConfirmation?.trim() ||
    (await translateUrduTextForSpeechClient(
      "کھاتہ محفوظ ہو گیا ہے۔",
      responseLanguage
    ));

  return {
    detectedLanguage: detectedLang,
    responseLanguage,
    action: parsed.action === "update" ? "update" : "create",
    matchedEntryId: parsed.matchedEntryId?.trim() || "",
    paymentReceived,
    customerName: parsed.customerName?.trim() || "Gahak",
    customerNameUrdu: parsed.customerNameUrdu?.trim() || "گاہک",
    workDescription:
      parsed.workDescription?.trim() || cleanText || "Kaam ki mazdoori",
    workDescriptionUrdu:
      parsed.workDescriptionUrdu?.trim() || "کام کی مزدوری",
    totalAmount: Math.max(
      totalAmount,
      paidAmount + pendingAmount > 0 && totalAmount === 0
        ? paidAmount + pendingAmount
        : totalAmount
    ),
    paidAmount,
    pendingAmount,
    urduConfirmation: confirmationText,
    spokenConfirmation:
      parsed.spokenConfirmation?.trim() || "Khata mehfooz ho gaya hai.",
    rawTranscript: parsed.rawTranscript?.trim() || cleanText,
  };
}

export async function extractRateEstimatorNoteClient(params: {
  audioBase64?: string;
  mimeType?: string;
  text?: string;
  preferredLanguage?: AppLanguage;
}): Promise<{
  detectedLanguage: ConcreteLanguage;
  responseLanguage: ConcreteLanguage;
  note: string;
  noteUrdu: string;
  urduConfirmation: string;
}> {
  const cleanText = params.text?.trim() || "";
  const hasAudio = Boolean(params.audioBase64);
  const fallbackLang = normalizeConcreteLanguage(params.preferredLanguage);

  if (!cleanText && !hasAudio) {
    throw new Error("براہ کرم کام کی تفصیل بولیں یا لکھیں۔");
  }

  const systemInstruction = `You are "Meri Awaaz", helping an illiterate or semi-literate Pakistani daily-wage worker or customer describe a repair/construction job for rate estimation.
Listen to or read their spoken job details in Pashto (پښتو), Saraiki (سرائیکی), Punjabi (پنجابی), Sindhi (سنڌي), Urdu (اردو), or Roman Urdu (e.g., "Yeh purana pipe phat gaya hai, 2nd floor par hai" or in Sindhi: "هي پراڻو پائيپ ڦاٽي پيو آهي، ٻي منزل تي آهي").

Preferred UI Language (if they spoke Urdu/Roman Urdu): ${fallbackLang} (${getLanguageScriptGuide(fallbackLang)})

Language Detection & Confirmation Rules (CRITICAL):
- Detect the exact language the speaker used: "pashto", "saraiki", "punjabi", "sindhi", or "urdu".
- If detectedLanguage is "sindhi", write "urduConfirmation" strictly in ${getLanguageScriptGuide("sindhi")}.
- Otherwise write "urduConfirmation" strictly in that detected language (or ${fallbackLang} if Urdu/Roman Urdu).

Extract structured JSON fields:
- detectedLanguage: "pashto" | "saraiki" | "punjabi" | "sindhi" | "urdu"
- note: Clean, accurate Roman Urdu / English-friendly transcription preserving every technical & location detail (floor number, pipe/wire condition, area size, urgency). Example: "Yeh purana pipe phat gaya hai, 2nd floor par hai".
- noteUrdu: Clean transcription in natural Urdu/native script (e.g., "یہ پرانا پائپ پھٹ گیا ہے، دوسری منزل پر ہے" or in Sindhi "هي پراڻو پائيپ ڦاٽي پيو آهي، ٻي منزل تي آهي").
- urduConfirmation: Warm 1-sentence confirmation spoken back in the matched language script ONLY confirming the detail was captured.`;

  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [];
  if (hasAudio && params.audioBase64) {
    parts.push({
      inlineData: {
        mimeType: params.mimeType || "audio/webm",
        data: params.audioBase64,
      },
    });
    parts.push({
      text: "Listen carefully to the speaker's job details (in Urdu, Punjabi, Pashto, Saraiki, or Sindhi), transcribe accurately into Roman Urdu and native script, detect the spoken language, and return the JSON.",
    });
  } else {
    parts.push({
      text: `Job detail text: "${cleanText}". Detect language and return structured JSON.`,
    });
  }

  const response = await generateWithModelFallback(() => ({
    contents: { parts },
    config: {
      systemInstruction,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          detectedLanguage: { type: Type.STRING },
          note: { type: Type.STRING },
          noteUrdu: { type: Type.STRING },
          urduConfirmation: { type: Type.STRING },
        },
        required: ["detectedLanguage", "note", "noteUrdu", "urduConfirmation"],
      },
    },
  }));

  const parsed = parseGeminiJson<{
    detectedLanguage?: string;
    note?: string;
    noteUrdu?: string;
    urduConfirmation?: string;
  }>(response.text);

  const detectedLang = normalizeConcreteLanguage(
    parsed.detectedLanguage?.toLowerCase()
  );
  const responseLanguage: ConcreteLanguage =
    detectedLang !== "urdu" ? detectedLang : fallbackLang;

  const note = parsed.note?.trim() || cleanText || "Kaam ki tafseel";
  const noteUrdu = parsed.noteUrdu?.trim() || note;
  const urduConfirmation =
    parsed.urduConfirmation?.trim() ||
    (await translateUrduTextForSpeechClient(
      `کام کی تفصیل لکھ لی گئی ہے: ${noteUrdu}`,
      responseLanguage
    ));

  return {
    detectedLanguage: detectedLang,
    responseLanguage,
    note,
    noteUrdu,
    urduConfirmation,
  };
}

export async function estimateJobRateClient(params: {
  imageBase64?: string;
  mimeType?: string;
  tradeHint?: string;
  note?: string;
  noteUrdu?: string;
  voiceAudioBase64?: string;
  voiceAudioMimeType?: string;
  preferredLanguage?: AppLanguage;
}): Promise<RateEstimate> {
  const preferAuto = params.preferredLanguage === "auto";
  const targetLang = normalizeConcreteLanguage(params.preferredLanguage);
  const cleanNote = params.note?.trim() || "";
  const cleanNoteUrdu = params.noteUrdu?.trim() || "";
  const hasImage = Boolean(params.imageBase64);
  const hasVoiceAudio = Boolean(params.voiceAudioBase64);

  if (!hasImage && !cleanNote && !hasVoiceAudio) {
    throw new Error(
      "براہ کرم پہلے تصویر لگائیں یا مسئلہ بول کر/لکھ کر بتائیں۔"
    );
  }

  const languageRule = preferAuto
    ? `Auto-detect the language used in the attached voice audio or job note ("pashto", "saraiki", "punjabi", "sindhi", or "urdu"; default "urdu" if no note/audio). Return that exact tag in "detectedLanguage", and write the spoken "urduAdvice" field strictly in that detected language script (${getLanguageScriptGuide("sindhi")} if Sindhi, ${getLanguageScriptGuide("pashto")} if Pashto, ${getLanguageScriptGuide("saraiki")} if Saraiki, ${getLanguageScriptGuide("punjabi")} if Punjabi, or ${getLanguageScriptGuide("urdu")} if Urdu).`
    : `Set "detectedLanguage" to "${targetLang}" and write the spoken "urduAdvice" field strictly in ${getLanguageScriptGuide(targetLang)}.`;

  const systemInstruction = `You are a master Pakistani ustad & rate estimator for plumbers, electricians, masons (raj mistri), painters, and AC/appliance technicians in Pakistan (2026 market rates in PKR).
Analyze the uploaded photo (if provided) AND/OR the customer's or worker's spoken/written problem details (note or audio in Urdu, Punjabi, Pashto, Saraiki, or Sindhi) to provide a realistic, fair, honest estimate in PKR for Pakistani cities (Lahore/Karachi/Islamabad/Rawalpindi average rates).
Pay special attention to floor height, room/wall size, old/damaged pipes or wiring, material difficulty, or urgency mentioned by voice or text!
Keep explanations simple, practical, and easy to understand in both Roman Urdu and Urdu/local script.
Set "detectedTrade" strictly to the best matching canonical trade among: "Plumber", "Electrician", "Mason", "Painter", or "Technician".
CRITICAL LANGUAGE RULE: ${languageRule} Always clearly state the total estimated labor & material cost range in words plus practical ustad advice so when read aloud the user understands the full rate breakdown.`;

  const promptText = `${
    hasImage
      ? "Inspect this photo carefully together with the spoken/written problem details."
      : "Analyze the customer/worker problem description carefully and estimate realistic Pakistani market rates."
  }${
    params.tradeHint && params.tradeHint !== "Auto"
      ? ` Selected trade: ${params.tradeHint}.`
      : ""
  }${cleanNote ? ` Problem details: "${cleanNote}"${cleanNoteUrdu ? ` (${cleanNoteUrdu})` : ""}.` : ""}${
    hasVoiceAudio
      ? " An audio recording explaining the problem (which may be in Urdu, Punjabi, Pashto, Saraiki, or Sindhi) is also attached—listen to it carefully."
      : ""
  }
Estimate fair labor (mazdoori) in PKR, material cost in PKR, time needed, and list key materials needed. Set detectedTrade to one of "Plumber", "Electrician", "Mason", "Painter", or "Technician". ${
    preferAuto
      ? 'Detect the user language ("pashto" | "saraiki" | "punjabi" | "sindhi" | "urdu") and write "urduAdvice" strictly in that language script with rupee amounts spelled out as words.'
      : `Write "urduAdvice" strictly in ${targetLang.toUpperCase()} script with rupee amounts spelled out as words.`
  }`;

  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [];

  if (hasImage && params.imageBase64) {
    parts.push({
      inlineData: {
        mimeType: params.mimeType || "image/jpeg",
        data: params.imageBase64,
      },
    });
  }

  if (hasVoiceAudio && params.voiceAudioBase64) {
    parts.push({
      inlineData: {
        mimeType: params.voiceAudioMimeType || "audio/webm",
        data: params.voiceAudioBase64,
      },
    });
  }

  parts.push({ text: promptText });

  const response = await generateWithModelFallback(() => ({
    contents: { parts },
    config: {
      systemInstruction,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          detectedLanguage: { type: Type.STRING },
          detectedTrade: { type: Type.STRING },
          jobTitle: { type: Type.STRING },
          jobTitleUrdu: { type: Type.STRING },
          detectedIssue: { type: Type.STRING },
          detectedIssueUrdu: { type: Type.STRING },
          estimatedLaborMin: { type: Type.NUMBER },
          estimatedLaborMax: { type: Type.NUMBER },
          estimatedMaterialMin: { type: Type.NUMBER },
          estimatedMaterialMax: { type: Type.NUMBER },
          estimatedHours: { type: Type.STRING },
          materialsNeeded: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                item: { type: Type.STRING },
                itemUrdu: { type: Type.STRING },
                approxCost: { type: Type.NUMBER },
              },
              required: ["item", "itemUrdu", "approxCost"],
            },
          },
          urduAdvice: {
            type: Type.STRING,
            description: preferAuto
              ? "Complete spoken breakdown (estimated labor + material PKR amounts in words + ustad advice) strictly in the detected language script with no English words."
              : `Complete spoken breakdown (estimated labor + material PKR amounts in words + ustad advice) strictly in ${targetLang} script with no English words.`,
          },
          spokenSummary: { type: Type.STRING },
        },
        required: [
          "detectedLanguage",
          "detectedTrade",
          "jobTitle",
          "jobTitleUrdu",
          "detectedIssue",
          "detectedIssueUrdu",
          "estimatedLaborMin",
          "estimatedLaborMax",
          "estimatedMaterialMin",
          "estimatedMaterialMax",
          "estimatedHours",
          "materialsNeeded",
          "urduAdvice",
          "spokenSummary",
        ],
      },
    },
  }));

  const parsed = parseGeminiJson<RateEstimate>(response.text);
  const detectedLang = normalizeConcreteLanguage(
    typeof parsed.detectedLanguage === "string"
      ? parsed.detectedLanguage.toLowerCase()
      : undefined
  );
  const finalLanguage: ConcreteLanguage = preferAuto ? detectedLang : targetLang;

  return {
    ...parsed,
    detectedLanguage: detectedLang,
    responseLanguage: finalLanguage,
  };
}

export async function extractProfileVoiceClient(params: {
  text?: string;
  audioBase64?: string;
  mimeType?: string;
  preferredLanguage?: AppLanguage;
  role?: UserRole;
}): Promise<{
  detectedLanguage: ConcreteLanguage;
  responseLanguage: ConcreteLanguage;
  name: string;
  nameUrdu: string;
  trade: string;
  tradeUrdu: string;
  areaCity: string;
  areaCityUrdu: string;
  experience: string;
  experienceUrdu: string;
  phone: string;
  email: string;
  pin: string;
  urduConfirmation: string;
  spokenConfirmation: string;
}> {
  const cleanText = params.text?.trim() || "";
  const hasAudio = Boolean(params.audioBase64);
  const fallbackLang = normalizeConcreteLanguage(params.preferredLanguage);
  const accountRole: UserRole =
    params.role === "customer" ? "customer" : "worker";

  if (!cleanText && !hasAudio) {
    throw new Error(
      "براہ کرم اپنا نام، کام، علاقہ، فون نمبر اور پن کوڈ بولیں یا لکھیں۔"
    );
  }

  const systemInstruction = `You are "Meri Awaaz", helping a Pakistani user (${
    accountRole === "customer"
      ? "Customer / Gahak"
      : "Skilled Worker / Karigar such as plumber, electrician, mason, painter, mechanic, AC technician"
  }) register or update their account using voice.
Listen to or read the speaker's details in Urdu (اردو), Punjabi (پنجابی), Pashto (پښتو), Saraiki (سرائیکی), Sindhi (سنڌي), or Roman Urdu (e.g., "Mera naam Dilawar hai, number 0349-5749727, shehar Islamabad, main Electrician hun, aur mera PIN 1234 hai").

Preferred UI Language (if user spoke Urdu/Roman Urdu): ${fallbackLang} (${getLanguageScriptGuide(fallbackLang)})

Language Detection Rule:
- Detect the exact language spoken or written: "pashto", "saraiki", "punjabi", "sindhi", or "urdu".
- If detectedLanguage is "sindhi", write "urduConfirmation" strictly in ${getLanguageScriptGuide("sindhi")}.
- Otherwise write "urduConfirmation" strictly in that detected language (or in ${fallbackLang} if they spoke Urdu/Roman Urdu).

Extract structured JSON fields:
- detectedLanguage: "pashto" | "saraiki" | "punjabi" | "sindhi" | "urdu"
- name: Person's full name in clean Roman Urdu (e.g., "Dilawar Khan"). If missing, return "".
- nameUrdu: Person's full name in proper Urdu/Arabic script (e.g., "دلاور خان"). If missing, return "".
- trade: For workers, normalize common skills to one of "Plumber", "Electrician", "Raj Mistri", "Painter", "Technician", or keep exact spoken trade if specialized (e.g., "Welder", "Carpenter"). For customers or if not mentioned, return "".
- tradeUrdu: Skill/Trade in proper Urdu/local script (e.g., "الیکٹریشن", "پلمبر", "راج مستری", "پینٹر", "مکینک"). If missing, return "".
- areaCity: Area and City in clean Roman Urdu (e.g., "Islamabad" or "G-9, Islamabad"). If missing, return "".
- areaCityUrdu: Area and City in proper Urdu/local script (e.g., "اسلام آباد"). If missing, return "".
- experience: Experience in clean Roman Urdu if mentioned (e.g., "5 Saal"), else "Tajurbakar".
- experienceUrdu: Experience in Urdu/local script if mentioned, else "تجربہ کار".
- phone: Pakistani mobile number digits formatted as "03XX-XXXXXXX" when 11 digits (convert spoken Urdu/Punjabi/Pashto/Saraiki/Sindhi number words accurately to digits, e.g., "zero teen char nau..." -> "0349-5749727"). Return "" if not mentioned.
- email: Email address if spoken or written (e.g., "ali@gmail.com"). Return "" if not mentioned.
- pin: 4-to-6 digit numeric PIN code if spoken (convert spoken number words like "ek do teen char" or "barah chontees" accurately to digits like "1234"). Digits ONLY, or "" if not mentioned.
- urduConfirmation: Warm 1-2 sentence confirmation written strictly in the matched language script ONLY (no English/Latin words; spell any spoken confirmation nicely), confirming the filled details and telling them to tap "اکاؤنٹ بنائیں" (Account Banayein) button below to finish.
- spokenConfirmation: Short summary in Roman Urdu for screen banner display.`;

  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [];
  if (hasAudio && params.audioBase64) {
    parts.push({
      inlineData: {
        mimeType: params.mimeType || "audio/webm",
        data: params.audioBase64,
      },
    });
    parts.push({
      text: cleanText
        ? `Transcribe this registration voice audio for a ${accountRole} and also note: "${cleanText}". Detect language (Pashto/Saraiki/Punjabi/Sindhi/Urdu) and extract registration JSON including name, phone/email, areaCity, trade, and numeric pin.`
        : `Listen to this Pakistani ${accountRole}'s registration voice audio (Urdu/Punjabi/Pashto/Saraiki/Sindhi), detect their spoken language, and extract structured registration JSON including name, phone/email, areaCity, trade, and numeric pin.`,
    });
  } else {
    parts.push({
      text: `Registration details for ${accountRole}: "${cleanText}". Detect language and extract structured registration JSON.`,
    });
  }

  const response = await generateWithModelFallback(() => ({
    contents: { parts },
    config: {
      systemInstruction,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          detectedLanguage: { type: Type.STRING },
          name: { type: Type.STRING },
          nameUrdu: { type: Type.STRING },
          trade: { type: Type.STRING },
          tradeUrdu: { type: Type.STRING },
          areaCity: { type: Type.STRING },
          areaCityUrdu: { type: Type.STRING },
          experience: { type: Type.STRING },
          experienceUrdu: { type: Type.STRING },
          phone: { type: Type.STRING },
          email: { type: Type.STRING },
          pin: { type: Type.STRING },
          urduConfirmation: { type: Type.STRING },
          spokenConfirmation: { type: Type.STRING },
        },
        required: [
          "detectedLanguage",
          "name",
          "nameUrdu",
          "trade",
          "tradeUrdu",
          "areaCity",
          "areaCityUrdu",
          "experience",
          "experienceUrdu",
          "phone",
          "email",
          "pin",
          "urduConfirmation",
          "spokenConfirmation",
        ],
      },
    },
  }));

  const parsed = parseGeminiJson<Record<string, string | undefined>>(
    response.text
  );
  const detectedLang = normalizeConcreteLanguage(
    parsed.detectedLanguage?.toLowerCase()
  );
  const responseLanguage: ConcreteLanguage =
    detectedLang !== "urdu" ? detectedLang : fallbackLang;

  let cleanPhone = (parsed.phone || "").trim();
  if (cleanPhone) {
    let digits = cleanPhone.replace(/[^0-9]/g, "");
    if (digits.startsWith("92") && digits.length >= 12) {
      digits = `0${digits.slice(2)}`;
    } else if (digits.length === 10 && digits.startsWith("3")) {
      digits = `0${digits}`;
    }
    if (digits.length === 11 && digits.startsWith("03")) {
      cleanPhone = `${digits.slice(0, 4)}-${digits.slice(4)}`;
    } else if (digits.length >= 7) {
      cleanPhone = digits;
    }
  }

  const cleanPin = (parsed.pin || "").replace(/[^0-9]/g, "").slice(0, 6);

  const confirmationText =
    parsed.urduConfirmation?.trim() ||
    (await translateUrduTextForSpeechClient(
      "آپ کی تفصیلات فارم میں بھر دی گئی ہیں، اب نیچے اکاؤنٹ بنائیں بٹن دبائیں۔",
      responseLanguage
    ));

  return {
    detectedLanguage: detectedLang,
    responseLanguage,
    name: parsed.name?.trim() || "",
    nameUrdu: parsed.nameUrdu?.trim() || "",
    trade: parsed.trade?.trim() || "",
    tradeUrdu: parsed.tradeUrdu?.trim() || "",
    areaCity: parsed.areaCity?.trim() || "",
    areaCityUrdu: parsed.areaCityUrdu?.trim() || "",
    experience: parsed.experience?.trim() || "Tajurbakar",
    experienceUrdu: parsed.experienceUrdu?.trim() || "تجربہ کار",
    phone: cleanPhone,
    email: parsed.email?.trim() || "",
    pin: cleanPin,
    urduConfirmation: confirmationText,
    spokenConfirmation:
      parsed.spokenConfirmation?.trim() ||
      "Details bhar di gayi hain, ab Account Banayein dabayein.",
  };
}

export async function verifyWorkPhotoClient(params: {
  imageBase64: string;
  mimeType?: string;
  workDescription: string;
  workDescriptionUrdu?: string;
  customerName?: string;
  preferredLanguage?: AppLanguage;
}): Promise<{
  verified: boolean;
  responseLanguage: ConcreteLanguage;
  confidenceNote: string;
  urduFeedback: string;
}> {
  const targetLang = normalizeConcreteLanguage(params.preferredLanguage);
  if (!params.imageBase64) {
    throw new Error("براہ کرم پہلے مکمل کام کی تصویر کھینچیں یا منتخب کریں۔");
  }
  const cleanDesc = params.workDescription.trim();
  if (!cleanDesc) {
    throw new Error("تصدیق کے لیے کام کی تفصیل موجود ہونا ضروری ہے۔");
  }

  const systemInstruction = `You are a fair, practical field inspector for "Meri Awaaz" in Pakistan, verifying whether an after-work photo uploaded by a skilled worker (plumber, electrician, mason, painter) genuinely matches the claimed job description.
Check if the photo shows plumbing, geyser, water pump/motor, pipes, bathroom fittings, electrical wiring/breakers/UPS, masonry/wall/tiles/plaster, or painting work relevant to the claimed description.
Be realistic: home repair photos in Pakistan may be taken in low light or tight spaces, so approve (verified: true) if the visible objects/fixtures match the trade and job description. Reject (verified: false) ONLY if the photo is clearly unrelated (e.g., selfie, food, landscape, blank dark image, computer screen, or completely wrong trade).`;

  const promptText = `Claimed work description: "${cleanDesc}"${
    params.workDescriptionUrdu ? ` (${params.workDescriptionUrdu})` : ""
  }${params.customerName ? ` for customer "${params.customerName}"` : ""}.
Does this photo plausibly show the relevant installation, repair, or completed work?
Return JSON:
- verified: boolean
- confidenceNote: short 1-sentence Roman Urdu note describing what is seen in the photo
- urduFeedback: short 1-sentence spoken feedback strictly in ${getLanguageScriptGuide(targetLang)} (if verified is true, congratulate the worker that the job is verified; if verified is false, politely explain that the photo does not match the claimed work).`;

  const response = await generateWithModelFallback(() => ({
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: params.mimeType || "image/jpeg",
            data: params.imageBase64,
          },
        },
        { text: promptText },
      ],
    },
    config: {
      systemInstruction,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          verified: { type: Type.BOOLEAN },
          confidenceNote: { type: Type.STRING },
          urduFeedback: { type: Type.STRING },
        },
        required: ["verified", "confidenceNote", "urduFeedback"],
      },
    },
  }));

  const parsed = parseGeminiJson<{
    verified?: boolean;
    confidenceNote?: string;
    urduFeedback?: string;
  }>(response.text);

  const isVerified = Boolean(parsed.verified);
  const fallbackFeedback = isVerified
    ? await translateUrduTextForSpeechClient(
        "مبارک ہو، یہ کام گاہک سے تصدیق ہو گیا ہے",
        targetLang
      )
    : await translateUrduTextForSpeechClient(
        "یہ تصویر کام کی تفصیل سے میل نہیں کھاتی، براہ کرم درست تصویر کھینچیں۔",
        targetLang
      );

  return {
    verified: isVerified,
    responseLanguage: targetLang,
    confidenceNote:
      parsed.confidenceNote?.trim() ||
      (isVerified
        ? "Tasveer kaam ki tafseel se match karti hai."
        : "Tasveer is kaam ki tafseel se match nahi karti."),
    urduFeedback: parsed.urduFeedback?.trim() || fallbackFeedback,
  };
}

export async function extractReviewVoiceClient(params: {
  text?: string;
  audioBase64?: string;
  mimeType?: string;
  ratingHint?: number;
  customerName?: string;
  workDescription?: string;
  preferredLanguage?: AppLanguage;
}): Promise<{
  detectedLanguage: ConcreteLanguage;
  responseLanguage: ConcreteLanguage;
  rating: number;
  reviewText: string;
  reviewTextUrdu: string;
  urduConfirmation: string;
}> {
  const cleanText = params.text?.trim() || "";
  const hasAudio = Boolean(params.audioBase64);
  const fallbackLang = normalizeConcreteLanguage(params.preferredLanguage);

  if (!cleanText && !hasAudio) {
    throw new Error("براہ کرم گاہک کی رائے بولیں یا لکھیں۔");
  }

  const ratingHintVal = Math.min(
    5,
    Math.max(1, Math.round(Number(params.ratingHint) || 5))
  );

  const systemInstruction = `You are "Meri Awaaz", helping a Pakistani customer leave a short, honest, natural review (رائے) for a skilled worker's portfolio.
Listen to or read the customer's feedback in Pashto (پښتو), Saraiki (سرائیکی), Punjabi (پنجابی), Sindhi (سنڌي), Urdu (اردو), or Roman Urdu.
Preferred UI Language (when customer speaks Urdu/Roman Urdu): ${fallbackLang} (${getLanguageScriptGuide(fallbackLang)}).

Extract structured JSON:
- detectedLanguage: "pashto" | "saraiki" | "punjabi" | "sindhi" | "urdu"
- rating: integer 1 to 5 based on how happy the customer sounds (if unclear or ${ratingHintVal} was selected, use ${ratingHintVal}).
- reviewText: clean, short 1-sentence Roman Urdu feedback (e.g., "Bohat acha aur safai se kaam kiya"). Do NOT mention any money or PKR amounts.
- reviewTextUrdu: natural 1-sentence feedback written strictly in pure Urdu/matched script (e.g., "بہت اچھا اور صفائی سے کام کیا" or in Sindhi "تمام سٺو ۽ صفائي سان ڪم ڪيو"). Do NOT mention any money or PKR amounts.
- urduConfirmation: short thank-you confirmation strictly in the matched language script ONLY (if Sindhi, write strictly in ${getLanguageScriptGuide("sindhi")}).`;

  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [];
  if (hasAudio && params.audioBase64) {
    parts.push({
      inlineData: {
        mimeType: params.mimeType || "audio/webm",
        data: params.audioBase64,
      },
    });
    parts.push({
      text: `Customer "${params.customerName || "Gahak"}" reviewing work "${params.workDescription || "Kaam"}". Listen to the customer's voice review (Pashto/Saraiki/Punjabi/Sindhi/Urdu) and extract JSON.`,
    });
  } else {
    parts.push({
      text: `Customer "${params.customerName || "Gahak"}" review for "${params.workDescription || "Kaam"}": "${cleanText}". Extract JSON.`,
    });
  }

  const response = await generateWithModelFallback(() => ({
    contents: { parts },
    config: {
      systemInstruction,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          detectedLanguage: { type: Type.STRING },
          rating: { type: Type.NUMBER },
          reviewText: { type: Type.STRING },
          reviewTextUrdu: { type: Type.STRING },
          urduConfirmation: { type: Type.STRING },
        },
        required: [
          "detectedLanguage",
          "rating",
          "reviewText",
          "reviewTextUrdu",
          "urduConfirmation",
        ],
      },
    },
  }));

  const parsed = parseGeminiJson<{
    detectedLanguage?: string;
    rating?: number;
    reviewText?: string;
    reviewTextUrdu?: string;
    urduConfirmation?: string;
  }>(response.text);

  const detectedLang = normalizeConcreteLanguage(
    parsed.detectedLanguage?.toLowerCase()
  );
  const responseLanguage: ConcreteLanguage =
    detectedLang !== "urdu" ? detectedLang : fallbackLang;

  const finalRating = Math.min(
    5,
    Math.max(1, Math.round(Number(parsed.rating) || ratingHintVal))
  );

  const confirmation =
    parsed.urduConfirmation?.trim() ||
    (await translateUrduTextForSpeechClient(
      "گاہک کی رائے محفوظ ہو گئی ہے، شکریہ۔",
      responseLanguage
    ));

  return {
    detectedLanguage: detectedLang,
    responseLanguage,
    rating: finalRating,
    reviewText:
      parsed.reviewText?.trim() ||
      cleanText ||
      "Bohat acha aur safai se kaam kiya",
    reviewTextUrdu:
      parsed.reviewTextUrdu?.trim() || "بہت اچھا اور صفائی سے کام کیا",
    urduConfirmation: confirmation,
  };
}

export async function extractJobPaymentVoiceClient(params: {
  audioBase64?: string;
  mimeType?: string;
  text?: string;
  totalAmount?: number;
  preferredLanguage?: AppLanguage;
}): Promise<{
  detectedLanguage: ConcreteLanguage;
  responseLanguage: ConcreteLanguage;
  paidAmount: number;
  pendingAmount: number;
  transcript: string;
  urduConfirmation: string;
}> {
  const cleanText = params.text?.trim() || "";
  const hasAudio = Boolean(params.audioBase64);
  const fallbackLang = normalizeConcreteLanguage(params.preferredLanguage);
  const safeTotal = Math.max(0, Math.round(Number(params.totalAmount) || 0));

  if (!cleanText && !hasAudio) {
    throw new Error(
      "براہ کرم بول کر بتائیں کہ کتنے پیسے وصول ہوئے اور کتنے باقی ہیں۔"
    );
  }

  const systemInstruction = `You are "Meri Awaaz", helping a Pakistani skilled worker record how much payment was received now ("Wasool / Paid Now") vs remaining balance ("Baqi / Pending Udhaar") after finishing a job.
Total Agreed Job Amount: ${safeTotal} PKR.
Listen to or read the worker's statement in Pashto (پښتو), Saraiki (سرائیکی), Punjabi (پنجابی), Sindhi (سنڌي), Urdu (اردو), or Roman Urdu.
Preferred UI Language (when speaking Urdu/Roman Urdu): ${fallbackLang} (${getLanguageScriptGuide(fallbackLang)}).

Examples against Total ${safeTotal} PKR:
- "3000 wasool ho gaye, 1500 baqi hain" -> paidAmount: 3000, pendingAmount: ${Math.max(0, safeTotal - 3000)}
- "ٽي هزار ملي ويا، هڪ هزار باقي آهي" (Sindhi) -> paidAmount: 3000, pendingAmount: ${Math.max(0, safeTotal - 3000)}, detectedLanguage: "sindhi"
- "Poore paise mil gaye" / "Sab wasool ho gaya" / "سڀ پئسا ملي ويا" -> paidAmount: ${safeTotal}, pendingAmount: 0
- "Kuch nahi mila, sab udhaar hai" / "Abhi baqi hain" / "سڀ اوڌار آهي" -> paidAmount: 0, pendingAmount: ${safeTotal}
- "Sirf 2000 diye hain" / "رڳو ٻه هزار مليا آهن" -> paidAmount: 2000, pendingAmount: ${Math.max(0, safeTotal - 2000)}
- "1000 baqi chhore hain" / "هڪ هزار باقي رهيل آهي" -> pendingAmount: 1000, paidAmount: ${Math.max(0, safeTotal - 1000)}

Rules:
- Detect exact language spoken: "pashto", "saraiki", "punjabi", "sindhi", or "urdu".
- Compute paidAmount (integer 0..${safeTotal}) and pendingAmount = ${safeTotal} - paidAmount (if safeTotal > 0, paidAmount + pendingAmount MUST equal ${safeTotal}).
- Write "transcript" concisely summarizing what was heard in Roman Urdu (e.g. "3,000 wasool, 1,500 baqi").
- If detectedLanguage is "sindhi", write "urduConfirmation" strictly in ${getLanguageScriptGuide("sindhi")}; otherwise write strictly in the detected language script confirming how much goes into Mera Wallet (Wasool) and how much goes into Hisaab Kitaab (Baqi).`;

  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [];
  if (hasAudio && params.audioBase64) {
    parts.push({
      inlineData: {
        mimeType: params.mimeType || "audio/webm",
        data: params.audioBase64,
      },
    });
    parts.push({
      text: `Total job amount is ${safeTotal} PKR. Listen to the worker's spoken payment split in Urdu, Punjabi, Pashto, Saraiki, or Sindhi (how much was paid now vs how much is pending) and return JSON.`,
    });
  } else {
    parts.push({
      text: `Total job amount is ${safeTotal} PKR. Worker statement: "${cleanText}". Extract paidAmount, pendingAmount, transcript, language, and urduConfirmation.`,
    });
  }

  const response = await generateWithModelFallback((model) => ({
    contents: { parts },
    config: {
      ...(model === "gemini-4-hydrogen"
        ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
        : {}),
      systemInstruction,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          detectedLanguage: { type: Type.STRING },
          paidAmount: { type: Type.NUMBER },
          pendingAmount: { type: Type.NUMBER },
          transcript: { type: Type.STRING },
          urduConfirmation: { type: Type.STRING },
        },
        required: [
          "detectedLanguage",
          "paidAmount",
          "pendingAmount",
          "transcript",
          "urduConfirmation",
        ],
      },
    },
  }));

  const parsed = parseGeminiJson<{
    detectedLanguage?: string;
    paidAmount?: number;
    pendingAmount?: number;
    transcript?: string;
    urduConfirmation?: string;
  }>(response.text);

  const detectedLang = normalizeConcreteLanguage(
    parsed.detectedLanguage?.toLowerCase()
  );
  const responseLanguage: ConcreteLanguage =
    detectedLang !== "urdu" ? detectedLang : fallbackLang;

  let paidAmount = Math.max(0, Math.round(Number(parsed.paidAmount) || 0));
  const rawPending = Math.max(0, Math.round(Number(parsed.pendingAmount) || 0));
  if (safeTotal > 0) {
    if (paidAmount === 0 && rawPending > 0 && rawPending <= safeTotal) {
      paidAmount = Math.max(0, safeTotal - rawPending);
    }
    paidAmount = Math.min(safeTotal, paidAmount);
  }
  const pendingAmount =
    safeTotal > 0 ? Math.max(0, safeTotal - paidAmount) : rawPending;

  const defaultMsg =
    pendingAmount > 0
      ? `${paidAmount} روپے وصول درج ہو گئے ہیں اور ${pendingAmount} روپے باقی حساب کتاب میں لکھ دیے گئے ہیں۔`
      : `پورے ${paidAmount} روپے وصول درج ہو گئے ہیں۔`;

  const urduConfirmation =
    parsed.urduConfirmation?.trim() ||
    (await translateUrduTextForSpeechClient(defaultMsg, responseLanguage));

  return {
    detectedLanguage: detectedLang,
    responseLanguage,
    paidAmount,
    pendingAmount,
    transcript:
      parsed.transcript?.trim() ||
      `${paidAmount.toLocaleString()} wasool, ${pendingAmount.toLocaleString()} baqi`,
    urduConfirmation,
  };
}
