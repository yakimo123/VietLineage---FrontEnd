/**
 * PUBLIC FICTIONAL LOCAL DEMO DATA ONLY. Never run against production or a shared database.
 * Requires the separately owned loopback H2 backend (127.0.0.1:18081) and the loopback test
 * SMTP mailbox (127.0.0.1:18082). Everything is created through the real API as the verified
 * owner account; no SQL, no secrets, no token logging. Re-running preserves existing data.
 *
 * Creates "Dòng họ Lê Đình — không gian trình diễn": a four-generation tree, locations,
 * published events with a reminder rule, a private website with posts, a fund/campaign draft
 * and a second fictional member account that joins through a real invitation.
 */
const apiOrigin = 'http://127.0.0.1:18081';
const mailboxOrigin = 'http://127.0.0.1:18082';
const password = 'TestVietLineage2026!';
const owner = 'fe-preview-owner@example.test';
const member = 'fe-preview-member@example.test';
const code = 'HO-LE-DINH';

if (
  process.env.VIETLINEAGE_LOCAL_PREVIEW_SEED !== 'true' ||
  new URL(apiOrigin).origin !== 'http://127.0.0.1:18081' ||
  new URL(mailboxOrigin).origin !== 'http://127.0.0.1:18082'
)
  throw new Error('Explicit opt-in and the owned loopback H2/test-SMTP ports are required.');

