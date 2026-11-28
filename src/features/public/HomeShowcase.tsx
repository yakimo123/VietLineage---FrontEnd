import { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  ChevronDown,
  Clock,
  FileCheck2,
  GitFork,
  Globe2,
  KeyRound,
  Layers,
  Palette,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useGlide } from '@/shared/lib/glide';

const whyItems = [
  {
    icon: BookOpen,
    title: 'Tránh thất lạc & phai mờ',
    text: 'Sổ gia phả giấy dễ ẩm mốc, mối mọt hoặc thất lạc qua biến cố. Bản số hóa lưu giữ trọn vẹn chữ nghĩa và hình ảnh cho đời sau.',
  },
  {
    icon: Globe2,
    title: 'Con cháu bốn phương cùng tra cứu',
    text: 'Dù ở xa quê hương hay nước ngoài, người thân vẫn dễ dàng xem phả đồ, lịch giỗ và câu chuyện truyền thống của dòng họ.',
  },
  {
    icon: FileCheck2,
    title: 'Nhiều thế hệ đóng góp có kiểm duyệt',
    text: 'Không phụ thuộc vào một người ghi chép. Thành viên gửi đề xuất bổ sung kèm tư liệu để Ban quản trị đối chiếu và phê duyệt.',
  },
  {
    icon: ShieldCheck,
    title: 'Bảo vệ người còn sống',
    text: 'Phân tách rạch ròi nội bộ dòng họ và trang công khai. Thông tin người đang sống chỉ chia sẻ khi có kiểm soát và đồng thuận.',
  },
] as const;

type ShowcaseId = 'tree' | 'governance' | 'website' | 'events' | 'privacy' | 'ai';

