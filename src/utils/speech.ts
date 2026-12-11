import {
  generateTtsSpeechAudioClient,
  translateUrduTextForSpeechClient,
} from "../services/geminiClient";

export function formatPKR(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  return `Rs ${safe.toLocaleString("en-PK")}`;
}

const URDU_UNITS: Record<number, string> = {
  0: "صفر",
  1: "ایک",
  2: "دو",
  3: "تین",
  4: "چار",
  5: "پانچ",
  6: "چھ",
  7: "سات",
  8: "آٹھ",
  9: "نو",
  10: "دس",
  11: "گیارہ",
  12: "بارہ",
  13: "تیرہ",
  14: "چودہ",
  15: "پندرہ",
  16: "سولہ",
  17: "سترہ",
  18: "اٹھارہ",
  19: "انیس",
  20: "بیس",
  21: "اکیس",
  22: "بائیس",
  23: "تئیس",
  24: "چوبیس",
  25: "پچیس",
  26: "چھبیس",
  27: "ستائیس",
  28: "اٹھائیس",
  29: "انتیس",
  30: "تیس",
  31: "اکتیس",
  32: "بتیس",
  33: "تینتیس",
  34: "چونتیس",
  35: "پینتیس",
  36: "چھتیس",
  37: "سینتیس",
  38: "اڑتیس",
  39: "انتالیس",
  40: "چالیس",
  41: "اکتالیس",
  42: "بیالیس",
  43: "تینتالیس",
  44: "چوالیس",
  45: "پینتالیس",
  46: "چھیالیس",
  47: "سینتالیس",
  48: "اڑتالیس",
  49: "انچاس",
  50: "پچاس",
  51: "اکیاون",
  52: "باون",
  53: "ترپن",
  54: "چون",
  55: "پچپن",
  56: "چھپن",
  57: "ستاون",
  58: "اٹھاون",
  59: "انسٹھ",
  60: "ساٹھ",
  61: "اکسٹھ",
  62: "باسٹھ",
  63: "ترسٹھ",
  64: "چونسٹھ",
  65: "پینسٹھ",
  66: "چھیاسٹھ",
  67: "سڑسٹھ",
  68: "اڑسٹھ",
  69: "انہتر",
  70: "ستر",
  71: "اکہتر",
  72: "بہتر",
  73: "تہتر",
  74: "چوہتر",
  75: "پچھتر",
  76: "چھہتر",
  77: "ستتر",
  78: "اٹھہتر",
  79: "اناسی",
  80: "اسی",
  81: "اکیاسی",
  82: "بیاسی",
  83: "تراسی",
  84: "چوراسی",
  85: "پچاسی",
  86: "چھیاسی",
  87: "ستاسی",
  88: "اٹھاسی",
  89: "نواسی",
  90: "نوے",
  91: "اکانوے",
  92: "بانوے",
  93: "ترانوے",
  94: "چورانوے",
  95: "پچانوے",
  96: "چھیانوے",
  97: "ستانوے",
  98: "اٹھانوے",
  99: "ننانوے",
};

export function numberToUrduWords(num: number): string {
  const n = Math.max(0, Math.round(num));
  if (n === 0) return URDU_UNITS[0];
  if (n < 100) return URDU_UNITS[n] ?? String(n);

  const parts: string[] = [];
  let rem = n;

  if (rem >= 100000) {
    const lakhs = Math.floor(rem / 100000);
    parts.push(`${lakhs < 100 ? URDU_UNITS[lakhs] : lakhs} لاکھ`);
    rem %= 100000;
  }

  if (rem >= 1000) {
    const thousands = Math.floor(rem / 1000);
    parts.push(`${thousands < 100 ? URDU_UNITS[thousands] : thousands} ہزار`);
    rem %= 1000;
  }

  if (rem >= 100) {
    const hundreds = Math.floor(rem / 100);
    parts.push(`${URDU_UNITS[hundreds]} سو`);
    rem %= 100;
  }

  if (rem > 0) {
    parts.push(URDU_UNITS[rem] ?? String(rem));
  }

  return parts.join(" ");
}

import type { AppLanguage, ConcreteLanguage } from "../types";

export interface LanguageOption {
  id: AppLanguage;
  label: string;
  native: string;
  welcomeSpeech: string;
  speechLang: ConcreteLanguage;
}

