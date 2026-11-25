import { ChangeDetectionStrategy, Component, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';

import { BaseComponent } from '@shared/components/base-componet/base-component';
import { NoContentComponent } from '@shared/components/no-content/no-content.component';
import { PageHeaderComponent } from '@shared/components/page-header/page-header.component';
import { APPLICATION_PROJECTS, ApplicationProject } from '../applications/apply-fields';
import {
  APPLICATION_PROJECT_PICTURES,
  ApplicationPicture,
  pictureSource,
} from './portal-projects.shared';

/** A project's box: the project, and its first picture once it has loaded. */
interface ProjectCard extends ApplicationProject {
  picture?: string | null;
}

/**
 * Where an applicant lands after signing in: the projects with units open for
 * applications, as boxes, in the system's page header, empty state and buttons.
 * Each opens the project's page, where its houses are previewed and a unit is
 * applied for.
 */
@Component({
  selector: 'app-portal-projects',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageHeaderComponent, NoContentComponent, MatButtonModule, MatIconModule, RouterLink],
  template: `
    <div class="size-full flex-1 flex flex-col gap-3 overflow-y-auto pb-6">
      <page-header [title]="title" [subtitle]="subtitle" />

      @if (loading()) {
        <no-content label="Loading the projects…" icon="apartment" [slim]="true" />
      } @else if (!projects().length) {
        <no-content label="No project has units open for applications at the moment. Please check again later." icon="apartment" />
      } @else {
        <ul class="m-0 p-0 list-none grid gap-3 grid-cols-1 sm:grid-cols-2 xl:grid-cols-3">
          @for (project of projects(); track project.id) {
            <li class="flex flex-col overflow-hidden rounded-lg bg-white">
              <div class="relative h-44 bg-gradient-to-br from-primary-800 to-primary-500">
                @if (project.picture) {
                  <img class="absolute inset-0 size-full object-cover" [src]="project.picture" [alt]="'Picture of ' + project.name" />
                } @else {
                  <mat-icon class="absolute inset-0 m-auto !size-16 !text-[64px] text-white/40" aria-hidden="true">apartment</mat-icon>
                }
              </div>
              <div class="flex flex-1 flex-col gap-1 p-4">
                <h2 class="m-0 text-base font-semibold text-gray-900">{{ project.name }}</h2>
                @if (project.assignedNumber) {
                  <p class="m-0 text-xs text-gray-500">{{ project.assignedNumber }}</p>
                }
                <p class="m-0 text-sm text-gray-700">
                  <b>{{ project.units }}</b> {{ project.units === 1 ? 'unit' : 'units' }} open for applications
                </p>
                <a mat-flat-button color="primary" class="!mt-3 self-start" [routerLink]="[project.id]" [attr.aria-label]="'View project ' + project.name">
                  View project
                  <mat-icon iconPositionEnd>arrow_forward</mat-icon>
                </a>
              </div>
            </li>
          }
        </ul>
      }
    </div>
  `,
})
export class PortalProjects extends BaseComponent implements OnInit {
  override title = 'Projects';
  override subtitle = 'Choose a project to see its houses and apply for a unit';

  readonly projects = signal<ProjectCard[]>([]);
  readonly loading = signal(true);

  async ngOnInit(): Promise<void> {
    try {
      const list = await this.fs.fetch({ query: APPLICATION_PROJECTS, list: true, fetchPolicy: 'network-only' });
      this.projects.set(Array.isArray(list) ? list : []);
    } finally {
      this.loading.set(false);
    }
    // Pictures after the boxes are shown, each as it arrives.
    for (const project of this.projects()) {
      void this.loadPicture(project.id);
    }
  }

  private async loadPicture(projectUid: string): Promise<void> {
    const pictures = await this.fs.fetch({
      query: APPLICATION_PROJECT_PICTURES,
      variables: { projectUid },
      list: true,
      notifyError: false,
      showLoading: false,
    });
    const first = (Array.isArray(pictures) ? pictures : [])[0] as ApplicationPicture | undefined;
    if (!first) return;
    const picture = await pictureSource(this.fs, first.filePath);
    if (!picture) return;
    this.projects.update((all) => all.map((p) => (p.id === projectUid ? { ...p, picture } : p)));
  }
}
