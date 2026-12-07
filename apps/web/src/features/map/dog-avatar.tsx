import { Avatar, AvatarFallback, AvatarImage } from '@/shared/ui/avatar';

import { type DemoWalker } from './demo-walkers';

interface DogAvatarProps {
  readonly dog: Pick<DemoWalker['dog'], 'name' | 'avatarUrl'>;
  readonly className?: string;
}

/** The dog's picture; its initial while loading or if the picture fails. Decorative: the name is next to it. */
export function DogAvatar({ dog, className }: DogAvatarProps) {
  return (
    <Avatar className={className}>
      <AvatarImage src={dog.avatarUrl} alt="" />
      <AvatarFallback aria-hidden>{dog.name.slice(0, 1)}</AvatarFallback>
    </Avatar>
  );
}
