import { gql } from '@apollo/client/core';

import { READ_ATTACHMENT } from '@shared/components/generic-form/attachment/attachment.graphql';
import { FetchService } from '@shared/fetch/fetch.service';
import { responseGqlFields } from '@shared/fetch/graphql.constants';

/**
 * What the portal's Projects pages read, beyond the application reads in
 * apply-fields.ts: the pictures of a project and of a unit, and submitting an
 * application straight from a unit.
 */

/** A picture of a project or a unit: one of its IMAGE attachments. */
export interface ApplicationPicture {
  uid: string;
  name?: string | null;
  filePath: string;
}

/** The IMAGE attachments of a project's land and buildings. */
export const APPLICATION_PROJECT_PICTURES = gql`
  query applicationProjectPictures($projectUid: String) {
    applicationProjectPictures(projectUid: $projectUid) {
      uid
      name
      filePath
    }
  }
`;

/** A unit's own IMAGE attachments. */
export const APPLICATION_UNIT_PICTURES = gql`
  query applicationUnitPictures($unitUid: String) {
    applicationUnitPictures(unitUid: $unitUid) {
      uid
      name
      filePath
    }
  }
`;

/** Made and submitted in one go: everything was chosen on the project page. */
export const SUBMIT_APPLICATION_FOR_UNIT = gql`
  mutation submitApplication(
    $workflowDefinitionUid: String
    $description: String
    $unitUid: String
    $feeUid: String
    $leaseDetails: LeaseApplicationDtoInput
    $installmentMonths: Int
  ) {
    submitApplication(
      workflowDefinitionUid: $workflowDefinitionUid
      description: $description
      unitUid: $unitUid
      feeUid: $feeUid
      leaseDetails: $leaseDetails
      installmentMonths: $installmentMonths
    ) {
      ${responseGqlFields(`
        id
        assignedNumber
      `)}
    }
  }
`;

/**
 * A picture as something an <img> can show: the file is read through the
 * attachment store (readAttachment) and returned as a data URI. Null when it
 * cannot be read, so the page shows the rest without it.
 */
export async function pictureSource(fs: FetchService, filePath: string): Promise<string | null> {
  try {
    const res = await fs.fetch({
      query: READ_ATTACHMENT,
      variables: { filePath },
      list: false,
      notifyError: false,
      showLoading: false,
    });
    const data: string | undefined = res?.data ?? undefined;
    if (data && data.startsWith('data:')) return data;
    const raw: string | undefined = res?.dataBinary ?? data;
    if (!raw) return null;
    return `data:${res?.mediaType || 'image/jpeg'};base64,${raw}`;
  } catch {
    return null;
  }
}
