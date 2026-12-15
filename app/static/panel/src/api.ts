import { invoke } from '@forge/bridge';
import type {
  ApiResult,
  CreateSampleReq,
  CreateSampleRes,
  DismissDamageReq,
  DismissDamageRes,
  GetChangesetReq,
  GetChangesetRes,
  GetHomeStateReq,
  GetIssueStateReq,
  GetVersionDiffReq,
  GetVersionDiffRes,
  HomeState,
  IssueState,
  ListChangesetsReq,
  ListChangesetsRes,
  ListVersionsReq,
  ListVersionsRes,
  MergeReq,
  MergeRes,
  ProposeFromPanelReq,
  ProposeFromPanelRes,
  ProtectReq,
  ProtectRes,
  RejectReq,
  RestoreReq,
  RestoreRes,
  RevertReq,
  RevertRes,
  ScanNowReq,
  ScanNowRes,
  StatusRes,
  WithdrawReq,
} from '../../../src/core/api';
import { GENERIC_INVOKE_ERROR } from './strings';

export interface InvokeFailure {
  ok: false;
  rejected: true;
  message: string;
}

export type CallOutcome<T> = ApiResult<T> | InvokeFailure;

async function callResolver<TReq, TRes>(name: string, payload: TReq): Promise<CallOutcome<TRes>> {
  try {
    const result = await invoke<ApiResult<TRes>>(name, payload as Record<string, unknown>);
    const wrapped = result as unknown as ApiResult<TRes> | { body?: ApiResult<TRes> };
    if (wrapped && typeof wrapped === 'object' && 'body' in wrapped && wrapped.body) {
      return wrapped.body;
    }
    return wrapped as ApiResult<TRes>;
  } catch {
    return {
      ok: false,
      rejected: true,
      message: GENERIC_INVOKE_ERROR,
    };
  }
}

export const panelApi = {
  getHomeState: (req: GetHomeStateReq = {}) =>
    callResolver<GetHomeStateReq, HomeState>('getHomeState', req),
  getIssueState: (req: GetIssueStateReq) =>
    callResolver<GetIssueStateReq, IssueState>('getIssueState', req),
  listChangesets: (req: ListChangesetsReq) =>
    callResolver<ListChangesetsReq, ListChangesetsRes>('listChangesets', req),
  getChangeset: (req: GetChangesetReq) =>
    callResolver<GetChangesetReq, GetChangesetRes>('getChangeset', req),
  proposeFromPanel: (req: ProposeFromPanelReq) =>
    callResolver<ProposeFromPanelReq, ProposeFromPanelRes>('proposeFromPanel', req),
  mergeChangeset: (req: MergeReq) =>
    callResolver<MergeReq, MergeRes>('mergeChangeset', req),
  rejectChangeset: (req: RejectReq) =>
    callResolver<RejectReq, StatusRes>('rejectChangeset', req),
  withdrawChangeset: (req: WithdrawReq) =>
    callResolver<WithdrawReq, StatusRes>('withdrawChangeset', req),
  revertChangeset: (req: RevertReq) =>
    callResolver<RevertReq, RevertRes>('revertChangeset', req),
  createSample: (req: CreateSampleReq) =>
    callResolver<CreateSampleReq, CreateSampleRes>('createSample', req),
  protectIssue: (req: ProtectReq) =>
    callResolver<ProtectReq, ProtectRes>('protectIssue', req),
  unprotectIssue: (req: ProtectReq) =>
    callResolver<ProtectReq, ProtectRes>('unprotectIssue', req),
  listVersions: (req: ListVersionsReq) =>
    callResolver<ListVersionsReq, ListVersionsRes>('listVersions', req),
  getVersionDiff: (req: GetVersionDiffReq) =>
    callResolver<GetVersionDiffReq, GetVersionDiffRes>('getVersionDiff', req),
  restoreVersion: (req: RestoreReq) =>
    callResolver<RestoreReq, RestoreRes>('restoreVersion', req),
  dismissDamage: (req: DismissDamageReq) =>
    callResolver<DismissDamageReq, DismissDamageRes>('dismissDamage', req),
  scanNow: (req: ScanNowReq) =>
    callResolver<ScanNowReq, ScanNowRes>('scanNow', req),
};

