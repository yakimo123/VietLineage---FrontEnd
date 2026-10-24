import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Bell,
  CalendarDays,
  Camera,
  Check,
  GitFork,
  Info,
  Languages,
  MoonStar,
  RotateCcw,
  Save,
  Shield,
} from 'lucide-react';
import { Badge, SavedMark } from '@/shared/ui';
import { ApiError } from '@/shared/api/client';
import { checkImage, uploadImage } from '@/shared/api/image-upload';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { useGlide } from '@/shared/lib/glide';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import type { BackendTree } from '@/features/backend-workspace/model';
import { backendClanRepository } from '@/features/backend-clan/repository';
import { genealogyRepository } from '@/features/backend-genealogy/repository';
import {
  defaultTerm,
  overrideProblem,
  termGroups,
  type KinshipTerm,
  type Vocabulary,
} from './kinship-terms';
import '@/features/settings/settings.css';
import '@/features/backend-members/api-members.css';
import './api-settings.css';

type Choice<T extends string> = { value: T; title: string; text: string };
const policies: Choice<'DESCRIPTIVE' | 'PARENT_ORDER' | 'AGE_ORDER'>[] = [
  {
    value: 'DESCRIPTIVE',
    title: 'Mô tả theo quan hệ',
    text: 'Gọi theo quan hệ, ví dụ “anh trai của cha”, không tự xếp vai trên dưới giữa các nhánh.',
  },
  {
    value: 'PARENT_ORDER',
    title: 'Theo vai của cha mẹ',
    text: 'Con nhà bác là anh chị, con nhà chú là em — theo thứ bậc của cha mẹ, không theo tuổi.',
  },
  {
    value: 'AGE_ORDER',
    title: 'Theo tuổi',
    text: 'Anh chị em họ xếp theo năm sinh ghi trong hồ sơ; người lớn tuổi hơn là anh chị.',
  },
];
const vocabularies: { value: Vocabulary; label: string }[] = [
  { value: 'NORTHERN', label: 'Miền Bắc' },
  { value: 'CENTRAL', label: 'Miền Trung' },
  { value: 'SOUTHERN', label: 'Miền Nam' },
];
const leapPolicies: Choice<'UNSPECIFIED' | 'REGULAR_MONTH' | 'LEAP_ONLY' | 'BOTH'>[] = [
  {
    value: 'UNSPECIFIED',
    title: 'Chưa thống nhất',
    text: 'Ngày giỗ ghi vào tháng nhuận sẽ chưa được tự tính lịch.',
  },
  {
    value: 'REGULAR_MONTH',
    title: 'Làm vào tháng thường',
    text: 'Mỗi năm làm giỗ vào tháng cùng tên, không nhuận.',
  },
  {
    value: 'LEAP_ONLY',
    title: 'Chỉ làm vào tháng nhuận',
    text: 'Chỉ những năm có đúng tháng nhuận đó mới có ngày giỗ.',
  },
  {
    value: 'BOTH',
    title: 'Cả hai',
    text: 'Mỗi năm làm vào tháng thường; năm có tháng nhuận làm thêm một lần.',
  },
];
const day30Policies: Choice<'UNSPECIFIED' | 'LAST_DAY' | 'EXACT_ONLY'>[] = [
  {
    value: 'UNSPECIFIED',
    title: 'Chưa thống nhất',
    text: 'Năm tháng đó chỉ có 29 ngày, ngày giỗ sẽ chưa được tự tính.',
  },
  { value: 'LAST_DAY', title: 'Làm vào ngày cuối tháng', text: 'Tháng thiếu thì làm giỗ ngày 29.' },
  {
    value: 'EXACT_ONLY',
    title: 'Chỉ làm đúng ngày 30',
    text: 'Năm tháng thiếu sẽ không có ngày giỗ.',
  },
];
const label = <T extends string>(list: Choice<T>[], value?: string | null) =>
  list.find((item) => item.value === value)?.title ?? list[0]!.title;

