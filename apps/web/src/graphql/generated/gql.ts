/* eslint-disable */
import * as types from './graphql';
import type { TypedDocumentNode as DocumentNode } from '@graphql-typed-document-node/core';

/**
 * Map of all GraphQL operations in the project.
 *
 * This map has several performance disadvantages:
 * 1. It is not tree-shakeable, so it will include all operations in the project.
 * 2. It is not minifiable, so the string of a GraphQL query will be multiple times inside the bundle.
 * 3. It does not support dead code elimination, so it will add unused operations.
 *
 * Therefore it is highly recommended to use the babel or swc plugin for production.
 * Learn more about it here: https://the-guild.dev/graphql/codegen/plugins/presets/preset-client#reducing-bundle-size
 */
type Documents = {
    "\n  fragment DogFields on Dog {\n    id\n    name\n    breed\n    birthDate\n    size\n    temperament\n    sociability\n  }\n": typeof types.DogFieldsFragmentDoc,
    "\n  query MyDogs {\n    myDogs {\n      items {\n        ...DogFields\n      }\n      nextCursor\n    }\n  }\n": typeof types.MyDogsDocument,
    "\n  mutation CreateDog($input: CreateDogInput!) {\n    createDog(input: $input) {\n      ...DogFields\n    }\n  }\n": typeof types.CreateDogDocument,
    "\n  mutation UpdateDog($id: ID!, $input: UpdateDogInput!) {\n    updateDog(id: $id, input: $input) {\n      ...DogFields\n    }\n  }\n": typeof types.UpdateDogDocument,
    "\n  mutation DeleteDog($id: ID!) {\n    deleteDog(id: $id)\n  }\n": typeof types.DeleteDogDocument,
    "\n  query MyProfile {\n    me {\n      id\n      email\n      displayName\n      bio\n      interests\n      emailVerified\n    }\n  }\n": typeof types.MyProfileDocument,
    "\n  mutation UpdateMyProfile($input: UpdateMeInput!) {\n    updateMe(input: $input) {\n      id\n      email\n      displayName\n      bio\n      interests\n      emailVerified\n    }\n  }\n": typeof types.UpdateMyProfileDocument,
    "\n  query Me {\n    me {\n      id\n      displayName\n    }\n  }\n": typeof types.MeDocument,
};
const documents: Documents = {
    "\n  fragment DogFields on Dog {\n    id\n    name\n    breed\n    birthDate\n    size\n    temperament\n    sociability\n  }\n": types.DogFieldsFragmentDoc,
    "\n  query MyDogs {\n    myDogs {\n      items {\n        ...DogFields\n      }\n      nextCursor\n    }\n  }\n": types.MyDogsDocument,
    "\n  mutation CreateDog($input: CreateDogInput!) {\n    createDog(input: $input) {\n      ...DogFields\n    }\n  }\n": types.CreateDogDocument,
    "\n  mutation UpdateDog($id: ID!, $input: UpdateDogInput!) {\n    updateDog(id: $id, input: $input) {\n      ...DogFields\n    }\n  }\n": types.UpdateDogDocument,
    "\n  mutation DeleteDog($id: ID!) {\n    deleteDog(id: $id)\n  }\n": types.DeleteDogDocument,
    "\n  query MyProfile {\n    me {\n      id\n      email\n      displayName\n      bio\n      interests\n      emailVerified\n    }\n  }\n": types.MyProfileDocument,
    "\n  mutation UpdateMyProfile($input: UpdateMeInput!) {\n    updateMe(input: $input) {\n      id\n      email\n      displayName\n      bio\n      interests\n      emailVerified\n    }\n  }\n": types.UpdateMyProfileDocument,
    "\n  query Me {\n    me {\n      id\n      displayName\n    }\n  }\n": types.MeDocument,
};

/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 *
 *
 * @example
 * ```ts
 * const query = graphql(`query GetUser($id: ID!) { user(id: $id) { name } }`);
 * ```
 *
 * The query argument is unknown!
 * Please regenerate the types.
 */
export function graphql(source: string): unknown;

/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  fragment DogFields on Dog {\n    id\n    name\n    breed\n    birthDate\n    size\n    temperament\n    sociability\n  }\n"): (typeof documents)["\n  fragment DogFields on Dog {\n    id\n    name\n    breed\n    birthDate\n    size\n    temperament\n    sociability\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query MyDogs {\n    myDogs {\n      items {\n        ...DogFields\n      }\n      nextCursor\n    }\n  }\n"): (typeof documents)["\n  query MyDogs {\n    myDogs {\n      items {\n        ...DogFields\n      }\n      nextCursor\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateDog($input: CreateDogInput!) {\n    createDog(input: $input) {\n      ...DogFields\n    }\n  }\n"): (typeof documents)["\n  mutation CreateDog($input: CreateDogInput!) {\n    createDog(input: $input) {\n      ...DogFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateDog($id: ID!, $input: UpdateDogInput!) {\n    updateDog(id: $id, input: $input) {\n      ...DogFields\n    }\n  }\n"): (typeof documents)["\n  mutation UpdateDog($id: ID!, $input: UpdateDogInput!) {\n    updateDog(id: $id, input: $input) {\n      ...DogFields\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation DeleteDog($id: ID!) {\n    deleteDog(id: $id)\n  }\n"): (typeof documents)["\n  mutation DeleteDog($id: ID!) {\n    deleteDog(id: $id)\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query MyProfile {\n    me {\n      id\n      email\n      displayName\n      bio\n      interests\n      emailVerified\n    }\n  }\n"): (typeof documents)["\n  query MyProfile {\n    me {\n      id\n      email\n      displayName\n      bio\n      interests\n      emailVerified\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation UpdateMyProfile($input: UpdateMeInput!) {\n    updateMe(input: $input) {\n      id\n      email\n      displayName\n      bio\n      interests\n      emailVerified\n    }\n  }\n"): (typeof documents)["\n  mutation UpdateMyProfile($input: UpdateMeInput!) {\n    updateMe(input: $input) {\n      id\n      email\n      displayName\n      bio\n      interests\n      emailVerified\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Me {\n    me {\n      id\n      displayName\n    }\n  }\n"): (typeof documents)["\n  query Me {\n    me {\n      id\n      displayName\n    }\n  }\n"];

export function graphql(source: string) {
  return (documents as any)[source] ?? {};
}

export type DocumentType<TDocumentNode extends DocumentNode<any, any>> = TDocumentNode extends DocumentNode<  infer TType,  any>  ? TType  : never;