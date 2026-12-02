'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Upload } from 'lucide-react';
import { JSONSchema, parseSchema } from '@/lib/types';
import { Button } from './ui/button';
import { Textarea } from './ui/textarea';
import exampleSchema from '@/lib/example-schema.json';

interface JsonPanelProps {
  schema: JSONSchema | null;
  /** Omit for read-only. */
  onSchemaChange?: (schema: JSONSchema) => void;
}

const pretty = (schema: JSONSchema | null) => JSON.stringify(schema ?? { tables: [] }, null, 2);

export default function JsonPanel({ schema, onSchemaChange }: JsonPanelProps) {
  const [text, setText] = useState(() => pretty(schema));
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const editable = !!onSchemaChange;

  // Follow changes made in the builder or diagram unless the user is typing.
  useEffect(() => {
    if (!dirty) setText(pretty(schema));
  }, [schema, dirty]);

  const apply = (input = text) => {
    if (!onSchemaChange) return;
    try {
      const parsed = parseSchema(input);
      onSchemaChange(parsed);
      setDirty(false);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid schema');
    }
  };

  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    file.text().then(content => {
      setText(content);
      setDirty(true);
      apply(content);
    }).catch(() => setError('Could not read the file'));
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setError('Could not copy to clipboard');
    }
  };

  return (
    <div className="flex h-full flex-col gap-2 p-3">
      <div className="flex flex-wrap gap-2">
        {editable && (
          <>
            <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
              <Upload className="mr-1 h-3.5 w-3.5" />
              Upload .json
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                const t = JSON.stringify(exampleSchema, null, 2);
                setText(t);
                setDirty(true);
                apply(t);
              }}
            >
              Load example
            </Button>
            <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={onFile} />
          </>
        )}
        <Button variant="outline" size="sm" onClick={copy} className="ml-auto">
          {copied ? <Check className="mr-1 h-3.5 w-3.5" /> : <Copy className="mr-1 h-3.5 w-3.5" />}
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>

      <Textarea
        value={text}
        readOnly={!editable}
        onChange={(e) => {
          setText(e.target.value);
          setDirty(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            apply();
          }
        }}
        spellCheck={false}
        className="min-h-0 flex-1 resize-none font-mono text-xs [field-sizing:fixed]"
      />

      {error && <p className="break-words text-sm text-red-500">{error}</p>}

      {editable && (
        <div className="flex items-center gap-2">
          <Button onClick={() => apply()} disabled={!dirty} className="flex-1">
            Apply JSON
          </Button>
          {dirty && (
            <Button
              variant="ghost"
              onClick={() => {
                setDirty(false);
                setError('');
              }}
            >
              Discard
            </Button>
          )}
        </div>
      )}
      {editable && <p className="text-center text-xs text-muted-foreground">Ctrl+Enter to apply</p>}
    </div>
  );
}
