import { useId } from "react";

interface SvgProps {
  className?: string;
}

/**
 * Custom Meri Awaaz SVG Emblem
 * Blends soundwaves with a subtle craftsman/home silhouette in Emerald Green & Gold.
 */
export function MeriAwaazLogo({ className = "w-10 h-10" }: SvgProps) {
  const uid = useId().replace(/:/g, "");
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${uid}-bg`} x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#059669" />
          <stop offset="55%" stopColor="#047857" />
          <stop offset="100%" stopColor="#064E3B" />
        </linearGradient>
        <linearGradient id={`${uid}-gold`} x1="18" y1="14" x2="52" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FDE68A" />
          <stop offset="55%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#D97706" />
        </linearGradient>
      </defs>

      <rect x="2" y="2" width="60" height="60" rx="18" fill={`url(#${uid}-bg)`} />
      <rect
        x="3.5"
        y="3.5"
        width="57"
        height="57"
        rx="16.5"
        stroke={`url(#${uid}-gold)`}
        strokeOpacity="0.45"
        strokeWidth="1.5"
      />

      {/* Outer Golden Soundwaves */}
      <path
        d="M15 26C11.5 30.5 11.5 36.5 15 41"
        stroke={`url(#${uid}-gold)`}
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <path
        d="M49 26C52.5 30.5 52.5 36.5 49 41"
        stroke={`url(#${uid}-gold)`}
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <path
        d="M10.5 22C5.5 28.5 5.5 38.5 10.5 45"
        stroke={`url(#${uid}-gold)`}
        strokeOpacity="0.55"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M53.5 22C58.5 28.5 58.5 38.5 53.5 45"
        stroke={`url(#${uid}-gold)`}
        strokeOpacity="0.55"
        strokeWidth="2.2"
        strokeLinecap="round"
      />

      {/* Home Roofline */}
      <path
        d="M18 30L32 18.5L46 30"
        stroke="#FFFFFF"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* House Body / Craftsman Arch */}
      <path
        d="M22 29.5V45.5C22 46.6 22.9 47.5 24 47.5H40C41.1 47.5 42 46.6 42 45.5V29.5"
        fill="#FFFFFF"
        fillOpacity="0.14"
        stroke="#FFFFFF"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />

      {/* Voice Equalizer + Subtle Wrench Keystone Inside Home */}
      <rect x="26.5" y="34" width="3" height="9" rx="1.5" fill={`url(#${uid}-gold)`} />
      <rect x="30.8" y="29" width="3" height="14" rx="1.5" fill="#FFFFFF" />
      <rect x="35.1" y="35.5" width="3" height="7.5" rx="1.5" fill={`url(#${uid}-gold)`} />
    </svg>
  );
}

/**
 * Realistic Custom Illustration: Pakistani Karigar (Skilled Technician / Craftsman)
 */
