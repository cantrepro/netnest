import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export const exportFile = async (data: string, filename: string, type: string, title: string) => {
  if (Capacitor.isNativePlatform()) {
    const file = await Filesystem.writeFile({
      path: `exports/${filename}`, data, directory: Directory.Cache, encoding: Encoding.UTF8, recursive: true,
    });
    await Share.share({ title, files: [file.uri], dialogTitle: `Save or share ${title}` });
    return;
  }
  const url = URL.createObjectURL(new Blob([data], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
};
