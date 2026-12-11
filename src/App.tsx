import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, Loader2, User, X } from "lucide-react";
import { BolKhataView } from "./components/BolKhataView";
import {
  KaamTabSvg,
  KharchaTabSvg,
  KhataTabSvg,
  MandiTabSvg,
  MeriAwaazLogo,
} from "./components/BrandIllustrations";
import { ChatRoomModal } from "./components/ChatRoomModal";
import { FloatingChatButton } from "./components/FloatingChatButton";
import {
  MessageNotificationBanner,
  type IncomingMessageNotification,
} from "./components/MessageNotificationBanner";
import {
  MessagesDrawerModal,
  type ConversationThread,
} from "./components/MessagesDrawerModal";
import {
  KaamBoardView,
  type JobCompletionPayload,
} from "./components/KaamBoardView";
import { LanguageBar } from "./components/LanguageBar";
import { LoginView } from "./components/LoginView";
import { MeriProfileModal } from "./components/MeriProfileModal";
import { RateEstimatorView } from "./components/RateEstimatorView";
import { ReceiptModal } from "./components/ReceiptModal";
import { SpeakButton } from "./components/SpeakButton";
import {
  WorkerMandiView,
  type PostCustomerJobPayload,
} from "./components/WorkerMandiView";
import type {
  ActiveTab,
  AuthSession,
  ChatMessage,
  ChatPeer,
  CompletedJobRecord,
  CustomerReview,
  DirectoryWorker,
  JobListing,
  KarigarProfile,
  KhataEntry,
  UserWorkspace,
  VerificationMethod,
  WorkerAvailabilityStatus,
} from "./types";
import {
  BilingualFirestoreError,
  acceptJobInFirestore,
  completeJobInFirestore,
  createJobInFirestore,
  deleteKhataEntryInFirestore,
  fetchProfileSummary,
  restoreSessionFromFirestore,
  saveCustomerReviewInFirestore,
  saveOwnProfileToFirestore,
  subscribeCompletedJobs,
  subscribeDirectoryWorkers,
  subscribeJobs,
  subscribeKhataEntries,
  subscribeMessages,
  subscribeOwnProfile,
  updateAppliedJobsInFirestore,
  updateKhataEntryFieldsInFirestore,
  updateWorkerAvailabilityInFirestore,
  upsertKhataEntryInFirestore,
  verifyWorkEntryInFirestore,
} from "./services/firestoreService";
import {
  clearSpeechError,
  getSpeechError,
  numberToUrduWords,
  playMessageChime,
  speakUrduAudio,
  stopSpeaking,
  subscribeSpeechError,
} from "./utils/speech";

function getTradeUrduLabel(trade: JobListing["trade"]): string {
  switch (trade) {
    case "Plumber":
      return "پلمبر";
    case "Electrician":
      return "الیکٹریشن";
    case "Mason":
      return "مستری";
    case "Painter":
      return "پینٹر";
    case "Technician":
      return "ٹیکنیشن / مکینک";
  }
}

const SESSION_STORAGE_KEY = "meri_awaaz_session_uid";
const CHAT_READ_STORAGE_PREFIX = "meri_awaaz_chat_last_read_";

function readLastReadMap(userId: string): Record<string, number> {
  if (typeof window === "undefined" || !userId) return {};
  try {
    const raw = window.localStorage.getItem(
      `${CHAT_READ_STORAGE_PREFIX}${userId}`
    );
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === "number" && Number.isFinite(v)) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function writeLastReadMap(userId: string, map: Record<string, number>): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    window.localStorage.setItem(
      `${CHAT_READ_STORAGE_PREFIX}${userId}`,
      JSON.stringify(map)
    );
  } catch {
    // ignore storage quota errors
  }
}

