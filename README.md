# Wireless Matrix Archives

RIMFROST is the first explorable site. Gunnarsson Inc. marked the host offline during the NeoNET migration. One relay still answers.

## Explore the archives

Run `npm ci` and `npm run dev`, then pick a public archive on the home page or enter an archive name. Check **Private (unlisted)** in Sanity Studio to omit an archive from the list. Published private archives remain accessible by name or direct URL. The Node.js handler serves each archive at `/{archive}`, using its Sanity slug. For an older archive with no slug, the player derives the URL from its title. The player starts at the selected icon, with a fallback to a Junction named **Starting Icon** for older content.

Reloading or opening a bookmarked icon starts a new run at the archive’s starting icon. On the local Vite development server, add `debug=1` to an icon URL to start a fresh run at that icon for testing, for example `/rimfrost?icon=<icon-id>&debug=1`.

## Connect Sanity

Copy `.env.example` to `.env.local` and set both project ID variables to the same Sanity project. Use `development` for both dataset variables so local Studio edits and local playtests use the same dataset. Seed it from a published export of `production` when you need the current archives and their assets. Allow credentials for `http://localhost:5173` in the project’s Sanity CORS settings. Restart the game server after changing the environment.

For a hosted playtest, set `SANITY_PROJECT_ID` and `SANITY_DATASET=production` on the server. The game expects a public dataset for its unauthenticated reads. The built files in `dist/` also need the Node.js archive handler to serve the archive routes and handle in-game access codes.

The app includes Sanity Studio at `/studio` in development and on Netlify. Set `SANITY_STUDIO_PROJECT_ID` and `SANITY_STUDIO_DATASET=production` for that build, and add the Netlify site origin to the Sanity project’s CORS origins with credentials enabled. Use the site origin without the `/studio` path. The public archive pages run in a Netlify Function. Set `VITE_SANITY_PROJECT_ID` and `VITE_SANITY_DATASET=production` for the function runtime so it reads the same published dataset as Studio.

With `npm run dev` running, open Studio at `http://localhost:5173/studio`. Go to **Content → Archives** to create an archive with a slug. In **Starting icon**, select an existing icon from that archive or choose **Create new** to add one. For a brand-new archive and icon, publish the archive first, then the icon. Junctions, Datastores, and Gates can connect to other icons in the same archive. Enter each two-way connection once.

Create a **Gate** and set its **Decrypt password** in Studio. Players can approach the Gate and return along the connection they came from. To use the other connections, choose **Decrypt** and enter the case-sensitive password. Choose **Lock** at the Gate or from a connected icon to lock it again. Enter a new password in the confirmation to replace the current one for your play session. Locking a Gate while standing at it keeps all exits available until you leave. Reloading the page resets the gate state and restores the Studio password.

Set **Decrypt password** on a **Datastore** to lock its reader. Players can use its connections while the reader is locked. The reader opens after decryption and stays unlocked until the page reloads.

Add a **Security Node**, connect it to the archive, and configure its **Watched icons**. Each watched icon has an arrival and interaction percentage. Opening a datastore, decrypting an icon, or locking a gate counts as an interaction. Each spawner keeps its own tally for the current run and starts pursuit at 100%. Existing watched icons still add 100% on arrival. Add a new rule for the same icon to override that default.

During pursuit, I.C.E. moves one connection per subsequent player move or completed icon action. Locking a gate contains an I.C.E. if it cuts off every route to the player. Containment resets that spawner’s tally. It can start pursuing again if a route reopens and the player raises its tally to 100%.

Black I.C.E. forces a jack-out on contact. White I.C.E. starts a rock-paper-scissors encounter using Hack, Stealth, and Analyze. The losing side takes one point of integrity damage per round. On a tie, both sides take one damage. Easy starts at 1 I.C.E. integrity against your 3, Medium starts at 2 each, and Hard starts at 3 I.C.E. integrity against your 1. Victory removes that unit for the run, and defeat forces a jack-out.

**Portal** links to another published archive, including an unlisted one. Set **Destination archive** in Studio. Choose **Descend** in play to begin at that archive’s starting icon.

Published icon information and game passwords in the public dataset can also be inspected through Sanity’s API. Use passwords and content intended for the game.

## TypeScript

Run `npm run typecheck` to check the application and Studio. The build runs this check first. Run `npm run typegen` after changing the Sanity schema or GROQ queries to regenerate `sanity.types.ts`.

## Frontend styles

[The CSS entry point](src/styles.css) lists the stylesheets in cascade order. Shared colors, typography, and defaults live in [base.css](src/base.css). Feature styles sit beside their TypeScript under `src/archive/`. The server-rendered landing page and shared dialogs have their styles beside the templates in `server/`. Vite combines the files into one stylesheet for production.
