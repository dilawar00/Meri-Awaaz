import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Loader2,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  ShieldCheck,
  Star,
  User,
  X,
} from "lucide-react";
import type {
  ChatMessage,
  ChatPeer,
  DirectoryWorker,
  JobListing,
  KarigarProfile,
  TradeCategory,
  WorkerAvailabilityStatus,
} from "../types";
import { formatPKR, numberToUrduWords, speakUrduAudio } from "../utils/speech";
import { TradeIllustrationSvg } from "./BrandIllustrations";
import { ScreenGuideBanner } from "./ScreenGuideBanner";
import { SpeakButton } from "./SpeakButton";

export interface PostCustomerJobPayload {
  trade: JobListing["trade"];
  title: string;
  area: string;
  city: string;
  payAmount: number;
  description: string;
  phone: string;
  targetWorkerUserId?: string;
}

interface WorkerMandiViewProps {
  directoryWorkers: DirectoryWorker[];
  jobs?: JobListing[];
  ownProfile?: KarigarProfile;
  chatMessages?: ChatMessage[];
  voiceEnabled?: boolean;
  customerArea?: string;
  onOpenWorkerProfile: (profile: KarigarProfile) => void;
  onPostJob?: (payload: PostCustomerJobPayload) => Promise<void>;
  onOpenChat?: (peer: ChatPeer) => void;
}

const MANDI_CATEGORIES: Array<{
  id: TradeCategory;
  title: string;
  urdu: string;
  subtitle: string;
  speech: string;
}> = [
  {
    id: "All",
    title: "Sab Karigar",
    urdu: "سب کاریگر",
    subtitle: "Har Qisam",
    speech: "سب کاریگر دیکھیں، یعنی ہر قسم کے تصدیق شدہ کاریگر۔",
  },
  {
    id: "Electrician",
    title: "Electrician",
    urdu: "بجلی",
    subtitle: "Wiring · UPS",
    speech: "بجلی کا کام کرنے والے الیکٹریشن کاریگر دیکھیں۔",
  },
  {
    id: "Plumber",
    title: "Plumber",
    urdu: "پلمبر",
    subtitle: "Pipe · Geyser",
    speech: "پانی کے پائپ، ٹینکی اور گیزر کا کام کرنے والے پلمبر دیکھیں۔",
  },
  {
    id: "Mason",
    title: "Mason",
    urdu: "مستری",
    subtitle: "Plaster · Tile",
    speech: "دیوار، پلستر اور ٹائل کا کام کرنے والے مستری دیکھیں۔",
  },
  {
    id: "Painter",
    title: "Painter",
    urdu: "پینٹر",
    subtitle: "Rang · Putty",
    speech: "گھر میں رنگ اور پینٹ کرنے والے پینٹر دیکھیں۔",
  },
  {
    id: "Technician",
    title: "Technician",
    urdu: "ٹیکنیشن / مکینک",
    subtitle: "AC · Fridge · Motor",
    speech: "اے سی، فریج، جنریٹر اور موٹر کے ٹیکنیشن اور مکینک دیکھیں۔",
  },
];

function getAvailabilityRank(status?: WorkerAvailabilityStatus): number {
  if (status === "booked") return 1;
  if (status === "offline") return 2;
  return 0;
}

function getAvailabilityBadge(status?: WorkerAvailabilityStatus): {
  dotColor: string;
  label: string;
  speech: string;
  badgeClass: string;
} {
  if (status === "booked") {
    return {
      dotColor: "bg-amber-500",
      label: "Booked",
      speech: "یہ کاریگر ابھی کسی کام پر بُکڈ ہیں",
      badgeClass: "bg-amber-50 border-amber-200 text-amber-900",
    };
  }
  if (status === "offline") {
    return {
      dotColor: "bg-rose-500",
      label: "Offline",
      speech: "یہ کاریگر ابھی آف لائن ہیں",
      badgeClass: "bg-rose-50 border-rose-200 text-rose-900",
    };
  }
  return {
    dotColor: "bg-emerald-500",
    label: "Abhi Farigh",
    speech: "یہ کاریگر ابھی فارغ ہیں اور کام کے لیے دستیاب ہیں",
    badgeClass: "bg-emerald-50 border-emerald-200 text-emerald-900",
  };
}

