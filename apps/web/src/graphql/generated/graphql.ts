/* eslint-disable */
import type { TypedDocumentNode as DocumentNode } from '@graphql-typed-document-node/core';
/** Internal type. DO NOT USE DIRECTLY. */
type Exact<T extends { [key: string]: unknown }> = { [K in keyof T]: T[K] };
/** Internal type. DO NOT USE DIRECTLY. */
export type Incremental<T> = T | { [P in keyof T]?: P extends ' $fragmentName' | '__typename' ? T[P] : never };
/** BREEDS in shared-types. */
export type Breed =
  | 'australian_shepherd'
  | 'beagle'
  | 'bernese_mountain_dog'
  | 'bichon_frise'
  | 'border_collie'
  | 'boxer'
  | 'cavalier_king_charles_spaniel'
  | 'chihuahua'
  | 'cocker_spaniel'
  | 'dachshund'
  | 'dalmatian'
  | 'french_bulldog'
  | 'german_shepherd'
  | 'golden_retriever'
  | 'great_dane'
  | 'greyhound'
  | 'havanese'
  | 'husky'
  | 'jack_russell_terrier'
  | 'labradoodle'
  | 'labrador_retriever'
  | 'maltese'
  | 'miniature_schnauzer'
  | 'mixed'
  | 'other'
  | 'pomeranian'
  | 'poodle'
  | 'pug'
  | 'rhodesian_ridgeback'
  | 'rottweiler'
  | 'shiba_inu'
  | 'shih_tzu'
  | 'staffordshire_bull_terrier'
  | 'vizsla'
  | 'weimaraner'
  | 'west_highland_white_terrier'
  | 'whippet'
  | 'yorkshire_terrier';

export type CreateDogInput = {
  /** `YYYY-MM-DD`, not in the future. */
  birthDate?: string | null | undefined;
  breed: Breed;
  name: string;
  size: DogSize;
  sociability: DogSociability;
  temperament?: Array<Temperament> | null | undefined;
};

export type DogSize =
  | 'giant'
  | 'large'
  | 'medium'
  | 'small';

/** How well the dog gets on with other dogs. */
export type DogSociability =
  | 'friendly'
  | 'not_friendly'
  | 'selective';

/** An owner interest from the shared list (INTERESTS in shared-types). */
export type Interest =
  | 'agility'
  | 'dog_friendly_cafes'
  | 'dog_parks'
  | 'fetch'
  | 'hiking'
  | 'long_walks'
  | 'photography'
  | 'puppy_playdates'
  | 'running'
  | 'swimming'
  | 'training'
  | 'travel';

/** TEMPERAMENTS in shared-types. */
export type Temperament =
  | 'calm'
  | 'cuddly'
  | 'curious'
  | 'energetic'
  | 'gentle'
  | 'independent'
  | 'playful'
  | 'protective'
  | 'shy'
  | 'vocal';

/** A partial update; only birthDate can be null. */
export type UpdateDogInput = {
  birthDate?: string | null | undefined;
  breed?: Breed | null | undefined;
  name?: string | null | undefined;
  size?: DogSize | null | undefined;
  sociability?: DogSociability | null | undefined;
  temperament?: Array<Temperament> | null | undefined;
};

/** A partial update of the own profile. */
export type UpdateMeInput = {
  /** Plain text; null or blank clears it. */
  bio?: string | null | undefined;
  displayName?: string | null | undefined;
  interests?: Array<Interest> | null | undefined;
};

export type DogFieldsFragment = { id: string, name: string, breed: Breed, birthDate: string | null, size: DogSize, temperament: Array<Temperament>, sociability: DogSociability };

export type MyDogsQueryVariables = Exact<{ [key: string]: never; }>;


export type MyDogsQuery = { myDogs: { nextCursor: string | null, items: Array<{ id: string, name: string, breed: Breed, birthDate: string | null, size: DogSize, temperament: Array<Temperament>, sociability: DogSociability }> } };

export type CreateDogMutationVariables = Exact<{
  input: CreateDogInput;
}>;


export type CreateDogMutation = { createDog: { id: string, name: string, breed: Breed, birthDate: string | null, size: DogSize, temperament: Array<Temperament>, sociability: DogSociability } };

export type UpdateDogMutationVariables = Exact<{
  id: string;
  input: UpdateDogInput;
}>;


export type UpdateDogMutation = { updateDog: { id: string, name: string, breed: Breed, birthDate: string | null, size: DogSize, temperament: Array<Temperament>, sociability: DogSociability } };

