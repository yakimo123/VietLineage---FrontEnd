/**
 * PUBLIC FICTIONAL LOCAL TEST ACCOUNT ONLY. Never use on production or a shared DB.
 * Requires the separately owned H2 backend and test-SMTP mailbox, both loopback-only.
 * Registers/verifies/logs in over the real API; no SQL, secret files or token logging.
 */
const apiOrigin = 'http://127.0.0.1:18081';
const mailboxOrigin = 'http://127.0.0.1:18082';
const email = 'fe-preview-owner@example.test';
const password = 'TestVietLineage2026!';

if (
  process.env.VIETLINEAGE_LOCAL_PREVIEW_SEED !== 'true' ||
  new URL(apiOrigin).origin !== 'http://127.0.0.1:18081' ||
  new URL(mailboxOrigin).origin !== 'http://127.0.0.1:18082' ||
  !/^fe-[a-z0-9-]+@example\.test$/.test(email)
)
  throw new Error('Explicit opt-in and the owned loopback H2/test-SMTP ports are required.');

let credentials;
async function raw(path, method = 'GET', body, anonymous = false) {
  if (!path.startsWith('/') || path.startsWith('//') || /[\\#\r\n]/.test(path))
    throw new Error('Refusing an unsafe local fixture path.');
  return fetch(`${apiOrigin}/api/v1${path}`, {
    method,
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
    headers: {
      Accept: 'application/json',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(!anonymous && credentials ? { Authorization: `Bearer ${credentials.accessToken}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
async function data(path, method = 'GET', body, anonymous = false) {
  const response = await raw(path, method, body, anonymous);
  if (!response.ok) throw new Error(`Local fixture ${method} ${path} failed (${response.status}).`);
  const envelope = await response.json();
  return envelope.data;
}
async function mailboxOtp() {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const response = await fetch(`${mailboxOrigin}/otp?email=${encodeURIComponent(email)}`, {
      redirect: 'error',
      signal: AbortSignal.timeout(5_000),
    });
    if (response.ok) {
      const message = await response.json();
      if (/^\d{6}$/.test(message.otp ?? '')) return message.otp;
    } else if (response.status !== 404) {
      throw new Error(`Local test mailbox failed (${response.status}).`);
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error('The local test SMTP mailbox did not receive a verification OTP.');
}
async function login() {
  const response = await raw('/auth/login', 'POST', { email, password }, true);
  if (response.status === 403) return null;
  if (!response.ok)
    throw new Error(
      `Local fixture login failed (${response.status}); existing password/data were not reset.`,
    );
  return (await response.json()).data;
}
async function allPages(path) {
  const results = [];
  for (let page = 0; page < 100; page += 1) {
    const value = await data(`${path}${path.includes('?') ? '&' : '?'}page=${page}&size=100`);
    if (!value || !Array.isArray(value.content))
      throw new Error('Invalid local catalogue response.');
    results.push(...value.content);
    if (value.last) return results;
  }
  throw new Error('Local fixture catalogue exceeds the bounded read budget.');
}
const year = (value) => ({ calendar: 'SOLAR', precision: 'YEAR', qualifier: 'EXACT', year: value });

async function ensureClan(code, name, treeName, populate) {
  const existing = (await allPages('/clans')).find((clan) => clan.code === code);
  if (existing) {
    // A catalogue entry is not an ownership grant. The real owner-only endpoint must allow us.
    await data(`/clans/${existing.id}/roles`);
    const trees = await allPages(`/family-trees?clanId=${existing.id}`);
    const tree = trees.find((entry) => entry.name === treeName);
    if (!tree)
      throw new Error(
        'Existing preview clan is incomplete/changed; preserved without repair or overwrite.',
      );
    return { clan: existing, tree, preserved: true };
  }
  const clan = await data('/clans', 'POST', {
    code,
    name,
    description:
      'Dữ liệu giả để thử VietLineage trên máy này, không phải gia phả thật.',
  });
  const tree = await data('/family-trees', 'POST', { clanId: clan.id, name: treeName });
  await populate(tree.id);
  return { clan, tree, preserved: false };
}

async function main() {
  const registration = await raw(
    '/auth/register',
    'POST',
    {
      fullName: 'Lê Đình Quang (quản trị thử)',
      email,
      password,
    },
    true,
  );
  if (![201, 409].includes(registration.status))
    throw new Error(`Public local fixture registration failed (${registration.status}).`);
  credentials = await login();
  if (!credentials) {
    if (registration.status === 409)
      await data('/auth/resend-verification-otp', 'POST', { email }, true);
    const otp = await mailboxOtp();
    await data('/auth/verify-email', 'POST', { email, otp }, true);
    credentials = await login();
    if (!credentials)
      throw new Error('Local fixture email verification did not activate the account.');
  }

  async function person(treeId, fullName, gender, birthYear, extra = {}) {
    return data('/family-members', 'POST', {
      familyTreeId: treeId,
      fullName,
      gender,
      birthDate: year(birthYear),
      lifeStatus: 'ALIVE',
      visibility: 'MEMBERS_ONLY',
      ...extra,
    });
  }
  async function edge(treeId, from, to, relationshipType, extra) {
    return data(`/family-trees/${treeId}/relationships`, 'POST', {
      fromMemberId: from.id,
      toMemberId: to.id,
      relationshipType,
      sourceNote:
        'Nguồn giả để thử giao diện, không phải tư liệu gia phả thật.',
      ...extra,
    });
  }
  const paternal = await ensureClan(
    'THU-HO-NGUYEN',
    'Dòng họ Nguyễn — dữ liệu thử',
    'Gia phả Nguyễn — hôn phối và cha mẹ',
    async (treeId) => {
      const father = await person(treeId, 'Nguyễn Văn Khải', 'MALE', 1940, {
        hometown: 'Quảng Nam',
        biography: 'Hồ sơ giả. Tư liệu chỉ ghi năm sinh 1940, không xác định ngày tháng.',
      });
      const formerWife = await person(treeId, 'Trần Thị Ngọc', 'FEMALE', 1945, {
        lifeStatus: 'DECEASED',
        deathDate: year(2015),
      });
      const wife = await person(treeId, 'Lê Thị Lan', 'FEMALE', 1950);
      const firstChild = await person(treeId, 'Nguyễn Minh Quân', 'MALE', 1970);
      const secondChild = await person(treeId, 'Nguyễn Gia Bảo', 'MALE', 1993);
      await edge(treeId, father, formerWife, 'SPOUSE', {
        partnershipState: 'DIVORCED',
        episode: 'Hôn phối trước',
        validFrom: year(1965),
        validUntil: year(1990),
      });
      await edge(treeId, father, wife, 'SPOUSE', {
        partnershipState: 'ACTIVE',
        episode: 'Hôn phối hiện tại',
        validFrom: year(1992),
      });
      await edge(treeId, father, firstChild, 'PARENT_CHILD', {
        parentageKind: 'BIOLOGICAL',
        parentRole: 'FATHER',
      });
      await edge(treeId, formerWife, firstChild, 'PARENT_CHILD', {
        parentageKind: 'BIOLOGICAL',
        parentRole: 'MOTHER',
      });
      await edge(treeId, father, secondChild, 'PARENT_CHILD', {
        parentageKind: 'BIOLOGICAL',
        parentRole: 'FATHER',
      });
      await edge(treeId, wife, secondChild, 'PARENT_CHILD', {
        parentageKind: 'BIOLOGICAL',
        parentRole: 'MOTHER',
      });
    },
  );
  const maternal = await ensureClan(
    'THU-HO-TRAN',
    'Dòng họ Trần — dữ liệu thử',
    'Gia phả bên ngoại — dữ liệu thử',
    async (treeId) => {
      await person(treeId, 'Trần Văn Phúc', 'MALE', 1960);
    },
  );
  const summaries = [];
  for (const fixture of [paternal, maternal]) {
    const graph = await data(`/family-trees/${fixture.tree.id}/graph?maxNodes=100&maxEdges=400`);
    summaries.push({
      clanName: fixture.clan.name,
      clanId: fixture.clan.id,
      treeName: fixture.tree.name,
      treeId: fixture.tree.id,
      profiles: graph.nodes.length,
      relationships: graph.edges.length,
      existingDataPreserved: fixture.preserved,
    });
  }
  // Only public fictional account/fixture labels and IDs are emitted; never JWT/OTP/response bodies.
  console.log(
    JSON.stringify(
      { publicFictionalEmail: email, ephemeralH2Only: true, fixtures: summaries },
      null,
      2,
    ),
  );
  await data('/auth/logout', 'POST', { refreshToken: credentials.refreshToken }, true);
  credentials = undefined;
}

main().catch((error) => {
  credentials = undefined;
  console.error(
    error instanceof Error ? error.message : 'Local preview fixture preparation failed.',
  );
  process.exitCode = 1;
});
