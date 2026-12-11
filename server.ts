import "dotenv/config";
import express from "express";
import type { Request, Response } from "express";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");
const DATA_DIR = path.resolve(__dirname, ".data");
const STORE_FILE = path.resolve(DATA_DIR, "store.json");
const revokedTokenIds = new Set<string>();

type AccountRole = "worker" | "customer";

interface StoredAccount {
  userId: string;
  identifierDisplay: string;
  identifierType: "phone" | "email";
  role?: AccountRole;
  pinSalt?: string;
  pinHash?: string;
  createdAt: string;
}

type AvailabilityStatus = "online" | "booked" | "offline";

interface StoredWorkspace {
  profile: {
    id: string;
    userId?: string;
    name: string;
    nameUrdu: string;
    trade: string;
    tradeUrdu: string;
    areaCity: string;
    areaCityUrdu: string;
    experience: string;
    experienceUrdu: string;
    phone: string;
    email?: string;
    avatarUrl?: string;
    availabilityStatus?: AvailabilityStatus;
    liveAreaNote?: string;
    liveAreaNoteUrdu?: string;
    activeAcceptedJobId?: string;
    activeAcceptedJobTitle?: string;
  };
  khataEntries: Array<Record<string, unknown>>;
  appliedJobIds: string[];
  completedJobs?: Array<Record<string, unknown>>;
}

interface StoredJob {
  id: string;
  trade: "Plumber" | "Electrician" | "Mason" | "Painter" | "Technician";
  title: string;
  titleUrdu: string;
  area: string;
  city: string;
  payLabel: string;
  payAmount: number;
  duration: string;
  posterUserId: string;
  posterName: string;
  posterNameUrdu?: string;
  posterProfileId?: string;
  posterAvatarUrl?: string;
  experience?: string;
  experienceUrdu?: string;
  verifiedJobsCount?: number;
  recentWork?: Array<Record<string, unknown>>;
  phone: string;
  description: string;
  descriptionUrdu: string;
  postedAgo: string;
  createdAt: string;
  urgent?: boolean;
  status: "open" | "accepted" | "completed";
  targetWorkerUserId?: string;
  targetWorkerName?: string;
  acceptedByUserId?: string;
  acceptedByName?: string;
  acceptedByNameUrdu?: string;
  acceptedByPhone?: string;
  acceptedByAvatarUrl?: string;
  acceptedAt?: string;
  completedAt?: string;
}

interface StoredChatMessage {
  id: string;
  conversationId: string;
  jobId?: string;
  senderUserId: string;
  senderRole: AccountRole;
  senderName: string;
  recipientUserId: string;
  kind: "text" | "voice";
  text: string;
  textUrdu?: string;
  audioBase64?: string;
  audioMimeType?: string;
  durationSeconds?: number;
  createdAt: string;
}

interface AppStore {
  accounts: Record<string, StoredAccount>;
  workspaces: Record<string, StoredWorkspace>;
  jobs: StoredJob[];
  messages: StoredChatMessage[];
  seedReviews?: Record<
    string,
    Record<
      string,
      { rating: number; text: string; textUrdu?: string; createdAt: string }
    >
  >;
}

const LEGACY_DEMO_IDS = ["03001111111", "03002222222"];

function makeConversationId(userA: string, userB: string): string {
  return [userA, userB].sort().join("__");
}

function formatRelativeAgo(isoString: string): string {
  const ts = Date.parse(isoString);
  if (!Number.isFinite(ts)) return "Abhi";
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (diffMin < 1) return "Abhi";
  if (diffMin < 60) return `${diffMin} min pehle`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} ghante pehle`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay} din pehle`;
}

function loadStore(): AppStore {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  let store: AppStore = {
    accounts: {},
    workspaces: {},
    jobs: [],
    messages: [],
    seedReviews: {},
  };
  if (fs.existsSync(STORE_FILE)) {
    try {
      const raw = fs.readFileSync(STORE_FILE, "utf-8");
      const parsed = JSON.parse(raw) as Partial<AppStore>;
      store = {
        accounts: parsed.accounts || {},
        workspaces: parsed.workspaces || {},
        jobs: Array.isArray(parsed.jobs) ? parsed.jobs : [],
        messages: Array.isArray(parsed.messages) ? parsed.messages : [],
        seedReviews: parsed.seedReviews || {},
      };
    } catch {
      store = {
        accounts: {},
        workspaces: {},
        jobs: [],
        messages: [],
        seedReviews: {},
      };
    }
  }

  let dirty = false;
  for (const legacyId of LEGACY_DEMO_IDS) {
    if (store.accounts[legacyId]) {
      delete store.accounts[legacyId];
      dirty = true;
    }
    if (store.workspaces[legacyId]) {
      delete store.workspaces[legacyId];
      dirty = true;
    }
  }

  if (store.seedReviews && Object.keys(store.seedReviews).length > 0) {
    store.seedReviews = {};
    dirty = true;
  }

  for (const [uid, ws] of Object.entries(store.workspaces)) {
    if (ws?.profile && !ws.profile.userId) {
      ws.profile.userId = uid;
      dirty = true;
    }
    if (
      ws?.profile?.activeAcceptedJobId &&
      !store.jobs.some((j) => j.id === ws.profile.activeAcceptedJobId)
    ) {
      ws.profile.activeAcceptedJobId = undefined;
      ws.profile.activeAcceptedJobTitle = undefined;
      if (ws.profile.availabilityStatus === "booked") {
        ws.profile.availabilityStatus = "online";
      }
      dirty = true;
    }
  }

  if (dirty) {
    saveStore(store);
  }
  return store;
}

function saveStore(store: AppStore): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(STORE_FILE, JSON.stringify(store, null, 2), "utf-8");
}

function normalizeIdentifier(rawInput: string): {
  userId: string;
  identifierDisplay: string;
  identifierType: "phone" | "email";
} | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  if (trimmed.includes("@")) {
    const lower = trimmed.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lower)) return null;
    return {
      userId: lower,
      identifierDisplay: lower,
      identifierType: "email",
    };
  }

  let digits = trimmed.replace(/[^0-9]/g, "");
  if (digits.startsWith("92") && digits.length >= 12) {
    digits = `0${digits.slice(2)}`;
  }
  if (digits.length < 7 || digits.length > 15) return null;
  const formatted =
    digits.length === 11 && digits.startsWith("03")
      ? `${digits.slice(0, 4)}-${digits.slice(4)}`
      : trimmed;

  return {
    userId: digits,
    identifierDisplay: formatted,
    identifierType: "phone",
  };
}

function hashPin(pin: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(pin, salt, 64).toString("hex");
  return { salt, hash };
}

function verifyPin(pin: string, salt: string, expectedHash: string): boolean {
  const derived = crypto.scryptSync(pin, salt, 64);
  const expected = Buffer.from(expectedHash, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function signSessionToken(userId: string): string {
  const payload = {
    sub: userId,
    jti: crypto.randomBytes(12).toString("hex"),
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

function verifySessionToken(
  token: string
): { userId: string; jti: string } | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(encoded)
    .digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf-8")
    ) as { sub?: string; jti?: string; exp?: number };
    if (
      !parsed.sub ||
      !parsed.jti ||
      !parsed.exp ||
      parsed.exp < Date.now() ||
      revokedTokenIds.has(parsed.jti)
    ) {
      return null;
    }
    return { userId: parsed.sub, jti: parsed.jti };
  } catch {
    return null;
  }
}

function getTradeUrdu(trade: string): string {
  const lower = trade.toLowerCase();
  if (lower.includes("plumb")) return "پلمبر";
  if (lower.includes("elect")) return "الیکٹریشن";
  if (lower.includes("mason") || lower.includes("mistri")) return "راج مستری";
  if (lower.includes("paint")) return "پینٹر";
  if (
    lower.includes("tech") ||
    lower.includes("mech") ||
    lower.includes("ac") ||
    lower.includes("fridge")
  ) {
    return "ٹیکنیشن / مکینک";
  }
  if (lower.includes("customer") || lower.includes("gahak")) return "گاہک";
  return trade;
}

function normalizeTradeCategory(
  trade: string
): "Plumber" | "Electrician" | "Mason" | "Painter" | "Technician" {
  const lower = trade.toLowerCase();
  if (
    /elect|wiring|bijli|الیکٹریشن|بجلی/.test(lower)
  ) {
    return "Electrician";
  }
  if (/plumb|pipe|پلمبر/.test(lower)) {
    return "Plumber";
  }
  if (/mason|mistri|raj|مستری/.test(lower)) {
    return "Mason";
  }
  if (/paint|rang|پینٹر/.test(lower)) {
    return "Painter";
  }
  if (/tech|mech|ac|fridge|generator|ٹیکنیشن|مکینک/.test(lower)) {
    return "Technician";
  }
  return "Technician";
}

function toPublicUser(account: StoredAccount) {
  return {
    userId: account.userId,
    identifierDisplay: account.identifierDisplay,
    identifierType: account.identifierType,
    role: (account.role === "customer" ? "customer" : "worker") as AccountRole,
    hasPin: Boolean(account.pinHash),
    createdAt: account.createdAt,
  };
}

function sanitizeAvatarUrl(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 450_000) return undefined;
  if (!/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return undefined;
  }
  return trimmed;
}

function sanitizeAvailabilityStatus(raw: unknown): AvailabilityStatus {
  if (raw === "online" || raw === "booked" || raw === "offline") {
    return raw;
  }
  return "online";
}

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Dedicated v1beta client for Gemini TTS (speechMetadata & speechConfig require v1beta)
const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const TTS_CACHE_FILE = path.resolve(DATA_DIR, "tts-cache.json");
const ttsCache = new Map<string, { audioBase64: string; mimeType: string }>();
const ttsTranslationCache = new Map<string, string>();
const modelCooldownUntil = new Map<string, number>();

function loadDiskTtsCache(): void {
  try {
    if (!fs.existsSync(TTS_CACHE_FILE)) return;
    const raw = fs.readFileSync(TTS_CACHE_FILE, "utf-8");
    const parsed = JSON.parse(raw) as {
      audio?: Record<string, { audioBase64: string; mimeType: string }>;
      translations?: Record<string, string>;
    };
    if (parsed.audio) {
      for (const [k, v] of Object.entries(parsed.audio)) {
        if (v && typeof v.audioBase64 === "string" && typeof v.mimeType === "string") {
          ttsCache.set(k, v);
        }
      }
    }
    if (parsed.translations) {
      for (const [k, v] of Object.entries(parsed.translations)) {
        if (typeof v === "string") {
          ttsTranslationCache.set(k, v);
        }
      }
    }
  } catch {
    // ignore corrupt disk cache and rebuild lazily
  }
}

function saveDiskTtsCache(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const payload = {
      audio: Object.fromEntries(ttsCache.entries()),
      translations: Object.fromEntries(ttsTranslationCache.entries()),
    };
    fs.writeFileSync(TTS_CACHE_FILE, JSON.stringify(payload), "utf-8");
  } catch {
    // ignore disk cache write errors
  }
}

loadDiskTtsCache();

type ConcreteLanguage = "urdu" | "punjabi" | "pashto" | "saraiki" | "sindhi";
type AppLanguage = "auto" | ConcreteLanguage;

function isAutoLanguage(raw: unknown): boolean {
  return raw === "auto";
}

function normalizeConcreteLanguage(raw: unknown): ConcreteLanguage {
  if (
    raw === "pashto" ||
    raw === "saraiki" ||
    raw === "punjabi" ||
    raw === "sindhi" ||
    raw === "urdu"
  ) {
    return raw;
  }
  return "urdu";
}

function getLanguageScriptGuide(lang: ConcreteLanguage): string {
  switch (lang) {
    case "pashto":
      return `Natural Pakistani/KPK Pashto (پښتو) written strictly in pure Pashto script ONLY (use authentic Pashto letters like پ، ښ، ګ، ږ، څ، ځ، ډ، ړ، ڼ, NO Urdu/English words, spell all rupee numbers out in Pashto words—for example: "د اسلم د ګیزر کار ولیکل شو، ټول څلور زره پنځه سوه روپۍ دي او پنځلس سوه پاتې دي")`;
    case "saraiki":
      return `Natural Pakistani Saraiki (سرائیکی) written strictly in pure Saraiki script ONLY (use authentic Saraiki expressions & letters like ݙ، ڳ، ڄ، ݨ، ہن، ڳیا، بݨے، تہاݙا, NO English words, spell all rupee numbers out in Saraiki words—for example: "اسلم دا گیزر دا کھاتہ لکھیا ڳیا ہے، کل چار ہزار پنج سو روپے بݨے ہن تے پندرہ سو بقایا ہن")`;
    case "punjabi":
      return `Natural Pakistani Punjabi (پنجابی شاہ مکھی) written strictly in pure Punjabi Shahmukhi script ONLY (use natural Pakistani Punjabi expressions like کیتا گیا اے، بنے نیں، مل گئے نیں، باقی رہندے نیں، تہاڈا, NO English words, spell all rupee numbers out in Punjabi words)`;
    case "sindhi":
      return `Natural Pakistani Sindhi (سنڌي) written strictly in pure Perso-Arabic Sindhi script ONLY (use authentic Sindhi letters such as ٻ، ڀ، ٿ، ٺ، ٽ، ڄ، ڃ، ڇ، ڌ، ڊ، ڍ، ڏ، ڙ، ڦ، ڪ، ک، ڳ، گھ، ڱ، ڻ، ھ، ي، ۽ and authentic Sindhi grammar like آهي، آهن، ٿيا، ملي ويا، باقي آهي، توهان، منهنجو، جو ڪم؛ NO Urdu/English/Roman words; spell all rupee numbers out in Sindhi words like هڪ، ٻه، ٽي، چار، پنج، ڇهه، ست، اٺ، نو، ڏهه، سؤ، هزار، لک—for example: "اسلم جي گهر بجلي جو ڪم لکيو ويو آهي، ڪل چار هزار رپيا ٿيا، ٽي هزار ملي ويا آهن ۽ هڪ هزار باقي آهي")`;
    case "urdu":
    default:
      return `Natural Pakistani Urdu (اردو) written strictly in pure Urdu script ONLY (NO English or Roman Urdu words, spell all rupee numbers out in natural Urdu words)`;
  }
}

function getTtsSpeechStyle(lang: ConcreteLanguage): string {
  switch (lang) {
    case "pashto":
      return "Warm, clear, natural male native Pakistani Pashto speaker (Khyber Pakhtunkhwa accent) speaking respectfully to a skilled worker";
    case "saraiki":
      return "Warm, clear, natural male native Pakistani Saraiki speaker (Multan and South Punjab accent) speaking respectfully to a skilled worker";
    case "punjabi":
      return "Warm, clear, natural male native Pakistani Punjabi speaker speaking respectfully to a skilled worker";
    case "sindhi":
      return "Warm, clear, natural male native Pakistani Sindhi speaker (Sindh accent, clear authentic Sindhi pronunciation) speaking respectfully to a skilled worker";
    case "urdu":
    default:
      return "Warm, clear, natural male native Pakistani Urdu voice speaking respectfully to a skilled worker";
  }
}

