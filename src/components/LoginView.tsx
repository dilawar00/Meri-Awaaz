import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Loader2,
  Mic,
  Square,
  Trash2,
  User,
  Volume2,
  X,
} from "lucide-react";
import type {
  AppLanguage,
  AuthSession,
  UserRole,
  UserWorkspace,
} from "../types";
import {
  BilingualFirestoreError,
  loginAccountInFirestore,
  registerAccountInFirestore,
} from "../services/firestoreService";
import { resizeSquareAvatar } from "../utils/image";
import {
  applyDetectedSpeechLanguage,
  clearSpeechError,
  getAppLanguage,
  getSpeechError,
  getSpeechState,
  speakUrduAudio,
  subscribeSpeechError,
  subscribeSpeechState,
  type SpeechStateSnapshot,
} from "../utils/speech";
import {
  GahakRoleIllustration,
  KarigarRoleIllustration,
  MeriAwaazLogo,
  TradeIllustrationSvg,
} from "./BrandIllustrations";
import { LanguageBar } from "./LanguageBar";
import { SpeakButton } from "./SpeakButton";

interface LoginViewProps {
  voiceEnabled: boolean;
  onAuthenticated: (session: AuthSession, workspace: UserWorkspace) => void;
}

const TRADE_OPTIONS = [
  { id: "Plumber", label: "Plumber", urdu: "پلمبر" },
  { id: "Electrician", label: "Electrician", urdu: "الیکٹریشن" },
  { id: "Raj Mistri", label: "Mason", urdu: "مستری" },
  { id: "Painter", label: "Painter", urdu: "پینٹر" },
  { id: "Technician", label: "Mechanic", urdu: "مکینک" },
];

const REG_GUIDE_SPEECH_KEY = "reg-voice-guide";
const REGISTRATION_GUIDE_URDU =
  "نیا اکاؤنٹ بنانے کے لیے مائیک دبا کر اپنا نام، موبائل نمبر، شہر، ہنر، اور چار ہندسوں کا پن کوڈ بول دیں۔";