function toKarigarProfile(worker: DirectoryWorker): KarigarProfile {
  return {
    id: worker.id,
    userId: worker.userId,
    name: worker.name,
    nameUrdu: worker.nameUrdu,
    trade: worker.tradeLabel || worker.trade,
    tradeUrdu: worker.tradeUrdu,
    areaCity: worker.areaCity,
    areaCityUrdu: worker.areaCityUrdu,
    experience: worker.experience,
    experienceUrdu: worker.experienceUrdu,
    phone: worker.phone,
    avatarUrl: worker.avatarUrl,
    verifiedJobsCount: worker.verifiedJobsCount,
    sampleHistory: worker.recentWork,
    availabilityStatus: worker.availabilityStatus,
    liveAreaNote: worker.liveAreaNote,
    liveAreaNoteUrdu: worker.liveAreaNoteUrdu,
  };
}

export function mergeMandiWorkers(
  directoryWorkers: DirectoryWorker[]
): DirectoryWorker[] {
  const merged: DirectoryWorker[] = [];
  const seenKeys = new Set<string>();

  for (const w of directoryWorkers) {
    const key = w.userId || `${w.name.toLowerCase().trim()}|${w.phone.replace(/[^0-9]/g, "")}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    merged.push(w);
  }

  return merged;
}

export function WorkerMandiView({
  directoryWorkers,
  jobs = [],
  ownProfile,
  chatMessages = [],
  voiceEnabled = true,
  customerArea,
  onOpenWorkerProfile,
  onPostJob,
  onOpenChat,
}: WorkerMandiViewProps) {
  const [selectedCategory, setSelectedCategory] =
    useState<TradeCategory>("All");
  const [selectedCity, setSelectedCity] = useState<string>("All");
  const [hireWorker, setHireWorker] = useState<DirectoryWorker | null>(null);

  // Post / Send Job Request modal state
  const [showPostModal, setShowPostModal] = useState(false);
  const [targetWorker, setTargetWorker] = useState<DirectoryWorker | null>(null);
  const [jobTrade, setJobTrade] = useState<JobListing["trade"]>("Plumber");
  const [jobTitle, setJobTitle] = useState("");
  const [jobArea, setJobArea] = useState(customerArea || "");
  const [jobCity, setJobCity] = useState("Islamabad");
  const [jobPay, setJobPay] = useState("2500");
  const [jobDesc, setJobDesc] = useState("");
  const [isPostingJob, setIsPostingJob] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);
  const [hintBanner, setHintBanner] = useState<string | null>(null);

  const allWorkers = useMemo(
    () => mergeMandiWorkers(directoryWorkers),
    [directoryWorkers]
  );

  const myActiveJobs = useMemo(() => {
    const myUid = ownProfile?.userId;
    if (!myUid) return [];
    return jobs.filter(
      (j) => j.posterUserId === myUid && j.status !== "completed"
    );
  }, [jobs, ownProfile?.userId]);

  const dynamicCities = useMemo(() => {
    const citySet = new Set(["Islamabad", "Rawalpindi", "Lahore", "Karachi"]);
    for (const w of allWorkers) {
      const lastPart = w.areaCity.split(",").pop()?.trim();
      if (lastPart && lastPart.length > 2) citySet.add(lastPart);
    }
    return ["All", ...Array.from(citySet)];
  }, [allWorkers]);

  const filteredWorkers = useMemo(() => {
    return allWorkers
      .filter((worker) => {
        const tradeMatch =
          selectedCategory === "All" || worker.trade === selectedCategory;
        const cityMatch =
          selectedCity === "All" ||
          worker.areaCity.toLowerCase().includes(selectedCity.toLowerCase()) ||
          (worker.liveAreaNote || "")
            .toLowerCase()
            .includes(selectedCity.toLowerCase());
        return tradeMatch && cityMatch;
      })
      .sort(
        (a, b) =>
          getAvailabilityRank(a.availabilityStatus) -
          getAvailabilityRank(b.availabilityStatus)
      );
  }, [allWorkers, selectedCategory, selectedCity]);

  const openPostJobModal = (specificWorker?: DirectoryWorker | null) => {
    setTargetWorker(specificWorker || null);
    setJobTrade(specificWorker ? specificWorker.trade : "Plumber");
    setJobTitle("");
    setJobArea(ownProfile?.areaCity || customerArea || "");
    setJobPay("2500");
    setJobDesc("");
    setPostError(null);
    setShowPostModal(true);
  };

  const handleSubmitJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onPostJob) return;
    if (!jobTitle.trim() || !jobArea.trim()) {
      setPostError("Kaam ka naam aur ilaqa likhna zaroori hai.");
      return;
    }

    setIsPostingJob(true);
    setPostError(null);
    try {
      await onPostJob({
        trade: jobTrade,
        title: jobTitle.trim(),
        area: jobArea.trim(),
        city: jobCity,
        payAmount: Math.max(300, Math.round(Number(jobPay) || 2500)),
        description:
          jobDesc.trim() || "Fori kaam ke liye chat ya seedha call karein.",
        phone: ownProfile?.phone || "",
        targetWorkerUserId: targetWorker?.userId,
      });
      setShowPostModal(false);
      setTargetWorker(null);
      void speakUrduAudio(
        "آپ کا کام لائیو بورڈ پر لگ گیا ہے، قریبی کاریگر اب اسے قبول کر کے آپ سے بات کر سکتے ہیں۔",
        { key: `customer-job-posted-${Date.now()}`, enabled: voiceEnabled }
      );
    } catch (err) {
      setPostError(
        err instanceof Error ? err.message : "Kaam bhejne mein masla aaya."
      );
    } finally {
      setIsPostingJob(false);
    }
  };

  const openWorkerChat = (
    worker: DirectoryWorker,
    jobContext?: { jobId: string; jobTitle: string }
  ) => {
    if (!onOpenChat || !worker.userId) return;
    onOpenChat({
      userId: worker.userId,
      name: worker.name,
      nameUrdu: worker.nameUrdu,
      phone: worker.phone,
      avatarUrl: worker.avatarUrl,
      role: "worker",
      availabilityStatus: worker.availabilityStatus,
      subtitle: `${worker.tradeLabel || worker.trade} · ${worker.liveAreaNote || worker.areaCity}`,
      jobId: jobContext?.jobId,
      jobTitle: jobContext?.jobTitle,
    });
  };

  const getUnreadOrTotalMessages = (peerUserId?: string): number => {
    if (!peerUserId || !ownProfile?.userId) return 0;
    return chatMessages.filter(
      (m) =>
        (m.senderUserId === peerUserId &&
          m.recipientUserId === ownProfile.userId) ||
        (m.senderUserId === ownProfile.userId &&
          m.recipientUserId === peerUserId)
    ).length;
  };

  return (
    <div className="space-y-5">
      {/* Screen Guide Header */}
      <ScreenGuideBanner
        guideId="guide-worker-mandi"
        screenTitle="Worker Dhoondo · Active Jobs"
        screenTitleUrdu="مزدور منڈی · قریبی کاریگر"
        titleSpeechText="یہ مزدور منڈی ہے، یہاں آپ نیا کام پوسٹ کر سکتے ہیں اور لائیو کاریگروں سے چیٹ یا سیدھی کال پر بات کر سکتے ہیں۔"
        guideTextUrdu="یہ مزدور منڈی ہے، یہاں اوپر سے نیا کام لگائیں یا نیچے کسی بھی لائیو کاریگر سے چیٹ اور سیدھی کال پر بات کریں۔"
      />

      {/* Customer Active Jobs + Post New Job Card */}
      <section
        aria-label="Active Jobs and Post Job"
        className="bg-white rounded-2xl border border-emerald-200/80 p-4 sm:p-5 space-y-4 shadow-xs"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900">
              Aap Ke Active Jobs ({myActiveJobs.length})
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <SpeakButton
              id="customer-active-jobs-speak"
              text="نیا کام لگانے کے لیے ہرا بٹن دبائیں۔ جیسے ہی کوئی کاریگر آپ کا کام قبول کرے گا، آپ اس سے چیٹ اور سیدھی کال کر سکیں گے۔"
              label="Explain active jobs and post job"
              tone="emerald"
            />
            {onPostJob && (
              <button
                type="button"
                onClick={() => openPostJobModal(null)}
                className="min-h-[44px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs sm:text-sm flex items-center gap-1.5 shadow-xs transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Naya Kaam Bhejein</span>
              </button>
            )}
          </div>
        </div>

        {hintBanner && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-amber-950">
            <span>{hintBanner}</span>
            <button
              type="button"
              onClick={() => setHintBanner(null)}
              aria-label="Dismiss hint"
              className="p-1 rounded-lg hover:bg-amber-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {myActiveJobs.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {myActiveJobs.map((job) => {
              const peerWorkerId =
                job.acceptedByUserId || job.targetWorkerUserId;
              const matchedWorker = peerWorkerId
                ? allWorkers.find((w) => w.userId === peerWorkerId)
                : undefined;
              const peerName =
                job.acceptedByName ||
                matchedWorker?.name ||
                job.targetWorkerName ||
                "Karigar";
              const peerPhone =
                job.acceptedByPhone || matchedWorker?.phone || "";
              const cleanPeerPhone = peerPhone.replace(/[^0-9+]/g, "");
              const msgCount = getUnreadOrTotalMessages(peerWorkerId);
              const isAccepted = job.status === "accepted";

              return (
                <article
                  key={job.id}
                  className={`rounded-2xl border p-4 space-y-3 ${
                    isAccepted
                      ? "bg-emerald-50/60 border-emerald-300"
                      : "bg-slate-50/80 border-slate-200"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-emerald-800">
                        {job.trade} · {job.postedAgo}
                      </p>
                      <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                        {job.title}
                      </h3>
                      <p className="text-xs text-slate-600 truncate">
                        {job.area}, {job.city}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="tabular-pkr text-sm font-bold text-emerald-900">
                        {job.payLabel}
                      </p>
                      <span
                        className={`inline-block mt-1 px-2 py-0.5 rounded-lg text-[10px] font-bold border ${
                          isAccepted
                            ? "bg-emerald-700 border-emerald-700 text-white"
                            : "bg-amber-50 border-amber-300 text-amber-900"
                        }`}
                      >
                        {isAccepted
                          ? `Qabool: ${peerName}`
                          : job.targetWorkerName
                            ? `Bheja: ${job.targetWorkerName}`
                            : "Karigar ka Intezar"}
                      </span>
                    </div>
                  </div>

                  {/* Required Active Job Card Entry Points: Chat Karein + Seedha Call */}
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (peerWorkerId && onOpenChat) {
                          onOpenChat({
                            userId: peerWorkerId,
                            name: peerName,
                            nameUrdu:
                              job.acceptedByNameUrdu || matchedWorker?.nameUrdu,
                            phone: peerPhone,
                            avatarUrl:
                              job.acceptedByAvatarUrl ||
                              matchedWorker?.avatarUrl,
                            role: "worker",
                            availabilityStatus:
                              matchedWorker?.availabilityStatus ||
                              (isAccepted ? "booked" : "online"),
                            subtitle: `${job.trade} · ${job.area}`,
                            jobId: job.id,
                            jobTitle: job.title,
                          });
                        } else if (allWorkers.length > 0) {
                          openWorkerChat(allWorkers[0], {
                            jobId: job.id,
                            jobTitle: job.title,
                          });
                        } else {
                          setHintBanner(
                            "Abhi koi karigar online nahi hai. Karigar ke register ya accept karte hi chat shuru ho jayegi."
                          );
                        }
                      }}
                      className="min-h-[44px] px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <MessageCircle className="w-4 h-4 shrink-0" />
                      <span>
                        Chat Karein{msgCount > 0 ? ` (${msgCount})` : ""}
                      </span>
                    </button>

                    {cleanPeerPhone ? (
                      <a
                        href={`tel:${cleanPeerPhone}`}
                        className="min-h-[44px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Phone className="w-4 h-4 shrink-0" />
                        <span>Seedha Call</span>
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          setHintBanner(
                            "Karigar ke kaam qabool karte hi unka phone number aur Seedha Call button yahan faal ho jayega."
                          )
                        }
                        className="min-h-[44px] px-3 rounded-xl bg-slate-200 text-slate-700 font-bold text-xs flex items-center justify-center gap-1.5"
                      >
                        <Phone className="w-4 h-4 shrink-0" />
                        <span>Seedha Call</span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Big Visual Category Filter Cards with Custom Trade SVG Icons */}
      <section aria-label="Worker Categories" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs sm:text-sm font-bold text-slate-800">
            Hunar Chunein · کس قسم کا کاریگر چاہیے؟
          </p>
          <SpeakButton
            id="mandi-categories-help"
            text="نیچے سے اپنا مطلوبہ کام چنیں، جیسے بجلی، پلمبر، مستری، پینٹر یا ٹیکنیشن مکینک۔"
            label="Explain worker categories"
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {MANDI_CATEGORIES.map((cat) => {
            const isSelected = selectedCategory === cat.id;
            const count =
              cat.id === "All"
                ? allWorkers.length
                : allWorkers.filter((w) => w.trade === cat.id).length;

            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                aria-pressed={isSelected}
                className={`rounded-2xl border p-3 min-h-[68px] text-left flex items-center gap-2.5 transition-all shadow-xs ${
                  isSelected
                    ? "bg-emerald-700 border-emerald-700 text-white"
                    : "bg-white border-slate-200/80 text-slate-900 hover:border-emerald-300"
                }`}
              >
                <TradeIllustrationSvg
                  trade={cat.id}
                  className="w-10 h-10 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <p className="text-xs sm:text-sm font-bold leading-tight truncate">
                      {cat.title}
                    </p>
                    <span
                      className={`text-[11px] font-bold tabular-pkr ${
                        isSelected ? "text-emerald-100" : "text-slate-500"
                      }`}
                    >
                      {count}
                    </span>
                  </div>
                  <p
                    className={`font-urdu text-xs font-bold leading-tight mt-0.5 ${
                      isSelected ? "text-emerald-100" : "text-emerald-800"
                    }`}
                  >
                    {cat.urdu}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* City / Region Filter Chips */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {dynamicCities.map((city) => {
            const active = selectedCity === city;
            return (
              <button
                key={city}
                type="button"
                onClick={() => setSelectedCity(city)}
                className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-bold transition-colors ${
                  active
                    ? "bg-emerald-100 border-emerald-500 text-emerald-950"
                    : "bg-white border-slate-200 text-slate-700 hover:border-emerald-300"
                }`}
              >
                {city === "All" ? "Sab Shehar · سب علاقے" : city}
              </button>
            );
          })}
        </div>
      </section>

      {/* Worker Directory List (Live Registered Workers Only — Zero Fake Data) */}
      <section
        id="mandi-workers-list"
        aria-label="Available Verified Workers"
        className="space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-bold text-slate-900">
            {filteredWorkers.length} Live Registered Karigar Dastiyab
          </p>
          {customerArea && (
            <p className="text-xs font-semibold text-emerald-800 flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span>Aap ka Ilaqa: {customerArea}</span>
            </p>
          )}
        </div>

        {filteredWorkers.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2 shadow-xs">
            <p className="text-sm font-bold text-slate-900">
              {allWorkers.length === 0
                ? "Abhi koi Karigar online / registered nahi hai"
                : `Is filter mein abhi koi ${selectedCategory} nahi mila`}
            </p>
            <p className="font-urdu text-sm text-emerald-800" dir="rtl">
              {allWorkers.length === 0
                ? "دوست یا کاریگر کو اپنی ڈیوائس پر بطور کاریگر رجسٹر کروائیں یا اوپر نیا کام پوسٹ کریں"
                : "دوسرا شہر یا سب علاقے منتخب کر کے تمام کاریگر دیکھیں"}
            </p>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
              {allWorkers.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory("All");
                    setSelectedCity("All");
                  }}
                  className="min-h-[44px] px-4 rounded-xl bg-emerald-700 text-white text-xs font-bold"
                >
                  Sab Karigar Dekhein
                </button>
              )}
              {onPostJob && (
                <button
                  type="button"
                  onClick={() => openPostJobModal(null)}
                  className="min-h-[44px] px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold"
                >
                  Naya Kaam Post Karein
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredWorkers.map((worker) => {
              const availability = getAvailabilityBadge(
                worker.availabilityStatus
              );
              const latestReviewWork =
                worker.recentWork.find((w) => w.customerReview) ??
                worker.recentWork[0];
              const review = latestReviewWork?.customerReview;
              const reviewTextSpeech = review
                ? `گاہک کی رائے: ${review.textUrdu || review.text}۔`
                : "";
              const liveAreaSpeech = worker.liveAreaNote
                ? `موجودہ علاقہ ${worker.liveAreaNoteUrdu || worker.liveAreaNote}۔ `
                : "";
              const workerSpeech = `${worker.nameUrdu}، ${worker.tradeUrdu}، ${availability.speech}۔ ${liveAreaSpeech}علاقہ ${worker.areaCityUrdu}۔ تجربہ ${worker.experienceUrdu}، اور ${numberToUrduWords(worker.verifiedJobsCount)} تصدیق شدہ کام مکمل کر چکے ہیں۔ ${reviewTextSpeech} بات کرنے کے لیے چیٹ یا سیدھا کال بٹن دبائیں۔`;

              const cleanWorkerPhone = (worker.phone || "").replace(
                /[^0-9+]/g,
                ""
              );
              const msgCount = getUnreadOrTotalMessages(worker.userId);

              return (
                <article
                  key={worker.id}
                  className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-col justify-between gap-3.5 shadow-xs"
                >
                  <div className="space-y-3">
                    {/* Top Row: Photo + Name + Area + Verified + Speak */}
                    <div className="flex items-start justify-between gap-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          onOpenWorkerProfile(toKarigarProfile(worker))
                        }
                        className="flex items-start gap-3 min-w-0 flex-1 text-left rounded-2xl hover:bg-emerald-50/60 p-1.5 -m-1.5 transition-colors"
                      >
                        <div className="w-14 h-14 rounded-full border-2 border-emerald-400 bg-emerald-50 flex items-center justify-center shrink-0 overflow-hidden">
                          {worker.avatarUrl ? (
                            <img
                              src={worker.avatarUrl}
                              alt={worker.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <User className="w-7 h-7 text-emerald-700" />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h3 className="text-base font-bold text-slate-900 truncate">
                              {worker.name}
                            </h3>
                            <span className="font-urdu text-sm font-bold text-emerald-800">
                              {worker.nameUrdu}
                            </span>
                          </div>

                          <p className="text-xs font-bold text-emerald-700 mt-0.5">
                            {worker.tradeLabel || worker.trade} ·{" "}
                            <span className="font-urdu">
                              {worker.tradeUrdu}
                            </span>{" "}
                            · {worker.experience}
                          </p>

                          <p className="text-xs font-medium text-slate-600 flex items-center gap-1 mt-1">
                            <MapPin className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                            <span className="truncate">{worker.areaCity}</span>
                          </p>

                          {worker.liveAreaNote && (
                            <p className="text-[11px] font-bold text-emerald-800 flex items-center gap-1 mt-1 truncate">
                              <MapPin className="w-3 h-3 shrink-0" />
                              <span>Live Ilaqa: {worker.liveAreaNote}</span>
                            </p>
                          )}

                          <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border text-[11px] font-bold ${availability.badgeClass}`}
                            >
                              <span
                                className={`w-2 h-2 rounded-full ${availability.dotColor}`}
                              />
                              <span>{availability.label}</span>
                            </span>
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px] font-bold">
                              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                              <span>
                                Tasdeeq Shuda ({worker.verifiedJobsCount} Kaam)
                              </span>
                            </span>
                          </div>
                        </div>
                      </button>

                      <SpeakButton
                        id={`mandi-worker-speak-${worker.id}`}
                        text={workerSpeech}
                        label={`Listen to ${worker.name} profile and review`}
                        size="md"
                        tone="emerald"
                      />
                    </div>

                    {/* Customer Review Preview (NO money amounts) */}
                    {review ? (
                      <div className="rounded-2xl bg-amber-50/70 border border-amber-200 p-3 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1 text-amber-500">
                            {Array.from({ length: review.rating || 5 }).map(
                              (_, idx) => (
                                <Star
                                  key={idx}
                                  className="w-3.5 h-3.5 fill-current"
                                />
                              )
                            )}
                            <span className="text-[11px] font-bold text-amber-950 ml-1">
                              Gahak Ki Raye · گاہک کی رائے
                            </span>
                          </div>
                          <SpeakButton
                            id={`mandi-review-speak-${worker.id}`}
                            text={review.textUrdu || review.text}
                            label={`Listen to customer review for ${worker.name}`}
                          />
                        </div>
                        <p className="text-xs font-semibold text-slate-800">
                          &ldquo;{review.text}&rdquo;
                        </p>
                        {review.textUrdu && (
                          <p
                            className="font-urdu text-xs text-slate-700"
                            dir="rtl"
                          >
                            {review.textUrdu}
                          </p>
                        )}
                      </div>
                    ) : latestReviewWork ? (
                      <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3">
                        <p className="text-[11px] font-bold text-slate-500 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                          <span>Haaliya Kaam · حالیہ کام</span>
                        </p>
                        <p className="text-xs font-semibold text-slate-800 mt-0.5">
                          {latestReviewWork.customerName} ke ghar{" "}
                          {latestReviewWork.title}
                        </p>
                      </div>
                    ) : null}
                  </div>

                    {/* Action Rows: Chat + Call | Kaam Bhejein + Profile */}
                    <div className="space-y-2 pt-1">
                      <div className="grid grid-cols-2 gap-2">
                        {onOpenChat && worker.userId ? (
                          <button
                            type="button"
                            onClick={() => openWorkerChat(worker)}
                            className="min-h-[46px] px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 shadow-xs transition-colors whitespace-nowrap"
                          >
                            <MessageCircle className="w-4 h-4 shrink-0" />
                            <span>
                              Chat{msgCount > 0 ? ` (${msgCount})` : ""}
                            </span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setHireWorker(worker)}
                            className="min-h-[46px] px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 shadow-xs transition-colors whitespace-nowrap"
                          >
                            <MessageCircle className="w-4 h-4 shrink-0" />
                            <span>Rabta Karein</span>
                          </button>
                        )}

                        {cleanWorkerPhone ? (
                          <a
                            href={`tel:${cleanWorkerPhone}`}
                            className="min-h-[46px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <Phone className="w-4 h-4 shrink-0" />
                            <span>Call</span>
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setHireWorker(worker)}
                            className="min-h-[46px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <Phone className="w-4 h-4 shrink-0" />
                            <span>Call</span>
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            onOpenWorkerProfile(toKarigarProfile(worker))
                          }
                          className="flex-1 min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold transition-colors whitespace-nowrap"
                        >
                          Profile Dekhein
                        </button>
                        {onPostJob && (
                          <button
                            type="button"
                            onClick={() => openPostJobModal(worker)}
                            className="flex-1 min-h-[44px] px-3 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-950 text-xs font-bold transition-colors whitespace-nowrap"
                          >
                            Kaam Bhejein
                          </button>
                        )}
                      </div>
                    </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Post Job Modal (All Workers or Direct to Specific Worker) */}
      {showPostModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowPostModal(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  {targetWorker
                    ? `${targetWorker.name} Ko Kaam Bhejein`
                    : "Naya Kaam Lagayein"}
                </h3>
                <p className="font-urdu text-sm text-emerald-800" dir="rtl">
                  کام کی تفصیل لکھیں تاکہ کاریگر فوراً قبول کر سکے
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPostModal(false)}
                className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-100 flex items-center justify-center"
                aria-label="Close post job modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmitJob(e)} className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    "Plumber",
                    "Electrician",
                    "Mason",
                    "Painter",
                    "Technician",
                  ] as const
                ).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setJobTrade(t)}
                    className={`min-h-[42px] px-2 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 ${
                      jobTrade === t
                        ? "bg-emerald-700 text-white border-emerald-700"
                        : "bg-slate-50 text-slate-800 border-slate-200 hover:border-emerald-300"
                    }`}
                  >
                    <TradeIllustrationSvg
                      trade={t}
                      className="w-5 h-5 shrink-0"
                    />
                    <span>{t === "Technician" ? "Mechanic" : t}</span>
                  </button>
                ))}
              </div>

              <input
                type="text"
                required
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                placeholder="Kaam kya hai? (e.g. Kitchen Pipe Leak Repair)"
                className="w-full min-h-[48px] rounded-2xl border-2 border-slate-200 px-4 text-sm"
              />

              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={jobArea}
                  onChange={(e) => setJobArea(e.target.value)}
                  placeholder="Ilaqa (e.g. G-10 Markaz)"
                  className="w-full min-h-[48px] rounded-2xl border-2 border-slate-200 px-4 text-sm"
                />
                <select
                  value={jobCity}
                  onChange={(e) => setJobCity(e.target.value)}
                  className="w-full min-h-[48px] rounded-2xl border-2 border-slate-200 px-3 text-sm bg-white"
                >
                  <option value="Islamabad">Islamabad</option>
                  <option value="Rawalpindi">Rawalpindi</option>
                  <option value="Lahore">Lahore</option>
                  <option value="Karachi">Karachi</option>
                  <option value="Faisalabad">Faisalabad</option>
                  <option value="Multan">Multan</option>
                </select>
              </div>

              <input
                type="number"
                required
                min={300}
                value={jobPay}
                onChange={(e) => setJobPay(e.target.value)}
                placeholder="Andazan Mazdoori PKR (e.g. 2500)"
                className="w-full min-h-[48px] rounded-2xl border-2 border-slate-200 px-4 text-sm"
              />

              <textarea
                rows={2}
                value={jobDesc}
                onChange={(e) => setJobDesc(e.target.value)}
                placeholder="Mazeed tafseel (optional)"
                className="w-full rounded-2xl border-2 border-slate-200 px-4 py-2.5 text-sm resize-none"
              />

              {postError && (
                <p className="text-xs font-semibold text-rose-700">
                  {postError}
                </p>
              )}

              <button
                type="submit"
                disabled={isPostingJob}
                className="w-full min-h-[50px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-400 text-white font-bold text-sm flex items-center justify-center gap-2"
              >
                {isPostingJob ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Bhej Raha Hai...</span>
                  </>
                ) : (
                  <span>Kaam Live Bhejein · {formatPKR(Number(jobPay) || 2500)}</span>
                )}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Call / Hire Fallback Modal */}
      {hireWorker && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setHireWorker(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-12 h-12 rounded-full border-2 border-emerald-400 bg-emerald-50 flex items-center justify-center shrink-0 overflow-hidden">
                  {hireWorker.avatarUrl ? (
                    <img
                      src={hireWorker.avatarUrl}
                      alt={hireWorker.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <User className="w-6 h-6 text-emerald-700" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="text-xs font-bold text-emerald-700">
                      {hireWorker.tradeLabel || hireWorker.trade} ·{" "}
                      {hireWorker.verifiedJobsCount} Tasdeeq Shuda Kaam
                    </p>
                    {(() => {
                      const avail = getAvailabilityBadge(
                        hireWorker.availabilityStatus
                      );
                      return (
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg border text-[10px] font-bold ${avail.badgeClass}`}
                        >
                          <span
                            className={`w-2 h-2 rounded-full ${avail.dotColor}`}
                          />
                          <span>{avail.label}</span>
                        </span>
                      );
                    })()}
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 truncate">
                    {hireWorker.name}
                  </h3>
                  <p className="text-xs text-slate-600 truncate">
                    {hireWorker.liveAreaNote
                      ? `${hireWorker.liveAreaNote} (${hireWorker.areaCity})`
                      : hireWorker.areaCity}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setHireWorker(null)}
                className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-100 flex items-center justify-center text-slate-600"
                aria-label="Close worker contact"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-emerald-900">
                  Karigar Ka Number · فون نمبر
                </p>
                <p className="text-xl font-bold text-emerald-800 tracking-wide mt-0.5">
                  {hireWorker.phone || "Number dastiyab nahi"}
                </p>
              </div>
              {hireWorker.phone && (
                <SpeakButton
                  id={`mandi-hire-phone-${hireWorker.id}`}
                  text={`${hireWorker.nameUrdu} کا فون نمبر ہے۔ ${hireWorker.phone.replace(/-/g, " ")}.`}
                  label="Listen to worker phone number"
                  size="md"
                  tone="emerald"
                />
              )}
            </div>

            <div className="space-y-2.5">
              {onOpenChat && hireWorker.userId && (
                <button
                  type="button"
                  onClick={() => {
                    const target = hireWorker;
                    setHireWorker(null);
                    openWorkerChat(target);
                  }}
                  className="w-full min-h-[52px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-base flex items-center justify-center gap-2 transition-colors"
                >
                  <MessageCircle className="w-5 h-5" />
                  <span>Chat Karein · بات چیت کریں</span>
                </button>
              )}

              {hireWorker.phone && (
                <a
                  href={`tel:${hireWorker.phone.replace(/[^0-9+]/g, "")}`}
                  className="w-full min-h-[52px] rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-base flex items-center justify-center gap-2 transition-colors"
                >
                  <Phone className="w-5 h-5" />
                  <span>Seedha Call · فون ملائیں</span>
                </a>
              )}

              <button
                type="button"
                onClick={() => {
                  const target = hireWorker;
                  setHireWorker(null);
                  onOpenWorkerProfile(toKarigarProfile(target));
                }}
                className="w-full min-h-[46px] rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 font-bold text-xs flex items-center justify-center gap-2 transition-colors"
              >
                <User className="w-4 h-4 text-emerald-700" />
                <span>Pura Experience &amp; Reviews Dekhein</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
