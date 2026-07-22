'use client';

import { useRouter } from 'next/navigation';
import Image from 'next/image';

interface JobViewActionProps {
  jobId: string | number;
}

export default function JobViewAction({ jobId }: JobViewActionProps) {
  const router = useRouter();

  const handleView = () => {
    router.push(`/job/view/${jobId}`);
  };

  return (
    <button
      onClick={handleView}
      aria-label="View Job"
      className="transition hover:opacity-80"
    >
      <Image
        src="/expand.svg"
        alt="Expand"
        width={28}
        height={28}
        className="w-7 h-7"
      />
    </button>
  );
}