const showcaseTabs: {
  id: ShowcaseId;
  label: string;
  eyebrow: string;
  title: string;
  summary: string;
  bullets: string[];
  cta: string;
  to: string;
  url: string;
  icon: typeof GitFork;
}[] = [
  {
    id: 'tree',
    label: 'Phả đồ đa thế hệ',
    eyebrow: 'DỰNG CÂY TRỰC QUAN',
    title: 'Dựng phả đồ, thêm người nhanh ngay trên sơ đồ',
    summary:
      'Quản lý nhiều nhánh và nhiều thế hệ trên một không gian trực quan: tìm người tức thì, mở chi tiết hồ sơ khi bấm chọn, tùy chỉnh màu nền và xuất ảnh/PDF sắc nét.',
    bullets: [
      'Thêm nhanh vợ/chồng, cha/mẹ, con cái ngay trên cây không sợ lệch thế hệ',
      'Tra cứu quan hệ xưng hô và sơ đồ huyết thống giữa hai thành viên bất kỳ',
      'Xuất ảnh PNG / PDF và lưu giữ hồ sơ song song ngày Dương – Âm lịch',
    ],
    cta: 'Mở cây gia phả',
    to: '/tree',
    url: 'vietlineage / phả đồ dòng họ',
    icon: GitFork,
  },
  {
    id: 'governance',
    label: 'Đề xuất & Phê duyệt',
    eyebrow: 'CỘNG TÁC HAI CHIỀU',
    title: 'Cả dòng họ cùng góp sức, dữ liệu gốc luôn chuẩn xác',
    summary:
      'Thay vì chỉ một người nhập liệu đơn lẻ, mỗi thành viên liên kết hồ sơ cá nhân, gửi đề xuất chỉnh sửa hoặc phản ánh sai sót kèm nguồn tư liệu để Chủ họ duyệt.',
    bullets: [
      'Hàng chờ phê duyệt tách rõ đề xuất cập nhật hồ sơ và báo cáo sai sót',
      'Đính kèm nguồn tư liệu đối chiếu (gia phả cũ, sắc phong, giấy tờ)',
      'Nhật ký hoạt động ghi nhận đầy đủ ai sửa, ai duyệt và thời điểm thực hiện',
    ],
    cta: 'Xem quy trình duyệt',
    to: '/requests',
    url: 'vietlineage / đề xuất & phê duyệt',
    icon: FileCheck2,
  },
  {
    id: 'website',
    label: 'Website dòng họ',
    eyebrow: 'KHÔNG GIAN CÔNG KHAI',
    title: 'Mỗi dòng họ một website riêng với 6 mẫu giao diện di sản',
    summary:
      'Khởi tạo trang giới thiệu dòng họ trong vài phút, đăng bài viết phả ký, chọn mẫu giao diện truyền thống hoặc hiện đại và quyết định chính xác ai được phép xem.',
    bullets: [
      '3 chế độ hiển thị: Nội bộ dòng họ, Bảo vệ bằng mã truy cập, hoặc Công khai',
      '6 mẫu giao diện từ Cổ trang sơn son, Rồng mây tới Xanh thanh nhã tối giản',
      'Tự động rà soát và xác nhận phạm vi công bố trước khi xuất bản ra ngoài',
    ],
    cta: 'Khám phá trang dòng họ',
    to: '/website',
    url: 'vietlineage / families / dong-ho-cua-ban',
    icon: Palette,
  },
  {
    id: 'events',
    label: 'Lịch giỗ & Công đức',
    eyebrow: 'GẮN KẾT HỌ HÀNG',
    title: 'Theo dõi ngày giỗ âm lịch, họp họ và thu chi minh bạch',
    summary:
      'Lưu lịch giỗ tổ, lễ khuyến học, họp họ cuối năm; quản lý danh sách tham dự, địa điểm từ đường và hạch toán thu – chi công đức rõ ràng từng khoản.',
    bullets: [
      'Lịch tháng trực quan kết hợp danh sách sự kiện sắp tới kèm đếm ngược',
      'Hỗ trợ quy đổi ngày giỗ âm lịch và lưu vị trí địa điểm từ đường',
      'Theo dõi khoản đóng góp công đức và chứng từ thu chi sự kiện minh bạch',
    ],
    cta: 'Xem lịch sự kiện',
    to: '/events',
    url: 'vietlineage / sự kiện & lịch giỗ',
    icon: CalendarDays,
  },
  {
    id: 'privacy',
    label: 'Mã truy cập & Chia sẻ',
    eyebrow: 'AN TOÀN DỮ LIỆU',
    title: 'Chia sẻ có kiểm soát với mã truy cập và đồng thuận hồ sơ',
    summary:
      'Cấp mã truy cập cho khách bên ngoài theo thời hạn và giới hạn lượt dùng, thu hồi ngay lập tức khi cần, và chia sẻ thẻ hồ sơ công khai kèm mã QR có kiểm soát.',
    bullets: [
      'Mã truy cập 43 ký tự chỉ hiển thị một lần, hết phiên đọc sau 15 phút',
      'Thu hồi mã ngay lập tức hoặc tự vô hiệu khi đổi phạm vi hiển thị trang',
      'Chia sẻ hồ sơ thành viên có bước xác nhận đồng thuận đối với người còn sống',
    ],
    cta: 'Tìm hiểu quyền riêng tư',
    to: '/legal/privacy',
    url: 'vietlineage / bảo mật & chia sẻ',
    icon: KeyRound,
  },
  {
    id: 'ai',
    label: 'Phục hồi ảnh AI',
    eyebrow: 'BẢO TỒN TƯ LIỆU',
    title: 'Làm rõ ảnh gia đình cũ và lưu kho di sản số bền vững',
    summary:
      'Sắp xếp album ảnh nghi lễ, sắc phong, giấy tờ cổ theo từng sự kiện và thành viên; ứng dụng AI phục hồi ảnh mờ nhòe trong khi vẫn giữ nguyên bản gốc.',
    bullets: [
      'Lưu song song bản ảnh gốc và bản phục chế để đối chiếu trước – sau',
      'Gắn trực tiếp ảnh tư liệu vào từng hồ sơ thành viên trong gia phả',
      'Kiểm soát phạm vi hiển thị từng album và tư liệu theo vai trò trong họ',
    ],
    cta: 'Mở phục hồi ảnh',
    to: '/restoration',
    url: 'vietlineage / thư viện & phục hồi ảnh AI',
    icon: Sparkles,
  },
];

