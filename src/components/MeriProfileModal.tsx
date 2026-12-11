import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Award,
  Briefcase,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Image as ImageIcon,
  Keyboard,
  Loader2,
  LogOut,
  MapPin,
  MessageCircle,
  Mic,
  Pencil,
  Phone,
  Send,
  ShieldCheck,
  Square,
  Star,
  Trash2,
  User,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type {
  AppLanguage,
  CompletedJobRecord,
  CustomerReview,
  KarigarProfile,
  KhataEntry,
  UserRole,
  VerificationMethod,
  VerifiedWorkItem,
} from "../types";
import { resizeSquareAvatar } from "../utils/image";
import {
  applyDetectedSpeechLanguage,
  getAppLanguage,
  numberToUrduWords,
  speakUrduAudio,
} from "../utils/speech";
import { SpeakButton } from "./SpeakButton";
import { VerifyWorkModal } from "./VerifyWorkModal";

interface MeriProfileModalProps {
  isOpen: boolean;
  profile: KarigarProfile;
  isOwnProfile: boolean;
  userRole?: UserRole;
  accountIdentifier?: string;
  khataEntries: KhataEntry[];
  completedJobs?: CompletedJobRecord[];
  voiceEnabled: boolean;
  onToggleVoice?: () => void;
  onUpdateOwnProfile: (updated: KarigarProfile) => void;
  onVerifyEntry: (
    entryId: string,
    method: VerificationMethod,
    note?: string
  ) => void;
  onSaveReview?: (entryId: string, review: CustomerReview) => void;
  onLogout?: () => void;
  onClose: () => void;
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

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

const QUICK_CUSTOMER_REVIEWS = [
  {
    text: "Bohat acha aur safai se kaam kiya",
    textUrdu: "بہت اچھا اور صفائی سے کام کیا",
    rating: 5,
  },
  {
    text: "Waqt par aaye aur behtareen kaam kiya",
    textUrdu: "وقت پر آئے اور بہترین کام کیا",
    rating: 5,
  },
  {
    text: "Imandar aur tajurbakar karigar hain",
    textUrdu: "ایماندار اور تجربہ کار کاریگر ہیں",
    rating: 5,
  },
];

function formatExperienceSummary(customerName: string, title: string): string {
  const cust = customerName.trim();
  const work = title.trim();
  if (!cust) return work;
  const lower = work.toLowerCase();
  const hasVerb =
    /\b(kiya|lagaya|lagayi|banaya|setup|fitting|winding|repair|plaster|paint)\b/.test(
      lower
    );
  return hasVerb ? `${cust} ke ghar ${work}` : `${cust} ke ghar ${work} kiya`;
}

function formatHistoryDate(iso?: string): string {
  if (!iso) return "Aaj";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "Aaj";
  return parsed.toLocaleDateString("en-PK", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function renderProfileCardCanvasBlob(
  profile: KarigarProfile,
  historyItems: VerifiedWorkItem[],
  completedCount: number
): Promise<Blob | null> {
  if (typeof document !== "undefined" && "fonts" in document) {
    try {
      await document.fonts.ready;
    } catch {
      // proceed
    }
  }

  const avatarImg = profile.avatarUrl
    ? await loadImageElement(profile.avatarUrl)
    : null;

  return new Promise((resolve) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1420;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      resolve(null);
      return;
    }

    ctx.fillStyle = "#ECFDF5";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const cardX = 48;
    const cardY = 48;
    const cardW = canvas.width - 96;
    const cardH = canvas.height - 96;

    ctx.fillStyle = "#FFFFFF";
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 36);
    ctx.fill();
    ctx.strokeStyle = "#A7F3D0";
    ctx.lineWidth = 4;
    ctx.stroke();

    // Emerald Header
    ctx.save();
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 36);
    ctx.clip();

    const grad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + 260);
    grad.addColorStop(0, "#047857");
    grad.addColorStop(1, "#064E3B");
    ctx.fillStyle = grad;
    ctx.fillRect(cardX, cardY, cardW, 260);

    // Verified Green Checkmark Badge
    const badgeX = cardX + cardW - 104;
    const badgeY = cardY + 104;
    ctx.fillStyle = "#10B981";
    ctx.beginPath();
    ctx.arc(badgeX, badgeY, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 5;
    ctx.stroke();

    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(badgeX - 18, badgeY + 2);
    ctx.lineTo(badgeX - 4, badgeY + 16);
    ctx.lineTo(badgeX + 20, badgeY - 14);
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "#FFFFFF";
    ctx.font = '700 44px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText("Meri Awaaz — Karigar Card", cardX + 52, cardY + 92);

    ctx.fillStyle = "#D1FAE5";
    ctx.font = '600 30px "Noto Sans Arabic", system-ui, sans-serif';
    ctx.fillText("میری آواز — تصدیق شدہ کاریگر کارڈ", cardX + 52, cardY + 148);

    const reviewedOnCard = historyItems.filter((item) => Boolean(item.customerReview));
    const avgOnCard =
      reviewedOnCard.length > 0
        ? (
            reviewedOnCard.reduce(
              (sum, item) => sum + (item.customerReview?.rating ?? 0),
              0
            ) / reviewedOnCard.length
          ).toFixed(1)
        : null;

    ctx.fillStyle = "#A7F3D0";
    ctx.font = '600 24px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      avgOnCard
        ? `★ ${avgOnCard}/5 (${reviewedOnCard.length} Reviews) · ${historyItems.length} Completed Jobs · ${completedCount} Verified ✓`
        : `✓ ${historyItems.length} Completed Jobs · ${completedCount} Tasdeeq Shuda`,
      cardX + 52,
      cardY + 208
    );

    ctx.restore();

    // Circular Worker Avatar + Name & Trade Hero
    const avatarCenterX = cardX + 126;
    const avatarCenterY = cardY + 370;
    const avatarRadius = 74;

    ctx.save();
    ctx.beginPath();
    ctx.arc(avatarCenterX, avatarCenterY, avatarRadius, 0, Math.PI * 2);
    ctx.fillStyle = "#ECFDF5";
    ctx.fill();
    ctx.clip();

    if (avatarImg) {
      ctx.drawImage(
        avatarImg,
        avatarCenterX - avatarRadius,
        avatarCenterY - avatarRadius,
        avatarRadius * 2,
        avatarRadius * 2
      );
    } else {
      // Clean default worker avatar silhouette
      ctx.fillStyle = "#047857";
      ctx.beginPath();
      ctx.arc(avatarCenterX, avatarCenterY - 16, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(avatarCenterX, avatarCenterY + 52, 44, Math.PI, 0);
      ctx.fill();
    }
    ctx.restore();

    ctx.strokeStyle = "#047857";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(avatarCenterX, avatarCenterY, avatarRadius, 0, Math.PI * 2);
    ctx.stroke();

    const textStartX = cardX + 228;
    const nameY = cardY + 354;
    ctx.textAlign = "left";
    ctx.fillStyle = "#0F172A";
    ctx.font = '700 46px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(profile.name, textStartX, nameY);

    if (profile.nameUrdu) {
      ctx.textAlign = "right";
      ctx.fillStyle = "#065F46";
      ctx.font = '700 38px "Noto Sans Arabic", system-ui, sans-serif';
      ctx.fillText(profile.nameUrdu, cardX + cardW - 52, nameY - 2);
    }

    ctx.textAlign = "left";
    ctx.fillStyle = "#047857";
    ctx.font = '700 30px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      `${profile.trade} · ${profile.experience}`,
      textStartX,
      nameY + 54
    );

    if (profile.tradeUrdu) {
      ctx.textAlign = "right";
      ctx.fillStyle = "#334155";
      ctx.font = '600 28px "Noto Sans Arabic", system-ui, sans-serif';
      ctx.fillText(
        `${profile.tradeUrdu} · ${profile.experienceUrdu}`,
        cardX + cardW - 52,
        nameY + 54
      );
    }

    // Area & Phone Box
    const infoY = nameY + 116;
    const boxW = cardW - 104;
    ctx.fillStyle = "#F8FAFC";
    drawRoundedRect(ctx, cardX + 52, infoY, boxW, 210, 24);
    ctx.fill();
    ctx.strokeStyle = "#CBD5E1";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "#64748B";
    ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText("ILAQA / SHEHAR · علاقہ", cardX + 84, infoY + 48);

    ctx.fillStyle = "#0F172A";
    ctx.font = '700 32px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(profile.areaCity, cardX + 84, infoY + 92);

