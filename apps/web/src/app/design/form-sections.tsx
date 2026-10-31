import { PawPrint, Trash2 } from 'lucide-react';

import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { NativeSelect } from '@/shared/ui/native-select';
import { Textarea } from '@/shared/ui/textarea';

import { ShowcaseRow, ShowcaseSection } from './showcase-section';

export function ButtonSection() {
  return (
    <ShowcaseSection title="Button">
      <ShowcaseRow label="Variants">
        <Button>Say hi</Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="outline">Outline</Button>
        <Button variant="ghost">Ghost</Button>
        <Button variant="destructive">Block user</Button>
        <Button variant="link">Link</Button>
      </ShowcaseRow>
      <ShowcaseRow label="Sizes, icons and states">
        <Button size="lg">
          <PawPrint aria-hidden />
          Start walk
        </Button>
        <Button size="icon" variant="outline" aria-label="Delete dog">
          <Trash2 aria-hidden />
        </Button>
        <Button disabled>Disabled</Button>
      </ShowcaseRow>
    </ShowcaseSection>
  );
}

export function InputSection() {
  return (
    <ShowcaseSection title="Input">
      <div className="grid max-w-md gap-4">
        <div className="grid gap-2">
          <Label htmlFor="design-name">Dog name</Label>
          <Input id="design-name" placeholder="e.g. Biscuit" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="design-email">Email</Label>
          <Input
            id="design-email"
            type="email"
            defaultValue="not-an-email"
            aria-invalid
            aria-describedby="design-email-error"
          />
          <p id="design-email-error" className="text-sm text-destructive">
            Enter a valid email address.
          </p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="design-disabled">Disabled</Label>
          <Input id="design-disabled" disabled defaultValue="Can't edit this" />
        </div>
      </div>
    </ShowcaseSection>
  );
}

export function TextareaSection() {
  return (
    <ShowcaseSection title="Textarea">
      <div className="grid max-w-md gap-2">
        <Label htmlFor="design-note">Intro note (optional)</Label>
        <Textarea
          id="design-note"
          placeholder="My corgi wants to play, we're at the park entrance"
        />
      </div>
    </ShowcaseSection>
  );
}

export function SelectSection() {
  return (
    <ShowcaseSection title="Select">
      <div className="grid max-w-md gap-2">
        <Label htmlFor="design-size">Size</Label>
        <NativeSelect id="design-size" defaultValue="medium">
          <option value="small">Small</option>
          <option value="medium">Medium</option>
          <option value="large">Large</option>
          <option value="giant">Giant</option>
        </NativeSelect>
      </div>
    </ShowcaseSection>
  );
}
