import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Briefcase,
  CheckCircle2,
  Loader2,
  MapPin,
  MessageCircle,
  Mic,
  Phone,
  Plus,
  Square,
  Star,
  User,
  Wallet,
  X,
} from "lucide-react";
import type {
  AppLanguage,
  ChatMessage,
  ChatPeer,
  CustomerReview,
  JobListing,
  KarigarProfile,
  TradeCategory,
  WorkerAvailabilityStatus,
} from "../types";
import {
  applyDetectedSpeechLanguage,
  formatPKR,
  getAppLanguage,
  isConcreteLanguage,
  numberToUrduWords,
  speakUrduAudio,
} from "../utils/speech";
import { TradeIllustrationSvg } from "./BrandIllustrations";
import { ScreenGuideBanner } from "./ScreenGuideBanner";
import { SpeakButton } from "./SpeakButton";

export interface JobCompletionPayload {
  job: JobListing;
  totalAmount: number;
  paidAmount: number;
  pendingAmount: number;
  customerRating?: CustomerReview;
}

interface KaamBoardViewProps {
  jobs: JobListing[];
  appliedJobIds: string[];
  ownProfile: KarigarProfile;
  chatMessages?: ChatMessage[];
  totalKaamCount: number;
  verifiedKaamCount: number;
  voiceEnabled: boolean;
  onToggleApply: (jobId: string) => void;
  onAddJob: (job: JobListing) => void;
  onOpenWorkerProfile: (job: JobListing) => void;
  onOpenOwnProfile: () => void;
  onOpenChat: (peer: ChatPeer) => void;
  onUpdateAvailability: (
    status: WorkerAvailabilityStatus,
    liveArea?: { note?: string; noteUrdu?: string; clear?: boolean },
    acceptedJob?: { id: string; title: string } | null
  ) => void;
  onAcceptJob: (job: JobListing) => void;
  onCompleteAcceptedJob: (payload: JobCompletionPayload) => void;
}

const QUICK_CUSTOMER_RATING_CHIPS = [
  {
    text: "Waqt par payment di",
    textUrdu: "وقت پر ادائیگی کی",
    rating: 5,
  },
  {
    text: "Acha salook kiya",
    textUrdu: "اچھا سلوک کیا",
    rating: 5,
  },
  {
    text: "Payment late ki",
    textUrdu: "ادائیگی دیر سے کی",
    rating: 2,
  },
];

const TRADE_FILTERS: Array<{ id: TradeCategory; label: string; urdu: string }> = [
  { id: "All", label: "Sab", urdu: "سب" },
  { id: "Plumber", label: "Plumber", urdu: "پلمبر" },
  { id: "Electrician", label: "Electrician", urdu: "الیکٹریشن" },
  { id: "Mason", label: "Raj Mistri", urdu: "مستری" },
  { id: "Painter", label: "Painter", urdu: "پینٹر" },
  { id: "Technician", label: "AC / Geyser", urdu: "مکینک" },
];

