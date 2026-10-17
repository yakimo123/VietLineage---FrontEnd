import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getActiveLocalUser } from '@/features/auth/api/offline-accounts';
import { useSession } from '@/features/auth/session';
import type { AuthUser } from '@/features/auth/schemas';
import { memberRepository } from '@/features/members/repository';
import { appConfig } from '@/shared/config/env';
import { correctionInputSchema, correctionStateSchema, resolveCorrection } from './model';
import type { CorrectionInput, CorrectionState } from './model';

type Scope = { accountId: string; clanId: string };
type StoragePort = Pick<Storage, 'getItem' | 'setItem'>;
export class CorrectionReportError extends Error {
  constructor(
    public readonly code: 'unavailable' | 'forbidden' | 'storage' | 'conflict' | 'validation',
    message: string,
  ) {
    super(message);
    this.name = 'CorrectionReportError';
  }
}
export const correctionStorageKey = (clanId: string) =>
  `vietlineage.demo.v1.corrections:clan:${encodeURIComponent(clanId)}`;
export const correctionQueryKey = ['correction-reports', appConfig.dataMode] as const;

/** Account ownership is explicit; old anonymous public reports are never assigned to a guessed user. */
export function createCorrectionRepository(options: {
  storage: () => StoragePort;
  actor: () => AuthUser | null;
  subjects: (clanId: string) => Promise<Array<{ id: string; fullName: string }>>;
  now?: () => string;
  id?: () => string;
}) {
  const now = options.now ?? (() => new Date().toISOString());
  const id = options.id ?? (() => crypto.randomUUID());
  function actorFor(scope: Scope, admin = false) {
    const actor = options.actor();
    if (
      !actor?.clanId ||
      actor.id !== scope.accountId ||
      actor.clanId !== scope.clanId ||
      actor.role === 'platform-admin'
    )
      throw new CorrectionReportError(
        'forbidden',
        'Phiên tài khoản hoặc dòng họ không còn phù hợp. Vui lòng mở lại trang yêu cầu.',
      );
    if (admin && actor.role !== 'clan-admin')
      throw new CorrectionReportError('forbidden', 'Chỉ Quản trị dòng họ được xử lý phản ánh.');
    return actor;
  }
  function read(scope: Scope): CorrectionState {
    actorFor(scope);
    let raw: string | null;
    try {
      raw = options.storage().getItem(correctionStorageKey(scope.clanId));
    } catch {
      throw new CorrectionReportError('storage', 'Không đọc được bản lưu phản ánh trên thiết bị.');
    }
    if (!raw) return { version: 1, clanId: scope.clanId, revision: 0, reports: [], history: [] };
    try {
      const state = correctionStateSchema.parse(JSON.parse(raw));
      if (
        state.clanId !== scope.clanId ||
        state.reports.some((report) => report.clanId !== scope.clanId) ||
        new Set(state.reports.map((report) => report.id)).size !== state.reports.length ||
        state.history.some((event) => !state.reports.some((report) => report.id === event.reportId))
      )
        throw new Error();
      return state;
    } catch {
      throw new CorrectionReportError(
        'storage',
        'Bản lưu phản ánh không hợp lệ. Dữ liệu được giữ nguyên, không tự ghi đè.',
      );
    }
  }
  function write(scope: Scope, state: CorrectionState) {
    actorFor(scope);
    try {
      options
        .storage()
        .setItem(
          correctionStorageKey(scope.clanId),
          JSON.stringify(correctionStateSchema.parse(state)),
        );
    } catch {
      throw new CorrectionReportError(
        'storage',
        'Không lưu được phản ánh. Kiểm tra bộ nhớ trình duyệt rồi thử lại; dữ liệu trước đó được giữ nguyên.',
      );
    }
    return state;
  }
  return {
    list(scope: Scope, mode: 'mine' | 'queue' = 'mine') {
      const actor = actorFor(scope, mode === 'queue');
      const state = read(scope);
      const reports = state.reports.filter(
        (report) => mode === 'queue' || report.submittedBy.id === actor.id,
      );
      return {
        ...state,
        reports,
        history: state.history.filter((event) =>
          reports.some((report) => report.id === event.reportId),
        ),
      };
    },
    async create(scope: Scope, input: CorrectionInput) {
      actorFor(scope);
      const result = correctionInputSchema.safeParse(input);
      if (!result.success)
        throw new CorrectionReportError(
          'validation',
          result.error.issues[0]?.message ?? 'Nội dung phản ánh không hợp lệ.',
        );
      const subjects = await options.subjects(scope.clanId);
      const actor = actorFor(scope);
      const subject = subjects.find((member) => member.id === result.data.memberId);
      if (!subject)
        throw new CorrectionReportError(
          'validation',
          'Hồ sơ không còn thuộc dữ liệu được phép phản ánh. Hãy chọn lại.',
        );
      // Re-read after the asynchronous subject lookup, before one atomic state + history write.
      const state = read(scope);
      if (
        state.reports.some(
          (report) =>
            report.submittedBy.id === actor.id &&
            report.memberId === subject.id &&
            report.status === 'pending',
        )
      )
        throw new CorrectionReportError(
          'conflict',
          'Bạn đã có phản ánh chờ xem xét cho hồ sơ này. Hãy theo dõi hoặc rút phản ánh cũ trước.',
        );
      if (state.reports.length >= 1000 || state.history.length >= 2999)
        throw new CorrectionReportError(
          'storage',
          'Đã đạt giới hạn bản lưu thử nghiệm trên thiết bị.',
        );
      const reportId = `PA-${id()}`;
      const submittedAt = now();
      const submittedBy = { id: actor.id, fullName: actor.fullName };
      const report = {
        ...result.data,
        id: reportId,
        memberName: subject.fullName,
        clanId: scope.clanId,
        version: 1,
        status: 'pending' as const,
        submittedAt,
        submittedBy,
      };
      write(scope, {
        ...state,
        revision: state.revision + 1,
        reports: [report, ...state.reports],
        history: [
          ...state.history,
          {
            id: id(),
            reportId,
            action: 'created',
            actor: submittedBy,
            at: submittedAt,
            note: 'Đã gửi phản ánh để quản trị viên xem xét; hồ sơ gia phả chưa thay đổi.',
          },
        ],
      });
      return report;
    },
    resolve(
      scope: Scope,
      input: {
        id: string;
        version: number;
        action: 'accepted' | 'rejected' | 'cancelled';
        note: string;
      },
    ) {
      if (!['accepted', 'rejected', 'cancelled'].includes(input.action))
        throw new CorrectionReportError('validation', 'Quyết định không hợp lệ.');
      const actor = actorFor(scope, input.action !== 'cancelled');
      const state = read(scope);
      let next: CorrectionState;
      try {
        next = resolveCorrection(
          state,
          input,
          { id: actor.id, fullName: actor.fullName },
          now(),
          id(),
        );
      } catch (error) {
        throw new CorrectionReportError(
          'conflict',
          error instanceof Error ? error.message : 'Phản ánh đã thay đổi.',
        );
      }
      write(scope, next);
      return next.reports.find((report) => report.id === input.id)!;
    },
  };
}

