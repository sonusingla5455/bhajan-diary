# Manual Photos Upload Guide (No MongoDB)

To add photos to your website's **Photos** section:

1. Copy your image file (`.jpg`, `.jpeg`, `.png`, `.webp`) into the right folder:
   - **Baba Shyam Darbar:** `photos/baba-shyam/`
   - **Mata Rani Darbar:** `photos/mata-rani/`
   - **Kirtan Photos:** `photos/kirtan/`

2. Add an entry in `photos/gallery.json`:
   ```json
   {
     "category": "baba-shyam",
     "title": "Shyam Darbar Decor",
     "file": "photos/baba-shyam/my-photo.jpg",
     "caption": "Optional caption"
   }
   ```
   Valid `category` values: `baba-shyam`, `mata-rani`, `kirtan`.

3. Commit & push to GitHub (`sonu/main`). GitHub Pages will automatically show your new photos!
