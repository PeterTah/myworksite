'use client';

import dynamic from 'next/dynamic';

// The recorder uses the microphone and keeps its draft in localStorage, so it renders in the browser only
const MeetingRecorder = dynamic(() => import('./meeting-recorder'), {
  ssr: false,
  loading: () => <div className="py-10 text-center text-gray-500">Loading…</div>,
});

export default function MeetingRecorderLoader() {
  return <MeetingRecorder />;
}