export default function App() {
  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const [isRestoringSession, setIsRestoringSession] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<ActiveTab>("khata");
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(true);
  const [khataEntries, setKhataEntries] = useState<KhataEntry[]>([]);
  const [completedJobs, setCompletedJobs] = useState<CompletedJobRecord[]>([]);
  const [jobs, setJobs] = useState<JobListing[]>([]);
  const [directoryWorkers, setDirectoryWorkers] = useState<DirectoryWorker[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [activeChatPeer, setActiveChatPeer] = useState<ChatPeer | null>(null);
  const [isMessagesDrawerOpen, setIsMessagesDrawerOpen] = useState(false);
  const [incomingNotification, setIncomingNotification] =
    useState<IncomingMessageNotification | null>(null);
  const [lastReadByPeer, setLastReadByPeer] = useState<Record<string, number>>(
    {}
  );
  const [peerProfileCache, setPeerProfileCache] = useState<
    Record<string, Partial<ChatPeer>>
  >({});
  const [appliedJobIds, setAppliedJobIds] = useState<string[]>([]);
  const [ownProfile, setOwnProfile] = useState<KarigarProfile | null>(null);
  const [profileModalState, setProfileModalState] = useState<{
    isOwn: boolean;
    profile: KarigarProfile;
  } | null>(null);
  const [receiptEntryId, setReceiptEntryId] = useState<string | null>(null);
  const [syncAlert, setSyncAlert] = useState<{
    roman: string;
    urdu: string;
  } | null>(null);
  const [speechError, setSpeechError] = useState<string | null>(() =>
    getSpeechError()
  );

  const activeChatPeerRef = useRef<ChatPeer | null>(null);
  activeChatPeerRef.current = activeChatPeer;
  const voiceEnabledRef = useRef<boolean>(voiceEnabled);
  voiceEnabledRef.current = voiceEnabled;
  const directoryWorkersRef = useRef<DirectoryWorker[]>([]);
  directoryWorkersRef.current = directoryWorkers;
  const jobsRef = useRef<JobListing[]>([]);
  jobsRef.current = jobs;
  const peerProfileCacheRef = useRef<Record<string, Partial<ChatPeer>>>({});
  peerProfileCacheRef.current = peerProfileCache;
  const hasHydratedMessagesRef = useRef<boolean>(false);
  const knownMessageIdsRef = useRef<Set<string>>(new Set());
  const fetchedPeerIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    return subscribeSpeechError(setSpeechError);
  }, []);

  // Restore signed-in session from Firestore on browser refresh
  useEffect(() => {
    let active = true;
    const savedUid =
      typeof window !== "undefined"
        ? window.localStorage.getItem(SESSION_STORAGE_KEY)
        : null;

    if (!savedUid) {
      setIsRestoringSession(false);
      return;
    }

    void restoreSessionFromFirestore(savedUid)
      .then((restored) => {
        if (!active) return;
        if (restored) {
          setKhataEntries(restored.workspace.khataEntries);
          setCompletedJobs(restored.workspace.completedJobs || []);
          setOwnProfile(restored.workspace.profile);
          setAppliedJobIds(restored.workspace.appliedJobIds);
          setActiveTab(
            restored.session.user.role === "customer" ? "estimator" : "khata"
          );
          setAuthSession(restored.session);
        } else {
          window.localStorage.removeItem(SESSION_STORAGE_KEY);
        }
      })
      .catch(() => {
        if (active && typeof window !== "undefined") {
          window.localStorage.removeItem(SESSION_STORAGE_KEY);
        }
      })
      .finally(() => {
        if (active) setIsRestoringSession(false);
      });

    return () => {
      active = false;
    };
  }, []);

  // Real-time Firestore onSnapshot listeners across all devices
  const currentUserId = authSession?.user.userId;

  const resolvePeerFromSources = useCallback(
    (
      peerUserId: string,
      fallback?: { name?: string; role?: "worker" | "customer"; jobId?: string },
      workersList: DirectoryWorker[] = directoryWorkersRef.current,
      jobsList: JobListing[] = jobsRef.current,
      cacheMap: Record<string, Partial<ChatPeer>> = peerProfileCacheRef.current
    ): ChatPeer => {
      const worker = workersList.find((w) => w.userId === peerUserId);
      const cached = cacheMap[peerUserId];
      const relatedJob = jobsList.find(
        (j) =>
          (fallback?.jobId && j.id === fallback.jobId) ||
          j.posterUserId === peerUserId ||
          j.acceptedByUserId === peerUserId
      );

      let jobName: string | undefined;
      let jobNameUrdu: string | undefined;
      let jobPhone: string | undefined;
      let jobAvatar: string | undefined;
      if (relatedJob) {
        if (relatedJob.posterUserId === peerUserId) {
          jobName = relatedJob.posterName;
          jobNameUrdu = relatedJob.posterNameUrdu;
          jobPhone = relatedJob.phone;
          jobAvatar = relatedJob.posterAvatarUrl;
        } else if (relatedJob.acceptedByUserId === peerUserId) {
          jobName = relatedJob.acceptedByName;
          jobNameUrdu = relatedJob.acceptedByNameUrdu;
          jobPhone = relatedJob.acceptedByPhone;
          jobAvatar = relatedJob.acceptedByAvatarUrl;
        }
      }

      const role = worker
        ? "worker"
        : cached?.role || fallback?.role || "customer";

      return {
        userId: peerUserId,
        name:
          worker?.name ||
          cached?.name ||
          jobName ||
          fallback?.name ||
          (role === "customer" ? "Gahak" : "Karigar"),
        nameUrdu: worker?.nameUrdu || cached?.nameUrdu || jobNameUrdu,
        phone: worker?.phone || cached?.phone || jobPhone || "",
        avatarUrl: worker?.avatarUrl || cached?.avatarUrl || jobAvatar,
        role,
        availabilityStatus:
          worker?.availabilityStatus || cached?.availabilityStatus,
        subtitle: worker
          ? [worker.trade, worker.areaCity].filter(Boolean).join(" · ")
          : cached?.subtitle || relatedJob?.title,
        jobId: fallback?.jobId || relatedJob?.id,
        jobTitle: relatedJob?.title,
      };
    },
    []
  );

  const markPeerAsRead = useCallback(
    (peerUserId: string, minTs = Date.now()) => {
      if (!currentUserId || !peerUserId) return;
      setLastReadByPeer((prev) => {
        const nextTs = Math.max(prev[peerUserId] || 0, minTs, Date.now());
        if (prev[peerUserId] === nextTs) return prev;
        const next = { ...prev, [peerUserId]: nextTs };
        writeLastReadMap(currentUserId, next);
        return next;
      });
    },
    [currentUserId]
  );

  const handleOpenChat = useCallback(
    (peer: ChatPeer) => {
      markPeerAsRead(peer.userId);
      setIsMessagesDrawerOpen(false);
      setIncomingNotification((prev) =>
        prev?.peer.userId === peer.userId ? null : prev
      );
      setActiveChatPeer(peer);
    },
    [markPeerAsRead]
  );

  const reportSyncError = useCallback(
    (
      err: unknown,
      fallbackRoman = "Internet sust hai ya data sync karne mein masla aaya. Dobara koshish karein.",
      fallbackUrdu = "انٹرنیٹ سست ہے یا ڈیٹا محفوظ کرنے میں مسئلہ آیا، براہ کرم دوبارہ کوشش کریں۔"
    ) => {
      if (err instanceof BilingualFirestoreError) {
        setSyncAlert({ roman: err.roman, urdu: err.urdu });
        void speakUrduAudio(err.urdu, {
          key: `sync-err-${Date.now()}`,
          enabled: voiceEnabledRef.current,
          silentOnError: true,
        });
        return;
      }
      setSyncAlert({ roman: fallbackRoman, urdu: fallbackUrdu });
    },
    []
  );

  useEffect(() => {
    if (!currentUserId) {
      hasHydratedMessagesRef.current = false;
      knownMessageIdsRef.current.clear();
      fetchedPeerIdsRef.current.clear();
      setLastReadByPeer({});
      setIncomingNotification(null);
      setIsMessagesDrawerOpen(false);
      setSyncAlert(null);
      return;
    }

    hasHydratedMessagesRef.current = false;
    knownMessageIdsRef.current.clear();
    fetchedPeerIdsRef.current.clear();
    setLastReadByPeer(readLastReadMap(currentUserId));

    const handleListenerError = (err: Error) => {
      reportSyncError(
        err,
        "Live data sync sust hai. Internet connection check karein.",
        "لائیو ڈیٹا سست ہے، براہ کرم اپنا انٹرنیٹ چیک کریں۔"
      );
    };

    const unsubOwnProfile = subscribeOwnProfile(
      currentUserId,
      ({ profile, appliedJobIds: nextApplied }) => {
        setOwnProfile(profile);
        setAppliedJobIds(nextApplied);
      },
      handleListenerError
    );
    const unsubWorkers = subscribeDirectoryWorkers((workers) => {
      setDirectoryWorkers(workers);
    }, handleListenerError);
    const unsubKhata = subscribeKhataEntries(
      currentUserId,
      (entries) => {
        setKhataEntries(entries);
      },
      handleListenerError
    );
    const unsubCompleted = subscribeCompletedJobs(
      currentUserId,
      (records) => {
        setCompletedJobs(records);
      },
      handleListenerError
    );
    const unsubJobs = subscribeJobs((liveJobs) => {
      setJobs(liveJobs);
    }, handleListenerError);
    const unsubMessages = subscribeMessages(
      currentUserId,
      (liveMessages) => {
        if (!hasHydratedMessagesRef.current) {
          hasHydratedMessagesRef.current = true;
          liveMessages.forEach((m) => knownMessageIdsRef.current.add(m.id));
          setChatMessages(liveMessages);
          return;
        }

        const newlyArrivedIncoming = liveMessages.filter(
          (m) =>
            m.recipientUserId === currentUserId &&
            m.senderUserId !== currentUserId &&
            !knownMessageIdsRef.current.has(m.id)
        );

        liveMessages.forEach((m) => knownMessageIdsRef.current.add(m.id));
        setChatMessages(liveMessages);

        if (newlyArrivedIncoming.length === 0) return;

        const latestIncoming =
          newlyArrivedIncoming[newlyArrivedIncoming.length - 1];
        const openPeerId = activeChatPeerRef.current?.userId;

        if (openPeerId && openPeerId === latestIncoming.senderUserId) {
          const msgTs = Date.parse(latestIncoming.createdAt);
          markPeerAsRead(
            latestIncoming.senderUserId,
            Number.isFinite(msgTs) ? msgTs : Date.now()
          );
          return;
        }

        const resolvedPeer = resolvePeerFromSources(
          latestIncoming.senderUserId,
          {
            name: latestIncoming.senderName,
            role: latestIncoming.senderRole,
            jobId: latestIncoming.jobId,
          }
        );

        setIncomingNotification({
          message: latestIncoming,
          peer: resolvedPeer,
        });

        playMessageChime();
        void speakUrduAudio("نیا پیغام آیا ہے", {
          key: `incoming-msg-alert-${latestIncoming.id}`,
          enabled: voiceEnabledRef.current,
          language: "urdu",
          skipTranslation: true,
          silentOnError: true,
        });
      },
      handleListenerError
    );

    return () => {
      unsubOwnProfile();
      unsubWorkers();
      unsubKhata();
      unsubCompleted();
      unsubJobs();
      unsubMessages();
    };
  }, [currentUserId, markPeerAsRead, reportSyncError, resolvePeerFromSources]);

  // Enrich conversation peer metadata (e.g., customer avatars & phone numbers) from Firestore
  useEffect(() => {
    if (!currentUserId || chatMessages.length === 0) return;
    const workerIds = new Set(
      directoryWorkers.map((w) => w.userId).filter(Boolean)
    );
    const missingPeerIds = new Set<string>();
    for (const msg of chatMessages) {
      const peerId: string =
        msg.senderUserId === currentUserId
          ? msg.recipientUserId
          : msg.senderUserId;
      if (
        peerId &&
        peerId !== currentUserId &&
        !workerIds.has(peerId) &&
        !fetchedPeerIdsRef.current.has(peerId)
      ) {
        missingPeerIds.add(peerId);
      }
    }

    if (missingPeerIds.size === 0) return;
    missingPeerIds.forEach((peerId) => {
      fetchedPeerIdsRef.current.add(peerId);
      void fetchProfileSummary(peerId)
        .then((summary) => {
          if (!summary) {
            fetchedPeerIdsRef.current.delete(peerId);
            return;
          }
          setPeerProfileCache((prev) => ({
            ...prev,
            [peerId]: summary,
          }));
          setIncomingNotification((prev) =>
            prev && prev.peer.userId === peerId
              ? {
                  ...prev,
                  peer: {
                    ...prev.peer,
                    name: summary.name || prev.peer.name,
                    nameUrdu: summary.nameUrdu || prev.peer.nameUrdu,
                    phone: summary.phone || prev.peer.phone,
                    avatarUrl: summary.avatarUrl ?? prev.peer.avatarUrl,
                    role: summary.role,
                    availabilityStatus: summary.availabilityStatus,
                    subtitle: summary.subtitle || prev.peer.subtitle,
                  },
                }
              : prev
          );
        })
        .catch(() => {
          fetchedPeerIdsRef.current.delete(peerId);
        });
    });
  }, [chatMessages, currentUserId, directoryWorkers]);

  // Keep active chat peer marked as read while open
  useEffect(() => {
    if (!activeChatPeer || !currentUserId) return;
    const peerMsgs = chatMessages.filter(
      (m) =>
        m.senderUserId === activeChatPeer.userId &&
        m.recipientUserId === currentUserId
    );
    const latestTs = peerMsgs.reduce((max, m) => {
      const ts = Date.parse(m.createdAt);
      return Number.isFinite(ts) && ts > max ? ts : max;
    }, 0);
    if (latestTs > (lastReadByPeer[activeChatPeer.userId] || 0)) {
      markPeerAsRead(activeChatPeer.userId, latestTs);
    }
  }, [activeChatPeer, chatMessages, currentUserId, lastReadByPeer, markPeerAsRead]);

  const conversations = useMemo<ConversationThread[]>(() => {
    if (!currentUserId || chatMessages.length === 0) return [];
    const grouped = new Map<string, ChatMessage[]>();

    for (const msg of chatMessages) {
      const peerId: string =
        msg.senderUserId === currentUserId
          ? msg.recipientUserId
          : msg.senderUserId;
      if (!peerId || peerId === currentUserId) continue;
      const list = grouped.get(peerId) || [];
      list.push(msg);
      grouped.set(peerId, list);
    }

    const threads: ConversationThread[] = [];
    for (const [peerId, msgs] of grouped.entries()) {
      const sorted = [...msgs].sort(
        (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)
      );
      const lastMessage = sorted[sorted.length - 1];
      const latestIncomingMeta = [...sorted]
        .reverse()
        .find((m) => m.senderUserId === peerId);

      const lastSentByMeTs = sorted.reduce((max, m) => {
        if (m.senderUserId !== currentUserId) return max;
        const ts = Date.parse(m.createdAt);
        return Number.isFinite(ts) && ts > max ? ts : max;
      }, 0);

      const baselineReadTs = Math.max(
        lastReadByPeer[peerId] || 0,
        lastSentByMeTs
      );

      const unreadCount =
        activeChatPeer?.userId === peerId
          ? 0
          : sorted.filter((m) => {
              if (m.senderUserId !== peerId) return false;
              const ts = Date.parse(m.createdAt);
              return (Number.isFinite(ts) ? ts : 0) > baselineReadTs;
            }).length;

      const peer = resolvePeerFromSources(
        peerId,
        {
          name: latestIncomingMeta?.senderName,
          role: latestIncomingMeta?.senderRole,
          jobId: lastMessage.jobId,
        },
        directoryWorkers,
        jobs,
        peerProfileCache
      );

      threads.push({
        peer,
        lastMessage,
        unreadCount,
      });
    }

    return threads.sort(
      (a, b) =>
        Date.parse(b.lastMessage.createdAt) -
        Date.parse(a.lastMessage.createdAt)
    );
  }, [
    activeChatPeer?.userId,
    chatMessages,
    currentUserId,
    directoryWorkers,
    jobs,
    lastReadByPeer,
    peerProfileCache,
    resolvePeerFromSources,
  ]);

  const totalUnreadMessages = useMemo(
    () => conversations.reduce((sum, item) => sum + item.unreadCount, 0),
    [conversations]
  );

  const receiptEntry = receiptEntryId
    ? khataEntries.find((item) => item.id === receiptEntryId) ?? null
    : null;

  const handleAuthenticated = (
    session: AuthSession,
    workspace: UserWorkspace
  ) => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(SESSION_STORAGE_KEY, session.user.userId);
    }
    hasHydratedMessagesRef.current = false;
    knownMessageIdsRef.current.clear();
    fetchedPeerIdsRef.current.clear();
    setKhataEntries(
      Array.isArray(workspace.khataEntries) ? workspace.khataEntries : []
    );
    setCompletedJobs(
      Array.isArray(workspace.completedJobs) ? workspace.completedJobs : []
    );
    setOwnProfile({
      ...workspace.profile,
      userId: workspace.profile.userId || session.user.userId,
    });
    setAppliedJobIds(
      Array.isArray(workspace.appliedJobIds) ? workspace.appliedJobIds : []
    );
    setActiveTab(session.user.role === "customer" ? "estimator" : "khata");
    setProfileModalState(null);
    setActiveChatPeer(null);
    setIsMessagesDrawerOpen(false);
    setIncomingNotification(null);
    setReceiptEntryId(null);
    setAuthSession(session);
  };

  const handleLogout = async () => {
    stopSpeaking();
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
    }
    hasHydratedMessagesRef.current = false;
    knownMessageIdsRef.current.clear();
    fetchedPeerIdsRef.current.clear();
    setProfileModalState(null);
    setActiveChatPeer(null);
    setIsMessagesDrawerOpen(false);
    setIncomingNotification(null);
    setLastReadByPeer({});
    setPeerProfileCache({});
    setReceiptEntryId(null);
    setKhataEntries([]);
    setCompletedJobs([]);
    setJobs([]);
    setDirectoryWorkers([]);
    setChatMessages([]);
    setOwnProfile(null);
    setAppliedJobIds([]);
    setAuthSession(null);

    void speakUrduAudio(
      "آپ اکاؤنٹ سے باہر نکل آئے ہیں۔ اب نیا نمبر یا ای میل ڈال کر لاگ ان کر سکتے ہیں۔",
      { key: `logout-${Date.now()}`, enabled: voiceEnabled }
    );
  };

  const handleAddKhataEntry = (entry: KhataEntry) => {
    const nextEntries = [entry, ...khataEntries];
    setKhataEntries(nextEntries);
    if (authSession) {
      void upsertKhataEntryInFirestore(
        authSession.user.userId,
        entry,
        nextEntries,
        completedJobs
      ).catch((err) => reportSyncError(err));
    }
  };

  const handleUpdateKhataEntry = (
    id: string,
    paidAmount: number,
    pendingAmount: number,
    totalAmount?: number
  ) => {
    let updatedTotal = totalAmount;
    const nextEntries = khataEntries.map((item) => {
      if (item.id !== id) return item;
      const nextTotal =
        typeof totalAmount === "number"
          ? Math.max(totalAmount, paidAmount)
          : Math.max(item.totalAmount, paidAmount);
      updatedTotal = nextTotal;
      return {
        ...item,
        totalAmount: nextTotal,
        paidAmount,
        pendingAmount,
      };
    });
    setKhataEntries(nextEntries);
    if (authSession) {
      void updateKhataEntryFieldsInFirestore(
        authSession.user.userId,
        id,
        {
          ...(typeof updatedTotal === "number"
            ? { totalAmount: updatedTotal }
            : {}),
          paidAmount,
          pendingAmount,
        },
        nextEntries,
        completedJobs
      ).catch((err) => reportSyncError(err));
    }
  };

  const handleSettleKhataEntry = (id: string) => {
    const target = khataEntries.find((item) => item.id === id);
    const nextEntries = khataEntries.map((item) =>
      item.id === id
        ? { ...item, paidAmount: item.totalAmount, pendingAmount: 0 }
        : item
    );
    setKhataEntries(nextEntries);
    if (authSession && target) {
      void updateKhataEntryFieldsInFirestore(
        authSession.user.userId,
        id,
        { paidAmount: target.totalAmount, pendingAmount: 0 },
        nextEntries,
        completedJobs
      ).catch((err) => reportSyncError(err));
    }
  };

  const handleDeleteKhataEntry = (id: string) => {
    const nextEntries = khataEntries.filter((item) => item.id !== id);
    setKhataEntries(nextEntries);
    if (authSession) {
      void deleteKhataEntryInFirestore(
        authSession.user.userId,
        id,
        nextEntries,
        completedJobs
      ).catch((err) => reportSyncError(err));
    }
  };

  const handleVerifyKhataEntry = (
    id: string,
    method: VerificationMethod,
    note?: string
  ) => {
    const verifiedAt = new Date().toISOString();
    const nextEntries = khataEntries.map((item) =>
      item.id === id
        ? {
            ...item,
            verified: true,
            verificationMethod: method,
            verifiedAt,
            verificationNote: note,
          }
        : item
    );
    const nextCompleted = completedJobs.map((job) =>
      job.id === id ? { ...job, verified: true } : job
    );
    setKhataEntries(nextEntries);
    setCompletedJobs(nextCompleted);
    if (authSession) {
      void verifyWorkEntryInFirestore(
        authSession.user.userId,
        id,
        method,
        note,
        nextEntries,
        nextCompleted
      ).catch((err) => reportSyncError(err));
    }
  };

  const handleSaveCustomerReview = (
    workItemId: string,
    review: CustomerReview
  ) => {
    if (
      !authSession ||
      !ownProfile ||
      authSession.user.role !== "customer" ||
      !profileModalState ||
      profileModalState.isOwn
    ) {
      return;
    }

    const targetProfile = profileModalState.profile;
    const workerTargetId = targetProfile.userId || targetProfile.id;

    // Immediately reflect the Customer's review in the open worker profile modal
    setProfileModalState((prev) => {
      if (!prev || prev.isOwn) return prev;
      const existingHistory = prev.profile.sampleHistory || [];
      const hasMatch = existingHistory.some((item) => item.id === workItemId);
      const nextHistory = hasMatch
        ? existingHistory.map((item) =>
            item.id === workItemId ? { ...item, customerReview: review } : item
          )
        : [
            {
              id: workItemId,
              title: `${prev.profile.trade || "Karigar"} service`,
              titleUrdu: `${prev.profile.tradeUrdu || "کاریگر"} کی سروس`,
              customerName: ownProfile.name || "Gahak",
              customerNameUrdu: ownProfile.nameUrdu || "گاہک",
              amount: 0,
              createdAt: review.createdAt,
              verified: true,
              customerReview: review,
            },
            ...existingHistory,
          ];
      return {
        ...prev,
        profile: {
          ...prev.profile,
          sampleHistory: nextHistory,
        },
      };
    });

    void saveCustomerReviewInFirestore({
      reviewerAccount: authSession.user,
      reviewerProfile: ownProfile,
      workerTargetId,
      workItemId,
      review,
    }).catch((err) => reportSyncError(err));
  };

  const handleToggleApplyJob = (jobId: string) => {
    const nextApplied = appliedJobIds.includes(jobId)
      ? appliedJobIds.filter((id) => id !== jobId)
      : [...appliedJobIds, jobId];
    setAppliedJobIds(nextApplied);
    if (authSession) {
      void updateAppliedJobsInFirestore(
        authSession.user.userId,
        nextApplied
      ).catch((err) => reportSyncError(err));
    }
  };

  const handleUpdateAvailability = (
    status: WorkerAvailabilityStatus,
    liveArea?: { note?: string; noteUrdu?: string; clear?: boolean },
    acceptedJob?: { id: string; title: string } | null
  ) => {
    setOwnProfile((prev) => {
      if (!prev) return prev;
      const next: KarigarProfile = {
        ...prev,
        availabilityStatus: status,
      };
      if (liveArea?.clear) {
        next.liveAreaNote = undefined;
        next.liveAreaNoteUrdu = undefined;
      } else if (liveArea?.note) {
        next.liveAreaNote = liveArea.note;
        next.liveAreaNoteUrdu = liveArea.noteUrdu || liveArea.note;
      }
      if (acceptedJob === null) {
        next.activeAcceptedJobId = undefined;
        next.activeAcceptedJobTitle = undefined;
      } else if (acceptedJob) {
        next.activeAcceptedJobId = acceptedJob.id;
        next.activeAcceptedJobTitle = acceptedJob.title;
      }
      return next;
    });

    if (authSession) {
      void updateWorkerAvailabilityInFirestore(
        authSession.user.userId,
        status,
        liveArea,
        acceptedJob
      ).catch((err) => reportSyncError(err));
    }
  };

  const handleAcceptJob = async (job: JobListing) => {
    if (!authSession || !ownProfile) return;
    const prevProfile = ownProfile;
    const prevApplied = appliedJobIds;
    const nextApplied = appliedJobIds.includes(job.id)
      ? appliedJobIds
      : [...appliedJobIds, job.id];

    setAppliedJobIds(nextApplied);
    setOwnProfile((prev) =>
      prev
        ? {
            ...prev,
            availabilityStatus: "booked",
            activeAcceptedJobId: job.id,
            activeAcceptedJobTitle: job.title,
          }
        : prev
    );

    try {
      await acceptJobInFirestore(
        job.id,
        authSession.user,
        ownProfile,
        nextApplied
      );
      void speakUrduAudio(
        "ماشاءاللہ! آپ نے یہ کام قبول کر لیا ہے۔ آپ کا اسٹیٹس اب بُکڈ ہو گیا ہے تاکہ دوسرے گاہکوں کو پتہ چل سکے۔",
        { key: `job-accepted-${job.id}-${Date.now()}`, enabled: voiceEnabled }
      );
    } catch (err) {
      setOwnProfile(prevProfile);
      setAppliedJobIds(prevApplied);
      reportSyncError(err);
    }
  };

  const handleCompleteAcceptedJob = (payload: JobCompletionPayload) => {
    const { job, totalAmount, paidAmount, pendingAmount, customerRating } =
      payload;

    const completedEntry: KhataEntry = {
      id: `job-khata-${job.id}-${Date.now()}`,
      sourceJobId: job.id,
      customerName: job.posterName || "Tasdeeq Shuda Gahak",
      customerNameUrdu:
        job.posterNameUrdu || job.posterName || "تصدیق شدہ گاہک",
      workDescription: job.title,
      workDescriptionUrdu: job.titleUrdu || job.title,
      totalAmount: Math.max(0, totalAmount),
      paidAmount: Math.max(0, paidAmount),
      pendingAmount: Math.max(0, pendingAmount),
      createdAt: new Date().toISOString(),
      verified: true,
      verificationMethod: "customer_code",
      verifiedAt: new Date().toISOString(),
      workerRatedCustomer: customerRating,
      customerReview: undefined,
    };

    const nextEntries = [completedEntry, ...khataEntries];
    setKhataEntries(nextEntries);
    setOwnProfile((prev) =>
      prev
        ? {
            ...prev,
            availabilityStatus: "online",
            activeAcceptedJobId: undefined,
            activeAcceptedJobTitle: undefined,
          }
        : prev
    );

    if (authSession) {
      void completeJobInFirestore(
        job.id,
        authSession.user.userId,
        completedEntry,
        nextEntries,
        completedJobs
      ).catch((err) => reportSyncError(err));
    }

    const paidWords = numberToUrduWords(paidAmount);
    const pendingWords = numberToUrduWords(pendingAmount);
    const completionSpeech =
      pendingAmount > 0
        ? `شاباش! کام مکمل ہو گیا ہے۔ وصول شدہ ${paidWords} روپے آپ کے میرا والٹ میں اور باقی ${pendingWords} روپے حساب کتاب میں شامل ہو گئے ہیں۔`
        : `شاباش! کام مکمل ہو گیا ہے۔ ${paidWords} روپے آپ کے میرا والٹ اور حساب کتاب میں شامل ہو گئے ہیں۔`;

    void speakUrduAudio(completionSpeech, {
      key: `job-completed-${Date.now()}`,
      enabled: voiceEnabled,
    });
  };

  const handleAddJob = (job: JobListing) => {
    if (!authSession || !ownProfile) return;
    void createJobInFirestore(authSession.user, ownProfile, {
      trade: job.trade,
      title: job.title,
      titleUrdu: job.titleUrdu,
      area: job.area,
      city: job.city,
      payAmount: job.payAmount,
      duration: job.duration,
      phone: job.phone,
      description: job.description,
      descriptionUrdu: job.descriptionUrdu,
      urgent: job.urgent,
    }).catch((err) => reportSyncError(err));
  };

  const handleCustomerPostJob = async (payload: PostCustomerJobPayload) => {
    if (!authSession || !ownProfile) return;
    await createJobInFirestore(authSession.user, ownProfile, payload);
  };

  const handleOpenWorkerProfile = (job: JobListing) => {
    const workerProfile: KarigarProfile = {
      id: job.posterProfileId || `worker-${job.id}`,
      userId: job.posterUserId,
      name: job.posterName,
      nameUrdu: job.posterNameUrdu || job.posterName,
      trade: job.trade,
      tradeUrdu: getTradeUrduLabel(job.trade),
      areaCity: `${job.area}, ${job.city}`,
      areaCityUrdu: `${job.area}، ${job.city}`,
      experience: job.experience || "5 Saal",
      experienceUrdu: job.experienceUrdu || "پانچ سال",
      phone: job.phone,
      avatarUrl:
        job.posterProfileId === ownProfile?.id
          ? ownProfile?.avatarUrl
          : job.posterAvatarUrl,
      verifiedJobsCount:
        job.verifiedJobsCount ?? (job.recentWork?.length || 2),
      sampleHistory: job.recentWork || [
        {
          id: `${job.id}-hist-1`,
          title: job.title,
          titleUrdu: job.titleUrdu,
          customerName: "Tasdeeq Shuda Gahak",
          customerNameUrdu: "تصدیق شدہ گاہک",
          amount: job.payAmount,
        },
      ],
    };
    setProfileModalState({ isOwn: false, profile: workerProfile });
  };

  if (isRestoringSession) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-emerald-50/75 via-slate-50 to-slate-100/90 flex flex-col items-center justify-center gap-3 p-6">
        <MeriAwaazLogo className="w-14 h-14" />
        <Loader2 className="w-6 h-6 text-emerald-700 animate-spin" />
        <p className="text-sm font-semibold text-slate-600">
          Meri Awaaz khul rahi hai...
        </p>
      </div>
    );
  }

  if (!authSession || !ownProfile) {
    return (
      <LoginView
        voiceEnabled={voiceEnabled}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const isCustomer = authSession.user.role === "customer";

  return (
    <div
      key={authSession.user.userId}
      className="min-h-screen bg-gradient-to-b from-emerald-50/40 via-slate-50 to-slate-100/70 text-slate-900 flex flex-col"
    >
      {/* Slim 3-Zone Top Header: Custom SVG Logo + Name | Compact Language Pill | Profile Avatar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-5xl mx-auto h-16 px-3 sm:px-5 flex items-center justify-between gap-2 sm:gap-4">
          {/* Left: Custom SVG Logo + App Name */}
          <div className="flex items-center gap-2.5 shrink-0">
            <MeriAwaazLogo className="w-9 h-9 shrink-0" />
            <h1 className="text-sm sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
              Meri Awaaz
            </h1>
          </div>

          {/* Center: Compact Language Selector Pill */}
          <div className="flex justify-center min-w-0">
            <LanguageBar voiceEnabled={voiceEnabled} />
          </div>

          {/* Right: Circular Profile Photo Avatar (Opens Meri Profile & Logout) */}
          <button
            type="button"
            onClick={() =>
              setProfileModalState({ isOwn: true, profile: ownProfile })
            }
            aria-label="Open Meri Profile"
            className="w-10 h-10 sm:w-11 sm:h-11 rounded-full border-2 border-emerald-600/80 bg-emerald-50 hover:border-emerald-700 flex items-center justify-center overflow-hidden shrink-0 shadow-xs transition-transform active:scale-95"
          >
            {ownProfile.avatarUrl ? (
              <img
                src={ownProfile.avatarUrl}
                alt={ownProfile.name}
                className="w-full h-full object-cover"
              />
            ) : (
              <User className="w-5 h-5 text-emerald-800" />
            )}
          </button>
        </div>
      </header>

      {/* Main Scrollable Content */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-5 pt-6 pb-28 space-y-5">
        {syncAlert && (
          <div
            role="alert"
            className="mb-3 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 flex items-start justify-between gap-3 text-rose-950 shadow-xs"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertCircle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs sm:text-sm font-bold leading-snug">
                  {syncAlert.roman}
                </p>
                <p className="font-urdu text-xs sm:text-sm text-rose-900" dir="rtl">
                  {syncAlert.urdu}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <SpeakButton
                id="sync-alert-speak"
                text={syncAlert.urdu}
                label="Listen to sync notice"
                tone="red"
              />
              <button
                type="button"
                onClick={() => setSyncAlert(null)}
                aria-label="Dismiss sync alert"
                className="min-h-[34px] min-w-[34px] rounded-lg hover:bg-rose-100 flex items-center justify-center text-rose-800 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {speechError && (
          <div
            role="alert"
            className="mb-4 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 flex items-start justify-between gap-3 text-amber-950 shadow-xs"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <p className="text-xs sm:text-sm font-semibold leading-snug">
                {speechError}
              </p>
            </div>
            <button
              type="button"
              onClick={clearSpeechError}
              aria-label="Dismiss voice notice"
              className="min-h-[34px] min-w-[34px] rounded-lg hover:bg-amber-100 flex items-center justify-center text-amber-800 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {!isCustomer && activeTab === "khata" && (
          <BolKhataView
            entries={khataEntries}
            completedJobs={completedJobs}
            voiceEnabled={voiceEnabled}
            onAddEntry={handleAddKhataEntry}
            onUpdateEntry={handleUpdateKhataEntry}
            onSettleEntry={handleSettleKhataEntry}
            onDeleteEntry={handleDeleteKhataEntry}
            onOpenReceipt={(entry) => setReceiptEntryId(entry.id)}
          />
        )}

        {activeTab === "estimator" && (
          <RateEstimatorView
            voiceEnabled={voiceEnabled}
            directoryWorkers={directoryWorkers}
            ownProfile={ownProfile}
            isCustomerMode={isCustomer}
            onAddEstimateToKhata={(entry) => {
              handleAddKhataEntry(entry);
            }}
            onOpenDirectoryWorkerProfile={(workerProfile) =>
              setProfileModalState({ isOwn: false, profile: workerProfile })
            }
            onOpenChat={handleOpenChat}
            onPostJob={isCustomer ? handleCustomerPostJob : undefined}
            onSwitchToMandi={
              isCustomer ? () => setActiveTab("mandi") : undefined
            }
          />
        )}

        {!isCustomer && activeTab === "jobs" && (
          <KaamBoardView
            jobs={jobs}
            appliedJobIds={appliedJobIds}
            ownProfile={ownProfile}
            chatMessages={chatMessages}
            totalKaamCount={(() => {
              const khataIds = new Set(khataEntries.map((e) => e.id));
              const khataSources = new Set(
                khataEntries.map((e) => e.sourceJobId).filter(Boolean)
              );
              const uniqueDone = completedJobs.filter(
                (j) => !khataIds.has(j.id) && !khataSources.has(j.jobId)
              );
              return khataEntries.length + uniqueDone.length;
            })()}
            verifiedKaamCount={(() => {
              const khataIds = new Set(khataEntries.map((e) => e.id));
              const khataSources = new Set(
                khataEntries.map((e) => e.sourceJobId).filter(Boolean)
              );
              const uniqueDone = completedJobs.filter(
                (j) => !khataIds.has(j.id) && !khataSources.has(j.jobId)
              );
              return (
                khataEntries.filter((e) => e.verified).length +
                uniqueDone.filter((j) => j.verified).length
              );
            })()}
            voiceEnabled={voiceEnabled}
            onToggleApply={handleToggleApplyJob}
            onAddJob={handleAddJob}
            onOpenWorkerProfile={handleOpenWorkerProfile}
            onOpenOwnProfile={() =>
              setProfileModalState({ isOwn: true, profile: ownProfile })
            }
            onOpenChat={handleOpenChat}
            onUpdateAvailability={handleUpdateAvailability}
            onAcceptJob={handleAcceptJob}
            onCompleteAcceptedJob={handleCompleteAcceptedJob}
          />
        )}

        {isCustomer && activeTab === "mandi" && (
          <WorkerMandiView
            directoryWorkers={directoryWorkers}
            jobs={jobs}
            ownProfile={ownProfile}
            chatMessages={chatMessages}
            voiceEnabled={voiceEnabled}
            customerArea={ownProfile.areaCity}
            onOpenWorkerProfile={(workerProfile) =>
              setProfileModalState({ isOwn: false, profile: workerProfile })
            }
            onPostJob={handleCustomerPostJob}
            onOpenChat={handleOpenChat}
          />
        )}
      </main>

      {/* Live Top Pop-Up Banner on New Incoming Firestore Message */}
      <MessageNotificationBanner
        notification={incomingNotification}
        onReply={handleOpenChat}
        onDismiss={() => setIncomingNotification(null)}
      />

      {/* Persistent Floating Emerald Chat Bubble Above Bottom Navigation */}
      {!isMessagesDrawerOpen && !activeChatPeer && (
        <FloatingChatButton
          unreadCount={totalUnreadMessages}
          onClick={() => setIsMessagesDrawerOpen(true)}
        />
      )}

      {/* Fixed Role-Based Bottom Navigation Bar with Custom SVG Icons */}
      <nav
        aria-label="Primary Navigation"
        className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200/90 pb-safe shadow-[0_-4px_20px_rgba(0,0,0,0.04)]"
      >
        <div
          className={`max-w-5xl mx-auto grid h-[76px] ${
            isCustomer ? "grid-cols-2" : "grid-cols-3"
          }`}
        >
          {(isCustomer
            ? ([
                {
                  id: "estimator",
                  label: "Total Kharcha",
                  urdu: "کل خرچہ",
                  speech:
                    "یہ کل خرچہ ہے، یہاں کام یا خراب چیز کی تصویر کھینچ کر سامان اور مزدوری کا اندازہ لگائیں",
                  renderIcon: (active: boolean) => (
                    <KharchaTabSvg active={active} className="w-7 h-7 shrink-0" />
                  ),
                },
                {
                  id: "mandi",
                  label: "Worker Dhoondo",
                  urdu: "مزدور منڈی",
                  speech:
                    "یہ مزدور منڈی ہے، یہاں آپ بجلی، پلمبر، مستری، پینٹر اور مکینک کاریگروں کو دیکھ کر ان کا پروفائل سن سکتے ہیں اور فوراً کال یا واٹس ایپ کر سکتے ہیں۔",
                  renderIcon: (active: boolean) => (
                    <MandiTabSvg active={active} className="w-7 h-7 shrink-0" />
                  ),
                },
              ] as const)
            : ([
                {
                  id: "khata",
                  label: "Hisaab Kitaab",
                  urdu: "حساب کتاب",
                  speech: "یہ حساب کتاب ہے، یہاں مائیک دبا کر بولیں اور اپنا حساب لکھیں",
                  renderIcon: (active: boolean) => (
                    <KhataTabSvg active={active} className="w-7 h-7 shrink-0" />
                  ),
                },
                {
                  id: "estimator",
                  label: "Total Kharcha",
                  urdu: "کل خرچہ",
                  speech:
                    "یہ کل خرچہ ہے، یہاں کام یا خراب چیز کی تصویر کھینچ کر سامان اور مزدوری کا اندازہ لگائیں",
                  renderIcon: (active: boolean) => (
                    <KharchaTabSvg active={active} className="w-7 h-7 shrink-0" />
                  ),
                },
                {
                  id: "jobs",
                  label: "Kaam Dhoondo",
                  urdu: "کام ڈھونڈو",
                  speech:
                    "یہ کام ڈھونڈو ہے، یہاں بول کر اپنا ہنر اور علاقہ بتائیں تاکہ قریبی لوگ آپ کو کام کے لیے بلا سکیں",
                  renderIcon: (active: boolean) => (
                    <KaamTabSvg active={active} className="w-7 h-7 shrink-0" />
                  ),
                },
              ] as const)
          ).map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <div
                key={tab.id}
                className={`relative flex items-stretch justify-center transition-colors ${
                  isActive ? "bg-emerald-50/70" : "hover:bg-slate-50"
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-4 right-4 h-1 rounded-b-full bg-emerald-700"
                  />
                )}
                <button
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  aria-current={isActive ? "page" : undefined}
                  className={`flex-1 min-h-[56px] flex flex-col items-center justify-center gap-0.5 pl-1.5 pr-8 sm:pr-10 ${
                    isActive
                      ? "text-emerald-900"
                      : "text-slate-600 hover:text-emerald-700"
                  }`}
                >
                  {tab.renderIcon(isActive)}
                  <span className="text-[10px] sm:text-xs font-bold whitespace-nowrap leading-tight">
                    {tab.label}
                  </span>
                  <span className="font-urdu text-[10px] sm:text-[11px] leading-none text-emerald-900/80 whitespace-nowrap">
                    {tab.urdu}
                  </span>
                </button>
                <div className="absolute top-1.5 right-1 sm:right-2 z-10">
                  <SpeakButton
                    id={`nav-tab-${tab.id}`}
                    text={tab.speech}
                    label={`Listen to ${tab.label} tab explanation`}
                    tone={isActive ? "emerald" : "light"}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </nav>

      {/* Shareable WhatsApp Receipt Modal (Workers only) */}
      {!isCustomer && (
        <ReceiptModal
          entry={receiptEntry}
          voiceEnabled={voiceEnabled}
          onVerifyEntry={handleVerifyKhataEntry}
          onClose={() => setReceiptEntryId(null)}
        />
      )}

      {/* Digital Profile & Settings Modal */}
      {profileModalState && (
        <MeriProfileModal
          key={`${profileModalState.isOwn ? "own" : "worker"}-${profileModalState.profile.id}`}
          isOpen={true}
          profile={(() => {
            if (profileModalState.isOwn) return ownProfile;
            const liveWorker = directoryWorkers.find(
              (w) =>
                (profileModalState.profile.userId &&
                  w.userId === profileModalState.profile.userId) ||
                w.id === profileModalState.profile.id
            );
            if (!liveWorker) return profileModalState.profile;
            return {
              ...profileModalState.profile,
              userId: liveWorker.userId,
              name: liveWorker.name,
              nameUrdu: liveWorker.nameUrdu,
              trade: liveWorker.tradeLabel || liveWorker.trade,
              tradeUrdu: liveWorker.tradeUrdu,
              areaCity: liveWorker.areaCity,
              areaCityUrdu: liveWorker.areaCityUrdu,
              experience: liveWorker.experience,
              experienceUrdu: liveWorker.experienceUrdu,
              phone: liveWorker.phone,
              avatarUrl: liveWorker.avatarUrl,
              verifiedJobsCount: liveWorker.verifiedJobsCount,
              sampleHistory: liveWorker.recentWork,
              availabilityStatus: liveWorker.availabilityStatus,
              liveAreaNote: liveWorker.liveAreaNote,
              liveAreaNoteUrdu: liveWorker.liveAreaNoteUrdu,
            };
          })()}
          isOwnProfile={profileModalState.isOwn}
          userRole={authSession.user.role}
          accountIdentifier={
            profileModalState.isOwn
              ? authSession.user.identifierDisplay
              : undefined
          }
          khataEntries={khataEntries}
          completedJobs={profileModalState.isOwn ? completedJobs : []}
          voiceEnabled={voiceEnabled}
          onToggleVoice={
            profileModalState.isOwn
              ? () =>
                  setVoiceEnabled((prev) => {
                    if (prev) stopSpeaking();
                    return !prev;
                  })
              : undefined
          }
          onUpdateOwnProfile={(updated) => {
            setOwnProfile(updated);
            void saveOwnProfileToFirestore(
              authSession.user.userId,
              authSession.user.role,
              updated,
              khataEntries,
              completedJobs
            ).catch((err) => reportSyncError(err));
          }}
          onVerifyEntry={handleVerifyKhataEntry}
          onSaveReview={handleSaveCustomerReview}
          onLogout={
            profileModalState.isOwn ? () => void handleLogout() : undefined
          }
          onClose={() => setProfileModalState(null)}
        />
      )}
      {/* Messages / Guftagu (گفتگو) Conversations Drawer */}
      <MessagesDrawerModal
        isOpen={isMessagesDrawerOpen}
        currentUserId={authSession.user.userId}
        conversations={conversations}
        onSelectConversation={handleOpenChat}
        onClose={() => setIsMessagesDrawerOpen(false)}
      />

      {/* Real-Time WhatsApp/inDrive Voice & Text Chat Modal */}
      {activeChatPeer && (
        <ChatRoomModal
          isOpen={true}
          peer={(() => {
            if (activeChatPeer.role !== "worker") return activeChatPeer;
            const liveWorker = directoryWorkers.find(
              (w) => w.userId === activeChatPeer.userId
            );
            return liveWorker
              ? {
                  ...activeChatPeer,
                  availabilityStatus: liveWorker.availabilityStatus,
                  phone: liveWorker.phone || activeChatPeer.phone,
                  avatarUrl: liveWorker.avatarUrl ?? activeChatPeer.avatarUrl,
                }
              : activeChatPeer;
          })()}
          currentUser={authSession.user}
          ownProfile={ownProfile}
          messages={chatMessages}
          voiceEnabled={voiceEnabled}
          onMessageSent={(msg) => {
            knownMessageIdsRef.current.add(msg.id);
            markPeerAsRead(activeChatPeer.userId);
            setChatMessages((prev) =>
              prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
            );
          }}
          onClose={() => setActiveChatPeer(null)}
        />
      )}
    </div>
  );
}
