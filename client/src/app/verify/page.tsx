'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';

export default function VerifyPage() {
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get('token');
    if (!token) {
      setState('error');
      setMessage('The verification link is missing its token.');
      return;
    }
    api.verifyEmail(token)
      .then(() => setState('ok'))
      .catch(err => {
        setState('error');
        setMessage(err instanceof Error ? err.message : 'Verification failed');
      });
  }, []);

  return (
    <div className="flex min-h-[calc(100svh-3.5rem)] w-full items-center justify-center p-4">
      <div className="w-full max-w-md space-y-4 rounded-lg bg-white p-8 text-center shadow-lg dark:bg-gray-800">
        {state === 'loading' && <p className="text-muted-foreground">Verifying your email...</p>}
        {state === 'ok' && (
          <>
            <h1 className="text-2xl font-bold">Email verified</h1>
            <p className="text-muted-foreground">Your account is active. You can sign in now.</p>
          </>
        )}
        {state === 'error' && (
          <>
            <h1 className="text-2xl font-bold">Verification failed</h1>
            <p className="text-muted-foreground">{message}</p>
            <p className="text-sm text-muted-foreground">Sign in to request a new link.</p>
          </>
        )}
        {state !== 'loading' && (
          <Button asChild className="w-full">
            <Link href="/login">Go to Sign In</Link>
          </Button>
        )}
      </div>
    </div>
  );
}
