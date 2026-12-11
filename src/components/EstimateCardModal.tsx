import { useEffect, useState } from "react";
import {
  Check,
  Copy,
  Download,
  FileText,
  Loader2,
  MessageCircle,
  X,
} from "lucide-react";
import type { KarigarProfile, RateEstimate } from "../types";
import {
  formatPKR,
  numberToUrduWords,
  speakUrduAudio,
} from "../utils/speech";
import { SpeakButton } from "./SpeakButton";

interface EstimateCardModalProps {
  isOpen: boolean;
  estimate: RateEstimate | null;
  problemPhotoUrl: string | null;
  spokenNote?: string;
  workerProfile: KarigarProfile;
  voiceEnabled: boolean;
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

function loadCanvasImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function renderEstimateCanvasBlob(
  estimate: RateEstimate,
  problemPhotoUrl: string | null,
  workerProfile: KarigarProfile,
  spokenNote?: string
): Promise<Blob | null> {
  if (typeof document !== "undefined" && "fonts" in document) {
    try {
      await document.fonts.ready;
    } catch {
      // fallback to system fonts
    }
  }

  const photoImg = problemPhotoUrl
    ? await loadCanvasImage(problemPhotoUrl)
    : null;

  return new Promise((resolve) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1480;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      resolve(null);
      return;
    }

    const dateText = new Date().toLocaleDateString("en-PK", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });

    const totalMin = estimate.estimatedLaborMin + estimate.estimatedMaterialMin;
    const totalMax = estimate.estimatedLaborMax + estimate.estimatedMaterialMax;

    // Backdrop
    ctx.fillStyle = "#ECFDF5";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Card frame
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

