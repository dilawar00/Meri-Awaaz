import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Briefcase,
  Camera,
  CheckCircle2,
  FileText,
  ImagePlus,
  Loader2,
  MapPin,
  MessageCircle,
  Mic,
  Phone,
  PlusCircle,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Square,
  User,
  Volume2,
  X,
} from "lucide-react";
import type {
  AppLanguage,
  ChatPeer,
  DirectoryWorker,
  JobListing,
  KarigarProfile,
  KhataEntry,
  RateEstimate,
  RateMaterialItem,
  WorkerAvailabilityStatus,
} from "../types";
import {
  applyDetectedSpeechLanguage,
  formatPKR,
  getAppLanguage,
  getEffectiveSpeechLanguage,
  getSpeechState,
  numberToUrduWords,
  speakUrduAudio,
  subscribeAppLanguage,
  subscribeSpeechState,
  type SpeechStateSnapshot,
} from "../utils/speech";
import { fetchDirectoryWorkersFromFirestore } from "../services/firestoreService";
import { TradeIllustrationSvg } from "./BrandIllustrations";
import { EstimateCardModal } from "./EstimateCardModal";
import { ScreenGuideBanner } from "./ScreenGuideBanner";
import { SpeakButton } from "./SpeakButton";
import type { PostCustomerJobPayload } from "./WorkerMandiView";

interface RateEstimatorViewProps {
  voiceEnabled: boolean;
  directoryWorkers?: DirectoryWorker[];
  ownProfile: KarigarProfile;
  isCustomerMode?: boolean;
  onAddEstimateToKhata: (entry: KhataEntry) => void;
  onOpenDirectoryWorkerProfile?: (profile: KarigarProfile) => void;
  onOpenChat?: (peer: ChatPeer) => void;
  onPostJob?: (payload: PostCustomerJobPayload) => Promise<void>;
  onSwitchToMandi?: () => void;
}

const TRADES = [
  { id: "Auto", label: "Khud", iconTrade: "Auto" },
  { id: "Plumber", label: "Plumber", iconTrade: "Plumber" },
  { id: "Electrician", label: "Electrician", iconTrade: "Electrician" },
  { id: "Mason", label: "Mason", iconTrade: "Mason" },
  { id: "Painter", label: "Painter", iconTrade: "Painter" },
  { id: "Technician", label: "Mechanic", iconTrade: "Technician" },
] as const;

