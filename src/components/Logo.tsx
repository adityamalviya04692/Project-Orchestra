export default function Logo({ className = 'logo' }: { className?: string }) {
  return (
    <svg className={className} viewBox="2 2 36 36" aria-hidden="true">
      <use href="./orchestra.svg#mark" />
    </svg>
  );
}