async function raw(path, method = 'GET', body, token, headers = {}) {
  if (!path.startsWith('/') || path.startsWith('//') || /[\\#\r\n]/.test(path))
    throw new Error('Refusing an unsafe local fixture path.');
  return fetch(`${apiOrigin}/api/v1${path}`, {
    method,
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
    headers: {
      Accept: 'application/json',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
async function data(path, method, body, token, headers) {
  const response = await raw(path, method, body, token, headers);
  if (!response.ok) {
    let errorCode = '';
    try {
      errorCode = (await response.json()).errorCode ?? '';
    } catch {
      // empty or non-JSON body
    }
    const error = new Error(`${method ?? 'GET'} ${path} → ${response.status} ${errorCode}`.trim());
    error.status = response.status;
    error.errorCode = errorCode;
    throw error;
  }
  if (response.status === 204) return undefined;
  return (await response.json()).data;
}
async function otpFor(email, after) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const response = await fetch(`${mailboxOrigin}/otp?email=${encodeURIComponent(email)}`, {
      redirect: 'error',
      signal: AbortSignal.timeout(5_000),
    });
    if (response.ok) {
      const message = await response.json();
      if (/^\d{6}$/.test(message.otp ?? '') && message.receivedAt !== after) return message.otp;
    } else if (response.status !== 404)
      throw new Error(`Test mailbox failed (${response.status}).`);
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error('The local test mailbox did not receive a verification OTP.');
}
async function account(email, fullName) {
  const registration = await raw('/auth/register', 'POST', { fullName, email, password });
  if (![201, 409].includes(registration.status))
    throw new Error(`Fixture registration failed (${registration.status}).`);
  let login = await raw('/auth/login', 'POST', { email, password });
  if (login.status === 403) {
    if (registration.status === 409) await raw('/auth/resend-verification-otp', 'POST', { email });
    const otp = await otpFor(email);
    await data('/auth/verify-email', 'POST', { email, otp });
    login = await raw('/auth/login', 'POST', { email, password });
  }
  if (!login.ok) throw new Error(`Fixture login failed (${login.status}); data preserved.`);
  return (await login.json()).data;
}
const year = (value) => ({ calendar: 'SOLAR', precision: 'YEAR', qualifier: 'EXACT', year: value });
const day = (y, m, d) => ({
  calendar: 'SOLAR',
  precision: 'DAY',
  qualifier: 'EXACT',
  year: y,
  month: m,
  day: d,
});
/** Server wall clock (Asia/Ho_Chi_Minh), days from now, at a fixed local hour. */
function vietnamDay(daysFromNow, hour) {
  const instant = new Date(Date.now() + daysFromNow * 86_400_000);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .formatToParts(instant)
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${String(hour).padStart(2, '0')}:00:00`;
}

async function main() {
  const ownerSession = await account(owner, 'Lê Đình Quang (quản trị thử)');
  const token = ownerSession.accessToken;
  const steps = [];
  const step = async (label, operation) => {
    try {
      const result = await operation();
      steps.push({ step: label, result: 'ok' });
      return result;
    } catch (error) {
      steps.push({ step: label, result: error.errorCode || `HTTP ${error.status ?? '?'}` });
      return undefined;
    }
  };
  const catalogue = [];
  for (let page = 0; page < 50; page += 1) {
    const value = await data(`/clans?page=${page}&size=100`, 'GET', undefined, token);
    catalogue.push(...value.content);
    if (value.last) break;
  }
  if (catalogue.some((clan) => clan.code === code)) {
    console.log(JSON.stringify({ demoClan: code, existingDataPreserved: true }, null, 2));
    return;
  }
  const clan = await data(
    '/clans',
    'POST',
    {
      code,
      name: 'Dòng họ Lê Đình — không gian trình diễn',
      description:
        'Dòng họ hư cấu để trình diễn VietLineage: bốn đời, nhiều nhánh, sự kiện, trang dòng họ và quỹ đóng góp.',
    },
    token,
  );
  const tree = await data(
    '/family-trees',
    'POST',
    {
      clanId: clan.id,
      name: 'Gia phả họ Lê Đình — chi trưởng',
      description: 'Bốn đời từ cụ Lê Đình Thuận, gồm các nhánh con trai, con gái và dâu rể.',
    },
    token,
  );
  const person = (fullName, gender, born, extra = {}) =>
    data(
      '/family-members',
      'POST',
      {
        familyTreeId: tree.id,
        fullName,
        gender,
        birthDate: typeof born === 'number' ? year(born) : born,
        lifeStatus: 'ALIVE',
        visibility: 'MEMBERS_ONLY',
        ...extra,
      },
      token,
    );
  const deceased = (death) => ({ lifeStatus: 'DECEASED', deathDate: death });
  const relate = (from, to, relationshipType, extra = {}) =>
    data(
      `/family-trees/${tree.id}/relationships`,
      'POST',
      {
        fromMemberId: from.id,
        toMemberId: to.id,
        relationshipType,
        sourceNote: 'Tư liệu hư cấu phục vụ trình diễn, không phải gia phả thật.',
        ...extra,
      },
      token,
    );
  const marry = (husband, wife, from) =>
    relate(husband, wife, 'SPOUSE', { partnershipState: 'ACTIVE', validFrom: year(from) });
  // V6-14: a biological child names the other parent in the same call (BE cc80755+); the two
  // must already be partners, and the server records the mother's link itself. A second call for
  // her would be refused.
  const child = (father, mother, kid) =>
    relate(father, kid, 'PARENT_CHILD', {
      parentageKind: 'BIOLOGICAL',
      parentRole: 'FATHER',
      otherParentId: mother.id,
    });
  // Đời 1
  const lunarAnniversary = (dayOfMonth, month, rawText) => ({
    calendar: 'LUNAR',
    precision: 'DAY',
    qualifier: 'EXACT',
    month,
    day: dayOfMonth,
    leapMonth: false,
    rawText,
  });
  const thuan = await person('Lê Đình Thuận', 'MALE', 1918, {
    ...deceased(day(1989, 3, 12)),
    deathAnniversary: lunarAnniversary(15, 2, 'Rằm tháng Hai âm lịch'),
    hometown: 'Tiên Điền, Hà Tĩnh',
    biography:
      'Hồ sơ hư cấu. Cụ là người lập chi trưởng, dạy chữ Nho trong làng và để lại cuốn gia phả viết tay năm 1962.',
  });
  const hien = await person('Phạm Thị Hiền', 'FEMALE', 1922, {
    ...deceased(year(2001)),
    deathAnniversary: lunarAnniversary(10, 7, 'Mồng mười tháng Bảy âm lịch'),
    hometown: 'Can Lộc, Hà Tĩnh',
  });
  await marry(thuan, hien, 1940);
  // Đời 2
  const hoa = await person('Lê Đình Hòa', 'MALE', 1945, { ...deceased(year(2018)) });
  const hanh = await person('Lê Thị Hạnh', 'FEMALE', 1950);
  const nghia = await person('Lê Đình Nghĩa', 'MALE', 1955, { hometown: 'Hà Nội' });
  for (const kid of [hoa, hanh, nghia]) await child(thuan, hien, kid);
  const mai = await person('Nguyễn Thị Mai', 'FEMALE', 1948);
  const binh = await person('Trần Văn Bình', 'MALE', 1947);
  const thu = await person('Võ Thị Thu', 'FEMALE', 1958);
  await marry(hoa, mai, 1970);
  await marry(binh, hanh, 1975);
  await marry(nghia, thu, 1982);
  // Đời 3
  const minh = await person('Lê Đình Minh', 'MALE', 1972, { hometown: 'Đà Nẵng' });
  const ngoc = await person('Lê Thị Ngọc', 'FEMALE', 1976);
  await child(hoa, mai, minh);
  await child(hoa, mai, ngoc);
  const thanh = await person('Trần Thị Thanh', 'FEMALE', 1978);
  await child(binh, hanh, thanh);
  const khang = await person('Lê Đình Khang', 'MALE', 1985);
  await child(nghia, thu, khang);
  const lanAnh = await person('Đỗ Thị Lan Anh', 'FEMALE', 1975);
  await marry(minh, lanAnh, 2000);
  // Đời 4
  const an = await person('Lê Đình An', 'MALE', day(2003, 5, 20));
  const chau = await person('Lê Thị Bảo Châu', 'FEMALE', day(2007, 9, 2));
  await child(minh, lanAnh, an);
  await child(minh, lanAnh, chau);

  // Địa điểm & sự kiện
  const temple = await step('location: nhà thờ họ', () =>
    data(
      `/clans/${clan.id}/locations`,
      'POST',
      {
        name: 'Nhà thờ họ Lê Đình',
        locationType: 'CLAN_TEMPLE',
        visibility: 'MEMBERS_ONLY',
        address: 'Xóm Đông',
        commune: 'Xã Tiên Điền',
        district: 'Huyện Nghi Xuân',
        province: 'Hà Tĩnh',
        description: 'Địa điểm hư cấu cho trình diễn.',
      },
      token,
    ),
  );
  await step('location: khu mộ tổ', () =>
    data(
      `/clans/${clan.id}/locations`,
      'POST',
      {
        name: 'Khu mộ tổ họ Lê Đình',
        locationType: 'CEMETERY',
        visibility: 'MEMBERS_ONLY',
        province: 'Hà Tĩnh',
      },
      token,
    ),
  );
  const createEvent = (body) => data(`/clans/${clan.id}/events`, 'POST', body, token);
  const publish = (event) =>
    data(
      `/clans/${clan.id}/events/${event.id}/publish`,
      'POST',
      { expectedVersion: event.version },
      token,
    );
  const memorial = await step('event: giỗ cụ', async () => {
    const event = await createEvent({
      name: 'Giỗ cụ Lê Đình Thuận',
      description:
        'Con cháu các chi về nhà thờ họ dâng hương tưởng nhớ cụ tổ chi trưởng. Mỗi gia đình góp một mâm lễ chung.',
      type: 'MEMORIAL',
      startTime: vietnamDay(12, 8),
      endTime: vietnamDay(12, 11),
      relatedMemberId: thuan.id,
      ...(temple ? { locationId: temple.id } : {}),
    });
    return publish(event);
  });
  await step('event: khuyến học', async () =>
    publish(
      await createEvent({
        name: 'Lễ khuyến học họ Lê Đình 2026',
        description: 'Trao học bổng và giấy khen cho con cháu học giỏi trong năm học.',
        type: 'CLAN_ACTIVITY',
        startTime: vietnamDay(26, 14),
        endTime: vietnamDay(26, 17),
        ...(temple ? { locationId: temple.id } : {}),
      }),
    ),
  );
  await step('event: họp họ', async () =>
    publish(
      await createEvent({
        name: 'Họp họ cuối năm',
        description: 'Tổng kết hoạt động, chuẩn bị lễ Tết và cập nhật gia phả các chi.',
        type: 'CLAN_MEETING',
        startTime: vietnamDay(58, 9),
        endTime: vietnamDay(58, 11),
      }),
    ),
  );
  await step('event: bản nháp', () =>
    createEvent({
      name: 'Chuẩn bị Tết — bản nháp',
      description: 'Bản nháp nội bộ của ban liên lạc.',
      type: 'OTHER',
      startTime: vietnamDay(80, 8),
    }),
  );
  if (memorial)
    await step('reminder rule: nhắc trước 30 ngày', () =>
      data(
        `/clans/${clan.id}/events/${memorial.id}/notification-rules`,
        'POST',
        {
          name: 'Nhắc lịch giỗ trước 30 ngày',
          triggerBeforeMinutes: 43200,
          channel: 'IN_APP',
          enabled: true,
          expectedEventVersion: memorial.version,
        },
        token,
      ),
    );

  // Website nội bộ & bài viết
  const site = await step('website: tạo bản nội bộ', () =>
    data(
      `/clans/${clan.id}/website`,
      'POST',
      {
        slug: 'ho-le-dinh-trinh-dien',
        title: 'Họ Lê Đình — Tiên Điền',
        description:
          'Trang nội bộ của dòng họ: lịch sử chi trưởng, tin tức họp họ và những câu chuyện được con cháu lưu giữ.',
      },
      token,
    ),
  );
  if (site) {
    const post = await step('post: thư ngỏ', () =>
      data(
        `/clans/${clan.id}/website/posts`,
        'POST',
        {
          slug: 'thu-ngo-ban-lien-lac',
          title: 'Thư ngỏ của Ban liên lạc họ Lê Đình',
          content:
            'Kính gửi các gia đình trong họ,\n\nBan liên lạc đã số hóa cuốn gia phả viết tay năm 1962 lên VietLineage. Mỗi gia đình có thể xem cây, gửi đề xuất bổ sung và cùng chuẩn bị lễ giỗ tổ.\n\n(Nội dung hư cấu dùng để trình diễn.)',
          excerpt: 'Gia phả họ Lê Đình đã được số hóa — mời các gia đình cùng bổ sung.',
        },
        token,
      ),
    );
    if (post)
      await step('post: công bố nội bộ', () =>
        data(
          `/clans/${clan.id}/website/posts/${post.id}/publish`,
          'POST',
          { version: post.version, acknowledgeAudienceDisclosure: true },
          token,
        ),
      );
    await step('post: bản nháp', () =>
      data(
        `/clans/${clan.id}/website/posts`,
        'POST',
        {
          slug: 'lich-su-chi-truong',
          title: 'Lịch sử chi trưởng họ Lê Đình',
          content: 'Bản nháp đang được các cụ trong họ góp ý trước khi công bố.',
          excerpt: '',
        },
        token,
      ),
    );
  }

  // Quỹ dòng họ (chỉ ghi nhận; không chuyển tiền)
  const fund = await step('fund account: khai báo (chưa xác minh ngân hàng)', () =>
    data(
      `/clans/${clan.id}/fund-accounts`,
      'POST',
      {
        bankSource: 'DEMO-BANK',
        accountNumber: '000-TRINH-DIEN',
        holderName: 'Ban lien lac ho Le Dinh (hu cau)',
        enabled: true,
      },
      token,
    ),
  );
  await step('campaign: quỹ khuyến học', () =>
    data(
      `/clans/${clan.id}/donation-campaigns`,
      'POST',
      {
        name: 'Quỹ khuyến học họ Lê Đình 2026',
        purpose: 'Học bổng cho con cháu học giỏi và hỗ trợ gia đình khó khăn trong họ.',
        cancellationRules: 'Nếu chiến dịch bị hủy, ban liên lạc liên hệ từng người để hoàn lại.',
        supportContact: 'Ban liên lạc họ Lê Đình (thông tin hư cấu)',
        targetAmount: 50000000,
        ...(fund ? { fundAccountId: fund.id, expectedFundAccountVersion: fund.version } : {}),
      },
      token,
      { 'Idempotency-Key': `seed-campaign-${clan.id}` },
    ),
  );

  // Thành viên thứ hai tham gia bằng lời mời thật
  const memberSession = await step('member account: đăng ký + xác minh', () =>
    account(member, 'Lê Thị Ngọc (thành viên thử)'),
  );
  if (memberSession) {
    const invitation = await step('invitation: tạo lời mời', () =>
      data(
        '/invitations',
        'POST',
        { clanId: clan.id, inviterId: ownerSession.user.id, inviteeEmail: member },
        token,
      ),
    );
    if (invitation)
      await step('invitation: thành viên chấp nhận', () =>
        data(
          `/invitations/code/${encodeURIComponent(invitation.inviteCode)}/accept`,
          'POST',
          undefined,
          memberSession.accessToken,
        ),
      );
    if (invitation)
      await step('account link: liên kết hồ sơ Lê Thị Ngọc', () =>
        data(
          `/family-trees/${tree.id}/account-links`,
          'POST',
          { memberId: ngoc.id, targetUserId: memberSession.user.id },
          token,
        ).then((link) =>
          data(
            `/family-trees/${tree.id}/account-links/${link.id}/confirm`,
            'POST',
            { expectedVersion: link.version },
            memberSession.accessToken,
          ),
        ),
      );
    await raw('/auth/logout', 'POST', { refreshToken: memberSession.refreshToken });
  }
  const graph = await data(
    `/family-trees/${tree.id}/graph?maxNodes=100&maxEdges=400`,
    'GET',
    undefined,
    token,
  );
  console.log(
    JSON.stringify(
      {
        demoClan: clan.name,
        clanId: clan.id,
        treeId: tree.id,
        profiles: graph.nodes.length,
        relationships: graph.edges.length,
        accounts: [owner, member],
        steps,
      },
      null,
      2,
    ),
  );
  await raw('/auth/logout', 'POST', { refreshToken: ownerSession.refreshToken });
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Local demo fixture preparation failed.');
  process.exitCode = 1;
});
