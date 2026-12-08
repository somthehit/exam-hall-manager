import ExamHallApp from '@/components/ExamHallApp';

export const metadata = {
  title: 'Guest Workspace · Exam Hall Manager',
  description:
    'Use the exam hall manager without an account. Guest data stays in this browser and is never written to the database.',
};

export default function GuestWorkspacePage() {
  return <ExamHallApp guestMode />;
}
