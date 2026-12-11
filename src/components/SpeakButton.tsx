import { useEffect, useState } from "react";
import { Loader2, Square, Volume2 } from "lucide-react";
import {
  getSpeechState,
  speakUrduAudio,
  subscribeSpeechState,
  type SpeechStateSnapshot,
} from "../utils/speech";

import type { AppLanguage } from "../types";

interface SpeakButtonProps {
  id: string;
  text: string;
  label: string;
  size?: "sm" | "md";
  tone?: "light" | "emerald" | "dark" | "red";
  language?: AppLanguage;
  skipTranslation?: boolean;
  className?: string;
}

export function SpeakButton({
  id,
  text,
  label,
  size = "sm",
  tone = "light",
  language,
  skipTranslation = false,
  className = "",
}: SpeakButtonProps) {
  const [speech, setSpeech] = useState<SpeechStateSnapshot>(() => getSpeechState());

  useEffect(() => {
    return subscribeSpeechState(setSpeech);
  }, []);

  const isThisActive = speech.activeKey === id && speech.status !== "idle";
  const isLoading = speech.activeKey === id && speech.status === "loading";
  const isPlaying = speech.activeKey === id && speech.status === "playing";

  const sizeClasses =
    size === "md"
      ? "min-h-[44px] min-w-[44px]"
      : "min-h-[38px] min-w-[38px]";

  const toneClasses =
    isThisActive
      ? "bg-emerald-700 border-emerald-700 text-white shadow-xs"
      : tone === "dark"
        ? "bg-emerald-700/80 hover:bg-emerald-600 border-emerald-500/40 text-white"
        : tone === "emerald"
          ? "bg-emerald-100 hover:bg-emerald-200 border-emerald-300 text-emerald-900"
          : tone === "red"
            ? "bg-red-100 hover:bg-red-200 border-red-300 text-red-900"
            : "bg-slate-100 hover:bg-emerald-100 border-slate-200 hover:border-emerald-300 text-emerald-800";

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        void speakUrduAudio(text, {
          key: id,
          enabled: true,
          language,
          skipTranslation,
        });
      }}
      aria-label={label}
      title={isPlaying ? "Rokhein / روکیں" : "Sunain / سنیں"}
      className={`${sizeClasses} rounded-xl border flex items-center justify-center shrink-0 transition-colors ${toneClasses} ${className}`}
    >
      {isLoading ? (
        <Loader2 className="w-4 h-4 animate-spin" />
      ) : isPlaying ? (
        <Square className="w-3.5 h-3.5 fill-current" />
      ) : (
        <Volume2 className="w-4 h-4" />
      )}
    </button>
  );
}
