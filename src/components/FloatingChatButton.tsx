import { MessageCircle } from "lucide-react";

interface FloatingChatButtonProps {
  unreadCount: number;
  onClick: () => void;
}

export function FloatingChatButton({
  unreadCount,
  onClick,
}: FloatingChatButtonProps) {
  const badgeText = unreadCount > 99 ? "99+" : String(unreadCount);

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={
        unreadCount > 0
          ? `Messages / Guftagu (${unreadCount} unread)`
          : "Messages / Guftagu"
      }
      title="Messages / گفتگو"
      className="fixed right-4 sm:right-6 bottom-[calc(90px+env(safe-area-inset-bottom,0px))] z-[35] w-14 h-14 rounded-full bg-emerald-700 hover:bg-emerald-800 active:scale-95 text-white border-2 border-white shadow-[0_10px_25px_-5px_rgba(4,120,87,0.45)] flex items-center justify-center transition-all focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-300"
    >
      <MessageCircle className="w-6 h-6 shrink-0" />

      {unreadCount > 0 && (
        <span
          aria-hidden="true"
          className="absolute -top-1 -right-1 min-w-[22px] h-[22px] px-1.5 rounded-full bg-rose-600 text-white text-[11px] font-extrabold leading-none flex items-center justify-center border-2 border-white shadow-sm tabular-nums"
        >
          {badgeText}
        </span>
      )}
    </button>
  );
}
