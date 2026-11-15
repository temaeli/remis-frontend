import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Subject } from 'rxjs';

import { BaseComponent } from '@shared/components/base-componet/base-component';
import { FormComponent } from '@shared/components/generic-form/form.component';
import { FormParameters } from '@shared/components/generic-form/form.interface';
import { FieldType } from '@shared/components/generic-form/field.interface';
import { VALIDATOR_REQUIRED } from '@shared/components/generic-form/form-constants';
import { HasPermissionDirective } from '@shared/directives/has-permission.directive';
import { FetchService } from '@shared/fetch/fetch.service';
import { entityLink$ } from '@shared/lookup/lookup.links';
import { ViewService } from '@shared/services/view.service';

import { dateText } from './date-text';
import { InspectionChecklists } from './inspection-checklists';
import {
  addEvidenceBtn,
  evidenceTitle,
  INSPECTION_EVIDENCE,
  InspectionEvidence,
  REMOVE_INSPECTION_EVIDENCE,
} from './inspection-evidence';
import { inspectionStatus$, inspectionStatusLabel } from './inspection-status.panel';
import {
  ALL_PEOPLE,
  CANCEL_INSPECTION,
  DECIDE_INSPECTION,
  INSPECTION_STEPS,
  InspectionStepsView,
  OUTCOME_OPTIONS,
  outcomeLabel,
  PLAN_INSPECTION,
  REVIEW_PERMISSIONS,
  START_INSPECTION,
  SUBMIT_INSPECTION_FINDINGS,
  WORK_PERMISSIONS,
} from './inspection-steps.graphql';

type StepKey = 'PLAN' | 'INSPECT' | 'REPORT' | 'DECIDE';

const STEPS: { key: StepKey; label: string; icon: string }[] = [
  { key: 'PLAN', label: 'Plan', icon: 'event' },
  { key: 'INSPECT', label: 'Inspect', icon: 'search' },
  { key: 'REPORT', label: 'Report', icon: 'description' },
  { key: 'DECIDE', label: 'Decision', icon: 'gavel' },
];

const ORDER: Record<string, number> = { PLAN: 0, INSPECT: 1, REPORT: 2, DECIDE: 3, DONE: 4 };

/**
 * The inspection as four guided steps — Plan, Inspect, Report, Decision —
 * ported from NEMC-MP. Only the step it is on is open; each one is a single
 * form or button, and doing it moves the status, so nobody picks a status by
 * hand.
 *
 * Items and findings are recorded on their own panels while the inspection is
 * in progress; the History panel shows every step taken.
 */