function ShowcaseVisual({ active }: { active: ShowcaseId }) {
  if (active === 'tree')
    return (
      <div className="home-stage-scene home-stage-tree" aria-hidden="true">
        <div className="home-stage-toolbar">
          <span className="home-stage-pill is-green">4 đời · 23 thành viên</span>
          <span className="home-stage-pill">Tìm thành viên…</span>
          <span className="home-stage-pill is-gold">Xuất ảnh / PDF</span>
        </div>
        <div className="home-stage-mini-tree">
          <div className="home-stage-gen is-parents">
            <div className="home-stage-node is-root">
              <small>Đời 1</small>
              <strong>Cụ Trần Văn Đức</strong>
              <span>1950 – 2020</span>
            </div>
            <span className="home-stage-link" />
            <div className="home-stage-node">
              <small>Phu nhân</small>
              <strong>Cụ Lê Thị Mai</strong>
              <span>1952 – 2022</span>
            </div>
          </div>
          <div className="home-stage-branch-line" />
          <div className="home-stage-gen is-children">
            <div className="home-stage-node">
              <small>Đời 2</small>
              <strong>Trần Văn Hùng</strong>
              <span>Sinh 1974</span>
            </div>
            <div className="home-stage-node is-selected">
              <small>Đời 2 · Đang chọn</small>
              <strong>Trần Văn Bình</strong>
              <span>Sinh 1978</span>
            </div>
            <div className="home-stage-node">
              <small>Đời 2</small>
              <strong>Trần Thị Hoa</strong>
              <span>Sinh 1982</span>
            </div>
          </div>
        </div>
      </div>
    );
  if (active === 'governance')
    return (
      <div className="home-stage-scene home-stage-gov" aria-hidden="true">
        <div className="home-stage-card">
          <div className="home-stage-card-head">
            <span className="home-stage-pill is-gold">Chờ Chủ họ duyệt</span>
            <small>Đề xuất bổ sung tiểu sử</small>
          </div>
          <strong>Bổ sung quê quán &amp; ngày giỗ cụ Trần Văn Đức</strong>
          <p>Đính kèm: Bản chụp gia phả chữ Nôm (1968) · Người gửi: Trần Minh Khôi</p>
          <div className="home-stage-actions">
            <span className="home-stage-btn is-primary">Phê duyệt cập nhật</span>
            <span className="home-stage-btn">Yêu cầu bổ sung</span>
          </div>
        </div>
        <div className="home-stage-audit">
          <span>
            <Check size={14} />
            Nhật ký kiểm toán lưu vết thời gian &amp; người phê duyệt
          </span>
          <span>
            <Check size={14} />
            Không ghi đè trực tiếp dữ liệu gốc khi chưa đối chiếu
          </span>
        </div>
      </div>
    );
  if (active === 'website')
    return (
      <div className="home-stage-scene home-stage-web" aria-hidden="true">
        <div className="home-stage-web-banner">
          <img src="/assets/website-themes/co-trang/mai-dinh.webp" alt="" />
          <small>TRANG DÒNG HỌ · CỔ TRANG SƠN SON</small>
          <strong>Dòng họ Lê — Uống nước nhớ nguồn</strong>
          <div className="home-stage-web-pills">
            <span className="is-active">Trang chủ</span>
            <span>Bài viết</span>
            <span>Đăng nhập thành viên</span>
          </div>
        </div>
        <div className="home-stage-web-meta">
          <span>6 mẫu giao diện di sản</span>
          <span>Tràn màn hình &amp; chuẩn di động</span>
          <span>Kiểm soát phạm vi đọc</span>
        </div>
      </div>
    );
  if (active === 'events')
    return (
      <div className="home-stage-scene home-stage-events" aria-hidden="true">
        <div className="home-stage-event-card">
          <div className="home-stage-datebox">
            <small>ÂM LỊCH</small>
            <strong>15/08</strong>
          </div>
          <div>
            <span className="home-stage-pill is-gold">Ngày giỗ · Sắp tới</span>
            <strong>Lễ giỗ cụ tổ dòng họ</strong>
            <p>Từ đường dòng họ · 08:00 – 11:30 · Đã xác nhận 34 người</p>
          </div>
        </div>
        <div className="home-stage-finance-row">
          <div>
            <small>Quỹ công đức sự kiện</small>
            <strong>Minh bạch từng khoản thu – chi</strong>
          </div>
          <span className="home-stage-pill is-green">Có chứng từ</span>
        </div>
      </div>
    );
  if (active === 'privacy')
    return (
      <div className="home-stage-scene home-stage-privacy" aria-hidden="true">
        <div className="home-stage-card">
          <div className="home-stage-card-head">
            <span className="home-stage-pill is-green">Mã truy cập có kiểm soát</span>
            <small>Hiệu lực 7 ngày · Tối đa 20 lượt</small>
          </div>
          <code className="home-stage-code">Hq7v-R2mXw9TzL4pN8sJd6fHb3yGc5aEu1oWi_PlQrS</code>
          <p>Mỗi lượt nhập mã mở quyền đọc trong 15 phút; có thể thu hồi tức thì bất cứ lúc nào.</p>
        </div>
        <div className="home-stage-audit">
          <span>
            <ShieldCheck size={14} />
            Chia sẻ thẻ hồ sơ cá nhân yêu cầu xác nhận đồng thuận
          </span>
          <span>
            <Clock size={14} />
            Tự ẩn bài viết cũ khi thay đổi đối tượng xem trang
          </span>
        </div>
      </div>
    );
  return (
    <div className="home-stage-scene home-stage-ai" aria-hidden="true">
      <div className="home-stage-ai-cards">
        <figure className="home-stage-ai-shot is-old">
          <img src="/assets/ceremony-01.jpg" alt="" />
          <figcaption>Ảnh tư liệu gốc</figcaption>
        </figure>
        <figure className="home-stage-ai-shot">
          <img src="/assets/ceremony-01.jpg" alt="" />
          <figcaption>Bản phục chế rõ nét</figcaption>
        </figure>
      </div>
      <div className="home-stage-audit">
        <span>
          <Sparkles size={14} />
          Giữ nguyên tệp ảnh gốc trong Kho di sản dòng họ
        </span>
      </div>
    </div>
  );
}

