import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCheck,
  CheckCircle2,
  Clock,
  Keyboard,
  Loader2,
  MessageCircle,
  Mic,
  Send,
  Square,
  Trash2,
  X,
} from "lucide-react";
import type { AppLanguage, CompletedJobRecord, KhataEntry } from "../types";
import {
  applyDetectedSpeechLanguage,
  formatPKR,
  getAppLanguage,
  getEffectiveSpeechLanguage,
  numberToUrduWords,
  speakUrduAudio,
} from "../utils/speech";
import { MeraWalletCard } from "./MeraWalletCard";
import { ScreenGuideBanner } from "./ScreenGuideBanner";
import { SpeakButton } from "./SpeakButton";

interface BolKhataViewProps {
  entries: KhataEntry[];
  completedJobs: CompletedJobRecord[];
  voiceEnabled: boolean;
  onAddEntry: (entry: KhataEntry) => void;
  onUpdateEntry: (
    id: string,
    paidAmount: number,
    pendingAmount: number,
    totalAmount?: number
  ) => void;
  onSettleEntry: (id: string) => void;
  onDeleteEntry: (id: string) => void;
  onOpenReceipt: (entry: KhataEntry) => void;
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

function findMatchingEntry(
  entries: KhataEntry[],
  matchedEntryId?: string,
  customerName?: string
): KhataEntry | undefined {
  if (matchedEntryId) {
    const exact = entries.find((e) => e.id === matchedEntryId);
    if (exact) return exact;
  }
  if (customerName) {
    const needle = customerName.toLowerCase().trim();
    const firstWord = needle.split(/\s+/)[0] || needle;
    return (
      entries.find(
        (e) =>
          e.pendingAmount > 0 &&
          (e.customerName.toLowerCase().includes(firstWord) ||
            needle.includes(e.customerName.toLowerCase().split(/\s+/)[0] || ""))
      ) ||
      entries.find(
        (e) =>
          e.customerName.toLowerCase().includes(firstWord) ||
          needle.includes(e.customerName.toLowerCase().split(/\s+/)[0] || "")
      )
    );
  }
  return undefined;
}

export function BolKhataView({
  entries,
  completedJobs,
  voiceEnabled,
  onAddEntry,
  onUpdateEntry,
  onSettleEntry,
  onDeleteEntry,
  onOpenReceipt,
}: BolKhataViewProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const [showTextInput, setShowTextInput] = useState(false);
  const [demoText, setDemoText] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<"all" | "pending" | "paid">("all");

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const filteredEntries = entries.filter((item) => {
    if (filterMode === "pending") return item.pendingAmount > 0;
    if (filterMode === "paid") return item.pendingAmount === 0;
    return true;
  });

  const submitToGemini = async (payload: {
    text?: string;
    audioBase64?: string;
    mimeType?: string;
  }) => {
    setIsProcessing(true);
    setErrorMsg(null);
    setStatusBanner(null);

    try {
      const compactEntries = entries.map((e) => ({
        id: e.id,
        customerName: e.customerName,
        customerNameUrdu: e.customerNameUrdu,
        workDescription: e.workDescription,
        totalAmount: e.totalAmount,
        paidAmount: e.paidAmount,
        pendingAmount: e.pendingAmount,
      }));

      const res = await fetch("/api/bol-khata/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload,
          preferredLanguage: getAppLanguage(),
          existingEntries: compactEntries,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.urduError || data.error || "Khata entry failed");
      }

      if (data.detectedLanguage) {
        applyDetectedSpeechLanguage(data.detectedLanguage);
      }

      const replyLanguage =
        (data.responseLanguage as AppLanguage | undefined) ??
        getEffectiveSpeechLanguage();

      if (data.action === "update") {
        const target = findMatchingEntry(
          entries,
          data.matchedEntryId,
          data.customerName
        );

        if (target) {
          const received =
            Number(data.paymentReceived) > 0
              ? Math.round(Number(data.paymentReceived))
              : Math.max(0, Math.round(Number(data.paidAmount) - target.paidAmount));
          const newPaid = target.paidAmount + received;
          const newTotal = Math.max(target.totalAmount, newPaid);
          const newPending = Math.max(0, newTotal - newPaid);

          onUpdateEntry(target.id, newPaid, newPending, newTotal);
          setDemoText("");
          setShowTextInput(false);
          setStatusBanner(
            `Khata Update: ${target.customerName} · +${formatPKR(received)} Wasool (Baqi: ${formatPKR(newPending)})`
          );

          const urduName = target.customerNameUrdu || data.customerNameUrdu || "گاہک";
          const receivedWords = numberToUrduWords(received);
          const pendingWords = numberToUrduWords(newPending);
          const fallbackUrdu =
            newPending === 0
              ? `${urduName} کے ${receivedWords} روپے وصول ہو گئے ہیں، اب حساب صاف ہے۔`
              : `${urduName} کے ${receivedWords} روپے وصول کر لیے گئے ہیں، اب باقی ${pendingWords} روپے رہتے ہیں۔`;

          void speakUrduAudio(data.urduConfirmation || fallbackUrdu, {
            key: `update-${target.id}`,
            enabled: voiceEnabled,
            language: replyLanguage,
            skipTranslation: Boolean(data.urduConfirmation),
            onError: (msg) => setErrorMsg(msg),
          });
          return;
        }
      }

      const newEntry: KhataEntry = {
        id: `khata-${Date.now()}`,
        customerName: data.customerName,
        customerNameUrdu: data.customerNameUrdu,
        workDescription: data.workDescription,
        workDescriptionUrdu: data.workDescriptionUrdu,
        totalAmount: data.totalAmount,
        paidAmount: data.paidAmount,
        pendingAmount: data.pendingAmount,
        createdAt: new Date().toISOString(),
        rawTranscript: data.rawTranscript,
      };

      onAddEntry(newEntry);
      setDemoText("");
      setShowTextInput(false);
      setStatusBanner(`${newEntry.customerName} · ${data.spokenConfirmation}`);
      void speakUrduAudio(data.urduConfirmation, {
        key: `create-${newEntry.id}`,
        enabled: voiceEnabled,
        language: replyLanguage,
        skipTranslation: true,
        onError: (msg) => setErrorMsg(msg),
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Awaaz samajhne mein masla aaya. Dobara koshish karein.";
      setErrorMsg(message);
    } finally {
      setIsProcessing(false);
    }
  };

  const startRecording = async () => {
    setErrorMsg(null);
    setStatusBanner(null);

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setErrorMsg(
        "Microphone is browser mein dastiyab nahi. 'Likh Kar Daalein' button dabayein."
      );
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
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;

        const mimeType = recorder.mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: mimeType });
        if (blob.size < 400) {
          setErrorMsg(
            "Awaaz bohat choti thi. Button daba kar kam az kam 2 second bolein."
          );
          return;
        }

        const cleanMime = mimeType.split(";")[0] || "audio/webm";
        const base64 = await blobToBase64(blob);
        await submitToGemini({ audioBase64: base64, mimeType: cleanMime });
      };

