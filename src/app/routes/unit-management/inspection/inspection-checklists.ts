import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';

import { getDisplayName } from '@core/helpers/view.helpers';
import { FetchService } from '@shared/fetch/fetch.service';

import {
  CHECKLISTS_FOR_INSPECTION,
  InspectionAnswer,
  InspectionChecklist,
  InspectionQuestion,
  InspectionQuestionKind,
  SAVE_INSPECTION_ANSWERS,
  STOP_USING_CHECKLIST_FOR_INSPECTION,
  USE_CHECKLIST_FOR_INSPECTION,
} from './inspection-steps.graphql';

const KINDS: { kind: InspectionQuestionKind; label: string; icon: string }[] = [
  { kind: 'YES_NO', label: 'Yes / No', icon: 'check_box' },
  { kind: 'TEXT', label: 'Text', icon: 'notes' },
  { kind: 'NUMBER', label: 'Number', icon: 'pin' },
];

/**
 * One inspection's checklists, with every question and its answer. Ported from
 * NEMC-MP.
 *
 * Each checklist the inspection uses is its own copy of a template, and the
 * answers are given and saved on that copy. Checklists of the inspection's
 * checklist type are suggested; "Use for this inspection" makes the copy.
 * Questions are set up on the checklist itself, under Project Settings.
 */