const STATIC_UI_TRANSLATIONS: Record<Exclude<ConcreteLanguage, "urdu">, Record<string, string>> = {
  pashto: {
    "یہ حساب کتاب ہے، یہاں مائیک دبا کر بولیں اور اپنا حساب لکھیں":
      "دا حساب کتاب دی، دلته مائیک کېکاږئ، خبرې وکړئ او خپل حساب ولیکئ",
    "یہ کل خرچہ ہے، یہاں کام یا خراب چیز کی تصویر کھینچ کر سامان اور مزدوری کا اندازہ لگائیں":
      "دا ټول لګښت دی، دلته د کار یا خراب شي انځور واخلئ او د سامان او مزدورۍ اټکل وکړئ",
    "یہ کام ڈھونڈو ہے، یہاں بول کر اپنا ہنر اور علاقہ بتائیں تاکہ قریبی لوگ آپ کو کام کے لیے بلا سکیں":
      "دا کار ولټوئ دی، دلته خبرې وکړئ او خپل هنر او سیمه وښایاست چې نږدې خلک تاسو کار ته وبولي",
    "یہ میری پروفائل بٹن ہے، یہاں دبا کر بول کر اپنا کاریگر کارڈ بنائیں اور واٹس ایپ پر بھیجیں۔":
      "دا زما د پروفایل تڼۍ ده، دلته یې کېکاږئ، خبرې وکړئ او خپل د کاریګر کارډ جوړ کړئ او واټس ایپ ته یې واستوئ.",
    "اکاؤنٹ سے باہر نکلنے اور دوسرا اکاؤنٹ کھولنے کے لیے یہ لال بٹن دبائیں۔":
      "له اکاونټ څخه د وتلو او بل اکاونټ پرانیستلو لپاره دا سره تڼۍ کېکاږئ.",
    "مبارک ہو، یہ کام گاہک سے تصدیق ہو گیا ہے":
      "مبارک شه، دا کار د پېرودونکي له خوا تایید شو",
    "یہ حساب کتاب ہے، یہاں مائیک دبا کر بولیں اور اپنا حساب لکھیں۔ اوپر ہرے ڈبے میں آپ کا کل وصول اور لال ڈبے میں کل باقی ادھار لکھا ہے۔ نیا کھاتہ لکھنے یا پیسے اپڈیٹ کرنے کے لیے بیچ والا بڑا ہرا مائیک بٹن دبائیں، اور نیچے ہر گاہک کے کارڈ سے واٹس ایپ رسید بھیجیں۔":
      "دا حساب کتاب دی، دلته مائیک کېکاږئ او خپل حساب ولیکئ. پورته شین بکس کې ستاسو ټول ترلاسه شوي او سور بکس کې پاتې پور لیکل شوی دی. نوي حساب یا پیسو اپډیټ لپاره منځنۍ لویه شنه د مائیک تڼۍ کېکاږئ، او لاندې د هر پېرودونکي کارډ څخه واټس ایپ رسید واستوئ.",
    "یہ کل خرچہ ہے، یہاں کام یا خراب چیز کی تصویر کھینچ کر سامان اور مزدوری کا اندازہ لگائیں۔ پہلے کیمرہ کھولیں یا گیلری سے تصویر چنیں، پھر نیچے ہرا بٹن دبائیں۔ ہمارا سسٹم آپ کو مزدوری، سامان کی فہرست اور مشورہ بتائے گا۔":
      "دا ټول لګښت دی، دلته د کار یا خراب شي انځور واخلئ او د سامان او مزدورۍ اټکل وکړئ. لومړی کمره پرانیزئ یا له ګیلرۍ انځور وټاکئ، بیا لاندې شنه تڼۍ کېکاږئ.",
    "یہ کام ڈھونڈو ہے، یہاں بول کر اپنا ہنر اور علاقہ بتائیں تاکہ قریبی لوگ آپ کو کام کے لیے بلا سکیں۔ اوپر سے اپنا کام اور شہر چنیں، کسی بھی کام کو سننے کے لیے اسپیکر بٹن دبائیں، اور کام پکڑنے کے لیے رابطہ کریں بٹن دبائیں۔":
      "دا کار ولټوئ دی، دلته خپل هنر او سیمه وښایاست چې نږدې خلک تاسو کار ته وبولي. پورته خپل کار او ښار وټاکئ او د اورېدو لپاره د سپیکر تڼۍ کېکاږئ.",
    "نیا کھاتہ لکھنے یا پرانے پیسے اپڈیٹ کرنے کے لیے بڑا ہرا مائیک بٹن دبائیں اور گاہک کا نام، کام اور پیسے بولیں۔":
      "د نوي حساب لیکلو یا پخوانیو پیسو اپډیټ کولو لپاره لویه شنه د مائیک تڼۍ کېکاږئ او د پېرودونکي نوم، کار او پیسې ووایئ.",
    "واٹس ایپ رسید بٹن دبا کر آپ گاہک کو واٹس ایپ پر رسید بھیج سکتے ہیں یا تصویر محفوظ کر سکتے ہیں۔":
      "د واټس ایپ رسید تڼۍ کېکاږلو سره تاسو پېرودونکي ته پر واټس ایپ رسید لېږلی شئ یا انځور خوندي کولی شئ.",
    "یہ بٹن دبا کر یہ کھاتہ فہرست سے ختم کیا جا سکتا ہے۔":
      "د دې تڼۍ په کېکاږلو سره دا حساب له لیست څخه لرې کېدلی شي.",
    "یہ بٹن دبا کر آپ سب کھاتے، صرف باقی ادھار والے کھاتے، یا حساب صاف کھاتے الگ دیکھ سکتے ہیں۔":
      "د دې تڼیو په کېکاږلو سره تاسو ټول حسابونه، پاتې پورونه یا پاک حسابونه جلا کتلی شئ.",
    "اگر آپ بولنا نہیں چاہتے تو لکھ کر ڈالیں بٹن دبا کر ٹائپ کر کے کھاتہ محفوظ کر سکتے ہیں۔":
      "که نه غواړئ خبرې وکړئ نو د لیکلو تڼۍ کېکاږئ او خپل حساب په لیکلو خوندي کړئ.",
    "اپنی تصویر لگانے کے لیے یہاں دبائیں":
      "خپل انځور لګولو لپاره دلته کېکاږئ",
    "آپ کی تصویر پروفائل پر لگ گئی ہے":
      "ستاسو انځور پر پروفایل ولګول شو",
    "گاہک کی رائے محفوظ ہو گئی ہے، شکریہ۔":
      "د پېرودونکي نظر خوندي شو، مننه.",
    "یہ مائیک بٹن دبا کر کام کی تفصیل بولیں، جیسے پرانا پائپ پھٹ گیا ہے یا دوسری منزل پر کام ہے۔":
      "دا د مائیک تڼۍ کېکاږئ او د کار تفصیل ووایئ، لکه زوړ پایپ چاودلی دی یا کار پر دویم پوړ دی.",
    "خود پہچانیں کا مطلب ہے کہ تصویر دیکھ کر سسٹم خود فیصلہ کرے گا کہ یہ پلمبر، بجلی، مستری یا پینٹر کا کام ہے۔":
      "خپله پېژندنه دا مانا لري چې سېسټم به انځور وګوري او پخپله به پرېکړه وکړي چې دا د پلمبر، برېښنا، مستري که رنګمالي کار دی.",
    "پلمبر منتخب کریں، اگر کام پانی کے پائپ، نلکے، ٹینکی یا گیزر کا ہے۔":
      "که کار د اوبو د پایپ، نلکې، ټانکۍ یا ګیزر وي نو پلمبر وټاکئ.",
    "الیکٹریشن یعنی بجلی کا کام منتخب کریں، اگر کام تاروں، بریکر، پنکھے یا بلب کا ہے۔":
      "که کار د تارونو، بریکر، پکي یا بلب وي نو الیکټریشن یعنې د برېښنا کار وټاکئ.",
    "مستری منتخب کریں، اگر کام دیوار، پلستر، ٹائل یا اینٹ سیمنٹ کا ہے۔":
      "که کار د دېوال، پلستر، ټایل یا خښتو او سیمنټ وي نو مستري وټاکئ.",
    "پینٹر منتخب کریں، اگر کام دیوار پر رنگ، روغن یا پینٹ کا ہے۔":
      "که کار پر دېوال د رنګ یا پېنټ وي نو پېنټر وټاکئ.",
    "تصویر چننے اور بول کر کام کی تفصیل بتانے کے بعد یہ ہرا بٹن دبائیں، ہم آپ کو مزدوری اور سامان کی صحیح قیمت بتائیں گے۔":
      "د انځور ټاکلو او په غږ کې د کار تفصیل ویلو وروسته دا شنه تڼۍ کېکاږئ، موږ به تاسو ته د مزدورۍ او سامان سمه بیه وښایو.",
    "یہ بٹن دبا کر گاہک کو واٹس ایپ پر تخمینہ پرچی بھیجیں تاکہ وہ مزدوری اور سامان کا ریٹ دیکھ سکے۔":
      "دا تڼۍ کېکاږئ او پېرودونکي ته پر واټس ایپ د نرخ پرچي ولېږئ ترڅو هغه د مزدورۍ او سامان بیه وګوري.",
    "یہ قریبی تصدیق شدہ کاریگر ہیں جو یہ کام کر سکتے ہیں۔ آپ کسی بھی کاریگر کا پروفائل سن سکتے ہیں اور کال بٹن دبا کر کام بھیج سکتے ہیں۔":
      "دا نږدې تایید شوي کاریګر دي چې دا کار کولی شي. تاسو کولی شئ د هر کاریګر پروفایل واورئ او د کال تڼۍ په کېکاږلو سره کار ور ولېږئ.",
    "میں کاریگر ہوں، یعنی پلمبر، بجلی، مستری یا پینٹر۔ یہ بٹن کاریگروں کے کھاتے اور کام ڈھونڈنے کے لیے ہے۔":
      "زه کاریګر یم، لکه پلمبر، برېښنا، مستري یا پېنټر. دا تڼۍ د کاریګرو د حساب او کار موندلو لپاره ده.",
    "میں گاہک ہوں۔ یہ بٹن گاہکوں کے لیے ہے جو کام کا ریٹ معلوم کرنا اور قریبی کاریگر بلانا چاہتے ہیں۔":
      "زه پېرودونکی یم. دا تڼۍ د هغو پېرودونکو لپاره ده چې غواړي د کار بیه معلومه کړي او نږدې کاریګر وبولي.",
    "یہ مزدور منڈی ہے، یہاں آپ بجلی، پلمبر، مستری، پینٹر اور مکینک کاریگروں کو دیکھ کر ان کا پروفائل سن سکتے ہیں اور فوراً کال یا واٹس ایپ کر سکتے ہیں۔":
      "دا مزدور منډي ده، دلته تاسو د برېښنا، پلمبر، مستري، پېنټر او مکینک کاریګر لیدلی شئ، پروفایل یې واورئ او ژر کال یا واټس ایپ وکړئ.",
    "آن لائن، یعنی میں ابھی فارغ ہوں اور نیا کام پکڑنے کے لیے تیار ہوں۔":
      "آن لاین، یعنې زه اوس وزګار یم او نوي کار اخیستلو ته چمتو یم.",
    "بُکڈ، یعنی میں ابھی کسی کام پر مصروف ہوں۔":
      "بوکډ، یعنې زه اوس په بل کار بوخت یم.",
    "آف لائن، یعنی آج چھٹی ہے یا ابھی کام بند ہے۔":
      "آف لاین، یعنې نن رخصت دی یا اوس کار بند دی.",
    "یہ بڑا مائیک بٹن دبا کر بولیں کہ آپ ابھی کس علاقے میں فارغ ہیں، مصروف ہیں یا چھٹی پر ہیں، مثلاً میں آج راجہ بازار میں فارغ ہوں۔":
      "دا لویه د مائیک تڼۍ کېکاږئ او ووایئ چې تاسو اوس په کومه سیمه کې وزګار یاست، بوخت یاست یا رخصت یاست.",
    "نیا اکاؤنٹ بنانے کے لیے مائیک دبا کر اپنا نام، موبائل نمبر، شہر، ہنر، اور چار ہندسوں کا پن کوڈ بول دیں۔":
      "د نوي اکاونټ جوړولو لپاره مائیک کېکاږئ او خپل نوم، موبایل نمبر، ښار، هنر او د څلورو هندسو پن کوډ ووایئ۔",
  },
  saraiki: {
    "یہ حساب کتاب ہے، یہاں مائیک دبا کر بولیں اور اپنا حساب لکھیں":
      "ایہہ حساب کتاب ہے، اتھاں مائیک دبا کے ٻولو تے اپݨا حساب لکھو",
    "یہ کل خرچہ ہے، یہاں کام یا خراب چیز کی تصویر کھینچ کر سامان اور مزدوری کا اندازہ لگائیں":
      "ایہہ کل خرچہ ہے، اتھاں کم یا خراب شے دی تصویر کڈھ کے سامان تے مزدوری دا اندازہ لاؤ",
    "یہ کام ڈھونڈو ہے، یہاں بول کر اپنا ہنر اور علاقہ بتائیں تاکہ قریبی لوگ آپ کو کام کے لیے بلا سکیں":
      "ایہہ کم لبھو ہے، اتھاں ٻول کے اپݨا ہنر تے علاقہ ݙسو تاں جو نیڑے دے لوک تہاکوں کم تے سݙ سڳن",
    "یہ میری پروفائل بٹن ہے، یہاں دبا کر بول کر اپنا کاریگر کارڈ بنائیں اور واٹس ایپ پر بھیجیں۔":
      "ایہہ میݙی پروفائل دا بٹن ہے، اتھاں دبا کے ٻولو تے اپݨا کاریگر کارڈ بݨاؤ تے واٹس ایپ تے بھڄو۔",
    "اکاؤنٹ سے باہر نکلنے اور دوسرا اکاؤنٹ کھولنے کے لیے یہ لال بٹن دبائیں۔":
      "اکاؤنٹ توں ٻاہر نکلݨ تے ٻیا اکاؤنٹ کھولݨ کیتے ایہہ لال بٹن دباؤ۔",
    "مبارک ہو، یہ کام گاہک سے تصدیق ہو گیا ہے":
      "مبارک تھیوے، ایہہ کم گاہک توں تصدیق تھی ڳیا ہے",
    "یہ حساب کتاب ہے، یہاں مائیک دبا کر بولیں اور اپنا حساب لکھیں۔ اوپر ہرے ڈبے میں آپ کا کل وصول اور لال ڈبے میں کل باقی ادھار لکھا ہے۔ نیا کھاتہ لکھنے یا پیسے اپڈیٹ کرنے کے لیے بیچ والا بڑا ہرا مائیک بٹن دبائیں، اور نیچے ہر گاہک کے کارڈ سے واٹس ایپ رسید بھیجیں۔":
      "ایہہ حساب کتاب ہے، اتھاں مائیک دبا کے ٻولو تے اپݨا حساب لکھو۔ اتے ساوی ڈبی وچ تہاݙا کل وصول تے لال ڈبی وچ کل بقایا ادھار لکھیا ہے۔ نواں کھاتہ لکھݨ کیتے وݙا ساوا مائیک بٹن دباؤ تے تلے ہر گاہک دے کارڈ توں واٹس ایپ رسید بھڄو۔",
    "یہ کل خرچہ ہے، یہاں کام یا خراب چیز کی تصویر کھینچ کر سامان اور مزدوری کا اندازہ لگائیں۔ پہلے کیمرہ کھولیں یا گیلری سے تصویر چنیں، پھر نیچے ہرا بٹن دبائیں۔ ہمارا سسٹم آپ کو مزدوری، سامان کی فہرست اور مشورہ بتائے گا۔":
      "ایہہ کل خرچہ ہے، اتھاں کم یا خراب شے دی تصویر کڈھ کے سامان تے مزدوری دا اندازہ لاؤ۔ پہلے کیمرہ کھولو یا گیلری وچوں تصویر چݨو، ول تلے ساوا بٹن دباؤ۔",
    "یہ کام ڈھونڈو ہے، یہاں بول کر اپنا ہنر اور علاقہ بتائیں تاکہ قریبی لوگ آپ کو کام کے لیے بلا سکیں۔ اوپر سے اپنا کام اور شہر چنیں، کسی بھی کام کو سننے کے لیے اسپیکر بٹن دبائیں، اور کام پکڑنے کے لیے رابطہ کریں بٹن دبائیں۔":
      "ایہہ کم لبھو ہے، اتھاں اپݨا ہنر تے علاقہ ݙسو۔ اتوں اپݨا کم تے شہر چݨو، سݨݨ کیتے اسپیکر بٹن دباؤ۔",
    "نیا کھاتہ لکھنے یا پرانے پیسے اپڈیٹ کرنے کے لیے بڑا ہرا مائیک بٹن دبائیں اور گاہک کا نام، کام اور پیسے بولیں۔":
      "نواں کھاتہ لکھݨ یا پیسے اپڈیٹ کرݨ کیتے وݙا ساوا مائیک بٹن دباؤ تے گاہک دا ناں، کم تے پیسے ٻولو۔",
    "واٹس ایپ رسید بٹن دبا کر آپ گاہک کو واٹس ایپ پر رسید بھیج سکتے ہیں یا تصویر محفوظ کر سکتے ہیں۔":
      "واٹس ایپ رسید بٹن دبا کے تساں گاہک کوں واٹس ایپ تے رسید بھڄ سڳدے او یا تصویر محفوظ کر سڳدے او۔",
    "یہ بٹن دبا کر یہ کھاتہ فہرست سے ختم کیا جا سکتا ہے۔":
      "ایہہ بٹن دبا کے ایہہ کھاتہ فہرست توں ختم کیتا ونڄ سڳدے۔",
    "یہ بٹن دبا کر آپ سب کھاتے، صرف باقی ادھار والے کھاتے، یا حساب صاف کھاتے الگ دیکھ سکتے ہیں۔":
      "ایہہ بٹن دبا کے تساں سارے کھاتے، بقایا والے یا صاف کھاتے الگ ݙیکھ سڳدے او۔",
    "اگر آپ بولنا نہیں چاہتے تو لکھ کر ڈالیں بٹن دبا کر ٹائپ کر کے کھاتہ محفوظ کر سکتے ہیں۔":
      "جیکر تساں ٻولݨ نئیں چاہندے تاں لکھ کے پاؤ بٹن دبا کے ٹائپ کر کے کھاتہ محفوظ کر سڳدے او۔",
    "اپنی تصویر لگانے کے لیے یہاں دبائیں":
      "اپݨی تصویر لاوݨ کیتے اتھاں دباؤ",
    "آپ کی تصویر پروفائل پر لگ گئی ہے":
      "تہاݙی تصویر پروفائل تے لڳ ڳئی ہے",
    "گاہک کی رائے محفوظ ہو گئی ہے، شکریہ۔":
      "گاہک دی رائے محفوظ تھی ڳئی ہے، شکریہ۔",
    "یہ مائیک بٹن دبا کر کام کی تفصیل بولیں، جیسے پرانا پائپ پھٹ گیا ہے یا دوسری منزل پر کام ہے۔":
      "ایہہ مائیک بٹن دبا کے کم دی تفصیل ٻولو، جیویں پراݨا پائپ پھٹ ڳیا ہے یا کم ݙوجھی منزل تے ہے۔",
    "خود پہچانیں کا مطلب ہے کہ تصویر دیکھ کر سسٹم خود فیصلہ کرے گا کہ یہ پلمبر، بجلی، مستری یا پینٹر کا کام ہے۔":
      "خود سڃاݨݨ دا مطلب ہے جو سسٹم تصویر ݙیکھ کے خود فیصلہ کریسی جو ایہہ پلمبر، بجلی، مستری یا پینٹر دا کم ہے۔",
    "پلمبر منتخب کریں، اگر کام پانی کے پائپ، نلکے، ٹینکی یا گیزر کا ہے۔":
      "جیکر کم پاݨی دے پائپ، نلکے، ٹینکی یا گیزر دا ہے تاں پلمبر چݨو۔",
    "الیکٹریشن یعنی بجلی کا کام منتخب کریں، اگر کام تاروں، بریکر، پنکھے یا بلب کا ہے۔":
      "جیکر کم تاراں، بریکر، پکھے یا بلب دا ہے تاں الیکٹریشن یعنی بجلی دا کم چݨو۔",
    "مستری منتخب کریں، اگر کام دیوار، پلستر، ٹائل یا اینٹ سیمنٹ کا ہے۔":
      "جیکر کم کندھ، پلستر، ٹائل یا اِٹ سیمنٹ دا ہے تاں مستری چݨو۔",
    "پینٹر منتخب کریں، اگر کام دیوار پر رنگ، روغن یا پینٹ کا ہے۔":
      "جیکر کم کندھ تے رنگ یا پینٹ دا ہے تاں پینٹر چݨو۔",
    "تصویر چننے اور بول کر کام کی تفصیل بتانے کے بعد یہ ہرا بٹن دبائیں، ہم آپ کو مزدوری اور سامان کی صحیح قیمت بتائیں گے۔":
      "تصویر چݨݨ تے ٻول کے کم دی تفصیل ݙسݨ توں بعد ایہہ ساوا بٹن دباؤ، اساں تہاکوں مزدوری تے سامان دی صحیح قیمت ݙیسوں۔",
    "یہ بٹن دبا کر گاہک کو واٹس ایپ پر تخمینہ پرچی بھیجیں تاکہ وہ مزدوری اور سامان کا ریٹ دیکھ سکے۔":
      "ایہہ بٹن دبا کے گاہک کوں واٹس ایپ تے تخمینہ پرچی بھڄو تاں جو او مزدوری تے سامان دا ریٹ ݙیکھ سڳے۔",
    "یہ قریبی تصدیق شدہ کاریگر ہیں جو یہ کام کر سکتے ہیں۔ آپ کسی بھی کاریگر کا پروفائل سن سکتے ہیں اور کال بٹن دبا کر کام بھیج سکتے ہیں۔":
      "ایہہ نیڑے دے تصدیق شدہ کاریگر ہن جیڑھے ایہہ کم کر سڳدے ہن۔ تساں کہیں وی کاریگر دا پروفائل سݨ سڳدے او تے کال بٹن دبا کے کم بھڄ سڳدے او۔",
    "میں کاریگر ہوں، یعنی پلمبر، بجلی، مستری یا پینٹر۔ یہ بٹن کاریگروں کے کھاتے اور کام ڈھونڈنے کے لیے ہے۔":
      "میں کاریگر ہاں، جیویں پلمبر، بجلی، مستری یا پینٹر۔ ایہہ بٹن کاریگراں دے کھاتے تے کم لبھݨ کیتے ہے۔",
    "میں گاہک ہوں۔ یہ بٹن گاہکوں کے لیے ہے جو کام کا ریٹ معلوم کرنا اور قریبی کاریگر بلانا چاہتے ہیں۔":
      "میں گاہک ہاں۔ ایہہ بٹن گاہکاں کیتے ہے جیڑھے کم دا ریٹ معلوم کرݨ تے نیڑے دا کاریگر سݙݨ چاہندے ہن۔",
    "یہ مزدور منڈی ہے، یہاں آپ بجلی، پلمبر، مستری، پینٹر اور مکینک کاریگروں کو دیکھ کر ان کا پروفائل سن سکتے ہیں اور فوراً کال یا واٹس ایپ کر سکتے ہیں۔":
      "ایہہ مزدور منڈی ہے، اتھاں تساں بجلی، پلمبر، مستری، پینٹر تے مکینک کاریگراں کوں ݙیکھ کے انہاں دا پروفائل سݨ سڳدے او تے فوراً کال یا واٹس ایپ کر سڳدے او۔",
    "آن لائن، یعنی میں ابھی فارغ ہوں اور نیا کام پکڑنے کے لیے تیار ہوں۔":
      "آن لائن، یعنی میں ہݨ فارغ ہاں تے نواں کم گھنݨ کیتے تیار ہاں۔",
    "بُکڈ، یعنی میں ابھی کسی کام پر مصروف ہوں۔":
      "بکڈ، یعنی میں ہݨ کہیں کم تے مصروف ہاں۔",
    "آف لائن، یعنی آج چھٹی ہے یا ابھی کام بند ہے۔":
      "آف لائن، یعنی اڄ چھٹی ہے یا ہݨ کم بند ہے۔",
    "یہ بڑا مائیک بٹن دبا کر بولیں کہ آپ ابھی کس علاقے میں فارغ ہیں، مصروف ہیں یا چھٹی پر ہیں، مثلاً میں آج راجہ بازار میں فارغ ہوں۔":
      "ایہہ وݙا مائیک بٹن دبا کے ٻولو جو تساں ہݨ کیہڑے علاقے وچ فارغ او، مصروف او یا چھٹی تے او۔",
    "نیا اکاؤنٹ بنانے کے لیے مائیک دبا کر اپنا نام، موبائل نمبر، شہر، ہنر، اور چار ہندسوں کا پن کوڈ بول دیں۔":
      "نواں اکاؤنٹ بݨاوݨ کیتے مائیک دبا کے اپݨا ناں، موبائل نمبر، شہر، ہنر تے چار ہندسیاں دا پن کوڈ ٻولو۔",
  },
  punjabi: {
    "یہ حساب کتاب ہے، یہاں مائیک دبا کر بولیں اور اپنا حساب لکھیں":
      "ایہہ حساب کتاب اے، ایتھے مائیک دبا کے بولو تے اپنا حساب لکھو",
    "یہ کل خرچہ ہے، یہاں کام یا خراب چیز کی تصویر کھینچ کر سامان اور مزدوری کا اندازہ لگائیں":
      "ایہہ کل خرچہ اے، ایتھے کم یا خراب چیز دی تصویر کھچ کے سامان تے مزدوری دا اندازہ لاؤ",
    "یہ کام ڈھونڈو ہے، یہاں بول کر اپنا ہنر اور علاقہ بتائیں تاکہ قریبی لوگ آپ کو کام کے لیے بلا سکیں":
      "ایہہ کم لبھو اے، ایتھے بول کے اپنا ہنر تے علاقہ دسو تاں جے نیڑے دے لوک تہانوں کم تے بلا سکن",
    "یہ میری پروفائل بٹن ہے، یہاں دبا کر بول کر اپنا کاریگر کارڈ بنائیں اور واٹس ایپ پر بھیجیں۔":
      "ایہہ میری پروفائل دا بٹن اے، ایتھے دبا کے بولو تے اپنا کاریگر کارڈ بناؤ تے واٹس ایپ تے گھلو۔",
    "اکاؤنٹ سے باہر نکلنے اور دوسرا اکاؤنٹ کھولنے کے لیے یہ لال بٹن دبائیں۔":
      "اکاؤنٹ توں باہر نکلن تے دوجا اکاؤنٹ کھولن لئی ایہہ لال بٹن دباؤ۔",
    "مبارک ہو، یہ کام گاہک سے تصدیق ہو گیا ہے":
      "مبارک ہووے، ایہہ کم گاہک ولوں تصدیق ہو گیا اے",
    "یہ حساب کتاب ہے، یہاں مائیک دبا کر بولیں اور اپنا حساب لکھیں۔ اوپر ہرے ڈبے میں آپ کا کل وصول اور لال ڈبے میں کل باقی ادھار لکھا ہے۔ نیا کھاتہ لکھنے یا پیسے اپڈیٹ کرنے کے لیے بیچ والا بڑا ہرا مائیک بٹن دبائیں، اور نیچے ہر گاہک کے کارڈ سے واٹس ایپ رسید بھیجیں۔":
      "ایہہ حساب کتاب اے، ایتھے مائیک دبا کے بولو تے اپنا حساب لکھو۔ اتے ہرے ڈبے وچ تہاڈا کل وصول تے لال ڈبے وچ باقی ادھار لکھیا اے۔ نواں کھاتہ لکھن لئی وڈا ہرا مائیک بٹن دباؤ تے تھلے ہر گاہک دے کارڈ توں واٹس ایپ رسید گھلو۔",
    "یہ کل خرچہ ہے، یہاں کام یا خراب چیز کی تصویر کھینچ کر سامان اور مزدوری کا اندازہ لگائیں۔ پہلے کیمرہ کھولیں یا گیلری سے تصویر چنیں، پھر نیچے ہرا بٹن دبائیں۔ ہمارا سسٹم آپ کو مزدوری، سامان کی فہرست اور مشورہ بتائے گا۔":
      "ایہہ کل خرچہ اے، ایتھے کم یا خراب چیز دی تصویر کھچ کے سامان تے مزدوری دا اندازہ لاؤ۔ پہلے کیمرہ کھولو یا گیلری توں تصویر چنو، فیر تھلے ہرا بٹن دباؤ۔",
    "یہ کام ڈھونڈو ہے، یہاں بول کر اپنا ہنر اور علاقہ بتائیں تاکہ قریبی لوگ آپ کو کام کے لیے بلا سکیں۔ اوپر سے اپنا کام اور شہر چنیں، کسی بھی کام کو سننے کے لیے اسپیکر بٹن دبائیں، اور کام پکڑنے کے لیے رابطہ کریں بٹن دبائیں۔":
      "ایہہ کم لبھو اے، ایتھے اپنا ہنر تے علاقہ دسو۔ اتوں اپنا کم تے شہر چنو، سنن لئی اسپیکر بٹن دباؤ۔",
    "نیا کھاتہ لکھنے یا پرانے پیسے اپڈیٹ کرنے کے لیے بڑا ہرا مائیک بٹن دبائیں اور گاہک کا نام، کام اور پیسے بولیں۔":
      "نواں کھاتہ لکھن یا پرانے پیسے اپڈیٹ کرن لئی وڈا ہرا مائیک بٹن دباؤ تے گاہک دا ناں، کم تے پیسے بولو۔",
    "واٹس ایپ رسید بٹن دبا کر آپ گاہک کو واٹس ایپ پر رسید بھیج سکتے ہیں یا تصویر محفوظ کر سکتے ہیں۔":
      "واٹس ایپ رسید بٹن دبا کے تسیں گاہک نوں واٹس ایپ تے رسید گھل سکدے او یا تصویر محفوظ کر سکدے او۔",
    "یہ بٹن دبا کر یہ کھاتہ فہرست سے ختم کیا جا سکتا ہے۔":
      "ایہہ بٹن دبا کے ایہہ کھاتہ فہرست توں ختم کیتا جا سکدا اے۔",
    "یہ بٹن دبا کر آپ سب کھاتے، صرف باقی ادھار والے کھاتے، یا حساب صاف کھاتے الگ دیکھ سکتے ہیں۔":
      "ایہہ بٹن دبا کے تسیں سارے کھاتے، باقی ادھار والے یا صاف کھاتے وکھ ویکھ سکدے او۔",
    "اگر آپ بولنا نہیں چاہتے تو لکھ کر ڈالیں بٹن دبا کر ٹائپ کر کے کھاتہ محفوظ کر سکتے ہیں۔":
      "جے تسیں بولنا نہیں چاہندے تاں لکھ کے پاؤ بٹن دبا کے ٹائپ کر کے کھاتہ محفوظ کر سکدے او۔",
    "اپنی تصویر لگانے کے لیے یہاں دبائیں":
      "اپنی تصویر لان لئی ایتھے دباؤ",
    "آپ کی تصویر پروفائل پر لگ گئی ہے":
      "تہاڈی تصویر پروفائل تے لگ گئی اے",
    "گاہک کی رائے محفوظ ہو گئی ہے، شکریہ۔":
      "گاہک دی رائے محفوظ ہو گئی اے، شکریہ۔",
    "یہ مائیک بٹن دبا کر کام کی تفصیل بولیں، جیسے پرانا پائپ پھٹ گیا ہے یا دوسری منزل پر کام ہے۔":
      "ایہہ مائیک بٹن دبا کے کم دی تفصیل بولو، جیویں پرانا پائپ پھٹ گیا اے یا کم دوجی منزل تے اے۔",
    "خود پہچانیں کا مطلب ہے کہ تصویر دیکھ کر سسٹم خود فیصلہ کرے گا کہ یہ پلمبر، بجلی، مستری یا پینٹر کا کام ہے۔":
      "خود پہچانو دا مطلب اے کہ تصویر ویکھ کے سسٹم آپ فیصلہ کرے گا کہ ایہہ پلمبر، بجلی، مستری یا پینٹر دا کم اے۔",
    "پلمبر منتخب کریں، اگر کام پانی کے پائپ، نلکے، ٹینکی یا گیزر کا ہے۔":
      "جے کم پانی دے پائپ، نلکے، ٹینکی یا گیزر دا اے تاں پلمبر چنو۔",
    "الیکٹریشن یعنی بجلی کا کام منتخب کریں، اگر کام تاروں، بریکر، پنکھے یا بلب کا ہے۔":
      "جے کم تاراں، بریکر، پکھے یا بلب دا اے تاں الیکٹریشن یعنی بجلی دا کم چنو۔",
    "مستری منتخب کریں، اگر کام دیوار، پلستر، ٹائل یا اینٹ سیمنٹ کا ہے۔":
      "جے کم کندھ، پلستر، ٹائل یا اٹ سیمنٹ دا اے تاں مستری چنو۔",
    "پینٹر منتخب کریں، اگر کام دیوار پر رنگ، روغن یا پینٹ کا ہے۔":
      "جے کم کندھ تے رنگ یا پینٹ دا اے تاں پینٹر چنو۔",
    "تصویر چننے اور بول کر کام کی تفصیل بتانے کے بعد یہ ہرا بٹن دبائیں، ہم آپ کو مزدوری اور سامان کی صحیح قیمت بتائیں گے۔":
      "تصویر چنن تے بول کے کم دی تفصیل دسن توں بعد ایہہ ہرا بٹن دباؤ، اسیں تہانوں مزدوری تے سامان دی صحیح قیمت دساں گے۔",
    "یہ بٹن دبا کر گاہک کو واٹس ایپ پر تخمینہ پرچی بھیجیں تاکہ وہ مزدوری اور سامان کا ریٹ دیکھ سکے۔":
      "ایہہ بٹن دبا کے گاہک نوں واٹس ایپ تے تخمینہ پرچی گھلو تاں جے اوہ مزدوری تے سامان دا ریٹ ویکھ سکے۔",
    "یہ قریبی تصدیق شدہ کاریگر ہیں جو یہ کام کر سکتے ہیں۔ آپ کسی بھی کاریگر کا پروفائل سن سکتے ہیں اور کال بٹن دبا کر کام بھیج سکتے ہیں۔":
      "ایہہ نیڑے دے تصدیق شدہ کاریگر نیں جو ایہہ کم کر سکدے نیں۔ تسیں کسے وی کاریگر دا پروفائل سن سکدے او تے کال بٹن دبا کے کم گھل سکدے او۔",
    "میں کاریگر ہوں، یعنی پلمبر، بجلی، مستری یا پینٹر۔ یہ بٹن کاریگروں کے کھاتے اور کام ڈھونڈنے کے لیے ہے۔":
      "میں کاریگر آں، یعنی پلمبر، بجلی، مستری یا پینٹر۔ ایہہ بٹن کاریگراں دے کھاتے تے کم لبھن لئی اے۔",
    "میں گاہک ہوں۔ یہ بٹن گاہکوں کے لیے ہے جو کام کا ریٹ معلوم کرنا اور قریبی کاریگر بلانا چاہتے ہیں۔":
      "میں گاہک آں۔ ایہہ بٹن گاہکاں لئی اے جو کم دا ریٹ پتا کرنا تے نیڑے دا کاریگر بلانا چاہندے نیں۔",
    "یہ مزدور منڈی ہے، یہاں آپ بجلی، پلمبر، مستری، پینٹر اور مکینک کاریگروں کو دیکھ کر ان کا پروفائل سن سکتے ہیں اور فوراً کال یا واٹس ایپ کر سکتے ہیں۔":
      "ایہہ مزدور منڈی اے، ایتھے تسیں بجلی، پلمبر، مستری، پینٹر تے مکینک کاریگراں نوں ویکھ کے اوہناں دا پروفائل سن سکدے او تے فوراً کال یا واٹس ایپ کر سکدے او۔",
    "آن لائن، یعنی میں ابھی فارغ ہوں اور نیا کام پکڑنے کے لیے تیار ہوں۔":
      "آن لائن، یعنی میں ہن فارغ آں تے نواں کم کرن لئی تیار آں۔",
    "بُکڈ، یعنی میں ابھی کسی کام پر مصروف ہوں۔":
      "بکڈ، یعنی میں ہن کسے کم تے مصروف آں۔",
    "آف لائن، یعنی آج چھٹی ہے یا ابھی کام بند ہے۔":
      "آف لائن، یعنی اج چھٹی اے یا ہن کم بند اے۔",
    "یہ بڑا مائیک بٹن دبا کر بولیں کہ آپ ابھی کس علاقے میں فارغ ہیں، مصروف ہیں یا چھٹی پر ہیں، مثلاً میں آج راجہ بازار میں فارغ ہوں۔":
      "ایہہ وڈا مائیک بٹن دبا کے بولو کہ تسیں ہن کس علاقے وچ فارغ او، مصروف او یا چھٹی تے او۔",
    "نیا اکاؤنٹ بنانے کے لیے مائیک دبا کر اپنا نام، موبائل نمبر، شہر، ہنر، اور چار ہندسوں کا پن کوڈ بول دیں۔":
      "نواں اکاؤنٹ بنان لئی مائیک دبا کے اپنا ناں، موبائل نمبر، شہر، ہنر تے چار ہندسیاں دا پن کوڈ بول دیو۔",
  },
  sindhi: {
    "یہ حساب کتاب ہے، یہاں مائیک دبا کر بولیں اور اپنا حساب لکھیں":
      "هي حساب ڪتاب آهي، هتي مائيڪ دٻائي ڳالهايو ۽ پنهنجو حساب لکو",
    "یہ کل خرچہ ہے، یہاں کام یا خراب چیز کی تصویر کھینچ کر سامان اور مزدوری کا اندازہ لگائیں":
      "هي ڪل خرچ آهي، هتي ڪم يا خراب شيءِ جي تصوير ڪڍي سامان ۽ مزدوري جو اندازو لڳايو",
    "یہ کام ڈھونڈو ہے، یہاں بول کر اپنا ہنر اور علاقہ بتائیں تاکہ قریبی لوگ آپ کو کام کے لیے بلا سکیں":
      "هي ڪم ڳوليو آهي، هتي ڳالهائي پنهنجو هنر ۽ علائقو ٻڌايو ته جيئن ويجهو ماڻهو توهان کي ڪم لاءِ سڏي سگهن",
    "یہ میری پروفائل بٹن ہے، یہاں دبا کر بول کر اپنا کاریگر کارڈ بنائیں اور واٹس ایپ پر بھیجیں۔":
      "هي منهنجي پروفائل جو بٽڻ آهي، هتي دٻائي ڳالهايو ۽ پنهنجو ڪاريگر ڪارڊ ٺاهي واٽس ايپ تي موڪليو.",
    "اکاؤنٹ سے باہر نکلنے اور دوسرا اکاؤنٹ کھولنے کے لیے یہ لال بٹن دبائیں۔":
      "اڪائونٽ مان نڪرڻ ۽ ٻيو اڪائونٽ کولڻ لاءِ هي ڳاڙهو بٽڻ دٻايو.",
    "مبارک ہو، یہ کام گاہک سے تصدیق ہو گیا ہے":
      "مبارڪ هجي، هي ڪم گراهڪ طرفان تصديق ٿي ويو آهي",
    "یہ حساب کتاب ہے، یہاں مائیک دبا کر بولیں اور اپنا حساب لکھیں۔ اوپر ہرے ڈبے میں آپ کا کل وصول اور لال ڈبے میں کل باقی ادھار لکھا ہے۔ نیا کھاتہ لکھنے یا پیسے اپڈیٹ کرنے کے لیے بیچ والا بڑا ہرا مائیک بٹن دبائیں، اور نیچے ہر گاہک کے کارڈ سے واٹس ایپ رسید بھیجیں۔":
      "هي حساب ڪتاب آهي، هتي مائيڪ دٻائي ڳالهايو ۽ پنهنجو حساب لکو. مٿي سائي دٻي ۾ توهان جا ڪل وصول ٿيل پئسا ۽ ڳاڙهي دٻي ۾ ڪل باقي اوڌار لکيل آهي. نئون کاتو لکڻ يا پئسا اپڊيٽ ڪرڻ لاءِ وچ وارو وڏو سائو مائيڪ بٽڻ دٻايو، ۽ هيٺ هر گراهڪ جي ڪارڊ تان واٽس ايپ رسيد موڪليو.",
    "یہ کل خرچہ ہے، یہاں کام یا خراب چیز کی تصویر کھینچ کر سامان اور مزدوری کا اندازہ لگائیں۔ پہلے کیمرہ کھولیں یا گیلری سے تصویر چنیں، پھر نیچے ہرا بٹن دبائیں۔ ہمارا سسٹم آپ کو مزدوری، سامان کی فہرست اور مشورہ بتائے گا۔":
      "هي ڪل خرچ آهي، هتي ڪم يا خراب شيءِ جي تصوير ڪڍي سامان ۽ مزدوري جو اندازو لڳايو. پهريان ڪيمرا کوليو يا گيلري مان تصوير چونڊيو، پوءِ هيٺ سائو بٽڻ دٻايو.",
    "یہ کام ڈھونڈو ہے، یہاں بول کر اپنا ہنر اور علاقہ بتائیں تاکہ قریبی لوگ آپ کو کام کے لیے بلا سکیں۔ اوپر سے اپنا کام اور شہر چنیں، کسی بھی کام کو سننے کے لیے اسپیکر بٹن دبائیں، اور کام پکڑنے کے لیے رابطہ کریں بٹن دبائیں۔":
      "هي ڪم ڳوليو آهي، هتي ڳالهائي پنهنجو هنر ۽ علائقو ٻڌايو. مٿان پنهنجو ڪم ۽ شهر چونڊيو، ٻڌڻ لاءِ اسپيڪر بٽڻ دٻايو ۽ ڪم وٺڻ لاءِ رابطو ڪريو بٽڻ دٻايو.",
    "نیا کھاتہ لکھنے یا پرانے پیسے اپڈیٹ کرنے کے لیے بڑا ہرا مائیک بٹن دبائیں اور گاہک کا نام، کام اور پیسے بولیں۔":
      "نئون کاتو لکڻ يا پراڻا پئسا اپڊيٽ ڪرڻ لاءِ وڏو سائو مائيڪ بٽڻ دٻايو ۽ گراهڪ جو نالو، ڪم ۽ پئسا ڳالهايو.",
    "واٹس ایپ رسید بٹن دبا کر آپ گاہک کو واٹس ایپ پر رسید بھیج سکتے ہیں یا تصویر محفوظ کر سکتے ہیں۔":
      "واٽس ايپ رسيد بٽڻ دٻائي توهان گراهڪ کي واٽس ايپ تي رسيد موڪلي سگهو ٿا يا تصوير محفوظ ڪري سگهو ٿا.",
    "یہ بٹن دبا کر یہ کھاتہ فہرست سے ختم کیا جا سکتا ہے۔":
      "هي بٽڻ دٻائي هي کاتو فهرست مان هٽائي سگهجي ٿو.",
    "یہ بٹن دبا کر آپ سب کھاتے، صرف باقی ادھار والے کھاتے، یا حساب صاف کھاتے الگ دیکھ سکتے ہیں۔":
      "هي بٽڻ دٻائي توهان سڀ کاتا، رڳو باقي اوڌار وارا کاتا، يا حساب صاف کاتا الڳ الڳ ڏسي سگهو ٿا.",
    "اگر آپ بولنا نہیں چاہتے تو لکھ کر ڈالیں بٹن دبا کر ٹائپ کر کے کھاتہ محفوظ کر سکتے ہیں۔":
      "جيڪڏهن توهان ڳالهائڻ نٿا چاهيو ته لکي وجهو بٽڻ دٻائي ٽائپ ڪري کاتو محفوظ ڪري سگهو ٿا.",
    "اپنی تصویر لگانے کے لیے یہاں دبائیں":
      "پنهنجي تصوير لڳائڻ لاءِ هتي دٻايو",
    "آپ کی تصویر پروفائل پر لگ گئی ہے":
      "توهان جي تصوير پروفائل تي لڳي وئي آهي",
    "گاہک کی رائے محفوظ ہو گئی ہے، شکریہ۔":
      "گراهڪ جي راءِ محفوظ ٿي وئي آهي، مهرباني.",
    "یہ مائیک بٹن دبا کر کام کی تفصیل بولیں، جیسے پرانا پائپ پھٹ گیا ہے یا دوسری منزل پر کام ہے۔":
      "هي مائيڪ بٹڻ دٻائي ڪم جو تفصيل ڳالهايو، جيئن پراڻو پائيپ ڦاٽي پيو آهي يا ٻي منزل تي ڪم آهي.",
    "خود پہچانیں کا مطلب ہے کہ تصویر دیکھ کر سسٹم خود فیصلہ کرے گا کہ یہ پلمبر، بجلی، مستری یا پینٹر کا کام ہے۔":
      "پاڻ سڃاڻو جو مطلب آهي ته تصوير ڏسي سسٽم پاڻ فيصلو ڪندو ته هي پلمبر، بجلي، مستري يا پينٽر جو ڪم آهي.",
    "پلمبر منتخب کریں، اگر کام پانی کے پائپ، نلکے، ٹینکی یا گیزر کا ہے۔":
      "جيڪڏهن ڪم پاڻي جي پائيپ، نلڪي، ٽانڪي يا گيزر جو آهي ته پلمبر چونڊيو.",
    "الیکٹریشن یعنی بجلی کا کام منتخب کریں، اگر کام تاروں، بریکر، پنکھے یا بلب کا ہے۔":
      "جيڪڏهن ڪم تارن، بريڪر، پکي يا بلب جو آهي ته اليڪٽريشن يعني بجلي جو ڪم چونڊيو.",
    "مستری منتخب کریں، اگر کام دیوار، پلستر، ٹائل یا اینٹ سیمنٹ کا ہے۔":
      "جيڪڏهن ڪم ڀت، پلستر، ٽائيل يا سرن ۽ سيمينٽ جو آهي ته مستري چونڊيو.",
    "پینٹر منتخب کریں، اگر کام دیوار پر رنگ، روغن یا پینٹ کا ہے۔":
      "جيڪڏهن ڪم ڀت تي رنگ يا پينٽ جو آهي ته پينٽر چونڊيو.",
    "تصویر چننے اور بول کر کام کی تفصیل بتانے کے بعد یہ ہرا بٹن دبائیں، ہم آپ کو مزدوری اور سامان کی صحیح قیمت بتائیں گے۔":
      "تصوير چونڊڻ ۽ ڳالهائي ڪم جو تفصيل ٻڌائڻ کان پوءِ هي سائو بٽڻ دٻايو، اسان توهان کي مزدوري ۽ سامان جي صحيح قيمت ٻڌائينداسين.",
    "یہ بٹن دبا کر گاہک کو واٹس ایپ پر تخمینہ پرچی بھیجیں تاکہ وہ مزدوری اور سامان کا ریٹ دیکھ سکے۔":
      "هي بٽڻ دٻائي گراهڪ کي واٽس ايپ تي تخمينو پرچي موڪليو ته جيئن هو مزدوري ۽ سامان جو ريٽ ڏسي سگهي.",
    "یہ قریبی تصدیق شدہ کاریگر ہیں جو یہ کام کر سکتے ہیں۔ آپ کسی بھی کاریگر کا پروفائل سن سکتے ہیں اور کال بٹن دبا کر کام بھیج سکتے ہیں۔":
      "هي ويجهو جا تصديق ٿيل ڪاريگر آهن جيڪي هي ڪم ڪري سگهن ٿا. توهان ڪنهن به ڪاريگر جو پروفائل ٻڌي سگهو ٿا ۽ ڪال بٽڻ دٻائي ڪم موڪلي سگهو ٿا.",
    "میں کاریگر ہوں، یعنی پلمبر، بجلی، مستری یا پینٹر۔ یہ بٹن کاریگروں کے کھاتے اور کام ڈھونڈنے کے لیے ہے۔":
      "مان ڪاريگر آهيان، يعني پلمبر، بجلي، مستري يا پينٽر. هي بٽڻ ڪاريگرن جي کاتي ۽ ڪم ڳولڻ لاءِ آهي.",
    "میں گاہک ہوں۔ یہ بٹن گاہکوں کے لیے ہے جو کام کا ریٹ معلوم کرنا اور قریبی کاریگر بلانا چاہتے ہیں۔":
      "مان گراهڪ آهيان. هي بٽڻ گراهڪن لاءِ آهي جيڪي ڪم جو ريٽ معلوم ڪرڻ ۽ ويجهي ڪاريگر کي سڏڻ چاهين ٿا.",
    "یہ مزدور منڈی ہے، یہاں آپ بجلی، پلمبر، مستری، پینٹر اور مکینک کاریگروں کو دیکھ کر ان کا پروفائل سن سکتے ہیں اور فوراً کال یا واٹس ایپ کر سکتے ہیں۔":
      "هي مزدور منڊي آهي، هتي توهان بجلي، پلمبر، مستري، پينٽر ۽ مڪينڪ ڪاريگرن کي ڏسي سندن پروفائل ٻڌي سگهو ٿا ۽ فوري طور ڪال يا واٽس ايپ ڪري سگهو ٿا.",
    "آن لائن، یعنی میں ابھی فارغ ہوں اور نیا کام پکڑنے کے لیے تیار ہوں۔":
      "آن لائين، يعني مان هينئر فارغ آهيان ۽ نئون ڪم وٺڻ لاءِ تيار آهيان.",
    "بُکڈ، یعنی میں ابھی کسی کام پر مصروف ہوں۔":
      "بُڪڊ، يعني مان هينئر ڪنهن ڪم تي مصروف آهيان.",
    "آف لائن، یعنی آج چھٹی ہے یا ابھی کام بند ہے۔":
      "آف لائين، يعني اڄ موڪل آهي يا هينئر ڪم بند آهي.",
    "یہ بڑا مائیک بٹن دبا کر بولیں کہ آپ ابھی کس علاقے میں فارغ ہیں، مصروف ہیں یا چھٹی پر ہیں، مثلاً میں آج راجہ بازار میں فارغ ہوں۔":
      "هي وڏو مائيڪ بٽڻ دٻائي ڳالهايو ته توهان هينئر ڪهڙي علائقي ۾ فارغ آهيو، مصروف آهيو يا موڪل تي آهيو، جيئن مان اڄ صدر بازار ۾ فارغ آهيان.",
    "نیا اکاؤنٹ بنانے کے لیے مائیک دبا کر اپنا نام، موبائل نمبر، شہر، ہنر، اور چار ہندسوں کا پن کوڈ بول دیں۔":
      "نئون اڪائونٽ ٺاهڻ لاءِ مائيڪ دٻائي پنهنجو نالو، موبائل نمبر، شهر، هنر ۽ چئن انگن جو پن ڪوڊ ٻڌايو۔",
  },
};