export function HomeWhyDigitize() {
  return (
    <section className="home-why home-container" aria-labelledby="home-why-title">
      <div className="home-section-heading" data-reveal="">
        <p className="home-section-kicker">VÌ SAO NÊN SỐ HÓA GIA PHẢ?</p>
        <h2 id="home-why-title">Gia phả giấy phai mờ theo năm tháng</h2>
        <p>
          Số hóa đúng cách giúp lưu giữ nguyên vẹn ký ức tổ tiên, để mọi thế hệ con cháu đều dễ dàng
          tìm hiểu nguồn cội trong không gian trang trọng và bảo mật.
        </p>
      </div>
      <div className="home-why-grid">
        {whyItems.map((item, index) => {
          const Icon = item.icon;
          return (
            <article
              className="home-why-card"
              key={item.title}
              data-reveal=""
              data-reveal-delay={String(index * 60)}
              data-spotlight=""
            >
              <span className="home-why-icon" aria-hidden="true">
                <Icon size={22} />
              </span>
              <h3>{item.title}</h3>
              <p>{item.text}</p>
            </article>
          );
        })}
      </div>
    </section>
  );
}

export function HomeFeatureExplorer() {
  const [activeId, setActiveId] = useState<ShowcaseId>('tree');
  const [switched, setSwitched] = useState(false);
  const tabGlide = useGlide<HTMLDivElement>(activeId);
  const current = showcaseTabs.find((tab) => tab.id === activeId) ?? showcaseTabs[0]!;
  return (
    <div className="home-explorer" data-reveal="">
      <div className="home-explorer-head">
        <p className="home-section-kicker">TRẢI NGHIỆM TRỌN BỘ NGHIỆP VỤ</p>
        <h3>Khám phá chi tiết từng công cụ trong VietLineage</h3>
        <p>Chọn từng tính năng bên dưới để xem cách VietLineage đồng hành cùng dòng họ của bạn.</p>
      </div>
      <div className="home-explorer-body">
        <div
          ref={tabGlide.ref}
          className="home-explorer-tabs"
          role="tablist"
          aria-label="Danh mục tính năng chi tiết"
        >
          {showcaseTabs.map((tab) => {
            const Icon = tab.icon;
            const selected = tab.id === activeId;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`home-showcase-tab-${tab.id}`}
                aria-selected={selected}
                aria-controls={`home-showcase-panel-${tab.id}`}
                className={selected ? 'home-explorer-tab is-active' : 'home-explorer-tab'}
                onClick={() => {
                  if (tab.id !== activeId) {
                    setSwitched(true);
                    setActiveId(tab.id);
                  }
                }}
              >
                <Icon size={17} aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
          {tabGlide.pill}
        </div>
        <div
          key={current.id}
          className={switched ? 'home-explorer-panel is-animated' : 'home-explorer-panel'}
          role="tabpanel"
          id={`home-showcase-panel-${current.id}`}
          aria-labelledby={`home-showcase-tab-${current.id}`}
        >
          <div className="home-stage-frame">
            <div className="home-stage-chrome" aria-hidden="true">
              <i />
              <i />
              <i />
              <span>{current.url}</span>
            </div>
            <ShowcaseVisual active={current.id} />
          </div>
          <div className="home-explorer-copy">
            <span>{current.eyebrow}</span>
            <h4>{current.title}</h4>
            <p>{current.summary}</p>
            <ul>
              {current.bullets.map((bullet) => (
                <li key={bullet}>
                  <Check size={15} aria-hidden="true" />
                  <span>{bullet}</span>
                </li>
              ))}
            </ul>
            <Link className="home-explorer-link" to={current.to}>
              {current.cta}
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

type ThemeCard = {
  code: string;
  name: string;
  tag: string;
  summary: string;
  look: 'co-trang' | 'rong-may' | 'rong-phuong' | 'heritage' | 'garden' | 'default';
  swatches: [string, string, string];
  motif?: string;
};

const clanThemes: ThemeCard[] = [
  {
    code: 'CO_TRANG',
    name: 'Cổ trang sơn son',
    tag: 'Ấn tượng · Mái đình & Song long',
    summary:
      'Nền sơn mài trầm ấm, mái đình cong cổ kính, chữ nhũ vàng sang trọng dành cho dòng họ chuộng vẻ trang nghiêm truyền thống.',
    look: 'co-trang',
    swatches: ['#2a0a10', '#8c1e22', '#f2c46d'],
    motif: '/assets/website-themes/co-trang/mai-dinh.webp',
  },
  {
    code: 'RONG_MAY',
    name: 'Rồng mây rực rỡ',
    tag: 'Lễ hội · Cuốn thư đỏ',
    summary:
      'Giấy gấm kem cổ điển, cuốn thư đỏ thắm cùng song long chầu nguyệt nổi bật cho dịp lễ giỗ tổ và ngày hội dòng họ.',
    look: 'rong-may',
    swatches: ['#fbf1d9', '#c8161d', '#f0c04a'],
    motif: '/assets/website-themes/rong-may/rong-xanh.webp',
  },
  {
    code: 'RONG_PHUONG',
    name: 'Rồng phượng',
    tag: 'Trang trọng · Sơn son thếp vàng',
    summary:
      'Sắc đỏ son truyền thống kết hợp đường hồi văn vàng kim, tôn vinh gia phong và lịch sử lâu đời của dòng tộc.',
    look: 'rong-phuong',
    swatches: ['#f6ebd3', '#8e1b1b', '#d9a441'],
    motif: '/assets/website-themes/rong-phuong/rong.webp',
  },
  {
    code: 'HERITAGE',
    name: 'Truyền thống',
    tag: 'Cổ điển · Xanh rừng – Vàng kim',
    summary:
      'Bố cục từ đường trang nhã, phối xanh rừng sâu với vàng kim dịu mắt, dễ đọc trên mọi màn hình cho cả người lớn tuổi.',
    look: 'heritage',
    swatches: ['#f5f0e6', '#012d1d', '#c6922e'],
    motif: '/assets/stitch-hero-temple.jpg',
  },
  {
    code: 'GARDEN',
    name: 'Xanh thanh nhã',
    tag: 'Hiện đại · Tươi sáng',
    summary:
      'Phong cách biên tập nhẹ nhàng với nền xanh ngọc dịu, thanh điều hướng bo tròn thanh thoát phù hợp dòng họ trẻ trung.',
    look: 'garden',
    swatches: ['#eef7f1', '#1f5c41', '#8cc49e'],
    motif: '/assets/ceremony-02.jpg',
  },
  {
    code: 'DEFAULT',
    name: 'Mặc định tinh gọn',
    tag: 'Tối giản · Sáng rõ',
    summary:
      'Thiết kế biên tập tối giản, tập trung tối đa vào lời giới thiệu, câu chuyện dòng họ và các bài viết phả ký.',
    look: 'default',
    swatches: ['#ffffff', '#012d1d', '#9a6a2f'],
    motif: '/assets/stitch-login-house.jpg',
  },
];

export function HomeThemesShowcase({ startPath }: { startPath: string }) {
  const [selectedCode, setSelectedCode] = useState<string>('CO_TRANG');
  const [switched, setSwitched] = useState(false);
  const active = clanThemes.find((item) => item.code === selectedCode) ?? clanThemes[0]!;
  return (
    <section
      className="home-themes home-container"
      id="clan-themes"
      tabIndex={-1}
      aria-labelledby="home-themes-title"
    >
      <div className="home-section-heading" data-reveal="">
        <p className="home-section-kicker">MỖI DÒNG HỌ MỘT WEBSITE RIÊNG</p>
        <h2 id="home-themes-title">6 mẫu giao diện website dòng họ</h2>
        <p>
          Đổi diện mạo trang dòng họ chỉ bằng một lần bấm chọn — từ sơn son thếp vàng cổ kính đến
          phong cách biên tập hiện đại, hiển thị đẹp trên cả máy tính lẫn điện thoại.
        </p>
      </div>
      <div className="home-themes-stage" data-reveal="">
        <div
          key={active.code}
          className={`home-theme-preview is-${active.look}${switched ? ' is-switching' : ''}`}
        >
          <div className="home-theme-preview-bar" aria-hidden="true">
            <span className="home-theme-dots">
              <i />
              <i />
              <i />
            </span>
            <span className="home-theme-url">vietlineage.vn/families/dong-ho-cua-ban</span>
            <span className="home-theme-code-pill">{active.name}</span>
          </div>
          <div className="home-theme-preview-hero">
            {active.look === 'co-trang' && (
              <img
                className="home-theme-roof"
                src="/assets/website-themes/co-trang/mai-dinh.webp"
                alt=""
              />
            )}
            {(active.look === 'rong-may' || active.look === 'rong-phuong') && active.motif && (
              <img className="home-theme-emblem" src={active.motif} alt="" />
            )}
            <small>TRANG DÒNG HỌ CHÍNH THỨC</small>
            <h3>Dòng họ Việt — Uống nước nhớ nguồn</h3>
            <div className="home-theme-preview-nav" aria-hidden="true">
              <span className="is-current">Trang chủ</span>
              <span>Bài viết</span>
              <span>Đăng nhập thành viên</span>
            </div>
          </div>
          <div className="home-theme-preview-body">
            <img
              src={
                active.look === 'garden'
                  ? '/assets/ceremony-02.jpg'
                  : active.look === 'default'
                    ? '/assets/stitch-login-house.jpg'
                    : '/assets/stitch-hero-temple.jpg'
              }
              alt={`Minh họa giao diện ${active.name}`}
            />
            <div>
              <strong>Lời nói đầu</strong>
              <p>{active.summary}</p>
              <div className="home-theme-preview-actions">
                <Link className="home-button" to={startPath}>
                  Dùng mẫu này cho dòng họ
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </div>
        <div className="home-themes-grid" role="radiogroup" aria-label="Chọn mẫu giao diện xem thử">
          {clanThemes.map((theme) => {
            const isSelected = theme.code === active.code;
            return (
              <button
                key={theme.code}
                type="button"
                role="radio"
                aria-checked={isSelected}
                data-spotlight=""
                className={isSelected ? 'home-theme-card is-selected' : 'home-theme-card'}
                onClick={() => {
                  if (theme.code !== active.code) {
                    setSwitched(true);
                    setSelectedCode(theme.code);
                  }
                }}
              >
                <span className="home-theme-swatches" aria-hidden="true">
                  {theme.swatches.map((color) => (
                    <i key={color} style={{ backgroundColor: color }} />
                  ))}
                </span>
                <span className="home-theme-card-copy">
                  <strong>{theme.name}</strong>
                  <small>{theme.tag}</small>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function HomeOwnershipMatrix() {
  return (
    <div className="home-ownership" data-reveal="">
      <div className="home-ownership-col" data-spotlight="">
        <p className="home-ownership-kicker">
          <Users size={15} aria-hidden="true" />
          DÒNG HỌ TOÀN QUYỀN LÀM CHỦ
        </p>
        <h3>Quyền quyết định dữ liệu thuộc về Ban quản trị dòng họ</h3>
        <ul>
          <li>
            <Check size={16} aria-hidden="true" />
            Chủ động tạo cây, bổ sung hồ sơ, duyệt đề xuất và phân vai quản lý.
          </li>
          <li>
            <Check size={16} aria-hidden="true" />
            Quyết định trang dòng họ ở chế độ Nội bộ, Mã truy cập hay Công khai.
          </li>
          <li>
            <Check size={16} aria-hidden="true" />
            Thu hồi mã truy cập bất cứ lúc nào và chuyển giao quyền Chủ họ cho đời sau.
          </li>
        </ul>
      </div>
      <div className="home-ownership-col is-platform" data-spotlight="">
        <p className="home-ownership-kicker">
          <Layers size={15} aria-hidden="true" />
          VIETLINEAGE CAM KẾT VẬN HÀNH
        </p>
        <h3>Kiến trúc bảo mật ngay từ tầng nền tảng</h3>
        <ul>
          <li>
            <Check size={16} aria-hidden="true" />
            Mọi thao tác xem và chỉnh sửa đều được xác thực phân quyền chặt chẽ.
          </li>
          <li>
            <Check size={16} aria-hidden="true" />
            Không tự ý công khai dữ liệu thành viên đang sống nếu thiếu xác nhận đồng thuận.
          </li>
          <li>
            <Check size={16} aria-hidden="true" />
            Ghi nhận đầy đủ Nhật ký hoạt động để minh bạch giữa các thế hệ trong họ.
          </li>
        </ul>
      </div>
    </div>
  );
}

const faqItems = [
  {
    q: 'Người lớn tuổi trong dòng họ có dễ xem và sử dụng không?',
    a: 'Giao diện VietLineage dùng chữ tiếng Việt rõ ràng, tương phản cao trên nền giấy kem dịu mắt, hỗ trợ phóng to/thu nhỏ phả đồ và bấm trực tiếp vào từng người để đọc tiểu sử mà không cần thao tác phức tạp.',
  },
  {
    q: 'Thông tin cá nhân của người còn sống có bị công khai ra ngoài không?',
    a: 'Không. Toàn bộ hồ sơ gia phả mặc định nằm trong không gian nội bộ dòng họ. Khi cần chia sẻ website dòng họ ra ngoài, Chủ họ có thể chọn chế độ bảo vệ bằng mã truy cập giới hạn thời gian và lượt dùng; việc chia sẻ thẻ hồ sơ người còn sống yêu cầu xác nhận đồng thuận.',
  },
  {
    q: 'Nhiều con cháu cùng bổ sung thông tin có sợ làm sai lệch gia phả gốc không?',
    a: 'Không. Thành viên thông thường không ghi đè trực tiếp dữ liệu gốc mà gửi Đề xuất chỉnh sửa hoặc Báo cáo sai sót kèm nguồn tư liệu. Chỉ Chủ dòng họ hoặc Quản lý được ủy quyền mới có quyền phê duyệt cập nhật vào cây chính thức.',
  },
  {
    q: 'Dòng họ có thể chọn giao diện truyền thống cho website riêng của mình không?',
    a: 'Có. Trong mục Tùy chỉnh trang dòng họ, Chủ họ có thể xem trước trực tiếp và chuyển đổi giữa 6 mẫu giao diện di sản (Cổ trang sơn son, Rồng mây rực rỡ, Rồng phượng, Truyền thống, Xanh thanh nhã, Mặc định) bất cứ lúc nào.',
  },
  {
    q: 'Khi người lập gia phả muốn bàn giao cho thế hệ kế tiếp thì làm sao?',
    a: 'VietLineage hỗ trợ cơ chế chuyển giao quyền Chủ dòng họ trong phần Cài đặt / Quản lý dòng họ, giúp mạch lưu giữ gia phả luôn tiếp nối qua nhiều đời mà không bị gián đoạn.',
  },
] as const;

export function HomeFaq() {
  return (
    <section className="home-faq home-container" aria-labelledby="home-faq-title">
      <div className="home-section-heading" data-reveal="">
        <p className="home-section-kicker">GIẢI ĐÁP THẮC MẮC</p>
        <h2 id="home-faq-title">Câu hỏi thường gặp</h2>
        <p>Những điều các dòng họ thường quan tâm nhất khi bắt đầu số hóa gia phả.</p>
      </div>
      <div className="home-faq-list" data-reveal="">
        {faqItems.map((item, index) => (
          <details key={item.q} className="home-faq-item" open={index === 0}>
            <summary>
              <span>{item.q}</span>
              <ChevronDown size={18} aria-hidden="true" />
            </summary>
            <p>{item.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