@Component({
  selector: 'app-inspection-checklists',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatButtonModule,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
  ],
  styles: `
    :host {
      display: block;
      --accent: var(--color-primary, #2e5b44);
      --accent-soft: color-mix(in srgb, var(--accent) 9%, white);
      --line: #e5e7eb;
      --muted: #4b5563;
    }
    .checklists {
      display: flex;
      flex-direction: column;
      gap: 0.6rem;
    }
    details.checklist {
      border: 1px solid var(--line);
      border-radius: 0.75rem;
      background: #fff;
      overflow: hidden;
    }
    details.checklist[open] {
      border-color: color-mix(in srgb, var(--accent) 35%, white);
    }
    details.checklist summary {
      list-style: none;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 0.75rem 1rem;
      background: var(--accent-soft);
    }
    details.checklist summary::-webkit-details-marker {
      display: none;
    }
    details.checklist summary:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: -2px;
    }
    details.checklist .chevron {
      margin-left: auto;
      transition: transform 0.15s ease;
      color: var(--muted);
    }
    details.checklist[open] .chevron {
      transform: rotate(180deg);
    }
    .checklist-body {
      padding: 0.25rem 1rem 1rem;
    }
    .kind {
      margin: 1rem 0 0.5rem;
      font-size: 0.85rem;
      font-weight: 600;
      display: flex;
      align-items: center;
      gap: 0.4rem;
    }
    .kind mat-icon {
      font-size: 18px;
      width: 18px;
      height: 18px;
      color: var(--accent);
    }
    ul.questions {
      list-style: none;
      margin: 0;
      padding: 0;
      border: 1px solid var(--line);
      border-radius: 0.6rem;
    }
    ul.questions li {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      padding: 0.5rem 0.75rem;
    }
    ul.questions li + li {
      border-top: 1px solid #f0f1f3;
    }
    ul.questions li.answer-row {
      flex-wrap: wrap;
      align-items: flex-start;
    }
    ul.questions li.answer-row > span {
      flex: 1 1 16rem;
      padding-top: 0.4rem;
    }
    .answer-field {
      flex: 1 1 18rem;
    }
    .answer-number {
      width: 10rem;
    }
    .yes-no {
      --mat-button-toggle-selected-state-background-color: var(--accent);
      --mat-button-toggle-selected-state-text-color: #fff;
      --mat-button-toggle-shape: 999px;
      font-weight: 600;
    }
    .all-yes {
      margin-left: auto;
      font-weight: 600;
    }
    .chip {
      display: inline-block;
      padding: 0.1rem 0.55rem;
      border-radius: 999px;
      font-size: 0.7rem;
      font-weight: 600;
      letter-spacing: 0.03em;
      background: #fff;
      color: var(--accent);
      border: 1px solid color-mix(in srgb, var(--accent) 30%, white);
    }
    .chip-in-use {
      display: inline-flex;
      align-items: center;
      gap: 0.2rem;
      background: var(--accent);
      color: #fff;
      border-color: var(--accent);
    }
    .chip-in-use mat-icon {
      font-size: 14px;
      width: 14px;
      height: 14px;
    }
    .chip-suggested {
      color: var(--muted);
      border-color: #d1d5db;
    }
    .save-row {
      position: sticky;
      bottom: 0;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: flex-end;
      gap: 0.75rem;
      margin-top: 1rem;
      padding: 0.75rem 0 0.25rem;
      background: #fff;
      border-top: 1px solid #f0f1f3;
    }
    .use-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem 1rem;
      margin-top: 0.75rem;
      padding-bottom: 0.75rem;
      border-bottom: 1px solid #f0f1f3;
    }
    .count {
      font-size: 0.75rem;
      color: var(--muted);
      white-space: nowrap;
    }
    .hint {
      margin: 0;
      font-size: 0.875rem;
      color: var(--muted);
    }
  `,
  template: `
    @if (loading()) {
      <p class="hint" role="status">Loading checklists…</p>
    } @else if (failed()) {
      <p class="hint text-danger" role="status">The checklists could not be loaded.</p>
    } @else {
      <div class="checklists">
        @for (c of list(); track c.id; let first = $first) {
          <details class="checklist" [open]="first">
            <summary>
              <span class="min-w-0">
                <span class="block font-semibold break-words">{{ c.name }}</span>
                @if (c.assignedNumber) {
                  <span class="block text-xs" style="color: var(--muted)">{{ c.assignedNumber }}</span>
                }
              </span>
              @if (c.checklistType) {
                <span class="chip">{{ label(c.checklistType) }}</span>
              }
              @if (c.ownCopy) {
                <span class="chip chip-in-use"><mat-icon aria-hidden="true">check</mat-icon> In use</span>
                <span class="count">{{ answeredCount(c) }} of {{ c.questions?.length ?? 0 }} answered</span>
              } @else if (c.linkUid) {
                <span class="chip chip-suggested">Linked, no copy</span>
                <span class="count">{{ c.questions?.length ?? 0 }} question{{ c.questions?.length === 1 ? '' : 's' }}</span>
              } @else {
                <span class="chip chip-suggested">Suggested</span>
                <span class="count">{{ c.questions?.length ?? 0 }} question{{ c.questions?.length === 1 ? '' : 's' }}</span>
              }
              <mat-icon class="chevron" aria-hidden="true">expand_more</mat-icon>
            </summary>
            <div class="checklist-body">
              <div class="use-row">
                <p class="hint">
                  @if (c.ownCopy) {
                    This inspection's own copy{{ c.templateName ? ' of ' + c.templateName : '' }}.
                    Its answers are saved here and nowhere else.
                  } @else if (c.linkUid) {
                    Linked directly, from before inspections got their own copies.
                    Make its own copy to answer it.
                  } @else {
                    Suggested because it is of this inspection's checklist type.
                    Using it gives the inspection its own copy to answer.
                  }
                </p>
                <span class="flex flex-wrap gap-2">
                  @if (!c.ownCopy && editable()) {
                    <button mat-flat-button color="primary" type="button" [disabled]="linking()" (click)="useChecklist(c)">
                      <mat-icon aria-hidden="true">done_all</mat-icon>
                      {{ c.linkUid ? 'Make its own copy' : 'Use for this inspection' }}
                    </button>
                  }
                  @if (c.linkUid && editable()) {
                    <button mat-stroked-button type="button" class="text-danger" [disabled]="linking()" (click)="stopUsing(c)">
                      <mat-icon aria-hidden="true">remove_done</mat-icon> Stop using
                    </button>
                  }
                </span>
              </div>
              @if (c.description && !c.ownCopy) {
                <p class="hint mt-2">{{ c.description }}</p>
              }
              @for (k of kinds; track k.kind) {
                @let group = ofKind(c.questions, k.kind);
                @if (group.length) {
                  <p class="kind">
                    <mat-icon aria-hidden="true">{{ k.icon }}</mat-icon> {{ k.label }} ({{ group.length }})
                    @if (editable() && c.ownCopy && k.kind === 'YES_NO' && unansweredYesNo(c, group)) {
                      <button mat-stroked-button type="button" class="all-yes" (click)="allYes(c, group)">
                        <mat-icon aria-hidden="true">done_all</mat-icon>
                        All Yes ({{ unansweredYesNo(c, group) }})
                      </button>
                    }
                  </p>
                  <ul class="questions">
                    @for (q of group; track q.uid) {
                      <li [class.answer-row]="c.ownCopy">
                        <span class="min-w-0">
                          {{ q.name }}
                          @if (q.description && q.description !== q.name) {
                            <span class="block text-xs" style="color: var(--muted)">{{ q.description }}</span>
                          }
                        </span>
                        @if (c.ownCopy && q.questionUid && !editable()) {
                          <span class="chip">{{ shownAnswer(q) }}</span>
                        } @else if (c.ownCopy && q.questionUid) {
                          @switch (q.kind) {
                            @case ('YES_NO') {
                              <mat-button-toggle-group
                                class="yes-no"
                                [attr.aria-label]="'Answer: ' + q.name"
                                [value]="answerOf(c, q)"
                                (change)="setAnswer(c, q, $event.value)"
                              >
                                <mat-button-toggle value="true">Yes</mat-button-toggle>
                                <mat-button-toggle value="false">No</mat-button-toggle>
                              </mat-button-toggle-group>
                            }
                            @case ('TEXT') {
                              <mat-form-field appearance="outline" subscriptSizing="dynamic" class="answer-field">
                                <textarea
                                  matInput
                                  rows="2"
                                  [attr.aria-label]="'Answer: ' + q.name"
                                  [value]="answerOf(c, q)"
                                  (input)="setAnswer(c, q, $any($event.target).value)"
                                ></textarea>
                              </mat-form-field>
                            }
                            @case ('NUMBER') {
                              <mat-form-field appearance="outline" subscriptSizing="dynamic" class="answer-number">
                                <input
                                  matInput
                                  type="number"
                                  [attr.aria-label]="'Answer: ' + q.name"
                                  [value]="answerOf(c, q)"
                                  (input)="setAnswer(c, q, $any($event.target).value)"
                                />
                              </mat-form-field>
                            }
                          }
                        }
                      </li>
                    }
                  </ul>
                }
              }
              @if (!c.questions?.length) {
                <p class="hint mt-2">No questions on this checklist yet. Add them to the checklist under Project Settings.</p>
              }
              @if (editable() && c.ownCopy && c.questions?.length) {
                <div class="save-row">
                  <span class="text-sm" style="color: var(--muted)" role="status">
                    @if (changedCount(c)) {
                      {{ changedCount(c) }} unsaved change{{ changedCount(c) === 1 ? '' : 's' }}
                    } @else {
                      All answers saved
                    }
                  </span>
                  <button
                    mat-flat-button
                    color="primary"
                    type="button"
                    [disabled]="!changedCount(c) || saving()"
                    (click)="saveAnswers(c)"
                  >
                    <mat-icon aria-hidden="true">save</mat-icon>
                    {{ saving() ? 'Saving…' : 'Save answers' }}
                  </button>
                </div>
              }
            </div>
          </details>
        } @empty {
          <p class="hint">
            No checklist matches this inspection's checklist type yet. Set one up under Project Settings → Checklists.
          </p>
        }
      </div>
    }
  `,
})
export class InspectionChecklists {
  private readonly fs = inject(FetchService);

