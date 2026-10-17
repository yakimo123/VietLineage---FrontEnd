import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  ImagePlus,
  Info,
  LockKeyhole,
  Save,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { PageHeading } from '@/shared/ui';
import { useSession } from '@/features/auth/session';
import { readLocalFile } from '@/shared/lib/file-store';
import { readImageFile } from '@/shared/lib/image-file';
import { cycleDialogFocus } from '@/shared/lib/dialog-focus';
import { heritageItems } from './heritage-data';
import type { HeritageItem } from './heritage-data';
import { loadUploadedHeritage } from './uploaded-files';
import { restorationRepository } from './restoration-repository';
import { restorationFileError, restorationSettingsSchema } from './restoration-schema';
import type { RestorationSettings } from './restoration-schema';
import { RestorationResultPreview } from './RestorationResultPreview';
import './restoration.css';

interface SelectedImage {
  src: string;
  name: string;
  file: File | null;
  libraryAssetId?: string;
}
export function RestorationPage() {
  const { session } = useSession();
  const [selected, setSelected] = useState<SelectedImage | null>(null);
  const [settings, setSettings] = useState(() =>
    restorationRepository.readSettings(session?.user.id),
  );
  const [rightsConsent, setRightsConsent] = useState(false);
  const [processingConsent, setProcessingConsent] = useState(false);
  const [error, setError] = useState('');
  const [errorTarget, setErrorTarget] = useState<'source' | 'request' | 'settings'>('source');
  const [notice, setNotice] = useState('');
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [personalImages, setPersonalImages] = useState<HeritageItem[]>([]);
  const [libraryError, setLibraryError] = useState('');
  const [checkingImage, setCheckingImage] = useState(false);
  const imageSelectionVersion = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const libraryDialog = useRef<HTMLDialogElement>(null);
  const temporaryUrl = useRef<string | null>(null);
  const process = useMutation({ mutationFn: restorationRepository.request });
  useEffect(() => {
    if (!session?.user.id) return;
    let cancelled = false;
    let urls: string[] = [];
    void loadUploadedHeritage(session.user.id)
      .then((items) => {
        urls = items.map((item) => item.image);
        if (cancelled) urls.forEach((url) => URL.revokeObjectURL(url));
        else setPersonalImages(items.filter((item) => item.kind !== 'document'));
      })
      .catch((failure: unknown) => {
        if (!cancelled)
          setLibraryError(
            failure instanceof Error ? failure.message : 'Không đọc được ảnh cá nhân.',
          );
      });
    return () => {
      cancelled = true;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [session?.user.id]);
  useEffect(
    () => () => {
      imageSelectionVersion.current += 1;
      if (temporaryUrl.current) URL.revokeObjectURL(temporaryUrl.current);
    },
    [],
  );
  useEffect(() => {
    if (libraryOpen && !libraryDialog.current?.open) libraryDialog.current?.showModal();
    if (!libraryOpen && libraryDialog.current?.open) libraryDialog.current.close();
  }, [libraryOpen]);

  function choose(image: SelectedImage) {
    imageSelectionVersion.current += 1;
    setCheckingImage(false);
    if (temporaryUrl.current) URL.revokeObjectURL(temporaryUrl.current);
    temporaryUrl.current = image.file ? image.src : null;
    setSelected(image);
    setError('');
    setNotice('');
    process.reset();
    setRightsConsent(false);
    setProcessingConsent(false);
  }
  async function acceptFile(file?: File) {
    if (!file) return false;
    setErrorTarget('source');
    process.reset();
    setNotice('');
    const version = ++imageSelectionVersion.current;
    const problem = restorationFileError(file);
    if (problem) {
      setError(problem);
      setCheckingImage(false);
      return false;
    }
    setCheckingImage(true);
    setError('');
    try {
      await readImageFile(file);
      if (version !== imageSelectionVersion.current) return false;
      choose({ src: URL.createObjectURL(file), name: file.name, file });
      return true;
    } catch (failure) {
      if (version === imageSelectionVersion.current)
        setError(failure instanceof Error ? failure.message : 'Không đọc được ảnh.');
      return false;
    } finally {
      if (version === imageSelectionVersion.current) setCheckingImage(false);
    }
  }
  function selectFile(event: ChangeEvent<HTMLInputElement>) {
    void acceptFile(event.currentTarget.files?.[0]);
    event.currentTarget.value = '';
  }
  function change<K extends keyof RestorationSettings>(key: K, value: RestorationSettings[K]) {
    setSettings((current) => ({
      ...current,
      [key]: value,
      ...(key === 'visibility' ? { shareConsent: false } : {}),
    }));
    setNotice('');
    setError('');
    process.reset();
  }
  function saveSettings() {
    setErrorTarget('settings');
    setNotice('');
    const parsed = restorationSettingsSchema.safeParse(settings);
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    try {
      restorationRepository.saveSettings(parsed.data, session?.user.id);
      setError('');
      setNotice(
        'Đã lưu tùy chọn phục hồi và lựa chọn quyền riêng tư trên trình duyệt. Không lưu hoặc tải lên nội dung ảnh.',
      );
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không lưu được tùy chọn.');
    }
  }
  async function restore() {
    setErrorTarget('request');
    setError('');
    setNotice('');
    if (!selected) {
      setError('Chọn một ảnh từ thư viện hoặc thiết bị trước.');
      return;
    }
    const parsed = restorationSettingsSchema.safeParse(settings);
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    if (!rightsConsent || !processingConsent) {
      setError('Xác nhận quyền sử dụng ảnh và đồng ý xử lý trước khi tiếp tục.');
      return;
    }
    try {
      await process.mutateAsync({
        file: selected.file,
        libraryAssetId: selected.libraryAssetId,
        settings: parsed.data,
        rightsConsent,
        processingConsent,
      });
    } catch {
      /* The precise integration error is rendered below. */
    }
  }

  async function chooseLibraryItem(item: HeritageItem) {
    const version = ++imageSelectionVersion.current;
    setCheckingImage(true);
    setLibraryError('');
    try {
      if (item.preview && session?.user.id) {
        const stored = await readLocalFile(`heritage:${session.user.id}`, item.id);
        if (version !== imageSelectionVersion.current) return;
        if (!stored) throw new Error('Ảnh không còn trên thiết bị. Vui lòng chọn lại từ thư viện.');
        const file = new File([stored.blob], item.fileName ?? `${item.id}.jpg`, {
          type: item.mimeType ?? stored.blob.type,
        });
        const problem = restorationFileError(file);
        if (problem) throw new Error(problem);
        await readImageFile(file);
        if (version !== imageSelectionVersion.current) return;
        choose({ src: URL.createObjectURL(file), name: file.name, file });
      } else choose({ src: item.image, name: item.title, file: null, libraryAssetId: item.id });
      setLibraryOpen(false);
    } catch (failure) {
      if (version === imageSelectionVersion.current)
        setLibraryError(failure instanceof Error ? failure.message : 'Không đọc được ảnh đã chọn.');
    } finally {
      if (version === imageSelectionVersion.current) setCheckingImage(false);
    }
  }

  return (
    <div className="restoration-page">
      <PageHeading
        title="Phục hồi ảnh AI"
        description="Làm rõ hình ảnh cũ và lưu giữ ký ức gia đình, song song với bản gốc."
        actions={
          <Link className="button button-secondary" to="/heritage">
            <ArrowLeft size={17} />
            Quay lại thư viện
          </Link>
        }
      />
      <div className="restoration-service-note">
        <Info size={19} />
        <p>
          <strong>Đang chuẩn bị kết nối dịch vụ AI.</strong> Bạn có thể chọn ảnh, cấu hình và lưu
          tùy chọn. Không có ảnh nào được gửi ra ngoài từ phiên bản này.
        </p>
      </div>
      <RestorationResultPreview />
      <div className="restoration-steps" aria-label="Quy trình phục hồi">
        <span className={selected ? 'complete' : 'active'}>1. Chọn ảnh</span>
        <span className={selected ? 'active' : ''}>2. Tùy chọn</span>
        <span>3. Xem đối chiếu</span>
        <span>4. Lưu bản phục hồi</span>
      </div>
      <div className="restoration-layout">
        <div className="restoration-controls">
          <section className="card restoration-section" aria-labelledby="restoration-source-title">
            <h2 id="restoration-source-title">
              <ImagePlus size={20} />
              Ảnh cần phục hồi
            </h2>
            {selected ? (
              <div className="restoration-selected">
                <img src={selected.src} alt="Ảnh gốc được chọn để phục hồi" />
                <div>
                  <strong>{selected.name}</strong>
                  <span>
                    {selected.file
                      ? `${(selected.file.size / 1024 / 1024).toFixed(2)} MB · Chỉ trên thiết bị`
                      : 'Ảnh minh họa trong thư viện'}
                  </span>
                  <button
                    className="text-link"
                    type="button"
                    onClick={() => fileInput.current?.click()}
                  >
                    Đổi ảnh
                  </button>
                </div>
                <button
                  className="icon-button"
                  type="button"
                  aria-label="Bỏ ảnh đã chọn"
                  onClick={() => {
                    imageSelectionVersion.current += 1;
                    setCheckingImage(false);
                    if (temporaryUrl.current) URL.revokeObjectURL(temporaryUrl.current);
                    temporaryUrl.current = null;
                    setSelected(null);
                    process.reset();
                    setError('');
                    setNotice('');
                    setRightsConsent(false);
                    setProcessingConsent(false);
                  }}
                >
                  <X size={17} />
                </button>
              </div>
            ) : (
              <button
                className="restoration-upload"
                type="button"
                onClick={() => fileInput.current?.click()}
                onDragOver={(drag) => drag.preventDefault()}
                onDrop={(drop) => {
                  drop.preventDefault();
                  void acceptFile(drop.dataTransfer.files[0]);
                }}
              >
                <Upload size={30} />
                <strong>Chọn hoặc kéo thả ảnh vào đây</strong>
                <p>JPG, PNG, WebP · Tối đa 20 MB</p>
              </button>
            )}
            <input
              className="restoration-file-input"
              ref={fileInput}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              tabIndex={-1}
              onChange={selectFile}
              aria-label="Tải ảnh cần phục hồi"
            />
            <div className="restoration-source-actions">
              <button
                className="button button-secondary"
                type="button"
                onClick={() => setLibraryOpen(true)}
              >
                Chọn từ thư viện
              </button>
              <button
                className="button button-secondary"
                type="button"
                onClick={() => fileInput.current?.click()}
              >
                <Upload size={16} />
                Tải ảnh lên
              </button>
            </div>
            {checkingImage && <p role="status">Đang kiểm tra ảnh trên thiết bị…</p>}
            {error && errorTarget === 'source' && (
              <p className="restoration-error" role="alert">
                {error}
              </p>
            )}
          </section>
          <section className="card restoration-section" aria-labelledby="restoration-options-title">
            <h2 id="restoration-options-title">
              <Sparkles size={20} />
              Tùy chọn phục hồi
            </h2>
            <div className="restoration-options">
              {(
                [
                  ['denoise', 'Giảm nhiễu'],
                  ['sharpen', 'Làm rõ chi tiết'],
                  ['repair', 'Xử lý vết xước và vết ố'],
                  ['colorize', 'Tô màu ảnh'],
                ] as const
              ).map(([key, label]) => (
                <label key={key}>
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={settings[key]}
                    onChange={(event) => change(key, event.target.checked)}
                  />
                </label>
              ))}
            </div>
            <p className="restoration-fine-print">
              Màu sắc và chi tiết do AI suy đoán không phải minh chứng lịch sử. Bản phục hồi không
              thay thế bản gốc.
            </p>
          </section>
          <section className="card restoration-section" aria-labelledby="restoration-rights-title">
            <h2 id="restoration-rights-title">
              <ShieldCheck size={20} />
              Quyền sử dụng và xử lý
            </h2>
            <label className="restoration-consent">
              <input
                type="checkbox"
                checked={rightsConsent}
                onChange={(event) => setRightsConsent(event.target.checked)}
              />
              <span>Tôi có quyền sử dụng ảnh hoặc đã có sự cho phép của người sở hữu.</span>
            </label>
            <label className="restoration-consent">
              <input
                type="checkbox"
                checked={processingConsent}
                onChange={(event) => setProcessingConsent(event.target.checked)}
              />
              <span>
                Tôi đồng ý gửi ảnh tới dịch vụ phục hồi được nhóm cấu hình khi dịch vụ sẵn sàng.
              </span>
            </label>
            <button
              className="button button-primary full-width"
              type="button"
              disabled={process.isPending || checkingImage}
              aria-busy={process.isPending}
              aria-describedby={
                (error && errorTarget === 'request') || process.isError
                  ? 'restoration-request-error'
                  : 'restoration-request-note'
              }
              onClick={() => void restore()}
            >
              <Sparkles size={17} />
              {process.isPending ? 'Đang gửi yêu cầu…' : 'Bắt đầu phục hồi'}
            </button>
            <p className="restoration-fine-print" id="restoration-request-note">
              Hiện chưa có máy chủ AI. Nhấn bắt đầu sẽ kiểm tra cấu hình; không tạo ảnh phục hồi
              giả.
            </p>
            {((error && errorTarget === 'request') || process.isError) && (
              <p className="restoration-error" role="alert" id="restoration-request-error">
                {errorTarget === 'request' && error ? error : process.error?.message}
              </p>
            )}
          </section>
          <section className="card restoration-section" aria-labelledby="restoration-privacy-title">
            <h2 id="restoration-privacy-title">
              <LockKeyhole size={20} />
              Quyền riêng tư bản phục hồi
            </h2>
            <label className="field">
              Ai được xem bản phục hồi?
              <select
                className="select"
                value={settings.visibility}
                onChange={(event) =>
                  change('visibility', event.target.value as RestorationSettings['visibility'])
                }
              >
                <option value="private">Chỉ mình tôi (mặc định)</option>
                <option value="family">Thành viên dòng họ</option>
                <option value="public">Công khai trên trang dòng họ</option>
              </select>
            </label>
            {settings.visibility !== 'private' && (
              <label className="restoration-consent">
                <input
                  type="checkbox"
                  checked={settings.shareConsent}
                  onChange={(event) => change('shareConsent', event.target.checked)}
                />
                <span>
                  Tôi đồng ý chia sẻ bản phục hồi với{' '}
                  {settings.visibility === 'family'
                    ? 'thành viên dòng họ'
                    : 'mọi người trên trang công khai'}
                  . Ảnh gốc vẫn được giữ riêng.
                </span>
              </label>
            )}
            <button
              className="button button-secondary full-width"
              type="button"
              aria-describedby={
                error && errorTarget === 'settings' ? 'restoration-settings-error' : undefined
              }
              onClick={saveSettings}
            >
              <Save size={17} />
              Lưu tùy chọn
            </button>
            {error && errorTarget === 'settings' && (
              <p className="restoration-error" role="alert" id="restoration-settings-error">
                {error}
              </p>
            )}
            {notice && (
              <p className="restoration-success" role="status">
                <CheckCircle2 size={18} aria-hidden="true" />
                {notice}
              </p>
            )}
          </section>
        </div>
        <div className="restoration-review">
          <section className="card restoration-comparison">
            <div className="restoration-review-heading">
              <h2>Đối chiếu ảnh</h2>
              <span>Giữ nguyên bản gốc</span>
            </div>
            <div className="restoration-compare-panels">
              <div className="restoration-original">
                <span className="restoration-panel-label">Bản gốc · Chưa xử lý</span>
                {selected ? (
                  <img src={selected.src} alt={`Bản gốc: ${selected.name}`} />
                ) : (
                  <div className="restoration-image-empty">
                    <ImagePlus size={44} />
                    <h3>Chưa chọn ảnh</h3>
                    <p>Chọn ảnh cũ từ thiết bị hoặc thư viện để bắt đầu.</p>
                  </div>
                )}
              </div>
              <div className="restoration-result">
                <span className="restoration-panel-label">Bản phục hồi</span>
                {process.data ? (
                  <img src={process.data.restoredUrl} alt="Bản phục hồi AI cần bạn kiểm tra" />
                ) : (
                  <div className="restoration-image-empty">
                    <Sparkles size={44} />
                    <h3>Chưa có bản phục hồi</h3>
                    <p>
                      Kết quả thật từ dịch vụ AI sẽ xuất hiện tại đây để bạn kiểm tra trước khi lưu.
                    </p>
                    <span className="restoration-disconnected">Dịch vụ chưa kết nối</span>
                  </div>
                )}
              </div>
            </div>
            <p className="restoration-comparison-footnote">
              <Info size={15} />
              Luôn đối chiếu khuôn mặt, trang phục và chữ viết. Không sử dụng chi tiết AI suy đoán
              làm thông tin gia phả đã xác nhận.
            </p>
          </section>
          <div className="restoration-review-actions">
            <Link className="text-link" to="/heritage">
              Xem thư viện ảnh gốc
            </Link>
            <div className="inline-actions">
              {process.data && (
                <a
                  className="button button-secondary"
                  href={process.data.restoredUrl}
                  download="ban-phuc-hoi.png"
                >
                  <Download size={17} />
                  Tải bản phục hồi
                </a>
              )}
              <button
                className="button button-primary"
                type="button"
                disabled
                title="Cần kết nối API kết quả thật và thư viện trước khi lưu; dùng mục mẫu giao diện riêng để thử lưu trên thiết bị"
              >
                <Save size={17} />
                Lưu vào thư viện
              </button>
            </div>
          </div>
          <p className="restoration-fine-print">
            Chỉ mở thao tác lưu khi dịch vụ trả về kết quả thật. Việc công bố luôn cần lựa chọn chia
            sẻ riêng, không tự động công khai ảnh.
          </p>
        </div>
      </div>
      <dialog
        ref={libraryDialog}
        className="restoration-library-dialog"
        onKeyDown={cycleDialogFocus}
        onClose={() => {
          imageSelectionVersion.current += 1;
          setCheckingImage(false);
          setLibraryOpen(false);
        }}
        aria-labelledby="restoration-library-title"
      >
        <div className="restoration-review-heading">
          <h2 id="restoration-library-title">Chọn ảnh từ thư viện</h2>
          <button
            className="icon-button"
            type="button"
            onClick={() => setLibraryOpen(false)}
            aria-label="Đóng chọn ảnh thư viện"
          >
            <X size={21} />
          </button>
        </div>
        <p className="muted">
          Chọn ảnh cá nhân đã lưu trên thiết bị hoặc ảnh minh họa của dòng họ. Tài liệu PDF không
          dùng để phục hồi ảnh.
        </p>
        {libraryError && (
          <p className="field-error" role="alert">
            {libraryError}
          </p>
        )}
        <div className="restoration-library-grid">
          {[...personalImages, ...heritageItems].map((item) => (
            <button
              type="button"
              key={item.id}
              disabled={checkingImage}
              onClick={() => void chooseLibraryItem(item)}
            >
              <img src={item.image} alt={item.alt} />
              <strong>{item.title}</strong>
            </button>
          ))}
        </div>
        {checkingImage && <p role="status">Đang kiểm tra ảnh đã chọn…</p>}
      </dialog>
    </div>
  );
}
