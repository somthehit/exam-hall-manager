import { AuthPanel } from '@/components/AuthPanel';

export const metadata = {
  title: 'Create Account · Exam Hall Manager',
};

export default function RegisterPage() {
  return <AuthPanel mode="signup" />;
}