  readonly inspectionUid = input.required<string>();
  /** False once the inspection is past In progress: answers are shown, not changed. */
  readonly editable = input(true);
  /** A checklist was taken into use or dropped, or answers were saved. */
  readonly changed = output<void>();

  readonly kinds = KINDS;
  readonly list = signal<InspectionChecklist[]>([]);
  readonly loading = signal(true);
  readonly failed = signal(false);
  /** A use or stop-using in flight. */
  readonly linking = signal(false);
  readonly saving = signal(false);
  /** Answers typed but not saved yet, by checklist id, then question uid. */
  private readonly drafts = signal<Record<string, Record<string, string>>>({});

  constructor() {
    effect(() => {
      const uid = this.inspectionUid();
      if (uid) void untracked(() => this.load(uid, true));
    });
  }

  label(value: string): string {
    return getDisplayName(value) as string;
  }

  ofKind(
    questions: InspectionQuestion[] | null | undefined,
    kind: InspectionQuestionKind,
  ): InspectionQuestion[] {
    return (questions ?? []).filter((q) => q.kind === kind);
  }

  /** A first read shows "Loading"; a re-read keeps the list on screen meanwhile. */
  private async load(inspectionUid: string, first = false): Promise<void> {
    if (first) this.loading.set(true);
    try {
      const result = await this.fs.fetch({
        query: CHECKLISTS_FOR_INSPECTION,
        variables: { inspectionUid },
        showLoading: false,
        fetchPolicy: 'network-only',
      });
      const rows = Array.isArray(result) ? result : result?.data;
      this.failed.set(!Array.isArray(rows));
      this.list.set(Array.isArray(rows) ? (rows as InspectionChecklist[]) : []);
    } catch {
      this.failed.set(true);
      this.list.set([]);
    } finally {
      this.loading.set(false);
    }
  }