export const APP_LANGUAGES: readonly LanguageOption[] = [
  {
    id: "auto",
    label: "Auto",
    native: "Auto",
    welcomeSpeech:
      "اب آٹو موڈ آن ہے، آپ اردو، پنجابی، پشتو، سرائیکی یا سندھی میں بولیں، ایپ خود پہچان لے گی۔",
    speechLang: "urdu",
  },
  {
    id: "urdu",
    label: "Urdu",
    native: "اردو",
    welcomeSpeech: "اب آپ کی آواز اردو میں سنائی دے گی۔",
    speechLang: "urdu",
  },
  {
    id: "punjabi",
    label: "Punjabi",
    native: "پنجابی",
    welcomeSpeech: "ہن تہاڈی آواز پنجابی وچ سنائی دیوے گی۔",
    speechLang: "punjabi",
  },
  {
    id: "pashto",
    label: "Pashto",
    native: "پښتو",
    welcomeSpeech: "اوس به ستاسو غږ په پښتو کې اورېدل کېږي۔",
    speechLang: "pashto",
  },
  {
    id: "saraiki",
    label: "Saraiki",
    native: "سرائیکی",
    welcomeSpeech: "ہݨ تہاݙی آواز سرائیکی وچ سݨائی ݙیسی۔",
    speechLang: "saraiki",
  },
  {
    id: "sindhi",
    label: "Sindhi",
    native: "سنڌي",
    welcomeSpeech: "هاڻي توهان جو آواز سنڌي ۾ ٻڌڻ ۾ ايندو.",
    speechLang: "sindhi",
  },
] as const;

const LANG_STORAGE_KEY = "meri-awaaz-lang-v2";

export function isConcreteLanguage(val: unknown): val is ConcreteLanguage {
  return (
    val === "urdu" ||
    val === "punjabi" ||
    val === "pashto" ||
    val === "saraiki" ||
    val === "sindhi"
  );
}

function isValidAppLanguage(val: unknown): val is AppLanguage {
  return val === "auto" || isConcreteLanguage(val);
}

function loadInitialLanguage(): AppLanguage {
  if (typeof window === "undefined") return "auto";
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    return isValidAppLanguage(saved) ? saved : "auto";
  } catch {
    return "auto";
  }
}

let activeLanguage: AppLanguage = loadInitialLanguage();
let lastDetectedConcreteLanguage: ConcreteLanguage = "urdu";
type LanguageListener = (lang: AppLanguage) => void;
const languageListeners = new Set<LanguageListener>();

export function getAppLanguage(): AppLanguage {
  return activeLanguage;
}

export function getEffectiveSpeechLanguage(): ConcreteLanguage {
  return activeLanguage === "auto"
    ? lastDetectedConcreteLanguage
    : activeLanguage;
}

export function setAppLanguage(lang: AppLanguage): void {
  if (!isValidAppLanguage(lang)) return;
  if (lang === "auto") {
    lastDetectedConcreteLanguage = "urdu";
  }
  if (lang === activeLanguage) return;
  activeLanguage = lang;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // ignore storage errors
    }
  }
  languageListeners.forEach((fn) => fn(activeLanguage));
}

export function applyDetectedSpeechLanguage(detected: unknown): ConcreteLanguage {
  const concrete: ConcreteLanguage = isConcreteLanguage(detected)
    ? detected
    : getEffectiveSpeechLanguage();

  if (activeLanguage === "auto") {
    lastDetectedConcreteLanguage = concrete;
  } else if (concrete !== "urdu" && concrete !== activeLanguage) {
    setAppLanguage(concrete);
  }
  return concrete;
}

export function subscribeAppLanguage(listener: LanguageListener): () => void {
  languageListeners.add(listener);
  return () => {
    languageListeners.delete(listener);
  };
}

export type SpeechStatus = "idle" | "loading" | "playing";

export interface SpeechStateSnapshot {
  activeKey: string | null;
  status: SpeechStatus;
}

type SpeechListener = (snapshot: SpeechStateSnapshot) => void;

