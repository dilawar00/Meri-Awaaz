import { useEffect, useState } from "react";
import { Volume2 } from "lucide-react";
import type { AppLanguage } from "../types";
import {
  APP_LANGUAGES,
  getAppLanguage,
  setAppLanguage,
  speakUrduAudio,
  subscribeAppLanguage,
} from "../utils/speech";

interface LanguageBarProps {
  voiceEnabled: boolean;
}

export function LanguageBar({ voiceEnabled }: LanguageBarProps) {
  const [selectedLang, setSelectedLang] = useState<AppLanguage>(() =>
    getAppLanguage()
  );

  useEffect(() => {
    return subscribeAppLanguage(setSelectedLang);
  }, []);

  const handleSelectLanguage = (option: (typeof APP_LANGUAGES)[number]) => {
    setAppLanguage(option.id);
    void speakUrduAudio(option.welcomeSpeech, {
      key: `lang-switch-${option.id}`,
      enabled: voiceEnabled,
      language: option.speechLang,
      skipTranslation: true,
    });
  };

  return (
    <div
      className="inline-flex items-center gap-0.5 p-1 rounded-full bg-slate-100 border border-slate-200/90 max-w-full overflow-x-auto no-scrollbar"
      role="region"
      aria-label="Zabaan / Voice Language Selector"
    >
      {APP_LANGUAGES.map((lang) => {
        const isActive = selectedLang === lang.id;
        const showSpeaker = lang.id === "sindhi" || isActive;
        return (
          <button
            key={lang.id}
            type="button"
            onClick={() => handleSelectLanguage(lang)}
            aria-pressed={isActive}
            title={
              lang.id === "sindhi"
                ? "Sindhi (سنڌي) · Voice & Speaker"
                : lang.label
            }
            className={`min-h-[34px] px-2.5 sm:px-3 py-1 rounded-full text-[11px] sm:text-xs font-bold leading-none whitespace-nowrap shrink-0 inline-flex items-center gap-1 transition-all ${
              lang.id === "auto" ? "" : "font-urdu"
            } ${
              isActive
                ? "bg-white text-emerald-800 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <span>{lang.native}</span>
            {showSpeaker && (
              <Volume2
                className={`w-3.5 h-3.5 shrink-0 ${
                  isActive ? "text-emerald-700" : "text-slate-500"
                }`}
                aria-hidden="true"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
