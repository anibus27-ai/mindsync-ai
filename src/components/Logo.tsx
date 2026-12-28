export function Logo({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <rect width="64" height="64" rx="16" fill="#0B1F3A" />
      <rect x="1.5" y="1.5" width="61" height="61" rx="14.5" stroke="#C9A227" strokeOpacity="0.55" />
      <circle cx="32" cy="32" r="18" stroke="#0D9488" strokeWidth="3" />
      <path d="M20 34c4-10 20-10 24 0" stroke="#C9A227" strokeWidth="3" strokeLinecap="round" />
      <circle cx="32" cy="28" r="3.5" fill="#F8F6F1" />
      <path d="M32 14v6M32 44v6M14 32h6M44 32h6" stroke="#5EEAD4" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  )
}
