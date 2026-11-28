import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  CalendarDays,
  FolderHeart,
  GitFork,
  HeartHandshake,
  LockKeyhole,
  Menu,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Brand } from '@/shared/ui';
import { HeritageAtmosphereCanvas } from '@/shared/ui/HeritageAtmosphereCanvas';
import { useSession } from '@/features/auth/session';
import { isMockMode } from '@/shared/config/env';
import { useScrollReveal } from '@/shared/lib/use-scroll-reveal';
import { homeRevealChoreography, startHomeOpening } from './home-motion';
import {
  HomeFaq,
  HomeFeatureExplorer,
  HomeOwnershipMatrix,
  HomeThemesShowcase,
  HomeWhyDigitize,
} from './HomeShowcase';
import './home.css';

/** Each word in its own box, so the heading can rise line by line (it wraps like plain text). */
function Words({ text }: { text: string }) {
  return text.split(' ').map((word, index) => (
    <Fragment key={index}>
      {index > 0 && ' '}
      <span className="home-word">{word}</span>
    </Fragment>
  ));
}

function FamilyIllustration({ compact = false }: { compact?: boolean }) {
  return (
    <div
      className={`home-family-illustration${compact ? ' home-family-compact' : ''}`}
      aria-hidden="true"
    >
      <div className="home-family-parents">
        <span>Ông</span>
        <i />
        <span>Bà</span>
      </div>
      <div className="home-family-stem" />
      <div className="home-family-children">
        <span>Bác</span>
        <span>Bố</span>
        <span>Cô</span>
      </div>
    </div>
  );
}

