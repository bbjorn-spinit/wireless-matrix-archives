# Wireless Matrix Archives

RIMFROST is the first explorable site. Gunnarsson Inc. marked the host offline during the NeoNET migration. One relay still answers.

## Explore the archives

Run `npm ci` and `npm run dev`, then pick a public archive on the home page or enter an archive name. Check **Private (unlisted)** in Sanity Studio to omit an archive from the list. Published private archives remain accessible by name or direct URL. The Node.js handler serves each archive at `/{archive}`, using its Sanity slug. For an older archive with no slug, the player derives the URL from its title. The player starts at the selected icon, with a fallback to a Junction named **Starting Icon** for older content.

## Connect Sanity

Copy `.env.example` to `.env.local` and set both project ID variables and both dataset variables for the same Sanity project and public dataset. Allow credentials for the Studio origin in the project’s Sanity CORS settings. Restart Vite after changing the environment.

Run `npm run studio`. Go to **Content → Archives** to create an archive with a slug. In **Starting icon**, select an existing icon from that archive or choose **Create new** to add one. For a brand-new archive and icon, publish the archive first, then the icon. Junctions, Datastores, and Gates can connect to other icons in the same archive. Enter each two-way connection once.

Create a **Gate** and set its **Decrypt password** in Studio. Players can approach the Gate and return along the connection they came from. To use the other connections, choose **Decrypt** and enter the case-sensitive password. Choose **Lock** at the Gate or from a connected icon to lock it again. Enter a new password in the confirmation to replace the current one for your play session. Locking a Gate while standing at it keeps all exits available until you leave. Reloading the page resets the gate state and restores the Studio password.

Set **Decrypt password** on a **Datastore** to lock its reader. Players can use its connections while the reader is locked. The reader opens after decryption and stays unlocked until the page reloads.

Published icon information and game passwords in the public dataset can also be inspected through Sanity’s API. Use passwords and content intended for the game.

## TypeScript

Run `npm run typecheck` to check the application and Studio. The build runs this check first. Run `npm run typegen` after changing the Sanity schema or GROQ queries to regenerate `sanity.types.ts`.
