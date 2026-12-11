import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from "firebase/firestore";
import {
  db,
  handleFirestoreError,
  OperationType,
  stripUndefined,
} from "../lib/firebase";
import type {
  AuthSession,
  ChatMessage,
  CompletedJobRecord,
  CustomerReview,
  DirectoryWorker,
  JobListing,
  KarigarProfile,
  KhataEntry,
  TradeCategory,
  UserAccount,
  UserRole,
  UserWorkspace,
  VerificationMethod,
  VerifiedWorkItem,
  WorkerAvailabilityStatus,
} from "../types";
import { isValidAvatarDataUrl } from "../utils/image";

const MAX_CHAT_AUDIO_BASE64_LENGTH = 750_000;

export class BilingualFirestoreError extends Error {
  roman: string;
  urdu: string;

  constructor(roman: string, urdu: string) {
    super(roman);
    this.name = "BilingualFirestoreError";
    this.roman = roman;
    this.urdu = urdu;
  }
}

interface FirestoreAccountDoc {
  userId: string;
  identifierDisplay: string;
  identifierType: "phone" | "email";
  role: UserRole;
  pinSalt?: string;
  pinHash?: string;
  pinAlgo?: "pbkdf2";
  createdAt: string;
}

interface FirestoreProfileDoc extends KarigarProfile {
  role: UserRole;
  tradeCategory: Exclude<TradeCategory, "All">;
  appliedJobIds: string[];
  verifiedJobsCount: number;
  recentWork: VerifiedWorkItem[];
  updatedAt: string;
}

