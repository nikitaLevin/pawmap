'use client';

import { useMutation } from '@apollo/client/react';
import { zodResolver } from '@hookform/resolvers/zod';
import { BIO_MAX, type UpdateMeInput, updateMeInputSchema } from '@pawmap/shared-types';
import { useEffect, useId, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { type z } from 'zod';

import { FormAlert, FormField } from '@/shared/forms/form-field';
import { Button } from '@/shared/ui/button';
import { Label } from '@/shared/ui/label';
import { Textarea } from '@/shared/ui/textarea';
import { toast } from '@/shared/ui/toaster';

import { InterestPicker } from './interest-picker';
import { UPDATE_MY_PROFILE_MUTATION } from './profile.documents';
import { profileFormErrorMap, profileSaveErrorMessage } from './profile-errors';
import { type Profile } from './profile-view';

type ProfileFields = z.input<typeof updateMeInputSchema>;

interface ProfileFormProps {
  readonly profile: Profile;
  readonly onDone: () => void;
}

/** GraphQL's input type: every field present, `null` only where the API allows clearing. */
function toMutationInput(values: UpdateMeInput) {
  return {
    ...(values.displayName === undefined ? {} : { displayName: values.displayName }),
    ...(values.bio === undefined ? {} : { bio: values.bio }),
    ...(values.interests === undefined ? {} : { interests: values.interests }),
  };
}

/**
 * Edits name, bio and interests with the shared `updateMeInputSchema` (the API validates with
 * the same one). The saved `Me` comes back from the mutation and updates Apollo's cache, so
 * the view shows it without another request.
 */
export function ProfileForm({ profile, onDone }: ProfileFormProps) {
  const bioId = useId();
  const bioCountId = useId();
  const bioErrorId = useId();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [updateMe] = useMutation(UPDATE_MY_PROFILE_MUTATION);
  const {
    register,
    control,
    handleSubmit,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<ProfileFields, unknown, UpdateMeInput>({
    resolver: zodResolver(updateMeInputSchema, { error: profileFormErrorMap }),
    defaultValues: {
      displayName: profile.displayName,
      bio: profile.bio ?? '',
      interests: [...profile.interests],
    },
  });
  // Opening the editor moves keyboard and screen-reader focus to its first field.
  useEffect(() => {
    setFocus('displayName');
  }, [setFocus]);
  const bioLength = (useWatch({ control, name: 'bio' }) ?? '').length;

  const onSubmit = handleSubmit(async (values) => {
    setSubmitError(null);
    try {
      await updateMe({ variables: { input: toMutationInput(values) } });
      toast.success('Profile saved');
      onDone();
    } catch (error: unknown) {
      setSubmitError(profileSaveErrorMessage(error));
    }
  });

  return (
    <form
      aria-label="Edit profile"
      noValidate
      onSubmit={(event) => {
        void onSubmit(event);
      }}
      className="grid gap-5"
    >
      <FormAlert message={submitError} />
      <FormField
        id="profile-name"
        label="Name"
        autoComplete="nickname"
        error={errors.displayName?.message}
        {...register('displayName')}
      />
      <div className="grid gap-2">
        <Label htmlFor={bioId}>About you</Label>
        <Textarea
          id={bioId}
          rows={4}
          aria-invalid={errors.bio === undefined ? undefined : true}
          aria-describedby={errors.bio === undefined ? bioCountId : `${bioCountId} ${bioErrorId}`}
          {...register('bio')}
        />
        <p id={bioCountId} className="text-right text-xs text-muted-foreground">
          {`${String(bioLength)} / ${String(BIO_MAX)}`}
        </p>
        {errors.bio === undefined ? null : (
          <p id={bioErrorId} className="text-sm text-destructive">
            {errors.bio.message}
          </p>
        )}
      </div>
      <Controller
        control={control}
        name="interests"
        render={({ field, fieldState }) => (
          <InterestPicker
            value={field.value ?? []}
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
