import { partnershipTexts } from './labels';
import { HistoricalRecordFields } from '@/features/backend-genealogy/RelationshipReview';
import { emptyHistory } from '@/features/backend-genealogy/relationship-review';
import { useApiClan } from '@/features/backend-workspace/clan-context';
import { GenealogyDateField } from './GenealogyDateField';
import {
  endedStates,
  endLabels,
  parentKindChoices,
  partnershipStates,
  type ParentageKind,
  type ParentTerms,
  type PartnershipState,
  type SpouseTerms,
} from './relation-terms';

/** “Là con: ruột / nuôi / theo quyết định pháp lý”, with the day of adoption when it applies. */
export function ParentTermsFields({
  value,
  onChange,
}: {
  value: ParentTerms;
  onChange: (patch: Partial<ParentTerms>) => void;
}) {
  return (
    <fieldset className="api-relation-terms">
      <legend>Quan hệ cha mẹ – con</legend>
      <label className="field">
        Là con
        <select
          className="select"
          value={value.parentKind}
          onChange={(event) => onChange({ parentKind: event.target.value as ParentageKind })}
        >
          {(Object.keys(parentKindChoices) as ParentageKind[]).map((kind) => (
            <option key={kind} value={kind}>
              {parentKindChoices[kind]}
            </option>
          ))}
        </select>
      </label>
      {value.parentKind !== 'BIOLOGICAL' && (
        <GenealogyDateField
          label="Ngày nhận (không bắt buộc)"
          value={value.parentFrom}
          onChange={(parentFrom) => onChange({ parentFrom })}
        />
      )}
    </fieldset>
  );
}

/** Hôn phối or chung sống, its state, and its dates (an end date only once it has ended). */
export function SpouseTermsFields({
  value,
  onChange,
  partnerName,
  compact,
  showHistory = true,
}: {
  value: SpouseTerms;
  onChange: (patch: Partial<SpouseTerms>) => void;
  partnerName: string;
  /** One-line dates, for the quick boxes on the tree. */
  compact?: boolean;
  showHistory?: boolean;
}) {
  const { isOwner } = useApiClan();
  return (
    <fieldset className="api-relation-terms">
      <legend>
        {value.spouseType === 'SPOUSE' ? 'Hôn phối' : 'Chung sống'} với {partnerName}
      </legend>
      <label className="field">
        Hình thức
        <select
          className="select"
          value={value.spouseType}
          onChange={(event) =>
            onChange({ spouseType: event.target.value as SpouseTerms['spouseType'] })
          }
        >
          <option value="SPOUSE">Hôn phối (vợ chồng)</option>
          <option value="PARTNER">Chung sống, không đăng ký</option>
        </select>
      </label>
      <label className="field">
        Tình trạng hôn nhân
        <select
          className="select"
          value={value.spouseState}
          onChange={(event) => onChange({ spouseState: event.target.value as PartnershipState })}
        >
          {partnershipStates.map((state) => (
            <option key={state} value={state}>
              {partnershipTexts[state]}
            </option>
          ))}
        </select>
      </label>
      <GenealogyDateField
        compact={compact}
        label={
          value.spouseType === 'SPOUSE'
            ? 'Ngày cưới (không bắt buộc)'
            : 'Ngày bắt đầu (không bắt buộc)'
        }
        value={value.spouseFrom}
        onChange={(spouseFrom) => onChange({ spouseFrom })}
      />
      {endedStates.has(value.spouseState) && (
        <GenealogyDateField
          compact={compact}
          label={`${endLabels[value.spouseState] ?? 'Ngày kết thúc'} (không bắt buộc)`}
          value={value.spouseUntil}
          onChange={(spouseUntil) => onChange({ spouseUntil })}
        />
      )}
      {isOwner && showHistory && (
        <HistoricalRecordFields
          value={value.spouseHistory ?? emptyHistory()}
          onChange={(spouseHistory) => onChange({ spouseHistory })}
        />
      )}
    </fieldset>
  );
}
