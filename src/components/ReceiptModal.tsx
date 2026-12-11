import { useEffect, useState } from "react";
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Loader2,
  MessageCircle,
  ShieldCheck,
  X,
} from "lucide-react";
import type { KhataEntry, VerificationMethod } from "../types";
import {
  formatPKR,
  numberToUrduWords,
  speakUrduAudio,
} from "../utils/speech";
import { SpeakButton } from "./SpeakButton";
import { VerifyWorkModal } from "./VerifyWorkModal";

interface ReceiptModalProps {
  entry: KhataEntry | null;
  voiceEnabled: boolean;
  onVerifyEntry?: (
    entryId: string,
    method: VerificationMethod,
    note?: string
  ) => void;
  onClose: () => void;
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

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] = last.length > 3 ? `${last.slice(0, -3)}...` : last;
  }
  return lines;
}

async function renderReceiptCanvasBlob(entry: KhataEntry): Promise<Blob | null> {
  if (typeof document !== "undefined" && "fonts" in document) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback fonts if document.fonts fails
    }
  }

  return new Promise((resolve) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1400;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      resolve(null);
      return;
    }

    const receiptNo = entry.id.slice(-6).toUpperCase();
    const dateText = new Date(entry.createdAt).toLocaleDateString("en-PK", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
    const isSettled = entry.pendingAmount <= 0;

    // Outer subtle slate backdrop
    ctx.fillStyle = "#ECFDF5";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Outer white receipt card with shadow feel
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

    // Clip to card for emerald top header
    ctx.save();
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 36);
    ctx.clip();

    // Emerald Green Header Gradient (Easypaisa/JazzCash style)
    const grad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + 260);
    grad.addColorStop(0, "#047857");
    grad.addColorStop(1, "#064E3B");
    ctx.fillStyle = grad;
    ctx.fillRect(cardX, cardY, cardW, 260);

    // Verified Green Checkmark Badge at top right of header
    const badgeX = cardX + cardW - 112;
    const badgeY = cardY + 96;
    ctx.fillStyle = "#10B981";
    ctx.beginPath();
    ctx.arc(badgeX, badgeY, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 5;
    ctx.stroke();

    // White checkmark stroke
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(badgeX - 18, badgeY + 2);
    ctx.lineTo(badgeX - 4, badgeY + 16);
    ctx.lineTo(badgeX + 20, badgeY - 14);
    ctx.stroke();

    // Brand Title & Urdu Subtitle
    ctx.textAlign = "left";
    ctx.fillStyle = "#FFFFFF";
    ctx.font = '700 48px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText("Meri Awaaz — Digital Rasid", cardX + 52, cardY + 94);

    ctx.fillStyle = "#D1FAE5";
    ctx.font = '600 30px "Noto Sans Arabic", system-ui, sans-serif';
    ctx.fillText("میری آواز — ڈیجیٹل رسید", cardX + 52, cardY + 150);

    ctx.fillStyle = "#A7F3D0";
    ctx.font = '600 24px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      entry.verified
        ? "Mehnat-Kashon ka Digital Saathi · Tasdeeq Shuda ✓"
        : "Mehnat-Kashon ka Digital Saathi · Khud Darj Shuda",
      cardX + 52,
      cardY + 204
    );

    ctx.restore();

    // Receipt Meta Row
    const metaY = cardY + 324;
    ctx.fillStyle = "#475569";
    ctx.font = '700 26px "JetBrains Mono", monospace';
    ctx.textAlign = "left";
    ctx.fillText(`RASID #${receiptNo}`, cardX + 52, metaY);

    ctx.textAlign = "right";
    ctx.font = '600 26px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`Tareekh: ${dateText}`, cardX + cardW - 52, metaY);

    // Dashed ticket separator
    ctx.strokeStyle = "#CBD5E1";
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 10]);
    ctx.beginPath();
    ctx.moveTo(cardX + 52, metaY + 36);
    ctx.lineTo(cardX + cardW - 52, metaY + 36);
    ctx.stroke();
    ctx.setLineDash([]);

    // Customer Name Section
    const custY = metaY + 98;
    ctx.textAlign = "left";
    ctx.fillStyle = "#64748B";
    ctx.font = '700 24px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText("GAHAK KA NAAM", cardX + 52, custY);

    ctx.textAlign = "right";
    ctx.fillStyle = "#065F46";
    ctx.font = '700 26px "Noto Sans Arabic", system-ui, sans-serif';
    ctx.fillText("گاہک کا نام", cardX + cardW - 52, custY);

    ctx.textAlign = "left";
    ctx.fillStyle = "#0F172A";
    ctx.font = '700 44px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(entry.customerName, cardX + 52, custY + 56);

    if (entry.customerNameUrdu) {
      ctx.textAlign = "right";
      ctx.fillStyle = "#334155";
      ctx.font = '600 34px "Noto Sans Arabic", system-ui, sans-serif';
      ctx.fillText(entry.customerNameUrdu, cardX + cardW - 52, custY + 54);
    }

    // Work Details Section
    const workY = custY + 130;
    ctx.textAlign = "left";
    ctx.fillStyle = "#64748B";
    ctx.font = '700 24px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText("KAAM KI TAFSEEL", cardX + 52, workY);

    ctx.textAlign = "right";
    ctx.fillStyle = "#065F46";
    ctx.font = '700 26px "Noto Sans Arabic", system-ui, sans-serif';
    ctx.fillText("کام کی تفصیل", cardX + cardW - 52, workY);

    ctx.textAlign = "left";
    ctx.fillStyle = "#1E293B";
    ctx.font = '600 30px "Plus Jakarta Sans", system-ui, sans-serif';
    const workLines = wrapLines(ctx, entry.workDescription, cardW - 104, 2);
    workLines.forEach((line, idx) => {
      ctx.fillText(line, cardX + 52, workY + 50 + idx * 40);
    });

    ctx.textAlign = "right";
    ctx.fillStyle = "#475569";
    ctx.font = '600 28px "Noto Sans Arabic", system-ui, sans-serif';
    ctx.fillText(entry.workDescriptionUrdu, cardX + cardW - 52, workY + 138);

    // Totals Breakdown Container
    const boxY = workY + 178;
    const boxW = cardW - 104;
    const boxH = 216;
    ctx.fillStyle = "#F8FAFC";
    drawRoundedRect(ctx, cardX + 52, boxY, boxW, boxH, 24);
    ctx.fill();
    ctx.strokeStyle = "#E2E8F0";
    ctx.lineWidth = 3;
    ctx.stroke();

    // Row 1: Total
    ctx.textAlign = "left";
    ctx.fillStyle = "#334155";
    ctx.font = '700 28px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText("Kul Raqam · کل رقم", cardX + 88, boxY + 74);

    ctx.textAlign = "right";
    ctx.fillStyle = "#0F172A";
    ctx.font = '700 38px "JetBrains Mono", monospace';
    ctx.fillText(formatPKR(entry.totalAmount), cardX + cardW - 88, boxY + 76);

    // Hairline divider
    ctx.strokeStyle = "#E2E8F0";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cardX + 88, boxY + 112);
    ctx.lineTo(cardX + cardW - 88, boxY + 112);
    ctx.stroke();

    // Row 2: Paid
    ctx.textAlign = "left";
    ctx.fillStyle = "#047857";
    ctx.font = '700 28px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText("Wasool / Ada · وصول شدہ", cardX + 88, boxY + 172);

    ctx.textAlign = "right";
    ctx.fillStyle = "#047857";
    ctx.font = '700 38px "JetBrains Mono", monospace';
    ctx.fillText(formatPKR(entry.paidAmount), cardX + cardW - 88, boxY + 174);

    // Highlighted Balance Due Box
    const balY = boxY + boxH + 32;
    const balH = 160;
    ctx.fillStyle = isSettled ? "#ECFDF5" : "#FEF2F2";
    drawRoundedRect(ctx, cardX + 52, balY, boxW, balH, 24);
    ctx.fill();
    ctx.strokeStyle = isSettled ? "#34D399" : "#FCA5A5";
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = isSettled ? "#065F46" : "#991B1B";
    ctx.font = '700 30px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText("Baqi Raqam · باقی رقم", cardX + 88, balY + 66);

    ctx.font = '700 24px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      isSettled
        ? "✓ HISAAB SAAF (حساب صاف)"
        : "BAQI WAJIB-UL-ADA (باقی واجب الادا)",
      cardX + 88,
      balY + 118
    );

    ctx.textAlign = "right";
    ctx.fillStyle = isSettled ? "#047857" : "#B91C1C";
    ctx.font = '700 48px "JetBrains Mono", monospace';
    ctx.fillText(formatPKR(entry.pendingAmount), cardX + cardW - 88, balY + 98);

    // Footer Verification Strip
    ctx.textAlign = "center";
    ctx.fillStyle = entry.verified ? "#047857" : "#B45309";
    ctx.font = '700 24px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      entry.verified
        ? "✓ TASDEEQ SHUDA KAAM (VERIFIED) · Meri Awaaz Pakistan"
        : "KHUD DARJ SHUDA (SELF-REPORTED) · Meri Awaaz Pakistan",
      canvas.width / 2,
      cardY + cardH - 46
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

