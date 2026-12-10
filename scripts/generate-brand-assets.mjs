import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const root = process.cwd();
const srcDir = path.join(root, 'assets-src');
const capAssetsDir = path.join(root, 'assets');
const storeDir = path.join(root, 'store-assets');

fs.mkdirSync(capAssetsDir, { recursive: true });
fs.mkdirSync(storeDir, { recursive: true });

const iconSvg = fs.readFileSync(path.join(srcDir, 'icon.svg'));
const featureSvg = fs.readFileSync(path.join(srcDir, 'feature-graphic.svg'));

// 1. Standard 1024x1024 app icon + 512x512 Play Store icon
await sharp(iconSvg).resize(1024, 1024).png().toFile(path.join(capAssetsDir, 'icon-only.png'));
await sharp(iconSvg).resize(512, 512).png().toFile(path.join(storeDir, 'play-store-icon-512.png'));

// 2. Android Adaptive Icon foreground (scaled to 68% inside 1024x1024 transparent canvas so nothing gets clipped)
const fgInner = await sharp(iconSvg).resize(696, 696).png().toBuffer();
await sharp({
  create: { width: 1024, height: 1024, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
})
  .composite([{ input: fgInner, gravity: 'center' }])
  .png()
  .toFile(path.join(capAssetsDir, 'icon-foreground.png'));

await sharp({
  create: { width: 1024, height: 1024, channels: 4, background: { r: 15, g: 23, b: 42, alpha: 1 } },
})
  .png()
  .toFile(path.join(capAssetsDir, 'icon-background.png'));

// 3. Splash screen 2732x2732 (light & dark matching #0B0F19 launch theme)
const splashIcon = await sharp(iconSvg).resize(720, 720).png().toBuffer();
const splashCanvas = await sharp({
  create: { width: 2732, height: 2732, channels: 4, background: { r: 11, g: 15, b: 25, alpha: 1 } },
})
  .composite([{ input: splashIcon, gravity: 'center' }])
  .png()
  .toBuffer();

fs.writeFileSync(path.join(capAssetsDir, 'splash.png'), splashCanvas);
fs.writeFileSync(path.join(capAssetsDir, 'splash-dark.png'), splashCanvas);

// 4. Google Play Store Feature Graphic 1024x500 PNG
await sharp(featureSvg).resize(1024, 500).png().toFile(path.join(storeDir, 'play-store-feature-graphic-1024x500.png'));

console.log('Generated Capacitor & Google Play Store brand assets successfully.');
