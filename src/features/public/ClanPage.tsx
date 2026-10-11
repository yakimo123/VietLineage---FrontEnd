import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  Copy,
  GitFork,
  Heart,
  Image,
  LockKeyhole,
  MapPin,
  ShieldCheck,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { Avatar, Badge, EmptyState } from '@/shared/ui';
import { readPublicPage } from '@/features/administration/repository';
import { ClanLayout } from './ClanLayout';
import { copyPublicLink, QrImage } from './QrImage';
import { familySlug, publicMemberFixtures } from './public-repository';

const stories = [
  {
    title: 'Tiếp nối truyền thống hiếu học',
    category: 'Khuyến học',
    image: '/assets/ceremony-03.jpg',
    text: 'Những cuốn sách, lời dạy và sự động viên trong gia đình là hành trang của mỗi thế hệ. Hoạt động khuyến học tạo dịp để con cháu gặp gỡ, chia sẻ câu chuyện học tập và tri ân người đi trước.',
  },
  {
    title: 'Gìn giữ những ký ức của từ đường',
    category: 'Bảo tồn di sản',
    image: '/assets/stitch-hero-temple.jpg',
    text: 'Từ đường lưu giữ không chỉ kỷ vật, mà cả những câu chuyện được kể lại qua nhiều thế hệ. Việc ghi chép nguồn tư liệu và đối chiếu thông tin giúp những câu chuyện được tiếp nối chính xác hơn.',
  },
  {
    title: 'Cùng nhau số hóa phả ký gia đình',
    category: 'Kết nối thế hệ',
    image: '/assets/stitch-family-memory.jpg',
    text: 'Những trang phả ký được sắp xếp và số hóa để con cháu ở xa dễ tìm hiểu nguồn cội. Nội dung dành cho người xem công khai được chọn riêng, tách biệt với thông tin cá nhân nội bộ.',
  },
];
const ceremonies = [
  {
    title: 'Lễ giỗ Tổ Nguyễn Đình',
    date: '18/10/2026',
    time: '08:00 – 13:00',
    description: 'Tưởng niệm tổ tiên, gặp gỡ các thế hệ và trao đổi hoạt động dòng họ.',
    image: '/assets/ceremony-01.jpg',
  },
  {
    title: 'Gặp mặt đầu tháng',
    date: '01/10/2026',
    time: '09:00 – 11:00',
    description: 'Tổng hợp thông tin, chuẩn bị các hoạt động kết nối và bảo tồn tư liệu.',
    image: '/assets/ceremony-02.jpg',
  },
  {
    title: 'Ngày hội khuyến học',
    date: '25/10/2026',
    time: '08:30 – 11:30',
    description: 'Giao lưu, chia sẻ kinh nghiệm học tập và tri ân sự đồng hành của gia đình.',
    image: '/assets/ceremony-03.jpg',
  },
];