function fileToDataUrl(
  file: File
): Promise<{ base64: string; mimeType: string; preview: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = result.indexOf(",");
      const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      resolve({
        base64,
        mimeType: file.type || "image/jpeg",
        preview: result,
      });
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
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

function formatTimer(sec: number): string {
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

type CanonicalTrade = JobListing["trade"];

interface MatchedWorker {
  id: string;
  userId?: string;
  name: string;
  nameUrdu: string;
  trade: CanonicalTrade;
  tradeUrdu: string;
  areaLabel: string;
  areaUrdu: string;
  experience: string;
  experienceUrdu: string;
  verifiedCount: number;
  phone: string;
  avatarUrl?: string;
  areaMatchScore: number;
  availabilityStatus?: WorkerAvailabilityStatus;
  liveAreaNote?: string;
  liveAreaNoteUrdu?: string;
  directoryProfile: KarigarProfile;
}

function getCanonicalTradeUrdu(trade: CanonicalTrade): string {
  switch (trade) {
    case "Plumber":
      return "پلمبر";
    case "Electrician":
      return "الیکٹریشن";
    case "Mason":
      return "مستری";
    case "Painter":
      return "پینٹر";
    case "Technician":
      return "ٹیکنیشن / مکینک";
  }
}

function normalizeDetectedTrade(
  rawTrade: string,
  hint: string,
  contextText: string
): CanonicalTrade | null {
  if (
    hint === "Plumber" ||
    hint === "Electrician" ||
    hint === "Mason" ||
    hint === "Painter" ||
    hint === "Technician"
  ) {
    return hint;
  }

  const combined = `${rawTrade} ${contextText}`.toLowerCase();
  if (
    /paint|distemper|putty|primer|emulsion|polish|rang|پینٹر|رنگ/.test(combined)
  ) {
    return "Painter";
  }
  if (
    /elect|wiring|wire|breaker|switch|ups|inverter|sub-meter|bulb|fan|socket|bijli|بجلی|الیکٹریشن/.test(
      combined
    )
  ) {
    return "Electrician";
  }
  if (
    /plumb|pipe|sink|geyser|tanki|tap|motor|leak|drain|trap|water|پلمبر|پائپ/.test(
      combined
    )
  ) {
    return "Plumber";
  }
  if (
    /mason|mistri|raj|plaster|tile|brick|cement|wall|seepage|deewar|مستری|دیوار|پلستر/.test(
      combined
    )
  ) {
    return "Mason";
  }
  if (
    /tech|mech|ac|fridge|refrigerator|compressor|generator|washer|ٹیکنیشن|مکینک/.test(
      combined
    )
  ) {
    return "Technician";
  }
  return null;
}

function buildDukandarSpeechUrdu(
  materials: RateMaterialItem[],
  jobTitleUrdu: string
): string {
  if (!materials || materials.length === 0) {
    return `السلام علیکم بھائی، مجھے ${jobTitleUrdu} کے لیے ضروری سامان چاہیے۔ براہ کرم چیک کر کے دے دیں، شکریہ۔`;
  }
  const ordinals = ["ایک", "دو", "تین", "چار", "پانچ", "چھ", "سات", "آٹھ"];
  const listText = materials
    .slice(0, 8)
    .map((m, idx) => {
      const numLabel = ordinals[idx] || numberToUrduWords(idx + 1);
      const pricePart =
        m.approxCost > 0
          ? `، اندازاً ${numberToUrduWords(m.approxCost)} روپے`
          : "";
      return `نمبر ${numLabel}، ${m.itemUrdu || m.item}${pricePart}`;
    })
    .join("۔ ");
  return `السلام علیکم بھائی، مجھے اس کام کے لیے یہ سامان چاہیے: ${listText}۔ براہ کرم یہ سامان پیک کر دیں، شکریہ۔`;
}

function matchRegisteredWorkers(
  estimate: RateEstimate,
  selectedTrade: string,
  spokenNote: string,
  directoryWorkers: DirectoryWorker[],
  ownProfile: KarigarProfile
): {
  targetTrade: CanonicalTrade | null;
  workers: MatchedWorker[];
  isFallbackTrade: boolean;
} {
  const targetTrade = normalizeDetectedTrade(
    estimate.detectedTrade,
    selectedTrade,
    `${estimate.jobTitle} ${estimate.detectedIssue} ${spokenNote}`
  );

  const areaQueryTokens = `${ownProfile.areaCity} ${spokenNote}`
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((tok) => tok.length >= 3);

  const computeAreaScore = (areaText: string): number => {
    const lowerArea = areaText.toLowerCase();
    let score = 0;
    for (const token of areaQueryTokens) {
      if (lowerArea.includes(token)) {
        score += 1;
      }
    }
    return score;
  };

  const candidates: MatchedWorker[] = [];
  const seenKeys = new Set<string>();

  for (const w of directoryWorkers) {
    if (ownProfile.userId && w.userId === ownProfile.userId) continue;
    const key =
      w.userId ||
      `${w.name.toLowerCase().trim()}|${w.phone.replace(/[^0-9]/g, "")}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    candidates.push({
      id: w.id,
      userId: w.userId,
      name: w.name,
      nameUrdu: w.nameUrdu || w.name,
      trade: w.trade,
      tradeUrdu: w.tradeUrdu || getCanonicalTradeUrdu(w.trade),
      areaLabel: w.areaCity,
      areaUrdu: w.areaCityUrdu || w.areaCity,
      experience: w.experience || "Tajurbakar",
      experienceUrdu: w.experienceUrdu || "تجربہ کار",
      verifiedCount: w.verifiedJobsCount,
      phone: w.phone,
      avatarUrl: w.avatarUrl,
      areaMatchScore: computeAreaScore(w.areaCity),
      availabilityStatus: w.availabilityStatus,
      liveAreaNote: w.liveAreaNote,
      liveAreaNoteUrdu: w.liveAreaNoteUrdu,
      directoryProfile: {
        id: w.id,
        userId: w.userId,
        name: w.name,
        nameUrdu: w.nameUrdu,
        trade: w.tradeLabel || w.trade,
        tradeUrdu: w.tradeUrdu,
        areaCity: w.areaCity,
        areaCityUrdu: w.areaCityUrdu,
        experience: w.experience,
        experienceUrdu: w.experienceUrdu,
        phone: w.phone,
        avatarUrl: w.avatarUrl,
        verifiedJobsCount: w.verifiedJobsCount,
        sampleHistory: w.recentWork,
        availabilityStatus: w.availabilityStatus,
        liveAreaNote: w.liveAreaNote,
        liveAreaNoteUrdu: w.liveAreaNoteUrdu,
      },
    });
  }

  const exactMatches = targetTrade
    ? candidates.filter((w) => w.trade === targetTrade)
    : candidates;

  const isFallbackTrade =
    Boolean(targetTrade) && exactMatches.length === 0 && candidates.length > 0;
  const pool = isFallbackTrade ? [...candidates] : exactMatches;

  const statusRank = (status?: WorkerAvailabilityStatus) =>
    status === "booked" ? 1 : status === "offline" ? 2 : 0;

  pool.sort((a, b) => {
    const rankDiff =
      statusRank(a.availabilityStatus) - statusRank(b.availabilityStatus);
    if (rankDiff !== 0) return rankDiff;
    if (b.areaMatchScore !== a.areaMatchScore) {
      return b.areaMatchScore - a.areaMatchScore;
    }
    return b.verifiedCount - a.verifiedCount;
  });

  return { targetTrade, workers: pool.slice(0, 6), isFallbackTrade };
}

export function RateEstimatorView({
  voiceEnabled,
  directoryWorkers = [],
  ownProfile,
  isCustomerMode = false,
  onAddEstimateToKhata,
  onOpenDirectoryWorkerProfile,
  onOpenChat,
  onPostJob,
  onSwitchToMandi,
}: RateEstimatorViewProps) {
  const [selectedTrade, setSelectedTrade] = useState("Auto");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [imageMime, setImageMime] = useState<string>("image/jpeg");

  const [note, setNote] = useState("");
  const [noteUrdu, setNoteUrdu] = useState("");
  const [noteLanguage, setNoteLanguage] = useState<AppLanguage | undefined>(
    undefined
  );
  const [voiceAudio, setVoiceAudio] = useState<{
    base64: string;
    mimeType: string;
  } | null>(null);
  const [isRecordingNote, setIsRecordingNote] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [isTranscribingNote, setIsTranscribingNote] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [estimate, setEstimate] = useState<RateEstimate | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [imgLoadFailed, setImgLoadFailed] = useState(false);
  const [addedFeedback, setAddedFeedback] = useState(false);
  const [showEstimateCardModal, setShowEstimateCardModal] = useState(false);
  const [sendJobWorker, setSendJobWorker] = useState<MatchedWorker | null>(null);
  const [sendJobTitle, setSendJobTitle] = useState("");
  const [sendJobArea, setSendJobArea] = useState("");
  const [sendJobPay, setSendJobPay] = useState("");
  const [sendJobError, setSendJobError] = useState<string | null>(null);
  const [isSendingJob, setIsSendingJob] = useState(false);
  const [sentWorkerIds, setSentWorkerIds] = useState<string[]>([]);
  const [workerActionNotice, setWorkerActionNotice] = useState<string | null>(
    null
  );
  const [liveQueriedWorkers, setLiveQueriedWorkers] = useState<
    DirectoryWorker[]
  >([]);
  const [speechState, setSpeechState] = useState<SpeechStateSnapshot>(() =>
    getSpeechState()
  );
  const [currentLang, setCurrentLang] = useState<AppLanguage>(() =>
    getAppLanguage()
  );

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const noteRecorderRef = useRef<MediaRecorder | null>(null);
  const noteChunksRef = useRef<BlobPart[]>([]);
  const noteStreamRef = useRef<MediaStream | null>(null);
  const noteTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const unsubLang = subscribeAppLanguage(setCurrentLang);
    const unsubSpeech = subscribeSpeechState(setSpeechState);
    return () => {
      unsubLang();
      unsubSpeech();
      if (noteTimerRef.current) window.clearInterval(noteTimerRef.current);
      if (noteStreamRef.current) {
        noteStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setEstimate(null);
    setAddedFeedback(false);
    setImgLoadFailed(false);

    try {
      const { base64, mimeType, preview } = await fileToDataUrl(file);
      setPreviewUrl(preview);
      setImageBase64(base64);
      setImageMime(mimeType);
    } catch {
      setErrorMsg("Tasveer parhne mein masla aaya. Dobara muntakhib karein.");
    }
    e.target.value = "";
  };

  const handleClearPhoto = () => {
    setPreviewUrl(null);
    setImageBase64(null);
    setImgLoadFailed(false);
  };

  const submitVoiceNote = async (audioBase64: string, mimeType: string) => {
    setIsTranscribingNote(true);
    setNoteError(null);

    try {
      const res = await fetch("/api/rate-estimator/note", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          audioBase64,
          mimeType,
          preferredLanguage: getAppLanguage(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data.urduError || data.error || "Awaaz samajhne mein masla aaya."
        );
      }

      if (data.detectedLanguage) {
        applyDetectedSpeechLanguage(data.detectedLanguage);
      }

      const replyLanguage =
        (data.responseLanguage as AppLanguage | undefined) ??
        getEffectiveSpeechLanguage();

      setNote(data.note || "");
      setNoteUrdu(data.noteUrdu || "");
      setNoteLanguage(replyLanguage);
      setVoiceAudio({ base64: audioBase64, mimeType });

      void speakUrduAudio(data.urduConfirmation, {
        key: "estimate-note-confirmed",
        enabled: true,
        language: replyLanguage,
        skipTranslation: true,
        onError: (msg) => setNoteError(msg),
      });
    } catch (err) {
      setNoteError(
        err instanceof Error
          ? err.message
          : "Awaaz samajhne mein masla aaya. Dobara koshish karein."
      );
    } finally {
      setIsTranscribingNote(false);
    }
  };

  const startNoteRecording = async () => {
    setNoteError(null);

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setNoteError(
        "Microphone is browser mein dastiyab nahi. Neeche likh kar tafseel de sakte hain."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      noteStreamRef.current = stream;
      noteChunksRef.current = [];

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

      noteRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          noteChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        if (noteTimerRef.current) {
          window.clearInterval(noteTimerRef.current);
          noteTimerRef.current = null;
        }
        stream.getTracks().forEach((track) => track.stop());
        noteStreamRef.current = null;

        const mimeType = recorder.mimeType || "audio/webm";
        const blob = new Blob(noteChunksRef.current, { type: mimeType });
        if (blob.size < 400) {
          setNoteError(
            "Awaaz bohat choti thi. Mic daba kar kam az kam 2 second bolein."
          );
          return;
        }

        const cleanMime = mimeType.split(";")[0] || "audio/webm";
        const base64 = await blobToBase64(blob);
        await submitVoiceNote(base64, cleanMime);
      };

      recorder.start();
      setIsRecordingNote(true);
      setRecordSeconds(0);
      noteTimerRef.current = window.setInterval(() => {
        setRecordSeconds((prev) => prev + 1);
      }, 1000);
    } catch {
      setNoteError(
        "Mic ki ijazat nahi mili. Browser permission allow karein ya likh kar batayein."
      );
    }
  };

  const stopNoteRecording = () => {
    if (noteRecorderRef.current && noteRecorderRef.current.state !== "inactive") {
      noteRecorderRef.current.stop();
    }
    setIsRecordingNote(false);
  };

  const handleToggleNoteMic = () => {
    if (isTranscribingNote || isAnalyzing) return;
    if (isRecordingNote) {
      stopNoteRecording();
    } else {
      void startNoteRecording();
    }
  };

  const handleClearNote = () => {
    setNote("");
    setNoteUrdu("");
    setNoteLanguage(undefined);
    setVoiceAudio(null);
    setNoteError(null);
  };

  const canAnalyze = Boolean(imageBase64 || note.trim() || voiceAudio);

  const handleAnalyze = async () => {
    if (!canAnalyze || isAnalyzing) return;
    setIsAnalyzing(true);
    setErrorMsg(null);
    setAddedFeedback(false);
    setSentWorkerIds([]);
    setWorkerActionNotice(null);

    try {
      const [res, freshWorkers] = await Promise.all([
        fetch("/api/rate-estimator", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            imageBase64: imageBase64 || undefined,
            mimeType: imageBase64 ? imageMime : undefined,
            tradeHint: selectedTrade,
            note: note.trim(),
            noteUrdu: noteUrdu.trim(),
            voiceAudioBase64: voiceAudio?.base64,
            voiceAudioMimeType: voiceAudio?.mimeType,
            preferredLanguage:
              getAppLanguage() === "auto" && noteLanguage
                ? noteLanguage
                : getAppLanguage(),
          }),
        }),
        fetchDirectoryWorkersFromFirestore().catch(() => null),
      ]);

      if (freshWorkers) {
        setLiveQueriedWorkers(freshWorkers);
      }

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.urduError || data.error || "Rate estimation failed");
      }

      if (data.responseLanguage) {
        applyDetectedSpeechLanguage(data.responseLanguage);
      }

      setEstimate(data as RateEstimate);
      void speakUrduAudio(data.urduAdvice, {
        key: "estimate-auto-advice",
        enabled: voiceEnabled,
        language:
          (data.responseLanguage as AppLanguage | undefined) ??
          getEffectiveSpeechLanguage(),
        skipTranslation: true,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Rate nikalne mein masla aaya. Dobara koshish karein."
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleAddToKhata = () => {
    if (!estimate) return;
    const avgTotal = Math.round(
      (estimate.estimatedLaborMin +
        estimate.estimatedLaborMax +
        estimate.estimatedMaterialMin +
        estimate.estimatedMaterialMax) /
        2
    );
    const entry: KhataEntry = {
      id: `khata-${Date.now()}`,
      customerName: "Naya Gahak (Estimate)",
      customerNameUrdu: "نیا گاہک",
      workDescription: estimate.jobTitle,
      workDescriptionUrdu: estimate.jobTitleUrdu,
      totalAmount: avgTotal,
      paidAmount: 0,
      pendingAmount: avgTotal,
      createdAt: new Date().toISOString(),
    };
    onAddEstimateToKhata(entry);
    setAddedFeedback(true);
    void speakUrduAudio("ریٹ کا اندازہ کھاتہ میں شامل ہو گیا ہے۔", {
      key: "estimate-added-khata",
      enabled: voiceEnabled,
    });
  };

  const openSendJobModal = (worker: MatchedWorker) => {
    if (!estimate) return;
    const avgLabor = Math.max(
      300,
      Math.round((estimate.estimatedLaborMin + estimate.estimatedLaborMax) / 2)
    );
    setSendJobWorker(worker);
    setSendJobTitle(estimate.jobTitle);
    setSendJobArea(ownProfile.areaCity || "");
    setSendJobPay(String(avgLabor));
    setSendJobError(null);
  };

  const handleConfirmSendJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sendJobWorker || !estimate || !onPostJob) return;
    if (!sendJobTitle.trim() || !sendJobArea.trim()) {
      setSendJobError("Kaam ka naam aur ilaqa likhna zaroori hai.");
      return;
    }

    setIsSendingJob(true);
    setSendJobError(null);
    try {
      await onPostJob({
        trade: sendJobWorker.trade,
        title: sendJobTitle.trim(),
        area: sendJobArea.trim(),
        city: sendJobArea.split(",").pop()?.trim() || "Pakistan",
        payAmount: Math.max(300, Math.round(Number(sendJobPay) || 2000)),
        description: note.trim() || estimate.detectedIssue,
        phone: ownProfile.phone || "",
        targetWorkerUserId: sendJobWorker.userId,
      });
      setSentWorkerIds((prev) =>
        prev.includes(sendJobWorker.id) ? prev : [...prev, sendJobWorker.id]
      );
      const sentName = sendJobWorker.nameUrdu || sendJobWorker.name;
      const sentLabel = sendJobWorker.name;
      setSendJobWorker(null);
      setWorkerActionNotice(
        `Kaam ${sentLabel} ko bhej diya gaya hai! Ab aap un se Chat ya Call kar sakte hain.`
      );
      void speakUrduAudio(
        `آپ کا کام ${sentName} کو بھیج دیا گیا ہے۔ اب آپ ان سے چیٹ یا کال کر سکتے ہیں۔`,
        { key: `job-sent-${Date.now()}`, enabled: voiceEnabled }
      );
    } catch (err) {
      setSendJobError(
        err instanceof Error ? err.message : "Kaam bhejne mein masla aaya."
      );
    } finally {
      setIsSendingJob(false);
    }
  };

  const hasResultOrError = Boolean(estimate || errorMsg);

  return (
    <div className="space-y-4">
      <ScreenGuideBanner
        guideId="guide-rate-estimator"
        screenTitle="Total Kharcha"
        screenTitleUrdu="کل خرچہ"
        titleSpeechText="یہ کل خرچہ ہے، یہاں کام کی تصویر لگائیں یا بول کر مسئلہ بتائیں اور مزدوری و سامان کا اندازہ لگائیں۔"
        guideTextUrdu="یہ کل خرچہ ہے، یہاں تصویر اپلوڈ کریں یا مائیک دبا کر مسئلہ بتائیں، پھر نیچے ہرا بٹن دبا کر مزدوری اور قریبی کاریگر دیکھیں۔"
      />

      <div
        className={
          hasResultOrError
            ? "grid grid-cols-1 lg:grid-cols-12 gap-5 items-start"
            : "max-w-2xl mx-auto"
        }
      >
        {/* Essential Input Card: Camera/Upload + Trade + Voice Mic + Analyze */}
        <section
          className={`${
            hasResultOrError ? "lg:col-span-5" : ""
          } bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4 shadow-xs`}
        >
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={handleFileChange}
          />
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleFileChange}
          />

          {/* Camera / Upload Box */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-700">
                Tasveer Lagayein ·{" "}
                <span className="font-urdu text-emerald-800">تصویر</span>
              </p>
              <SpeakButton
                id="est-photo-help"
                text="کیمرہ سے تصویر کھینچیں یا گیلری سے منتخب کریں۔ اگر تصویر نہ ہو تو نیچے بول کر یا لکھ کر بھی ریٹ پوچھ سکتے ہیں۔"
                label="Explain photo upload"
              />
            </div>

            {previewUrl && !imgLoadFailed ? (
              <div className="relative rounded-2xl border border-slate-200 overflow-hidden aspect-[16/10] bg-slate-100">
                <img
                  src={previewUrl}
                  alt="Selected job site"
                  referrerPolicy="no-referrer"
                  onError={() => setImgLoadFailed(true)}
                  className="w-full h-full object-cover"
                />
                <button
                  type="button"
                  onClick={handleClearPhoto}
                  aria-label="Remove photo"
                  className="absolute top-2.5 right-2.5 min-h-[40px] min-w-[40px] rounded-full bg-slate-900/75 hover:bg-slate-900 text-white flex items-center justify-center shadow-sm"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-emerald-300 bg-emerald-50/40 p-3 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="min-h-[72px] rounded-xl bg-emerald-700 hover:bg-emerald-800 active:scale-[0.98] text-white px-3 py-2.5 flex flex-col items-center justify-center gap-1 shadow-xs transition-all"
                >
                  <Camera className="w-6 h-6" />
                  <span className="text-xs sm:text-sm font-bold whitespace-nowrap">
                    Photo Khainchein
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="min-h-[72px] rounded-xl border border-emerald-200 bg-white hover:bg-emerald-50 active:scale-[0.98] text-emerald-950 px-3 py-2.5 flex flex-col items-center justify-center gap-1 transition-all"
                >
                  <ImagePlus className="w-6 h-6 text-emerald-700" />
                  <span className="text-xs sm:text-sm font-bold whitespace-nowrap">
                    Gallery Se Lein
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* Clean Trade Selector Chips */}
          <div className="space-y-2">
            <p className="text-xs font-bold text-slate-700">Kaam ki Qisam</p>
            <div className="grid grid-cols-3 gap-2">
              {TRADES.map((trade) => {
                const isSelected = selectedTrade === trade.id;
                return (
                  <button
                    key={trade.id}
                    type="button"
                    onClick={() => setSelectedTrade(trade.id)}
                    className={`min-h-[44px] px-2.5 rounded-xl border flex items-center justify-center gap-1.5 text-xs font-bold transition-colors ${
                      isSelected
                        ? "bg-emerald-700 border-emerald-700 text-white shadow-xs"
                        : "bg-white border-slate-200 text-slate-800 hover:border-emerald-300"
                    }`}
                  >
                    <TradeIllustrationSvg
                      trade={trade.iconTrade}
                      className="w-5 h-5 shrink-0"
                    />
                    <span className="truncate">{trade.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Voice Mic + Clean Empty Input */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-700">
                Masla Batayein ·{" "}
                <span className="font-urdu text-emerald-800">بولیں یا لکھیں</span>
              </p>
              <SpeakButton
                id="est-note-help"
                text="مائیک دبا کر اپنا مسئلہ بولیں یا نیچے لکھ کر بتائیں، جیسے دیوار پر پینٹ کروانا ہے یا پائپ لیک ہے۔"
                label="Explain how to describe the problem"
              />
            </div>

            <button
              type="button"
              onClick={handleToggleNoteMic}
              disabled={isTranscribingNote || isAnalyzing}
              className={`w-full min-h-[52px] rounded-xl px-4 py-2.5 flex items-center justify-center gap-2.5 font-bold text-sm transition-all active:scale-[0.98] ${
                isRecordingNote
                  ? "bg-red-600 hover:bg-red-700 text-white"
                  : isTranscribingNote
                    ? "bg-emerald-100 text-emerald-900 border border-emerald-300"
                    : "bg-emerald-50 hover:bg-emerald-100 text-emerald-950 border border-emerald-300"
              }`}
            >
              {isTranscribingNote ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin shrink-0" />
                  <span>Awaaz Samjhi Ja Rahi Hai...</span>
                </>
              ) : isRecordingNote ? (
                <>
                  <Square className="w-5 h-5 fill-current shrink-0" />
                  <span>Rokhein · {formatTimer(recordSeconds)}</span>
                </>
              ) : (
                <>
                  <Mic className="w-5 h-5 text-emerald-700 shrink-0" />
                  <span>Bol Kar Tafseel Batayein</span>
                </>
              )}
            </button>

            {noteError && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 flex items-center justify-between gap-2 text-red-900"
              >
                <p className="text-xs font-semibold">{noteError}</p>
                <SpeakButton
                  id="est-note-error"
                  text={noteError}
                  label="Listen to microphone error"
                  tone="red"
                />
              </div>
            )}

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={note}
                onChange={(e) => {
                  setNote(e.target.value);
                  if (!e.target.value.trim()) {
                    setNoteUrdu("");
                    setVoiceAudio(null);
                  }
                }}
                placeholder="Kaam ya masla likhein..."
                className="flex-1 min-h-[48px] rounded-xl border border-slate-200 focus:border-emerald-600 bg-slate-50/60 focus:bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400"
              />
              {note.trim() && (
                <>
                  <SpeakButton
                    id="est-captured-note"
                    text={noteUrdu || note}
                    label="Listen to problem description"
                    size="md"
                    tone="emerald"
                    language={currentLang}
                    skipTranslation={
                      Boolean(noteUrdu) && noteLanguage === currentLang
                    }
                  />
                  <button
                    type="button"
                    onClick={handleClearNote}
                    aria-label="Clear description"
                    className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-200 bg-white hover:bg-red-50 text-slate-500 hover:text-red-700 flex items-center justify-center shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>

            {noteUrdu && (
              <p
                className="font-urdu text-sm font-semibold text-emerald-900 bg-emerald-50/70 rounded-xl px-3 py-1.5"
                dir="rtl"
              >
                {noteUrdu}
              </p>
            )}
          </div>

          {/* Primary Analyze CTA + Compact Speaker */}
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              disabled={!canAnalyze || isAnalyzing}
              onClick={handleAnalyze}
              className="flex-1 min-h-[54px] rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-200 disabled:text-slate-500 text-white font-bold text-sm sm:text-base flex items-center justify-center gap-2 shadow-xs transition-colors whitespace-nowrap"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin shrink-0" />
                  <span>Andaza Lagaya Ja Raha Hai...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-5 h-5 shrink-0" />
                  <span>Rate Ka Andaza Lagayein</span>
                </>
              )}
            </button>
            <SpeakButton
              id="est-btn-analyze"
              text="تصویر لگانے یا مسئلہ بتانے کے بعد یہ بٹن دبائیں، آپ کو مزدوری، سامان کی قیمت اور متعلقہ کاریگر فوراً نظر آئیں گے۔"
              label="Explain Rate Ka Andaza Lagayein button"
              size="md"
              tone="emerald"
            />
          </div>
        </section>

        {/* Estimate Results & Matching Registered Workers */}
        {hasResultOrError && (
          <section className="lg:col-span-7 space-y-4">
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
                  id="est-error"
                  text={errorMsg}
                  label="Listen to error message"
                  tone="red"
                />
              </div>
            )}

            {estimate && (
              <div className="bg-white rounded-2xl border border-emerald-200 p-4 sm:p-5 space-y-4 shadow-xs">
                <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-emerald-700">
                      {estimate.detectedTrade} · {estimate.estimatedHours}
                    </p>
                    <h3 className="text-lg sm:text-xl font-bold text-slate-900 mt-0.5">
                      {estimate.jobTitle}
                    </h3>
                    <p
                      className="font-urdu text-base sm:text-lg font-semibold text-emerald-900"
                      dir="rtl"
                    >
                      {estimate.jobTitleUrdu}
                    </p>
                  </div>
                  <SpeakButton
                    id="est-result-title"
                    text={`${estimate.jobTitleUrdu}۔ ${estimate.urduAdvice}`}
                    label="Listen to rate estimate"
                    size="md"
                    tone="emerald"
                  />
                </div>

                {/* PKR Rates */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5">
                    <div className="flex items-center justify-between gap-1.5">
                      <p className="text-xs font-bold text-emerald-900">
                        Mazdoori
                      </p>
                      <SpeakButton
                        id="est-labor-rate"
                        text={`اس کام کی مزدوری اندازاً ${numberToUrduWords(estimate.estimatedLaborMin)} سے ${numberToUrduWords(estimate.estimatedLaborMax)} روپے ہے۔`}
                        label="Listen to labor rate"
                        tone="emerald"
                      />
                    </div>
                    <p className="tabular-pkr text-base sm:text-lg font-bold text-emerald-800 mt-1">
                      {formatPKR(estimate.estimatedLaborMin)} –{" "}
                      {formatPKR(estimate.estimatedLaborMax)}
                    </p>
                  </div>

                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
                    <div className="flex items-center justify-between gap-1.5">
                      <p className="text-xs font-bold text-slate-700">
                        Saman Kharch
                      </p>
                      <SpeakButton
                        id="est-material-rate"
                        text={`سامان کا اندازاً خرچ ${numberToUrduWords(estimate.estimatedMaterialMin)} سے ${numberToUrduWords(estimate.estimatedMaterialMax)} روپے ہے۔`}
                        label="Listen to material cost"
                      />
                    </div>
                    <p className="tabular-pkr text-base sm:text-lg font-bold text-slate-900 mt-1">
                      {formatPKR(estimate.estimatedMaterialMin)} –{" "}
                      {formatPKR(estimate.estimatedMaterialMax)}
                    </p>
                  </div>
                </div>

                {/* Materials List */}
                {estimate.materialsNeeded.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs sm:text-sm font-bold text-slate-900">
                        Zaroori Saman · ضروری سامان
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          void speakUrduAudio(
                            buildDukandarSpeechUrdu(
                              estimate.materialsNeeded,
                              estimate.jobTitleUrdu
                            ),
                            {
                              key: "est-dukandar-list",
                              enabled: true,
                              language: "urdu",
                              skipTranslation: true,
                            }
                          )
                        }
                        className={`min-h-[40px] px-3 rounded-xl font-bold text-xs flex items-center gap-1.5 border transition-colors whitespace-nowrap ${
                          speechState.activeKey === "est-dukandar-list" &&
                          speechState.status !== "idle"
                            ? "bg-emerald-700 border-emerald-700 text-white"
                            : "bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-950"
                        }`}
                      >
                        <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {speechState.activeKey === "est-dukandar-list" &&
                          speechState.status === "playing"
                            ? "Rokhein"
                            : "Dukandar Ko Sunayein"}
                        </span>
                        <Volume2 className="w-3.5 h-3.5 shrink-0" />
                      </button>
                    </div>
                    <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
                      {estimate.materialsNeeded.map((mat, idx) => (
                        <div
                          key={`${mat.item}-${idx}`}
                          className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-white"
                        >
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-semibold text-slate-900">
                              {mat.item}
                            </p>
                            <p
                              className="font-urdu text-xs text-slate-600"
                              dir="rtl"
                            >
                              {mat.itemUrdu}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="tabular-pkr text-xs sm:text-sm font-bold text-emerald-800">
                              {formatPKR(mat.approxCost)}
                            </span>
                            <SpeakButton
                              id={`est-mat-${idx}`}
                              text={`${mat.itemUrdu}، اندازاً ${numberToUrduWords(mat.approxCost)} روپے۔`}
                              label={`Listen to ${mat.item} cost`}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Advice */}
                <div className="rounded-xl bg-emerald-800 text-white p-3.5 flex items-start justify-between gap-3">
                  <p className="font-urdu text-sm sm:text-base leading-relaxed" dir="rtl">
                    {estimate.urduAdvice}
                  </p>
                  <SpeakButton
                    id="est-advice"
                    text={estimate.urduAdvice}
                    label="Listen to ustad advice"
                    tone="dark"
                    language={
                      estimate.responseLanguage ??
                      (currentLang === "auto"
                        ? getEffectiveSpeechLanguage()
                        : currentLang)
                    }
                    skipTranslation={
                      Boolean(estimate.responseLanguage) ||
                      currentLang === "urdu"
                    }
                  />
                </div>

                {/* Worker-only Actions */}
                {!isCustomerMode && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={handleAddToKhata}
                      disabled={addedFeedback}
                      className="min-h-[48px] px-3 rounded-xl border border-emerald-700 bg-white hover:bg-emerald-50 disabled:bg-emerald-100 text-emerald-900 font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                    >
                      {addedFeedback ? (
                        <>
                          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                          <span>Khata Mein Save Ho Gaya</span>
                        </>
                      ) : (
                        <>
                          <PlusCircle className="w-4 h-4 text-emerald-700 shrink-0" />
                          <span>Hisaab Kitaab Mein Daalein</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowEstimateCardModal(true)}
                      className="min-h-[48px] px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-xs transition-colors whitespace-nowrap"
                    >
                      <FileText className="w-4 h-4 shrink-0" />
                      <span>Gahak Ko Rate Parchi Bhejein</span>
                    </button>
                  </div>
                )}

                {/* Matching Registered Workers from Firebase Firestore */}
                {(() => {
                  const combinedWorkers =
                    directoryWorkers.length > 0
                      ? directoryWorkers
                      : liveQueriedWorkers;
                  const { targetTrade, workers, isFallbackTrade } =
                    matchRegisteredWorkers(
                      estimate,
                      selectedTrade,
                      note,
                      combinedWorkers,
                      ownProfile
                    );

                  return (
                    <div className="pt-4 border-t border-slate-200 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <h4 className="text-sm sm:text-base font-bold text-slate-900">
                            {isFallbackTrade
                              ? "Qareebi Dastiyab Karigar · دستیاب کاریگر"
                              : targetTrade
                                ? `Registered ${targetTrade} · متعلقہ کاریگر`
                                : "Registered Karigar · متعلقہ کاریگر"}
                          </h4>
                          <p className="text-xs text-slate-600">
                            {workers.length > 0
                              ? isFallbackTrade && targetTrade
                                ? `Abhi koi ${targetTrade} online nahi — top ${workers.length} dastiyab karigar`
                                : `${workers.length} registered karigar dastiyab`
                              : "Abhi koi registered karigar dastiyab nahi hai"}
                          </p>
                        </div>
                        <SpeakButton
                          id="est-nearby-workers-heading"
                          text="یہ آپ کے کام کے مطابق رجسٹرڈ کاریگر ہیں۔ آپ کام بھیجیں، چیٹ یا سیدھی کال کر سکتے ہیں۔"
                          label="Listen to matching workers section"
                          tone="emerald"
                        />
                      </div>

                      {workerActionNotice && (
                        <div
                          role="status"
                          className="rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-emerald-950"
                        >
                          <span>{workerActionNotice}</span>
                          <button
                            type="button"
                            onClick={() => setWorkerActionNotice(null)}
                            aria-label="Dismiss notice"
                            className="p-1 rounded-lg hover:bg-emerald-100 shrink-0"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      )}

                      {workers.length === 0 ? (
                        <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-center space-y-2.5">
                          <p
                            className="font-urdu text-sm text-emerald-900"
                            dir="rtl"
                          >
                            اس وقت کوئی رجسٹرڈ کاریگر دستیاب نہیں ہے۔ آپ نیا کام پوسٹ کر کے تمام کاریگروں کو بھیج سکتے ہیں۔
                          </p>
                          {onSwitchToMandi && (
                            <button
                              type="button"
                              onClick={onSwitchToMandi}
                              className="min-h-[44px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                            >
                              <Briefcase className="w-4 h-4 shrink-0" />
                              <span>Worker Dhoondo / Kaam Post Karein</span>
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {workers.map((worker) => {
                            const avail =
                              worker.availabilityStatus === "booked"
                                ? {
                                    dotColor: "bg-amber-500",
                                    label: "Booked",
                                    speech: "یہ کاریگر ابھی بُکڈ ہیں",
                                    badgeClass:
                                      "bg-amber-50 border-amber-300 text-amber-900",
                                  }
                                : worker.availabilityStatus === "offline"
                                  ? {
                                      dotColor: "bg-rose-500",
                                      label: "Offline",
                                      speech: "یہ کاریگر ابھی آف لائن ہیں",
                                      badgeClass:
                                        "bg-rose-50 border-rose-300 text-rose-900",
                                    }
                                  : {
                                      dotColor: "bg-emerald-500",
                                      label: "Online",
                                      speech: "یہ کاریگر ابھی فارغ ہیں",
                                      badgeClass:
                                        "bg-emerald-50 border-emerald-300 text-emerald-900",
                                    };

                            const profileSpeech = `${worker.nameUrdu}، ${worker.tradeUrdu}، ${avail.speech}۔ علاقہ ${worker.areaUrdu}۔ ${numberToUrduWords(worker.verifiedCount)} تصدیق شدہ کام مکمل کر چکے ہیں۔`;
                            const cleanPhone = (worker.phone || "").replace(
                              /[^0-9+]/g,
                              ""
                            );
                            const alreadySent = sentWorkerIds.includes(
                              worker.id
                            );

                            return (
                              <div
                                key={worker.id}
                                className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3"
                              >
                                <div className="flex items-center justify-between gap-2.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onOpenDirectoryWorkerProfile?.(
                                        worker.directoryProfile
                                      )
                                    }
                                    className="flex items-center gap-3 min-w-0 text-left flex-1 rounded-xl hover:bg-white/70 p-1 -m-1 transition-colors"
                                  >
                                    <div className="w-11 h-11 rounded-full border-2 border-emerald-400 bg-white flex items-center justify-center shrink-0 overflow-hidden">
                                      {worker.avatarUrl ? (
                                        <img
                                          src={worker.avatarUrl}
                                          alt={worker.name}
                                          className="w-full h-full object-cover"
                                        />
                                      ) : (
                                        <User className="w-5 h-5 text-emerald-700" />
                                      )}
                                    </div>
                                    <div className="min-w-0">
                                      <p className="text-sm font-bold text-slate-900 truncate">
                                        {worker.name}
                                      </p>
                                      <p className="text-xs font-semibold text-slate-600 flex items-center gap-1 truncate">
                                        <MapPin className="w-3 h-3 text-emerald-700 shrink-0" />
                                        <span className="truncate">
                                          {worker.liveAreaNote ||
                                            worker.areaLabel}
                                        </span>
                                      </p>
                                      <div className="flex flex-wrap items-center gap-2 mt-1">
                                        <span
                                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-bold ${avail.badgeClass}`}
                                        >
                                          <span
                                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${avail.dotColor}`}
                                          />
                                          <span>{avail.label}</span>
                                        </span>
                                        <span className="text-[11px] font-bold text-emerald-800 inline-flex items-center gap-1">
                                          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                                          <span>
                                            {worker.trade} ·{" "}
                                            {worker.verifiedCount} Kaam
                                          </span>
                                        </span>
                                      </div>
                                    </div>
                                  </button>

                                  <SpeakButton
                                    id={`est-worker-speak-${worker.id}`}
                                    text={profileSpeech}
                                    label={`Listen to ${worker.name} profile`}
                                    tone="emerald"
                                  />
                                </div>

                                <div className="grid grid-cols-3 gap-2">
                                  {onPostJob && (
                                    <button
                                      type="button"
                                      disabled={alreadySent}
                                      onClick={() => openSendJobModal(worker)}
                                      className={`min-h-[44px] px-2 rounded-xl font-bold text-xs flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
                                        alreadySent
                                          ? "bg-emerald-100 border border-emerald-300 text-emerald-900"
                                          : "bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-950"
                                      }`}
                                    >
                                      <Briefcase className="w-3.5 h-3.5 shrink-0" />
                                      <span>
                                        {alreadySent
                                          ? "Bhej Diya"
                                          : "Kaam Bhejein"}
                                      </span>
                                    </button>
                                  )}

                                  {onOpenChat && worker.userId && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onOpenChat({
                                          userId: worker.userId!,
                                          name: worker.name,
                                          nameUrdu: worker.nameUrdu,
                                          phone: worker.phone,
                                          avatarUrl: worker.avatarUrl,
                                          role: "worker",
                                          availabilityStatus:
                                            worker.availabilityStatus,
                                          subtitle: `${worker.trade} · ${
                                            worker.liveAreaNote ||
                                            worker.areaLabel
                                          }`,
                                          jobTitle: estimate.jobTitle,
                                        })
                                      }
                                      className="min-h-[44px] px-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
                                    >
                                      <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                                      <span>Chat</span>
                                    </button>
                                  )}

                                  {cleanPhone ? (
                                    <a
                                      href={`tel:${cleanPhone}`}
                                      className="min-h-[44px] px-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
                                    >
                                      <Phone className="w-3.5 h-3.5 shrink-0" />
                                      <span>Call</span>
                                    </a>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setWorkerActionNotice(
                                          `${worker.name} ka phone number darj nahi hai — Chat (💬) ya Kaam Bhejein istemal karein.`
                                        )
                                      }
                                      className="min-h-[44px] px-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-xs flex items-center justify-center gap-1 whitespace-nowrap transition-colors"
                                    >
                                      <Phone className="w-3.5 h-3.5 shrink-0" />
                                      <span>Call</span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}
          </section>
        )}
      </div>

      {/* WhatsApp Rate Parchi PNG Modal */}
      <EstimateCardModal
        isOpen={showEstimateCardModal}
        estimate={estimate}
        problemPhotoUrl={previewUrl}
        spokenNote={note}
        workerProfile={ownProfile}
        voiceEnabled={voiceEnabled}
        onClose={() => setShowEstimateCardModal(false)}
      />

      {/* Direct Kaam Bhejein Modal for Matched Registered Worker */}
      {sendJobWorker && estimate && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setSendJobWorker(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                  {sendJobWorker.name} Ko Kaam Bhejein
                </h3>
                <p className="text-xs font-semibold text-emerald-800">
                  {sendJobWorker.trade} · {sendJobWorker.areaLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSendJobWorker(null)}
                aria-label="Close send job modal"
                className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-100 flex items-center justify-center text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleConfirmSendJob(e)}
              className="space-y-3"
            >
              <input
                type="text"
                required
                value={sendJobTitle}
                onChange={(e) => setSendJobTitle(e.target.value)}
                placeholder="Kaam ka naam"
                className="w-full min-h-[46px] rounded-xl border border-slate-200 focus:border-emerald-700 px-3.5 text-sm"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={sendJobArea}
                  onChange={(e) => setSendJobArea(e.target.value)}
                  placeholder="Aap ka Ilaqa"
                  className="w-full min-h-[46px] rounded-xl border border-slate-200 focus:border-emerald-700 px-3.5 text-sm"
                />
                <input
                  type="number"
                  required
                  min={300}
                  value={sendJobPay}
                  onChange={(e) => setSendJobPay(e.target.value)}
                  placeholder="Mazdoori PKR"
                  className="w-full min-h-[46px] rounded-xl border border-slate-200 focus:border-emerald-700 px-3.5 text-sm"
                />
              </div>

              {sendJobError && (
                <p className="text-xs font-semibold text-rose-700">
                  {sendJobError}
                </p>
              )}

              <button
                type="submit"
                disabled={isSendingJob}
                className="w-full min-h-[48px] rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-400 text-white font-bold text-sm flex items-center justify-center gap-2"
              >
                {isSendingJob ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Bhej Raha Hai...</span>
                  </>
                ) : (
                  <span>
                    Kaam Bhejein · {formatPKR(Number(sendJobPay) || 2000)}
                  </span>
                )}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