export const correctionRepository = createCorrectionRepository({
  storage: () => localStorage,
  actor: getActiveLocalUser,
  subjects: async (clanId) => {
    if (clanId !== 'nguyen-dinh')
      throw new CorrectionReportError(
        'unavailable',
        'Chưa có bộ hồ sơ riêng cho dòng họ này. Không sử dụng hồ sơ của dòng họ khác.',
      );
    return memberRepository.list();
  },
});
function requireLocalAdapter() {
  if (appConfig.dataMode !== 'mock')
    throw new CorrectionReportError(
      'unavailable',
      'API phản ánh chưa được kết nối. Không gửi hoặc xử lý dữ liệu thật bằng bản lưu minh họa.',
    );
}
export function useCorrectionReports(mode: 'mine' | 'queue' = 'mine') {
  const { session } = useSession();
  const scope = { accountId: session?.user.id ?? '', clanId: session?.user.clanId ?? '' };
  return useQuery({
    queryKey: [...correctionQueryKey, scope.clanId, scope.accountId, session?.user.role, mode],
    enabled: Boolean(
      scope.accountId && scope.clanId && (mode !== 'queue' || session?.user.role === 'clan-admin'),
    ),
    queryFn: () => {
      requireLocalAdapter();
      return correctionRepository.list(scope, mode);
    },
    refetchInterval: 30000,
  });
}
export function useCorrectionAction() {
  const { session } = useSession();
  const client = useQueryClient();
  const scope = { accountId: session?.user.id ?? '', clanId: session?.user.clanId ?? '' };
  return useMutation({
    mutationFn: async (
      input:
        | { kind: 'create'; input: CorrectionInput }
        | {
            kind: 'resolve';
            id: string;
            version: number;
            action: 'accepted' | 'rejected' | 'cancelled';
            note: string;
          },
    ) => {
      requireLocalAdapter();
      return input.kind === 'create'
        ? correctionRepository.create(scope, input.input)
        : correctionRepository.resolve(scope, input);
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: correctionQueryKey });
    },
  });
}