const STATUS_OPTIONS: Array<{
  id: WorkerAvailabilityStatus;
  dotColor: string;
  label: string;
  urdu: string;
  speech: string;
  confirmUrdu: string;
  activeClass: string;
  idleClass: string;
}> = [
  {
    id: "online",
    dotColor: "bg-emerald-500",
    label: "Online",
    urdu: "ابھی فارغ ہوں",
    speech: "آن لائن، یعنی میں ابھی فارغ ہوں اور نیا کام پکڑنے کے لیے تیار ہوں۔",
    confirmUrdu:
      "اب آپ آن لائن ہیں، قریبی گاہک آپ کو کام کے لیے بلا سکتے ہیں۔",
    activeClass:
      "bg-emerald-700 border-emerald-700 text-white shadow-sm",
    idleClass:
      "bg-white border-slate-200 text-slate-900 hover:border-emerald-400 hover:bg-emerald-50/50",
  },
  {
    id: "booked",
    dotColor: "bg-amber-500",
    label: "Booked",
    urdu: "کام پر مصروف ہوں",
    speech: "بُکڈ، یعنی میں ابھی کسی کام پر مصروف ہوں۔",
    confirmUrdu:
      "آپ کا اسٹیٹس بُکڈ ہو گیا ہے، یعنی آپ ابھی کام پر مصروف ہیں۔",
    activeClass:
      "bg-amber-600 border-amber-600 text-white shadow-sm",
    idleClass:
      "bg-white border-slate-200 text-slate-900 hover:border-amber-400 hover:bg-amber-50/50",
  },
  {
    id: "offline",
    dotColor: "bg-rose-500",
    label: "Offline",
    urdu: "چھٹی / بند",
    speech: "آف لائن، یعنی آج چھٹی ہے یا ابھی کام بند ہے۔",
    confirmUrdu:
      "آپ کا اسٹیٹس آف لائن ہو گیا ہے، آج چھٹی یا کام بند ہے۔",
    activeClass:
      "bg-rose-700 border-rose-700 text-white shadow-sm",
    idleClass:
      "bg-white border-slate-200 text-slate-900 hover:border-rose-400 hover:bg-rose-50/50",
  },
];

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

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function KaamBoardView({
  jobs,
  appliedJobIds,
  ownProfile,
  chatMessages = [],
  totalKaamCount,
  verifiedKaamCount,
  voiceEnabled,
  onToggleApply,
  onAddJob,
  onOpenWorkerProfile,
  onOpenOwnProfile,
  onOpenChat,
  onUpdateAvailability,
  onAcceptJob,
  onCompleteAcceptedJob,
}: KaamBoardViewProps) {
  const [selectedTrade, setSelectedTrade] = useState<TradeCategory>("All");
  const [selectedCity, setSelectedCity] = useState<string>("All");
  const [contactJob, setContactJob] = useState<JobListing | null>(null);
  const [showPostModal, setShowPostModal] = useState(false);

  // Job Completion: Rate Customer + Split Payment (Wasool -> Wallet | Baqi -> Hisaab Kitaab)
  const [completeModalJob, setCompleteModalJob] = useState<JobListing | null>(null);
  const [ratingValue, setRatingValue] = useState<number>(5);
  const [reviewText, setReviewText] = useState<string>("");
  const [reviewTextUrdu, setReviewTextUrdu] = useState<string>("");
  const [paidInput, setPaidInput] = useState<string>("0");
  const [pendingInput, setPendingInput] = useState<string>("0");
  const [isRecordingPaymentVoice, setIsRecordingPaymentVoice] = useState(false);
  const [isProcessingPaymentVoice, setIsProcessingPaymentVoice] = useState(false);
  const [paymentVoiceFeedback, setPaymentVoiceFeedback] = useState<{
    transcript?: string;
    confirmation: string;
  } | null>(null);
  const [paymentVoiceError, setPaymentVoiceError] = useState<string | null>(null);
  const [completionBanner, setCompletionBanner] = useState<string | null>(null);

  // Voice Live Availability Mic state
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [isProcessingVoice, setIsProcessingVoice] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [voiceFeedback, setVoiceFeedback] = useState<{
    transcript?: string;
    confirmation: string;
  } | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);

  const paymentRecorderRef = useRef<MediaRecorder | null>(null);
  const paymentStreamRef = useRef<MediaStream | null>(null);
  const paymentChunksRef = useRef<BlobPart[]>([]);

  // New Job Form State
  const [newTrade, setNewTrade] = useState<JobListing["trade"]>("Plumber");
  const [newTitle, setNewTitle] = useState("");
  const [newArea, setNewArea] = useState("");
  const [newCity, setNewCity] = useState("Lahore");
  const [newPay, setNewPay] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newDesc, setNewDesc] = useState("");

  const currentStatus: WorkerAvailabilityStatus =
    ownProfile.availabilityStatus ?? "online";

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      paymentStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const activeJobs = jobs.filter(
    (job) =>
      job.status !== "completed" &&
      (!job.targetWorkerUserId ||
        job.targetWorkerUserId === ownProfile.userId ||
        job.posterUserId === ownProfile.userId)
  );
  const cities = ["All", ...Array.from(new Set(activeJobs.map((j) => j.city)))];

  const filteredJobs = activeJobs
    .filter((job) => {
      const tradeMatch = selectedTrade === "All" || job.trade === selectedTrade;
      const cityMatch = selectedCity === "All" || job.city === selectedCity;
      return tradeMatch && cityMatch;
    })
    .sort((a, b) => {
      const aDirect = a.targetWorkerUserId === ownProfile.userId ? 1 : 0;
      const bDirect = b.targetWorkerUserId === ownProfile.userId ? 1 : 0;
      return bDirect - aDirect;
    });

  const handleSelectStatus = (option: (typeof STATUS_OPTIONS)[number]) => {
    setVoiceError(null);
    onUpdateAvailability(
      option.id,
      undefined,
      option.id !== "booked" ? null : undefined
    );
    void speakUrduAudio(option.confirmUrdu, {
      key: `status-pill-${option.id}-${Date.now()}`,
      enabled: voiceEnabled,
    });
  };

  const openCompleteModal = (explicitJob?: JobListing) => {
    const targetJob =
      explicitJob ||
      jobs.find((j) => j.id === ownProfile.activeAcceptedJobId) ||
      ({
        id: ownProfile.activeAcceptedJobId || `job-${Date.now()}`,
        trade: (ownProfile.trade as JobListing["trade"]) || "Plumber",
        title: ownProfile.activeAcceptedJobTitle || "Mukammal Kaam",
        titleUrdu: ownProfile.activeAcceptedJobTitle || "مکمل کام",
        area: ownProfile.areaCity,
        city: ownProfile.areaCity,
        payLabel: "Rs 3,000",
        payAmount: 3000,
        duration: "1 Din",
        posterName: "Tasdeeq Shuda Gahak",
        posterNameUrdu: "تصدیق شدہ گاہک",
        phone: ownProfile.phone || "",
        description: ownProfile.activeAcceptedJobTitle || "Kaam mukammal hua",
        descriptionUrdu: "کام مکمل ہوا",
        postedAgo: "Abhi",
      } as JobListing);

    const totalAmt = Math.max(0, Math.round(Number(targetJob.payAmount) || 0));
    setCompleteModalJob(targetJob);
    setRatingValue(5);
    setReviewText("");
    setReviewTextUrdu("");
    setPaidInput(String(totalAmt));
    setPendingInput("0");
    setPaymentVoiceFeedback(null);
    setPaymentVoiceError(null);
  };

  const closeCompleteModal = () => {
    if (
      paymentRecorderRef.current &&
      paymentRecorderRef.current.state !== "inactive"
    ) {
      paymentRecorderRef.current.stop();
    }
    paymentStreamRef.current?.getTracks().forEach((t) => t.stop());
    paymentStreamRef.current = null;
    setIsRecordingPaymentVoice(false);
    setCompleteModalJob(null);
  };

  const modalTotalAmount = Math.max(
    0,
    Math.round(Number(completeModalJob?.payAmount) || 0)
  );
  const parsedPaidAmount = Math.min(
    modalTotalAmount,
    Math.max(0, Math.round(Number(paidInput) || 0))
  );
  const parsedPendingAmount = Math.max(0, modalTotalAmount - parsedPaidAmount);

  const handlePaidInputChange = (raw: string) => {
    const cleaned = raw.replace(/[^0-9]/g, "");
    if (!cleaned) {
      setPaidInput("0");
      setPendingInput(String(modalTotalAmount));
      return;
    }
    const clamped = Math.min(modalTotalAmount, Math.max(0, Number(cleaned)));
    setPaidInput(String(clamped));
    setPendingInput(String(Math.max(0, modalTotalAmount - clamped)));
  };

  const handlePendingInputChange = (raw: string) => {
    const cleaned = raw.replace(/[^0-9]/g, "");
    if (!cleaned) {
      setPendingInput("0");
      setPaidInput(String(modalTotalAmount));
      return;
    }
    const clamped = Math.min(modalTotalAmount, Math.max(0, Number(cleaned)));
    setPendingInput(String(clamped));
    setPaidInput(String(Math.max(0, modalTotalAmount - clamped)));
  };

  const processPaymentVoice = async (blob: Blob, mimeType: string) => {
    if (!completeModalJob) return;
    setIsProcessingPaymentVoice(true);
    setPaymentVoiceError(null);
    try {
      const audioBase64 = await blobToBase64(blob);
      const res = await fetch("/api/job/payment-voice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          audioBase64,
          mimeType,
          totalAmount: modalTotalAmount,
          preferredLanguage: getAppLanguage(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data.urduError ||
            data.error ||
            "Payment samajh nahi aayi, dobara bolein."
        );
      }

      const responseLanguage = isConcreteLanguage(data.responseLanguage)
        ? (data.responseLanguage as AppLanguage)
        : getAppLanguage();

      if (data.detectedLanguage || data.responseLanguage) {
        applyDetectedSpeechLanguage(data.detectedLanguage || data.responseLanguage);
      }

      const nextPaid = Math.min(
        modalTotalAmount,
        Math.max(0, Math.round(Number(data.paidAmount) || 0))
      );
      const nextPending = Math.max(0, modalTotalAmount - nextPaid);

      setPaidInput(String(nextPaid));
      setPendingInput(String(nextPending));

      const confirmation =
        typeof data.urduConfirmation === "string" && data.urduConfirmation.trim()
          ? data.urduConfirmation.trim()
          : `${nextPaid} روپے وصول اور ${nextPending} روپے باقی درج ہو گئے ہیں۔`;

      setPaymentVoiceFeedback({
        transcript:
          typeof data.transcript === "string" ? data.transcript : undefined,
        confirmation,
      });

      void speakUrduAudio(confirmation, {
        key: `job-pay-voice-${Date.now()}`,
        enabled: voiceEnabled,
        language: responseLanguage,
        skipTranslation: true,
      });
    } catch (err) {
      setPaymentVoiceError(
        err instanceof Error
          ? err.message
          : "Awaaz samajh nahi aayi. Haath se rakam likh dein."
      );
    } finally {
      setIsProcessingPaymentVoice(false);
    }
  };

  const handleTogglePaymentVoice = async () => {
    if (isProcessingPaymentVoice) return;
    if (isRecordingPaymentVoice) {
      if (
        paymentRecorderRef.current &&
        paymentRecorderRef.current.state !== "inactive"
      ) {
        paymentRecorderRef.current.stop();
      }
      setIsRecordingPaymentVoice(false);
      return;
    }

    setPaymentVoiceError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setPaymentVoiceError(
        "Is browser mein mic dastiyab nahi hai. Neeche Wasool aur Baqi likh dein."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      paymentStreamRef.current = stream;
      paymentChunksRef.current = [];

      const preferredTypes = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg",
      ];
      const mimeType =
        preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || "";

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) paymentChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const finalType = recorder.mimeType || "audio/webm";
        const blob = new Blob(paymentChunksRef.current, { type: finalType });
        paymentStreamRef.current?.getTracks().forEach((t) => t.stop());
        paymentStreamRef.current = null;
        if (blob.size > 0) {
          void processPaymentVoice(blob, finalType);
        }
      };

      paymentRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingPaymentVoice(true);
    } catch {
      setPaymentVoiceError(
        "Mic ki ijazat nahi mili. Wasool aur Baqi ke dabbon mein rakam likh dein."
      );
    }
  };

  const finalizeCompletion = (withCustomerRating: boolean) => {
    if (!completeModalJob) return;
    const job = completeModalJob;
    const cleanText = reviewText.trim() || "Waqt par payment di";
    const cleanUrdu =
      reviewTextUrdu.trim() ||
      (cleanText === "Waqt par payment di" ? "وقت پر ادائیگی کی" : cleanText);

    const customerRating: CustomerReview | undefined = withCustomerRating
      ? {
          rating: Math.min(5, Math.max(1, ratingValue)),
          text: cleanText,
          textUrdu: cleanUrdu,
          createdAt: new Date().toISOString(),
        }
      : undefined;

    onCompleteAcceptedJob({
      job,
      totalAmount: modalTotalAmount,
      paidAmount: parsedPaidAmount,
      pendingAmount: parsedPendingAmount,
      customerRating,
    });
    closeCompleteModal();
    setCompletionBanner(
      parsedPendingAmount > 0
        ? `${job.title} mukammal! +${formatPKR(parsedPaidAmount)} Mera Wallet mein aur ${formatPKR(parsedPendingAmount)} baqi Hisaab Kitaab mein darj ho gaya.`
        : `${job.title} mukammal! +${formatPKR(parsedPaidAmount)} Mera Wallet aur Hisaab Kitaab mein darj ho gaya.`
    );
  };

  const stopRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== "inactive"
    ) {
      mediaRecorderRef.current.stop();
    }
    setIsRecordingVoice(false);
  };

  const processVoiceAvailability = async (blob: Blob, mimeType: string) => {
    setIsProcessingVoice(true);
    setVoiceError(null);
    try {
      const audioBase64 = await blobToBase64(blob);
      const response = await fetch("/api/worker/availability-voice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          audioBase64,
          mimeType,
          preferredLanguage: getAppLanguage(),
          currentArea: ownProfile.areaCity,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(
          data.error || "Awaaz samajh nahi aayi, dobara bol kar koshish karein."
        );
      }

      const nextStatus: WorkerAvailabilityStatus =
        data.availabilityStatus === "booked" ||
        data.availabilityStatus === "offline"
          ? data.availabilityStatus
          : "online";

      const responseLanguage = isConcreteLanguage(data.responseLanguage)
        ? (data.responseLanguage as AppLanguage)
        : getAppLanguage();

      applyDetectedSpeechLanguage(data.detectedLanguage || data.responseLanguage);

      onUpdateAvailability(
        nextStatus,
        data.liveAreaNote
          ? {
              note: String(data.liveAreaNote),
              noteUrdu: data.liveAreaNoteUrdu
                ? String(data.liveAreaNoteUrdu)
                : String(data.liveAreaNote),
            }
          : undefined,
        nextStatus !== "booked" ? null : undefined
      );

      const confirmationText =
        typeof data.urduConfirmation === "string" && data.urduConfirmation.trim()
          ? data.urduConfirmation.trim()
          : "آپ کا لائیو اسٹیٹس اپ ڈیٹ ہو گیا ہے۔";

      setVoiceFeedback({
        transcript:
          typeof data.transcript === "string" ? data.transcript : undefined,
        confirmation: confirmationText,
      });

      void speakUrduAudio(confirmationText, {
        key: `live-voice-confirm-${Date.now()}`,
        enabled: voiceEnabled,
        language: responseLanguage,
        skipTranslation: true,
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Awaaz samajh nahi aayi. Dobara koshish karein.";
      setVoiceError(msg);
      void speakUrduAudio("معذرت، آواز واضح نہیں تھی۔ براہ کرم دوبارہ بولیں۔", {
        key: `live-voice-err-${Date.now()}`,
        enabled: voiceEnabled,
      });
    } finally {
      setIsProcessingVoice(false);
    }
  };

  const handleToggleVoiceMic = async () => {
    if (isProcessingVoice) return;
    if (isRecordingVoice) {
      stopRecording();
      return;
    }

    setVoiceError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setVoiceError(
        "Is browser mein mic dastiyab nahi hai. Oopar diye gaye 3 buttons se status chunein."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const preferredTypes = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg",
      ];
      const mimeType =
        preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || "";

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const finalType = recorder.mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: finalType });
        streamRef.current?.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        if (blob.size > 0) {
          void processVoiceAvailability(blob, finalType);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingVoice(true);
      setRecordingSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setVoiceError(
        "Mic ki ijazat nahi mili. Browser settings mein mic allow karein."
      );
    }
  };

  const handlePostSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newArea.trim() || !newPay.trim()) return;

    const amount = Math.max(500, Math.round(Number(newPay) || 2500));
    const created: JobListing = {
      id: `job-${Date.now()}`,
      trade: newTrade,
      title: newTitle.trim(),
      titleUrdu: newTitle.trim(),
      area: newArea.trim(),
      city: newCity,
      payLabel: `${formatPKR(amount)}`,
      payAmount: amount,
      duration: "1 Din / Rozana",
      posterName: ownProfile.name || "Aap ki Post",
      posterNameUrdu: ownProfile.nameUrdu || ownProfile.name || "آپ کی پوسٹ",
      posterProfileId: ownProfile.id,
      posterAvatarUrl: ownProfile.avatarUrl,
      experience: ownProfile.experience || "Tasdeeq Shuda",
      experienceUrdu: ownProfile.experienceUrdu || "تصدیق شدہ",
      verifiedJobsCount: verifiedKaamCount || totalKaamCount || 1,
      phone: newPhone.trim() || ownProfile.phone || "0300-0000000",
      description: newDesc.trim() || "Fori kaam ke liye rabta karein.",
      descriptionUrdu: newDesc.trim() || "فوری کام کے لیے رابطہ کریں۔",
      postedAgo: "Abhi",
      urgent: true,
    };

    onAddJob(created);
    setShowPostModal(false);
    setNewTitle("");
    setNewArea("");
    setNewPay("");
    setNewPhone("");
    setNewDesc("");
    void speakUrduAudio("نیا کام بورڈ پر لگ گیا ہے۔", {
      key: `job-posted-${created.id}`,
      enabled: voiceEnabled,
    });
  };

  const activeStatusMeta =
    STATUS_OPTIONS.find((s) => s.id === currentStatus) ?? STATUS_OPTIONS[0];

  return (
    <div className="space-y-5">
      {/* Screen Guide Header */}
      <ScreenGuideBanner
        guideId="guide-kaam-board"
        screenTitle="Kaam Dhoondo"
        screenTitleUrdu="کام ڈھونڈو"
        titleSpeechText="یہ کام ڈھونڈو ہے، یہاں آپ اپنا لائیو اسٹیٹس آن لائن، بُکڈ یا آف لائن رکھ سکتے ہیں اور بول کر اپنا علاقہ بھی بتا سکتے ہیں تاکہ قریبی گاہک آپ کو بلا سکیں"
        guideTextUrdu="یہ کام ڈھونڈو ہے، یہاں اوپر دیے گئے تین بٹنوں یا بڑے مائیک بٹن سے بول کر بتائیں کہ آپ ابھی فارغ ہیں، کام پر مصروف ہیں یا آج چھٹی پر ہیں۔ نیا کام قبول کرتے ہی آپ کا اسٹیٹس خود بخود بُکڈ ہو جائے گا۔"
      />

      {/* inDrive-Style Live Availability Status Card & Giant Voice Mic */}
      <section
        aria-label="Live Availability Status"
        className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-5 shadow-xs"
      >
        {/* Top Bar: Current Status & Live Area */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div>
              <p className="text-xs font-bold text-emerald-800">
                Aap Ka Live Status · لائیو اسٹیٹس
              </p>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <span
                  className={`inline-flex items-center gap-2 px-3 py-1 rounded-xl text-sm font-bold border ${
                    currentStatus === "online"
                      ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                      : currentStatus === "booked"
                        ? "bg-amber-50 border-amber-200 text-amber-900"
                        : "bg-rose-50 border-rose-200 text-rose-900"
                  }`}
                >
                  <span className={`w-2.5 h-2.5 rounded-full ${activeStatusMeta.dotColor}`} />
                  <span>{activeStatusMeta.label}</span>
                  <span className="font-urdu">· {activeStatusMeta.urdu}</span>
                </span>

                {ownProfile.liveAreaNote && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-100 border border-slate-200 text-xs font-bold text-slate-800">
                    <MapPin className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span>{ownProfile.liveAreaNote}</span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateAvailability(currentStatus, { clear: true })
                      }
                      aria-label="Clear live area note"
                      className="ml-0.5 rounded-full hover:bg-slate-200 p-0.5 text-slate-500"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                )}
              </div>
            </div>
          </div>

          <SpeakButton
            id="live-status-card-heading"
            text={`آپ کا موجودہ اسٹیٹس ${activeStatusMeta.urdu} ہے۔ نیچے تین بٹنوں یا بڑے مائیک بٹن کو دبا کر اپنا لائیو اسٹیٹس بدلیں۔`}
            label="Listen to your live availability status"
            size="md"
            tone="emerald"
          />
        </div>

        {/* 3 Large Visual Status Toggles */}
        <div className="grid grid-cols-3 gap-2.5">
          {STATUS_OPTIONS.map((option) => {
            const isSelected = currentStatus === option.id;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => handleSelectStatus(option)}
                aria-pressed={isSelected}
                className={`rounded-2xl border-2 px-3 py-2.5 min-h-[60px] text-left flex items-center gap-2.5 transition-all ${
                  isSelected ? option.activeClass : option.idleClass
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`w-3 h-3 rounded-full shrink-0 ${
                    isSelected ? "bg-white" : option.dotColor
                  }`}
                />
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-bold leading-tight truncate">
                    {option.label}
                  </p>
                  <p
                    className={`font-urdu text-xs sm:text-sm font-bold leading-tight mt-0.5 truncate ${
                      isSelected ? "text-white/95" : "text-slate-700"
                    }`}
                    dir="rtl"
                  >
                    {option.urdu}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Booked Job Active Banner + Quick Return Online CTA */}
        {currentStatus === "booked" && (
          <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-bold text-amber-900">
                Abhi Aap Kaam Par Booked Hain
              </p>
              <p className="text-sm font-bold text-slate-900 truncate mt-0.5">
                {ownProfile.activeAcceptedJobTitle
                  ? `Jari Kaam: ${ownProfile.activeAcceptedJobTitle}`
                  : "Kaam mukammal hote hi wapas Online hon"}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => openCompleteModal()}
                className="flex-1 sm:flex-initial min-h-[48px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-xs transition-colors"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Kaam Mukammal Hua (Complete)</span>
              </button>
              <SpeakButton
                id="status-btn-complete-online"
                text="جب کام مکمل ہو جائے تو یہ ہرا بٹن دبائیں، گاہک کی ریٹنگ دیں اور کمائی اپنے والٹ میں شامل کریں۔"
                label="Explain complete job and return online button"
                tone="emerald"
              />
            </div>
          </div>
        )}

        {completionBanner && (
          <div
            role="status"
            className="rounded-2xl bg-emerald-50 border border-emerald-300 px-4 py-3 flex items-center justify-between gap-2 text-emerald-950"
          >
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <p className="text-xs sm:text-sm font-bold">{completionBanner}</p>
            </div>
            <button
              type="button"
              onClick={() => setCompletionBanner(null)}
              aria-label="Dismiss completion notice"
              className="min-h-[34px] min-w-[34px] rounded-lg hover:bg-emerald-100 flex items-center justify-center text-emerald-800 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Giant Pulsing Voice Mic Button ("Bol Kar Go Live Hon") */}
        <div className="rounded-2xl bg-emerald-50/80 border border-emerald-200 p-4 flex flex-col items-center text-center gap-3">
          <div className="flex items-center justify-center gap-2">
            <p className="text-sm sm:text-base font-bold text-slate-900">
              Bol Kar Go Live Hon ·{" "}
              <span className="font-urdu text-emerald-900">
                بول کر اپنا اسٹیٹس بتائیں
              </span>
            </p>
            <SpeakButton
              id="live-mic-explain"
              text="بڑا مائیک بٹن دبائیں اور اپنی زبان میں بولیں، مثلاً میں آج راجہ بازار میں فارغ ہوں، یا ابھی میں بُک ہوں۔ آپ کا اسٹیٹس فوراً بدل جائے گا۔"
              label="Explain Bol Kar Go Live Hon microphone"
              tone="emerald"
            />
          </div>

          <div className="relative flex items-center justify-center my-1">
            {!isProcessingVoice && (
              <span
                aria-hidden="true"
                className={`absolute inset-0 rounded-full animate-ping opacity-35 ${
                  isRecordingVoice ? "bg-rose-500" : "bg-emerald-500"
                }`}
              />
            )}
            <button
              type="button"
              onClick={handleToggleVoiceMic}
              disabled={isProcessingVoice}
              aria-label={
                isRecordingVoice
                  ? "Recording rokne ke liye dabayein"
                  : "Bol Kar Go Live Hon"
              }
              className={`relative z-10 w-24 h-24 sm:w-28 sm:h-28 rounded-full flex flex-col items-center justify-center gap-1 text-white font-bold shadow-lg transition-all active:scale-95 ${
                isProcessingVoice
                  ? "bg-slate-600 cursor-wait"
                  : isRecordingVoice
                    ? "bg-rose-600 hover:bg-rose-700 ring-4 ring-rose-200"
                    : "bg-emerald-700 hover:bg-emerald-800 ring-4 ring-emerald-200"
              }`}
            >
              {isProcessingVoice ? (
                <>
                  <Loader2 className="w-8 h-8 animate-spin" />
                  <span className="text-[11px]">Samajh raha...</span>
                </>
              ) : isRecordingVoice ? (
                <>
                  <Square className="w-7 h-7 fill-current" />
                  <span className="text-xs tabular-pkr">
                    {formatTimer(recordingSeconds)}
                  </span>
                </>
              ) : (
                <>
                  <Mic className="w-9 h-9" />
                  <span className="text-[11px] leading-tight px-1">
                    Bol Kar Live
                  </span>
                </>
              )}
            </button>
          </div>

          <p className="text-xs font-semibold text-slate-700 max-w-md">
            {isRecordingVoice
              ? "Sun raha hoon... Bol kar dobara dabayein (e.g. 'Main aaj Raja Bazaar mein farigh hun')"
              : "Misal: \"Main aaj Raja Bazaar mein farigh hun\" ya \"Abhi main booked hun\""}
          </p>

          {voiceFeedback && (
            <div className="w-full max-w-lg rounded-2xl bg-white border border-emerald-200 px-3.5 py-2.5 flex items-center justify-between gap-2 text-left">
              <div className="min-w-0">
                {voiceFeedback.transcript && (
                  <p className="text-[11px] font-semibold text-slate-500 truncate">
                    Aap ne kaha: &ldquo;{voiceFeedback.transcript}&rdquo;
                  </p>
                )}
                <p
                  className="font-urdu text-sm font-bold text-emerald-900"
                  dir="rtl"
                >
                  {voiceFeedback.confirmation}
                </p>
              </div>
              <SpeakButton
                id="live-voice-feedback-speak"
                text={voiceFeedback.confirmation}
                label="Listen to live status confirmation"
                tone="emerald"
                skipTranslation
              />
            </div>
          )}

          {voiceError && (
            <div
              role="alert"
              className="w-full max-w-lg rounded-2xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 flex items-center gap-2 text-xs font-semibold text-rose-900 text-left"
            >
              <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />
              <span>{voiceError}</span>
            </div>
          )}
        </div>
      </section>

      {/* Logged-in Worker's Own Karigar Card + Post Job CTA */}
      <div className="flex flex-col sm:flex-row sm:items-stretch gap-3">
        <div
          onClick={onOpenOwnProfile}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onOpenOwnProfile();
            }
          }}
          role="button"
          tabIndex={0}
          aria-label={`${ownProfile.name} ki apni karigar listing kholein`}
          className="flex-1 bg-white hover:bg-emerald-50/50 rounded-2xl border border-slate-200/80 hover:border-emerald-300 p-4 flex items-center justify-between gap-3 cursor-pointer transition-colors shadow-xs"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-full border-2 border-emerald-400 bg-emerald-50 flex items-center justify-center shrink-0 overflow-hidden">
              {ownProfile.avatarUrl ? (
                <img
                  src={ownProfile.avatarUrl}
                  alt={ownProfile.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <User className="w-6 h-6 text-emerald-700" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                  {ownProfile.name} · {ownProfile.trade}
                </h3>
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700">
                  <span className={`w-2 h-2 rounded-full ${activeStatusMeta.dotColor}`} />
                  {activeStatusMeta.label}
                </span>
              </div>
              <p className="text-xs text-slate-600 truncate">
                {ownProfile.liveAreaNote
                  ? `${ownProfile.liveAreaNote} · `
                  : `${ownProfile.areaCity} · `}
                {totalKaamCount} Total Kaam ({verifiedKaamCount} Verified)
              </p>
            </div>
          </div>
          <SpeakButton
            id="jobs-own-card-speak"
            text={
              ownProfile.avatarUrl
                ? `یہ آپ کا کاریگر کارڈ ہے، ${ownProfile.nameUrdu}، ${ownProfile.tradeUrdu}، اسٹیٹس ${activeStatusMeta.urdu}۔ پورا پروفائل دیکھنے کے لیے دبائیں۔`
                : "اپنی تصویر لگانے کے لیے یہاں دبائیں"
            }
            label="Listen to your worker listing card"
            tone="emerald"
          />
        </div>

        <button
          type="button"
          onClick={() => setShowPostModal(true)}
          className="min-h-[52px] px-5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm flex items-center justify-center gap-2 shrink-0 shadow-xs transition-colors"
        >
          <Plus className="w-5 h-5" />
          <span>Kaam Lagayein</span>
        </button>
      </div>

      {/* Filters with Trade SVGs */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-700">
            Hunar aur Shehar Chunein · ہنر اور شہر چنیں
          </span>
          <SpeakButton
            id="jobs-filters-explain"
            text="ان بٹنوں سے اپنا ہنر اور شہر منتخب کریں تاکہ آپ کو اپنے مطلب کا کام نظر آئے۔"
            label="Explain trade and city filters"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          {TRADE_FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSelectedTrade(item.id)}
              className={`min-h-[44px] px-3 py-1.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors ${
                selectedTrade === item.id
                  ? "bg-emerald-700 text-white shadow-xs"
                  : "bg-white border border-slate-200 text-slate-800 hover:border-emerald-300"
              }`}
            >
              <TradeIllustrationSvg trade={item.id} className="w-6 h-6 shrink-0" />
              <span>{item.label}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <span className="text-xs font-bold text-slate-600 shrink-0">
            Shehar · شہر:
          </span>
          {cities.map((city) => (
            <button
              key={city}
              type="button"
              onClick={() => setSelectedCity(city)}
              className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                selectedCity === city
                  ? "bg-emerald-100 border border-emerald-400 text-emerald-950"
                  : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
              }`}
            >
              {city === "All" ? "Sab Shehar · سب" : city}
            </button>
          ))}
        </div>
      </div>

      {/* Jobs Grid */}
      {filteredJobs.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
          <Briefcase className="w-10 h-10 text-emerald-700 mx-auto" />
          <p className="text-base font-bold text-slate-800">
            Is filter mein koi kaam nahi mila
          </p>
          <p className="font-urdu text-sm text-slate-600" dir="rtl">
            کوئی دوسرا شہر یا کام منتخب کریں
          </p>
          <div className="pt-2 flex justify-center">
            <SpeakButton
              id="jobs-empty"
              text="ابھی اس شہر یا ہنر میں کوئی کام موجود نہیں ہے۔ کوئی دوسرا شہر یا سب بٹن چنیں۔"
              label="Listen to empty jobs message"
            />
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredJobs.map((job) => {
            const isAcceptedByMe =
              (job.status === "accepted" &&
                Boolean(ownProfile.userId) &&
                job.acceptedByUserId === ownProfile.userId) ||
              (currentStatus === "booked" &&
                ownProfile.activeAcceptedJobId === job.id);
            const isAcceptedByOther =
              job.status === "accepted" &&
              Boolean(job.acceptedByUserId) &&
              job.acceptedByUserId !== ownProfile.userId;
            const isOwnPost =
              Boolean(ownProfile.userId) &&
              job.posterUserId === ownProfile.userId;
            const cleanPhone = (job.phone || "").replace(/[^0-9+]/g, "");
            const msgCount =
              job.posterUserId && ownProfile.userId
                ? chatMessages.filter(
                    (m) =>
                      (m.senderUserId === job.posterUserId &&
                        m.recipientUserId === ownProfile.userId) ||
                      (m.senderUserId === ownProfile.userId &&
                        m.recipientUserId === job.posterUserId)
                  ).length
                : 0;
            const payWords = numberToUrduWords(job.payAmount);
            const fullJobSpeech = `${job.titleUrdu} کا کام موجود ہے۔ مزدوری ${payWords} روپے۔ ${job.descriptionUrdu}`;

            return (
              <article
                key={job.id}
                onClick={() => onOpenWorkerProfile(job)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onOpenWorkerProfile(job);
                  }
                }}
                tabIndex={0}
                role="button"
                aria-label={`${job.posterName} ka ${job.title} kaam dekhein`}
                className={`bg-white rounded-2xl border p-5 flex flex-col justify-between gap-4 shadow-xs cursor-pointer transition-all text-left ${
                  isAcceptedByMe
                    ? "border-amber-400 ring-2 ring-amber-100"
                    : "border-slate-200 hover:border-emerald-400 hover:shadow-md"
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <TradeIllustrationSvg
                        trade={job.trade}
                        className="w-12 h-12 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-emerald-700">
                          {job.trade} · {job.postedAgo}
                          {job.urgent ? " · Fori" : ""}
                          {isAcceptedByMe ? " · Aap Ne Qabool Kiya" : ""}
                        </p>
                        <h3 className="text-lg font-bold text-slate-900 leading-snug">
                          {job.title}
                        </h3>
                        <p
                          className="font-urdu text-base text-slate-700"
                          dir="rtl"
                        >
                          {job.titleUrdu}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <p className="tabular-pkr text-lg font-bold text-emerald-800">
                        {job.payLabel}
                      </p>
                      <p className="text-xs text-slate-500">{job.duration}</p>
                      <SpeakButton
                        id={`job-pay-${job.id}`}
                        text={`اس کام کی مزدوری ${payWords} روپے ہے۔`}
                        label={`Listen to pay rate for ${job.title}`}
                        tone="emerald"
                      />
                    </div>
                  </div>

                  {/* Customer / Poster Info Strip */}
                  <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200/80 px-3 py-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-emerald-700 text-white flex items-center justify-center shrink-0 overflow-hidden border border-emerald-300">
                        {(job.posterProfileId === ownProfile.id
                          ? ownProfile.avatarUrl
                          : job.posterAvatarUrl) ? (
                          <img
                            src={
                              job.posterProfileId === ownProfile.id
                                ? ownProfile.avatarUrl
                                : job.posterAvatarUrl
                            }
                            alt={job.posterName}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <User className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">
                          Gahak: {job.posterName}
                        </p>
                        <p className="text-[11px] font-semibold text-emerald-800 truncate">
                          {job.targetWorkerUserId &&
                          job.targetWorkerUserId === ownProfile.userId
                            ? "Aap Ke Liye Khas Request · آپ کے لیے خاص کام"
                            : job.targetWorkerName
                              ? `Seedha Bheja Gaya: ${job.targetWorkerName}`
                              : "Live Kaam Request · لائیو کام"}
                        </p>
                      </div>
                    </div>
                    <SpeakButton
                      id={`job-profile-${job.id}`}
                      text={`یہ کام ${job.posterNameUrdu || job.posterName} نے لگایا ہے۔ بات کرنے کے لیے چیٹ یا سیدھا کال بٹن دبائیں۔`}
                      label={`Listen to ${job.posterName} details`}
                      tone="emerald"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 text-sm font-semibold text-slate-700">
                    <div className="flex items-center gap-1.5">
                      <MapPin className="w-4 h-4 text-emerald-700 shrink-0" />
                      <span>
                        {job.area}, {job.city}
                      </span>
                    </div>
                    <SpeakButton
                      id={`job-full-${job.id}`}
                      text={fullJobSpeech}
                      label={`Listen to full job details for ${job.title}`}
                    />
                  </div>

                  <div className="rounded-2xl bg-slate-50 border border-slate-100 px-3.5 py-2.5 space-y-1">
                    <p className="text-sm text-slate-800">{job.description}</p>
                    <p className="font-urdu text-sm text-slate-600" dir="rtl">
                      {job.descriptionUrdu}
                    </p>
                  </div>
                </div>

                {/* Actions: Accept / Complete + Chat Karein & Seedha Call */}
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <div className="flex items-center gap-2">
                    {isAcceptedByMe ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openCompleteModal(job);
                        }}
                        className="flex-1 min-h-[46px] px-3 rounded-xl bg-amber-100 border border-amber-300 hover:bg-emerald-50 hover:border-emerald-400 text-amber-950 font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors"
                      >
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                        <span>Kaam Mukammal Hua (Complete)</span>
                      </button>
                    ) : isAcceptedByOther ? (
                      <div className="flex-1 min-h-[46px] px-3 rounded-xl bg-slate-100 border border-slate-200 text-slate-600 font-bold text-xs flex items-center justify-center">
                        Booked: {job.acceptedByName || "Doosre Karigar"}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onAcceptJob(job);
                        }}
                        className="flex-1 min-h-[46px] px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors"
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>Kaam Qabool Karein (Accept)</span>
                      </button>
                    )}
                  </div>

                  {/* Direct Chat Karein + Seedha Call (tel:) */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={isOwnPost || !job.posterUserId}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!job.posterUserId || isOwnPost) {
                          setContactJob(job);
                          return;
                        }
                        onOpenChat({
                          userId: job.posterUserId,
                          name: job.posterName,
                          nameUrdu: job.posterNameUrdu,
                          phone: job.phone,
                          avatarUrl: job.posterAvatarUrl,
                          role: "customer",
                          subtitle: `${job.area}, ${job.city}`,
                          jobId: job.id,
                          jobTitle: job.title,
                        });
                      }}
                      className="min-h-[46px] px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 disabled:opacity-50 text-emerald-950 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <MessageCircle className="w-4 h-4 text-emerald-700 shrink-0" />
                      <span>
                        Chat Karein{msgCount > 0 ? ` (${msgCount})` : ""}
                      </span>
                    </button>

                    {cleanPhone ? (
                      <a
                        href={`tel:${cleanPhone}`}
                        onClick={(e) => e.stopPropagation()}
                        className="min-h-[46px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Phone className="w-4 h-4 shrink-0" />
                        <span>Seedha Call</span>
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setContactJob(job);
                        }}
                        className="min-h-[46px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Phone className="w-4 h-4 shrink-0" />
                        <span>Seedha Call</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Contact / Apply Modal */}
      {contactJob && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setContactJob(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  {contactJob.title}
                </h3>
                <p className="text-sm text-slate-600">
                  {contactJob.posterName} · {contactJob.area}, {contactJob.city}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <SpeakButton
                  id={`contact-head-${contactJob.id}`}
                  text={`${contactJob.titleUrdu}۔ مزدوری ${numberToUrduWords(contactJob.payAmount)} روپے۔ نیچے سے فون یا واٹس ایپ کریں، یا کام قبول کریں۔`}
                  label="Listen to contact modal details"
                  tone="emerald"
                />
                <button
                  type="button"
                  onClick={() => setContactJob(null)}
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-100 flex items-center justify-center"
                  aria-label="Close contact dialog"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-emerald-900">
                  Phone Number · فون نمبر
                </p>
                <p className="tabular-pkr text-lg font-bold text-emerald-950">
                  {contactJob.phone}
                </p>
              </div>
              <span className="tabular-pkr text-base font-bold text-emerald-800">
                {contactJob.payLabel}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex items-center gap-1.5">
                <a
                  href={`tel:${contactJob.phone.replace(/[^0-9+]/g, "")}`}
                  className="flex-1 min-h-[48px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm flex items-center justify-center gap-2"
                >
                  <Phone className="w-4 h-4" />
                  <span>Call · کال</span>
                </a>
                <SpeakButton
                  id="contact-btn-call"
                  text="سیدھا فون کال کرنے کے لیے ہرا کال بٹن دبائیں۔"
                  label="Explain Call button"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(
                    `Assalam-o-Alaikum ${contactJob.posterName}, Meri Awaaz par "${contactJob.title}" ke kaam ke liye rabta kar raha hoon.`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 min-h-[48px] rounded-2xl border-2 border-emerald-700 text-emerald-800 hover:bg-emerald-50 font-bold text-sm flex items-center justify-center gap-2"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>WhatsApp</span>
                </a>
                <SpeakButton
                  id="contact-btn-wa"
                  text="واٹس ایپ پر پیغام بھیجنے کے لیے یہ بٹن دبائیں۔"
                  label="Explain WhatsApp button"
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              {currentStatus === "booked" &&
              ownProfile.activeAcceptedJobId === contactJob.id ? (
                <button
                  type="button"
                  onClick={() => {
                    const target = contactJob;
                    setContactJob(null);
                    openCompleteModal(target);
                  }}
                  className="flex-1 min-h-[48px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm flex items-center justify-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Kaam Mukammal Hua (Complete)</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onAcceptJob(contactJob);
                    setContactJob(null);
                  }}
                  className="flex-1 min-h-[48px] rounded-2xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-sm flex items-center justify-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Kaam Qabool Karein (Accept · Booked)</span>
                </button>
              )}
              <SpeakButton
                id="contact-btn-accept"
                text="کام قبول کرنے اور اپنا اسٹیٹس بُکڈ کرنے کے لیے یہ بٹن دبائیں۔"
                label="Explain Accept Job modal button"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onToggleApply(contactJob.id);
                  setContactJob(null);
                }}
                className="flex-1 min-h-[44px] rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs sm:text-sm"
              >
                {appliedJobIds.includes(contactJob.id)
                  ? "Rabta Nishan Hatayein"
                  : "Sirf Yaaddasht: Maine Rabta Kar Liya ✓"}
              </button>
              <SpeakButton
                id="contact-btn-mark"
                text="اگر آپ نے صرف بات کی ہے تو یادداشت کے لیے یہ کالا بٹن دبائیں۔"
                label="Explain Mark Applied button"
              />
            </div>
          </div>
        </div>
      )}

      {/* Post New Job Modal */}
      {showPostModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowPostModal(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div>
                  <h3 className="text-lg font-bold text-slate-900">
                    Naya Kaam Lagayein
                  </h3>
                  <p className="font-urdu text-sm text-emerald-800">
                    نیا کام پوسٹ کریں
                  </p>
                </div>
                <SpeakButton
                  id="post-job-head"
                  text="یہاں کام کی قسم، علاقہ، شہر اور مزدوری لکھ کر نیا کام بورڈ پر لگائیں۔"
                  label="Explain Post Job form"
                />
              </div>
              <button
                type="button"
                onClick={() => setShowPostModal(false)}
                className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-100 flex items-center justify-center"
                aria-label="Close post job modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handlePostSubmit} className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    "Plumber",
                    "Electrician",
                    "Mason",
                    "Painter",
                    "Technician",
                  ] as const
                ).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setNewTrade(t)}
                    className={`min-h-[44px] px-2 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 ${
                      newTrade === t
                        ? "bg-emerald-700 text-white border-emerald-700"
                        : "bg-slate-50 text-slate-800 border-slate-200 hover:border-emerald-300"
                    }`}
                  >
                    <TradeIllustrationSvg trade={t} className="w-5 h-5 shrink-0" />
                    <span>{t === "Technician" ? "Mechanic" : t}</span>
                  </button>
                ))}
              </div>

              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Kaam ka naam (e.g. Bathroom Pipe Repair)"
                className="w-full min-h-[48px] rounded-2xl border-2 border-slate-200 px-4 text-sm"
              />

              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={newArea}
                  onChange={(e) => setNewArea(e.target.value)}
                  placeholder="Ilaqa (e.g. Johar Town)"
                  className="w-full min-h-[48px] rounded-2xl border-2 border-slate-200 px-4 text-sm"
                />
                <select
                  value={newCity}
                  onChange={(e) => setNewCity(e.target.value)}
                  className="w-full min-h-[48px] rounded-2xl border-2 border-slate-200 px-3 text-sm bg-white"
                >
                  <option value="Lahore">Lahore</option>
                  <option value="Karachi">Karachi</option>
                  <option value="Rawalpindi">Rawalpindi</option>
                  <option value="Islamabad">Islamabad</option>
                  <option value="Faisalabad">Faisalabad</option>
                  <option value="Multan">Multan</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="number"
                  required
                  min={300}
                  value={newPay}
                  onChange={(e) => setNewPay(e.target.value)}
                  placeholder="Mazdoori PKR (e.g. 3500)"
                  className="w-full min-h-[48px] rounded-2xl border-2 border-slate-200 px-4 text-sm"
                />
                <input
                  type="tel"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="Phone (0300-...)"
                  className="w-full min-h-[48px] rounded-2xl border-2 border-slate-200 px-4 text-sm"
                />
              </div>

              <textarea
                rows={2}
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Mazeed tafseel (optional)"
                className="w-full rounded-2xl border-2 border-slate-200 px-4 py-2.5 text-sm resize-none"
              />

              <button
                type="submit"
                className="w-full min-h-[50px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm"
              >
                Kaam Post Karein · پوسٹ کریں
              </button>
            </form>
          </div>
        </div>
      )}
      {/* Job Completion: Rate Customer (inDrive-Style) & Split Payment (Wasool -> Wallet | Baqi -> Hisaab Kitaab) */}
      {completeModalJob && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="complete-job-rating-title"
          onClick={closeCompleteModal}
        >
          <div
            className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold text-emerald-700">
                  Kaam Mukammal · کام مکمل
                </p>
                <h3
                  id="complete-job-rating-title"
                  className="text-lg font-bold text-slate-900 mt-0.5 leading-snug"
                >
                  Gahak Ko Rate Karein &amp; Payment Darj Karein
                </h3>
                <p className="font-urdu text-sm text-emerald-800" dir="rtl">
                  گاہک کو ریٹ کریں اور وصول و باقی ادائیگی درج کریں
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <SpeakButton
                  id="complete-rating-speak"
                  text={`کام مکمل ہونے پر مبارکباد! ${completeModalJob.titleUrdu} کی کل رقم میں سے جتنے پیسے وصول ہوئے ہیں وہ میرا والٹ میں جائیں گے اور باقی ادھار حساب کتاب میں لکھا جائے گا۔ نیچے گاہک کے رویے اور ادائیگی کے لیے ایک سے پانچ ستارے دیں۔`}
                  label="Listen to customer rating and payment split instructions"
                  tone="emerald"
                />
                <button
                  type="button"
                  onClick={closeCompleteModal}
                  className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600"
                  aria-label="Close completion modal"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Job Summary & Total Amount */}
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 truncate">
                  {completeModalJob.title}
                </p>
                <p className="text-xs font-semibold text-slate-600 truncate mt-0.5">
                  Gahak: {completeModalJob.posterName}
                </p>
              </div>
              <div className="text-right shrink-0">
                <span className="text-[11px] font-bold text-emerald-800 block">
                  Total Rakam · کل رقم
                </span>
                <p className="tabular-pkr text-lg font-bold text-emerald-900">
                  {formatPKR(modalTotalAmount)}
                </p>
              </div>
            </div>

            {/* Payment Split Section: Wasool (Wallet) vs Baqi (Hisaab Kitaab) */}
            <div className="rounded-2xl border-2 border-emerald-200/80 bg-emerald-50/40 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-slate-900">
                    Payment Split · وصول اور باقی حساب
                  </p>
                  <p className="text-[11px] text-slate-600">
                    Sirf Wasool rakam Mera Wallet mein shamil hogi
                  </p>
                </div>
                <SpeakButton
                  id="complete-payment-split-speak"
                  text="بول کر یا لکھ کر بتائیں کہ کتنے پیسے ابھی وصول ہوئے اور کتنے باقی ادھار ہیں۔ وصول پیسے میرا والٹ میں اور باقی حساب کتاب میں جائیں گے۔"
                  label="Explain payment split section"
                  tone="emerald"
                />
              </div>

              {/* Voice Mic for Spoken Payment Split */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isProcessingPaymentVoice}
                  onClick={() => void handleTogglePaymentVoice()}
                  className={`flex-1 min-h-[46px] px-3.5 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors shadow-xs ${
                    isProcessingPaymentVoice
                      ? "bg-slate-700 text-white cursor-wait"
                      : isRecordingPaymentVoice
                        ? "bg-rose-600 hover:bg-rose-700 text-white animate-pulse"
                        : "bg-emerald-700 hover:bg-emerald-800 text-white"
                  }`}
                >
                  {isProcessingPaymentVoice ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      <span>Payment Samajh Raha Hai...</span>
                    </>
                  ) : isRecordingPaymentVoice ? (
                    <>
                      <Square className="w-4 h-4 fill-current shrink-0" />
                      <span>Rokhein aur Darj Karein</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-4 h-4 shrink-0" />
                      <span>Bol Kar Payment Batayein · بول کر بتائیں</span>
                    </>
                  )}
                </button>
              </div>

              {paymentVoiceFeedback && (
                <div className="rounded-xl bg-white border border-emerald-200 px-3 py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    {paymentVoiceFeedback.transcript && (
                      <p className="text-[11px] font-semibold text-slate-500 truncate">
                        Suna: &ldquo;{paymentVoiceFeedback.transcript}&rdquo;
                      </p>
                    )}
                    <p
                      className="font-urdu text-xs font-bold text-emerald-900"
                      dir="rtl"
                    >
                      {paymentVoiceFeedback.confirmation}
                    </p>
                  </div>
                  <SpeakButton
                    id="complete-pay-voice-confirm"
                    text={paymentVoiceFeedback.confirmation}
                    label="Listen to payment voice confirmation"
                    tone="emerald"
                    skipTranslation
                  />
                </div>
              )}

              {paymentVoiceError && (
                <p className="text-xs font-semibold text-rose-700">
                  {paymentVoiceError}
                </p>
              )}

              {/* Numeric Wasool & Baqi Inputs */}
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-emerald-900 block">
                    Wasool (Paid Now)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={modalTotalAmount}
                    value={paidInput}
                    onChange={(e) => handlePaidInputChange(e.target.value)}
                    aria-label="Wasool Paid Now PKR"
                    className="w-full min-h-[46px] rounded-xl border-2 border-emerald-300 focus:border-emerald-700 bg-white px-3 text-base font-bold text-emerald-900 tabular-pkr"
                  />
                  <span className="text-[10px] font-semibold text-emerald-800 block">
                    → Mera Wallet
                  </span>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-amber-900 block">
                    Baqi (Pending Udhaar)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={modalTotalAmount}
                    value={pendingInput}
                    onChange={(e) => handlePendingInputChange(e.target.value)}
                    aria-label="Baqi Pending Udhaar PKR"
                    className="w-full min-h-[46px] rounded-xl border-2 border-amber-300 focus:border-amber-600 bg-white px-3 text-base font-bold text-amber-900 tabular-pkr"
                  />
                  <span className="text-[10px] font-semibold text-amber-800 block">
                    → Hisaab Kitaab
                  </span>
                </label>
              </div>

              {/* Live Wallet vs Hisaab Kitaab Split Preview */}
              <div className="rounded-xl bg-white border border-slate-200 px-3 py-2 flex items-center justify-between gap-2 text-xs font-bold">
                <span className="inline-flex items-center gap-1.5 text-emerald-800">
                  <Wallet className="w-4 h-4 text-amber-600 shrink-0" />
                  Wallet: +{formatPKR(parsedPaidAmount)}
                </span>
                <span
                  className={
                    parsedPendingAmount > 0
                      ? "text-amber-800"
                      : "text-emerald-700"
                  }
                >
                  {parsedPendingAmount > 0
                    ? `Baqi Khata: ${formatPKR(parsedPendingAmount)}`
                    : "Baqi: Rs 0 (Saaf)"}
                </span>
              </div>
            </div>

            {/* 1-5 Star Selector to Rate the CUSTOMER */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5 text-center">
              <p className="text-xs font-bold text-slate-800">
                Gahak Ka Salook &amp; Payment Rating ({ratingValue}/5)
              </p>
              <div className="flex items-center justify-center gap-2">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRatingValue(star)}
                    aria-label={`Rate customer ${star} stars`}
                    className="min-h-[46px] min-w-[46px] rounded-xl bg-white border border-slate-200 hover:border-amber-400 flex items-center justify-center transition-transform active:scale-95"
                  >
                    <Star
                      className={`w-7 h-7 ${
                        star <= ratingValue
                          ? "text-amber-500 fill-amber-400"
                          : "text-slate-300"
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>

            {/* Quick Customer Behavior / Payment Chips + Optional Note */}
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-700">
                Gahak Ke Baray Mein Feedback (Ikhtiyari)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_CUSTOMER_RATING_CHIPS.map((preset) => (
                  <button
                    key={preset.text}
                    type="button"
                    onClick={() => {
                      setReviewText(preset.text);
                      setReviewTextUrdu(preset.textUrdu);
                      setRatingValue(preset.rating);
                    }}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                      reviewText === preset.text
                        ? "bg-emerald-700 border-emerald-700 text-white"
                        : "bg-emerald-50/70 border-emerald-200 text-emerald-950 hover:bg-emerald-100"
                    }`}
                  >
                    {preset.text}
                  </button>
                ))}
              </div>

              <textarea
                rows={2}
                value={reviewText}
                onChange={(e) => {
                  setReviewText(e.target.value);
                  setReviewTextUrdu("");
                }}
                placeholder="Gahak ke salook ya payment ke baray mein note (optional)"
                className="w-full rounded-2xl border border-slate-200 focus:border-emerald-700 bg-slate-50 focus:bg-white px-3.5 py-2.5 text-sm resize-none"
              />
            </div>

            {/* Submit or Skip Rating Actions */}
            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => finalizeCompletion(true)}
                className="w-full min-h-[52px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors"
              >
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                <span>Submit &amp; Mukammal Karein</span>
              </button>

              <button
                type="button"
                onClick={() => finalizeCompletion(false)}
                className="w-full min-h-[46px] rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs sm:text-sm transition-colors"
              >
                Skip Rating &amp; Mukammal Karein (Sirf Payment Save)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