@Component({
  selector: 'app-inspection-steps',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatIconModule, InspectionChecklists],
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 1rem;
      --accent: var(--color-primary, #2e5b44);
      --accent-soft: color-mix(in srgb, var(--accent) 9%, white);
      --line: #e5e7eb;
      --muted: #4b5563;
    }
    .stepper {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 0.5rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .stepper li {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.6rem 0.75rem;
      border: 1px solid var(--line);
      border-radius: 0.75rem;
      background: #fff;
      font-weight: 600;
      font-size: 0.9rem;
      color: var(--muted);
    }
    .stepper li.done {
      color: var(--accent);
    }
    .stepper li.current {
      border-color: var(--accent);
      background: var(--accent-soft);
      color: var(--accent);
    }
    .stepper mat-icon {
      flex: none;
    }
    .card {
      background: #fff;
      border: 1px solid var(--line);
      border-radius: 0.875rem;
      padding: 1.1rem 1.25rem;
    }
    .card.current {
      border-color: color-mix(in srgb, var(--accent) 45%, white);
      box-shadow: 0 0 0 3px var(--accent-soft);
    }
    .card.later {
      opacity: 0.65;
    }
    .card-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem 1rem;
    }
    .card-head h3 {
      margin: 0;
      font-size: 1rem;
      font-weight: 600;
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .num {
      display: inline-grid;
      place-items: center;
      width: 1.6rem;
      height: 1.6rem;
      border-radius: 999px;
      background: var(--accent-soft);
      color: var(--accent);
      font-size: 0.8rem;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
    }
    dl.facts {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
      gap: 0.6rem 1.25rem;
      margin: 0.9rem 0 0;
    }
    dl.facts dt {
      font-size: 0.72rem;
      font-weight: 600;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: var(--muted);
    }
    dl.facts dd {
      margin: 0.15rem 0 0;
      word-break: break-word;
    }
    .hint {
      margin: 0.6rem 0 0;
      font-size: 0.9rem;
      color: var(--muted);
    }
    .status {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      padding: 0.2rem 0.65rem;
      border-radius: 999px;
      background: var(--accent-soft);
      color: var(--accent);
      font-size: 0.85rem;
      font-weight: 600;
    }
    .status.ended {
      background: #f3f4f6;
      color: #374151;
    }
    .danger {
      color: #b91c1c;
    }
    ul.progress {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem 1.25rem;
      margin: 0.9rem 0 0;
      padding: 0;
      list-style: none;
      font-size: 0.9rem;
      color: var(--muted);
    }
    ul.progress li {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
    }
    ul.progress li.ok {
      color: var(--accent);
      font-weight: 600;
    }
    h4.sub {
      margin: 1.1rem 0 0.6rem;
      font-size: 0.9rem;
      font-weight: 600;
    }
    .sub-head h4.sub {
      margin-bottom: 0;
    }
    ul.evidence {
      margin: 0.6rem 0 0;
      padding: 0;
      list-style: none;
      border: 1px solid var(--line);
      border-radius: 0.6rem;
    }
    ul.evidence li {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.35rem 0.5rem 0.35rem 0.75rem;
    }
    ul.evidence li + li {
      border-top: 1px solid #f0f1f3;
    }
    ul.evidence li > a,
    ul.evidence li > span {
      flex: 1;
      min-width: 0;
      word-break: break-word;
    }
    .missing {
      margin: 0.75rem 0 0;
      padding: 0.6rem 0.9rem;
      border-radius: 0.6rem;
      background: #fef3c7;
      color: #78350f;
      font-size: 0.9rem;
    }
    .missing ul {
      margin: 0.3rem 0 0;
      padding-left: 1.1rem;
    }
    @media (max-width: 640px) {
      .stepper {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
  `,
  template: `
    @if (loading() && !view()) {
      <p class="m-0 text-sm" role="status">Loading the inspection…</p>
    } @else if (!view()) {
      <p class="m-0 text-sm danger" role="status">The inspection could not be loaded.</p>
    } @else {
      @let v = view()!;

      <div class="card-head">
        <div>
          <p class="m-0 text-sm" style="color: var(--muted)">{{ v.number }}</p>
          <span class="status" [class.ended]="ended()" role="status">{{ statusLabel(v.status) }}</span>
        </div>
        @if (can('CANCEL')) {
          <button mat-stroked-button type="button" class="danger" [disabled]="busy()" (click)="cancel()">
            <mat-icon aria-hidden="true">block</mat-icon> Cancel inspection
          </button>
        }
      </div>

      <ol class="stepper" aria-label="Inspection steps">
        @for (s of steps; track s.key) {
          <li
            [class.done]="isDone(s.key)"
            [class.current]="isCurrent(s.key)"
            [attr.aria-current]="isCurrent(s.key) ? 'step' : null"
          >
            <mat-icon aria-hidden="true">{{ isDone(s.key) ? 'check_circle' : s.icon }}</mat-icon>
            {{ s.label }}
          </li>
        }
      </ol>

      <!-- 1 Plan -->
      <section class="card" [class.current]="isCurrent('PLAN')" aria-labelledby="step-plan">
        <div class="card-head">
          <h3 id="step-plan"><span class="num">1</span> Plan — who goes, when and where</h3>
          @if (can('PLAN')) {
            <button mat-flat-button color="primary" type="button" [disabled]="busy()" (click)="openPlan()">
              <mat-icon aria-hidden="true">{{ v.leader ? 'edit' : 'event' }}</mat-icon>
              {{ v.leader ? 'Change plan' : 'Plan inspection' }}
            </button>
          }
        </div>
        @if (v.leader) {
          <dl class="facts">
            <div><dt>Team Leader</dt><dd>{{ v.leader.name }}</dd></div>
            <div><dt>Inspectors</dt><dd>{{ memberNames() || '—' }}</dd></div>
            <div><dt>When</dt><dd>{{ when() }}</dd></div>
            <div><dt>Where</dt><dd>{{ v.place || '—' }}</dd></div>
            <div><dt>Contact there</dt><dd>{{ v.contact || '—' }}</dd></div>
            <div><dt>Reason</dt><dd>{{ v.reason || '—' }}</dd></div>
          </dl>
        } @else {
          <p class="hint">
            Choose the Team Leader, the inspectors, the dates and the place. Saving the plan makes the inspection Planned.
          </p>
        }
      </section>

      <!-- 2 Inspect -->
      <section
        class="card"
        [class.current]="isCurrent('INSPECT')"
        [class.later]="isLater('INSPECT')"
        aria-labelledby="step-inspect"
      >
        <div class="card-head">
          <h3 id="step-inspect"><span class="num">2</span> Inspect — record what you find</h3>
          @if (can('START')) {
            <button mat-flat-button color="primary" type="button" [disabled]="busy()" (click)="start()">
              <mat-icon aria-hidden="true">play_arrow</mat-icon>
              {{ v.status === 'RETURNED' ? 'Resume inspection' : 'Start inspection' }}
            </button>
          }
        </div>
        @if (v.status === 'RETURNED') {
          <p class="hint">The reviewer sent the report back. Resume, correct what is needed, and submit again.</p>
        } @else if (isLater('INSPECT')) {
          <p class="hint">Opens once the inspection is planned.</p>
        } @else if (v.status === 'PLANNED') {
          <p class="hint">Start when the team is on site. Then answer every checklist question and add the evidence here.</p>
        }

        @if (started()) {
          <ul class="progress" aria-label="Inspection work">
            <li [class.ok]="v.checklistsInUse > 0 && v.answered === v.questions">
              <mat-icon aria-hidden="true">{{
                v.checklistsInUse > 0 && v.answered === v.questions ? 'check_circle' : 'radio_button_unchecked'
              }}</mat-icon>
              Questions answered: {{ v.answered }} of {{ v.questions }}
            </li>
            <li [class.ok]="v.evidence > 0">
              <mat-icon aria-hidden="true">{{ v.evidence > 0 ? 'check_circle' : 'radio_button_unchecked' }}</mat-icon>
              Evidence: {{ v.evidence }}
            </li>
            <li>
              <mat-icon aria-hidden="true">inventory_2</mat-icon>
              Items: {{ v.items }} (on the Items panel)
            </li>
          </ul>

          <h4 class="sub">Checklists</h4>
          <app-inspection-checklists
            [inspectionUid]="v.inspectionUid"
            [editable]="working() && canWork()"
            (changed)="refresh()"
          />

          <div class="card-head sub-head">
            <h4 class="sub">Evidence</h4>
            @if (working() && canWork()) {
              <button mat-stroked-button type="button" (click)="addEvidence()">
                <mat-icon aria-hidden="true">upload_file</mat-icon> Add evidence
              </button>
            }
          </div>
          @if (evidenceList().length) {
            <ul class="evidence">
              @for (e of evidenceList(); track e.uid) {
                <li>
                  <mat-icon aria-hidden="true">{{
                    e.attachment?.attachmentType === 'IMAGE' ? 'image' : 'description'
                  }}</mat-icon>
                  @if (e.attachment?.url) {
                    <a [href]="e.attachment!.url" target="_blank" rel="noopener">{{ evidenceTitle(e.attachment?.name) }}</a>
                  } @else {
                    <span>{{ evidenceTitle(e.attachment?.name) }}</span>
                  }
                  @if (working() && canWork()) {
                    <button
                      mat-icon-button
                      type="button"
                      class="danger"
                      [attr.aria-label]="'Remove ' + evidenceTitle(e.attachment?.name)"
                      (click)="removeEvidence(e)"
                    >
                      <mat-icon aria-hidden="true">delete</mat-icon>
                    </button>
                  }
                </li>
              }
            </ul>
          } @else {
            <p class="hint">No evidence yet. Add photos or documents of what was found.</p>
          }
        }
      </section>

      <!-- 3 Report -->
      <section
        class="card"
        [class.current]="isCurrent('REPORT')"
        [class.later]="isLater('REPORT')"
        aria-labelledby="step-report"
      >
        <div class="card-head">
          <h3 id="step-report"><span class="num">3</span> Report — the outcome</h3>
          @if (can('SUBMIT')) {
            <button
              mat-flat-button
              color="primary"
              type="button"
              [disabled]="busy() || !v.ready"
              (click)="openReport()"
            >
              <mat-icon aria-hidden="true">send</mat-icon> Write and submit report
            </button>
          }
        </div>
        @if (can('SUBMIT') && !v.ready) {
          <div class="missing" role="status">
            <p class="m-0 font-semibold">Before the report can go in:</p>
            <ul>
              @for (m of v.missing; track m) {
                <li>{{ m }}</li>
              }
            </ul>
          </div>
        }
        @if (v.reportUid) {
          <dl class="facts">
            <div><dt>Outcome</dt><dd>{{ outcomeLabel(v.outcome) }}</dd></div>
            <div><dt>Summary</dt><dd>{{ v.summary }}</dd></div>
            <div><dt>Conclusion</dt><dd>{{ v.conclusion }}</dd></div>
            <div><dt>Recommendation</dt><dd>{{ v.recommendation }}</dd></div>
          </dl>
        } @else if (isLater('REPORT')) {
          <p class="hint">Opens once the inspection has started.</p>
        } @else {
          <p class="hint">One form: outcome, summary, conclusion and recommendation. Submitting it sends it for review.</p>
        }
      </section>

      <!-- 4 Decision -->
      <section
        class="card"
        [class.current]="isCurrent('DECIDE')"
        [class.later]="isLater('DECIDE')"
        aria-labelledby="step-decide"
      >
        <div class="card-head">
          <h3 id="step-decide"><span class="num">4</span> Decision — the reviewer</h3>
          @if (can('APPROVE')) {
            <div class="actions">
              <button mat-flat-button color="primary" type="button" [disabled]="busy()" (click)="decide('APPROVE')">
                <mat-icon aria-hidden="true">check</mat-icon> Approve
              </button>
              <button mat-stroked-button type="button" [disabled]="busy()" (click)="decide('RETURN')">
                <mat-icon aria-hidden="true">undo</mat-icon> Return
              </button>
              <button mat-stroked-button type="button" class="danger" [disabled]="busy()" (click)="decide('REJECT')">
                <mat-icon aria-hidden="true">close</mat-icon> Reject
              </button>
            </div>
          }
        </div>
        @switch (v.status) {
          @case ('APPROVED') {
            <p class="hint">Approved. The inspection is finished.</p>
          }
          @case ('REJECTED') {
            <p class="hint">Rejected. The inspection is closed.</p>
          }
          @case ('CANCELLED') {
            <p class="hint">Cancelled.</p>
          }
          @case ('SUBMITTED') {
            <p class="hint">Approve it, return it to the team for more work, or reject it.</p>
          }
          @default {
            <p class="hint">Opens once the report is submitted.</p>
          }
        }
      </section>
    }
  `,
})
export class InspectionSteps {
  private readonly fs = inject(FetchService);
  private readonly vs = inject(ViewService);

  readonly inspectionUid = input<string>();

  readonly steps = STEPS;
  readonly statusLabel = inspectionStatusLabel;
  readonly outcomeLabel = outcomeLabel;

  readonly view = signal<InspectionStepsView | null>(null);
  readonly loading = signal(false);
  readonly busy = signal(false);

  readonly ended = computed(() =>
    ['APPROVED', 'REJECTED', 'CANCELLED', 'COMPLETED'].includes(this.view()?.status ?? ''),
  );
  readonly memberNames = computed(() => (this.view()?.members ?? []).map((m) => m.name).join(', '));
  readonly when = computed(() => {
    const v = this.view();
    if (!v?.startedAt) return '—';
    return `${dateText(v.startedAt, 'medium')} to ${dateText(v.completedAt, 'medium')}`;
  });

  /** Once started, the Inspect step shows its checklists and evidence. */
  readonly started = computed(() =>
    ['IN_PROGRESS', 'RETURNED', 'SUBMITTED', 'APPROVED', 'REJECTED', 'COMPLETED'].includes(
      this.view()?.status ?? '',
    ),
  );
  /** Answers and evidence can be changed only while it is in progress. */
  readonly working = computed(() => this.view()?.status === 'IN_PROGRESS');
  readonly evidenceList = signal<InspectionEvidence[]>([]);
  readonly evidenceTitle = evidenceTitle;

  constructor() {
    effect(() => {
      const uid = this.inspectionUid();
      if (uid) void this.load(uid);
    });
    // Evidence, items and findings added through the shared forms.
    entityLink$.pipe(takeUntilDestroyed()).subscribe(() => void this.refresh());
  }

  /** May the person do the inspection's work (answer, add evidence)? */
  canWork(): boolean {
    return HasPermissionDirective.hasPermission(WORK_PERMISSIONS);
  }

  /** Whether the inspection allows the action now, and the person may take it. */
  can(action: string): boolean {
    if (!(this.view()?.actions?.includes(action) ?? false)) return false;
    const review = action === 'APPROVE' || action === 'RETURN' || action === 'REJECT';
    return HasPermissionDirective.hasPermission(review ? REVIEW_PERMISSIONS : WORK_PERMISSIONS);
  }

  private stepIndex(): number {
    return ORDER[this.view()?.currentStep ?? 'PLAN'] ?? 0;
  }

  isCurrent(step: StepKey): boolean {
    return this.view()?.currentStep === step;
  }

  isDone(step: StepKey): boolean {
    const v = this.view();
    if (!v) return false;
    // A cancelled inspection finished nothing beyond what it recorded.
    if (v.status === 'CANCELLED') return step === 'PLAN' && !!v.leader;
    return this.stepIndex() > ORDER[step];
  }

  isLater(step: StepKey): boolean {
    return this.stepIndex() < ORDER[step];
  }

  private async load(uid: string): Promise<void> {
    this.loading.set(true);
    try {
      const data = await this.fs.fetch({
        query: INSPECTION_STEPS,
        variables: { inspectionUid: uid },
        showLoading: false,
        fetchPolicy: 'network-only',
      });
      this.view.set(data?.inspectionUid ? (data as InspectionStepsView) : null);
      if (this.started()) await this.loadEvidence(uid);
    } finally {
      this.loading.set(false);
    }
  }

  /** Reads the inspection again after its work changed, so the progress is current. */
  async refresh(): Promise<void> {
    const uid = this.view()?.inspectionUid ?? this.inspectionUid();
    if (uid) await this.load(uid);
  }

  private async loadEvidence(uid: string): Promise<void> {
    const rows = await this.fs.fetch({
      query: INSPECTION_EVIDENCE,
      variables: { inspectionUid: uid },
      showLoading: false,
      fetchPolicy: 'network-only',
    });
    this.evidenceList.set(Array.isArray(rows) ? (rows as InspectionEvidence[]) : []);
  }

  /** The shared upload form: the file is filed as a document and linked in one call. */
  addEvidence(): void {
    const uid = this.view()?.inspectionUid;
    if (!uid) return;
    const comp = { fs: this.fs, vs: this.vs } as unknown as BaseComponent;
    (addEvidenceBtn(comp, uid).click as () => void)();
  }

  removeEvidence(evidence: InspectionEvidence): void {
    this.confirm(`Remove ${evidenceTitle(evidence.attachment?.name) || 'this evidence'}?`, async () => {
      let done = false;
      await this.fs.fetch({
        mutation: REMOVE_INSPECTION_EVIDENCE,
        variables: { uid: evidence.uid },
        notify: true,
        successFn: () => (done = true),
      });
      if (done) await this.refresh();
      return done;
    });
  }

  /** Runs a step; on success shows the inspection as it now stands. */
  private async run(mutation: unknown, variables: Record<string, unknown>): Promise<boolean> {
    if (this.busy()) return false;
    this.busy.set(true);
    try {
      const data = await this.fs.fetch({ mutation, variables, notify: true });
      if (data?.inspectionUid) {
        this.view.set(data as InspectionStepsView);
        inspectionStatus$.next(data);
        if (this.started()) await this.loadEvidence(data.inspectionUid);
        return true;
      }
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  // ------------------------------------------------------------- 1 Plan

  openPlan(): void {
    const v = this.view();
    if (!v) return;
    const close$ = new Subject<void>();
    const person = {
      labelKey: 'name',
      valueKey: 'id',
      fetchParameter: { query: ALL_PEOPLE },
    };
    const form: FormParameters = {
      title: v.leader ? 'Change plan' : 'Plan inspection',
      model: {
        leaderUid: v.leader?.uid,
        memberUids: v.members.map((m) => m.uid),
        startedAt: v.startedAt,
        completedAt: v.completedAt,
        place: v.place,
        contact: v.contact,
        reason: v.reason,
      },
      fields: [
        {
          key: 'leaderUid',
          label: 'Team Leader',
          type: FieldType.select,
          optionsVariables: person,
          validations: [VALIDATOR_REQUIRED],
          class: 'col-span-full',
        },
        {
          key: 'memberUids',
          label: 'Inspectors',
          hint: 'Everyone else going (optional)',
          type: FieldType.multiple_select,
          optionsVariables: person,
          validations: [],
          class: 'col-span-full',
        },
        { key: 'startedAt', label: 'Starts', type: FieldType.dateTime, validations: [VALIDATOR_REQUIRED] },
        { key: 'completedAt', label: 'Ends', type: FieldType.dateTime, validations: [VALIDATOR_REQUIRED] },
        {
          key: 'place',
          label: 'Place',
          hint: 'Where the inspection is done',
          type: FieldType.input,
          validations: [VALIDATOR_REQUIRED],
          class: 'col-span-full',
        },
        {
          key: 'contact',
          label: 'Contact there',
          hint: 'Phone number in full, e.g. 255712345678',
          type: FieldType.input,
          validations: [VALIDATOR_REQUIRED],
        },
        {
          key: 'reason',
          label: 'Reason',
          hint: 'Why it is being inspected',
          type: FieldType.input,
          validations: [VALIDATOR_REQUIRED],
        },
      ],
      closeAction$: close$,
      onSubmit: async (value: Record<string, unknown>) => {
        const memberUids = Array.isArray(value['memberUids']) ? value['memberUids'] : [];
        const input = { ...value, memberUids, inspectionUid: v.inspectionUid };
        if (await this.run(PLAN_INSPECTION, { input })) {
          close$.next();
        }
      },
    };
    this.vs.openModal(FormComponent, form, '36rem', undefined, { maxWidth: '95vw' });
  }

  // ---------------------------------------------------------- 2 Inspect

  start(): void {
    const uid = this.view()?.inspectionUid;
    if (uid) void this.run(START_INSPECTION, { inspectionUid: uid });
  }

  // ----------------------------------------------------------- 3 Report

  openReport(): void {
    const v = this.view();
    if (!v) return;
    const close$ = new Subject<void>();
    const form: FormParameters = {
      title: 'Inspection report',
      model: {
        outcome: v.outcome,
        summary: v.summary,
        conclusion: v.conclusion,
        recommendation: v.recommendation,
      },
      fields: [
        {
          key: 'outcome',
          label: 'Outcome',
          type: FieldType.radioGroup,
          options: OUTCOME_OPTIONS,
          validations: [VALIDATOR_REQUIRED],
          class: 'col-span-full',
        },
        {
          key: 'summary',
          label: 'Summary',
          hint: 'What was inspected and found',
          type: FieldType.textarea,
          validations: [VALIDATOR_REQUIRED],
          class: 'col-span-full',
        },
        {
          key: 'conclusion',
          label: 'Conclusion',
          type: FieldType.textarea,
          validations: [VALIDATOR_REQUIRED],
          class: 'col-span-full',
        },
        {
          key: 'recommendation',
          label: 'Recommendation',
          type: FieldType.textarea,
          validations: [VALIDATOR_REQUIRED],
          class: 'col-span-full',
        },
      ],
      closeAction$: close$,
      onSubmit: async (value: Record<string, unknown>) => {
        const input = { ...value, inspectionUid: v.inspectionUid };
        if (await this.run(SUBMIT_INSPECTION_FINDINGS, { input })) {
          close$.next();
        }
      },
    };
    this.vs.openModal(FormComponent, form, '40rem', undefined, { maxWidth: '95vw' });
  }

  // ---------------------------------------------------------- 4 Decision

  decide(decision: 'APPROVE' | 'RETURN' | 'REJECT'): void {
    const uid = this.view()?.inspectionUid;
    if (!uid) return;
    if (decision === 'APPROVE') {
      void this.run(DECIDE_INSPECTION, { inspectionUid: uid, decision });
      return;
    }
    this.confirm(
      decision === 'RETURN'
        ? 'Return the report to the team?'
        : 'Reject this inspection? It cannot be reopened.',
      () => this.run(DECIDE_INSPECTION, { inspectionUid: uid, decision }),
    );
  }

  cancel(): void {
    const uid = this.view()?.inspectionUid;
    if (!uid) return;
    this.confirm('Cancel this inspection? It cannot be reopened.', () =>
      this.run(CANCEL_INSPECTION, { inspectionUid: uid }),
    );
  }

  /** A small modal with the question as its title; its submit button confirms. */
  private confirm(question: string, action: () => Promise<boolean>): void {
    const close$ = new Subject<void>();
    const form: FormParameters = {
      title: question,
      model: {},
      fields: [],
      closeAction$: close$,
      onSubmit: async () => {
        if (await action()) close$.next();
      },
    };
    this.vs.openModal(FormComponent, form, '26rem', undefined, { maxWidth: '95vw' });
  }
}