export type DeleteDogMutationVariables = Exact<{
  id: string;
}>;


export type DeleteDogMutation = { deleteDog: boolean };

export type MyProfileQueryVariables = Exact<{ [key: string]: never; }>;


export type MyProfileQuery = { me: { id: string, email: string, displayName: string, bio: string | null, interests: Array<Interest>, emailVerified: boolean } };

export type UpdateMyProfileMutationVariables = Exact<{
  input: UpdateMeInput;
}>;


export type UpdateMyProfileMutation = { updateMe: { id: string, email: string, displayName: string, bio: string | null, interests: Array<Interest>, emailVerified: boolean } };

export type MeQueryVariables = Exact<{ [key: string]: never; }>;


export type MeQuery = { me: { id: string, displayName: string } };

export const DogFieldsFragmentDoc = {"kind":"Document","definitions":[{"kind":"FragmentDefinition","name":{"kind":"Name","value":"DogFields"},"typeCondition":{"kind":"NamedType","name":{"kind":"Name","value":"Dog"}},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"id"}},{"kind":"Field","name":{"kind":"Name","value":"name"}},{"kind":"Field","name":{"kind":"Name","value":"breed"}},{"kind":"Field","name":{"kind":"Name","value":"birthDate"}},{"kind":"Field","name":{"kind":"Name","value":"size"}},{"kind":"Field","name":{"kind":"Name","value":"temperament"}},{"kind":"Field","name":{"kind":"Name","value":"sociability"}}]}}]} as unknown as DocumentNode<DogFieldsFragment, unknown>;
export const MyDogsDocument = {"kind":"Document","definitions":[{"kind":"OperationDefinition","operation":"query","name":{"kind":"Name","value":"MyDogs"},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"myDogs"},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"items"},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"FragmentSpread","name":{"kind":"Name","value":"DogFields"}}]}},{"kind":"Field","name":{"kind":"Name","value":"nextCursor"}}]}}]}},{"kind":"FragmentDefinition","name":{"kind":"Name","value":"DogFields"},"typeCondition":{"kind":"NamedType","name":{"kind":"Name","value":"Dog"}},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"id"}},{"kind":"Field","name":{"kind":"Name","value":"name"}},{"kind":"Field","name":{"kind":"Name","value":"breed"}},{"kind":"Field","name":{"kind":"Name","value":"birthDate"}},{"kind":"Field","name":{"kind":"Name","value":"size"}},{"kind":"Field","name":{"kind":"Name","value":"temperament"}},{"kind":"Field","name":{"kind":"Name","value":"sociability"}}]}}]} as unknown as DocumentNode<MyDogsQuery, MyDogsQueryVariables>;
export const CreateDogDocument = {"kind":"Document","definitions":[{"kind":"OperationDefinition","operation":"mutation","name":{"kind":"Name","value":"CreateDog"},"variableDefinitions":[{"kind":"VariableDefinition","variable":{"kind":"Variable","name":{"kind":"Name","value":"input"}},"type":{"kind":"NonNullType","type":{"kind":"NamedType","name":{"kind":"Name","value":"CreateDogInput"}}}}],"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"createDog"},"arguments":[{"kind":"Argument","name":{"kind":"Name","value":"input"},"value":{"kind":"Variable","name":{"kind":"Name","value":"input"}}}],"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"FragmentSpread","name":{"kind":"Name","value":"DogFields"}}]}}]}},{"kind":"FragmentDefinition","name":{"kind":"Name","value":"DogFields"},"typeCondition":{"kind":"NamedType","name":{"kind":"Name","value":"Dog"}},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"id"}},{"kind":"Field","name":{"kind":"Name","value":"name"}},{"kind":"Field","name":{"kind":"Name","value":"breed"}},{"kind":"Field","name":{"kind":"Name","value":"birthDate"}},{"kind":"Field","name":{"kind":"Name","value":"size"}},{"kind":"Field","name":{"kind":"Name","value":"temperament"}},{"kind":"Field","name":{"kind":"Name","value":"sociability"}}]}}]} as unknown as DocumentNode<CreateDogMutation, CreateDogMutationVariables>;
export const UpdateDogDocument = {"kind":"Document","definitions":[{"kind":"OperationDefinition","operation":"mutation","name":{"kind":"Name","value":"UpdateDog"},"variableDefinitions":[{"kind":"VariableDefinition","variable":{"kind":"Variable","name":{"kind":"Name","value":"id"}},"type":{"kind":"NonNullType","type":{"kind":"NamedType","name":{"kind":"Name","value":"ID"}}}},{"kind":"VariableDefinition","variable":{"kind":"Variable","name":{"kind":"Name","value":"input"}},"type":{"kind":"NonNullType","type":{"kind":"NamedType","name":{"kind":"Name","value":"UpdateDogInput"}}}}],"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"updateDog"},"arguments":[{"kind":"Argument","name":{"kind":"Name","value":"id"},"value":{"kind":"Variable","name":{"kind":"Name","value":"id"}}},{"kind":"Argument","name":{"kind":"Name","value":"input"},"value":{"kind":"Variable","name":{"kind":"Name","value":"input"}}}],"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"FragmentSpread","name":{"kind":"Name","value":"DogFields"}}]}}]}},{"kind":"FragmentDefinition","name":{"kind":"Name","value":"DogFields"},"typeCondition":{"kind":"NamedType","name":{"kind":"Name","value":"Dog"}},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"id"}},{"kind":"Field","name":{"kind":"Name","value":"name"}},{"kind":"Field","name":{"kind":"Name","value":"breed"}},{"kind":"Field","name":{"kind":"Name","value":"birthDate"}},{"kind":"Field","name":{"kind":"Name","value":"size"}},{"kind":"Field","name":{"kind":"Name","value":"temperament"}},{"kind":"Field","name":{"kind":"Name","value":"sociability"}}]}}]} as unknown as DocumentNode<UpdateDogMutation, UpdateDogMutationVariables>;
export const DeleteDogDocument = {"kind":"Document","definitions":[{"kind":"OperationDefinition","operation":"mutation","name":{"kind":"Name","value":"DeleteDog"},"variableDefinitions":[{"kind":"VariableDefinition","variable":{"kind":"Variable","name":{"kind":"Name","value":"id"}},"type":{"kind":"NonNullType","type":{"kind":"NamedType","name":{"kind":"Name","value":"ID"}}}}],"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"deleteDog"},"arguments":[{"kind":"Argument","name":{"kind":"Name","value":"id"},"value":{"kind":"Variable","name":{"kind":"Name","value":"id"}}}]}]}}]} as unknown as DocumentNode<DeleteDogMutation, DeleteDogMutationVariables>;
export const MyProfileDocument = {"kind":"Document","definitions":[{"kind":"OperationDefinition","operation":"query","name":{"kind":"Name","value":"MyProfile"},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"me"},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"id"}},{"kind":"Field","name":{"kind":"Name","value":"email"}},{"kind":"Field","name":{"kind":"Name","value":"displayName"}},{"kind":"Field","name":{"kind":"Name","value":"bio"}},{"kind":"Field","name":{"kind":"Name","value":"interests"}},{"kind":"Field","name":{"kind":"Name","value":"emailVerified"}}]}}]}}]} as unknown as DocumentNode<MyProfileQuery, MyProfileQueryVariables>;
export const UpdateMyProfileDocument = {"kind":"Document","definitions":[{"kind":"OperationDefinition","operation":"mutation","name":{"kind":"Name","value":"UpdateMyProfile"},"variableDefinitions":[{"kind":"VariableDefinition","variable":{"kind":"Variable","name":{"kind":"Name","value":"input"}},"type":{"kind":"NonNullType","type":{"kind":"NamedType","name":{"kind":"Name","value":"UpdateMeInput"}}}}],"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"updateMe"},"arguments":[{"kind":"Argument","name":{"kind":"Name","value":"input"},"value":{"kind":"Variable","name":{"kind":"Name","value":"input"}}}],"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"id"}},{"kind":"Field","name":{"kind":"Name","value":"email"}},{"kind":"Field","name":{"kind":"Name","value":"displayName"}},{"kind":"Field","name":{"kind":"Name","value":"bio"}},{"kind":"Field","name":{"kind":"Name","value":"interests"}},{"kind":"Field","name":{"kind":"Name","value":"emailVerified"}}]}}]}}]} as unknown as DocumentNode<UpdateMyProfileMutation, UpdateMyProfileMutationVariables>;
export const MeDocument = {"kind":"Document","definitions":[{"kind":"OperationDefinition","operation":"query","name":{"kind":"Name","value":"Me"},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"me"},"selectionSet":{"kind":"SelectionSet","selections":[{"kind":"Field","name":{"kind":"Name","value":"id"}},{"kind":"Field","name":{"kind":"Name","value":"displayName"}}]}}]}}]} as unknown as DocumentNode<MeQuery, MeQueryVariables>;