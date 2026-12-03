import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { auth, storage } from './firebase';

export type StorageFolder = 'products' | 'videos' | 'categories' | 'banners' | 'branding';

const ADMIN_SESSION_STORAGE_KEY = 'jb_admin_session_v1';

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read media file from device.'));
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('Invalid file encoding.'));
        return;
      }
      resolve(result.slice(commaIdx + 1));
    };
    reader.readAsDataURL(file);
  });
}

async function uploadToServerFallback(file: File, folder: StorageFolder, isVideo: boolean): Promise<string> {
  if (file.size > 35 * 1024 * 1024) {
    throw new Error(
      isVideo
        ? 'Video exceeds the 35 MB direct upload limit. Please select a shorter clip or paste a YouTube/TikTok link.'
        : 'Image file exceeds 35 MB limit.'
    );
  }

  const currentUser = auth.currentUser;
  const sessionToken =
    typeof window !== 'undefined' ? window.sessionStorage.getItem(ADMIN_SESSION_STORAGE_KEY) || '' : '';

  if (!currentUser || !sessionToken) {
    throw new Error('Verified owner session required to upload media.');
  }

  const idToken = await currentUser.getIdToken();
  const base64Data = await readFileAsBase64(file);
  const mimeType = file.type || (isVideo ? 'video/mp4' : 'image/jpeg');

  const res = await fetch('/api/admin/upload', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      'x-admin-session': sessionToken,
    },
    body: JSON.stringify({
      folder,
      mimeType,
      base64Data,
    }),
  });

  const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!res.ok || !data.url) {
    throw new Error(data.error || 'Media upload failed. Please try again or paste a direct URL.');
  }

  return data.url;
}

export async function uploadBrandAsset(file: File, folder: StorageFolder): Promise<string> {
  const isVideo = folder === 'videos';
  const maxBytes = isVideo ? 60 * 1024 * 1024 : 12 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new Error(
      isVideo
        ? 'Video file exceeds 60 MB limit. Please upload a shorter clip or paste a YouTube/TikTok link.'
        : 'Image file exceeds 12 MB limit.'
    );
  }

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storageRef = ref(storage, `${folder}/${Date.now()}_${safeName}`);

  try {
    const uploadPromise = uploadBytes(storageRef, file, {
      contentType: file.type || (isVideo ? 'video/mp4' : 'image/jpeg'),
    }).then((snapshot) => getDownloadURL(snapshot.ref));

    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error('Firebase Storage upload timed out')), 5000);
    });

    return await Promise.race([uploadPromise, timeoutPromise]);
  } catch {
    return await uploadToServerFallback(file, folder, isVideo);
  }
}

export async function uploadMultipleProductImages(files: FileList | File[]): Promise<string[]> {
  const list = Array.from(files).slice(0, 10);
  const urls: string[] = [];
  for (const file of list) {
    if (!file.type.startsWith('image/')) continue;
    const url = await uploadBrandAsset(file, 'products');
    urls.push(url);
  }
  return urls;
}

export async function compressImageForAiCheck(file: File): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read payment screenshot.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image format.'));
      img.onload = () => {
        const maxDim = 1024;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Unable to process image canvas.'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        const base64 = dataUrl.split(',')[1] || '';
        resolve({ base64, mimeType: 'image/jpeg' });
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
