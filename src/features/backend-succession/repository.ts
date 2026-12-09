import { apiDataRequest, apiVoidRequest } from '@/shared/api/client';
import { downloadSignedFile, uploadSignedFile } from '@/shared/api/signed-transfer';
import { pageSchema } from '@/features/backend-workspace/model';
import { resourceId } from '@/features/backend-clan/model';
import { branchesRepository } from '@/features/backend-branches/repository';
import {
  checkSuccessionEvidenceFile,
  evidenceExtension,
  privateMediaFileSchema,
  successionNoticeSchema,
  successionPlanSchema,
  successionRequestSchema,
  successionUploadSchema,
  type ConfirmDecision,
  type DesignationChoice,
  type FamilyBranch,
  type SuccessionNotice,
  type SuccessionPlan,
  type SuccessionRequest,
  type SuccessionTrigger,
} from './model';

function nonNegativeVersion(version: number): number {
  if (!Number.isSafeInteger(version) || version < 0) {
    throw new Error('Lượt dữ liệu không hợp lệ. Vui lòng tải lại trang.');
  }
  return version;
}

function positiveId(value: number, label = 'Mã định danh'): number {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error(`${label} không hợp lệ.`);
  }
  return value;
}

function requiredText(value: string, maxLength: number, label: string): string {
  const trimmed = value.trim();
  if (!trimmed) throw new Error(`Vui lòng nhập ${label}.`);
  if (trimmed.length > maxLength) {
    throw new Error(`${label} tối đa ${maxLength.toLocaleString('vi-VN')} ký tự.`);
  }
  return trimmed;
}

const basePath = (clanId: number) => `/clans/${resourceId(clanId)}/succession`;

function ensurePlanScope(
  clanId: number,
  branchId: number | null,
  plan: SuccessionPlan,
): SuccessionPlan {
  if (plan.clanId !== clanId) {
    throw new Error('Bản chỉ định nhận về không thuộc dòng họ đang chọn.');
  }
  if ((plan.branchId ?? null) !== (branchId ?? null)) {
    throw new Error('Bản chỉ định nhận về không khớp phạm vi đang xem.');
  }
  return plan;
}

function ensureRequestScope(clanId: number, request: SuccessionRequest): SuccessionRequest {
  if (request.clanId !== clanId) {
    throw new Error('Hồ sơ chuyển giao không thuộc dòng họ đang chọn.');
  }
  return request;
}

export type ConfigureDesignationInput = {
  expectedVersion: number;
  branchId?: number | null;
  primaryUserId: number;
  backupUserId?: number | null;
};

export type RespondDesignationInput = {
  expectedVersion: number;
  branchId?: number | null;
  choice: DesignationChoice;
  accept: boolean;
};

export type CreateSuccessionRequestInput = {
  branchId?: number | null;
  candidateUserId: number;
  planId?: number | null;
  triggerType: SuccessionTrigger;
  description: string;
};

export type AmendSuccessionRequestInput = {
  expectedVersion: number;
  triggerType: SuccessionTrigger;
  description: string;
};

export type ConfirmSuccessionRequestInput = {
  expectedVersion: number;
  decision: ConfirmDecision;
  evidenceVerified?: boolean;
  backupVerified?: boolean;
  reason?: string;
};