export function KarigarRoleIllustration({ className = "w-20 h-20" }: SvgProps) {
  const uid = useId().replace(/:/g, "");
  return (
    <svg
      viewBox="0 0 96 96"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${uid}-sky`} x1="12" y1="8" x2="84" y2="88" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ECFDF5" />
          <stop offset="100%" stopColor="#D1FAE5" />
        </linearGradient>
        <linearGradient id={`${uid}-hat`} x1="28" y1="16" x2="66" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FCD34D" />
          <stop offset="100%" stopColor="#D97706" />
        </linearGradient>
        <linearGradient id={`${uid}-vest`} x1="22" y1="54" x2="72" y2="88" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#059669" />
          <stop offset="100%" stopColor="#064E3B" />
        </linearGradient>
        <linearGradient id={`${uid}-steel`} x1="64" y1="36" x2="84" y2="76" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#E2E8F0" />
          <stop offset="100%" stopColor="#64748B" />
        </linearGradient>
      </defs>

      <circle cx="48" cy="48" r="44" fill={`url(#${uid}-sky)`} stroke="#A7F3D0" strokeWidth="2" />

      {/* Subtle Workshop Gear Backdrop */}
      <circle cx="72" cy="24" r="10" fill="#A7F3D0" fillOpacity="0.45" />
      <circle cx="72" cy="24" r="4" fill="#ECFDF5" />

      {/* Craftsman Shoulders / Kurta Collar */}
      <path
        d="M21 83C22.5 66 33 58 46 58C59 58 69.5 66 71 83"
        fill="#F8FAFC"
        stroke="#CBD5E1"
        strokeWidth="1.5"
      />

      {/* Emerald Craftsman Utility Vest */}
      <path
        d="M25 83C26.5 67.5 34.5 60 40 59.5L46 72L52 59.5C57.5 60 65.5 67.5 67 83H25Z"
        fill={`url(#${uid}-vest)`}
      />
      {/* Gold Pocket Trim */}
      <rect x="30" y="70" width="9" height="7" rx="1.5" fill="#047857" stroke="#FCD34D" strokeWidth="1.2" />

      {/* Neck & Face */}
      <rect x="41" y="50" width="10" height="11" rx="4" fill="#D99B72" />
      <path
        d="M32 38C32 29.5 38 24 46 24C54 24 60 29.5 60 38V42C60 50.5 53.7 56.5 46 56.5C38.3 56.5 32 50.5 32 42V38Z"
        fill="#E5AC84"
      />
      {/* Ears */}
      <circle cx="31.5" cy="41.5" r="3" fill="#D99B72" />
      <circle cx="60.5" cy="41.5" r="3" fill="#D99B72" />

      {/* Hair & Friendly Mustache */}
      <path d="M32 37C32 32 36 28 46 28C56 28 60 32 60 37" fill="#1E293B" />
      <circle cx="41" cy="40" r="1.6" fill="#0F172A" />
      <circle cx="51" cy="40" r="1.6" fill="#0F172A" />
      <path
        d="M40.5 46.2C42.5 44.8 44.5 45 46 45.8C47.5 45 49.5 44.8 51.5 46.2"
        stroke="#1E293B"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M42.5 49.5C44.5 51.2 47.5 51.2 49.5 49.5"
        stroke="#9A3412"
        strokeWidth="1.6"
        strokeLinecap="round"
      />

      {/* Safety Hard-Hat in Gold */}
      <path
        d="M29 33.5C29 23.5 36.5 16.5 46 16.5C55.5 16.5 63 23.5 63 33.5H29Z"
        fill={`url(#${uid}-hat)`}
      />
      <rect x="43.5" y="16.5" width="5" height="14" rx="2.5" fill="#FEF3C7" fillOpacity="0.65" />
      <path
        d="M26 33.5H66"
        stroke="#B45309"
        strokeWidth="3.5"
        strokeLinecap="round"
      />

      {/* Realistic Chrome Adjustable Wrench Held on Right */}
      <g transform="rotate(14 73 56)">
        <rect x="70" y="45" width="6.5" height="31" rx="3" fill={`url(#${uid}-steel)`} stroke="#475569" strokeWidth="1" />
        <path
          d="M66.5 41.5C66.5 37 70 34 73.2 34C76.4 34 80 37 80 41.5C80 44.5 78 46.8 75.5 47.5H71C68.5 46.8 66.5 44.5 66.5 41.5Z"
          fill={`url(#${uid}-steel)`}
          stroke="#475569"
          strokeWidth="1"
        />
        <rect x="71" y="34" width="4.5" height="6.5" rx="1" fill={`url(#${uid}-sky)`} />
      </g>
    </svg>
  );
}

/**
 * Realistic Custom Illustration: Pakistani Gahak (Homeowner + Modern House Emblem)
 */
export function GahakRoleIllustration({ className = "w-20 h-20" }: SvgProps) {
  const uid = useId().replace(/:/g, "");
  return (
    <svg
      viewBox="0 0 96 96"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${uid}-bg`} x1="10" y1="8" x2="86" y2="88" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFBEB" />
          <stop offset="100%" stopColor="#ECFDF5" />
        </linearGradient>
        <linearGradient id={`${uid}-roof`} x1="20" y1="20" x2="72" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#047857" />
          <stop offset="100%" stopColor="#064E3B" />
        </linearGradient>
        <linearGradient id={`${uid}-gold`} x1="60" y1="54" x2="80" y2="78" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FDE68A" />
          <stop offset="100%" stopColor="#D97706" />
        </linearGradient>
      </defs>

      <circle cx="48" cy="48" r="44" fill={`url(#${uid}-bg)`} stroke="#FDE68A" strokeWidth="2" />

      {/* Modern House Emblem Backdrop */}
      <path
        d="M21 44L48 21L75 44"
        stroke={`url(#${uid}-roof)`}
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M27 42V71H69V42L48 24L27 42Z"
        fill="#FFFFFF"
        stroke="#CBD5E1"
        strokeWidth="1.5"
      />
      {/* Warm Sunlit Window */}
      <rect x="33" y="42" width="10" height="10" rx="2" fill="#FEF3C7" stroke="#F59E0B" strokeWidth="1.2" />
      <line x1="38" y1="42" x2="38" y2="52" stroke="#F59E0B" strokeWidth="1" />
      <line x1="33" y1="47" x2="43" y2="47" stroke="#F59E0B" strokeWidth="1" />

      {/* Homeowner Portrait Foreground */}
      <path
        d="M32 82C33.5 69 40.5 63.5 51 63.5C61.5 63.5 68.5 69 70 82H32Z"
        fill="#0F766E"
      />
      <path d="M44 63.5L51 74L58 63.5" fill="#F8FAFC" />
      <rect x="47.5" y="56" width="7" height="9" rx="3" fill="#D99B72" />
      <circle cx="51" cy="47.5" r="10.5" fill="#E5AC84" />
      {/* Hair */}
      <path
        d="M40.5 46C40.5 39.5 45 35.5 51 35.5C57 35.5 61.5 39.5 61.5 46C59 42.5 55.5 41.5 51 41.5C46.5 41.5 43 42.5 40.5 46Z"
        fill="#1E293B"
      />
      <circle cx="47.5" cy="47.5" r="1.4" fill="#0F172A" />
      <circle cx="54.5" cy="47.5" r="1.4" fill="#0F172A" />
      <path
        d="M48 52.5C49.8 54 52.2 54 54 52.5"
        stroke="#9A3412"
        strokeWidth="1.5"
        strokeLinecap="round"
      />

      {/* Gold Verified Home Key / Shield Badge */}
      <circle cx="72" cy="67" r="11" fill={`url(#${uid}-gold)`} stroke="#FFFFFF" strokeWidth="2" />
      <path
        d="M67.5 67L70.5 70L76.5 64"
        stroke="#78350F"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export type TradeIllustrationKind =
  | "All"
  | "Auto"
  | "Plumber"
  | "Electrician"
  | "Mason"
  | "Raj Mistri"
  | "Painter"
  | "Technician";

/**
 * Custom Realistic SVG Icon Badges for Every Trade
 */
export function TradeIllustrationSvg({
  trade,
  className = "w-8 h-8",
}: {
  trade: string;
  className?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const normalized = trade.toLowerCase();

  if (normalized === "auto") {
    return (
      <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
        <rect x="4" y="4" width="40" height="40" rx="12" fill="#ECFDF5" />
        <path d="M12 18V13H17M31 13H36V18M36 30V35H31M17 35H12V30" stroke="#047857" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="24" cy="24" r="7" fill="#FEF3C7" stroke="#D97706" strokeWidth="2.2" />
        <circle cx="24" cy="24" r="3" fill="#059669" />
      </svg>
    );
  }

  if (normalized === "all" || normalized === "sab") {
    return (
      <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
        <rect x="4" y="4" width="40" height="40" rx="12" fill="#ECFDF5" />
        <rect x="11" y="11" width="11" height="11" rx="3" fill="#047857" />
        <rect x="26" y="11" width="11" height="11" rx="3" fill="#F59E0B" />
        <rect x="11" y="26" width="11" height="11" rx="3" fill="#0D9488" />
        <rect x="26" y="26" width="11" height="11" rx="3" fill="#065F46" />
      </svg>
    );
  }

  if (normalized.includes("elect")) {
    return (
      <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
        <defs>
          <linearGradient id={`${uid}-bolt`} x1="18" y1="8" x2="32" y2="40" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FDE68A" />
            <stop offset="100%" stopColor="#D97706" />
          </linearGradient>
        </defs>
        <rect x="4" y="4" width="40" height="40" rx="12" fill="#FFFBEB" />
        {/* Wire & Breaker Switch */}
        <path d="M10 32C10 24 15 24 17 16" stroke="#047857" strokeWidth="3" strokeLinecap="round" />
        <path d="M38 16C38 24 33 24 31 32" stroke="#DC2626" strokeWidth="3" strokeLinecap="round" />
        {/* Realistic Golden Bolt */}
        <path
          d="M26.5 9L16 25.5H23.5L21 39L32.5 22H24.5L26.5 9Z"
          fill={`url(#${uid}-bolt)`}
          stroke="#92400E"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (normalized.includes("plumb")) {
    return (
      <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
        <defs>
          <linearGradient id={`${uid}-pipe`} x1="10" y1="18" x2="36" y2="34" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#94A3B8" />
            <stop offset="100%" stopColor="#475569" />
          </linearGradient>
        </defs>
        <rect x="4" y="4" width="40" height="40" rx="12" fill="#EFF6FF" />
        {/* Pipe Elbow */}
        <path d="M12 29H24C26.5 29 28 27.5 28 25V17" stroke={`url(#${uid}-pipe)`} strokeWidth="7" strokeLinecap="round" />
        {/* Brass Valve */}
        <rect x="23" y="13" width="10" height="4" rx="1.5" fill="#D97706" />
        <line x1="28" y1="10" x2="28" y2="14" stroke="#92400E" strokeWidth="2.5" />
        <line x1="23" y1="10" x2="33" y2="10" stroke="#B45309" strokeWidth="3" strokeLinecap="round" />
        {/* Water Droplet */}
        <path
          d="M35 28C35 28 39 32.5 39 35C39 37.2 37.2 39 35 39C32.8 39 31 37.2 31 35C31 32.5 35 28 35 28Z"
          fill="#0284C7"
        />
      </svg>
    );
  }

  if (normalized.includes("mason") || normalized.includes("mistri")) {
    return (
      <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
        <rect x="4" y="4" width="40" height="40" rx="12" fill="#FEF2F2" />
        {/* Brick Courses */}
        <rect x="10" y="27" width="13" height="7" rx="1.2" fill="#B91C1C" />
        <rect x="25" y="27" width="13" height="7" rx="1.2" fill="#DC2626" />
        <rect x="15" y="18" width="14" height="7" rx="1.2" fill="#C2410C" />
        {/* Steel Pointing Trowel */}
        <path d="M27 12L38 17L30 23L27 12Z" fill="#94A3B8" stroke="#334155" strokeWidth="1.2" strokeLinejoin="round" />
        <line x1="25" y1="10" x2="29" y2="14" stroke="#78350F" strokeWidth="3" strokeLinecap="round" />
      </svg>
    );
  }

  if (normalized.includes("paint")) {
    return (
      <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
        <rect x="4" y="4" width="40" height="40" rx="12" fill="#ECFDF5" />
        {/* Paint Swatch */}
        <path d="M12 34C18 30 30 30 36 34" stroke="#059669" strokeWidth="5" strokeLinecap="round" />
        {/* Roller */}
        <rect x="12" y="11" width="20" height="9" rx="3" fill="#F59E0B" stroke="#B45309" strokeWidth="1.4" />
        <path d="M32 15.5H35V22.5L24 25V29" stroke="#475569" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="21.5" y="28" width="5" height="9" rx="2" fill="#065F46" />
      </svg>
    );
  }

  // Technician / AC / Geyser Mechanic
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <rect x="4" y="4" width="40" height="40" rx="12" fill="#F0FDFA" />
      {/* AC / Geyser Unit */}
      <rect x="9" y="12" width="30" height="22" rx="4" fill="#FFFFFF" stroke="#0F766E" strokeWidth="2" />
      <circle cx="20" cy="23" r="6" fill="#CCFBF1" stroke="#0D9488" strokeWidth="1.8" />
      <circle cx="20" cy="23" r="2" fill="#0F766E" />
      {/* Copper Pipes / Dial */}
      <line x1="30" y1="18" x2="35" y2="18" stroke="#D97706" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="30" y1="23" x2="35" y2="23" stroke="#059669" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="30" y1="28" x2="35" y2="28" stroke="#64748B" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Custom Realistic Bottom Navigation Tab Icons
 */
export function KhataTabSvg({ active, className = "w-7 h-7" }: SvgProps & { active: boolean }) {
  return (
    <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
      <rect
        x="6"
        y="5"
        width="24"
        height="26"
        rx="5"
        fill={active ? "#047857" : "#F1F5F9"}
        stroke={active ? "#064E3B" : "#64748B"}
        strokeWidth="1.8"
      />
      <rect x="9" y="5" width="3.5" height="26" fill={active ? "#F59E0B" : "#CBD5E1"} />
      <line x1="16" y1="12" x2="25" y2="12" stroke={active ? "#FFFFFF" : "#475569"} strokeWidth="2" strokeLinecap="round" />
      <line x1="16" y1="17.5" x2="25" y2="17.5" stroke={active ? "#A7F3D0" : "#64748B"} strokeWidth="2" strokeLinecap="round" />
      <line x1="16" y1="23" x2="22" y2="23" stroke={active ? "#FDE68A" : "#64748B"} strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function KharchaTabSvg({ active, className = "w-7 h-7" }: SvgProps & { active: boolean }) {
  return (
    <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 8L14.5 5.5H21.5L24 8H29C30.7 8 32 9.3 32 11V27C32 28.7 30.7 30 29 30H7C5.3 30 4 28.7 4 27V11C4 9.3 5.3 8 7 8H12Z"
        fill={active ? "#047857" : "#F1F5F9"}
        stroke={active ? "#064E3B" : "#64748B"}
        strokeWidth="1.8"
      />
      <circle cx="18" cy="19" r="6.5" fill={active ? "#FEF3C7" : "#FFFFFF"} stroke={active ? "#F59E0B" : "#64748B"} strokeWidth="2" />
      <text
        x="18"
        y="21.5"
        textAnchor="middle"
        fontSize="7"
        fontWeight="700"
        fill={active ? "#92400E" : "#475569"}
      >
        Rs
      </text>
    </svg>
  );
}

export function KaamTabSvg({ active, className = "w-7 h-7" }: SvgProps & { active: boolean }) {
  return (
    <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
      <path
        d="M13 10V8C13 6.9 13.9 6 15 6H21C22.1 6 23 6.9 23 8V10"
        stroke={active ? "#047857" : "#64748B"}
        strokeWidth="2"
      />
      <rect
        x="5"
        y="10"
        width="26"
        height="20"
        rx="4"
        fill={active ? "#047857" : "#F1F5F9"}
        stroke={active ? "#064E3B" : "#64748B"}
        strokeWidth="1.8"
      />
      <path d="M5 18H31" stroke={active ? "#F59E0B" : "#94A3B8"} strokeWidth="2" />
      <rect x="15.5" y="15.5" width="5" height="5" rx="1.2" fill={active ? "#FDE68A" : "#64748B"} />
    </svg>
  );
}

export function MandiTabSvg({ active, className = "w-7 h-7" }: SvgProps & { active: boolean }) {
  return (
    <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
      <circle
        cx="13.5"
        cy="13"
        r="4.5"
        fill={active ? "#047857" : "#CBD5E1"}
        stroke={active ? "#064E3B" : "#64748B"}
        strokeWidth="1.5"
      />
      <path
        d="M6 27C6 22.5 9.3 19.5 13.5 19.5C17.7 19.5 21 22.5 21 27"
        fill={active ? "#059669" : "#E2E8F0"}
        stroke={active ? "#064E3B" : "#64748B"}
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <circle
        cx="24"
        cy="14.5"
        r="3.8"
        fill={active ? "#F59E0B" : "#E2E8F0"}
        stroke={active ? "#92400E" : "#64748B"}
        strokeWidth="1.5"
      />
      <path
        d="M19.5 27C20 23 22.5 20.5 25.5 20.5C28.5 20.5 31 23 31 27"
        stroke={active ? "#D97706" : "#64748B"}
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}
