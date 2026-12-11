import { ChevronRight, MessageCircle, Mic, User, X } from "lucide-react";
import type { ChatMessage, ChatPeer } from "../types";
import { formatRelativeAgo } from "../services/firestoreService";
import { SpeakButton } from "./SpeakButton";

export interface ConversationThread {
  peer: ChatPeer;
  lastMessage: ChatMessage;
  unreadCount: number;
}

interface MessagesDrawerModalProps {
  isOpen: boolean;
  currentUserId: string;
  conversations: ConversationThread[];
  onSelectConversation: (peer: ChatPeer) => void;
  onClose: () => void;
}

export function MessagesDrawerModal({
  isOpen,
  currentUserId,
  conversations,
  onSelectConversation,
  onClose,
}: MessagesDrawerModalProps) {
  if (!isOpen) return null;

  const totalUnread = conversations.reduce(
    (sum, item) => sum + item.unreadCount,
    0
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end bg-slate-950/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Messages / Guftagu"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md h-[84vh] sm:h-full bg-slate-50 rounded-t-3xl sm:rounded-t-none sm:rounded-l-3xl shadow-2xl border-t sm:border-t-0 sm:border-l border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          aria-hidden="true"
          className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-2.5 mb-1 sm:hidden shrink-0"
        />

        <header className="bg-emerald-800 text-white px-4 py-3.5 flex items-center justify-between gap-2 shrink-0 shadow-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-full bg-emerald-700 border border-emerald-400/50 flex items-center justify-center shrink-0">
              <MessageCircle className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold truncate">
                  Messages / Guftagu
                </h2>
                {totalUnread > 0 && (
                  <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-rose-600 text-white text-[11px] font-extrabold inline-flex items-center justify-center tabular-nums">
                    {totalUnread > 99 ? "99+" : totalUnread}
                  </span>
                )}
              </div>
              <p
                className="font-urdu text-sm text-emerald-100 leading-tight"
                dir="rtl"
              >
                گفتگو — تمام پیغامات
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <SpeakButton
              id="guftagu-drawer-guide"
              text="یہ آپ کی گفتگو کی فہرست ہے۔ کسی بھی گاہک یا کاریگر کے نام پر دبا کر فوراً بات کریں۔"
              label="Listen to Messages drawer guide"
              tone="dark"
              language="urdu"
            />
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Messages drawer"
              className="min-h-[44px] min-w-[44px] rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
          {conversations.length === 0 ? (
            <div className="bg-white rounded-2xl border border-emerald-200/80 p-6 text-center space-y-3 my-6 shadow-xs">
              <div className="w-12 h-12 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto">
                <MessageCircle className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-bold text-slate-900">
                  Abhi koi guftagu shuru nahi hui
                </p>
                <p className="font-urdu text-sm text-emerald-900" dir="rtl">
                  ابھی کوئی پیغام نہیں ہے۔ جب کسی گاہک یا کاریگر سے بات ہوگی تو یہاں نظر آئے گی۔
                </p>
              </div>
              <div className="flex justify-center pt-1">
                <SpeakButton
                  id="guftagu-empty-guide"
                  text="ابھی کوئی پیغام موجود نہیں ہے۔ جب کوئی گاہک یا کاریگر آپ کو پیغام بھیجے گا تو آپ کو یہاں فوراً نظر آئے گا۔"
                  label="Listen to empty conversations explanation"
                  tone="emerald"
                  language="urdu"
                />
              </div>
            </div>
          ) : (
            conversations.map(({ peer, lastMessage, unreadCount }) => {
              const isFromMe = lastMessage.senderUserId === currentUserId;
              const roleLabel =
                peer.role === "customer"
                  ? "Gahak · گاہک"
                  : peer.availabilityStatus === "booked"
                    ? "Karigar · Booked"
                    : peer.availabilityStatus === "offline"
                      ? "Karigar · Offline"
                      : "Karigar · Online";

              const statusDotClass =
                peer.role === "customer"
                  ? "bg-emerald-500"
                  : peer.availabilityStatus === "booked"
                    ? "bg-amber-500"
                    : peer.availabilityStatus === "offline"
                      ? "bg-rose-500"
                      : "bg-emerald-500";

              const hasUrduAlt =
                Boolean(lastMessage.textUrdu) &&
                lastMessage.textUrdu !== lastMessage.text;

              return (
                <button
                  key={peer.userId}
                  type="button"
                  onClick={() => onSelectConversation(peer)}
                  className={`w-full text-left min-h-[76px] p-3.5 rounded-2xl border transition-colors flex items-center gap-3 active:scale-[0.99] ${
                    unreadCount > 0
                      ? "bg-emerald-50/90 border-emerald-300 hover:bg-emerald-50 shadow-xs"
                      : "bg-white border-slate-200 hover:border-emerald-300 hover:bg-slate-50"
                  }`}
                >
                  <div className="relative shrink-0">
                    <div className="w-12 h-12 rounded-full border-2 border-emerald-200 bg-emerald-50 flex items-center justify-center overflow-hidden">
                      {peer.avatarUrl ? (
                        <img
                          src={peer.avatarUrl}
                          alt={peer.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <User className="w-6 h-6 text-emerald-800" />
                      )}
                    </div>
                    <span
                      aria-hidden="true"
                      className={`absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full border-2 border-white ${statusDotClass}`}
                    />
                  </div>

                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-bold text-slate-950 truncate">
                        {peer.name}
                      </p>
                      <span className="text-[11px] font-semibold text-slate-500 whitespace-nowrap shrink-0">
                        {formatRelativeAgo(lastMessage.createdAt)}
                      </span>
                    </div>

                    <p className="text-[11px] font-semibold text-emerald-800 truncate">
                      {roleLabel}
                      {peer.subtitle ? ` · ${peer.subtitle}` : ""}
                    </p>

                    <div className="flex items-center gap-1.5 text-xs text-slate-700 min-w-0">
                      {lastMessage.kind === "voice" && (
                        <Mic className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      )}
                      <p
                        className={`truncate ${
                          unreadCount > 0 ? "font-bold text-slate-950" : ""
                        }`}
                      >
                        {isFromMe ? "Aap: " : ""}
                        {lastMessage.kind === "voice"
                          ? `Voice (${lastMessage.durationSeconds || 2}s): ${lastMessage.text}`
                          : lastMessage.text}
                      </p>
                    </div>

                    {hasUrduAlt && (
                      <p
                        className="font-urdu text-xs text-emerald-900/90 truncate"
                        dir="rtl"
                      >
                        {lastMessage.textUrdu}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {unreadCount > 0 && (
                      <span className="min-w-[24px] h-6 px-2 rounded-full bg-rose-600 text-white text-xs font-extrabold flex items-center justify-center tabular-nums shadow-xs">
                        {unreadCount > 99 ? "99+" : unreadCount}
                      </span>
                    )}
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