export function ClanPage() {
  const { familySlug: slug } = useParams();
  const config = useQuery({
    queryKey: ['administration', 'development', 'public'],
    queryFn: readPublicPage,
  });
  const [article, setArticle] = useState<(typeof stories)[number] | null>(null);
  const [event, setEvent] = useState<(typeof ceremonies)[number] | null>(null);
  const [feedback, setFeedback] = useState('');
  const mainRef = useRef<HTMLElement>(null);
  const storyDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (article || event) storyDialog.current?.showModal();
    else storyDialog.current?.close();
  }, [article, event]);
  useEffect(() => {
    if (!config.data || !mainRef.current) return;
    const sections = Array.from(mainRef.current.children).filter(
      (element) => element.tagName === 'SECTION' && !element.classList.contains('clan-hero'),
    );
    const ids = [
      'notice',
      'about',
      'history',
      'committee',
      'events',
      'news',
      'people',
      'tree',
      'heritage',
      'donation',
      'contact',
    ].filter((id) => config.data!.sections.find((section) => section.id === id)?.visible ?? true);
    sections.forEach((element, index) => {
      const order = config.data!.sections.findIndex((section) => section.id === ids[index]);
      (element as HTMLElement).style.order = String(order + 2);
    });
  }, [config.data]);
  if (config.isPending)
    return (
      <ClanLayout>
        <p className="clan-loading" role="status">
          Đang mở trang dòng họ…
        </p>
      </ClanLayout>
    );
  if (config.isError || !config.data)
    return (
      <ClanLayout>
        <EmptyState
          title="Chưa mở được trang dòng họ"
          action={
            <button className="button button-primary" onClick={() => void config.refetch()}>
              Thử lại
            </button>
          }
        />
      </ClanLayout>
    );
  if (slug !== familySlug && slug !== config.data.slug)
    return (
      <ClanLayout>
        <EmptyState
          title="Không tìm thấy trang dòng họ"
          action={
            <Link className="button button-primary" to={`/families/${familySlug}`}>
              Mở dòng họ mẫu
            </Link>
          }
        />
      </ClanLayout>
    );
  const page = config.data;
  const visible = (id: string) =>
    page.sections.find((section) => section.id === id)?.visible ?? true;
  const content = (id: string) => page.sections.find((section) => section.id === id)?.content ?? '';
  const ink = `rgb(154 106 47 / ${page.patternOpacity / 100})`;
  const patterns = {
    none: 'none',
    paper: `radial-gradient(${ink} .65px,transparent .7px)`,
    cloud: `radial-gradient(ellipse at 50% 100%,transparent 55%,${ink} 56%,transparent 58%)`,
    lotus: `radial-gradient(ellipse at 50% 50%,transparent 25%,${ink} 26%,transparent 28%)`,
    drum: `repeating-radial-gradient(circle at center,transparent 0 10px,${ink} 11px 12px,transparent 13px 18px)`,
    dragon: `repeating-linear-gradient(45deg,transparent 0 25px,${ink} 26px 27px,transparent 28px 52px)`,
  };
  const theme = {
    '--clan-primary': page.primaryColor,
    '--clan-accent': page.accentColor,
    '--clan-background': page.backgroundColor,
    '--clan-radius': `${page.radius}px`,
    backgroundImage: patterns[page.pattern],
    backgroundSize:
      page.patternMode === 'cover'
        ? '100% 100%'
        : page.pattern === 'paper'
          ? '5px 5px'
          : '80px 80px',
    backgroundRepeat: page.patternMode === 'cover' ? 'no-repeat' : 'repeat',
    backgroundAttachment: page.fixedBackground ? 'fixed' : 'scroll',
  } as CSSProperties;
  return (
    <ClanLayout page={page}>
      <main
        ref={mainRef}
        className={`clan-page clan-style-${page.style} clan-ornament-${page.ornament} clan-titles-${page.titleStyle}`}
        style={theme}
      >
        <section
          className="clan-hero"
          id="hero"
          style={{
            backgroundImage: `linear-gradient(rgb(1 25 16 / ${page.overlay / 100}),rgb(1 25 16 / ${Math.min(0.85, page.overlay / 100 + 0.2)})),url(${JSON.stringify(page.cover).slice(1, -1)})`,
            backgroundPosition: page.focalPoint,
          }}
        >
          <div className="clan-hero-couplet">Tổ tông công đức thiên niên thịnh</div>
          <div className="clan-hero-inner">
            {page.showHeroLogo && page.logo && (
              <img src={page.logo} alt="Biểu trưng dòng họ" width="84" height="84" />
            )}
            {page.showBadge && <p>KHÔNG GIAN DI SẢN VÀ PHẢ HỆ GIA ĐÌNH</p>}
            <h1>{page.name}</h1>
            <blockquote>“{page.slogan}”</blockquote>
            <div className="inline-actions">
              {visible('history') && (
                <a className="button button-primary" href="#lich-su">
                  <BookOpen size={18} />
                  Khám phá lịch sử dòng họ
                </a>
              )}
              {visible('tree') && (
                <a className="button button-secondary" href="#pha-he">
                  <GitFork size={18} />
                  Xem gia phả công khai
                </a>
              )}
            </div>
          </div>
          <div className="clan-hero-couplet">Tử tôn hiếu kính vạn đại vinh</div>
        </section>
        <div className="clan-stat-strip">
          <div>
            <strong>9</strong>
            <span>Thành viên gia đình mẫu</span>
          </div>
          <div>
            <strong>3</strong>
            <span>Đời truyền thừa</span>
          </div>
          <div>
            <strong>{page.hometown}</strong>
            <span>Quê quán được chia sẻ</span>
          </div>
          <div>
            <strong>{page.foundedYear}</strong>
            <span>Mốc lịch sử minh họa</span>
          </div>
        </div>
        {visible('notice') && (
          <section className="clan-announcement">
            <Badge tone="gold">Thông báo quan trọng</Badge>
            <div>
              <h2>Chào mừng về với cội nguồn</h2>
              <p>{content('notice')}</p>
              <small>
                Bản phát triển sử dụng nội dung và nhân vật hư cấu, không đại diện một dòng họ thật.
              </small>
            </div>
            {visible('events') && (
              <a className="button button-secondary" href="#su-kien">
                Xem lịch sinh hoạt
                <ArrowRight size={16} />
              </a>
            )}
          </section>
        )}
        {visible('about') && (
          <section id="gioi-thieu" className="clan-section clan-about">
            <div>
              <p className="eyebrow">NGUỒN CỘI NGÀN NĂM</p>
              <h2>Giới thiệu & lịch sử dòng họ</h2>
              <blockquote>
                “Cây có cội mới xanh cành nở ngọn,
                <br />
                nước có nguồn mới biển rộng sông sâu.”
              </blockquote>
              <p>{page.description}</p>
              <p>{content('about')}</p>
              <p>
                Gia đình mẫu gồm ba thế hệ, cùng trân trọng truyền thống hiếu học, nếp sống nghĩa
                tình và những câu chuyện bình dị. Mỗi trang phả ký là một cầu nối để con cháu hiểu
                hơn về người đi trước.
              </p>
              <span className="clan-gold-note">✦ Gìn giữ ký ức · Tiếp nối gia phong ✦</span>
            </div>
            <figure>
              <img
                src="/assets/stitch-login-house.jpg"
                alt="Kiến trúc nhà gỗ truyền thống trong sân từ đường"
                loading="lazy"
              />
              <figcaption>Kiến trúc truyền thống · ảnh minh họa di sản</figcaption>
            </figure>
          </section>
        )}
        {visible('history') && (
          <section id="lich-su" className="clan-section clan-history">
            <div className="clan-section-heading">
              <p className="eyebrow">BIÊN NIÊN SỬ</p>
              <h2>Các cột mốc lịch sử tiêu biểu</h2>
              <p>{content('history')}</p>
            </div>
            <div className="clan-history-grid">
              {[
                {
                  year: '1937',
                  title: 'Ký ức từ thế hệ đầu',
                  text: 'Câu chuyện của ông Nguyễn Đình Minh mở đầu phả hệ hư cấu gồm ba thế hệ.',
                },
                {
                  year: '1965',
                  title: 'Nối tiếp nếp nhà',
                  text: 'Thế hệ thứ hai tiếp nối việc ghi chép gia phả và gìn giữ những kỷ vật.',
                },
                {
                  year: '1992',
                  title: 'Kết nối thế hệ trẻ',
                  text: 'Con cháu tìm hiểu phả ký, học hỏi những câu chuyện và truyền thống gia đình.',
                },
                {
                  year: '2026',
                  title: 'Số hóa ký ức gia đình',
                  text: 'Xây dựng không gian lưu giữ tư liệu và bản phả hệ công khai có chọn lọc.',
                },
              ].map((milestone) => (
                <article key={milestone.year}>
                  <span>{milestone.year}</span>
                  <h3>{milestone.title}</h3>
                  <p>{milestone.text}</p>
                </article>
              ))}
            </div>
          </section>
        )}
        {visible('committee') && (
          <section id="ban-lien-lac" className="clan-section">
            <div className="clan-section-heading">
              <p className="eyebrow">GÁNH VÁC VIỆC CHUNG</p>
              <h2>Ban liên lạc nhiệm kỳ 2025 – 2030</h2>
              <p>{content('committee')}</p>
            </div>
            <div className="clan-committee-grid">
              {[
                {
                  name: 'Trần Thị Lan',
                  role: 'Trưởng tộc',
                  note: 'Gìn giữ gia phong và những câu chuyện gia đình.',
                },
                {
                  name: 'Nguyễn Đình Hùng',
                  role: 'Trưởng ban liên lạc',
                  note: 'Kết nối các thế hệ, điều phối sinh hoạt dòng họ.',
                },
                {
                  name: 'Nguyễn Đình Hà',
                  role: 'Thư ký',
                  note: 'Ghi chép phả ký, sắp xếp và đối chiếu nguồn tư liệu.',
                },
                {
                  name: 'Nguyễn Đình Linh',
                  role: 'Ban khuyến học',
                  note: 'Đồng hành cùng thế hệ trẻ và hoạt động hiếu học.',
                },
              ].map((person) => (
                <article className="card" key={person.name}>
                  <Avatar name={person.name} size="lg" />
                  <h3>{person.name}</h3>
                  <Badge tone="gold">{person.role}</Badge>
                  <p>{person.note}</p>
                </article>
              ))}
            </div>
          </section>
        )}
        {visible('events') && (
          <section id="su-kien" className="clan-section clan-tinted">
            <div className="clan-section-heading">
              <p className="eyebrow">LỄ HỘI & SUM HỌP</p>
              <h2>Sự kiện và sinh hoạt dòng họ</h2>
              <p>
                {content('events')} Các lịch bên dưới là lịch mẫu, gồm hoạt động đã diễn ra và sắp
                tới.
              </p>
            </div>
            <div className="clan-event-grid">
              {ceremonies.map((item) => (
                <article className="card" key={item.title}>
                  <img src={item.image} alt={`Ảnh minh họa ${item.title}`} loading="lazy" />
                  <div>
                    <Badge tone="gold">Lịch minh họa</Badge>
                    <h3>{item.title}</h3>
                    <p>
                      <CalendarDays size={16} />
                      {item.date} · {item.time}
                    </p>
                    <p>
                      <MapPin size={16} />
                      Từ đường gia đình mẫu
                    </p>
                    <p>{item.description}</p>
                    <button className="clan-text-button" onClick={() => setEvent(item)}>
                      Xem thông tin
                      <ArrowRight size={17} />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}
        {visible('news') && (
          <section id="tin-tuc" className="clan-section">
            <div className="clan-section-heading">
              <p className="eyebrow">NHỊP SỐNG DÒNG HỌ</p>
              <h2>Tin tức & hoạt động mới nhất</h2>
              <p>{content('news')}</p>
            </div>
            <div className="clan-news-grid">
              {stories.map((story) => (
                <article key={story.title}>
                  <img
                    src={story.image}
                    alt={`Minh họa ${story.category.toLowerCase()}`}
                    loading="lazy"
                  />
                  <Badge tone="gold">{story.category}</Badge>
                  <h3>{story.title}</h3>
                  <p>{story.text.slice(0, 145)}…</p>
                  <button className="clan-text-button" onClick={() => setArticle(story)}>
                    Đọc câu chuyện
                    <ArrowRight size={16} />
                  </button>
                </article>
              ))}
            </div>
          </section>
        )}
        {visible('people') && (
          <section className="clan-section clan-honour">
            <div className="clan-section-heading">
              <p className="eyebrow">TRI ÂN TIỀN NHÂN</p>
              <h2>Những người gìn giữ ký ức</h2>
              <p>{content('people')}</p>
            </div>
            <article>
              <Avatar name="Nguyễn Đình Minh" size="lg" />
              <div>
                <Badge tone="gold">Đời thứ 1 · 1937 – 2021</Badge>
                <h3>Nguyễn Đình Minh</h3>
                <p>
                  Người thầy đặt nền móng cho việc ghi chép phả ký trong gia đình mẫu, trao truyền
                  tình yêu quê nhà và những câu chuyện bình dị.
                </p>
                <Link className="clan-text-button" to="/public/members/vl-minh">
                  Đọc trích lục công khai
                  <ArrowRight size={16} />
                </Link>
              </div>
            </article>
          </section>
        )}
        {visible('tree') && (
          <section id="pha-he" className="clan-section clan-public-tree">
            <div className="clan-section-heading">
              <p className="eyebrow">SƠ ĐỒ TRUYỀN THỪA</p>
              <h2>Gia phả công khai</h2>
              <p>{content('tree')}</p>
            </div>
            <div className="clan-tree-level">
              <Link to="/public/members/vl-minh">
                <Avatar name="Nguyễn Đình Minh" />
                <strong>Nguyễn Đình Minh</strong>
                <small>Đời 1 · 1937 – 2021</small>
              </Link>
              <Link to="/public/members/vl-lan">
                <Avatar name="Trần Thị Lan" />
                <strong>Trần Thị Lan</strong>
                <small>Đời thứ 1 · Hôn phối</small>
              </Link>
            </div>
            <div className="clan-tree-connector" />
            <div className="clan-tree-level">
              <Link to="/public/members/vl-hung">
                <strong>Nguyễn Đình Hùng</strong>
                <small>Đời thứ 2</small>
              </Link>
              <Link to="/public/members/vl-ha">
                <strong>Nguyễn Đình Hà</strong>
                <small>Đời thứ 2</small>
              </Link>
            </div>
            <div className="clan-tree-connector" />
            <div className="clan-tree-level">
              <Link to="/public/members/vl-an">
                <strong>Nguyễn Đình An</strong>
                <small>Đời thứ 3 · trích lục đã chọn</small>
              </Link>
            </div>
            <p className="clan-tree-privacy">
              <LockKeyhole size={18} />
              Thông tin người còn sống đã được giới hạn. Các hồ sơ khác không tự xuất hiện trong sơ
              đồ công khai.
            </p>
            <Link className="button button-primary" to={`/families/${page.slug}/join`}>
              Gửi yêu cầu để kết nối gia phả
              <ArrowRight size={17} />
            </Link>
          </section>
        )}
        {visible('heritage') && (
          <section id="thu-vien" className="clan-section">
            <div className="clan-section-heading">
              <p className="eyebrow">KÝ ỨC THỜI GIAN</p>
              <h2>Thư viện di sản & hình ảnh</h2>
              <p>{content('heritage')}</p>
            </div>
            <div className="clan-heritage-grid">
              {[
                {
                  image: '/assets/stitch-hero-temple.jpg',
                  caption: 'Kiến trúc từ đường truyền thống',
                },
                { image: '/assets/ceremony-01.jpg', caption: 'Khoảnh khắc nghi lễ tưởng niệm' },
                { image: '/assets/ceremony-02.jpg', caption: 'Gìn giữ nếp nhà qua các thế hệ' },
                { image: '/assets/ceremony-03.jpg', caption: 'Không khí ngày hội sum họp' },
              ].map((item) => (
                <button
                  key={item.image}
                  onClick={() =>
                    setArticle({
                      title: item.caption,
                      category: 'Ảnh di sản',
                      image: item.image,
                      text: 'Ảnh minh họa được chọn cho trang dòng họ công khai. Không phải ảnh cá nhân của thành viên nhóm phát triển.',
                    })
                  }
                >
                  <img src={item.image} alt={item.caption} loading="lazy" />
                  <span>
                    <Image size={16} />
                    {item.caption}
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}
        {visible('donation') && (
          <section className="clan-section clan-contributions">
            <div className="clan-section-heading">
              <p className="eyebrow">TRI ÂN CÔNG ĐỨC</p>
              <h2>Tấm lòng hướng về cội nguồn</h2>
              <p>{content('donation')}</p>
            </div>
            <div className="clan-ledger-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Tập thể / Gia đình</th>
                    <th>Mục đích đóng góp</th>
                    <th>Thời gian</th>
                    <th>Ghi nhận</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    {
                      group: 'Con cháu sinh sống tại miền Trung',
                      purpose: 'Sắp xếp, bảo quản kho ảnh gia đình',
                      date: '09/2026',
                    },
                    {
                      group: 'Nhóm thế hệ trẻ',
                      purpose: 'Hỗ trợ số hóa phả ký và tư liệu',
                      date: '10/2026',
                    },
                    {
                      group: 'Các gia đình đồng hành',
                      purpose: 'Đóng góp sách cho hoạt động khuyến học',
                      date: '11/2026',
                    },
                  ].map((row) => (
                    <tr key={row.group}>
                      <td>{row.group}</td>
                      <td>{row.purpose}</td>
                      <td>{row.date}</td>
                      <td>
                        <Check size={14} />
                        Minh họa
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="clan-gold-note">
              ✦ Sổ ghi nhận minh họa. Trang công khai không xử lý giao dịch tiền hoặc xác nhận công
              đức thực tế.
            </p>
          </section>
        )}
        {visible('contact') && (
          <section id="lien-he" className="clan-section clan-contact">
            <div>
              <p className="eyebrow">KẾT NỐI HUYẾT THỐNG</p>
              <h2>Liên hệ & tham gia dòng họ</h2>
              <p>{content('contact')}</p>
              <p>
                Con cháu mong muốn tìm hiểu nguồn cội có thể gửi thông tin quan hệ gia đình để Ban
                liên lạc đối chiếu.
              </p>
              <ul>
                <li>
                  <MapPin size={19} />
                  <span>
                    Quê quán được chia sẻ: <strong>{page.hometown}</strong>
                  </span>
                </li>
                <li>
                  <ShieldCheck size={19} />
                  <span>Không hiển thị thông tin liên hệ cá nhân trong môi trường công khai.</span>
                </li>
                <li>
                  <Heart size={19} />
                  <span>
                    Tôn trọng sự chính xác của gia phả và quyền riêng tư của từng thành viên.
                  </span>
                </li>
              </ul>
              <Link className="button button-primary" to={`/families/${page.slug}/join`}>
                Gửi yêu cầu tham gia
                <ArrowRight size={17} />
              </Link>
            </div>
            <aside>
              <h3>Mã QR trang dòng họ</h3>
              <QrImage
                value={`${window.location.origin}/families/${page.slug}`}
                label={`Mã QR trang ${page.name}`}
              />
              <p>Quét hoặc sao chép để mở trang dòng họ công khai.</p>
              <button
                className="button button-secondary"
                onClick={() => {
                  void copyPublicLink(`${window.location.origin}/families/${page.slug}`)
                    .then(() => setFeedback('Đã sao chép liên kết trang dòng họ.'))
                    .catch((error: unknown) =>
                      setFeedback(error instanceof Error ? error.message : 'Chưa sao chép được.'),
                    );
                }}
              >
                <Copy size={16} />
                Sao chép liên kết
              </button>
              {feedback && <p role="status">{feedback}</p>}
            </aside>
          </section>
        )}
        <p className="clan-projection-summary">
          {publicMemberFixtures.length} trích lục hư cấu được chọn công khai · Không sử dụng trực
          tiếp dữ liệu riêng tư của thành viên.
        </p>
      </main>
      <dialog
        ref={storyDialog}
        className="clan-story-modal card"
        aria-labelledby="clan-story-title"
        onCancel={() => {
          setArticle(null);
          setEvent(null);
        }}
        onClick={(click) => {
          if (click.target === click.currentTarget) {
            setArticle(null);
            setEvent(null);
          }
        }}
      >
        <button
          className="button button-secondary"
          onClick={() => {
            setArticle(null);
            setEvent(null);
          }}
          autoFocus
        >
          Đóng
        </button>
        {(article || event) && (
          <>
            <img src={(article ?? event)?.image} alt="Ảnh minh họa nội dung công khai" />
            <p className="eyebrow">{article?.category ?? 'SỰ KIỆN MẪU'}</p>
            <h2 id="clan-story-title">{article?.title ?? event?.title}</h2>
            {event && (
              <p>
                <CalendarDays size={17} />
                {event.date} · {event.time}
              </p>
            )}
            <p>{article?.text ?? event?.description}</p>
            <p className="muted">Nội dung hư cấu phục vụ phát triển FE.</p>
            {event && (
              <Link className="button button-primary" to={`/families/${page.slug}/join`}>
                Kết nối để đăng ký sinh hoạt
                <ArrowRight size={16} />
              </Link>
            )}
          </>
        )}
      </dialog>
    </ClanLayout>
  );
}