function normalizeSpokenTrade(
  rawTrade: string,
  rawTradeUrdu?: string
): { trade: string; tradeUrdu: string } {
  const clean = rawTrade.trim();
  const lower = clean.toLowerCase();
  if (/plumb|pipe|پلمبر/.test(lower)) {
    return { trade: "Plumber", tradeUrdu: "پلمبر" };
  }
  if (/elect|bijli|wiring|الیکٹریشن/.test(lower)) {
    return { trade: "Electrician", tradeUrdu: "الیکٹریشن" };
  }
  if (/mason|mistri|raj|مستری/.test(lower)) {
    return { trade: "Raj Mistri", tradeUrdu: "راج مستری" };
  }
  if (/paint|rang|پینٹر/.test(lower)) {
    return { trade: "Painter", tradeUrdu: "پینٹر" };
  }
  if (/tech|mech|ac|fridge|ٹیکنیشن|مکینک/.test(lower)) {
    return { trade: "Technician", tradeUrdu: "ٹیکنیشن / مکینک" };
  }
  return {
    trade: clean,
    tradeUrdu: rawTradeUrdu?.trim() || clean,
  };
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = result.indexOf(",");
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export function LoginView({ voiceEnabled, onAuthenticated }: LoginViewProps) {
  const [selectedRole, setSelectedRole] = useState<UserRole>("worker");
  const [mode, setMode] = useState<"login" | "register">("login");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<{
    roman: string;
    urdu: string;
  } | null>(null);
  const [infoBanner, setInfoBanner] = useState<string | null>(null);

  // Login Form
  const [loginIdentifier, setLoginIdentifier] = useState("");
  const [loginPin, setLoginPin] = useState("");
  const [showLoginPin, setShowLoginPin] = useState(false);

  // Register Form
  const [regName, setRegName] = useState("");
  const [regNameUrdu, setRegNameUrdu] = useState("");
  const [regTrade, setRegTrade] = useState("Plumber");
  const [regTradeUrdu, setRegTradeUrdu] = useState("پلمبر");
  const [regCity, setRegCity] = useState("");
  const [regCityUrdu, setRegCityUrdu] = useState("");
  const [regExperience, setRegExperience] = useState("Tajurbakar");
  const [regExperienceUrdu, setRegExperienceUrdu] = useState("تجربہ کار");
  const [regIdentifier, setRegIdentifier] = useState("");
  const [regPin, setRegPin] = useState("");
  const [showRegPin, setShowRegPin] = useState(false);
  const [regAvatarUrl, setRegAvatarUrl] = useState<string | null>(null);
  const [isProcessingAvatar, setIsProcessingAvatar] = useState(false);

  const regCameraInputRef = useRef<HTMLInputElement | null>(null);
  const regGalleryInputRef = useRef<HTMLInputElement | null>(null);

  // Voice Fill for Register
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [isExtractingVoice, setIsExtractingVoice] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);

  const [speechError, setSpeechError] = useState<string | null>(() =>
    getSpeechError()
  );
  const [speechState, setSpeechState] = useState<SpeechStateSnapshot>(() =>
    getSpeechState()
  );

  useEffect(() => {
    const unsubError = subscribeSpeechError(setSpeechError);
    const unsubSpeech = subscribeSpeechState(setSpeechState);
    return () => {
      unsubError();
      unsubSpeech();
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMsg(null);
    setIsSubmitting(true);

    try {
      const { session, workspace } = await loginAccountInFirestore({
        identifier: loginIdentifier.trim(),
        pin: loginPin.trim() || undefined,
        role: selectedRole,
      });

      onAuthenticated(session, workspace);
      const nameUrdu = workspace.profile?.nameUrdu || "دوست";
      void speakUrduAudio(`خوش آمدید ${nameUrdu}، آپ کا اکاؤنٹ کھل گیا ہے۔`, {
        key: `login-ok-${session.user.userId}`,
        enabled: voiceEnabled,
      });
    } catch (err) {
      if (err instanceof BilingualFirestoreError) {
        setErrorMsg({ roman: err.roman, urdu: err.urdu });
        void speakUrduAudio(err.urdu, {
          key: `login-err-${Date.now()}`,
          enabled: voiceEnabled,
        });
      } else {
        setErrorMsg({
          roman:
            err instanceof Error
              ? err.message
              : "Firestore se rabta nahi ho saka.",
          urdu: "ڈیٹا بیس سے رابطہ نہیں ہو سکا، دوبارہ کوشش کریں۔",
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMsg(null);
    setIsSubmitting(true);

    try {
      const { session, workspace } = await registerAccountInFirestore({
        identifier: regIdentifier.trim(),
        pin: regPin.trim() || undefined,
        role: selectedRole,
        name: regName.trim(),
        nameUrdu: regNameUrdu.trim() || regName.trim(),
        trade: selectedRole === "customer" ? "Customer" : regTrade.trim(),
        tradeUrdu:
          selectedRole === "customer"
            ? "گاہک"
            : regTradeUrdu.trim() || regTrade.trim(),
        city: regCity.trim(),
        cityUrdu: regCityUrdu.trim() || regCity.trim(),
        experience:
          selectedRole === "customer" ? "Gahak" : regExperience.trim(),
        experienceUrdu:
          selectedRole === "customer" ? "گاہک" : regExperienceUrdu.trim(),
        avatarUrl: regAvatarUrl || undefined,
      });

      onAuthenticated(session, workspace);
      const urduName = workspace.profile?.nameUrdu || "دوست";
      void speakUrduAudio(
        selectedRole === "customer"
          ? `مبارک ہو ${urduName}، آپ کا گاہک اکاؤنٹ بن گیا ہے۔ اب آپ کام کا ریٹ جان سکتے ہیں اور کاریگر ڈھونڈ سکتے ہیں۔`
          : `مبارک ہو ${urduName}، آپ کا نیا میری آواز کاریگر اکاؤنٹ بن گیا ہے۔`,
        {
          key: `reg-ok-${session.user.userId}`,
          enabled: voiceEnabled,
        }
      );
    } catch (err) {
      if (err instanceof BilingualFirestoreError) {
        setErrorMsg({ roman: err.roman, urdu: err.urdu });
        void speakUrduAudio(err.urdu, {
          key: `reg-err-${Date.now()}`,
          enabled: voiceEnabled,
        });
      } else {
        setErrorMsg({
          roman:
            err instanceof Error
              ? err.message
              : "Account banane mein masla aaya.",
          urdu: "اکاؤنٹ بنانے میں مسئلہ آیا، دوبارہ کوشش کریں۔",
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const extractVoiceRegistration = async (
    audioBase64: string,
    mimeType: string
  ) => {
    setIsExtractingVoice(true);
    setErrorMsg(null);
    setInfoBanner(null);

    try {
      const res = await fetch("/api/profile/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          audioBase64,
          mimeType,
          preferredLanguage: getAppLanguage(),
          role: selectedRole,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.urduError || data.error || "Voice extract failed");
      }

      if (data.detectedLanguage) {
        applyDetectedSpeechLanguage(data.detectedLanguage);
      }

      if (data.name && data.name !== "Ustad Karigar") {
        setRegName(data.name);
      }
      if (data.nameUrdu && data.nameUrdu !== "استاد کاریگر") {
        setRegNameUrdu(data.nameUrdu);
      }

      let normalizedTrade = regTrade;
      if (
        selectedRole === "worker" &&
        typeof data.trade === "string" &&
        data.trade.trim() &&
        data.trade !== "Karigar"
      ) {
        const mapped = normalizeSpokenTrade(data.trade, data.tradeUrdu);
        normalizedTrade = mapped.trade;
        setRegTrade(mapped.trade);
        setRegTradeUrdu(mapped.tradeUrdu);
      }

      if (data.areaCity && data.areaCity !== "Pakistan") {
        setRegCity(data.areaCity);
      }
      if (data.areaCityUrdu && data.areaCityUrdu !== "پاکستان") {
        setRegCityUrdu(data.areaCityUrdu);
      }
      if (data.experience) setRegExperience(data.experience);
      if (data.experienceUrdu) setRegExperienceUrdu(data.experienceUrdu);
      if (data.phone) setRegIdentifier(data.phone);
      else if (data.email) setRegIdentifier(data.email);

      const cleanPin =
        typeof data.pin === "string"
          ? data.pin.replace(/[^0-9]/g, "").slice(0, 6)
          : "";
      if (cleanPin) {
        setRegPin(cleanPin);
      }

      const filledSummaryParts = [
        data.name || undefined,
        selectedRole === "worker" && normalizedTrade ? normalizedTrade : undefined,
        data.areaCity || undefined,
        data.phone || data.email || undefined,
        cleanPin ? `PIN: ${cleanPin}` : undefined,
      ].filter(Boolean);

      setInfoBanner(
        filledSummaryParts.length > 0
          ? `${filledSummaryParts.join(" · ")} — details bhar di gayi hain!`
          : data.spokenConfirmation || "Details form mein bhar di gayi hain!"
      );

      void speakUrduAudio(
        data.urduConfirmation ||
          "آپ کی تفصیلات فارم میں بھر دی گئی ہیں، اب نیچے اکاؤنٹ بنائیں بٹن دبائیں۔",
        {
          key: `reg-voice-fill-${Date.now()}`,
          enabled: voiceEnabled,
          language: data.responseLanguage as AppLanguage | undefined,
          skipTranslation: Boolean(data.urduConfirmation),
        }
      );
    } catch (err) {
      setErrorMsg({
        roman:
          err instanceof Error
            ? err.message
            : "Awaaz samajhne mein masla aaya.",
        urdu: "آواز سمجھنے میں مسئلہ آیا، براہ کرم دوبارہ بولیں یا نیچے لکھ دیں۔",
      });
    } finally {
      setIsExtractingVoice(false);
    }
  };

  const startVoiceRecord = async () => {
    setErrorMsg(null);
    setInfoBanner(null);

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setErrorMsg({
        roman:
          "Microphone is browser mein dastiyab nahi. Neeche likh kar bharein.",
        urdu: "اس براؤزر میں مائیک دستیاب نہیں، براہ کرم نیچے لکھ کر اکاؤنٹ بنائیں۔",
      });
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      const preferredTypes = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg",
      ];
      const supportedMime =
        preferredTypes.find((type) => MediaRecorder.isTypeSupported(type)) || "";

      const recorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        if (timerRef.current) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;

        const mimeType = recorder.mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: mimeType });
        if (blob.size < 400) {
          setErrorMsg({
            roman: "Awaaz bohat choti thi. Kam az kam 2 second bolein.",
            urdu: "آواز بہت چھوٹی تھی، کم از کم دو سیکنڈ بولیں۔",
          });
          return;
        }
        const cleanMime = mimeType.split(";")[0] || "audio/webm";
        const base64 = await blobToBase64(blob);
        await extractVoiceRegistration(base64, cleanMime);
      };

      recorder.start();
      setIsRecording(true);
      setRecordSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordSeconds((prev) => prev + 1);
      }, 1000);
    } catch {
      setErrorMsg({
        roman: "Mic ki ijazat nahi mili. Neeche likh kar details bharein.",
        urdu: "مائیک کی اجازت نہیں ملی، براہ کرم نیچے لکھ کر اکاؤنٹ بنائیں۔",
      });
    }
  };

  const stopVoiceRecord = () => {
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== "inactive"
    ) {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const handleAvatarUpload = async (file: File) => {
    setIsProcessingAvatar(true);
    setErrorMsg(null);
    try {
      const dataUrl = await resizeSquareAvatar(file, 320);
      setRegAvatarUrl(dataUrl);
      void speakUrduAudio("آپ کی تصویر پروفائل پر لگ گئی ہے", {
        key: `reg-avatar-${Date.now()}`,
        enabled: voiceEnabled,
      });
    } catch (err) {
      setErrorMsg({
        roman:
          err instanceof Error
            ? err.message
            : "Tasveer lagane mein masla aaya.",
        urdu: "تصویر لگانے میں مسئلہ آیا، دوبارہ کوشش کریں۔",
      });
    } finally {
      setIsProcessingAvatar(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-emerald-50/75 via-slate-50 to-slate-100/90 text-slate-900 flex items-center justify-center px-4 py-8 sm:py-12">
      <div className="w-full max-w-lg bg-white rounded-3xl border border-slate-200/80 shadow-xl shadow-emerald-950/5 p-6 sm:p-8 space-y-6">
        {/* a) Custom Meri Awaaz SVG Logo + 1-line Tagline + Single Speaker Icon */}
        <div className="flex flex-col items-center text-center space-y-3">
          <MeriAwaazLogo className="w-16 h-16 drop-shadow-xs" />
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Meri Awaaz
            </h1>
            <div className="flex items-center justify-center gap-2">
              <p className="text-sm font-medium text-slate-600">
                Mehnat-Kashon ka Digital Saathi
              </p>
              <SpeakButton
                id="login-tagline-speak"
                text="میری آواز، محنت کشوں کا ڈیجیٹل ساتھی۔ اپنا کردار چنیں، فون نمبر یا ای میل ڈالیں اور آگے بڑھیں بٹن دبائیں۔"
                label="Listen to Meri Awaaz introduction"
                tone="emerald"
              />
            </div>
          </div>
          <div className="w-full flex justify-center pt-1">
            <LanguageBar voiceEnabled={voiceEnabled} />
          </div>
        </div>

        {speechError && (
          <div
            role="alert"
            className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 flex items-center justify-between gap-2 text-amber-950"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
              <p className="text-xs font-semibold truncate">{speechError}</p>
            </div>
            <button
              type="button"
              onClick={clearSpeechError}
              aria-label="Dismiss voice notice"
              className="min-h-[36px] min-w-[36px] rounded-lg hover:bg-amber-100 flex items-center justify-center text-amber-800 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* b) Two Large, Clean, Illustrated Role Cards Side-by-Side */}
        <div
          role="radiogroup"
          aria-label="Account Role Selection"
          className="grid grid-cols-2 gap-3.5 sm:gap-4"
        >
          <button
            type="button"
            role="radio"
            aria-checked={selectedRole === "worker"}
            onClick={() => {
              setSelectedRole("worker");
              setErrorMsg(null);
            }}
            className={`group rounded-2xl border-2 p-4 sm:p-5 flex flex-col items-center text-center gap-3 transition-all ${
              selectedRole === "worker"
                ? "border-emerald-700 bg-emerald-50/70 shadow-sm ring-2 ring-emerald-700/15"
                : "border-slate-200 bg-white hover:border-emerald-300 hover:bg-slate-50/70"
            }`}
          >
            <KarigarRoleIllustration className="w-20 h-20 transition-transform group-hover:scale-105" />
            <div className="space-y-0.5">
              <p
                className={`text-sm sm:text-base font-bold leading-tight ${
                  selectedRole === "worker"
                    ? "text-emerald-950"
                    : "text-slate-900"
                }`}
              >
                Karigar
              </p>
              <p className="font-urdu text-xs font-bold text-emerald-800">
                کاریگر · Worker
              </p>
            </div>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={selectedRole === "customer"}
            onClick={() => {
              setSelectedRole("customer");
              setErrorMsg(null);
            }}
            className={`group rounded-2xl border-2 p-4 sm:p-5 flex flex-col items-center text-center gap-3 transition-all ${
              selectedRole === "customer"
                ? "border-emerald-700 bg-emerald-50/70 shadow-sm ring-2 ring-emerald-700/15"
                : "border-slate-200 bg-white hover:border-emerald-300 hover:bg-slate-50/70"
            }`}
          >
            <GahakRoleIllustration className="w-20 h-20 transition-transform group-hover:scale-105" />
            <div className="space-y-0.5">
              <p
                className={`text-sm sm:text-base font-bold leading-tight ${
                  selectedRole === "customer"
                    ? "text-emerald-950"
                    : "text-slate-900"
                }`}
              >
                Gahak
              </p>
              <p className="font-urdu text-xs font-bold text-emerald-800">
                گاہک · Customer
              </p>
            </div>
          </button>
        </div>

        {/* Feedback Alerts */}
        {errorMsg && (
          <div
            role="alert"
            className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 space-y-1 text-red-900"
          >
            <div className="flex items-center gap-2 text-xs sm:text-sm font-bold">
              <AlertCircle className="w-4 h-4 text-red-700 shrink-0" />
              <span>{errorMsg.roman}</span>
            </div>
            <p className="font-urdu text-xs text-red-800" dir="rtl">
              {errorMsg.urdu}
            </p>
          </div>
        )}

        {infoBanner && (
          <div
            role="status"
            className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 flex items-center gap-2 text-emerald-950"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <p className="text-xs sm:text-sm font-semibold">{infoBanner}</p>
          </div>
        )}

        {/* c) Simple, Clean Form */}
        {mode === "login" ? (
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="login-identifier"
                className="block text-sm font-semibold text-slate-800"
              >
                Phone Number ya Email
              </label>
              <input
                id="login-identifier"
                type="text"
                required
                value={loginIdentifier}
                onChange={(e) => setLoginIdentifier(e.target.value)}
                placeholder="0300-1234567 ya name@email.com"
                className="w-full min-h-[50px] rounded-2xl border border-slate-200 focus:border-emerald-700 bg-slate-50/70 focus:bg-white px-4 text-base text-slate-900 transition-colors"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="login-pin"
                className="block text-sm font-semibold text-slate-800"
              >
                4-Digit PIN{" "}
                <span className="text-xs font-normal text-slate-500">
                  (Optional)
                </span>
              </label>
              <div className="relative flex items-center">
                <input
                  id="login-pin"
                  type={showLoginPin ? "text" : "password"}
                  inputMode="numeric"
                  value={loginPin}
                  onChange={(e) => setLoginPin(e.target.value)}
                  placeholder="4-digit PIN (agar lagaya ho)"
                  className="w-full min-h-[50px] rounded-2xl border border-slate-200 focus:border-emerald-700 bg-slate-50/70 focus:bg-white pl-4 pr-12 text-base text-slate-900 transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowLoginPin((prev) => !prev)}
                  className="absolute right-2 min-h-[40px] min-w-[40px] rounded-xl text-slate-400 hover:text-emerald-700 flex items-center justify-center"
                  aria-label={showLoginPin ? "Hide PIN" : "Show PIN"}
                >
                  {showLoginPin ? (
                    <EyeOff className="w-5 h-5" />
                  ) : (
                    <Eye className="w-5 h-5" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || !loginIdentifier.trim()}
              className="w-full min-h-[54px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-200 disabled:text-slate-500 text-white font-bold text-base flex items-center justify-center gap-2 shadow-sm transition-colors"
            >
              {isSubmitting && <Loader2 className="w-5 h-5 animate-spin" />}
              <span>Aagay Barhein (Continue)</span>
            </button>
          </form>
        ) : (
          <form onSubmit={handleRegisterSubmit} className="space-y-4">
            {/* 1. Prominent Speaker Instruction Guide */}
            {(() => {
              const isGuideActive =
                speechState.activeKey === REG_GUIDE_SPEECH_KEY &&
                speechState.status !== "idle";
              const isGuideLoading =
                speechState.activeKey === REG_GUIDE_SPEECH_KEY &&
                speechState.status === "loading";
              const isGuidePlaying =
                speechState.activeKey === REG_GUIDE_SPEECH_KEY &&
                speechState.status === "playing";

              return (
                <button
                  type="button"
                  onClick={() =>
                    void speakUrduAudio(REGISTRATION_GUIDE_URDU, {
                      key: REG_GUIDE_SPEECH_KEY,
                      enabled: true,
                    })
                  }
                  className={`w-full min-h-[48px] px-4 py-2.5 rounded-2xl border flex items-center justify-center gap-2.5 text-sm font-bold transition-colors ${
                    isGuideActive
                      ? "bg-emerald-700 border-emerald-700 text-white shadow-xs"
                      : "bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-950"
                  }`}
                >
                  {isGuideLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  ) : isGuidePlaying ? (
                    <Square className="w-4 h-4 fill-current shrink-0" />
                  ) : (
                    <Volume2 className="w-5 h-5 text-emerald-700 shrink-0" />
                  )}
                  <span>
                    {isGuidePlaying
                      ? "Awaaz Rokein"
                      : "Sun Kar Tareeqa Samjhein"}
                  </span>
                </button>
              );
            })()}

            {/* 2. Large One-Tap Voice Form Auto-Fill Microphone Button */}
            <button
              type="button"
              disabled={isExtractingVoice}
              onClick={() =>
                isRecording ? stopVoiceRecord() : void startVoiceRecord()
              }
              className={`w-full min-h-[60px] px-5 py-3 rounded-2xl font-bold flex items-center justify-center gap-3 shadow-sm transition-all active:scale-[0.99] ${
                isExtractingVoice
                  ? "bg-emerald-800 text-white cursor-wait"
                  : isRecording
                    ? "bg-red-600 hover:bg-red-700 text-white ring-4 ring-red-200"
                    : "bg-emerald-700 hover:bg-emerald-800 text-white"
              }`}
            >
              {isExtractingVoice ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin shrink-0" />
                  <span className="text-sm sm:text-base">
                    Awaaz se form bhar raha hai...
                  </span>
                </>
              ) : isRecording ? (
                <>
                  <Square className="w-4 h-4 fill-current shrink-0" />
                  <span className="text-sm sm:text-base tabular-nums">
                    Sun raha hun (00:{String(recordSeconds).padStart(2, "0")}) — Rokne ke liye dabayein
                  </span>
                </>
              ) : (
                <>
                  <Mic className="w-6 h-6 shrink-0" />
                  <span className="font-urdu text-base sm:text-lg leading-none">
                    بول کر تفصیلات بھریں
                  </span>
                </>
              )}
            </button>

            {/* Clean Optional Photo Row */}
            <div className="flex items-center justify-between gap-3 pt-1 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <input
                  ref={regCameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="user"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) void handleAvatarUpload(file);
                  }}
                />
                <input
                  ref={regGalleryInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) void handleAvatarUpload(file);
                  }}
                />

                <button
                  type="button"
                  disabled={isProcessingAvatar}
                  onClick={() => regGalleryInputRef.current?.click()}
                  aria-label="Tasveer lagayein (Ikhtiyari)"
                  className="relative w-12 h-12 rounded-full border-2 border-emerald-200 bg-emerald-50/70 flex items-center justify-center shrink-0 overflow-visible"
                >
                  <span className="w-full h-full rounded-full overflow-hidden flex items-center justify-center">
                    {isProcessingAvatar ? (
                      <Loader2 className="w-4 h-4 text-emerald-700 animate-spin" />
                    ) : regAvatarUrl ? (
                      <img
                        src={regAvatarUrl}
                        alt="Profile preview"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <User className="w-5 h-5 text-emerald-700" />
                    )}
                  </span>
                  <span
                    aria-hidden="true"
                    className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-emerald-700 text-white border-2 border-white flex items-center justify-center"
                  >
                    <Camera className="w-2.5 h-2.5" />
                  </span>
                </button>
                <span className="text-xs font-medium text-slate-500">
                  Tasveer (Ikhtiyari)
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isProcessingAvatar}
                  onClick={() => regCameraInputRef.current?.click()}
                  className="min-h-[44px] px-3 rounded-xl bg-slate-100 hover:bg-emerald-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Camera className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Selfie</span>
                </button>
                <button
                  type="button"
                  disabled={isProcessingAvatar}
                  onClick={() => regGalleryInputRef.current?.click()}
                  className="min-h-[44px] px-3 rounded-xl bg-slate-100 hover:bg-emerald-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <ImageIcon className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Photo</span>
                </button>
                {regAvatarUrl && (
                  <button
                    type="button"
                    onClick={() => setRegAvatarUrl(null)}
                    aria-label="Remove photo"
                    className="min-h-[44px] min-w-[44px] rounded-xl bg-red-50 text-red-700 flex items-center justify-center"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="reg-name"
                className="block text-sm font-semibold text-slate-800"
              >
                Aap ka Naam
              </label>
              <input
                id="reg-name"
                type="text"
                required
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                placeholder={
                  selectedRole === "customer"
                    ? "e.g. Usman Ahmed"
                    : "e.g. Dilawar Khan"
                }
                className="w-full min-h-[48px] rounded-2xl border border-slate-200 focus:border-emerald-700 bg-slate-50/70 focus:bg-white px-4 text-sm text-slate-900"
              />
            </div>

            {selectedRole === "worker" && (
              <div className="space-y-2">
                <label
                  htmlFor="reg-trade"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Hunar / Kaam
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                  {TRADE_OPTIONS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setRegTrade(t.id);
                        setRegTradeUrdu(t.urdu);
                      }}
                      className={`min-h-[68px] p-2 rounded-xl border text-center flex flex-col items-center justify-center gap-1 transition-all ${
                        regTrade === t.id
                          ? "bg-emerald-50 border-emerald-700 text-emerald-950 ring-1 ring-emerald-700"
                          : "bg-white border-slate-200 text-slate-700 hover:border-emerald-300"
                      }`}
                    >
                      <TradeIllustrationSvg trade={t.id} className="w-7 h-7" />
                      <span className="text-[11px] font-bold leading-tight">
                        {t.label}
                      </span>
                    </button>
                  ))}
                </div>
                <input
                  id="reg-trade"
                  type="text"
                  required
                  value={regTrade}
                  onChange={(e) => {
                    setRegTrade(e.target.value);
                    setRegTradeUrdu(e.target.value);
                  }}
                  placeholder="Ya koi aur hunar likhein"
                  className="w-full min-h-[46px] rounded-2xl border border-slate-200 focus:border-emerald-700 bg-slate-50/70 focus:bg-white px-4 text-sm text-slate-900"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="reg-city"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Shehar / Ilaqa
                </label>
                <input
                  id="reg-city"
                  type="text"
                  required
                  value={regCity}
                  onChange={(e) => setRegCity(e.target.value)}
                  placeholder="e.g. G-9, Islamabad"
                  className="w-full min-h-[48px] rounded-2xl border border-slate-200 focus:border-emerald-700 bg-slate-50/70 focus:bg-white px-4 text-sm text-slate-900"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="reg-identifier"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Phone / Email
                </label>
                <input
                  id="reg-identifier"
                  type="text"
                  required
                  value={regIdentifier}
                  onChange={(e) => setRegIdentifier(e.target.value)}
                  placeholder="0300-9876543"
                  className="w-full min-h-[48px] rounded-2xl border border-slate-200 focus:border-emerald-700 bg-slate-50/70 focus:bg-white px-4 text-sm text-slate-900"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="reg-pin"
                className="block text-sm font-semibold text-slate-800"
              >
                4-Digit PIN{" "}
                <span className="text-xs font-normal text-slate-500">
                  (Optional)
                </span>
              </label>
              <div className="relative flex items-center">
                <input
                  id="reg-pin"
                  type={showRegPin ? "text" : "password"}
                  inputMode="numeric"
                  value={regPin}
                  onChange={(e) => setRegPin(e.target.value)}
                  placeholder="e.g. 1234"
                  className="w-full min-h-[48px] rounded-2xl border border-slate-200 focus:border-emerald-700 bg-slate-50/70 focus:bg-white pl-4 pr-12 text-sm text-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setShowRegPin((prev) => !prev)}
                  className="absolute right-2 min-h-[40px] min-w-[40px] rounded-xl text-slate-400 hover:text-emerald-700 flex items-center justify-center"
                  aria-label={showRegPin ? "Hide PIN" : "Show PIN"}
                >
                  {showRegPin ? (
                    <EyeOff className="w-5 h-5" />
                  ) : (
                    <Eye className="w-5 h-5" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={
                isSubmitting ||
                !regName.trim() ||
                (selectedRole === "worker" && !regTrade.trim()) ||
                !regCity.trim() ||
                !regIdentifier.trim()
              }
              className="w-full min-h-[54px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-200 disabled:text-slate-500 text-white font-bold text-base flex items-center justify-center gap-2 shadow-sm transition-colors"
            >
              {isSubmitting && <Loader2 className="w-5 h-5 animate-spin" />}
              <span>Account Banayein</span>
            </button>
          </form>
        )}

        {/* Clean Toggle Below Between Login & Naya Account Banayein */}
        <div className="pt-2 border-t border-slate-100 text-center">
          <button
            type="button"
            onClick={() => {
              setMode((prev) => (prev === "login" ? "register" : "login"));
              setErrorMsg(null);
              setInfoBanner(null);
            }}
            className="min-h-[44px] px-4 rounded-xl text-sm font-semibold text-emerald-800 hover:text-emerald-950 hover:bg-emerald-50/70 transition-colors"
          >
            {mode === "login"
              ? "Naya Account Banayein"
              : "Pehle se Account hai? Login Karein"}
          </button>
        </div>
      </div>
    </div>
  );
}
