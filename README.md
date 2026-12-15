# Wireless Matrix Archives

RIMFROST is the first explorable site. Gunnarsson Inc. marked the host offline during the NeoNET migration. One relay still answers.

## Play the prototype

Run `npm ci` and `npm run dev`. Connect to RIMFROST, open the Relay to unlock the Vault, then take the Archive detour to find a sample migration record.

The three-node layout is a first interpretation of the Excalidraw brainstorm. Node positions and links live in `src/rimfrost.js`.

## Connect Sanity

Copy `.env.example` to `.env.local` and set both project ID variables and both dataset variables for the same Sanity project and public dataset. Add the player site's development origin to the project’s Sanity CORS origins, and allow credentials for the Studio origin. Restart Vite after changing the environment.

Run `npm run studio`. Create a **RIMFROST artifact**, choose **Archive** as its discovery location, add text or an image, and publish it. Open the Archive node in the game to find the artifact. The sample artifact is available when the player site has no Sanity project configured.

The browser reads published artifacts directly. This prototype's discoveries are a gameplay mechanic, so published artifacts in the public dataset can also be inspected through Sanity's API.
