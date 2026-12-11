import { useEffect } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { MessageCircle, Mic, User, X } from "lucide-react";
import type { ChatMessage, ChatPeer } from "../types";
import { SpeakButton } from "./SpeakButton";

export interface IncomingMessageNotification {
  message: ChatMessage;
  peer: ChatPeer;
}

interface MessageNotificationBannerProps {
  notification: IncomingMessageNotification | null;
  onReply: (peer: ChatPeer) => void;
  onDismiss: () => void;
}

export function MessageNotificationBanner({
  notification,
  onReply,
  onDismiss,
}: MessageNotificationBannerProps) {
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    if (!notification) return;
    const timer = window.setTimeout(() => {
      onDismiss();
    }, 12000);
    return () => window.clearTimeout(timer);
  }, [notification?.message.id, onDismiss]);

  const roleLabel =
    notification?.peer.role === "customer" ? "Gahak" : "Karigar";
  const senderName =
    notification?.peer.name || notification?.message.senderName || "Saathi";
  const previewText = notification?.message.text || "";
  const urduPreviewText =
    notification?.message.textUrdu &&
    notification.message.textUrdu !== notification.message.text
      ? notification.message.textUrdu
      : "";
  const spokenUrduPreview = notification
    ? `${senderName} نے پیغام بھیجا ہے: ${
        notification.message.textUrdu || notification.message.text
      }`
    : "";

  return (
    <AnimatePresence>
      {notification && (
        <motion.div
          key={notification.message.id}
          role="status"
          aria-live="polite"
          initial={
            prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -32 }
          }
          animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -24 }}
          transition={{ duration: 0.24, ease: "easeOut" }}
          className="fixed top-3 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-1.25rem)] max-w-lg"
        >
          <div className="bg-white/95 backdrop-blur-md border-2 border-emerald-600 rounded-2xl shadow-[0_18px_40px_-10px_rgba(6,78,59,0.28)] p-3.5 space-y-2.5">
            {/* Header Row: Avatar + Sender & Role + Close */}
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-full border-2 border-emerald-600 bg-emerald-50 flex items-center justify-center overflow-hidden shrink-0">
                  {notification.peer.avatarUrl ? (
                    <img
                      src={notification.peer.avatarUrl}
                      alt={senderName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <User className="w-5 h-5 text-emerald-800" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-950 leading-snug truncate">
                    {senderName} ({roleLabel}) ne message kiya hai
                  </p>
                  <p
                    className="font-urdu text-xs text-emerald-800 leading-tight"
                    dir="rtl"
                  >
                    نیا پیغام آیا ہے
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onDismiss}
                aria-label="Dismiss notification"
                className="min-h-[38px] min-w-[38px] rounded-xl hover:bg-slate-100 text-slate-500 hover:text-slate-800 flex items-center justify-center shrink-0 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Message Preview */}
            <div className="rounded-xl bg-emerald-50/75 border border-emerald-200/80 px-3 py-2 space-y-1">
              <div className="flex items-start gap-1.5 min-w-0">
                {notification.message.kind === "voice" && (
                  <Mic className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                )}
                <p className="text-xs sm:text-sm font-semibold text-slate-900 line-clamp-2 break-words">
                  {notification.message.kind === "voice"
                    ? `Voice Note (${notification.message.durationSeconds || 2}s): ${previewText}`
                    : previewText}
                </p>
              </div>
              {urduPreviewText && (
                <p
                  className="font-urdu text-xs sm:text-sm text-emerald-950 line-clamp-1"
                  dir="rtl"
                >
                  {urduPreviewText}
                </p>
              )}
            </div>

            {/* Action Row: Speaker Button (Puck Urdu Voice) + Jawab Dein (Reply) */}
            <div className="flex items-center gap-2">
              <SpeakButton
                id={`popup-speak-${notification.message.id}`}
                text={spokenUrduPreview}
                label={`Listen to message from ${senderName} in Urdu`}
                size="md"
                tone="emerald"
                language="urdu"
              />
              <span className="text-[11px] font-semibold text-slate-600 hidden sm:inline whitespace-nowrap">
                Sunain
              </span>
              <button
                type="button"
                onClick={() => onReply(notification.peer)}
                className="flex-1 min-h-[44px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 active:scale-[0.98] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 whitespace-nowrap shadow-xs transition-all"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span>Jawab Dein (Reply)</span>
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
