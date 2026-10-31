'use client';

import { House, MessageCircle, PawPrint, Settings, Users } from 'lucide-react';

import {
  BottomSheet,
  BottomSheetClose,
  BottomSheetContent,
  BottomSheetDescription,
  BottomSheetTitle,
  BottomSheetTrigger,
} from '@/shared/ui/bottom-sheet';
import { BottomNav, type BottomNavItem } from '@/shared/ui/bottom-nav';
import { Button } from '@/shared/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/shared/ui/dialog';
import { Label } from '@/shared/ui/label';
import { NativeSelect } from '@/shared/ui/native-select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/ui/tabs';
import { toast } from '@/shared/ui/toaster';

import { ShowcaseRow, ShowcaseSection } from './showcase-section';

const DEMO_NAV_ITEMS: readonly BottomNavItem[] = [
  { href: '/map', label: 'Map', icon: House },
  { href: '/friends', label: 'Friends', icon: Users },
  { href: '/messages', label: 'Messages', icon: MessageCircle },
  { href: '/profile', label: 'Profile', icon: PawPrint },
  { href: '/settings', label: 'Settings', icon: Settings },
];

export function TabsSection() {
  return (
    <ShowcaseSection title="Tabs">
      <Tabs defaultValue="incoming" className="max-w-md">
        <TabsList aria-label="Friend requests">
          <TabsTrigger value="incoming">Incoming</TabsTrigger>
          <TabsTrigger value="outgoing">Outgoing</TabsTrigger>
        </TabsList>
        <TabsContent value="incoming">Rex wants to be friends.</TabsContent>
        <TabsContent value="outgoing">You asked Luna’s owner to meet up.</TabsContent>
      </Tabs>
    </ShowcaseSection>
  );
}

export function DialogSection() {
  return (
    <ShowcaseSection title="Dialog">
      <Dialog>
        <DialogTrigger asChild>
          <Button variant="destructive" className="w-fit">
            Block Rex
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Block Rex?</DialogTitle>
            <DialogDescription>
              You will no longer see each other anywhere, and your friendship ends.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Cancel</Button>
            </DialogClose>
            <DialogClose asChild>
              <Button variant="destructive">Block</Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ShowcaseSection>
  );
}

export function BottomSheetSection() {
  return (
    <ShowcaseSection title="Bottom sheet">
      <BottomSheet>
        <BottomSheetTrigger asChild>
          <Button className="w-fit">Start walk</Button>
        </BottomSheetTrigger>
        <BottomSheetContent>
          <BottomSheetTitle>Start a walk</BottomSheetTitle>
          <BottomSheetDescription>
            Nearby owners see your approximate position, never your exact one.
          </BottomSheetDescription>
          <div className="grid gap-2">
            <Label htmlFor="design-duration">Duration</Label>
            <NativeSelect id="design-duration" defaultValue="60">
              <option value="30">30 minutes</option>
              <option value="60">60 minutes</option>
              <option value="120">120 minutes</option>
            </NativeSelect>
          </div>
          <BottomSheetClose asChild>
            <Button size="lg">Start</Button>
          </BottomSheetClose>
        </BottomSheetContent>
      </BottomSheet>
    </ShowcaseSection>
  );
}

export function ToastSection() {
  return (
    <ShowcaseSection title="Toast">
      <ShowcaseRow label="Kinds">
        <Button variant="outline" onClick={() => toast('Friend request sent')}>
          Default
        </Button>
        <Button variant="outline" onClick={() => toast.success('Profile saved')}>
          Success
        </Button>
        <Button variant="outline" onClick={() => toast.error('Could not reach the server')}>
          Error
        </Button>
      </ShowcaseRow>
    </ShowcaseSection>
  );
}

export function BottomNavSection() {
  return (
    <ShowcaseSection title="Bottom navigation">
      <div className="max-w-lg overflow-hidden rounded-lg border">
        <BottomNav items={DEMO_NAV_ITEMS} currentPath="/map" />
      </div>
    </ShowcaseSection>
  );
}