export function ApiSettingsPage() {
  const { clan, tree, trees, setTreeId, isOwner } = useActiveClan();
  const owner = isOwner === true;
  return (
    <div className="privacy-page api-settings-page">
      <header className="privacy-header">
        <div>
          <div className="privacy-eyebrow">
            <span>CÀI ĐẶT TỘC HỆ</span>
            <i aria-hidden="true">•</i>
            <span>{clan.name}</span>
          </div>
          <h1>Cài đặt tộc hệ</h1>
          <p>Thông tin dòng họ, cách xưng hô và cách tính ngày giỗ âm lịch của gia đình.</p>
        </div>
        {trees.length > 1 && (
          <div className="privacy-header-actions">
            <label className="api-settings-tree">
              Áp dụng cho
              <select
                className="select"
                value={tree?.id}
                onChange={(event) => setTreeId(Number(event.target.value))}
              >
                {trees.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
      </header>
      {!owner && (
        <div className="privacy-demo-notice">
          <Info size={18} aria-hidden="true" />
          <p>
            Bạn đang xem các quy ước do quản trị viên dòng họ thiết lập. Nếu thấy chưa đúng với gia
            đình mình, hãy gửi phản ánh để quản trị viên điều chỉnh.
          </p>
        </div>
      )}
      <div className="privacy-layout">
        <div className="privacy-main">
          <ClanSection owner={owner} />
          {tree ? (
            <TreeSettings key={tree.id} treeId={tree.id} owner={owner} />
          ) : (
            <section className="card privacy-section">
              <p className="muted">
                Dòng họ chưa có cây gia phả nên chưa có quy ước xưng hô và ngày giỗ.
              </p>
            </section>
          )}
        </div>
        <aside className="privacy-sidebar">
          <SettingsSummary treeId={tree?.id} />
          <section className="card privacy-links">
            <h2>Liên quan</h2>
            <p>Xem kết quả xưng hô và lịch giỗ theo các quy ước này.</p>
            <Link className="button button-secondary" to="/relationships">
              <GitFork size={16} aria-hidden="true" />
              Tìm kiếm quan hệ
            </Link>
            <Link className="button button-secondary" to="/events?type=MEMORIAL">
              <CalendarDays size={16} aria-hidden="true" />
              Lịch ngày giỗ
            </Link>
            <Link className="button button-secondary" to="/notifications">
              <Bell size={16} aria-hidden="true" />
              Thông báo của bạn
            </Link>
          </section>
        </aside>
      </div>
    </div>
  );
}

function useTreeSettings(treeId: number | undefined) {
  const { userId } = useActiveClan();
  return useQuery({
    queryKey: ['api', userId, 'tree-settings', treeId],
    queryFn: ({ signal }) => genealogyRepository.tree(treeId!, signal),
    enabled: Boolean(treeId),
    retry: false,
    staleTime: 30_000,
  });
}

function SettingsSummary({ treeId }: { treeId?: number }) {
  const settings = useTreeSettings(treeId);
  const tree = settings.data;
  return (
    <section className="card privacy-summary">
      <h2>Quy ước hiện tại</h2>
      {tree ? (
        <dl>
          <div>
            <dt>Cách xưng hô</dt>
            <dd>{label(policies, tree.kinshipPolicy)}</dd>
          </div>
          <div>
            <dt>Từ ngữ vùng miền</dt>
            <dd>
              {vocabularies.find((item) => item.value === tree.kinshipVocabulary)?.label ??
                'Miền Bắc'}
            </dd>
          </div>
          <div>
            <dt>Gọi người nhỏ tuổi</dt>
            <dd>{tree.kinshipJuniorAddress === 'CON' ? 'Con' : 'Cháu'}</dd>
          </div>
          <div>
            <dt>Danh xưng riêng</dt>
            <dd>{Object.keys(tree.kinshipTermOverrides ?? {}).length || 'Không có'}</dd>
          </div>
          <div>
            <dt>Giỗ tháng nhuận</dt>
            <dd>{label(leapPolicies, tree.anniversaryLeapPolicy)}</dd>
          </div>
          <div>
            <dt>Giỗ ngày 30 tháng thiếu</dt>
            <dd>{label(day30Policies, tree.anniversaryDay30Policy)}</dd>
          </div>
        </dl>
      ) : (
        <p className="muted">
          {settings.isPending && treeId ? 'Đang tải…' : 'Chưa có cây gia phả.'}
        </p>
      )}
    </section>
  );
}

function SectionHeading({
  icon,
  title,
  text,
}: {
  icon: React.ReactNode;
  title: string;
  text: string;
}) {
  return (
    <div className="privacy-section-heading">
      <span className="privacy-section-icon">{icon}</span>
      <div>
        <h2>{title}</h2>
        <p>{text}</p>
      </div>
    </div>
  );
}

function ClanSection({ owner }: { owner: boolean }) {
  const { clan, clanId, refresh } = useActiveClan();
  const [name, setName] = useState(clan.name);
  const [description, setDescription] = useState(clan.description ?? '');
  const [avatar, setAvatar] = useState(clan.avatarUrl ?? '');
  const [uploading, setUploading] = useState(false);
  const [problem, setProblem] = useState('');
  const [saved, setSaved] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const dirty =
    name.trim() !== clan.name ||
    description.trim() !== (clan.description ?? '').trim() ||
    avatar !== (clan.avatarUrl ?? '');
  const nameProblem =
    name.trim().length < 2
      ? 'Tên dòng họ cần ít nhất 2 ký tự.'
      : name.trim().length > 255
        ? 'Tên tối đa 255 ký tự.'
        : '';
  const save = useMutation({
    mutationFn: () =>
      backendClanRepository.update(clanId, {
        name: name.trim(),
        description: description.trim(),
        avatarUrl: avatar,
        coverUrl: clan.coverUrl ?? '',
      }),
    onSuccess: () => {
      markClean();
      setSaved(true);
      refresh();
    },
  });
  const { markClean } = useUnsavedChanges({
    dirty: owner && dirty,
    pending: save.isPending || uploading,
    description: 'Thông tin dòng họ chưa được lưu.',
  });
  const choose = async (file?: File) => {
    if (!file) return;
    const issue = checkImage(file, 'CLAN_AVATAR');
    if (issue) return setProblem(issue);
    setProblem('');
    setUploading(true);
    try {
      setAvatar(await uploadImage(file, 'CLAN_AVATAR'));
      setSaved(false);
    } catch (error) {
      setProblem(
        error instanceof ApiError && error.status === 503
          ? 'Lưu ảnh đang hoàn thiện, chưa tải ảnh lên được.'
          : error instanceof Error
            ? error.message
            : 'Chưa tải được ảnh.',
      );
    } finally {
      setUploading(false);
    }
  };
  const initial = clan.name
    .replace(/^(dòng\s+)?họ\s+/i, '')
    .slice(0, 1)
    .toUpperCase();
  return (
    <section className="card privacy-section api-settings-section">
      <SectionHeading
        icon={<Shield size={21} aria-hidden="true" />}
        title="Thông tin dòng họ"
        text="Tên, lời giới thiệu và biểu trưng hiện ở thanh bên, lời mời và trang dòng họ."
      />
      <div className="api-settings-clan">
        <div className="api-settings-emblem">
          {avatar ? (
            <img src={avatar} alt="" referrerPolicy="no-referrer" />
          ) : (
            <span aria-hidden="true">{initial}</span>
          )}
          {owner && (
            <button
              type="button"
              aria-label="Đổi biểu trưng dòng họ"
              disabled={uploading || save.isPending}
              onClick={() => fileRef.current?.click()}
            >
              <Camera size={15} aria-hidden="true" />
            </button>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            onChange={(event) => {
              void choose(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
        </div>
        <div>
          <strong>{uploading ? 'Đang tải ảnh lên…' : 'Biểu trưng dòng họ'}</strong>
          <small>Mã dòng họ: {clan.code || 'chưa đặt'} · không đổi được</small>
          {owner && avatar && (
            <button type="button" className="text-link" onClick={() => setAvatar('')}>
              Gỡ biểu trưng
            </button>
          )}
          {problem && (
            <span className="field-error" role="alert">
              {problem}
            </span>
          )}
        </div>
      </div>
      <form
        className="api-settings-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (owner && dirty && !nameProblem) save.mutate();
        }}
      >
        <fieldset disabled={!owner || save.isPending}>
          <label className="field">
            Tên dòng họ
            <input
              className="input"
              value={name}
              maxLength={255}
              aria-invalid={Boolean(nameProblem)}
              onChange={(event) => {
                setName(event.target.value);
                setSaved(false);
              }}
            />
            {nameProblem && <span className="field-error">{nameProblem}</span>}
          </label>
          <label className="field">
            Giới thiệu ngắn
            <textarea
              className="textarea"
              value={description}
              maxLength={2000}
              rows={3}
              placeholder="Quê gốc, chi phái, người khởi lập…"
              onChange={(event) => {
                setDescription(event.target.value);
                setSaved(false);
              }}
            />
          </label>
        </fieldset>
        {save.isError && <WorkspaceProblem error={save.error} scope="thông tin dòng họ" compact />}
        {owner && (
          <div className="inline-actions">
            {saved && !dirty && (
              <span className="api-settings-saved" role="status">
                <SavedMark size={16} /> Đã lưu
              </span>
            )}
            <button
              type="submit"
              className="button button-primary"
              disabled={!dirty || Boolean(nameProblem) || save.isPending || uploading}
            >
              <Save size={16} aria-hidden="true" />
              {save.isPending ? 'Đang lưu…' : 'Lưu thông tin dòng họ'}
            </button>
          </div>
        )}
      </form>
    </section>
  );
}

type Draft = {
  kinshipPolicy: string;
  kinshipVocabulary: Vocabulary;
  kinshipJuniorAddress: string;
  overrides: Record<string, string>;
  anniversaryLeapPolicy: string;
  anniversaryDay30Policy: string;
};
function draftOf(tree: BackendTree): Draft {
  return {
    kinshipPolicy: tree.kinshipPolicy ?? 'DESCRIPTIVE',
    kinshipVocabulary: (tree.kinshipVocabulary as Vocabulary | null) ?? 'NORTHERN',
    kinshipJuniorAddress: tree.kinshipJuniorAddress ?? 'CHAU',
    overrides: { ...(tree.kinshipTermOverrides ?? {}) },
    anniversaryLeapPolicy: tree.anniversaryLeapPolicy ?? 'UNSPECIFIED',
    anniversaryDay30Policy: tree.anniversaryDay30Policy ?? 'UNSPECIFIED',
  };
}
function cleanOverrides(overrides: Record<string, string>) {
  return Object.fromEntries(
    Object.entries(overrides)
      .map(([key, value]) => [key, value.trim()] as const)
      .filter(([, value]) => value),
  );
}

function TreeSettings({ treeId, owner }: { treeId: number; owner: boolean }) {
  const settings = useTreeSettings(treeId);
  // Kept outside the form: saving bumps the revision and remounts the form with fresh values.
  const [message, setMessage] = useState('');
  if (settings.isPending)
    return <WorkspaceSkeleton rows={3} variant="cards" label="Đang tải quy ước…" />;
  if (settings.isError)
    return (
      <WorkspaceProblem
        error={settings.error}
        scope="quy ước của cây"
        retry={() => void settings.refetch()}
      />
    );
  return (
    <TreeSettingsForm
      key={settings.data.version}
      tree={settings.data}
      owner={owner}
      message={message}
      setMessage={setMessage}
    />
  );
}

function TreeSettingsForm({
  tree,
  owner,
  message,
  setMessage,
}: {
  tree: BackendTree;
  owner: boolean;
  message: string;
  setMessage: (text: string) => void;
}) {
  const { refresh } = useActiveClan();
  const saved = draftOf(tree);
  const [draft, setDraft] = useState(saved);
  const vocabularyGlide = useGlide<HTMLDivElement>(draft.kinshipVocabulary);
  const juniorGlide = useGlide<HTMLDivElement>(draft.kinshipJuniorAddress);
  const changes: Record<string, unknown> = {};
  for (const key of [
    'kinshipPolicy',
    'kinshipVocabulary',
    'kinshipJuniorAddress',
    'anniversaryLeapPolicy',
    'anniversaryDay30Policy',
  ] as const)
    if (draft[key] !== saved[key]) changes[key] = draft[key];
  const overrides = cleanOverrides(draft.overrides);
  if (JSON.stringify(overrides) !== JSON.stringify(cleanOverrides(saved.overrides)))
    changes.kinshipTermOverrides = overrides;
  const dirty = Object.keys(changes).length > 0;
  const invalid = Object.values(draft.overrides).some((value) => overrideProblem(value));
  const save = useMutation({
    mutationFn: () =>
      genealogyRepository.settings(tree.id, { expectedVersion: tree.version, ...changes }),
    onSuccess: () => {
      markClean();
      setMessage('Đã lưu quy ước. Kết quả xưng hô và lịch giỗ sẽ tính theo cài đặt mới.');
      refresh();
    },
  });
  const { markClean, confirmDiscard } = useUnsavedChanges({
    dirty: owner && dirty,
    pending: save.isPending,
    description: 'Quy ước xưng hô hoặc ngày giỗ chưa được lưu.',
  });
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setMessage('');
  };
  return (
    <form
      className="api-settings-tree-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (owner && dirty && !invalid) save.mutate();
      }}
    >
      <fieldset disabled={!owner || save.isPending}>
        <section className="card privacy-section api-settings-section">
          <SectionHeading
            icon={<Languages size={21} aria-hidden="true" />}
            title="Cách xưng hô"
            text={`Áp dụng cho ${tree.name}. Máy tính xưng hô ở trang Tìm kiếm quan hệ dựa trên các lựa chọn này.`}
          />
          <fieldset className="privacy-visibility-options">
            <legend className="privacy-visually-hidden">Cách xếp vai anh chị em họ</legend>
            {policies.map((option) => (
              <label
                key={option.value}
                className={`privacy-visibility-option ${draft.kinshipPolicy === option.value ? 'privacy-visibility-selected' : ''}`}
              >
                <input
                  type="radio"
                  name="kinshipPolicy"
                  value={option.value}
                  checked={draft.kinshipPolicy === option.value}
                  onChange={() => set('kinshipPolicy', option.value)}
                />
                <span>
                  <strong>{option.title}</strong>
                  <small>{option.text}</small>
                </span>
                {draft.kinshipPolicy === option.value && <Check size={18} aria-hidden="true" />}
              </label>
            ))}
          </fieldset>
          <div className="api-settings-pair">
            <div className="privacy-field">
              <span className="api-settings-label">Từ ngữ theo vùng miền</span>
              <div
                ref={vocabularyGlide.ref}
                className="api-segmented"
                role="radiogroup"
                aria-label="Từ ngữ theo vùng miền"
              >
                {vocabularies.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    role="radio"
                    aria-checked={draft.kinshipVocabulary === item.value}
                    onClick={() => set('kinshipVocabulary', item.value)}
                  >
                    {item.label}
                  </button>
                ))}
                {vocabularyGlide.pill}
              </div>
            </div>
            <div className="privacy-field">
              <span className="api-settings-label">Người lớn gọi người nhỏ tuổi là</span>
              <div
                ref={juniorGlide.ref}
                className="api-segmented"
                role="radiogroup"
                aria-label="Cách gọi người nhỏ tuổi"
              >
                {[
                  { value: 'CHAU', label: 'Cháu' },
                  { value: 'CON', label: 'Con' },
                ].map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    role="radio"
                    aria-checked={draft.kinshipJuniorAddress === item.value}
                    onClick={() => set('kinshipJuniorAddress', item.value)}
                  >
                    {item.label}
                  </button>
                ))}
                {juniorGlide.pill}
              </div>
            </div>
          </div>
          <div className="api-settings-terms">
            <div className="api-settings-terms-head">
              <h3>Danh xưng với anh chị em của cha mẹ</h3>
              <p>
                {`Để trống để dùng từ mặc định (${vocabularies
                  .find((item) => item.value === draft.kinshipVocabulary)
                  ?.label.toLowerCase()}); điền nếu gia đình gọi khác, ví dụ “bác hai”, “o”, “dượng”.`}
                {draft.kinshipPolicy === 'DESCRIPTIVE' &&
                  ' Các danh xưng này được dùng khi chọn “Theo vai của cha mẹ” hoặc “Theo tuổi”.'}
              </p>
            </div>
            <div className="api-settings-term-grid">
              {termGroups.map((group) => (
                <div key={group.side}>
                  <h4>{group.side}</h4>
                  {group.terms.map(({ term, who }) => {
                    const fallback = defaultTerm(draft.kinshipVocabulary, term as KinshipTerm);
                    const value = draft.overrides[term] ?? '';
                    const issue = overrideProblem(value);
                    return (
                      <label
                        key={term}
                        className={`api-settings-term ${value.trim() ? 'is-custom' : ''}`}
                      >
                        <span>{who}</span>
                        <input
                          className="input"
                          value={value}
                          maxLength={40}
                          placeholder={fallback ?? 'Gia đình tự đặt'}
                          aria-invalid={Boolean(issue)}
                          aria-label={`Danh xưng cho ${who.toLowerCase()}`}
                          onChange={(event) =>
                            set('overrides', { ...draft.overrides, [term]: event.target.value })
                          }
                        />
                        {issue ? (
                          <small className="field-error">{issue}</small>
                        ) : !fallback && !value.trim() ? (
                          <small className="api-settings-hint">
                            Miền Trung mỗi nơi gọi khác, hãy điền từ của gia đình.
                          </small>
                        ) : null}
                      </label>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </section>
        <section className="card privacy-section api-settings-section">
          <SectionHeading
            icon={<MoonStar size={21} aria-hidden="true" />}
            title="Ngày giỗ âm lịch"
            text="Quy ước khi đổi ngày giỗ âm lịch sang ngày dương mỗi năm, dùng cho gợi ý sự kiện và lời nhắc."
          />
          <div className="api-settings-choice-block">
            <h3>Người mất vào tháng nhuận</h3>
            <div
              className="api-settings-choices api-settings-choices--pairs"
              role="radiogroup"
              aria-label="Giỗ tháng nhuận"
            >
              {leapPolicies.map((option) => (
                <label
                  key={option.value}
                  className={`api-settings-choice ${draft.anniversaryLeapPolicy === option.value ? 'is-selected' : ''}`}
                >
                  <input
                    type="radio"
                    name="anniversaryLeapPolicy"
                    checked={draft.anniversaryLeapPolicy === option.value}
                    onChange={() => set('anniversaryLeapPolicy', option.value)}
                  />
                  <strong>{option.title}</strong>
                  <small>{option.text}</small>
                </label>
              ))}
            </div>
          </div>
          <div className="api-settings-choice-block">
            <h3>Người mất ngày 30, nhưng năm đó tháng chỉ có 29 ngày</h3>
            <div
              className="api-settings-choices"
              role="radiogroup"
              aria-label="Giỗ ngày 30 tháng thiếu"
            >
              {day30Policies.map((option) => (
                <label
                  key={option.value}
                  className={`api-settings-choice ${draft.anniversaryDay30Policy === option.value ? 'is-selected' : ''}`}
                >
                  <input
                    type="radio"
                    name="anniversaryDay30Policy"
                    checked={draft.anniversaryDay30Policy === option.value}
                    onChange={() => set('anniversaryDay30Policy', option.value)}
                  />
                  <strong>{option.title}</strong>
                  <small>{option.text}</small>
                </label>
              ))}
            </div>
          </div>
        </section>
      </fieldset>
      {owner && (
        <footer className="privacy-action-bar api-settings-bar">
          <span role="status" aria-live="polite">
            {save.isPending ? (
              'Đang lưu…'
            ) : message ? (
              <span key={message} className="api-settings-bar-saved">
                <SavedMark size={16} /> {message}
              </span>
            ) : dirty ? (
              'Có thay đổi chưa lưu'
            ) : (
              'Đã lưu'
            )}
          </span>
          {save.isError && <WorkspaceProblem error={save.error} scope="quy ước" compact />}
          <div className="inline-actions">
            <button
              type="button"
              className="button button-ghost"
              disabled={!dirty || save.isPending}
              onClick={() => confirmDiscard(() => setDraft(saved))}
            >
              <RotateCcw size={15} aria-hidden="true" />
              Hoàn tác
            </button>
            <button
              type="submit"
              className="button button-primary"
              disabled={!dirty || invalid || save.isPending}
            >
              <Save size={16} aria-hidden="true" />
              {save.isPending ? 'Đang lưu…' : 'Lưu quy ước'}
            </button>
          </div>
        </footer>
      )}
      {!owner && (
        <p className="muted api-settings-readonly">
          <Badge tone="neutral">Chỉ xem</Badge> Quản trị viên dòng họ thay đổi được các quy ước này.
        </p>
      )}
    </form>
  );
}
