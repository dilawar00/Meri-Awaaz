import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Loader2,
  Mic,
  Pause,
  Phone,
  Play,
  Send,
  Square,
  User,
  X,
} from "lucide-react";
import type {
  ChatMessage,
  ChatPeer,
  KarigarProfile,
  UserAccount,
} from "../types";
import {
  decodeBase64ToUint8Array,
  transcribeChatVoiceClient,
} from "../services/geminiClient";
import {
  saveVoiceMessageInFirestore,
  sendTextMessageInFirestore,
} from "../services/firestoreService";
import {
  applyDetectedSpeechLanguage,
  getAppLanguage,
  speakUrduAudio,
} from "../utils/speech";
import { SpeakButton } from "./SpeakButton";

interface ChatRoomModalProps {
  isOpen: boolean;
  peer: ChatPeer | null;
  currentUser: UserAccount;
  ownProfile: KarigarProfile;
  messages: ChatMessage[];
  voiceEnabled: boolean;
  onMessageSent: (message: ChatMessage) => void;
  onClose: () => void;
}

const QUICK_CHIPS = [
  {
    text: "Main aa raha hun 🛵",
    textUrdu: "میں آ رہا ہوں",
  },
  {
    text: "Location batayein 📍",
    textUrdu: "لوکیشن بتائیں",
  },
  {
    text: "Rate tay hai ✅",
    textUrdu: "ریٹ طے ہے",
  },
];

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = result.indexOf(",");
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function formatMessageTime(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "";
  try {
    return new Date(ts).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function ChatRoomModal({
  isOpen,
  peer,
  currentUser,
  ownProfile,
  messages,
  voiceEnabled,
  onMessageSent,
  onClose,
}: ChatRoomModalProps) {
  const currentUserId = currentUser.userId;
  const [draftText, setDraftText] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [isUploadingVoice, setIsUploadingVoice] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [playingVoiceId, setPlayingVoiceId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const recordingStartRef = useRef<number>(0);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const audioObjectUrlRef = useRef<string | null>(null);

  const threadMessages = useMemo(() => {
    if (!peer) return [];
    return messages.filter(
      (m) =>
        (m.senderUserId === currentUserId &&
          m.recipientUserId === peer.userId) ||
        (m.senderUserId === peer.userId && m.recipientUserId === currentUserId)
    );
  }, [messages, currentUserId, peer]);

  useEffect(() => {
    if (!isOpen) return;
    feedEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [isOpen, threadMessages.length, peer?.userId]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== "inactive"
      ) {
        mediaRecorderRef.current.stop();
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
        audioPlayerRef.current = null;
      }
      if (audioObjectUrlRef.current) {
        URL.revokeObjectURL(audioObjectUrlRef.current);
        audioObjectUrlRef.current = null;
      }
    };
  }, []);

  if (!isOpen || !peer) return null;

  const cleanPhone = (peer.phone || "").replace(/[^0-9+]/g, "");

  const statusBadge =
    peer.role === "customer"
      ? {
          dotColor: "bg-emerald-500",
          label: "Gahak · Customer",
          className: "bg-emerald-50 border-emerald-200 text-emerald-900",
        }
      : peer.availabilityStatus === "booked"
        ? {
            dotColor: "bg-amber-500",
            label: "Booked",
            className: "bg-amber-50 border-amber-200 text-amber-900",
          }
        : peer.availabilityStatus === "offline"
          ? {
              dotColor: "bg-rose-500",
              label: "Offline",
              className: "bg-rose-50 border-rose-200 text-rose-900",
            }
          : {
              dotColor: "bg-emerald-500",
              label: "Online",
              className: "bg-emerald-50 border-emerald-200 text-emerald-900",
            };

  const sendTextMessage = async (text: string, textUrdu?: string) => {
    const clean = text.trim();
    if (!clean || isSending) return;
    setIsSending(true);
    setErrorMsg(null);
    try {
      const savedMessage = await sendTextMessageInFirestore(
        currentUser,
        ownProfile,
        peer.userId,
        clean,
        textUrdu,
        peer.jobId
      );
      onMessageSent(savedMessage);
      setDraftText("");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Paigham bheja nahi ja saka."
      );
    } finally {
      setIsSending(false);
    }
  };

  const uploadVoiceNote = async (
    blob: Blob,
    mimeType: string,
    durationSeconds: number
  ) => {
    setIsUploadingVoice(true);
    setErrorMsg(null);
    try {
      const audioBase64 = await blobToBase64(blob);
      let romanText = "Voice Note";
      let urduText = "وائس پیغام";

      try {
        const data = await transcribeChatVoiceClient({
          audioBase64,
          mimeType,
          preferredLanguage: getAppLanguage(),
        });
        if (data.detectedLanguage || data.responseLanguage) {
          applyDetectedSpeechLanguage(
            data.detectedLanguage || data.responseLanguage
          );
        }
        if (typeof data.romanText === "string" && data.romanText.trim()) {
          romanText = data.romanText.trim();
        }
        if (typeof data.urduText === "string" && data.urduText.trim()) {
          urduText = data.urduText.trim();
        }
      } catch {
        // Fallback to saving the voice note even if transcription fails
      }

      const savedVoiceMsg = await saveVoiceMessageInFirestore(
        currentUser,
        ownProfile,
        {
          recipientUserId: peer.userId,
          text: romanText,
          textUrdu: urduText,
          audioBase64,
          audioMimeType: mimeType,
          durationSeconds,
          jobId: peer.jobId,
        }
      );
      onMessageSent(savedVoiceMsg);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Voice note bheja nahi ja saka."
      );
    } finally {
      setIsUploadingVoice(false);
    }
  };

  const stopRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== "inactive"
    ) {
      mediaRecorderRef.current.stop();
    }
    setIsRecordingVoice(false);
  };

  const handleToggleVoiceRecord = async () => {
    if (isUploadingVoice) return;
    if (isRecordingVoice) {
      stopRecording();
      return;
    }

    setErrorMsg(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg(
        "Is browser mein microphone dastiyab nahi hai. Neeche chips ya likh kar paigham bhejein."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      const preferredTypes = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg",
      ];
      const mimeType =
        preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || "";

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        const finalType = recorder.mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: finalType });
        const duration = Math.max(
          1,
          Math.round((Date.now() - recordingStartRef.current) / 1000)
        );
        streamRef.current?.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        if (blob.size > 0) {
          void uploadVoiceNote(blob, finalType, duration);
        }
      };

      recordingStartRef.current = Date.now();
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingVoice(true);
      setRecordingSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setErrorMsg(
        "Microphone ki ijazat nahi mili. Browser settings mein mic allow karein."
      );
    }
  };

  const handleTogglePlayVoiceNote = (msg: ChatMessage) => {
    if (playingVoiceId === msg.id) {
      audioPlayerRef.current?.pause();
      audioPlayerRef.current = null;
      if (audioObjectUrlRef.current) {
        URL.revokeObjectURL(audioObjectUrlRef.current);
        audioObjectUrlRef.current = null;
      }
      setPlayingVoiceId(null);
      return;
    }

    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      audioPlayerRef.current = null;
    }
    if (audioObjectUrlRef.current) {
      URL.revokeObjectURL(audioObjectUrlRef.current);
      audioObjectUrlRef.current = null;
    }

    if (!msg.audioBase64) {
      void speakUrduAudio(msg.textUrdu || msg.text, {
        key: `chat-fallback-voice-${msg.id}`,
        enabled: voiceEnabled,
      });
      return;
    }

    try {
      const audioBytes = decodeBase64ToUint8Array(msg.audioBase64);
      const voiceBlob = new Blob([audioBytes.slice().buffer], {
        type: msg.audioMimeType || "audio/webm",
      });
      const blobUrl = URL.createObjectURL(voiceBlob);
      audioObjectUrlRef.current = blobUrl;

      const audio = new Audio(blobUrl);
      audioPlayerRef.current = audio;
      setPlayingVoiceId(msg.id);
      audio.onended = () => {
        setPlayingVoiceId(null);
        audioPlayerRef.current = null;
        if (audioObjectUrlRef.current === blobUrl) {
          URL.revokeObjectURL(blobUrl);
          audioObjectUrlRef.current = null;
        }
      };
      audio.onerror = () => {
        setPlayingVoiceId(null);
        audioPlayerRef.current = null;
        if (audioObjectUrlRef.current === blobUrl) {
          URL.revokeObjectURL(blobUrl);
          audioObjectUrlRef.current = null;
        }
        void speakUrduAudio(msg.textUrdu || msg.text, {
          key: `chat-fallback-voice-${msg.id}`,
          enabled: voiceEnabled,
        });
      };
      void audio.play().catch(() => {
        setPlayingVoiceId(null);
        void speakUrduAudio(msg.textUrdu || msg.text, {
          key: `chat-fallback-voice-${msg.id}`,
          enabled: voiceEnabled,
        });
      });
    } catch {
      setPlayingVoiceId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Chat with ${peer.name}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg h-[90vh] sm:h-[660px] bg-slate-50 rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden border border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top WhatsApp / inDrive Chat Header */}
        <header className="bg-emerald-800 text-white px-4 py-3.5 flex items-center justify-between gap-2 shrink-0 shadow-xs">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-full border-2 border-emerald-300 bg-emerald-900 flex items-center justify-center shrink-0 overflow-hidden">
              {peer.avatarUrl ? (
                <img
                  src={peer.avatarUrl}
                  alt={peer.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <User className="w-6 h-6 text-emerald-100" />
              )}
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold truncate">{peer.name}</h2>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-bold shrink-0 ${statusBadge.className}`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${statusBadge.dotColor}`}
                  />
                  <span>{statusBadge.label}</span>
                </span>
              </div>
              <p className="text-xs text-emerald-100 truncate">
                {peer.jobTitle || peer.subtitle || peer.phone || "Meri Awaaz Chat"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {cleanPhone && (
              <a
                href={`tel:${cleanPhone}`}
                aria-label={`Seedha Call ${peer.name}`}
                className="min-h-[42px] px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-xs transition-colors"
              >
                <Phone className="w-4 h-4 shrink-0" />
                <span>Call</span>
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close chat"
              className="min-h-[42px] min-w-[42px] rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* Conversation Feed */}
        <div className="flex-1 overflow-y-auto px-3.5 py-4 space-y-3 bg-gradient-to-b from-emerald-50/40 to-slate-100/70">
          {threadMessages.length === 0 ? (
            <div className="bg-white rounded-2xl border border-emerald-200/80 p-5 text-center space-y-2.5 my-4 shadow-xs">
              <p className="text-sm font-bold text-slate-900">
                {peer.name} se seedhi baat karein
              </p>
              <p className="font-urdu text-sm text-emerald-900" dir="rtl">
                نیچے دیا گیا مائیک بٹن دبا کر آواز میں پیغام بھیجیں یا آسان اردو بٹن دبائیں
              </p>
              <div className="flex justify-center pt-1">
                <SpeakButton
                  id="chat-empty-guide"
                  text="یہاں آپ بول کر یا لکھ کر بات کر سکتے ہیں۔ کسی بھی آنے والے پیغام کے ساتھ اسپیکر بٹن دبا کر اسے اردو میں سنیں۔"
                  label="Listen to chat instructions"
                  tone="emerald"
                />
              </div>
            </div>
          ) : (
            threadMessages.map((msg) => {
              const isMine = msg.senderUserId === currentUserId;
              const isPlaying = playingVoiceId === msg.id;
              const spokenText = msg.textUrdu || msg.text;

              return (
                <div
                  key={msg.id}
                  className={`flex ${isMine ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[86%] rounded-2xl px-3.5 py-2.5 shadow-xs space-y-1.5 ${
                      isMine
                        ? "bg-emerald-700 text-white rounded-br-sm"
                        : "bg-white border border-slate-200 text-slate-900 rounded-bl-sm"
                    }`}
                  >
                    {msg.kind === "voice" && (
                      <div className="flex items-center gap-2 pb-1">
                        <button
                          type="button"
                          onClick={() => handleTogglePlayVoiceNote(msg)}
                          className={`min-h-[36px] px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors ${
                            isMine
                              ? "bg-white/20 hover:bg-white/30 text-white"
                              : "bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200"
                          }`}
                        >
                          {isPlaying ? (
                            <Pause className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <Play className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>
                            {isPlaying
                              ? "Chala raha..."
                              : `Voice Note (${msg.durationSeconds || 2}s)`}
                          </span>
                        </button>
                      </div>
                    )}

                    <div className="flex items-start justify-between gap-2.5">
                      <div className="min-w-0 space-y-1">
                        <p className="text-sm font-medium leading-snug break-words">
                          {msg.text}
                        </p>
                        {msg.textUrdu && msg.textUrdu !== msg.text && (
                          <p
                            className={`font-urdu text-sm leading-snug ${
                              isMine ? "text-emerald-100" : "text-emerald-900"
                            }`}
                            dir="rtl"
                          >
                            {msg.textUrdu}
                          </p>
                        )}
                      </div>

                      {!isMine && (
                        <div className="shrink-0 pt-0.5">
                          <SpeakButton
                            id={`chat-msg-speak-${msg.id}`}
                            text={spokenText}
                            label={`Listen to message from ${msg.senderName}`}
                            tone="emerald"
                          />
                        </div>
                      )}
                    </div>

                    <p
                      className={`text-[10px] font-semibold text-right ${
                        isMine ? "text-emerald-100/80" : "text-slate-400"
                      }`}
                    >
                      {formatMessageTime(msg.createdAt)}
                    </p>
                  </div>
                </div>
              );
            })
          )}
          <div ref={feedEndRef} />
        </div>

        {/* Footer: Quick 1-Tap Urdu Chips + Voice-First Mic + Text Input */}
        <footer className="bg-white border-t border-slate-200 p-3 space-y-2.5 shrink-0">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 flex items-center gap-2 text-xs font-semibold text-rose-900"
            >
              <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Quick 1-Tap Urdu Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {QUICK_CHIPS.map((chip) => (
              <button
                key={chip.text}
                type="button"
                disabled={isSending || isUploadingVoice}
                onClick={() => void sendTextMessage(chip.text, chip.textUrdu)}
                className="min-h-[38px] px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-950 text-xs font-bold whitespace-nowrap shrink-0 transition-colors disabled:opacity-60"
              >
                {chip.text}
              </button>
            ))}
          </div>

          {/* Voice Mic + Text Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendTextMessage(draftText);
            }}
            className="flex items-center gap-2"
          >
            <button
              type="button"
              disabled={isUploadingVoice}
              onClick={() => void handleToggleVoiceRecord()}
              aria-label={
                isRecordingVoice
                  ? "Voice recording rokein aur bhejein"
                  : "Bol kar voice paigham bhejein"
              }
              className={`min-h-[52px] px-3.5 rounded-2xl font-bold text-xs flex items-center justify-center gap-1.5 shrink-0 shadow-xs transition-all active:scale-95 ${
                isUploadingVoice
                  ? "bg-slate-600 text-white cursor-wait"
                  : isRecordingVoice
                    ? "bg-rose-600 hover:bg-rose-700 text-white ring-4 ring-rose-200 animate-pulse"
                    : "bg-emerald-700 hover:bg-emerald-800 text-white"
              }`}
            >
              {isUploadingVoice ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin shrink-0" />
                  <span>Bhej raha...</span>
                </>
              ) : isRecordingVoice ? (
                <>
                  <Square className="w-4 h-4 fill-current shrink-0" />
                  <span className="tabular-pkr">
                    {formatTimer(recordingSeconds)}
                  </span>
                </>
              ) : (
                <>
                  <Mic className="w-5 h-5 shrink-0" />
                  <span className="hidden sm:inline">Bol Kar</span>
                </>
              )}
            </button>

            <input
              type="text"
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              disabled={isRecordingVoice || isUploadingVoice}
              placeholder={
                isRecordingVoice
                  ? "Sun raha hoon... dubara dabayein bhejne ke liye"
                  : "Paigham likhein..."
              }
              className="flex-1 min-h-[52px] rounded-2xl border-2 border-slate-200 focus:border-emerald-700 bg-slate-50 focus:bg-white px-4 text-sm text-slate-900"
            />

            <button
              type="submit"
              disabled={!draftText.trim() || isSending || isRecordingVoice}
              aria-label="Send message"
              className="min-h-[52px] min-w-[52px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-200 disabled:text-slate-400 text-white flex items-center justify-center shrink-0 transition-colors"
            >
              {isSending ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Send className="w-5 h-5" />
              )}
            </button>
          </form>
        </footer>
      </div>
    </div>
  );
}
