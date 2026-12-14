import { graphql } from '@/graphql/generated';

/** The signed-in owner's profile, as the profile screen shows it. */
export const MY_PROFILE_QUERY = graphql(`
  query MyProfile {
    me {
      id
      email
      displayName
      bio
      interests
      emailVerified
    }
  }
`);

/** Returns the same fields, so Apollo's cache (keyed `Me:<id>`) updates the screen in place. */
export const UPDATE_MY_PROFILE_MUTATION = graphql(`
  mutation UpdateMyProfile($input: UpdateMeInput!) {
    updateMe(input: $input) {
      id
      email
      displayName
      bio
      interests
      emailVerified
    }
  }
`);