export const successionRepository = {
  async designation(
    clanId: number,
    branchId: number | null = null,
    signal?: AbortSignal,
  ): Promise<SuccessionPlan> {
    const query =
      branchId !== null ? `?${new URLSearchParams({ branchId: resourceId(branchId) })}` : '';
    const plan = await apiDataRequest(
      `${basePath(clanId)}/designation${query}`,
      successionPlanSchema,
      { signal },
    );
    return ensurePlanScope(clanId, branchId, plan);
  },

  async configureDesignation(
    clanId: number,
    input: ConfigureDesignationInput,
  ): Promise<SuccessionPlan> {
    const branchId = input.branchId ? positiveId(input.branchId, 'Mã chi') : null;
    const primaryUserId = positiveId(input.primaryUserId, 'Tài khoản kế nhiệm chính');
    const backupUserId = input.backupUserId
      ? positiveId(input.backupUserId, 'Tài khoản kế nhiệm dự phòng')
      : null;
    if (backupUserId !== null && backupUserId === primaryUserId) {
      throw new Error('Người kế nhiệm chính và người dự phòng phải là hai tài khoản khác nhau.');
    }
    const body: Record<string, unknown> = {
      expectedVersion: nonNegativeVersion(input.expectedVersion),
      primaryUserId,
    };
    if (branchId !== null) body.branchId = branchId;
    if (backupUserId !== null) body.backupUserId = backupUserId;
    const plan = await apiDataRequest(`${basePath(clanId)}/designation`, successionPlanSchema, {
      method: 'PUT',
      body: JSON.stringify(body),
    });
    return ensurePlanScope(clanId, branchId, plan);
  },

  async respondDesignation(
    clanId: number,
    input: RespondDesignationInput,
  ): Promise<SuccessionPlan> {
    const branchId = input.branchId ? positiveId(input.branchId, 'Mã chi') : null;
    const body: Record<string, unknown> = {
      expectedVersion: nonNegativeVersion(input.expectedVersion),
      choice: input.choice,
      accept: Boolean(input.accept),
    };
    if (branchId !== null) body.branchId = branchId;
    const plan = await apiDataRequest(
      `${basePath(clanId)}/designation/accept`,
      successionPlanSchema,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
    return ensurePlanScope(clanId, branchId, plan);
  },

  async createRequest(
    clanId: number,
    input: CreateSuccessionRequestInput,
  ): Promise<SuccessionRequest> {
    const body: Record<string, unknown> = {
      candidateUserId: positiveId(input.candidateUserId, 'Tài khoản ứng viên kế nhiệm'),
      triggerType: input.triggerType,
      description: requiredText(input.description, 4000, 'mô tả hoàn cảnh và căn cứ chuyển giao'),
    };
    if (input.branchId) body.branchId = positiveId(input.branchId, 'Mã chi');
    if (input.planId) body.planId = positiveId(input.planId, 'Mã bản chỉ định');
    const created = await apiDataRequest(`${basePath(clanId)}/requests`, successionRequestSchema, {
      method: 'POST',
      body: JSON.stringify(body),
    });
    return ensureRequestScope(clanId, created);
  },

  async listRequests(clanId: number, page = 0, size = 20, signal?: AbortSignal) {
    if (!Number.isSafeInteger(page) || page < 0) throw new Error('Số trang không hợp lệ.');
    if (!Number.isSafeInteger(size) || size < 1 || size > 100) {
      throw new Error('Kích thước trang phải từ 1 đến 100.');
    }
    const query = new URLSearchParams({ page: String(page), size: String(size) });
    const result = await apiDataRequest(
      `${basePath(clanId)}/requests?${query}`,
      pageSchema(successionRequestSchema),
      { signal },
    );
    result.content.forEach((row) => ensureRequestScope(clanId, row));
    return result;
  },

  async requestDetail(
    clanId: number,
    requestId: number,
    signal?: AbortSignal,
  ): Promise<SuccessionRequest> {
    const row = await apiDataRequest(
      `${basePath(clanId)}/requests/${resourceId(requestId)}`,
      successionRequestSchema,
      { signal },
    );
    if (row.id !== requestId) throw new Error('Hồ sơ nhận về không khớp mã đang mở.');
    return ensureRequestScope(clanId, row);
  },

  async amendRequest(
    clanId: number,
    requestId: number,
    input: AmendSuccessionRequestInput,
  ): Promise<SuccessionRequest> {
    const body = {
      expectedVersion: nonNegativeVersion(input.expectedVersion),
      triggerType: input.triggerType,
      description: requiredText(input.description, 4000, 'mô tả hoàn cảnh và căn cứ chuyển giao'),
    };
    const row = await apiDataRequest(
      `${basePath(clanId)}/requests/${resourceId(requestId)}`,
      successionRequestSchema,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      },
    );
    return ensureRequestScope(clanId, row);
  },

  async acceptRequest(
    clanId: number,
    requestId: number,
    expectedVersion: number,
  ): Promise<SuccessionRequest> {
    const row = await apiDataRequest(
      `${basePath(clanId)}/requests/${resourceId(requestId)}/accept`,
      successionRequestSchema,
      {
        method: 'POST',
        body: JSON.stringify({ expectedVersion: nonNegativeVersion(expectedVersion) }),
      },
    );
    return ensureRequestScope(clanId, row);
  },

  async confirmRequest(
    clanId: number,
    requestId: number,
    input: ConfirmSuccessionRequestInput,
  ): Promise<SuccessionRequest> {
    const body: Record<string, unknown> = {
      expectedVersion: nonNegativeVersion(input.expectedVersion),
      decision: input.decision,
    };
    if (input.decision === 'CONFIRM') {
      if (!input.evidenceVerified) {
        throw new Error('Cần xác nhận đã kiểm tra minh chứng trước khi chấp thuận hồ sơ.');
      }
      body.evidenceVerified = true;
      if (input.backupVerified !== undefined) {
        body.backupVerified = Boolean(input.backupVerified);
      }
      const note = input.reason?.trim();
      if (note) {
        if (note.length > 2000) throw new Error('Ghi chú xét duyệt tối đa 2.000 ký tự.');
        body.reason = note;
      }
    } else {
      body.reason = requiredText(input.reason ?? '', 2000, 'lý do từ chối hồ sơ');
    }
    const row = await apiDataRequest(
      `${basePath(clanId)}/requests/${resourceId(requestId)}/confirm`,
      successionRequestSchema,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
    return ensureRequestScope(clanId, row);
  },

  async objectRequest(
    clanId: number,
    requestId: number,
    expectedVersion: number,
    reason: string,
  ): Promise<SuccessionRequest> {
    const row = await apiDataRequest(
      `${basePath(clanId)}/requests/${resourceId(requestId)}/object`,
      successionRequestSchema,
      {
        method: 'POST',
        body: JSON.stringify({
          expectedVersion: nonNegativeVersion(expectedVersion),
          reason: requiredText(reason, 2000, 'lý do phản đối'),
        }),
      },
    );
    return ensureRequestScope(clanId, row);
  },

  async resolveDispute(
    clanId: number,
    requestId: number,
    expectedVersion: number,
    reason: string,
  ): Promise<SuccessionRequest> {
    const row = await apiDataRequest(
      `${basePath(clanId)}/requests/${resourceId(requestId)}/resolve`,
      successionRequestSchema,
      {
        method: 'POST',
        body: JSON.stringify({
          expectedVersion: nonNegativeVersion(expectedVersion),
          reason: requiredText(reason, 2000, 'kết luận giải quyết tranh chấp'),
        }),
      },
    );
    return ensureRequestScope(clanId, row);
  },

  async cancelRequest(
    clanId: number,
    requestId: number,
    expectedVersion: number,
    reason: string,
  ): Promise<SuccessionRequest> {
    const row = await apiDataRequest(
      `${basePath(clanId)}/requests/${resourceId(requestId)}/cancel`,
      successionRequestSchema,
      {
        method: 'POST',
        body: JSON.stringify({
          expectedVersion: nonNegativeVersion(expectedVersion),
          reason: requiredText(reason, 2000, 'lý do hủy hồ sơ'),
        }),
      },
    );
    return ensureRequestScope(clanId, row);
  },

  async executeRequest(
    clanId: number,
    requestId: number,
    expectedVersion: number,
  ): Promise<SuccessionRequest> {
    const row = await apiDataRequest(
      `${basePath(clanId)}/requests/${resourceId(requestId)}/execute`,
      successionRequestSchema,
      {
        method: 'POST',
        body: JSON.stringify({ expectedVersion: nonNegativeVersion(expectedVersion) }),
      },
    );
    return ensureRequestScope(clanId, row);
  },

  async appointBranchHead(
    clanId: number,
    branchId: number,
    leadershipVersion: number,
    candidateUserId: number,
  ): Promise<void> {
    await apiVoidRequest(`${basePath(clanId)}/branch-heads/${resourceId(branchId)}`, {
      method: 'PUT',
      body: JSON.stringify({
        expectedVersion: nonNegativeVersion(leadershipVersion),
        candidateUserId: positiveId(candidateUserId, 'Tài khoản nhận chức danh chi'),
      }),
    });
  },

  async listBranches(treeId: number, signal?: AbortSignal): Promise<FamilyBranch[]> {
    return branchesRepository.listAll(treeId, 'ACTIVE', signal);
  },

  async uploadEvidence(
    clanId: number,
    requestId: number,
    expectedVersion: number,
    file: File,
    signal?: AbortSignal,
  ): Promise<SuccessionRequest> {
    const problem = checkSuccessionEvidenceFile(file);
    if (problem) throw new Error(problem);
    const version = nonNegativeVersion(expectedVersion);
    const ticket = await apiDataRequest(
      `${basePath(clanId)}/requests/${resourceId(requestId)}/evidence/uploads`,
      successionUploadSchema,
      {
        method: 'POST',
        body: JSON.stringify({
          expectedVersion: version,
          contentType: file.type,
          sizeBytes: file.size,
        }),
        signal,
      },
    );
    await uploadSignedFile(ticket.file, file, signal);
    const finalized = await apiDataRequest(
      `${basePath(clanId)}/requests/${resourceId(requestId)}/evidence/${resourceId(ticket.evidenceId)}/finalize`,
      successionRequestSchema,
      {
        method: 'POST',
        body: JSON.stringify({ expectedVersion: version }),
        signal,
      },
    );
    return ensureRequestScope(clanId, finalized);
  },

  async downloadEvidence(
    clanId: number,
    requestId: number,
    evidenceId: number,
    contentType: string,
    signal?: AbortSignal,
  ): Promise<void> {
    const ticket = await apiDataRequest(
      `${basePath(clanId)}/requests/${resourceId(requestId)}/evidence/${resourceId(evidenceId)}/download`,
      privateMediaFileSchema,
      { signal },
    );
    const blob = await downloadSignedFile(ticket, signal);
    const objectUrl = URL.createObjectURL(blob);
    try {
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = `minh-chung-ke-nhiem-${requestId}-${evidenceId}.${evidenceExtension(contentType)}`;
      anchor.rel = 'noopener noreferrer';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } finally {
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    }
  },

  async notices(clanId: number, page = 0, size = 20, signal?: AbortSignal) {
    if (!Number.isSafeInteger(page) || page < 0) throw new Error('Số trang không hợp lệ.');
    if (!Number.isSafeInteger(size) || size < 1 || size > 100) {
      throw new Error('Kích thước trang phải từ 1 đến 100.');
    }
    const query = new URLSearchParams({ page: String(page), size: String(size) });
    const result = await apiDataRequest(
      `${basePath(clanId)}/notifications?${query}`,
      pageSchema(successionNoticeSchema),
      { signal },
    );
    if (result.content.some((item: SuccessionNotice) => item.clanId !== clanId)) {
      throw new Error('Thông báo kế nhiệm không khớp dòng họ đang chọn.');
    }
    return result;
  },

  async markNoticeRead(clanId: number, noticeId: number): Promise<void> {
    await apiVoidRequest(`${basePath(clanId)}/notifications/${resourceId(noticeId)}/read`, {
      method: 'POST',
    });
  },
};
