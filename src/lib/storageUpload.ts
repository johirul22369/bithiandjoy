import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { storage } from './firebase';

export type StorageFolder = 'products' | 'videos' | 'categories' | 'banners' | 'branding';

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
  const snapshot = await uploadBytes(storageRef, file, {
    contentType: file.type || (isVideo ? 'video/mp4' : 'image/jpeg'),
  });
  return getDownloadURL(snapshot.ref);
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
