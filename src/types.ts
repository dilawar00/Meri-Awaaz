export type ActiveTab = "khata" | "estimator" | "jobs" | "mandi";

export type UserRole = "worker" | "customer";

export type WorkerAvailabilityStatus = "online" | "booked" | "offline";

export type ConcreteLanguage =
  | "urdu"
  | "punjabi"
  | "pashto"
  | "saraiki"
  | "sindhi";

export type AppLanguage = "auto" | ConcreteLanguage;

export type VerificationMethod = "customer_code" | "photo_ai";

export interface CustomerReview {
  rating: number;
  text: string;
  textUrdu?: string;
  createdAt: string;
}

export interface KhataEntry {
  id: string;
  customerName: string;
  customerNameUrdu?: string;
  workDescription: string;
  workDescriptionUrdu: string;
  totalAmount: number;
  paidAmount: number;
  pendingAmount: number;
  createdAt: string;
  rawTranscript?: string;
  verified?: boolean;
  verificationMethod?: VerificationMethod;
  verifiedAt?: string;
  verificationNote?: string;
  customerReview?: CustomerReview;
  workerRatedCustomer?: CustomerReview;
  sourceJobId?: string;
}

export interface RateMaterialItem {
  item: string;
  itemUrdu: string;
  approxCost: number;
}

export interface RateEstimate {
  detectedTrade: string;
  jobTitle: string;
  jobTitleUrdu: string;
  detectedIssue: string;
  detectedIssueUrdu: string;
  estimatedLaborMin: number;
  estimatedLaborMax: number;
  estimatedMaterialMin: number;
  estimatedMaterialMax: number;
  estimatedHours: string;
  materialsNeeded: RateMaterialItem[];
  urduAdvice: string;
  spokenSummary: string;
  detectedLanguage?: AppLanguage;
  responseLanguage?: AppLanguage;
}

export type TradeCategory =
  | "All"
  | "Plumber"
  | "Electrician"
  | "Mason"
  | "Painter"
  | "Technician";

export interface VerifiedWorkItem {
  id: string;
  title: string;
  titleUrdu: string;
  customerName: string;
  customerNameUrdu?: string;
  amount: number;
  paidAmount?: number;
  pendingAmount?: number;
  createdAt?: string;
  verified?: boolean;
  verificationMethod?: VerificationMethod;
  verifiedAt?: string;
  verificationNote?: string;
  customerReview?: CustomerReview;
}

export interface KarigarProfile {
  id: string;
  userId?: string;
  name: string;
  nameUrdu: string;
  trade: string;
  tradeUrdu: string;
  areaCity: string;
  areaCityUrdu: string;
  experience: string;
  experienceUrdu: string;
  phone: string;
  email?: string;
  avatarUrl?: string;
  verifiedJobsCount?: number;
  sampleHistory?: VerifiedWorkItem[];
  availabilityStatus?: WorkerAvailabilityStatus;
  liveAreaNote?: string;
  liveAreaNoteUrdu?: string;
  activeAcceptedJobId?: string;
  activeAcceptedJobTitle?: string;
}

export interface DirectoryWorker {
  id: string;
  userId?: string;
  name: string;
  nameUrdu: string;
  trade: Exclude<TradeCategory, "All">;
  tradeLabel?: string;
  tradeUrdu: string;
  areaCity: string;
  areaCityUrdu: string;
  experience: string;
  experienceUrdu: string;
  phone: string;
  avatarUrl?: string;
  verifiedJobsCount: number;
  recentWork: VerifiedWorkItem[];
  availabilityStatus?: WorkerAvailabilityStatus;
  liveAreaNote?: string;
  liveAreaNoteUrdu?: string;
}

export interface JobListing {
  id: string;
  trade: Exclude<TradeCategory, "All">;
  title: string;
  titleUrdu: string;
  area: string;
  city: string;
  payLabel: string;
  payAmount: number;
  duration: string;
  posterUserId?: string;
  posterName: string;
  posterNameUrdu?: string;
  posterProfileId?: string;
  posterAvatarUrl?: string;
  experience?: string;
  experienceUrdu?: string;
  verifiedJobsCount?: number;
  recentWork?: VerifiedWorkItem[];
  phone: string;
  description: string;
  descriptionUrdu: string;
  postedAgo: string;
  createdAt?: string;
  urgent?: boolean;
  status?: "open" | "accepted" | "completed";
  targetWorkerUserId?: string;
  targetWorkerName?: string;
  acceptedByUserId?: string;
  acceptedByName?: string;
  acceptedByNameUrdu?: string;
  acceptedByPhone?: string;
  acceptedByAvatarUrl?: string;
  acceptedAt?: string;
  completedAt?: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  jobId?: string;
  senderUserId: string;
  senderRole: UserRole;
  senderName: string;
  recipientUserId: string;
  kind: "text" | "voice";
  text: string;
  textUrdu?: string;
  audioBase64?: string;
  audioMimeType?: string;
  durationSeconds?: number;
  createdAt: string;
}

export interface ChatPeer {
  userId: string;
  name: string;
  nameUrdu?: string;
  phone: string;
  avatarUrl?: string;
  role: UserRole;
  availabilityStatus?: WorkerAvailabilityStatus;
  subtitle?: string;
  jobId?: string;
  jobTitle?: string;
}

export interface SyncPayload {
  workers: DirectoryWorker[];
  jobs: JobListing[];
  messages: ChatMessage[];
  myProfile?: KarigarProfile;
  serverTime: string;
}

export interface UserAccount {
  userId: string;
  identifierDisplay: string;
  identifierType: "phone" | "email";
  role: UserRole;
  hasPin: boolean;
  createdAt: string;
}

export interface AuthSession {
  token: string;
  user: UserAccount;
}

export interface CompletedJobRecord {
  id: string;
  jobId: string;
  title: string;
  titleUrdu: string;
  customerName: string;
  customerNameUrdu?: string;
  area?: string;
  city?: string;
  amount: number;
  completedAt: string;
  verified: boolean;
  customerReview?: CustomerReview;
}

export interface UserWorkspace {
  profile: KarigarProfile;
  khataEntries: KhataEntry[];
  appliedJobIds: string[];
  completedJobs?: CompletedJobRecord[];
}