  /** The inspection gets its own copy of the checklist, to answer. */
  useChecklist(checklist: InspectionChecklist): Promise<void> {
    return this.changeUse(USE_CHECKLIST_FOR_INSPECTION, checklist);
  }

  /** It stops using it: its unanswered copy is removed. */
  stopUsing(checklist: InspectionChecklist): Promise<void> {
    return this.changeUse(STOP_USING_CHECKLIST_FOR_INSPECTION, checklist);
  }

  /** A saved answer as read: Yes or No, the text, the number, or a dash. */
  shownAnswer(question: InspectionQuestion): string {
    const answer = (question.answer ?? '').trim();
    if (!answer) return '—';
    if (question.kind === 'YES_NO') return answer === 'true' ? 'Yes' : 'No';
    return answer;
  }

  /** What a question's box shows: the unsaved answer, or the saved one. */
  answerOf(checklist: InspectionChecklist, question: InspectionQuestion): string {
    const draft = this.drafts()[checklist.id]?.[question.questionUid ?? ''];
    return draft ?? question.answer ?? '';
  }

  setAnswer(checklist: InspectionChecklist, question: InspectionQuestion, value: string): void {
    if (!question.questionUid) return;
    const uid = question.questionUid;
    this.drafts.update((all) => ({
      ...all,
      [checklist.id]: { ...(all[checklist.id] ?? {}), [uid]: value ?? '' },
    }));
  }

  /** The answers changed from what is saved. */
  private changes(checklist: InspectionChecklist): InspectionAnswer[] {
    const draft = this.drafts()[checklist.id] ?? {};
    return (checklist.questions ?? [])
      .filter(
        (q) =>
          q.questionUid &&
          q.questionUid in draft &&
          (draft[q.questionUid] ?? '') !== (q.answer ?? ''),
      )
      .map((q) => ({ kind: q.kind, questionUid: q.questionUid!, value: draft[q.questionUid!] ?? '' }));
  }

  /** How many Yes/No questions of a group have no answer yet. */
  unansweredYesNo(checklist: InspectionChecklist, group: InspectionQuestion[]): number {
    return group.filter((q) => q.kind === 'YES_NO' && !this.answerOf(checklist, q)).length;
  }

  /**
   * Answers Yes to every Yes/No question not answered yet: one click, then the
   * inspector changes only the exceptions to No. A No already given is kept.
   */
  allYes(checklist: InspectionChecklist, group: InspectionQuestion[]): void {
    for (const q of group) {
      if (q.kind === 'YES_NO' && !this.answerOf(checklist, q)) this.setAnswer(checklist, q, 'true');
    }
  }

  changedCount(checklist: InspectionChecklist): number {
    return this.changes(checklist).length;
  }

  answeredCount(checklist: InspectionChecklist): number {
    return (checklist.questions ?? []).filter(
      (q) => (this.answerOf(checklist, q) ?? '').trim() !== '',
    ).length;
  }

  /** Saves the changed answers on the inspection's copy, then reads it again. */
  async saveAnswers(checklist: InspectionChecklist): Promise<void> {
    const answers = this.changes(checklist);
    if (!answers.length || this.saving()) return;
    this.saving.set(true);
    try {
      let done = false;
      await this.fs.fetch({
        mutation: SAVE_INSPECTION_ANSWERS,
        variables: { inspectionUid: this.inspectionUid(), checklistUid: checklist.id, answers },
        notify: true,
        successFn: () => (done = true),
      });
      if (done) {
        this.drafts.update(({ [checklist.id]: _saved, ...rest }) => rest);
        await this.load(this.inspectionUid());
        this.changed.emit();
      }
    } finally {
      this.saving.set(false);
    }
  }

  /** Runs the use or stop-using, then reads the checklists again. */
  private async changeUse(mutation: unknown, checklist: InspectionChecklist): Promise<void> {
    if (this.linking()) return;
    this.linking.set(true);
    try {
      let done = false;
      await this.fs.fetch({
        mutation,
        variables: { inspectionUid: this.inspectionUid(), checklistUid: checklist.id },
        notify: true,
        successFn: () => (done = true),
      });
      if (done) {
        await this.load(this.inspectionUid());
        this.changed.emit();
      }
    } finally {
      this.linking.set(false);
    }
  }
}
