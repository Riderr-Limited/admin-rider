'use client';

import React, { useEffect, useState } from 'react';
import { FileText } from 'lucide-react';
import { api } from '@/lib/api';

// API-relative urls ("/api/documents/…") need the auth header, so they're fetched as a blob and shown
// through an object URL. Absolute urls (older uploads on a CDN) are linked directly.
const needsAuth = (url?: string) => !!url && url.startsWith('/');

export function AuthDocument({ url, title, subtitle, badge }: {
  url?: string; title: string; subtitle?: React.ReactNode; badge?: React.ReactNode;
}) {
  const auth = needsAuth(url);
  const [blob, setBlob] = useState<{ src: string; type: string } | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!url || !auth) return;
    let alive = true;
    let objectUrl: string | null = null;
    api.getDocumentBlob(url)
      .then(b => {
        if (!alive) return;
        objectUrl = URL.createObjectURL(b);
        setBlob({ src: objectUrl, type: b.type });
      })
      .catch(() => { if (alive) setError(true); });
    return () => { alive = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [url, auth]);

  const href = auth ? blob?.src : url;
  const isImage = auth ? !!blob?.type.startsWith('image/') : /\.(png|jpe?g|webp|gif)(\?|$)/i.test(url ?? '');

  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      onClick={(e) => { if (!href) e.preventDefault(); }}
      className="block rounded-xl ring-1 ring-gray-200 hover:ring-gray-300 overflow-hidden bg-white"
    >
      <div className="h-36 bg-gray-100 flex items-center justify-center">
        {isImage && href ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={href} alt={title} className="w-full h-full object-cover" />
        ) : (
          <span className="text-xs text-gray-400 flex flex-col items-center gap-1">
            <FileText className="w-6 h-6" />
            {!url ? 'No file' : error ? 'Could not load' : !href ? 'Loading…' : 'Open file'}
          </span>
        )}
      </div>
      <div className="px-3 py-2 flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-gray-900 truncate">{title}</p>
          {subtitle && <p className="text-xs text-gray-500 truncate">{subtitle}</p>}
        </div>
        {badge}
      </div>
    </a>
  );
}
