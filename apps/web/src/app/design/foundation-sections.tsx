import { ShowcaseSection } from './showcase-section';

const COLOUR_PAIRS = [
  ['background', 'foreground'],
  ['card', 'card-foreground'],
  ['primary', 'primary-foreground'],
  ['secondary', 'secondary-foreground'],
  ['muted', 'muted-foreground'],
  ['accent', 'accent-foreground'],
  ['destructive', 'destructive-foreground'],
] as const;

const BORDER_TOKENS = ['border', 'input', 'ring'] as const;

export function ColoursSection() {
  return (
    <ShowcaseSection title="Colours">
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {COLOUR_PAIRS.map(([surface, text]) => (
          <li
            key={surface}
            className="flex min-h-20 flex-col justify-end rounded-md border p-3 text-sm font-semibold"
            style={{ background: `var(--${surface})`, color: `var(--${text})` }}
          >
            {surface}
            <span className="font-normal">on it: {text}</span>
          </li>
        ))}
        {BORDER_TOKENS.map((name) => (
          <li
            key={name}
            className="flex min-h-20 items-end rounded-md border-4 bg-card p-3 text-sm font-semibold"
            style={{ borderColor: `var(--${name})` }}
          >
            {name}
          </li>
        ))}
      </ul>
    </ShowcaseSection>
  );
}

export function TypographySection() {
  return (
    <ShowcaseSection title="Typography">
      <div className="flex flex-col gap-2">
        <p className="text-3xl font-bold">Heading 1 · DM Sans 30/700</p>
        <p className="text-2xl font-bold">Heading 2 · DM Sans 24/700</p>
        <p className="text-xl font-bold">Heading 3 · DM Sans 20/700</p>
        <p className="text-base">Body · 16/400. Biscuit is a friendly corgi who loves the park.</p>
        <p className="text-sm text-muted-foreground">Small muted · 14/400 · 500 m – 1 km away</p>
        <p className="text-base">
          Inline{' '}
          <a className="font-semibold text-primary underline underline-offset-4" href="#top">
            link
          </a>{' '}
          in body text.
        </p>
      </div>
    </ShowcaseSection>
  );
}
