export function BrandMark({ size = 22 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
    >
      <path fill="currentColor" d="M12 7h40l-3 7H15L12 7z" />
      <path fill="currentColor" d="M6 16h15l-2.2 15H8.4L6 16z" />
      <path fill="currentColor" d="M24.5 16H39.5l-2.2 15h-10.6L24.5 16z" />
      <path fill="currentColor" d="M43 16h15l-2.4 15H45.2L43 16z" />
      <path
        d="M18 38.5a14 14 0 1 0 28 0"
        stroke="currentColor"
        strokeWidth="4.5"
        strokeLinecap="round"
      />
      <path fill="currentColor" d="M32 31.5l7 8h-4.2V50h-5.6V39.5H25l7-8z" />
    </svg>
  )
}
