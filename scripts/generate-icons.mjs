import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const branding = path.join(root, 'branding');
const out = path.join(branding, 'png');
const sizes = [16, 32, 48, 128];

await mkdir(out, { recursive: true });

for (const size of sizes) {
  for (const variant of ['icon', 'icon-dark', 'icon-light']) {
    const svg = await readFile(path.join(branding, `${variant}.svg`));
    await sharp(svg, { density: 384 })
      .resize(size, size, { fit: 'contain' })
      .png({ compressionLevel: 9 })
      .toFile(path.join(out, `${variant}-${size}.png`));
  }
}

for (const variant of ['logo', 'logo-dark', 'logo-light']) {
  const svg = await readFile(path.join(branding, `${variant}.svg`));
  await sharp(svg, { density: 192 })
    .resize(720, 160, { fit: 'contain' })
    .png({ compressionLevel: 9 })
    .toFile(path.join(out, `${variant}.png`));
}

console.log(`Generated ${sizes.length * 3 + 3} PNG assets in branding/png`);
