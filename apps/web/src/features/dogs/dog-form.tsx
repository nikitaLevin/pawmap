'use client';

import { useMutation } from '@apollo/client/react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  BREEDS,
  type CreateDogInput,
  createDogInputSchema,
  DOG_SIZES,
  DOG_SOCIABILITY,
  TEMPERAMENTS,
  TEMPERAMENTS_MAX,
} from '@pawmap/shared-types';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

import { ChipPicker } from '@/shared/forms/chip-picker';
import { FormAlert, FormField } from '@/shared/forms/form-field';
import { SelectField } from '@/shared/forms/select-field';
import { Button } from '@/shared/ui/button';
import { toast } from '@/shared/ui/toaster';

import { type Dog } from './dog-card';
import { ACCOUNT_GONE_MESSAGE, dogFormErrorMap, dogMutationFailure } from './dog-errors';
import { BREED_LABELS, SIZE_LABELS, SOCIABILITY_LABELS, TEMPERAMENT_LABELS } from './dog-labels';
import { CREATE_DOG_MUTATION, MY_DOGS_QUERY, UPDATE_DOG_MUTATION } from './dogs.documents';

/** What the inputs hold: selects start empty, an empty date input means "unknown". */
interface DogFormValues {
  name: string;
  breed: string;
  birthDate: string;
  size: string;
  temperament: string[];
  sociability: string;
}

const EMPTY_VALUES: DogFormValues = {
  name: '',
  breed: '',
  birthDate: '',
  size: '',
  temperament: [],
  sociability: '',
};

/**
 * The shared `createDogInputSchema` (the API validates with the same rules), reached from the
 * input shapes: an unpicked select is a missing field, an empty date is `null`.
 */
const picked = (value: string): string | undefined => (value === '' ? undefined : value);

const dogFormSchema = z
  .object({
    name: z.string(),
    breed: z.string(),
    birthDate: z.string(),
    size: z.string(),
    temperament: z.array(z.string()),
    sociability: z.string(),
  })
  // `unknown`: the shared schema below is the one that types and checks the result.
  .transform((values): unknown => ({
    name: values.name,
    breed: picked(values.breed),
    birthDate: values.birthDate === '' ? null : values.birthDate,
    size: picked(values.size),
    temperament: values.temperament,
    sociability: picked(values.sociability),
  }))
  .pipe(createDogInputSchema);

function toFormValues(dog: Dog): DogFormValues {
  return {
    name: dog.name,
    breed: dog.breed,
    birthDate: dog.birthDate ?? '',
    size: dog.size,
    temperament: [...dog.temperament],
    sociability: dog.sociability,
  };
}

function optionsOf<T extends string>(values: readonly T[], labels: Readonly<Record<T, string>>) {
  return values.map((value) => ({ value, label: labels[value] }));
}

const BREED_OPTIONS = optionsOf(BREEDS, BREED_LABELS);
const SIZE_OPTIONS = optionsOf(DOG_SIZES, SIZE_LABELS);
const SOCIABILITY_OPTIONS = optionsOf(DOG_SOCIABILITY, SOCIABILITY_LABELS);

/** Today in the browser's time zone, the latest date the picker offers. */
function localToday(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

interface DogFormProps {
  /** The dog being edited; absent when adding one. */
  readonly dog?: Dog;
  readonly onDone: () => void;
  /** The dog no longer exists on the server (removed in another tab). */
  readonly onGone: (dog: Dog) => void;
}

/**
 * Adds or edits a dog. A new dog is appended to the cached `myDogs` list from the mutation's
 * result, and an edit updates the cached `Dog:<id>` in place, so neither refetches the list.
 */
export function DogForm({ dog, onDone, onGone }: DogFormProps) {
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createDog] = useMutation(CREATE_DOG_MUTATION);
  const [updateDog] = useMutation(UPDATE_DOG_MUTATION);
  const title = dog === undefined ? 'Add a dog' : `Edit ${dog.name}`;
  const {
    register,
    control,
    handleSubmit,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<DogFormValues, unknown, CreateDogInput>({
    resolver: zodResolver(dogFormSchema, { error: dogFormErrorMap }),
    defaultValues: dog === undefined ? EMPTY_VALUES : toFormValues(dog),
  });
  useEffect(() => {
    setFocus('name');
  }, [setFocus]);

  const save = async (input: CreateDogInput): Promise<void> => {
    if (dog === undefined) {
      await createDog({
        variables: { input },
        update: (cache, { data }) => {
          const created = data?.createDog;
          if (created === undefined) {
            return;
          }
          const updated = cache.updateQuery({ query: MY_DOGS_QUERY }, (list) =>
            list === null
              ? list
              : {
                  myDogs: {
                    ...list.myDogs,
                    // A retried request can answer with a dog the list already holds.
                    items: [...list.myDogs.items.filter((item) => item.id !== created.id), created],
                  },
                },
          );
          if (updated === null) {
            // The list is not cached (evicted meanwhile): drop the field so it is fetched anew.
            cache.evict({ fieldName: 'myDogs' });
          }
        },
      });
      return;
    }
    await updateDog({ variables: { id: dog.id, input } });
  };

  const onSubmit = handleSubmit(async (values) => {
    setSubmitError(null);
    try {
      await save(values);
      toast.success(`${values.name} saved`);
      onDone();
    } catch (error: unknown) {
      const failure = dogMutationFailure(error);
      if (failure.kind === 'message') {
        setSubmitError(failure.message);
      } else if (dog === undefined) {
        setSubmitError(ACCOUNT_GONE_MESSAGE);
      } else {
        onGone(dog);
      }
    }
  });

  return (
    <form
      aria-label={title}
      noValidate
      onSubmit={(event) => {
        void onSubmit(event);
      }}
      className="grid gap-5 rounded-lg border p-4"
    >
      <h3 className="text-lg font-bold break-words">{title}</h3>
      <FormAlert message={submitError} />
      <FormField id="dog-name" label="Name" error={errors.name?.message} {...register('name')} />
      <SelectField
        id="dog-breed"
        label="Breed"
        placeholder="Choose a breed"
        options={BREED_OPTIONS}
        error={errors.breed?.message}
        {...register('breed')}
      />
      <FormField
        id="dog-birth-date"
        label="Birth date (optional)"
        type="date"
        max={localToday()}
        error={errors.birthDate?.message}
        {...register('birthDate')}
      />
      <SelectField
        id="dog-size"
        label="Size"
        placeholder="Choose a size"
        options={SIZE_OPTIONS}
        error={errors.size?.message}
        {...register('size')}
      />
      <SelectField
        id="dog-sociability"
        label="With other dogs"
        placeholder="Choose one"
        options={SOCIABILITY_OPTIONS}
        error={errors.sociability?.message}
        {...register('sociability')}
      />
      <Controller
        control={control}
        name="temperament"
        render={({ field, fieldState }) => (
          <ChipPicker
            legend="Temperament"
            options={TEMPERAMENTS}
            labels={TEMPERAMENT_LABELS}
            max={TEMPERAMENTS_MAX}
            value={field.value as (typeof TEMPERAMENTS)[number][]}
            onChange={field.onChange}
            error={fieldState.error?.message}
          />
        )}
      />
      <div className="flex gap-3">
        <Button type="submit" disabled={isSubmitting} className="flex-1">
          {isSubmitting ? 'Saving…' : 'Save'}
        </Button>
        <Button type="button" variant="outline" onClick={onDone} className="flex-1">
          Cancel
        </Button>
      </div>
    </form>
  );
}
