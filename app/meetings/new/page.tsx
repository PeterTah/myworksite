import KBShell from '@/components/kb-shell';
import MeetingRecorderLoader from './meeting-recorder-loader';

export const metadata = { title: 'Meeting notes' };

export default function NewMeetingPage() {
  return (
    <KBShell showToc={false}>
      <MeetingRecorderLoader />
    </KBShell>
  );
}
