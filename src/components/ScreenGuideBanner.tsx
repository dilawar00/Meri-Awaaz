import { SpeakButton } from "./SpeakButton";

interface ScreenGuideBannerProps {
  guideId: string;
  screenTitle: string;
  screenTitleUrdu: string;
  titleSpeechText: string;
  guideTextUrdu: string;
}

export function ScreenGuideBanner({
  guideId,
  screenTitle,
  screenTitleUrdu,
  guideTextUrdu,
}: ScreenGuideBannerProps) {
  return (
    <div className="flex items-center justify-between gap-3 px-0.5">
      <div className="min-w-0 flex items-baseline gap-2 flex-wrap">
        <h2 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900">
          {screenTitle}
        </h2>
        <span
          className="font-urdu text-sm sm:text-base font-semibold text-emerald-800"
          dir="rtl"
        >
          {screenTitleUrdu}
        </span>
      </div>

      <SpeakButton
        id={guideId}
        text={guideTextUrdu}
        label={`Listen to ${screenTitle} guide`}
        size="md"
        tone="emerald"
      />
    </div>
  );
}
