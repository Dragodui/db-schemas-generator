'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, Edit3, Eye, Link as LinkIcon, Lock, RefreshCw } from 'lucide-react';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Input } from './ui/input';
import { Switch } from './ui/switch';
import { api, Schema, ShareAccess } from '@/lib/api';

interface ShareDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  schema: Schema | null;
  /** Called with the fields that changed on the server. */
  onUpdate?: (changes: Partial<Schema>) => void;
}

export function ShareDialog({ open, onOpenChange, schema, onUpdate }: ShareDialogProps) {
  const [access, setAccess] = useState<ShareAccess>('none');
  const [token, setToken] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open && schema) {
      setAccess(schema.share_access || 'none');
      setToken(schema.share_token || '');
      setIsPublic(schema.is_public);
      setError('');
    }
  }, [open, schema]);

  const shareUrl = token && typeof window !== 'undefined' ? `${window.location.origin}/shared/${token}` : '';

  const run = async (fn: () => Promise<void>) => {
    setLoading(true);
    setError('');
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setLoading(false);
    }
  };

  const changeAccess = (next: ShareAccess) =>
    run(async () => {
      if (!schema) return;
      const result = await api.updateShareSettings(schema.id, next);
      setAccess(result.share_access);
      setToken(result.share_token || '');
      onUpdate?.({ share_access: result.share_access, share_token: result.share_token || undefined });
    });

  const regenerate = () =>
    run(async () => {
      if (!schema) return;
      const result = await api.regenerateShareToken(schema.id);
      setToken(result.share_token);
      onUpdate?.({ share_token: result.share_token });
    });

  const togglePublic = (next: boolean) =>
    run(async () => {
      if (!schema) return;
      const updated = await api.updateSchema(schema.id, { is_public: next });
      setIsPublic(updated.is_public);
      onUpdate?.({ is_public: updated.is_public });
    });

  const copy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Could not copy to clipboard');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <LinkIcon className="h-5 w-5" />
            Share schema
          </DialogTitle>
          <DialogDescription>Share &quot;{schema?.name}&quot; via link</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <label className="text-sm font-medium">Link access</label>
            <Select value={access} onValueChange={(v) => changeAccess(v as ShareAccess)} disabled={loading}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">
                  <span className="flex items-center gap-2"><Lock className="h-4 w-4" /> Off: only you</span>
                </SelectItem>
                <SelectItem value="view">
                  <span className="flex items-center gap-2"><Eye className="h-4 w-4" /> Anyone with the link can view</span>
                </SelectItem>
                <SelectItem value="edit">
                  <span className="flex items-center gap-2"><Edit3 className="h-4 w-4" /> Anyone with the link can edit</span>
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          {access !== 'none' && token && (
            <div className="space-y-2">
              <div className="flex gap-2">
                <Input value={shareUrl} readOnly className="font-mono text-xs" onFocus={(e) => e.target.select()} />
                <Button variant="outline" size="icon" onClick={copy} title="Copy link">
                  {copied ? <Check className="h-4 w-4 text-green-500" /> : <Copy className="h-4 w-4" />}
                </Button>
              </div>
              <Button variant="ghost" size="sm" onClick={regenerate} disabled={loading} className="text-xs">
                <RefreshCw className="mr-1 h-3 w-3" />
                New link (old one stops working)
              </Button>
            </div>
          )}

          <label className="flex items-center justify-between gap-3 rounded-lg border p-3">
            <span>
              <span className="block text-sm font-medium">List in Explore</span>
              <span className="block text-xs text-muted-foreground">Anyone can find and view this schema</span>
            </span>
            <Switch checked={isPublic} onCheckedChange={togglePublic} disabled={loading} />
          </label>

          {error && <p className="text-sm text-red-500">{error}</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
