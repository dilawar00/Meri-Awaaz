import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ImagePlus,
  KeyRound,
  Loader2,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import type { AppLanguage, VerificationMethod } from "../types";
import {
  formatPKR,
  getAppLanguage,
  numberToUrduWords,
  speakUrduAudio,
} from "../utils/speech";
import { SpeakButton } from "./SpeakButton";

interface VerifyWorkModalProps {
  isOpen: boolean;
  entryId: string;
  customerName: string;
  customerNameUrdu?: string;
  workDescription: string;
  workDescriptionUrdu: string;
  amount: number;
  hideAmount?: boolean;
  voiceEnabled: boolean;
  onVerified: (
    entryId: string,
    method: VerificationMethod,
    note?: string
  ) => void;
  onClose: () => void;
}

const URDU_DIGITS: Record<string, string> = {
  "0": "صفر",
  "1": "ایک",
  "2": "دو",
  "3": "تین",
  "4": "چار",
  "5": "پانچ",
  "6": "چھ",
  "7": "سات",
  "8": "آٹھ",
  "9": "نو",
};

function generateFourDigitCode(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function codeToUrduDigits(code: string): string {
  return code
    .split("")
    .map((d) => URDU_DIGITS[d] || d)
    .join("، ");
}

async function compressImageToBase64(
  file: File
): Promise<{ base64: string; mimeType: string; previewUrl: string }> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = dataUrl;
  });

  const maxDim = 1200;
  let { width, height } = img;
  if (width > maxDim || height > maxDim) {
    if (width >= height) {
      height = Math.round((height * maxDim) / width);
      width = maxDim;
    } else {
      width = Math.round((width * maxDim) / height);
      height = maxDim;
    }
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    const comma = dataUrl.indexOf(",");
    return {
      base64: comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl,
      mimeType: file.type || "image/jpeg",
      previewUrl: dataUrl,
    };
  }
  ctx.drawImage(img, 0, 0, width, height);
  const compressed = canvas.toDataURL("image/jpeg", 0.85);
  const comma = compressed.indexOf(",");
  return {
    base64: comma >= 0 ? compressed.slice(comma + 1) : compressed,
    mimeType: "image/jpeg",
    previewUrl: compressed,
  };
}