function setTtsCache(key: string, value: { audioBase64: string; mimeType: string }) {
  if (ttsCache.size >= 80) {
    const firstKey = ttsCache.keys().next().value;
    if (firstKey) ttsCache.delete(firstKey);
  }
  ttsCache.set(key, value);
  saveDiskTtsCache();
}

function setTtsTranslationCache(key: string, value: string) {
  if (ttsTranslationCache.size >= 350) {
    const firstKey = ttsTranslationCache.keys().next().value;
    if (firstKey) ttsTranslationCache.delete(firstKey);
  }
  ttsTranslationCache.set(key, value);
  saveDiskTtsCache();
}

const TEXT_MODELS = [
  "gemini-4-hydrogen",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
] as const;

function isQuotaError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED");
}

function isTransientServiceError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return (
    msg.includes("503") ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("DEADLINE_EXCEEDED")
  );
}

function isDailyQuotaError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return msg.includes("PerDay") || msg.includes("GenerateRequestsPerDay");
}

async function generateWithModelFallback(
  buildRequest: (model: (typeof TEXT_MODELS)[number]) => {
    contents: Parameters<typeof ai.models.generateContent>[0]["contents"];
    config?: Parameters<typeof ai.models.generateContent>[0]["config"];
  }
) {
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
      throw err;
    }
  }

  if (lastError) {
    throw lastError;
  }

  throw new Error(
    "429 RESOURCE_EXHAUSTED: Gemini AI daily free-tier quota reached across models. Select a billing-enabled API key in Settings > Secrets."
  );
}