export function normalizeIdentifier(rawInput: string): {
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

export function getTradeUrdu(trade: string): string {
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

export function normalizeTradeCategory(
  trade: string
): Exclude<TradeCategory, "All"> {
  const lower = trade.toLowerCase();
  if (/elect|wiring|bijli|الیکٹریشن|بجلی/.test(lower)) return "Electrician";
  if (/plumb|pipe|پلمبر/.test(lower)) return "Plumber";
  if (/mason|mistri|raj|مستری/.test(lower)) return "Mason";
  if (/paint|rang|پینٹر/.test(lower)) return "Painter";
  if (/tech|mech|ac|fridge|generator|ٹیکنیشن|مکینک/.test(lower)) {
    return "Technician";
  }
  return "Technician";
}

export function sanitizeAvailabilityStatus(
  raw: unknown
): WorkerAvailabilityStatus {
  if (raw === "online" || raw === "booked" || raw === "offline") {
    return raw;
  }
  return "online";
}

export function formatRelativeAgo(isoString?: string): string {
  if (!isoString) return "Abhi";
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

export function makeConversationId(userA: string, userB: string): string {
  return [userA, userB].sort().join("__");
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function derivePinHash(pin: string, saltHex: string): Promise<string> {
  if (
    typeof window !== "undefined" &&
    window.crypto &&
    window.crypto.subtle
  ) {
    const enc = new TextEncoder();
    const keyMaterial = await window.crypto.subtle.importKey(
      "raw",
      enc.encode(pin),
      "PBKDF2",
      false,
      ["deriveBits"]
    );
    const derived = await window.crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        salt: enc.encode(saltHex),
        iterations: 100_000,
        hash: "SHA-256",
      },
      keyMaterial,
      256
    );
    return bytesToHex(new Uint8Array(derived));
  }
  // Fallback deterministic digest if WebCrypto subtle is unavailable
  let acc = 0x811c9dc5;
  const input = `${saltHex}:${pin}`;
  for (let i = 0; i < input.length; i += 1) {
    acc ^= input.charCodeAt(i);
    acc = Math.imul(acc, 0x01000193);
  }
  return (acc >>> 0).toString(16).padStart(8, "0");
}

async function hashPin(pin: string): Promise<{ salt: string; hash: string }> {
  const saltBytes = new Uint8Array(16);
  if (typeof window !== "undefined" && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(saltBytes);
  } else {
    for (let i = 0; i < saltBytes.length; i += 1) {
      saltBytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const salt = bytesToHex(saltBytes);
  const hash = await derivePinHash(pin, salt);
  return { salt, hash };
}

async function verifyPin(
  pin: string,
  salt: string,
  expectedHash: string
): Promise<boolean> {
  const derived = await derivePinHash(pin, salt);
  if (derived.length !== expectedHash.length) return false;
  let diff = 0;
  for (let i = 0; i < derived.length; i += 1) {
    diff |= derived.charCodeAt(i) ^ expectedHash.charCodeAt(i);
  }
  return diff === 0;
}

function createId(prefix: string): string {
  const rand =
    typeof window !== "undefined" && window.crypto?.randomUUID
      ? window.crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now()}-${rand}`;
}

function toPublicUser(account: FirestoreAccountDoc): UserAccount {
  return {
    userId: account.userId,
    identifierDisplay: account.identifierDisplay,
    identifierType: account.identifierType,
    role: account.role === "customer" ? "customer" : "worker",
    hasPin: Boolean(account.pinHash),
    createdAt: account.createdAt,
  };
}

export function buildPublicWorkSummary(
  khataEntries: KhataEntry[],
  completedJobs: CompletedJobRecord[]
): { verifiedJobsCount: number; recentWork: VerifiedWorkItem[] } {
  const khataIds = new Set(khataEntries.map((e) => e.id));
  const khataSourceJobIds = new Set(
    khataEntries.map((e) => e.sourceJobId).filter(Boolean)
  );
  const uniqueCompleted = completedJobs.filter(
    (c) => !khataIds.has(c.id) && !khataSourceJobIds.has(c.jobId)
  );

  const verifiedKhata = khataEntries.filter((e) => Boolean(e.verified));
  const verifiedCompleted = uniqueCompleted.filter((c) => Boolean(c.verified));

  const khataWork: VerifiedWorkItem[] = khataEntries.map((e) => ({
    id: e.id,
    title: e.workDescription || "Kaam",
    titleUrdu: e.workDescriptionUrdu || e.workDescription || "کام",
    customerName: e.customerName || "Gahak",
    customerNameUrdu: e.customerNameUrdu,
    amount: 0,
    createdAt: e.createdAt,
    verified: Boolean(e.verified),
    verificationMethod: e.verificationMethod,
    verifiedAt: e.verifiedAt,
    verificationNote: e.verificationNote,
    customerReview: e.customerReview,
  }));

  const completedWork: VerifiedWorkItem[] = uniqueCompleted.map((c) => ({
    id: c.id,
    title: c.title || "Kaam",
    titleUrdu: c.titleUrdu || c.title || "کام",
    customerName: c.customerName || "Gahak",
    customerNameUrdu: c.customerNameUrdu,
    amount: 0,
    createdAt: c.completedAt,
    verified: Boolean(c.verified ?? true),
    verifiedAt: c.completedAt,
    customerReview: c.customerReview,
  }));

  const recentWork = [...completedWork, ...khataWork]
    .sort((a, b) => {
      const ta = a.createdAt ? Date.parse(a.createdAt) : 0;
      const tb = b.createdAt ? Date.parse(b.createdAt) : 0;
      return tb - ta;
    })
    .slice(0, 8);

  const verifiedJobsCount =
    verifiedKhata.length + verifiedCompleted.length ||
    khataEntries.length + uniqueCompleted.length;

  return { verifiedJobsCount, recentWork };
}

function mapProfileDocToKarigarProfile(
  docData: FirestoreProfileDoc
): KarigarProfile {
  return {
    id: docData.id,
    userId: docData.userId,
    name: docData.name,
    nameUrdu: docData.nameUrdu || docData.name,
    trade: docData.trade,
    tradeUrdu: docData.tradeUrdu || getTradeUrdu(docData.trade),
    areaCity: docData.areaCity,
    areaCityUrdu: docData.areaCityUrdu || docData.areaCity,
    experience: docData.experience || "Tajurbakar",
    experienceUrdu: docData.experienceUrdu || "تجربہ کار",
    phone: docData.phone || "",
    email: docData.email,
    avatarUrl: isValidAvatarDataUrl(docData.avatarUrl)
      ? docData.avatarUrl
      : undefined,
    verifiedJobsCount: docData.verifiedJobsCount ?? 0,
    sampleHistory: Array.isArray(docData.recentWork) ? docData.recentWork : [],
    availabilityStatus:
      docData.role === "worker"
        ? sanitizeAvailabilityStatus(docData.availabilityStatus)
        : undefined,
    liveAreaNote: docData.liveAreaNote,
    liveAreaNoteUrdu: docData.liveAreaNoteUrdu,
    activeAcceptedJobId: docData.activeAcceptedJobId,
    activeAcceptedJobTitle: docData.activeAcceptedJobTitle,
  };
}

function mapProfileDocToDirectoryWorker(
  docData: FirestoreProfileDoc
): DirectoryWorker {
  return {
    id: docData.id,
    userId: docData.userId,
    name: docData.name,
    nameUrdu: docData.nameUrdu || docData.name,
    trade: docData.tradeCategory || normalizeTradeCategory(docData.trade),
    tradeLabel: docData.trade,
    tradeUrdu: docData.tradeUrdu || getTradeUrdu(docData.trade),
    areaCity: docData.areaCity,
    areaCityUrdu: docData.areaCityUrdu || docData.areaCity,
    experience: docData.experience || "Tajurbakar",
    experienceUrdu: docData.experienceUrdu || "تجربہ کار",
    phone: docData.phone || "",
    avatarUrl: isValidAvatarDataUrl(docData.avatarUrl)
      ? docData.avatarUrl
      : undefined,
    verifiedJobsCount: docData.verifiedJobsCount ?? 0,
    recentWork: Array.isArray(docData.recentWork) ? docData.recentWork : [],
    availabilityStatus: sanitizeAvailabilityStatus(docData.availabilityStatus),
    liveAreaNote: docData.liveAreaNote,
    liveAreaNoteUrdu: docData.liveAreaNoteUrdu,
  };
}

async function fetchUserKhataEntries(userId: string): Promise<KhataEntry[]> {
  const path = "khataEntries";
  try {
    const q = query(
      collection(db, path),
      where("userId", "==", userId),
      limit(250)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as KhataEntry & { userId?: string };
        const { userId: _uid, ...entry } = data;
        return { ...entry, id: entry.id || d.id };
      })
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

async function fetchUserCompletedJobs(
  userId: string
): Promise<CompletedJobRecord[]> {
  const path = "completedJobs";
  try {
    const q = query(
      collection(db, path),
      where("userId", "==", userId),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as CompletedJobRecord & { userId?: string };
        const { userId: _uid, ...record } = data;
        return { ...record, id: record.id || d.id };
      })
      .sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function registerAccountInFirestore(params: {
  identifier: string;
  pin?: string;
  role: UserRole;
  name: string;
  nameUrdu?: string;
  trade?: string;
  tradeUrdu?: string;
  city: string;
  cityUrdu?: string;
  experience?: string;
  experienceUrdu?: string;
  avatarUrl?: string;
}): Promise<{ session: AuthSession; workspace: UserWorkspace }> {
  const normalized = normalizeIdentifier(params.identifier);
  if (!normalized) {
    throw new BilingualFirestoreError(
      "Please enter a valid Pakistani phone number or email address.",
      "براہ کرم درست فون نمبر یا ای میل درج کریں۔"
    );
  }

  const accountRole: UserRole =
    params.role === "customer" ? "customer" : "worker";
  const cleanName = params.name.trim();
  const cleanTrade = (params.trade || "").trim();
  const cleanCity = params.city.trim();

  if (
    !cleanName ||
    !cleanCity ||
    (accountRole === "worker" && !cleanTrade)
  ) {
    throw new BilingualFirestoreError(
      accountRole === "customer"
        ? "Name and city/area are required to register."
        : "Name, trade/skill, and city are required to register.",
      accountRole === "customer"
        ? "رجسٹریشن کے لیے نام اور شہر یا علاقہ لکھنا ضروری ہے۔"
        : "رجسٹریشن کے لیے نام، ہنر اور شہر لکھنا ضروری ہے۔"
    );
  }

  const cleanPin = (params.pin || "").trim();
  if (cleanPin.length > 0 && cleanPin.length < 4) {
    throw new BilingualFirestoreError(
      "Optional PIN must be at least 4 characters.",
      "پن کوڈ کم از کم چار ہنسوں کا ہونا چاہیے۔"
    );
  }

  const accountRef = doc(db, "accounts", normalized.userId);
  let existingAccount;
  try {
    existingAccount = await getDoc(accountRef);
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.GET,
      `accounts/${normalized.userId}`
    );
  }

  if (existingAccount.exists()) {
    throw new BilingualFirestoreError(
      "An account with this phone number or email already exists. Please login.",
      "یہ فون نمبر یا ای میل پہلے سے رجسٹر ہے، براہ کرم لاگ ان کریں۔"
    );
  }

  const pinData = cleanPin.length >= 4 ? await hashPin(cleanPin) : undefined;
  const nowIso = new Date().toISOString();

  const accountDoc: FirestoreAccountDoc = stripUndefined({
    userId: normalized.userId,
    identifierDisplay: normalized.identifierDisplay,
    identifierType: normalized.identifierType,
    role: accountRole,
    pinSalt: pinData?.salt,
    pinHash: pinData?.hash,
    pinAlgo: pinData ? ("pbkdf2" as const) : undefined,
    createdAt: nowIso,
  });

  const effectiveTrade = accountRole === "customer" ? "Customer" : cleanTrade;
  const effectiveTradeUrdu =
    accountRole === "customer"
      ? "گاہک"
      : params.tradeUrdu?.trim() || getTradeUrdu(cleanTrade);

  const profileDoc: FirestoreProfileDoc = stripUndefined({
    id: `profile-${normalized.userId}`,
    userId: normalized.userId,
    role: accountRole,
    name: cleanName,
    nameUrdu: params.nameUrdu?.trim() || cleanName,
    trade: effectiveTrade,
    tradeCategory:
      accountRole === "customer"
        ? ("Technician" as const)
        : normalizeTradeCategory(effectiveTrade),
    tradeUrdu: effectiveTradeUrdu,
    areaCity: cleanCity,
    areaCityUrdu: params.cityUrdu?.trim() || cleanCity,
    experience:
      accountRole === "customer"
        ? "Gahak"
        : params.experience?.trim() || "Tajurbakar",
    experienceUrdu:
      accountRole === "customer"
        ? "گاہک"
        : params.experienceUrdu?.trim() || "تجربہ کار",
    phone:
      normalized.identifierType === "phone"
        ? normalized.identifierDisplay
        : "",
    email:
      normalized.identifierType === "email"
        ? normalized.identifierDisplay
        : undefined,
    avatarUrl: isValidAvatarDataUrl(params.avatarUrl)
      ? params.avatarUrl
      : undefined,
    availabilityStatus: accountRole === "worker" ? ("online" as const) : undefined,
    appliedJobIds: [],
    verifiedJobsCount: 0,
    recentWork: [],
    updatedAt: nowIso,
  });

  try {
    await setDoc(accountRef, accountDoc);
    await setDoc(doc(db, "profiles", normalized.userId), profileDoc);
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `accounts/${normalized.userId}`
    );
  }

  return {
    session: {
      token: `fs-${normalized.userId}`,
      user: toPublicUser(accountDoc),
    },
    workspace: {
      profile: mapProfileDocToKarigarProfile(profileDoc),
      khataEntries: [],
      appliedJobIds: [],
      completedJobs: [],
    },
  };
}

export async function loginAccountInFirestore(params: {
  identifier: string;
  pin?: string;
  role: UserRole;
}): Promise<{ session: AuthSession; workspace: UserWorkspace }> {
  const normalized = normalizeIdentifier(params.identifier);
  if (!normalized) {
    throw new BilingualFirestoreError(
      "Please enter a valid Pakistani phone number or email address.",
      "براہ کرم درست فون نمبر یا ای میل درج کریں۔"
    );
  }

  const requestedRole: UserRole =
    params.role === "customer" ? "customer" : "worker";
  const accountRef = doc(db, "accounts", normalized.userId);
  const profileRef = doc(db, "profiles", normalized.userId);

  let accountSnap;
  try {
    accountSnap = await getDoc(accountRef);
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.GET,
      `accounts/${normalized.userId}`
    );
  }

  const cleanPin = (params.pin || "").trim();

  if (!accountSnap.exists()) {
    if (cleanPin.length > 0 && cleanPin.length < 4) {
      throw new BilingualFirestoreError(
        "Optional PIN must be at least 4 characters.",
        "پن کوڈ کم از کم چار ہنسوں کا ہونا چاہیے۔"
      );
    }

    const pinData = cleanPin.length >= 4 ? await hashPin(cleanPin) : undefined;
    const nowIso = new Date().toISOString();

    const newAccount: FirestoreAccountDoc = stripUndefined({
      userId: normalized.userId,
      identifierDisplay: normalized.identifierDisplay,
      identifierType: normalized.identifierType,
      role: requestedRole,
      pinSalt: pinData?.salt,
      pinHash: pinData?.hash,
      pinAlgo: pinData ? ("pbkdf2" as const) : undefined,
      createdAt: nowIso,
    });

    const starterProfile: FirestoreProfileDoc = stripUndefined({
      id: `profile-${normalized.userId}`,
      userId: normalized.userId,
      role: requestedRole,
      name: requestedRole === "customer" ? "Mohtaram Gahak" : "Ustad Karigar",
      nameUrdu: requestedRole === "customer" ? "محترم گاہک" : "استاد کاریگر",
      trade: requestedRole === "customer" ? "Customer" : "Karigar",
      tradeCategory: "Technician",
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
      availabilityStatus:
        requestedRole === "worker" ? ("online" as const) : undefined,
      appliedJobIds: [],
      verifiedJobsCount: 0,
      recentWork: [],
      updatedAt: nowIso,
    });

    try {
      await setDoc(accountRef, newAccount);
      await setDoc(profileRef, starterProfile);
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.WRITE,
        `accounts/${normalized.userId}`
      );
    }

    return {
      session: {
        token: `fs-${normalized.userId}`,
        user: toPublicUser(newAccount),
      },
      workspace: {
        profile: mapProfileDocToKarigarProfile(starterProfile),
        khataEntries: [],
        appliedJobIds: [],
        completedJobs: [],
      },
    };
  }

  const account = accountSnap.data() as FirestoreAccountDoc;
  if (account.pinHash && account.pinSalt) {
    if (
      !cleanPin ||
      !(await verifyPin(cleanPin, account.pinSalt, account.pinHash))
    ) {
      throw new BilingualFirestoreError(
        "Incorrect 4-digit PIN / Password.",
        "پن کوڈ غلط ہے۔ براہ کرم درست پن کوڈ درج کریں۔"
      );
    }
  }

  let profileSnap;
  try {
    profileSnap = await getDoc(profileRef);
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.GET,
      `profiles/${normalized.userId}`
    );
  }

  const effectiveRole: UserRole =
    account.role === "customer" ? "customer" : "worker";
  let profileDoc: FirestoreProfileDoc;

  if (!profileSnap.exists()) {
    profileDoc = stripUndefined({
      id: `profile-${account.userId}`,
      userId: account.userId,
      role: effectiveRole,
      name: effectiveRole === "customer" ? "Mohtaram Gahak" : "Ustad Karigar",
      nameUrdu: effectiveRole === "customer" ? "محترم گاہک" : "استاد کاریگر",
      trade: effectiveRole === "customer" ? "Customer" : "Karigar",
      tradeCategory: "Technician",
      tradeUrdu: effectiveRole === "customer" ? "گاہک" : "کاریگر",
      areaCity: "Pakistan",
      areaCityUrdu: "پاکستان",
      experience: effectiveRole === "customer" ? "Gahak" : "Tajurbakar",
      experienceUrdu: effectiveRole === "customer" ? "گاہک" : "تجربہ کار",
      phone:
        account.identifierType === "phone" ? account.identifierDisplay : "",
      email:
        account.identifierType === "email"
          ? account.identifierDisplay
          : undefined,
      availabilityStatus:
        effectiveRole === "worker" ? ("online" as const) : undefined,
      appliedJobIds: [],
      verifiedJobsCount: 0,
      recentWork: [],
      updatedAt: new Date().toISOString(),
    });
    try {
      await setDoc(profileRef, profileDoc);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `profiles/${account.userId}`);
    }
  } else {
    profileDoc = profileSnap.data() as FirestoreProfileDoc;
  }

  const [khataEntries, completedJobs] = await Promise.all([
    fetchUserKhataEntries(account.userId),
    fetchUserCompletedJobs(account.userId),
  ]);

  return {
    session: {
      token: `fs-${account.userId}`,
      user: toPublicUser(account),
    },
    workspace: {
      profile: mapProfileDocToKarigarProfile(profileDoc),
      khataEntries,
      appliedJobIds: Array.isArray(profileDoc.appliedJobIds)
        ? profileDoc.appliedJobIds
        : [],
      completedJobs,
    },
  };
}

export async function restoreSessionFromFirestore(
  userId: string
): Promise<{ session: AuthSession; workspace: UserWorkspace } | null> {
  if (!userId.trim()) return null;
  const cleanUid = userId.trim();
  try {
    const accountSnap = await getDoc(doc(db, "accounts", cleanUid));
    if (!accountSnap.exists()) return null;
    const account = accountSnap.data() as FirestoreAccountDoc;
    const profileSnap = await getDoc(doc(db, "profiles", cleanUid));
    if (!profileSnap.exists()) return null;
    const profileDoc = profileSnap.data() as FirestoreProfileDoc;
    const [khataEntries, completedJobs] = await Promise.all([
      fetchUserKhataEntries(cleanUid),
      fetchUserCompletedJobs(cleanUid),
    ]);
    return {
      session: {
        token: `fs-${cleanUid}`,
        user: toPublicUser(account),
      },
      workspace: {
        profile: mapProfileDocToKarigarProfile(profileDoc),
        khataEntries,
        appliedJobIds: Array.isArray(profileDoc.appliedJobIds)
          ? profileDoc.appliedJobIds
          : [],
        completedJobs,
      },
    };
  } catch {
    return null;
  }
}

export function subscribeOwnProfile(
  userId: string,
  onData: (data: { profile: KarigarProfile; appliedJobIds: string[] }) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `profiles/${userId}`;
  return onSnapshot(
    doc(db, "profiles", userId),
    (snap) => {
      if (!snap.exists()) return;
      const docData = snap.data() as FirestoreProfileDoc;
      onData({
        profile: mapProfileDocToKarigarProfile(docData),
        appliedJobIds: Array.isArray(docData.appliedJobIds)
          ? docData.appliedJobIds
          : [],
      });
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export function subscribeDirectoryWorkers(
  onData: (workers: DirectoryWorker[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = "profiles";
  const q = query(
    collection(db, path),
    where("role", "==", "worker"),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      const workers = snap.docs
        .map((d) => mapProfileDocToDirectoryWorker(d.data() as FirestoreProfileDoc))
        .filter((w) => Boolean(w.name));
      onData(workers);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function fetchDirectoryWorkersFromFirestore(): Promise<DirectoryWorker[]> {
  const path = "profiles";
  try {
    const q = query(
      collection(db, path),
      where("role", "==", "worker"),
      limit(150)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapProfileDocToDirectoryWorker(d.data() as FirestoreProfileDoc))
      .filter((w) => Boolean(w.name));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeKhataEntries(
  userId: string,
  onData: (entries: KhataEntry[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = "khataEntries";
  const q = query(
    collection(db, path),
    where("userId", "==", userId),
    limit(250)
  );
  return onSnapshot(
    q,
    (snap) => {
      const entries = snap.docs
        .map((d) => {
          const data = d.data() as KhataEntry & { userId?: string };
          const { userId: _uid, ...rest } = data;
          return { ...rest, id: rest.id || d.id };
        })
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      onData(entries);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeCompletedJobs(
  userId: string,
  onData: (records: CompletedJobRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = "completedJobs";
  const q = query(
    collection(db, path),
    where("userId", "==", userId),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const records = snap.docs
        .map((d) => {
          const data = d.data() as CompletedJobRecord & { userId?: string };
          const { userId: _uid, ...rest } = data;
          return { ...rest, id: rest.id || d.id };
        })
        .sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt));
      onData(records);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeJobs(
  onData: (jobs: JobListing[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = "jobs";
  const q = query(
    collection(db, path),
    orderBy("createdAt", "desc"),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const jobs = snap.docs.map((d) => {
        const job = d.data() as JobListing;
        return {
          ...job,
          id: job.id || d.id,
          postedAgo: formatRelativeAgo(job.createdAt),
        };
      });
      onData(jobs);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

function extractMessageTimestampMs(data: Record<string, unknown>): number {
  if (typeof data.timestampMs === "number" && Number.isFinite(data.timestampMs)) {
    return data.timestampMs;
  }
  const srv = data.serverTimestamp as { toMillis?: () => number } | undefined;
  if (srv && typeof srv.toMillis === "function") {
    return srv.toMillis();
  }
  if (typeof data.createdAt === "string") {
    const parsed = Date.parse(data.createdAt);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

export function subscribeMessages(
  userId: string,
  onData: (messages: ChatMessage[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = "messages";
  const q = query(
    collection(db, path),
    where("participants", "array-contains", userId)
  );
  return onSnapshot(
    q,
    (snap) => {
      const messages = snap.docs
        .map((d) => {
          const raw = d.data() as ChatMessage & {
            participants?: string[];
            timestampMs?: number;
            serverTimestamp?: { toMillis?: () => number } | null;
          };
          const tsMs = extractMessageTimestampMs(
            raw as unknown as Record<string, unknown>
          );
          const createdAt =
            raw.createdAt ||
            (tsMs > 0 ? new Date(tsMs).toISOString() : new Date().toISOString());
          const {
            participants: _p,
            timestampMs: _tm,
            serverTimestamp: _st,
            ...msg
          } = raw;
          return {
            ...msg,
            id: msg.id || d.id,
            createdAt,
            _sortTs: tsMs || Date.parse(createdAt) || 0,
          };
        })
        .sort((a, b) => a._sortTs - b._sortTs)
        .map(({ _sortTs: _ignored, ...msg }) => msg);
      onData(messages);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function saveOwnProfileToFirestore(
  userId: string,
  role: UserRole,
  updated: KarigarProfile,
  khataEntries: KhataEntry[],
  completedJobs: CompletedJobRecord[]
): Promise<void> {
  const path = `profiles/${userId}`;
  const summary = buildPublicWorkSummary(khataEntries, completedJobs);
  const patch: Record<string, unknown> = {
    name: updated.name,
    nameUrdu: updated.nameUrdu || updated.name,
    trade: updated.trade,
    tradeCategory:
      role === "customer" ? "Technician" : normalizeTradeCategory(updated.trade),
    tradeUrdu: updated.tradeUrdu || getTradeUrdu(updated.trade),
    areaCity: updated.areaCity,
    areaCityUrdu: updated.areaCityUrdu || updated.areaCity,
    experience: updated.experience || "Tajurbakar",
    experienceUrdu: updated.experienceUrdu || "تجربہ کار",
    phone: updated.phone || "",
    email: updated.email ? updated.email : deleteField(),
    avatarUrl: isValidAvatarDataUrl(updated.avatarUrl)
      ? updated.avatarUrl
      : deleteField(),
    verifiedJobsCount: summary.verifiedJobsCount,
    recentWork: stripUndefined(summary.recentWork),
    updatedAt: new Date().toISOString(),
  };

  if (role === "worker") {
    patch.availabilityStatus = sanitizeAvailabilityStatus(
      updated.availabilityStatus
    );
  }

  try {
    await updateDoc(doc(db, "profiles", userId), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateWorkerAvailabilityInFirestore(
  userId: string,
  status: WorkerAvailabilityStatus,
  liveArea?: { note?: string; noteUrdu?: string; clear?: boolean },
  acceptedJob?: { id: string; title: string } | null
): Promise<void> {
  const path = `profiles/${userId}`;
  const patch: Record<string, unknown> = {
    availabilityStatus: sanitizeAvailabilityStatus(status),
    updatedAt: new Date().toISOString(),
  };

  if (liveArea?.clear) {
    patch.liveAreaNote = deleteField();
    patch.liveAreaNoteUrdu = deleteField();
  } else if (liveArea?.note) {
    const cleanNote = liveArea.note.trim().slice(0, 140);
    const cleanNoteUrdu = (liveArea.noteUrdu || liveArea.note)
      .trim()
      .slice(0, 180);
    patch.liveAreaNote = cleanNote;
    patch.liveAreaNoteUrdu = cleanNoteUrdu;
  }

  if (acceptedJob === null) {
    patch.activeAcceptedJobId = deleteField();
    patch.activeAcceptedJobTitle = deleteField();
  } else if (acceptedJob) {
    patch.activeAcceptedJobId = acceptedJob.id.trim().slice(0, 120);
    patch.activeAcceptedJobTitle = acceptedJob.title.trim().slice(0, 140);
  }

  try {
    await updateDoc(doc(db, "profiles", userId), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateAppliedJobsInFirestore(
  userId: string,
  appliedJobIds: string[]
): Promise<void> {
  const path = `profiles/${userId}`;
  try {
    await updateDoc(doc(db, "profiles", userId), {
      appliedJobIds,
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

async function syncWorkerPublicSummary(
  userId: string,
  khataEntries: KhataEntry[],
  completedJobs: CompletedJobRecord[]
): Promise<void> {
  const summary = buildPublicWorkSummary(khataEntries, completedJobs);
  try {
    await updateDoc(doc(db, "profiles", userId), {
      verifiedJobsCount: summary.verifiedJobsCount,
      recentWork: stripUndefined(summary.recentWork),
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `profiles/${userId}`);
  }
}

export async function upsertKhataEntryInFirestore(
  userId: string,
  entry: KhataEntry,
  nextEntries: KhataEntry[],
  completedJobs: CompletedJobRecord[]
): Promise<void> {
  const path = `khataEntries/${entry.id}`;
  try {
    await setDoc(
      doc(db, "khataEntries", entry.id),
      stripUndefined({ ...entry, userId })
    );
    await syncWorkerPublicSummary(userId, nextEntries, completedJobs);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateKhataEntryFieldsInFirestore(
  userId: string,
  entryId: string,
  fields: Partial<KhataEntry>,
  nextEntries: KhataEntry[],
  completedJobs: CompletedJobRecord[]
): Promise<void> {
  const path = `khataEntries/${entryId}`;
  try {
    await updateDoc(doc(db, "khataEntries", entryId), stripUndefined(fields));
    await syncWorkerPublicSummary(userId, nextEntries, completedJobs);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteKhataEntryInFirestore(
  userId: string,
  entryId: string,
  nextEntries: KhataEntry[],
  completedJobs: CompletedJobRecord[]
): Promise<void> {
  const path = `khataEntries/${entryId}`;
  try {
    await deleteDoc(doc(db, "khataEntries", entryId));
    await syncWorkerPublicSummary(userId, nextEntries, completedJobs);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function verifyWorkEntryInFirestore(
  userId: string,
  entryId: string,
  method: VerificationMethod,
  note: string | undefined,
  nextEntries: KhataEntry[],
  nextCompletedJobs: CompletedJobRecord[]
): Promise<void> {
  const verifiedAt = new Date().toISOString();
  try {
    const khataRef = doc(db, "khataEntries", entryId);
    const khataSnap = await getDoc(khataRef);
    if (khataSnap.exists()) {
      await updateDoc(
        khataRef,
        stripUndefined({
          verified: true,
          verificationMethod: method,
          verifiedAt,
          verificationNote: note,
        })
      );
    }

    const doneRef = doc(db, "completedJobs", entryId);
    const doneSnap = await getDoc(doneRef);
    if (doneSnap.exists()) {
      await updateDoc(doneRef, { verified: true });
    }

    await syncWorkerPublicSummary(userId, nextEntries, nextCompletedJobs);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `khataEntries/${entryId}`);
  }
}

export async function createJobInFirestore(
  posterUser: UserAccount,
  posterProfile: KarigarProfile,
  payload: {
    trade: JobListing["trade"] | string;
    title: string;
    titleUrdu?: string;
    area: string;
    city?: string;
    payAmount?: number;
    duration?: string;
    phone?: string;
    description?: string;
    descriptionUrdu?: string;
    urgent?: boolean;
    targetWorkerUserId?: string;
  }
): Promise<JobListing> {
  const cleanTitle = payload.title.trim().slice(0, 140);
  const cleanArea = payload.area.trim().slice(0, 100);
  const cleanCity =
    (payload.city || "").trim().slice(0, 60) ||
    posterProfile.areaCity ||
    "Pakistan";

  if (!cleanTitle || !cleanArea) {
    throw new BilingualFirestoreError(
      "Job title and area are required.",
      "کام کا نام اور علاقہ لکھنا ضروری ہے۔"
    );
  }

  let targetWorkerName: string | undefined;
  const targetWorkerId = payload.targetWorkerUserId?.trim() || undefined;
  if (targetWorkerId) {
    try {
      const targetSnap = await getDoc(doc(db, "profiles", targetWorkerId));
      if (targetSnap.exists()) {
        const data = targetSnap.data() as FirestoreProfileDoc;
        targetWorkerName = data.name;
      }
    } catch {
      // optional lookup
    }
  }

  const payAmount = Math.max(300, Math.round(Number(payload.payAmount) || 2000));
  const trade = normalizeTradeCategory(String(payload.trade || "Plumber"));
  const phone =
    (payload.phone || "").trim() ||
    posterProfile.phone ||
    (posterUser.identifierType === "phone" ? posterUser.identifierDisplay : "");

  const jobId = createId("job");
  const nowIso = new Date().toISOString();
  const newJob: JobListing = stripUndefined({
    id: jobId,
    trade,
    title: cleanTitle,
    titleUrdu:
      payload.titleUrdu?.trim().slice(0, 160) || cleanTitle,
    area: cleanArea,
    city: cleanCity,
    payLabel: `Rs ${payAmount.toLocaleString("en-PK")}`,
    payAmount,
    duration: payload.duration?.trim().slice(0, 40) || "1 Din",
    posterUserId: posterUser.userId,
    posterName: posterProfile.name || posterUser.identifierDisplay,
    posterNameUrdu: posterProfile.nameUrdu || posterProfile.name,
    posterProfileId: posterProfile.id,
    posterAvatarUrl: isValidAvatarDataUrl(posterProfile.avatarUrl)
      ? posterProfile.avatarUrl
      : undefined,
    phone,
    description:
      payload.description?.trim().slice(0, 500) ||
      "Fori kaam ke liye rabta karein.",
    descriptionUrdu:
      payload.descriptionUrdu?.trim().slice(0, 500) ||
      payload.description?.trim().slice(0, 500) ||
      "فوری کام کے لیے رابطہ کریں۔",
    postedAgo: "Abhi",
    createdAt: nowIso,
    urgent: Boolean(payload.urgent ?? true),
    status: "open" as const,
    targetWorkerUserId: targetWorkerId,
    targetWorkerName,
  });

  try {
    await setDoc(doc(db, "jobs", jobId), newJob);
    return newJob;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `jobs/${jobId}`);
  }
}

export async function acceptJobInFirestore(
  jobId: string,
  workerAccount: UserAccount,
  workerProfile: KarigarProfile,
  currentAppliedIds: string[]
): Promise<void> {
  const jobRef = doc(db, "jobs", jobId);
  const profileRef = doc(db, "profiles", workerAccount.userId);
  const nextApplied = currentAppliedIds.includes(jobId)
    ? currentAppliedIds
    : [...currentAppliedIds, jobId];

  try {
    await runTransaction(db, async (tx) => {
      const jobSnap = await tx.get(jobRef);
      if (!jobSnap.exists()) {
        throw new BilingualFirestoreError(
          "Job not found.",
          "یہ کام موجود نہیں ہے۔"
        );
      }
      const job = jobSnap.data() as JobListing;
      if (
        job.status === "accepted" &&
        job.acceptedByUserId &&
        job.acceptedByUserId !== workerAccount.userId
      ) {
        throw new BilingualFirestoreError(
          "This job has already been accepted by another worker.",
          "یہ کام پہلے ہی کسی اور کاریگر نے قبول کر لیا ہے۔"
        );
      }

      const workerPhone =
        workerProfile.phone ||
        (workerAccount.identifierType === "phone"
          ? workerAccount.identifierDisplay
          : "");

      tx.update(
        jobRef,
        stripUndefined({
          status: "accepted",
          acceptedByUserId: workerAccount.userId,
          acceptedByName: workerProfile.name,
          acceptedByNameUrdu: workerProfile.nameUrdu || workerProfile.name,
          acceptedByPhone: workerPhone,
          acceptedByAvatarUrl: isValidAvatarDataUrl(workerProfile.avatarUrl)
            ? workerProfile.avatarUrl
            : undefined,
          acceptedAt: new Date().toISOString(),
        })
      );

      tx.update(profileRef, {
        availabilityStatus: "booked",
        activeAcceptedJobId: job.id,
        activeAcceptedJobTitle: job.title,
        appliedJobIds: nextApplied,
        updatedAt: new Date().toISOString(),
      });
    });
  } catch (error) {
    if (error instanceof BilingualFirestoreError) throw error;
    handleFirestoreError(error, OperationType.UPDATE, `jobs/${jobId}`);
  }
}

export async function completeJobInFirestore(
  jobId: string,
  workerUserId: string,
  completedEntry: KhataEntry,
  nextEntries: KhataEntry[],
  completedJobs: CompletedJobRecord[]
): Promise<void> {
  const jobRef = doc(db, "jobs", jobId);
  const profileRef = doc(db, "profiles", workerUserId);
  const khataRef = doc(db, "khataEntries", completedEntry.id);
  const summary = buildPublicWorkSummary(nextEntries, completedJobs);

  try {
    const jobSnap = await getDoc(jobRef);
    if (jobSnap.exists()) {
      await updateDoc(jobRef, {
        status: "completed",
        completedAt: new Date().toISOString(),
      });
    }

    await setDoc(khataRef, stripUndefined({ ...completedEntry, userId: workerUserId }));

    await updateDoc(profileRef, {
      availabilityStatus: "online",
      activeAcceptedJobId: deleteField(),
      activeAcceptedJobTitle: deleteField(),
      verifiedJobsCount: summary.verifiedJobsCount,
      recentWork: stripUndefined(summary.recentWork),
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `jobs/${jobId}`);
  }
}

export async function sendTextMessageInFirestore(
  senderAccount: UserAccount,
  senderProfile: KarigarProfile,
  recipientUserId: string,
  text: string,
  textUrdu?: string,
  jobId?: string
): Promise<ChatMessage> {
  const cleanRecipient = recipientUserId.trim();
  const cleanText = text.trim().slice(0, 1000);
  if (!cleanRecipient || !cleanText) {
    throw new BilingualFirestoreError(
      "Recipient and message text are required.",
      "پیغام بھیجنے کے لیے تحریر اور وصول کنندہ ضروری ہیں۔"
    );
  }

  const msgId = createId("msg");
  const nowMs = Date.now();
  const message: ChatMessage = stripUndefined({
    id: msgId,
    conversationId: makeConversationId(senderAccount.userId, cleanRecipient),
    jobId: jobId?.trim() || undefined,
    senderUserId: senderAccount.userId,
    senderRole: senderAccount.role === "customer" ? "customer" : "worker",
    senderName: senderProfile.name || senderAccount.identifierDisplay,
    recipientUserId: cleanRecipient,
    kind: "text",
    text: cleanText,
    textUrdu: textUrdu?.trim().slice(0, 1000) || undefined,
    createdAt: new Date(nowMs).toISOString(),
  });

  try {
    await setDoc(
      doc(db, "messages", msgId),
      stripUndefined({
        ...message,
        senderId: senderAccount.userId,
        receiverId: cleanRecipient,
        timestampMs: nowMs,
        serverTimestamp: serverTimestamp(),
        participants: [senderAccount.userId, cleanRecipient],
      })
    );
    return message;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `messages/${msgId}`);
  }
}

export async function saveVoiceMessageInFirestore(
  senderAccount: UserAccount,
  senderProfile: KarigarProfile,
  payload: {
    recipientUserId: string;
    text: string;
    textUrdu?: string;
    audioBase64?: string;
    audioMimeType?: string;
    durationSeconds: number;
    jobId?: string;
  }
): Promise<ChatMessage> {
  const cleanRecipient = payload.recipientUserId.trim();
  if (!cleanRecipient) {
    throw new BilingualFirestoreError(
      "Recipient is required for voice message.",
      "وائس پیغام بھیجنے کے لیے وصول کنندہ ضروری ہے۔"
    );
  }
  const safeAudio =
    payload.audioBase64 &&
    payload.audioBase64.length <= MAX_CHAT_AUDIO_BASE64_LENGTH
      ? payload.audioBase64
      : undefined;

  const msgId = createId("msg");
  const nowMs = Date.now();
  const message: ChatMessage = stripUndefined({
    id: msgId,
    conversationId: makeConversationId(senderAccount.userId, cleanRecipient),
    jobId: payload.jobId?.trim() || undefined,
    senderUserId: senderAccount.userId,
    senderRole: senderAccount.role === "customer" ? "customer" : "worker",
    senderName: senderProfile.name || senderAccount.identifierDisplay,
    recipientUserId: cleanRecipient,
    kind: "voice",
    text: payload.text.trim().slice(0, 800) || "Voice Note",
    textUrdu: payload.textUrdu?.trim().slice(0, 800) || "وائس پیغام",
    audioBase64: safeAudio,
    audioMimeType: safeAudio ? payload.audioMimeType || "audio/webm" : undefined,
    durationSeconds: Math.max(1, Math.round(Number(payload.durationSeconds) || 1)),
    createdAt: new Date(nowMs).toISOString(),
  });

  try {
    await setDoc(
      doc(db, "messages", msgId),
      stripUndefined({
        ...message,
        senderId: senderAccount.userId,
        receiverId: cleanRecipient,
        timestampMs: nowMs,
        serverTimestamp: serverTimestamp(),
        participants: [senderAccount.userId, cleanRecipient],
      })
    );
    return message;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `messages/${msgId}`);
  }
}

export async function saveCustomerReviewInFirestore(params: {
  reviewerAccount: UserAccount;
  reviewerProfile: KarigarProfile;
  workerTargetId: string;
  workItemId: string;
  review: CustomerReview;
}): Promise<void> {
  const { reviewerAccount, reviewerProfile, workerTargetId, workItemId, review } =
    params;

  if (reviewerAccount.role !== "customer") {
    throw new BilingualFirestoreError(
      "Only Customers can submit a rating for a Karigar.",
      "کاریگر کو ریٹنگ صرف گاہک دے سکتے ہیں۔"
    );
  }

  const cleanReview: CustomerReview = stripUndefined({
    rating: Math.min(5, Math.max(1, Math.round(Number(review.rating) || 5))),
    text: review.text.trim().slice(0, 260) || "Bohat acha aur safai se kaam kiya",
    textUrdu:
      (review.textUrdu || review.text).trim().slice(0, 320) ||
      "بہت اچھا اور صفائی سے کام کیا",
    createdAt: review.createdAt || new Date().toISOString(),
  });

  const targetUserId = workerTargetId.startsWith("profile-")
    ? workerTargetId.slice("profile-".length)
    : workerTargetId;

  const reviewId = createId("rev");
  try {
    await setDoc(
      doc(db, "reviews", reviewId),
      stripUndefined({
        id: reviewId,
        workerUserId: targetUserId,
        workItemId,
        reviewerUserId: reviewerAccount.userId,
        reviewerName: reviewerProfile.name || reviewerAccount.identifierDisplay,
        rating: cleanReview.rating,
        text: cleanReview.text,
        textUrdu: cleanReview.textUrdu,
        createdAt: cleanReview.createdAt,
      })
    );

    const profileRef = doc(db, "profiles", targetUserId);
    const profileSnap = await getDoc(profileRef);

    // Update worker's matching khataEntry or completedJob if present
    let matchedInWorkerDocs = false;
    if (workItemId) {
      const khataRef = doc(db, "khataEntries", workItemId);
      const khataSnap = await getDoc(khataRef);
      if (khataSnap.exists()) {
        await updateDoc(khataRef, { customerReview: cleanReview });
        matchedInWorkerDocs = true;
      }
      const doneRef = doc(db, "completedJobs", workItemId);
      const doneSnap = await getDoc(doneRef);
      if (doneSnap.exists()) {
        await updateDoc(doneRef, { customerReview: cleanReview });
        matchedInWorkerDocs = true;
      }
    }

    if (!matchedInWorkerDocs) {
      const workerKhata = await fetchUserKhataEntries(targetUserId);
      if (workerKhata.length > 0) {
        const slot =
          workerKhata.find((e) => !e.customerReview) || workerKhata[0];
        await updateDoc(doc(db, "khataEntries", slot.id), {
          customerReview: cleanReview,
        });
      } else if (profileSnap.exists()) {
        const pData = profileSnap.data() as FirestoreProfileDoc;
        const newEntryId = workItemId || createId("cust-review");
        const reviewEntry: KhataEntry = {
          id: newEntryId,
          customerName:
            reviewerProfile.name || reviewerAccount.identifierDisplay || "Gahak",
          customerNameUrdu: reviewerProfile.nameUrdu || "گاہک",
          workDescription: `${pData.trade || "Kaam"} service`,
          workDescriptionUrdu: `${pData.tradeUrdu || "کام"} کی سروس`,
          totalAmount: 0,
          paidAmount: 0,
          pendingAmount: 0,
          createdAt: cleanReview.createdAt,
          verified: true,
          verificationMethod: "customer_code",
          customerReview: cleanReview,
        };
        await setDoc(
          doc(db, "khataEntries", newEntryId),
          stripUndefined({ ...reviewEntry, userId: targetUserId })
        );
      }
    }

    if (profileSnap.exists()) {
      const [latestKhata, latestDone] = await Promise.all([
        fetchUserKhataEntries(targetUserId),
        fetchUserCompletedJobs(targetUserId),
      ]);
      const summary = buildPublicWorkSummary(latestKhata, latestDone);
      await updateDoc(profileRef, {
        verifiedJobsCount: summary.verifiedJobsCount,
        recentWork: stripUndefined(summary.recentWork),
        updatedAt: new Date().toISOString(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `reviews/${reviewId}`);
  }
}

export async function fetchProfileSummary(userId: string): Promise<{
  userId: string;
  name: string;
  nameUrdu?: string;
  phone: string;
  avatarUrl?: string;
  role: UserRole;
  availabilityStatus?: WorkerAvailabilityStatus;
  subtitle?: string;
} | null> {
  const cleanId = userId.trim();
  if (!cleanId) return null;
  try {
    const snap = await getDoc(doc(db, "profiles", cleanId));
    if (!snap.exists()) return null;
    const data = snap.data() as FirestoreProfileDoc;
    const role: UserRole = data.role === "customer" ? "customer" : "worker";
    return {
      userId: data.userId || cleanId,
      name: data.name || (role === "customer" ? "Mohtaram Gahak" : "Ustad Karigar"),
      nameUrdu: data.nameUrdu || data.name,
      phone: data.phone || "",
      avatarUrl: isValidAvatarDataUrl(data.avatarUrl) ? data.avatarUrl : undefined,
      role,
      availabilityStatus:
        role === "worker"
          ? sanitizeAvailabilityStatus(data.availabilityStatus)
          : undefined,
      subtitle:
        role === "customer"
          ? data.areaCity || "Gahak"
          : [data.trade, data.areaCity].filter(Boolean).join(" · "),
    };
  } catch {
    return null;
  }
}

