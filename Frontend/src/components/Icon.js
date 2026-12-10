const paths = {
  check: 'm5 12 4 4L19 6',
  checks: 'm2 12 4 4L16 6m-5 9 1 1L22 6',
  mic: 'M9 4a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zm-3 6v1a6 6 0 0 0 12 0v-1m-6 7v4m-3 0h6',
  camera: 'M3 6h12v12H3zm12 4 6-3v10l-6-3',
  next: 'm4 6 8 6-8 6zm8 0 8 6-8 6z',
  report: 'M5 21V4m0 1c5-5 9 5 14 0v10c-5 5-9-5-14 0',
  leave: 'M10 4H4v16h6m-1-8h12m-4-4 4 4-4 4',
  chat: 'M4 4h16v12H9l-5 4zm4 5h8m-8 3h5',
  close: 'm6 6 12 12M18 6 6 18',
  shield: 'M12 3 4 6v5c0 5 3 8 8 10 5-2 8-5 8-10V6zM9 12l2 2 4-4',
  outbox: 'M4 12v7h16v-7m-8 3V4m-4 4 4-4 4 4',
};

export default function Icon({ name, off = false }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
      {off && <path d="m3 3 18 18" />}
    </svg>
  );
}
