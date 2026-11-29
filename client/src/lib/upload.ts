import { api } from './api';

export async function uploadImage(file: File, folder = 'parking'): Promise<string | null> {
  if (!file.type.startsWith('image/')) throw new Error('Only image files are allowed');
  if (file.size > 4 * 1024 * 1024) throw new Error('Image must be smaller than 4 MB');
  try {
    const { data } = await api.post('/uploads/sign', { folder });
    const form = new FormData();
    form.append('file', file);
    form.append('api_key', data.apiKey);
    form.append('timestamp', String(data.timestamp));
    form.append('folder', data.folder);
    form.append('signature', data.signature);
    const response = await fetch(`https://api.cloudinary.com/v1_1/${data.cloudName}/image/upload`, { method: 'POST', body: form });
    if (!response.ok) throw new Error('Cloudinary upload failed');
    const uploaded = await response.json();
    return uploaded.secure_url || null;
  } catch {
    return null;
  }
}

export function readPreview(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read image'));
    reader.readAsDataURL(file);
  });
}
