'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/context/auth-context';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

/** Redirect target from ?next=, limited to same-site paths. */
function nextPath() {
  const next = new URLSearchParams(window.location.search).get('next');
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
}

export default function LoginPage() {
  const router = useRouter();
  const { login, isAuthenticated, loading: authLoading } = useAuth();

  // Already signed in: go where the user was heading.
  useEffect(() => {
    if (!authLoading && isAuthenticated) {
      router.replace(nextPath());
    }
  }, [authLoading, isAuthenticated, router]);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [info, setInfo] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setNeedsVerification(false);
    setLoading(true);

    try {
      await login(email, password);
      router.replace(nextPath());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
      setNeedsVerification(err instanceof ApiError && err.code === 'email_not_verified');
    } finally {
      setLoading(false);
    }
  };

  const resend = async () => {
    try {
      await api.resendVerification(email);
      setInfo('Verification email sent. Check your inbox.');
      setNeedsVerification(false);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send email');
    }
  };

  return (
    <div className="min-h-[calc(100svh-3.5rem)] w-full flex items-center justify-center p-4 bg-gray-50 dark:bg-gray-900">
      <div className="w-full max-w-md p-8 space-y-6 bg-white dark:bg-gray-800 rounded-lg shadow-lg">
        <div className="text-center">
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white">Sign In</h1>
          <p className="mt-2 text-gray-600 dark:text-gray-400">
            Welcome back to DB Schema Generator
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
              Email
            </label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              required
              className="mt-1"
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
              Password
            </label>
            <Input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              autoComplete="current-password"
              required
              className="mt-1"
            />
          </div>

          {error && (
            <p className="text-red-500 text-sm">{error}</p>
          )}
          {needsVerification && (
            <button type="button" onClick={resend} className="text-sm text-blue-600 hover:underline">
              Resend verification email
            </button>
          )}
          {info && <p className="text-green-600 text-sm">{info}</p>}

          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? 'Signing in...' : 'Sign In'}
          </Button>
        </form>

        <div className="text-center text-sm text-gray-600 dark:text-gray-400">
          Don&apos;t have an account?{' '}
          <Link href="/register" className="text-blue-600 hover:underline">
            Sign up
          </Link>
        </div>
      </div>
    </div>
  );
}