let activeAudio: HTMLAudioElement | null = null;
let activeObjectUrl: string | null = null;
let activeAbortController: AbortController | null = null;
let currentState: SpeechStateSnapshot = { activeKey: null, status: "idle" };
const audioBlobCache = new Map<string, Blob>();
const listeners = new Set<SpeechListener>();

function createWavBlobFromAudio(audioBytes: Uint8Array, mimeType?: string): Blob {
  if (
    audioBytes.length >= 44 &&
    audioBytes[0] === 0x52 &&
    audioBytes[1] === 0x49 &&
    audioBytes[2] === 0x46 &&
    audioBytes[3] === 0x46
  ) {
    return new Blob([audioBytes.slice().buffer], { type: "audio/wav" });
  }

  const rateMatch = mimeType?.match(/rate=(\d+)/i);
  const sampleRate = rateMatch ? Number(rateMatch[1]) || 24000 : 24000;
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = audioBytes.byteLength;

  const wavBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(wavBuffer);
  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(36, "data");
  view.setUint32(40, dataSize, true);

  new Uint8Array(wavBuffer, 44).set(audioBytes);
  return new Blob([wavBuffer], { type: "audio/wav" });
}

function revokeActiveObjectUrl(): void {
  if (activeObjectUrl) {
    try {
      URL.revokeObjectURL(activeObjectUrl);
    } catch {
      // ignore revoke errors
    }
    activeObjectUrl = null;
  }
}

function setCachedAudioBlob(key: string, blob: Blob): void {
  if (audioBlobCache.size >= 60) {
    const firstKey = audioBlobCache.keys().next().value;
    if (firstKey) audioBlobCache.delete(firstKey);
  }
  audioBlobCache.set(key, blob);
}

function updateSpeechState(next: SpeechStateSnapshot) {
  currentState = next;
  listeners.forEach((fn) => fn(currentState));
}

let currentSpeechError: string | null = null;
type SpeechErrorListener = (error: string | null) => void;
const speechErrorListeners = new Set<SpeechErrorListener>();

function updateSpeechError(error: string | null) {
  currentSpeechError = error;
  speechErrorListeners.forEach((fn) => fn(currentSpeechError));
}

export function getSpeechError(): string | null {
  return currentSpeechError;
}

export function clearSpeechError(): void {
  updateSpeechError(null);
}

export function subscribeSpeechError(listener: SpeechErrorListener): () => void {
  speechErrorListeners.add(listener);
  return () => {
    speechErrorListeners.delete(listener);
  };
}

export function getSpeechState(): SpeechStateSnapshot {
  return currentState;
}

export function subscribeSpeechState(listener: SpeechListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function stopSpeaking(): void {
  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
  }
  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {
      // ignore audio stop errors
    }
    activeAudio = null;
  }
  revokeActiveObjectUrl();
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore Web Speech cancel errors
    }
  }
  updateSpeechState({ activeKey: null, status: "idle" });
}

export interface SpeakOptions {
  key?: string;
  enabled?: boolean;
  language?: AppLanguage;
  skipTranslation?: boolean;
  silentOnError?: boolean;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (message: string) => void;
}

let sharedAudioCtx: AudioContext | null = null;

export function playMessageChime(): void {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    if (!sharedAudioCtx || sharedAudioCtx.state === "closed") {
      sharedAudioCtx = new AudioCtx();
    }
    const ctx = sharedAudioCtx;
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const notes = [
      { freq: 587.33, start: now, dur: 0.14 },
      { freq: 880.0, start: now + 0.11, dur: 0.22 },
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(note.freq, note.start);
      gain.gain.setValueAtTime(0.0001, note.start);
      gain.gain.exponentialRampToValueAtTime(0.075, note.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, note.start + note.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(note.start);
      osc.stop(note.start + note.dur + 0.02);
    }
  } catch {
    // ignore Web Audio restrictions
  }
}

