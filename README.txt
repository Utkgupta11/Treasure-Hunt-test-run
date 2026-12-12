FO-YAY — ANASTOMOSIS 2026
UPLOAD-READY WEBSITE PACKAGE

WHAT IS INCLUDED
- site/index.html: public treasure-hunt landing page
- site/clue-01.html through clue-04.html: separate password-protected clue pages
- site/qr-codes.html: staff page that generates printable QR codes for the four clue pages
- netlify/functions/unlock.mjs: original encrypted server-side unlock function
- netlify.toml: Netlify build, function, and security-header configuration

PASSWORD CHECK
The four passwords in the supplied spreadsheet were tested against the existing encrypted payloads in the server function and successfully decrypt their corresponding clues:
- Clue 1: Welcome (initial password handed to each team with Clue 1)
- Clue 2: Bones
- Clue 3: PSM
- Clue 4: Stethoscope

RECOMMENDED: DEPLOY THROUGH GITHUB + NETLIFY
1. Extract this ZIP on your computer.
2. Open your GitHub repository and upload the CONTENTS of the fo-yay-treasure-hunt folder, preserving the folder structure. The repository root should contain netlify.toml, README.txt, the site folder, and the netlify folder.
3. In Netlify, choose Add new site / Import an existing project and connect that GitHub repository.
4. Set the base directory to the repository root. The included netlify.toml already specifies:
   Publish directory: site
   Functions directory: netlify/functions
5. Deploy the site and wait for the deployment to finish.
6. Open https://YOUR-SITE-NAME.netlify.app/ and confirm the landing page loads.
7. Open https://YOUR-SITE-NAME.netlify.app/qr-codes.html, enter the deployed site's base URL if requested, generate the QR codes, and print the sheet.
8. Scan-test each QR code on a phone. Enter the matching password and confirm the clue unlocks.

LOCAL TEST (OPTIONAL)
If Node.js is installed, open a terminal in the extracted project folder and run:
   npx netlify-cli dev
Then open the local URL shown in the terminal. This runs the pages together with the Netlify function locally.

IMPORTANT DEPLOYMENT NOTE
Do not use a static-only drag-and-drop host upload for this project. The clue pages depend on the Netlify serverless function at /api/unlock. Deploy using the GitHub + Netlify method above, or use the Netlify CLI. A static-only upload may show the page but password unlocking will not work.

SECURITY NOTES
- The original encrypted DATA payloads, clue IDs, server-side scrypt/AES-GCM verification, and function rate-limit configuration are retained.
- The clue pages do not contain the clue text or passwords in their public HTML.
- QR codes point to separate clue pages. Scanning is the intended entry route, but QR codes are not an access-control boundary: anyone who obtains a clue URL can type or share it. The server-side password check is the actual protection.
- Keep unlock.mjs inside netlify/functions. Never move it into the public site folder.
- The QR generator loads its QR-code library from a CDN, so an internet connection is required when generating the print sheet.