export function ReceiptModal({
  entry,
  voiceEnabled,
  onVerifyEntry,
  onClose,
}: ReceiptModalProps) {
  const [copied, setCopied] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [isSharingImage, setIsSharingImage] = useState(false);
  const [showVerifyModal, setShowVerifyModal] = useState(false);
  const [shareToast, setShareToast] = useState<{
    urdu: string;
    roman: string;
  } | null>(null);

  useEffect(() => {
    setShareToast(null);
    setShowVerifyModal(false);
  }, [entry?.id]);

  if (!entry) return null;

  const dateText = new Date(entry.createdAt).toLocaleDateString("en-PK", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const receiptNo = entry.id.slice(-6).toUpperCase();
  const isSettled = entry.pendingAmount <= 0;
  const isVerified = Boolean(entry.verified);

  const urduName = entry.customerNameUrdu || "گاہک";
  const totalWords = numberToUrduWords(entry.totalAmount);
  const paidWords = numberToUrduWords(entry.paidAmount);
  const pendingWords = numberToUrduWords(entry.pendingAmount);

  const fullReceiptSpeech = isSettled
    ? `یہ ${urduName} کی رسید ہے۔ کام: ${entry.workDescriptionUrdu}۔ کل ${totalWords} روپے پورے وصول ہو گئے ہیں، حساب صاف ہے۔`
    : `یہ ${urduName} کی رسید ہے۔ کام: ${entry.workDescriptionUrdu}۔ کل ${totalWords} روپے میں سے ${paidWords} روپے وصول اور ${pendingWords} روپے باقی لینے ہیں۔`;

  const whatsappMessage = [
    `*Meri Awaaz — Digital Rasid (ڈیجیٹل رسید)*`,
    `Rasid No: #${receiptNo}`,
    `Tareekh: ${dateText}`,
    `Gahak: ${entry.customerName}`,
    `Kaam: ${entry.workDescription} (${entry.workDescriptionUrdu})`,
    `Kul Raqam (کل): ${formatPKR(entry.totalAmount)}`,
    `Wasool / Ada (وصول): ${formatPKR(entry.paidAmount)}`,
    `Baqi Raqam (باقی): ${formatPKR(entry.pendingAmount)}`,
  ].join("\n");

  const handleShareImageOnWhatsApp = async () => {
    if (isSharingImage) return;
    setIsSharingImage(true);
    setShareToast(null);

    try {
      const blob = await renderReceiptCanvasBlob(entry);
      if (!blob) {
        throw new Error("Receipt image could not be generated.");
      }

      const file = new File([blob], "rasid.png", { type: "image/png" });

      // 1) Mobile native share sheet with PNG image attached
      if (
        typeof navigator !== "undefined" &&
        typeof navigator.canShare === "function" &&
        typeof navigator.share === "function" &&
        navigator.canShare({ files: [file] })
      ) {
        try {
          await navigator.share({
            files: [file],
            title: "Meri Awaaz — Digital Rasid",
            text: whatsappMessage,
          });
          setShareToast({
            urdu: "رسید کی تصویر واٹس ایپ کے لیے شیئر کر دی گئی ہے۔",
            roman: "Rasid ki tasveer share sheet par bhej di gayi hai!",
          });
          return;
        } catch (shareErr) {
          // If user explicitly dismissed the native share sheet, stop gracefully
          if (shareErr instanceof DOMException && shareErr.name === "AbortError") {
            return;
          }
          // Otherwise fall through to desktop download + clipboard copy
        }
      }

      // 2) Desktop fallback: auto-download rasid.png + copy image to clipboard
      triggerFileDownload(blob, "rasid.png");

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
        ? "رسید کی تصویر کاپی اور ڈاؤن لوڈ ہو گئی ہے، واٹس ایپ پر پیسٹ کر دیں"
        : "رسید کی تصویر ڈاؤن لوڈ ہو گئی ہے، واٹس ایپ پر بھیج دیں";

      setShareToast({
        urdu: urduToast,
        roman: copiedToClipboard
          ? "rasid.png download aur clipboard par copy ho gayi — WhatsApp par paste kar dein!"
          : "rasid.png download ho gayi — WhatsApp par attach kar ke bhej dein!",
      });

      void speakUrduAudio(urduToast, {
        key: `share-toast-${entry.id}`,
        enabled: voiceEnabled,
      });
    } finally {
      setIsSharingImage(false);
    }
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(whatsappMessage);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  const handleDownloadImage = async () => {
    const blob = await renderReceiptCanvasBlob(entry);
    if (!blob) return;

    triggerFileDownload(blob, `rasid-${receiptNo}.png`);
    setDownloaded(true);
    setTimeout(() => setDownloaded(false), 2400);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-emerald-100 overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden pt-3 pb-1 flex justify-center">
          <div className="w-12 h-1.5 rounded-full bg-slate-300" />
        </div>

        {/* Emerald Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 bg-emerald-800 text-white">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full bg-emerald-600 border-2 border-white flex items-center justify-center shrink-0">
              <Check className="w-5 h-5 text-white stroke-[3]" />
            </div>
            <div>
              <h2 id="receipt-modal-title" className="text-lg font-bold leading-tight">
                Meri Awaaz — Digital Rasid
              </h2>
              <p className="font-urdu text-sm text-emerald-100">واٹس ایپ ڈیجیٹل رسید</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <SpeakButton
              id={`receipt-full-${entry.id}`}
              text={fullReceiptSpeech}
              label="Listen to full receipt"
              size="md"
              tone="dark"
            />
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] rounded-xl bg-emerald-700 hover:bg-emerald-600 flex items-center justify-center text-white transition-colors"
              aria-label="Close receipt"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Receipt Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          <div className="rounded-2xl border-2 border-dashed border-emerald-200 bg-emerald-50/35 p-4 space-y-4">
            <div className="flex items-start justify-between gap-2 border-b border-emerald-100 pb-3">
              <div>
                <p className="text-base font-bold text-emerald-950">Meri Awaaz</p>
                <p className="text-xs text-slate-600">
                  Rasid #{receiptNo} · {dateText}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <div
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold ${
                    isSettled
                      ? "bg-emerald-100 text-emerald-900 border border-emerald-300"
                      : "bg-red-100 text-red-900 border border-red-300"
                  }`}
                >
                  {isSettled ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                      <span>Saaf / صاف</span>
                    </>
                  ) : (
                    <>
                      <Clock className="w-4 h-4 text-red-700 shrink-0" />
                      <span>Baqi / باقی</span>
                    </>
                  )}
                </div>
                <SpeakButton
                  id={`receipt-status-${entry.id}`}
                  text={
                    isSettled
                      ? "حساب پورا صاف ہے۔"
                      : `ابھی ${pendingWords} روپے باقی ہیں۔`
                  }
                  label="Listen to receipt status"
                  tone={isSettled ? "emerald" : "red"}
                />
              </div>
            </div>

            {/* Trust & Verification Status Row */}
            <div
              className={`rounded-xl border px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 ${
                isVerified
                  ? "bg-emerald-100/70 border-emerald-300"
                  : "bg-amber-50 border-amber-300"
              }`}
            >
              <div className="flex items-center gap-1.5">
                {isVerified ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-950">
                    <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>Tasdeeq Shuda Kaam (Verified)</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-950">
                    <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>Khud Darj Shuda (Self-Reported)</span>
                  </span>
                )}
                <SpeakButton
                  id={`receipt-verify-badge-${entry.id}`}
                  text={
                    isVerified
                      ? "یہ کام گاہک یا تصویر سے تصدیق شدہ ہے۔"
                      : "یہ کام ابھی خود درج شدہ ہے، اس کی تصدیق گاہک یا تصویر سے نہیں ہوئی۔"
                  }
                  label="Listen to verification badge"
                  tone={isVerified ? "emerald" : "light"}
                />
              </div>

              {!isVerified && onVerifyEntry && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowVerifyModal(true)}
                    className="min-h-[38px] px-3 py-1 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>Gahak se Tasdeeq Karein (Verify)</span>
                  </button>
                  <SpeakButton
                    id={`receipt-verify-btn-${entry.id}`}
                    text="یہ بٹن دبا کر گاہک کے چار ہنسوں کے کوڈ یا کام کی تصویر سے اس رسید کو تصدیق شدہ بنائیں۔"
                    label="Explain Gahak se Tasdeeq Karein button"
                  />
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-500">
                    Gahak ka Naam · گاہک کا نام
                  </p>
                  <p className="text-lg font-bold text-slate-900">{entry.customerName}</p>
                </div>
                <SpeakButton
                  id={`receipt-customer-${entry.id}`}
                  text={`گاہک کا نام: ${urduName}۔`}
                  label="Listen to customer name"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-500">
                    Kaam ki Tafseel · کام کی تفصیل
                  </p>
                  <p className="text-base font-semibold text-slate-900">
                    {entry.workDescription}
                  </p>
                  <p className="font-urdu text-base text-slate-700 mt-0.5" dir="rtl">
                    {entry.workDescriptionUrdu}
                  </p>
                </div>
                <SpeakButton
                  id={`receipt-work-${entry.id}`}
                  text={`کام کی تفصیل: ${entry.workDescriptionUrdu}۔`}
                  label="Listen to work description"
                />
              </div>
            </div>

            <div className="border-t border-emerald-200 pt-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="font-medium text-slate-700">
                  Kul Raqam <span className="font-urdu text-slate-500">(کل رقم)</span>
                </span>
                <div className="flex items-center gap-2">
                  <span className="tabular-pkr font-bold text-slate-900 text-base">
                    {formatPKR(entry.totalAmount)}
                  </span>
                  <SpeakButton
                    id={`receipt-total-${entry.id}`}
                    text={`کل رقم ${totalWords} روپے ہے۔`}
                    label="Listen to total amount"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="font-medium text-emerald-800">
                  Wasool / Ada <span className="font-urdu">(وصول شدہ)</span>
                </span>
                <div className="flex items-center gap-2">
                  <span className="tabular-pkr font-bold text-emerald-800 text-base">
                    {formatPKR(entry.paidAmount)}
                  </span>
                  <SpeakButton
                    id={`receipt-paid-${entry.id}`}
                    text={`وصول شدہ رقم ${paidWords} روپے ہے۔`}
                    label="Listen to paid amount"
                    tone="emerald"
                  />
                </div>
              </div>

              {/* Highlighted Balance Due Box */}
              <div
                className={`rounded-2xl border-2 p-3 flex items-center justify-between gap-2 ${
                  isSettled
                    ? "bg-emerald-100/80 border-emerald-300"
                    : "bg-red-50 border-red-300"
                }`}
              >
                <span
                  className={`font-bold text-sm sm:text-base ${
                    isSettled ? "text-emerald-950" : "text-red-950"
                  }`}
                >
                  Baqi Raqam <span className="font-urdu">(باقی)</span>
                </span>
                <div className="flex items-center gap-2">
                  <span
                    className={`tabular-pkr font-bold text-xl ${
                      isSettled ? "text-emerald-800" : "text-red-700"
                    }`}
                  >
                    {formatPKR(entry.pendingAmount)}
                  </span>
                  <SpeakButton
                    id={`receipt-baqi-${entry.id}`}
                    text={`باقی رقم ${pendingWords} روپے ہیں۔`}
                    label="Listen to pending amount"
                    tone={isSettled ? "emerald" : "red"}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Share / Copy Toast Banner */}
          {shareToast && (
            <div
              role="status"
              className="rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-3.5 flex items-start justify-between gap-2.5 text-emerald-950"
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
                id={`receipt-toast-${entry.id}`}
                text={shareToast.urdu}
                label="Listen to share confirmation"
                tone="emerald"
              />
            </div>
          )}
        </div>

        {/* Sticky Footer Actions */}
        <div className="p-4 border-t border-slate-100 bg-white space-y-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleShareImageOnWhatsApp}
              disabled={isSharingImage}
              className="flex-1 min-h-[52px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-emerald-800 active:scale-[0.99] text-white font-bold text-base flex items-center justify-center gap-2.5 shadow-sm transition-all"
            >
              {isSharingImage ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin shrink-0" />
                  <span>Rasid Image Ban Rahi Hai...</span>
                </>
              ) : (
                <>
                  <MessageCircle className="w-5 h-5 shrink-0" />
                  <span>WhatsApp Par Bhejein</span>
                  <span className="font-urdu text-sm font-normal text-emerald-100">
                    (تصویر بھیجیں)
                  </span>
                </>
              )}
            </button>
            <SpeakButton
              id="receipt-btn-whatsapp"
              text="یہ ہرا بٹن دبا کر رسید کی تصویر واٹس ایپ پر بھیجیں یا اپنے فون میں محفوظ کریں۔"
              label="Explain WhatsApp Par Bhejein button"
              size="md"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleDownloadImage}
                className="flex-1 min-h-[48px] px-2.5 rounded-2xl border-2 border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
              >
                {downloaded ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>Saved!</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>Photo · تصویر</span>
                  </>
                )}
              </button>
              <SpeakButton
                id="receipt-btn-photo"
                text="یہ بٹن دبا کر رسید کی تصویر اپنے فون میں محفوظ کریں۔"
                label="Explain Rasid Photo download button"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopyText}
                className="flex-1 min-h-[48px] px-2.5 rounded-2xl border-2 border-slate-200 hover:border-emerald-300 bg-slate-50 hover:bg-emerald-50 text-slate-900 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 text-slate-700 shrink-0" />
                    <span>Copy · کاپی</span>
                  </>
                )}
              </button>
              <SpeakButton
                id="receipt-btn-copy"
                text="یہ بٹن دبا کر رسید کی تحریر کاپی کریں۔"
                label="Explain Copy button"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Customer Code / Photo Proof Verification Modal */}
      {showVerifyModal && onVerifyEntry && (
        <VerifyWorkModal
          isOpen={true}
          entryId={entry.id}
          customerName={entry.customerName}
          customerNameUrdu={entry.customerNameUrdu}
          workDescription={entry.workDescription}
          workDescriptionUrdu={entry.workDescriptionUrdu}
          amount={entry.totalAmount}
          voiceEnabled={voiceEnabled}
          onVerified={(entryId, method, note) => {
            onVerifyEntry(entryId, method, note);
            setShowVerifyModal(false);
          }}
          onClose={() => setShowVerifyModal(false)}
        />
      )}
    </div>
  );
}
