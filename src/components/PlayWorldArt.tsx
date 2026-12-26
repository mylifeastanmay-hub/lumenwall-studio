/**
 * Custom opaque flat-vector geometric artwork for LumenWall's "World of Play" design.
 * Zero gradients, zero drop shadows, zero outlines (thin curves reserved for smiles/stems).
 */

export function CloudCluster({
  className = '',
  flip = false,
}: {
  className?: string;
  flip?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 260 110"
      fill="none"
      aria-hidden="true"
      className={`${className} ${flip ? '-scale-x-100' : ''}`}
    >
      <circle cx="58" cy="76" r="34" fill="#FFFFFF" />
      <circle cx="106" cy="54" r="46" fill="#FFFFFF" />
      <circle cx="164" cy="60" r="40" fill="#FFFFFF" />
      <circle cx="212" cy="78" r="30" fill="#FFFFFF" />
      <rect x="46" y="70" width="176" height="40" rx="20" fill="#FFFFFF" />
    </svg>
  );
}

export function HeroPlayWorldScene({ variant = 0 }: { variant?: number }) {
  const archColor = variant === 0 ? '#2668fd' : variant === 1 ? '#00b351' : '#fdcb40';
  const accentLeft = variant === 0 ? '#fdcb40' : variant === 1 ? '#fd4401' : '#2668fd';
  const accentRight = variant === 0 ? '#00b351' : variant === 1 ? '#2668fd' : '#fd4401';
  const charBody = variant === 0 ? '#fd4401' : variant === 1 ? '#fdcb40' : '#00b351';

  return (
    <svg
      viewBox="0 0 1440 430"
      preserveAspectRatio="xMidYMax meet"
      fill="none"
      aria-hidden="true"
      className="pointer-events-none block h-auto w-full select-none"
    >
      {/* Floating clouds */}
      <g className="cloud-drift-l" transform="translate(-30, 12)">
        <circle cx="95" cy="72" r="40" fill="#FFFFFF" />
        <circle cx="150" cy="50" r="52" fill="#FFFFFF" />
        <circle cx="212" cy="66" r="38" fill="#FFFFFF" />
        <rect x="85" y="64" width="142" height="48" rx="24" fill="#FFFFFF" />
      </g>
      <g className="cloud-drift-r" transform="translate(1200, 26)">
        <circle cx="62" cy="68" r="36" fill="#FFFFFF" />
        <circle cx="114" cy="48" r="48" fill="#FFFFFF" />
        <circle cx="176" cy="62" r="38" fill="#FFFFFF" />
        <rect x="52" y="60" width="136" height="46" rx="23" fill="#FFFFFF" />
      </g>

      {/* Sun disk */}
      <circle cx="1095" cy="128" r="58" fill="#fdcb40" />

      {/* Broad geometric arch portal (screen-world centerpiece) */}
      <path d="M430 430V215C430 54.8 559.8 -75 720 -75C880.2 -75 1010 54.8 1010 215V430H430Z" fill={archColor} />
      <path d="M510 430V230C510 114 604 20 720 20C836 20 930 114 930 230V430H510Z" fill="#fff2b7" />

      {/* Stylized floating laptop screen inside the portal */}
      <rect x="568" y="138" width="304" height="190" rx="24" fill="#000000" />
      <rect x="586" y="156" width="268" height="154" rx="14" fill={variant === 0 ? '#fd4401' : variant === 1 ? '#2668fd' : '#00b351'} />
      {/* Playful geometric shapes inside the living laptop */}
      <circle cx="655" cy="215" r="38" fill="#fdcb40" />
      <polygon points="735,180 818,233 735,286" fill="#FFFFFF" />
      <circle cx="792" cy="272" r="24" fill="#a7eb98" />
      <rect x="536" y="328" width="368" height="20" rx="10" fill="#2668fd" />

      {/* Stacked oval trees on left */}
      <rect x="188" y="290" width="24" height="140" rx="12" fill="#fd4401" />
      <ellipse cx="200" cy="260" rx="68" ry="44" fill="#00b351" />
      <ellipse cx="200" cy="202" rx="52" ry="38" fill="#00b351" />
      <ellipse cx="200" cy="154" rx="34" ry="26" fill="#a7eb98" />

      {/* Smaller hill & triangle roof on left */}
      <circle cx="345" cy="400" r="95" fill={accentLeft} />
      <polygon points="295,310 385,310 340,226" fill="#2668fd" />

      {/* Stacked oval trees on right */}
      <rect x="1228" y="286" width="24" height="144" rx="12" fill="#2668fd" />
      <ellipse cx="1240" cy="252" rx="72" ry="46" fill={accentRight} />
      <ellipse cx="1240" cy="192" rx="54" ry="38" fill="#00b351" />
      <circle cx="1240" cy="144" r="26" fill="#fdcb40" />

      {/* Friendly smiling character peeking on left of arch */}
      <g transform="translate(388, 250)">
        <rect x="0" y="0" width="112" height="180" rx="56" fill={charBody} />
        <circle cx="38" cy="60" r="7" fill="#000000" />
        <circle cx="74" cy="60" r="7" fill="#000000" />
        <path d="M40 82C46 92 66 92 72 82" stroke="#000000" strokeWidth="5" strokeLinecap="round" />
      </g>

      {/* Friendly smiling round buddy on right */}
      <g transform="translate(972, 272)">
        <circle cx="58" cy="58" r="58" fill="#fdcb40" />
        <circle cx="40" cy="48" r="6.5" fill="#000000" />
        <circle cx="76" cy="48" r="6.5" fill="#000000" />
        <path d="M42 70C49 80 67 80 74 70" stroke="#000000" strokeWidth="5" strokeLinecap="round" />
        <rect x="34" y="106" width="18" height="54" rx="9" fill="#2668fd" />
        <rect x="64" y="106" width="18" height="54" rx="9" fill="#2668fd" />
      </g>

      {/* Simple flat flowers along ground */}
      <g transform="translate(88, 354)">
        <line x1="22" y1="24" x2="22" y2="76" stroke="#00b351" strokeWidth="6" strokeLinecap="round" />
        <circle cx="22" cy="18" r="18" fill="#fd4401" />
        <circle cx="22" cy="18" r="7" fill="#fdcb40" />
      </g>
      <g transform="translate(1335, 344)">
        <line x1="24" y1="26" x2="24" y2="86" stroke="#00b351" strokeWidth="6" strokeLinecap="round" />
        <circle cx="24" cy="20" r="20" fill="#2668fd" />
        <circle cx="24" cy="20" r="8" fill="#fff2b7" />
      </g>
    </svg>
  );
}