      recorder.start();
      setIsRecording(true);
      setRecordSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordSeconds((prev) => prev + 1);
      }, 1000);
    } catch {
      setErrorMsg(
        "Mic ki ijazat nahi mili. Browser permission allow karein ya 'Likh Kar Daalein' istemal karein."
      );
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const handleToggleMic = () => {
    if (isProcessing) return;
    if (isRecording) {
      stopRecording();
    } else {
      startRecording();
    }
  };

  const handleDemoSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!demoText.trim() || isProcessing) return;
    await submitToGemini({ text: demoText.trim() });
  };

  const formatTimer = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  };

  return (
    <div className="space-y-5">
      {/* Screen Guide Header */}
      <ScreenGuideBanner
        guideId="guide-bol-khata"
        screenTitle="Hisaab Kitaab"
        screenTitleUrdu="حساب کتاب"
        titleSpeechText="یہ حساب کتاب ہے، یہاں مائیک دبا کر بولیں اور اپنا حساب لکھیں"
        guideTextUrdu="یہ حساب کتاب ہے، یہاں مائیک دبا کر بولیں اور اپنا حساب لکھیں۔ اوپر ہرے ڈبے میں آپ کا کل وصول اور لال ڈبے میں کل باقی ادھار لکھا ہے۔ نیا کھاتہ لکھنے یا پیسے اپڈیٹ کرنے کے لیے بیچ والا بڑا ہرا مائیک بٹن دبائیں، اور نیچے ہر گاہک کے کارڈ سے واٹس ایپ رسید بھیجیں۔"
      />

      {/* Bright Emerald & Gold Mera Wallet — Kul Kamayi & Baqi Lenay Walay */}
      <MeraWalletCard
        khataEntries={entries}
        completedJobs={completedJobs}
        speakIdPrefix="khata"
      />

      {/* Clean Centered Voice Capture Card + Subtle Keyboard Toggle */}
      <section
        aria-label="Voice Khata Microphone"
        className="bg-white rounded-2xl border border-slate-200/80 px-5 py-6 sm:p-7 flex flex-col items-center text-center shadow-xs"
      >
        <div className="flex items-center justify-center gap-2.5 mb-5">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900">
              Bol Kar Khata Likhein
            </h2>
            <p className="font-urdu text-lg text-emerald-800 font-semibold" dir="rtl">
              بول کر کھاتہ لکھیں یا اپڈیٹ کریں
            </p>
          </div>
          <SpeakButton
            id="heading-bol-khata-mic"
            text="نیا کھاتہ لکھنے یا پرانے پیسے اپڈیٹ کرنے کے لیے بڑا ہرا مائیک بٹن دبائیں اور گاہک کا نام، کام اور پیسے بولیں۔"
            label="Listen to microphone instructions"
            tone="emerald"
          />
        </div>

        {/* Giant Pulsing Microphone Button (Strictly 🎤 for recording input) */}
        <div className="relative flex items-center justify-center my-1">
          {!isProcessing && (
            <>
              <span
                aria-hidden="true"
                className={`absolute w-36 h-36 rounded-full ${
                  isRecording
                    ? "bg-red-500/20 animate-ping"
                    : "bg-emerald-500/15 animate-pulse"
                }`}
              />
              <span
                aria-hidden="true"
                className={`absolute w-32 h-32 rounded-full border-2 ${
                  isRecording ? "border-red-400/60" : "border-emerald-400/50"
                }`}
              />
            </>
          )}

          <button
            type="button"
            onClick={handleToggleMic}
            disabled={isProcessing}
            aria-label={
              isRecording
                ? "Stop recording voice note"
                : "Start recording voice note"
            }
            className={`relative z-10 w-28 h-28 rounded-full flex flex-col items-center justify-center gap-1 shadow-lg transition-transform active:scale-95 ${
              isProcessing
                ? "bg-emerald-800 text-white cursor-wait"
                : isRecording
                  ? "bg-red-600 hover:bg-red-700 text-white shadow-red-600/30"
                  : "bg-emerald-700 hover:bg-emerald-800 text-white shadow-emerald-700/30"
            }`}
          >
            {isProcessing ? (
              <Loader2 className="w-11 h-11 animate-spin" />
            ) : isRecording ? (
              <Square className="w-10 h-10 fill-current" />
            ) : (
              <Mic className="w-12 h-12" />
            )}
          </button>
        </div>

        <div className="mt-4 space-y-1">
          {isProcessing ? (
            <>
              <p className="text-base font-bold text-emerald-800">
                Awaaz Samajh Rahe Hain...
              </p>
              <p className="font-urdu text-sm text-emerald-700" dir="rtl">
                آواز سمجھ رہے ہیں، تھوڑا انتظار کریں
              </p>
            </>
          ) : isRecording ? (
            <>
              <p className="tabular-pkr text-lg font-bold text-red-700">
                Sun Rahe Hain · {formatTimer(recordSeconds)}
              </p>
              <p className="text-sm font-semibold text-slate-700">
                Rokne ke liye button dabayein ·{" "}
                <span className="font-urdu">روکنے کے لیے دبائیں</span>
              </p>
            </>
          ) : (
            <p className="text-sm font-semibold text-slate-600 max-w-md">
              Naya khata likhne ya baqi paise update karne ke liye mic dabayein
            </p>
          )}
        </div>

        {/* Small Toggle Button for Keyboard / Demo Input + Speaker */}
        <div className="mt-4 flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => setShowTextInput((prev) => !prev)}
            aria-expanded={showTextInput}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-300 text-slate-800 text-xs font-bold inline-flex items-center gap-2 transition-colors"
          >
            <Keyboard className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>Likh Kar Daalein · لکھ کر ڈالیں</span>
          </button>
          <SpeakButton
            id="btn-likh-kar-daalein"
            text="اگر آپ بولنا نہیں چاہتے تو لکھ کر ڈالیں بٹن دبا کر ٹائپ کر کے کھاتہ محفوظ کر سکتے ہیں۔"
            label="Explain Likh Kar Daalein button"
          />
        </div>

        {/* Collapsible Keyboard / Demo Text Drawer */}
        {showTextInput && (
          <div className="w-full max-w-xl mt-4 pt-4 border-t border-slate-100 text-left space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-700">
                  Likh Kar Darj Karein ·{" "}
                  <span className="font-urdu text-emerald-800">لکھ کر درج کریں</span>
                </span>
                <SpeakButton
                  id="heading-demo-drawer"
                  text="یہاں گاہک کا نام، کام اور پیسے لکھ کر محفوظ کریں بٹن دبائیں۔"
                  label="Explain text entry drawer"
                />
              </div>
              <button
                type="button"
                onClick={() => setShowTextInput(false)}
                className="min-h-[38px] min-w-[38px] rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-500"
                aria-label="Hide text input"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleDemoSubmit} className="space-y-2.5">
              <textarea
                rows={2}
                value={demoText}
                onChange={(e) => setDemoText(e.target.value)}
                placeholder="Gahak ka naam, kaam aur raqam likhein..."
                className="w-full rounded-2xl border-2 border-slate-200 focus:border-emerald-600 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 resize-none"
              />

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={!demoText.trim() || isProcessing}
                  className="flex-1 min-h-[48px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-200 disabled:text-slate-500 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors"
                >
                  {isProcessing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Khata Update Ho Raha Hai...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4" />
                      <span>Save Karein · محفوظ کریں</span>
                    </>
                  )}
                </button>
                <SpeakButton
                  id="btn-save-text-khata"
                  text="لکھا ہوا کھاتہ محفوظ کرنے کے لیے یہ ہرا بٹن دبائیں۔"
                  label="Explain Save button"
                  size="md"
                />
              </div>
            </form>
          </div>
        )}
      </section>

      {/* Feedback Banners */}
      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-red-300 bg-red-50 px-4 py-3.5 flex items-center justify-between gap-3 text-red-900"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
            <p className="text-sm font-semibold">{errorMsg}</p>
          </div>
          <SpeakButton
            id="banner-error"
            text={errorMsg}
            label="Listen to error message"
            tone="red"
          />
        </div>
      )}

      {statusBanner && (
        <div
          role="status"
          className="rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3.5 flex items-center justify-between gap-3 text-emerald-950"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            <p className="text-sm font-semibold">{statusBanner}</p>
          </div>
          <SpeakButton
            id="banner-status"
            text="کھاتہ کامیابی سے محفوظ ہو گیا ہے۔"
            label="Listen to status message"
            tone="emerald"
          />
        </div>
      )}

      {/* Saved Khata Entries Right Below Mic Button */}
      <section aria-label="Saved Khata Entries" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-slate-900">
                Hisaab Kitaab ·{" "}
                <span className="font-urdu text-emerald-800">آپ کا حساب کتاب</span>
              </h2>
              <p className="text-xs text-slate-500">
                {entries.length} Entries · Tap WhatsApp Rasid to download or share receipt
              </p>
            </div>
            <SpeakButton
              id="heading-aap-ka-khata"
              text={`نیچے آپ کے کل ${numberToUrduWords(entries.length)} کھاتے موجود ہیں۔ کسی بھی کھاتے کو سننے کے لیے اسپیکر بٹن دبائیں یا واٹس ایپ رسید بھیجیں۔`}
              label="Listen to saved khata section explanation"
            />
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            <div className="inline-flex p-1 rounded-xl bg-slate-200/80">
              {(
                [
                  { id: "all", label: "Sab · سب" },
                  { id: "pending", label: "Baqi · باقی" },
                  { id: "paid", label: "Saaf · صاف" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterMode(tab.id)}
                  className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                    filterMode === tab.id
                      ? "bg-white text-emerald-900 shadow-xs"
                      : "text-slate-700 hover:text-slate-900"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <SpeakButton
              id="khata-filter-explain"
              text="یہ بٹن دبا کر آپ سب کھاتے، صرف باقی ادھار والے کھاتے، یا حساب صاف کھاتے الگ دیکھ سکتے ہیں۔"
              label="Explain filter buttons"
            />
          </div>
        </div>

        {filteredEntries.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
            <p className="text-base font-bold text-slate-800">
              Abhi koi khata nahi hai
            </p>
            <p className="font-urdu text-base text-slate-600" dir="rtl">
              ابھی اس فہرست میں کوئی کھاتہ موجود نہیں ہے
            </p>
            <div className="pt-2 flex justify-center">
              <SpeakButton
                id="khata-empty-state"
                text="ابھی اس فہرست میں کوئی کھاتہ موجود نہیں ہے۔ نیا کھاتہ لکھنے کے لیے اوپر والا ہرا مائیک بٹن دبائیں۔"
                label="Listen to empty state message"
              />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredEntries.map((entry) => {
              const isSettled = entry.pendingAmount <= 0;
              const dateStr = new Date(entry.createdAt).toLocaleDateString(
                "en-PK",
                { day: "numeric", month: "short" }
              );
              const urduName = entry.customerNameUrdu || "گاہک";
              const totalWords = numberToUrduWords(entry.totalAmount);
              const paidWords = numberToUrduWords(entry.paidAmount);
              const pendingWords = numberToUrduWords(entry.pendingAmount);

              const fullEntrySpeech = isSettled
                ? `یہ ${urduName} کے ${entry.workDescriptionUrdu} کا کھاتہ ہے۔ کل رقم ${totalWords} روپے، پورے ${paidWords} روپے وصول ہو چکے ہیں، اور حساب صاف ہے۔`
                : `یہ ${urduName} کے ${entry.workDescriptionUrdu} کا کھاتہ ہے۔ کل رقم ${totalWords} روپے، وصول ${paidWords} روپے، اور بقایا ${pendingWords} روپے ہیں۔`;

              return (
                <article
                  key={entry.id}
                  className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-4 shadow-xs"
                >
                  <div className="space-y-3">
                    {/* Customer + Total + Speaker */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0">
                        <SpeakButton
                          id={`entry-full-${entry.id}`}
                          text={fullEntrySpeech}
                          label={`Listen to ${entry.customerName} full entry`}
                          tone="emerald"
                        />
                        <div className="min-w-0">
                          <h3 className="text-lg font-bold text-slate-900 truncate">
                            {entry.customerName}
                          </h3>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {dateStr} · Kul Raqam (کل)
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <p className="tabular-pkr text-xl font-bold text-slate-900">
                          {formatPKR(entry.totalAmount)}
                        </p>
                        <SpeakButton
                          id={`entry-total-${entry.id}`}
                          text={`کل رقم ${totalWords} روپے ہے۔`}
                          label={`Listen to total amount for ${entry.customerName}`}
                        />
                      </div>
                    </div>

                    {/* Work Description + Speaker */}
                    <div className="bg-slate-50 rounded-2xl px-3.5 py-2.5 border border-slate-100 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-800">
                          {entry.workDescription}
                        </p>
                        <p
                          className="font-urdu text-sm text-slate-600 mt-0.5"
                          dir="rtl"
                        >
                          {entry.workDescriptionUrdu}
                        </p>
                      </div>
                      <SpeakButton
                        id={`entry-work-${entry.id}`}
                        text={`کام کی تفصیل: ${entry.workDescriptionUrdu}۔`}
                        label={`Listen to work description for ${entry.customerName}`}
                      />
                    </div>

                    {/* Paid (Green Badge) & Baqi/Pending (Red Badge) each with Speaker */}
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-xl bg-emerald-100 border border-emerald-300 text-emerald-900 text-xs font-bold">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                        <span>Paid / وصول:</span>
                        <span className="tabular-pkr">
                          {formatPKR(entry.paidAmount)}
                        </span>
                        <SpeakButton
                          id={`entry-paid-${entry.id}`}
                          text={`وصول شدہ رقم ${paidWords} روپے ہے۔`}
                          label={`Listen to paid amount for ${entry.customerName}`}
                          tone="emerald"
                        />
                      </div>

                      {!isSettled ? (
                        <div className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-xl bg-red-100 border border-red-300 text-red-900 text-xs font-bold">
                          <Clock className="w-4 h-4 text-red-700 shrink-0" />
                          <span>Baqi / باقی:</span>
                          <span className="tabular-pkr">
                            {formatPKR(entry.pendingAmount)}
                          </span>
                          <SpeakButton
                            id={`entry-baqi-${entry.id}`}
                            text={`بقایا رقم ${pendingWords} روپے لینے ہیں۔`}
                            label={`Listen to pending amount for ${entry.customerName}`}
                            tone="red"
                          />
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-xl bg-emerald-700 text-white text-xs font-bold">
                          <CheckCheck className="w-4 h-4 shrink-0" />
                          <span>Hisaab Saaf · حساب صاف</span>
                          <SpeakButton
                            id={`entry-clear-${entry.id}`}
                            text="اس کھاتے کا پورا حساب صاف ہو چکا ہے، کوئی رقم باقی نہیں ہے۔"
                            label={`Listen to settled status for ${entry.customerName}`}
                            tone="dark"
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card Actions with Speaker Explanations */}
                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenReceipt(entry)}
                        className="flex-1 min-h-[46px] px-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                      >
                        <MessageCircle className="w-4 h-4 shrink-0" />
                        <span>WhatsApp Rasid</span>
                      </button>
                      <SpeakButton
                        id={`btn-rasid-${entry.id}`}
                        text="واٹس ایپ رسید بٹن دبا کر آپ گاہک کو واٹس ایپ پر رسید بھیج سکتے ہیں یا تصویر محفوظ کر سکتے ہیں۔"
                        label="Explain WhatsApp Rasid button"
                        size="md"
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      {!isSettled && (
                        <div className="flex-1 flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              onSettleEntry(entry.id);
                              void speakUrduAudio(
                                `${urduName} کا پورا حساب صاف ہو گیا ہے۔`,
                                { key: `settle-${entry.id}`, enabled: voiceEnabled }
                              );
                            }}
                            className="flex-1 min-h-[44px] px-3 rounded-xl border-2 border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-bold whitespace-nowrap transition-colors"
                            title="Baqi wasool mark karein"
                          >
                            Wasool · وصول
                          </button>
                          <SpeakButton
                            id={`btn-wasool-${entry.id}`}
                            text={`وصول بٹن دبا کر ${urduName} کے باقی ${pendingWords} روپے فوراً وصول کر کے حساب صاف کریں۔`}
                            label="Explain Wasool button"
                          />
                        </div>
                      )}

                      <div className="flex items-center gap-1.5 ml-auto">
                        <button
                          type="button"
                          onClick={() => onDeleteEntry(entry.id)}
                          className="min-h-[44px] px-3 rounded-xl border border-slate-200 hover:border-red-200 hover:bg-red-50 text-slate-600 hover:text-red-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                          aria-label={`Delete ${entry.customerName} entry`}
                          title="Delete / ختم کریں"
                        >
                          <Trash2 className="w-4 h-4" />
                          <span>Delete</span>
                        </button>
                        <SpeakButton
                          id={`btn-delete-${entry.id}`}
                          text="یہ بٹن دبا کر یہ کھاتہ فہرست سے ختم کیا جا سکتا ہے۔"
                          label="Explain Delete button"
                        />
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