    // Header gradient clipped to card top
    ctx.save();
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 36);
    ctx.clip();
    const grad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + 236);
    grad.addColorStop(0, "#047857");
    grad.addColorStop(1, "#064E3B");
    ctx.fillStyle = grad;
    ctx.fillRect(cardX, cardY, cardW, 236);

    ctx.textAlign = "left";
    ctx.fillStyle = "#FFFFFF";
    ctx.font = '700 46px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText("Meri Awaaz — Rate Parchi", cardX + 48, cardY + 86);

    ctx.fillStyle = "#D1FAE5";
    ctx.font = '600 30px "Noto Sans Arabic", system-ui, sans-serif';
    ctx.fillText("میری آواز — کام اور خرچے کا تخمینہ", cardX + 48, cardY + 142);

    ctx.fillStyle = "#A7F3D0";
    ctx.font = '600 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      `Tareekh: ${dateText} · ${estimate.detectedTrade} · ${estimate.estimatedHours}`,
      cardX + 48,
      cardY + 194
    );
    ctx.restore();

    // Problem Photo + Job Title row
    const topY = cardY + 276;
    const thumbW = 240;
    const thumbH = 190;
    const textX = photoImg ? cardX + 48 + thumbW + 28 : cardX + 48;
    const textMaxW = photoImg ? cardW - 96 - thumbW - 28 : cardW - 96;

    if (photoImg) {
      ctx.save();
      drawRoundedRect(ctx, cardX + 48, topY, thumbW, thumbH, 22);
      ctx.clip();
      const imgAspect = photoImg.width / Math.max(1, photoImg.height);
      const boxAspect = thumbW / thumbH;
      let drawW = thumbW;
      let drawH = thumbH;
      let dx = cardX + 48;
      let dy = topY;
      if (imgAspect > boxAspect) {
        drawW = thumbH * imgAspect;
        dx -= (drawW - thumbW) / 2;
      } else {
        drawH = thumbW / imgAspect;
        dy -= (drawH - thumbH) / 2;
      }
      ctx.drawImage(photoImg, dx, dy, drawW, drawH);
      ctx.restore();
      ctx.strokeStyle = "#CBD5E1";
      ctx.lineWidth = 3;
      drawRoundedRect(ctx, cardX + 48, topY, thumbW, thumbH, 22);
      ctx.stroke();
    }

    ctx.textAlign = "left";
    ctx.fillStyle = "#047857";
    ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText("KAAM KI TAFSEEL", textX, topY + 26);

    ctx.fillStyle = "#0F172A";
    ctx.font = '700 32px "Plus Jakarta Sans", system-ui, sans-serif';
    const titleLines = wrapLines(ctx, estimate.jobTitle, textMaxW, 2);
    titleLines.forEach((line, idx) => {
      ctx.fillText(line, textX, topY + 68 + idx * 40);
    });

    ctx.fillStyle = "#065F46";
    ctx.font = '600 28px "Noto Sans Arabic", system-ui, sans-serif';
    ctx.fillText(estimate.jobTitleUrdu, textX, topY + 158);

    // Optional spoken detail banner
    let cursorY = topY + 216;
    if (spokenNote && spokenNote.trim()) {
      ctx.fillStyle = "#F8FAFC";
      drawRoundedRect(ctx, cardX + 48, cursorY, cardW - 96, 84, 18);
      ctx.fill();
      ctx.strokeStyle = "#E2E8F0";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.fillStyle = "#475569";
      ctx.font = '600 24px "Plus Jakarta Sans", system-ui, sans-serif';
      const noteLines = wrapLines(ctx, `Tafseel: ${spokenNote.trim()}`, cardW - 144, 2);
      noteLines.forEach((line, idx) => {
        ctx.fillText(line, cardX + 72, cursorY + 34 + idx * 30);
      });
      cursorY += 108;
    } else {
      cursorY += 12;
    }

    // Two Rate Boxes: Labor & Material Cost
    const halfW = (cardW - 96 - 24) / 2;
    const rateBoxH = 152;

    // Labor box
    ctx.fillStyle = "#ECFDF5";
    drawRoundedRect(ctx, cardX + 48, cursorY, halfW, rateBoxH, 24);
    ctx.fill();
    ctx.strokeStyle = "#6EE7B7";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "#065F46";
    ctx.font = '700 24px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText("MAZDOORI · مزدوری", cardX + 76, cursorY + 48);

    ctx.fillStyle = "#047857";
    ctx.font = '700 34px "JetBrains Mono", monospace';
    ctx.fillText(
      `${formatPKR(estimate.estimatedLaborMin)} - ${formatPKR(estimate.estimatedLaborMax)}`,
      cardX + 76,
      cursorY + 110
    );

    // Material box
    const rightBoxX = cardX + 48 + halfW + 24;
    ctx.fillStyle = "#F8FAFC";
    drawRoundedRect(ctx, rightBoxX, cursorY, halfW, rateBoxH, 24);
    ctx.fill();
    ctx.strokeStyle = "#CBD5E1";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = "#334155";
    ctx.font = '700 24px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText("SAMAN KHARCH · سامان", rightBoxX + 28, cursorY + 48);

    ctx.fillStyle = "#0F172A";
    ctx.font = '700 34px "JetBrains Mono", monospace';
    ctx.fillText(
      `${formatPKR(estimate.estimatedMaterialMin)} - ${formatPKR(estimate.estimatedMaterialMax)}`,
      rightBoxX + 28,
      cursorY + 110
    );

    cursorY += rateBoxH + 28;

    // Materials itemized box (up to 4 items)
    const items = estimate.materialsNeeded.slice(0, 4);
    if (items.length > 0) {
      const listH = 66 + items.length * 58;
      ctx.fillStyle = "#FFFFFF";
      drawRoundedRect(ctx, cardX + 48, cursorY, cardW - 96, listH, 22);
      ctx.fill();
      ctx.strokeStyle = "#E2E8F0";
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.fillStyle = "#475569";
      ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText("ZAROORI SAMAN · ضروری سامان", cardX + 76, cursorY + 42);

      items.forEach((mat, idx) => {
        const rowY = cursorY + 86 + idx * 56;
        ctx.textAlign = "left";
        ctx.fillStyle = "#0F172A";
        ctx.font = '600 24px "Plus Jakarta Sans", system-ui, sans-serif';
        const label =
          mat.item.length > 36 ? `${mat.item.slice(0, 33)}...` : mat.item;
        ctx.fillText(`• ${label}`, cardX + 76, rowY);

        ctx.textAlign = "right";
        ctx.fillStyle = "#047857";
        ctx.font = '700 26px "JetBrains Mono", monospace';
        ctx.fillText(formatPKR(mat.approxCost), cardX + cardW - 76, rowY);
      });

      cursorY += listH + 26;
    }

    // Highlighted Total Estimate Bar
    const totalBarH = 132;
    ctx.fillStyle = "#064E3B";
    drawRoundedRect(ctx, cardX + 48, cursorY, cardW - 96, totalBarH, 24);
    ctx.fill();

    ctx.textAlign = "left";
    ctx.fillStyle = "#A7F3D0";
    ctx.font = '700 24px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText("KUL ANDAZAN KHARCHA · کل اندازاً خرچہ", cardX + 80, cursorY + 48);

    ctx.fillStyle = "#FFFFFF";
    ctx.font = '700 42px "JetBrains Mono", monospace';
    ctx.fillText(
      `${formatPKR(totalMin)} – ${formatPKR(totalMax)}`,
      cardX + 80,
      cursorY + 102
    );

    // Worker Signature Footer
    ctx.textAlign = "left";
    ctx.fillStyle = "#334155";
    ctx.font = '700 24px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      `Karigar: ${workerProfile.name} (${workerProfile.trade})${workerProfile.phone ? ` · ${workerProfile.phone}` : ""}`,
      cardX + 48,
      cardY + cardH - 76
    );

    ctx.textAlign = "center";
    ctx.fillStyle = "#047857";
    ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      "Meri Awaaz Pakistan · Mehnat-Kashon ka Digital Saathi",
      canvas.width / 2,
      cardY + cardH - 36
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