export function HomePage() {
  const revealRef = useScrollReveal<HTMLDivElement>(undefined, homeRevealChoreography);
  const { session } = useSession();
  // Server accounts choose their clan inside the app, so they always start from the dashboard.
  const startPath = session
    ? session.user.source === 'backend' || session.user.clanId
      ? '/dashboard'
      : '/join'
    : '/register';
  const accountPath = session ? startPath : '/login';
  const [menuOpen, setMenuOpen] = useState(false);
  const [comparison, setComparison] = useState(50);
  const menuButton = useRef<HTMLButtonElement>(null);
  const header = useRef<HTMLElement>(null);
  const closeMenu = () => setMenuOpen(false);
  // Before the first paint, so the opening never flashes the finished page first.
  useLayoutEffect(
    () => (revealRef.current ? startHomeOpening(revealRef.current) : undefined),
    [revealRef],
  );
  useEffect(() => {
    // Cold fragment links arrive before the lazy page/font layout is ready.
    const target = document.getElementById(window.location.hash.slice(1));
    if (!target || !revealRef.current?.contains(target)) return;
    let cancelled = false;
    let frame = 0;
    void document.fonts.ready.then(() => {
      if (cancelled) return;
      frame = requestAnimationFrame(() => target.scrollIntoView({ behavior: 'instant' }));
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [revealRef]);
  useEffect(() => {
    if (!menuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        menuButton.current?.focus();
      }
    };
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !header.current?.contains(event.target))
        setMenuOpen(false);
    };
    document.addEventListener('keydown', closeOnEscape);
    document.addEventListener('pointerdown', closeOutside);
    return () => {
      document.removeEventListener('keydown', closeOnEscape);
      document.removeEventListener('pointerdown', closeOutside);
    };
  }, [menuOpen]);
  return (
    <div className="home-page" ref={revealRef}>
      <a className="home-skip-link" href="#home-content">
        Đến nội dung chính
      </a>
      <header className="home-nav" ref={header}>
        <Brand />
        <nav
          className={menuOpen ? 'home-nav-links home-nav-links-open' : 'home-nav-links'}
          aria-label="Điều hướng trang chủ"
          id="home-primary-navigation"
        >
          <a onClick={closeMenu} href="#features">
            Tính năng
          </a>
          <a onClick={closeMenu} href="#clan-themes">
            Mẫu website
          </a>
          <a onClick={closeMenu} href="#how-it-works">
            Cách hoạt động
          </a>
          <a onClick={closeMenu} href="#privacy">
            An toàn dữ liệu
          </a>
          <Link className="home-mobile-login" onClick={closeMenu} to={accountPath}>
            {session ? 'Không gian của tôi' : 'Đăng nhập'}
          </Link>
        </nav>
        <div className="home-nav-actions">
          <Link to={accountPath} className="home-button home-button-outline">
            {session ? 'Không gian của tôi' : 'Đăng nhập'}
          </Link>
          <Link to={startPath} className="home-button">
            Bắt đầu lưu giữ
          </Link>
        </div>
        <button
          className="home-menu-button"
          ref={menuButton}
          type="button"
          onClick={() => setMenuOpen(!menuOpen)}
          aria-expanded={menuOpen}
          aria-controls="home-primary-navigation"
          aria-label={menuOpen ? 'Đóng menu' : 'Mở menu'}
        >
          {menuOpen ? <X size={25} /> : <Menu size={25} />}
        </button>
      </header>
      <main id="home-content" tabIndex={-1}>
        <div className="home-hero-band">
          <HeritageAtmosphereCanvas variant="home" className="home-hero-atmosphere" />
          <section className="home-hero home-container">
            <div className="home-hero-copy" data-reveal="">
              <p className="home-heritage-badge">DI SẢN GIA ĐÌNH · ĐƯỢC LƯU GIỮ QUA THẾ HỆ</p>
              <h1>
                <Words text="Mỗi gia đình là một" />{' '}
                <span className="home-hero-mark">
                  <Words text="câu chuyện đáng được lưu truyền" />
                </span>
              </h1>
              <p className="home-hero-description">
                Xây dựng gia phả, lưu giữ ảnh xưa và truyền đạt giá trị cốt lõi của dòng họ cho thế
                hệ mai sau trong một nền tảng an toàn, dễ sử dụng.
              </p>
              <div className="home-hero-actions">
                <Link to={startPath} className="home-button">
                  Tạo gia phả đầu tiên
                  <ArrowRight size={17} aria-hidden="true" />
                </Link>
                <a href="#features" className="home-button home-button-outline">
                  Khám phá tính năng
                </a>
              </div>
              <p className="home-hero-assurance">
                <ShieldCheck size={17} aria-hidden="true" />
                Gắn kết thế hệ · Tôn trọng sự riêng tư
              </p>
              <ul className="home-hero-highlights" aria-label="Điểm nổi bật của VietLineage">
                <li>
                  <strong>6 mẫu di sản</strong>
                  <span>Website riêng dòng họ</span>
                </li>
                <li>
                  <strong>Phả đồ trực quan</strong>
                  <span>Đa nhánh · Đa thế hệ</span>
                </li>
                <li>
                  <strong>Phê duyệt 2 chiều</strong>
                  <span>Cộng tác &amp; kiểm chứng</span>
                </li>
              </ul>
            </div>
            <div className="home-hero-art" data-reveal="" data-reveal-delay="100">
              <figure>
                <img
                  src="/assets/stitch-hero-temple.jpg"
                  alt="Không gian kiến trúc truyền thống Việt Nam với mái ngói và sân gạch"
                  width="512"
                  height="279"
                  fetchPriority="high"
                />
                <figcaption>Ký ức số 01 – Không gian kiến trúc truyền thống Việt Nam</figcaption>
              </figure>
              <div className="home-floating-tree">
                <FamilyIllustration compact />
              </div>
              <div className="home-memory-float" aria-hidden="true">
                <span>
                  <Users size={25} />
                </span>
                <div>
                  <strong>Ký ức được nối tiếp</strong>
                  <small>Thế hệ sau hiểu về cội nguồn</small>
                </div>
              </div>
            </div>
          </section>
          <section
            className="home-timeline home-container"
            aria-label="Hành trình qua các thế hệ"
            data-reveal=""
          >
            <span>
              <i />
              Đời thứ 1 — Khởi nguồn
            </span>
            <b />
            <span>
              <i />
              Đời thứ 2 — Gìn giữ
            </span>
            <b />
            <span>
              <i />
              Đời thứ 3 — Tiếp nối
            </span>
            <b />
            <span>
              <i />
              Hôm nay — Lưu truyền
            </span>
          </section>
        </div>
        <HomeWhyDigitize />
        <section
          className="home-features home-container"
          id="features"
          tabIndex={-1}
          aria-labelledby="home-features-title"
        >
          <div className="home-section-heading" data-reveal="">
            <p className="home-section-kicker">MỘT KHÔNG GIAN · NHIỀU THẾ HỆ</p>
            <h2 id="home-features-title">Bảo tồn di sản gia đình</h2>
            <p>Các công cụ được thiết kế riêng để ghi lại và truyền đạt câu chuyện dòng họ.</p>
          </div>
          <article className="home-chapter" data-reveal="">
            <div className="home-chapter-copy">
              <span>CHƯƠNG 1</span>
              <h3>Cây gia phả trực quan</h3>
              <p>
                Xây dựng và trực quan hóa các thế hệ với giao diện dễ sử dụng. Kết nối từng hồ sơ để
                thấy rõ những mối quan hệ trong gia đình.
              </p>
              <Link to="/tree">
                Khám phá gia phả
                <ArrowRight size={17} />
              </Link>
            </div>
            <div className="home-chapter-art home-tree-art" data-spotlight="">
              <span className="home-art-label">
                <GitFork size={14} aria-hidden="true" />
                Kết nối qua từng thế hệ
              </span>
              <FamilyIllustration />
              <span className="home-art-footnote">Sơ đồ quan hệ minh họa</span>
            </div>
          </article>
          <article className="home-chapter home-chapter-reverse" data-reveal="">
            <div className="home-chapter-copy">
              <span>CHƯƠNG 2</span>
              <h3>Thư viện di sản</h3>
              <p>
                Lưu giữ các văn bản, gia phả cũ, hình ảnh và tư liệu quý giá của dòng họ. Để mỗi kỷ
                vật tiếp tục kể câu chuyện của mình.
              </p>
              <Link to="/heritage">
                Khám phá thư viện
                <ArrowRight size={17} />
              </Link>
            </div>
            <div className="home-chapter-art home-library-art" data-spotlight="">
              <div className="home-library-stack">
                <div className="home-old-document">
                  <span>GIA PHẢ</span>
                  {Array.from({ length: 7 }, (_, index) => (
                    <i key={index} />
                  ))}
                  <small>Tư liệu viết tay</small>
                </div>
                <figure className="home-old-photo">
                  <img
                    src="/assets/ceremony-03.jpg"
                    alt="Nghi lễ truyền thống tại từ đường"
                    width="3840"
                    height="2160"
                  />
                  <figcaption>Khoảnh khắc nghi lễ</figcaption>
                </figure>
                <div className="home-album-card">
                  <FolderHeart size={30} />
                  <div>
                    <strong>Ký ức gia đình</strong>
                    <span>Ảnh xưa · Tư liệu quý</span>
                  </div>
                </div>
              </div>
            </div>
          </article>
          <article className="home-chapter" data-reveal="">
            <div className="home-chapter-copy">
              <span>CHƯƠNG 3</span>
              <h3>Sự kiện dòng họ</h3>
              <p>
                Ghi nhớ ngày giỗ, họp họ và các dịp quan trọng. Cùng theo dõi lịch, địa điểm và
                thông tin những ngày gia đình sum vầy.
              </p>
              <Link to="/events">
                Khám phá sự kiện
                <ArrowRight size={17} />
              </Link>
            </div>
            <div className="home-chapter-art home-events-art" data-spotlight="">
              <div className="home-mini-calendar">
                <div>
                  <strong>Tháng 9, 2026</strong>
                  <CalendarDays size={17} aria-hidden="true" />
                </div>
                <div className="home-calendar-week">
                  {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((day) => (
                    <span key={day}>{day}</span>
                  ))}
                </div>
                <div className="home-calendar-dates">
                  {Array.from({ length: 35 }, (_, index) => {
                    const day = index === 0 ? 31 : index > 30 ? index - 30 : index;
                    return (
                      <span
                        key={index}
                        className={
                          index === 20
                            ? 'home-calendar-gold'
                            : index === 26
                              ? 'home-calendar-green'
                              : index === 0 || index > 30
                                ? 'home-calendar-muted'
                                : ''
                        }
                      >
                        {day}
                      </span>
                    );
                  })}
                </div>
              </div>
              <div className="home-upcoming">
                <p className="home-calendar-caption">Lịch minh họa · Dương lịch</p>
                <h4>Dịp sum họp</h4>
                <div>
                  <span>
                    THG 9<strong>20</strong>
                  </span>
                  <p>
                    <strong>Lễ giỗ Tổ</strong>
                    <small>Ngày sum họp của dòng họ</small>
                  </p>
                </div>
                <div>
                  <span>
                    THG 9<strong>26</strong>
                  </span>
                  <p>
                    <strong>Gặp mặt gia đình</strong>
                    <small>Kết nối các thế hệ con cháu</small>
                  </p>
                </div>
              </div>
            </div>
          </article>
          <HomeFeatureExplorer />
        </section>
        <HomeThemesShowcase startPath={startPath} />
        <section
          className="home-ai-section"
          id="photo-restoration"
          tabIndex={-1}
          aria-labelledby="home-restoration-title"
        >
          <div className="home-container">
            <div className="home-section-heading" data-reveal="">
              <p className="home-section-kicker">ĐỂ KÝ ỨC LUÔN VẸN NGUYÊN</p>
              <h2 id="home-restoration-title">Phục hồi ảnh cũ bằng AI</h2>
              <p>Gìn giữ những gương mặt và khoảnh khắc thân thương qua từng thế hệ.</p>
            </div>
            <div className="home-photo-comparison">
              <img
                src="/assets/stitch-family-memory.jpg"
                alt="Ảnh gia đình nhiều thế hệ trước cổng từ đường"
                width="512"
                height="279"
              />
              <div
                className="home-photo-before"
                style={{ clipPath: `inset(0 ${100 - comparison}% 0 0)` }}
              >
                <img src="/assets/stitch-family-memory.jpg" alt="" width="512" height="279" />
              </div>
              <span className="home-photo-label home-photo-label-before">Hiệu ứng ảnh cũ</span>
              <span className="home-photo-label home-photo-label-after">Ảnh tư liệu</span>
              <div className="home-photo-divider" style={{ left: `${comparison}%` }}>
                <ArrowLeftRight size={22} />
              </div>
              <input
                aria-label="So sánh ảnh minh họa"
                aria-describedby="home-comparison-note"
                aria-valuetext={`${comparison}% hiệu ứng ảnh cũ, ${100 - comparison}% ảnh tư liệu`}
                type="range"
                min="5"
                max="95"
                value={comparison}
                onChange={(event) => setComparison(Number(event.target.value))}
              />
            </div>
            <p className="home-ai-note" id="home-comparison-note">
              Kéo thanh hoặc dùng phím mũi tên để so sánh hiệu ứng màu trên cùng một ảnh minh họa.
              Trải nghiệm phục hồi và làm rõ ảnh gia đình cũ bằng AI ngay trong Thư viện di sản.
            </p>
            <div className="home-ai-action">
              <Link className="home-button home-button-gold" to="/restoration">
                Khám phá phục hồi ảnh
                <ArrowRight size={17} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
        <section
          className="home-how home-container"
          id="how-it-works"
          tabIndex={-1}
          aria-labelledby="home-how-title"
        >
          <div className="home-section-heading" data-reveal="">
            <h2 id="home-how-title">Cách hoạt động</h2>
            <p>Dễ dàng bắt đầu hành trình tìm về cội nguồn chỉ với vài bước đơn giản.</p>
          </div>
          <div className="home-process">
            {[
              {
                title: 'Tạo không gian dòng họ',
                text: 'Khởi tạo gia phả số với thông tin cơ bản của gia đình bạn.',
              },
              {
                title: 'Thêm thành viên',
                text: 'Bổ sung thông tin, hình ảnh và tư liệu của từng cá nhân.',
              },
              {
                title: 'Mời người thân',
                text: 'Kết nối các thành viên để cùng nhau xây dựng và gìn giữ.',
              },
            ].map((step, index) => (
              <article key={step.title} data-reveal="" data-reveal-delay={String(index * 80)}>
                <span>0{index + 1}</span>
                <div>
                  <h3>{step.title}</h3>
                  <p>{step.text}</p>
                </div>
              </article>
            ))}
          </div>
        </section>
        <section
          className="home-privacy-wrap home-container"
          id="privacy"
          tabIndex={-1}
          aria-labelledby="home-privacy-title"
        >
          <div className="home-privacy" data-reveal="">
            <div>
              <h2 id="home-privacy-title">Ký ức gia đình luôn thuộc về gia đình bạn</h2>
              <p>
                VietLineage được xây dựng với nguyên tắc tôn trọng sự riêng tư và quyền quyết định
                của gia đình đối với dữ liệu dòng họ.
              </p>
              <div className="home-privacy-feature">
                <ShieldCheck size={32} />
                <div>
                  <h3>Phân quyền rõ ràng</h3>
                  <p>
                    Thiết kế vai trò riêng cho quản trị viên, người đóng góp và thành viên dòng họ.
                  </p>
                </div>
              </div>
              <div className="home-privacy-feature">
                <FolderHeart size={32} />
                <div>
                  <h3>Thay đổi có kiểm duyệt</h3>
                  <p>Thông tin gia phả cần được đối chiếu và thống nhất trước khi công bố.</p>
                </div>
              </div>
            </div>
            <div className="home-security-card" data-spotlight="">
              <LockKeyhole size={62} />
              <h3>Gìn giữ trong tin cậy</h3>
              <p>
                Dữ liệu riêng tư, nội dung công khai và quyền chỉnh sửa được phân định trong thiết
                kế hệ thống.
              </p>
              <Link to="/legal/privacy">Tìm hiểu về quyền riêng tư</Link>
            </div>
          </div>
          <HomeOwnershipMatrix />
        </section>
        <HomeFaq />
        <section className="home-final-cta home-container" data-reveal="">
          <p className="home-section-kicker">VIẾT TIẾP CÂU CHUYỆN GIA ĐÌNH</p>
          <h2>Bắt đầu từ một cái tên bạn còn nhớ</h2>
          <p>
            Hành trình ngàn dặm bắt đầu từ một bước chân. Hãy viết xuống cái tên đầu tiên để kết nối
            quá khứ với tương lai.
          </p>
          <Link className="home-button home-button-gold" to={startPath}>
            Tạo gia phả ngay
            <ArrowRight size={18} />
          </Link>
        </section>
      </main>
      <footer className="home-footer">
        <div className="home-footer-main home-container">
          <div className="home-footer-intro">
            <Brand />
            <p>Nền tảng gìn giữ và lưu truyền di sản số dành riêng cho các dòng họ Việt Nam.</p>
          </div>
          <nav className="home-footer-column" aria-label="Sản phẩm VietLineage">
            <h3>Sản phẩm</h3>
            <Link to="/tree">
              <GitFork size={15} />
              Cây gia phả
            </Link>
            <Link to="/heritage">
              <FolderHeart size={15} />
              Thư viện di sản
            </Link>
            <a href="#photo-restoration">Phục hồi ảnh AI</a>
            <Link to="/events">
              <CalendarDays size={15} />
              Sự kiện dòng họ
            </Link>
            <a href="#clan-themes">6 mẫu website dòng họ</a>
          </nav>
          <nav className="home-footer-column" aria-label="Bắt đầu với VietLineage">
            <h3>Bắt đầu</h3>
            <a href="#how-it-works">Hướng dẫn sử dụng</a>
            <Link to={session ? '/join' : '/register'}>
              <HeartHandshake size={15} />
              Tham gia dòng họ
            </Link>
            <a href="#privacy">An toàn dữ liệu</a>
            {/* The sample clan page exists only with local demo data. */}
            {isMockMode && <Link to="/families/nguyen-dinh">Khám phá trang dòng họ</Link>}
            <Link to="/legal/terms">Điều khoản sử dụng</Link>
            <Link to="/legal/privacy">Chính sách quyền riêng tư</Link>
          </nav>
        </div>
        <div className="home-footer-bottom home-container">
          <span>© 2026 VietLineage. Gìn giữ bản sắc Việt.</span>
          <span>Tiếng Việt</span>
        </div>
        {isMockMode ? (
          <details className="home-support-note home-container">
            <summary>Thông tin phiên bản &amp; hỗ trợ</summary>
            <p>
              Tài khoản và dữ liệu hư cấu được lưu trên trình duyệt để kiểm thử frontend; chưa đồng
              bộ máy chủ. Không dùng mật khẩu cá nhân hoặc giấy tờ thật. Đăng nhập Google, gửi email
              và xử lý AI cần được kết nối dịch vụ.
            </p>
          </details>
        ) : (
          <details className="home-support-note home-container">
            <summary>Thông tin hỗ trợ</summary>
            <p>
              Quyền xem gia phả và tư liệu được quản lý chặt chẽ theo từng dòng họ. Liên hệ quản trị
              viên dòng họ khi cần hỗ trợ truy cập hoặc cập nhật thông tin.
            </p>
          </details>
        )}
      </footer>
    </div>
  );
}
