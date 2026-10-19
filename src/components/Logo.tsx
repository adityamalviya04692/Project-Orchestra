import { useId } from 'react';

/* The Orchestra mark: three staggered bars (tasks on a timeline, or a score) with the baton's
   tip, an amber point, where the middle line resolves. */
export default function Logo({ className = 'logo' }: { className?: string }) {
  const id = useId();
  return (
    <svg className={className} viewBox="0 0 32 32" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#6f63ff" />
          <stop offset="1" stopColor="#2b1f9e" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill={`url(#${id}g)`} />
      <rect x="6.5" y="8.5" width="11" height="3.6" rx="1.8" fill="#fff" opacity="0.95" />
      <rect x="10.5" y="14.2" width="10" height="3.6" rx="1.8" fill="#fff" />
      <rect x="8.5" y="19.9" width="14" height="3.6" rx="1.8" fill="#fff" opacity="0.8" />
      <circle cx="24.6" cy="16" r="2.6" fill="#ffb020" />
    </svg>
  );
}
