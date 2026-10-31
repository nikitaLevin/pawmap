import { MapPin } from 'lucide-react';

import { Avatar, AvatarFallback } from '@/shared/ui/avatar';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/shared/ui/card';
import { Skeleton } from '@/shared/ui/skeleton';

import { ShowcaseRow, ShowcaseSection } from './showcase-section';

export function CardSection() {
  return (
    <ShowcaseSection title="Card">
      <Card className="max-w-sm">
        <CardHeader className="flex-row items-center gap-3">
          <Avatar>
            <AvatarFallback>BI</AvatarFallback>
          </Avatar>
          <div className="flex flex-col gap-1">
            <CardTitle>Biscuit</CardTitle>
            <CardDescription>Corgi · 3 years · friendly with dogs</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Badge>
            <MapPin aria-hidden />
            500 m – 1 km
          </Badge>
          <Badge variant="outline">Playful</Badge>
        </CardContent>
        <CardFooter>
          <Button className="flex-1">Say hi</Button>
          <Button variant="outline">Profile</Button>
        </CardFooter>
      </Card>
    </ShowcaseSection>
  );
}

export function AvatarSection() {
  return (
    <ShowcaseSection title="Avatar">
      <ShowcaseRow label="Fallback initials, sizes">
        <Avatar className="size-8 text-xs">
          <AvatarFallback>AN</AvatarFallback>
        </Avatar>
        <Avatar>
          <AvatarFallback>BI</AvatarFallback>
        </Avatar>
        <Avatar className="size-16 text-xl">
          <AvatarFallback>RX</AvatarFallback>
        </Avatar>
      </ShowcaseRow>
    </ShowcaseSection>
  );
}

export function BadgeSection() {
  return (
    <ShowcaseSection title="Badge">
      <ShowcaseRow label="Variants">
        <Badge>Default</Badge>
        <Badge variant="solid">Friends</Badge>
        <Badge variant="outline">Outline</Badge>
        <Badge variant="destructive">Blocked</Badge>
      </ShowcaseRow>
    </ShowcaseSection>
  );
}

export function SkeletonSection() {
  return (
    <ShowcaseSection title="Skeleton">
      <div className="flex max-w-sm items-center gap-3" role="status" aria-label="Loading profile">
        <Skeleton className="size-12 rounded-full" />
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      </div>
    </ShowcaseSection>
  );
}
