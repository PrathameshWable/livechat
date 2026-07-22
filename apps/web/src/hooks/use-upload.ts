'use client';

import { useCallback, useRef, useState } from 'react';
import { fileApi } from '@/lib/chat-api';

export interface PendingUpload {
  localId: string;
  attachmentId: string | null;
  file: File;
  fileName: string;
  contentType: string;
  size: number;
  /** object URL for local preview while uploading */
  previewUrl: string | null;
  progress: number; // 0-100
  status: 'uploading' | 'done' | 'error';
  error?: string;
}

async function imageDimensions(file: File): Promise<{ width?: number; height?: number }> {
  if (!file.type.startsWith('image/')) return {};
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({});
    };
    img.src = url;
  });
}

function putWithProgress(url: string, file: File, onProgress: (pct: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new Error(`Upload failed (${xhr.status})`));
    xhr.onerror = () => reject(new Error('Upload failed'));
    xhr.send(file);
  });
}

/**
 * Manages pre-send file uploads: presign → direct PUT to storage → collect
 * attachment ids to include in the message payload.
 */
export function useUpload() {
  const [uploads, setUploads] = useState<PendingUpload[]>([]);
  const counter = useRef(0);

  const patch = useCallback((localId: string, changes: Partial<PendingUpload>) => {
    setUploads((prev) => prev.map((u) => (u.localId === localId ? { ...u, ...changes } : u)));
  }, []);

  const addFiles = useCallback(
    async (files: File[] | FileList) => {
      const list = Array.from(files);
      for (const file of list) {
        const localId = `upload-${++counter.current}`;
        const previewUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;

        setUploads((prev) => [
          ...prev,
          {
            localId,
            attachmentId: null,
            file,
            fileName: file.name,
            contentType: file.type || 'application/octet-stream',
            size: file.size,
            previewUrl,
            progress: 0,
            status: 'uploading',
          },
        ]);

        try {
          const dims = await imageDimensions(file);
          const { attachmentId, uploadUrl } = await fileApi.presign({
            fileName: file.name,
            contentType: file.type || 'application/octet-stream',
            size: file.size,
            ...dims,
          });
          patch(localId, { attachmentId });
          await putWithProgress(uploadUrl, file, (pct) => patch(localId, { progress: pct }));
          patch(localId, { status: 'done', progress: 100 });
        } catch (err) {
          patch(localId, {
            status: 'error',
            error:
              (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
              (err as Error).message,
          });
        }
      }
    },
    [patch],
  );

  const remove = useCallback((localId: string) => {
    setUploads((prev) => {
      const target = prev.find((u) => u.localId === localId);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      if (target?.attachmentId) void fileApi.removePending(target.attachmentId).catch(() => {});
      return prev.filter((u) => u.localId !== localId);
    });
  }, []);

  const clear = useCallback(() => {
    setUploads((prev) => {
      prev.forEach((u) => u.previewUrl && URL.revokeObjectURL(u.previewUrl));
      return [];
    });
  }, []);

  const isUploading = uploads.some((u) => u.status === 'uploading');
  const readyAttachmentIds = uploads
    .filter((u) => u.status === 'done' && u.attachmentId)
    .map((u) => u.attachmentId as string);

  return { uploads, addFiles, remove, clear, isUploading, readyAttachmentIds };
}