async function translateUrduTextForSpeech(
  urduText: string,
  targetLang: ConcreteLanguage
): Promise<string> {
  if (targetLang === "urdu") return urduText;

  const staticHit = STATIC_UI_TRANSLATIONS[targetLang]?.[urduText];
  if (staticHit) return staticHit;

  const cacheKey = `${targetLang}:${urduText}`;
  const cached = ttsTranslationCache.get(cacheKey);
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
    setTtsTranslationCache(cacheKey, translated);
    return translated;
  }
  return urduText;
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error: unknown) {
      lastError = error;
      const msg = error instanceof Error ? error.message : String(error);
      const isDailyQuota =
        msg.includes("PerDay") || msg.includes("GenerateRequestsPerDay");
      const isTransient =
        !isDailyQuota &&
        (msg.includes("429") ||
          msg.includes("503") ||
          msg.includes("UNAVAILABLE") ||
          msg.includes("DEADLINE_EXCEEDED"));
      if (!isTransient || attempt === maxRetries) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 600 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

function handleGeminiError(res: Response, error: unknown) {
  const message = error instanceof Error ? error.message : "Unknown AI service error";

  if (!process.env.GEMINI_API_KEY) {
    console.error("Gemini API error: missing GEMINI_API_KEY");
    res.status(500).json({
      error: "GEMINI_API_KEY is not configured in Settings > Secrets.",
      urduError: "سرور پر API کلید سیٹ نہیں ہے۔ براہ کرم Settings > Secrets چیک کریں۔",
    });
    return;
  }

  if (message.includes("API_KEY_INVALID") || message.includes("PERMISSION_DENIED")) {
    console.error("Gemini API error:", message);
    res.status(403).json({
      error: "Gemini API key is invalid or lacks permission. Please check Settings > Secrets.",
      urduError: "API کلید درست نہیں ہے۔ براہ کرم Settings > Secrets میں چیک کریں۔",
    });
    return;
  }

  if (message.includes("RESOURCE_EXHAUSTED") || message.includes("429")) {
    console.warn("Gemini API quota exhausted (429); returning user guidance.");
    res.status(429).json({
      error:
        "Gemini API Free Tier daily quota reached. Upgrade or select a billing-enabled API key in Settings > Secrets to increase your limit.",
      urduError:
        "آج کے لیے مفت AI حد پوری ہو گئی ہے۔ مزید استعمال کے لیے Settings > Secrets میں بلنگ والی API کلید لگائیں۔",
    });
    return;
  }

  console.error("Gemini API error:", error);
  res.status(500).json({
    error: message,
    urduError: "ابھی آواز یا تصویر سمجھنے میں مسئلہ آیا۔ دوبارہ کوشش کریں۔",
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "15mb" }));

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post("/api/auth/register", (req: Request, res: Response) => {
    const {
      identifier,
      pin,
      role,
      name,
      nameUrdu,
      trade,
      tradeUrdu,
      city,
      cityUrdu,
      experience,
      experienceUrdu,
      avatarUrl,
    } = req.body as {
      identifier?: string;
      pin?: string;
      role?: string;
      name?: string;
      nameUrdu?: string;
      trade?: string;
      tradeUrdu?: string;
      city?: string;
      cityUrdu?: string;
      experience?: string;
      experienceUrdu?: string;
      avatarUrl?: string;
    };

    const normalized =
      typeof identifier === "string" ? normalizeIdentifier(identifier) : null;
    if (!normalized) {
      res.status(400).json({
        error: "Please enter a valid Pakistani phone number or email address.",
        urduError: "براہ کرم درست فون نمبر یا ای میل درج کریں۔",
      });
      return;
    }

    const accountRole: AccountRole =
      role === "customer" ? "customer" : "worker";
    const cleanName = typeof name === "string" ? name.trim() : "";
    const cleanTrade = typeof trade === "string" ? trade.trim() : "";
    const cleanCity = typeof city === "string" ? city.trim() : "";

    if (
      !cleanName ||
      !cleanCity ||
      (accountRole === "worker" && !cleanTrade)
    ) {
      res.status(400).json({
        error:
          accountRole === "customer"
            ? "Name and city/area are required to register."
            : "Name, trade/skill, and city are required to register.",
        urduError:
          accountRole === "customer"
            ? "رجسٹریشن کے لیے نام اور شہر یا علاقہ لکھنا ضروری ہے۔"
            : "رجسٹریشن کے لیے نام، ہنر اور شہر لکھنا ضروری ہے۔",
      });
      return;
    }

    const store = loadStore();
    if (store.accounts[normalized.userId]) {
      res.status(409).json({
        error: "An account with this phone number or email already exists. Please login.",
        urduError:
          "یہ فون نمبر یا ای میل پہلے سے رجسٹر ہے، براہ کرم لاگ ان کریں۔",
      });
      return;
    }

    const cleanPin = typeof pin === "string" ? pin.trim() : "";
    let pinData: { salt: string; hash: string } | undefined;
    if (cleanPin.length > 0) {
      if (cleanPin.length < 4) {
        res.status(400).json({
          error: "Optional PIN must be at least 4 characters.",
          urduError: "پن کوڈ کم از کم چار ہنسوں کا ہونا چاہیے۔",
        });
        return;
      }
      pinData = hashPin(cleanPin);
    }

    const account: StoredAccount = {
      userId: normalized.userId,
      identifierDisplay: normalized.identifierDisplay,
      identifierType: normalized.identifierType,
      role: accountRole,
      pinSalt: pinData?.salt,
      pinHash: pinData?.hash,
      createdAt: new Date().toISOString(),
    };

    const effectiveTrade =
      accountRole === "customer" ? "Customer" : cleanTrade;
    const effectiveTradeUrdu =
      accountRole === "customer"
        ? "گاہک"
        : tradeUrdu?.trim() || getTradeUrdu(cleanTrade);

    const workspace: StoredWorkspace = {
      profile: {
        id: `profile-${normalized.userId}`,
        userId: normalized.userId,
        name: cleanName,
        nameUrdu: nameUrdu?.trim() || cleanName,
        trade: effectiveTrade,
        tradeUrdu: effectiveTradeUrdu,
        areaCity: cleanCity,
        areaCityUrdu: cityUrdu?.trim() || cleanCity,
        experience:
          accountRole === "customer"
            ? "Gahak"
            : experience?.trim() || "Tajurbakar",
        experienceUrdu:
          accountRole === "customer"
            ? "گاہک"
            : experienceUrdu?.trim() || "تجربہ کار",
        phone:
          normalized.identifierType === "phone"
            ? normalized.identifierDisplay
            : "",
        email:
          normalized.identifierType === "email"
            ? normalized.identifierDisplay
            : undefined,
        avatarUrl: sanitizeAvatarUrl(avatarUrl),
        availabilityStatus: accountRole === "worker" ? "online" : undefined,
      },
      khataEntries: [],
      appliedJobIds: [],
      completedJobs: [],
    };

    store.accounts[normalized.userId] = account;
    store.workspaces[normalized.userId] = workspace;
    saveStore(store);

    const token = signSessionToken(account.userId);
    res.status(201).json({
      token,
      user: toPublicUser(account),
      workspace,
    });
  });

  app.post("/api/auth/login", (req: Request, res: Response) => {
    const { identifier, pin, role } = req.body as {
      identifier?: string;
      pin?: string;
      role?: string;
    };

    const normalized =
      typeof identifier === "string" ? normalizeIdentifier(identifier) : null;
    if (!normalized) {
      res.status(400).json({
        error: "Please enter a valid phone number or email address.",
        urduError: "براہ کرم درست فون نمبر یا ای میل درج کریں۔",
      });
      return;
    }

    const requestedRole: AccountRole =
      role === "customer" ? "customer" : "worker";
    const store = loadStore();
    let account = store.accounts[normalized.userId];
    let workspace = store.workspaces[normalized.userId];

    // If user logs in directly with a new phone/email without registering first,
    // create their persistent starter account under the chosen role.
    if (!account) {
      const cleanPin = typeof pin === "string" ? pin.trim() : "";
      let pinData: { salt: string; hash: string } | undefined;
      if (cleanPin.length > 0) {
        if (cleanPin.length < 4) {
          res.status(400).json({
            error: "Optional PIN must be at least 4 characters.",
            urduError: "پن کوڈ کم از کم چار ہنسوں کا ہونا چاہیے۔",
          });
          return;
        }
        pinData = hashPin(cleanPin);
      }

      account = {
        userId: normalized.userId,
        identifierDisplay: normalized.identifierDisplay,
        identifierType: normalized.identifierType,
        role: requestedRole,
        pinSalt: pinData?.salt,
        pinHash: pinData?.hash,
        createdAt: new Date().toISOString(),
      };

      workspace = {
        profile: {
          id: `profile-${account.userId}`,
          userId: account.userId,
          name: requestedRole === "customer" ? "Mohtaram Gahak" : "Ustad Karigar",
          nameUrdu: requestedRole === "customer" ? "محترم گاہک" : "استاد کاریگر",
          trade: requestedRole === "customer" ? "Customer" : "Karigar",
          tradeUrdu: requestedRole === "customer" ? "گاہک" : "کاریگر",
          areaCity: "Pakistan",
          areaCityUrdu: "پاکستان",
          experience: requestedRole === "customer" ? "Gahak" : "Tajurbakar",
          experienceUrdu: requestedRole === "customer" ? "گاہک" : "تجربہ کار",
          phone:
            normalized.identifierType === "phone"
              ? normalized.identifierDisplay
              : "",
          email:
            normalized.identifierType === "email"
              ? normalized.identifierDisplay
              : undefined,
          availabilityStatus: requestedRole === "worker" ? "online" : undefined,
        },
        khataEntries: [],
        appliedJobIds: [],
        completedJobs: [],
      };

      store.accounts[normalized.userId] = account;
      store.workspaces[normalized.userId] = workspace;
      saveStore(store);

      const token = signSessionToken(account.userId);
      res.json({
        token,
        user: toPublicUser(account),
        workspace,
      });
      return;
    }

    if (account.pinHash && account.pinSalt) {
      const cleanPin = typeof pin === "string" ? pin.trim() : "";
      if (!cleanPin || !verifyPin(cleanPin, account.pinSalt, account.pinHash)) {
        res.status(401).json({
          error: "Incorrect 4-digit PIN / Password.",
          urduError: "پن کوڈ غلط ہے۔ براہ کرم درست پن کوڈ درج کریں۔",
        });
        return;
      }
    }

    const effectiveRole: AccountRole =
      account.role === "customer" ? "customer" : "worker";
    workspace = workspace || {
      profile: {
        id: `profile-${account.userId}`,
        userId: account.userId,
        name: effectiveRole === "customer" ? "Mohtaram Gahak" : "Ustad Karigar",
        nameUrdu: effectiveRole === "customer" ? "محترم گاہک" : "استاد کاریگر",
        trade: effectiveRole === "customer" ? "Customer" : "Karigar",
        tradeUrdu: effectiveRole === "customer" ? "گاہک" : "کاریگر",
        areaCity: "Pakistan",
        areaCityUrdu: "پاکستان",
        experience: effectiveRole === "customer" ? "Gahak" : "Tajurbakar",
        experienceUrdu: effectiveRole === "customer" ? "گاہک" : "تجربہ کار",
        phone:
          account.identifierType === "phone"
            ? account.identifierDisplay
            : "",
        email:
          account.identifierType === "email"
            ? account.identifierDisplay
            : undefined,
        availabilityStatus: effectiveRole === "worker" ? "online" : undefined,
      },
      khataEntries: [],
      appliedJobIds: [],
      completedJobs: [],
    };
    workspace.profile.userId = account.userId;

    const token = signSessionToken(account.userId);
    res.json({
      token,
      user: toPublicUser(account),
      workspace,
    });
  });

  function buildDirectoryWorkers(store: AppStore) {
    return Object.values(store.accounts)
      .filter((acc) => (acc.role || "worker") === "worker")
      .map((acc) => {
        const ws = store.workspaces[acc.userId];
        if (!ws || !ws.profile) return null;
        const p = ws.profile;
        if (!p.name) return null;

        const khata = Array.isArray(ws.khataEntries) ? ws.khataEntries : [];
        const completed = Array.isArray(ws.completedJobs) ? ws.completedJobs : [];
        const khataIds = new Set(khata.map((e) => String(e.id || "")));
        const khataSourceJobIds = new Set(
          khata.map((e) => String(e.sourceJobId || "")).filter(Boolean)
        );
        const uniqueCompleted = completed.filter(
          (c) =>
            !khataIds.has(String(c.id || "")) &&
            !khataSourceJobIds.has(String(c.jobId || ""))
        );
        const verifiedKhata = khata.filter((e) => Boolean(e.verified));
        const verifiedCompleted = uniqueCompleted.filter((c) => Boolean(c.verified));

        const khataWork = khata.map((e, idx) => ({
          id: String(e.id || `${acc.userId}-work-${idx}`),
          title: String(e.workDescription || "Kaam"),
          titleUrdu: String(e.workDescriptionUrdu || e.workDescription || "کام"),
          customerName: String(e.customerName || "Gahak"),
          customerNameUrdu: e.customerNameUrdu
            ? String(e.customerNameUrdu)
            : undefined,
          amount: 0,
          createdAt: e.createdAt ? String(e.createdAt) : undefined,
          verified: Boolean(e.verified),
          verificationMethod:
            e.verificationMethod === "customer_code" ||
            e.verificationMethod === "photo_ai"
              ? e.verificationMethod
              : undefined,
          verifiedAt: e.verifiedAt ? String(e.verifiedAt) : undefined,
          customerReview:
            e.customerReview && typeof e.customerReview === "object"
              ? (e.customerReview as Record<string, unknown>)
              : undefined,
        }));

        const completedWork = uniqueCompleted.map((c, idx) => ({
          id: String(c.id || `${acc.userId}-done-${idx}`),
          title: String(c.title || "Kaam"),
          titleUrdu: String(c.titleUrdu || c.title || "کام"),
          customerName: String(c.customerName || "Gahak"),
          customerNameUrdu: c.customerNameUrdu
            ? String(c.customerNameUrdu)
            : undefined,
          amount: 0,
          createdAt: c.completedAt ? String(c.completedAt) : undefined,
          verified: Boolean(c.verified ?? true),
          verifiedAt: c.completedAt ? String(c.completedAt) : undefined,
          customerReview:
            c.customerReview && typeof c.customerReview === "object"
              ? (c.customerReview as Record<string, unknown>)
              : undefined,
        }));

        const recentWork = [...completedWork, ...khataWork]
          .sort((a, b) => {
            const ta = a.createdAt ? Date.parse(a.createdAt) : 0;
            const tb = b.createdAt ? Date.parse(b.createdAt) : 0;
            return tb - ta;
          })
          .slice(0, 8);

        const phone =
          p.phone || (acc.identifierType === "phone" ? acc.identifierDisplay : "");

        return {
          id: p.id,
          userId: acc.userId,
          name: p.name,
          nameUrdu: p.nameUrdu || p.name,
          trade: normalizeTradeCategory(p.trade),
          tradeLabel: p.trade,
          tradeUrdu: p.tradeUrdu || getTradeUrdu(p.trade),
          areaCity: p.areaCity,
          areaCityUrdu: p.areaCityUrdu || p.areaCity,
          experience: p.experience || "Tajurbakar",
          experienceUrdu: p.experienceUrdu || "تجربہ کار",
          phone,
          avatarUrl: p.avatarUrl,
          verifiedJobsCount:
            verifiedKhata.length + verifiedCompleted.length ||
            khata.length + uniqueCompleted.length,
          recentWork,
          availabilityStatus: sanitizeAvailabilityStatus(p.availabilityStatus),
          liveAreaNote:
            typeof p.liveAreaNote === "string" && p.liveAreaNote.trim()
              ? p.liveAreaNote.trim()
              : undefined,
          liveAreaNoteUrdu:
            typeof p.liveAreaNoteUrdu === "string" && p.liveAreaNoteUrdu.trim()
              ? p.liveAreaNoteUrdu.trim()
              : undefined,
        };
      })
      .filter(Boolean);
  }

  function enrichJobListing(store: AppStore, job: StoredJob): StoredJob {
    const posterWs = store.workspaces[job.posterUserId];
    const workerWs = job.acceptedByUserId
      ? store.workspaces[job.acceptedByUserId]
      : undefined;
    return {
      ...job,
      posterName: posterWs?.profile?.name || job.posterName,
      posterNameUrdu: posterWs?.profile?.nameUrdu || job.posterNameUrdu,
      posterAvatarUrl: posterWs?.profile?.avatarUrl ?? job.posterAvatarUrl,
      phone: posterWs?.profile?.phone || job.phone,
      acceptedByName: workerWs?.profile?.name || job.acceptedByName,
      acceptedByNameUrdu: workerWs?.profile?.nameUrdu || job.acceptedByNameUrdu,
      acceptedByPhone: workerWs?.profile?.phone || job.acceptedByPhone,
      acceptedByAvatarUrl:
        workerWs?.profile?.avatarUrl ?? job.acceptedByAvatarUrl,
      postedAgo: formatRelativeAgo(job.createdAt),
    };
  }

  app.get("/api/workers", (_req: Request, res: Response) => {
    const store = loadStore();
    const workers = buildDirectoryWorkers(store);
    res.json({ workers, seedReviews: {} });
  });

  app.post("/api/workers/:workerId/review", (req: Request, res: Response) => {
    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    const verified = token ? verifySessionToken(token) : null;
    if (!verified) {
      res.status(401).json({
        error: "Session expired or unauthenticated.",
        urduError: "براہ کرم دوبارہ لاگ ان کریں۔",
      });
      return;
    }

    const store = loadStore();
    const reviewerAccount = store.accounts[verified.userId];
    if (!reviewerAccount || (reviewerAccount.role || "worker") !== "customer") {
      res.status(403).json({
        error: "Only Customers can submit a rating for a Karigar.",
        urduError: "کاریگر کو ریٹنگ صرف گاہک دے سکتے ہیں۔",
      });
      return;
    }

    const workerId = String(req.params.workerId || "").trim();
    const { workItemId, rating, text, textUrdu } = req.body as {
      workItemId?: string;
      rating?: number;
      text?: string;
      textUrdu?: string;
    };

    const cleanText =
      typeof text === "string" && text.trim()
        ? text.trim().slice(0, 260)
        : "Bohat acha aur safai se kaam kiya";
    const cleanUrdu =
      typeof textUrdu === "string" && textUrdu.trim()
        ? textUrdu.trim().slice(0, 320)
        : cleanText;
    const clampedRating = Math.min(
      5,
      Math.max(1, Math.round(Number(rating) || 5))
    );

    const review = {
      rating: clampedRating,
      text: cleanText,
      textUrdu: cleanUrdu,
      createdAt: new Date().toISOString(),
    };

    const targetAccount = Object.values(store.accounts).find((acc) => {
      if ((acc.role || "worker") !== "worker") return false;
      const ws = store.workspaces[acc.userId];
      return acc.userId === workerId || ws?.profile?.id === workerId;
    });

    if (targetAccount && store.workspaces[targetAccount.userId]) {
      const ws = store.workspaces[targetAccount.userId];
      const targetItemId = typeof workItemId === "string" ? workItemId.trim() : "";
      let updated = false;

      if (targetItemId) {
        const khataMatch = ws.khataEntries.find(
          (item) => String(item.id || "") === targetItemId
        );
        if (khataMatch) {
          khataMatch.customerReview = review;
          updated = true;
        }
        if (Array.isArray(ws.completedJobs)) {
          const doneMatch = ws.completedJobs.find(
            (item) => String(item.id || "") === targetItemId
          );
          if (doneMatch) {
            doneMatch.customerReview = review;
            updated = true;
          }
        }
      }

      if (!updated) {
        if (ws.khataEntries.length > 0) {
          const pendingSlot =
            ws.khataEntries.find((item) => !item.customerReview) ||
            ws.khataEntries[0];
          pendingSlot.customerReview = review;
          updated = true;
        } else {
          const customerWs = store.workspaces[verified.userId];
          const customerName =
            customerWs?.profile?.name || reviewerAccount.identifierDisplay || "Gahak";
          const customerNameUrdu = customerWs?.profile?.nameUrdu || "گاہک";
          ws.khataEntries.unshift({
            id: targetItemId || `cust-review-${Date.now()}`,
            customerName,
            customerNameUrdu,
            workDescription: `${ws.profile.trade || "Kaam"} service`,
            workDescriptionUrdu: `${ws.profile.tradeUrdu || "کام"} کی سروس`,
            totalAmount: 0,
            paidAmount: 0,
            pendingAmount: 0,
            createdAt: new Date().toISOString(),
            verified: true,
            verificationMethod: "customer_code",
            customerReview: review,
          });
          updated = true;
        }
      }

      saveStore(store);
      res.json({
        ok: true,
        workerId,
        workItemId: targetItemId || String(ws.khataEntries[0]?.id || ""),
        review,
      });
      return;
    }

    if (!store.seedReviews) store.seedReviews = {};
    if (!store.seedReviews[workerId]) store.seedReviews[workerId] = {};
    const seedKey =
      typeof workItemId === "string" && workItemId.trim()
        ? workItemId.trim()
        : "default";
    store.seedReviews[workerId][seedKey] = review;
    saveStore(store);

    res.json({
      ok: true,
      workerId,
      workItemId: seedKey,
      review,
      isSeed: true,
    });
  });

  app.post("/api/auth/logout", (req: Request, res: Response) => {
    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    const verified = token ? verifySessionToken(token) : null;
    if (verified) {
      revokedTokenIds.add(verified.jti);
    }
    res.json({ ok: true });
  });

  app.get("/api/workspace", (req: Request, res: Response) => {
    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    const verified = token ? verifySessionToken(token) : null;
    if (!verified) {
      res.status(401).json({
        error: "Session expired or unauthenticated.",
        urduError: "براہ کرم دوبارہ لاگ ان کریں۔",
      });
      return;
    }

    const store = loadStore();
    const account = store.accounts[verified.userId];
    const workspace = store.workspaces[verified.userId];
    if (!account || !workspace) {
      res.status(404).json({ error: "Workspace not found." });
      return;
    }
    workspace.profile.userId = account.userId;

    res.json({
      user: toPublicUser(account),
      workspace,
    });
  });

  app.put("/api/workspace", (req: Request, res: Response) => {
    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    const verified = token ? verifySessionToken(token) : null;
    if (!verified) {
      res.status(401).json({
        error: "Session expired or unauthenticated.",
        urduError: "براہ کرم دوبارہ لاگ ان کریں۔",
      });
      return;
    }

    const { profile, khataEntries, appliedJobIds, completedJobs } =
      req.body as Partial<StoredWorkspace>;
    const store = loadStore();
    const current = store.workspaces[verified.userId];
    if (!current) {
      res.status(404).json({ error: "Workspace not found." });
      return;
    }

    const sanitizedProfile: StoredWorkspace["profile"] = profile
      ? {
          ...current.profile,
          ...profile,
          id: current.profile.id,
          userId: verified.userId,
          avatarUrl:
            "avatarUrl" in profile
              ? sanitizeAvatarUrl(profile.avatarUrl)
              : current.profile.avatarUrl,
          availabilityStatus:
            "availabilityStatus" in profile
              ? sanitizeAvailabilityStatus(profile.availabilityStatus)
              : sanitizeAvailabilityStatus(current.profile.availabilityStatus),
          liveAreaNote:
            "liveAreaNote" in profile
              ? typeof profile.liveAreaNote === "string"
                ? profile.liveAreaNote.trim().slice(0, 140)
                : undefined
              : current.profile.liveAreaNote,
          liveAreaNoteUrdu:
            "liveAreaNoteUrdu" in profile
              ? typeof profile.liveAreaNoteUrdu === "string"
                ? profile.liveAreaNoteUrdu.trim().slice(0, 180)
                : undefined
              : current.profile.liveAreaNoteUrdu,
          activeAcceptedJobId:
            "activeAcceptedJobId" in profile
              ? typeof profile.activeAcceptedJobId === "string"
                ? profile.activeAcceptedJobId.trim().slice(0, 120)
                : undefined
              : current.profile.activeAcceptedJobId,
          activeAcceptedJobTitle:
            "activeAcceptedJobTitle" in profile
              ? typeof profile.activeAcceptedJobTitle === "string"
                ? profile.activeAcceptedJobTitle.trim().slice(0, 140)
                : undefined
              : current.profile.activeAcceptedJobTitle,
        }
      : { ...current.profile, userId: verified.userId };

    store.workspaces[verified.userId] = {
      profile: sanitizedProfile,
      khataEntries: Array.isArray(khataEntries) ? khataEntries : current.khataEntries,
      appliedJobIds: Array.isArray(appliedJobIds)
        ? appliedJobIds
        : current.appliedJobIds,
      completedJobs: Array.isArray(completedJobs)
        ? completedJobs
        : current.completedJobs || [],
    };
    saveStore(store);

    res.json({ ok: true, workspace: store.workspaces[verified.userId] });
  });

  // Multi-device real-time sync endpoint (workers, jobs, chat messages, caller status)
  app.get("/api/sync", (req: Request, res: Response) => {
    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    const verified = token ? verifySessionToken(token) : null;
    if (!verified) {
      res.status(401).json({
        error: "Session expired or unauthenticated.",
        urduError: "براہ کرم دوبارہ لاگ ان کریں۔",
      });
      return;
    }

    const store = loadStore();
    const account = store.accounts[verified.userId];
    const workspace = store.workspaces[verified.userId];
    if (!account || !workspace) {
      res.status(404).json({ error: "Workspace not found." });
      return;
    }

    const workers = buildDirectoryWorkers(store);
    const jobs = [...store.jobs]
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map((job) => enrichJobListing(store, job));

    const messages = store.messages
      .filter(
        (m) =>
          m.senderUserId === verified.userId ||
          m.recipientUserId === verified.userId
      )
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));

    res.json({
      workers,
      jobs,
      messages,
      myProfile: {
        ...workspace.profile,
        userId: verified.userId,
      },
      serverTime: new Date().toISOString(),
    });
  });

  // Post a real job request (synced across all connected devices)
  app.post("/api/jobs", (req: Request, res: Response) => {
    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    const verified = token ? verifySessionToken(token) : null;
    if (!verified) {
      res.status(401).json({
        error: "Session expired or unauthenticated.",
        urduError: "براہ کرم دوبارہ لاگ ان کریں۔",
      });
      return;
    }

    const store = loadStore();
    const account = store.accounts[verified.userId];
    const workspace = store.workspaces[verified.userId];
    if (!account || !workspace) {
      res.status(404).json({ error: "Account not found." });
      return;
    }

    const body = req.body as Partial<StoredJob> & {
      payAmount?: number;
      targetWorkerUserId?: string;
    };
    const cleanTitle =
      typeof body.title === "string" ? body.title.trim().slice(0, 140) : "";
    const cleanArea =
      typeof body.area === "string" ? body.area.trim().slice(0, 100) : "";
    const cleanCity =
      typeof body.city === "string" && body.city.trim()
        ? body.city.trim().slice(0, 60)
        : workspace.profile.areaCity || "Pakistan";

    if (!cleanTitle || !cleanArea) {
      res.status(400).json({
        error: "Job title and area are required.",
        urduError: "کام کا نام اور علاقہ لکھنا ضروری ہے۔",
      });
      return;
    }

    const payAmount = Math.max(300, Math.round(Number(body.payAmount) || 2000));
    const trade = normalizeTradeCategory(String(body.trade || "Plumber"));
    const phone =
      (typeof body.phone === "string" && body.phone.trim()) ||
      workspace.profile.phone ||
      (account.identifierType === "phone" ? account.identifierDisplay : "");

    const targetWorkerId =
      typeof body.targetWorkerUserId === "string" &&
      body.targetWorkerUserId.trim() &&
      store.accounts[body.targetWorkerUserId.trim()]
        ? body.targetWorkerUserId.trim()
        : undefined;
    const targetWorkerName = targetWorkerId
      ? store.workspaces[targetWorkerId]?.profile?.name
      : undefined;

    const nowIso = new Date().toISOString();
    const newJob: StoredJob = {
      id: `job-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`,
      trade,
      title: cleanTitle,
      titleUrdu:
        typeof body.titleUrdu === "string" && body.titleUrdu.trim()
          ? body.titleUrdu.trim().slice(0, 160)
          : cleanTitle,
      area: cleanArea,
      city: cleanCity,
      payLabel: `Rs ${payAmount.toLocaleString("en-PK")}`,
      payAmount,
      duration:
        typeof body.duration === "string" && body.duration.trim()
          ? body.duration.trim().slice(0, 40)
          : "1 Din",
      posterUserId: verified.userId,
      posterName: workspace.profile.name || account.identifierDisplay,
      posterNameUrdu: workspace.profile.nameUrdu || workspace.profile.name,
      posterProfileId: workspace.profile.id,
      posterAvatarUrl: workspace.profile.avatarUrl,
      phone,
      description:
        typeof body.description === "string" && body.description.trim()
          ? body.description.trim().slice(0, 500)
          : "Fori kaam ke liye rabta karein.",
      descriptionUrdu:
        typeof body.descriptionUrdu === "string" && body.descriptionUrdu.trim()
          ? body.descriptionUrdu.trim().slice(0, 500)
          : typeof body.description === "string" && body.description.trim()
            ? body.description.trim().slice(0, 500)
            : "فوری کام کے لیے رابطہ کریں۔",
      postedAgo: "Abhi",
      createdAt: nowIso,
      urgent: Boolean(body.urgent ?? true),
      status: "open",
      targetWorkerUserId: targetWorkerId,
      targetWorkerName,
    };

    store.jobs.unshift(newJob);
    if (store.jobs.length > 200) {
      store.jobs = store.jobs.slice(0, 200);
    }
    saveStore(store);

    res.status(201).json({ ok: true, job: enrichJobListing(store, newJob) });
  });

  // Worker accepts a job -> marks job accepted and sets worker status to Booked
  app.post("/api/jobs/:jobId/accept", (req: Request, res: Response) => {
    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    const verified = token ? verifySessionToken(token) : null;
    if (!verified) {
      res.status(401).json({
        error: "Session expired or unauthenticated.",
        urduError: "براہ کرم دوبارہ لاگ ان کریں۔",
      });
      return;
    }

    const store = loadStore();
    const account = store.accounts[verified.userId];
    const workspace = store.workspaces[verified.userId];
    if (!account || !workspace) {
      res.status(404).json({ error: "Account not found." });
      return;
    }
    if ((account.role || "worker") !== "worker") {
      res.status(403).json({
        error: "Only workers can accept jobs.",
        urduError: "کام قبول صرف کاریگر کر سکتے ہیں۔",
      });
      return;
    }

    const jobId = String(req.params.jobId || "").trim();
    const job = store.jobs.find((j) => j.id === jobId);
    if (!job) {
      res.status(404).json({
        error: "Job not found.",
        urduError: "یہ کام موجود نہیں ہے۔",
      });
      return;
    }

    if (
      job.status === "accepted" &&
      job.acceptedByUserId &&
      job.acceptedByUserId !== verified.userId
    ) {
      res.status(409).json({
        error: "This job has already been accepted by another worker.",
        urduError: "یہ کام پہلے ہی کسی اور کاریگر نے قبول کر لیا ہے۔",
      });
      return;
    }

    job.status = "accepted";
    job.acceptedByUserId = verified.userId;
    job.acceptedByName = workspace.profile.name;
    job.acceptedByNameUrdu = workspace.profile.nameUrdu;
    job.acceptedByPhone =
      workspace.profile.phone ||
      (account.identifierType === "phone" ? account.identifierDisplay : "");
    job.acceptedByAvatarUrl = workspace.profile.avatarUrl;
    job.acceptedAt = new Date().toISOString();

    if (!workspace.appliedJobIds.includes(job.id)) {
      workspace.appliedJobIds.push(job.id);
    }
    workspace.profile.availabilityStatus = "booked";
    workspace.profile.activeAcceptedJobId = job.id;
    workspace.profile.activeAcceptedJobTitle = job.title;

    saveStore(store);

    res.json({
      ok: true,
      job: enrichJobListing(store, job),
      profile: { ...workspace.profile, userId: verified.userId },
    });
  });

  // Worker completes an accepted job -> marks job completed and sets worker status back to Online
  app.post("/api/jobs/:jobId/complete", (req: Request, res: Response) => {
    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    const verified = token ? verifySessionToken(token) : null;
    if (!verified) {
      res.status(401).json({
        error: "Session expired or unauthenticated.",
        urduError: "براہ کرم دوبارہ لاگ ان کریں۔",
      });
      return;
    }

    const store = loadStore();
    const workspace = store.workspaces[verified.userId];
    if (!workspace) {
      res.status(404).json({ error: "Workspace not found." });
      return;
    }

    const jobId = String(req.params.jobId || "").trim();
    const job = store.jobs.find((j) => j.id === jobId);
    if (job) {
      job.status = "completed";
      job.completedAt = new Date().toISOString();
    }

    workspace.profile.availabilityStatus = "online";
    workspace.profile.activeAcceptedJobId = undefined;
    workspace.profile.activeAcceptedJobTitle = undefined;
    saveStore(store);

    res.json({
      ok: true,
      job: job ? enrichJobListing(store, job) : null,
      profile: { ...workspace.profile, userId: verified.userId },
    });
  });

  // Real-time multi-device text chat message
  app.post("/api/chat/messages", (req: Request, res: Response) => {
    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    const verified = token ? verifySessionToken(token) : null;
    if (!verified) {
      res.status(401).json({
        error: "Session expired or unauthenticated.",
        urduError: "براہ کرم دوبارہ لاگ ان کریں۔",
      });
      return;
    }

    const { recipientUserId, text, textUrdu, jobId } = req.body as {
      recipientUserId?: string;
      text?: string;
      textUrdu?: string;
      jobId?: string;
    };

    const cleanRecipient =
      typeof recipientUserId === "string" ? recipientUserId.trim() : "";
    const cleanText =
      typeof text === "string" ? text.trim().slice(0, 1000) : "";

    if (!cleanRecipient || !cleanText) {
      res.status(400).json({
        error: "Recipient and message text are required.",
        urduError: "پیغام بھیجنے کے لیے تحریر اور وصول کنندہ ضروری ہیں۔",
      });
      return;
    }

    const store = loadStore();
    const senderAcc = store.accounts[verified.userId];
    const senderWs = store.workspaces[verified.userId];
    if (!senderAcc || !senderWs || !store.accounts[cleanRecipient]) {
      res.status(404).json({
        error: "Chat participant not found.",
        urduError: "دوسرا صارف موجود نہیں ہے۔",
      });
      return;
    }

    const message: StoredChatMessage = {
      id: `msg-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`,
      conversationId: makeConversationId(verified.userId, cleanRecipient),
      jobId: typeof jobId === "string" && jobId.trim() ? jobId.trim() : undefined,
      senderUserId: verified.userId,
      senderRole: senderAcc.role === "customer" ? "customer" : "worker",
      senderName: senderWs.profile.name || senderAcc.identifierDisplay,
      recipientUserId: cleanRecipient,
      kind: "text",
      text: cleanText,
      textUrdu:
        typeof textUrdu === "string" && textUrdu.trim()
          ? textUrdu.trim().slice(0, 1000)
          : undefined,
      createdAt: new Date().toISOString(),
    };

    store.messages.push(message);
    if (store.messages.length > 400) {
      store.messages = store.messages.slice(-400);
    }
    saveStore(store);

    res.status(201).json({ ok: true, message });
  });

  // Voice note chat transcription (transcribed via Gemini to Urdu & Roman Urdu; persisted in Firestore)
  app.post("/api/chat/voice", async (req: Request, res: Response) => {
    try {
      const { audioBase64, mimeType, preferredLanguage } = req.body as {
        audioBase64?: string;
        mimeType?: string;
        preferredLanguage?: AppLanguage;
      };

      const hasAudio = typeof audioBase64 === "string" && audioBase64.length > 0;
      const fallbackLang = normalizeConcreteLanguage(preferredLanguage);

      if (!hasAudio || !audioBase64) {
        res.status(400).json({
          error: "Voice recording is required.",
          urduError: "آواز کا پیغام بھیجنے کے لیے ریکارڈنگ ضروری ہے۔",
        });
        return;
      }

      let transcribedRoman = "Voice Note";
      let transcribedUrdu = "وائس پیغام";
      let detectedLang: ConcreteLanguage = fallbackLang;

      try {
        const response = await generateWithModelFallback((model) => ({
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: mimeType || "audio/webm",
                  data: audioBase64,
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

        const parsed = JSON.parse((response.text ?? "{}").trim()) as {
          detectedLanguage?: string;
          romanText?: string;
          urduText?: string;
        };
        detectedLang = normalizeConcreteLanguage(
          parsed.detectedLanguage?.toLowerCase()
        );
        if (parsed.romanText?.trim()) {
          transcribedRoman = parsed.romanText.trim().slice(0, 800);
        }
        if (parsed.urduText?.trim()) {
          transcribedUrdu = parsed.urduText.trim().slice(0, 800);
        }
      } catch (aiErr) {
        console.warn("Chat voice transcription fallback:", aiErr);
      }

      const responseLanguage: ConcreteLanguage =
        detectedLang !== "urdu" ? detectedLang : fallbackLang;

      res.status(200).json({
        ok: true,
        romanText: transcribedRoman,
        urduText: transcribedUrdu,
        detectedLanguage: detectedLang,
        responseLanguage,
      });
    } catch (error) {
      handleGeminiError(res, error);
    }
  });

  app.post("/api/worker/availability-voice", async (req: Request, res: Response) => {
    try {
      const { audioBase64, mimeType, text, preferredLanguage, currentArea } =
        req.body as {
          audioBase64?: string;
          mimeType?: string;
          text?: string;
          preferredLanguage?: AppLanguage;
          currentArea?: string;
        };

      const cleanText = typeof text === "string" ? text.trim() : "";
      const hasAudio = typeof audioBase64 === "string" && audioBase64.length > 0;
      const fallbackLang = normalizeConcreteLanguage(preferredLanguage);

      if (!cleanText && !hasAudio) {
        res.status(400).json({
          error: "Please record audio or describe your availability.",
          urduError: "براہ کرم بول کر بتائیں کہ آپ ابھی فارغ ہیں یا مصروف۔",
        });
        return;
      }

      const systemInstruction = `You are "Meri Awaaz", helping a Pakistani skilled worker (plumber, electrician, mason, painter, technician) update their live inDrive-style availability status by voice.
Listen to or read their statement in Pashto (پښتو), Saraiki (سرائیکی), Punjabi (پنجابی), Sindhi (سنڌي), Urdu (اردو), or Roman Urdu.
Examples:
- "Main aaj Raja Bazaar mein farigh hun" -> status: "online", liveAreaNote: "Raja Bazaar"
- "آئون اڄ صدر بازار ۾ فارغ آهيان" / "Aaun aaj Saddar mein farigh aahiyan" -> status: "online", liveAreaNote: "Saddar Bazaar" (detectedLanguage: "sindhi")
- "Abhi main booked hun" / "Kaam par masroof hun" / "اڃا ڪم ۾ مصروف آهيان" -> status: "booked"
- "Aaj chutti hai" / "Main offline ja raha hun" / "اڄ موڪل آهي" -> status: "offline"
- "Main G-9 mein online hun" -> status: "online", liveAreaNote: "G-9"

Current registered worker area (context only): ${typeof currentArea === "string" && currentArea.trim() ? currentArea.trim() : "Pakistan"}
Preferred UI Language (if they spoke Urdu/Roman Urdu): ${fallbackLang} (${getLanguageScriptGuide(fallbackLang)})

Language Detection & Confirmation Rules (CRITICAL):
- Detect exact language spoken: "pashto", "saraiki", "punjabi", "sindhi", or "urdu".
- If detectedLanguage is "sindhi", write "urduConfirmation" strictly in ${getLanguageScriptGuide("sindhi")}.
- Otherwise write "urduConfirmation" strictly in that detected language script (or ${fallbackLang} if Urdu/Roman Urdu) confirming the new status ("Online / Abhi Farigh", "Booked / Masroof", or "Offline / Band") and the live area if mentioned.
- Only populate "liveAreaNote" and "liveAreaNoteUrdu" if the speaker actually mentioned a location/area/bazaar/sector/city; otherwise return empty strings "".`;

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      if (hasAudio && audioBase64) {
        parts.push({
          inlineData: {
            mimeType: mimeType || "audio/webm",
            data: audioBase64,
          },
        });
        parts.push({
          text: "Listen to the worker's spoken availability update in Urdu, Punjabi, Pashto, Saraiki, or Sindhi (online/farigh, booked/masroof, or offline/chutti/mokal) and any area/bazaar mentioned. Return JSON.",
        });
      } else {
        parts.push({
          text: `Worker availability update: "${cleanText}". Extract status, optional area note, language, and spoken confirmation.`,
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
              urduConfirmation: { type: Type.STRING },
            },
            required: [
              "detectedLanguage",
              "availabilityStatus",
              "liveAreaNote",
              "liveAreaNoteUrdu",
              "urduConfirmation",
            ],
          },
        },
      }));

      const rawJson = (response.text ?? "{}").trim();
      const parsed = JSON.parse(rawJson) as {
        detectedLanguage?: string;
        availabilityStatus?: string;
        liveAreaNote?: string;
        liveAreaNoteUrdu?: string;
        urduConfirmation?: string;
      };

      const detectedLang = normalizeConcreteLanguage(
        parsed.detectedLanguage?.toLowerCase()
      );
      const responseLanguage: ConcreteLanguage =
        detectedLang !== "urdu" ? detectedLang : fallbackLang;

      const status = sanitizeAvailabilityStatus(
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
        (await translateUrduTextForSpeech(defaultUrduMsg, responseLanguage));

      res.json({
        detectedLanguage: detectedLang,
        responseLanguage,
        availabilityStatus: status,
        liveAreaNote,
        liveAreaNoteUrdu,
        urduConfirmation,
      });
    } catch (error) {
      handleGeminiError(res, error);
    }
  });

  app.post("/api/bol-khata/extract", async (req: Request, res: Response) => {
    try {
      const { text, audioBase64, mimeType, existingEntries, preferredLanguage } = req.body as {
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
      };

      const cleanText = typeof text === "string" ? text.trim() : "";
      const hasAudio = typeof audioBase64 === "string" && audioBase64.length > 0;
      const fallbackLang = normalizeConcreteLanguage(preferredLanguage);

      if (!cleanText && !hasAudio) {
        res.status(400).json({
          error: "Please record audio or enter text describing the work and payment.",
          urduError: "براہ کرم آواز ریکارڈ کریں یا کام کی تفصیل لکھیں۔",
        });
        return;
      }

      const ledgerContext =
        Array.isArray(existingEntries) && existingEntries.length > 0
          ? JSON.stringify(existingEntries.slice(0, 25))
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
  - Pashto cues: پښتو vocabulary like زه، د، څو، روپۍ، ولیکه، پاتې، کار، پیسې، دی، شو، کړه، ورکړې (e.g., "د اسلم د ګیزر کار ولیکه...").
  - Saraiki cues: سرائیکی vocabulary like میݙا، تہاݙا، ڳیا، ڳئے، ہن، تھی، ݙے، ݙتے، بݨے، پنج، سرائیکی (e.g., "اسلم دا کم لکھ ݙے، چار ہزار پنج سو بݨے ہن...").
  - Punjabi cues: پنجابی vocabulary like مینوں، تہاڈا، کیتا اے، بنے نیں، مل گئے نیں، رہندے نیں، پنجابی.
  - Sindhi cues: سنڌي vocabulary and letters like آهي، آهن، ٿيا، ملي ويا، باقي، اوڌار، رپيا، جي گهر، جو ڪم، ڪيو، هڪ، ٻه، ٽي، چار، ڏئي ڇڏيا، منهنجو، توهان، ڳ، ڄ، ڏ، ٻ، ڪ، گھ، ڻ (e.g., "اسلم جي گهر بجلي جو ڪم ڪيو، چار هزار رپيا ٿيا، ٽي هزار ملي ويا، هڪ هزار باقي آهي").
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

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

      if (hasAudio && audioBase64) {
        parts.push({
          inlineData: {
            mimeType: mimeType || "audio/webm",
            data: audioBase64,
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

      const rawJson = (response.text ?? "{}").trim();
      const parsed = JSON.parse(rawJson) as {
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
      };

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
        (await translateUrduTextForSpeech("کھاتہ محفوظ ہو گیا ہے۔", responseLanguage));

      res.json({
        detectedLanguage: detectedLang,
        responseLanguage,
        action: parsed.action === "update" ? "update" : "create",
        matchedEntryId: parsed.matchedEntryId?.trim() || "",
        paymentReceived,
        customerName: parsed.customerName?.trim() || "Gahak",
        customerNameUrdu: parsed.customerNameUrdu?.trim() || "گاہک",
        workDescription: parsed.workDescription?.trim() || cleanText || "Kaam ki mazdoori",
        workDescriptionUrdu: parsed.workDescriptionUrdu?.trim() || "کام کی مزدوری",
        totalAmount: Math.max(totalAmount, paidAmount + pendingAmount > 0 && totalAmount === 0 ? paidAmount + pendingAmount : totalAmount),
        paidAmount,
        pendingAmount,
        urduConfirmation: confirmationText,
        spokenConfirmation:
          parsed.spokenConfirmation?.trim() ||
          "Khata mehfooz ho gaya hai.",
        rawTranscript: parsed.rawTranscript?.trim() || cleanText,
      });
    } catch (error) {
      handleGeminiError(res, error);
    }
  });

  app.post("/api/rate-estimator/note", async (req: Request, res: Response) => {
    try {
      const { audioBase64, mimeType, text, preferredLanguage } = req.body as {
        audioBase64?: string;
        mimeType?: string;
        text?: string;
        preferredLanguage?: AppLanguage;
      };

      const cleanText = typeof text === "string" ? text.trim() : "";
      const hasAudio = typeof audioBase64 === "string" && audioBase64.length > 0;
      const fallbackLang = normalizeConcreteLanguage(preferredLanguage);

      if (!cleanText && !hasAudio) {
        res.status(400).json({
          error: "Please record or enter job details.",
          urduError: "براہ کرم کام کی تفصیل بولیں یا لکھیں۔",
        });
        return;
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

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      if (hasAudio && audioBase64) {
        parts.push({
          inlineData: {
            mimeType: mimeType || "audio/webm",
            data: audioBase64,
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

      const rawJson = (response.text ?? "{}").trim();
      const parsed = JSON.parse(rawJson) as {
        detectedLanguage?: string;
        note?: string;
        noteUrdu?: string;
        urduConfirmation?: string;
      };

      const detectedLang = normalizeConcreteLanguage(
        parsed.detectedLanguage?.toLowerCase()
      );
      const responseLanguage: ConcreteLanguage =
        detectedLang !== "urdu" ? detectedLang : fallbackLang;

      const note = parsed.note?.trim() || cleanText || "Kaam ki tafseel";
      const noteUrdu = parsed.noteUrdu?.trim() || note;
      const urduConfirmation =
        parsed.urduConfirmation?.trim() ||
        (await translateUrduTextForSpeech(
          `کام کی تفصیل لکھ لی گئی ہے: ${noteUrdu}`,
          responseLanguage
        ));

      res.json({
        detectedLanguage: detectedLang,
        responseLanguage,
        note,
        noteUrdu,
        urduConfirmation,
      });
    } catch (error) {
      handleGeminiError(res, error);
    }
  });

  app.post("/api/rate-estimator", async (req: Request, res: Response) => {
    try {
      const {
        imageBase64,
        mimeType,
        tradeHint,
        note,
        noteUrdu,
        voiceAudioBase64,
        voiceAudioMimeType,
        preferredLanguage,
      } = req.body as {
        imageBase64?: string;
        mimeType?: string;
        tradeHint?: string;
        note?: string;
        noteUrdu?: string;
        voiceAudioBase64?: string;
        voiceAudioMimeType?: string;
        preferredLanguage?: AppLanguage;
      };

      const preferAuto = isAutoLanguage(preferredLanguage);
      const targetLang = normalizeConcreteLanguage(preferredLanguage);
      const cleanNote = typeof note === "string" ? note.trim() : "";
      const cleanNoteUrdu = typeof noteUrdu === "string" ? noteUrdu.trim() : "";
      const hasImage = typeof imageBase64 === "string" && imageBase64.length > 0;
      const hasVoiceAudio =
        typeof voiceAudioBase64 === "string" && voiceAudioBase64.length > 0;

      if (!hasImage && !cleanNote && !hasVoiceAudio) {
        res.status(400).json({
          error: "Please upload a photo or describe the problem first.",
          urduError: "براہ کرم پہلے تصویر لگائیں یا مسئلہ بول کر/لکھ کر بتائیں۔",
        });
        return;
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
        tradeHint && tradeHint !== "Auto" ? ` Selected trade: ${tradeHint}.` : ""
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

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

      if (hasImage && imageBase64) {
        parts.push({
          inlineData: {
            mimeType: mimeType || "image/jpeg",
            data: imageBase64,
          },
        });
      }

      if (hasVoiceAudio && voiceAudioBase64) {
        parts.push({
          inlineData: {
            mimeType: voiceAudioMimeType || "audio/webm",
            data: voiceAudioBase64,
          },
        });
      }

      parts.push({ text: promptText });

      const response = await generateWithModelFallback(() => ({
        contents: {
          parts,
        },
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

      const rawJson = (response.text ?? "{}").trim();
      const parsed = JSON.parse(rawJson) as Record<string, unknown>;
      const detectedLang = normalizeConcreteLanguage(
        typeof parsed.detectedLanguage === "string"
          ? parsed.detectedLanguage.toLowerCase()
          : undefined
      );
      const finalLanguage: ConcreteLanguage = preferAuto
        ? detectedLang
        : targetLang;
      res.json({
        ...parsed,
        detectedLanguage: detectedLang,
        responseLanguage: finalLanguage,
      });
    } catch (error) {
      handleGeminiError(res, error);
    }
  });

  app.post("/api/profile/extract", async (req: Request, res: Response) => {
    try {
      const { text, audioBase64, mimeType, preferredLanguage, role } = req.body as {
        text?: string;
        audioBase64?: string;
        mimeType?: string;
        preferredLanguage?: AppLanguage;
        role?: AccountRole;
      };

      const cleanText = typeof text === "string" ? text.trim() : "";
      const hasAudio = typeof audioBase64 === "string" && audioBase64.length > 0;
      const fallbackLang = normalizeConcreteLanguage(preferredLanguage);
      const accountRole: AccountRole = role === "customer" ? "customer" : "worker";

      if (!cleanText && !hasAudio) {
        res.status(400).json({
          error: "Please record your voice intro or type your profile details.",
          urduError: "براہ کرم اپنا نام، کام، علاقہ، فون نمبر اور پن کوڈ بولیں یا لکھیں۔",
        });
        return;
      }

      const systemInstruction = `You are "Meri Awaaz", helping a Pakistani user (${accountRole === "customer" ? "Customer / Gahak" : "Skilled Worker / Karigar such as plumber, electrician, mason, painter, mechanic, AC technician"}) register their account using voice.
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

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      if (hasAudio && audioBase64) {
        parts.push({
          inlineData: {
            mimeType: mimeType || "audio/webm",
            data: audioBase64,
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

      const rawJson = (response.text ?? "{}").trim();
      const parsed = JSON.parse(rawJson) as Record<string, string | undefined>;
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
        (await translateUrduTextForSpeech(
          "آپ کی تفصیلات فارم میں بھر دی گئی ہیں، اب نیچے اکاؤنٹ بنائیں بٹن دبائیں۔",
          responseLanguage
        ));

      res.json({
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
      });
    } catch (error) {
      handleGeminiError(res, error);
    }
  });

  app.post("/api/verify-work-photo", async (req: Request, res: Response) => {
    try {
      const {
        imageBase64,
        mimeType,
        workDescription,
        workDescriptionUrdu,
        customerName,
        preferredLanguage,
      } = req.body as {
        imageBase64?: string;
        mimeType?: string;
        workDescription?: string;
        workDescriptionUrdu?: string;
        customerName?: string;
        preferredLanguage?: AppLanguage;
      };

      const targetLang = normalizeConcreteLanguage(preferredLanguage);

      if (!imageBase64 || typeof imageBase64 !== "string") {
        res.status(400).json({
          error: "Please capture or upload an after-work photo first.",
          urduError: "براہ کرم پہلے مکمل کام کی تصویر کھینچیں یا منتخب کریں۔",
        });
        return;
      }

      const cleanDesc =
        typeof workDescription === "string" ? workDescription.trim() : "";
      if (!cleanDesc) {
        res.status(400).json({
          error: "Work description is required for photo verification.",
          urduError: "تصدیق کے لیے کام کی تفصیل موجود ہونا ضروری ہے۔",
        });
        return;
      }

      const systemInstruction = `You are a fair, practical field inspector for "Meri Awaaz" in Pakistan, verifying whether an after-work photo uploaded by a skilled worker (plumber, electrician, mason, painter) genuinely matches the claimed job description.
Check if the photo shows plumbing, geyser, water pump/motor, pipes, bathroom fittings, electrical wiring/breakers/UPS, masonry/wall/tiles/plaster, or painting work relevant to the claimed description.
Be realistic: home repair photos in Pakistan may be taken in low light or tight spaces, so approve (verified: true) if the visible objects/fixtures match the trade and job description. Reject (verified: false) ONLY if the photo is clearly unrelated (e.g., selfie, food, landscape, blank dark image, computer screen, or completely wrong trade).`;

      const promptText = `Claimed work description: "${cleanDesc}"${
        workDescriptionUrdu ? ` (${workDescriptionUrdu})` : ""
      }${customerName ? ` for customer "${customerName}"` : ""}.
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
                mimeType: mimeType || "image/jpeg",
                data: imageBase64,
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

      const rawJson = (response.text ?? "{}").trim();
      const parsed = JSON.parse(rawJson) as {
        verified?: boolean;
        confidenceNote?: string;
        urduFeedback?: string;
      };

      const isVerified = Boolean(parsed.verified);
      const fallbackFeedback = isVerified
        ? await translateUrduTextForSpeech(
            "مبارک ہو، یہ کام گاہک سے تصدیق ہو گیا ہے",
            targetLang
          )
        : await translateUrduTextForSpeech(
            "یہ تصویر کام کی تفصیل سے میل نہیں کھاتی، براہ کرم درست تصویر کھینچیں۔",
            targetLang
          );

      res.json({
        verified: isVerified,
        responseLanguage: targetLang,
        confidenceNote:
          parsed.confidenceNote?.trim() ||
          (isVerified
            ? "Tasveer kaam ki tafseel se match karti hai."
            : "Tasveer is kaam ki tafseel se match nahi karti."),
        urduFeedback: parsed.urduFeedback?.trim() || fallbackFeedback,
      });
    } catch (error) {
      handleGeminiError(res, error);
    }
  });

  app.post("/api/review/extract", async (req: Request, res: Response) => {
    try {
      const {
        text,
        audioBase64,
        mimeType,
        ratingHint,
        customerName,
        workDescription,
        preferredLanguage,
      } = req.body as {
        text?: string;
        audioBase64?: string;
        mimeType?: string;
        ratingHint?: number;
        customerName?: string;
        workDescription?: string;
        preferredLanguage?: AppLanguage;
      };

      const cleanText = typeof text === "string" ? text.trim() : "";
      const hasAudio = typeof audioBase64 === "string" && audioBase64.length > 0;
      const fallbackLang = normalizeConcreteLanguage(preferredLanguage);

      if (!cleanText && !hasAudio) {
        res.status(400).json({
          error: "Please record a voice review or enter customer feedback.",
          urduError: "براہ کرم گاہک کی رائے بولیں یا لکھیں۔",
        });
        return;
      }

      const systemInstruction = `You are "Meri Awaaz", helping a Pakistani customer leave a short, honest, natural review (رائے) for a skilled worker's portfolio.
Listen to or read the customer's feedback in Pashto (پښتو), Saraiki (سرائیکی), Punjabi (پنجابی), Sindhi (سنڌي), Urdu (اردو), or Roman Urdu.
Preferred UI Language (when customer speaks Urdu/Roman Urdu): ${fallbackLang} (${getLanguageScriptGuide(fallbackLang)}).

Extract structured JSON:
- detectedLanguage: "pashto" | "saraiki" | "punjabi" | "sindhi" | "urdu"
- rating: integer 1 to 5 based on how happy the customer sounds (if unclear or ${ratingHint || 5} was selected, use ${Math.min(5, Math.max(1, Math.round(Number(ratingHint) || 5)))}).
- reviewText: clean, short 1-sentence Roman Urdu feedback (e.g., "Bohat acha aur safai se kaam kiya"). Do NOT mention any money or PKR amounts.
- reviewTextUrdu: natural 1-sentence feedback written strictly in pure Urdu/matched script (e.g., "بہت اچھا اور صفائی سے کام کیا" or in Sindhi "تمام سٺو ۽ صفائي سان ڪم ڪيو"). Do NOT mention any money or PKR amounts.
- urduConfirmation: short thank-you confirmation strictly in the matched language script ONLY (if Sindhi, write strictly in ${getLanguageScriptGuide("sindhi")}).`;

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      if (hasAudio && audioBase64) {
        parts.push({
          inlineData: {
            mimeType: mimeType || "audio/webm",
            data: audioBase64,
          },
        });
        parts.push({
          text: `Customer "${customerName || "Gahak"}" reviewing work "${workDescription || "Kaam"}". Listen to the customer's voice review (Pashto/Saraiki/Punjabi/Sindhi/Urdu) and extract JSON.`,
        });
      } else {
        parts.push({
          text: `Customer "${customerName || "Gahak"}" review for "${workDescription || "Kaam"}": "${cleanText}". Extract JSON.`,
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

      const rawJson = (response.text ?? "{}").trim();
      const parsed = JSON.parse(rawJson) as {
        detectedLanguage?: string;
        rating?: number;
        reviewText?: string;
        reviewTextUrdu?: string;
        urduConfirmation?: string;
      };

      const detectedLang = normalizeConcreteLanguage(
        parsed.detectedLanguage?.toLowerCase()
      );
      const responseLanguage: ConcreteLanguage =
        detectedLang !== "urdu" ? detectedLang : fallbackLang;

      const finalRating = Math.min(
        5,
        Math.max(1, Math.round(Number(parsed.rating) || Number(ratingHint) || 5))
      );

      const confirmation =
        parsed.urduConfirmation?.trim() ||
        (await translateUrduTextForSpeech(
          "گاہک کی رائے محفوظ ہو گئی ہے، شکریہ۔",
          responseLanguage
        ));

      res.json({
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
      });
    } catch (error) {
      handleGeminiError(res, error);
    }
  });

  app.post("/api/job/payment-voice", async (req: Request, res: Response) => {
    try {
      const { audioBase64, mimeType, text, totalAmount, preferredLanguage } =
        req.body as {
          audioBase64?: string;
          mimeType?: string;
          text?: string;
          totalAmount?: number;
          preferredLanguage?: AppLanguage;
        };

      const cleanText = typeof text === "string" ? text.trim() : "";
      const hasAudio = typeof audioBase64 === "string" && audioBase64.length > 0;
      const fallbackLang = normalizeConcreteLanguage(preferredLanguage);
      const safeTotal = Math.max(0, Math.round(Number(totalAmount) || 0));

      if (!cleanText && !hasAudio) {
        res.status(400).json({
          error: "Please record audio or enter payment details.",
          urduError: "براہ کرم بول کر بتائیں کہ کتنے پیسے وصول ہوئے اور کتنے باقی ہیں۔",
        });
        return;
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

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      if (hasAudio && audioBase64) {
        parts.push({
          inlineData: {
            mimeType: mimeType || "audio/webm",
            data: audioBase64,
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

      const rawJson = (response.text ?? "{}").trim();
      const parsed = JSON.parse(rawJson) as {
        detectedLanguage?: string;
        paidAmount?: number;
        pendingAmount?: number;
        transcript?: string;
        urduConfirmation?: string;
      };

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
        (await translateUrduTextForSpeech(defaultMsg, responseLanguage));

      res.json({
        detectedLanguage: detectedLang,
        responseLanguage,
        paidAmount,
        pendingAmount,
        transcript:
          parsed.transcript?.trim() ||
          `${paidAmount.toLocaleString()} wasool, ${pendingAmount.toLocaleString()} baqi`,
        urduConfirmation,
      });
    } catch (error) {
      handleGeminiError(res, error);
    }
  });

  app.post("/api/tts", async (req: Request, res: Response) => {
    try {
      const { text, language, skipTranslation } = req.body as {
        text?: string;
        language?: AppLanguage;
        skipTranslation?: boolean;
      };
      const cleanText = typeof text === "string" ? text.trim() : "";
      const targetLang = normalizeConcreteLanguage(language);

      if (!cleanText) {
        res.status(400).json({
          error: "Speech text is required for audio generation.",
          urduError: "آواز بنانے کے لیے تحریر ضروری ہے۔",
        });
        return;
      }

      const cacheKey = `${targetLang}:${skipTranslation ? "raw" : "auto"}:${cleanText}`;
      const cached = ttsCache.get(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }

      const spokenText =
        targetLang !== "urdu" && !skipTranslation
          ? await translateUrduTextForSpeech(cleanText, targetLang)
          : cleanText;

      const ttsModels = ["gemini-3.8-flash-lite-tts", "gemini-3.8-flash-tts"] as const;
      let lastError: unknown = null;

      for (const modelName of ttsModels) {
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
            const payload = {
              audioBase64: base64Audio,
              mimeType: inlineData?.mimeType || "audio/wav",
              language: targetLang,
              spokenText,
            };
            setTtsCache(cacheKey, {
              audioBase64: base64Audio,
              mimeType: payload.mimeType,
            });
            res.json(payload);
            return;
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

      if (lastError) {
        throw lastError;
      }

      res.status(429).json({
        error:
          "Gemini TTS Free Tier daily quota reached for Puck voice. Upgrade or select a billing-enabled API key in Settings > Secrets.",
        urduError:
          "آج کے لیے آواز کی مفت حد پوری ہو گئی ہے۔ مزید استعمال کے لیے Settings > Secrets میں بلنگ والی API کلید لگائیں۔",
      });
    } catch (error) {
      handleGeminiError(res, error);
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req: Request, res: Response) => {
      const indexFile = path.join(distPath, "index.html");
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send("Build output not found. Run npm run build first.");
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Meri Awaaz server listening on http://localhost:${PORT}`);
  });
}

startServer();
