import { useState, type ReactNode } from 'react';

/** The shared photo, or `children` when there is none, it is unsafe, or it does not load. */
export function SharedPortrait({ url, children }: { url?: string; children: ReactNode }) {
  const [failed, setFailed] = useState<string>();
  let avatar: string | undefined;
  try {
    const parsed = new URL(url || '');
    if (
      ['https:', 'http:'].includes(parsed.protocol) &&
      !parsed.username &&
      !parsed.password &&
      !parsed.search &&
      !parsed.hash
    )
      avatar = parsed.href;
  } catch {
    /* A missing or unsafe avatar uses the neutral picture. */
  }
  return (
    <div className="shared-profile-portrait">
      {avatar && avatar !== failed ? (
        <img
          src={avatar}
          alt="Ảnh đại diện được chia sẻ"
          referrerPolicy="no-referrer"
          onError={() => setFailed(avatar)}
        />
      ) : (
        children
      )}
    </div>
  );
}
