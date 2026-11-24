import { CircleAlert, CircleCheck, RefreshCw } from 'lucide-react';
import type { SlugCheckState } from '../queries';

const words: Record<SlugCheckState['kind'], string> = {
  none: '',
  checking: 'Đang kiểm tra đường dẫn…',
  free: 'Đường dẫn còn trống.',
  taken: 'Đã có trang dùng đường dẫn này.',
  denied: 'Chỉ chủ dòng họ mới kiểm tra được đường dẫn.',
  failed: 'Chưa kiểm tra được đường dẫn. Bạn vẫn có thể tạo trang.',
};

/**
 * Under the address field of a new clan page: whether the address is still free and, when it is
 * taken, up to three free ones to fill in with one click. Advice only; it never blocks creating.
 */
export function SlugCheck({
  id,
  state,
  disabled,
  onPick,
  onRetry,
}: {
  id: string;
  state: SlugCheckState;
  disabled: boolean;
  onPick: (slug: string) => void;
  onRetry: () => void;
}) {
  const alternatives = state.kind === 'taken' ? state.alternatives : [];
  return (
    <>
      <p id={id} className={`api-slug-status is-${state.kind}`} role="status">
        {state.kind === 'free' && <CircleCheck size={15} aria-hidden="true" />}
        {state.kind === 'taken' && <CircleAlert size={15} aria-hidden="true" />}
        {words[state.kind]}
        {state.kind === 'taken' &&
          (alternatives.length ? ' Bấm một gợi ý để dùng:' : ' Hãy thử một đường dẫn khác.')}
      </p>
      {alternatives.length > 0 && (
        <div className="api-slug-options" role="group" aria-label="Gợi ý đường dẫn còn trống">
          {alternatives.map((option) => (
            <button
              key={option}
              type="button"
              className="button button-secondary"
              disabled={disabled}
              onClick={() => onPick(option)}
            >
              {option}
            </button>
          ))}
        </div>
      )}
      {state.kind === 'failed' && (
        <button
          type="button"
          className="button button-ghost api-slug-retry"
          disabled={disabled}
          onClick={onRetry}
        >
          <RefreshCw size={15} aria-hidden="true" />
          Kiểm tra lại
        </button>
      )}
    </>
  );
}
