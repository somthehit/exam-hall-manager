import { AuthPanel } from '@/components/AuthPanel';

export const metadata = {
  title: 'Sign In · Exam Hall Manager',
};

export default function LoginPage() {
  return <AuthPanel mode="signin" />;
}
