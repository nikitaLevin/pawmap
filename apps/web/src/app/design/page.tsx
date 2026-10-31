import { type Metadata } from 'next';
import { notFound } from 'next/navigation';

import { DesignShowcase } from './design-showcase';

export const metadata: Metadata = {
  title: 'Design system',
  robots: { index: false, follow: false },
};

/** Dev-only catalogue of every UI component and state (PLAN §7). Production gets a 404. */
export default function DesignPage() {
  if (process.env.NODE_ENV === 'production') {
    notFound();
  }
  return <DesignShowcase />;
}
