import { gql } from '@apollo/client/core';

import { responseGqlFields } from '@shared/fetch/graphql.constants';

/** What `inspectionSteps` returns: where the inspection stands and what each step recorded. */
export interface InspectionStepsView {
  inspectionUid: string;
  number?: string | null;
  name?: string | null;
  status: string;
  currentStep: 'PLAN' | 'INSPECT' | 'REPORT' | 'DECIDE' | 'DONE';
  actions: string[];
  leader?: { uid: string; name: string } | null;
  members: { uid: string; name: string }[];
  startedAt?: string | null;
  completedAt?: string | null;
  place?: string | null;
  contact?: string | null;
  reason?: string | null;
  /** The Inspect step's work, which must be done before the report goes in. */
  checklistsInUse: number;
  questions: number;
  answered: number;
  evidence: number;
  items: number;
  missing: string[];
  ready: boolean;
  reportUid?: string | null;
  outcome?: string | null;
  summary?: string | null;
  conclusion?: string | null;
  recommendation?: string | null;
}

const stepsGqlFields = `
  inspectionUid
  number
  name
  status
  currentStep
  actions
  leader { uid name }
  members { uid name }
  startedAt
  completedAt
  place
  contact
  reason
  checklistsInUse
  questions
  answered
  evidence
  items
  missing
  ready
  reportUid
  outcome
  summary
  conclusion
  recommendation
`;

export const INSPECTION_STEPS = gql`
  query inspectionSteps($inspectionUid: String) {
    inspectionSteps(inspectionUid: $inspectionUid) {
      ${responseGqlFields(stepsGqlFields)}
    }
  }
`;

export const PLAN_INSPECTION = gql`
  mutation planInspection($input: InspectionPlanDtoInput) {
    planInspection(input: $input) {
      ${responseGqlFields(stepsGqlFields)}
    }
  }
`;

export const START_INSPECTION = gql`
  mutation startInspection($inspectionUid: String) {
    startInspection(inspectionUid: $inspectionUid) {
      ${responseGqlFields(stepsGqlFields)}
    }
  }
`;

export const SUBMIT_INSPECTION_FINDINGS = gql`
  mutation submitInspectionFindings($input: InspectionFindingsDtoInput) {
    submitInspectionFindings(input: $input) {
      ${responseGqlFields(stepsGqlFields)}
    }
  }
`;

export const DECIDE_INSPECTION = gql`
  mutation decideInspection($inspectionUid: String, $decision: String) {
    decideInspection(inspectionUid: $inspectionUid, decision: $decision) {
      ${responseGqlFields(stepsGqlFields)}
    }
  }
`;

export const CANCEL_INSPECTION = gql`
  mutation cancelInspection($inspectionUid: String) {
    cancelInspection(inspectionUid: $inspectionUid) {
      ${responseGqlFields(stepsGqlFields)}
    }
  }
`;

export const ALL_PEOPLE = gql`
  query allBioData {
    allBioData {
      id
      name
    }
  }
`;

export const OUTCOME_OPTIONS = [
  { value: 'COMPLIANT', label: 'Compliant' },
  { value: 'PARTLY_COMPLIANT', label: 'Partly compliant' },
  { value: 'NON_COMPLIANT', label: 'Non-compliant' },
];

export const outcomeLabel = (value?: string | null): string =>
  OUTCOME_OPTIONS.find((o) => o.value === value)?.label ?? '—';

/** Who may plan, start, report and cancel; who may decide. */
export const WORK_PERMISSIONS = ['ROLE_CREATE_INSPECTION_STATUS', 'ROLE_UPDATE_INSPECTION_STATUS'];
export const REVIEW_PERMISSIONS = ['ROLE_REVIEW_INSPECTION'];

// ------------------------------------------------------------ checklists

export type InspectionQuestionKind = 'YES_NO' | 'TEXT' | 'NUMBER';

/** One question on an inspection's checklist. `uid` is the checklist link's. */
export interface InspectionQuestion {
  uid: string;
  kind: InspectionQuestionKind;
  questionUid?: string | null;
  name?: string | null;
  description?: string | null;
  /** On an inspection's own copy: the answer given (`true`/`false`, the text, or the number). */
  answer?: string | null;
}

/** A checklist for an inspection, with its questions. */
export interface InspectionChecklist {
  id: string;
  name?: string | null;
  assignedNumber?: string | null;
  description?: string | null;
  checklistType?: string | null;
  /** The inspection's `checklists_inspections` row when it uses this checklist; null when only suggested. */
  linkUid?: string | null;
  /** The inspection's own copy of a template, where its answers go. */
  ownCopy?: boolean | null;
  /** For a copy: the template it was made from. */
  templateName?: string | null;
  questions?: InspectionQuestion[] | null;
}

/** One answer: the question's kind and id, and the value (blank clears it). */
export interface InspectionAnswer {
  kind: InspectionQuestionKind;
  questionUid: string;
  value: string;
}

/** The checklists an inspection uses (its own copies first), then the ones of its type. */
export const CHECKLISTS_FOR_INSPECTION = gql`
  query checklistsForInspection($inspectionUid: String) {
    checklistsForInspection(inspectionUid: $inspectionUid) {
      id
      name
      assignedNumber
      description
      checklistType
      linkUid
      ownCopy
      templateName
      questions { uid kind questionUid name description answer }
    }
  }
`;

/** Gives the inspection its own copy of a template checklist. */
export const USE_CHECKLIST_FOR_INSPECTION = gql`
  mutation useChecklistForInspection($inspectionUid: String, $checklistUid: String) {
    useChecklistForInspection(inspectionUid: $inspectionUid, checklistUid: $checklistUid) {
      ${responseGqlFields('id')}
    }
  }
`;

/** The inspection stops using a checklist; its unanswered copy is removed. */
export const STOP_USING_CHECKLIST_FOR_INSPECTION = gql`
  mutation stopUsingChecklistForInspection($inspectionUid: String, $checklistUid: String) {
    stopUsingChecklistForInspection(inspectionUid: $inspectionUid, checklistUid: $checklistUid) {
      ${responseGqlFields('id')}
    }
  }
`;

/** Saves answers on an inspection's own copy of a checklist. */
export const SAVE_INSPECTION_ANSWERS = gql`
  mutation saveInspectionAnswers(
    $inspectionUid: String
    $checklistUid: String
    $answers: [InspectionAnswerInputInput]
  ) {
    saveInspectionAnswers(inspectionUid: $inspectionUid, checklistUid: $checklistUid, answers: $answers) {
      ${responseGqlFields('id')}
    }
  }
`;
