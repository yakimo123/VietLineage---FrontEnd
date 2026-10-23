/**
 * The “saved” tick shown beside a confirmation (“Đã lưu …”): a soft ring settles and the tick
 * draws itself once when the confirmation appears. Decorative: the words carry the meaning.
 * Static with reduced motion; nothing keeps running afterwards.
 */
export function SavedMark({ size = 18 }: { size?: number }) {
  return (
    <svg
      className="saved-mark"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <circle className="saved-mark-ring" cx="12" cy="12" r="10.25" />
      <path className="saved-mark-tick" d="M7.4 12.4l3.1 3.1 6.1-6.6" pathLength={1} />
    </svg>
  );
}
