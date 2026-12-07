import { type DemoWalker } from './demo-walkers';
import { DogAvatar } from './dog-avatar';

interface WalkerMarkerButtonProps {
  readonly walker: DemoWalker;
  readonly onSelect: (walker: DemoWalker) => void;
}

/** A walker on the map: a 44 px touch target named after the dog, which opens its card. */
export function WalkerMarkerButton({ walker, onSelect }: WalkerMarkerButtonProps) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-label={`${walker.dog.name}, ${walker.dog.breed}`}
      onClick={() => {
        onSelect(walker);
      }}
      className="grid size-11 cursor-pointer place-items-center rounded-full bg-card p-0.5 shadow-md ring-2 ring-primary transition-transform hover:scale-110 motion-reduce:transition-none"
    >
      <DogAvatar dog={walker.dog} className="size-full" />
    </button>
  );
}

/** The owner's own position: a brand-coloured dot with a soft halo. */
export function YouMarker() {
  return (
    <div role="img" aria-label="You" className="relative grid size-8 place-items-center">
      <span className="absolute size-8 rounded-full bg-primary/25" />
      <span className="size-4 rounded-full border-2 border-card bg-primary shadow-md" />
    </div>
  );
}