function speakWithWebSpeechFallback(
  text: string,
  key: string,
  onEnd?: () => void
): boolean {
  if (
    typeof window === "undefined" ||
    !("speechSynthesis" in window) ||
    typeof SpeechSynthesisUtterance === "undefined"
  ) {
    return false;
  }

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "ur-PK";
    utterance.rate = 0.96;

    const voices = window.speechSynthesis.getVoices?.() || [];
    const preferredVoice =
      voices.find((v) => /^ur/i.test(v.lang)) ||
      voices.find((v) => /^hi/i.test(v.lang)) ||
      voices.find((v) => /^ar/i.test(v.lang));
    if (preferredVoice) {
      utterance.voice = preferredVoice;
      utterance.lang = preferredVoice.lang;
    }

    utterance.onend = () => {
      updateSpeechState({ activeKey: null, status: "idle" });
      onEnd?.();
    };
    utterance.onerror = () => {
      updateSpeechState({ activeKey: null, status: "idle" });
      onEnd?.();
    };

    updateSpeechError(null);
    updateSpeechState({ activeKey: key, status: "playing" });
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export async function speakUrduAudio(
  urduText: string,
  options: SpeakOptions = {}
): Promise<void> {
  const {
    key = urduText,
    enabled = true,
    language,
    skipTranslation = false,
    silentOnError = false,
    onStart,
    onEnd,
    onError,
  } = options;
  if (!enabled) return;

  const cleanText = urduText.trim();
  if (!cleanText) return;

  const rawLanguage = language ?? getAppLanguage();
  const targetLanguage =
    rawLanguage === "auto" ? getEffectiveSpeechLanguage() : rawLanguage;
  const compositeCacheKey = `${targetLanguage}:${skipTranslation ? "raw" : "auto"}:${cleanText}`;

  // Toggle off if user taps the currently active speaker button
  if (currentState.activeKey === key && currentState.status !== "idle") {
    stopSpeaking();
    onEnd?.();
    return;
  }

  stopSpeaking();

  const controller = new AbortController();
  activeAbortController = controller;
  updateSpeechState({ activeKey: key, status: "loading" });

  let fallbackSpokenText = cleanText;

  try {
    onStart?.();

    let wavBlob = audioBlobCache.get(compositeCacheKey);
    if (!wavBlob) {
      if (targetLanguage !== "urdu" && !skipTranslation) {
        try {
          fallbackSpokenText = await translateUrduTextForSpeechClient(
            cleanText,
            targetLanguage
          );
        } catch {
          fallbackSpokenText = cleanText;
        }
      }

      if (controller.signal.aborted) return;

      const ttsResult = await generateTtsSpeechAudioClient({
        text: fallbackSpokenText,
        language: targetLanguage,
        skipTranslation: true,
      });

      if (controller.signal.aborted) return;

      fallbackSpokenText = ttsResult.spokenText || fallbackSpokenText;
      wavBlob = createWavBlobFromAudio(ttsResult.audioBytes, ttsResult.mimeType);
      setCachedAudioBlob(compositeCacheKey, wavBlob);
    }

    if (controller.signal.aborted) return;

    const blobUrl = URL.createObjectURL(wavBlob);
    activeObjectUrl = blobUrl;

    const audio = new Audio(blobUrl);
    audio.preload = "auto";
    activeAudio = audio;
    updateSpeechError(null);
    updateSpeechState({ activeKey: key, status: "playing" });

    audio.onended = () => {
      if (activeAudio === audio) {
        activeAudio = null;
      }
      revokeActiveObjectUrl();
      updateSpeechState({ activeKey: null, status: "idle" });
      onEnd?.();
    };

    audio.onerror = () => {
      if (activeAudio === audio) {
        activeAudio = null;
      }
      revokeActiveObjectUrl();
      if (speakWithWebSpeechFallback(fallbackSpokenText, key, onEnd)) {
        return;
      }
      updateSpeechState({ activeKey: null, status: "idle" });
      onEnd?.();
      const playErr = "آڈیو چلانے میں مسئلہ آیا۔";
      if (!silentOnError) {
        updateSpeechError(playErr);
      }
      onError?.(playErr);
    };

    await audio.play();
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return;
    }
    revokeActiveObjectUrl();
    if (speakWithWebSpeechFallback(fallbackSpokenText, key, onEnd)) {
      return;
    }
    updateSpeechState({ activeKey: null, status: "idle" });
    onEnd?.();
    const errMessage =
      err instanceof Error ? err.message : "آواز چلانے میں مسئلہ آیا۔";
    if (!silentOnError) {
      updateSpeechError(errMessage);
    }
    onError?.(errMessage);
  } finally {
    if (activeAbortController === controller) {
      activeAbortController = null;
    }
  }
}
