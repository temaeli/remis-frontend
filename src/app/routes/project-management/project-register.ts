import { Subject } from 'rxjs';

import { BaseComponent } from '@shared/components/base-componet/base-component';
import { FormComponent } from '@shared/components/generic-form/form.component';
import { FormParameters } from '@shared/components/generic-form/form.interface';
import { VALIDATOR_REQUIRED } from '@shared/components/generic-form/form-constants';
import { FieldType, FormStepper } from '@shared/components/generic-form/field.interface';
import { ActionButton } from '@shared/components/action-buttons/action-buttons.inteface';
import { navigateRelativeTo } from '@shared/components/view-component/view.helpers';
import { LookupModule } from '@shared/lookup';

import {
  addProjectPerson,
  loadTeamNames,
  recordProjectStatus,
  TeamMember,
  teamMemberFields,
} from './project-actions';

/**
 * New Project: one stepped form instead of a project screen, then a people
 * screen, then a status screen.
 *
 *   Project → When → Team
 *
 * Saving creates the project, adds each team member, and records its first
 * status, Draft. There is no single backend call for all three, so they are
 * saved one after another; if a team member fails, the project is still
 * created and the page says who was not added.
 *
 * The backend generates the project number. The project name and description
 * are required.
 */

const PROJECT_KEYS = [
  'name',
  'description',
  'startedAt',
  'endedAt',
];

export function newProjectBtn(comp: BaseComponent, lookup: LookupModule): ActionButton {
  return {
    icon: 'add',
    label: 'New Project',
    class: 'btn-add-primary',
    click: () => openNewProjectForm(comp, lookup),
    permissions: lookup.upsertPermissions,
  };
}

async function openNewProjectForm(comp: BaseComponent, lookup: LookupModule): Promise<void> {
  const close$ = new Subject<void>();
  const steps: FormStepper[] = [
    { name: 'Project', icon: 'suitcase', keys: ['name', 'description'] },
    { name: 'When', icon: 'calendar', keys: ['startedAt', 'endedAt'] },
    { name: 'Team', icon: 'users', keys: ['team'], optional: true, submitLabel: 'Create Project' },
  ];

  const formParameter: FormParameters = {
    title: 'New Project',
    model: {},
    closeAction$: close$,
    formSteppers: steps,
    stepperAppearance: 'fill',
    fields: [
      {
        key: 'name',
        label: 'Name',
        type: FieldType.input,
        validations: [VALIDATOR_REQUIRED],
        class: 'col-span-full',
      },
      {
        key: 'description',
        label: 'Description',
        type: FieldType.textarea,
        rows: 3,
        validations: [VALIDATOR_REQUIRED],
        class: 'col-span-full',
      },
      {
        key: 'startedAt',
        label: 'Start Date',
        type: FieldType.date,
        validations: [VALIDATOR_REQUIRED],
        class: 'col-span-full md:col-span-1',
      },
      {
        // The table requires it; the planned finish, which can be changed later.
        key: 'endedAt',
        label: 'Planned End Date',
        hint: 'Can be changed later',
        type: FieldType.date,
        validations: [VALIDATOR_REQUIRED],
        class: 'col-span-full md:col-span-1',
      },
      {
        key: 'team',
        label: 'Team',
        icon: 'users',
        type: FieldType.formGroupArray,
        class: 'col-span-full',
        hint: 'Optional. Each person needs a position. A blank row is skipped.',
        // Not required: the step always shows one row, and a project with no
        // team yet must still save.
        fields: teamMemberFields(false),
      },
    ],
    onSubmit: async (value: Record<string, unknown>) => {
      await createProject(comp, lookup, value, close$);
    },
  };

  comp.vs?.openModal(FormComponent, formParameter, '90%', '90vh', { maxWidth: '1000px' });
}

const isBlank = (m: TeamMember) => !m.personUid && !m.positionUid;
const isComplete = (m: TeamMember) => !!m.personUid && !!m.positionUid;

async function createProject(
  comp: BaseComponent,
  lookup: LookupModule,
  value: Record<string, unknown>,
  close$: Subject<void>,
): Promise<void> {
  const team = ((value['team'] as TeamMember[]) ?? []).filter((m) => m && !isBlank(m));
  if (team.some((m) => !isComplete(m))) {
    comp.notify.error('Each team member needs a person and a position.');
    return;
  }

  const input = Object.fromEntries(PROJECT_KEYS.map((key) => [key, value[key]]));
  const name = String(input['name'] ?? '').trim();
  input['name'] = name;
  input['description'] = String(input['description'] ?? '').trim();

  const saved = await comp.fs.fetch({
    notify: false,
    mapData: false,
    mutation: lookup.gql.save,
    variables: { input },
  });
  const projectUid: string | undefined = saved?.data?.id;
  if (!projectUid) return;

  const project = { id: projectUid, name };
  const names = team.length ? await loadTeamNames(comp) : { people: {}, positions: {} };
  const missed: string[] = [];
  for (const member of team) {
    if (!(await addProjectPerson(comp, project, member, names))) {
      missed.push(names.people[member.personUid ?? ''] ?? 'a team member');
    }
  }
  await recordProjectStatus(comp, projectUid, 'DRAFT');

  if (missed.length) {
    comp.notify.warn(`Project created, but not added to the team: ${missed.join(', ')}.`);
  } else {
    comp.notify.success(`Project "${name}" created`);
  }

  lookup.changed$.next(saved.data);
  close$.next();
  navigateRelativeTo(comp, lookup.slug, projectUid);
}
