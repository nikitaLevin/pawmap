import { ThemeToggle } from '@/shared/theme/theme-toggle';

import { AvatarSection, BadgeSection, CardSection, SkeletonSection } from './display-sections';
import { ButtonSection, InputSection, SelectSection, TextareaSection } from './form-sections';
import { ColoursSection, TypographySection } from './foundation-sections';
import {
  BottomNavSection,
  BottomSheetSection,
  DialogSection,
  TabsSection,
  ToastSection,
} from './interactive-sections';

export function DesignShowcase() {
  return (
    <main id="top" className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Design system</h1>
          <p className="text-muted-foreground">Every component and state, in both themes.</p>
        </div>
        <ThemeToggle />
      </header>
      <ColoursSection />
      <TypographySection />
      <ButtonSection />
      <InputSection />
      <TextareaSection />
      <SelectSection />
      <CardSection />
      <AvatarSection />
      <BadgeSection />
      <SkeletonSection />
      <TabsSection />
      <DialogSection />
      <BottomSheetSection />
      <ToastSection />
      <BottomNavSection />
    </main>
  );
}