    ctx.strokeStyle = "#E2E8F0";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cardX + 84, infoY + 116);
    ctx.lineTo(cardX + cardW - 84, infoY + 116);
    ctx.stroke();

    ctx.fillStyle = "#065F46";
    ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText("RABTA · فون یا ای میل", cardX + 84, infoY + 154);

    const cardContact =
      profile.phone || profile.email || "Rabta ke liye message karein";
    ctx.fillStyle = "#047857";
    ctx.font =
      cardContact.length > 18
        ? '700 28px "JetBrains Mono", monospace'
        : '700 38px "JetBrains Mono", monospace';
    ctx.fillText(cardContact, cardX + 84, infoY + 194);

    // Experience Portfolio Box (Zero financial amounts)
    const histY = infoY + 246;
    ctx.textAlign = "left";
    ctx.fillStyle = "#0F172A";
    ctx.font = '700 28px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText("Experience · تجربہ", cardX + 52, histY);

    ctx.textAlign = "right";
    ctx.fillStyle = "#047857";
    ctx.font = '700 24px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      `${historyItems.length} Kaam · ${completedCount} Tasdeeq Shuda ✓`,
      cardX + cardW - 52,
      histY
    );

    const items = historyItems.slice(0, 3);
    if (items.length === 0) {
      ctx.fillStyle = "#ECFDF5";
      drawRoundedRect(ctx, cardX + 52, histY + 26, boxW, 110, 20);
      ctx.fill();
      ctx.textAlign = "center";
      ctx.fillStyle = "#065F46";
      ctx.font = '600 26px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText("Verified Meri Awaaz Karigar", canvas.width / 2, histY + 90);
    } else {
      items.forEach((item, idx) => {
        const rowY = histY + 28 + idx * 96;
        const isItemVerified = Boolean(item.verified);
        ctx.fillStyle = isItemVerified ? "#ECFDF5" : "#FFFBEB";
        drawRoundedRect(ctx, cardX + 52, rowY, boxW, 80, 18);
        ctx.fill();
        ctx.strokeStyle = isItemVerified ? "#34D399" : "#FCD34D";
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.textAlign = "left";
        ctx.fillStyle = isItemVerified ? "#065F46" : "#92400E";
        ctx.font = '700 23px "Plus Jakarta Sans", system-ui, sans-serif';
        const prefix = isItemVerified ? "✓" : "•";
        const workSummary = formatExperienceSummary(item.customerName, item.title);
        const lineText = `${prefix} ${workSummary}`;
        ctx.fillText(
          lineText.length > 46 ? `${lineText.slice(0, 46)}...` : lineText,
          cardX + 74,
          rowY + 48
        );

        ctx.textAlign = "right";
        ctx.fillStyle = item.customerReview ? "#B45309" : "#047857";
        ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
        const rightBadge = item.customerReview
          ? `★ ${item.customerReview.rating}/5`
          : isItemVerified
            ? "Verified ✓"
            : formatHistoryDate(item.createdAt);
        ctx.fillText(rightBadge, cardX + cardW - 74, rowY + 48);
      });
    }

    // Footer
    ctx.textAlign = "center";
    ctx.fillStyle = "#64748B";
    ctx.font = '600 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      "Meri Awaaz — Mehnat-Kashon ka Digital Saathi · محنت کشوں کا ڈیجیٹل ساتھی",
      canvas.width / 2,
      cardY + cardH - 42
    );

    canvas.toBlob((blob) => resolve(blob), "image/png");
  });
}

function triggerFileDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function MeriProfileModal({
  isOpen,
  profile,
  isOwnProfile,
  userRole = "worker",
  accountIdentifier,
  khataEntries,
  completedJobs = [],
  voiceEnabled,
  onToggleVoice,
  onUpdateOwnProfile,
  onVerifyEntry,
  onSaveReview,
  onLogout,
  onClose,
}: MeriProfileModalProps) {
  const isCustomerOwn = isOwnProfile && userRole === "customer";
  const contactDisplay =
    profile.phone || profile.email || accountIdentifier || "";
  const hasName = Boolean(
    profile.name?.trim() && profile.name.trim() !== "Ustad Karigar"
  );
  const hasTrade = Boolean(
    profile.trade?.trim() && profile.trade.trim() !== "Karigar"
  );
  const hasArea = Boolean(
    profile.areaCity?.trim() && profile.areaCity.trim() !== "Pakistan"
  );
  const hasContact = Boolean(contactDisplay.trim());
  const isProfileComplete = hasName && hasTrade && hasArea && hasContact;

  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const [showEditor, setShowEditor] = useState<boolean>(
    () => isOwnProfile && !isProfileComplete
  );
  const [showTextInput, setShowTextInput] = useState(false);
  const [introText, setIntroText] = useState("");
  const [editName, setEditName] = useState(hasName ? profile.name : "");
  const [editTrade, setEditTrade] = useState(hasTrade ? profile.trade : "");
  const [editArea, setEditArea] = useState(hasArea ? profile.areaCity : "");
  const [editExp, setEditExp] = useState(profile.experience || "Tajurbakar");
  const [editPhone, setEditPhone] = useState(profile.phone || "");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [isSharingCard, setIsSharingCard] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [shareToast, setShareToast] = useState<{
    urdu: string;
    roman: string;
  } | null>(null);
  const [verifyTarget, setVerifyTarget] = useState<VerifiedWorkItem | null>(null);
  const [showPhotoOptions, setShowPhotoOptions] = useState(false);
  const [isUpdatingPhoto, setIsUpdatingPhoto] = useState(false);

  // Customer Review Composer State
  const [reviewTargetId, setReviewTargetId] = useState<string | null>(null);
  const [reviewRating, setReviewRating] = useState<number>(5);
  const [reviewText, setReviewText] = useState<string>("");
  const [reviewTextUrdu, setReviewTextUrdu] = useState<string>("");
  const [isRecordingReview, setIsRecordingReview] = useState(false);
  const [isProcessingReview, setIsProcessingReview] = useState(false);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);

  const reviewRecorderRef = useRef<MediaRecorder | null>(null);
  const reviewChunksRef = useRef<BlobPart[]>([]);
  const reviewStreamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (reviewStreamRef.current) {
        reviewStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  if (!isOpen) return null;

  const khataIds = new Set(khataEntries.map((entry) => entry.id));
  const khataSourceJobIds = new Set(
    khataEntries.map((entry) => entry.sourceJobId).filter(Boolean)
  );
  const uniqueCompletedJobs = completedJobs.filter(
    (job) => !khataIds.has(job.id) && !khataSourceJobIds.has(job.jobId)
  );

  // Auto-sync ALL entries from Hisaab Kitaab + completed jobs strictly for Experience & Reviews (ZERO financial amounts)
  const syncedFromKhata: VerifiedWorkItem[] = khataEntries.map((entry) => ({
    id: entry.id,
    title: entry.workDescription,
    titleUrdu: entry.workDescriptionUrdu,
    customerName: entry.customerName,
    customerNameUrdu: entry.customerNameUrdu,
    amount: 0,
    createdAt: entry.createdAt,
    verified: Boolean(entry.verified),
    verificationMethod: entry.verificationMethod,
    verifiedAt: entry.verifiedAt,
    verificationNote: entry.verificationNote,
    customerReview: entry.customerReview,
  }));

  const syncedFromCompleted: VerifiedWorkItem[] = uniqueCompletedJobs.map((job) => ({
    id: job.id,
    title: job.title,
    titleUrdu: job.titleUrdu,
    customerName: job.customerName,
    customerNameUrdu: job.customerNameUrdu,
    amount: 0,
    createdAt: job.completedAt,
    verified: Boolean(job.verified),
    verifiedAt: job.completedAt,
    customerReview: job.customerReview,
  }));

  const ownMergedWork: VerifiedWorkItem[] = [
    ...syncedFromCompleted,
    ...syncedFromKhata,
  ].sort((a, b) => {
    const ta = a.createdAt ? Date.parse(a.createdAt) : 0;
    const tb = b.createdAt ? Date.parse(b.createdAt) : 0;
    return tb - ta;
  });

  const canCustomerRate = !isOwnProfile && userRole === "customer" && Boolean(onSaveReview);
  const workHistory: VerifiedWorkItem[] = isOwnProfile
    ? ownMergedWork
    : profile.sampleHistory || [];

  const totalKaamCount = isOwnProfile
    ? ownMergedWork.length
    : Math.max(profile.verifiedJobsCount ?? 0, workHistory.length);

  const verifiedCount = isOwnProfile
    ? ownMergedWork.filter((item) => item.verified).length
    : (profile.verifiedJobsCount ??
        workHistory.filter((item) => item.verified).length);

  const reviewedItems = workHistory.filter((item) => Boolean(item.customerReview));
  const avgCustomerRating =
    reviewedItems.length > 0
      ? reviewedItems.reduce(
          (sum, item) => sum + (item.customerReview?.rating ?? 0),
          0
        ) / reviewedItems.length
      : 0;
  const avgRatingDisplay = avgCustomerRating.toFixed(1);
  const filledStarCount =
    reviewedItems.length > 0 ? Math.round(avgCustomerRating) : 0;

  const fullProfileUrduSpeech =
    reviewedItems.length > 0
      ? `یہ ${profile.nameUrdu} کا کاریگر پروفائل ہے۔ ہنر: ${profile.tradeUrdu}، علاقہ: ${profile.areaCityUrdu}، تجربہ: ${profile.experienceUrdu}۔ گاہکوں کی اوسط ریٹنگ پانچ میں سے ${avgRatingDisplay} ستارے ہے اور کل ${numberToUrduWords(totalKaamCount)} کام مکمل ہو چکے ہیں۔`
      : `یہ ${profile.nameUrdu} کا کاریگر پروفائل ہے۔ ہنر: ${profile.tradeUrdu}، علاقہ: ${profile.areaCityUrdu}، تجربہ: ${profile.experienceUrdu}۔ کل ${numberToUrduWords(totalKaamCount)} کام درج ہیں، جن میں سے ${numberToUrduWords(verifiedCount)} تصدیق شدہ ہیں۔`;

  const submitVoiceProfile = async (payload: {
    text?: string;
    audioBase64?: string;
    mimeType?: string;
  }) => {
    setIsProcessing(true);
    setErrorMsg(null);
    setStatusBanner(null);

    try {
      const res = await fetch("/api/profile/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload,
          preferredLanguage: getAppLanguage(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.urduError || data.error || "Profile update failed");
      }

      if (data.detectedLanguage) {
        applyDetectedSpeechLanguage(data.detectedLanguage);
      }

      const updated: KarigarProfile = {
        ...profile,
        name: data.name,
        nameUrdu: data.nameUrdu,
        trade: data.trade,
        tradeUrdu: data.tradeUrdu,
        areaCity: data.areaCity,
        areaCityUrdu: data.areaCityUrdu,
        experience: data.experience,
        experienceUrdu: data.experienceUrdu,
        phone: data.phone || profile.phone,
        email: data.email || profile.email,
      };

      onUpdateOwnProfile(updated);
      setEditName(updated.name);
      setEditTrade(updated.trade);
      setEditArea(updated.areaCity);
      setEditExp(updated.experience);
      setEditPhone(updated.phone);
      setIntroText("");
      setShowTextInput(false);
      setShowEditor(false);
      setStatusBanner(data.spokenConfirmation);
      void speakUrduAudio(data.urduConfirmation, {
        key: `profile-updated-${Date.now()}`,
        enabled: voiceEnabled,
        language: data.responseLanguage as AppLanguage | undefined,
        skipTranslation: true,
        onError: (msg) => setErrorMsg(msg),
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Profile samajhne mein masla aaya. Dobara bolein."
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handleManualFieldSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editName.trim() || !editTrade.trim() || !editArea.trim()) {
      setErrorMsg("Naam, Hunar aur Shehar/Ilaqa likhna zaroori hai.");
      return;
    }

    const nextName = editName.trim();
    const nextTrade = editTrade.trim();
    const nextArea = editArea.trim();
    const nextExp = editExp.trim() || "Tajurbakar";

    const updated: KarigarProfile = {
      ...profile,
      name: nextName,
      nameUrdu: nextName === profile.name && profile.nameUrdu ? profile.nameUrdu : nextName,
      trade: nextTrade,
      tradeUrdu: nextTrade === profile.trade && profile.tradeUrdu ? profile.tradeUrdu : nextTrade,
      areaCity: nextArea,
      areaCityUrdu:
        nextArea === profile.areaCity && profile.areaCityUrdu ? profile.areaCityUrdu : nextArea,
      experience: nextExp,
      experienceUrdu:
        nextExp === profile.experience && profile.experienceUrdu
          ? profile.experienceUrdu
          : editExp.trim() || "تجربہ کار",
      phone: editPhone.trim() || profile.phone,
    };

    onUpdateOwnProfile(updated);
    setErrorMsg(null);
    setShowEditor(false);
    setStatusBanner(
      `${updated.name} (${updated.trade}, ${updated.areaCity}) — Profile mehfooz ho gaya!`
    );
    void speakUrduAudio("آپ کا پروفائل کامیابی سے محفوظ ہو گیا ہے۔", {
      key: `profile-manual-save-${Date.now()}`,
      enabled: voiceEnabled,
    });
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
        "Microphone is browser mein dastiyab nahi. 'Likh Kar Daalein' dabayein."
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
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;

        const mimeType = recorder.mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: mimeType });
        if (blob.size < 400) {
          setErrorMsg("Awaaz bohat choti thi. Kam az kam 2 second bolein.");
          return;
        }
        const cleanMime = mimeType.split(";")[0] || "audio/webm";
        const base64 = await blobToBase64(blob);
        await submitVoiceProfile({ audioBase64: base64, mimeType: cleanMime });
      };

      recorder.start();
      setIsRecording(true);
      setRecordSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordSeconds((prev) => prev + 1);
      }, 1000);
    } catch {
      setErrorMsg(
        "Mic ki ijazat nahi mili. 'Likh Kar Daalein' button se profile banayein."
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
    if (isRecording) stopRecording();
    else startRecording();
  };

  const openReviewComposer = (item: VerifiedWorkItem) => {
    setErrorMsg(null);
    if (reviewTargetId === item.id) {
      setReviewTargetId(null);
      return;
    }
    setReviewTargetId(item.id);
    setReviewRating(item.customerReview?.rating ?? 5);
    setReviewText(item.customerReview?.text ?? "");
    setReviewTextUrdu(item.customerReview?.textUrdu ?? "");
  };

  const handleSaveManualReview = (item: VerifiedWorkItem) => {
    if (!onSaveReview) return;
    const cleanText = reviewText.trim() || "Bohat acha aur safai se kaam kiya";
    const cleanUrdu =
      reviewTextUrdu.trim() ||
      (cleanText === "Bohat acha aur safai se kaam kiya"
        ? "بہت اچھا اور صفائی سے کام کیا"
        : cleanText);
    const review: CustomerReview = {
      rating: Math.min(5, Math.max(1, reviewRating)),
      text: cleanText,
      textUrdu: cleanUrdu,
      createdAt: new Date().toISOString(),
    };
    onSaveReview(item.id, review);
    setReviewTargetId(null);
    setStatusBanner(`Customer Review Saved (${review.rating}/5 ★) — ${item.customerName}`);
    void speakUrduAudio("گاہک کی رائے محفوظ ہو گئی ہے، شکریہ۔", {
      key: `review-saved-${item.id}-${Date.now()}`,
      enabled: voiceEnabled,
    });
  };

  const submitVoiceReview = async (
    item: VerifiedWorkItem,
    audioBase64: string,
    mimeType: string
  ) => {
    if (!onSaveReview) return;
    setIsProcessingReview(true);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/review/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          audioBase64,
          mimeType,
          ratingHint: reviewRating,
          customerName: item.customerName,
          workDescription: item.title,
          preferredLanguage: getAppLanguage(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.urduError || data.error || "Review samajhne mein masla aaya.");
      }

      if (data.detectedLanguage) {
        applyDetectedSpeechLanguage(data.detectedLanguage);
      }

      const review: CustomerReview = {
        rating: Math.min(5, Math.max(1, Math.round(Number(data.rating) || reviewRating || 5))),
        text: data.reviewText || "Bohat acha aur safai se kaam kiya",
        textUrdu: data.reviewTextUrdu || "بہت اچھا اور صفائی سے کام کیا",
        createdAt: new Date().toISOString(),
      };
      onSaveReview(item.id, review);
      setReviewTargetId(null);
      setStatusBanner(`Customer Review Saved (${review.rating}/5 ★) — ${item.customerName}`);
      void speakUrduAudio(data.urduConfirmation || "گاہک کی رائے محفوظ ہو گئی ہے، شکریہ۔", {
        key: `review-voice-${item.id}-${Date.now()}`,
        enabled: voiceEnabled,
        language: data.responseLanguage as AppLanguage | undefined,
        skipTranslation: Boolean(data.urduConfirmation),
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gahak ki raaye mehfooz nahi ho saki."
      );
    } finally {
      setIsProcessingReview(false);
    }
  };

  const startReviewRecording = async (item: VerifiedWorkItem) => {
    setErrorMsg(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setErrorMsg("Microphone dastiyab nahi hai. Neeche likh kar ya chunn kar save karein.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      reviewStreamRef.current = stream;
      reviewChunksRef.current = [];

      const preferredTypes = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg",
      ];
      const supportedMime =
        preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || "";
      const recorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);

      reviewRecorderRef.current = recorder;
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          reviewChunksRef.current.push(ev.data);
        }
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        reviewStreamRef.current = null;
        const mimeType = recorder.mimeType || "audio/webm";
        const blob = new Blob(reviewChunksRef.current, { type: mimeType });
        if (blob.size < 400) {
          setErrorMsg("Awaaz bohat choti thi. Kam az kam 2 second bolein.");
          return;
        }
        const cleanMime = mimeType.split(";")[0] || "audio/webm";
        const base64 = await blobToBase64(blob);
        await submitVoiceReview(item, base64, cleanMime);
      };

      recorder.start();
      setIsRecordingReview(true);
    } catch {
      setErrorMsg("Mic ki ijazat nahi mili. Neeche likh kar save karein.");
    }
  };

  const stopReviewRecording = () => {
    if (reviewRecorderRef.current && reviewRecorderRef.current.state !== "inactive") {
      reviewRecorderRef.current.stop();
    }
    setIsRecordingReview(false);
  };

  const handleShareProfileCard = async () => {
    if (isSharingCard) return;
    setIsSharingCard(true);
    setShareToast(null);

    try {
      const blob = await renderProfileCardCanvasBlob(
        profile,
        workHistory,
        verifiedCount
      );
      if (!blob) throw new Error("Card image could not be created.");

      const file = new File([blob], "karigar-card.png", { type: "image/png" });
      const shareContact = profile.phone || profile.email || accountIdentifier || "";
      const ratingShareLine =
        reviewedItems.length > 0
          ? `\nCustomer Rating: ★ ${avgRatingDisplay}/5 (${reviewedItems.length} Reviews)`
          : "";
      const shareText = `*Meri Awaaz — Karigar Profile*\nNaam: ${profile.name}\nHunar: ${profile.trade} (${profile.experience})\nIlaqa: ${profile.areaCity}\nRabta: ${shareContact}${ratingShareLine}\nCompleted Jobs: ${totalKaamCount} (${verifiedCount} Verified ✓)`;

      if (
        typeof navigator !== "undefined" &&
        typeof navigator.canShare === "function" &&
        typeof navigator.share === "function" &&
        navigator.canShare({ files: [file] })
      ) {
        try {
          await navigator.share({
            files: [file],
            title: `${profile.name} — Meri Awaaz Karigar Card`,
            text: shareText,
          });
          setShareToast({
            urdu: "پروفائل کارڈ واٹس ایپ کے لیے شیئر کر دیا گیا ہے۔",
            roman: "Profile card share sheet par bhej diya gaya hai!",
          });
          return;
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") {
            return;
          }
        }
      }

      triggerFileDownload(blob, "karigar-card.png");

      let copiedToClipboard = false;
      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof navigator.clipboard.write === "function" &&
        typeof ClipboardItem !== "undefined"
      ) {
        try {
          await navigator.clipboard.write([
            new ClipboardItem({ "image/png": blob }),
          ]);
          copiedToClipboard = true;
        } catch {
          copiedToClipboard = false;
        }
      }

      const urduToast = copiedToClipboard
        ? "پروفائل کارڈ کی تصویر کاپی اور ڈاؤن لوڈ ہو گئی ہے، واٹس ایپ پر پیسٹ کر دیں"
        : "پروفائل کارڈ کی تصویر ڈاؤن لوڈ ہو گئی ہے، واٹس ایپ پر بھیج دیں";

      setShareToast({
        urdu: urduToast,
        roman: copiedToClipboard
          ? "karigar-card.png download aur copy ho gayi — WhatsApp par paste kar dein!"
          : "karigar-card.png download ho gayi — WhatsApp par attach kar ke bhej dein!",
      });

      void speakUrduAudio(urduToast, {
        key: `profile-share-${profile.id}`,
        enabled: voiceEnabled,
      });
    } finally {
      setIsSharingCard(false);
    }
  };

  const handleDownloadCardOnly = async () => {
    const blob = await renderProfileCardCanvasBlob(
      profile,
      workHistory,
      verifiedCount
    );
    if (!blob) return;
    triggerFileDownload(blob, "karigar-card.png");
    setDownloaded(true);
    setTimeout(() => setDownloaded(false), 2400);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-emerald-100 overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle */}
        <div className="sm:hidden pt-3 pb-1 flex justify-center">
          <div className="w-12 h-1.5 rounded-full bg-slate-300" />
        </div>

        {/* Emerald Header */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-emerald-800 text-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-full bg-emerald-600 border-2 border-white flex items-center justify-center shrink-0 overflow-hidden">
              {profile.avatarUrl ? (
                <img
                  src={profile.avatarUrl}
                  alt={profile.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <User className="w-5 h-5 text-white" />
              )}
            </div>
            <div className="min-w-0">
              <h2 id="profile-modal-title" className="text-lg font-bold truncate">
                {isOwnProfile ? "Meri Profile" : `${profile.name} · Profile`}
              </h2>
              <p className="font-urdu text-sm text-emerald-100">
                {isOwnProfile
                  ? accountIdentifier
                    ? `میری پروفائل · ${accountIdentifier}`
                    : "میری ڈیجیٹل پروفائل"
                  : "کاریگر کا تصدیق شدہ پروفائل"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <SpeakButton
              id={`profile-header-${profile.id}`}
              text={fullProfileUrduSpeech}
              label="Listen to full profile"
              size="md"
              tone="dark"
            />
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] rounded-xl bg-emerald-700 hover:bg-emerald-600 flex items-center justify-center text-white transition-colors"
              aria-label="Close profile"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 overflow-y-auto space-y-5">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-2xl border border-red-300 bg-red-50 px-4 py-3 flex items-center justify-between gap-2 text-red-900"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
                <p className="text-xs sm:text-sm font-semibold">{errorMsg}</p>
              </div>
              <SpeakButton
                id="profile-err"
                text={errorMsg}
                label="Listen to error"
                tone="red"
              />
            </div>
          )}

          {statusBanner && (
            <div
              role="status"
              className="rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 flex items-center justify-between gap-2 text-emerald-950"
            >
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                <p className="text-xs sm:text-sm font-semibold">{statusBanner}</p>
              </div>
              <SpeakButton
                id="profile-ok"
                text="پروفائل کامیابی سے محفوظ ہو گیا ہے۔"
                label="Listen to status"
                tone="emerald"
              />
            </div>
          )}

          {/* Prominent Public Profile Card RIGHT AT THE TOP (Zero Financial Figures) */}
          <section
            aria-label="Profile Details"
            className="rounded-3xl border-2 border-emerald-200 bg-white p-4 space-y-3 shadow-xs"
          >
            {/* Large Circular Profile Avatar Frame with Camera/Edit Badge */}
            <div className="flex flex-col items-center text-center pb-3 border-b border-slate-100 space-y-2.5">
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="user"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  void (async () => {
                    setIsUpdatingPhoto(true);
                    setErrorMsg(null);
                    try {
                      const squareDataUrl = await resizeSquareAvatar(file, 320);
                      onUpdateOwnProfile({ ...profile, avatarUrl: squareDataUrl });
                      setShowPhotoOptions(false);
                      setStatusBanner("Tasveer mehfooz ho gayi! · آپ کی تصویر پروفائل پر لگ گئی ہے");
                      void speakUrduAudio("آپ کی تصویر پروفائل پر لگ گئی ہے", {
                        key: `avatar-saved-${Date.now()}`,
                        enabled: voiceEnabled,
                      });
                    } catch (err) {
                      setErrorMsg(
                        err instanceof Error
                          ? err.message
                          : "Tasveer lagane mein masla aaya."
                      );
                    } finally {
                      setIsUpdatingPhoto(false);
                    }
                  })();
                }}
              />
              <input
                ref={galleryInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  void (async () => {
                    setIsUpdatingPhoto(true);
                    setErrorMsg(null);
                    try {
                      const squareDataUrl = await resizeSquareAvatar(file, 320);
                      onUpdateOwnProfile({ ...profile, avatarUrl: squareDataUrl });
                      setShowPhotoOptions(false);
                      setStatusBanner("Tasveer mehfooz ho gayi! · آپ کی تصویر پروفائل پر لگ گئی ہے");
                      void speakUrduAudio("آپ کی تصویر پروفائل پر لگ گئی ہے", {
                        key: `avatar-saved-${Date.now()}`,
                        enabled: voiceEnabled,
                      });
                    } catch (err) {
                      setErrorMsg(
                        err instanceof Error
                          ? err.message
                          : "Tasveer lagane mein masla aaya."
                      );
                    } finally {
                      setIsUpdatingPhoto(false);
                    }
                  })();
                }}
              />

              <div className="relative inline-flex items-center justify-center">
                {isOwnProfile ? (
                  <button
                    type="button"
                    disabled={isUpdatingPhoto}
                    onClick={() => setShowPhotoOptions((prev) => !prev)}
                    aria-label="Apni tasveer lagayein ya tabdeel karein"
                    className="relative group w-24 h-24 rounded-full border-4 border-emerald-200 bg-emerald-50 shadow-sm flex items-center justify-center overflow-visible transition-transform active:scale-95"
                  >
                    <span className="w-full h-full rounded-full overflow-hidden flex items-center justify-center bg-emerald-50">
                      {isUpdatingPhoto ? (
                        <Loader2 className="w-8 h-8 text-emerald-700 animate-spin" />
                      ) : profile.avatarUrl ? (
                        <img
                          src={profile.avatarUrl}
                          alt={profile.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <User className="w-11 h-11 text-emerald-700" />
                      )}
                    </span>
                    <span
                      aria-hidden="true"
                      className="absolute -bottom-1 -right-1 w-9 h-9 rounded-full bg-emerald-700 group-hover:bg-emerald-800 text-white border-2 border-white shadow-md flex items-center justify-center"
                    >
                      <Camera className="w-4 h-4" />
                    </span>
                  </button>
                ) : (
                  <div className="w-24 h-24 rounded-full border-4 border-emerald-200 bg-emerald-50 shadow-sm overflow-hidden flex items-center justify-center">
                    {profile.avatarUrl ? (
                      <img
                        src={profile.avatarUrl}
                        alt={profile.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <User className="w-11 h-11 text-emerald-700" />
                    )}
                  </div>
                )}
              </div>

              {isOwnProfile && !profile.avatarUrl && (
                <div className="flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPhotoOptions(true)}
                    className="text-xs font-bold text-emerald-800 hover:text-emerald-950 underline underline-offset-2"
                  >
                    Tasveer Lagayein · تصویر لگائیں
                  </button>
                  <SpeakButton
                    id={`profile-avatar-prompt-${profile.id}`}
                    text="اپنی تصویر لگانے کے لیے یہاں دبائیں"
                    label="Listen to add photo prompt"
                    tone="emerald"
                  />
                </div>
              )}

              {isOwnProfile && profile.avatarUrl && (
                <div className="flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPhotoOptions((prev) => !prev)}
                    className="text-xs font-bold text-emerald-800 hover:text-emerald-950"
                  >
                    {showPhotoOptions ? "Band Karein" : "Tasveer Badlein · تصویر بدلیں"}
                  </button>
                  <SpeakButton
                    id={`profile-avatar-edit-${profile.id}`}
                    text="اپنی تصویر بدلنے یا نئی سیلفی لینے کے لیے کیمرہ بٹن دبائیں۔"
                    label="Listen to change photo hint"
                  />
                </div>
              )}

              {isOwnProfile && showPhotoOptions && (
                <div className="w-full rounded-2xl bg-emerald-50/80 border border-emerald-200 p-2.5 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    disabled={isUpdatingPhoto}
                    onClick={() => cameraInputRef.current?.click()}
                    className="min-h-[42px] px-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs"
                  >
                    <Camera className="w-4 h-4 shrink-0" />
                    <span>Live Selfie · کیمرہ</span>
                  </button>
                  <button
                    type="button"
                    disabled={isUpdatingPhoto}
                    onClick={() => galleryInputRef.current?.click()}
                    className="min-h-[42px] px-3.5 rounded-xl bg-white hover:bg-emerald-100 border border-emerald-300 text-emerald-950 text-xs font-bold inline-flex items-center gap-1.5 shadow-xs"
                  >
                    <ImageIcon className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>Gallery · گیلری</span>
                  </button>
                  {profile.avatarUrl && (
                    <button
                      type="button"
                      disabled={isUpdatingPhoto}
                      onClick={() => {
                        onUpdateOwnProfile({ ...profile, avatarUrl: undefined });
                        setShowPhotoOptions(false);
                      }}
                      className="min-h-[42px] px-3 rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-bold inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Hataein</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Overall Customer Star Rating & Total Completed Jobs Badge (Workers only) */}
            {!isCustomerOwn && (
              <div className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50/80 via-white to-emerald-50/70 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-slate-600">
                      Customer Rating ·{" "}
                      <span className="font-urdu text-emerald-900">
                        گاہکوں کی ریٹنگ
                      </span>
                    </p>
                    <div className="flex items-center gap-1.5 mt-1">
                      <div
                        className="flex items-center gap-0.5"
                        aria-label={
                          reviewedItems.length > 0
                            ? `${avgRatingDisplay} out of 5 stars`
                            : "No customer reviews yet"
                        }
                      >
                        {[1, 2, 3, 4, 5].map((star) => (
                          <Star
                            key={star}
                            className={`w-4 h-4 ${
                              star <= filledStarCount
                                ? "text-amber-500 fill-amber-400"
                                : "text-slate-300"
                            }`}
                          />
                        ))}
                      </div>
                      {reviewedItems.length > 0 ? (
                        <span className="text-sm font-bold text-slate-900">
                          {avgRatingDisplay}/5{" "}
                          <span className="text-xs font-semibold text-slate-600">
                            ({reviewedItems.length} {reviewedItems.length === 1 ? "Review" : "Reviews"})
                          </span>
                        </span>
                      ) : (
                        <span className="text-xs font-semibold text-slate-600">
                          Abhi Reviews Nahi
                        </span>
                      )}
                    </div>
                  </div>
                  <SpeakButton
                    id={`profile-badge-${profile.id}`}
                    text={
                      reviewedItems.length > 0
                        ? `گاہکوں کی اوسط ریٹنگ پانچ میں سے ${avgRatingDisplay} ستارے ہے، کل ${numberToUrduWords(totalKaamCount)} کام مکمل ہو چکے ہیں، جن میں سے ${numberToUrduWords(verifiedCount)} کام تصدیق شدہ ہیں۔`
                        : `اس پروفائل پر ابھی تک گاہکوں کا کوئی ریویو نہیں ہے، کل ${numberToUrduWords(totalKaamCount)} کام درج ہیں جن میں سے ${numberToUrduWords(verifiedCount)} تصدیق شدہ ہیں۔`
                    }
                    label="Listen to overall rating and completed jobs"
                    tone="emerald"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-amber-200/60">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-900 text-xs font-bold">
                    <Briefcase className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span>{totalKaamCount} Completed Jobs</span>
                  </div>
                  <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-100/80 border border-emerald-300 text-emerald-950 text-xs font-bold">
                    <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>{verifiedCount} Tasdeeq Shuda</span>
                  </div>
                </div>
              </div>
            )}

            {/* Name */}
            <div className="flex items-center justify-between gap-2 py-1">
              <div className="flex items-center gap-2.5 min-w-0">
                <User className="w-5 h-5 text-emerald-700 shrink-0" />
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-slate-500">
                    Naam · نام
                  </p>
                  <p className="text-base font-bold text-slate-900 truncate">
                    {profile.name}{" "}
                    {profile.nameUrdu && profile.nameUrdu !== profile.name && (
                      <span className="font-urdu text-emerald-800 font-semibold">
                        ({profile.nameUrdu})
                      </span>
                    )}
                  </p>
                </div>
              </div>
              <SpeakButton
                id={`profile-name-${profile.id}`}
                text={`کاریگر کا نام: ${profile.nameUrdu || profile.name}۔`}
                label="Listen to worker name"
              />
            </div>

            {/* Skill / Trade & Experience (Workers only) */}
            {!isCustomerOwn && (
              <>
                <div className="flex items-center justify-between gap-2 py-1 border-t border-slate-100 pt-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Briefcase className="w-5 h-5 text-emerald-700 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-slate-500">
                        Hunar / Kaam · ہنر
                      </p>
                      <p className="text-base font-bold text-slate-900 truncate">
                        {profile.trade}{" "}
                        {profile.tradeUrdu && profile.tradeUrdu !== profile.trade && (
                          <span className="font-urdu text-emerald-800 font-semibold">
                            ({profile.tradeUrdu})
                          </span>
                        )}
                      </p>
                    </div>
                  </div>
                  <SpeakButton
                    id={`profile-trade-${profile.id}`}
                    text={`ہنر اور کام: ${profile.tradeUrdu || profile.trade}۔`}
                    label="Listen to worker trade"
                  />
                </div>

                {/* Area / City */}
                <div className="flex items-center justify-between gap-2 py-1 border-t border-slate-100 pt-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <MapPin className="w-5 h-5 text-emerald-700 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-slate-500">
                        Ilaqa / Shehar · علاقہ اور شہر
                      </p>
                      <p className="text-base font-bold text-slate-900 truncate">
                        {profile.areaCity}{" "}
                        {profile.areaCityUrdu &&
                          profile.areaCityUrdu !== profile.areaCity && (
                            <span className="font-urdu text-slate-600 font-semibold">
                              ({profile.areaCityUrdu})
                            </span>
                          )}
                      </p>
                    </div>
                  </div>
                  <SpeakButton
                    id={`profile-area-${profile.id}`}
                    text={`علاقہ اور شہر: ${profile.areaCityUrdu || profile.areaCity}۔`}
                    label="Listen to worker area"
                  />
                </div>

                {/* Experience */}
                <div className="flex items-center justify-between gap-2 py-1 border-t border-slate-100 pt-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Award className="w-5 h-5 text-emerald-700 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-slate-500">
                        Tajarba · تجربہ
                      </p>
                      <p className="text-base font-bold text-slate-900">
                        {profile.experience}{" "}
                        {profile.experienceUrdu &&
                          profile.experienceUrdu !== profile.experience && (
                            <span className="font-urdu text-slate-600 font-semibold">
                              ({profile.experienceUrdu})
                            </span>
                          )}
                      </p>
                      <p className="text-xs font-semibold text-emerald-800 mt-0.5">
                        {totalKaamCount} Total Kaam ({verifiedCount} Tasdeeq Shuda)
                      </p>
                    </div>
                  </div>
                  <SpeakButton
                    id={`profile-exp-${profile.id}`}
                    text={`کام کا تجربہ: ${profile.experienceUrdu || profile.experience}۔ اب تک کل ${numberToUrduWords(totalKaamCount)} کام درج ہیں اور ${numberToUrduWords(verifiedCount)} تصدیق شدہ ہیں۔`}
                    label="Listen to worker experience"
                  />
                </div>
              </>
            )}

            {isCustomerOwn && (
              <div className="flex items-center justify-between gap-2 py-1 border-t border-slate-100 pt-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <MapPin className="w-5 h-5 text-emerald-700 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-slate-500">
                      Ilaqa / Shehar · علاقہ اور شہر
                    </p>
                    <p className="text-base font-bold text-slate-900 truncate">
                      {profile.areaCity}
                    </p>
                  </div>
                </div>
                <SpeakButton
                  id={`profile-area-${profile.id}`}
                  text={`علاقہ اور شہر: ${profile.areaCityUrdu || profile.areaCity}۔`}
                  label="Listen to area"
                />
              </div>
            )}

            {/* Phone Number or Email */}
            <div className="flex items-center justify-between gap-2 py-1 border-t border-slate-100 pt-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <Phone className="w-5 h-5 text-emerald-700 shrink-0" />
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-slate-500">
                    Rabta (Phone / Email) · فون یا ای میل
                  </p>
                  <p className="tabular-pkr text-base font-bold text-emerald-800 truncate">
                    {contactDisplay || "Number abhi nahi dala"}
                  </p>
                </div>
              </div>
              <SpeakButton
                id={`profile-phone-${profile.id}`}
                text={
                  contactDisplay
                    ? contactDisplay.includes("@")
                      ? `رابطہ ای میل: ${contactDisplay}۔`
                      : `فون نمبر: ${contactDisplay.replace(/-/g, " ")}۔`
                    : "ابھی فون نمبر یا ای میل درج نہیں ہے۔"
                }
                label="Listen to phone or email"
              />
            </div>

            {/* Collapsed Edit Toggle Button when profile is already complete */}
            {isOwnProfile && isProfileComplete && (
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowEditor((prev) => !prev)}
                  className="min-h-[42px] px-3.5 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span>
                    {showEditor
                      ? "Band Karein · بند کریں"
                      : "Profile Tabdeel Karein (Edit)"}
                  </span>
                </button>
                <SpeakButton
                  id="profile-btn-edit-toggle"
                  text="اگر آپ اپنا نام، ہنر، علاقہ یا فون نمبر بدلنا چاہتے ہیں تو پروفائل تبدیل کریں بٹن دبائیں۔"
                  label="Explain Profile Tabdeel Karein button"
                />
              </div>
            )}

            {/* Direct Call/WhatsApp when viewing another worker */}
            {!isOwnProfile && profile.phone && (
              <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-100">
                <a
                  href={`tel:${profile.phone.replace(/[^0-9+]/g, "")}`}
                  className="min-h-[44px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs flex items-center justify-center gap-1.5"
                >
                  <Phone className="w-4 h-4" />
                  <span>Call · کال کریں</span>
                </a>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(
                    `Assalam-o-Alaikum ${profile.name}, Meri Awaaz par aap ka profile dekha, kaam ke liye rabta karna hai.`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] rounded-xl border-2 border-emerald-700 text-emerald-800 hover:bg-emerald-50 font-bold text-xs flex items-center justify-center gap-1.5"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>WhatsApp Message</span>
                </a>
              </div>
            )}
          </section>

          {/* Voice / Manual Profile Setup & Edit Drawer (Shown when incomplete or toggled via Edit) */}
          {isOwnProfile && showEditor && (
            <section
              aria-label="Edit or Complete Profile"
              className="rounded-3xl border-2 border-emerald-200 bg-emerald-50/40 p-4 flex flex-col items-center text-center space-y-3"
            >
              <div className="flex items-center justify-center gap-2">
                <div>
                  <p className="text-base font-bold text-slate-900">
                    {isProfileComplete
                      ? "Bol Kar Profile Tabdeel Karein"
                      : "Apni Baaqi Tafseel Mukammal Karein"}
                  </p>
                  <p className="font-urdu text-sm text-emerald-800 font-semibold" dir="rtl">
                    اپنا نام، کام، علاقہ اور نمبر بولیں یا لکھیں
                  </p>
                </div>
                <SpeakButton
                  id="profile-mic-guide"
                  text="اپنا پروفائل مکمل یا تبدیل کرنے کے لیے مائیک دبائیں اور اپنا نام، ہنر، علاقہ اور تجربہ بولیں، یا نیچے فارم میں لکھ کر محفوظ کریں۔"
                  label="Listen to voice profile instructions"
                  tone="emerald"
                />
              </div>

              <div className="relative flex items-center justify-center">
                {!isProcessing && (
                  <span
                    aria-hidden="true"
                    className={`absolute w-24 h-24 rounded-full ${
                      isRecording
                        ? "bg-red-500/20 animate-ping"
                        : "bg-emerald-500/15 animate-pulse"
                    }`}
                  />
                )}
                <button
                  type="button"
                  onClick={handleToggleMic}
                  disabled={isProcessing}
                  aria-label={
                    isRecording ? "Stop voice profile recording" : "Record voice profile"
                  }
                  className={`relative z-10 w-20 h-20 rounded-full flex items-center justify-center shadow-md transition-transform active:scale-95 ${
                    isProcessing
                      ? "bg-emerald-800 text-white"
                      : isRecording
                        ? "bg-red-600 hover:bg-red-700 text-white"
                        : "bg-emerald-700 hover:bg-emerald-800 text-white"
                  }`}
                >
                  {isProcessing ? (
                    <Loader2 className="w-8 h-8 animate-spin" />
                  ) : isRecording ? (
                    <Square className="w-7 h-7 fill-current" />
                  ) : (
                    <Mic className="w-9 h-9" />
                  )}
                </button>
              </div>

              {isRecording ? (
                <p className="tabular-pkr text-sm font-bold text-red-700">
                  Sun Rahe Hain · 00:{String(recordSeconds).padStart(2, "0")} (Rokne ke liye dabayein)
                </p>
              ) : isProcessing ? (
                <p className="text-sm font-bold text-emerald-800">
                  Profile Save Ho Raha Hai...
                </p>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowTextInput((prev) => !prev)}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-emerald-50 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Keyboard className="w-4 h-4 text-emerald-700" />
                    <span>Likh Kar Daalein · لکھ کر ڈالیں</span>
                  </button>
                  <SpeakButton
                    id="profile-btn-type-explain"
                    text="اگر آپ بولنا نہیں چاہتے تو لکھ کر ڈالیں بٹن دبا کر اپنا پروفائل ٹائپ کر سکتے ہیں۔"
                    label="Explain Likh Kar Daalein button"
                  />
                </div>
              )}

              {(showTextInput || !isProfileComplete) && (
                <form
                  onSubmit={handleManualFieldSave}
                  className="w-full pt-3 border-t border-emerald-200/70 text-left space-y-2.5"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      placeholder="Aap ka Naam (e.g. Dilawar)"
                      className="w-full min-h-[44px] rounded-xl border-2 border-slate-200 focus:border-emerald-600 bg-white px-3 text-sm"
                    />
                    <input
                      type="text"
                      required
                      value={editTrade}
                      onChange={(e) => setEditTrade(e.target.value)}
                      placeholder="Hunar (e.g. Electrician)"
                      className="w-full min-h-[44px] rounded-xl border-2 border-slate-200 focus:border-emerald-600 bg-white px-3 text-sm"
                    />
                    <input
                      type="text"
                      required
                      value={editArea}
                      onChange={(e) => setEditArea(e.target.value)}
                      placeholder="Shehar / Ilaqa (e.g. Islamabad)"
                      className="w-full min-h-[44px] rounded-xl border-2 border-slate-200 focus:border-emerald-600 bg-white px-3 text-sm"
                    />
                    <input
                      type="text"
                      value={editExp}
                      onChange={(e) => setEditExp(e.target.value)}
                      placeholder="Tajarba (e.g. 5 Saal)"
                      className="w-full min-h-[44px] rounded-xl border-2 border-slate-200 focus:border-emerald-600 bg-white px-3 text-sm"
                    />
                  </div>
                  <input
                    type="tel"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    placeholder="Phone Number (e.g. 0300-1234567)"
                    className="w-full min-h-[44px] rounded-xl border-2 border-slate-200 focus:border-emerald-600 bg-white px-3 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={isProcessing}
                    className="w-full min-h-[44px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs flex items-center justify-center gap-2"
                  >
                    <Send className="w-4 h-4" />
                    <span>Profile Save Karein · محفوظ کریں</span>
                  </button>

                  {showTextInput && (
                    <div className="pt-2 border-t border-emerald-200/50 space-y-2">
                      <textarea
                        rows={2}
                        value={introText}
                        onChange={(e) => setIntroText(e.target.value)}
                        placeholder="Apna naam, hunar, shehar aur tajarba likhein..."
                        className="w-full rounded-2xl border-2 border-slate-200 focus:border-emerald-600 bg-white px-3.5 py-2 text-sm resize-none"
                      />
                      <button
                        type="button"
                        disabled={!introText.trim() || isProcessing}
                        onClick={() => void submitVoiceProfile({ text: introText.trim() })}
                        className="w-full min-h-[44px] rounded-xl border border-emerald-600 text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 font-bold text-xs"
                      >
                        Jumle se Profile Bharein
                      </button>
                    </div>
                  )}
                </form>
              )}
            </section>
          )}

          {/* Clean Experience Portfolio (Workers only, Zero Financial Figures + Customer Reviews) */}
          {!isCustomerOwn && (
          <section aria-label="Experience" className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Experience{" "}
                  <span className="font-urdu text-emerald-800">(تجربہ)</span>
                </h3>
                <p className="text-xs text-slate-500">
                  {isOwnProfile
                    ? `Gahakon ke liye kiye gaye kaam aur un ki raaye (${totalKaamCount} Kaam)`
                    : `Karigar ke kiye gaye kaam aur gahakon ki raaye (${totalKaamCount} Kaam)`}
                </p>
              </div>
              <SpeakButton
                id={`profile-hist-head-${profile.id}`}
                text={`یہ تجربہ سیکشن ہے۔ یہاں اب تک کل ${numberToUrduWords(totalKaamCount)} کام اور گاہکوں کی رائے درج ہے، جن میں سے ${numberToUrduWords(verifiedCount)} کام تصدیق شدہ ہیں۔`}
                label="Listen to Experience section summary"
                tone="emerald"
              />
            </div>

            {workHistory.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                <div className="text-center space-y-1">
                  <p className="text-sm font-semibold text-slate-700">
                    Abhi koi kaam darj nahi hai
                  </p>
                  <p className="font-urdu text-xs text-slate-600" dir="rtl">
                    {canCustomerRate
                      ? "اس کاریگر کو پہلی ریٹنگ نیچے سے دیں"
                      : "حساب کتاب میں نیا کام درج کرتے ہی وہ خود یہاں آ جائے گا"}
                  </p>
                </div>

                {canCustomerRate && (() => {
                  const starterItem: VerifiedWorkItem = {
                    id: `cust-review-${profile.userId || profile.id}`,
                    title: `${profile.trade || "Karigar"} service`,
                    titleUrdu: `${profile.tradeUrdu || "کاریگر"} کی سروس`,
                    customerName: "Tasdeeq Shuda Gahak",
                    customerNameUrdu: "تصدیق شدہ گاہک",
                    amount: 0,
                    verified: true,
                  };
                  const isComposingStarter = reviewTargetId === starterItem.id;

                  return (
                    <div className="space-y-2.5 pt-1">
                      {!isComposingStarter ? (
                        <button
                          type="button"
                          onClick={() => openReviewComposer(starterItem)}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-emerald-300 bg-white hover:bg-emerald-50 text-emerald-900 text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-colors"
                        >
                          <Star className="w-4 h-4 text-amber-500 fill-amber-400 shrink-0" />
                          <span>Karigar Ko Rate Karein (1–5 ★)</span>
                        </button>
                      ) : (
                        <div className="rounded-xl bg-white border border-emerald-200 p-3 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-slate-700">
                              Karigar Ko Stars Dein · ستارے دیں:
                            </span>
                            <div className="flex items-center gap-1">
                              {[1, 2, 3, 4, 5].map((star) => (
                                <button
                                  key={star}
                                  type="button"
                                  onClick={() => setReviewRating(star)}
                                  aria-label={`Rate ${star} stars`}
                                  className="p-1 rounded-lg hover:bg-amber-50 transition-colors"
                                >
                                  <Star
                                    className={`w-6 h-6 ${
                                      star <= reviewRating
                                        ? "text-amber-500 fill-amber-400"
                                        : "text-slate-300"
                                    }`}
                                  />
                                </button>
                              ))}
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={isProcessingReview}
                            onClick={() =>
                              isRecordingReview
                                ? stopReviewRecording()
                                : void startReviewRecording(starterItem)
                            }
                            className={`w-full min-h-[42px] px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-colors ${
                              isProcessingReview
                                ? "bg-emerald-800 text-white"
                                : isRecordingReview
                                  ? "bg-red-600 hover:bg-red-700 text-white animate-pulse"
                                  : "bg-emerald-700 hover:bg-emerald-800 text-white"
                            }`}
                          >
                            {isProcessingReview ? (
                              <>
                                <Loader2 className="w-4 h-4 animate-spin" />
                                <span>Raaye Save Ho Rahi Hai...</span>
                              </>
                            ) : isRecordingReview ? (
                              <>
                                <Square className="w-3.5 h-3.5 fill-current" />
                                <span>Rokhein aur Save Karein</span>
                              </>
                            ) : (
                              <>
                                <Mic className="w-4 h-4" />
                                <span>Bol Kar Review Record Karein</span>
                              </>
                            )}
                          </button>

                          <div className="flex flex-wrap gap-1.5">
                            {QUICK_CUSTOMER_REVIEWS.map((preset) => (
                              <button
                                key={preset.text}
                                type="button"
                                onClick={() => {
                                  setReviewText(preset.text);
                                  setReviewTextUrdu(preset.textUrdu);
                                  setReviewRating(preset.rating);
                                }}
                                className="px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100 text-[11px] font-semibold text-emerald-950 text-left"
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
                            placeholder="Karigar ke kaam ke baray mein raaye likhein..."
                            className="w-full rounded-xl border-2 border-slate-200 focus:border-emerald-600 bg-slate-50 focus:bg-white px-3 py-2 text-xs resize-none"
                          />

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isProcessingReview}
                              onClick={() => handleSaveManualReview(starterItem)}
                              className="flex-1 min-h-[42px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                            >
                              <Check className="w-4 h-4" />
                              <span>Review Save Karein · محفوظ کریں</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setReviewTargetId(null)}
                              className="min-h-[42px] px-3 rounded-xl border border-slate-200 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
                            >
                              Band
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            ) : (
              <div className="space-y-3">
                {workHistory.map((item) => {
                  const custUrdu = item.customerNameUrdu || "گاہک";
                  const isVerified = Boolean(item.verified);
                  const dateLabel = formatHistoryDate(item.createdAt);
                  const workSummaryLine = formatExperienceSummary(
                    item.customerName,
                    item.title
                  );
                  const badgeSpeech = isVerified
                    ? item.verificationMethod === "photo_ai"
                      ? "تصدیق شدہ کام۔ یہ کام کام کے بعد کی تصویر سے تصدیق ہو چکا ہے۔"
                      : "تصدیق شدہ کام۔ یہ کام گاہک کے کوڈ سے تصدیق ہو چکا ہے۔"
                    : "خود درج شدہ۔ یہ کام ابھی صرف کاریگر نے خود درج کیا ہے، گاہک یا تصویر سے تصدیق باقی ہے۔";

                  const review = item.customerReview;
                  const isComposingReview = reviewTargetId === item.id;

                  return (
                    <div
                      key={item.id}
                      className={`rounded-2xl border-2 px-3.5 py-3 space-y-3 ${
                        isVerified
                          ? "border-emerald-300 bg-emerald-50/55"
                          : "border-amber-200 bg-amber-50/50"
                      }`}
                    >
                      {/* Clean Work Summary + Date (NO money amounts) */}
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-start gap-2.5 min-w-0">
                          {isVerified ? (
                            <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                          ) : (
                            <Clock className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-900 leading-snug">
                              {workSummaryLine}
                            </p>
                            {item.titleUrdu && (
                              <p
                                className="font-urdu text-xs text-slate-600 mt-0.5"
                                dir="rtl"
                              >
                                {custUrdu} کے گھر {item.titleUrdu}
                              </p>
                            )}
                            <div className="flex items-center gap-1.5 mt-1 text-[11px] font-semibold text-slate-500">
                              <Calendar className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                              <span>{dateLabel}</span>
                            </div>
                          </div>
                        </div>
                        <SpeakButton
                          id={`profile-hist-item-${item.id}`}
                          text={`${custUrdu} کے گھر ${item.titleUrdu || item.title} کا کام کیا۔ ${badgeSpeech}`}
                          label={`Listen to ${item.title} experience summary`}
                        />
                      </div>

                      {/* Customer Review (گاہک کی رائے) Section */}
                      <div className="rounded-xl bg-white border border-emerald-200/80 p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-emerald-900">
                            Customer Review{" "}
                            <span className="font-urdu">(گاہک کی رائے)</span>
                          </span>
                          <SpeakButton
                            id={`profile-review-speak-${item.id}`}
                            text={
                              review
                                ? `${custUrdu} کی رائے، پانچ میں سے ${numberToUrduWords(review.rating)} ستارے: ${review.textUrdu || review.text}`
                                : canCustomerRate
                                  ? "اس کام پر ابھی گاہک کی رائے درج نہیں ہے۔ نیچے بٹن دبا کر کاریگر کو ریٹنگ دیں۔"
                                  : "اس کام پر ابھی گاہک کی رائے کا انتظار ہے۔"
                            }
                            label={`Listen to customer review for ${item.customerName}`}
                            tone="emerald"
                          />
                        </div>

                        {review ? (
                          <div className="space-y-1">
                            <div
                              className="flex items-center gap-1"
                              aria-label={`${review.rating} out of 5 stars`}
                            >
                              {[1, 2, 3, 4, 5].map((star) => (
                                <Star
                                  key={star}
                                  className={`w-4 h-4 ${
                                    star <= review.rating
                                      ? "text-amber-500 fill-amber-400"
                                      : "text-slate-300"
                                  }`}
                                />
                              ))}
                              <span className="ml-1.5 text-xs font-bold text-slate-700">
                                {review.rating}/5
                              </span>
                            </div>
                            <p className="text-sm font-semibold text-slate-800">
                              &ldquo;{review.text}&rdquo;
                            </p>
                            {review.textUrdu && review.textUrdu !== review.text && (
                              <p
                                className="font-urdu text-xs text-emerald-800"
                                dir="rtl"
                              >
                                &ldquo;{review.textUrdu}&rdquo;
                              </p>
                            )}
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold">
                            <Clock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                            <span>
                              Pending Customer Review ·{" "}
                              <span className="font-urdu">
                                گاہک کی رائے کا انتظار ہے
                              </span>
                            </span>
                          </div>
                        )}

                        {/* Inline Voice / Star Review Composer (Strictly Customer Dashboard only) */}
                        {canCustomerRate && isComposingReview && (
                          <div className="pt-2.5 mt-2 border-t border-slate-100 space-y-2.5">
                            {/* Interactive 5-Star Picker */}
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-bold text-slate-700">
                                Karigar Ko Stars Dein · ستارے دیں:
                              </span>
                              <div className="flex items-center gap-1">
                                {[1, 2, 3, 4, 5].map((star) => (
                                  <button
                                    key={star}
                                    type="button"
                                    onClick={() => setReviewRating(star)}
                                    aria-label={`Rate ${star} stars`}
                                    className="p-1 rounded-lg hover:bg-amber-50 transition-colors"
                                  >
                                    <Star
                                      className={`w-6 h-6 ${
                                        star <= reviewRating
                                          ? "text-amber-500 fill-amber-400"
                                          : "text-slate-300"
                                      }`}
                                    />
                                  </button>
                                ))}
                              </div>
                            </div>

                            {/* Voice Recording Button (🎤) */}
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isProcessingReview}
                                onClick={() =>
                                  isRecordingReview
                                    ? stopReviewRecording()
                                    : void startReviewRecording(item)
                                }
                                className={`flex-1 min-h-[42px] px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-colors ${
                                  isProcessingReview
                                    ? "bg-emerald-800 text-white"
                                    : isRecordingReview
                                      ? "bg-red-600 hover:bg-red-700 text-white animate-pulse"
                                      : "bg-emerald-700 hover:bg-emerald-800 text-white"
                                }`}
                              >
                                {isProcessingReview ? (
                                  <>
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                    <span>Raaye Save Ho Rahi Hai...</span>
                                  </>
                                ) : isRecordingReview ? (
                                  <>
                                    <Square className="w-3.5 h-3.5 fill-current" />
                                    <span>Rokhein aur Save Karein</span>
                                  </>
                                ) : (
                                  <>
                                    <Mic className="w-4 h-4" />
                                    <span>Bol Kar Review Record Karein</span>
                                  </>
                                )}
                              </button>
                            </div>

                            {/* Quick Feedback Chips */}
                            <div className="flex flex-wrap gap-1.5">
                              {QUICK_CUSTOMER_REVIEWS.map((preset) => (
                                <button
                                  key={preset.text}
                                  type="button"
                                  onClick={() => {
                                    setReviewText(preset.text);
                                    setReviewTextUrdu(preset.textUrdu);
                                    setReviewRating(preset.rating);
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100 text-[11px] font-semibold text-emerald-950 text-left"
                                >
                                  {preset.text}
                                </button>
                              ))}
                            </div>

                            {/* Type Review Input (✍️) */}
                            <textarea
                              rows={2}
                              value={reviewText}
                              onChange={(e) => {
                                setReviewText(e.target.value);
                                setReviewTextUrdu("");
                              }}
                              placeholder="Karigar ke kaam ke baray mein raaye likhein (e.g. Bohat acha aur safai se kaam kiya)"
                              className="w-full rounded-xl border-2 border-slate-200 focus:border-emerald-600 bg-slate-50 focus:bg-white px-3 py-2 text-xs resize-none"
                            />

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isProcessingReview}
                                onClick={() => handleSaveManualReview(item)}
                                className="flex-1 min-h-[40px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                              >
                                <Check className="w-4 h-4" />
                                <span>Review Save Karein · محفوظ کریں</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setReviewTargetId(null)}
                                className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
                              >
                                Band
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Verification Status Badge + Customer Rating CTA (Customer Dashboard) / Verify CTA (Worker Own) */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70">
                        <div className="flex items-center gap-1.5">
                          {isVerified ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-100 border border-emerald-400 text-emerald-950 text-[11px] font-bold">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                              <span>Tasdeeq Shuda Kaam (Verified)</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-100 border border-amber-300 text-amber-950 text-[11px] font-bold">
                              <Clock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                              <span>Khud Darj Shuda (Self-Reported)</span>
                            </span>
                          )}
                          <SpeakButton
                            id={`profile-hist-badge-${item.id}`}
                            text={badgeSpeech}
                            label={`Listen to verification status for ${item.title}`}
                            tone={isVerified ? "emerald" : "light"}
                          />
                        </div>

                        {canCustomerRate && (
                          <button
                            type="button"
                            onClick={() => openReviewComposer(item)}
                            className="min-h-[40px] px-3 py-1.5 rounded-xl border border-emerald-300 bg-white hover:bg-emerald-50 text-emerald-900 text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition-colors"
                          >
                            <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400 shrink-0" />
                            <span>
                              {review ? "Rating Tabdeel Karein" : "Karigar Ko Rate Karein"}
                            </span>
                          </button>
                        )}

                        {isOwnProfile && !isVerified && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setVerifyTarget(item)}
                              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors"
                            >
                              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                              <span>Gahak se Tasdeeq Karein (Verify)</span>
                            </button>
                            <SpeakButton
                              id={`profile-hist-verify-btn-${item.id}`}
                              text="یہ بٹن دبا کر گاہک کے کوڈ یا کام کی تصویر سے اس کام کو تصدیق شدہ بنائیں۔"
                              label={`Explain verify button for ${item.title}`}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
          )}

          {shareToast && (
            <div
              role="status"
              className="rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-3.5 flex items-start justify-between gap-2"
            >
              <div className="space-y-1">
                <p className="font-urdu text-sm font-bold text-emerald-900" dir="rtl">
                  {shareToast.urdu}
                </p>
                <p className="text-xs font-semibold text-emerald-800">
                  {shareToast.roman}
                </p>
              </div>
              <SpeakButton
                id={`profile-toast-${profile.id}`}
                text={shareToast.urdu}
                label="Listen to share confirmation"
                tone="emerald"
              />
            </div>
          )}
        </div>

        {/* Sticky Footer: Visiting Card (Workers) + Voice Toggle + Logout */}
        <div className="p-4 border-t border-slate-100 bg-white space-y-2.5">
          {!isCustomerOwn && (
            <>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleShareProfileCard}
                  disabled={isSharingCard}
                  className="flex-1 min-h-[50px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-emerald-800 text-white font-bold text-sm sm:text-base flex items-center justify-center gap-2 shadow-sm transition-colors"
                >
                  {isSharingCard ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin shrink-0" />
                      <span>Card Ban Raha Hai...</span>
                    </>
                  ) : (
                    <>
                      <MessageCircle className="w-5 h-5 shrink-0" />
                      <span>Profile Card WhatsApp Karein</span>
                    </>
                  )}
                </button>
                <SpeakButton
                  id="profile-btn-share"
                  text="یہ ہرا بٹن دبا کر اپنا تصدیق شدہ وزٹنگ کارڈ واٹس ایپ پر گاہکوں کو بھیجیں۔"
                  label="Explain Profile Card WhatsApp Karein button"
                  size="md"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadCardOnly}
                  className="flex-1 min-h-[44px] rounded-2xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                >
                  {downloaded ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-700" />
                      <span>Karigar Card Saved!</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-4 h-4 text-emerald-700" />
                      <span>Visiting Card Download Karein</span>
                    </>
                  )}
                </button>
                <SpeakButton
                  id="profile-btn-download"
                  text="یہ بٹن دبا کر اپنے وزٹنگ کارڈ کی تصویر فون میں محفوظ کریں۔"
                  label="Explain download visiting card button"
                />
              </div>
            </>
          )}

          {isOwnProfile && (onToggleVoice || onLogout) && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {onToggleVoice && (
                <button
                  type="button"
                  onClick={onToggleVoice}
                  className="min-h-[46px] px-4 rounded-2xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition-colors"
                >
                  {voiceEnabled ? (
                    <>
                      <Volume2 className="w-4 h-4 text-emerald-700 shrink-0" />
                      <span>Awaaz On</span>
                    </>
                  ) : (
                    <>
                      <VolumeX className="w-4 h-4 text-slate-500 shrink-0" />
                      <span>Awaaz Mute</span>
                    </>
                  )}
                </button>
              )}

              {onLogout && (
                <div className="flex-1 flex items-center gap-2 min-w-[180px]">
                  <button
                    type="button"
                    onClick={onLogout}
                    className="flex-1 min-h-[46px] px-4 rounded-2xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-800 font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors"
                  >
                    <LogOut className="w-4 h-4 shrink-0" />
                    <span>Bahar Niklein (Logout)</span>
                  </button>
                  <SpeakButton
                    id="profile-btn-logout"
                    text="یہ بٹن دبا کر آپ اپنے موجودہ اکاؤنٹ سے باہر نکل کر کسی دوسرے فون نمبر یا ای میل سے لاگ ان کر سکتے ہیں۔"
                    label="Explain Logout button"
                    tone="red"
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Customer Code / Photo Proof Verification Modal */}
      {verifyTarget && (
        <VerifyWorkModal
          isOpen={true}
          entryId={verifyTarget.id}
          customerName={verifyTarget.customerName}
          customerNameUrdu={verifyTarget.customerNameUrdu}
          workDescription={verifyTarget.title}
          workDescriptionUrdu={verifyTarget.titleUrdu}
          amount={0}
          hideAmount={true}
          voiceEnabled={voiceEnabled}
          onVerified={(entryId, method, note) => {
            onVerifyEntry(entryId, method, note);
            setStatusBanner(
              `Tasdeeq Shuda ✅: ${verifyTarget.title} (${verifyTarget.customerName})`
            );
            setVerifyTarget(null);
          }}
          onClose={() => setVerifyTarget(null)}
        />
      )}
    </div>
  );
}
