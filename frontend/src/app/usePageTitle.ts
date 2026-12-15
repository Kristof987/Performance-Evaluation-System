import { useEffect } from 'react';

const APP_NAME = 'Mirra';

export function usePageTitle(...parts: (string | null | undefined | false)[]) {
  const title = [...parts.filter((part): part is string => Boolean(part && part.trim())), APP_NAME].join(' · ');
  useEffect(() => {
    document.title = title;
  }, [title]);
}

export function PageTitle({ parts }: { parts: string[] }) {
  usePageTitle(...parts);
  return null;
}