export function CapabilityEmblem({ kind }: { kind: 'video' | 'lock' | 'eco' | 'free' }) {
  if (kind === 'video') {
    return (
      <svg viewBox="0 0 120 120" className="h-24 w-24" fill="none" aria-hidden="true">
        <rect x="10" y="24" width="100" height="72" rx="18" fill="#fdcb40" />
        <polygon points="48,42 84,60 48,78" fill="#000000" />
      </svg>
    );
  }
  if (kind === 'lock') {
    return (
      <svg viewBox="0 0 120 120" className="h-24 w-24" fill="none" aria-hidden="true">
        <path d="M36 52V36C36 22.7 46.7 12 60 12C73.3 12 84 22.7 84 36V52" stroke="#fff2b7" strokeWidth="14" strokeLinecap="round" />
        <rect x="20" y="48" width="80" height="60" rx="18" fill="#fff2b7" />
        <circle cx="60" cy="76" r="9" fill="#2668fd" />
      </svg>
    );
  }
  if (kind === 'eco') {
    return (
      <svg viewBox="0 0 120 120" className="h-24 w-24" fill="none" aria-hidden="true">
        <circle cx="60" cy="60" r="46" fill="#a7eb98" />
        <path d="M68 24L38 66H60L52 96L82 54H60L68 24Z" fill="#000000" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 120 120" className="h-24 w-24" fill="none" aria-hidden="true">
      <circle cx="60" cy="60" r="44" fill="#fd4401" />
      <circle cx="45" cy="52" r="6" fill="#FFFFFF" />
      <circle cx="75" cy="52" r="6" fill="#FFFFFF" />
      <path d="M44 70C50 80 70 80 76 70" stroke="#FFFFFF" strokeWidth="5.5" strokeLinecap="round" />
    </svg>
  );
}

export function PosterStickerSun({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" fill="none" aria-hidden="true" className={className}>
      {/* White sticker rim */}
      <circle cx="60" cy="60" r="54" fill="#FFFFFF" />
      <circle cx="60" cy="60" r="42" fill="#fdcb40" />
      <circle cx="46" cy="54" r="5.5" fill="#000000" />
      <circle cx="74" cy="54" r="5.5" fill="#000000" />
      <path d="M46 68C51 77 69 77 74 68" stroke="#000000" strokeWidth="5" strokeLinecap="round" />
    </svg>
  );
}

export function PosterStickerPrism({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 130 120" fill="none" aria-hidden="true" className={className}>
      {/* White sticker rim */}
      <path d="M65 6L124 112H6L65 6Z" stroke="#FFFFFF" strokeWidth="16" strokeLinejoin="round" fill="#FFFFFF" />
      <polygon points="65,18 112,102 18,102" fill="#2668fd" />
      <circle cx="65" cy="70" r="16" fill="#a7eb98" />
    </svg>
  );
}

export function OutcomePanoramaScene() {
  return (
    <svg
      viewBox="0 0 1440 340"
      preserveAspectRatio="xMidYMid slice"
      fill="none"
      aria-hidden="true"
      className="block h-auto w-full select-none"
    >
      {/* Flat blue sky band */}
      <rect width="1440" height="340" fill="#2668fd" />
      {/* Diagonal sun-yellow ground sweep */}
      <polygon points="0,190 1440,120 1440,340 0,340" fill="#fdcb40" />
      {/* White drifting clouds */}
      <g className="cloud-drift-l" transform="translate(80, 32)">
        <circle cx="52" cy="50" r="28" fill="#FFFFFF" />
        <circle cx="94" cy="36" r="38" fill="#FFFFFF" />
        <circle cx="140" cy="48" r="28" fill="#FFFFFF" />
        <rect x="44" y="46" width="104" height="32" rx="16" fill="#FFFFFF" />
      </g>
      <g className="cloud-drift-r" transform="translate(1140, 18)">
        <circle cx="52" cy="50" r="28" fill="#FFFFFF" />
        <circle cx="94" cy="36" r="38" fill="#FFFFFF" />
        <circle cx="140" cy="48" r="28" fill="#FFFFFF" />
        <rect x="44" y="46" width="104" height="32" rx="16" fill="#FFFFFF" />
      </g>
      {/* Left potted oval plant */}
      <rect x="192" y="216" width="66" height="82" rx="12" fill="#fd4401" />
      <ellipse cx="225" cy="176" rx="46" ry="30" fill="#00b351" />
      <ellipse cx="225" cy="134" rx="34" ry="26" fill="#a7eb98" />
      {/* Big smiling laptop hero */}
      <rect x="470" y="64" width="500" height="214" rx="28" fill="#000000" />
      <rect x="492" y="86" width="456" height="170" rx="16" fill="#00b351" />
      <circle cx="622" cy="170" r="52" fill="#fdcb40" />
      <circle cx="776" cy="148" r="38" fill="#fff2b7" />
      <polygon points="810,238 890,154 918,238" fill="#fd4401" />
      <rect x="424" y="278" width="592" height="28" rx="14" fill="#FFFFFF" />
      {/* Cheerful buddy on right */}
      <g transform="translate(1090, 134)">
        <rect x="0" y="0" width="136" height="172" rx="68" fill="#fd4401" />
        <circle cx="48" cy="66" r="8" fill="#FFFFFF" />
        <circle cx="88" cy="66" r="8" fill="#FFFFFF" />
        <path d="M50 92C58 104 78 104 86 92" stroke="#FFFFFF" strokeWidth="6" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function StepFaceEmblem({ step }: { step: 1 | 2 | 3 }) {
  const fill = step === 1 ? '#2668fd' : step === 2 ? '#fd4401' : '#00b351';
  const eye = step === 2 ? '#fff2b7' : '#FFFFFF';
  return (
    <svg viewBox="0 0 64 64" className="h-14 w-14 shrink-0" fill="none" aria-hidden="true">
      {step === 1 && <circle cx="32" cy="32" r="30" fill={fill} />}
      {step === 2 && <rect x="4" y="4" width="56" height="56" rx="18" fill={fill} />}
      {step === 3 && <polygon points="32,3 61,57 3,57" fill={fill} />}
      <circle cx="24" cy={step === 3 ? 34 : 27} r="4" fill={eye} />
      <circle cx="40" cy={step === 3 ? 34 : 27} r="4" fill={eye} />
      <path
        d={step === 3 ? 'M23 44C27 50 37 50 41 44' : 'M22 38C26 45 38 45 42 38'}
        stroke={eye}
        strokeWidth="3.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function ClosingWorldCharacter() {
  return (
    <svg
      viewBox="0 0 260 150"
      fill="none"
      aria-hidden="true"
      className="mx-auto -mb-3 block h-auto w-44 sm:w-56"
    >
      <circle cx="130" cy="116" r="88" fill="#fdcb40" />
      <polygon points="56,64 102,12 126,64" fill="#fd4401" />
      <polygon points="134,64 158,12 204,64" fill="#2668fd" />
      <circle cx="102" cy="96" r="9" fill="#000000" />
      <circle cx="158" cy="96" r="9" fill="#000000" />
      <path d="M104 122C114 136 146 136 156 122" stroke="#000000" strokeWidth="6" strokeLinecap="round" />
    </svg>
  );
}

export function MonumentalFooterWordmark() {
  return (
    <div className="relative inline-block select-none" aria-label="LumenWall">
      {/* Tiny friendly geometric figures perched on top of the oversized wordmark */}
      <svg
        viewBox="0 0 600 68"
        fill="none"
        aria-hidden="true"
        className="pointer-events-none -mb-2 w-full max-w-[680px]"
      >
        <g transform="translate(56, 8)">
          <circle cx="28" cy="28" r="26" fill="#fd4401" />
          <circle cx="20" cy="24" r="3.5" fill="#fff2b7" />
          <circle cx="36" cy="24" r="3.5" fill="#fff2b7" />
          <path d="M20 34C24 40 32 40 36 34" stroke="#fff2b7" strokeWidth="3" strokeLinecap="round" />
        </g>
        <g transform="translate(310, 14)">
          <rect x="0" y="0" width="46" height="46" rx="14" fill="#00b351" />
          <circle cx="15" cy="19" r="3.5" fill="#FFFFFF" />
          <circle cx="31" cy="19" r="3.5" fill="#FFFFFF" />
          <path d="M16 29C20 35 26 35 30 29" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
        </g>
        <g transform="translate(495, 10)">
          <polygon points="28,0 56,52 0,52" fill="#fdcb40" />
          <circle cx="21" cy="30" r="3.2" fill="#000000" />
          <circle cx="35" cy="30" r="3.2" fill="#000000" />
        </g>
      </svg>
      <div
        className="font-black lowercase leading-[0.82] tracking-[-0.03em] text-[#2668fd]"
        style={{
          fontFamily: "'Nunito', Arial, sans-serif",
          fontSize: 'clamp(3.6rem, 12.2vw, 185px)',
        }}
      >
        lumen<span className="text-[#fd4401]">wall</span>
      </div>
    </div>
  );
}
