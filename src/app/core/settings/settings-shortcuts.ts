import { SYSTEM_SHORTCUTS } from './app-shortcuts';
import type { DetailsParameter } from '@shared/components/details/details.interface';
import type { SettingsService } from './settings.service';
import { inHtml } from '@shared/components/view-component/view.helpers';

// The dialogs below are imported on demand. A static import here put the details
// component, and through it the data grid, exceljs, jspdf and the PDF viewer, in
// the startup bundle of every page, only to serve two keyboard shortcuts.
export const viewIcons = async (st: SettingsService) => {
  const { IconsViewerComponent } = await import('@shared/components/icon/icons-viewer.component');
  st.vs.openModal(IconsViewerComponent, null, '90%');
};

export const toggleDarkMode = (st: SettingsService) => {
  st.setSettings({ theme: st.settings$.value.theme === 'dark' ? 'light' : 'dark' });
};

export const showShortCuts = async (st: SettingsService) => {
  let shortcutsByType = [];
  const keys = Object.keys(SYSTEM_SHORTCUTS);
  const shortcuts = Object.values(SYSTEM_SHORTCUTS).map((s, i) => ({ ...s, key: keys[i] }));

  const allTypes = [...new Set(shortcuts.map((v) => v.type))];

  const keyClass = `text-primary size-[35px] flex justify-center items-center bg-primary/20 rounded-full border-3 `;

  const typeShortcuts_ = (type: any) => {
    return shortcuts
      .filter((s) => s.type === type)
      .map((s) => `${inHtml(s.key, keyClass)} ${inHtml('=>', 'very-faded px-3')}  ${s.name}`);
  };

  shortcutsByType = allTypes.map((type) => ({ name: type, shortcuts: typeShortcuts_(type) }));

  const data: Partial<DetailsParameter> = {
    entity: { shortcutsByType },
    title: 'Shortcuts',
    expandLists: true,
    showArraysHeaders: false,
    stringArrayIndexClass: 'ps-2 faded', // avoid stylized index listing the
  };

  const { DetailsComponent } = await import('@shared/components/details/details.component');
  return st.vs.openModal(DetailsComponent, data, '70%');
};