export function EstimateCardModal({
  isOpen,
  estimate,
  problemPhotoUrl,
  spokenNote,
  workerProfile,
  voiceEnabled,
  onClose,
}: EstimateCardModalProps) {
  const [copied, setCopied] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [isSharingImage, setIsSharingImage] = useState(false);
  const [shareToast, setShareToast] = useState<{
    urdu: string;
    roman: string;
  } | null>(null);

  useEffect(() => {
    setShareToast(null);
  }, [isOpen, estimate?.jobTitle]);

  if (!isOpen || !estimate) return null;

  const totalMin = estimate.estimatedLaborMin + estimate.estimatedMaterialMin;
  const totalMax = estimate.estimatedLaborMax + estimate.estimatedMaterialMax;
  const dateText = new Date().toLocaleDateString("en-PK", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  const fullSpeech = `یہ میری آواز کی ریٹ پرچی ہے۔ کام: ${estimate.jobTitleUrdu}۔ مزدوری اندازاً ${numberToUrduWords(estimate.estimatedLaborMin)} سے ${numberToUrduWords(estimate.estimatedLaborMax)} روپے، اور سامان کا خرچ ${numberToUrduWords(estimate.estimatedMaterialMin)} سے ${numberToUrduWords(estimate.estimatedMaterialMax)} روپے ہے۔ کل اندازاً خرچہ ${numberToUrduWords(totalMin)} سے ${numberToUrduWords(totalMax)} روپے بنتا ہے۔`;

  const whatsappMessage = [
    `*Meri Awaaz — Rate Parchi (تخمینہ پرچی)*`,
    `Tareekh: ${dateText}`,
    `Karigar: ${workerProfile.name} (${workerProfile.trade})${workerProfile.phone ? ` · ${workerProfile.phone}` : ""}`,
    `Kaam: ${estimate.jobTitle} (${estimate.jobTitleUrdu})`,
    spokenNote?.trim() ? `Tafseel: ${spokenNote.trim()}` : null,
    `Mazdoori: ${formatPKR(estimate.estimatedLaborMin)} – ${formatPKR(estimate.estimatedLaborMax)}`,
    `Saman Kharch: ${formatPKR(estimate.estimatedMaterialMin)} – ${formatPKR(estimate.estimatedMaterialMax)}`,
    `Kul Andazan Kharcha: ${formatPKR(totalMin)} – ${formatPKR(totalMax)}`,
  ]
    .filter(Boolean)
    .join("\n");

  const handleShareOnWhatsApp = async () => {
    if (isSharingImage) return;
    setIsSharingImage(true);
    setShareToast(null);

    try {
      const blob = await renderEstimateCanvasBlob(
        estimate,
        problemPhotoUrl,
        workerProfile,
        spokenNote
      );
      if (!blob) throw new Error("Estimate image generation failed");

      const file = new File([blob], "rate-parchi.png", { type: "image/png" });

      if (
        typeof navigator !== "undefined" &&
        typeof navigator.canShare === "function" &&
        typeof navigator.share === "function" &&
        navigator.canShare({ files: [file] })
      ) {
        try {
          await navigator.share({
            files: [file],
            title: "Meri Awaaz — Rate Parchi",
            text: whatsappMessage,
          });
          setShareToast({
            urdu: "ریٹ پرچی واٹس ایپ کے لیے شیئر کر دی گئی ہے۔",
            roman: "Rate Parchi share sheet par bhej di gayi hai!",
          });
          return;
        } catch (shareErr) {
          if (shareErr instanceof DOMException && shareErr.name === "AbortError") {
            return;
          }
        }
      }

      triggerFileDownload(blob, "rate-parchi.png");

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
        ? "ریٹ پرچی کی تصویر کاپی اور ڈاؤن لوڈ ہو گئی ہے، واٹس ایپ پر گاہک کو بھیج دیں"
        : "ریٹ پرچی کی تصویر ڈاؤن لوڈ ہو گئی ہے، واٹس ایپ پر گاہک کو بھیج دیں";

      setShareToast({
        urdu: urduToast,
        roman: copiedToClipboard
          ? "rate-parchi.png download aur clipboard par copy ho gayi — WhatsApp par paste kar dein!"
          : "rate-parchi.png download ho gayi — WhatsApp par attach kar ke gahak ko bhej dein!",
      });

      void speakUrduAudio(urduToast, {
        key: "estimate-parchi-toast",
        enabled: voiceEnabled,
      });
    } finally {
      setIsSharingImage(false);
    }
  };

  const handleDownloadImage = async () => {
    const blob = await renderEstimateCanvasBlob(
      estimate,
      problemPhotoUrl,
      workerProfile,
      spokenNote
    );
    if (!blob) return;
    triggerFileDownload(blob, "rate-parchi.png");
    setDownloaded(true);
    setTimeout(() => setDownloaded(false), 2400);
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rate-parchi-title"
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
        <div className="flex items-center justify-between px-5 py-3.5 bg-emerald-800 text-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-emerald-600 border-2 border-white flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0">
              <h2
                id="rate-parchi-title"
                className="text-base sm:text-lg font-bold leading-tight truncate"
              >
                Meri Awaaz — Rate Parchi
              </h2>
              <p className="font-urdu text-xs sm:text-sm text-emerald-100">
                گاہک کے لیے واٹس ایپ تخمینہ پرچی
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <SpeakButton
              id="est-parchi-full-speak"
              text={fullSpeech}
              label="Listen to full Rate Parchi"
              size="md"
              tone="dark"
            />
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] rounded-xl bg-emerald-700 hover:bg-emerald-600 flex items-center justify-center text-white transition-colors"
              aria-label="Close Rate Parchi"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Preview Slip Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          <div className="rounded-2xl border-2 border-dashed border-emerald-200 bg-emerald-50/35 p-4 space-y-4">
            {/* Problem Photo + Title */}
            <div className="flex items-start gap-3">
              {problemPhotoUrl && (
                <img
                  src={problemPhotoUrl}
                  alt={estimate.jobTitle}
                  referrerPolicy="no-referrer"
                  className="w-20 h-20 rounded-xl object-cover border border-emerald-200 shrink-0"
                />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold text-emerald-700">
                  Meri Awaaz · {dateText}
                </p>
                <p className="text-base font-bold text-slate-900 leading-snug mt-0.5">
                  {estimate.jobTitle}
                </p>
                <p
                  className="font-urdu text-sm font-semibold text-emerald-900 mt-0.5"
                  dir="rtl"
                >
                  {estimate.jobTitleUrdu}
                </p>
              </div>
            </div>

            {spokenNote?.trim() && (
              <p className="text-xs text-slate-700 bg-white rounded-xl border border-slate-200 px-3 py-2">
                <span className="font-bold text-slate-900">Tafseel: </span>
                {spokenNote.trim()}
              </p>
            )}

            {/* Breakdown */}
            <div className="space-y-2 border-t border-emerald-200 pt-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-700">
                  Mazdoori · مزدوری
                </span>
                <span className="tabular-pkr font-bold text-emerald-800">
                  {formatPKR(estimate.estimatedLaborMin)} –{" "}
                  {formatPKR(estimate.estimatedLaborMax)}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-700">
                  Saman Kharch · سامان
                </span>
                <span className="tabular-pkr font-bold text-slate-900">
                  {formatPKR(estimate.estimatedMaterialMin)} –{" "}
                  {formatPKR(estimate.estimatedMaterialMax)}
                </span>
              </div>

              {estimate.materialsNeeded.length > 0 && (
                <div className="rounded-xl bg-white border border-slate-200 p-2.5 space-y-1">
                  <p className="text-[11px] font-bold text-slate-500">
                    Zaroori Saman:
                  </p>
                  {estimate.materialsNeeded.slice(0, 4).map((m, idx) => (
                    <div
                      key={`${m.item}-${idx}`}
                      className="flex items-center justify-between gap-2 text-xs text-slate-700"
                    >
                      <span className="truncate">{m.item}</span>
                      <span className="tabular-pkr font-bold text-emerald-800 shrink-0">
                        {formatPKR(m.approxCost)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="rounded-xl bg-emerald-800 text-white p-3 flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold text-emerald-200">
                    Kul Andazan Kharcha
                  </p>
                  <p className="font-urdu text-xs text-emerald-100">
                    کل اندازاً خرچہ
                  </p>
                </div>
                <span className="tabular-pkr text-base sm:text-lg font-bold">
                  {formatPKR(totalMin)} – {formatPKR(totalMax)}
                </span>
              </div>
            </div>

            <p className="text-xs font-semibold text-slate-600 pt-1">
              Karigar: {workerProfile.name} ({workerProfile.trade})
              {workerProfile.phone ? ` · ${workerProfile.phone}` : ""}
            </p>
          </div>

          {shareToast && (
            <div
              role="status"
              className="rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-3.5 flex items-start justify-between gap-2.5 text-emerald-950"
            >
              <div className="space-y-1">
                <p
                  className="font-urdu text-sm font-bold text-emerald-900"
                  dir="rtl"
                >
                  {shareToast.urdu}
                </p>
                <p className="text-xs font-semibold text-emerald-800">
                  {shareToast.roman}
                </p>
              </div>
              <SpeakButton
                id="est-parchi-toast-speak"
                text={shareToast.urdu}
                label="Listen to share confirmation"
                tone="emerald"
              />
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-4 border-t border-slate-100 bg-white space-y-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleShareOnWhatsApp}
              disabled={isSharingImage}
              className="flex-1 min-h-[52px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 active:scale-[0.99] text-white font-bold text-sm sm:text-base flex items-center justify-center gap-2 shadow-sm transition-all"
            >
              {isSharingImage ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin shrink-0" />
                  <span>Rate Parchi Ban Rahi Hai...</span>
                </>
              ) : (
                <>
                  <MessageCircle className="w-5 h-5 shrink-0" />
                  <span>WhatsApp Par Bhejein</span>
                  <span className="font-urdu text-xs sm:text-sm font-normal text-emerald-100">
                    (تصویر بھیجیں)
                  </span>
                </>
              )}
            </button>
            <SpeakButton
              id="est-parchi-btn-whatsapp"
              text="یہ ہرا بٹن دبا کر تخمینہ پرچی کی تصویر واٹس ایپ پر گاہک کو بھیجیں یا اپنے فون میں محفوظ کریں۔"
              label="Explain WhatsApp share button"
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
                id="est-parchi-btn-photo"
                text="یہ بٹن دبا کر ریٹ پرچی کی تصویر اپنے فون میں محفوظ کریں۔"
                label="Explain download PNG button"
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
                id="est-parchi-btn-copy"
                text="یہ بٹن دبا کر ریٹ پرچی کی تحریر کاپی کریں۔"
                label="Explain copy quote text button"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
