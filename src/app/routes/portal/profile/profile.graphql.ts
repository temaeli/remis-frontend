import { gql } from '@apollo/client/core';
import { responseGqlFields } from '@shared/fetch/graphql.constants';

/**
 * The signed-in person's own profile (backend: MyProfileController). Nothing
 * here takes a person's id: every query and mutation acts on whoever is
 * signed in.
 */

export type Gender = 'MALE' | 'FEMALE';

export type IdentificationType = 'NIN' | 'ZANID' | 'DRIVING_LICENSE' | 'CUSTOM';

export interface MyProfileDetails {
  uid: string;
  firstName?: string;
  secondName?: string;
  thirdName?: string;
  fullName?: string;
  email?: string;
  mobileNumber?: string;
  gender?: Gender;
  local?: boolean;
  verified?: boolean;
  active?: boolean;

  identificationUid?: string;
  identificationType?: IdentificationType;
  identificationNumber?: string;

  addressUid?: string;
  postalAddress?: string;
  physicalAddress?: string;

  countryUid?: string;
  countryName?: string;

  streetUid?: string;
  streetName?: string;
  wardUid?: string;
  wardName?: string;
  councilUid?: string;
  councilName?: string;
  districtUid?: string;
  districtName?: string;
  regionUid?: string;
  regionName?: string;

  tinUid?: string;
  tinNumber?: string;
  tinLocal?: boolean;
  tinVerified?: boolean;
}

export interface ProfileCompleteness {
  complete: boolean;
  missing: string[];
}

export interface LocationOption {
  uid: string;
  name: string;
}

export type LocationLevel = 'COUNTRY' | 'REGION' | 'DISTRICT' | 'COUNCIL' | 'WARD' | 'STREET';

export interface MyAttachment {
  uid: string;
  attachmentUid: string;
  name: string;
  attachmentType: string;
  url: string;
  createdAt?: string;
}

export interface MyBusinessName {
  uid: string;
  businessNameUid: string;
  assignedNumber?: string;
  name: string;
  description?: string;
  email?: string;
  mobileNumber?: string;
  local?: boolean;
  verified?: boolean;
  bioDataType?: string;
  party?: string;
}

export interface MyDeclaration {
  uid: string;
  name: string;
  description?: string;
  subcategoryName?: string;
  accepted: boolean;
  acceptedAt?: string;
}

const PROFILE_FIELDS = `
  uid
  firstName
  secondName
  thirdName
  fullName
  email
  mobileNumber
  gender
  local
  verified
  active
  identificationUid
  identificationType
  identificationNumber
  addressUid
  postalAddress
  physicalAddress
  countryUid
  countryName
  streetUid
  streetName
  wardUid
  wardName
  councilUid
  councilName
  districtUid
  districtName
  regionUid
  regionName
  tinUid
  tinNumber
  tinLocal
  tinVerified
`;

export const MY_PROFILE_DETAILS = gql`
  query myProfileDetails {
    myProfileDetails {
      ${responseGqlFields(PROFILE_FIELDS)}
    }
  }
`;

export const MY_PROFILE_COMPLETENESS = gql`
  query myProfileCompleteness {
    myProfileCompleteness {
      complete
      missing
    }
  }
`;

export const MY_PROFILE_LOCATIONS = gql`
  query myProfileLocations($level: String, $parentUid: String) {
    myProfileLocations(level: $level, parentUid: $parentUid) {
      uid
      name
    }
  }
`;

export const SAVE_MY_PERSONAL_DETAILS = gql`
  mutation saveMyPersonalDetails($input: MyPersonalDetailsDtoInput) {
    saveMyPersonalDetails(input: $input) {
      ${responseGqlFields(PROFILE_FIELDS)}
    }
  }
`;

export const SAVE_MY_CONTACT_DETAILS = gql`
  mutation saveMyContactDetails($input: MyContactDetailsDtoInput) {
    saveMyContactDetails(input: $input) {
      ${responseGqlFields(PROFILE_FIELDS)}
    }
  }
`;

export const SAVE_MY_TIN = gql`
  mutation saveMyTin($tinNumber: String, $local: Boolean) {
    saveMyTin(tinNumber: $tinNumber, local: $local) {
      ${responseGqlFields(PROFILE_FIELDS)}
    }
  }
`;

const ATTACHMENT_FIELDS = `
  uid
  attachmentUid
  name
  attachmentType
  url
  createdAt
`;

export const MY_ATTACHMENTS = gql`
  query myAttachments {
    myAttachments {
      ${ATTACHMENT_FIELDS}
    }
  }
`;

export const ADD_MY_ATTACHMENT = gql`
  mutation addMyAttachment($attachmentType: AttachmentType, $title: String, $url: String) {
    addMyAttachment(attachmentType: $attachmentType, title: $title, url: $url) {
      ${responseGqlFields(ATTACHMENT_FIELDS)}
    }
  }
`;

export const REMOVE_MY_ATTACHMENT = gql`
  mutation removeMyAttachment($uid: String) {
    removeMyAttachment(uid: $uid) {
      ${responseGqlFields(ATTACHMENT_FIELDS)}
    }
  }
`;

const BUSINESS_NAME_FIELDS = `
  uid
  businessNameUid
  assignedNumber
  name
  description
  email
  mobileNumber
  local
  verified
  bioDataType
  party
`;

export const MY_BUSINESS_NAMES = gql`
  query myBusinessNames {
    myBusinessNames {
      ${BUSINESS_NAME_FIELDS}
    }
  }
`;

export const SAVE_MY_BUSINESS_NAME = gql`
  mutation saveMyBusinessName($input: MyBusinessNameDtoInput) {
    saveMyBusinessName(input: $input) {
      ${responseGqlFields(BUSINESS_NAME_FIELDS)}
    }
  }
`;

export const REMOVE_MY_BUSINESS_NAME = gql`
  mutation removeMyBusinessName($uid: String) {
    removeMyBusinessName(uid: $uid) {
      ${responseGqlFields(BUSINESS_NAME_FIELDS)}
    }
  }
`;

const DECLARATION_FIELDS = `
  uid
  name
  description
  subcategoryName
  accepted
  acceptedAt
`;

export const MY_DECLARATIONS = gql`
  query myDeclarations {
    myDeclarations {
      ${DECLARATION_FIELDS}
    }
  }
`;

export const ACCEPT_MY_DECLARATION = gql`
  mutation acceptMyDeclaration($declarationUid: String) {
    acceptMyDeclaration(declarationUid: $declarationUid) {
      ${responseGqlFields(DECLARATION_FIELDS)}
    }
  }
`;