export function VerifyWorkModal({
  isOpen,
  entryId,
  customerName,
  customerNameUrdu,
  workDescription,
  workDescriptionUrdu,
  amount,
  hideAmount = false,
  voiceEnabled,
  onVerified,
  onClose,
}: VerifyWorkModalProps) {
  const [mode, setMode] = useState<"code" | "photo">("code");
  const [generatedCode, setGeneratedCode] = useState<string>(() =>
    generateFourDigitCode()
  );
  const [enteredCode, setEnteredCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);

  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [isCheckingPhoto, setIsCheckingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<{
    urdu: string;
    roman: string;
  } | null>(null);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setMode("code");
      setGeneratedCode(generateFourDigitCode());
      setEnteredCode("");
      setCodeError(null);
      setPhotoPreview(null);
      setIsCheckingPhoto(false);
      setPhotoError(null);
    }
  }, [isOpen, entryId]);

  if (!isOpen) return null;

  const confirmVerificationSuccess = (
    method: VerificationMethod,
    note?: string
  ) => {
    onVerified(entryId, method, note);
    void speakUrduAudio("مبارک ہو، یہ کام گاہک سے تصدیق ہو گیا ہے", {
      key: `verify-success-${entryId}-${method}`,
      enabled: voiceEnabled,
    });
    onClose();
  };

  const handleConfirmCode = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = enteredCode.replace(/\D/g, "").slice(0, 4);
    if (cleaned.length < 4) {
      const msg = "براہ کرم چار ہنسوں کا پورا کوڈ درج کریں۔";
      setCodeError("4 hinson ka poora code darj karein.");
      void speakUrduAudio(msg, {
        key: `verify-code-short-${entryId}`,
        enabled: voiceEnabled,
      });
      return;
    }

    if (cleaned !== generatedCode) {
      const msg = "یہ کوڈ درست نہیں ہے، براہ کرم گاہک والا چار ہنسوں کا کوڈ ڈالیں۔";
      setCodeError("Code match nahi hua. Upar wala 4-digit code check karein.");
      void speakUrduAudio(msg, {
        key: `verify-code-mismatch-${entryId}`,
        enabled: voiceEnabled,
      });
      return;
    }

    setCodeError(null);
    confirmVerificationSuccess(
      "customer_code",
      `Gahak Code #${generatedCode} se tasdeeq shuda`
    );
  };

  const handlePhotoSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setPhotoError(null);
    setIsCheckingPhoto(true);

    try {
      const { base64, mimeType, previewUrl } = await compressImageToBase64(file);
      setPhotoPreview(previewUrl);

      const res = await fetch("/api/verify-work-photo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType,
          workDescription,
          workDescriptionUrdu,
          customerName,
          preferredLanguage: getAppLanguage(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data.urduError || data.error || "Tasveer check nahi ho saki"
        );
      }

      if (data.verified) {
        confirmVerificationSuccess("photo_ai", data.confidenceNote);
        return;
      }

      const urduFeedback =
        data.urduFeedback ||
        "یہ تصویر کام کی تفصیل سے میل نہیں کھاتی، براہ کرم درست تصویر کھینچیں۔";
      setPhotoError({
        urdu: urduFeedback,
        roman:
          data.confidenceNote ||
          "Photo kaam ki tafseel se match nahi hui. Dobara saaf tasveer khainchein.",
      });
      void speakUrduAudio(urduFeedback, {
        key: `verify-photo-fail-${Date.now()}`,
        enabled: voiceEnabled,
        language: data.responseLanguage as AppLanguage | undefined,
        skipTranslation: Boolean(data.urduFeedback),
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Tasveer tasdeeq mein masla aaya. Dobara koshish karein.";
      setPhotoError({
        urdu: "تصویر کی تصدیق میں مسئلہ آیا، دوبارہ کوشش کریں۔",
        roman: message,
      });
    } finally {
      setIsCheckingPhoto(false);
    }
  };

  const whatsappCodeLink = `https://wa.me/?text=${encodeURIComponent(
    hideAmount
      ? `Assalam-o-Alaikum ${customerName}, Meri Awaaz par aap ke "${workDescription}" ke kaam ki tasdeeq ke liye code yeh hai: *${generatedCode}*. Meharbani farma kar tasdeeq kar dein.`
      : `Assalam-o-Alaikum ${customerName}, Meri Awaaz par aap ke "${workDescription}" (${formatPKR(amount)}) ke kaam ki tasdeeq ke liye code yeh hai: *${generatedCode}*. Meharbani farma kar tasdeeq kar dein.`
  )}`;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="verify-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-emerald-200 overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle */}
        <div className="sm:hidden pt-3 pb-1 flex justify-center">
          <div className="w-12 h-1.5 rounded-full bg-slate-300" />
        </div>

        {/* Emerald Header */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-emerald-800 text-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-emerald-600 border-2 border-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <h2 id="verify-modal-title" className="text-base sm:text-lg font-bold truncate">
                Gahak se Tasdeeq Karein
              </h2>
              <p className="font-urdu text-sm text-emerald-100">
                کام کی تصدیق کروائیں
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <SpeakButton
              id={`verify-modal-guide-${entryId}`}
              text="اپنے کام کو تصدیق شدہ بنانے کے دو طریقے ہیں: پہلا، گاہک کو چار ہنسوں والا کوڈ دکھا کر تصدیق کروائیں۔ دوسرا، کام مکمل ہونے کے بعد کی تصویر کھینچیں۔"
              label="Listen to verification instructions"
              tone="dark"
            />
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] rounded-xl bg-emerald-700 hover:bg-emerald-600 flex items-center justify-center text-white"
              aria-label="Close verification dialog"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* Job Summary */}
          <div className="rounded-2xl bg-slate-50 border border-slate-200 px-4 py-3 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 truncate">
                {workDescription} — {customerName}
              </p>
              <p className="font-urdu text-xs text-slate-600" dir="rtl">
                {workDescriptionUrdu} ({customerNameUrdu || customerName})
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {!hideAmount && (
                <span className="tabular-pkr text-sm font-bold text-emerald-800">
                  {formatPKR(amount)}
                </span>
              )}
              <SpeakButton
                id={`verify-job-summary-${entryId}`}
                text={
                  hideAmount
                    ? `کام: ${workDescriptionUrdu}، گاہک ${customerNameUrdu || "گاہک"}۔`
                    : `کام: ${workDescriptionUrdu}، گاہک ${customerNameUrdu || "گاہک"}، رقم ${numberToUrduWords(amount)} روپے۔`
                }
                label="Listen to job summary"
              />
            </div>
          </div>

          {/* 2 Method Tabs */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMode("code")}
              className={`min-h-[52px] px-3 py-2 rounded-2xl border-2 font-bold text-xs flex flex-col items-center justify-center gap-0.5 transition-colors ${
                mode === "code"
                  ? "bg-emerald-700 border-emerald-700 text-white shadow-xs"
                  : "bg-white border-slate-200 text-slate-800 hover:border-emerald-300"
              }`}
            >
              <div className="flex items-center gap-1.5">
                <KeyRound className="w-4 h-4 shrink-0" />
                <span>4-Digit Code</span>
              </div>
              <span className="font-urdu text-[11px] opacity-90">
                گاہک کا تصدیقی کوڈ
              </span>
            </button>

            <button
              type="button"
              onClick={() => setMode("photo")}
              className={`min-h-[52px] px-3 py-2 rounded-2xl border-2 font-bold text-xs flex flex-col items-center justify-center gap-0.5 transition-colors ${
                mode === "photo"
                  ? "bg-emerald-700 border-emerald-700 text-white shadow-xs"
                  : "bg-white border-slate-200 text-slate-800 hover:border-emerald-300"
              }`}
            >
              <div className="flex items-center gap-1.5">
                <Camera className="w-4 h-4 shrink-0" />
                <span>After-Work Photo</span>
              </div>
              <span className="font-urdu text-[11px] opacity-90">
                کام کی تصویر ثبوت
              </span>
            </button>
          </div>

          {/* Mode A: 4-Digit Customer Confirmation Code */}
          {mode === "code" && (
            <div className="rounded-3xl border-2 border-emerald-200 bg-emerald-50/40 p-4 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    Gahak ka Tasdeeqi Code
                  </p>
                  <p className="font-urdu text-xs text-emerald-800" dir="rtl">
                    یہ چار ہنسوں کا کوڈ گاہک کو دکھائیں یا واٹس ایپ کریں
                  </p>
                </div>
                <SpeakButton
                  id={`verify-code-speak-${entryId}-${generatedCode}`}
                  text={`گاہک کے لیے چار ہنسوں کا تصدیقی کوڈ ہے: ${codeToUrduDigits(generatedCode)}۔ یہ کوڈ گاہک سے نیچے درج کروائیں۔`}
                  label="Listen to 4-digit confirmation code"
                  tone="emerald"
                />
              </div>

              {/* Generated 4-Digit Code Display */}
              <div className="bg-white rounded-2xl border-2 border-emerald-300 p-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  {generatedCode.split("").map((digit, idx) => (
                    <span
                      key={idx}
                      className="tabular-pkr w-11 h-13 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-2xl font-bold text-emerald-900"
                    >
                      {digit}
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setGeneratedCode(generateFourDigitCode());
                    setEnteredCode("");
                    setCodeError(null);
                  }}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1"
                  aria-label="Generate new 4-digit code"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Naya</span>
                </button>
              </div>

              <a
                href={whatsappCodeLink}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[44px] rounded-xl border border-emerald-300 bg-white hover:bg-emerald-50 text-emerald-900 font-bold text-xs flex items-center justify-center gap-2 transition-colors"
              >
                <MessageCircle className="w-4 h-4 text-emerald-700" />
                <span>Gahak ko WhatsApp par Code Bhejein</span>
              </a>

              <form onSubmit={handleConfirmCode} className="space-y-3 pt-2 border-t border-emerald-200/80">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="customer-verify-code-input"
                    className="text-xs font-bold text-slate-800"
                  >
                    Gahak se Code Darj Karwayein · گاہک سے کوڈ ڈلوائیں
                  </label>
                  <SpeakButton
                    id="verify-code-input-hint"
                    text="تصدیق مکمل کرنے کے لیے اوپر والا چار ہنسوں کا کوڈ نیچے خانے میں لکھیں اور ہرا بٹن دبائیں۔"
                    label="Explain code input"
                  />
                </div>

                <input
                  id="customer-verify-code-input"
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  value={enteredCode}
                  onChange={(e) => {
                    setEnteredCode(e.target.value.replace(/\D/g, "").slice(0, 4));
                    setCodeError(null);
                  }}
                  placeholder="4-digit code (e.g. 4829)"
                  className="tabular-pkr w-full min-h-[52px] rounded-2xl border-2 border-slate-300 focus:border-emerald-700 bg-white px-4 text-center text-2xl font-bold tracking-[0.45em] text-slate-900 placeholder:text-sm placeholder:tracking-normal placeholder:font-medium"
                />

                {codeError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 flex items-center justify-between gap-2 text-red-900 text-xs font-semibold"
                  >
                    <div className="flex items-center gap-1.5">
                      <AlertCircle className="w-4 h-4 text-red-700 shrink-0" />
                      <span>{codeError}</span>
                    </div>
                    <SpeakButton
                      id="verify-code-err-speak"
                      text="کوڈ غلط ہے، براہ کرم چار ہنسوں کا درست کوڈ ڈالیں۔"
                      label="Listen to code error"
                      tone="red"
                    />
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="flex-1 min-h-[50px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors"
                  >
                    <CheckCircle2 className="w-5 h-5" />
                    <span>Code Tasdeeq Karein · تصدیق کریں</span>
                  </button>
                  <SpeakButton
                    id="verify-code-submit-hint"
                    text="کوڈ لکھ کر تصدیق مکمل کرنے کے لیے یہ ہرا بٹن دبائیں۔"
                    label="Explain confirm code button"
                    size="md"
                  />
                </div>
              </form>
            </div>
          )}

          {/* Mode B: After-Work Photo Proof via Gemini Vision AI */}
          {mode === "photo" && (
            <div className="rounded-3xl border-2 border-emerald-200 bg-emerald-50/40 p-4 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    Kaam ke Baad ki Tasveer (Gemini AI)
                  </p>
                  <p className="font-urdu text-xs text-emerald-800" dir="rtl">
                    مکمل شدہ کام کی صاف تصویر کھینچیں، سسٹم خود تصدیق کرے گا
                  </p>
                </div>
                <SpeakButton
                  id={`verify-photo-guide-${entryId}`}
                  text="مکمل کام کی تصدیق کے لیے کیمرہ بٹن دبا کر لگے ہوئے گیزر، موٹر، پائپ، بورڈ یا دیوار کی صاف تصویر کھینچیں۔"
                  label="Listen to photo verification guide"
                  tone="emerald"
                />
              </div>

              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handlePhotoSelected}
                className="hidden"
              />
              <input
                ref={galleryInputRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoSelected}
                className="hidden"
              />

              {photoPreview && (
                <div className="relative rounded-2xl overflow-hidden border-2 border-emerald-200 bg-slate-900">
                  <img
                    src={photoPreview}
                    alt="After-work verification preview"
                    className="w-full h-48 object-cover"
                  />
                  {isCheckingPhoto && (
                    <div className="absolute inset-0 bg-slate-950/65 flex flex-col items-center justify-center gap-2 text-white p-4 text-center">
                      <Loader2 className="w-8 h-8 animate-spin text-emerald-300" />
                      <p className="text-sm font-bold">
                        Gemini AI Tasveer Check Kar Raha Hai...
                      </p>
                      <p className="font-urdu text-xs text-emerald-100">
                        تصویر اور کام کی تفصیل ملائی جا رہی ہے
                      </p>
                    </div>
                  )}
                </div>
              )}

              {photoError && (
                <div
                  role="alert"
                  className="rounded-2xl border border-red-300 bg-red-50 px-3.5 py-3 flex items-start justify-between gap-2 text-red-900"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 font-bold text-xs">
                      <AlertCircle className="w-4 h-4 text-red-700 shrink-0" />
                      <span>{photoError.roman}</span>
                    </div>
                    <p className="font-urdu text-xs text-red-800" dir="rtl">
                      {photoError.urdu}
                    </p>
                  </div>
                  <SpeakButton
                    id={`verify-photo-err-${entryId}`}
                    text={photoError.urdu}
                    label="Listen to photo rejection reason"
                    tone="red"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isCheckingPhoto}
                    onClick={() => cameraInputRef.current?.click()}
                    className="flex-1 min-h-[50px] px-3 rounded-2xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs transition-colors"
                  >
                    <Camera className="w-4 h-4 shrink-0" />
                    <span>Camera · کیمرہ</span>
                  </button>
                  <SpeakButton
                    id="verify-photo-cam-btn"
                    text="کیمرہ کھول کر کام کی تصویر کھینچنے کے لیے ہرا بٹن دبائیں۔"
                    label="Explain camera button"
                  />
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isCheckingPhoto}
                    onClick={() => galleryInputRef.current?.click()}
                    className="flex-1 min-h-[50px] px-3 rounded-2xl border-2 border-emerald-300 bg-white hover:bg-emerald-50 disabled:bg-slate-100 text-emerald-900 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <ImagePlus className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>Gallery · گیلری</span>
                  </button>
                  <SpeakButton
                    id="verify-photo-gal-btn"
                    text="فون کی گیلری سے کام کی تصویر چننے کے لیے یہ بٹن دبائیں۔"
                    label="Explain gallery button"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
