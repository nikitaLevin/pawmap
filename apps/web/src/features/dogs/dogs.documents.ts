import { graphql } from '@/graphql/generated';

/** Every field a card and the edit form need; mutations return it so the cache updates in place. */
export const DOG_FIELDS_FRAGMENT = graphql(`
  fragment DogFields on Dog {
    id
    name
    breed
    birthDate
    size
    temperament
    sociability
  }
`);

/**
 * The owner's dogs. Without `first` the API sends a full page (DOGS_PER_OWNER_MAX), which is
 * every dog an owner can have, so `nextCursor` is always null here and there is no "load more".
 */
export const MY_DOGS_QUERY = graphql(`
  query MyDogs {
    myDogs {
      items {
        ...DogFields
      }
      nextCursor
    }
  }
`);

export const CREATE_DOG_MUTATION = graphql(`
  mutation CreateDog($input: CreateDogInput!) {
    createDog(input: $input) {
      ...DogFields
    }
  }
`);

export const UPDATE_DOG_MUTATION = graphql(`
  mutation UpdateDog($id: ID!, $input: UpdateDogInput!) {
    updateDog(id: $id, input: $input) {
      ...DogFields
    }
  }
`);

export const DELETE_DOG_MUTATION = graphql(`
  mutation DeleteDog($id: ID!) {
    deleteDog(id: $id)
  }
`);
