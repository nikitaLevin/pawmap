import { type ReactNode, useId } from 'react';

interface ShowcaseSectionProps {
  readonly title: string;
  readonly children: ReactNode;
}

export function ShowcaseSection({ title, children }: ShowcaseSectionProps) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-4 border-t pt-6">
      <h2 id={headingId} className="text-xl font-bold">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** A labelled row of variants or states inside a section. */
export function ShowcaseRow({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{label}</p>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </div>
  );
}
