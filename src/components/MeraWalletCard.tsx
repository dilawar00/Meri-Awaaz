import { Clock, TrendingUp, Wallet } from "lucide-react";
import type { CompletedJobRecord, KhataEntry } from "../types";
import { formatPKR, numberToUrduWords } from "../utils/speech";
import { SpeakButton } from "./SpeakButton";

interface MeraWalletCardProps {
  khataEntries: KhataEntry[];
  completedJobs: CompletedJobRecord[];
  speakIdPrefix?: string;
}

export function MeraWalletCard({
  khataEntries,
  completedJobs,
  speakIdPrefix = "wallet",
}: MeraWalletCardProps) {
  const khataIds = new Set(khataEntries.map((item) => item.id));
  const khataSourceJobIds = new Set(
    khataEntries.map((item) => item.sourceJobId).filter(Boolean)
  );
  const uniqueCompletedJobs = completedJobs.filter(
    (job) => !khataIds.has(job.id) && !khataSourceJobIds.has(job.jobId)
  );

  const khataOnlyPaid = khataEntries.reduce(
    (sum, item) =>
      !item.sourceJobId ? sum + (Number(item.paidAmount) || 0) : sum,
    0
  );
  const kaamDhoondoKhataPaid = khataEntries.reduce(
    (sum, item) =>
      item.sourceJobId ? sum + (Number(item.paidAmount) || 0) : sum,
    0
  );
  const legacyCompletedPaid = uniqueCompletedJobs.reduce(
    (sum, job) => sum + (Number(job.amount) || 0),
    0
  );
  const completedJobsTotal = kaamDhoondoKhataPaid + legacyCompletedPaid;
  const khataPaidTotal = khataOnlyPaid;
  const kulKamayi = khataPaidTotal + completedJobsTotal;

  const baqiPendingTotal = khataEntries.reduce(
    (sum, item) => sum + (Number(item.pendingAmount) || 0),
    0
  );
  const pendingCount = khataEntries.filter((item) => item.pendingAmount > 0).length;

  const totalWords = numberToUrduWords(kulKamayi);
  const khataWords = numberToUrduWords(khataPaidTotal);
  const jobsWords = numberToUrduWords(completedJobsTotal);
  const pendingWords = numberToUrduWords(baqiPendingTotal);

  const walletSpeech =
    completedJobsTotal > 0
      ? `آپ کے میرا والٹ میں کل کمائی ${totalWords} روپے ہے۔ جس میں حساب کتاب سے وصول ${khataWords} روپے اور کام ڈھونڈو سے وصول ${jobsWords} روپے شامل ہیں۔ باقی لینے والے ${pendingWords} روپے ہیں۔`
      : `آپ کے میرا والٹ میں کل کمائی ${totalWords} روپے ہے، اور باقی لینے والے ${pendingWords} روپے ہیں۔`;

  return (
    <section
      aria-label="Mera Wallet — Kul Kamayi"
      className="relative overflow-hidden rounded-2xl border-2 border-amber-400/90 bg-gradient-to-br from-emerald-700 via-emerald-800 to-emerald-950 p-5 text-white shadow-md"
    >
      {/* Subtle Golden Top Hairline */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-amber-300 via-amber-400 to-amber-200"
      />

      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-amber-300 to-amber-500 text-emerald-950 flex items-center justify-center shrink-0 shadow-xs">
            <Wallet className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-white leading-tight truncate">
              Mera Wallet — Kul Kamayi
            </h2>
            <p
              className="font-urdu text-sm font-semibold text-amber-200 leading-snug"
              dir="rtl"
            >
              میرا والٹ · کل کمائی اور باقی حساب
            </p>
          </div>
        </div>

        <SpeakButton
          id={`${speakIdPrefix}-mera-wallet-speak`}
          text={walletSpeech}
          label="Listen to Mera Wallet total earnings and pending amount"
          size="md"
          tone="dark"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Kul Kamayi (Khata Paid + Completed Jobs) */}
        <div className="rounded-xl bg-emerald-950/55 border border-amber-300/45 p-4 flex flex-col justify-between gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-amber-200">
                Kul Kamayi · کل کمائی
              </p>
            </div>
            <TrendingUp className="w-4 h-4 text-amber-300 shrink-0" />
          </div>
          <p className="tabular-pkr text-2xl sm:text-3xl font-bold text-amber-300 tracking-tight">
            {formatPKR(kulKamayi)}
          </p>
          <p className="text-[11px] font-medium text-emerald-100/90">
            Khata Wasool: {formatPKR(khataPaidTotal)} · Kaam Dhoondo:{" "}
            {formatPKR(completedJobsTotal)}
          </p>
        </div>

        {/* Baqi Lenay Walay (Pending PKR) */}
        <div className="rounded-xl bg-white/10 border border-white/20 p-4 flex flex-col justify-between gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-emerald-100">
                Baqi Lenay Walay · باقی لینے والے
              </p>
            </div>
            <Clock className="w-4 h-4 text-amber-200 shrink-0" />
          </div>
          <p className="tabular-pkr text-2xl sm:text-3xl font-bold text-white tracking-tight">
            {formatPKR(baqiPendingTotal)}
          </p>
          <p className="text-[11px] font-medium text-emerald-100/85">
            {pendingCount > 0
              ? `${pendingCount} gahakon se baqi wasool karna hai`
              : "Sab gahakon ka hisaab saaf hai"}
          </p>
        </div>
      </div>
    </section>
  );
}
